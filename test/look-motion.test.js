// What the stylesheets' own text settles of three ASSERT lines of the design pack (docs/design/0.6/SP-06.md), with no
// browser. ASSERT 16, whole: "hover and press tints :: derived from the base with color-mix, no second accent", read
// in public/look.css. And the static halves of two that e2e/look/asserts.spec.js measures on every view: ASSERT 7 (the
// two springs are the only curves, in every stylesheet) and the cause of ASSERT 9 (a press shows at once, in the kit).
//
// A finding the team has decided to live with is on the known list, e2e/look/known.json, by file:
//   { "assert": 16, "file": "public/look.css", "element": "<the rule's selector>", "measured": "<what this test read>", "reason": "<a sentence>" }
// An entry lets through the one finding with its ASSERT, file, element and measured words, and no other. A finding the
// list does not name fails its test, which prints it as the entry it would be; so does an entry of ASSERT 7, 9 or 16
// with a file that names nothing found any more, so an entry leaves the list with its fault.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const under = (dir, ext) => readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }).filter((f) => f.endsWith(ext)).map((f) => dir + f).sort();
/** Every innermost block of a stylesheet: a rule, or one step of a @keyframes ({ sel, body }), comments taken out. */
const rules = (text) => [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@;]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
/** A page template's own CSS: its <style> blocks. */
const styleOf = (html) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
/** A text split at each `at` outside brackets, its pieces trimmed and the empty ones dropped. */
const split = (text, at) => { const out = []; let d = 0, cur = ''; for (const ch of text) { if (ch === '(') d++; if (ch === ')') d--; if (ch === at && d === 0) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map((s) => s.trim()).filter(Boolean); };
/** A value's items: split at the commas outside brackets. */
const items = (value) => split(value, ',');
const decls = (body) => split(body, ';').map((s) => ({ prop: s.slice(0, s.indexOf(':')).trim(), value: s.slice(s.indexOf(':') + 1).trim() }));

// Every stylesheet the site serves, and each page template's own <style>: [file, its CSS].
const SHEETS = under('public/', '.css');
const CSS = [...SHEETS.map((f) => [f, read(f)]), ...under('site/templates/', '.html').map((f) => [f, styleOf(read(f))]).filter(([, css]) => css)];

const KNOWN = JSON.parse(read('e2e/look/known.json')).known;
/** Holds an ASSERT's findings, each { assert, file, element, measured }, against the known list. */
function settle(n, found) {
  const listed = KNOWN.filter((k) => k.assert === n && k.file !== undefined);
  const same = (k, f) => k.file === f.file && k.element === f.element && k.measured === f.measured;
  const lines = (list) => list.map((x) => '  ' + JSON.stringify(x)).join('\n');
  const unnamed = found.filter((f) => !listed.some((k) => same(k, f)));
  assert.ok(!unnamed.length, `ASSERT ${n}: found, and not on the known list (e2e/look/known.json):\n${lines(unnamed)}`);
  const gone = listed.filter((k) => !found.some((f) => same(k, f)));
  assert.ok(!gone.length, `ASSERT ${n}: on the known list (e2e/look/known.json), and found no longer. Take the entry out:\n${lines(gone)}`);
}

test('every stylesheet is read: the site\'s eleven and the home page\'s own', () => {
  assert.ok(SHEETS.length >= 11 && SHEETS.includes('public/look.css') && SHEETS.includes('public/themes/high-contrast.css'), SHEETS.join(' '));
  assert.ok(CSS.some(([f]) => f === 'site/templates/home.html'), 'the home page\'s <style>');
  for (const [file, css] of CSS) assert.ok(rules(css).length > 0, `${file} has rules`);
});

// ---------------------------------------------------------------- ASSERT 7
// One spring family, the only curves (SP-06). The one exception the design pack makes:
const LISTED = [
  /^lk-sheen 5s linear 1\.2s infinite$/, // the Sun button's sheen: a constant sweep
  /^lk-turn \.8s linear infinite$/,       // step 44: a busy button's ring turns until the answer comes
  /^visibility 0s step-end var\(--spring-t\)$/, // step 44: a change of no length is a step, and has no curve
];
test('ASSERT 7: every transition and animation in every stylesheet is a spring', () => {
  const found = [];
  for (const [file, css] of CSS) {
    for (const r of rules(css)) {
      const step = /^(from|to|[\d.]+%)(\s*,\s*(from|to|[\d.]+%))*$/.test(r.sel);   // one step of a @keyframes
      for (const d of decls(r.body)) {
        // A step of a @keyframes carries no curve of its own.
        if (step && /timing-function$/.test(d.prop)) found.push({ assert: 7, file, element: `${r.sel} (a step of a @keyframes)`, measured: `${d.prop}: ${d.value}: a curve of its own` });
        if (step || !/^(transition|animation)(-timing-function)?$/.test(d.prop)) continue;
        // Step 44: the radio's wave bars, drawn while a set plays and stopped with it, swell with the kick and step.
        if (file === 'public/ui.css' && /^\.playing \.wavebars( i(:nth-child\(\d\))?)?$/.test(r.sel) && /^(transform \.12s linear|radioWave 1s steps\(\d+\) infinite|steps\(\d+\))$/.test(d.value)) continue;
        // Step 46: what is tied to the scroll stands where the page stands, and has no curve: on a scroll timeline, by name.
        if (/^(sunSets|pathFades|eveFills|stepRises) linear both$/.test(d.value) && /(^|;)\s*animation-timeline:(--[\w-]+|scroll\(root\))/.test(r.body)) continue;
        for (const item of items(d.value.replace(/\s*!important$/, ''))) {
          if (item === 'none' || LISTED.some((re) => re.test(item))) continue;
          if (!/var\(--spring(-fx)?\)/.test(item)) found.push({ assert: 7, file, element: r.sel, measured: `${d.prop}: ${item}: not a spring` });
        }
      }
    }
  }
  settle(7, found);
});

// ---------------------------------------------------------------- ASSERT 16
// Hover and pressed colours in the kit are color-mix() of the set's tokens, with no other colour written out.
// The kit's two files (step 45): look.css, and the portal's own parts.
const kitRules = () => ['public/look.css', 'public/admin/kit.css'].flatMap((file) => rules(read(file)).map((r) => [file, r]));
const PAINT = /^(color|background|background-color|box-shadow|border(-(top|right|bottom|left))?(-color)?|outline(-color)?|fill|stroke|text-decoration(-color)?)$/;
// The words a tint may hold besides a token: no colour is among them, so a mix with white or black is a finding.
const PLAIN = new Set(['color-mix', 'in', 'oklab', 'oklch', 'srgb', 'inset', 'none', 'solid', 'transparent', 'currentcolor']);
test('ASSERT 16: hover and pressed colours in the kit are tokens mixed with color-mix(), no other literal', () => {
  const found = [];
  let seen = 0;
  for (const [file, r] of kitRules()) {
    if (!/:hover|:active|\.lk-down/.test(r.sel)) continue;
    for (const d of decls(r.body)) {
      if (!PAINT.test(d.prop)) continue;
      seen++;
      const rest = d.value.replace(/var\(--[\w-]+\)/g, ' ');
      const words = (rest.match(/#[0-9a-fA-F]{3,8}\b|(?<![\w.#-])[a-zA-Z][\w-]*/g) || []).filter((w) => !PLAIN.has(w.toLowerCase()));
      if (words.length) found.push({ assert: 16, file, element: r.sel, measured: `${d.prop}: ${d.value}: the literal ${words.join(', ')}` });
      if (/:hover/.test(r.sel) && /^background(-color)?$/.test(d.prop) && !/^color-mix\(/.test(d.value)) found.push({ assert: 16, file, element: r.sel, measured: `${d.prop}: ${d.value}: not a color-mix()` });
    }
  }
  assert.ok(seen >= 6, `the kit's hover and pressed colours are read: ${seen}`);
  settle(16, found);
});

// ---------------------------------------------------------------- ASSERT 9, the cause
// The pressed state appears within 150 ms (SP-06). The browser check times it on the kit page; this holds why it is
// fast, so the verdict does not rest on a runner's speed: each kind whose answer is the press has a rule for lk-down (step 47: look.js puts it on at the press) that
// changes its shape, the change is not eased in (the transform's own duration is 0 while pressed, or the knob springs
// from the first frame), and nothing in the kit waits before a transition.
const PRESSES = [
  ['.lk-btn.lk-down', 'transform:scale(.965)'], // Clear glass; the Sun and the Ledge go down onto their lips
  ['.lk-sun:where(.lk-btn).lk-down', '--go:5px'], ['.lk-sun:where(.lk-btn).lk-down', 'transform:translateY(var(--go))'],
  ['.lk-ledge.lk-down', '--go:4px;transform:translateY(var(--go))'],
  ['.lk-switch.lk-down::after', 'scale(1.2)'],
  // Step 37: every other control presses as the ranks do, the knob where it stands on its track.
  ...['.lk-icon.lk-down', '.lk-seg>.lk-down', '.lk-tabs>.lk-down', '.lk-filters>.lk-down', '.lk-check.lk-down', '.lk-radio.lk-down',
    '.lk-slider.lk-down::-webkit-slider-thumb', '.lk-slider.lk-down::-moz-range-thumb'].map((sel) => [sel, 'transform:scale(.96)']),
  ['.lk-confirm-knob.lk-down', 'transform:translateX(calc(var(--lk-p,0) * var(--lk-travel,0px))) scale(.96)'],
];
test('ASSERT 9, the cause: each pressing kind has a rule for lk-down, at once, and no transition in the kit waits', () => {
  const file = 'public/look.css', found = [];
  const all = kitRules().map(([, r]) => r);
  const body = (sel) => all.filter((r) => r.sel.split(',').map((s) => s.trim()).includes(sel)).map((r) => r.body.trim()).join(';');
  const finding = (element, measured) => found.push({ assert: 9, file, element, measured });
  for (const [sel, press] of PRESSES) {
    if (!body(sel)) finding(sel, `no rule for it: nothing changes its shape while it is held (the press is ${press})`);
    else if (!body(sel).includes(press)) finding(sel, `{ ${body(sel)} }: not the press (${press})`);
  }
  // Each one's transition lists the transform first, and lk-down sets that item's duration to 0. (The knob's own
  // transition is not there while it is held: SCLOOK says it moves.)
  for (const sel of ['.lk-btn', '.lk-icon', '.lk-seg>*', '.lk-tabs>*', '.lk-filters>*', '.lk-check', '.lk-radio', '.lk-slider::-webkit-slider-thumb', '.lk-slider::-moz-range-thumb']) {
    const held = /^\.lk-slider::/.test(sel) ? sel.replace('.lk-slider', '.lk-slider.lk-down') : sel.replace(/\*?$/, '.lk-down');
    if (!/transition:transform var\(--spring-t\) var\(--spring\)(,|;|$)/.test(body(sel))) finding(sel, 'the transform is not its first transition');
    if (!/transition-duration:0ms(,|;|$)/.test(body(held))) finding(held, 'the transform is eased in: its duration is not 0 while pressed');
  }
  const TIME = /var\(--spring(-fx)?-t\)|(?<![\w.-])[\d.]+m?s\b/g;
  for (const r of all) {
    for (const d of decls(r.body)) {
      if (d.prop === 'transition-delay') finding(r.sel, `transition-delay: ${d.value}: it waits`);
      if (d.prop === 'transition') for (const item of items(d.value)) if ((item.match(TIME) || []).length > 1) finding(r.sel, `transition: ${item}: it waits`);
    }
  }
  settle(9, found);
});

// ---------------------------------------------------------------- ASSERT 20 (step 52)
// "Never two at once", "none with motion off" (docs/design/0.8/motion.md, "A change of place"). The journeys see it happen
// (e2e/journeys/portal-places.spec.js); this holds why it can only happen one way: one function starts a page change, it
// ends the one under way first, and draws none where nothing may move.
test('ASSERT 20: page changes start in one place, which ends the last one first and starts none with motion off', () => {
  const scripts = [...under('public/', '.js').filter((f) => !f.includes('/vendor/')).map((f) => [f, read(f)]), ...under('site/templates/', '.html').map((f) => [f, read(f)])];
  const starts = scripts.flatMap(([f, text]) => Array(text.split('document.startViewTransition(').length - 1).fill(f));
  assert.deepEqual(starts, ['public/look.js'], 'the one call');
  const change = /function change\(kind, update\) \{([\s\S]*?)\n  \}/.exec(read('public/look.js'))[1];
  const at = (what) => { const i = change.indexOf(what); assert.ok(i >= 0, `change() has ${what}`); return i; };
  assert.ok(at('settle();') < at('still()'), 'the one under way ends before anything else');
  assert.match(change, /if \([^\n]*still\(\)[^\n]*\) \{ update\(\); return; \}/, 'motion off or reduced: the page changes, and nothing is drawn');
  assert.ok(at('still()') < at('document.startViewTransition(update)'), 'and it asks before it starts one');
  // A stylesheet may not start one between two pages, and none is longer than the design's 460 ms.
  let seen = 0;
  for (const [file, css] of CSS) {
    assert.ok(!css.replace(/\/\*[\s\S]*?\*\//g, '').includes('@view-transition'), `${file} starts none by itself`);
    for (const r of rules(css).filter((r) => r.sel.includes('::view-transition'))) {
      for (const d of decls(r.body).filter((d) => d.prop === 'animation' && d.value !== 'none')) {
        const [ms] = [/([\d.]+)(m?s)\b/.exec(d.value)].map((m) => Number(m[1]) * (m[2] === 's' ? 1000 : 1));
        seen++;
        assert.ok(ms <= 460, `${file}: ${r.sel}: ${ms} ms`);
      }
    }
  }
  assert.equal(seen, 4, 'the four that move: on, back, and a part out and in');
});
