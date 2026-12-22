// The parts of three ASSERT lines of the design pack (docs/design/0.6/SP-06.md) that the stylesheets' own text
// settles, with no browser: ASSERT 7 (the springs are the only curves), ASSERT 16 (hover and pressed tints are
// color-mix() of the base tokens) and the cause of ASSERT 9 (a press shows at once).
//
// NOT IN THE REPOSITORY YET: each fails on today's files and lands with its fix. Dropped into test/ as it stands
// (test/look-motion.test.js), `npm test` runs it. What each finds today:
//   ASSERT 7:  the busy ring, `animation:lk-turn .8s linear infinite` (public/look.css), and whatever else is not a spring;
//   ASSERT 16: `.lk-sun:hover{background-color:color-mix(in oklab,var(--coral) 88%,white)}`: the literal `white`;
//   ASSERT 9:  `.lk-icon:active has no pressed look`.
// The browser's side of the three is e2e/look/asserts.spec.js (ASSERT 7 and 9 as the page computes them).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
/** Every innermost block of a stylesheet: a rule, or one step of a @keyframes ({ sel, body }), comments taken out. */
const rules = (text) => [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@;]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
/** A page template's own CSS: its <style> blocks. */
const styleOf = (html) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
/** A value split at the commas outside brackets. */
const items = (v) => { const out = []; let d = 0, cur = ''; for (const ch of v) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
const decls = (body) => { const out = []; let d = 0, cur = ''; for (const ch of body) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ';' && d === 0) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean).map((s) => ({ prop: s.slice(0, s.indexOf(':')).trim(), value: s.slice(s.indexOf(':') + 1).trim() })); };

const SHEETS = ['public/look.css', 'public/ui.css', 'public/sections.css', 'public/gallery/gallery.css', 'public/pay/pay.css', 'public/admin/admin.css', 'public/admin/editor.css',
  'public/themes/graphite.css', 'public/themes/sunrise.css', 'public/themes/high-contrast.css'];
const PAGES = ['site/templates/home.html', 'site/templates/gallery.html', 'site/templates/pay.html', 'site/templates/admin.html'];
const CSS = [...SHEETS.map((f) => [f, read(f)]), ...PAGES.map((f) => [f, styleOf(read(f))])];

// ASSERT 7 (SP-06: one spring family, the only curves). The exceptions, each a decision written down:
const LISTED = [
  /^lk-sheen 5s linear 1\.2s infinite$/, // the Sun button's sheen: a constant sweep (the prompt's one exception)
  // The busy ring (lk-turn .8s linear infinite) is not listed: a constant turn is a finding until it is decided.
];
test('ASSERT 7: every transition and animation in every stylesheet is a spring', () => {
  const found = [];
  for (const [file, css] of CSS) {
    for (const r of rules(css)) {
      for (const d of decls(r.body)) {
        if (!/^(transition|animation)(-timing-function)?$/.test(d.prop)) continue;
        for (const item of items(d.value.replace(/\s*!important$/, ''))) {
          if (item === 'none' || LISTED.some((re) => re.test(item))) continue;
          if (!/var\(--spring(-fx)?\)/.test(item)) found.push(`${file}: ${r.sel.slice(0, 70)} { ${d.prop}: ${item} }`);
        }
      }
      // A step of a @keyframes carries no curve of its own.
      if (/^(from|to|[\d.]+%)(\s*,\s*(from|to|[\d.]+%))*$/.test(r.sel)) assert.doesNotMatch(r.body, /timing-function/, `${file}: a keyframe step with its own curve`);
    }
  }
  assert.deepEqual(found, []);
});

// ASSERT 16 (SP-06: hover and press tints derived from the base with color-mix, no second accent).
const PAINT = /^(color|background|background-color|box-shadow|border(-(top|right|bottom|left))?(-color)?|outline(-color)?|fill|stroke|text-decoration(-color)?)$/;
// The words a tint may hold besides a token: no colour is among them, so a mix with white or black is a finding.
const PLAIN = new Set(['color-mix', 'in', 'oklab', 'oklch', 'srgb', 'inset', 'none', 'solid', 'transparent', 'currentcolor']);
test('ASSERT 16: hover and pressed colours in look.css are tokens mixed with color-mix(), no other literal', () => {
  const found = [];
  let seen = 0;
  for (const r of rules(read('public/look.css'))) {
    if (!/:hover|:active/.test(r.sel)) continue;
    for (const d of decls(r.body)) {
      if (!PAINT.test(d.prop)) continue;
      seen++;
      const rest = d.value.replace(/var\(--[\w-]+\)/g, ' ');
      const words = (rest.match(/#[0-9a-fA-F]{3,8}\b|(?<![\w.#-])[a-zA-Z][\w-]*/g) || []).filter((w) => !PLAIN.has(w.toLowerCase()));
      if (words.length) found.push(`${r.sel} { ${d.prop}: ${d.value} } has ${words.join(', ')}`);
      if (/:hover/.test(r.sel) && /^background(-color)?$/.test(d.prop) && !/^color-mix\(/.test(d.value)) found.push(`${r.sel} { ${d.prop}: ${d.value} } is not a color-mix()`);
    }
  }
  assert.ok(seen >= 6, 'the hover and pressed colours are there');
  assert.deepEqual(found, []);
});

// ASSERT 9, the cause (SP-06: the pressed state appears within 150 ms). The browser test times it on the kit page; this
// holds why it is fast, so the verdict does not rest on a runner's speed: each kind whose answer is the press has an
// :active rule that changes its shape, the change is not eased in (the transform's own duration is 0 while pressed, or
// the knob springs from the first frame), and nothing in the kit waits before a transition.
const PRESSES = [
  ['.lk-btn:active', /transform:scale\(\.96\)/], // Sun, Clear glass and the Start-line cut
  ['.lk-ink:active', /transform:translateY\(3px\)/], ['.lk-ledge:active', /transform:translateY\(3px\)/],
  ['.lk-switch:active::after', /transform:scale\(1\.55\)/],
  ['.lk-icon:active', /transform:scale\(\.96\)/], // an icon button is a button: it presses as the ranks do
];
test('ASSERT 9, the cause: each pressing kind has an :active rule, at once, and no transition in the kit waits', () => {
  const all = rules(read('public/look.css'));
  const body = (sel) => all.filter((r) => r.sel.split(',').map((s) => s.trim()).includes(sel)).map((r) => r.body).join(';');
  const found = [];
  for (const [sel, look] of PRESSES) if (!look.test(body(sel))) found.push(`${sel} has no pressed look`);
  // .lk-btn's transition lists the transform first (look.css:115), and :active sets that item's duration to 0.
  if (!/transition:transform var\(--spring-t\) var\(--spring\),/.test(body('.lk-btn'))) found.push('.lk-btn: the transform is no longer the first transition');
  if (!/transition-duration:0ms,/.test(body('.lk-btn:active'))) found.push('.lk-btn:active: the transform is eased in');
  const TIME = /var\(--spring(-fx)?-t\)|(?<![\w.-])[\d.]+m?s\b/g;
  for (const r of all) {
    for (const d of decls(r.body)) {
      if (d.prop === 'transition-delay') found.push(`${r.sel.slice(0, 60)} { transition-delay: ${d.value} }`);
      if (d.prop === 'transition') for (const item of items(d.value)) if ((item.match(TIME) || []).length > 1) found.push(`${r.sel.slice(0, 60)} { transition: ${item} } waits`);
    }
  }
  assert.deepEqual(found, []);
});
