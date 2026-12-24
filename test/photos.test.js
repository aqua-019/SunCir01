// public/shared/photos.js (step 38): the address of a photo's AVIF or WebP copy, the srcset and sizes of each place a
// photo is drawn, and the way back to the original. vercel.json's images must allow exactly what it writes, no more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as photos from '../public/shared/photos.js';
import { imageFor } from '../scripts/dev-server.mjs';
import { THUMB_MAX_SIDE, POSTER_MAX_SIDE, PHOTO_MAX_SIDE } from '../lib/media.js';
import { render } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';
import { SHARED } from './site-window.js';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const VERCEL = JSON.parse(read('vercel.json'));
const BLOB = 'https://abc123xyz.public.blob.vercel-storage.com/media/site/20261222-a1b2-thumb.jpg';
const ask = (address) => imageFor(VERCEL.images, new URL(address, 'https://sunset-circuit.test').searchParams);
// "address 384w, address 640w" -> [[address, 384], [address, 640]]
const parts = (srcset) => srcset.split(', ').map((s) => [s.split(' ')[0], Number(s.split(' ')[1].replace('w', ''))]);
const asked = (srcset) => parts(srcset).map(([a, w]) => [Number(new URL(a, 'https://x.test').searchParams.get('w')), w]);

// ---------------------------------------------------------------- vercel.json

test('vercel.json: the sizes, one quality, AVIF first, a month at least, and only this site\'s photos and Blob\'s', () => {
  assert.deepEqual(VERCEL.images, {
    sizes: [...photos.WIDTHS], qualities: [photos.QUALITY], formats: ['image/avif', 'image/webp'], minimumCacheTTL: 31 * 24 * 3600,
    localPatterns: [{ pathname: '^/media/.*\\.jpg$', search: '' }],
    remotePatterns: [{ protocol: 'https', hostname: '^[a-z0-9]+\\.public\\.blob\\.vercel-storage\\.com$', pathname: '^/media/.*\\.jpg$', search: '' }],
  });
  // the search engines' rule is still the first header rule
  assert.deepEqual(VERCEL.headers[0], { source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] });
});

test('the long side of each file is the one lib/media.js holds uploads to', () => {
  assert.deepEqual({ ...photos.FILES }, { thumb: THUMB_MAX_SIDE, poster: POSTER_MAX_SIDE, full: PHOTO_MAX_SIDE });
});

// ---------------------------------------------------------------- the address

test('the address: a file of this site or of the photo store, encoded, at a listed width', () => {
  assert.equal(photos.address('/media/thumbs/c31.jpg', 640), '/_vercel/image?url=%2Fmedia%2Fthumbs%2Fc31.jpg&w=640&q=75');
  assert.equal(photos.address('media/a20.jpg', 384), '/_vercel/image?url=%2Fmedia%2Fa20.jpg&w=384&q=75', 'as data.js and the templates write it');
  assert.equal(photos.address(BLOB, 1280), '/_vercel/image?url=' + encodeURIComponent(BLOB) + '&w=1280&q=75');
  for (const w of [0, 100, 641, '640', undefined]) assert.equal(photos.address('/media/a20.jpg', w), null, String(w));
  assert.deepEqual(ask(photos.address('/media/a20.jpg', 384)), { path: '/media/a20.jpg' });
  assert.equal(ask(photos.address(BLOB, 2048)).remote.href, BLOB);
});

test('any other address is refused, and vercel.json refuses it too', () => {
  for (const src of [
    'https://example.com/media/a.jpg', 'http://abc.public.blob.vercel-storage.com/media/a.jpg', '//example.com/media/a.jpg',
    'https://abc.public.blob.vercel-storage.com.example.com/media/a.jpg', 'https://abc.private.blob.vercel-storage.com/media/a.jpg',
    'https://abc.public.blob.vercel-storage.com/other/a.jpg', 'https://user@abc.public.blob.vercel-storage.com/media/a.jpg',
    '/media/../api/health', '/media/reel.mp4', '/media/a.jpg?x=1', '/api/media', '/other/a.jpg', 'blob:https://x/1', 'data:image/jpeg;base64,AA', '', null, undefined, 7,
  ]) {
    assert.equal(photos.source(src), null, String(src));
    assert.equal(photos.address(src, 640), null, String(src));
    assert.equal(photos.cover(src, 'tile', 1280, 960), null, String(src));
    assert.equal(photos.viewer(src, 1280, 960), null, String(src));
    if (typeof src === 'string') assert.equal(photos.poster(src), src, 'a poster stays what it was: ' + src);
  }
  for (const src of ['https://example.com/media/a.jpg', 'https://abc.public.blob.vercel-storage.com/other/a.jpg', '/api/media', '/media/reel.mp4', '/media/a.jpg?x=1', '//example.com/media/a.jpg']) {
    assert.deepEqual(imageFor(VERCEL.images, new URLSearchParams({ url: src, w: '640', q: '75' })), { status: 400 }, src);
  }
});

