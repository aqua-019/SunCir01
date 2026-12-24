// public/admin/editor-core.js (window.SCEDITCORE): Editor Mode's pure parts, run here as the browser runs them, on the
// spec the portal gets from GET site and the default document. The fields built from the spec, the checks as a value is
// typed (counts, placeholders, plurals, marks, links), the changes list, ids made from names, undo and redo, when a save
// is due, and finding any text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { pageWindow } from './site-window.js';
import { specJson, WORDS } from '../lib/site/spec.js';
import { defaultDocument } from '../lib/site/default.js';
import { validate } from '../lib/site/schema.js';

const source = readFileSync(new URL('../public/admin/editor-core.js', import.meta.url), 'utf8');
const context = pageWindow(); // the shared globals the portal loads before Editor Mode
vm.runInNewContext(source, context);
vm.runInNewContext(readFileSync(new URL('../public/admin/editor-tools.js', import.meta.url), 'utf8'), context);
const C = context.SCEDITCORE;
// Values made in the script's own realm, compared as plain data.
const plain = (v) => JSON.parse(JSON.stringify(v));
// The spec as the portal receives it: JSON over the wire.
const SPEC = plain(specJson());
const DEF = plain(defaultDocument());
const model = () => C.build(SPEC, DEF);
const field = (m, id) => m.fields[id];

test('the fields come from the spec: every word once, the lists, the header and footer, sharing and search', () => {
  const m = model();
  assert.equal(m.groups.length, 43, "38, from step 13 the announcement banner, from step 14 the look, from step 15 the four forms, from step 39 the social links and the sponsors, from step 41 the podcast and its links, and from step 43 the design notes and their four lists gone");
  assert.equal(m.order.length, 621, "500, from step 13 the banner's five, from step 15 the forms' fifteen words and four question lists, from step 25 the waitlist's twenty-six words, and from step 28 four words more and one less, from step 37 five more and one less, and from step 39 a heading and the social links, and the sponsors with their seven words, from step 40 the flyers' six words, from step 41 the podcast's seven, the board's two and the show's links, and from step 43 without the design notes' twenty-six words, their two lists, and the six fields of the numbers and the design, and from step 46 five words more and ten less, from step 50 the pay page's sixteen, and from step 51 the sixty-one of paying in bitcoin");
  for (const k of ['header.menu', 'header.menu.close', 'footer.top']) assert.equal(m.fields[k].group, 'header-footer', k);
  assert.equal(m.fields['hero.board.see'].group, 'section-hero');
  assert.ok(!m.fields['hero.board.register'], 'the card\'s own Register is gone');
  for (const k of ['hero.board.days', 'hero.board.hours', 'hero.board.minutes', 'hero.board.seconds']) assert.equal(m.fields[k].group, 'section-hero', k);
  for (const k of ['lanes.first.next', 'lanes.beat.records', 'lanes.win.prize', 'lanes.win.leader']) assert.equal(m.fields[k].group, 'section-lanes', k);
  assert.ok(!m.fields['reel.drone.soon'], 'the drone\'s empty place is gone (step 46)');
  assert.ok(!m.fields['events.card.new'], 'the New tag\'s word, which did nothing, is gone');
  const words = Object.keys(SPEC.words);
  for (const k of words) assert.ok(m.fields[k], k);
  assert.equal(new Set(m.order).size, m.order.length, 'no field twice');
  for (const g of m.groups) for (const id of g.fields) assert.equal(m.fields[id].group, g.id, id);
  const ids = m.groups.map((g) => g.id);
  for (const id of ['page-home', 'section-hero', 'section-faq', 'window-signup', 'window-viewer', 'page-gallery', 'page-pay',
    'every-page', 'header-footer', 'list-faq', 'list-offers', 'sharing', 'media']) assert.ok(ids.includes(id), id);
  for (const id of ['/nav/register', '/nav/links', '/footer/columns', '/lists/faq', '/lists/prize/amount', '/meta/pages/home/title', '/meta/share_image', '/meta/robots']) {
    assert.ok(m.fields[id], id);
  }
  // Label, then where it shows.
  const hero = field(m, 'hero.title');
  assert.equal(hero.kind, 'rich');
  assert.equal(hero.max, 80);
  assert.ok(hero.label && hero.place, 'every field has a label and a place');
  for (const id of m.order) assert.ok(m.fields[id].label, id);
  assert.equal(field(m, '/meta/share_image').kind, 'media');
  assert.equal(field(m, '/meta/robots').kind, 'choice');
  assert.equal(C.choiceText(field(m, '/meta/robots'), ''), 'No, let search engines list it');
  assert.equal(field(m, 'gallery.title') ? field(m, 'gallery.title').page : 'gallery', 'gallery');
  assert.ok(words.length === Object.keys(WORDS).length);
});

