// ASSERT 3 of the design pack (docs/design/0.6/SP-06.md): every colour token is given as oklch(L C H) with a role name.
//
// NOT IN THE REPOSITORY YET: it fails on today's files, where no token carries its role, and lands with the change
// that writes the roles in. Dropped into test/ as it stands (test/look-tokens.test.js), `npm test` runs it.
//
// How it reads "with a role name": in the CSS, a comment after each colour's value, "role · twin". The role is the
// token's in every set (docs/design/0.6/tokens.md's Role column; the sky, the sun and the water by their place), and
// the twin is the same colour written the other way: the hex of an oklch(), or the oklch() of a colour that cannot be
// one in its value (listed below, with why). A comment after a custom property's value is not part of the value, so
// getPropertyValue() still answers the colour alone, as public/ui.js, public/shore.js and public/admin/charts.js need.
// If the change writes the translucent colours as oklch(L C H / a) instead of rgba(), TRANSLUCENT_RGBA becomes [].
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const homeStyle = /<style>([\s\S]*?)<\/style>/.exec(read('site/templates/home.html'))[1];

// A colour as [r, g, b, alpha], each 0 to 1 (as test/site-themes.test.js reads one, and oklch() may carry "/ alpha").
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

// ASSERT 3: every colour token is given as oklch(L C H) with a role name. In the CSS that is a comment after each
// colour's value, "role · twin": the role is the token's in every set (tokens.md's Role column; the sky, the sun and
// the water by their place), and the twin is the same colour written the other way: the hex of an oklch(), or the
// oklch() of a colour that cannot be one in its value (listed below, with why). A comment after a custom property's
// value is not part of the value (CSS Syntax: a declaration's value ends at its last token), so getPropertyValue()
// answers the colour alone, as public/ui.js, public/shore.js and public/admin/charts.js need.
const ROLES = {
  '--bg': 'ground', '--bg-alt': 'ground, alternate sections', '--surface': 'surface', '--surface-2': 'raised', '--well': 'well', '--field': 'field',
  '--line': 'line', '--neutral': 'neutral', '--line-strong': 'neutral, strong line',
  '--ink': 'ink', '--ink-2': 'ink 2', '--ink-3': 'ink 3',
  '--coral': 'sun', '--on-coral': 'on sun', '--coral-text': 'sun as text', '--gold': 'gold', '--on-gold': 'text on gold', '--hl': 'highlight text',
  '--num': 'big numbers', '--tide': 'tide', '--mauve': 'dusk', '--ok': 'success', '--err': 'error', '--focus': 'focus ring',
  '--paper': 'paper', '--on-paper': 'ink on paper', '--on-paper-2': 'ink 2 on paper',
  '--glass': 'glass tint', '--glass-p': 'glass tint, the portal', '--glass-solid': 'glass tint, solid', '--glass-rim': 'glass rim', '--glass-edge': 'glass edge',
  '--shadow': 'shadow', '--pat': 'pattern',
  '--sky-1': 'sky 1', '--sky-2': 'sky 2', '--sky-3': 'sky 3', '--sky-hold': 'sky hold', '--sky-4': 'sky 4', '--sky-5': 'sky 5',
  '--water-1': 'water, near', '--water-2': 'water, far', '--sun-1': 'sun 1', '--sun-2': 'sun 2', '--sun-3': 'sun 3', '--sun-glow': 'sun glow',
  '--water-deep': 'particle water, deep', '--water-sea': 'particle water, sea', '--water-coral': 'particle water, coral', '--water-gold': 'particle water, gold',
  '--water-foam': 'particle water, foam', '--water-sand': 'particle water, sand', '--water-wet': 'particle water, wet',
};
// Not oklch() in their value, and why. Each still carries its oklch() in its comment.
//   - the particle water's seven: public/shore.js reads them with hex() for the shader (a hex is all it reads);
//   - the translucent ones (PATH A ONLY: under path B this list is empty): rgba(), as tokens.md's glass table gives them;
//   - transparent, where a set has no edge, no shadow or no pattern: a keyword has no oklch(), its twin reads "none".
const WATER_HEX = ['--water-deep', '--water-sea', '--water-coral', '--water-gold', '--water-foam', '--water-sand', '--water-wet'];
const TRANSLUCENT_RGBA = ['--glass', '--glass-p', '--glass-solid', '--glass-rim', '--shadow', '--pat', '--sun-glow'];
const MAY_BE_NONE = ['--glass-edge', '--shadow', '--pat'];
// What a set holds that is not a colour.
const NOT_COLOURS = ['--glass-hi', '--glass-fx', '--sky-hold-from', '--sky-hold-to', '--scheme', '--font-d', '--font-b', '--text-size', '--r', '--r-btn',
  '--focus-w', '--link-deco', '--foot-narrow', '--seg-narrow-flow', '--seg-narrow-cols'];

