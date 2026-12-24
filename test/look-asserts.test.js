// The ASSERT checks that close 0.6 (step 36, docs/design/0.6/SP-06.md), without a browser. e2e/look/ reads each view
// in a page and hands the reading to e2e/look/verdicts.js; here every verdict is given made-up readings, so what
// passes and what fails is held apart from any page: the edges (44 px and a hair under, three glass layers and four,
// a transparent fill, a press on the second frame), the known list's shape and how an entry excuses a finding, the
// lines a test prints, and what the spec itself must keep to (axe's views and widths, no picture compared, nothing
// that stills the page).
// Two ASSERTs are measured here and nowhere else: ASSERT 5, by holding axe's gate on colour contrast in place, and
// ASSERT 15, from the sets' own stylesheets.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { THEME_LIST } from '../lib/site/themes.js';
import { VIEWS, WIDTHS } from '../e2e/support/views.js';
import * as inPage from '../e2e/look/in-page.js';
import {
  SETS, ON_THEIR_OWN, ASSERTS, oneField, wordsStayRead, GLASS, OPAQUE, RANKS, TARGET, GAP, LAYERS, CHROMA, PRESS_MS, FROM_FILES, ON_VIEWS, setOf, namesOf, cfgFor, colourOf, contrastOf, messageOf, knownLine, readingLine,
  glassOnControls, oneSun, stateBeyondColour, glassAtOnce, springsOnly, nothingMoves, stillWater, pressedInTime, navStaysNeutral, targets44, shapeByRank,
  glassApart, nothingEndless, onlyTheWater, sharedSets, findingsOf, maximaOf, excuse, knownProblems, layersOf, PASSING, everyPress,
} from '../e2e/look/verdicts.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
/** Whether a path, written from the repository's root, is a file there. */
const isFile = (p) => { const at = new URL('../' + p, import.meta.url); return existsSync(at) && statSync(at).isFile(); };
const SPEC = read('e2e/look/asserts.spec.js');
const LIST = VIEWS.filter((v) => v.only !== 'screens');
const said = (findings) => findings.map((f) => f.measured);

// A reading's rows, as e2e/look/in-page.js makes them, with only what a test changes spelled out.
const allowed = (sel) => { const i = GLASS.findIndex((g) => g.sel === sel); assert.notEqual(i, -1, `${sel} is on the list of what may be glass`); return i; };
const DOCK = '.lk-dock', METER = '.lk-icon'; // the water's Pause is a glass icon button on the page itself (step 46)
const glass = (i, more = {}) => ({ i, el: `button#g${i}.lk-clear`, tag: 'button', pseudo: '', filter: 'blur(24px) saturate(1.8)', blur: 24,
  allow: allowed('.lk-clear'), opaque: -1, scope: true, frame: 'page', rel: [0, i * 60, 120, 44], inside: false, ...more });
const stop = (y, rows, suns = []) => ({ y, glass: rows.map((r) => ({ i: r.i, box: [0, 0, 10, 10], hit: true })), there: rows.map((r) => r.i), suns });
const sun = (el, more = {}) => ({ el, box: [0, 0, 120, 48], off: false, hit: true, window: '', ...more });
// A curve that computes to one of the two springs reaches a verdict under the spring's name.
const SPRING = 'var(--spring)', SPRING_FX = 'var(--spring-fx)';
const moves = (...rows) => ({ probe: { spring: 'linear(0, 0.5 20%, 1.02 60%, 1)', springFx: 'linear(0, 0.4 20%, 1.08 55%, 1)' },
  moves: rows.map((r) => ({ el: 'button.lk-btn', kind: 'transition', name: 'transform', timing: SPRING, duration: 0.226, delay: 0, iterations: '', n: 1, ...r })) });

