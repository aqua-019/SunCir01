// Step 9's pure parts: the readers and answers in lib/media.js, the Blob wrapper in lib/blob.js with a stand-in SDK,
// the browser's preparation in public/admin/media.js (sizes, refusals, and no EXIF or GPS in what goes up),
// /api/media's answer, the gallery's grouping, the media seed, and static checks on 0009, vercel.json and the pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  readUpload, readUpdate, readPlace, readFeature, readMediaQuery, checkUploaded, filesOf, storageOf, mediaItemOf,
  publicMediaOf, megabytesText, PHOTO_MAX_SIDE, THUMB_MAX_SIDE,
} from '../lib/media.js';
import { blobConfig, mediaHealth, blobErrorCode, vercelBlob, PUT_TTL_MS, MB } from '../lib/blob.js';
import { handleMedia } from '../api/media.js';
import { loadSiteData, planMedia, mediaItemsOf, mediaFilesOf, mediaSql, HOME_ORDER, MEDIA_CREDIT } from '../lib/seed.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SC = loadSiteData(ROOT + 'public/data.js');
const plain = (v) => JSON.parse(JSON.stringify(v));
const RID = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';
const ID2 = '33333333-3333-4333-8333-333333333333';
const BLOB = 'https://abc123.public.blob.vercel-storage.com/media/sep12/';

// ---------------------------------------------------------------- a JPEG with GPS EXIF, built by hand

const u16 = (n) => [(n >> 8) & 255, n & 255];
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s) => [...Buffer.from(s, 'latin1')];
const segment = (marker, payload) => [0xFF, marker, ...u16(payload.length + 2), ...payload];
// A big-endian TIFF block: IFD0 with Make "TestCam" and a GPS IFD pointer (tag 0x8825); the GPS IFD holds a latitude
// reference and the latitude 27 deg 58 min.
function exifWithGps() {
  const make = ascii('TestCam\0');
  const ifd0 = 8;
  const ifd0Size = 2 + 2 * 12 + 4;
  const makeAt = ifd0 + ifd0Size;
  const gpsAt = makeAt + make.length;
  const gpsSize = 2 + 2 * 12 + 4;
  const latAt = gpsAt + gpsSize;
  const tiff = [
    ...ascii('MM'), ...u16(42), ...u32(ifd0),
    ...u16(2),
    ...u16(0x010F), ...u16(2), ...u32(make.length), ...u32(makeAt),
    ...u16(0x8825), ...u16(4), ...u32(1), ...u32(gpsAt),
    ...u32(0),
    ...make,
    ...u16(2),
    ...u16(0x0001), ...u16(2), ...u32(2), ...ascii('N\0'), 0, 0,
    ...u16(0x0002), ...u16(5), ...u32(3), ...u32(latAt),
    ...u32(0),
    ...u32(27), ...u32(1), ...u32(58), ...u32(1), ...u32(0), ...u32(1),
  ];
  return [...ascii('Exif\0\0'), ...tiff];
}
function jpeg({ gps = true, comment = 'shot at home', xmp = false } = {}) {
  const jfif = [...ascii('JFIF\0'), 1, 1, 0, ...u16(1), ...u16(1), 0, 0];
  return new Uint8Array([
    0xFF, 0xD8,
    ...segment(0xE0, jfif),
    ...(gps ? segment(0xE1, exifWithGps()) : []),
    ...(xmp ? segment(0xE1, ascii('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPSLatitude</x:xmpmeta>')) : []),
    ...(comment ? segment(0xFE, ascii(comment)) : []),
    ...segment(0xDB, [0, ...new Array(64).fill(1)]),
    ...segment(0xC0, [8, ...u16(16), ...u16(16), 1, 1, 0x11, 0]),
    ...segment(0xC4, [0, ...new Array(16).fill(0)]),
    ...segment(0xDA, [1, 1, 0, 0, 63, 0]),
    0x12, 0x34, 0xFF, 0x00, 0x56,
    0xFF, 0xD9,
  ]);
}
const latin = (b) => Buffer.from(b).toString('latin1');

// public/admin/media.js in a context of its own, as the browser runs it
function loadScmedia(extra = {}) {
  const window = { ...extra };
  vm.runInNewContext(readFileSync(ROOT + 'public/admin/media.js', 'utf8'), { window, Promise, setTimeout, clearTimeout, Uint8Array },
    { filename: 'media.js' });
  return window.SCMEDIA;
}

// ---------------------------------------------------------------- the browser: sizes and refusals

test('the browser: target sizes are 2048 for the photo, 640 for its thumbnail, 1280 for a poster, never enlarged', () => {
  const M = loadScmedia();
  assert.deepEqual([M.PHOTO_MAX_SIDE, M.THUMB_MAX_SIDE, M.POSTER_MAX_SIDE, M.PICK_MAX_BYTES], [2048, 640, 1280, 30 * MB]);
  assert.equal(M.PHOTO_MAX_SIDE, PHOTO_MAX_SIDE, 'the server takes what the browser makes');
  assert.equal(M.THUMB_MAX_SIDE, THUMB_MAX_SIDE);
  assert.deepEqual(plain(M.fitSize(3000, 4000, 2048)), { width: 1536, height: 2048 });
  assert.deepEqual(plain(M.fitSize(4032, 3024, 640)), { width: 640, height: 480 });
  assert.deepEqual(plain(M.fitSize(3000, 2000, 640)), { width: 640, height: 427 });
  assert.deepEqual(plain(M.fitSize(800, 600, 2048)), { width: 800, height: 600 });
  assert.deepEqual(plain(M.fitSize(5000, 3, 640)), { width: 640, height: 1 });
  assert.equal(M.fitSize(0, 10, 640), null);
  assert.equal(M.fitSize(NaN, 10, 640), null);
});

