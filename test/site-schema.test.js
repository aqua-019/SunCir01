// lib/site/schema.js, the site document's validator, lib/site/default.js (0.2's site word for word) and
// lib/site/upgrade.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, validUrl, validTarget, countChanges } from '../lib/site/schema.js';
import { defaultDocument, DEFAULT_DOCUMENT } from '../lib/site/default.js';
import { upgrade } from '../lib/site/upgrade.js';
import { WORDS, LISTS, SECTION_TYPES, SECTIONS_MAX, MAX_DOC_BYTES, LAYOUTS, specJson } from '../lib/site/spec.js';

const codes = (r) => r.errors.map((e) => e.code + ' ' + e.path);
function broken(change) {
  const doc = defaultDocument();
  change(doc);
  return validate(doc);
}
function refuses(change, code, path) {
  const r = broken(change);
  assert.equal(r.ok, false, 'accepted: ' + code);
  assert.ok(r.errors.some((e) => e.code === code && (path === undefined || e.path === path)), `expected ${code} ${path || ''}, got ${codes(r).join('; ')}`);
  for (const e of r.errors) {
    assert.equal(typeof e.message, 'string');
    assert.ok(e.message.length > 0 && e.message.length < 400);
  }
  return r;
}

test('the default document validates, every word fits its limits, and it is far under 256 KB', () => {
  const r = validate(defaultDocument());
  assert.deepEqual(r, { ok: true, errors: [] });
  const bytes = new TextEncoder().encode(JSON.stringify(DEFAULT_DOCUMENT)).length;
  assert.ok(bytes < MAX_DOC_BYTES / 2, bytes);
  assert.deepEqual(Object.keys(DEFAULT_DOCUMENT.words).sort(), Object.keys(WORDS).sort());
  assert.deepEqual(Object.keys(DEFAULT_DOCUMENT.lists).sort(), Object.keys(LISTS).sort());
});

test('the default document has the eleven sections, each once, shown everywhere in its first layout, in 0.2 order with the podcast after the board, and Dusk with every switch on', () => {
  const d = defaultDocument();
  assert.equal(d.schema, 14);
  assert.deepEqual(d.theme, { id: 'dusk', motion: true, water: true, sound: true });
  assert.deepEqual(d.sections.map((s) => s.type), ['hero', 'intro', 'records', 'lanes', 'board', 'podcast', 'events', 'reel', 'book', 'crew', 'faq']);
  assert.ok(d.sections.every((s) => s.show === 'all' && s.id === s.type && s.layout === LAYOUTS[s.type][0].id && !('content' in s)));
  assert.deepEqual(d.nav.banner, { on: false, words: '', tone: 'gold', starts: null, ends: null });
  assert.equal(d.meta.share_image, null);
  assert.equal(d.meta.robots, 'noindex, nofollow');
});

test('defaultDocument() is a fresh copy each time', () => {
  const a = defaultDocument();
  a.words['hero.kicker'] = 'changed';
  a.lists.faq.length = 0;
  assert.notEqual(defaultDocument().words['hero.kicker'], 'changed');
  assert.ok(defaultDocument().lists.faq.length > 0);
});

test('upgrade leaves a schema 5 document as it is', () => {
  const d = defaultDocument();
  assert.equal(upgrade(d), d);
});

test('refuses unknown and missing keys anywhere', () => {
  refuses((d) => { d.extra = 1; }, 'unknown_key', '/extra');
  refuses((d) => { delete d.footer; }, 'missing_key', '/footer');
  refuses((d) => { d.words['hero.kickr'] = 'x'; }, 'unknown_key', '/words/hero.kickr');
  refuses((d) => { delete d.words['hero.kicker']; }, 'missing_key', '/words/hero.kicker');
  refuses((d) => { d.lists.prize.currency = 'USD'; }, 'unknown_key', '/lists/prize/currency');
  refuses((d) => { delete d.lists.offers[0].line; }, 'missing_key', '/lists/offers/0/line');
  refuses((d) => { d.meta.pages.home.keywords = 'x'; }, 'unknown_key', '/meta/pages/home/keywords');
  refuses((d) => { delete d.nav.register; }, 'missing_key', '/nav/register');
  refuses((d) => { d.footer.columns[0].links[0].style = 'x'; }, 'unknown_key', '/footer/columns/0/links/0/style');
  // a key with a slash is pointed to safely
  refuses((d) => { d.words['a/b~c'] = 'x'; }, 'unknown_key', '/words/a~1b~0c');
});

