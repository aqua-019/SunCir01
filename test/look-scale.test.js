// One scale each (step 44): how many different text sizes, corner radii, shadows and spacings the stylesheets write,
// counted per stylesheet and all together. A count may fall; it fails when it grows past what it was when step 44
// ended. A new value is a token of public/look.css with a reason in docs/look.md ("The scales"), and its number here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const FILES = ['public/look.css', 'public/admin/kit.css', 'public/ui.css', 'public/sections.css', 'public/admin/admin.css', 'public/admin/editor.css', 'public/admin/payments.css', 'public/gallery/gallery.css', 'public/pay/pay.css', 'site/templates/home.html'];
const css = (f) => { const t = read(f); return (f.endsWith('.html') ? [...t.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n') : t).replace(/\/\*[\s\S]*?\*\//g, ''); };

/** Splits at a separator outside brackets. */
function split(text, sep) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (!depth && sep.test(ch)) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur.trim()] : out;
}

const TOKENS = Object.fromEntries([...css('public/look.css').matchAll(/(--(?:fs|r|s|depth|glass-depth|hair|ring|edge|lift)[\w-]*):([^;}]+)/g)].map((m) => [m[1], m[2].trim()]));
/** A value as it is drawn: a token by what it stands for, and rem in px at the browser's own 16. */
const value = (v) => { const t = /^var\((--[\w-]+)\)$/.exec(v), w = t && TOKENS[t[1]] ? TOKENS[t[1]] : v, r = /^(-?[\d.]+)rem$/.exec(w); return r ? `${+(r[1] * 16).toFixed(2)}px` : w; };
/** A shadow's layer without its colour: a token's name, or the lengths that give it its shape. */
const shape = (layer) => split(layer, /\s/).filter((x) => /^(inset|-?[\d.]+(px)?|calc\(.*\))$/.test(x) || (/^var\((--[\w-]+)\)$/.test(x) && TOKENS[x.slice(4, -1)])).join(' ');

function countIn(file) {
  const sets = { sizes: new Set(), fluid: new Set(), radii: new Set(), shadows: new Set(), spacings: new Set() };
  const size = (v) => { if (/^(clamp|calc|max|min)\(/.test(v)) sets.fluid.add(v); else if (/px$/.test(v)) sets.sizes.add(v); };
  for (const [, , body] of css(file).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    for (const d of split(body, /;/)) {
      const at = d.indexOf(':');
      if (at < 0) continue;
      const prop = d.slice(0, at).trim(), v = d.slice(at + 1).trim().replace(/\s*!important$/, '');
      if (prop === 'font-size') size(value(v));
      if (prop === 'font') { const s = split(v, /\s/).map((x) => value(split(x, /\//)[0])).find((x) => /^(clamp|calc|[\d.]+px)/.test(x)); if (s) size(s); }
      if (/^border(-\w+)*-radius$/.test(prop)) for (const x of split(v, /[\s/]/)) if (!/^(0|inherit)$/.test(x)) sets.radii.add(value(x));
      if (prop === 'box-shadow' && v !== 'none') for (const l of split(v, /,/)) sets.shadows.add(shape(l));
      if (/^(margin|padding)(-\w+)*$|^(row-|column-)?gap$/.test(prop)) for (const x of split(v, /\s/)) { const p = value(x).replace(/^-/, ''); if (/px$/.test(p)) sets.spacings.add(p); }
    }
  }
  return sets;
}

// What each stylesheet writes, at most: [text sizes in px, fluid sizes, radii, shadow shapes, spacings].
const MOST = {
  'public/look.css': [10, 2, 10, 17, 23], // step 45: the Sun's and the Ledge's shadows are tokens of their own, so a hover adds light to them; and --soft, the edge of the quiet patch under words
  'public/admin/kit.css': [9, 0, 8, 14, 17], // step 45: the portal's part of the kit, out of look.css; step 48: the time on Today's sky, in --fs-title
  'public/ui.css': [13, 2, 7, 10, 24],
  'public/sections.css': [5, 3, 3, 3, 11],
  'public/admin/admin.css': [13, 2, 8, 9, 28],
  'public/admin/editor.css': [9, 0, 8, 7, 17],
  'public/admin/payments.css': [5, 0, 1, 0, 6], // step 49: Payments, a file of its own; every one is a step of the kit's
  'public/gallery/gallery.css': [3, 2, 4, 2, 13],
  'public/pay/pay.css': [5, 1, 4, 0, 13],
  'site/templates/home.html': [11, 5, 4, 0, 22],
  all: [17, 14, 11, 25, 44],
};
const KINDS = ['sizes', 'fluid', 'radii', 'shadows', 'spacings'];

test('one scale each: no stylesheet writes more sizes, radii, shadows or spacings than it did when step 44 ended', () => {
  const all = Object.fromEntries(KINDS.map((k) => [k, new Set()]));
  const over = [];
  const holds = (name, sets) => KINDS.forEach((k, i) => { if (sets[k].size > (MOST[name] || [])[i]) over.push(`${name}: ${sets[k].size} ${k}, ${MOST[name][i]} at most: ${[...sets[k]].sort((a, b) => parseFloat(a) - parseFloat(b)).join(', ')}`); });
  for (const file of FILES) { const sets = countIn(file); holds(file, sets); for (const k of KINDS) for (const v of sets[k]) all[k].add(v); }
  holds('all', all);
  assert.deepEqual(over, []);
});

test('the scale: the kit\'s tokens are twelve text sizes and two fluid ones, ten radii, ten shadows and ten steps of 4 px', () => {
  const named = (re) => new Set(Object.keys(TOKENS).filter((k) => re.test(k)).map((k) => value(`var(${k})`)));
  assert.deepEqual([...named(/^--fs-/)].filter((v) => /px$/.test(v)).map(parseFloat).sort((a, b) => a - b), [11, 12, 13, 14, 15, 18, 20, 23, 27, 30, 33, 40]);
  assert.equal([...named(/^--fs-/)].filter((v) => /^clamp/.test(v)).length, 2);
  assert.deepEqual([...named(/^--r-/)].map(parseFloat).sort((a, b) => a - b), [3, 7, 10, 12, 15, 18, 20, 22, 24, 999]);
  assert.deepEqual(Object.keys(TOKENS).filter((k) => /^--(depth|glass-depth|hair|ring|edge|lift)/.test(k)).sort(), ['--depth-ledge', '--depth-panel', '--depth-raised', '--depth-sun', '--depth-well', '--edge', '--glass-depth', '--hair', '--lift', '--ring']);
  for (const k of Object.keys(TOKENS).filter((x) => /^--s-\d+$/.test(x))) assert.equal(TOKENS[k], `${4 * Number(k.slice(4))}px`, k);
});

test('the spacing tokens are ten', () => { assert.equal(Object.keys(TOKENS).filter((k) => /^--s-\d+$/.test(k)).length, 10); });