test('a plural is two fields, shown as "With 1" and "With more than 1"', () => {
  const m = model();
  const one = field(m, 'signup.done.lead.one');
  const other = field(m, 'signup.done.lead.other');
  assert.equal(one.pair, 'signup.done.lead');
  assert.equal(one.pairRole, 'one');
  assert.equal(other.pair, 'signup.done.lead');
  assert.equal(other.pairRole, 'other');
  assert.equal(one.group, other.group);
  const g = m.byGroup[one.group].fields;
  assert.equal(g.indexOf('signup.done.lead.other'), g.indexOf('signup.done.lead.one') + 1, 'side by side');
  assert.equal(field(m, 'hero.title').pair, undefined);
});

test('a text field counts against its limit, gold near it, and says when it is over or empty', () => {
  const f = field(model(), 'hero.kicker');
  assert.equal(f.max, 80);
  assert.deepEqual(plain(C.check(SPEC, f, 'Jacksonville Beach', DEF.words['hero.kicker']).count), { n: 18, max: 80, near: false });
  assert.equal(C.check(SPEC, f, 'x'.repeat(72)).count.near, true, '90% of the limit');
  assert.equal(C.check(SPEC, f, 'x'.repeat(71)).count.near, false);
  assert.deepEqual(plain(C.check(SPEC, f, 'x'.repeat(81)).errors), ['This is longer than 80 characters.']);
  assert.deepEqual(plain(C.check(SPEC, f, '').errors), ['This cannot be empty.']);
  assert.deepEqual(plain(C.check(SPEC, f, 'one\ntwo').errors), ['Keep this to one line.']);
  assert.deepEqual(plain(C.check(SPEC, f, 'a\ttab').errors), ['This holds a character that cannot be shown, such as a tab.']);
  // Characters, not UTF-16 units: an emoji is one.
  assert.equal(C.check(SPEC, f, '🌅'.repeat(80)).errors.length, 0);
  assert.equal(C.chars('🌅🌅'), 2);
  const empty = Object.keys(SPEC.words).find((k) => SPEC.words[k].empty);
  if (empty) assert.deepEqual(plain(C.check(SPEC, field(model(), empty), '').errors), [], 'empty where the spec allows');
});

test('placeholders: one the spec does not allow is marked at once; one the original had and is gone gets a gentle note', () => {
  const m = model();
  const f = field(m, 'signup.done.lead.one');
  assert.deepEqual([...f.vars].sort(), ['date', 'event', 'n']);
  const def = DEF.words['signup.done.lead.one'];
  assert.deepEqual(plain(C.check(SPEC, f, def, def)), { errors: [], notes: [], count: { n: [...def].length, max: 120, near: false } });
  const bad = C.check(SPEC, f, 'See you at {event} on {place}', def);
  assert.deepEqual(plain(bad.errors), ['{place} cannot be used here. This can use {n}, {event}, {date}.']);
  const gone = C.check(SPEC, f, 'See you at {event}', def);
  assert.deepEqual(plain(gone.errors), [], 'allowed');
  assert.ok(gone.notes.some((n) => n === 'Without {date}, the event\'s date will no longer show here.'), plain(gone.notes).join(' | '));
  const none = field(m, 'hero.kicker');
  assert.deepEqual(plain(C.check(SPEC, none, 'Hi {name}').errors), ['{name} cannot be used here: this has no placeholders.']);
  assert.deepEqual(plain(C.placeholders('{a} {b} {a} {B} {}')), ['a', 'b']);
  assert.equal(C.varText('date'), 'the event\'s date');
});