// ---------------------------------------------------------------- the spec keeps to the rulings
test('the checks open the views axe opens, at its widths, compare no picture and still nothing', () => {
  assert.match(SPEC, /const LIST = VIEWS\.filter\(\(v\) => v\.only !== 'screens'\);/);
  assert.match(SPEC, /for \(const width of WIDTHS\[view\.kind\]\) \{/);
  assert.match(SPEC, /test\(`\$\{view\.name\} at \$\{width\}`,/, 'a test is named as axe names it');
  assert.match(SPEC, /page\.setViewportSize\(\{ width, height: width < 800 \? 844 : 900 \}\)/, 'the screen is axe\'s');
  assert.match(read('e2e/a11y/axe.spec.js'), /page\.setViewportSize\(\{ width, height: width < 800 \? 844 : 900 \}\)/);
  const files = readdirSync(new URL('../e2e/look/', import.meta.url)).sort();
  assert.deepEqual(files, ['asserts.spec.js', 'canaries.js', 'field.spec.js', 'in-page.js', 'known.json', 'verdicts.js', 'words-over-field.js']);
  for (const f of files) {
    const text = read('e2e/look/' + f);
    assert.doesNotMatch(text, /toHaveScreenshot|toMatchSnapshot/, `${f} compares no picture`);
    assert.doesNotMatch(text, /still\.css|on-its-own\.css|portal-still\.css|whole-page\.css|addStyleTag/, `${f} stills nothing`);
    assert.doesNotMatch(text, /waitForTimeout|setTimeout\(\s*(?:done|resolve|r)\s*,/, `${f} never sleeps to wait`);
  }
  // Every view closes what it opened, whatever the reading found.
  assert.match(SPEC, /\} finally \{\n {8}shown\.done\?\.\(\);\n {6}\}/);
});

test('one soft expectation an ASSERT, each failure a line that names the view, the set, the width, the element and the measure', () => {
  const loop = /const LOOP = \[([\d, ]+)\];/.exec(SPEC)[1].split(',').map(Number);
  assert.deepEqual(loop, [1, 2, 4, 6, 7, 8, 10, 11, 12, 13, 14, 17], 'the ASSERTs each visit reads');
  assert.match(SPEC, /const byAssert = LOOP\.map\(\(n\) => failing\.filter\(\(f\) => f\.assert === n\)\.map\(\(f\) => messageOf\(f, view, width\)\)\);/);
  assert.match(SPEC, /LOOP\.forEach\(\(n, i\) => expect\.soft\(byAssert\[i\], `ASSERT \$\{n\}`\)\.toEqual\(\[\]\)\);/);
  // A retry opens the page and reads it again (step 39): nothing of the first attempt's is kept for it.
  assert.doesNotMatch(SPEC, /info\.retry|look-first|info\.project\.retries/);
  // The other five: 9 is a test a kind of control, beside the loop; 3, 5, 15 and 16 are read from files, and the
  // spec's header says which test holds each.
  assert.match(SPEC, /test\(`ASSERT 9: a press shows within \$\{PRESS_MS\} ms: the \$\{kind\}`/);
  const header = SPEC.slice(0, SPEC.indexOf('\nimport ')).replace(/\n\/\/ ?/g, ' ');
  assert.match(header, /ASSERT 5 and 15 are unit tests \(test\/look-asserts\.test\.js\)/);
  assert.match(header, /test\/look-tokens\.test\.js holds 3, and test\/look-motion\.test\.js holds 16 and the halves of 7 and 9 that the stylesheets alone can answer/);
  assert.doesNotMatch(header, /not read here/);
  const line = messageOf({ assert: 11, element: 'nav.lk-dock a.lk-btn "Register"', measured: '40 × 40 px to the touch (its box 40 × 40)' }, { name: 'sunrise-home', theme: 'sunrise' }, 390);
  assert.equal(line, 'ASSERT 11 · sunrise-home · sunrise · 390 · nav.lk-dock a.lk-btn "Register" · 40 × 40 px to the touch (its box 40 × 40)');
  // What a test prints: its reading as it ends, before anything is expected of it, so a failed test prints it too;
  // and each finding the known list covers, wherever findings are judged (the loop, and the tests beside it).
  const visit = SPEC.slice(SPEC.indexOf('for (const view of LIST) {'));
  const at = (text) => { const i = visit.indexOf(text); assert.notEqual(i, -1, text); return i; };
  assert.ok(at('const maxima = maximaOf(found);') < at('console.log(readingLine(view, width, maxima));'));
  assert.ok(at('console.log(readingLine(view, width, maxima));') < at('expect(found.still.scopeFound,'), 'printed before the first expectation');
  assert.match(SPEC, /function judge\(info, findings, view, width\) \{[\s\S]*?for \(const x of excused\) console\.log\(knownLine\(x\.finding, view, width\)\);[\s\S]*?\n\}/);
  assert.equal(SPEC.match(/console\.log\(/g).length, 2, 'the two lines, and nothing else, go to standard output');
  // Every test attaches its reading; the two switches write the record and the CSS coverage where the docs say.
  assert.match(SPEC, /info\.attach\('look\.json',/);
  assert.match(SPEC, /if \(RECORD\) write\('look-found', `\$\{view\.name\}-\$\{width\}\.json`, record\);/);
  assert.match(SPEC, /startCSSCoverage\(\{ resetOnNavigation: false \}\)/);
  assert.match(SPEC, /write\('look-coverage', `\$\{view\.name\}-\$\{width\}\.json`,/);
});

test('the order of one visit: the page as it opened, then motion put back for the curves, then reduced again', () => {
  const body = /async function readLook\(page, shown = \{\}\) \{([\s\S]*?)\n\}/.exec(SPEC)[1];
  const at = (text) => { const i = body.indexOf(text); assert.notEqual(i, -1, text); return i; };
  assert.ok(at("cfgFor(shown, 'still')") < at("emulateMedia({ reducedMotion: 'no-preference' })"));
  assert.ok(at("emulateMedia({ reducedMotion: 'no-preference' })") < at("cfgFor(shown, 'motion')"));
  assert.ok(at("cfgFor(shown, 'motion')") < at("emulateMedia({ reducedMotion: 'reduce' })"));
  assert.match(body, /\} finally \{\n\s+await page\.emulateMedia\(\{ reducedMotion: 'reduce' \}\);/, 'put back whatever the reading did');
});

test('what runs in the page names nothing outside itself', () => {
  const text = read('e2e/look/in-page.js');
  assert.doesNotMatch(text, /^import /m, 'it imports nothing');
  // Nothing at the top of the file but comments and the functions handed to the page.
  const top = text.split('\n').filter((l) => l && !/^(\s|\/\/|\/\*\*| \*|\})/.test(l));
  assert.deepEqual(top.map((l) => l.replace(/\(.*$/, '')), ['export function countDraws', 'export async function drawsAfter', 'export async function armPress', 'export function pressSeen', 'export function pressEach', 'export async function look']);
  for (const name of ['countDraws', 'drawsAfter', 'armPress', 'pressSeen', 'pressEach', 'look']) {
    assert.equal(typeof inPage[name], 'function');
    // As page.evaluate sends it: its own text, which has to stand alone.
    assert.doesNotThrow(() => new Function(`return (${inPage[name].toString()})`), name);
  }
  // The portal's CSP has no inline style: what is set in a page is set through the CSSOM.
  for (const f of ['in-page.js', 'canaries.js', 'asserts.spec.js']) {
    assert.doesNotMatch(read('e2e/look/' + f), /setAttribute\('style'|\.cssText|createElement\('style'\)|innerHTML/, f);
  }
});

test('every reading waits for what is passing, and an element is named without it (step 39)', () => {
  const text = read('e2e/look/in-page.js');
  const look = text.slice(text.indexOf('export async function look('));
  // Two drawn frames, then half a second at most, by the document's own clock: a view may have fixed the page's.
  assert.match(look, /const settled = async \(\) => \{\n\s+const until = doc\.timeline\.currentTime \+ 500;\n\s+await frame\(\);\n\s+await frame\(\);\n\s+while \(running\(\) && doc\.timeline\.currentTime < until\) await frame\(\);/);
  assert.match(look, /if \(cfg\.part === 'motion'\) \{\n\s+await settled\(\);/);
  assert.match(look, /await settled\(\);\n\s+const x0 = window\.scrollX/, 'the page as it opened');
  assert.equal((look.match(/window\.scrollTo\(\{ left: x0, top: (?:y|y0), behavior: 'instant' \}\);\s+await settled\(\);/g) || []).length, 3, 'each stop, a stop put back, and the way back');
  // ASSERT 8 is read first: under reduced motion a transition that runs is the fault, not something to wait out.
  assert.ok(look.indexOf('out.animations = doc.getAnimations()') < look.indexOf('const x0 = window.scrollX'));
  assert.deepEqual(cfgFor().passing, PASSING);
  assert.match(look, /\[\.\.\.el\.classList\]\.filter\(\(c\) => !cfg\.passing\.includes\(c\)\)\.slice\(0, 4\)/);
  assert.match(read('public/home.js'), /classList\.toggle\('stuck', /);
  for (const k of JSON.parse(read('e2e/look/known.json')).known) for (const c of PASSING) assert.doesNotMatch(String(k.element || ''), new RegExp(`\\.${c}\\b`), 'no entry names an element by a passing class');
});

test('what a view asks of the reading: its own part of the page, less what it leaves out, and how far to walk', () => {
  assert.equal(cfgFor({}).walk, 'page', 'a whole page is walked, a screen at a time');
  assert.equal(cfgFor({ screen: true, scope: '#top' }).walk, 'stay', 'a part shown as the screen has it is read where it stands');
  assert.equal(cfgFor({ screen: true }).walk, 'stay', 'and so is a window over the page: the page behind it is not walked');
  assert.equal(cfgFor({ target: {}, scope: '#faq' }).walk, 'target', 'a section is walked from its top to its end');
  assert.deepEqual([cfgFor({ scope: '#sc-reg', exclude: 'iframe' }).scope, cfgFor({ scope: '#sc-reg', exclude: 'iframe' }).exclude], ['#sc-reg', 'iframe']);
  assert.deepEqual([cfgFor().scope, cfgFor().exclude, cfgFor().part, cfgFor({}, 'motion').part], [null, null, 'still', 'motion']);
  const cfg = cfgFor();
  assert.equal(cfg.cap, TARGET);
  assert.deepEqual(cfg.ranks, RANKS);
  assert.deepEqual(cfg.glass.map((g) => g.sel), GLASS.map((g) => g.sel));
  // It crosses into the page as JSON: no function and nothing undefined.
  assert.deepEqual(JSON.parse(JSON.stringify(cfg)), cfg);
});

test('a view\'s set: the site\'s, the portal\'s, the kit page\'s own, or Dusk', () => {
  assert.equal(setOf({ name: 'home' }), 'dusk');
  assert.equal(setOf({ name: 'graphite-home', theme: 'graphite' }), 'graphite');
  assert.equal(setOf({ name: 'sunrise-portal-today', portalSet: 'sunrise' }), 'sunrise');
  assert.equal(setOf({ name: 'kit-high-contrast' }), 'high-contrast');
  assert.deepEqual(namesOf({ name: 'graphite-home', theme: 'graphite' }), ['graphite-home', 'home']);
  assert.deepEqual(namesOf({ name: 'kit-graphite' }), ['kit-graphite']);
  // Every view the checks open is in one of the four sets, and each set has views of its own.
  const tally = {};
  for (const v of LIST) tally[setOf(v)] = (tally[setOf(v)] || 0) + WIDTHS[v.kind].length;
  assert.deepEqual(Object.keys(tally).sort(), [...SETS].sort());
  for (const set of SETS) assert.ok(tally[set] > 200, `${set}: ${tally[set]} views and widths`);
});

// ---------------------------------------------------------------- colour
test('a computed colour is read in each form Chromium writes back, with its chroma', () => {
  const near = (a, b, by = 0.002) => assert.ok(Math.abs(a - b) <= by, `${a} is about ${b}`);
  const sunHex = colourOf('rgb(242, 128, 88)');
  near(sunHex.C, 0.151, 0.004);
  near(sunHex.L, 0.72, 0.01);
  assert.equal(sunHex.a, 1);
  const sunOk = colourOf('oklch(0.72 0.15 42)');
  assert.deepEqual([sunOk.L, sunOk.C, sunOk.a], [0.72, 0.15, 1]);
  sunOk.rgb.forEach((c, i) => near(c, sunHex.rgb[i], 0.02));
  assert.equal(colourOf('rgba(255, 255, 255, 0.08)').a, 0.08);
  near(colourOf('rgba(255, 255, 255, 0.08)').C, 0, 0.0005);
  assert.equal(colourOf('oklch(0.72 0.15 42 / 0.5)').a, 0.5);
  assert.equal(colourOf('rgb(15 20 35 / 50%)').a, 0.5);
  near(colourOf('oklab(0.72 0.11 0.1)').C, Math.hypot(0.11, 0.1));
  near(colourOf('color(srgb 0.949 0.502 0.345)').C, sunHex.C, 0.004);
  near(colourOf('color(srgb 0.949 0.502 0.345 / 0.4)').a, 0.4);
  near(colourOf('color(srgb-linear 1 1 1)').L, 1, 0.001);
  assert.deepEqual(colourOf('transparent'), { rgb: [0, 0, 0], a: 0, L: 0, C: 0 });
  assert.equal(colourOf('rgba(0, 0, 0, 0)').a, 0);
  for (const odd of ['', 'none', 'var(--coral)', 'lab(50 20 20)', 'color(display-p3 1 0 0)', 'rgb(1, 2)']) assert.equal(colourOf(odd), null, odd);
  near(contrastOf('rgb(255, 255, 255)', 'rgb(0, 0, 0)'), 21, 0.001);
  near(contrastOf('rgb(0, 0, 0)', 'rgb(255, 255, 255)'), 21, 0.001);
  assert.equal(contrastOf('rgb(1, 2, 3)', 'currentcolor'), null);
});

// ---------------------------------------------------------------- ASSERT 1
test('ASSERT 1: glass is for a control, the hero card or a window\'s chrome; a panel, card, table or list with glass fails', () => {
  assert.deepEqual(glassOnControls({ glass: [glass(0), glass(1, { allow: allowed('.lk-glass') }), glass(2, { allow: allowed('.lk-sheet') })] }), []);
  // High contrast's glass computes blur(0px): it is glass all the same, and judged.
  const flat = glass(0, { el: 'div.note', filter: 'blur(0px) saturate(1)', blur: 0, allow: -1 });
  assert.deepEqual(said(glassOnControls({ glass: [flat] })), ['glass on what is not a control, the hero card or a window\'s chrome: backdrop-filter blur(0px) saturate(1)']);
  // On the list and a panel too: the panel wins.
  const panel = glass(0, { el: 'section.lk-panel.lk-clear', opaque: OPAQUE.findIndex((o) => o.sel === '.lk-panel') });
  assert.deepEqual(said(glassOnControls({ glass: [panel] })), ['a panel with glass: backdrop-filter blur(24px) saturate(1.8)']);
  assert.match(said(glassOnControls({ glass: [glass(0, { allow: -1, opaque: OPAQUE.findIndex((o) => /\btable\b/.test(o.sel)) })] }))[0], /^a table with glass/);
  assert.match(said(glassOnControls({ glass: [glass(0, { allow: -1, opaque: OPAQUE.findIndex((o) => /\bul\b/.test(o.sel)) })] }))[0], /^a list with glass/);
  // Outside the view's own part of the page it is another view's to answer for.
  assert.deepEqual(glassOnControls({ glass: [{ ...flat, scope: false }] }), []);
  assert.deepEqual(glassOnControls({}), []);
  assert.equal(glassOnControls({ glass: [flat] })[0].element, 'div.note');
});

test('ASSERT 1: the list of what may be glass says what each is and why', () => {
  for (const g of GLASS) {
    assert.ok(['control', 'hero card', 'window'].includes(g.kind), `${g.sel}: ${g.kind}`);
    assert.ok(['control', 'bar', 'toast', 'sheet', 'hero card'].includes(g.layer), `${g.sel}: ${g.layer}`);
    assert.ok(g.why && g.why.split(' ').length >= 2, `${g.sel} says why`);
    assert.deepEqual(Object.keys(g).filter((k) => !['sel', 'pseudo', 'kind', 'layer', 'why'].includes(k)), [], g.sel);
    assert.ok(g.pseudo === undefined || g.pseudo === '::backdrop', `${g.sel}: only a window's scrim is named by a pseudo-element`);
  }
  assert.equal(new Set(GLASS.map((g) => g.sel + (g.pseudo || ''))).size, GLASS.length, 'none twice');
  assert.deepEqual(GLASS.filter((g) => g.kind === 'hero card').map((g) => g.sel), ['.lk-glass'], 'one hero card');
  // The water's meter carries the dock's class and is no bar: the dock's entry leaves it out, and its own entry puts
  // it with the page's own glass. Nothing else that makes a layer of its own (a bar, a toast, a window) names it.
  assert.deepEqual([GLASS[allowed(DOCK)].layer, GLASS[allowed(METER)].layer, GLASS[allowed(METER)].kind], ['bar', 'control', 'control']);
  assert.deepEqual(GLASS.filter((g) => /lk-dock/.test(g.sel)).map((g) => g.sel), [DOCK], 'the dock is named once, without the meter');
  assert.deepEqual(cfgFor().glass.filter((g) => g.layer === 'bar').map((g) => g.sel), [DOCK, '.lk-tabbar'], 'what the page takes for a bar');
  // No panel, card, table or list is on it.
  for (const g of GLASS) assert.doesNotMatch(g.sel, /lk-panel|lk-raised|lk-well|lk-media|lk-table|\btable\b|\b[uod]l\b|\barticle\b/, g.sel);
  for (const o of OPAQUE) assert.ok(o.sel && o.what, JSON.stringify(o));
});

// ---------------------------------------------------------------- ASSERT 2
test('ASSERT 2: at most one accent-filled control a pointer can reach on the screen, and one in a window', () => {
  const one = { walk: { stops: [stop(0, [], [sun('a.lk-sun "Register"')]), stop(844, [], [sun('button.lk-sun "Send"')])] }, windows: [] };
  assert.deepEqual(oneSun(one), [], 'one at each position');
  const two = { walk: { stops: [stop(0, [], [sun('a.lk-sun "Register"'), sun('button.lk-sun "Send"', { off: true })])] }, windows: [] };
  assert.deepEqual(oneSun(two), [{ assert: 2, element: 'a.lk-sun "Register" + button.lk-sun "Send" (disabled)', count: 2, measured: '2 accent-filled controls on the screen at once, at scroll 0' }],
    'a disabled one still shows the accent, and counts');
  // One of the two lies under a window: a pointer reaches one.
  assert.deepEqual(oneSun({ walk: { stops: [stop(0, [], [sun('a.lk-sun'), sun('button.lk-sun', { hit: false })])] }, windows: [] }), []);
  // The same pair at three positions is one finding.
  const pair = [sun('a#one'), sun('a#two')];
  const thrice = oneSun({ walk: { stops: [stop(0, [], pair), stop(100, [], pair), stop(200, [], pair)] }, windows: [] });
  assert.deepEqual(said(thrice), ['2 accent-filled controls on the screen at once, at scroll 0 and 2 more positions']);
  assert.deepEqual(said(oneSun({ walk: { stops: [stop(0, [], pair), stop(100, [], pair)] }, windows: [] })), ['2 accent-filled controls on the screen at once, at scroll 0 and 1 more position']);
  // A window is counted on its own, wherever it is scrolled to.
  const win = oneSun({ walk: { stops: [] }, windows: [{ el: 'dialog#sc-reg', suns: ['button "Continue"', 'button "Pay"'] }, { el: 'dialog#other', suns: ['button "Send"'] }] });
  assert.deepEqual(win, [{ assert: 2, element: 'dialog#sc-reg', measured: '2 accent-filled controls in this window: button "Continue" + button "Pay"', count: 2 }]);
  assert.deepEqual(oneSun({}), []);
});

// ---------------------------------------------------------------- ASSERT 4
test('ASSERT 4: a chip says its state in a word or a sign, a bar has words, and a chart\'s lines differ by more than colour', () => {
  const none = { chips: { n: 3, bare: [] }, bars: { n: 1, bare: [] }, charts: [], payBars: [], chosen: [] };
  assert.deepEqual(stateBeyondColour({ colour: none }), []);
  assert.deepEqual(stateBeyondColour({}), []);
  assert.deepEqual(said(stateBeyondColour({ colour: { ...none, chips: { n: 1, bare: [{ el: 'span.lk-status', bg: 'rgb(242, 128, 88)' }] } } })),
    ['a chip with no word, icon or dash beside its colour (rgb(242, 128, 88))']);
  assert.deepEqual(said(stateBeyondColour({ colour: { ...none, bars: { n: 1, bare: [{ el: 'meter' }] } } })), ['a bar with no words beside it']);
  const line = (dash, width = '2') => ({ dash, width });
  const key = (dash, more = {}) => ({ words: true, key: true, dash, ...more });
  const chart = (lines, legend) => ({ colour: { ...none, charts: [{ el: 'svg.nb-chart', lines, legend }] } });
  assert.deepEqual(stateBeyondColour(chart([line(''), line('6 4')], { hidden: false, items: [key(''), key('6 4')] })), [], 'a solid line and a dashed one, each in the legend');
  assert.deepEqual(stateBeyondColour(chart([line('')], null)), [], 'one line needs no legend');
  assert.deepEqual(stateBeyondColour(chart([line(''), line('', '3')], { hidden: false, items: [key(''), key('')] })), [], 'the same dash at two widths');
  assert.deepEqual(said(stateBeyondColour(chart([line(''), line('')], { hidden: false, items: [key(''), key('')] }))), ['two lines of the chart share their dash and their width (|2; |2)']);
  assert.deepEqual(said(stateBeyondColour(chart([line(''), line('6 4')], null))), ['2 lines and no legend shown']);
  assert.deepEqual(said(stateBeyondColour(chart([line(''), line('6 4')], { hidden: true, items: [key(''), key('6 4')] }))), ['2 lines and no legend shown']);
  assert.deepEqual(said(stateBeyondColour(chart([line(''), line('6 4')], { hidden: false, items: [key('')] }))), ['2 lines and 1 in the legend']);
  assert.deepEqual(said(stateBeyondColour(chart([line(''), line('6 4')], { hidden: false, items: [key(''), key('6 4', { words: false })] }))), ['a legend entry with no words or no key']);
  assert.deepEqual(said(stateBeyondColour(chart([line(''), line('6 4')], { hidden: false, items: [key(''), key('2 2')] }))), ['the legend\'s keys (;2 2) are not the lines\' dashes (;6 4)']);
});

test('ASSERT 4: a bar of shares has its table, the unpaid part its stripe, and a chosen item more than the colour of its words', () => {
  const none = { chips: { n: 0, bare: [] }, bars: { n: 0, bare: [] }, charts: [], payBars: [], chosen: [] };
  const row = (kind, more = {}) => ({ kind, swatch: true, words: true, share: true, ...more });
  const bar = (fills, rows) => ({ colour: { ...none, payBars: [{ el: 'svg.nb-pay-bar', fills, rows }] } });
  assert.deepEqual(stateBeyondColour(bar(['var(--ok)', 'url(#nb-stripe)'], [row('paid'), row('unpaid'), row('free', { share: false })])), []);
  assert.deepEqual(said(stateBeyondColour(bar(['var(--ok)'], null))), ['a bar of shares with no table beside it']);
  assert.deepEqual(said(stateBeyondColour(bar(['var(--ok)', 'var(--err)'], [row('paid'), row('unpaid')]))), ['the unpaid part has no stripe: its fill is a colour only']);
  assert.deepEqual(said(stateBeyondColour(bar(['var(--ok)'], [row('paid'), row('unpaid')]))), ['1 parts in the bar and 2 rows with a share', 'the unpaid part has no stripe: its fill is a colour only']);
  assert.deepEqual(said(stateBeyondColour(bar(['var(--ok)'], [row('paid', { swatch: false })]))), ['a row of the table with no swatch or no words']);

  const chosen = (more) => ({ colour: { ...none, chosen: [{ el: 'a "Events"', differs: [], colours: ['rgb(255, 255, 255)', 'rgb(255, 255, 255)'], inner: [[], []], n: 1, ...more }] } });
  assert.deepEqual(stateBeyondColour(chosen({ differs: ['font-weight'] })), [], 'a weight, a fill, a line or a mark tells it');
  assert.deepEqual(said(stateBeyondColour(chosen({}))), ['a chosen item that looks the same as the ones beside it']);
  // By the colour of its words alone: enough only when lightness tells it too (3:1).
  assert.deepEqual(stateBeyondColour(chosen({ colours: ['rgb(255, 255, 255)', 'rgb(110, 110, 110)'] })), []);
  assert.deepEqual(said(stateBeyondColour(chosen({ colours: ['rgb(242, 128, 88)', 'rgb(200, 150, 90)'] }))),
    ['chosen by colour alone: rgb(242, 128, 88) against rgb(200, 150, 90), 1:1 (under 3:1, so lightness does not tell it either)']);
  // The words are the same colour, but an icon inside is drawn in another.
  assert.deepEqual(stateBeyondColour(chosen({ inner: [['rgb(255, 255, 255)'], ['rgb(90, 90, 90)']] })), []);
  assert.match(said(stateBeyondColour(chosen({ inner: [['rgb(242, 128, 88)'], ['rgb(200, 150, 90)']] })))[0], /^chosen by colour alone/);
  assert.match(said(stateBeyondColour(chosen({ colours: ['color(display-p3 1 0 0)', 'rgb(0, 0, 0)'] })))[0], /^chosen by colour alone, in colours this cannot read/);
});

// ---------------------------------------------------------------- ASSERT 6
test(`ASSERT 6: ${LAYERS} glass layers at once pass, one more fails; a bar, a window and a toast are one each with what they hold, the page's own glass is one`, () => {
  const hosts = ['nav.lk-dock', 'dialog.sc-dlg "Register"', 'div.lk-toast', 'nav.lk-tabbar'];
  const of = (layer, host) => ({ layer, host });
  const dock = glass(0, { el: 'nav.lk-dock', ...of('bar', 0) }), inDock = glass(1, { el: 'nav.lk-dock button.lk-icon "Menu"', ...of('bar', 0) }),
    scrim = glass(2, { el: 'dialog.sc-dlg::backdrop', pseudo: '::backdrop', ...of('sheet', 1) }), head = glass(3, { el: 'dialog.sc-dlg div.dlg-h', ...of('sheet', 1) }),
    inWindow = glass(4, { el: 'dialog.sc-dlg button.lk-clear "Cancel"', ...of('sheet', 1) }), toast = glass(5, { el: 'div.lk-toast', ...of('toast', 2) }),
    undo = glass(6, { el: 'div.lk-toast button.lk-clear "Undo"', ...of('toast', 2) }), tabbar = glass(7, { el: 'nav.lk-tabbar', ...of('bar', 3) }),
    button = glass(8, of('page', -1)), field = glass(9, { el: 'input.lk-search', ...of('page', -1) }), stray = glass(10, { el: 'div.note', allow: -1, ...of('page', -1) });
  const rows = [dock, inDock, scrim, head, inWindow, toast, undo, tabbar, button, field, stray];
  const read = (...stops) => ({ glass: rows, hosts, walk: { stops } });
  // Three layers, however many elements: a dock and what it holds, a window with its scrim, header and button, and the page's own.
  assert.deepEqual(glassAtOnce(read(stop(0, [dock, inDock, scrim, head, inWindow, button, field, stray]))), []);
  assert.deepEqual(layersOf([dock, inDock, scrim, head, inWindow, button, field, stray], hosts).map((l) => [l.layer, l.el, l.rows.length]),
    [['bar', 'nav.lk-dock', 2], ['sheet', 'dialog.sc-dlg "Register"', 3], ['page', '', 3]]);
  assert.deepEqual(glassAtOnce(read(stop(0, [dock, tabbar, toast]))), [], 'two bars and a toast');
  // A fourth: the same layers further down the page are said once, where they were first met.
  const four = glassAtOnce(read(stop(0, [dock, scrim, button]), stop(844, [dock, scrim, head, toast, undo, button]), stop(1688, [dock, scrim, toast, field])));
  assert.deepEqual(four, [{ assert: 6, element: 'nav.lk-dock + dialog.sc-dlg "Register" + div.lk-toast + the page\'s own glass: button#g8.lk-clear', count: 4,
    measured: '4 glass layers at once, at scroll 844: 1 bar, 1 window, 1 toast, the page\'s own glass (1 element); 6 glass elements in all' }]);
  assert.deepEqual(said(glassAtOnce(read(stop(0, [dock, tabbar, scrim, toast])))), ['4 glass layers at once, at scroll 0: 2 bars, 1 window, 1 toast; 4 glass elements in all'], 'each bar is one');
  assert.deepEqual(said(glassAtOnce(read(stop(0, rows)))), ['5 glass layers at once, at scroll 0: 2 bars, 1 window, 1 toast, the page\'s own glass (3 elements); 11 glass elements in all']);
  // The home page with its phone menu open: the header's dock, the menu, and the page's own glass, which is the
  // hero's card and the water's Pause together: three layers.
  const card = glass(11, { el: 'div#board.board', allow: allowed('.lk-glass'), ...of('page', -1) }),
    meter = glass(12, { el: 'button.lk-icon "Pause the water"', allow: allowed(METER), ...of('page', -1) });
  const menu = { glass: [...rows, card, meter], hosts, walk: { stops: [stop(0, [dock, inDock, scrim, card, meter])] } };
  assert.deepEqual(glassAtOnce(menu), []);
  assert.deepEqual(layersOf([dock, inDock, scrim, card, meter], hosts).map((l) => [l.layer, l.rows.map((r) => r.el)]),
    [['bar', ['nav.lk-dock', 'nav.lk-dock button.lk-icon "Menu"']], ['sheet', ['dialog.sc-dlg::backdrop']], ['page', ['div#board.board', 'button.lk-icon "Pause the water"']]]);
  assert.deepEqual(maximaOf({ still: menu })[6], { layers: 3, elements: 5 });
  // Were the meter a bar (a host of its own), the same screen would show four.
  assert.deepEqual(said(glassAtOnce({ ...menu, hosts: [...hosts, 'button.lk-icon "Pause the water"'], glass: [...rows, card, { ...meter, ...of('bar', 4) }],
    walk: { stops: [stop(0, [dock, inDock, scrim, card, { ...meter, ...of('bar', 4) }])] } })), ['4 glass layers at once, at scroll 0: 2 bars, 1 window, the page\'s own glass (1 element); 5 glass elements in all']);
  // A reading with no layers named (every element the page's own) is one layer, whatever it holds.
  assert.deepEqual(glassAtOnce({ glass: [glass(0), glass(1), glass(2), glass(3)], walk: { stops: [stop(0, [glass(0), glass(1), glass(2), glass(3)])] } }), []);
  assert.deepEqual(glassAtOnce({}), []);
  // The element count is recorded beside the layers, and fails nothing.
  assert.deepEqual(maximaOf({ still: read(stop(0, [dock]), stop(844, rows)) })[6], { layers: 5, elements: 11 });
});

// ---------------------------------------------------------------- ASSERT 7
test('ASSERT 7: every curve is one of the two springs; the sheen, the busy ring and the wave bars are the exceptions, and only as they are written', () => {
  assert.deepEqual(springsOnly(moves({}, { timing: SPRING_FX, name: 'opacity' })), []);
  assert.deepEqual(springsOnly(moves({ kind: 'animation', name: 'lk-sheen', timing: 'linear', duration: 5, delay: 1.2, iterations: 'infinite' })), [], 'the sheen');
  assert.deepEqual(said(springsOnly(moves({ kind: 'animation', name: 'lk-sheen', timing: 'ease', duration: 5, iterations: 'infinite' }))), ['animation lk-sheen: ease over 5s, infinite times'],
    'the sheen on another curve is not the exception');
  assert.deepEqual(said(springsOnly(moves({ kind: 'transition', name: 'lk-sheen', timing: 'linear' }))), ['transition lk-sheen: linear over 0.226s'], 'nor a transition of that name');
  // Step 44: a busy button's ring and the radio's wave bars, by name, each only as it is written.
  assert.deepEqual(springsOnly(moves({ kind: 'animation', name: 'lk-turn', timing: 'linear', duration: 0.8, iterations: 'infinite', n: 5 })), [], 'the busy ring');
  assert.deepEqual(springsOnly(moves({ kind: 'animation', name: 'radioWave', timing: 'steps(5)', duration: 1, iterations: 'infinite', n: 7 })), [], 'the wave bars');
  assert.deepEqual(said(springsOnly(moves({ kind: 'animation', name: 'lk-turn', timing: 'ease', duration: 0.8, iterations: 'infinite' }, { kind: 'animation', name: 'radioWave', timing: 'linear', duration: 1, iterations: 'infinite' }))),
    ['animation lk-turn: ease over 0.8s, infinite times', 'animation radioWave: linear over 1s, infinite times'], 'neither on another curve');
  // Step 46: tied to the scroll, by name, and only on a scroll timeline.
  const sun = { kind: 'animation', name: 'sunSets', timing: 'linear', duration: 0, iterations: '1', timeline: '--hero' };
  assert.deepEqual(springsOnly(moves(sun)), [], 'the hero\'s sun goes down with the scroll');
  assert.equal(springsOnly(moves({ ...sun, timeline: 'auto' })).length, 1, 'on the clock it needs a spring');
  assert.equal(springsOnly(moves({ ...sun, name: 'other' })).length, 1, 'and so does one that is not listed');
  // A change of no length has no curve, whenever it comes; one that takes time has.
  assert.deepEqual(springsOnly(moves({ name: 'visibility', timing: 'linear', duration: 0, delay: 0.226 })), []);
  assert.deepEqual(said(springsOnly(moves({ name: 'visibility', timing: 'linear', duration: 0.1 }))), ['transition visibility: linear over 0.1s']);
  assert.deepEqual(said(springsOnly(moves({ timing: 'cubic-bezier(0.4, 0, 0.2, 1)', duration: 0.2 }))), ['transition transform: cubic-bezier(0.4, 0, 0.2, 1) over 0.2s']);
  assert.equal(springsOnly(moves({ timing: 'ease' }))[0].element, 'button.lk-btn');
  // A page where the springs are not set cannot be judged by them: that is said once, and every curve fails.
  const unset = { probe: { spring: 'ease', springFx: 'ease' }, moves: [{ el: 'a', kind: 'transition', name: 'color', timing: 'ease', duration: 0.2, delay: 0, iterations: '', n: 1 }] };
  assert.deepEqual(said(springsOnly(unset)), ['the springs are not set here: var(--spring) computes to ease and var(--spring-fx) to ease', 'transition color: ease over 0.2s']);
  assert.deepEqual(springsOnly({ probe: { spring: 'ease', springFx: 'ease' }, moves: [] }), [], 'and a page where nothing moves has nothing to judge');
  assert.deepEqual(springsOnly({}), []);
});

// ---------------------------------------------------------------- ASSERT 8
test('ASSERT 8: under reduced motion nothing runs, no sheen is built, and the water draws its still frame and no more', () => {
  assert.deepEqual(nothingMoves({ animations: [], sheens: [] }), []);
  assert.deepEqual(nothingMoves({}), []);
  assert.deepEqual(nothingMoves({ animations: [{ name: 'lk-turn', el: 'button.lk-btn::after', state: 'running' }, { name: 'opacity', el: '', state: 'paused' }], sheens: [{ el: 'a.lk-sun::after', animation: 'none' }] }), [
    { assert: 8, element: 'button.lk-btn::after', measured: 'an animation where none may run: lk-turn (running)' },
    { assert: 8, element: 'document', measured: 'an animation where none may run: opacity (paused)' },
    { assert: 8, element: 'a.lk-sun::after', measured: 'the sheen is built where none may be' }]);
  const sea = (draws) => [{ el: 'canvas#sea', draws }, { el: 'canvas#meter.m', draws: 0 }];
  assert.deepEqual(stillWater(sea(1), sea(1)), [], 'one still frame');
  assert.deepEqual(stillWater(sea(3), sea(3)), [], 'a few frames while it settles, then none');
  assert.deepEqual(said(stillWater(sea(1), sea(2))), ['the water drew 1 more frame after its still (1 to 2)']);
  assert.deepEqual(said(stillWater(sea(1), sea(40))), ['the water drew 39 more frames after its still (1 to 40)']);
  assert.deepEqual(said(stillWater(sea(0), sea(0))), ['the water drew nothing: no still frame']);
  assert.deepEqual(said(stillWater([], [])), ['the water\'s canvas is not in the page']);
  assert.deepEqual(said(stillWater(null, null)), ['the water\'s canvas is not in the page']);
});

// ---------------------------------------------------------------- ASSERT 9
test(`ASSERT 9: the pressed look within ${PRESS_MS} ms; a slow frame alone is no finding, no look at all is one`, () => {
  const press = (more) => ({ kind: 'Ledge button', el: '.lk-btn.lk-ledge.lk-48', ...more });
  assert.deepEqual(pressedInTime(press({ first: 16.7, frames: 1, on: 'transform', settled: 33 })), []);
  assert.deepEqual(pressedInTime(press({ first: 150, frames: 9, on: 'transform', settled: 300 })), [], 'at 150 ms');
  assert.deepEqual(pressedInTime(press({ first: 180, frames: 2, on: 'transform', settled: 400 })), [], 'late on the clock but there on the second frame: the machine, not the page');
  assert.deepEqual(pressedInTime(press({ first: 300.4, frames: 18, on: '::after transform', settled: 500 })),
    [{ assert: 9, element: 'Ledge button: .lk-btn.lk-ledge.lk-48', measured: 'its pressed look came 300.4 ms after the press, on frame 18 (::after transform)' }]);
  assert.deepEqual(said(pressedInTime(press({ first: 150.5, frames: 3, on: 'box-shadow' }))), ['its pressed look came 150.5 ms after the press, on frame 3 (box-shadow)']);
  assert.deepEqual(said(pressedInTime(press({ first: null, frames: 25 }))), ['no pressed look: nothing it draws changed while it was held']);
  assert.deepEqual(said(pressedInTime(press({ first: null, frames: 25, partRules: 4 }))),
    ['no pressed look: nothing it draws changed while it was held (of its thumb and track, the browser\'s own parts, only which of their 4 rules apply can be read)']);
  assert.deepEqual(pressedInTime(press({ first: 16.7, frames: 1, on: 'the rules for its thumb and track', settled: 33, partRules: 5 })), []);
  assert.deepEqual(said(pressedInTime(press({ missed: true }))), ['the press did not reach it']);
  assert.deepEqual(said(pressedInTime(press({ restless: true }))), ['it never came to rest under the pointer (or the pointer is not over it), so a press cannot be told from what already moves']);
});

// ---------------------------------------------------------------- ASSERT 10
test(`ASSERT 10: a navigation link's own fill has a chroma of ${CHROMA} at most, and is no picture`, () => {
  const nav = (bg, image = 'none') => ({ nav: [{ el: 'nav.lk-dock a "Events"', bg, image, n: 1 }] });
  assert.deepEqual(navStaysNeutral(nav('rgba(0, 0, 0, 0)')), [], 'no fill of its own');
  assert.deepEqual(navStaysNeutral(nav('rgba(255, 255, 255, 0.08)')), [], 'a glass tint');
  assert.deepEqual(navStaysNeutral(nav('oklch(0.3 0.05 260)')), [], 'at the limit');
  assert.deepEqual(navStaysNeutral(nav('oklch(0.72 0.15 42 / 0)')), [], 'a colour that is not drawn');
  assert.deepEqual(said(navStaysNeutral(nav('oklch(0.3 0.06 260)'))), ['its own fill oklch(0.3 0.06 260) has a chroma of 0.06 (over 0.05)']);
  assert.deepEqual(said(navStaysNeutral(nav('rgb(242, 128, 88)'))), ['its own fill rgb(242, 128, 88) has a chroma of 0.15 (over 0.05)']);
  assert.match(said(navStaysNeutral(nav('oklch(0.72 0.15 42 / 0.2)')))[0], /chroma of 0\.15/, 'the accent at any strength that is drawn');
  assert.deepEqual(said(navStaysNeutral(nav('rgba(0, 0, 0, 0)', 'linear-gradient(90deg, rgb(1, 2, 3), rgb(4, 5, 6))'))), ['a background image on a navigation link: linear-gradient(90deg, rgb(1, 2, 3), rgb(4, 5, 6))']);
  assert.deepEqual(said(navStaysNeutral(nav('lab(50 40 40)'))), ['a fill this cannot read: lab(50 40 40)']);
  assert.deepEqual(navStaysNeutral({}), []);
});

// ---------------------------------------------------------------- ASSERT 11
test(`ASSERT 11: a target takes a touch ${TARGET} px each way by the hit test; a hair of rounding is not a finding`, () => {
  const small = (hit, more = {}) => ({ targets: { n: 1, small: [{ el: 'button.lk-icon "Close"', box: [40, 40], hit, beside: {}, clip: false, ...more }] } });
  assert.deepEqual(targets44(small([44, 44])), []);
  assert.deepEqual(targets44(small([47.5, 44])), [], 'between 44 and 48 it is listed as small, and passes');
  assert.deepEqual(targets44(small([43.94, 43.97])), [], 'the search stops 1/64 px short each way');
  assert.deepEqual(targets44(small([40, 40])), [{ assert: 11, element: 'button.lk-icon "Close"', measured: '40 × 40 px to the touch (its box 40 × 40)' }]);
  assert.deepEqual(said(targets44(small([44, 43.8]))), ['44 × 43.8 px to the touch (its box 40 × 40)'], 'either way');
  assert.deepEqual(said(targets44(small([13, 44], { box: [120, 13], beside: { left: 'a "Home"', right: '' } }))), ['13 × 44 px to the touch (its box 120 × 13); left: a "Home"']);
  assert.deepEqual(said(targets44(small([30, 32], { box: [96, 32], clip: true, beside: { above: 'the edge of the screen', below: '' } }))),
    ['30 × 32 px to the touch (its box 96 × 32); above: the edge of the screen; it has a clip-path, which cuts the touch with the paint']);
  // A touch that ends at the control's own edges is exact. One that ends at a clip, or at the end of what the control
  // adds to itself, may have lost half a pixel to the browser's snapping, on that side only.
  assert.deepEqual(targets44(small([88, 43.6], { box: [120, 32], loose: [false, true] })), [], 'half a pixel off what the control adds to itself');
  assert.deepEqual(said(targets44(small([88, 43.3], { box: [120, 32], loose: [false, true] }))), ['88 × 43.3 px to the touch (its box 120 × 32)'], 'more than the snapping hides');
  assert.deepEqual(said(targets44(small([43.6, 88], { box: [43.6, 20], loose: [false, true] }))), ['43.6 × 88 px to the touch (its box 43.6 × 20)'], 'its own width is exact');
  assert.deepEqual(said(targets44(small([43.6, 43.6], { box: [43.6, 43.6], loose: [false, false] }))), ['43.6 × 43.6 px to the touch (its box 43.6 × 43.6)']);
  assert.deepEqual(targets44({ targets: { n: 0, small: [] } }), []);
  assert.deepEqual(targets44({}), []);
});

// ---------------------------------------------------------------- ASSERT 12
test('ASSERT 12: each rank has its shape, as docs/design/0.6/tokens.md gives it', () => {
  const POLY = 'polygon(0px 0px, calc(100% - 14px) 0px, 100% 50%, calc(100% - 14px) 100%, 0px 100%)';
  const btn = (ranks, radius, more = {}) => ({ el: `a.lk-btn.${ranks[0] || 'none'}`, ranks, icon: false, legacy: false, radius: Array.isArray(radius) ? radius : [radius, radius, radius, radius], clip: 'none', corner: '', height: 48, n: 1, ...more });
  const verdict = (row, probe = { cornerShape: false }) => said(shapeByRank({ probe, shapes: [row] }));
  assert.deepEqual(verdict(btn(['lk-sun'], '21px')), []);
  assert.deepEqual(verdict(btn(['lk-sun'], '20px')), []);
  assert.deepEqual(verdict(btn(['lk-sun'], '22px')), []);
  assert.deepEqual(verdict(btn(['lk-sun'], '19px')), ['a Sun that is not 20 to 22 px at the corners: radius 19px']);
  assert.deepEqual(verdict(btn(['lk-sun'], '999px')), ['a Sun that is not 20 to 22 px at the corners: radius 999px']);
  assert.deepEqual(verdict(btn(['lk-sun'], ['21px', '21px', '0px', '21px'])), ['a Sun that is not 20 to 22 px at the corners: radius 21px 21px 0px 21px']);
  // The squircle is asked only of a browser that draws one.
  assert.deepEqual(verdict(btn(['lk-sun'], '21px', { corner: 'squircle' }), { cornerShape: true }), []);
  assert.deepEqual(verdict(btn(['lk-sun'], '21px', { corner: 'superellipse(2)' }), { cornerShape: true }), []);
  assert.deepEqual(verdict(btn(['lk-sun'], '21px', { corner: 'round' }), { cornerShape: true }), ['a Sun whose corner is not a squircle where the browser can draw one: radius 21px, corner round']);
  assert.deepEqual(verdict(btn(['lk-sun'], '21px', { corner: '' }), { cornerShape: false }), []);
  assert.deepEqual(verdict(btn(['lk-ledge'], '10px')), []);
  assert.deepEqual(verdict(btn(['lk-ledge'], '12px')), ['a Ledge button that is not 10 px at the corners: radius 12px']);
  assert.deepEqual(verdict(btn(['lk-clear'], '999px')), []);
  assert.deepEqual(verdict(btn(['lk-clear'], '24px')), [], 'half its height is a pill');
  assert.deepEqual(verdict(btn(['lk-clear'], '4px', { n: 3 })), ['a Clear glass button that is not a pill: radius 4px (3 such)']);
  assert.deepEqual(verdict(btn(['lk-ledge'], '10px', { clip: POLY })), [`a Ledge button that is not 10 px at the corners: radius 10px, clip-path ${POLY.slice(0, 43)}…`], 'no button is cut to a path (step 47)');
  // Step 47: Ink and the start-line cut are ranks no more, so either is a button of no rank.
  assert.deepEqual(RANKS, ['lk-sun', 'lk-clear', 'lk-ledge']);
});

test('ASSERT 12: an icon button is round, and a button of no rank, of two, or of the old look is a finding', () => {
  const row = (more) => ({ el: 'button.x', ranks: [], icon: false, legacy: false, radius: ['50%', '50%', '50%', '50%'], clip: 'none', corner: '', height: 40, n: 1, ...more });
  const verdict = (more) => said(shapeByRank({ probe: {}, shapes: [row(more)] }));
  assert.deepEqual(verdict({ icon: true }), []);
  assert.deepEqual(verdict({ icon: true, radius: ['20px', '20px', '20px', '20px'] }), []);
  assert.deepEqual(verdict({ icon: true, radius: ['8px', '8px', '8px', '8px'] }), ['an icon button that is not round: radius 8px']);
  assert.deepEqual(verdict({ radius: ['10px', '10px', '10px', '10px'] }), ['a button of no rank: radius 10px']);
  assert.deepEqual(verdict({ ranks: ['lk-sun', 'lk-ledge'], radius: ['10px', '10px', '10px', '10px'] }), ['a button of 2 ranks (lk-sun and lk-ledge): radius 10px']);
  assert.deepEqual(verdict({ legacy: true, radius: ['999px', '999px', '999px', '999px'], n: 12 }), ['a button of no rank (the old look\'s .btn): radius 999px (12 such)']);
  assert.deepEqual(shapeByRank({}), []);
  assert.deepEqual(maximaOf({ still: { shapes: [row({ icon: true, n: 4 }), row({ legacy: true, n: 12 })] } })[12], { buttons: 16 });
});

// ---------------------------------------------------------------- ASSERT 13
test(`ASSERT 13: two glass controls side by side, or one above the other, are ${GAP} px apart or more`, () => {
  const at = (i, rel, more = {}) => glass(i, { rel, ...more });
  const apart = (a, b, stops = [stop(0, [a, b])]) => glassApart({ glass: [a, b], walk: { stops } });
  assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [108, 0, 100, 44])), [], '8 px');
  assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [107.95, 0, 100, 44])), [], 'a hair of rounding');
  assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [104, 0, 100, 44])), [{ assert: 13, element: 'button#g0.lk-clear | button#g1.lk-clear', measured: '4 px apart, side by side' }]);
  assert.deepEqual(said(apart(at(0, [0, 0, 100, 44]), at(1, [0, 50, 100, 44]))), ['6 px apart, one above the other']);
  assert.deepEqual(said(apart(at(0, [0, 0, 100, 44]), at(1, [100, 0, 100, 44]))), ['0 px apart, side by side'], 'touching');
  assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [20, 10, 40, 20])), [], 'one lies over the other: glass in glass, not two side by side');
  assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [102, 46, 100, 44])), [], 'corner to corner');
  assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [104, 0, 100, 44], { frame: 'screen' })), [], 'one scrolls and one stays: not neighbours');
  assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [104, 0, 100, 44]), [stop(0, [glass(0)]), stop(844, [glass(1)])]), [], 'never drawn at one position');
  assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [104, 0, 100, 44], { rel: undefined })), [], 'one of them never drawn');
  // A window, the hero card and a scrim are not controls beside one another.
  for (const sel of ['.lk-sheet', '.lk-alert', '.lk-glass']) assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [104, 0, 100, 44], { allow: allowed(sel) })), [], sel);
  assert.deepEqual(apart(at(0, [0, 0, 100, 44]), at(1, [104, 0, 100, 44], { pseudo: '::backdrop' })), []);
  // A bar and a button beside it are.
  for (const sel of [DOCK, METER]) assert.equal(apart(at(0, [0, 0, 100, 44]), at(1, [104, 0, 100, 44], { allow: allowed(sel) })).length, 1, sel);
  assert.deepEqual(glassApart({}), []);
});

