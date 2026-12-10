/* SCMEDIA: getting a photo or a video ready to upload from the portal, in the browser. A classic script, no keys.

   Photos are decoded with createImageBitmap(file, { imageOrientation: 'from-image' }), so they come out upright, and
   drawn again on a canvas as two JPEGs: the photo, at most 2048 px on its long side, and a thumbnail of at most 640 px.
   A canvas keeps only pixels, and stripMetadata() then drops any APP1 to APP15 and comment segment from the bytes, so
   no EXIF reaches the store: no GPS position, no camera, no time. A photo the browser cannot decode (often HEIC on a
   computer) is refused in plain words.

   Videos go up as they are, MP4 or MOV, up to the deployment's limit. The browser first checks it can play the video,
   reads its size and length, and saves a poster frame from about one second in, as a JPEG of at most 1280 px. Video
   location data is not removed: the screen says to export a web version first.

   put() sends one file to the address POST media/upload answered, with progress. It uses XMLHttpRequest because fetch
   cannot report upload progress; it is a plain PUT of the file with its own content type, nothing else.

   The pure parts (sizes, refusals, the JPEG reader) take no browser objects, for the tests. */
(function (root) {
  'use strict';
  var MB = 1000 * 1000;
  var PHOTO_MAX_SIDE = 2048;
  var THUMB_MAX_SIDE = 640;
  var POSTER_MAX_SIDE = 1280;
  // Picked files are accepted up to this size; what goes up is the smaller JPEG made from it.
  var PICK_MAX_BYTES = 30 * MB;
  var PHOTO_QUALITY = 0.86;
  var THUMB_QUALITY = 0.8;
  var POSTER_AT_SECONDS = 1;
  var VIDEO_WAIT_MS = 20000;

  var UNREADABLE = "This photo can't be read here. Share it as a JPEG and try again.";
  var TOO_BIG_PHOTO = 'This photo is bigger than 30 MB. Share a smaller copy (a JPEG) and try again.';
  var NOT_MEDIA = 'This file is not a photo or a video. Pick a photo, or a video in MP4 or MOV.';
  var VIDEO_TYPE = 'Videos go up as MP4 or MOV. Export the video as an MP4 and try again.';
  var UNPLAYABLE = "This video can't be played here. Export a web version (MP4, 1080p) and try again.";

  function mbText(bytes) { return Math.round(bytes / MB).toLocaleString('en-US') + ' MB'; }
  function videoTooBig(max) {
    return 'This video is bigger than ' + mbText(max) + '. Export a web version (1080p) under ' + mbText(max) + ' and try again.';
  }

  /* The size to draw at: the long side at most max, never larger than the original, whole pixels. */
  function fitSize(w, h, max) {
    w = Math.round(w); h = Math.round(h);
    if (!(w > 0) || !(h > 0)) return null;
    var k = Math.min(1, max / Math.max(w, h));
    return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
  }

  function extOf(name) { var m = /\.([A-Za-z0-9]+)$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }

  /* What a picked file is: { kind: 'photo' } or { kind: 'video', type }, or { error } in plain words.
     file: { name, type, size }. videoMaxBytes: the deployment's limit. */
  function classify(file, videoMaxBytes) {
    var type = String(file && file.type || '').toLowerCase(), ext = extOf(file && file.name), size = Number(file && file.size) || 0;
    if (!size) return { error: 'This file is empty. Pick it again.' };
    var isVideo = type.indexOf('video/') === 0 || ['mp4', 'm4v', 'mov', 'qt', 'webm', 'avi', 'mkv', '3gp'].indexOf(ext) >= 0;
    var isPhoto = type.indexOf('image/') === 0 || ['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'gif', 'tif', 'tiff', 'avif'].indexOf(ext) >= 0;
    if (isVideo) {
      var vt = type === 'video/mp4' || (!type && (ext === 'mp4' || ext === 'm4v')) ? 'video/mp4'
        : type === 'video/quicktime' || (!type && (ext === 'mov' || ext === 'qt')) ? 'video/quicktime'
          : (ext === 'mp4' || ext === 'm4v') && !/^video\/(webm|x-matroska|avi|x-msvideo)/.test(type) ? 'video/mp4'
            : (ext === 'mov' || ext === 'qt') && !/^video\/(webm|x-matroska|avi|x-msvideo)/.test(type) ? 'video/quicktime' : null;
      if (!vt) return { error: VIDEO_TYPE };
      if (size > videoMaxBytes) return { error: videoTooBig(videoMaxBytes) };
      return { kind: 'video', type: vt };
    }
    if (isPhoto) {
      if (size > PICK_MAX_BYTES) return { error: TOO_BIG_PHOTO };
      return { kind: 'photo' };
    }
    return { error: NOT_MEDIA };
  }

  // ---------------------------------------------------------------- JPEG bytes

  /* The segments of a JPEG, up to the start of the image data: [{ marker, start, end }] (end exclusive, the marker's
     two bytes included). null if the bytes are not a JPEG this reader understands. */
  function jpegSegments(b) {
    if (!b || b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
    var out = [], i = 2;
    while (i < b.length) {
      if (b[i] !== 0xFF) return null;
      var m = b[i + 1];
      if (m === 0xFF) { i += 1; continue; } // fill byte
      if (m === 0xD9) { out.push({ marker: m, start: i, end: i + 2 }); return out; }
      if (m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { out.push({ marker: m, start: i, end: i + 2 }); i += 2; continue; }
      if (i + 4 > b.length) return null;
      var len = (b[i + 2] << 8) | b[i + 3];
      if (len < 2 || i + 2 + len > b.length) return null;
      out.push({ marker: m, start: i, end: i + 2 + len });
      if (m === 0xDA) return out; // start of scan: the image data follows
      i += 2 + len;
    }
    return null;
  }

  /* What a JPEG carries besides its pixels: { exif, gps, xmp, comment, other }. gps: an EXIF block that holds a GPS
     section (tag 0x8825, either byte order). */
  function metadataOf(b) {
    var segs = jpegSegments(b), r = { exif: false, gps: false, xmp: false, comment: false, other: false };
    if (!segs) return null;
    segs.forEach(function (s) {
      if (s.marker === 0xFE) r.comment = true;
      if (s.marker < 0xE1 || s.marker > 0xEF) return;
      var head = String.fromCharCode.apply(null, Array.prototype.slice.call(b, s.start + 4, Math.min(s.end, s.start + 33)));
      if (s.marker === 0xE1 && head.indexOf('Exif') === 0) {
        r.exif = true;
        for (var i = s.start + 10; i + 1 < s.end; i++) {
          if ((b[i] === 0x88 && b[i + 1] === 0x25) || (b[i] === 0x25 && b[i + 1] === 0x88)) { r.gps = true; break; }
        }
      } else if (s.marker === 0xE1 && head.indexOf('http://ns.adobe.com/xap/') === 0) r.xmp = true;
      else r.other = true;
    });
    return r;
  }

  /* The same JPEG without its APP1 to APP15 and comment segments: what remains is the JFIF header, the tables and the
     image data. A Uint8Array, or null if the bytes are not a JPEG. */
  function stripMetadata(b) {
    var segs = jpegSegments(b);
    if (!segs || !segs.length || segs[segs.length - 1].marker !== 0xDA) return null;
    var keep = [new Uint8Array([0xFF, 0xD8])], n = 2;
    segs.forEach(function (s) {
      if ((s.marker >= 0xE1 && s.marker <= 0xEF) || s.marker === 0xFE) return;
      keep.push(b.subarray(s.start, s.end)); n += s.end - s.start;
    });
    var last = segs[segs.length - 1].end, rest = b.subarray(last);
    keep.push(rest); n += rest.length;
    var out = new Uint8Array(n), at = 0;
    keep.forEach(function (part) { out.set(part, at); at += part.length; });
    return out;
  }

  // ---------------------------------------------------------------- in the browser

  /* env: the browser parts, replaceable for the tests: { createImageBitmap, canvas(w, h), toBytes(canvas, quality),
     video(file) }. */
  function browserEnv() {
    return {
      createImageBitmap: root.createImageBitmap ? function (f, o) { return root.createImageBitmap(f, o); } : null,
      canvas: function (w, h) { var c = root.document.createElement('canvas'); c.width = w; c.height = h; return c; },
      toBytes: function (c, q) {
        return new Promise(function (resolve) {
          c.toBlob(function (blob) {
            if (!blob) return resolve(null);
            blob.arrayBuffer().then(function (ab) { resolve(new Uint8Array(ab)); }, function () { resolve(null); });
          }, 'image/jpeg', q);
        });
      }
    };
  }

  function draw(env, source, sw, sh, max, q) {
    var size = fitSize(sw, sh, max);
    if (!size) return Promise.resolve(null);
    var c = env.canvas(size.width, size.height), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(source, 0, 0, size.width, size.height);
    return env.toBytes(c, q).then(function (bytes) {
      var clean = bytes && stripMetadata(bytes);
      return clean ? { width: size.width, height: size.height, bytes: clean } : null;
    });
  }

  function jpegBlob(bytes) { return new root.Blob([bytes], { type: 'image/jpeg' }); }

  /* A picked photo, ready to go up: { kind, width, height, file: Blob, thumb: Blob } (both JPEG, no metadata), or a
     rejected promise with { message }. */
  function preparePhoto(file, env) {
    env = env || browserEnv();
    var refuse = function () { return Promise.reject({ message: UNREADABLE }); };
    if (!env.createImageBitmap) return refuse();
    return Promise.resolve().then(function () { return env.createImageBitmap(file, { imageOrientation: 'from-image' }); }).then(function (bmp) {
      var w = bmp.width, h = bmp.height;
      return Promise.all([draw(env, bmp, w, h, PHOTO_MAX_SIDE, PHOTO_QUALITY), draw(env, bmp, w, h, THUMB_MAX_SIDE, THUMB_QUALITY)]).then(function (two) {
        if (bmp.close) bmp.close();
        if (!two[0] || !two[1]) return refuse();
        return { kind: 'photo', type: 'image/jpeg', width: two[0].width, height: two[0].height, file: env.blob ? env.blob(two[0].bytes) : jpegBlob(two[0].bytes),
          thumb: env.blob ? env.blob(two[1].bytes) : jpegBlob(two[1].bytes) };
      });
    }, refuse);
  }

  /* A picked video, checked and ready to go up as it is: { kind, type, width, height, duration, file, thumb } with the
     poster frame as thumb, or a rejected promise with { message }. */
  function prepareVideo(file, type, env) {
    env = env || browserEnv();
    return new Promise(function (resolve, reject) {
      var url = root.URL.createObjectURL(file), v = root.document.createElement('video'), done = false;
      var finish = function (err, value) {
        if (done) return; done = true; clearTimeout(timer);
        v.removeAttribute('src'); try { v.load(); } catch (e) { /* nothing to stop */ }
        root.URL.revokeObjectURL(url);
        if (err) reject({ message: err }); else resolve(value);
      };
      var timer = setTimeout(function () { finish(UNPLAYABLE); }, VIDEO_WAIT_MS);
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.onerror = function () { finish(UNPLAYABLE); };
      v.onloadedmetadata = function () {
        if (!(v.videoWidth > 0) || !(v.videoHeight > 0) || !(v.duration > 0)) return finish(UNPLAYABLE);
        v.currentTime = Math.min(POSTER_AT_SECONDS, v.duration / 2);
      };
      v.onseeked = function () {
        draw(env, v, v.videoWidth, v.videoHeight, POSTER_MAX_SIDE, THUMB_QUALITY).then(function (p) {
          if (!p) return finish(UNPLAYABLE);
          finish(null, { kind: 'video', type: type, width: v.videoWidth, height: v.videoHeight, duration: v.duration, file: file, thumb: jpegBlob(p.bytes) });
        }, function () { finish(UNPLAYABLE); });
      };
      v.src = url;
    });
  }

  /* Gets a picked file ready: classify, then preparePhoto or prepareVideo. */
  function prepare(file, videoMaxBytes, env) {
    var c = classify(file, videoMaxBytes);
    if (c.error) return Promise.reject({ message: c.error });
    return c.kind === 'photo' ? preparePhoto(file, env) : prepareVideo(file, c.type, env);
  }

  /* PUT one file to its presigned address, with the content type the server signed for (a phone can give a .mov no
     type at all). XMLHttpRequest rather than fetch, because fetch cannot report upload progress. onProgress(sentBytes).
     Answers { ok, status }; never throws. */
  function put(url, blob, type, onProgress) {
    return new Promise(function (resolve) {
      if (!/^https:\/\//.test(String(url))) return resolve({ ok: false, status: 0 });
      if (type && blob.type !== type) blob = blob.slice(0, blob.size, type);
      var x = new root.XMLHttpRequest();
      x.open('PUT', url, true);
      if (x.upload && onProgress) x.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(e.loaded); };
      x.onload = function () { resolve({ ok: x.status >= 200 && x.status < 300, status: x.status }); };
      x.onerror = x.onabort = x.ontimeout = function () { resolve({ ok: false, status: 0 }); };
      x.send(blob);
    });
  }

  root.SCMEDIA = {
    PHOTO_MAX_SIDE: PHOTO_MAX_SIDE, THUMB_MAX_SIDE: THUMB_MAX_SIDE, POSTER_MAX_SIDE: POSTER_MAX_SIDE, PICK_MAX_BYTES: PICK_MAX_BYTES,
    UNREADABLE: UNREADABLE, UNPLAYABLE: UNPLAYABLE,
    fitSize: fitSize, classify: classify, videoTooBig: videoTooBig, mbText: mbText,
    jpegSegments: jpegSegments, metadataOf: metadataOf, stripMetadata: stripMetadata,
    preparePhoto: preparePhoto, prepareVideo: prepareVideo, prepare: prepare, put: put
  };
})(typeof window !== 'undefined' ? window : this);
