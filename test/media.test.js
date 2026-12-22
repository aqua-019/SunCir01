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
import { blobConfig, publicUrls, mediaHealth, blobErrorCode, vercelBlob, PUT_TTL_MS, MB } from '../lib/blob.js';
import { getDownloadUrl } from '@vercel/blob';
import { handleMedia } from '../api/media.js';
import { loadSiteData, planMedia, mediaItemsOf, mediaFilesOf, mediaSql, thumbsPlan, thumbsSql, HOME_ORDER, MEDIA_CREDIT } from '../lib/seed.js';
import { siteWindow, renderedPage } from './site-window.js';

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
  assert.match(c('notes.txt', 'text/plain', 5e6).error, /not a photo or a video/);
  for (const [name, type] of [['flyer.pdf', 'application/pdf'], ['flyer.PDF', '']]) {
    assert.match(c(name, type, 5e6).error, /^This is a PDF, not a photo or a video\. Save it as a picture/, 'a flyer often comes as a PDF (step 40)');
  }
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

test('preparePhoto: a transparent PNG logo comes out on white: each canvas is filled white before the photo is drawn', async () => {
  const M = loadScmedia();
  const picked = { name: 'logo.png', type: 'image/png', size: 40_000, bytes: new Uint8Array([0x89, 0x50, 0x4E, 0x47]) };
  const calls = [];
  const env = {
    createImageBitmap: async () => ({ width: 800, height: 400, close() {} }),
    canvas: (w, h) => {
      const ctx = {
        fillStyle: null,
        fillRect(x, y, fw, fh) { calls.push(['fill', ctx.fillStyle, x, y, fw, fh]); },
        drawImage() { calls.push(['draw']); },
      };
      return { width: w, height: h, getContext: () => ctx };
    },
    toBytes: async () => jpeg(),
    blob: (bytes) => ({ bytes, type: 'image/jpeg' }),
  };
  const r = await M.preparePhoto(picked, env);
  assert.equal(r.type, 'image/jpeg');
  assert.deepEqual(calls, [['fill', '#FFFFFF', 0, 0, 800, 400], ['draw'], ['fill', '#FFFFFF', 0, 0, 640, 320], ['draw']]);
});

test('preparePhoto: a JPEG with GPS EXIF goes up as two JPEGs with no EXIF, upright, at 2048 and 640', async () => {
  const M = loadScmedia();
  const picked = { name: 'IMG_0420.JPG', type: 'image/jpeg', size: 4_000_000, bytes: jpeg() };
  const seen = { bitmap: [], canvases: [], quality: [], closed: false };
  const env = {
    // orientation from the file: a 3000x4000 sensor image stored on its side comes back upright
    createImageBitmap: async (file, opts) => { seen.bitmap.push([file, opts]); return { width: 3000, height: 4000, close() { seen.closed = true; } }; },
    canvas: (w, h) => {
      const c = { width: w, height: h, getContext: () => ({ fillRect() {}, drawImage: (src, x, y, dw, dh) => seen.canvases.push([dw, dh]) }) };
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
  const base = { canvas: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }) }), toBytes: async () => jpeg(), blob: (b) => b };
  const want = { message: "This photo can't be read here. Share it as a JPEG and try again." };
  await assert.rejects(M.preparePhoto({}, { ...base, createImageBitmap: async () => { throw new Error('decode'); } }), (e) => (assert.deepEqual(plain(e), want), true));
  await assert.rejects(M.preparePhoto({}, { ...base, createImageBitmap: null }), (e) => (assert.deepEqual(plain(e), want), true));
  await assert.rejects(M.preparePhoto({}, { ...base, createImageBitmap: async () => ({ width: 0, height: 0 }) }), (e) => (assert.deepEqual(plain(e), want), true));
  await assert.rejects(M.preparePhoto({}, { ...base, createImageBitmap: async () => ({ width: 10, height: 10 }), toBytes: async () => new Uint8Array([1, 2, 3]) }),
    (e) => (assert.deepEqual(plain(e), want), true), 'an encoder that answers no JPEG');
  await assert.rejects(M.prepare({ name: 'a.webm', type: 'video/webm', size: 10 }, 100 * MB), (e) => /MP4 or MOV/.test(e.message));
});