test('rich text: marks must close, and links go only to the site\'s places or https://', () => {
  const f = field(model(), 'intro.big');
  assert.equal(f.kind, 'rich');
  assert.deepEqual(plain(C.check(SPEC, f, 'A **bold** and ==gold== line').errors), []);
  assert.deepEqual(plain(C.check(SPEC, f, 'A **bold line').errors), ['A ** for bold is not closed.']);
  assert.deepEqual(plain(C.check(SPEC, f, 'A ==gold line').errors), ['A == for gold is not closed.']);
  assert.deepEqual(plain(C.check(SPEC, f, 'Go [book](#book) or [the gallery](/gallery) or [out](https://example.com/x)').errors), []);
  assert.equal(C.check(SPEC, f, 'Go [there](javascript:alert(1))').errors.length, 1);
  assert.equal(C.check(SPEC, f, 'Go [there](http://example.com)').errors.length, 1);
  assert.equal(C.check(SPEC, f, 'Go [there](window:contact)').errors.length, 1, 'windows only in the header and footer');
  assert.equal(C.checkTarget(SPEC, 'window:contact', true), null);
  assert.equal(C.checkTarget(SPEC, '#book', false), null);
  assert.equal(C.checkTarget(SPEC, '#nowhere', false) !== null, true);
  assert.equal(C.checkTarget(SPEC, 'https://example.com', false), null);
  assert.match(C.checkTarget(SPEC, 'javascript:alert(1)', false), /^Only https:\/\/ addresses/);
  assert.match(C.checkTarget(SPEC, 'https://', false), /site name/);
  // The link picker's places: the home sections, the site's pages, and the windows where allowed.
  const t = plain(C.targets(SPEC, false));
  assert.ok(t.some((x) => x.value === '#book' && x.kind === 'section' && x.label === 'Book the Circuit: offers and the quote form'));
  assert.ok(t.some((x) => x.value === '/gallery' && x.kind === 'page'));
  assert.ok(!t.some((x) => x.kind === 'window'));
  assert.ok(plain(C.targets(SPEC, true)).some((x) => x.value === 'window:contact'));
});

test('the rich-text buttons: Bold and Gold wrap the selection, Link names it, Line break goes where the caret is', () => {
  assert.deepEqual(plain(C.wrap('Run the shore', 4, 13, '**', 'bold words')), { value: 'Run **the shore**', start: 6, end: 15 });
  assert.deepEqual(plain(C.wrap('Run', 3, 3, '==', 'gold words')), { value: 'Run==gold words==', start: 5, end: 15 });
  assert.deepEqual(plain(C.insertLink('Book next month', 5, 15, 'Book the Circuit', '#book')), { value: 'Book [next month](#book)', start: 5, end: 24 });
  assert.equal(C.insertLink('Book ', 5, 5, 'Book the Circuit', '#book').value, 'Book [Book the Circuit](#book)');
  assert.equal(C.insertLink('a [b] c', 0, 7, '', '#faq').value, '[a  b  c](#faq)', 'brackets in the words cannot break the link');
  assert.deepEqual(plain(C.insertBreak('one two', 3, 4)), { value: 'one\ntwo', start: 4, end: 4 });
});

