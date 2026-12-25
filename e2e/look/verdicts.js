// The ASSERT checks' verdicts (step 36, docs/design/0.6/SP-06.md): what may be glass, what counts as a control, and
// one pure function for each ASSERT a browser reads, from a reading (in-page.js) to its findings. Nothing here needs a
// page, so test/look-asserts.test.js holds each with made-up readings. A finding is { assert, element, measured } and,
// where the measure is a count, { count }; asserts.spec.js prints it as
//   ASSERT <n> · <view> · <set> · <width> · <element> · <measured>
// in a failure, as the same line after `look-known ` where the known list covers it, and each visit of the loop as
//   look-reading <view> at <width> <what each ASSERT measured there, as JSON>

export const SETS = ['dusk', 'graphite', 'sunrise', 'high-contrast'];
/** A view's colour set: the site's (theme), the portal's (portalSet), or the kit page's own, which is in its name. */
export const setOf = (view) => view.theme || view.portalSet || (/^(?:kit|pressed)-(.+)$/.exec(view.name) || [])[1] || 'dusk';

// ---------------------------------------------------------------- ASSERT 1: what may be glass, and what never is
// Each entry: the selector, its kind (a control, the hero card, or a window's chrome) and why. `layer` is what
// ASSERT 6 takes it for: a bar or dock, a window or sheet and a toast are a layer each, with the glass they hold; the
// rest (controls, the hero card) is the page's own glass, one layer together.
export const GLASS = [
  // the kit's own classes (public/look.css, "glass")
  { sel: '.lk-clear', kind: 'control', layer: 'control', why: 'the Clear glass button' },
  { sel: '.lk-icon', kind: 'control', layer: 'control', why: 'an icon in a round glass button' },
  { sel: '.lk-search', kind: 'control', layer: 'control', why: 'the glass field, for search' },
  { sel: '.lk-seg', kind: 'control', layer: 'control', why: 'segmented tabs: the row is one control' },
  { sel: '.lk-confirm', kind: 'control', layer: 'control', why: 'slide to confirm' },
  { sel: '.lk-word', kind: 'control', layer: 'control', why: 'a one-word badge over a photo' },
  { sel: '.lk-caption', kind: 'control', layer: 'control', why: 'a caption pill over a photo or a video' },
  { sel: '.lk-dock', kind: 'control', layer: 'bar', why: 'the floating dock: navigation' },
  { sel: '.lk-tabbar', kind: 'control', layer: 'bar', why: 'the bottom bar: navigation' },
  { sel: '.lk-toast', kind: 'control', layer: 'toast', why: 'a toast' },
  { sel: '.lk-alert', kind: 'window', layer: 'sheet', why: 'an alert' },
  { sel: '.lk-sheet', kind: 'window', layer: 'sheet', why: 'a sheet\'s chrome, over its opaque body' },
  // the same things under a part's own class
  { sel: '.lk-glass', kind: 'hero card', layer: 'hero card', why: 'the one card that is glass: the hero\'s next event (PAIR-965)' },
  { sel: '.lk-window', kind: 'window', layer: 'sheet', why: 'a window: its chrome, over its opaque body' },
  { sel: '.lk-head', kind: 'window', layer: 'sheet', why: 'the header bar of an opaque window' },
  { sel: '.lk-curtain', pseudo: '::backdrop', kind: 'window', layer: 'sheet', why: 'the scrim of a menu over the whole page' },
  { sel: '.help-q', kind: 'control', layer: 'control', why: 'the portal\'s "?", a round glass button' },
  { sel: '.gal .ph-c', kind: 'control', layer: 'control', why: 'the gallery\'s caption pill on a photo' },
];
// A panel, a card, a table or a list with glass fails whatever the list above says.
export const OPAQUE = [
  { sel: '.lk-panel', what: 'a panel' },
  { sel: '.lk-raised', what: 'a raised card' },
  { sel: '.lk-well', what: 'a well' },
  { sel: '.lk-media', what: 'a media card' },
  { sel: '.lk-table, table, thead, tbody, tfoot, tr, th, td', what: 'a table' },
  { sel: 'ul, ol, dl', what: 'a list' },
  { sel: 'article', what: 'a card' },
];

// ---------------------------------------------------------------- what the page is asked to read
/** What can be pressed (ASSERT 11). The last clause is what only the keyboard reaches unless it shows a pointer. */
export const PRESSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="link"], [role="menuitem"], [role="option"]';
export const INTERACTIVE = PRESSABLE + ', [tabindex]:not([tabindex="-1"])';
/** What can be a control with a fill of its own (ASSERT 2): a label is one where it is drawn as a button. */
export const CONTROLS = 'a[href], button, input, select, textarea, summary, label, [role="button"], [role="tab"], [role="switch"], [role="link"], [role="menuitem"], .lk-btn, .btn';
/** The navigation's links (ASSERT 10): the dock, the phone menu, the pay page's bar, and the portal's places. */
export const NAV = '.lk-dock a[href], .sc-nav > *, .sc-menu nav > *, .pay-bar a[href], .ad-bar a.logo, .ad-tabs a, .lk-tabbar > a';
/** What shows a state by its colour (ASSERT 4): dots and chips, bars and meters, and a chosen item of a row. */
export const CHIPS = '.lk-status, .lk-count, .lk-tag, .lk-word, .lk-tally, .pay-chip, .ed-badge, .set-on';
export const BARS = 'meter, progress, .lk-bar, .nb-pay-bar';
export const CHOSEN = '[aria-current]:not([aria-current="false"]), [aria-selected="true"], [aria-pressed="true"], label:has(> input:checked)';
/** What is a window when it is drawn (ASSERT 2 counts inside each on its own). */
export const WINDOWS = 'dialog[open], [role="dialog"], [role="alertdialog"], .door-scan, .ed-hp.full, .ed-sheet, section.mail';
/** Classes that say how the page stands at this moment, not what an element is: the header once the page has scrolled,
 *  a row of tabs with more to one side, a dip and a highlight that pass by themselves, a press and a number that turns. A finding's element is named
 *  without them, so that it has one name, and its entry in the known list goes on matching it. */