// ---------------------------------------------------------------- srcset and sizes

test('srcset: every width under the file\'s own and the one that holds it whole, each named by the pixels that come back', () => {
  // a thumbnail: 640 on its long side
  assert.deepEqual(asked(photos.cover('/media/thumbs/a.jpg', 'tile', 1280, 960).srcset), [[384, 384], [640, 640]]);
  assert.deepEqual(asked(photos.cover('/media/thumbs/a.jpg', 'tile', 960, 1280).srcset), [[384, 384], [640, 480]], 'an upright one is 480 wide');
  // a full photo, and one smaller than the smallest width
  assert.deepEqual(asked(photos.cover('/media/a.jpg', 'crew', 1280, 960).srcset), [[384, 384], [640, 640], [1280, 1280]]);
  assert.deepEqual(asked(photos.viewer(BLOB, 2048, 1536).srcset), [[384, 384], [640, 640], [1280, 1280], [2048, 2048]]);
  assert.deepEqual(asked(photos.viewer(BLOB, 300, 200).srcset), [[384, 300]]);
  // a video's poster is a larger file than a photo's thumbnail
  assert.deepEqual(asked(photos.cover('/media/reel-poster.jpg', 'tile', 1920, 1080, true).srcset), [[384, 384], [640, 640], [1280, 1280]]);
});

test('sizes: the box\'s width, and as much more as a photo wider than its box is cut', () => {
  const sizes = (place, w, h) => photos.cover('/media/thumbs/a.jpg', place, w, h).sizes;
  assert.equal(sizes('tile', 1280, 960), '(min-width: 701px) 286px, 50vw', 'the box\'s own shape: nothing cut');
  assert.equal(sizes('tile', 960, 1280), '(min-width: 701px) 286px, 50vw', 'taller than the box: its width fits');
  assert.equal(sizes('strip', 1280, 960), '(min-width: 901px) 477px, 84vw', '4:3 in an upright 4:5 box');
  assert.equal(sizes('strip', 960, 1280), '(min-width: 901px) 286px, 50vw');
  assert.equal(sizes('picker', 1280, 960), '200px');
  // a photo with no size on record is taken for a landscape 3:2, at the file's largest
  const unknown = photos.cover('/media/thumbs/a.jpg', 'tile', null, undefined);
  assert.deepEqual([unknown.sizes, asked(unknown.srcset)], ['(min-width: 701px) 322px, 57vw', [[384, 384], [640, 640]]]);
  assert.equal(photos.cover('/media/a.jpg', 'nowhere', 1280, 960), null, 'a place not on the list draws the original');
});

test('shown whole: sizes is the width it is drawn at, never more than the file has; without a size, the original', () => {
  assert.equal(photos.viewer('/media/a.jpg', 1280, 960).sizes, 'min(100vw - 24px, 1200px, (100vh - 210px) * 1.3333, 1280px)');
  assert.equal(photos.logo('/media/thumbs/a.jpg', 800, 400).sizes, '162px');
  assert.equal(photos.logo('/media/thumbs/a.jpg', 40, 40).sizes, '40px', 'a small logo is not stretched');
  assert.equal(photos.logo('/media/thumbs/a.jpg', 2000, 200).sizes, '380px');
  assert.equal(photos.viewer('/media/a.jpg', null, null), null);
  assert.equal(photos.logo('/media/a.jpg', 0, 10), null);
});