test('numbers, switches, choices and the share picture are checked as what they are', () => {
  const m = model();
  const amount = field(m, '/lists/prize/amount');
  assert.equal(amount.kind, 'number');
  assert.deepEqual(plain(C.check(SPEC, amount, 1.5).errors), ['Enter a whole number.']);
  assert.equal(C.check(SPEC, amount, amount.min - 1).errors.length, 1);
  assert.deepEqual(plain(C.check(SPEC, amount, amount.min).errors), []);
  assert.deepEqual(plain(C.check(SPEC, field(m, '/meta/robots'), 'index').errors), ['Choose one.']);
  const share = field(m, '/meta/share_image');
  assert.deepEqual(plain(C.check(SPEC, share, null).errors), []);
  assert.deepEqual(plain(C.check(SPEC, share, '11111111-1111-4111-8111-111111111111').errors), []);
  assert.deepEqual(plain(C.check(SPEC, share, 'https://example.com/x.jpg').errors), ['Choose a photo, or none.']);
});

test('the whole document is checked before a save, and the validator\'s pointers lead to their fields', () => {
  const m = model();
  assert.deepEqual(plain(C.checkDoc(SPEC, m, DEF, DEF)), [], 'the default document has no problem');
  assert.equal(validate(DEF).ok, true);
  const doc = plain(DEF);
  doc.words['hero.kicker'] = 'x'.repeat(81);
  doc.lists.faq[0].items[0].q = '';
  const problems = plain(C.checkDoc(SPEC, m, doc, DEF));
  assert.ok(problems.some((p) => p.id === 'hero.kicker' && p.pointer === '/words/hero.kicker'));
  assert.ok(problems.some((p) => p.id === '/lists/faq'), JSON.stringify(problems));
  const server = validate(doc);
  assert.equal(server.ok, false);
  for (const e of server.errors) assert.ok(C.fieldOfPointer(m, e.path), `the server's ${e.path} has a field`);
  assert.equal(C.fieldOfPointer(m, '/words/hero.kicker').field.id, 'hero.kicker');
  const deep = C.fieldOfPointer(m, '/lists/faq/0/items/0/q');
  assert.equal(deep.field.id, '/lists/faq');
  assert.deepEqual(plain(deep.sub), [0, 'items', 0, 'q']);
  // A mark in the preview opens its field.
  assert.equal(C.resolve(m, 'hero.title').field.id, 'hero.title');
  assert.equal(C.resolve(m, '/lists/faq/0/items/1/q').field.id, '/lists/faq');
  assert.equal(C.resolve(m, 'no.such.key'), null);
});

test('the changes list compares by label, old and new side by side, with counts for lists', () => {
  const m = model();
  const doc = plain(DEF);
  doc.words['hero.kicker'] = 'Jacksonville Beach · first Saturday';
  doc.meta.robots = '';
  const faq = doc.lists.faq[0].items;
  faq.unshift({ id: 'dogs', q: 'Can I bring my dog?', a: 'Yes, on a leash.', tag: faq[0].tag });
  faq[1].q = 'What is the Sunset Circuit?';
  faq[2].a = faq[2].a + ' More.';
  const ch = plain(C.changes(m, DEF, doc));
  const kicker = ch.find((c) => c.id === 'hero.kicker');
  assert.deepEqual({ kind: kicker.kind, label: kicker.label, before: kicker.before, after: kicker.after },
    { kind: 'value', label: 'The small line above the big line', before: DEF.words['hero.kicker'], after: 'Jacksonville Beach · first Saturday' });
  const robots = ch.find((c) => c.id === '/meta/robots');
  assert.equal(robots.before, 'Yes, keep it out of search engines');
  assert.equal(robots.after, 'No, let search engines list it');
  const list = ch.find((c) => c.id === '/lists/faq');
  assert.equal(list.label, 'FAQ');
  assert.equal(list.summary, '1 question added, 2 changed');
  assert.equal(C.changeCount(ch), 1 + 1 + 3);
  assert.deepEqual(plain(C.changes(m, DEF, plain(DEF))), []);
  // Moving and removing are counted too.
  const moved = plain(DEF);
  moved.lists.faq[0].items = C.move(moved.lists.faq[0].items, 0, 1);
  moved.lists.offers.pop();
  const ch2 = plain(C.changes(m, DEF, moved));
  assert.equal(ch2.find((c) => c.id === '/lists/faq').summary, '2 moved');
  assert.equal(ch2.find((c) => c.id === '/lists/offers').summary, '1 offer removed');
});

