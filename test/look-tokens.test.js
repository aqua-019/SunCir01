// ASSERT 3 of the design pack (docs/design/0.6/SP-06.md): "token sheet :: every colour token given as oklch(L C H) with
// a role name = all". The stylesheets meet it beside each value: after each colour token's value comes one comment,
// "/* role · twin */". The role is the token's, the same in every set (ROLES below: the Role column of
// docs/design/0.6/tokens.md, and for a token that table does not list the plain name of what it colours). The twin is
// the same colour written the other way: the hex of an oklch(), or the oklch() of a colour written another way. Three
// kinds are written another way, each for a reason: the particle water's seven are hex (all public/shore.js reads), the
// translucent ones are rgba() (as tokens.md's glass and pattern tables give them), and a set with no edge, no shadow or
// no pattern says transparent. So every colour token is given as an oklch(), in its value or beside it, with its role.
// A token that is not a colour carries no such comment.
//
// A set's tokens are written seven times: Dusk in the :root block of site/templates/home.html, public/gallery/gallery.css,
// public/pay/pay.css and public/admin/admin.css (there :where(:root)), and Graphite, Sunrise and High contrast in
// public/themes/<id>.css. public/look.css's :root blocks hold what every set shares, and none of that is a colour.
//
// The comment stands after the value's last token, so it is no part of the value (CSS Syntax): a page's
// getPropertyValue() answers the colour alone, as public/ui.js, public/shore.js and public/admin/charts.js read it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
/** A file's CSS: a page template's is its <style>. */
const cssOf = (file) => (file.endsWith('.html') ? /<style>([\s\S]*?)<\/style>/.exec(read(file))[1] : read(file));

// A colour as [r, g, b, alpha], each 0 to 1 (sRGB, as CSS converts an oklch() to it).
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map(gam).map((c) => Math.min(1, Math.max(0, c)));
}
function parseColor(text) {
  const t = text.trim();
  let m = /^#([0-9a-f]{6})$/i.exec(t);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).concat(1);
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(t);
  if (m) return [m[1] / 255, m[2] / 255, m[3] / 255, m[4] === undefined ? 1 : Number(m[4])];
  m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)\s*)?\)$/.exec(t);
  if (m) {
    const [L, C, H] = m.slice(1, 4).map(Number);
    const h = (H * Math.PI) / 180;
    return fromOklab([L, C * Math.cos(h), C * Math.sin(h)]).concat(m[4] === undefined ? 1 : Number(m[4]));
  }
  if (t === 'transparent') return [0, 0, 0, 0];
  return null;
}
const hexOf = (rgb) => '#' + rgb.slice(0, 3).map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('').toUpperCase();

// Each colour token's role, the same in every set. The first 24 are the Role column of tokens.md's "Colour roles" (a
// test below holds them to it); the others, which that table does not list, are named for what they colour: the sky
// and the water by their place.
const ROLES = {
  '--bg': 'ground', '--bg-alt': 'ground, alternate sections', '--surface': 'surface', '--surface-2': 'raised', '--well': 'well', '--field': 'field',
  '--line': 'line', '--neutral': 'neutral', '--line-strong': 'neutral',
  '--ink': 'ink', '--ink-2': 'ink 2', '--ink-3': 'ink 3',
  '--coral': 'sun', '--on-coral': 'on sun', '--coral-text': 'sun as text', '--gold': 'gold', '--on-gold': 'text on gold', '--hl': 'highlight text',
  '--num': 'big numbers', '--tide': 'tide', '--mauve': 'dusk', '--ok': 'success', '--err': 'error', '--focus': 'focus ring',
  '--paper': 'paper', '--on-paper': 'on paper',
  '--glass': 'glass tint', '--glass-p': 'glass tint, portal', '--glass-solid': 'glass tint, solid', '--glass-rim': 'glass rim', '--glass-edge': 'glass edge',
  '--shadow': 'shadow',
  '--eve-0': 'evening, afterglow', '--eve-1': 'evening, after it', '--eve-2': 'evening, dusk going', '--eve-3': 'evening, night', '--eve-4': 'evening, the deepest',
  '--eve-5': 'evening, before dawn', '--eve-6': 'evening, first light',
  '--sky-1': 'sky 1', '--sky-2': 'sky 2', '--sky-3': 'sky 3', '--sky-4': 'sky 4', '--sky-5': 'sky 5',
  '--water-1': 'water, near', '--water-2': 'water, far', '--sun-1': 'sun disc',
  '--water-deep': 'particle water, deep', '--water-sea': 'particle water, sea', '--water-coral': 'particle water, coral', '--water-gold': 'particle water, gold',
  '--water-foam': 'particle water, foam', '--water-sand': 'particle water, sand', '--water-wet': 'particle water, wet',
};
// Step 45: a colour that has a surface has two neighbours, the lit side and the shaded side (docs/design/0.8/depth.md).
const SIDED = ['--bg', '--bg-alt', '--surface', '--surface-2', '--well', '--coral', '--gold', '--ok', '--tide', '--mauve', '--num'];
for (const name of SIDED) Object.assign(ROLES, { [`${name}-lit`]: `${ROLES[name]}, lit side`, [`${name}-shade`]: `${ROLES[name]}, shaded side` });
// Written another way than oklch(), and why. Each gives its oklch() beside it.
const WATER = ['--water-deep', '--water-sea', '--water-coral', '--water-gold', '--water-foam', '--water-sand', '--water-wet'];   // hex, always: shore.js reads a hex and nothing else
const TRANSLUCENT = ['--glass', '--glass-p', '--glass-solid', '--glass-rim', '--shadow'];   // rgba(), as tokens.md gives them
const MAY_BE_NOTHING = ['--glass-edge', '--shadow'];   // transparent: a set with no edge or no shadow

