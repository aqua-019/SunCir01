// Reduced transparency (docs/design/0.6/tokens.md, "No support, or reduced transparency"): where a person asks their
// device for less transparency, glass keeps its shape, its tint goes to 92% (--glass-solid) and its blur goes. No
// browser test shows it, because Playwright's emulateMedia has no setting for prefers-reduced-transparency: this file
// holds the answer in each stylesheet that has one, and the answer for a browser with no backdrop-filter beside it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// Each stylesheet with glass of its own, and the selectors its answer names. An answer may name more: a selector
// taken out of one fails here.
const ANSWERS = {
  'public/look.css': ['.lk-clear', '.lk-search', '.lk-word', '.lk-seg', '.lk-caption', '.lk-dock', '.lk-tabbar', '.lk-toast',
    '.lk-alert', '.lk-sheet', '.lk-confirm', '.lk-icon'],
  'public/ui.css': ['dialog.sc-dlg'],
  'public/admin/admin.css': ['.help-q', '.h-acts>.btn.alt', '.status', '.pt-toast', '.adm-dlg-h', '.door-toast'],
  'public/admin/editor.css': ['.ed-bar'],
  'public/gallery/gallery.css': ['.gal .ph-c'],
};
const REDUCED = /@media\s*\(\s*prefers-reduced-transparency\s*:\s*reduce\s*\)\s*\{/g;
const NO_BLUR = /@supports\s+not\s*\(\s*\(\s*backdrop-filter\s*:\s*blur\(1px\)\s*\)\s*or\s*\(\s*-webkit-backdrop-filter\s*:\s*blur\(1px\)\s*\)\s*\)\s*\{/g;

const css = (file) => read(file).replace(/\/\*[\s\S]*?\*\//g, '');
const squeeze = (s) => s.replace(/\s+/g, ' ').trim();

// The rules of a piece of CSS, innermost blocks only: [{ selectors, body }], the body with no spaces.
function rules(text) {
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map(squeeze),
    body: m[2].replace(/\s+/g, ''),
  }));
}

// What is inside each block that `opener` opens, up to the brace that closes it.
function blocks(text, opener) {
  return [...text.matchAll(opener)].map((m) => {
    const start = m.index + m[0].length;
    let depth = 1;
    let end = start;
    while (depth > 0 && end < text.length) {
      if (text[end] === '{') depth += 1;
      if (text[end] === '}') depth -= 1;
      end += 1;
    }
    return text.slice(start, end - 1);
  });
}
const answers = (file, opener) => blocks(css(file), opener).flatMap(rules);
const named = (file, opener) => new Set(answers(file, opener).flatMap((r) => r.selectors));

// Every selector of a rule that blurs what is behind it.
function blurred(file) {
  return new Set(rules(css(file)).filter((r) => /(^|;)backdrop-filter:(?!none)/.test(r.body)).flatMap((r) => r.selectors));
}

test('reduced transparency: each stylesheet with glass of its own answers it, for every selector listed here', () => {
  for (const [file, selectors] of Object.entries(ANSWERS)) {
    const has = named(file, REDUCED);
    assert.ok(has.size > 0, `${file} has no answer for reduced transparency`);
    for (const selector of selectors) assert.ok(has.has(selector), `${file}: ${selector} is not answered under reduced transparency`);
  }
});

test('reduced transparency: an answer puts the 92% tint in and takes the blur off, in both spellings', () => {
  for (const file of Object.keys(ANSWERS)) {
    for (const rule of answers(file, REDUCED)) {
      const where = `${file}: ${rule.selectors.join(',')}`;
      assert.match(rule.body, /(^|;)background-color:var\(--glass-solid\)(;|$)/, `${where} keeps its tint`);
      assert.match(rule.body, /(^|;)-webkit-backdrop-filter:none(;|$)/, `${where} keeps Safari's blur`);
      assert.match(rule.body, /(^|;)backdrop-filter:none(;|$)/, `${where} keeps its blur`);
    }
  }
});

test('reduced transparency: an answer names only what blurs in its own stylesheet', () => {
  for (const file of Object.keys(ANSWERS)) {
    const glass = blurred(file);
    for (const selector of named(file, REDUCED)) assert.ok(glass.has(selector), `${file}: ${selector} is answered and does not blur`);
  }
});

test('no backdrop-filter: where a stylesheet answers it, it names the same selectors and gives them the 92% tint', () => {
  let stylesheets = 0;
  for (const file of Object.keys(ANSWERS)) {
    const solid = answers(file, NO_BLUR);
    if (solid.length === 0) continue;
    stylesheets += 1;
    assert.deepEqual([...named(file, NO_BLUR)].sort(), [...named(file, REDUCED)].sort(), `${file}: the two answers name different selectors`);
    for (const rule of solid) {
      assert.match(rule.body, /(^|;)background-color:var\(--glass-solid\)(;|$)/, `${file}: ${rule.selectors.join(',')} keeps its tint`);
    }
  }
  assert.ok(stylesheets >= 4, 'the kit, the windows, the portal and Editor Mode answer a browser with no backdrop-filter');
});

test('the 92% tint is the set\'s own glass at .92, and solid in High contrast', () => {
  // Dusk is each page's own :root; Graphite and Sunrise are a file each.
  for (const file of ['site/templates/home.html', 'public/gallery/gallery.css', 'public/pay/pay.css', 'public/admin/admin.css',
    'public/themes/graphite.css', 'public/themes/sunrise.css']) {
    const text = read(file);
    const glass = /--glass:rgba\((\d+),(\d+),(\d+),\.\d+\)/.exec(text);
    const solid = /--glass-solid:rgba\((\d+),(\d+),(\d+),(\.\d+)\)/.exec(text);
    assert.ok(glass && solid, `${file} sets --glass and --glass-solid`);
    assert.deepEqual(solid.slice(1, 4), glass.slice(1, 4), `${file}: --glass-solid is --glass's colour`);
    assert.equal(solid[4], '.92', `${file}: --glass-solid is at 92%`);
  }
  assert.match(read('public/themes/high-contrast.css'), /--glass-solid:oklch\([^)/]*\)/, 'High contrast: --glass-solid has no alpha');
});