// ---------------------------------------------------------------- ASSERT 14
test('ASSERT 17: every control answers a press, comes back up, and does not go down while it is off', () => {
  assert.deepEqual(everyPress({ pressed: 12, still: [], down: [], left: [] }), []);
  const bad = everyPress({ pressed: 3, still: ['a "Schedule"'], down: ['button.lk-btn "Saving…"'], left: ['summary "Can I bring my kid?"'] });
  assert.deepEqual(bad.map((f) => [f.assert, f.element, f.measured]), [
    [17, 'a "Schedule"', 'nothing it draws changes while it is pressed'],
    [17, 'button.lk-btn "Saving…"', 'it is disabled or busy, and goes down when it is pressed'],
    [17, 'summary "Can I bring my kid?"', 'it stays down after the press was lost to a scroll']]);
  assert.deepEqual(findingsOf({ pressed: { pressed: 1, still: ['a "x"'], down: [], left: [] } }).map((f) => f.assert), [17], 'and it is one of a visit\'s findings');
  assert.equal(maximaOf({ pressed: { pressed: 41 } })[17].pressed, 41);
});

test('ASSERT 14: nothing runs for ever but the sheen and what works or plays, and only the water\'s canvas moves', () => {
  const endless = (name, more = {}) => moves({ kind: 'animation', name, timing: 'linear', duration: 0.8, iterations: 'infinite', ...more });
  assert.deepEqual(nothingEndless(endless('lk-sheen', { duration: 5 })), []);
  assert.deepEqual(nothingEndless(endless('lk-turn', { n: 5 })), [], 'a busy button\'s ring stops when the answer comes (step 44)');
  assert.deepEqual(said(nothingEndless(endless('lk-spin', { n: 5 }))), ['an animation that never ends: lk-spin, 0.8s a turn (5 such)']);
  assert.deepEqual(nothingEndless(moves({ kind: 'animation', name: 'lk-in', iterations: '1' }, { kind: 'transition', name: 'opacity', iterations: '' })), [], 'what ends is not a set-piece');
  assert.deepEqual(nothingEndless({}), []);
  const first = [{ el: 'canvas#sea', draws: 10 }, { el: 'canvas#meter', draws: 1 }];
  assert.deepEqual(onlyTheWater(first, [{ el: 'canvas#sea', draws: 55 }, { el: 'canvas#meter', draws: 1 }], 'canvas#sea'), []);
  assert.deepEqual(said(onlyTheWater(first, [{ el: 'canvas#sea', draws: 55 }, { el: 'canvas#meter', draws: 4 }], 'canvas#sea')), ['a canvas that keeps drawing: 3 more draws while the page stood']);
  assert.deepEqual(said(onlyTheWater(first, first, 'canvas#sea')), ['the water does not move with motion on: the page has no set-piece']);
  assert.deepEqual(said(onlyTheWater(first, [{ el: 'canvas#sea', draws: 11 }, { el: 'canvas#meter', draws: 1 }], null)), ['a canvas that keeps drawing: 1 more draw while the page stood'], 'a page with no set-piece: none may move');
  assert.deepEqual(onlyTheWater([], [], null), []);
  // Five cards' canvases share a name: each is told by its number, so one that drew more than another is not "more".
  const cards = (...draws) => [{ el: 'canvas#sea', n: 1, draws: draws[0] }, ...draws.slice(1).map((d, i) => ({ el: 'canvas.ev-art', n: i + 2, draws: d }))];
  assert.deepEqual(onlyTheWater(cards(7, 447, 542, 496), cards(22, 447, 542, 496), 'canvas#sea'), []);
  assert.deepEqual(onlyTheWater(cards(7, 447, 542, 496), cards(22, 447, 543, 496), 'canvas#sea').map((f) => [f.element, f.measured]),
    [['canvas.ev-art', 'a canvas that keeps drawing: 1 more draw while the page stood']]);
  assert.deepEqual(said(onlyTheWater([], [{ el: 'canvas.new', draws: 2 }], null)), ['a canvas that keeps drawing: 2 more draws while the page stood'], 'a canvas that came later');
  assert.deepEqual(maximaOf({ motion: endless('lk-turn') })[14], { endless: 1 });
});

