// Step 45: how much the particles behind the page take from the contrast of the words on it, read from the drawn page.
// docs/design/0.8/depth.md: "Under words the field may lower a word's contrast by no more than .3 (measured on the drawn
// page, not on the tokens)".
//
// A word on bare ground is one with nothing filled between it and the page: a word on a card, a button or a photo has
// that behind it, and the field is under those. (The quiet patch under a word is no fill: it is what is measured.) For each line of such words the page is photographed twice with every
// word left out, once with the field and once without; the ground is the mean of the pixels in the line's box, and the
// contrast is WCAG's, of the word's own colour with each ground. Single points are smaller than a letter's stroke, so it
// is the mean that a word is read against.

/** In the page: each line of words on bare ground inside the screen, with its colour and its box. */
function lines() {
  const probe = document.createElement('i'); probe.style.background = 'var(--quiet)'; document.body.append(probe);
  const alpha = (/\/ [\d.]+\)$/.exec(getComputedStyle(probe).backgroundColor) || ['none'])[0]; probe.remove();
  const out = [], bareGround = (el) => {
    for (; el && el !== document.body; el = el.parentElement) {
      const s = getComputedStyle(el);
      if (s.backgroundImage !== 'none' && s.webkitBackgroundClip !== 'text') return false;
      if (!/^(transparent|rgba\(0, 0, 0, 0\)|.*\/ 0\))$/.test(s.backgroundColor) && !s.backgroundColor.endsWith(alpha)) return false;
      if (s.position === 'fixed' || s.position === 'sticky' || Number(s.opacity) < 1) return false;
    }
    return !!el;
  };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const el = node.parentElement;
    if (!node.textContent.trim() || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (!bareGround(el)) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (r.width < 8 || r.height < 8 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) continue;
      // Under the dock, say, or half under it (step 52): then the dock would be read as its ground.
      const seen = [r.top + 1, r.top + r.height / 2, r.bottom - 1].every((y) => { const over = document.elementFromPoint(r.left + r.width / 2, y); return over && (over === el || el.contains(over) || over.contains(el)); });
      if (!seen) continue;
      out.push({ words: node.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), color: getComputedStyle(el).color, px: parseFloat(getComputedStyle(el).fontSize), weight: Number(getComputedStyle(el).fontWeight), box: [r.left, r.top, r.width, r.height].map(Math.round) });
    }
  }
  return out;
}