test('the browser: what a picked file is, and the refusals in plain words', () => {
  const M = loadScmedia();
  const c = (name, type, size, max = 100 * MB) => plain(M.classify({ name, type, size }, max));
  assert.deepEqual(c('IMG_1.JPG', 'image/jpeg', 5e6), { kind: 'photo' });
  assert.deepEqual(c('IMG_2.HEIC', '', 5e6), { kind: 'photo' }, 'a HEIC photo is tried; the browser says if it cannot read it');
  assert.deepEqual(c('clip.mp4', 'video/mp4', 5e6), { kind: 'video', type: 'video/mp4' });
  assert.deepEqual(c('IMG_3.MOV', '', 5e6), { kind: 'video', type: 'video/quicktime' }, 'a phone can give a .mov no type');
  assert.deepEqual(c('IMG_3.mov', 'video/quicktime', 5e6), { kind: 'video', type: 'video/quicktime' });
  assert.match(c('a.jpg', 'image/jpeg', 0).error, /empty/);
  assert.match(c('big.jpg', 'image/jpeg', 30 * MB + 1).error, /bigger than 30 MB/);
  assert.deepEqual(c('ok.jpg', 'image/jpeg', 30 * MB), { kind: 'photo' }, 'up to 30 MB');
  assert.match(c('a.webm', 'video/webm', 5e6).error, /MP4 or MOV/);
  assert.match(c('a.mp4', 'video/mp4', 100 * MB + 1).error, /bigger than 100 MB\. Export a web version/);
  assert.match(c('a.mp4', 'video/mp4', 150 * MB, 200 * MB).kind, /video/, 'the deployment\'s limit');
  assert.match(c('notes.pdf', 'application/pdf', 5e6).error, /not a photo or a video/);
  assert.equal(M.UNREADABLE, "This photo can't be read here. Share it as a JPEG and try again.");
});

// ---------------------------------------------------------------- the browser: no EXIF, no GPS

test('the hand-built JPEG carries GPS EXIF, a comment and XMP, and the reader sees all three', () => {
  const M = loadScmedia();
  const b = jpeg({ xmp: true });
  assert.deepEqual(plain(M.metadataOf(b)), { exif: true, gps: true, xmp: true, comment: true, other: false });
  assert.ok(latin(b).includes('TestCam') && latin(b).includes('shot at home'));
  assert.deepEqual(plain(M.metadataOf(jpeg({ gps: false, comment: null }))), { exif: false, gps: false, xmp: false, comment: false, other: false });
  assert.equal(M.metadataOf(new Uint8Array([1, 2, 3, 4])), null);
});

test('stripMetadata keeps the image and drops every APP1 to APP15 and comment segment', () => {
  const M = loadScmedia();
  const b = jpeg({ xmp: true });
  const out = M.stripMetadata(b);
  assert.deepEqual(plain(M.metadataOf(out)), { exif: false, gps: false, xmp: false, comment: false, other: false });
  for (const s of ['Exif', 'TestCam', 'shot at home', 'GPSLatitude', 'xmpmeta']) assert.ok(!latin(out).includes(s), s);
  assert.deepEqual([out[0], out[1], out.at(-2), out.at(-1)], [0xFF, 0xD8, 0xFF, 0xD9]);
  assert.ok(latin(out).includes('JFIF'), 'the JFIF header stays');
  const markers = plain(M.jpegSegments(out)).map((s) => s.marker);
  assert.deepEqual(markers, [0xE0, 0xDB, 0xC0, 0xC4, 0xDA]);
  // the image data after the start of scan is untouched
  const tail = (x) => latin(x.subarray(x.length - 7));
  assert.equal(tail(out), tail(b));
  assert.equal(M.stripMetadata(new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9])), null, 'no image data: not a JPEG to send');
});

test('preparePhoto: a JPEG with GPS EXIF goes up as two JPEGs with no EXIF, upright, at 2048 and 640', async () => {
  const M = loadScmedia();
  const picked = { name: 'IMG_0420.JPG', type: 'image/jpeg', size: 4_000_000, bytes: jpeg() };
  const seen = { bitmap: [], canvases: [], quality: [], closed: false };
  const env = {
    // orientation from the file: a 3000x4000 sensor image stored on its side comes back upright
    createImageBitmap: async (file, opts) => { seen.bitmap.push([file, opts]); return { width: 3000, height: 4000, close() { seen.closed = true; } }; },
    canvas: (w, h) => {
      const c = { width: w, height: h, getContext: () => ({ drawImage: (src, x, y, dw, dh) => seen.canvases.push([dw, dh]) }) };
      return c;
    },
    // the worst case: an encoder that copies the original's metadata into what it makes
    toBytes: async (c, q) => { seen.quality.push(q); return jpeg(); },
    blob: (bytes) => ({ bytes, type: 'image/jpeg' }),
  };
  const r = await M.preparePhoto(picked, env);
  assert.equal(seen.bitmap[0][0], picked);
  assert.equal(seen.bitmap[0][1].imageOrientation, 'from-image');
  assert.deepEqual(seen.canvases, [[1536, 2048], [480, 640]]);
  assert.ok(seen.closed);
  assert.deepEqual([r.kind, r.type, r.width, r.height], ['photo', 'image/jpeg', 1536, 2048]);
  for (const part of [r.file, r.thumb]) {
    assert.equal(part.type, 'image/jpeg');
    assert.deepEqual(plain(M.metadataOf(part.bytes)), { exif: false, gps: false, xmp: false, comment: false, other: false });
    for (const s of ['Exif', 'TestCam', 'shot at home']) assert.ok(!latin(part.bytes).includes(s), s);
  }
});