test('a new item\'s id is made from its name: plain letters, unique in its list', () => {
  assert.equal(C.idFrom('Parking & Rides?', []), 'parking-rides');
  assert.equal(C.idFrom('Café au lait, olé', []), 'cafe-au-lait-ole');
  assert.equal(C.idFrom('Parking', ['parking', 'parking-2']), 'parking-3');
  assert.equal(C.idFrom('', []), 'item');
  assert.equal(C.idFrom('   ', ['item']), 'item-2');
  assert.equal(C.idFrom('A very long question that goes on and on past the limit', []).length <= 32, true);
  assert.match(C.idFrom('A very long question that goes on and on past the limit', []), /^[a-z0-9][a-z0-9-]*[a-z0-9]$/);
  const item = SPEC.lists.faq.item.items.item;
  const it = plain(C.newItem(item, ['item']));
  assert.equal(it.id, 'item-2');
  assert.equal(it.q, '');
  assert.equal(C.nameKey(item), 'q');
  assert.deepEqual(plain(C.move(['a', 'b', 'c'], 0, 2)), ['b', 'c', 'a']);
  assert.deepEqual(plain(C.move(['a', 'b', 'c'], 0, 5)), ['a', 'b', 'c']);
});

test('undo and redo: typing in one field is one step, another field starts another, and a new change clears redo', () => {
  const h = C.history(3);
  assert.equal(h.canUndo(), false);
  assert.equal(h.record('v0', 'hero.title'), true);
  assert.equal(h.record('v1', 'hero.title'), false, 'still typing in the same field');
  h.close();
  assert.equal(h.record('v1', 'hero.title'), true, 'left the field: a new step');
  assert.equal(h.record('v2', 'hero.kicker'), true);
  assert.equal(h.undo('v3'), 'v2');
  assert.equal(h.undo('v2'), 'v1');
  assert.equal(h.canRedo(), true);
  assert.equal(h.redo('v1'), 'v2');
  h.record('v2', 'faq');
  assert.equal(h.canRedo(), false, 'a new change after an undo clears redo');
  h.record('a', 'x'); h.record('b', 'y'); h.record('c', 'z');
  let n = 0;
  while (h.undo('now') !== null) n++;
  assert.equal(n, 3, 'at most the limit');
  assert.equal(h.undo('now'), null);
});

test('saving while typing: at most once every 20 seconds, then 3 seconds after the last change', () => {
  assert.equal(C.QUIET_MS, 3000);
  assert.equal(C.GAP_MS, 20000);
  const s = C.saver();
  assert.equal(s.due(), null, 'nothing to save');
  s.change(0);
  assert.equal(s.due(), 3000);
  // Someone types a key every half second for 45 seconds; the screen saves whenever a save is due.
  const saves = [];
  for (let t = 0; t <= 60000; t += 250) {
    if (t <= 45000 && t % 500 === 0) s.change(t);
    const due = s.due();
    if (due !== null && t >= due) { saves.push(t); s.sent(t); }
  }
  // The 20 seconds count from the first change the last save did not carry (20.5 s here), and the last save comes 3
  // seconds after the last key.
  assert.deepEqual(saves, [20000, 40500, 48000], JSON.stringify(saves));
  for (let i = 1; i < saves.length - 1; i++) assert.ok(saves[i] - saves[i - 1] >= 20000, 'never more often than every 20 seconds while typing');
  assert.equal(saves.at(-1), 45000 + 3000);
  assert.equal(s.dirty(), false);
  // A save that failed leaves what it carried unsaved.
  s.failed(61000);
  assert.equal(s.dirty(), true);
  assert.equal(s.due(), 64000);
  // A pause of more than 3 seconds saves at once after it.
  const p = C.saver();
  p.change(0); p.change(1000);
  assert.equal(p.due(), 4000);
});