export const PASSING = ['stuck', 'lk-more-start', 'lk-more-end', 'dip', 'ed-hit', 'lk-down', 'lk-rolls'];
export const RANKS = ['lk-sun', 'lk-clear', 'lk-ledge'];
/** The one listed exception to "every curve is a spring" and to "nothing runs for ever": the Sun button's sheen. */
export const SHEEN = { name: 'lk-sheen', timing: 'linear' };
/** Step 44, two more, by name. A busy button's ring turns at a constant rate until the answer comes: that is how
 *  "working" looks, and it is a still ring under reduced motion and with Motion off. The radio's wave bars step, each at
 *  its own tempo, while a set plays, and stop with it. */
export const TURN = { name: 'lk-turn', timing: 'linear' };
export const WAVES = { name: 'radioWave', timing: /^steps\(/ };
/** Step 46: what is tied to the scroll (docs/design/0.8/motion.md), by name. It has no time and so no curve: it stands where
 *  the page stands, on a scroll timeline, never on the clock. */
export const SCROLLED = ['sunSets', 'pathFades', 'eveFills', 'stepRises'];
const scrolled = (row) => row.kind === 'animation' && row.timing === 'linear' && !!row.timeline && row.timeline !== 'auto' && SCROLLED.includes(row.name);
const constant = (row) => row.kind === 'animation' && [SHEEN, TURN, WAVES].some((x) => row.name === x.name && (x.timing instanceof RegExp ? x.timing.test(row.timing) : row.timing === x.timing));
/** The kit page shows every variant at once, by design: the three ranks in their sizes, a bar, a window and a toast side
 *  by side. So what counts how many stand on one screen (ASSERT 2 and 6) is not asked of it (step 44). */
export const EVERY_VARIANT = /^(kit|pressed)-/;
/** The two springs, as a reading names a curve that computes to one of them. */
export const SPRINGS = ['var(--spring)', 'var(--spring-fx)'];
export const TARGET = 44;       // px, each way (D0551)
export const GAP = 8;           // px between two glass controls (D6559)
export const LAYERS = 3;        // glass layers drawn at once (D1781)
export const CHROMA = 0.05;     // a navigation link's own fill, at most
export const PRESS_MS = 150;    // from the press to the pressed look (LAW-17)
/** What the layout's rounding, and the hit test's search to 1/64 px each way, may hide of a pixel. */
export const SLACK = 0.1;
/** What the browser's snapping of a clip to whole pixels may hide of a touch that does not end at the control's own edges. */
export const SNAP = 0.5;

/**
 * What look() is given for a view: where to read, how to walk, and the lists above. A view that is the whole page is
 * walked top to bottom; one with a target is read where the target shows; one that is a part of the page (`scope`) or
 * the page as the screen has it (`screen`: a window open over it, a place it was scrolled to) is read where it stands.
 */
export function cfgFor(shown = {}, part = 'still') {
  return {
    part, scope: shown.scope || null, exclude: shown.exclude || null,
    walk: shown.target ? 'target' : shown.scope || shown.screen ? 'stay' : 'page',
    glass: GLASS.map(({ sel, pseudo, layer }) => ({ sel, pseudo: pseudo || '', layer })), opaque: OPAQUE.map(({ sel }) => ({ sel })),
    controls: CONTROLS, interactive: INTERACTIVE, pressable: PRESSABLE, nav: NAV, chips: CHIPS, bars: BARS, chosen: CHOSEN, windows: WINDOWS,
    passing: PASSING, ranks: RANKS, cap: TARGET,
  };
}

// ---------------------------------------------------------------- colour, as the browser computes it
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function oklabOf([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function linearOf([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
/**
 * A computed colour: { rgb: [r, g, b] in sRGB from 0 to 1, a, L, C } (C is its OKLCH chroma), or null for a form this
 * does not read. Reads what Chromium writes back: rgb() and rgba(), oklch(), oklab(), color(srgb …) and transparent.
 */
export function colourOf(text) {
  const t = String(text || '').trim().toLowerCase();
  if (t === 'transparent') return { rgb: [0, 0, 0], a: 0, L: 0, C: 0 };
  const m = /^(rgba?|oklch|oklab|color)\(\s*(.*?)\s*\)$/.exec(t);
  if (!m) return null;
  const parts = m[2].replace(/[,/]/g, ' ').trim().split(/\s+/);
  const space = m[1] === 'color' ? parts.shift() : m[1];
  const n = parts.map((x) => (x === 'none' ? 0 : x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x)));
  if (n.length < 3 || n.some((x) => Number.isNaN(x))) return null;
  const a = n.length > 3 ? n[3] : 1;
  const clamp = (rgb) => rgb.map((c) => Math.min(1, Math.max(0, c)));
  if (space === 'rgb' || space === 'rgba' || space === 'srgb' || space === 'srgb-linear') {
    const rgb = space === 'srgb' ? n.slice(0, 3) : space === 'srgb-linear' ? n.slice(0, 3).map(gam) : n.slice(0, 3).map((c) => c / 255);
    const [L, A, B] = oklabOf(rgb.map(lin));
    return { rgb: clamp(rgb), a, L, C: Math.hypot(A, B) };
  }
  if (space === 'oklch') {
    const h = (n[2] * Math.PI) / 180;
    return { rgb: clamp(linearOf([n[0], n[1] * Math.cos(h), n[1] * Math.sin(h)]).map(gam)), a, L: n[0], C: n[1] };
  }
  if (space === 'oklab') return { rgb: clamp(linearOf(n.slice(0, 3)).map(gam)), a, L: n[0], C: Math.hypot(n[1], n[2]) };
  return null;
}
const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** WCAG's contrast ratio of two computed colours, each taken as it is (its alpha is not laid over a ground). */
export function contrastOf(a, b) {
  const x = colourOf(a), y = colourOf(b);
  if (!x || !y) return null;
  const [hi, lo] = [luminance(x.rgb), luminance(y.rgb)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

const r2 = (n) => Math.round(n * 100) / 100;
const short = (text, most = 56) => (String(text).length > most ? String(text).slice(0, most - 1) + '…' : String(text));
const some = (list, most = 4) => (list.length > most ? list.slice(0, most).join(' + ') + ` + ${list.length - most} more` : list.join(' + '));
const layerOf = (row) => (row.allow >= 0 && GLASS[row.allow] ? GLASS[row.allow].layer : 'other');

// ---------------------------------------------------------------- ASSERT 1
/** Glass only on controls: every glass element of the view's part is on the list, and none is a panel, card, table or list. */
export function glassOnControls(still) {
  const out = [];
  for (const row of still.glass || []) {
    if (!row.scope) continue;
    if (row.opaque >= 0) out.push({ assert: 1, element: row.el, measured: `${OPAQUE[row.opaque].what} with glass: backdrop-filter ${short(row.filter)}` });
    else if (row.allow < 0) out.push({ assert: 1, element: row.el, measured: `glass on what is not a control, the hero card or a window's chrome: backdrop-filter ${short(row.filter)}` });
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 2
/** One accent-filled control: among those a pointer can reach on the screen at each position, and in each open window. */
export function oneSun(still) {
  const out = [], seen = new Map();
  for (const stop of (still.walk && still.walk.stops) || []) {
    const reach = stop.suns.filter((s) => s.hit);
    if (reach.length < 2) continue;
    const key = reach.map((s) => s.el).join(' + ');
    if (seen.has(key)) { seen.get(key).at.push(stop.y); continue; }
    const finding = { assert: 2, element: some(reach.map((s) => s.el + (s.off ? ' (disabled)' : ''))), count: reach.length, at: [stop.y] };
    seen.set(key, finding);
    out.push(finding);
  }
  for (const f of out) {
    f.measured = `${f.count} accent-filled controls on the screen at once, at scroll ${f.at[0]}${f.at.length > 1 ? ` and ${f.at.length - 1} more position${f.at.length > 2 ? 's' : ''}` : ''}`;
    delete f.at;
  }
  for (const win of still.windows || []) {
    if (win.suns.length > 1) out.push({ assert: 2, element: win.el, measured: `${win.suns.length} accent-filled controls in this window: ${some(win.suns)}`, count: win.suns.length });
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 4
/** No state by colour alone: a chip has a word or a sign, a bar has words, a chart's series differ by more than colour, a chosen item by more than the colour of its words. */
export function stateBeyondColour(still) {
  const out = [], c = still.colour || {};
  for (const row of (c.chips && c.chips.bare) || []) out.push({ assert: 4, element: row.el, measured: `a chip with no word, icon or dash beside its colour (${row.bg})` });
  for (const row of (c.bars && c.bars.bare) || []) out.push({ assert: 4, element: row.el, measured: 'a bar with no words beside it' });
  for (const chart of c.charts || []) {
    const pairs = chart.lines.map((l) => `${l.dash}|${l.width}`);
    if (new Set(pairs).size !== pairs.length) out.push({ assert: 4, element: chart.el, measured: `two lines of the chart share their dash and their width (${pairs.join('; ')})` });
    if (chart.lines.length < 2) continue;
    const legend = chart.legend;
    if (!legend || legend.hidden) out.push({ assert: 4, element: chart.el, measured: `${chart.lines.length} lines and no legend shown` });
    else if (legend.items.length !== chart.lines.length) out.push({ assert: 4, element: chart.el, measured: `${chart.lines.length} lines and ${legend.items.length} in the legend` });
    else {
      if (legend.items.some((i) => !i.words || !i.key)) out.push({ assert: 4, element: chart.el, measured: 'a legend entry with no words or no key' });
      const dashes = (list) => list.map((x) => x.dash).sort().join(';');
      if (dashes(legend.items) !== dashes(chart.lines)) out.push({ assert: 4, element: chart.el, measured: `the legend's keys (${dashes(legend.items)}) are not the lines' dashes (${dashes(chart.lines)})` });
    }
  }
  for (const bar of c.payBars || []) {
    if (!bar.rows) { out.push({ assert: 4, element: bar.el, measured: 'a bar of shares with no table beside it' }); continue; }
    const shares = bar.rows.filter((r) => r.share);
    if (bar.fills.length !== shares.length) out.push({ assert: 4, element: bar.el, measured: `${bar.fills.length} parts in the bar and ${shares.length} rows with a share` });
    if (shares.some((r) => r.kind === 'unpaid') && !bar.fills.some((f) => /^url\(/.test(f))) out.push({ assert: 4, element: bar.el, measured: 'the unpaid part has no stripe: its fill is a colour only' });
    if (bar.rows.some((r) => !r.swatch || !r.words)) out.push({ assert: 4, element: bar.el, measured: 'a row of the table with no swatch or no words' });
  }
  for (const row of c.chosen || []) {
    if (row.differs.length) continue;
    let pair = row.colours[0] !== row.colours[1] ? row.colours : null;
    if (!pair && row.inner) {
      const at = row.inner[0].findIndex((v, i) => v !== row.inner[1][i]);
      if (at >= 0 && row.inner[1][at]) pair = [row.inner[0][at], row.inner[1][at]];
    }
    if (!pair) { out.push({ assert: 4, element: row.el, measured: 'a chosen item that looks the same as the ones beside it' }); continue; }
    const ratio = contrastOf(pair[0], pair[1]);
    if (ratio === null) out.push({ assert: 4, element: row.el, measured: `chosen by colour alone, in colours this cannot read (${pair.join(' against ')})` });
    else if (ratio < 3) out.push({ assert: 4, element: row.el, measured: `chosen by colour alone: ${pair[0]} against ${pair[1]}, ${r2(ratio)}:1 (under 3:1, so lightness does not tell it either)` });
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 6
const LAYER_WORDS = { bar: ['bar', 'bars'], sheet: ['window', 'windows'], toast: ['toast', 'toasts'] };
/**
 * The glass layers among the glass elements on the screen at one position: each bar or dock is one, with what it
 * holds; each window or sheet is one, with its header, its scrim and the glass inside it; each toast is one, with
 * its button; and the page's own glass, all of it together, is one.
 */
export function layersOf(rows, hosts = []) {
  const layers = new Map();
  for (const row of rows) {
    const own = !(row.host >= 0);
    const key = own ? 'page' : `${row.layer} ${row.host}`;
    if (!layers.has(key)) layers.set(key, { layer: own ? 'page' : row.layer, el: own ? '' : hosts[row.host] || row.el, rows: [] });
    layers.get(key).rows.push(row);
  }
  return [...layers.values()];
}
/** At most three glass layers at once, at each position. Only glass that blurs (a blur above 0) and is drawn on the screen is read. */
export function glassAtOnce(still) {
  const out = [], seen = new Set();
  for (const stop of (still.walk && still.walk.stops) || []) {
    const rows = stop.glass.map((g) => still.glass[g.i]), layers = layersOf(rows, still.hosts);
    if (layers.length <= LAYERS) continue;
    const key = layers.map((l) => `${l.layer} ${l.el}`).sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const own = layers.find((l) => l.layer === 'page');
    const said = Object.entries(LAYER_WORDS).map(([layer, [one, many]]) => { const n = layers.filter((l) => l.layer === layer).length; return n ? `${n} ${n > 1 ? many : one}` : ''; }).filter(Boolean);
    if (own) said.push(`the page's own glass (${own.rows.length} element${own.rows.length > 1 ? 's' : ''})`);
    out.push({ assert: 6, element: some(layers.map((l) => (l.layer === 'page' ? `the page's own glass: ${some(l.rows.map((r) => r.el), 2)}` : l.el)), 6), count: layers.length,
      measured: `${layers.length} glass layers at once, at scroll ${stop.y}: ${said.join(', ')}; ${rows.length} glass elements in all` });
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 7
/** Every curve is one of the two springs: each transition item that takes time or waits, and each named animation. */
export function springsOnly(motion) {
  const out = [], p = motion.probe || {};
  const set = [p.spring, p.springFx].filter((v) => /^(linear|cubic-bezier)\(/.test(v || '')).length;
  const moves = motion.moves || [];
  if (set < 2 && moves.length) out.push({ assert: 7, element: 'html', measured: `the springs are not set here: var(--spring) computes to ${p.spring || 'nothing'} and var(--spring-fx) to ${p.springFx || 'nothing'}` });
  for (const row of moves) {
    // The page writes a curve that computes to a spring by the spring's name (in-page.js).
    if (SPRINGS.includes(row.timing)) continue;
    if (constant(row) || scrolled(row)) continue;
    // A change of no length has no curve: it is a step, whenever it comes (the bottom bar's visibility, step 44).
    if (row.kind === 'transition' && !row.duration) continue;
    out.push({ assert: 7, element: row.el, measured: `${row.kind} ${row.name}: ${short(row.timing, 40)} over ${row.duration}s${row.delay ? `, after ${row.delay}s` : ''}${row.iterations && row.iterations !== '1' ? `, ${row.iterations} times` : ''}${row.n > 1 ? ` (${row.n} such)` : ''}` });
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 8
/** Under reduced motion, or with Motion off: no animation runs and no sheen is built. */
export function nothingMoves(still) {
  const out = [];
  for (const a of still.animations || []) out.push({ assert: 8, element: a.el || 'document', measured: `an animation where none may run: ${a.name} (${a.state})` });
  for (const s of still.sheens || []) out.push({ assert: 8, element: s.el, measured: 'the sheen is built where none may be' });
  return out;
}
/** The water: at least its still frame, and nothing drawn after it. `first` and `later` are __scLookDraws() rows. */
export function stillWater(first, later, water = 'canvas#sea') {
  const out = [];
  const was = (first || []).find((c) => c.el.startsWith(water)), now = (later || []).find((c) => c.el.startsWith(water));
  if (!was || !now) return [{ assert: 8, element: water, measured: 'the water\'s canvas is not in the page' }];
  if (now.draws < 1) out.push({ assert: 8, element: water, measured: 'the water drew nothing: no still frame' });
  if (now.draws > was.draws) out.push({ assert: 8, element: water, measured: `the water drew ${now.draws - was.draws} more frame${now.draws - was.draws > 1 ? 's' : ''} after its still (${was.draws} to ${now.draws})` });
  return out;
}

// ---------------------------------------------------------------- ASSERT 9
/**
 * A press: the pressed look came within 150 ms. A look that is there by the second frame after the press is as soon
 * as the page can show it on that machine, so a slow frame alone is not a finding; no look at all is one.
 */
export function pressedInTime(press) {
  const element = `${press.kind}: ${press.el}`;
  if (press.missed) return [{ assert: 9, element, measured: 'the press did not reach it' }];
  if (press.restless) return [{ assert: 9, element, measured: 'it never came to rest under the pointer (or the pointer is not over it), so a press cannot be told from what already moves' }];
  // A slider's thumb and track are read by which of their rules apply (in-page.js): the finding says that is all it saw of them.
  const parts = press.partRules === undefined ? '' : ` (of its thumb and track, the browser's own parts, only which of their ${press.partRules} rule${press.partRules === 1 ? '' : 's'} apply can be read)`;
  if (press.first === null || press.first === undefined) return [{ assert: 9, element, measured: `no pressed look: nothing it draws changed while it was held${parts}` }];
  if (press.first > PRESS_MS && press.frames > 2) return [{ assert: 9, element, measured: `its pressed look came ${r2(press.first)} ms after the press, on frame ${press.frames} (${press.on})` }];
  return [];
}

// ---------------------------------------------------------------- ASSERT 10
/** A navigation link's own fill is not saturated, and is not a picture. */
export function navStaysNeutral(still) {
  const out = [];
  for (const row of still.nav || []) {
    const c = colourOf(row.bg);
    if (!c) out.push({ assert: 10, element: row.el, measured: `a fill this cannot read: ${row.bg}` });
    else if (c.a > 0 && c.C > CHROMA) out.push({ assert: 10, element: row.el, measured: `its own fill ${row.bg} has a chroma of ${r2(c.C)} (over ${CHROMA})` });
    if (row.image && row.image !== 'none') out.push({ assert: 10, element: row.el, measured: `a background image on a navigation link: ${short(row.image)}` });
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 11
/**
 * Every target takes a touch 44 px wide and 44 px tall, by the hit test. A side measured to the control's own edge is
 * exact; where the touch ends elsewhere (row.loose: at the end of what the control adds to itself, or at a clip) the
 * browser may have snapped half a pixel away, and that much is allowed.
 */
export function targets44(still) {
  const out = [];
  for (const row of (still.targets && still.targets.small) || []) {
    const [w, h] = row.hit, loose = row.loose || [false, false];
    if (w >= TARGET - SLACK - (loose[0] ? SNAP : 0) && h >= TARGET - SLACK - (loose[1] ? SNAP : 0)) continue;
    const why = [];
    for (const [side, what] of Object.entries(row.beside || {})) if (what) why.push(`${side}: ${what}`);
    if (row.clip) why.push('it has a clip-path, which cuts the touch with the paint');
    out.push({ assert: 11, element: row.el, measured: `${w} × ${h} px to the touch (its box ${row.box[0]} × ${row.box[1]})${why.length ? '; ' + why.join('; ') : ''}` });
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 12
const px = (v) => (/^-?[\d.]+px$/.test(v) ? parseFloat(v) : NaN);
/** Shape by rank, as docs/design/0.6/tokens.md gives each: a row of the reading is one shape as some buttons compute it. */
export function shapeByRank(still) {
  const out = [], squircle = still.probe && still.probe.cornerShape;
  for (const row of still.shapes || []) {
    const radii = row.radius, same = radii.every((r) => r === radii[0]), r = px(radii[0]);
    const drawnAs = `radius ${same ? radii[0] : radii.join(' ')}${row.clip && row.clip !== 'none' ? `, clip-path ${short(row.clip, 44)}` : ''}${row.corner ? `, corner ${row.corner}` : ''}`;
    const fail = (why) => out.push({ assert: 12, element: row.el, measured: `${why}: ${drawnAs}${row.n > 1 ? ` (${row.n} such)` : ''}` });
    const noClip = !row.clip || row.clip === 'none';
    if (row.legacy) { fail('a button of no rank (the old look\'s .btn)'); continue; }
    if (row.icon) {
      if (!(same && noClip && (radii[0] === '50%' || r >= row.height / 2))) fail('an icon button that is not round');
      continue;
    }
    if (row.ranks.length !== 1) { fail(row.ranks.length ? `a button of ${row.ranks.length} ranks (${row.ranks.join(' and ')})` : 'a button of no rank'); continue; }
    const rank = row.ranks[0];
    if (rank === 'lk-sun') {
      if (!(same && noClip && r >= 20 && r <= 22)) fail('a Sun that is not 20 to 22 px at the corners');
      else if (squircle && row.corner && !/squircle|superellipse\(2\)/.test(row.corner)) fail('a Sun whose corner is not a squircle where the browser can draw one');
    } else if (rank === 'lk-ledge') {
      if (!(same && noClip && r === 10)) fail('a Ledge button that is not 10 px at the corners');
    } else if (rank === 'lk-clear') {
      if (!(same && noClip && r >= row.height / 2)) fail('a Clear glass button that is not a pill');
    }
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 13
/** Two separate glass controls side by side, or one above the other, are 8 px apart or more. */
export function glassApart(still) {
  const out = [], stops = (still.walk && still.walk.stops) || [];
  const rows = (still.glass || []).filter((r) => r.rel && r.pseudo !== '::backdrop' && !['sheet', 'hero card'].includes(layerOf(r)));
  // Two that were never drawn at one position are not neighbours (a toast that comes when another has gone).
  const together = (a, b) => stops.some((s) => (s.there || []).includes(a.i) && (s.there || []).includes(b.i));
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i], b = rows[j];
      if (a.frame !== b.frame || !together(a, b)) continue;
      const [ax, ay, aw, ah] = a.rel, [bx, by, bw, bh] = b.rel;
      const dx = Math.max(bx - (ax + aw), ax - (bx + bw)), dy = Math.max(by - (ay + ah), ay - (by + bh));
      if (dx < 0 && dy < 0) continue;      // one lies over the other: glass in glass, not two side by side
      if (dx >= 0 && dy >= 0) continue;    // corner to corner: not neighbours
      const gap = dx >= 0 ? dx : dy;
      if (gap < GAP - SLACK) out.push({ assert: 13, element: `${a.el} | ${b.el}`, measured: `${r2(gap)} px apart, ${dx >= 0 ? 'side by side' : 'one above the other'}` });
    }
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 14
/** Nothing runs for ever but the sheen, a busy button's ring and the radio's bars (the stylesheets' half, read with motion on). */
export function nothingEndless(motion) {
  const out = [];
  for (const row of motion.moves || []) {
    if (row.kind !== 'animation' || row.iterations !== 'infinite' || constant(row)) continue;
    out.push({ assert: 14, element: row.el, measured: `an animation that never ends: ${row.name}, ${row.duration}s a turn${row.n > 1 ? ` (${row.n} such)` : ''}` });
  }
  return out;
}
/** One set-piece: with motion on, the canvas named `water` draws on and no other does. `water` null: none may. */
export function onlyTheWater(first, later, water) {
  // A canvas is told by its number, where the page gave one: several canvases can share a name.
  const key = (c) => (c.n ? `${c.n} ` : '') + c.el;
  const out = [], before = new Map((first || []).map((c) => [key(c), c.draws]));
  let moved = false;
  for (const c of later || []) {
    const more = c.draws - (before.get(key(c)) || 0);
    if (water && c.el.startsWith(water)) { moved = moved || more > 0; continue; }
    if (more > 0) out.push({ assert: 14, element: c.el, measured: `a canvas that keeps drawing: ${more} more draw${more > 1 ? 's' : ''} while the page stood` });
  }
  if (water && !moved) out.push({ assert: 14, element: water, measured: 'the water does not move with motion on: the page has no set-piece' });
  return out;
}

// ---------------------------------------------------------------- ASSERT 15
/** Sets that share both their ground and their accent: [{ id, ground, accent }] to the pairs that do. */
export function sharedSets(sets) {
  const out = [];
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    if (sets[i].ground === sets[j].ground && sets[i].accent === sets[j].accent) out.push([sets[i].id, sets[j].id]);
  }
  return out;
}

// ---------------------------------------------------------------- ASSERT 17 (step 47)
/** Every control of a view answers a press with something seen, comes back up, and does not go down when it is off. */
export function everyPress(pressed) {
  const tell = (list, measured) => (list || []).map((element) => ({ assert: 17, element, measured }));
  return [...tell(pressed.still, 'nothing it draws changes while it is pressed'), ...tell(pressed.down, 'it is disabled or busy, and goes down when it is pressed'),
    ...tell(pressed.left, 'it stays down after the press was lost to a scroll')];
}

// ---------------------------------------------------------------- ASSERT 19 (step 52)
/** One particle field draws at a time: `want` ('sea', 'drift' or '' for none) and no other canvas, from the draws of each at
 *  two looks. A field's name is its canvas's id; a canvas is told from another by its number (`n`), for several may share a
 *  name. */
export function oneField(first, later, want) {
  const before = new Map(first.map((r) => [r.n, r.draws]));
  const drawing = later.filter((r) => r.draws > (before.get(r.n) || 0)).map((r) => r.el);
  const out = drawing.filter((el) => el !== `canvas#${want}`).map((element) => ({ assert: 19, element, measured: want ? `it draws while ${want === 'sea' ? 'the hero\'s field' : 'the drift'} has its turn` : 'it draws where no field should' }));
  if (want && !drawing.includes(`canvas#${want}`)) out.push({ assert: 19, element: `canvas#${want}`, measured: 'it stands still in its own turn' });
  return out;
}

// ---------------------------------------------------------------- ASSERT 21 (step 52)
/** What every word on the bare ground keeps over the field, as drawn (words-over-field.js): 4.5:1, or 3:1 from 24 px (18.66
 *  in bold), and no more than `most` of its contrast lost to the particles. One line a word, the ones that lose most first. */
export function wordsStayRead(rows, most) {
  const least = (r) => (r.px >= 24 || (r.px >= 18.66 && r.weight >= 700) ? 3 : 4.5);
  return [
    ...rows.filter((r) => r.lost > most).map((r) => ({ assert: 21, element: `"${r.words}"`, measured: `${r.lost.toFixed(2)} of its ${r.off.toFixed(2)}:1 lost to the field (${most} at most)` })),
    ...rows.filter((r) => r.on < least(r)).map((r) => ({ assert: 21, element: `"${r.words}"`, measured: `${r.on.toFixed(2)}:1 on the ground as drawn (${least(r)} needed at ${r.px} px)` })),
  ];
}

// ---------------------------------------------------------------- a view's findings, its maxima, and the known list
/** Every finding of one visit: `still` read as the test opened the page, `motion` read after motion was put back. */
export function findingsOf({ still, motion, pressed }) {
  return [
    ...(still ? [...glassOnControls(still), ...oneSun(still), ...stateBeyondColour(still), ...glassAtOnce(still), ...nothingMoves(still), ...navStaysNeutral(still),
      ...targets44(still), ...shapeByRank(still), ...glassApart(still)] : []),
    ...(motion ? [...springsOnly(motion), ...nothingEndless(motion)] : []),
    ...(pressed ? everyPress(pressed) : []),
  ].sort((a, b) => a.assert - b.assert);
}
/** What each ASSERT measured at most (or at least, for a size) on one visit: for SP-06's MEASURE lines. */
export function maximaOf({ still, motion, pressed }) {
  const stops = (still && still.walk && still.walk.stops) || [];
  const glass = (still && still.glass) || [];
  const chroma = ((still && still.nav) || []).map((row) => colourOf(row.bg)).filter((c) => c && c.a > 0).map((c) => c.C);
  const moves = (motion && motion.moves) || [];
  return {
    1: { glass: glass.filter((r) => r.scope).length },
    2: { atOnce: Math.max(0, ...stops.map((s) => s.suns.filter((x) => x.hit).length)), inAWindow: Math.max(0, ...((still && still.windows) || []).map((w) => w.suns.length)) },
    4: still && still.colour ? { chips: still.colour.chips.n, bars: still.colour.bars.n, charts: still.colour.charts.length, chosen: still.colour.chosen.length } : null,
    6: { layers: Math.max(0, ...stops.map((s) => layersOf(s.glass.map((g) => glass[g.i]), still.hosts).length)), elements: Math.max(0, ...stops.map((s) => s.glass.length)) },
    7: { moves: moves.length, curves: [...new Set(moves.map((m) => short(m.timing, 28)))].length },
    8: still ? { animations: (still.animations || []).length, sheens: (still.sheens || []).length } : null,
    10: { links: ((still && still.nav) || []).reduce((n, r) => n + r.n, 0), chroma: chroma.length ? r2(Math.max(...chroma)) : 0 },
    11: still && still.targets ? { targets: still.targets.n, least: still.targets.least } : null,
    12: { buttons: ((still && still.shapes) || []).reduce((n, r) => n + r.n, 0) },
    13: { glass: glass.filter((r) => r.rel).length },
    14: { endless: moves.filter((m) => m.kind === 'animation' && m.iterations === 'infinite').length },
    17: { pressed: pressed ? pressed.pressed : 0 },
  };
}

const glob = (pattern) => new RegExp('^' + String(pattern).split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
/** A view's names as a known entry may give them: its own, and its name without its set (graphite-home is home). */
export const namesOf = (view) => {
  const set = view.theme || view.portalSet;
  return set && view.name.startsWith(set + '-') ? [view.name, view.name.slice(set.length + 1)] : [view.name];
};
/** The ASSERTs a unit test reads from the stylesheets' own text, whole (3 and 16) or in part (7 and 9): a known entry
 *  of one of these may name the file it is about, in place of a view. */
export const FROM_FILES = [3, 7, 9, 16];
/** The ASSERTs a browser reads on a view (9 on the kit page): a known entry of one of these may name a view. */
export const ON_VIEWS = [1, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17, 19, 21];
/** The ASSERTs a unit test holds whole, with no known list to answer for them: 5 and 15 (step 36), 18 (a word's colours,
 *  test/site-themes.test.js) and 20 (page changes, test/look-motion.test.js). */
export const ON_THEIR_OWN = [5, 15, 18, 20];
/** How many there are. */
export const ASSERTS = 21;
/**
 * Sorts a visit's findings by the known list: { failing, excused: [{ finding, entry }] }. An entry excuses a finding
 * of its ASSERT, on a view its `view` names (a name, or a pattern with *), in one of its `sets` and at one of its
 * `widths` (each: all, when left out), whose element holds its `element` (or matches it, as a pattern with *). With
 * `most`, a finding that is a count is excused up to that count, and an entry excuses that many findings at most on
 * one visit: past it, it excuses none of them. An entry that names a `file` is a unit test's: it excuses nothing here.
 */
export function excuse(findings, known, { view, set, width }) {
  const names = namesOf(view);
  const entryFor = (f) => (known || []).find((k) => k.assert === f.assert
    && !k.file && typeof k.view === 'string' && names.some((name) => glob(k.view).test(name))
    && (!k.sets || k.sets.includes(set)) && (!k.widths || k.widths.includes(width))
    && (!k.element || (k.element.includes('*') ? glob(k.element).test(f.element) : f.element.includes(k.element)))
    && !(k.most !== undefined && f.count !== undefined && f.count > k.most));
  const pairs = findings.map((finding) => ({ finding, entry: entryFor(finding) }));
  const tally = new Map();
  for (const p of pairs) if (p.entry && p.finding.count === undefined) tally.set(p.entry, (tally.get(p.entry) || 0) + 1);
  const over = (entry) => entry.most !== undefined && (tally.get(entry) || 0) > entry.most;
  return {
    failing: pairs.filter((p) => !p.entry || over(p.entry)).map((p) => p.finding),
    excused: pairs.filter((p) => p.entry && !over(p.entry)),
  };
}
/**
 * What is wrong with the known list, as a list of sentences (none when it is sound). `views` is the views' list, and
 * `isFile` answers whether a path, written from the repository's root, is a file there.
 */
export function knownProblems(list, views, isFile = () => false) {
  const out = [];
  if (!list || typeof list.about !== 'string' || !list.about.trim()) out.push('the list says what it is (about)');
  if (!list || !Array.isArray(list.known)) return [...out, 'known is a list'];
  const names = views.flatMap(namesOf), keys = new Set();
  const numbers = (ns) => ns.slice(0, -1).join(', ') + ' and ' + ns[ns.length - 1];
  list.known.forEach((k, i) => {
    const at = `entry ${i + 1}`;
    for (const key of Object.keys(k)) if (!['assert', 'view', 'file', 'sets', 'widths', 'element', 'most', 'measured', 'reason'].includes(key)) out.push(`${at}: "${key}" is not a field`);
    if (!Number.isInteger(k.assert) || k.assert < 1 || k.assert > ASSERTS) out.push(`${at}: an ASSERT from 1 to ${ASSERTS}`);
    if (k.view !== undefined && k.file !== undefined) out.push(`${at}: a view or a file, not both`);
    else if (k.file !== undefined) {
      // A unit test's entry: the file its finding is in, as the test names it.
      if (!FROM_FILES.includes(k.assert)) out.push(`${at}: a file is for an ASSERT a unit test reads from the stylesheets (${numbers(FROM_FILES)})`);
      if (typeof k.file !== 'string' || !k.file || /^[/\\]|(^|[/\\])\.\.([/\\]|$)|\\/.test(k.file) || !isFile(k.file)) out.push(`${at}: "${k.file}" is not a file in the repository, by its path from the root`);
      if (k.sets !== undefined || k.widths !== undefined) out.push(`${at}: sets and widths are a view's, not a file's`);
    } else {
      if (typeof k.view !== 'string' || !k.view) out.push(`${at}: a view, by name or as a pattern with * (or, for ASSERT ${numbers(FROM_FILES)}, a file)`);
      else if (!names.some((n) => glob(k.view).test(n))) out.push(`${at}: "${k.view}" names no view`);
      if (Number.isInteger(k.assert) && k.assert >= 1 && k.assert <= ASSERTS && !ON_VIEWS.includes(k.assert)) {
        out.push(`${at}: no view is read for ASSERT ${k.assert}${FROM_FILES.includes(k.assert) ? ': it is read from the stylesheets, so name a file' : ', and no known list answers for it'}`);
      }
      if (k.sets !== undefined && !(Array.isArray(k.sets) && k.sets.length && k.sets.every((s) => SETS.includes(s)))) out.push(`${at}: sets is a list of colour sets`);
      if (k.widths !== undefined && !(Array.isArray(k.widths) && k.widths.length && k.widths.every((w) => w === 390 || w === 1440))) out.push(`${at}: widths is a list of 390 and 1440`);
    }
    if (k.element !== undefined && (typeof k.element !== 'string' || !k.element)) out.push(`${at}: element is words`);
    if (k.most !== undefined && !(Number.isInteger(k.most) && k.most > 0)) out.push(`${at}: most is a whole number above 0`);
    if (typeof k.measured !== 'string' || !/[\p{L}\p{N}]/u.test(k.measured)) out.push(`${at}: measured, the value the check read when this was written, in words ("40 px high (44 needed)")`);
    if (typeof k.reason !== 'string' || k.reason.trim().split(/\s+/).length < 4 || !/[.!?]$/.test(k.reason.trim())) out.push(`${at}: a reason of a sentence or more`);
    const key = [k.assert, k.file !== undefined ? `file ${k.file}` : k.view, (k.sets || []).join(','), (k.widths || []).join(','), k.element || ''].join(' | ');
    if (keys.has(key)) out.push(`${at}: the same thing twice (${key})`);
    keys.add(key);
  });
  return out;
}
/** The line a failure prints. */
export const messageOf = (finding, view, width) => `ASSERT ${finding.assert} · ${view.name} · ${setOf(view)} · ${width} · ${finding.element} · ${finding.measured}`;
/** The line a finding the known list covers prints: the failure's own line, marked. */
export const knownLine = (finding, view, width) => `look-known ${messageOf(finding, view, width)}`;
/** The line each visit of the loop prints, passed or failed: what each ASSERT measured there (maximaOf), counts and extremes only. */
export const readingLine = (view, width, maxima) => `look-reading ${view.name} at ${width} ${JSON.stringify(maxima)}`;
