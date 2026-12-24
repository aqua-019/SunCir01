// The 0.6 colour sets (step 28). Dusk, the default, is the :root block the pages share (site/templates/home.html,
// public/gallery/gallery.css, public/pay/pay.css, and public/admin/admin.css as :where(:root)); Graphite, Sunrise and High
// contrast are public/themes/<id>.css. Each set file sets every token Dusk sets and nothing else (custom properties on
// :root only, plain values), and agrees with lib/site/themes.js (its swatches and theme-color). Colours are oklch() with
// their hex in a comment, and the two agree. Then every set's contrast, from its stylesheet (WCAG 2.2): 4.5:1 for text,
// 3:1 for large text, control borders and the focus ring: docs/design/0.6/tokens.md's pairs, the kit's, and the top's
// words on the sky (step 21). public/look.css's :root holds the kit's own names (springs, radii, depths, type sizes and
// glass) and none of a set's, and no stylesheet, script or template uses a name kept from Start Line. Run with
// SC_CONTRAST=1 to print the table.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { THEME_LIST, themeOf } from '../lib/site/themes.js';
import { THEMES } from '../lib/site/spec.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// The declarations of a block, in order: [[name, value], ...].
function declarations(body) {
  return body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const i = d.indexOf(':');
    return [d.slice(0, i).trim(), d.slice(i + 1).trim()];
  });
}
function rootOf(css, selector = ':root') {
  const esc = selector.replace(/[()]/g, '\\$&');
  const m = new RegExp(`(?:^|[}\\s])${esc}\\s*\\{([^}]*)\\}`).exec(stripComments(css));
  assert.ok(m, `a ${selector} block`);
  return declarations(m[1]);
}

const homeStyle = /<style>([\s\S]*?)<\/style>/.exec(read('site/templates/home.html'))[1];
const DUSK = Object.fromEntries(rootOf(homeStyle).filter(([k]) => k.startsWith('--')));
const TOKENS = Object.keys(DUSK);
const KIT = Object.fromEntries(rootOf(read('public/look.css')));

function tokensOf(id) {
  if (id === 'dusk') return DUSK;
  return Object.fromEntries(rootOf(read(`public/themes/${id}.css`)));
}

// ---------------------------------------------------------------- colour
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function toOklab([r, g, b]) {
  [r, g, b] = [r, g, b].map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map(gam).map((c) => Math.min(1, Math.max(0, c)));
}
/** sRGB, 0 to 1, with alpha: [r, g, b, a]. From #hex, rgb()/rgba(), oklch() (as CSS converts it to sRGB) or transparent. */
export function parseColor(text) {
  const t = text.trim();
  let m = /^#([0-9a-f]{6})$/i.exec(t);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).concat(1);
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(t);
  if (m) return [m[1] / 255, m[2] / 255, m[3] / 255, m[4] === undefined ? 1 : Number(m[4])];
  m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(t);
  if (m) {
    const [L, C, H] = m.slice(1).map(Number);
    const h = (H * Math.PI) / 180;
    return fromOklab([L, C * Math.cos(h), C * Math.sin(h)]).concat(1);
  }
  if (t === 'transparent') return [0, 0, 0, 0];
  return null;
}
export const hexOf = (rgb) => '#' + rgb.slice(0, 3).map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('').toUpperCase();

/** A token's colour in a set, resolving var() and color-mix(in oklab, ...) through the set and look.css's :root. */
export function colorOf(tokens, name, depth = 0) {
  assert.ok(depth < 10, `${name} resolves`);
  const v = name in tokens ? tokens[name] : KIT[name];
  assert.ok(v !== undefined, `${name} is a token`);
  return valueOf(tokens, v, depth);
}
function valueOf(tokens, v, depth) {
  v = v.trim();
  let m = /^var\((--[\w-]+)\)$/.exec(v);
  if (m) return colorOf(tokens, m[1], depth + 1);
  m = /^color-mix\(in oklab,(.+?) (\d+(?:\.\d+)?)%,(.+)\)$/.exec(v);
  if (m) {
    const a = valueOf(tokens, m[1], depth + 1), b = valueOf(tokens, m[3], depth + 1), p = Number(m[2]) / 100;
    // CSS mixes premultiplied by alpha; against transparent that is the first colour at the share as its alpha.
    if (b[3] === 0) return [...a.slice(0, 3), a[3] * p];
    const A = toOklab(a), B = toOklab(b);
    return fromOklab(A.map((x, i) => x * p + B[i] * (1 - p))).concat(1);
  }
  const c = parseColor(v);
  assert.ok(c, `a colour: ${v}`);
  return c;
}
/** A colour over another (source-over), opaque. */
const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3])).concat(1);

