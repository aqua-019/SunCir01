// public/admin/editor-core.js, step 13's pure parts for "Arrange the home page": moving, showing, layouts, adding,
// duplicating and deleting library sections (with the links that point to them), new ids, the changes list's lines, the
// link picker's note, the banner's status line, why a section is not drawn, the save that follows a structural change,
// and the library sections' fields in the model. Every document they answer still passes the server's check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { pageWindow } from './site-window.js';
import { specJson, RESERVED_IDS } from '../lib/site/spec.js';
import { defaultDocument } from '../lib/site/default.js';
import { validate } from '../lib/site/schema.js';

const source = readFileSync(new URL('../public/admin/editor-core.js', import.meta.url), 'utf8');
const context = pageWindow(); // the shared globals the portal loads before Editor Mode
vm.runInNewContext(source, context);
vm.runInNewContext(readFileSync(new URL('../public/admin/editor-tools.js', import.meta.url), 'utf8'), context);
const C = context.SCEDITCORE;
const plain = (v) => JSON.parse(JSON.stringify(v));
const SPEC = plain(specJson());
const DEF = plain(defaultDocument());
const ids = (doc) => plain(doc.sections.map((s) => s.id));
const said = (lines) => plain(lines.map((l) => l.label));
const valid = (doc) => {
  const r = validate(plain(doc));
  assert.deepEqual(r.errors, [], 'the server takes it');
};

test('moving: the top never moves and nothing goes above it; each move is said in words', () => {
  assert.equal(C.moveSection(SPEC, DEF, 0, 3), null, 'the top stays first');
  assert.equal(C.moveSection(SPEC, DEF, 3, 0), null, 'nothing above the top');
  assert.equal(C.moveSection(SPEC, DEF, 3, 3), null);
  assert.equal(C.moveSection(SPEC, DEF, 3, 99), null);
  const faq = DEF.sections.length - 1;
  const r = C.moveSection(SPEC, DEF, faq, faq - 2);
  assert.deepEqual(ids(r.doc).slice(-3), ['faq', 'book', 'crew']);
  assert.equal(r.said, 'Moved below The reel');
  assert.deepEqual(ids(DEF).slice(-1), ['faq'], 'the document given is not changed');
  valid(r.doc);
  const lines = said(C.sectionChanges(SPEC, DEF, r.doc));
  assert.deepEqual(lines, ['Moved: The FAQ, now above Book the Circuit']);
});

test('show and layout: the changes list says them in words', () => {
  const d = plain(DEF);
  d.sections.find((s) => s.type === 'reel').show = 'computer';
  d.sections.find((s) => s.type === 'crew').show = 'none';
  d.sections.find((s) => s.type === 'lanes').show = 'phone';
  d.sections.find((s) => s.type === 'records').layout = 'grid';
  valid(d);
  assert.deepEqual(said(C.sectionChanges(SPEC, DEF, d)), [
    'Layout: Records to beat, now Grid',
    'Hidden on computers: Pick your lane',
    'Hidden on phones: The reel',
    'Hidden: Volunteer',
  ]);
  assert.deepEqual(said(C.sectionChanges(SPEC, d, DEF)).filter((l) => l.startsWith('Shown')),
    ['Shown everywhere: Pick your lane', 'Shown everywhere: The reel', 'Shown everywhere: Volunteer']);
  for (const l of C.sectionChanges(SPEC, DEF, d)) assert.equal(l.group, 'arrange');
  // Every 0.2 section has layouts, the first of each is 0.2's own.
  for (const s of DEF.sections) assert.equal(C.layoutsOf(SPEC, s.type)[0].id, s.layout, s.type);
});

test('new ids: the type and the first free number, never a reserved id; they match the library rule', () => {
  assert.equal(C.newSectionId(SPEC, DEF, 'text'), 'text-1');
  assert.equal(C.newSectionId(SPEC, DEF, 'text_image'), 'text-image-1');
  const a = C.addSection(SPEC, DEF, 'text', 1);
  assert.equal(C.newSectionId(SPEC, a.doc, 'text'), 'text-2');
  const spec = { ...SPEC, reserved_ids: [...SPEC.reserved_ids, 'quote-1'] };
  assert.equal(C.newSectionId(spec, DEF, 'quote'), 'quote-2');
  for (const t of Object.keys(SPEC.library)) {
    const id = C.newSectionId(SPEC, DEF, t);
    assert.match(id, /^[a-z][a-z0-9-]{1,31}$/, t);
    assert.ok(!RESERVED_IDS.includes(id), t);
  }
});