test('preparePhoto refuses what it cannot read, with the words the prompt gave', async () => {
  const M = loadScmedia();
  const base = { canvas: () => ({ getContext: () => ({ drawImage() {} }) }), toBytes: async () => jpeg(), blob: (b) => b };
  const want = { message: "This photo can't be read here. Share it as a JPEG and try again." };
  await assert.rejects(M.preparePhoto({}, { ...base, createImageBitmap: async () => { throw new Error('decode'); } }), (e) => (assert.deepEqual(plain(e), want), true));
  await assert.rejects(M.preparePhoto({}, { ...base, createImageBitmap: null }), (e) => (assert.deepEqual(plain(e), want), true));
  await assert.rejects(M.preparePhoto({}, { ...base, createImageBitmap: async () => ({ width: 0, height: 0 }) }), (e) => (assert.deepEqual(plain(e), want), true));
  await assert.rejects(M.preparePhoto({}, { ...base, createImageBitmap: async () => ({ width: 10, height: 10 }), toBytes: async () => new Uint8Array([1, 2, 3]) }),
    (e) => (assert.deepEqual(plain(e), want), true), 'an encoder that answers no JPEG');
  await assert.rejects(M.prepare({ name: 'a.webm', type: 'video/webm', size: 10 }, 100 * MB), (e) => /MP4 or MOV/.test(e.message));
});

test('the photos the seed puts on the site carry no EXIF and no GPS', () => {
  const M = loadScmedia();
  for (const name of mediaFilesOf(SC).filter((n) => n.endsWith('.jpg'))) {
    const meta = M.metadataOf(new Uint8Array(readFileSync(ROOT + 'public/media/' + name)));
    assert.ok(meta, name);
    assert.equal(meta.exif || meta.gps || meta.xmp, false, name);
  }
});

test('put: a plain PUT to the presigned https address with the signed type, progress as it goes, never a throw', async () => {
  const made = [];
  class XHR {
    constructor() { made.push(this); this.upload = {}; this.headers = {}; }
    open(method, url, async) { Object.assign(this, { method, url, async }); }
    setRequestHeader(k, v) { this.headers[k] = v; }
    send(body) {
      this.body = body;
      if (this.upload.onprogress) this.upload.onprogress({ lengthComputable: true, loaded: 5 });
      this.status = XHR.answer;
      if (this.status) this.onload(); else this.onerror();
    }
  }
  const M = loadScmedia({ XMLHttpRequest: XHR });
  const sliced = [];
  const blob = { type: '', size: 9, slice: (a, b, type) => (sliced.push([a, b, type]), { type, size: 9 }) };
  const progress = [];
  XHR.answer = 200;
  const ok = await M.put('https://vercel.com/api/blob/?pathname=media%2Fsep12%2Fx.mov', blob, 'video/quicktime', (n) => progress.push(n));
  assert.deepEqual(plain(ok), { ok: true, status: 200 });
  assert.equal(made[0].method, 'PUT');
  assert.deepEqual(made[0].headers, {}, 'no token, no header of our own');
  assert.deepEqual(sliced, [[0, 9, 'video/quicktime']], 'sent as the type that was signed');
  assert.equal(made[0].body.type, 'video/quicktime');
  assert.deepEqual(progress, [5]);
  XHR.answer = 403;
  assert.deepEqual(plain(await M.put('https://vercel.com/api/blob/?x', { type: 'image/jpeg', size: 1 }, 'image/jpeg')), { ok: false, status: 403 });
  XHR.answer = 0;
  assert.deepEqual(plain(await M.put('https://vercel.com/api/blob/?x', { type: 'image/jpeg', size: 1 }, 'image/jpeg')), { ok: false, status: 0 });
  const before = made.length;
  assert.deepEqual(plain(await M.put('http://vercel.com/api/blob/?x', blob, 'image/jpeg')), { ok: false, status: 0 });
  assert.equal(made.length, before, 'never anything but https');
  // no Blob library and no token in the browser
  for (const f of ['public/admin/media.js', 'public/admin/api.js', 'public/admin/admin.js', 'public/api.js', 'public/ui.js', 'public/gallery/gallery.js']) {
    const src = readFileSync(ROOT + f, 'utf8');
    assert.doesNotMatch(src, /@vercel\/blob|BLOB_READ_WRITE_TOKEN|vercel_blob_rw_|import\s*\(/, f);
  }
});

// ---------------------------------------------------------------- the server's readers

const photo = (over = {}) => ({
  request_id: RID, event: 'sep12', kind: 'photo', width: 2048, height: 1365,
  files: [{ role: 'file', type: 'image/jpeg', size: 400000 }, { role: 'thumb', type: 'image/jpeg', size: 40000 }], ...over,
});

test('readUpload: a photo is two JPEGs within the sizes; a video MP4 or MOV within the limit and a JPEG poster', () => {
  const limit = { videoMaxBytes: 100 * MB };
  const ok = readUpload(photo(), limit);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.fileBytes, 400000);
  assert.equal(ok.value.thumbBytes, 40000);
  assert.equal(readUpload(photo({ event: null }), limit).value.event, null);
  const v = readUpload({ ...photo(), kind: 'video', width: 1920, height: 1080, duration: 12.6,
    files: [{ role: 'thumb', type: 'image/jpeg', size: 9 }, { role: 'file', type: 'video/quicktime', size: 50 * MB }] }, limit);
  assert.equal(v.ok, true);
  assert.equal(v.value.fileType, 'video/quicktime');
  const no = (body, field) => {
    const r = readUpload(body, limit);
    assert.equal(r.ok, false, JSON.stringify(body));
    if (field) assert.equal(r.error.field, field);
    return r.error;
  };
  no(photo({ request_id: 'x' }), 'request_id');
  no(photo({ kind: 'audio' }), 'kind');
  no(photo({ event: 'Sep 12' }), 'event');
  no(photo({ width: 2049 }));
  no(photo({ width: 0 }));
  no(photo({ files: [{ role: 'file', type: 'image/jpeg', size: 1 }] }), 'files');
  no(photo({ files: [{ role: 'file', type: 'image/png', size: 1 }, { role: 'thumb', type: 'image/jpeg', size: 1 }] }), 'files');
  no(photo({ files: [{ role: 'file', type: 'image/jpeg', size: 1 }, { role: 'thumb', type: 'image/png', size: 1 }] }), 'files');
  no(photo({ files: [{ role: 'file', type: 'image/jpeg', size: 1 }, { role: 'file', type: 'image/jpeg', size: 1 }] }), 'files');
  no(photo({ files: [{ role: 'file', type: 'image/jpeg', size: 0 }, { role: 'thumb', type: 'image/jpeg', size: 1 }] }), 'files');
  assert.equal(no(photo({ files: [{ role: 'file', type: 'image/jpeg', size: 16 * MB }, { role: 'thumb', type: 'image/jpeg', size: 1 }] })).code, 'too_large');
  const video = (type, size) => ({ ...photo(), kind: 'video', width: 1920, height: 1080, duration: 10,
    files: [{ role: 'file', type, size }, { role: 'thumb', type: 'image/jpeg', size: 9 }] });
  assert.match(no(video('video/webm', 10)).message, /MP4 or MOV/);
  const big = no(video('video/mp4', 100 * MB + 1));
  assert.equal(big.code, 'too_large');
  assert.match(big.message, /bigger than 100 MB/);
  no({ ...video('video/mp4', 10), duration: 0 }, 'duration');
  assert.equal(readUpload(video('video/mp4', 150 * MB), { videoMaxBytes: 200 * MB }).ok, true);
});

