// Reduced transparency (docs/design/0.6/tokens.md, "No support, or reduced transparency"): where a person asks their
// device for less transparency, glass keeps its shape, its tint goes to 92% (--glass-solid) and its blur goes, and a
// browser with no backdrop-filter gets the same tint. Playwright's emulateMedia has no setting for
// prefers-reduced-transparency, so this file holds the answers in the stylesheets themselves: every rule that blurs
// what is behind it is answered, after it and selector for selector, so that the answer wins (step 36). One journey
// shows it in Chromium, through the DevTools protocol (e2e/journeys/look.spec.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

// Each stylesheet with glass of its own, and the selectors its answer names. An answer may name more: a selector
// taken out of one fails here. A template is read for its <style> block.
const ANSWERS = {
  'public/look.css': ['.lk-clear', '.lk-search', '.lk-word', '.lk-seg', '.lk-caption', '.lk-dock', '.lk-tabbar', '.lk-toast',
    '.lk-alert', '.lk-sheet', '.lk-confirm', '.lk-icon'],
  'public/ui.css': ['dialog.sc-dlg'],
  'public/admin/admin.css': ['.help-q', '.h-acts>.btn.alt', '.h-acts>.btn.alt.sm', '.status', '.pt-toast', '.adm-dlg-h', '.door-toast'],
  'public/admin/editor.css': ['.ed-bar', '.ed-hp-top'],
  'public/gallery/gallery.css': ['.gal .ph-c'],
  'site/templates/home.html': ['.board', '.sc-menu::backdrop'],
};
// A curtain is not glass: it is a scrim with a blur. Its answer is 92% of the set's well, and no blur.
const CURTAIN = /::backdrop$/;
const CURTAIN_TINT = /(^|;)background:color-mix\(inoklab,var\(--well\)92%,transparent\)(;|$)/;
const GLASS_TINT = /(^|;)background-color:var\(--glass-solid\)(;|$)/;

const REDUCED = /@media\s*\(\s*prefers-reduced-transparency\s*:\s*reduce\s*\)\s*\{/g;
const NO_BLUR = /@supports\s+not\s*\(\s*\(\s*backdrop-filter\s*:\s*blur\(1px\)\s*\)\s*or\s*\(\s*-webkit-backdrop-filter\s*:\s*blur\(1px\)\s*\)\s*\)\s*\{/g;
const BLURS = /(^|;)backdrop-filter:(?!none)/;

// A stylesheet's rules with its comments out; a template's are what its <style> blocks hold.
function css(file) {
  const text = read(file);
  const own = file.endsWith('.html') ? [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n') : text;
  return own.replace(/\/\*[\s\S]*?\*\//g, '');
}
const squeeze = (s) => s.replace(/\s+/g, ' ').trim();

// The rules of a piece of CSS, innermost blocks only: [{ selectors, body, at }], the body with no spaces, `at` where
// the rule begins in the text. Whatever ends in ";" before a selector (an @import) is not part of it.
function rules(text) {
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(';').pop().split(',').map(squeeze),
    body: m[2].replace(/\s+/g, ''),
    at: m.index,
  }));
}

// Each block that `opener` opens: where it begins, and what is inside it up to the brace that closes it.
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
    return { at: m.index, text: text.slice(start, end - 1) };
  });
}
const answers = (file, opener) => blocks(css(file), opener).flatMap((b) => rules(b.text));
const named = (file, opener) => new Set(answers(file, opener).flatMap((r) => r.selectors));

// Every selector of a rule that blurs what is behind it.
function blurred(file) {
  return new Set(rules(css(file)).filter((r) => BLURS.test(r.body)).flatMap((r) => r.selectors));
}

// Every stylesheet the site serves, the packages under vendor/ apart, and the page templates.
function sheets() {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(new URL(dir, ROOT), { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name !== 'vendor') walk(`${dir}${entry.name}/`);
      } else if (/\.(css|html)$/.test(entry.name)) found.push(dir + entry.name);
    }
  };
  walk('public/');
  walk('site/templates/');
  return found.sort();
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
      const curtain = rule.selectors.every((s) => CURTAIN.test(s));
      assert.match(rule.body, curtain ? CURTAIN_TINT : GLASS_TINT, `${where} keeps its tint`);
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

test('no backdrop-filter: every stylesheet with glass answers it too, for the same selectors, with the 92% tint', () => {
  for (const file of Object.keys(ANSWERS)) {
    const solid = answers(file, NO_BLUR);
    assert.ok(solid.length > 0, `${file} has no answer for a browser with no backdrop-filter`);
    assert.deepEqual([...named(file, NO_BLUR)].sort(), [...named(file, REDUCED)].sort(), `${file}: the two answers name different selectors`);
    for (const rule of solid) {
      const curtain = rule.selectors.every((s) => CURTAIN.test(s));
      assert.match(rule.body, curtain ? CURTAIN_TINT : GLASS_TINT, `${file}: ${rule.selectors.join(',')} keeps its tint`);
    }
  }
});

// The check that the six rules step 36 found would have failed: an answer that comes before the rule it answers, or
// names a less exact selector, loses to it, and an answer that is not there at all cannot win.
test('every rule that blurs is answered after it, selector for selector, in every stylesheet and template', () => {
  const withGlass = [];
  for (const file of sheets()) {
    const text = css(file);
    const blurring = rules(text).filter((r) => BLURS.test(r.body));
    if (blurring.length === 0) continue;
    withGlass.push(file);
    for (const [what, opener] of [['reduced transparency', REDUCED], ['no backdrop-filter', NO_BLUR]]) {
      const later = blocks(text, opener).map((b) => ({ at: b.at, selectors: new Set(rules(b.text).flatMap((r) => r.selectors)) }));
      for (const rule of blurring) {
        for (const selector of rule.selectors) {
          assert.ok(later.some((b) => b.at > rule.at && b.selectors.has(selector)),
            `${file}: ${selector} blurs, and no answer for ${what} names it after it`);
        }
      }
    }
  }
  assert.deepEqual(withGlass, Object.keys(ANSWERS).sort(), 'the stylesheets with glass of their own are the ones listed at the top of this file');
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