test('refuses text over its limit, empty text, line breaks where none is allowed, and odd characters', () => {
  refuses((d) => { d.words['hero.kicker'] = 'x'.repeat(WORDS['hero.kicker'].max + 1); }, 'too_long', '/words/hero.kicker');
  // the limit counts characters, not bytes
  const ok = defaultDocument(); ok.words['hero.kicker'] = '·'.repeat(WORDS['hero.kicker'].max);
  assert.equal(validate(ok).ok, true);
  refuses((d) => { d.words['hero.kicker'] = ''; }, 'empty', '/words/hero.kicker');
  refuses((d) => { d.words['hero.kicker'] = 'one\ntwo'; }, 'line_break', '/words/hero.kicker');
  refuses((d) => { d.words['hero.title'] = 'one\ntwo'; }, 'line_break', '/words/hero.title'); // rich, but one line
  refuses((d) => { d.words['hero.kicker'] = 'tab\there'; }, 'bad_character');
  refuses((d) => { d.words['hero.kicker'] = 'sep here'; }, 'bad_character');
  refuses((d) => { d.words['hero.kicker'] = 42; }, 'not_text');
  refuses((d) => { d.meta.pages.home.title = 'x'.repeat(71); }, 'too_long', '/meta/pages/home/title');
  refuses((d) => { d.nav.links[0].label = ''; }, 'empty', '/nav/links/0/label');
  refuses((d) => { d.lists.faq[0].items[0].q = 'a\nb'; }, 'line_break', '/lists/faq/0/items/0/q');
  // the footer tagline is rich text that may hold line breaks
  const t = defaultDocument(); t.words['footer.tagline'] = 'a\nb\nc';
  assert.equal(validate(t).ok, true);
  // an empty description is allowed
  const e = defaultDocument(); e.meta.pages.home.description = '';
  assert.equal(validate(e).ok, true);
});

test('refuses a placeholder the word may not use', () => {
  refuses((d) => { d.words['hero.kicker'] = 'Hi {name}'; }, 'bad_placeholder', '/words/hero.kicker');
  refuses((d) => { d.words['countdown.days'] = '{days} days to go'; }, 'bad_placeholder', '/words/countdown.days');
  refuses((d) => { d.lists.faq[0].items[0].a = 'The prize is {price}.'; }, 'bad_placeholder');
  const ok = defaultDocument(); ok.words['countdown.days'] = 'Only {n} days';
  assert.equal(validate(ok).ok, true);
  // a placeholder may be left out
  const out = defaultDocument(); out.words['countdown.days'] = 'Soon';
  assert.equal(validate(out).ok, true);
});

test('rich text: unclosed marks and links that are not https, a #section or a site path are refused', () => {
  refuses((d) => { d.words['hero.title'] = 'Four ==challenges'; }, 'bad_markup', '/words/hero.title');
  refuses((d) => { d.words['intro.big'] = '**bold'; }, 'bad_markup');
  for (const href of ['javascript:alert(1)', 'JavaScript:alert(1)', 'http://sunset-circuit.com', '//evil.example', '#nowhere', '/pay', '/admin/x', 'data:text/html,x', 'mailto:a@example.com']) {
    refuses((d) => { d.words['records.gallery_link'] = `[See](${href})`; }, 'bad_link', '/words/records.gallery_link');
  }
  for (const href of ['#faq', '#board', '/gallery', '/', 'https://sunset-circuit.com/podcast']) {
    const d = defaultDocument(); d.words['records.gallery_link'] = `[See](${href})`;
    assert.equal(validate(d).ok, true, href);
  }
});