function luminance([r, g, b]) { return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); }
export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// ---------------------------------------------------------------- the blocks and the files
test('the four pages share one Dusk block of tokens', () => {
  const home = rootOf(homeStyle);
  assert.equal(TOKENS.length, 86, 'Dusk names its colours, the lit and the shaded side of eleven of them (step 45), the seven stops of the evening (step 46), glass, sky, water, type and the layouts High contrast changes');
  for (const file of ['public/gallery/gallery.css', 'public/pay/pay.css']) {
    assert.deepEqual(rootOf(read(file)), home, `${file}'s :root is the page style's`);
  }
  // The portal links a person's own set before its stylesheets (More, Portal colours), so its Dusk block weighs
  // nothing (:where) and the set's :root wins wherever it stands.
  assert.deepEqual(rootOf(read('public/admin/admin.css'), ':where(:root)'), home, 'admin.css\'s :where(:root) is the page style\'s');
  assert.equal(home.find(([k]) => k === 'color-scheme')?.[1], 'var(--scheme)', 'the set chooses light or dark');
  assert.equal(DUSK['--text-size'], '100%');
  assert.equal(DUSK['--link-deco'], 'none');
  assert.equal(DUSK['--scheme'], 'dark');
});

// Names nothing may use again: Start Line's, which look.css's :root held as other names for a set's roles, and the set
// tokens that nothing read.
const RETIRED = ['--sea', '--deep', '--navy', '--on-navy', '--tag-bg', '--tag-ink', '--ink-hi', '--coral-hi', '--cream', '--sea-1', '--sea-2',
  '--bar', '--top-bg', '--dock-bg', '--band-card', '--meter-bg', '--meter-line', '--shade', '--scrim', '--photo-fade', '--toast-bg', '--toast-line',
  '--on-paper-2', '--sky-hold', '--sky-hold-from', '--sky-hold-to', '--sun-2', '--sun-3', '--sun-glow', '--r', '--r-btn',
  '--seg-narrow-flow', '--seg-narrow-cols'];
const STYLES = [['home', homeStyle], ...['public/ui.css', 'public/sections.css', 'public/look.css', 'public/admin/kit.css', 'public/gallery/gallery.css', 'public/pay/pay.css',
  'public/admin/admin.css', 'public/admin/editor.css', 'public/admin/payments.css', 'public/admin/bitcoin.css', 'public/pay/bitcoin.css', 'public/themes/graphite.css', 'public/themes/sunrise.css', 'public/themes/high-contrast.css'].map((f) => [f, read(f)])];

