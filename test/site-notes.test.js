// Step 43 (schema 11): the design notes are gone: the window, its words, its four lists and the link that opened it. What
// the upgrade takes out of a stored document and what it keeps, that an older version still draws, and that no page's
// source names a catalogue record. Pure: no database, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { render } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';
import { upgrade, LISTS_43_GONE, NOTES_WINDOW } from '../lib/site/upgrade.js';
import { asSchema11 } from './fixtures/schema-11.js';
import { validate } from '../lib/site/schema.js';
import { LISTS, PAGES, PLACES, WINDOWS, WORDS, browserLists, browserWords } from '../lib/site/spec.js';

const templates = loadTemplates();
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const clone = (v) => JSON.parse(JSON.stringify(v));
const draw = (doc, page = 'home') => render(doc, page, { templates, today: '2026-12-22' });
const V1 = JSON.parse(read('test/fixtures/site-v1.json'));
const COLUMN = V1.footer.columns.find((c) => c.links.some((l) => l.target === NOTES_WINDOW));
// A version saved under step 41 or 42: schema 10, with the notes' words, lists and link, as every version had them from
// the first (test/fixtures/site-v1.json).
function ten(change = () => {}) {
  const d = { ...asSchema11(), schema: 10 };
  for (const [k, w] of Object.entries(V1.words)) if (k.startsWith('notes.')) d.words[k] = w;
  for (const k of LISTS_43_GONE) d.lists[k] = clone(V1.lists[k]);
  d.footer.columns.push(clone(COLUMN));
  change(d);
  return d;
}

test('schema 11: a schema 10 document loses the notes\' words, lists and link, and is the default document', () => {
  const old = ten();
  const before = clone(old);
  assert.equal(Object.keys(old.words).filter((k) => k.startsWith('notes.')).length, 26);
  assert.equal(validate(old).ok, false, 'not the current schema');
  assert.deepEqual(upgrade(old), defaultDocument());
  assert.deepEqual(old, before, 'the upgrade leaves its argument alone');
  assert.deepEqual(upgrade(defaultDocument()), defaultDocument(), 'a current document passes unchanged');
});

test('schema 11 keeps the team\'s own words, lists, links and headings', () => {
  const up = upgrade(ten((d) => {
    d.words['hero.title'] = 'Race the sunset';
    d.words['notes.title'] = 'How we made it';
    d.lists.short_cities.push({ id: 'atl', city: 'Atlanta, GA', short: 'ATL' });
    d.lists.offers[0].name = 'Our own offer';
    d.nav.links.push({ id: 'made', label: 'How it was made', target: NOTES_WINDOW });
    const last = d.footer.columns[d.footer.columns.length - 1];
    last.title = 'The site';
    last.links.push({ id: 'press', label: 'Press', target: 'https://example.com/press' });
    d.sections.push({ id: 'cta-1', type: 'cta', show: 'all', layout: 'band', content: { heading: 'See how', words: 'Our words', button: 'Open it', target: NOTES_WINDOW } });
  }));
  assert.equal(up.schema, 13);
  assert.equal(up.words['hero.title'], 'Race the sunset');
  assert.ok(!Object.keys(up.words).some((k) => k.startsWith('notes.')));
  assert.deepEqual(up.lists.short_cities.map((c) => c.short), ['Jax Beach', 'ATL']);
  assert.equal(up.lists.offers[0].name, 'Our own offer');
  assert.deepEqual(up.nav.links, defaultDocument().nav.links, 'the header\'s own links stay');
  // the column had another link: it stays, with its heading, without the link that opened the notes
  assert.deepEqual(up.footer.columns.slice(-1), [{ id: COLUMN.id, title: 'The site', links: [{ id: 'press', label: 'Press', target: 'https://example.com/press' }] }]);
  // a button that opened the notes opens sign-up, with its own words
  assert.deepEqual(up.sections.slice(-1)[0].content, { heading: 'See how', words: 'Our words', button: 'Open it', target: 'window:signup' });
});

test('schema 11: a column the team emptied itself stays, and a document that cannot be read is left to the validator', () => {
  const up = upgrade(ten((d) => { d.footer.columns = [{ id: 'mine', title: 'Mine', links: [] }]; }));
  assert.deepEqual(up.footer.columns, [{ id: 'mine', title: 'Mine', links: [] }]);
  for (const broken of [{ schema: 10 }, { schema: 10, words: 1, lists: null, nav: { links: 'x' }, footer: { columns: [null, { links: 4 }, { links: [null] }] }, sections: [null, { content: 7 }] }]) {
    assert.equal(upgrade(broken).schema, 13);
    assert.equal(validate(upgrade(broken)).ok, false);
  }
});

test('an older version opened from history still draws: schema 10 and production\'s first', () => {
  for (const page of PAGES) {
    for (const old of [ten(), clone(V1)]) assert.equal(draw(old, page), draw(defaultDocument(), page), `schema ${old.schema} ${page}`);
  }
  assert.doesNotMatch(draw(ten()), /data-sc-open="notes"|Design notes/);
});

test('the notes\' names stay out of the spec, the pages\' data, Editor Mode and the browser\'s code', () => {
  assert.deepEqual(Object.keys(WORDS).filter((k) => k.startsWith('notes.')), []);
  assert.deepEqual(browserWords('home').filter((k) => k.startsWith('notes.')), []);
  for (const k of LISTS_43_GONE) assert.ok(!(k in LISTS) && !browserLists('home').includes(k), k);
  assert.ok(!('notes' in WINDOWS) && !('window/notes' in PLACES));
  const refused = defaultDocument();
  refused.footer.columns[0].links[0].target = NOTES_WINDOW;
  assert.deepEqual(validate(refused).errors.map((e) => e.code), ['bad_link']);
  const code = ['public/ui.js', 'public/ui.css', 'public/admin/editor-core.js', 'public/admin/editor-fields.js'].map(read).join('\n');
  assert.doesNotMatch(code, /sc-notes|notesOpen|window[-/]notes|reclist|fixl/);
});

test('no page\'s source has a comment or a catalogue record', () => {
  for (const page of PAGES) {
    const html = draw(defaultDocument(), page);
    assert.doesNotMatch(html, /<!--/, page);
    assert.doesNotMatch(html, /\/\*/, page);
    assert.doesNotMatch(html, /data-per|["' ](?:D|V|P)\d{4}\b|\b(?:V?LAW|PASSERT)-\d/, page);
  }
  const files = ['public/ui.js', ...['', 'sections/'].flatMap((d) => readdirSync(new URL('../site/templates/' + d, import.meta.url)).filter((f) => f.endsWith('.html')).map((f) => 'site/templates/' + d + f))];
  for (const f of files) assert.doesNotMatch(read(f), /data-per=/, f);
});