test('readUpdate, readPlace, readFeature, readMediaQuery', () => {
  assert.deepEqual(readUpdate({ id: ID, caption: '  Finish  ', alt: '', visible: true, focus: '50% 24%', event: '' }).value,
    { id: ID, fields: { caption: 'Finish', alt: null, visible: true, focus: '50% 24%', event: null } });
  assert.equal(readUpdate({ id: ID }).ok, false, 'nothing to change');
  assert.equal(readUpdate({ id: ID, file_url: 'https://x' }).ok, false, 'no other key');
  assert.equal(readUpdate({ id: ID, uploaded_by: ID2 }).ok, false);
  assert.equal(readUpdate({ id: ID, alt: 'x'.repeat(161) }).error.field, 'alt');
  assert.equal(readUpdate({ id: ID, alt: 'x'.repeat(160) }).ok, true);
  assert.equal(readUpdate({ id: ID, credit: 'x'.repeat(61) }).error.field, 'credit');
  assert.equal(readUpdate({ id: ID, focus: '50%' }).error.field, 'focus');

  assert.deepEqual(readPlace({ list: 'home', ids: [ID, ID2] }).value, { list: 'home', event: null, ids: [ID, ID2] });
  assert.deepEqual(readPlace({ list: 'event', event: 'sep12', ids: [] }).value, { list: 'event', event: 'sep12', ids: [] });
  assert.equal(readPlace({ list: 'event', ids: [ID] }).error.field, 'event');
  assert.match(readPlace({ list: 'home', ids: [1, 2, 3, 4, 5].map((n) => `${n}${ID.slice(1)}`) }).error.message, /four photos at most/);
  assert.equal(readPlace({ list: 'gallery', ids: [ID, ID] }).ok, false, 'each once');
  assert.equal(readPlace({ list: 'hero', ids: [] }).ok, false);

  assert.deepEqual(readFeature({ id: ID, feature: 'drone' }).value, { id: ID, feature: 'drone' });
  assert.deepEqual(readFeature({ id: ID, feature: null }).value, { id: ID, feature: null });
  assert.equal(readFeature({ id: ID, feature: 'hero' }).ok, false);
  assert.equal(readFeature({ id: ID }).ok, false);

  assert.equal(readMediaQuery(new URL('https://x/?event=sep12')).value, 'sep12');
  assert.equal(readMediaQuery(new URL('https://x/')).value, null);
  assert.equal(readMediaQuery(new URL('https://x/?event=..%2F')).ok, false);
});

// ---------------------------------------------------------------- the confirm check

test('checkUploaded: missing, the wrong size, the wrong type, an address the site does not use', () => {
  const files = filesOf([
    { role: 'file', pathname: 'media/sep12/a.mp4', type: 'video/mp4', size: 1000 },
    { role: 'thumb', pathname: 'media/sep12/a-poster.jpg', type: 'image/jpeg', size: 10 },
  ]);
  const head = (p, size, contentType) => ({ url: BLOB + p.split('/').pop(), size, contentType });
  const good = [head(files[0].pathname, 1000, 'video/mp4'), head(files[1].pathname, 10, 'image/jpeg')];
  assert.deepEqual(checkUploaded(files, good), { ok: true, fileUrl: BLOB + 'a.mp4', thumbUrl: BLOB + 'a-poster.jpg' });
  assert.deepEqual(checkUploaded(files, [null, good[1]]), { ok: false, role: 'file', reason: 'missing' });
  assert.deepEqual(checkUploaded(files, [good[0], null]), { ok: false, role: 'thumb', reason: 'missing' });
  assert.deepEqual(checkUploaded(files, [{ ...good[0], size: 999 }, good[1]]), { ok: false, role: 'file', reason: 'size' });
  assert.deepEqual(checkUploaded(files, [{ ...good[0], size: 1001 }, good[1]]), { ok: false, role: 'file', reason: 'size' });
  assert.deepEqual(checkUploaded(files, [{ ...good[0], contentType: 'video/quicktime' }, good[1]]), { ok: false, role: 'file', reason: 'type' });
  assert.deepEqual(checkUploaded(files, [good[0], { ...good[1], contentType: 'text/html' }]), { ok: false, role: 'thumb', reason: 'type' });
  assert.equal(checkUploaded(files, [{ ...good[0], contentType: 'VIDEO/MP4; codecs=avc1' }, good[1]]).ok, true);
  assert.deepEqual(checkUploaded(files, [{ ...good[0], url: 'https://vercel.com/api/blob/a.mp4' }, good[1]]), { ok: false, role: 'file', reason: 'url' });
  assert.deepEqual(checkUploaded(files.slice(0, 1), good.slice(0, 1)), { ok: false, role: 'thumb', reason: 'missing' });
});