/** The text between a rule's braces, its comments kept. */
function rawBlock(css, selector = ':root') {
  const masked = css.replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));   // the same length: a brace in a comment is not one
  const m = new RegExp(`(?:^|[}\\s])${selector.replace(/[()]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(masked);
  assert.ok(m, `a ${selector} block`);
  const from = m.index + m[0].indexOf('{') + 1;
  return css.slice(from, from + m[1].length);
}
/** A block's declarations, each with the comment after its value: [[name, value, comment or null], ...]. A comment
 *  before a name (a group's title) is passed over; a comment anywhere else is a failure. */
function annotated(body) {
  const one = /\s*(?:\/\*[\s\S]*?\*\/\s*)*([\w-]+):((?:[^;/]|\/(?!\*))*)(?:\/\*([\s\S]*?)\*\/)?\s*;/y;
  const out = [];
  let at = 0;
  for (let m; (m = one.exec(body)); at = one.lastIndex) out.push([m[1], m[2].trim(), m[3] ?? null]);
  assert.equal(stripComments(body.slice(at)).trim(), '', `read to the end: ${body.slice(at, at + 60)}`);
  return out;
}
const SET_BLOCKS = {
  dusk: () => rawBlock(homeStyle),
  graphite: () => rawBlock(read('public/themes/graphite.css')),
  sunrise: () => rawBlock(read('public/themes/sunrise.css')),
  'high-contrast': () => rawBlock(read('public/themes/high-contrast.css')),
};
const same = (a, b) => hexOf(a) === hexOf(b) && a[3] === b[3];

for (const [set, block] of Object.entries(SET_BLOCKS)) {
  test(`ASSERT 3, ${set}: every colour token is an oklch() with its role in a comment`, () => {
    const decls = annotated(block()).filter(([k]) => k.startsWith('--'));
    assert.deepEqual(decls.map(([k]) => k).filter((k) => !(k in ROLES)).sort(), [...NOT_COLOURS].sort(), 'every token is a colour with a role, or listed as not a colour');
    assert.deepEqual(Object.keys(ROLES).filter((k) => !decls.some(([d]) => d === k)), [], 'every role is set');
    const not = { oklch: 0, hex: 0, rgba: 0, none: 0 };
    for (const [name, value, comment] of decls) {
      if (!(name in ROLES)) {
        assert.equal(parseColor(value), null, `${name} is not a colour`);
        assert.equal(comment, null, `${name}: no comment`);
        continue;
      }
      const c = /^ (.+?) · (.+) $/.exec(comment ?? '');
      assert.ok(c, `${name}: a comment after its value, "role · twin" (found ${comment === null ? 'none' : `"${comment}"`})`);
      assert.equal(c[1], ROLES[name], `${name}: its role`);
      const colour = parseColor(value), twin = c[2];
      assert.ok(colour, `${name}: a colour (${value})`);
      if (value === 'transparent') {
        assert.ok(MAY_BE_NONE.includes(name), `${name} may not be transparent`);
        assert.equal(twin, 'none', `${name}: transparent has no oklch()`);
        not.none++;
      } else if (/^oklch\(/.test(value) && colour[3] === 1) {
        assert.equal(twin, hexOf(colour), `${name}: ${value} is ${hexOf(colour)}`);
        not.oklch++;
      } else if (/^oklch\(/.test(value)) {
        assert.match(twin, /^rgba\(\d+,\d+,\d+,\.\d+\)$/, `${name}: a translucent oklch() names its rgba()`);
        assert.ok(same(parseColor(twin), colour), `${name}: ${value} is ${twin}`);
        not.oklch++;
      } else {
        const hex = /^#[0-9A-F]{6}$/.test(value);
        assert.ok((hex ? WATER_HEX : TRANSLUCENT_RGBA).includes(name), `${name}: ${value} is not an oklch(), and is not listed`);
        assert.match(twin, /^oklch\([\d. ]+(?: \/ \.\d+)?\)$/, `${name}: names its oklch()`);
        assert.ok(same(parseColor(twin), colour), `${name}: ${value} is ${twin}`);
        not[hex ? 'hex' : 'rgba']++;
      }
    }
  });
}

test('ASSERT 3: the four Dusk blocks are the same, their comments too', () => {
  const home = rawBlock(homeStyle);
  for (const file of ['public/gallery/gallery.css', 'public/pay/pay.css']) assert.equal(rawBlock(read(file)), home, file);
  assert.equal(rawBlock(read('public/admin/admin.css'), ':where(:root)'), home, 'public/admin/admin.css');
});

test('ASSERT 3: look.css sets no colour of its own: a set\'s token, a mix of them, or one of the glass recipe\'s six', () => {
  // The kit's :root follows the set (var(), color-mix()). The only colours written out are the recipe's: white and
  // black at an alpha and the two fringe colours (tokens.md, "Glass").
  const RECIPE = ['rgba(0,0,0,.3)', 'rgba(255,255,255,.05)', 'rgb(255 138 108 / calc(.16 * var(--glass-fx)))', 'rgb(120 170 255 / calc(.16 * var(--glass-fx)))',
    'rgb(255 255 255 / var(--glass-hi))', 'rgb(255 255 255 / calc(.06 * var(--glass-fx)))'];
  const body = stripComments(rawBlock(read('public/look.css')));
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