test('markup in a word is text, not code: <script> and "onmouseover= are accepted and drawn escaped', () => {
  const d = defaultDocument();
  d.words['hero.kicker'] = '<script>alert(1)</script>';
  d.words['events.side.photo.alt'] = '"onmouseover=alert(1) x="';
  assert.equal(validate(d).ok, true);
});

test('urls and targets: https, a #section on the page, a site path, or a window', () => {
  assert.equal(validUrl('https://sunset-circuit.com/sponsors'), true);
  assert.equal(validUrl('#crew'), true);
  assert.equal(validUrl('/gallery'), true);
  for (const bad of ['http://x.example', 'https://', 'https://a b.example', 'https://u:p@x.example', 'https://x.example/"', '#Crew', '/gallery/', '', null, 'javascript:x']) {
    assert.equal(validUrl(bad), false, String(bad));
  }
  assert.equal(validTarget('window:contact'), true);
  assert.equal(validTarget('window:reg'), false);
  refuses((d) => { d.nav.links[0].target = 'javascript:alert(1)'; }, 'bad_link', '/nav/links/0/target');
  refuses((d) => { d.footer.columns[1].links[2].target = 'window:admin'; }, 'bad_link');
});

test('lists: items missing fields, duplicate ids, too many, wrong kinds', () => {
  refuses((d) => { d.lists.roles[1].id = d.lists.roles[0].id; }, 'duplicate_id', '/lists/roles/1/id');
  refuses((d) => { d.lists.faq[0].items[1].id = d.lists.faq[0].items[0].id; }, 'duplicate_id', '/lists/faq/0/items/1/id');
  refuses((d) => { d.nav.links[1].id = d.nav.links[0].id; }, 'duplicate_id', '/nav/links/1/id');
  refuses((d) => { d.footer.columns[1].id = d.footer.columns[0].id; }, 'duplicate_id', '/footer/columns/1/id');
  refuses((d) => { delete d.lists.roles[0].need; }, 'missing_key', '/lists/roles/0/need');
  refuses((d) => { d.lists.roles[0].need = 2.5; }, 'not_number', '/lists/roles/0/need');
  refuses((d) => { d.lists.roles[0].need = 0; }, 'out_of_range', '/lists/roles/0/need');
  refuses((d) => { d.lists.extras[0].each = 'yes'; }, 'not_flag');
  refuses((d) => { d.lists.faq[0].items[0].src = 'blog'; }, 'bad_choice');
  refuses((d) => { d.lists.roles[0].id = 'has space'; }, 'bad_id');
  refuses((d) => { d.lists.roles = {}; }, 'not_list', '/lists/roles');
  refuses((d) => { d.nav.links = Array.from({ length: 9 }, (_, i) => ({ id: 'l' + i, label: 'L', target: '#faq' })); }, 'too_many', '/nav/links');
  // an optional flag may be left out
  const ok = defaultDocument(); delete ok.lists.extras.find((x) => 'each' in x).each;
  assert.equal(validate(ok).ok, true);
});

test('sections: each of the eleven types once with its type as its id, show and layout from their lists', () => {
  refuses((d) => { d.sections.pop(); }, 'missing_section');
  refuses((d) => { d.sections[1].type = 'hero'; }, 'duplicate_type');
  refuses((d) => { d.sections[1].id = 'hero'; }, 'bad_id', '/sections/1/id');
  refuses((d) => { d.sections.push({ id: 'shop', type: 'shop', show: 'all', layout: 'x' }); }, 'unknown_type');
  refuses((d) => { d.sections[1].show = 'no'; }, 'bad_show', '/sections/1/show');
  refuses((d) => { d.sections[1].visible = true; }, 'unknown_key', '/sections/1/visible');
  refuses((d) => { d.sections[1].layout = 'grid'; }, 'bad_layout', '/sections/1/layout');
  refuses((d) => { d.sections[1].content = {}; }, 'unknown_key', '/sections/1/content');
  refuses((d) => { d.sections[0].html = '<b>'; }, 'unknown_key', '/sections/0/html');
  const d = defaultDocument();
  d.sections = [d.sections[0], ...d.sections.slice(1).reverse()];
  d.sections[1].show = 'none';
  d.sections[2].show = 'phone';
  d.sections[3].show = 'computer';
  assert.equal(validate(d).ok, true);
  assert.equal(SECTION_TYPES.length, 11);
  assert.equal(SECTIONS_MAX, 31, 'the eleven and the twenty that can be added');
});