// ---------------------------------------------------------------- the storage meter and the settings

test('storageOf: "412 MB of 1,000 MB", a warning from 80%, full from 95%, and no limit', () => {
  assert.deepEqual(storageOf(412 * MB, 1000 * MB), { used_bytes: 412 * MB, limit_bytes: 1000 * MB, text: '412 MB of 1,000 MB', share: 0.412, warn: false, full: false });
  assert.equal(storageOf(800 * MB, 1000 * MB).warn, true);
  assert.equal(storageOf(800 * MB - 1, 1000 * MB).warn, false);
  assert.equal(storageOf(950 * MB, 1000 * MB).full, true);
  assert.equal(storageOf(949 * MB, 1000 * MB).full, false);
  assert.deepEqual(storageOf(5 * MB, null), { used_bytes: 5 * MB, limit_bytes: null, text: '5 MB (no limit set)', share: null, warn: false, full: false });
  assert.equal(megabytesText(1_234_567_890), '1,235 MB');
});

test('blobConfig and mediaHealth: the settings, and never the token in an answer', () => {
  const token = 'vercel_blob_rw_abc123_SecretPart0123';
  assert.deepEqual(blobConfig({}), { configured: false, auth: null, token: null, storageBytes: 1000 * MB, videoMaxBytes: 100 * MB });
  const on = blobConfig({ BLOB_READ_WRITE_TOKEN: token, MEDIA_STORAGE_MB: '0', MEDIA_VIDEO_MAX_MB: '250' });
  assert.deepEqual([on.configured, on.auth, on.storageBytes, on.videoMaxBytes], [true, 'token', null, 250 * MB]);
  assert.equal(blobConfig({ BLOB_READ_WRITE_TOKEN: 'nonsense' }).configured, false);
  assert.equal(blobConfig({ BLOB_READ_WRITE_TOKEN: token, MEDIA_STORAGE_MB: 'lots' }).storageBytes, 1000 * MB, 'not a number: the default');
  assert.equal(blobConfig({ BLOB_READ_WRITE_TOKEN: token, MEDIA_VIDEO_MAX_MB: '0' }).videoMaxBytes, 100 * MB, 'a video always has a ceiling');
  assert.deepEqual(mediaHealth({ BLOB_READ_WRITE_TOKEN: token }), { configured: true });
  assert.deepEqual(mediaHealth({}), { configured: false });
  assert.ok(!JSON.stringify(mediaHealth({ BLOB_READ_WRITE_TOKEN: token })).includes('Secret'));
});