// ---------------------------------------------------------------- ASSERT 15
test('ASSERT 19: one particle field draws at a time, the one whose turn it is, and none where none should (step 52)', () => {
  const at = (sea, drift) => [{ el: 'canvas#sea', n: 1, draws: sea }, { el: 'canvas#drift', n: 2, draws: drift }, { el: 'canvas.ev-art', n: 3, draws: 40 }, { el: 'canvas.ev-art', n: 4, draws: 1 }];
  assert.deepEqual(oneField(at(4, 0), at(9, 0), 'sea'), []);
  assert.deepEqual(oneField(at(9, 2), at(9, 8), 'drift'), []);
  assert.deepEqual(oneField(at(9, 8), at(9, 8), ''), []);
  assert.deepEqual(oneField(at(4, 2), at(9, 3), 'sea').map((f) => [f.element, f.measured]), [['canvas#drift', 'it draws while the hero\'s field has its turn']]);
  assert.deepEqual(oneField(at(4, 2), at(5, 3), '').map((f) => f.element), ['canvas#sea', 'canvas#drift']);
  assert.deepEqual(oneField([], [], 'drift').map((f) => f.measured), ['it stands still in its own turn']);
  assert.deepEqual(oneField([], [{ el: 'canvas#pass', n: 1, draws: 1 }], '').map((f) => f.element), ['canvas#pass'], 'a canvas nobody knew of counts too');
});