/** In the page: the two photographs as pixels, and each line's contrast on the ground with the field and without. */
async function read({ rows, withField, without }) {
  const linear = (v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
  const pixels = async (b64) => {
    const image = new Image(); image.src = 'data:image/png;base64,' + b64; await image.decode();
    const c = document.createElement('canvas'); c.width = image.naturalWidth; c.height = image.naturalHeight;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0); return x;
  };
  const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (color) => { dot.clearRect(0, 0, 1, 1); dot.fillStyle = color; dot.fillRect(0, 0, 1, 1); return [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const [a, b] = [await pixels(withField), await pixels(without)];
  const mean = (x, [l, t, w, h]) => { const d = x.getImageData(l, t, w, h).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += lum([d[i], d[i + 1], d[i + 2]]); return sum / (d.length / 4); };
  const ratio = (p, q) => (Math.max(p, q) + .05) / (Math.min(p, q) + .05);
  return rows.map((row) => {
    const word = lum(rgb(row.color)), on = ratio(word, mean(a, row.box)), off = ratio(word, mean(b, row.box));
    return { ...row, on, off, lost: off - on };
  });
}

const NO_WORDS = '*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important;caret-color:transparent!important}';
const NO_FIELD = '#drift,body::before,.lk-ground::before{visibility:hidden!important}';

/** Every line of words on bare ground on the screen as it stands, each with its contrast over the field (`on`), without
 *  it (`off`) and the difference (`lost`). Nothing may move meanwhile: rest the field first. */
export async function wordsOverField(page) {
  const rows = await page.evaluate(lines);
  if (!rows.length) return [];
  const put = (css) => page.evaluate((css) => { const s = new CSSStyleSheet(); s.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; return document.adoptedStyleSheets.length; }, css);
  const take = () => page.evaluate(() => { document.adoptedStyleSheets = document.adoptedStyleSheets.slice(0, -1); });
  const photo = async () => (await page.screenshot({ scale: 'css' })).toString('base64');
  await put(NO_WORDS);
  const withField = await photo();
  await put(NO_FIELD);
  const without = await photo();
  await take(); await take();
  return page.evaluate(read, { rows, withField, without });
}

/**
 * In the page: where the quiet patch (--quiet, public/look.css "ground") is missing or in the wrong place.
 *   bare  words on the bare ground with no patch under them
 *   over  a patch laid on something with a fill of its own, where it would show as a stain, or a patch's soft edge left on a
 *         part that drew its own fill
 *   dimmed  words under the soft edge of the patch after them. In running text the browser paints every edge before the
 *         words; an item of a grid or a row is painted whole, after the item before it.
 * and `unseen`: a big number drawn as its fill (lk-num and the like) that has lost the fill, so nothing is drawn at all, or
 * that has a colour of its own (checked in is green), which the fill hides.
 * From step 46 each section of the home page has a ground of its own (lk-eve), so also:
 *   stained  a patch that is not the colour of the ground it lies on
 *   high   words above their section's flat ground, where it blends from the one before, unless a fill covers it
 * A class or two names each, once.
 */
export function quietGround() {
  const probe = document.createElement('i'); probe.style.background = 'var(--quiet)'; document.body.append(probe);
  const quiet = getComputedStyle(probe).backgroundColor; probe.style.color = 'var(--num)';
  const number = getComputedStyle(probe).color; probe.remove();
  const alpha = (/\/ ([\d.]+)\)$/.exec(quiet) || [])[1];
  if (!alpha) return { bare: ['--quiet is not set'], over: [], dimmed: [], unseen: [], stained: [], high: [] };
  const name = (el) => el.tagName.toLowerCase() + [...el.classList].slice(0, 3).map((c) => '.' + c).join('');
  const path = (el) => { const out = []; for (; el && el !== document.body && out.length < 3; el = el.parentElement) out.unshift(name(el)); return out.join(' > '); };
  const patched = (s) => s.backgroundColor.endsWith(`/ ${alpha})`), edged = (s) => s.boxShadow.includes(`/ ${alpha})`);
  // A pane that covers a phone's screen draws the ground itself (its ::before), and is a filled panel on a computer: the
  // preview, the help and the email composer.
  const ground = (s, e) => e.matches('.lk-ground') && getComputedStyle(e, '::before').content !== 'none';
  const filled = (s) => (s.backgroundImage !== 'none' && s.webkitBackgroundClip !== 'text') || (!!s.backdropFilter && s.backdropFilter !== 'none')
    || (!patched(s) && !/^(transparent|rgba\(0, 0, 0, 0\)|.*\/ 0\))$/.test(s.backgroundColor));
  // An element with display:contents has no box, so it paints neither a patch nor a fill (the reel's figcaption, step 46).
  const up = (el, what) => { for (; el && el !== document.body; el = el.parentElement) { const s = getComputedStyle(el), found = s.display === 'contents' ? null : what(s, el); if (found) return found; } return null; };
  const bare = new Set(), over = new Set(), dimmed = new Set(), unseen = new Set(), stained = new Set(), high = new Set(), words = [];
  // Where a word is seen: a name cut short with "…" is as long as before to a Range, and would reach the part beside it.
  const shown = (node) => {
    const range = document.createRange(); range.selectNodeContents(node);
    let { left, top, right, bottom } = range.getBoundingClientRect();
    for (let el = node.parentElement; el && el !== document.body; el = el.parentElement) {
      if (getComputedStyle(el).overflowX === 'visible') continue;
      const box = el.getBoundingClientRect();
      left = Math.max(left, box.left); top = Math.max(top, box.top); right = Math.min(right, box.right); bottom = Math.min(bottom, box.bottom);
    }
    return { left, top, right, bottom, height: bottom - top };
  };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const el = node.parentElement;
    // A window's words are on the window or its curtain, and a field's mark is on the field beside it.
    if (!node.textContent.trim() || el.closest('.sr,option,svg,script,style,noscript,dialog,.lk-find') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    words.push([el, shown(node)]);
    const ink = getComputedStyle(el), clear = /^(transparent|rgba\(0, 0, 0, 0\))$/;
    if (clear.test(ink.webkitTextFillColor)) {
      const fill = up(el, (t) => t.webkitBackgroundClip.split(', ').includes('text') && (t.backgroundImage !== 'none' || !clear.test(t.backgroundColor)));
      if (!fill || ink.color !== number) unseen.add(path(el));
    }
    if (!up(el, (s, e) => (ground(s, e) ? null : filled(s) || patched(s)))) bare.add(path(el));
  }
  // The colour of the ground a part lies on, as a patch of it would be: a section's own band, a pane's, or the page's.
  const patchOf = new Map(), groundOf = (el) => {
    const on = el.closest('.lk-eve,.lk-ground') || document.body, band = on.querySelector(':scope>.lk-band');
    if (!patchOf.has(on)) {
      const p = document.createElement('i'); p.style.background = `color-mix(in oklab,${getComputedStyle(band || on).backgroundColor} 91%,transparent)`;
      document.body.append(p); patchOf.set(on, getComputedStyle(p).backgroundColor); p.remove();
    }
    return patchOf.get(on);
  };
  for (const [el, at] of words) {
    // Words on a fill (a card, or the full-colour call to action, which fills its section) have no blend behind them.
    if (up(el, (s, e) => (ground(s, e) ? null : filled(s)))) continue;
    const band = el.closest('.lk-eve')?.querySelector(':scope>.lk-band');
    if (band && at.height > 0 && at.top < band.getBoundingClientRect().top + parseFloat(getComputedStyle(band, '::before').height) * .9) high.add(path(el));
  }
  // How a part is painted, up to the ancestor it shares with the words: whole and after them, or over everything.
  const chain = (el, top) => { const out = []; for (; el && el !== top; el = el.parentElement) out.push(el); return out; };
  const lifted = (el) => getComputedStyle(el).position !== 'static';
  const opaque = (el) => { const s = getComputedStyle(el); return ground(s, el) || filled(s); };
  const whole = (el) => lifted(el) || /flex|grid/.test(getComputedStyle(el.parentElement).display) || getComputedStyle(el).display.startsWith('inline-');
  for (const el of document.body.querySelectorAll('*')) {
    const s = getComputedStyle(el);
    if (el.closest('.sr') || !(patched(s) || edged(s)) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const on = patched(s) ? up(el.parentElement, (t, e) => (ground(t, e) ? 'ground' : filled(t) ? name(e) : null)) : 'its own fill';
    if (on && on !== 'ground') over.add(`${path(el)} on ${on}`);
    else if (patched(s) && s.backgroundColor !== groundOf(el)) stained.add(`${path(el)}: ${s.backgroundColor} on ${groundOf(el)}`);
    if (!edged(s) || s.clipPath !== 'none') continue;
    const box = el.getBoundingClientRect();
    for (const [word, at] of words) {
      if (at.right <= at.left || at.height <= 0) continue;
      if (at.right <= box.left - 6 || at.left >= box.right + 6 || at.bottom - at.height * .15 <= box.top - 6 || at.top + at.height * .15 >= box.bottom + 6) continue;
      if (el.contains(word) || !(word.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      let top = el.parentElement; while (!top.contains(word)) top = top.parentElement;
      const own = chain(el, top);
      // Words behind a layer laid over the page are out of sight, and those of a bar fixed to the screen are over it all.
      if (own.some(opaque) || chain(word, top).some((e) => /fixed|sticky/.test(getComputedStyle(e).position))) continue;
      if (own.some(whole) && (own.some(lifted) || !chain(word, top).some(lifted))) dimmed.add(`${path(word)} under ${path(el)}`);
    }
  }
  return { bare: [...bare], over: [...over], dimmed: [...dimmed], unseen: [...unseen], stained: [...stained], high: [...high] };
}