// ---------------------------------------------------------------- the browser: getting a video ready (iOS WebKit)

// A stand-in <video> element and the browser parts prepareVideo uses, with a clock the test moves by hand. The test
// plays the browser: it fires loadedmetadata, loadeddata, seeked, timeupdate or error when it wants to.
function videoWorld({ rvfc = false, playAnswer = 'ok', toBytesFails = 0 } = {}) {
  let now = 0;
  let nextId = 1;
  const timers = [];
  const log = [];
  const page = new Set();
  const drawn = [];
  class StandInVideo {
    constructor() {
      Object.assign(this, { attrs: {}, style: {}, readyState: 0, videoWidth: 0, videoHeight: 0, duration: NaN, error: null, paused: true, t: 0, seeks: [], plays: 0, loads: 0, srcRemoved: false });
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    removeAttribute(k) { delete this.attrs[k]; if (k === 'src') this.srcRemoved = true; }
    load() { this.loads += 1; }
    play() {
      this.plays += 1; this.paused = false; log.push('play');
      return w.playAnswer === 'ok' ? Promise.resolve() : Promise.reject(Object.assign(new Error('refused'), { name: w.playAnswer }));
    }
    pause() { if (!this.paused) log.push('pause'); this.paused = true; }
    get currentTime() { return this.t; }
    set currentTime(t) { this.t = t; this.seeks.push(t); }
    fire(name) { log.push(name); const f = this['on' + name]; if (f) f.call(this, {}); }
    details(width = 1920, height = 1080, duration = 12.5, readyState = 1) {
      Object.assign(this, { videoWidth: width, videoHeight: height, duration, readyState });
      this.fire('loadedmetadata');
    }
    data() { this.readyState = 2; this.fire('loadeddata'); }
    fail(code) { this.error = { code }; this.fire('error'); }
  }
  if (rvfc) StandInVideo.prototype.requestVideoFrameCallback = function (cb) { this.frameCb = cb; return 1; };
  const env = {
    video: () => (w.v = new StandInVideo()),
    attach: (el) => { page.add(el); log.push('attach'); },
    detach: (el) => { page.delete(el); log.push('detach'); },
    objectUrl: () => { log.push('url'); return 'blob:https://portal.test/1'; },
    revokeUrl: (u) => log.push('revoke ' + u),
    later: (fn, ms) => { const id = nextId++; timers.push({ id, at: now + ms, fn }); return id; },
    cancel: (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    canvas: (width, height) => {
      const ctx = {
        fillStyle: null,
        drawImage(src) { log.push('draw'); drawn.push({ kind: src === w.v ? 'frame' : 'other', width, height }); },
        fillRect() { drawn.push({ kind: 'plain', width, height, colour: ctx.fillStyle }); },
      };
      return { width, height, getContext: () => ctx };
    },
    toBytes: async () => (w.toBytesFails-- > 0 ? null : jpeg()),
    blob: (bytes) => ({ type: 'image/jpeg', bytes }),
  };
  const w = {
    env, log, page, drawn, playAnswer, toBytesFails, v: null,
    // moves the clock on, running every timer that falls due, in order
    advance(ms) {
      now += ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        if (!timers.length || timers[0].at > now) break;
        timers.shift().fn();
      }
    },
    pending: () => timers.length,
    // everything put up for the check is taken down again
    tidy(M) {
      assert.equal(page.size, 0, 'the element left the page');
      assert.ok(log.includes('revoke blob:https://portal.test/1'), 'the file address was let go');
      assert.equal(w.v.srcRemoved, true, 'the element let go of the file');
      assert.equal(timers.length, 0, 'no timer left running');
    },
  };
  return w;
}
const MOV = { name: 'IMG_0412.MOV', type: '', size: 48 * MB };
const settle = () => new Promise((r) => setImmediate(r));
const NOTE_END = ', so it goes up with a plain dark poster.';

test('prepareVideo on iOS: the element is in the page, hidden, muted and inline, loaded, and seeks only once a picture is there', async () => {
  const M = loadScmedia();
  const w = videoWorld();
  const p = M.prepare(MOV, 100 * MB, w.env);
  const v = w.v;
  assert.ok(w.page.has(v), 'in the document while checking');
  assert.deepEqual(w.log.slice(0, 2), ['attach', 'url'], 'in the page before the file is given to it');
  assert.equal(v.src, 'blob:https://portal.test/1');
  assert.equal(v.loads, 1, 'load() is called');
  assert.equal(v.muted, true);
  assert.equal(v.playsInline, true);
  for (const a of ['muted', 'playsinline', 'webkit-playsinline']) assert.equal(v.attrs[a], '', a);
  assert.equal(v.attrs['aria-hidden'], 'true');
  assert.equal(v.attrs.style, undefined, 'no style attribute: the portal CSP would drop it');
  assert.deepEqual(plain(v.style), { position: 'fixed', left: '-10000px', top: '0', width: '2px', height: '2px', opacity: '0', pointerEvents: 'none' },
    'off-screen and invisible, set through element.style');
  v.details(1920, 1080, 12.5);
  assert.deepEqual(v.seeks, [], 'no seek with only the details: iOS ignores it and seeked never comes');
  v.data();
  assert.deepEqual(v.seeks, [1], 'the poster frame is about 1 second in');
  v.fire('seeked');
  const r = await p;
  assert.equal(r.kind, 'video');
  assert.equal(r.type, 'video/quicktime', 'a .MOV from the camera roll with no type');
  assert.deepEqual([r.width, r.height, r.duration, r.poster, r.note], [1920, 1080, 12.5, 'frame', null]);
  assert.equal(r.file, MOV, 'the video itself goes up as it is');
  assert.deepEqual(plain(w.drawn), [{ kind: 'frame', width: 1280, height: 720 }]);
  assert.equal(r.thumb.type, 'image/jpeg');
  assert.deepEqual(plain(M.metadataOf(r.thumb.bytes)), { exif: false, gps: false, xmp: false, comment: false, other: false });
  assert.equal(v.plays, 0, 'no play() needed');
  w.tidy();
});

test('prepareVideo: a picture already there with the details seeks at once; a short video seeks to its middle', async () => {
  const M = loadScmedia();
  const w = videoWorld();
  const p = M.prepareVideo(MOV, 'video/quicktime', w.env);
  w.v.details(1080, 1920, 1.2, 4);
  assert.deepEqual(w.v.seeks, [0.6]);
  w.v.fire('seeked');
  const r = await p;
  assert.deepEqual([r.width, r.height, r.poster], [1080, 1920, 'frame']);
  assert.deepEqual(plain(w.drawn), [{ kind: 'frame', width: 720, height: 1280 }]);
  w.tidy();
});

test('prepareVideo: seeked never fires, so after about 4 seconds it plays, takes the first timeupdate and pauses', async () => {
  const M = loadScmedia();
  const w = videoWorld();
  const p = M.prepareVideo(MOV, 'video/quicktime', w.env);
  w.v.details();
  w.v.data();
  w.advance(M.SEEK_WAIT_MS - 1);
  assert.equal(w.v.plays, 0, 'not yet');
  w.advance(1);
  assert.equal(M.SEEK_WAIT_MS, 4000);
  assert.equal(w.v.plays, 1, 'play() after 4 seconds without seeked');
  w.v.fire('timeupdate');
  const r = await p;
  assert.deepEqual([r.poster, r.note], ['frame', null]);
  assert.deepEqual(w.log.filter((x) => ['play', 'pause', 'draw'].includes(x)), ['play', 'pause', 'draw'], 'paused on the frame, then it is drawn');
  assert.deepEqual(plain(w.drawn), [{ kind: 'frame', width: 1280, height: 720 }]);
  w.tidy();
  w.v.fire('timeupdate');
  w.v.fire('seeked');
  assert.equal(w.drawn.length, 1, 'late events change nothing');
});

test('prepareVideo: with requestVideoFrameCallback, the first frame after play() is the poster', async () => {
  const M = loadScmedia();
  const w = videoWorld({ rvfc: true });
  const p = M.prepareVideo(MOV, 'video/quicktime', w.env);
  w.v.details();
  w.v.data();
  w.advance(M.SEEK_WAIT_MS);
  assert.equal(typeof w.v.frameCb, 'function', 'a frame callback is asked for');
  w.v.frameCb(0, {});
  const r = await p;
  assert.deepEqual([r.poster, r.note], ['frame', null]);
  assert.deepEqual(w.log.filter((x) => ['play', 'pause', 'draw'].includes(x)), ['play', 'pause', 'draw']);
  w.tidy();
});

test('prepareVideo: the first picture never loads, so after 8 seconds it plays for a frame', async () => {
  const M = loadScmedia();
  const w = videoWorld();
  const p = M.prepareVideo(MOV, 'video/quicktime', w.env);
  w.v.details();
  w.advance(M.DATA_WAIT_MS - 1);
  assert.equal(w.v.plays, 0);
  w.advance(1);
  assert.equal(M.DATA_WAIT_MS, 8000);
  assert.equal(w.v.plays, 1);
  assert.deepEqual(w.v.seeks, [], 'no seek without a picture');
  w.v.fire('timeupdate');
  const r = await p;
  assert.deepEqual([r.poster, r.note], ['frame', null]);
  w.tidy();
});

test('prepareVideo: no frame can be taken, so the video still goes up, with a plain dark poster and a note naming the steps', async () => {
  const M = loadScmedia();
  // play() refused after the seek stalled
  let w = videoWorld({ playAnswer: 'NotAllowedError' });
  let p = M.prepareVideo(MOV, 'video/quicktime', w.env);
  w.v.details();
  w.v.data();
  w.advance(4000);
  let r = await p;
  assert.equal(r.poster, 'plain');
  assert.equal(r.note, M.NO_FRAME + ' (seeking did not finish within 4 seconds, and playing was refused: NotAllowedError)' + NOTE_END);
  assert.equal(r.note, 'No preview frame could be taken (seeking did not finish within 4 seconds, and playing was refused: NotAllowedError), so it goes up with a plain dark poster.');
  assert.deepEqual([r.width, r.height, r.duration, r.file], [1920, 1080, 12.5, MOV], 'the details are the video\'s own');
  assert.deepEqual(plain(w.drawn), [{ kind: 'plain', width: 640, height: 360, colour: '#0E121B' }], 'a plain dark JPEG, no frame');
  assert.equal(r.thumb.type, 'image/jpeg');
  assert.equal(M.metadataOf(r.thumb.bytes).exif, false);
  w.tidy();

  // the first picture never came, and playing gave nothing either
  w = videoWorld();
  p = M.prepareVideo(MOV, 'video/quicktime', w.env);
  w.v.details();
  w.advance(8000);
  w.advance(M.PLAY_WAIT_MS);
  r = await p;
  assert.equal(r.note, 'No preview frame could be taken (the first picture did not load within 8 seconds, and playing gave no picture within 4 seconds)' + NOTE_END);
  w.tidy();

  // a frame came, but it could not be copied to a JPEG
  w = videoWorld({ toBytesFails: 1 });
  p = M.prepareVideo(MOV, 'video/quicktime', w.env);
  w.v.details();
  w.v.data();
  w.v.fire('seeked');
  r = await p;
  assert.equal(r.note, 'No preview frame could be taken (the frame could not be copied)' + NOTE_END);
  assert.deepEqual(plain(w.drawn).map((d) => d.kind), ['frame', 'plain']);
  w.tidy();

  // not even a plain poster: refused with Try again, and it never says "can't be played"
  w = videoWorld({ toBytesFails: 2 });
  p = M.prepareVideo(MOV, 'video/quicktime', w.env);
  w.v.details();
  w.v.data();
  w.v.fire('seeked');
  await assert.rejects(p, (e) => {
    assert.match(e.message, /^No preview frame could be taken \(the frame could not be copied\), and no plain poster could be made either\. Try again\.$/);
    assert.deepEqual([e.step, e.retry], ['plain', true]);
    return true;
  });
  w.tidy();
});

test('prepareVideo says "can\'t be played" only for an error from the element or details with no size or length, and names the step', async () => {
  const M = loadScmedia();
  const fix = ' Export a web version (MP4, 1080p) and try again.';
  const cases = [
    ['error before the details', (v) => v.fail(4), "This video can't be played here (error 4, format not supported, while reading its details)." + fix, 'details'],
    ['no picture size', (v) => v.details(0, 0, 10), "This video can't be played here (its details give no picture size)." + fix, 'details'],
    ['no length', (v) => v.details(1920, 1080, NaN), "This video can't be played here (its details give no length)." + fix, 'details'],
    ['an endless length', (v) => v.details(1920, 1080, Infinity), "This video can't be played here (its details give no length)." + fix, 'details'],
    ['error while loading the first picture', (v) => { v.details(); v.fail(3); }, "This video can't be played here (error 3, could not decode, while loading its first picture)." + fix, 'data'],
    ['error while seeking', (v) => { v.details(); v.data(); v.fail(3); }, "This video can't be played here (error 3, could not decode, while seeking to the poster frame)." + fix, 'seek'],
    ['error while playing', (v, w) => { v.details(); v.data(); w.advance(4000); v.fail(2); }, "This video can't be played here (error 2, network error, while playing for the poster frame)." + fix, 'play'],
    ['an error with no code', (v) => v.fire('error'), "This video can't be played here (an error, while reading its details)." + fix, 'details'],
  ];
  for (const [name, act, message, step] of cases) {
    const w = videoWorld();
    const p = M.prepareVideo(MOV, 'video/quicktime', w.env);
    act(w.v, w);
    await assert.rejects(p, (e) => (assert.deepEqual(plain(e), { message, step, retry: false }, name), true));
    w.tidy();
  }
  assert.equal(M.UNPLAYABLE, "This video can't be played here");
});

test('prepareVideo: a file the browser cannot open is not "can\'t be played" either', async () => {
  const M = loadScmedia();
  const w = videoWorld();
  w.env.objectUrl = () => { throw new Error('no'); };
  await assert.rejects(M.prepareVideo(MOV, 'video/quicktime', w.env), (e) => {
    assert.deepEqual(plain(e), { message: 'This video could not be opened here (while reading its details). Try again, or export a web version (MP4, 1080p).', step: 'details', retry: true });
    return true;
  });
  assert.equal(w.page.size, 0, 'the element left the page');
});

test('prepareVideo: details that never come are not "can\'t be played": their own message, with Try again', async () => {
  const M = loadScmedia();
  const w = videoWorld();
  const p = M.prepareVideo(MOV, 'video/quicktime', w.env);
  w.advance(M.VIDEO_WAIT_MS - 1);
  w.advance(1);
  await assert.rejects(p, (e) => {
    assert.equal(e.message, "This video's details could not be read here (nothing came within 20 seconds). Try again, or export a web version (MP4, 1080p).");
    assert.doesNotMatch(e.message, /can't be played/);
    assert.deepEqual([e.step, e.retry], ['details', true]);
    return true;
  });
  w.tidy();
});

test('no portal script sets a style attribute: the portal CSP has no \'unsafe-inline\' for styles and would drop it', () => {
  for (const f of ['public/admin/admin.js', 'public/admin/dom.js', 'public/admin/portal.js', 'public/admin/portal-today.js',
    'public/admin/portal-overview.js', 'public/admin/portal-help.js',
    'public/admin/portal-email.js', 'public/admin/portal-event.js', 'public/admin/portal-details.js', 'public/admin/portal-results.js',
    'public/admin/portal-media.js', 'public/admin/portal-team.js', 'public/admin/media.js', 'public/admin/entrants.js',
    'public/admin/api.js', 'public/admin/signups.js', 'public/admin/portal-signups.js', 'public/admin/portal-messages.js',
    'public/admin/portal-volunteers.js']) {
    const src = readFileSync(ROOT + f, 'utf8');
    assert.doesNotMatch(src, /setAttribute\(\s*['"]style['"]/, f);
    assert.doesNotMatch(src, /\bh\('[a-z0-9]+', \{[^}]*\bstyle:/, f + ': a style attribute through h()');
  }
});

test('the portal shows the poster note and offers Try again only when the video step says so', () => {
  const src = readFileSync(ROOT + 'public/admin/portal-media.js', 'utf8');
  assert.match(src, /upFail\(u, \(err && err\.message\) \|\| M\.UNREADABLE, !!\(err && err\.retry\)\)/);
  assert.match(src, /u\.prepared && u\.prepared\.note \? h\('p', \{ class: 'hint', text: u\.prepared\.note \}\)/, 'in the queue while it goes up');
  assert.match(src, /' is uploaded\. ' \+ \(u\.prepared && u\.prepared\.note \? u\.prepared\.note/, 'and when it is done');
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
  for (const f of ['public/admin/media.js', 'public/admin/api.js', 'public/admin/admin.js', 'public/admin/dom.js', 'public/admin/portal.js', 'public/admin/portal-overview.js',
    'public/admin/portal-today.js', 'public/admin/portal-help.js', 'public/admin/portal-email.js', 'public/admin/portal-event.js', 'public/admin/portal-details.js', 'public/admin/portal-results.js',
    'public/admin/portal-media.js', 'public/admin/portal-team.js', 'public/admin/signups.js', 'public/admin/portal-signups.js',
    'public/admin/portal-messages.js', 'public/admin/portal-volunteers.js',
    'public/api.js', 'public/ui.js', 'public/gallery/gallery.js']) {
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
  // step 40: an event's flyers, three at most
  assert.deepEqual(readPlace({ list: 'flyers', event: 'dec19', ids: [ID2, ID] }).value, { list: 'flyers', event: 'dec19', ids: [ID2, ID] });
  assert.deepEqual(readPlace({ list: 'flyers', event: 'dec19', ids: [] }).value.ids, []);
  assert.equal(readPlace({ list: 'flyers', ids: [ID] }).error.field, 'event');
  assert.match(readPlace({ list: 'flyers', event: 'dec19', ids: [1, 2, 3, 4].map((n) => `${n}${ID.slice(1)}`) }).error.message, /three flyers at most/);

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

test('publicUrls: a stored file\'s public address, from the token\'s name or the store\'s id; none when uploading is off', () => {
  const want = ['https://abc123.public.blob.vercel-storage.com/media/site/x.jpg'];
  assert.deepEqual(publicUrls(['media/site/x.jpg'], { BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_ABC123_SecretPart0123' }), want);
  assert.deepEqual(publicUrls(['media/site/x.jpg'], { BLOB_STORE_ID: 'store_ABC123' }), want);
  assert.deepEqual(publicUrls(['media/site/x.jpg'], {}), []);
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
  assert.equal(res.headers.get('cache-control'), 'public, max-age=0, must-revalidate', 'step 19: kept by the CDN');
  assert.equal(res.headers.get('vercel-cdn-cache-control'), 'public, max-age=60, stale-while-revalidate=300, stale-if-error=86400');
  assert.equal(res.headers.get('vercel-cache-tag'), 'media');
  const asked = await handleMedia(new Request('https://site.test/api/media?v=2'), async () => data);
  assert.equal(asked.headers.get('cache-control'), 'no-store', 'any query string: never stored');
  assert.equal(asked.headers.get('vercel-cache-tag'), null);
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
  assert.equal(down.headers.get('cache-control'), 'no-store', 'an error is never stored');
  assert.equal(down.headers.get('vercel-cache-tag'), null);
  assert.equal((await handleMedia(new Request('https://site.test/api/media', { method: 'POST' }), async () => data)).status, 405);
  assert.deepEqual(publicMediaOf(null), { home: [], gallery: [], events: {}, flyers: {}, reel: null, drone: null });
});

test('/api/media (step 40): an event\'s flyers in order, each with the address that makes the browser save it', () => {
  const flyer = (over = {}) => { const m = publicRow(over); return { ...m, download_url: m.url + '?download=1', ...over }; };
  const site = { url: '/media/reel-poster.jpg', thumb_url: '/media/reel-poster.jpg' };
  const out = publicMediaOf({
    flyers: {
      dec19: [flyer({ event_id: RID, flyer_position: 1 }), flyer({ id: ID2, ...site, download_url: site.url })],
      jan09: [
        flyer({ kind: 'video' }), flyer({ url: 'https://evil.example.com/a.jpg' }), publicRow(),
        flyer({ download_url: 'https://evil.example.com/a.jpg?download=1' }), flyer({ download_url: BLOB + 'b.jpg?download=1' }), flyer({ ...site }),
      ],
      feb06: [flyer(), flyer(), flyer(), flyer()],
      'Bad Slug': [flyer()],
      mar06: 'no list',
    },
  }).flyers;
  assert.deepEqual(Object.keys(out), ['dec19', 'jan09', 'feb06', 'mar06']);
  assert.deepEqual(out.dec19.map((m) => [m.id, m.download_url]), [[ID, BLOB + 'a.jpg?download=1'], [ID2, site.url]], 'a file in Blob, and one the site serves');
  assert.equal(out.dec19[0].download_url, getDownloadUrl(BLOB + 'a.jpg'), 'as Vercel Blob makes it');
  assert.deepEqual(Object.keys(out.dec19[0]), ['id', 'kind', 'url', 'thumb_url', 'width', 'height', 'alt', 'caption', 'note', 'date_label', 'credit', 'focus', 'download_url']);
  assert.deepEqual(out.jan09, [], 'a video, another site, no download address, or one that is not its own file\'s: left out');
  assert.equal(out.feb06.length, 3);
  assert.deepEqual(out.mar06, []);
  // before 0018 public_media() has no flyers: none, and the rest as it was
  assert.deepEqual(publicMediaOf({ home: [publicRow()] }).flyers, {});
});

test('public_media() reads only ready, visible items and none of the uploader columns (0009)', () => {
  const sql = readFileSync(ROOT + 'supabase/migrations/0009_media.sql', 'utf8');
  const fn = sql.slice(sql.indexOf('create function public.public_media()'), sql.indexOf('comment on function public.public_media()'));
  assert.match(fn, /where m\.status = 'ready' and m\.visible\b/);
  assert.doesNotMatch(fn, /uploaded_by|changed_by|request_id|first_shown_at|pathname|staff/);
  assert.match(fn, /e\.status <> 'draft'/, 'a draft event is never named');
});

// ---------------------------------------------------------------- the gallery page

test('the gallery groups by event, newest first, then the items on no event; and is not noindexed', async () => {
  const window = siteWindow('gallery');
  vm.runInNewContext(readFileSync(ROOT + 'public/gallery/gallery.js', 'utf8'), { window, document: { querySelector: () => null } }, { filename: 'gallery.js' });
  const G = window.SCGALLERY;
  const e = (slug, date) => ({ slug, name: slug.toUpperCase(), date });
  const groups = plain(G.groupsOf([{ id: 1, event: e('feb22', '2026-02-22') }, { id: 2, event: null }, { id: 3, event: e('sep12', '2026-09-12') }, { id: 4, event: e('feb22', '2026-02-22') }]));
  assert.deepEqual(groups.map((g) => [g.slug, g.when, g.items.map((i) => i.id)]), [['sep12', 'Sep 12, 2026', [3]], ['feb22', 'Feb 22, 2026', [1, 4]], [null, '', [2]]]);
  assert.equal(G.isoOf('Feb 22, 2026'), '2026-02-22');
  assert.equal(G.esc('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
  const fallback = plain(G.fallbackItems(SC));
  assert.equal(fallback.length, SC.gallery.length);
  const html = await renderedPage('gallery');
  assert.doesNotMatch(html, /noindex|name="robots"/);
  assert.match(html, /href="\/"/, 'a way back home');
  const index = await renderedPage('home');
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
    // step 17: a photo's thumbnail is its 640 px copy in public/media/thumbs (before, the photo itself)
    assert.equal(a.row.thumb_url, a.row.file_url.replace('/media/', '/media/thumbs/'));
    assert.equal(a.row.thumb_pathname, a.row.file_pathname.replace('media/', 'media/thumbs/'));
    assert.equal(a.row.thumb_bytes, statSync(ROOT + 'public' + a.row.thumb_url).size);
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

// ---------------------------------------------------------------- seed-media --thumbs (step 17)

// The table as step 9's seed made it: each photo's thumbnail the photo itself.
const asSeededBefore = () => mediaItemsOf(SC, sizes).map((i, n) => ({ id: `m-${n}`, storage: 'site', file_pathname: i.row.file_pathname,
  file_url: i.row.file_url, thumb_url: i.row.kind === 'photo' ? i.row.file_url : i.row.thumb_url }));

test('the thumbnails: one per seed photo, 640 px on the long side, beside the photo in public/media/thumbs', () => {
  const photos = Object.keys(SC.photos);
  assert.equal(photos.length, 15);
  assert.deepEqual(readdirSync(ROOT + 'public/media/thumbs').sort(), photos.map((k) => SC.photos[k].src.replace('media/', '')).sort());
  for (const k of photos) {
    const p = SC.photos[k];
    assert.equal(p.thumb, p.src.replace('media/', 'media/thumbs/'));
    const jpg = readFileSync(ROOT + 'public/' + p.thumb);
    // the frame's size from the JPEG's SOF marker
    let at = 2;
    while (at < jpg.length && !(jpg[at] === 0xff && jpg[at + 1] >= 0xc0 && jpg[at + 1] <= 0xc2)) at += 2 + jpg.readUInt16BE(at + 2);
    const h = jpg.readUInt16BE(at + 5);
    const w = jpg.readUInt16BE(at + 7);
    assert.equal(Math.max(w, h), 640, k);
    assert.equal(Math.round((w / h) * 100), Math.round((p.w / p.h) * 100), `${k} keeps its shape`);
    assert.ok(jpg.length < statSync(ROOT + 'public/' + p.src).size, `${k}'s thumbnail is smaller`);
  }
});

test('seed-media --thumbs: points each photo still using itself at its thumbnail, and nothing else', () => {
  const rows = asSeededBefore();
  const plan = thumbsPlan(SC, sizes, rows);
  assert.equal(plan.change.length, 15);
  assert.equal(plan.kept, 0);
  for (const c of plan.change) {
    assert.deepEqual(Object.keys(c.row).sort(), ['thumb_bytes', 'thumb_pathname', 'thumb_url']);
    const r = rows.find((x) => x.id === c.id);
    assert.equal(c.row.thumb_url, r.file_url.replace('/media/', '/media/thumbs/'));
  }
  assert.ok(!plan.change.some((c) => c.key === 'video:reel'), 'the reel keeps its poster');
  // a second run changes nothing
  const after = rows.map((r) => { const c = plan.change.find((x) => x.id === r.id); return c ? { ...r, thumb_url: c.row.thumb_url } : r; });
  assert.deepEqual(thumbsPlan(SC, sizes, after), { change: [], kept: 15 });
  // a thumbnail changed by hand, a row on Blob and a photo the table does not have are left alone
  const mixed = rows.filter((r) => r.file_pathname !== 'media/a01.jpg')
    .map((r) => (r.file_pathname === 'media/c31.jpg' ? { ...r, thumb_url: '/media/c34.jpg' } : r.file_pathname === 'media/c42.jpg' ? { ...r, storage: 'blob' } : r));
  const p2 = thumbsPlan(SC, sizes, mixed);
  assert.equal(p2.change.length, 12);
  assert.equal(p2.kept, 2);
});

test('seed-media --thumbs --sql: one transaction that only touches rows still as the seed made them', () => {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  const r = spawnSync(process.execPath, [ROOT + 'scripts/seed-media.mjs', '--thumbs', '--sql'], { env, cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, thumbsSql(SC, sizes));
  assert.match(r.stdout, /^begin;$/m);
  assert.match(r.stdout, /^commit;$/m);
  assert.match(r.stdout, /pg_advisory_xact_lock\(hashtext\('public\.media'\)\)/);
  assert.match(r.stdout, /where m\.storage = 'site' and m\.file_pathname = v\.file_pathname and m\.thumb_url = m\.file_url;/);
  assert.match(r.stdout, /set thumb_pathname = v\.thumb_pathname, thumb_url = v\.thumb_url, thumb_bytes = v\.thumb_bytes\n/);
  assert.doesNotMatch(r.stdout, /insert into|delete from|drop /i);
  assert.equal((r.stdout.match(/'media\/thumbs\//g) || []).length, 15);
  const bad = spawnSync(process.execPath, [ROOT + 'scripts/seed-media.mjs', '--thumbs', '--sql', '--dry-run'], { env, cwd: ROOT, encoding: 'utf8' });
  assert.equal(bad.status, 2);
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
  assert.ok(v.rewrites.some((r) => r.source === '/gallery' && r.destination === '/api/page?p=gallery'));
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
  // nine functions (step 11 added page.js)
  const fns = readdirSync(ROOT + 'api').filter((f) => f.endsWith('.js'));
  assert.deepEqual(fns.sort(), ['admin.js', 'events.js', 'health.js', 'media.js', 'message.js', 'page.js', 'pay.js', 'register.js', 'results.js']);
});