test('ASSERT 21: a word over the field keeps 4.5:1, or 3:1 when it is large, and loses no more than .3 (step 52)', () => {
  const row = (on, off, px = 15, weight = 400) => ({ words: 'Pick a lane', on, off, lost: off - on, px, weight });
  assert.deepEqual(wordsStayRead([row(4.5, 4.6), row(3, 3.2, 24), row(3.1, 3.3, 20, 800), row(12.8, 13)], .3), []);
  assert.deepEqual(said(wordsStayRead([row(4.4, 4.6)], .3)), ['4.40:1 on the ground as drawn (4.5 needed at 15 px)']);
  assert.deepEqual(said(wordsStayRead([row(3.1, 3.3, 20)], .3)), ['3.10:1 on the ground as drawn (4.5 needed at 20 px)']);
  assert.deepEqual(said(wordsStayRead([row(12.6, 13)], .3)), ['0.40 of its 13.00:1 lost to the field (0.3 at most)']);
});

test('ASSERT 15: no two colour sets share both their ground and their accent', () => {
  assert.deepEqual(sharedSets([{ id: 'a', ground: '#000000', accent: '#F28058' }, { id: 'b', ground: '#111111', accent: '#F28058' }, { id: 'c', ground: '#000000', accent: '#FFFFFF' }]), []);
  assert.deepEqual(sharedSets([{ id: 'a', ground: '#000000', accent: '#F28058' }, { id: 'b', ground: '#111111', accent: '#F28058' }, { id: 'c', ground: '#000000', accent: '#F28058' }]), [['a', 'c']]);
  // The sets as their stylesheets give them: Dusk is the pages' own :root, the others a file each.
  const block = (css) => /(?:^|[}\s]):root\s*\{([^}]*)\}/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ''))[1];
  const blocks = { dusk: block(/<style>([\s\S]*?)<\/style>/.exec(read('site/templates/home.html'))[1]) };
  for (const id of ['graphite', 'sunrise', 'high-contrast']) blocks[id] = block(read(`public/themes/${id}.css`));
  const hex = (set, token) => {
    const m = new RegExp(`(?:^|;)\\s*${token}\\s*:\\s*([^;]+)`).exec(blocks[set]);
    assert.ok(m, `${set} sets ${token}`);
    const colour = colourOf(m[1]);
    assert.ok(colour && colour.a === 1, `${set}'s ${token} is a colour: ${m[1]}`);
    return '#' + colour.rgb.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  };
  assert.deepEqual(THEME_LIST.map((t) => t.id).sort(), [...SETS].sort(), 'the four sets');
  const sets = SETS.map((id) => ({ id, ground: hex(id, '--bg'), accent: hex(id, '--coral') }));
  assert.deepEqual(sharedSets(sets), [], sets.map((s) => `${s.id} ${s.ground} ${s.accent}`).join(', '));
  // As built: the accent is one colour in every set (docs/design/0.6/tokens.md), so it is the grounds that differ.
  assert.equal(new Set(sets.map((s) => s.accent)).size, 1, 'one sun');
  assert.equal(new Set(sets.map((s) => s.ground)).size, 4, 'four grounds');
});