test('adding: every library type, below the top at the earliest, with its first layout and its starting words', () => {
  let doc = DEF;
  for (const t of Object.keys(SPEC.library)) {
    const r = C.addSection(SPEC, doc, t, 0);
    assert.equal(r.index, 1, 'never above the top');
    const s = r.doc.sections[1];
    assert.equal(s.type, t);
    assert.equal(s.show, 'all');
    assert.equal(s.layout, SPEC.layouts[t][0].id);
    assert.deepEqual(plain(s.content), SPEC.library[t].starter);
    doc = r.doc;
  }
  valid(doc);
  assert.equal(C.addSection(SPEC, DEF, 'hero'), null, 'a 0.2 type is never added');
  assert.equal(C.addSection(SPEC, DEF, 'nonsense'), null);
  // At most 20 library sections, 30 in all.
  let full = DEF;
  for (let i = 0; i < 20; i++) full = C.addSection(SPEC, full, 'text').doc;
  assert.equal(C.addSection(SPEC, full, 'text'), null);
  valid(full);
  const lines = said(C.sectionChanges(SPEC, DEF, C.addSection(SPEC, DEF, 'text_image', 2).doc));
  assert.deepEqual(lines, ['Added: Text and image, A new heading']);
});

test('duplicating: a copy just below, with a new id and the same words, show and layout', () => {
  const a = C.addSection(SPEC, DEF, 'quote', 3);
  const d = plain(a.doc);
  d.sections[3].layout = SPEC.layouts.quote[1].id;
  d.sections[3].show = 'phone';
  d.sections[3].content.quote = 'Best Saturday of the month.';
  const r = C.duplicateSection(SPEC, d, 3);
  assert.equal(r.index, 4);
  assert.equal(r.id, 'quote-2');
  const [x, y] = [r.doc.sections[3], r.doc.sections[4]];
  assert.deepEqual(plain({ ...y, id: x.id }), plain(x));
  valid(r.doc);
  assert.equal(C.duplicateSection(SPEC, DEF, 3), null, 'a 0.2 section is never duplicated');
});

test('deleting: only a library section, with every link to it in the same step', () => {
  for (let i = 0; i < DEF.sections.length; i++) assert.equal(C.deleteSection(SPEC, DEF, i), null, DEF.sections[i].type);
  const a = C.addSection(SPEC, DEF, 'text', 2);
  const b = C.addSection(SPEC, a.doc, 'cta', 3);
  const d = plain(b.doc);
  d.sections[2].content.heading = 'Our story';
  d.nav.links.push({ id: 'story', label: 'Story', target: '#text-1' });
  d.footer.columns[1].links.push({ id: 'story', label: 'Our story', target: '#text-1' });
  d.words['intro.big'] = d.words['intro.big'] + ' [Read our story](#text-1).';
  d.nav.banner.words = 'New: [our story](#text-1)';
  d.sections[3].content.target = '#text-1';
  valid(d);
  const col = d.footer.columns[1].title;
  const links = plain(C.linksTo(SPEC, d, 'text-1').map((l) => l.where));
  assert.deepEqual(links.slice(0, 3), ['Header', 'Footer › ' + col, 'The announcement banner']);
  assert.equal(links.length, 5);
  assert.ok(links.includes('Race the next sunset (its button)'));
  const r = C.deleteSection(SPEC, d, 2);
  assert.deepEqual(plain(r.links), links);
  assert.deepEqual(ids(r.doc), ids(DEF).slice(0, 2).concat(['cta-1'], ids(DEF).slice(2)));
  assert.ok(!r.doc.nav.links.some((l) => l.target === '#text-1'), 'the header link went');
  assert.ok(!r.doc.footer.columns[1].links.some((l) => l.target === '#text-1'), 'the footer link went');
  assert.equal(r.doc.words['intro.big'], DEF.words['intro.big'] + ' Read our story.', 'the words stay, unlinked');
  assert.equal(r.doc.nav.banner.words, 'New: our story');
  assert.equal(r.doc.sections[2].content.target, '#top', 'a button goes to the top');
  valid(r.doc);
  assert.deepEqual(said(C.sectionChanges(SPEC, d, r.doc)), ['Deleted: Text, Our story']);
});

test('the link picker: library sections are offered, and a link to a hidden section says so', () => {
  const a = C.addSection(SPEC, DEF, 'text', 2);
  const d = plain(a.doc);
  d.sections[2].content.heading = 'Our story';
  const t = C.targets(SPEC, true, d).map((x) => x.value);
  assert.ok(t.includes('#text-1'));
  assert.ok(!C.targets(SPEC, true, d).some((x) => x.value === 'window:signup'), 'sign-up only for a button');
  assert.ok(C.targets(SPEC, false, d, true).some((x) => x.value === 'window:signup'));
  assert.equal(C.checkTarget(SPEC, '#text-1', true, d), null);
  assert.ok(C.checkTarget(SPEC, '#text-9', true, d), 'a section that is not there');
  assert.equal(C.hiddenNote(SPEC, d, '#text-1'), null);
  d.sections.find((s) => s.type === 'reel').show = 'computer';
  assert.equal(C.hiddenNote(SPEC, d, '#reel'), 'Hidden with The reel (phones)');
  d.sections[2].show = 'none';
  assert.match(C.hiddenNote(SPEC, d, '#text-1'), /^Hidden with Our story: /);
});