test('find any text: values, labels and places, the lists, ignoring case and accents', () => {
  const m = model();
  const doc = plain(DEF);
  doc.words['hero.kicker'] = 'Jacksonville Beach · Café olé';
  const ids = (q) => plain(C.search(m, doc, q)).map((r) => r.id);
  assert.ok(ids('PUSHUPS').length > 0);
  assert.ok(ids('cafe OLE').includes('hero.kicker'), 'accents and case ignored');
  assert.ok(ids('café').includes('hero.kicker'));
  assert.ok(ids('register button header').includes('/nav/register'), 'by label');
  const faq = plain(C.search(m, doc, 'what is sunset circuit'));
  const hit = faq.find((r) => r.id === '/lists/faq');
  assert.ok(hit, 'the lists are searched');
  assert.deepEqual(hit.path, ['lists', 'faq', 0, 'items', 0, 'q']);
  assert.deepEqual(plain(C.search(m, doc, '   ')), []);
  assert.equal(C.search(m, doc, 'e', 5).length, 5, 'at most the limit');
  assert.equal(C.fold('Ünïcödé ÉTÉ'), 'unicode ete');
});

test('the look (step 14): its own group after the header and footer, and its changes read as one line each', () => {
  const m = model();
  const ids = m.groups.map((g) => g.id);
  const look = m.byGroup.look;
  assert.ok(look, 'the Look group');
  assert.equal(look.label, 'Look');
  assert.equal(look.part, 'look');
  assert.deepEqual(plain(look.fields), [], 'its controls are the cards and switches, not word fields');
  assert.ok(ids.indexOf('look') > ids.indexOf('header-footer'));
  assert.deepEqual(plain(SPEC.themes.map((t) => t.name)), ['Dusk', 'Graphite', 'Sunrise', 'High contrast']);
  assert.equal(look.linkLabel, 'Colours, motion, water and sound');
  for (const t of SPEC.themes) {
    assert.ok(t.line.length > 10, t.id);
    assert.equal(t.swatches.length, 5, t.id);
  }
  assert.deepEqual(plain(SPEC.switches.map((w) => w.label)), ['Motion', 'Particle water', 'Sound']);

  assert.deepEqual(plain(C.lookOf(DEF)), { id: 'dusk', motion: true, water: true, sound: true });
  assert.deepEqual(plain(C.lookOf({ theme: 'graphite' })), { id: 'dusk', motion: true, water: true, sound: true }, 'only the object counts');
  assert.equal(C.themeName(SPEC, 'sunrise'), 'Sunrise');
  assert.equal(C.themeName(SPEC, 'high-contrast'), 'High contrast');

  const doc = plain(DEF);
  doc.theme = { id: 'graphite', motion: true, water: false, sound: true };
  const lines = plain(C.changes(m, DEF, doc)).filter((c) => c.group === 'look');
  assert.deepEqual(lines.map((c) => c.label), ['Colours: Dusk → Graphite', 'Particle water: on → off']);
  for (const c of lines) {
    assert.equal(c.kind, 'line');
    assert.equal(c.groupLabel, 'Look');
  }
  const back = plain(doc);
  back.theme = { sound: false, id: 'dusk', water: true, motion: false };
  assert.deepEqual(plain(C.changes(m, doc, back)).filter((c) => c.group === 'look').map((c) => c.label),
    ['Colours: Graphite → Dusk', 'Motion: on → off', 'Particle water: off → on', 'Sound: on → off']);
  const hc = plain(DEF);
  hc.theme = { ...hc.theme, id: 'high-contrast' };
  assert.deepEqual(plain(C.lookChanges(SPEC, DEF, hc)).map((c) => c.label), ['Colours: Dusk → High contrast']);
  // Key order is never a change.
  const same = plain(DEF);
  same.theme = { sound: true, water: true, motion: true, id: 'dusk' };
  assert.deepEqual(plain(C.changes(m, DEF, same)), []);
  assert.equal(validate(doc).ok, true);
});