test('every place writes only addresses vercel.json allows', () => {
  for (const place of Object.keys(photos.PLACES)) {
    for (const src of ['/media/thumbs/a.jpg', BLOB]) for (const [w, h] of [[2048, 1365], [1365, 2048], [null, null]]) {
      for (const [address] of parts(photos.cover(src, place, w, h).srcset)) assert.equal(ask(address).status, undefined, place + ' ' + address);
    }
  }
  assert.equal(ask(photos.poster('/media/reel-poster.jpg')).path, '/media/reel-poster.jpg');
});

test('html(): the attributes escaped, or nothing', () => {
  assert.equal(photos.html(null), '');
  assert.equal(photos.html(photos.cover('/media/thumbs/a.jpg', 'picker', 300, 200)),
    ' srcset="/_vercel/image?url=%2Fmedia%2Fthumbs%2Fa.jpg&amp;w=384&amp;q=75 300w" sizes="225px"');
});

// ---------------------------------------------------------------- the way back

function img(attrs, state = {}) {
  const a = new Map(Object.entries(attrs));
  return { a, ...state, getAttribute: (k) => (a.has(k) ? a.get(k) : null), setAttribute: (k, v) => a.set(k, v), removeAttribute: (k) => a.delete(k) };
}

test('refused: the picture goes back to its original, once, with no loop', () => {
  const i = img({ src: '/media/a.jpg', srcset: 'x 384w', sizes: '100px', alt: 'A' });
  assert.equal(photos.fallBack(i), true);
  assert.deepEqual([...i.a.keys()], ['src', 'alt'], 'only srcset and sizes go, so the browser loads src');
  assert.equal(photos.fallBack(i), false, 'the original failed too: nothing more is tried');
  for (const other of [null, undefined, {}, img({ src: '/media/logo.jpg' })]) assert.equal(photos.fallBack(other), false);
});

test('watch(): hears every picture\'s error, and looks once for those that failed before it ran', () => {
  const failed = img({ srcset: 'x 384w' }, { complete: true, currentSrc: '/_vercel/image?x', naturalWidth: 0 });
  const fine = img({ srcset: 'x 384w' }, { complete: true, currentSrc: '/_vercel/image?x', naturalWidth: 384 });
  const waiting = img({ srcset: 'x 384w' }, { complete: false, currentSrc: '', naturalWidth: 0 });
  const lazy = img({ srcset: 'x 384w' }, { complete: true, currentSrc: '', naturalWidth: 0 }); // not asked for yet
  const heard = [];
  photos.watch({ addEventListener: (...a) => heard.push(a), querySelectorAll: () => [failed, fine, waiting, lazy] });
  assert.deepEqual([failed, fine, waiting, lazy].map((i) => i.a.has('srcset')), [false, true, true, true]);
  const [type, hear, capture] = heard[0];
  assert.deepEqual([heard.length, type, capture], [1, 'error', true], 'an image\'s error does not bubble');
  hear({ target: fine });
  assert.equal(fine.a.has('srcset'), false);
  hear({ target: { tagName: 'SCRIPT', getAttribute: () => null } });
});

test('watchPoster(): a refused poster goes back to its original, once', () => {
  const made = [];
  class Image { constructor() { made.push(this); } }
  const original = '/media/reel-poster.jpg', copy = photos.poster(original);
  const v = img({ poster: copy });
  photos.watchPoster(v, original, Image);
  assert.equal(made[0].src, copy);
  const { onerror } = made[0];
  onerror();
  assert.equal(v.a.get('poster'), original);
  assert.equal(made[0].onerror, null);
  photos.watchPoster(v, original, Image);
  photos.watchPoster(img({}), original, Image);
  photos.watchPoster(null, original, Image);
  assert.equal(made.length, 1, 'nothing to ask for: the original, or no poster');
});

// ---------------------------------------------------------------- the pages

test('the server and the browser draw the same srcset', () => {
  assert.deepEqual(SHARED.SCPHOTO.cover('/media/thumbs/a.jpg', 'strip', 1280, 960), photos.cover('/media/thumbs/a.jpg', 'strip', 1280, 960));
  const html = render(defaultDocument(), 'home', { templates: loadTemplates() });
  for (const [src, place, w, h] of [['media/a20.jpg', 'crew', 1280, 960], ['media/a13.jpg', 'events_side', 960, 1280]]) {
    const tag = html.match(new RegExp('<img class="lk-media" src="' + src + '"[^>]*>'))[0];
    assert.ok(tag.includes(photos.html(photos.cover(src, place, w, h))), src);
    assert.ok(tag.includes(` width="${w}" height="${h}"`), 'the template\'s size is the one the slot was given: ' + src);
  }
});