test('the banner: off, waiting, showing and ended, in words', () => {
  const b = { on: true, words: 'Sign-up for January is open', tone: 'gold', starts: '2027-01-15', ends: '2027-01-20' };
  assert.equal(C.bannerStatus({ ...b, on: false }, '2027-01-16').state, 'off');
  assert.equal(C.bannerStatus({ ...b, words: ' ' }, '2027-01-16').state, 'off');
  assert.deepEqual(plain(C.bannerStatus(b, '2027-01-14')), { state: 'waiting', text: 'Starts Friday, January 15' });
  assert.equal(C.bannerStatus(b, '2027-01-15').state, 'showing', 'the first day counts');
  assert.equal(C.bannerStatus(b, '2027-01-20').state, 'showing', 'and the last');
  assert.deepEqual(plain(C.bannerStatus(b, '2027-01-21')), { state: 'ended', text: 'Ended on January 20' });
  assert.equal(C.bannerStatus({ ...b, starts: null, ends: null }, '2030-01-01').text, 'Showing now');
  const tone = C.build(SPEC, DEF).fields['/nav/banner/tone'];
  assert.deepEqual(plain(tone.choices.map((c) => C.choiceText(tone, c))), ['Gold', 'Coral', 'Night']);
});

test('a section with nothing to show says why it is not on the page', () => {
  const media = { photos: [{ id: 'p1' }], videos: [{ id: 'v1' }] };
  const photos = { id: 'photos-1', type: 'photos', content: { photos: ['gone'] } };
  assert.match(C.emptyReason(SPEC, photos, media), /^Not on the page/);
  assert.equal(C.emptyReason(SPEC, { ...photos, content: { photos: ['gone', 'p1'] } }, media), null);
  assert.match(C.emptyReason(SPEC, { id: 'video-1', type: 'video', content: { video: null } }, media), /^Not on the page/);
  assert.equal(C.emptyReason(SPEC, { id: 'video-1', type: 'video', content: { video: 'v1' } }, media), null);
  assert.equal(C.emptyReason(SPEC, photos, null), null, 'not known yet');
});

test('a structural change saves a second after the last one; typing keeps its own pace', () => {
  assert.equal(C.SOON_MS, 1000);
  const s = C.saver();
  s.change(0, true);
  assert.equal(s.due(), 1000);
  s.change(500, true);
  assert.equal(s.due(), 1500);
  s.sent(1500);
  s.change(2000);
  assert.equal(s.due(), 2000 + C.QUIET_MS);
});

test('library sections have their own group and fields, found by id; the model follows a reorder', () => {
  const a = C.addSection(SPEC, DEF, 'text_image', 2);
  const m = C.build(SPEC, a.doc);
  const g = m.byGroup['lib-text-image-1'];
  assert.ok(g, 'its group');
  assert.ok(g.fields.includes('lib:text-image-1.heading'));
  assert.deepEqual(plain(m.fields['lib:text-image-1.heading'].path), ['sections', 2, 'content', 'heading']);
  const moved = C.moveSection(SPEC, a.doc, 2, 5).doc;
  assert.deepEqual(plain(C.build(SPEC, moved).fields['lib:text-image-1.heading'].path), ['sections', 5, 'content', 'heading']);
  // A changed word in a moved section is one change, by section id.
  const d = plain(moved);
  d.sections[5].content.heading = 'Our story';
  const ch = C.changes(C.build(SPEC, d), a.doc, d);
  assert.ok(ch.some((c) => c.id === 'lib:text-image-1.heading'));
});

test('key order is not a change: a document back from the database (jsonb) against the default', () => {
  // jsonb orders an object's keys by length, then bytes; the default document is in the order it was written.
  const reorder = (v) => Array.isArray(v) ? v.map(reorder) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort((x, y) => x.length - y.length || (x < y ? -1 : 1)).map((k) => [k, reorder(v[k])])) : v;
  const back = reorder(DEF);
  assert.notEqual(JSON.stringify(back.lists), JSON.stringify(DEF.lists));
  assert.deepEqual(plain(C.changes(C.build(SPEC, back), DEF, back)), []);
  assert.equal(C.same({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 }), true);
  assert.equal(C.same([1, 2], [2, 1]), false, 'a list keeps its order');
});
