// Step 46 (schema 12): the last words from the build. What the upgrade changes, only where the document still has the old
// default, and that no word a visitor reads speaks of the build, a demo or the site before this one. Pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { defaultDocument, DEFAULT_WORDS } from '../lib/site/default.js';
import { upgrade, FAQ_46_WAS, HOME_META_46_WAS, WORDS_46, WORDS_46_GONE, WORDS_46_WAS } from '../lib/site/upgrade.js';
import { validate } from '../lib/site/schema.js';
import { WORDS } from '../lib/site/spec.js';
import { asSchema11 } from './fixtures/schema-11.js';

const templates = loadTemplates();
const draw = (doc, opts = {}) => render(doc, 'home', { templates, today: '2026-12-22', ...opts });
const clone = (v) => JSON.parse(JSON.stringify(v));
const faq = (doc) => Object.fromEntries(doc.lists.faq.flatMap((g) => g.items).map((x) => [x.id, x]));

test('schema 12: a schema 11 document as it was comes up to the default document, and the old one is left alone', () => {
  const old = asSchema11(); const before = clone(old);
  assert.equal(validate(old).ok, false, 'not the current schema');
  assert.deepEqual(upgrade(old), defaultDocument());
  assert.deepEqual(old, before);
  assert.equal(validate(upgrade(old)).ok, true);
});

test('schema 12: every word, answer, title and description the team wrote is kept, letter for letter', () => {
  const own = asSchema11();
  for (const k of Object.keys(WORDS_46_WAS)) own.words[k] = WORDS_46_WAS[k].replace('{when}', '').slice(0, 12) + '!';
  own.words['media.from_site'] = 'Ours, {when}';
  for (const k of ['records.hint', 'footer.small']) own.words[k] = WORDS_46_WAS[k] + ' ';
  own.meta.pages.home = { ...own.meta.pages.home, title: 'Our own title', description: 'Our own words.' };
  for (const id of Object.keys(FAQ_46_WAS)) faq(own)[id].a = 'Our own answer.';
  own.lists.faq[0].items.reverse();
  const up = upgrade(own);
  for (const k of Object.keys(WORDS_46_WAS)) assert.equal(up.words[k], own.words[k], k);
  assert.equal(up.meta.pages.home.title, 'Our own title');
  assert.equal(up.meta.pages.home.description, 'Our own words.');
  assert.deepEqual(up.lists.faq, own.lists.faq, 'the answers, and the order they are in');
  assert.deepEqual(up.sections, own.sections);
  assert.deepEqual(up.footer, own.footer);
});

test('schema 12: only one of the two changes when the team wrote the other; a word they already have is not replaced', () => {
  const own = asSchema11();
  own.meta.pages.home.title = 'Our own title';
  own.words['privacy.ask'] = 'Ask us';
  const up = upgrade(own);
  assert.equal(up.meta.pages.home.title, 'Our own title');
  assert.equal(up.meta.pages.home.description, defaultDocument().meta.pages.home.description);
  assert.equal(up.words['privacy.ask'], 'Ask us');
});

test('schema 12: the words it adds are in the spec, and the words of the parts that are gone are in neither', () => {
  for (const k of WORDS_46) { assert.ok(WORDS[k], k); assert.ok(DEFAULT_WORDS[k], k); }
  for (const k of WORDS_46_GONE) { assert.ok(!(k in WORDS), k); assert.ok(!(k in DEFAULT_WORDS), k); }
  for (const k of Object.keys(WORDS_46_WAS)) { assert.ok(WORDS[k], k); assert.notEqual(DEFAULT_WORDS[k], WORDS_46_WAS[k], k); }
  for (const id of Object.keys(FAQ_46_WAS)) assert.notEqual(faq(defaultDocument())[id].a, FAQ_46_WAS[id], id);
  assert.notEqual(defaultDocument().meta.pages.home.title, HOME_META_46_WAS.title);
  assert.equal(validate({ ...asSchema11(), schema: 12 }).ok, false, 'a removed word in a schema 12 document is refused');
});

test('schema 12: a document that cannot be read is left to the validator', () => {
  for (const broken of [{ schema: 11 }, { schema: 11, words: null, lists: { faq: 'no' }, meta: 3 }, { schema: 11, lists: { faq: [null, { items: [null, 7] }] }, meta: { pages: { home: null } } }]) {
    assert.equal(upgrade(broken).schema, 12);
    assert.equal(validate(upgrade(broken)).ok, false);
  }
});

/* Words that speak of the build, in anything a visitor's page can say. The notes to the team are the exception: they are
   drawn in Editor Mode's frame only (public/ui.js, "sample"), and these are their keys. */
const TEAM_ONLY = /\.sample$|^faq\.src\.|^board\.media\.(?:more|none|no_video|add|later)$/;
const BUILD = /start line build|in review|current site|live site|new design|this design|the demo|for the demo|stand-in|does not exist|is not there|before launch|marked sample|needs? to pick one|currently says/i;
test('no word a visitor reads speaks of the build, a demo or the site before this one', () => {
  const doc = defaultDocument();
  for (const [k, w] of Object.entries(doc.words)) if (!TEAM_ONLY.test(k)) assert.doesNotMatch(String(w), BUILD, k);
  for (const x of Object.values(faq(doc))) assert.doesNotMatch(x.q + ' ' + x.a, BUILD, x.id);
  for (const p of Object.values(doc.meta.pages)) assert.doesNotMatch(p.title + ' ' + p.description, BUILD);
  for (const k of ['privacy.point.1', 'privacy.point.2', 'privacy.point.3', 'privacy.sample']) assert.equal(doc.words[k], '', `${k}: no policy is written until the team sends one`);
});

test('a note to the team is in the Editor\'s frame and not on a visitor\'s page, a preview link\'s neither', () => {
  const note = DEFAULT_WORDS['book.sample'];
  const body = (html) => html.replace(/<script type="application\/json"[\s\S]*?<\/script>/, '');
  assert.ok(body(draw(defaultDocument(), { preview: { frame: true } })).includes(note));
  for (const html of [draw(defaultDocument()), draw(defaultDocument(), { preview: { frame: false } })]) {
    assert.ok(!body(html).includes(note));
    assert.doesNotMatch(html, /sc:editor/);
  }
});