test('look.css\'s :root holds the springs, radii, depths and type, and no set token; no name kept from Start Line is left', () => {
  for (const k of Object.keys(KIT)) assert.ok(!(k in DUSK), `${k} is the kit's, not a set's`);
  for (const k of RETIRED) {
    assert.ok(!(k in KIT) && !(k in DUSK), `${k} is gone`);
    // The name as a whole word: --sea, not --sea-1 or --season.
    const word = new RegExp(k + '(?![\\w-])');
    for (const [name, css] of STYLES) assert.doesNotMatch(css, word, `${name} does not name ${k}`);
  }
  // Nor does a browser script or a template: the pass, the event art, the water and the chart read a set's tokens by name.
  const scripts = readdirSync(new URL('../public/', import.meta.url), { recursive: true })
    .filter((f) => f.endsWith('.js') && !f.startsWith('admin/vendor/')).map((f) => 'public/' + f);
  const templates = readdirSync(new URL('../site/templates/', import.meta.url), { recursive: true })
    .filter((f) => f.endsWith('.html')).map((f) => 'site/templates/' + f);
  assert.ok(scripts.length >= 30 && templates.length >= 20, `every browser script and template: ${scripts.length}, ${templates.length}`);
  for (const f of [...scripts, ...templates]) {
    const src = read(f);
    for (const k of RETIRED) assert.doesNotMatch(src, new RegExp(k + '(?![\\w-])'), `${f} does not name ${k}`);
  }
  for (const [, k] of read('public/ui.js').matchAll(/\btoken\('(--[\w-]+)'\)/g)) assert.ok(k in DUSK, `ui.js draws with ${k}, a set's token`);
  assert.match(KIT['--spring'], /^linear\(0,/);
  assert.match(KIT['--spring-fx'], /^linear\(0,/);
  assert.equal(KIT['--spring-t'], '226ms');
  assert.equal(KIT['--spring-fx-t'], '231ms');
  // Start Line's one curve and its sheet's time are gone: the springs took their place.
  for (const [name, css] of STYLES) assert.doesNotMatch(css, /--ease|--dur-sheet|cubic-bezier\(0,0,\.2,1\)/, `${name} uses the springs`);
});

test('themes.js lists the four sets, Dusk first and without a stylesheet', () => {
  assert.deepEqual(THEME_LIST.map((t) => t.id), THEMES);
  assert.deepEqual(THEMES, ['dusk', 'graphite', 'sunrise', 'high-contrast']);
  assert.equal(THEME_LIST[0].stylesheet, null);
  assert.equal(themeOf('nope').id, 'dusk');
  assert.equal(themeOf('blue-hour').id, 'dusk');
  const lines = {
    dusk: 'Night navy and sand, with the sunset accent: the Start Line colours, carried on.',
    graphite: 'Black and warm grey, with the sunset accent: the quietest.',
    sunrise: 'Light sand and clay, with the sunset accent: for daytime and bright screens.',
    'high-contrast': 'Black, white and gold, larger type and solid controls: the most readable.',
  };
  for (const t of THEME_LIST) {
    assert.equal(t.line, lines[t.id], `${t.id}'s line`);
    assert.ok(t.name && !t.line.includes('\n'));
    if (t.id !== 'dusk') assert.equal(t.stylesheet, `/themes/${t.id}.css`);
  }
  const files = readdirSync(new URL('../public/themes/', import.meta.url)).sort();
  assert.deepEqual(files, THEME_LIST.filter((t) => t.stylesheet).map((t) => `${t.id}.css`).sort(), 'one file per set, no other');
});

for (const theme of THEME_LIST.filter((t) => t.stylesheet)) {
  test(`${theme.id}.css sets every Dusk token and nothing else, on :root only`, () => {
    const css = stripComments(read(`public/themes/${theme.id}.css`)).trim();
    assert.match(css, /^:root\s*\{[^{}]*\}$/, 'one :root rule and nothing else');
    const decls = rootOf(css);
    const names = decls.map(([k]) => k);
    assert.equal(new Set(names).size, names.length, 'each token once');
    for (const k of names) assert.ok(k.startsWith('--'), `${k} is a custom property`);
    assert.deepEqual([...names].sort(), [...TOKENS].sort(), 'exactly Dusk\'s tokens');
    const mine = Object.fromEntries(decls);
    for (const k of ['--font-d', '--font-b']) assert.equal(mine[k], DUSK[k], `${k} as Dusk's: no new font`);
    for (const [k, v] of decls) assert.ok(!/var\(|url\(|expression|!important/i.test(v), `${k} is a plain value`);
  });
}

for (const theme of THEME_LIST) {
  test(`${theme.id}: each oklch() is its hex, and themes.js's swatches and theme-color are its stylesheet's`, () => {
    const file = theme.id === 'dusk' ? homeStyle : read(`public/themes/${theme.id}.css`);
    // The comment after a colour is its role, then its hex (test/look-tokens.test.js holds the role).
    const pairs = [...file.matchAll(/(--[\w-]+):(oklch\([^)]*\))\/\* [^*]*? · (#[0-9A-F]{6}) \*\//g)];
    assert.ok(pairs.length >= 34, 'its colours are written as oklch() with their hex');
    for (const [, k, ok, hex] of pairs) assert.equal(hexOf(parseColor(ok)), hex, `${k}: ${ok} is ${hex}`);
    const tokens = tokensOf(theme.id);
    assert.equal(theme.swatches.length, 5);
    for (const s of theme.swatches) assert.equal(hexOf(colorOf(tokens, s.token)), s.color.toUpperCase(), `${s.token}`);
    assert.equal(hexOf(colorOf(tokens, '--bg')), theme.theme_color.toUpperCase(), 'theme-color is the ground');
    assert.equal(hexOf(colorOf(tokens, '--eve-0')), theme.evening, 'and the home page\'s the evening\'s first stop (step 46)');
  });
}

test('High contrast: no particles, no blur, solid controls with a white edge, larger type, underlined links, a 4 px ring', () => {
  const hc = tokensOf('high-contrast');
  assert.equal(hc['--drift'], '0', 'no particle and no still picture (step 45)');
  assert.equal(hc['--glass-fx'], '0', 'no blur, no fringe');
  assert.equal(hc['--glass-hi'], '0', 'no specular');
  assert.equal(hexOf(colorOf(hc, '--glass')), '#111111', 'solid glass');
  assert.equal(colorOf(hc, '--glass')[3], 1);
  assert.equal(hexOf(colorOf(hc, '--glass-edge')), '#FFFFFF');
  assert.equal(hc['--text-size'], '112.5%');
  assert.equal(hc['--link-deco'], 'underline');
  assert.equal(hc['--focus-w'], '4px');
  for (const id of ['dusk', 'graphite', 'sunrise']) {
    const t = tokensOf(id);
    assert.equal(t['--glass-fx'], '1', `${id} blurs`);
    assert.equal(colorOf(t, '--glass-edge')[3], 0, `${id}: no edge`);
    assert.ok(Number(t['--drift']) > 0 && Number(t['--drift']) <= .55, `${id} draws the drift, no stronger than depth.md's .55`);
  }
});

// ---------------------------------------------------------------- contrast
const TEXT = 4.5, LARGE = 3, UI = 3;
const GROUNDS = ['--bg', '--bg-alt', '--surface', '--surface-2'];
// Step 45: the lit side and the shaded side of the five grounds words stand on (docs/design/0.8/depth.md). A gradient
// between two colours is weakest at one of its ends or at the colour in its middle (luminance is convex along the
// blend), so the two sides and the colour itself, which PAIRS holds above, are enough.
// Step 46: the seven stops of the home page's evening, each a section's one flat ground. Everything that may stand on a ground
// holds on each of them; what lies between two of them is above a section's words (test/site-evening.test.js).
const EVENING = [0, 1, 2, 3, 4, 5, 6].map((n) => `--eve-${n}`);
const SIDES = [...GROUNDS, '--well'].flatMap((bg) => [`${bg}-lit`, `${bg}-shade`]);
// The one exception, and it was there before (4.45:1 on the flat well; 4.49:1 on its shaded side, 4.62:1 on its lit
// one): Sunrise's sun as text in a well is for words of 24 px and up, 3:1.
const LARGE_ONLY = { sunrise: ['--coral-text on --well', '--coral-text on --well-shade'] };
const SEA = 'color-mix(in oklab,var(--tide) 34%,var(--surface))';

// The top's words on the sky. Measured in the browser from their line boxes at the screenshot sizes, 390 x 844 and
// 1440 x 900, as a share of the top's height, in every set (step 29's layout): the kicker's letters lie between 14.1%
// (High contrast, 1440) and 19.1% (390); the heading's from 15.1% (High contrast, 1440) down to 52.9% (High contrast,
// 1440), where its last line ends. The sky is .hero's linear-gradient in site/templates/home.html, read below with each
// set's tokens. Letters on a sky blended between two stops are at their weakest at one of the stops (luminance is
// convex along the blend), so the stops that bound the letters' rows are enough: the last stop at or above the top
// letter, every stop among the letters, and the first stop at or below the bottom one. From step 29 the sky has five
// stops (0, 30, 55, 74 and 82 percent, docs/design/0.6/) and the heading ends above --sky-3's place, so it is held on
// --sky-1, --sky-2 and --sky-3; the kicker, in --ink-2, on --sky-1 and --sky-2. With the banner on, at 1440 wide in a
// window shorter than about 820 px, the heading's last line reaches below 55%: see "Contrast" in docs/look.md.
export const KICKER_AT = [14.1, 19.1];
export const HEADING_AT = [15.1, 52.9];

const heroCss = /\.hero\{[^}]*background:linear-gradient\(180deg,([^{}]*)\)\}/.exec(homeStyle);
// [[colour token, position token or literal], ...], as written.
const SKY = heroCss[1].split(/,(?![^(]*\))/).map((stop) => {
  const m = /^var\((--[\w-]+)\)\s+(var\((--[\w-]+)\)|[\d.]+%)$/.exec(stop.trim());
  assert.ok(m, `a sky stop is a token at a place: ${stop}`);
  return [m[1], m[3] || m[2]];
});

/** The sky's stops in a set: [{ token, at }], each place resolved (a place above the one before is that one, as CSS draws it). */
export function skyStops(tokens) {
  let last = 0;
  return SKY.map(([token, at]) => {
    const v = at.startsWith('--') ? tokens[at] : at;
    assert.match(v, /^[\d.]+%$/, `${at} is a percentage`);
    last = Math.max(last, parseFloat(v));
    return { token, at: last };
  });
}

/** The stops behind rows from..to (percent of the top), by token, each once. */
export function skyBehind(tokens, [from, to]) {
  const stops = skyStops(tokens);
  const above = stops.filter((s) => s.at <= from).pop();
  const among = stops.filter((s) => s.at > from && s.at < to);
  const below = stops.find((s) => s.at >= to);
  return [...new Set([above, ...among, below].map((s) => s.token))];
}

// [foreground, background, minimum, what]: a background may be a colour over another, written 'top|under'.
export const PAIRS = [
  ...[...GROUNDS, ...EVENING].flatMap((bg) => [
    ['--ink', bg, TEXT, 'text'], ['--ink-2', bg, TEXT, 'second text'], ['--ink-3', bg, TEXT, 'labels and captions'],
    ['--hl', bg, TEXT, 'highlight words'], ['--coral-text', bg, TEXT, 'sun as text'], ['--num', bg, LARGE, 'big numbers'],
    ['--err', bg, TEXT, 'errors'], ['--ok', bg, TEXT, 'success'],
  ]),
  ['--tide', '--bg', TEXT, 'tide words'], ['--tide', '--surface', TEXT, 'tide words in a panel'],
  ['--ink', '--well', TEXT, 'text in a well, banner Night'], ['--ink-2', '--well', TEXT, 'second text in a well'], ['--num', '--well', LARGE, 'numbers in a well'],
  ['--ink', '--field', TEXT, 'typed text'], ['--ink-3', '--field', TEXT, 'a field\'s hint'],
  // The sea: the tide at 34% in the panel's colour, behind a photo that has not arrived and a sent reply's tag.
  ['--ink', SEA, TEXT, 'text on the sea'], ['--ink-2', SEA, TEXT, 'second text on the sea'],
  ['--on-coral', '--coral', TEXT, 'the Sun button, banner Coral'],
  ['--on-gold', '--gold', TEXT, 'on gold: the count chip, banner Gold, tags, a chosen control'],
  ['--on-paper', '--paper', TEXT, 'the pass, a sponsor\'s logo'],
  ['--bg', '--ink', TEXT, 'the Ink button, an open question\'s sign'],
  ...['--tide', '--ok', '--err', '--coral', '--neutral'].flatMap((tone) => ['--bg', '--surface', '--surface-2'].map((bg) => ['--ink', `${tone}@22|${bg}`, TEXT, `a status chip (${tone})`])),
  // Not held: the border on the evening's two warm ends (--eve-0, --eve-6), 2.87:1 in Dusk. As on a raised card's lit corner,
  // what shows the control there is the same border against its own fill (--field).
  ...[...GROUNDS, ...EVENING.slice(1, 6), '--field', '--well'].map((bg) => ['--neutral', bg, UI, 'control borders, a switch\'s track']),
  ...[...GROUNDS, '--field'].map((bg) => ['--line-strong', bg, UI, 'field borders']),
  ...[...GROUNDS, ...EVENING].map((bg) => ['--tide', bg, UI, 'a switch on, a checked box, a fill']),
  ...[...GROUNDS, ...EVENING].map((bg) => ['--focus', bg, UI, 'focus ring']),
  // A line, mark or icon that is the only sign of a state (the chosen tab's line) is --coral-text, never --coral
  // (docs/look.md): beside it the chosen tab's ink and the others' --ink-3 can be under 3:1 (2.79:1 in Sunrise).
  ...[...GROUNDS, ...EVENING].map((bg) => ['--coral-text', bg, UI, 'a state\'s only mark: the chosen tab\'s line']),
  // Step 29. The hero's card and the particle meter are glass on a stronger tint (--glass-solid at 80%), so their words
  // pass on every stop of the sky, on the sun and on the sea; the dock's words on its glass over the top of the sky; the
  // banner's Night tone has its links in the highlight; the intro's marked words sit on a sun band.
  ...['--sky-1', '--sky-2', '--sky-3', '--sky-4', '--sky-5', '--sun-1', '--water-1', '--water-2'].flatMap((sky) => [
    ['--ink', `--glass-solid@80|${sky}`, TEXT, 'the hero card\'s and the meter\'s words']]),
  ['--ink', '--glass|--sky-1', TEXT, 'the dock\'s words'], ['--ink-2', '--glass|--sky-1', TEXT, 'the dock\'s links'],
  ['--hl', '--well', TEXT, 'banner Night\'s links'], ...['--bg', ...EVENING].map((bg) => ['--ink', `--coral@55|${bg}`, LARGE, 'the intro\'s marked words']),
  ['--coral-text', '--well', TEXT, 'sun as text in a well'],
  // Step 45. Every word's colour on both sides of every ground, and the words on the sun and on gold on both sides of each.
  ...SIDES.flatMap((bg) => [...['--ink', '--ink-2', '--ink-3', '--hl', '--coral-text', '--err', '--ok'].map((fg) => [fg, bg, TEXT, 'words on a lit or shaded side']),
    ['--num', bg, LARGE, 'a big number on a lit or shaded side'], ['--num-lit', bg, LARGE, 'a big number\'s lit side'], ['--num-shade', bg, LARGE, 'a big number\'s shaded side'],
    ['--focus', bg, UI, 'focus ring on a lit or shaded side'],
    // Not held: a control's border against a raised card's lit corner, 2.70:1 in Dusk and 2.77:1 in Graphite. What shows
    // the control there is the same border against its own fill (--field, above).
    ...(bg === '--surface-2-lit' ? [] : [['--neutral', bg, UI, 'control borders on a lit or shaded side']])]),
  ...['--coral', '--gold'].flatMap((fill) => ['-lit', '-shade'].map((side) => [`--on-${fill.slice(2)}`, fill + side, TEXT, `words on a side of ${fill}`])),
  // A status chip's words, on 22% of each side of its colour (step 45), over the grounds a chip lies on and their sides.
  ...['--tide', '--ok', '--coral', '--gold'].flatMap((tone) => ['-lit', '-shade'].flatMap((side) => ['--bg', '--surface', '--surface-2', '--surface-2-lit', '--surface-2-shade', '--well-lit', '--well-shade']
    .map((bg) => ['--ink', `${tone}${side}@22|${bg}`, TEXT, `a status chip (${tone}), ${side.slice(1)} side`]))),
  // Step 52 (ASSERT 18, below): the words and signs whose colour is no token of its own, each on every ground it may lie on.
  ...[...GROUNDS, '--surface-2-lit', '--surface-2-shade'].flatMap((bg) => [
    ['color-mix(in oklab,var(--err) 92%,var(--ink))', `--err@10|${bg}`, TEXT, 'the portal\'s line of an error'],
    ['color-mix(in oklab,var(--err) 85%,var(--ink))', `--err@14|${bg}`, TEXT, 'an error at the top of a form'],
    ['--bg', `--ink@92|${bg}`, TEXT, 'the chosen segment, and the portal\'s chosen place on a computer']]),
  ['--bg', '--ink-3', TEXT, 'a step of the form that is behind'],
  ...['--err', '--ok', '--tide', '--neutral', '--coral-text'].map((fill) => ['--bg', fill, UI, 'a sign on a fill: ticks, and the pay page\'s mark']),
  ['#22110B', '#FFFFFF', TEXT, 'the arrow on the slide\'s knob'],
  // Not held: the sun (--coral) on a ground. It is the same in every set (D3373), and on Sunrise's light grounds it is
  // about 2.1 to 2.5:1; nothing depends on it: --coral is for fills with their own words on them (the Sun button is
  // known by its words, --on-coral on --coral, above), and the kicker's dash is decoration beside its words.
];

function colorOfPair(tokens, spec) {
  // 'a|b': a over b; '--tone@22': the tone at 22% (as color-mix(in oklab, tone 22%, transparent)); a value as the
  // stylesheet writes it (a color-mix) is resolved as the browser resolves it.
  const one = (s) => {
    const m = /^(--[\w-]+)@(\d+)$/.exec(s);
    if (m) { const c = colorOf(tokens, m[1]); return [...c.slice(0, 3), c[3] * Number(m[2]) / 100]; }
    return s.startsWith('--') ? colorOf(tokens, s) : valueOf(tokens, s, 0);
  };
  return spec.split('|').map(one).reduceRight((under, top) => (under ? over(top, under) : top), null);
}

/** Every pair a set is held to: PAIRS, then the top's words on the sky stops behind them in that set. */
export function pairsOf(tokens) {
  return [
    ...PAIRS,
    ...skyBehind(tokens, KICKER_AT).map((sky) => ['--ink-2', sky, TEXT, 'the top\'s kicker']),
    ...skyBehind(tokens, HEADING_AT).flatMap((sky) => [['--ink', sky, LARGE, 'the top\'s heading'], ['--hl', sky, LARGE, 'the top\'s heading, its last line']]),
  ];
}

function report() {
  const rows = [];
  for (const t of THEME_LIST) {
    const tokens = tokensOf(t.id);
    for (const [fg, bg, min, what] of pairsOf(tokens)) {
      const back = colorOfPair(tokens, bg);
      const r = contrast(over(fg.startsWith('--') ? colorOf(tokens, fg) : valueOf(tokens, fg, 0), back), back);
      const pair = `${fg} on ${bg}`, least = LARGE_ONLY[t.id]?.includes(pair) ? LARGE : min;
      rows.push({ set: t.id, pair, what, ratio: Math.floor(r * 100) / 100, min: least, ok: r >= least });
    }
  }
  return rows;
}

if (process.env.SC_CONTRAST) {
  for (const r of report()) console.log(`${r.ok ? '  ' : '!!'} ${r.set.padEnd(14)} ${r.pair.padEnd(32)} ${String(r.ratio).padStart(6)} (>= ${r.min}) ${r.what}`);
}

for (const theme of THEME_LIST) {
  test(`${theme.id}: every pair meets its contrast`, () => {
    const below = report().filter((r) => r.set === theme.id && !r.ok);
    assert.deepEqual(below.map((r) => `${r.pair} (${r.what}): ${r.ratio} < ${r.min}`), []);
  });
}

// ASSERT 18 (step 52): depth.md's rule is about every colour a word has, so the list above has to hold every one a stylesheet
// gives. A colour that is new to `color:` fails here until its pairs are in PAIRS, or it says below why it needs none.
const NO_PAIR = {
  inherit: 'its parent\'s, which is held', currentColor: 'the same', transparent: 'the words of a placeholder, which nobody reads',
  'var(--paper)': 'words on the portal\'s sky: test/sun.test.js holds them at every minute of the day',
  '#FFFFFF': 'another site\'s glyph on a dark set, 44 px and named beside or in its tooltip', 'light-dark(#000000,#FFFFFF)': 'the same, black in Sunrise',
  'color-mix(in oklab,var(--ink) 55%,var(--bg))': 'a control that is off', 'color-mix(in oklab,var(--on-coral) 70%,var(--coral))': 'a Sun button that is off',
  'var(--coral)': 'a meter\'s part, not a word', 'var(--gold)': 'a meter\'s part, not a word',
};
test('ASSERT 18: every colour a stylesheet gives a word is held on every ground, on both sides of each', () => {
  const held = new Set(PAIRS.map(([fg]) => (fg.startsWith('--') ? `var(${fg})` : fg)));
  const found = [], seen = new Set();
  for (const [file, css] of STYLES) {
    if (file.startsWith('public/themes/')) continue;
    for (const [, sel, body] of stripComments(css).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      for (const [, raw] of body.matchAll(/(?:^|[;\s])color:([^;}]+)/g)) {
        // --on-ok is no set's: what is drawn is the colour after it.
        const v = raw.trim().replace(/\s*!important$/, '').replace(/^var\(--on-ok,(.+)\)$/, '$1');
        seen.add(v);
        if (!held.has(v) && !(v in NO_PAIR)) found.push(`${file}: ${sel.trim().replace(/\s+/g, ' ')}: color: ${v}`);
      }
    }
  }
  assert.deepEqual(found, []);
  assert.ok(seen.has('var(--ink-2)') && seen.size > 15, `the stylesheets' colours are read: ${seen.size}`);
  assert.deepEqual(Object.keys(NO_PAIR).filter((v) => !seen.has(v)), [], 'a reason goes with its colour');
  // The words that stand on any ground are held on both sides of all five, and on the seven stops of the evening.
  const onSides = (fg) => [...SIDES, ...EVENING].filter((bg) => !PAIRS.some(([f, b]) => f === fg && b === bg));
  for (const fg of ['--ink', '--ink-2', '--ink-3', '--hl', '--coral-text', '--err', '--ok', '--num']) assert.deepEqual(onSides(fg), [], fg);
});

test('the lit and the shaded side: two colours in three sets, the colour itself in High contrast; the one exception is still one', () => {
  const sided = TOKENS.filter((k) => k.endsWith('-lit')).map((k) => k.slice(0, -4));
  assert.deepEqual(sided, ['--bg', '--bg-alt', '--surface', '--surface-2', '--well', '--coral', '--gold', '--ok', '--tide', '--mauve', '--num']);
  assert.deepEqual(TOKENS.filter((k) => k.endsWith('-shade')).map((k) => k.slice(0, -6)), sided, 'each has both');
  for (const t of THEME_LIST) {
    const tokens = tokensOf(t.id);
    for (const k of sided) {
      const [own, lit, shade] = [k, `${k}-lit`, `${k}-shade`].map((n) => tokens[n]);
      if (t.id === 'high-contrast') { assert.deepEqual([lit, shade], [own, own], `${k} is flat in High contrast`); continue; }
      const [a, b, c] = [lit, own, shade].map((v) => toOklab(parseColor(v))[0]);
      assert.ok(a > c && a > b, `${t.id} ${k}: the lit side is the lightest`);
      // Sunrise's well is the one colour lighter than its middle on both sides, by .002: a paper well takes its shade from the inner shadow.
      assert.ok(c < b + 0.003, `${t.id} ${k}: the shaded side is no lighter than the colour`);
    }
  }
  const sunrise = tokensOf('sunrise');
  for (const side of ['--well', '--well-shade']) assert.ok(contrast(colorOf(sunrise, '--coral-text'), colorOf(sunrise, side)) < TEXT, `${side}: if it now passes, take it out of LARGE_ONLY`);
});

test('the top\'s words: the sky behind them, in every set', () => {
  for (const id of ['dusk', 'graphite', 'sunrise', 'high-contrast']) {
    const tokens = tokensOf(id);
    assert.deepEqual(skyBehind(tokens, KICKER_AT), ['--sky-1', '--sky-2'], `${id}: the kicker`);
    assert.deepEqual(skyBehind(tokens, HEADING_AT), ['--sky-1', '--sky-2', '--sky-3'], `${id}: the heading ends above --sky-3's place`);
    assert.deepEqual(skyStops(tokens).map((s) => s.at), [0, 30, 55, 74, 82], `${id}: the sky's five stops`);
  }
});