test('the library\'s photos, logos and videos: the original in src or data-poster, the copies beside it; og:image stays the JPEG', () => {
  const doc = defaultDocument();
  const item = (id, kind = 'photo') => ({ id, kind, url: `/media/${id}.jpg`, thumb_url: `/media/thumbs/${id}.jpg`, width: 1280, height: 960, alt: id });
  const media = Object.fromEntries(['one', 'logo', 'face'].map((id) => [id, item(id)]));
  media.clip = { ...item('clip', 'video'), url: '/media/clip.mp4', thumb_url: '/media/clip.jpg' };
  const add = (type, layout, content) => doc.sections.push({ id: 'x' + type, type, layout, show: 'all', content });
  add('photos', 'three', { heading: 'P', photos: ['one'], captions: false });
  add('sponsors', 'row', { heading: 'S', which: 'current' });
  doc.lists.sponsors = [{ id: 'acme', name: 'Acme', logo: 'logo', link: '', tier: '', from: null, to: null }];
  add('quote', 'photo', { quote: 'Q', who: 'W', photo: 'face' });
  add('video', 'wide', { heading: 'V', video: 'clip' });
  const html = render(doc, 'home', { templates: loadTemplates(), media, shareImage: 'https://sunset-circuit.test/media/one.jpg' });
  const tag = (src) => html.match(new RegExp('<img[^>]*src="' + src + '"[^>]*>'))[0];
  assert.ok(tag('/media/thumbs/one.jpg').includes(photos.html(photos.cover('/media/thumbs/one.jpg', 'photos_three', 1280, 960))));
  assert.ok(tag('/media/thumbs/logo.jpg').includes(photos.html(photos.logo('/media/thumbs/logo.jpg', 1280, 960))));
  assert.ok(tag('/media/thumbs/face.jpg').includes(photos.html(photos.cover('/media/thumbs/face.jpg', 'quote', 1280, 960))));
  assert.ok(html.includes('poster="' + photos.poster('/media/clip.jpg').replace(/&/g, '&amp;') + '" data-poster="/media/clip.jpg"'));
  for (const m of html.matchAll(/<meta property="og:image" content="([^"]*)">/g)) assert.doesNotMatch(m[1], /_vercel/);
});

// Every picture of a photo is drawn through the helper: an <img> written any other way is on this list, with why.
test('no photo is drawn around the helper', () => {
  const plain = [
    ['site/templates/header.html', 'media/logo.jpg'], ['site/templates/footer.html', 'media/logo.jpg'], ['site/templates/gallery.html', '/media/logo.jpg'],
    ['site/templates/pay.html', '/media/logo.jpg'], ['site/templates/admin.html', '/media/logo.jpg'],
  ];
  const files = ['site/templates', 'site/templates/sections'].flatMap((d) => readdirSync(new URL('../' + d, import.meta.url)).filter((f) => f.endsWith('.html')).map((f) => d + '/' + f));
  for (const f of files) for (const [, src, rest] of read(f).matchAll(/<img\b[^>]*?src="([^"]+)"([^>]*)>/g)) {
    assert.ok(plain.some(([file, s]) => file === f && s === src) || /^\{\{x [a-z_]+_srcset\}\}/.test(rest), f + ' ' + src);
  }
  const scripts = ['public/ui.js', 'lib/site/render.js'].map(read).join('\n');
  for (const [tag] of scripts.matchAll(/<img [^\n]*?>/g)) assert.match(tag, /srcset\(|photos\.html\(|PH\.html\(/, tag.slice(0, 120));
  // the portal: only the upload queue's preview, a file still on the person's own computer, and a Bitcoin code (step 51), no photo
  const portal = readdirSync(new URL('../public/admin', import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'dom.js').map((f) => read('public/admin/' + f)).join('\n');
  assert.deepEqual([...portal.matchAll(/h\('img', \{ src: ([^,]+),/g)].map((m) => m[1]), ["'data:image/svg+xml", 'u.preview']);
});
