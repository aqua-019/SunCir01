// Step 14's themes. Start Line, the approved look, is the :root block the three pages share (site/templates/home.html,
// public/gallery/gallery.css, public/pay/pay.css); every other theme is public/themes/<id>.css. Each theme file sets
// every token Start Line defines and nothing else (custom properties on :root only), keeps the fonts, and agrees with
// lib/site/themes.js (its swatches and theme-color). Then every theme's contrast, from its stylesheet (WCAG 2.2):
// 4.5:1 for text, 3:1 for large text, control borders and the focus ring. Run with SC_CONTRAST=1 to print the table.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { THEME_LIST, themeOf } from '../lib/site/themes.js';
import { THEMES } from '../lib/site/spec.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// The declarations of a :root { ... } block, in order: [[name, value], ...].
function declarations(body) {
  return body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const i = d.indexOf(':');
    return [d.slice(0, i).trim(), d.slice(i + 1).trim()];
  });
}

function rootOf(css) {
  const m = /:root\s*\{([^}]*)\}/.exec(stripComments(css));
  assert.ok(m, 'a :root block');
  return declarations(m[1]);
}

const homeStyle = /<style>([\s\S]*?)<\/style>/.exec(read('site/templates/home.html'))[1];
const START_LINE = Object.fromEntries(rootOf(homeStyle).filter(([k]) => k.startsWith('--')));
const TOKENS = Object.keys(START_LINE);

function tokensOf(id) {
  if (id === 'start-line') return START_LINE;
  return Object.fromEntries(rootOf(read(`public/themes/${id}.css`)));
}

test('the three pages share one Start Line block of tokens', () => {
  const home = rootOf(homeStyle);
  assert.ok(TOKENS.length >= 60, 'Start Line names its colours, sizes and roundness as tokens');
  for (const file of ['public/gallery/gallery.css', 'public/pay/pay.css']) {
    assert.deepEqual(rootOf(read(file)), home, `${file}'s :root is the page style's`);
  }
  assert.equal(START_LINE['--text-size'], '100%');
  assert.equal(START_LINE['--r'], '0');
  assert.equal(START_LINE['--link-deco'], 'none');
});

test('themes.js lists the spec\'s themes, Start Line first and without a stylesheet', () => {
  assert.deepEqual(THEME_LIST.map((t) => t.id), THEMES);
  assert.equal(THEME_LIST[0].id, 'start-line');
  assert.equal(THEME_LIST[0].stylesheet, null);
  assert.equal(themeOf('nope').id, 'start-line');
  for (const t of THEME_LIST) {
    assert.ok(t.name && t.line && !t.line.includes('\n'), `${t.id} has a name and one line`);
    if (t.id !== 'start-line') assert.equal(t.stylesheet, `/themes/${t.id}.css`);
  }
  const files = readdirSync(new URL('../public/themes/', import.meta.url)).sort();
  assert.deepEqual(files, THEME_LIST.filter((t) => t.stylesheet).map((t) => `${t.id}.css`).sort(), 'one file per theme, no other');
});