test('meta: the share image is a media id or null, robots one of two lines', () => {
  const d = defaultDocument();
  d.meta.share_image = '0b6f2a8e-6d2c-4c35-9b7e-1d1c0f6b9a11';
  d.meta.robots = '';
  assert.equal(validate(d).ok, true);
  refuses((x) => { x.meta.share_image = 'https://example.com/x.jpg'; }, 'bad_media');
  refuses((x) => { x.meta.robots = 'index'; }, 'bad_choice');
  refuses((x) => { x.schema = 15; }, 'bad_schema');
  refuses((x) => { x.schema = 13; }, 'bad_schema');
  refuses((x) => { x.schema = 11; }, 'bad_schema');
  refuses((x) => { x.schema = 10; }, 'bad_schema');
  refuses((x) => { x.schema = 9; }, 'bad_schema');
  refuses((x) => { x.schema = 8; }, 'bad_schema');
  refuses((x) => { x.schema = 7; }, 'bad_schema');
  refuses((x) => { x.schema = 6; }, 'bad_schema');
  refuses((x) => { x.schema = 5; }, 'bad_schema');
  refuses((x) => { x.schema = 4; }, 'bad_schema');
  refuses((x) => { x.schema = 3; }, 'bad_schema');
  refuses((x) => { x.schema = 2; }, 'bad_schema');
  refuses((x) => { x.schema = 1; }, 'bad_schema');
});

test('counted words: the month names are exactly twelve', () => {
  refuses((d) => { d.words['date.months_short'] = 'Jan Feb'; }, 'bad_count');
  refuses((d) => { d.words['date.days_short'] = 'Sun  Mon Tue Wed Thu Fri Sat'; }, 'bad_count');
});

test('a document over 256 KB is refused at once; not an object is refused', () => {
  const r = refuses((d) => { d.lists.short_cities = Array.from({ length: 2000 }, (_, i) => ({ id: 'X' + i, city: 'n'.repeat(120), short: 'w'.repeat(160) })); }, 'too_large');
  assert.equal(r.errors.length, 1);
  assert.deepEqual(codes(validate(null)), ['not_object ']);
  assert.deepEqual(codes(validate([])), ['not_object ']);
  assert.equal(validate('{}').ok, false);
});

test('errors are capped, and every error has a path, a code and a message', () => {
  const d = defaultDocument();
  for (const k of Object.keys(d.words)) d.words[k] = 5;
  const r = validate(d);
  assert.equal(r.errors.length, 200);
  for (const e of r.errors) assert.deepEqual(Object.keys(e).sort(), ['code', 'message', 'path']);
});

test('countChanges counts keys, never words', () => {
  const a = defaultDocument(), b = defaultDocument();
  assert.equal(countChanges(a, b), 0);
  b.words['hero.kicker'] = 'New';
  b.words['hero.title'] = 'New';
  b.lists.prize.amount = 200;
  b.meta.pages.home.title = 'New';
  b.sections[0].visible = false;
  assert.equal(countChanges(a, b), 5);
  assert.equal(countChanges(null, a) > 0, true);
});

test('the spec as the portal answers it is plain data', () => {
  const s = specJson();
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.equal(Object.keys(s.words).length, Object.keys(WORDS).length);
  for (const [k, w] of Object.entries(WORDS)) {
    assert.ok(['text', 'rich', 'label'].includes(w.kind), k);
    assert.ok(w.label && w.at && w.max > 0, k);
  }
});