test('vercelBlob: the SDK is asked for one pathname, one type, at most one size, PUT only; errors become codes', async () => {
  const calls = [];
  class BlobNotFoundError extends Error {}
  class BlobServiceRateLimited extends Error {}
  const sdk = {
    async issueSignedToken(o) { calls.push(['token', o]); return { validUntil: o.validUntil - 1000 }; },
    async presignUrl(s, o) { calls.push(['presign', o]); return { presignedUrl: 'https://vercel.com/api/blob/?pathname=x&vercel-blob-signature=s' }; },
    async head(p, o) {
      calls.push(['head', p, o]);
      if (p === 'gone') throw new BlobNotFoundError('The requested blob does not exist media/x');
      if (p === 'busy') throw new BlobServiceRateLimited('slow down media/x');
      return { url: BLOB + p, pathname: p, size: 3, contentType: 'image/jpeg', downloadUrl: 'x', uploadedAt: new Date() };
    },
    async del(list, o) { calls.push(['del', list, o]); },
  };
  const env = { BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_abc123_SecretPart0123' };
  const b = vercelBlob(env, async () => sdk);
  const now = Date.parse('2026-12-10T17:00:00Z');
  const r = await b.presignPut('media/sep12/x.jpg', { type: 'image/jpeg', size: 400000, now });
  assert.equal(r.url, 'https://vercel.com/api/blob/?pathname=x&vercel-blob-signature=s');
  assert.equal(r.valid_until, new Date(now + PUT_TTL_MS - 1000).toISOString());
  const [, tok] = calls[0];
  assert.deepEqual([tok.pathname, tok.operations, tok.allowedContentTypes, tok.maximumSizeInBytes, tok.validUntil, tok.token],
    ['media/sep12/x.jpg', ['put'], ['image/jpeg'], 400000, now + PUT_TTL_MS, env.BLOB_READ_WRITE_TOKEN]);
  const [, pre] = calls[1];
  assert.deepEqual([pre.operation, pre.access, pre.pathname, pre.allowedContentTypes, pre.maximumSizeInBytes, pre.addRandomSuffix],
    ['put', 'public', 'media/sep12/x.jpg', ['image/jpeg'], 400000, false]);
  assert.deepEqual(await b.head('media/sep12/x.jpg'), { url: BLOB + 'media/sep12/x.jpg', pathname: 'media/sep12/x.jpg', size: 3, contentType: 'image/jpeg' });
  assert.equal(await b.head('gone'), null, 'not there is null, not an error');
  await assert.rejects(b.head('busy'), (e) => e.code === 'blob_rate_limited');
  await b.del(['a', 'b']);
  assert.deepEqual(calls.at(-1)[1], ['a', 'b']);
  assert.equal(blobErrorCode(new BlobNotFoundError('x')), 'blob_not_found');
  assert.equal(blobErrorCode(new TypeError('fetch failed')), 'blob_unavailable');
  // the SDK is not even loaded until a call needs it
  let loaded = 0;
  vercelBlob(env, async () => { loaded += 1; return sdk; });
  assert.equal(loaded, 0);
});

// ---------------------------------------------------------------- what the portal and the public get

test('mediaItemOf: can_delete for owners always, for staff only their own upload that has never been shown', () => {
  const m = { id: ID, kind: 'photo', status: 'ready', visible: false, uploaded_by_id: 's1', shown_at: null };
  assert.equal(mediaItemOf(m, { id: 'o1', role: 'owner' }).can_delete, true);
  assert.equal(mediaItemOf(m, { id: 's1', role: 'staff' }).can_delete, true);
  assert.equal(mediaItemOf(m, { id: 's2', role: 'staff' }).can_delete, false);
  assert.equal(mediaItemOf({ ...m, visible: true }, { id: 's1', role: 'staff' }).can_delete, false);
  assert.equal(mediaItemOf({ ...m, shown_at: '2026-12-10T17:00:00Z' }, { id: 's1', role: 'staff' }).can_delete, false);
  assert.equal(mediaItemOf({ ...m, uploaded_by_id: null }, { id: 's1', role: 'staff' }).can_delete, false, 'a seeded item');
  assert.equal('uploaded_by_id' in mediaItemOf(m, { id: 'o1', role: 'owner' }), false, 'the id is not answered');
});

const publicRow = (over = {}) => ({
  id: ID, kind: 'photo', url: BLOB + 'a.jpg', thumb_url: BLOB + 'a-thumb.jpg', width: 2048, height: 1365, alt: 'Runners',
  caption: 'Start', note: null, date_label: 'Sep 12, 2026', credit: 'Pat', focus: '50% 24%', ...over,
});

test('/api/media: only the public keys, nothing about who uploaded, no status, no pathname; bad addresses dropped', async () => {
  const data = {
    home: [publicRow({ uploaded_by: 'Owner Test', changed_by: 'Staff Test', status: 'uploading', visible: false, file_pathname: 'media/x.jpg', request_id: RID })],
    gallery: [publicRow({ id: ID2, event: { slug: 'sep12', name: 'September Circuit', date: '2026-09-12', id: 'secret' } }), publicRow({ event: null }),
      publicRow({ url: 'https://evil.example.com/a.jpg' }), publicRow({ thumb_url: 'javascript:alert(1)' }), publicRow({ url: '/media/../.env' })],
    events: { sep12: [publicRow({ kind: 'video', duration: 13, url: '/media/reel.mp4', thumb_url: '/media/reel-poster.jpg' })], 'Bad Slug': [publicRow()] },
    reel: publicRow({ kind: 'video', duration: 13, url: '/media/reel.mp4', thumb_url: '/media/reel-poster.jpg' }),
    drone: null,
  };
  const res = await handleMedia(new Request('https://site.test/api/media'), async () => data);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const out = await res.json();
  const keys = ['id', 'kind', 'url', 'thumb_url', 'width', 'height', 'alt', 'caption', 'note', 'date_label', 'credit', 'focus'];
  assert.deepEqual(Object.keys(out.home[0]), keys);
  assert.deepEqual(Object.keys(out.gallery[0]), [...keys, 'event']);
  assert.deepEqual(out.gallery[0].event, { slug: 'sep12', name: 'September Circuit', date: '2026-09-12' });
  assert.equal(out.gallery.length, 2, 'items with an address the site does not use are dropped');
  assert.deepEqual(Object.keys(out.events), ['sep12']);
  assert.deepEqual(Object.keys(out.reel), [...keys, 'duration']);
  assert.equal(out.drone, null);
  for (const k of ['uploaded_by', 'changed_by', 'status', 'visible', 'pathname', 'request_id', 'Owner Test']) assert.ok(!JSON.stringify(out).includes(k), k);
  // the database down: a plain 500, no detail
  const down = await handleMedia(new Request('https://site.test/api/media'), async () => { throw Object.assign(new Error('x'), { code: '57014' }); });
  assert.equal(down.status, 500);
  assert.equal((await handleMedia(new Request('https://site.test/api/media', { method: 'POST' }), async () => data)).status, 405);
  assert.deepEqual(publicMediaOf(null), { home: [], gallery: [], events: {}, reel: null, drone: null });
});

test('public_media() reads only ready, visible items and none of the uploader columns (0009)', () => {
  const sql = readFileSync(ROOT + 'supabase/migrations/0009_media.sql', 'utf8');
  const fn = sql.slice(sql.indexOf('create function public.public_media()'), sql.indexOf('comment on function public.public_media()'));
  assert.match(fn, /where m\.status = 'ready' and m\.visible\b/);
  assert.doesNotMatch(fn, /uploaded_by|changed_by|request_id|first_shown_at|pathname|staff/);
  assert.match(fn, /e\.status <> 'draft'/, 'a draft event is never named');
});

// ---------------------------------------------------------------- the gallery page

test('the gallery groups by event, newest first, then the items on no event; and is not noindexed', () => {
  const window = {};
  vm.runInNewContext(readFileSync(ROOT + 'public/gallery/gallery.js', 'utf8'), { window, document: { querySelector: () => null } }, { filename: 'gallery.js' });
  const G = window.SCGALLERY;
  const e = (slug, date) => ({ slug, name: slug.toUpperCase(), date });
  const groups = plain(G.groupsOf([{ id: 1, event: e('feb22', '2026-02-22') }, { id: 2, event: null }, { id: 3, event: e('sep12', '2026-09-12') }, { id: 4, event: e('feb22', '2026-02-22') }]));
  assert.deepEqual(groups.map((g) => [g.slug, g.when, g.items.map((i) => i.id)]), [['sep12', 'Sep 12, 2026', [3]], ['feb22', 'Feb 22, 2026', [1, 4]], [null, '', [2]]]);
  assert.equal(G.isoOf('Feb 22, 2026'), '2026-02-22');
  assert.equal(G.esc('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
  const fallback = plain(G.fallbackItems(SC));
  assert.equal(fallback.length, SC.gallery.length);
  const html = readFileSync(ROOT + 'public/gallery/index.html', 'utf8');
  assert.doesNotMatch(html, /noindex|name="robots"/);
  assert.match(html, /href="\/"/, 'a way back home');
  const index = readFileSync(ROOT + 'public/index.html', 'utf8');
  assert.match(index, /href="\/gallery"[^>]*>Gallery</);
  assert.ok(index.indexOf('>Gallery<') < index.indexOf('>Team portal<'), 'Gallery comes before Team portal');
  assert.match(index, /See every photo and video/);
});

// ---------------------------------------------------------------- the seed

const sizes = Object.fromEntries(mediaFilesOf(SC).map((n) => [n, statSync(ROOT + 'public/media/' + n).size]));
const emptyState = () => ({
  pathnames: new Set(), events: new Map([['feb22', { id: 'e-feb22', max_position: 0 }], ['sep12', { id: 'e-sep12', max_position: 0 }],
    ['jan25', { id: 'e-jan25', max_position: 0 }], ['oct18', { id: 'e-oct18', max_position: 0 }]]),
  gallery_max: 0, home_taken: false, features: new Set(),
});
// what the table holds after a plan is applied
function applied(state, plan) {
  const s = { ...state, pathnames: new Set(state.pathnames), events: new Map(state.events), features: new Set(state.features) };
  for (const a of plan.add) {
    s.pathnames.add(a.row.file_pathname);
    if (a.row.gallery_position) s.gallery_max = Math.max(s.gallery_max, a.row.gallery_position);
    if (a.row.home_position) s.home_taken = true;
    if (a.row.feature) s.features.add(a.row.feature);
    if (a.slug) { const ev = s.events.get(a.slug); s.events.set(a.slug, { ...ev, max_position: Math.max(ev.max_position, a.row.event_position) }); }
  }
  return s;
}

test('seed-media: 15 photos and the reel, shown, with the home strip, the gallery, Feb 22, Sep 12 and the reel slot', () => {
  const plan = planMedia(SC, sizes, emptyState());
  assert.deepEqual(plan.missing, []);
  const photos = plan.add.filter((a) => a.row.kind === 'photo');
  const videos = plan.add.filter((a) => a.row.kind === 'video');
  assert.equal(photos.length, 15);
  assert.equal(videos.length, 1);
  for (const a of plan.add) {
    assert.equal(a.row.status, 'ready');
    assert.equal(a.row.visible, true);
    assert.equal(a.row.storage, 'site');
    assert.match(a.row.file_url, /^\/media\/[a-z0-9-]+\.(jpg|mp4)$/);
  }
  for (const a of photos) {
    assert.equal(a.row.thumb_url, a.row.file_url, 'a photo\'s thumbnail is the same file');
    assert.equal(a.row.credit, MEDIA_CREDIT);
    assert.equal(MEDIA_CREDIT, 'from the current Sunset Circuit gallery');
    assert.ok(a.row.alt, `${a.key} has alt text`);
  }
  const home = photos.filter((a) => a.row.home_position).sort((x, y) => x.row.home_position - y.row.home_position).map((a) => a.key);
  assert.deepEqual(home, ['c31', 'sep12-plank', 'c34', 's7-winners']);
  assert.deepEqual(HOME_ORDER, home);
  const gallery = plan.add.filter((a) => a.row.gallery_position).sort((x, y) => x.row.gallery_position - y.row.gallery_position).map((a) => a.key);
  assert.deepEqual(gallery, SC.gallery);
  const on = (slug) => plan.add.filter((a) => a.slug === slug).sort((x, y) => x.row.event_position - y.row.event_position).map((a) => a.key);
  assert.equal(on('feb22').length, 4);
  assert.deepEqual(on('feb22'), SC.past.feb22.photos);
  assert.deepEqual(on('sep12'), ['video:reel', 'sep12-plank'], 'the reel first, as the recap');
  assert.equal(videos[0].row.feature, 'reel');
  assert.ok(!plan.add.some((a) => a.row.feature === 'drone'), 'no drone video');
  assert.equal(videos[0].row.thumb_url, '/media/reel-poster.jpg');
});

test('seed-media: a second run changes nothing; existing places are left alone', () => {
  const first = planMedia(SC, sizes, emptyState());
  const after = applied(emptyState(), first);
  assert.deepEqual(planMedia(SC, sizes, after).add, []);
  // a table that already has items of its own: the seed goes after them and takes no taken slot
  const busy = { ...emptyState(), gallery_max: 7, home_taken: true, features: new Set(['reel']),
    events: new Map([...emptyState().events].map(([k, v]) => [k, k === 'sep12' ? { ...v, max_position: 3 } : v])) };
  const plan = planMedia(SC, sizes, busy);
  assert.ok(plan.add.every((a) => a.row.home_position == null));
  assert.ok(plan.add.every((a) => a.row.feature == null));
  assert.equal(Math.min(...plan.add.filter((a) => a.row.gallery_position).map((a) => a.row.gallery_position)), 8);
  assert.deepEqual(plan.add.filter((a) => a.slug === 'sep12').map((a) => a.row.event_position).sort(), [4, 5]);
  // the past events must be there first
  const none = { ...emptyState(), events: new Map() };
  assert.deepEqual(planMedia(SC, sizes, none).missing.sort(), ['feb22', 'sep12']);
});

test('seed-media --sql writes nothing: it runs with no settings at all and prints one transaction', () => {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  const r = spawnSync(process.execPath, [ROOT + 'scripts/seed-media.mjs', '--sql'], { env, cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.equal(r.stdout, mediaSql(SC, sizes));
  assert.match(r.stdout, /^begin;$/m);
  assert.match(r.stdout, /^commit;$/m);
  assert.match(r.stdout, /where not exists \(select 1 from public\.media as m where m\.file_pathname = v\.file_pathname\)/);
  assert.match(r.stdout, /pg_advisory_xact_lock\(hashtext\('public\.media'\)\)/);
  assert.doesNotMatch(r.stdout, /delete from|update public\.media|drop /i);
  const bad = spawnSync(process.execPath, [ROOT + 'scripts/seed-media.mjs', '--sql', '--dry-run'], { env, cwd: ROOT, encoding: 'utf8' });
  assert.equal(bad.status, 2);
  // the script prints keys and counts only
  const src = readFileSync(ROOT + 'scripts/seed-media.mjs', 'utf8');
  for (const l of src.split('\n').filter((x) => /console\.(log|error)|line\(/.test(x))) assert.doesNotMatch(l, /\.alt\b|\.caption\b|\.note\b|\.credit\b/, l.trim());
  assert.equal(mediaItemsOf(SC, sizes).length, 16);
});

// ---------------------------------------------------------------- what is written down, and the headers

test('0009: every audit row is built from ids, counts, kinds and field names, never words or file names', () => {
  const sql = readFileSync(ROOT + 'supabase/migrations/0009_media.sql', 'utf8');
  const inserts = [...sql.matchAll(/insert into public\.audit_log[\s\S]*?;/g)].map((m) => m[0]);
  assert.ok(inserts.length >= 8, `${inserts.length} audit inserts`);
  const allowed = new Set(['kind', 'event', 'bytes', 'event_id', 'fields', 'visible', 'list', 'count', 'was', 'feature', 'set', 'previous', 'storage', 'status', 'was_shown']);
  for (const ins of inserts) {
    const keys = [...ins.matchAll(/'([a-z_]+)',/g)].map((m) => m[1]).filter((k) => !/^media_|^event_deleted$|^media$|^event$/.test(k) || allowed.has(k));
    for (const k of keys) assert.ok(allowed.has(k), `audit key ${k} in: ${ins.slice(0, 80)}`);
    assert.doesNotMatch(ins, /\balt\b|caption|\bnote\b|credit|date_label|pathname|_url\b|focus|display_name|email/, ins.slice(0, 120));
  }
  // every change takes the media lock and writes its audit row in the same function
  for (const fn of ['admin_media_upload', 'admin_media_confirm', 'admin_media_update', 'admin_media_place', 'admin_media_feature', 'admin_media_delete', 'admin_media_clear']) {
    const at = sql.indexOf(`create function public.${fn}(`);
    assert.ok(at >= 0, fn);
    const body = sql.slice(at, sql.indexOf('$$;', at));
    assert.match(body, /pg_advisory_xact_lock\(hashtext\('public\.media'\)\)/, fn);
    assert.match(body, /insert into public\.audit_log/, fn);
    // the item's row: locked with for update, or by the delete itself
    assert.match(body, /for update|delete from public\.media/, `${fn} locks the item`);
  }
  assert.match(sql, /^begin;/m);
  assert.match(sql, /^commit;/m);
  assert.match(sql, /alter table public\.media enable row level security/);
  assert.doesNotMatch(sql, /drop table|drop column|create policy/i);
});

test('vercel.json: /gallery is served, the portal CSP gains only the Blob hosts and blob:, and nothing else changed', () => {
  const v = JSON.parse(readFileSync(ROOT + 'vercel.json', 'utf8'));
  assert.ok(v.rewrites.some((r) => r.source === '/gallery' && r.destination === '/gallery/index.html'));
  const csp = (src) => v.headers.filter((h) => h.source === src).flatMap((h) => h.headers).find((x) => x.key === 'Content-Security-Policy')?.value;
  const admin = csp('/admin');
  assert.equal(csp('/admin/(.*)'), admin);
  assert.match(admin, /img-src 'self' data: blob: https:\/\/\*\.public\.blob\.vercel-storage\.com;/);
  assert.match(admin, /media-src 'self' blob: https:\/\/\*\.public\.blob\.vercel-storage\.com;/);
  assert.match(admin, /connect-src 'self' https:\/\/vercel\.com;/);
  assert.match(admin, /script-src 'self';/);
  assert.ok(csp('/pay'));
  assert.doesNotMatch(csp('/pay'), /blob/, 'the pay page is unchanged');
  // the gallery is listed once the site launches: no rule of its own
  assert.ok(!v.headers.some((h) => /gallery/.test(h.source)));
  // eight functions
  const fns = readdirSync(ROOT + 'api').filter((f) => f.endsWith('.js'));
  assert.deepEqual(fns.sort(), ['admin.js', 'events.js', 'health.js', 'media.js', 'message.js', 'pay.js', 'register.js', 'results.js']);
});
