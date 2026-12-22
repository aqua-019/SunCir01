// Where a photo's bytes come from (step 38): the one place that writes an address for Vercel Image Optimization, which
// answers AVIF, WebP or JPEG by what the browser says it can show. lib/site/render.js imports it by path; the public
// pages and the portal load it as window.SCPHOTO, so the server and the browser draw the same srcset.
//
// Pure, as every file here: no page of its own, no fetch, no keys, no process, no timers, no import. fallBack() and
// watch() act only on what they are handed. The last line sets window.SCPHOTO in a browser and nothing in Node.
// Written for every browser that runs modules: no ?. or ??, no object spread.
//
// An <img> keeps the original JPEG in src and names the optimized copies in srcset, so a browser without srcset, a
// refusal (a limit, an error) and a picture this file does not know all end at the original. WIDTHS and QUALITY are
// vercel.json's images.sizes and images.qualities: an address with any other value is refused (test/photos.test.js
// holds the two together).

export const WIDTHS = Object.freeze([384, 640, 1280, 2048]);
export const QUALITY = 75;

// The long side of each file, at most: the thumbnail, a video's poster, the photo (lib/media.js's *_MAX_SIDE).
export const FILES = Object.freeze({ thumb: 640, poster: 1280, full: 2048 });

const SITE = /^\/media\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.jpg$/;
const BLOB = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/media\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.jpg$/;

// The places a photo is drawn: which file it is drawn from, the box's shape (its width over its height, which the photo
// covers), and the box's width: px on its own, or px from `from` CSS pixels of window up and vw of the window below.
// Measured on the site at 360 to 1920 px: docs/media.md, "How a photo's address is built".
export const PLACES = Object.freeze({
  // the home strip, and its Grid and Carousel layouts
  strip: Object.freeze({ file: 'thumb', shape: 4 / 5, px: 286, from: 901, vw: 50 }),
  strip_grid: Object.freeze({ file: 'thumb', shape: 4 / 3, px: 584, from: 901, vw: 50 }),
  strip_carousel: Object.freeze({ file: 'thumb', shape: 4 / 5, px: 464, from: 901, vw: 72 }),
  // the gallery's tiles, the board's, and the library's Photos section, 4, 3 and 2 across
  tile: Object.freeze({ file: 'thumb', shape: 4 / 3, px: 286, from: 701, vw: 50 }),
  photos_three: Object.freeze({ file: 'thumb', shape: 4 / 3, px: 385, from: 701, vw: 50 }),
  photos_two: Object.freeze({ file: 'thumb', shape: 4 / 3, px: 584, from: 701, vw: 100 }),
  text_image: Object.freeze({ file: 'thumb', shape: 4 / 3, px: 536, from: 901, vw: 100 }),
  quote: Object.freeze({ file: 'thumb', shape: 1, px: 220 }),
  // an event's first flyer (step 40), on its card: a portrait box, 112 px on a computer and 72 on a phone
  flyer: Object.freeze({ file: 'thumb', shape: 4 / 5, px: 112 }),
  // the two photos that are part of the page's design
  crew: Object.freeze({ file: 'full', shape: 4 / 3, px: 635, from: 901, vw: 100 }),
  events_side: Object.freeze({ file: 'full', shape: 3 / 2, px: 438, from: 901, vw: 100 }),
  // the portal: an item's card, the reel and drone boxes, the strip's boxes, the small squares
  portal_card: Object.freeze({ file: 'thumb', shape: 3 / 5, px: 256, from: 720, vw: 100 }),
  portal_feature: Object.freeze({ file: 'thumb', shape: 16 / 9, px: 540, from: 720, vw: 100 }),
  portal_strip: Object.freeze({ file: 'thumb', shape: 4 / 3, px: 286, from: 720, vw: 50 }),
  portal_mini: Object.freeze({ file: 'thumb', shape: 1, px: 64 }),
  // an event's flyer (step 40), in the event's Flyers
  portal_flyer: Object.freeze({ file: 'thumb', shape: 4 / 5, px: 160, from: 720, vw: 31 }),
  // Editor Mode: the pickers and the tiles, a photo list's rows, the share card
  picker: Object.freeze({ file: 'thumb', shape: 4 / 3, px: 200 }),
  share_card: Object.freeze({ file: 'full', shape: 1.91, px: 576 }),
});

const size = (n) => (typeof n === 'number' && isFinite(n) && n > 0 ? n : 0);

// The address the optimizer is given for a photo of this site: a file in public/media/ or in the photo store (Vercel
// Blob), else null. "media/x.jpg", as data.js and the home page's templates write it, is the site's own.
export function source(src) {
  const s = typeof src !== 'string' ? '' : src.slice(0, 6) === 'media/' ? '/' + src : src;
  return SITE.test(s) || BLOB.test(s) ? s : null;
}

// The optimized copy of a photo at one of WIDTHS, or null for a photo or a width it would refuse.
export function address(src, width) {
  const s = source(src);
  if (!s || WIDTHS.indexOf(width) < 0) return null;
  return '/_vercel/image?url=' + encodeURIComponent(s) + '&w=' + width + '&q=' + QUALITY;
}

