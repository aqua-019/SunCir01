/* SCMEDIA: getting a photo or a video ready to upload from the portal, in the browser. A classic script, no keys.

   Photos are decoded with createImageBitmap(file, { imageOrientation: 'from-image' }), so they come out upright, and
   drawn again on a canvas as two JPEGs: the photo, at most 2048 px on its long side, and a thumbnail of at most 640 px.
   A canvas keeps only pixels, and stripMetadata() then drops any APP1 to APP15 and comment segment from the bytes, so
   no EXIF reaches the store: no GPS position, no camera, no time. A photo the browser cannot decode (often HEIC on a
   computer) is refused in plain words.

   Videos go up as they are, MP4 or MOV, up to the deployment's limit. The browser first checks it can play the video
   and reads its size and length, then takes a poster frame from about one second in, as a JPEG of at most 1280 px.
   iOS WebKit (Safari, and Brave and every other browser on an iPhone) only does this with the <video> element in the
   document and its data loaded, so the check puts a hidden, muted, inline element off-screen, loads it, waits for the
   first picture before seeking, and if the seek never finishes, plays it and takes the first frame that comes. Only an
   error from the element, or details with no size or length, refuse the video. When no frame can be taken, it goes up
   with a plain dark poster and the screen says so. Every message names the step it stopped at. Video location data is
   not removed: the screen says to export a web version first.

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
  // How long the video check waits at each step: for the details (size and length), then for the first picture, then
  // for the seek to the poster frame, then, after play(), for a frame.
  var VIDEO_WAIT_MS = 20000;
  var DATA_WAIT_MS = 8000;
  var SEEK_WAIT_MS = 4000;
  var PLAY_WAIT_MS = 4000;
  // The poster when no frame can be taken: the portal's background colour, at most 640 px.
  var PLAIN_POSTER_COLOUR = '#0E121B';
  var PHOTO_BACKGROUND = '#FFFFFF';
  var PLAIN_POSTER_SIDE = 640;

  var UNREADABLE = "This photo can't be read here. Share it as a JPEG and try again.";
  var TOO_BIG_PHOTO = 'This photo is bigger than 30 MB. Share a smaller copy (a JPEG) and try again.';
  var IS_PDF = 'This is a PDF, not a photo or a video. Save it as a picture (JPEG or PNG), or take a screenshot of it, and pick that.';
  var NOT_MEDIA = 'This file is not a photo or a video. Pick a photo, or a video in MP4 or MOV.';
  var VIDEO_TYPE = 'Videos go up as MP4 or MOV. Export the video as an MP4 and try again.';
  var UNPLAYABLE = "This video can't be played here";
  var VIDEO_FIX = ' Export a web version (MP4, 1080p) and try again.';
  var DETAILS_TIMEOUT = "This video's details could not be read here (nothing came within " + VIDEO_WAIT_MS / 1000 +
    ' seconds). Try again, or export a web version (MP4, 1080p).';
  var NO_FRAME = 'No preview frame could be taken';
  // the step the check was at, in the words of a message
  var VIDEO_STEP = {
    details: 'while reading its details', data: 'while loading its first picture', seek: 'while seeking to the poster frame',
    play: 'while playing for the poster frame', draw: 'while making the poster', plain: 'while making the poster'
  };
  // MediaError codes
  var MEDIA_ERROR = { 1: 'stopped', 2: 'network error', 3: 'could not decode', 4: 'format not supported' };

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
    return { error: type === 'application/pdf' || ext === 'pdf' ? IS_PDF : NOT_MEDIA };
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
     video(), attach(el), detach(el), objectUrl(file), revokeUrl(url), later(fn, ms), cancel(id), blob(bytes) }. */
  function browserEnv() {
    return {
      createImageBitmap: root.createImageBitmap ? function (f, o) { return root.createImageBitmap(f, o); } : null,
      canvas: function (w, h) { var c = root.document.createElement('canvas'); c.width = w; c.height = h; return c; },
      video: function () { return root.document.createElement('video'); },
      attach: function (el) { (root.document.body || root.document.documentElement).appendChild(el); },
      detach: function (el) { if (el.parentNode) el.parentNode.removeChild(el); },
      objectUrl: function (f) { return root.URL.createObjectURL(f); },
      revokeUrl: function (u) { try { root.URL.revokeObjectURL(u); } catch (e) { /* already gone */ } },
      later: function (fn, ms) { return root.setTimeout(fn, ms); },
      cancel: function (id) { root.clearTimeout(id); },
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

  function draw(env, source, sw, sh, max, q, white) {
    var size = fitSize(sw, sh, max);
    if (!size) return Promise.resolve(null);
    var c = env.canvas(size.width, size.height), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    // A JPEG has no see-through parts: a photo's (a PNG logo's) clear background would come out black. White first
    // (step 13), so a logo sits on white as on the sponsors' tiles. A video's poster frame has no clear parts.
    if (white) {
      x.fillStyle = PHOTO_BACKGROUND;
      x.fillRect(0, 0, size.width, size.height);
    }
    x.drawImage(source, 0, 0, size.width, size.height);
    return env.toBytes(c, q).then(function (bytes) {
      var clean = bytes && stripMetadata(bytes);
      return clean ? { width: size.width, height: size.height, bytes: clean } : null;
    });
  }

  function jpegBlob(bytes) { return new root.Blob([bytes], { type: 'image/jpeg' }); }
  function jpegOf(env, bytes) { return env.blob ? env.blob(bytes) : jpegBlob(bytes); }

  /* A picked photo, ready to go up: { kind, width, height, file: Blob, thumb: Blob } (both JPEG, no metadata), or a
     rejected promise with { message }. */
  function preparePhoto(file, env) {
    env = env || browserEnv();
    var refuse = function () { return Promise.reject({ message: UNREADABLE }); };
    if (!env.createImageBitmap) return refuse();
    return Promise.resolve().then(function () { return env.createImageBitmap(file, { imageOrientation: 'from-image' }); }).then(function (bmp) {
      var w = bmp.width, h = bmp.height;
      return Promise.all([draw(env, bmp, w, h, PHOTO_MAX_SIDE, PHOTO_QUALITY, true), draw(env, bmp, w, h, THUMB_MAX_SIDE, THUMB_QUALITY, true)]).then(function (two) {
        if (bmp.close) bmp.close();
        if (!two[0] || !two[1]) return refuse();
        return { kind: 'photo', type: 'image/jpeg', width: two[0].width, height: two[0].height, file: jpegOf(env, two[0].bytes),
          thumb: jpegOf(env, two[1].bytes) };
      });
    }, refuse);
  }

  /* The name of the error a refused play() gave, such as NotAllowedError, or ''. */
  function errName(e) { var n = e && e.name; return typeof n === 'string' && /^[A-Za-z]{1,40}$/.test(n) ? n : ''; }

  /* A picked video, checked and ready to go up as it is: { kind, type, width, height, duration, file, thumb, poster,
     note }. thumb is the poster frame (poster 'frame'), or a plain dark JPEG when no frame could be taken (poster
     'plain', with note saying why and at which step). A rejected promise with { message, step, retry } when the video
     cannot go up: the element gave an error, its details have no size or length, or they never came.

     The steps, each with its own wait:
       details  the element is in the document (off-screen, hidden, muted, inline), src set, load() called; until
                loadedmetadata, VIDEO_WAIT_MS
       data     until loadeddata (readyState 2 or more: a picture is there), DATA_WAIT_MS; seeking before then is
                ignored by iOS WebKit, and seeked never fires
       seek     currentTime to about 1 s, until seeked, SEEK_WAIT_MS
       play     if the first picture or the seek never came: play(), and the first timeupdate or video frame
                (requestVideoFrameCallback) is the poster, then pause(); PLAY_WAIT_MS
       draw     the frame drawn on a canvas as a JPEG, without metadata
       plain    no frame: a plain dark JPEG instead, and the note */
  function prepareVideo(file, type, env) {
    env = env || browserEnv();
    return new Promise(function (resolve, reject) {
      var v = env.video(), url = null, timers = [], stage = 'details', done = false, meta = null, why = [];
      function later(fn, ms) { timers.push(env.later(fn, ms)); }
      function cancelAll() { timers.forEach(function (id) { env.cancel(id); }); timers = []; }
      function cleanup() {
        cancelAll();
        v.onloadedmetadata = v.onloadeddata = v.onseeked = v.ontimeupdate = v.onerror = null;
        try { v.pause(); } catch (e) { /* not playing */ }
        try { v.removeAttribute('src'); v.load(); } catch (e) { /* nothing to stop */ }
        try { env.detach(v); } catch (e) { /* already out */ }
        if (url) env.revokeUrl(url);
      }
      function refuse(message, step, retry) {
        if (done) return;
        done = true; cleanup();
        reject({ message: message, step: step, retry: !!retry });
      }
      function deliver(bytes, poster) {
        if (done) return;
        done = true; cleanup();
        resolve({ kind: 'video', type: type, width: meta.width, height: meta.height, duration: meta.duration, file: file,
          thumb: jpegOf(env, bytes), poster: poster, note: poster === 'plain' ? NO_FRAME + ' (' + why.join(', and ') + '), so it goes up with a plain dark poster.' : null });
      }

      // No frame: a plain dark poster, so the upload still goes ahead.
      function plain(reason) {
        if (done || stage === 'plain') return;
        if (reason) why.push(reason);
        stage = 'plain'; cancelAll();
        var size = fitSize(meta.width, meta.height, PLAIN_POSTER_SIDE);
        Promise.resolve().then(function () {
          var c = env.canvas(size.width, size.height), x = c.getContext('2d');
          x.fillStyle = PLAIN_POSTER_COLOUR;
          x.fillRect(0, 0, size.width, size.height);
          return env.toBytes(c, THUMB_QUALITY);
        }).then(function (bytes) {
          var clean = bytes && stripMetadata(bytes);
          if (!clean) return refuse(NO_FRAME + ' (' + why.join(', and ') + '), and no plain poster could be made either. Try again.', 'plain', true);
          deliver(clean, 'plain');
        }, function () { refuse(NO_FRAME + ' (' + why.join(', and ') + '), and no plain poster could be made either. Try again.', 'plain', true); });
      }

      // The frame on screen now, as the poster.
      function grab() {
        if (done) return;
        stage = 'draw'; cancelAll();
        Promise.resolve().then(function () { return draw(env, v, meta.width, meta.height, POSTER_MAX_SIDE, THUMB_QUALITY); }).then(function (p) {
          if (p) deliver(p.bytes, 'frame'); else plain('the frame could not be copied');
        }, function () { plain('the frame could not be copied'); });
      }

      // The seek never finished (or the first picture never came): play, take the first frame that comes, pause.
      function playForFrame(reason) {
        if (done || stage === 'play') return;
        why.push(reason);
        stage = 'play'; cancelAll();
        var got = false;
        var frame = function () {
          if (got || done || stage !== 'play') return;
          got = true;
          try { v.pause(); } catch (e) { /* stopped already */ }
          grab();
        };
        var refused = function (e) {
          if (got || done || stage !== 'play') return;
          got = true;
          var n = errName(e);
          plain('playing was refused' + (n ? ': ' + n : ''));
        };
        v.ontimeupdate = frame;
        if (typeof v.requestVideoFrameCallback === 'function') {
          try { v.requestVideoFrameCallback(function () { frame(); }); } catch (e) { /* timeupdate still comes */ }
        }
        later(function () { if (!got) { got = true; plain('playing gave no picture within ' + PLAY_WAIT_MS / 1000 + ' seconds'); } }, PLAY_WAIT_MS);
        var p;
        try { p = v.play(); } catch (e) { return refused(e); }
        if (p && typeof p.then === 'function') p.then(null, refused);
      }

      function seek() {
        stage = 'seek'; cancelAll();
        v.onseeked = function () { if (stage === 'seek') grab(); };
        later(function () { if (stage === 'seek') playForFrame('seeking did not finish within ' + SEEK_WAIT_MS / 1000 + ' seconds'); }, SEEK_WAIT_MS);
        try { v.currentTime = Math.min(POSTER_AT_SECONDS, meta.duration / 2); } catch (e) { playForFrame('seeking was refused'); }
      }

      v.onerror = function () {
        var e = v.error, code = e && e.code, what = MEDIA_ERROR[code];
        refuse(UNPLAYABLE + ' (' + (code ? 'error ' + code + (what ? ', ' + what : '') : 'an error') + ', ' + VIDEO_STEP[stage] + ').' + VIDEO_FIX, stage, false);
      };
      v.onloadedmetadata = function () {
        if (stage !== 'details' || done) return;
        var w = v.videoWidth, h = v.videoHeight, d = v.duration;
        if (!(w > 0) || !(h > 0)) return refuse(UNPLAYABLE + ' (its details give no picture size).' + VIDEO_FIX, 'details', false);
        if (!(d > 0) || !isFinite(d)) return refuse(UNPLAYABLE + ' (its details give no length).' + VIDEO_FIX, 'details', false);
        meta = { width: w, height: h, duration: d };
        stage = 'data'; cancelAll();
        if (v.readyState >= 2) return seek();
        later(function () { if (stage === 'data') playForFrame('the first picture did not load within ' + DATA_WAIT_MS / 1000 + ' seconds'); }, DATA_WAIT_MS);
      };
      v.onloadeddata = function () { if (stage === 'data' && !done) seek(); };

      later(function () { if (stage === 'details') refuse(DETAILS_TIMEOUT, 'details', true); }, VIDEO_WAIT_MS);
      v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto'; v.disableRemotePlayback = true;
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.setAttribute('aria-hidden', 'true');
      v.setAttribute('tabindex', '-1');
      // In the document, so iOS WebKit loads and decodes it, but off-screen and invisible. Through element.style, not a
      // style attribute: the portal's CSP has no 'unsafe-inline' for styles, and would drop the attribute.
      var st = v.style;
      st.position = 'fixed'; st.left = '-10000px'; st.top = '0'; st.width = '2px'; st.height = '2px';
      st.opacity = '0'; st.pointerEvents = 'none';
      try {
        env.attach(v);
        url = env.objectUrl(file);
        v.src = url;
        v.load();
      } catch (e) {
        refuse('This video could not be opened here (' + VIDEO_STEP.details + '). Try again, or export a web version (MP4, 1080p).', 'details', true);
      }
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
    UNREADABLE: UNREADABLE, UNPLAYABLE: UNPLAYABLE, NO_FRAME: NO_FRAME,
    VIDEO_WAIT_MS: VIDEO_WAIT_MS, DATA_WAIT_MS: DATA_WAIT_MS, SEEK_WAIT_MS: SEEK_WAIT_MS, PLAY_WAIT_MS: PLAY_WAIT_MS,
    fitSize: fitSize, classify: classify, videoTooBig: videoTooBig, mbText: mbText,
    jpegSegments: jpegSegments, metadataOf: metadataOf, stripMetadata: stripMetadata,
    preparePhoto: preparePhoto, prepareVideo: prepareVideo, prepare: prepare, put: put
  };
})(typeof window !== 'undefined' ? window : this);