// Where a set's tokens are written: [file, the block's selector].
const SETS = [['site/templates/home.html', ':root'], ['public/gallery/gallery.css', ':root'], ['public/pay/pay.css', ':root'], ['public/admin/admin.css', ':where(:root)'],
  ['public/themes/graphite.css', ':root'], ['public/themes/sunrise.css', ':root'], ['public/themes/high-contrast.css', ':root']];

/** The text between the braces of each block with this selector, its comments kept. */
function rawBlocks(css, selector) {
  const masked = css.replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));   // the same length: a brace in a comment is not one
  return [...masked.matchAll(new RegExp(`(?:^|[}\\s])${selector.replace(/[()]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => {
    const from = m.index + m[0].indexOf('{') + 1;
    return css.slice(from, from + m[1].length);
  });
}
/** A file's one block of a set's tokens. */
function setBlock(file, selector) {
  const blocks = rawBlocks(cssOf(file), selector);
  assert.equal(blocks.length, 1, `${file}: one ${selector} block`);
  return blocks[0];
}
/** A block's declarations, each with the comment after its value: [[name, value, comment or null], ...]. A comment
 *  before a name (a group's title) is passed over; one anywhere else, or a second after a value, stops the reading.
 *  The last declaration may end the block without its semicolon. */
function annotated(body, file) {
  const inside = '(?:(?!\\*\\/)[\\s\\S])*';   // a comment's own text: it ends at the first */
  const one = new RegExp(`\\s*(?:\\/\\*${inside}\\*\\/\\s*)*([\\w-]+):((?:[^;/]|\\/(?!\\*))*)(?:\\/\\*(${inside})\\*\\/)?\\s*(?:;|$)`, 'y');
  const out = [];
  let at = 0;
  for (let m; (m = one.exec(body)); at = one.lastIndex) out.push([m[1], m[2].trim(), m[3] ?? null]);
  assert.equal(stripComments(body.slice(at)).trim(), '', `${file}: a declaration is a name, a value and at most one comment after it; this is not: ${body.slice(at, at + 80).trim()}`);
  return out;
}

/** What is wrong with a block's comments, each line naming the file and the token. */
function faults(file, decls) {
  const out = [];
  for (const [name, value, comment] of decls) {
    const at = `${file} ${name}`, colour = parseColor(value);
    if (!(name in ROLES)) {
      if (colour) out.push(`${at}: a colour (${value}) with no role: give it one in ROLES, and its role and twin beside it`);
      if (comment !== null) out.push(`${at}: not a colour, so no comment after its value (found "${comment.trim()}")`);
      continue;
    }
    if (!colour) { out.push(`${at}: a colour token whose value is not one colour: ${value}`); continue; }
    const way = /^oklch\(/.test(value) ? 'oklch' : /^#/.test(value) ? 'hex' : value === 'transparent' ? 'transparent' : 'rgba';
    if (WATER.includes(name) ? !/^#[0-9A-F]{6}$/.test(value) : way === 'hex') out.push(`${at}: ${value}: the particle water's seven are #RRGGBB (all public/shore.js reads), and no other token is a hex`);
    if (way === 'rgba' && !(TRANSLUCENT.includes(name) && colour[3] < 1)) out.push(`${at}: ${value} is not an oklch(), and is not one of the translucent tokens`);
    if (way === 'transparent' && !MAY_BE_NOTHING.includes(name)) out.push(`${at}: may not be transparent`);
    if (way === 'oklch' && colour[3] < 1) out.push(`${at}: ${value}: a translucent colour is written as rgba(), its oklch() beside it`);
    const said = /^ (.+?) · (.+) $/.exec(comment ?? '');
    if (!said) { out.push(`${at}: no "role · twin" comment after its value (found ${comment === null ? 'none' : `"${comment}"`})`); continue; }
    if (said[1] !== ROLES[name]) out.push(`${at}: its role is "${ROLES[name]}", the comment says "${said[1]}"`);
    const twin = said[2];
    if (way === 'oklch') {
      if (twin !== hexOf(colour)) out.push(`${at}: ${value} is ${hexOf(colour)}, the comment says ${twin}`);
      continue;
    }
    // The twin of any other colour is its oklch(), with "/ alpha" where (and only where) it is translucent.
    const other = /^oklch\([\d.]+ [\d.]+ [\d.]+(?: \/ [\d.]+)?\)$/.test(twin) ? parseColor(twin) : null;
    if (!other) out.push(`${at}: the twin of ${value} is its oklch(), the comment says ${twin}`);
    else if (hexOf(other) !== hexOf(colour) || other[3] !== colour[3]) out.push(`${at}: ${value} is ${hexOf(colour)} at an alpha of ${colour[3]}, and the comment's ${twin} is ${hexOf(other)} at ${other[3]}`);
    else if (twin.includes('/') !== colour[3] < 1) out.push(`${at}: ${twin}: an alpha is written where the colour is translucent, and only there`);
  }
  return out;
}

for (const [file, selector] of SETS) {
  test(`ASSERT 3, ${file}: every colour token has its role and its twin beside it, and no other token has`, () => {
    const decls = annotated(setBlock(file, selector), file);
    const names = decls.map(([k]) => k);
    assert.deepEqual(Object.keys(ROLES).filter((k) => !names.includes(k)).map((k) => `${file} ${k}: not set`), [], 'a set sets every colour token');
    assert.deepEqual(faults(file, decls), []);
    assert.equal(decls.filter(([k]) => k in ROLES).length, Object.keys(ROLES).length, 'each colour token once');
  });
}

test('ASSERT 3: the four Dusk blocks are the same, their comments too', () => {
  const home = setBlock(...SETS[0]);
  for (const [file, selector] of SETS.slice(1, 4)) assert.equal(setBlock(file, selector), home, `${file}'s block is site/templates/home.html's`);
});

test('ASSERT 3: the first 24 roles are the design pack\'s own (tokens.md, "Colour roles")', () => {
  const table = /\n## Colour roles\n([\s\S]*?)\n## /.exec(read('docs/design/0.6/tokens.md'))[1];
  // A row: | role (what it is for) | `--token`, and `--another` | a value a set | ...
  const theirs = {};
  for (const [, role, tokens] of table.matchAll(/^\| ([^|(]+?)(?: \([^|]*\))? \| ((?:`--[\w-]+`(?:, and )?)+) \|/gm)) {
    for (const [, token] of tokens.matchAll(/`(--[\w-]+)`/g)) theirs[token] = role;
  }
  assert.ok(Object.keys(theirs).length >= 24, `the table's tokens: ${Object.keys(theirs).length}`);
  for (const [token, role] of Object.entries(theirs)) assert.equal(ROLES[token], role, `${token}: tokens.md's role`);
});

test('ASSERT 3, public/look.css: what every set shares holds no colour token, so none carries a role', () => {
  // Every :root block of the kit: its tokens, and the springs' fallback where linear() is not known.
  const blocks = rawBlocks(read('public/look.css'), ':root');
  const decls = blocks.flatMap((b) => annotated(b, 'public/look.css'));
  assert.ok(decls.length >= 28, `the kit's tokens: ${decls.length}`);
  assert.deepEqual(faults('public/look.css', decls), []);
  for (const [name] of decls) assert.ok(!(name in ROLES), `${name} is the kit's, not a set's`);
});

test('ASSERT 3: look.css\'s :root writes no colour of its own but the glass recipe\'s five, inside its shadows and its shine', () => {
  // The kit's tokens follow the set (var(), color-mix()). The only colours written out are parts of the recipe
  // (tokens.md, "Glass"): the lower rim, the two fringe colours and the two lights of the shine.
  const RECIPE = ['rgba(255,255,255,.05)', 'rgb(255 138 108 / calc(.16 * var(--glass-fx)))', 'rgb(120 170 255 / calc(.16 * var(--glass-fx)))',
    'rgb(255 255 255 / var(--glass-hi))', 'rgb(255 255 255 / calc(.06 * var(--glass-fx)))'];
  const body = stripComments(rawBlocks(read('public/look.css'), ':root')[0]);
  const found = [];
  for (const m of body.matchAll(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g)) {
    let depth = 0, i = m.index;
    for (; i < body.length; i++) { if (body[i] === '(') depth++; else if (body[i] === ')' && --depth === 0) break; }
    found.push(body.slice(m.index, i + 1));
  }
  assert.deepEqual(found, RECIPE);
  assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b/i, 'no hex');
  assert.doesNotMatch(body, /(?<![-\w])(?:white|black)(?![-\w])/, 'no named colour');
});

test('step 44\'s scales: every size, corner, shadow and spacing token is used, and docs/look.md gives its reason', () => {
  const look = stripComments(read('public/look.css'));
  const names = [...new Set([...look.matchAll(/(--(?:fs|r|s|depth)-[\w-]+|--(?:hair|ring|edge|lift)):/g)].map((m) => m[1]))];
  assert.ok(names.length > 30, `the scales are there (${names.length} tokens)`);
  const files = ['public/look.css', 'public/admin/kit.css', 'public/ui.css', 'public/sections.css', 'public/admin/admin.css', 'public/admin/editor.css', 'public/admin/payments.css', 'public/gallery/gallery.css', 'public/pay/pay.css', 'site/templates/home.html'];
  const all = files.map((f) => stripComments(cssOf(f))).join('\n'), doc = /### The scales\n([\s\S]*?)\n\*\*A role and a twin/.exec(read('docs/look.md'))[1];
  assert.deepEqual(names.filter((n) => !all.includes(`var(${n})`)), [], 'a token nothing uses');
  assert.deepEqual(names.filter((n) => !doc.includes(`\`${n}\``)), [], 'a token without its reason');
});

test('what a script reads from a token is its colour alone: charts.js\'s palette, from each block', () => {
  const window = {};
  vm.runInNewContext(read('public/admin/charts.js'), { window }, { filename: 'charts.js' });
  for (const [file, selector] of SETS) {
    // As getPropertyValue() answers a token: its value, without the comment that follows it.
    const values = Object.fromEntries(annotated(setBlock(file, selector), file));
    const asked = [];
    const pal = JSON.parse(JSON.stringify(window.SCCHARTS.palette((name) => { asked.push(name); return values[name]; })));
    const drawn = [pal.bar, pal.barEdge, pal.grid, pal.text, pal.strong, pal.mark, pal.ground, ...pal.lines.map((l) => l.color), ...Object.values(pal.pay).map((p) => p.color)];
    assert.ok(asked.length >= 10 && asked.every((name) => name in ROLES), `${file}: charts.js reads colour tokens: ${asked.join(' ')}`);
    for (const c of drawn) assert.ok(parseColor(c)?.[3] === 1, `${file}: the chart draws with one opaque colour, not "${c}"`);
  }
});

test('ASSERT 3 has no known fault: the known list names no stylesheet for it', () => {
  const known = JSON.parse(read('e2e/look/known.json')).known;
  assert.deepEqual(known.filter((k) => k.assert === 3 && k.file), []);
});