// How wide the file is, in its own pixels: the photo's size brought down to the file's long side.
function fileWidth(file, w, h) {
  const max = FILES[file];
  return w && h ? Math.max(1, Math.round(w * Math.min(1, max / Math.max(w, h)))) : max;
}

// Every width under the file's own, and the one that holds it whole: nothing asks for more pixels than there are, and
// each is named by the pixels that come back (the optimizer never makes a photo larger).
function srcset(src, real) {
  const out = [];
  for (let i = 0; i < WIDTHS.length; i++) {
    out.push(address(src, WIDTHS[i]) + ' ' + Math.min(WIDTHS[i], real) + 'w');
    if (WIDTHS[i] >= real) break;
  }
  return out.join(', ');
}

// { srcset, sizes } for a photo in a box it covers. A photo wider than its box is drawn wider than the box and cut, so
// the box's width is scaled by as much. w and h are the photo's; without them, a landscape photo of 3:2. null: draw the
// original alone. video: src is a video's poster, a larger file than a photo's thumbnail.
export function cover(src, place, w, h, video) {
  const p = PLACES[place], W = size(w), H = size(h), whole = W && H;
  if (!p || !source(src)) return null;
  const k = Math.max(1, (whole ? W / H : 1.5) / p.shape), px = Math.ceil(p.px * k) + 'px';
  return { srcset: srcset(src, fileWidth(video ? 'poster' : p.file, whole ? W : 0, whole ? H : 0)),
    sizes: p.from ? '(min-width: ' + p.from + 'px) ' + px + ', ' + Math.ceil(p.vw * k) + 'vw' : px };
}

// The same for a photo shown whole, at its own shape (CSS width and height auto): sizes is then the width it is drawn
// at, so it is worked out to match the CSS, and a photo whose size is not known keeps its original.
function whole(src, file, w, h, sizes) {
  const W = size(w), H = size(h);
  if (!W || !H || !source(src)) return null;
  const real = fileWidth(file, W, H);
  return { srcset: srcset(src, real), sizes: sizes(real, W / H) };
}
// The viewer (.lb): at most the window less its sides, 1200 px, and the height left between its bars.
export function viewer(src, w, h) {
  return whole(src, 'full', w, h, (real, ratio) => 'min(100vw - 24px, 1200px, (100vh - 210px) * ' + ratio.toFixed(4) + ', ' + real + 'px)');
}
// A sponsor's logo (.lib-logo): at most 4.5rem tall, 81 px in High contrast, in a box up to 380 px wide. small is the
// row on an event's card and the board (.spn-i, step 39): at most 2rem tall, 36 px in High contrast, and 7rem wide.
export function logo(src, w, h, small) {
  return whole(src, 'thumb', w, h, (real, ratio) => Math.max(1, Math.min(real, Math.ceil((small ? 36 : 81) * ratio), small ? 126 : 380)) + 'px');
}

// A video's poster takes one address and no srcset: the poster file whole. The original when it is not this site's.
export function poster(src) {
  return address(src, FILES.poster) || src;
}

// The attributes for an <img>, written into HTML: ' srcset="…" sizes="…"', or '' for the original alone.
export function html(p) {
  return p ? ' srcset="' + p.srcset.replace(/&/g, '&amp;') + '" sizes="' + p.sizes + '"' : '';
}

// The optimizer refused a picture: back to the original in src, once. Without srcset there is nothing left to take
// away, so an original that fails too stays failed, with no loop. Answers whether it changed anything.
export function fallBack(img) {
  if (!img || !img.getAttribute || !img.getAttribute('srcset')) return false;
  img.removeAttribute('srcset');
  img.removeAttribute('sizes');
  return true;
}

// The page's one listener, for every picture there is and will be. An image's error does not bubble, so it is heard on
// the way down. Pictures the server drew can fail before any script runs: those are looked for once, at the start.
export function watch(page) {
  page.addEventListener('error', (e) => { fallBack(e.target); }, true);
  const drawn = page.querySelectorAll('img[srcset]');
  for (let i = 0; i < drawn.length; i++) {
    if (drawn[i].complete && drawn[i].currentSrc && !drawn[i].naturalWidth) fallBack(drawn[i]);
  }
}

// A poster's failure says nothing on the page, so the same address is asked for by an Image (the browser fetches it
// once for both), and the original takes its place if it is refused. Image: the page's own constructor.
export function watchPoster(video, original, Image) {
  const now = video && video.getAttribute('poster');
  if (!now || now === original) return;
  const probe = new Image();
  probe.onerror = () => { probe.onerror = null; if (video.getAttribute('poster') === now) video.setAttribute('poster', original); };
  probe.src = now;
}

if (typeof window !== 'undefined') window.SCPHOTO = { WIDTHS, QUALITY, FILES, PLACES, source, address, cover, viewer, logo, poster, html, fallBack, watch, watchPoster };