// ---------------------------------------------------------------- ASSERT 5
test('ASSERT 5: axe allows no colour-contrast problem, whatever its impact, on every view the checks open, in every set', () => {
  const axe = read('e2e/a11y/axe.spec.js');
  assert.match(axe, /for \(const view of VIEWS\.filter\(\(v\) => v\.only !== 'screens'\)\) \{\n {2}for \(const width of WIDTHS\[view\.kind\]\) \{/, 'every view but a section on its own, at each of its widths');
  assert.match(axe, /const \{ violations \} = await axe\.analyze\(\);/);
  assert.match(axe, /const contrast = violations\.filter\(\(v\) => v\.id === 'color-contrast'\)/, 'whatever its impact');
  assert.match(axe, /expect\(contrast, `color-contrast in \$\{view\.theme \|\| view\.portalSet \|\| 'dusk'\} on \$\{view\.name\} at \$\{width\}`\)\.toEqual\(\[\]\);/);
  assert.doesNotMatch(axe, /disableRules|withRules|withTags|\.options\(/, 'no rule is switched off');
  // Its list of known problems is empty (test/a11y.test.js holds that), so nothing is let through by name either.
  assert.deepEqual(JSON.parse(read('e2e/a11y/known.json')).problems, []);
  // The kit page, every component in one place, is among its views in each set.
  for (const set of SETS) assert.ok(LIST.some((v) => v.name === `kit-${set}`), `the kit page in ${set}`);
});

// ---------------------------------------------------------------- the known list
test('the known list: what it is, and every entry an ASSERT, a real view or a file that exists, what was measured, a reason of a sentence, and none twice', () => {
  const list = JSON.parse(read('e2e/look/known.json'));
  assert.deepEqual(knownProblems(list, LIST, isFile), []);
  assert.deepEqual(Object.keys(list), ['about', 'known']);
  for (const word of ['measured', 'a file by its path from the repository\'s root', 'pass over an entry with a file', 'look-known']) assert.ok(list.about.includes(word), `the list says: ${word}`);
  assert.match(SPEC, /const KNOWN = JSON\.parse\(readFileSync\(new URL\('\.\/known\.json', import\.meta\.url\), 'utf8'\)\)\.known;/);
  assert.match(SPEC, /info\.annotations\.push\(\{ type: 'known', description: reason \}\)/, 'a known finding is said in the report');

  const good = { assert: 11, view: 'portal-today', sets: ['dusk', 'graphite'], widths: [390], element: '.ad-bar a.logo', most: 2, measured: '120 × 28 px to the touch (44 needed)', reason: 'The logo is a link home and the bar is 56 px tall.' };
  const problems = (...entries) => knownProblems({ about: 'What the team lives with.', known: entries }, LIST, isFile);
  assert.deepEqual(problems(good, { assert: 6, view: '*', measured: '4 glass layers at once', reason: 'Counted as the design pack counts them.' },
    { assert: 9, view: 'kit-dusk', measured: 'no pressed look', reason: 'A tab answers by changing the page.' }), []);
  assert.deepEqual(problems({ ...good, view: 'home' }, { ...good, view: 'portal-*' }), [], 'a view by its name without its set, or a pattern');
  assert.deepEqual(problems({ ...good, view: 'no-such-view' }), ['entry 1: "no-such-view" names no view']);
  assert.deepEqual(problems({ ...good, view: 'nothing-*' }), ['entry 1: "nothing-*" names no view']);
  assert.deepEqual(problems({ ...good, view: undefined }), ['entry 1: a view, by name or as a pattern with * (or, for ASSERT 3, 7, 9 and 16, a file)']);
  assert.deepEqual(problems({ ...good, assert: 22 }), ['entry 1: an ASSERT from 1 to 21']);
  assert.deepEqual(problems({ ...good, assert: '11' }), ['entry 1: an ASSERT from 1 to 21']);
  assert.deepEqual(problems({ ...good, reason: 'Later.' }), ['entry 1: a reason of a sentence or more']);
  assert.deepEqual(problems({ ...good, reason: 'it is fine as it is' }), ['entry 1: a reason of a sentence or more'], 'a sentence ends');
  assert.deepEqual(problems({ ...good, reason: undefined }), ['entry 1: a reason of a sentence or more']);
  assert.deepEqual(problems({ ...good, sets: ['dusk', 'blue-hour'] }), ['entry 1: sets is a list of colour sets']);
  assert.deepEqual(problems({ ...good, sets: [] }), ['entry 1: sets is a list of colour sets']);
  assert.deepEqual(problems({ ...good, widths: [768] }), ['entry 1: widths is a list of 390 and 1440']);
  assert.deepEqual(problems({ ...good, most: 0 }), ['entry 1: most is a whole number above 0']);
  assert.deepEqual(problems({ ...good, element: '' }), ['entry 1: element is words']);
  assert.deepEqual(problems({ ...good, because: 'x' }), ['entry 1: "because" is not a field']);
  assert.deepEqual(problems(good, { ...good, most: 5, reason: 'The same thing, said again here.' }), ['entry 2: the same thing twice (11 | portal-today | dusk,graphite | 390 | .ad-bar a.logo)']);
  assert.deepEqual(problems(good, { ...good, widths: [1440] }), [], 'the same element at another width is another thing');
  assert.deepEqual(knownProblems({ known: [] }, LIST, isFile), ['the list says what it is (about)']);
  assert.deepEqual(knownProblems({ about: 'x' }, LIST, isFile), ['known is a list']);
  assert.deepEqual(knownProblems(null, LIST, isFile), ['the list says what it is (about)', 'known is a list']);

  // What the check read when the entry was written is always said, in words.
  const unmeasured = ['entry 1: measured, the value the check read when this was written, in words ("40 px high (44 needed)")'];
  assert.deepEqual(problems({ ...good, measured: undefined }), unmeasured);
  assert.deepEqual(problems({ ...good, measured: '' }), unmeasured);
  assert.deepEqual(problems({ ...good, measured: ' · ' }), unmeasured, 'words or a number, not a mark');
  assert.deepEqual(problems({ ...good, measured: 40 }), unmeasured, 'in words, with its unit');
  assert.deepEqual(problems({ ...good, measured: '40 px high (44 needed)' }), []);

  // A finding of a unit test that reads the stylesheets names its file in place of a view (ASSERT 3 and 16 whole, 7
  // and 9 in part). The file is one of the repository's, written from its root.
  assert.deepEqual(FROM_FILES, [3, 7, 9, 16]);
  assert.deepEqual([...new Set([...ON_VIEWS, ...FROM_FILES, ...ON_THEIR_OWN])].sort((a, b) => a - b), Array.from({ length: ASSERTS }, (_, i) => i + 1), 'every ASSERT is read on a view, from files, or by its own unit test');
  const loop = /const LOOP = \[([\d, ]+)\];/.exec(SPEC)[1].split(',').map(Number);
  assert.deepEqual(ON_VIEWS, [...loop, 9, 19, 21].sort((a, b) => a - b), 'the ASSERTs the specs read: the loop, and 9, 19 and 21 beside it');
  const inFile = { assert: 16, file: 'public/look.css', element: '.lk-sun:hover', measured: 'the literal white in a color-mix()', reason: 'The hover would move by an amount no one can see.' };
  assert.deepEqual(problems(inFile), []);
  for (const n of FROM_FILES) assert.deepEqual(problems({ ...inFile, assert: n }), [], `ASSERT ${n}`);
  assert.deepEqual(problems({ ...inFile, element: undefined }, { ...inFile, file: 'public/themes/sunrise.css', most: 3 }, { ...inFile, file: 'site/templates/home.html' }), [], 'the whole file, or a part of it, up to a count');
  assert.deepEqual(problems(inFile, { ...inFile, assert: 7, view: 'home', file: undefined, element: 'div.dock.lk-dock', measured: 'transition visibility: linear over 0s, after 0.226s' }), [], 'ASSERT 7 and 9 are read on views too');
  assert.deepEqual(problems({ ...inFile, view: 'home' }), ['entry 1: a view or a file, not both']);
  assert.deepEqual(problems({ ...inFile, assert: 11 }), ['entry 1: a file is for an ASSERT a unit test reads from the stylesheets (3, 7, 9 and 16)']);
  assert.deepEqual(problems({ ...inFile, file: 'public/no-such.css' }), ['entry 1: "public/no-such.css" is not a file in the repository, by its path from the root']);
  assert.deepEqual(problems({ ...inFile, file: 'public' }), ['entry 1: "public" is not a file in the repository, by its path from the root'], 'a folder is not a file');
  for (const odd of ['/public/look.css', '../SunCir01/public/look.css', 'public/../public/look.css', 'public\\look.css', '', 7]) {
    assert.deepEqual(problems({ ...inFile, file: odd }), [`entry 1: "${odd}" is not a file in the repository, by its path from the root`], String(odd));
  }
  assert.deepEqual(knownProblems({ about: 'x.', known: [inFile] }, LIST), ['entry 1: "public/look.css" is not a file in the repository, by its path from the root'], 'asked without a way to look, no file is there');
  assert.deepEqual(problems({ ...inFile, sets: ['dusk'] }), ['entry 1: sets and widths are a view\'s, not a file\'s']);
  assert.deepEqual(problems({ ...inFile, widths: [390] }), ['entry 1: sets and widths are a view\'s, not a file\'s']);
  assert.deepEqual(problems({ ...inFile, measured: undefined }), unmeasured);
  assert.deepEqual(problems(inFile, { ...inFile, reason: 'The same thing, said again here.' }), ['entry 2: the same thing twice (16 | file public/look.css |  |  | .lk-sun:hover)']);
  assert.deepEqual(problems(inFile, { ...inFile, file: 'public/themes/sunrise.css' }, { ...inFile, element: '.lk-ledge:hover' }), [], 'another file, or another part of it, is another thing');
  // No view is read for ASSERT 3 or 16, so an entry of theirs that names one would excuse nothing; and nothing
  // answers for 5 (axe's own list does, and it stays empty) or 15.
  assert.deepEqual(problems({ ...good, assert: 16 }), ['entry 1: no view is read for ASSERT 16: it is read from the stylesheets, so name a file']);
  assert.deepEqual(problems({ ...good, assert: 3 }), ['entry 1: no view is read for ASSERT 3: it is read from the stylesheets, so name a file']);
  assert.deepEqual(problems({ ...good, assert: 5 }), ['entry 1: no view is read for ASSERT 5, and no known list answers for it']);
  for (const n of [15, 18, 20]) assert.deepEqual(problems({ ...good, assert: n }), [`entry 1: no view is read for ASSERT ${n}, and no known list answers for it`]);
  assert.deepEqual(problems({ ...inFile, assert: 15 }), ['entry 1: a file is for an ASSERT a unit test reads from the stylesheets (3, 7, 9 and 16)']);
});

test('a known entry excuses a finding only of its ASSERT, on its view, in its set, at its width, of its element', () => {
  const view = { name: 'graphite-portal-today', portalSet: 'graphite' }, here = { view, set: 'graphite', width: 390 };
  const finding = { assert: 11, element: 'header.ad-bar a.logo "Sunset Circuit"', measured: '120 × 28 px to the touch (its box 120 × 28)' };
  const entry = { assert: 11, view: 'portal-today', measured: '120 × 28 px to the touch', reason: 'The logo is a link home and the bar is 56 px tall.' };
  const excused = (known, at = here, findings = [finding]) => excuse(findings, known, at).excused.length;
  assert.deepEqual(excuse([finding], [entry], here), { failing: [], excused: [{ finding, entry }] });
  assert.deepEqual(excuse([finding], [], here), { failing: [finding], excused: [] });
  assert.deepEqual(excuse([finding], undefined, here), { failing: [finding], excused: [] });
  assert.equal(excused([{ ...entry, view: 'graphite-portal-today' }]), 1, 'by its own name');
  assert.equal(excused([{ ...entry, view: 'portal-*' }]), 1, 'by a pattern');
  assert.equal(excused([{ ...entry, view: '*' }]), 1);
  assert.equal(excused([{ ...entry, view: 'portal-events' }]), 0, 'another view');
  assert.equal(excused([{ ...entry, view: 'today' }]), 0, 'a name is the whole name');
  assert.equal(excused([{ ...entry, assert: 12 }]), 0, 'another ASSERT');
  assert.equal(excused([{ ...entry, sets: ['graphite', 'sunrise'] }]), 1);
  assert.equal(excused([{ ...entry, sets: ['dusk'] }]), 0, 'another set');
  assert.equal(excused([{ ...entry, widths: [390] }]), 1);
  assert.equal(excused([{ ...entry, widths: [1440] }]), 0, 'another width');
  assert.equal(excused([{ ...entry, element: 'a.logo' }]), 1, 'the element holds these words');
  assert.equal(excused([{ ...entry, element: 'a.brand' }]), 0, 'another element');
  assert.equal(excused([{ ...entry, element: 'header.ad-bar a.logo*' }]), 1, 'a pattern is the whole of it');
  assert.equal(excused([{ ...entry, element: 'a.logo*' }]), 0);
  // Dusk is the set of a view that names none.
  assert.equal(excused([{ ...entry, sets: ['dusk'] }], { view: { name: 'portal-today' }, set: 'dusk', width: 390 }), 1);
  // An entry that names a file is a unit test's: the browser checks pass over it, whatever else it says.
  const curve = { assert: 7, element: 'div.dock.lk-dock', measured: 'transition visibility: linear over 0s, after 0.226s' };
  const ofFile = { assert: 7, file: 'site/templates/home.html', measured: 'transition visibility: linear', reason: 'A step, held back by the spring\'s own time.' };
  assert.deepEqual(excuse([curve], [ofFile], here), { failing: [curve], excused: [] });
  assert.deepEqual(excuse([curve], [{ ...ofFile, element: 'div.dock' }, { ...ofFile, view: '*' }], here).failing, [curve], 'even with a view beside the file');
  assert.equal(excused([ofFile, { assert: 7, view: 'portal-today', measured: 'a step', reason: 'The second entry is the view\'s own.' }], here, [curve]), 1, 'the view\'s entry after it answers');
  // What an entry says was measured is for a reader: it is not matched against what is measured now.
  assert.equal(excused([{ ...entry, measured: 'something else altogether' }]), 1);

  // A count is excused up to `most`, and no further.
  const layers = { assert: 6, element: 'nav + div + div + button', measured: '4 glass layers drawn at once', count: 4 };
  const six = { assert: 6, view: '*', most: 4, measured: '4 glass layers at once', reason: 'The dock, a sheet, a toast and one button.' };
  assert.equal(excused([six], here, [layers]), 1);
  assert.equal(excused([six], here, [{ ...layers, count: 5 }]), 0, 'one more than was agreed fails');
  assert.equal(excused([{ ...six, most: undefined }], here, [{ ...layers, count: 9 }]), 1, 'with no most, any count');
  // For findings that are not counts, `most` is how many of them one visit may show.
  const small = (n) => Array.from({ length: n }, (_, i) => ({ ...finding, element: `footer a.f${i}` }));
  const footer = { assert: 11, view: '*', element: 'footer a', most: 3, measured: '40 px high (44 needed)', reason: 'The footer\'s links are 40 px tall.' };
  assert.equal(excused([footer], here, small(3)), 3);
  assert.deepEqual(excuse(small(4), [footer], here).failing.length, 4, 'past it, the entry excuses none of them');
  // The first entry that fits is the one that answers.
  assert.equal(excuse([finding], [{ ...entry, reason: 'The first reason, given here.' }, entry], here).excused[0].entry.reason, 'The first reason, given here.');
});

test('what a test prints: its reading in one line under 500 characters, and a known finding as its failure would read', () => {
  const view = { name: 'sunrise-home', theme: 'sunrise' };
  const finding = { assert: 11, element: 'footer a "Privacy"', measured: '80 × 40 px to the touch (its box 80 × 40)' };
  assert.equal(knownLine(finding, view, 390), 'look-known ASSERT 11 · sunrise-home · sunrise · 390 · footer a "Privacy" · 80 × 40 px to the touch (its box 80 × 40)');
  assert.equal(knownLine(finding, view, 390), 'look-known ' + messageOf(finding, view, 390));
  assert.equal(readingLine(view, 1440, { 6: { layers: 3, elements: 9 } }), 'look-reading sunrise-home at 1440 {"6":{"layers":3,"elements":9}}');
  // One line, read back whole: the view, the width, and what each ASSERT of the loop measured.
  const line = readingLine({ name: 'home-menu' }, 390, maximaOf({}));
  const m = /^look-reading (\S+) at (390|1440) (\{.*\})$/.exec(line);
  assert.deepEqual([m[1], m[2], Object.keys(JSON.parse(m[3])).map(Number)], ['home-menu', '390', [1, 2, 4, 6, 7, 8, 10, 11, 12, 13, 14, 17]]);
  assert.deepEqual(Object.keys(JSON.parse(m[3])).map(Number), /const LOOP = \[([\d, ]+)\];/.exec(SPEC)[1].split(',').map(Number), 'the ASSERTs each visit reads');
  // The fullest reading a view could give, on the view with the longest name, is still under 500 characters.
  const big = (n) => Array.from({ length: n }, (_, i) => i);
  const full = {
    still: {
      glass: big(999).map((i) => ({ i, scope: true, rel: [0, 0, 1, 1], layer: 'page', host: -1 })),
      walk: { stops: [{ y: 0, glass: big(999).map((i) => ({ i })), suns: big(99).map(() => ({ hit: true })) }] }, hosts: [],
      windows: [{ suns: big(99) }], animations: big(999), sheens: big(999), nav: [{ bg: 'oklch(0.72 0.3999 42)', n: 9999 }],
      targets: { n: 99999, least: [1234.56, 1234.56] }, shapes: [{ n: 99999 }],
      colour: { chips: { n: 9999 }, bars: { n: 9999 }, charts: big(999), chosen: big(999) },
    },
    motion: { moves: big(9999).map((i) => ({ kind: 'animation', iterations: 'infinite', timing: `curve ${i}` })) },
  };
  const longest = LIST.reduce((a, b) => (b.name.length > a.name.length ? b : a));
  const fullLine = readingLine(longest, 1440, maximaOf(full));
  assert.ok(longest.name.length >= 30 && fullLine.length < 500, `${fullLine.length} characters: ${fullLine}`);
  assert.doesNotMatch(fullLine, /\n/);
});

test('a visit\'s findings come in the ASSERTs\' order, and its maxima say what each measured', () => {
  const still = {
    probe: { cornerShape: false },
    glass: [glass(0, { el: 'div.note', allow: -1, rel: [0, 0, 100, 44] })],
    walk: { stops: [stop(0, [glass(0)], [sun('a#one'), sun('a#two')])] },
    windows: [], animations: [], sheens: [],
    nav: [{ el: 'nav a', bg: 'rgb(242, 128, 88)', image: 'none', n: 2 }],
    targets: { n: 9, small: [{ el: 'a.small', box: [30, 30], hit: [30, 30], beside: {}, clip: false }], least: [30, 30] },
    shapes: [{ el: 'button.btn', ranks: [], icon: false, legacy: true, radius: ['4px', '4px', '4px', '4px'], clip: 'none', corner: '', height: 32, n: 1 }],
    colour: { chips: { n: 2, bare: [] }, bars: { n: 0, bare: [] }, charts: [], payBars: [], chosen: [] },
  };
  const motion = moves({ timing: 'ease' }, { kind: 'animation', name: 'spin', timing: SPRING, duration: 1, iterations: 'infinite' });
  assert.deepEqual(findingsOf({ still, motion }).map((f) => f.assert), [1, 2, 7, 10, 11, 12, 14]);
  assert.deepEqual(findingsOf({ still }).map((f) => f.assert), [1, 2, 10, 11, 12]);
  assert.deepEqual(findingsOf({}), []);
  assert.deepEqual(maximaOf({ still, motion }), {
    1: { glass: 1 }, 2: { atOnce: 2, inAWindow: 0 }, 4: { chips: 2, bars: 0, charts: 0, chosen: 0 }, 6: { layers: 1, elements: 1 }, 7: { moves: 2, curves: 2 },
    8: { animations: 0, sheens: 0 }, 10: { links: 2, chroma: 0.15 }, 11: { targets: 9, least: [30, 30] }, 12: { buttons: 1 }, 13: { glass: 1 }, 14: { endless: 1 }, 17: { pressed: 0 },
  });
  assert.deepEqual(maximaOf({})[6], { layers: 0, elements: 0 });
});