for (const theme of THEME_LIST.filter((t) => t.stylesheet)) {
  test(`${theme.id}.css sets every Start Line token and nothing else, on :root only`, () => {
    const css = stripComments(read(`public/themes/${theme.id}.css`)).trim();
    assert.match(css, /^:root\s*\{[^{}]*\}$/, 'one :root rule and nothing else');
    const decls = rootOf(css);
    const names = decls.map(([k]) => k);
    assert.equal(new Set(names).size, names.length, 'each token once');
    for (const k of names) assert.ok(k.startsWith('--'), `${k} is a custom property`);
    assert.deepEqual([...names].sort(), [...TOKENS].sort(), 'exactly Start Line\'s tokens');
    const mine = Object.fromEntries(decls);
    for (const k of ['--font-d', '--font-b', '--ease', '--dur-sheet']) assert.equal(mine[k], START_LINE[k], `${k} as Start Line's`);
    for (const [k, v] of decls) assert.ok(!/var\(|url\(|expression|!important/i.test(v), `${k} is a plain value`);
  });
}

for (const theme of THEME_LIST) {
  test(`${theme.id}: themes.js's swatches and theme-color are its stylesheet's`, () => {
    const tokens = tokensOf(theme.id);
    assert.equal(theme.swatches.length, 5);
    for (const s of theme.swatches) assert.equal(tokens[s.token]?.toUpperCase(), s.color.toUpperCase(), `${s.token}`);
    assert.equal(tokens['--bg'].toUpperCase(), theme.theme_color.toUpperCase(), 'theme-color is the background');
  });
}

// ---------------------------------------------------------------- contrast
function rgb(hex) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  assert.ok(m, `${hex} is a hex colour`);
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
function luminance(hex) {
  const [r, g, b] = rgb(hex).map((c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const TEXT = 4.5, LARGE = 3, UI = 3;
const SURFACES = ['--bg', '--surface', '--surface-2'];

// The top's words on the sky. Measured in the browser from their ink (not their boxes) at the screenshot sizes,
// 390 x 844 and 1440 x 900, as a share of the top's height (step 21): the kicker's letters lie between 13.4% (390) and
// 19.7% (1440); the heading's from 17.3% (390) down to 52.4% (1440), where its gold line ends. At 390 the heading ends at
// 33.8%. The sky is .hero's linear-gradient in site/templates/home.html, read below with each theme's tokens. Light
// letters on a sky blended between two stops are at their weakest at one of the stops (luminance is convex along the
// blend), so the stops that bound the letters' rows are enough: the last stop at or above the top letter, every stop
// among the letters, and the first stop at or below the bottom one. From step 21 Start Line's sky holds --sky-hold from
// 48% to 52.5% and only then turns coral (--sky-4 at 53.6%), so its heading ends over --sky-hold. In the other themes
// --sky-hold is their --sky-3, at --sky-3's own place (46%), so their sky is drawn as before. With the banner on, or
// in a window shorter than about 790 px at 1440 wide, the heading sits lower on the sky than this: see "Contrast" in
// docs/themes.md.
export const KICKER_AT = [13.4, 19.7];
export const HEADING_AT = [17.3, 52.4];

const heroCss = /\.hero\{[^}]*background:linear-gradient\(180deg,([^{}]*)\)\}/.exec(homeStyle);
// [[colour token, position token or literal], ...], as written.
const SKY = heroCss[1].split(/,(?![^(]*\))/).map((stop) => {
  const m = /^var\((--[\w-]+)\)\s+(var\((--[\w-]+)\)|[\d.]+%)$/.exec(stop.trim());
  assert.ok(m, `a sky stop is a token at a place: ${stop}`);
  return [m[1], m[3] || m[2]];
});

/** The sky's stops in a theme: [{ token, color, at }], each place resolved (a place above the one before is that one, as CSS draws it). */
export function skyStops(tokens) {
  let last = 0;
  return SKY.map(([token, at]) => {
    const v = at.startsWith('--') ? tokens[at] : at;
    assert.match(v, /^[\d.]+%$/, `${at} is a percentage`);
    last = Math.max(last, parseFloat(v));
    return { token, color: tokens[token], at: last };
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

export const PAIRS = [
  ...SURFACES.flatMap((bg) => [['--ink', bg, TEXT, 'text'], ['--ink-2', bg, TEXT, 'second text']]),
  ['--ink', '--field', TEXT, 'typed text'],
  ['--ink', '--sea', TEXT, 'text on the band (top)'], ['--ink-2', '--sea', TEXT, 'second text on the band (top)'],
  ['--ink', '--deep', TEXT, 'text on the band (bottom)'], ['--ink-2', '--deep', TEXT, 'second text on the band (bottom)'],
  ...SURFACES.map((bg) => ['--gold', bg, TEXT, 'gold words']),
  ['--coral', '--bg', TEXT, 'coral words'],
  ['--on-coral', '--coral', TEXT, 'on coral'],
  ['--on-navy', '--gold', TEXT, 'on gold'],
  ['--on-navy', '--navy', TEXT, 'on a chosen control'],
  ['--tag-ink', '--tag-bg', TEXT, 'tags'],
  ['--on-navy', '--gold', TEXT, 'banner, Gold'],
  ['--on-coral', '--coral', TEXT, 'banner, Coral'],
  ['--ink', '--deep', TEXT, 'banner, Night'],
  ['--err', '--bg', TEXT, 'errors'], ['--err', '--surface', TEXT, 'errors in a window'],
  ['--on-paper', '--paper', TEXT, 'the pass'], ['--on-paper-2', '--paper', TEXT, 'the pass, small print'],
  ['--ink-hi', '--toast-bg', TEXT, 'toasts'],
  ['--bg', '--ink', TEXT, 'an open question\'s sign'],
  ...[...SURFACES, '--field'].map((bg) => ['--line-strong', bg, UI, 'control borders']),
  ...SURFACES.map((bg) => ['--focus', bg, UI, 'focus ring']),
];

/** Every pair a theme is held to: PAIRS, then the top's words on the sky stops behind them in that theme. */
export function pairsOf(tokens) {
  return [
    ...PAIRS,
    ...skyBehind(tokens, KICKER_AT).map((sky) => ['--gold', sky, TEXT, 'the top\'s kicker']),
    ...skyBehind(tokens, HEADING_AT).flatMap((sky) => [['--ink-hi', sky, LARGE, 'the top\'s heading'], ['--gold', sky, LARGE, 'the top\'s heading, gold']]),
  ];
}

function report() {
  const rows = [];
  for (const t of THEME_LIST) {
    const tokens = tokensOf(t.id);
    for (const [fg, bg, min, what] of pairsOf(tokens)) {
      const r = contrast(tokens[fg], tokens[bg]);
      rows.push({ theme: t.id, pair: `${fg} on ${bg}`, what, ratio: Math.floor(r * 100) / 100, min, ok: r >= min });
    }
  }
  return rows;
}

if (process.env.SC_CONTRAST) {
  for (const r of report()) console.log(`${r.ok ? '  ' : '!!'} ${r.theme.padEnd(14)} ${r.pair.padEnd(28)} ${String(r.ratio).padStart(6)} (>= ${r.min}) ${r.what}`);
}

for (const theme of THEME_LIST) {
  test(`${theme.id}: every pair meets its contrast`, () => {
    const below = report().filter((r) => r.theme === theme.id && !r.ok);
    assert.deepEqual(below.map((r) => `${r.pair} (${r.what}): ${r.ratio} < ${r.min}`), []);
  });
}

test('the top\'s words: the sky behind them, in every theme', () => {
  // Start Line (step 21): the heading's last line ends over the hold, above the coral.
  assert.deepEqual(skyBehind(START_LINE, KICKER_AT), ['--sky-1', '--sky-2']);
  assert.deepEqual(skyBehind(START_LINE, HEADING_AT), ['--sky-1', '--sky-2', '--sky-3', '--sky-hold']);
  const hold = skyStops(START_LINE).filter((s) => s.token === '--sky-hold');
  assert.deepEqual(hold.map((s) => s.at), [48, 52.5]);
  assert.ok(hold[0].at <= HEADING_AT[1] && HEADING_AT[1] <= hold[1].at, 'the heading ends inside the hold');
  // The other three: the hold is their --sky-3 at --sky-3's place, so their sky is drawn as before step 21, and their
  // heading is held to --sky-4 as before.
  for (const t of THEME_LIST.filter((x) => x.id !== 'start-line')) {
    const tokens = tokensOf(t.id);
    assert.equal(tokens['--sky-hold'], tokens['--sky-3'], `${t.id}: the hold is --sky-3`);
    assert.equal(tokens['--sky-hold-from'], '46%', `${t.id}: from --sky-3's place`);
    assert.equal(tokens['--sky-hold-to'], '46%', `${t.id}: to --sky-3's place`);
    assert.deepEqual(skyBehind(tokens, HEADING_AT), ['--sky-1', '--sky-2', '--sky-3', '--sky-hold', '--sky-4']);
  }
});
