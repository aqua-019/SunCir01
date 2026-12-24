// Step 16's pure parts in the browser: the publish checklist ("Before you publish", SCEDITCORE.checklist, with the
// addresses the link check is asked about), the decision when someone else saved, published or discarded
// (SCEDITCORE.elsewhere), the banner's days in the changes list, and the help topics with their search (public/admin/
// help.js, SCHELP). The panels that draw them are tested in e2e/journeys/portal-help.spec.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { pageWindow } from './site-window.js';
import { specJson } from '../lib/site/spec.js';
import { defaultDocument } from '../lib/site/default.js';

const load = (file) => {
  const context = pageWindow(); // the shared globals the portal loads before Editor Mode
  vm.runInNewContext(readFileSync(new URL(file, import.meta.url), 'utf8'), context);
  return context;
};
const core = load('../public/admin/editor-core.js');
vm.runInNewContext(readFileSync(new URL('../public/admin/editor-tools.js', import.meta.url), 'utf8'), core);
const C = core.SCEDITCORE;
const H = load('../public/admin/help.js').SCHELP;
const plain = (v) => JSON.parse(JSON.stringify(v));
const SPEC = plain(specJson());
const DEF = plain(defaultDocument());
const TODAY = '2030-01-10';
const PHOTO = 'aaaaaaaa-0000-4000-8000-000000000001';
const VIDEO = 'aaaaaaaa-0000-4000-8000-000000000002';
const HIDDEN = 'aaaaaaaa-0000-4000-8000-000000000003';
const MEDIA = { photos: [{ id: PHOTO, kind: 'photo' }], videos: [{ id: VIDEO, kind: 'video' }] };
const SHARED = () => { const d = plain(DEF); d.meta.share_image = PHOTO; return d; };

// The checklist for a draft against a live version: the model is built from the draft, as Editor Mode builds it.
function list(doc, { pub = SHARED(), media = MEDIA, events = [], links } = {}) {
  return plain(C.checklist({ spec: SPEC, model: C.build(SPEC, doc), doc, pub, media, events, today: TODAY, links }));
}
const kinds = (r) => r.items.map((x) => `${x.kind} ${x.key.split(':')[0]}`);
const withSection = (doc, type, content, at = 3) => {
  const r = C.addSection(SPEC, doc, type, at);
  const s = r.doc.sections.find((x) => x.id === r.id);
  Object.assign(s.content, content);
  return { doc: r.doc, id: r.id };
};

test('the checklist: nothing changed, then a plain word change is all clear', () => {
  const same = list(SHARED());
  assert.equal(same.nothing, true);
  assert.deepEqual(same.items, []);

  const d = SHARED();
  d.words['hero.kicker'] = 'Beach fitness, every month';
  const r = list(d);
  assert.equal(r.nothing, false);
  assert.equal(r.clear, true);
  assert.deepEqual(r.items, []);
  assert.deepEqual(r.counts, { tick: 0, check: 0, info: 0 });
});

test('the checklist: the waiver needs a tick, and Fix it opens its words', () => {
  const d = SHARED();
  d.words['signup.step3.waiver.text'] += ' And the sea.';
  const r = list(d);
  assert.equal(r.clear, false);
  assert.deepEqual(kinds(r), ['tick waiver']);
  const w = r.items[0];
  assert.equal(w.title, 'The waiver changed');
  assert.match(w.text, /Everyone who signed up before keeps the waiver they accepted\./);
  assert.equal(w.where, 'The sign-up window › Step 3');
  assert.deepEqual(w.fix, { field: 'signup.step3.waiver.text', path: ['words', 'signup.step3.waiver.text'] });
});

test('the checklist: an empty library section and a picture not on the site are checks, with Fix it on the right field', () => {
  let { doc, id } = withSection(SHARED(), 'photos', { photos: [HIDDEN] });
  let r = list(doc);
  const empty = r.items.find((x) => x.key === `empty:${id}`);
  assert.equal(empty.kind, 'check');
  assert.equal(empty.text, 'Not on the page: none of its photos is on the site. Choose photos that are shown.');
  assert.deepEqual(empty.fix, { field: `lib:${id}.photos`, path: ['sections', 3, 'content', 'photos'] });
  assert.equal(r.items.filter((x) => x.key.startsWith('media:')).length, 0, 'a section not drawn says so once, not again for its photos');

  ({ doc, id } = withSection(SHARED(), 'video', {}));
  r = list(doc);
  assert.equal(r.items.find((x) => x.key === `empty:${id}`).text, 'Not on the page: choose a video that is on the site.');
  assert.equal(r.items.find((x) => x.key === `empty:${id}`).fix.field, `lib:${id}.video`);

  // A text-and-image section is drawn without its photo: the photo is the check.
  ({ doc, id } = withSection(SHARED(), 'text_image', { photo: HIDDEN }));
  r = list(doc);
  const pic = r.items.find((x) => x.key.startsWith('media:'));
  assert.equal(pic.kind, 'check');
  assert.equal(pic.text, 'A picture this draft uses is not on the site. It will not show until it is shown in Photos and video.');
  assert.deepEqual(pic.fix, { field: `lib:${id}.photo`, path: ['sections', 3, 'content', 'photo'] });

  // A video picked where a video goes, shown on the site: nothing to say. Hidden sections are not checked at all.
  ({ doc } = withSection(SHARED(), 'video', { video: VIDEO }));
  assert.deepEqual(list(doc).items, []);
  ({ doc, id } = withSection(SHARED(), 'photos', { photos: [HIDDEN] }));
  doc.sections.find((s) => s.id === id).show = 'none';
  assert.equal(list(doc).counts.check, 0);

  // While the media are not known, nothing is said about them.
  ({ doc } = withSection(SHARED(), 'photos', { photos: [HIDDEN] }));
  assert.equal(list(doc, { media: null }).counts.check, 0);
});

test('the checklist: a link to a hidden section is a check; to a section on one device, good to know', () => {
  const d = SHARED();
  d.sections.find((s) => s.id === 'reel').show = 'none';
  d.nav.links[2] = { id: d.nav.links[2].id, label: 'Reel', target: '#reel' };
  let r = list(d);
  const hidden = r.items.find((x) => x.key.startsWith('hidden:'));
  assert.equal(hidden.kind, 'check');
  assert.equal(hidden.text, 'A link goes to The reel, which is hidden, so the link is not shown.');
  assert.equal(hidden.fix.field, '/nav/links');
  assert.deepEqual(hidden.fix.path, ['nav', 'links', 2, 'target']);
  assert.match(hidden.where, /^Header and footer › .+ › Reel$/);

  d.sections.find((s) => s.id === 'reel').show = 'computer';
  r = list(d);
  const device = r.items.find((x) => x.key.startsWith('device:'));
  assert.equal(device.kind, 'info');
  assert.equal(device.text, 'Shows on computers only, with The reel.');
  assert.equal(r.clear, true, 'good to know never holds a publish up');

  // A link in words, to a library section with nothing to show.
  const e = withSection(SHARED(), 'photos', { photos: [HIDDEN] });
  e.doc.words['intro.big'] += ` See [the photos](#${e.id}).`;
  r = list(e.doc);
  const notOn = r.items.find((x) => x.key.startsWith('hidden:'));
  assert.equal(notOn.text, 'A link goes to Photos, which is not on the page, so the link is not shown.');
  assert.deepEqual(notOn.fix, { field: 'intro.big', path: ['words', 'intro.big'] });
});

test('the checklist: what the link check found, and the addresses it is asked about', () => {
  const d = SHARED();
  d.words['intro.big'] += ' See [a](https://missing.links.example/x), [b](https://ok.links.example/), [c](https://down.test/), [d](https://gone.test/), [e](https://slow.test/) and [a again](https://missing.links.example/x).';
  const model = C.build(SPEC, d);
  const urls = plain(C.checkUrls(SPEC, model, d, MEDIA));
  const own = plain(C.checkUrls(SPEC, C.build(SPEC, DEF), DEF, MEDIA));
  assert.ok(own.every((u) => /^https:\/\//.test(u)), 'the default document\'s own https links (the footer\'s) are asked about too');
  assert.deepEqual(urls.filter((u) => !own.includes(u)), ['https://missing.links.example/x', 'https://ok.links.example/', 'https://down.test/', 'https://gone.test/', 'https://slow.test/'], 'distinct, https only, in the page\'s order');
  assert.equal(urls.length, own.length + 5);
  const results = {
    'https://missing.links.example/x': { state: 'not_found' }, 'https://ok.links.example/': { state: 'ok' },
    'https://down.test/': { state: 'server_error' }, 'https://gone.test/': { state: 'no_such_site' }, 'https://slow.test/': { state: 'could_not_check' },
  };
  const r = list(d, { links: { state: 'done', results } });
  const said = r.items.filter((x) => x.key.startsWith('link:')).map((x) => [x.kind, x.text, x.url]);
  assert.deepEqual(said, [
    ['check', 'Not found: https://missing.links.example/x', 'https://missing.links.example/x'],
    ['check', 'The site had an error: https://down.test/', 'https://down.test/'],
    ['check', 'No such site: https://gone.test/', 'https://gone.test/'],
    ['info', 'Could not be checked: open it yourself to check.', 'https://slow.test/'],
  ], 'one line per address and place, none for a good link');
  assert.deepEqual(r.items.find((x) => x.key.startsWith('link:')).fix, { field: 'intro.big', path: ['words', 'intro.big'] });

  assert.equal(list(d, { links: { state: 'checking' } }).checking, true);
  const failed = list(d, { links: { state: 'failed' } });
  assert.equal(failed.notChecked, true);
  assert.equal(failed.clear, true, 'links not checked block nothing');

  // At most 40 addresses, and none from a section that is not drawn.
  const many = SHARED();
  many.words['intro.big'] = Array.from({ length: 45 }, (_, i) => `[l${i}](https://site${i}.example.com/)`).join(' ');
  assert.equal(C.checkUrls(SPEC, C.build(SPEC, many), many, MEDIA).length, 40);
  const lib = withSection(SHARED(), 'cta', { button: 'Go', target: 'https://hidden.example.com/' });
  lib.doc.sections.find((s) => s.id === lib.id).show = 'none';
  assert.deepEqual(plain(C.checkUrls(SPEC, C.build(SPEC, lib.doc), lib.doc, MEDIA)), own, 'the hidden section\'s button is not asked about');
});

test('the checklist: good to know about sharing, search, the banner and the look', () => {
  const d = plain(DEF);
  d.words['hero.kicker'] = 'Changed';
  let r = list(d, { pub: plain(DEF) });
  assert.deepEqual(kinds(r), ['info share']);
  assert.equal(r.items[0].text, 'Shared links will show without a picture.');
  assert.deepEqual(r.items[0].fix, { field: '/meta/share_image', path: ['meta', 'share_image'] });

  const s = SHARED();
  s.meta.pages.home.title = 'x'.repeat(61);
  s.meta.pages.gallery.description = 'y'.repeat(156);
  r = list(s);
  assert.deepEqual(r.items.map((x) => x.key), ['title:home', 'desc:gallery']);
  assert.equal(r.items[0].text, 'The home page\'s title is 61 characters: search results usually cut it after 60.');
  assert.equal(r.items[1].text, 'The gallery\'s description is 156 characters: search results usually cut it after 155.');
  assert.deepEqual(r.items[0].fix.path, ['meta', 'pages', 'home', 'title']);

  const b = SHARED();
  Object.assign(b.nav.banner, { on: true, words: 'Sign-up opens Friday', starts: '2030-01-15', ends: null });
  r = list(b);
  assert.equal(r.items[0].text, 'The banner is on but not showing: Starts Tuesday, January 15.');
  assert.deepEqual(r.items[0].fix, { field: '/nav/banner/starts', path: ['nav', 'banner', 'starts'] });
  Object.assign(b.nav.banner, { starts: null, ends: '2030-01-09' });
  r = list(b);
  assert.equal(r.items[0].text, 'The banner is on but not showing: Ended on January 9.');
  assert.equal(r.items[0].fix.field, '/nav/banner/ends');
  Object.assign(b.nav.banner, { ends: '2030-01-10' });
  assert.deepEqual(list(b).items, [], 'showing today: nothing to say');

  const l = SHARED();
  l.theme = { ...l.theme, id: 'graphite', water: false };
  r = list(l);
  assert.deepEqual(r.items.map((x) => [x.kind, x.text, x.fix]), [['info', 'The home page, the gallery and the pay page all change. Colours: Dusk → Graphite; Particle water: on → off.', { group: 'look' }]]);
});

test('the checklist: a required question new to sign-up while an event is open, and a question no longer asked', () => {
  const q = { id: 'shirt', label: 'T-shirt size', help: '', type: 'short', required: true, ask: 'signup', events: [] };
  const events = [
    { slug: 'jan19', name: 'January Circuit', date: '2030-01-19', status: 'open' },
    { slug: 'feb16', name: 'February Circuit', date: '2030-02-16', status: 'closed' },
    { slug: 'dec08', name: 'December Circuit', date: '2029-12-08', status: 'open' },
  ];
  const d = SHARED();
  d.forms.signup.questions = [q];
  let r = list(d, { events });
  assert.deepEqual(r.items.map((x) => [x.kind, x.key, x.text]), [['info', 'asked:shirt', '“T-shirt size” is a new required question. People who already signed up for January Circuit were not asked it.']]);
  assert.deepEqual(r.items[0].fix, { field: '/forms/signup/questions', path: ['forms', 'signup', 'questions', 0] });
  assert.deepEqual(list(d, { events: [] }).items, [], 'no event open: nobody was left out');
  d.forms.signup.questions = [{ ...q, events: ['feb16'] }];
  assert.deepEqual(list(d, { events }).items, [], 'asked only on an event not open');
  d.forms.signup.questions = [{ ...q, required: false }];
  assert.deepEqual(list(d, { events }).items, [], 'not required');

  const pub = SHARED();
  pub.forms.booking.questions = [{ id: 'group', label: 'How many in your group?', help: '', type: 'number', required: false, min: null, max: null }];
  r = list(SHARED(), { pub, events });
  assert.deepEqual(r.items.map((x) => [x.kind, x.text, x.fix]), [['info', '“How many in your group?” is no longer asked. Answers already given stay with their messages.', { group: 'form-booking' }]]);
});

test('the banner\'s days in the changes list: "Sunday, December 13", and "(nothing)" for no day', () => {
  const a = SHARED();
  const b = SHARED();
  Object.assign(b.nav.banner, { starts: '2026-12-13', ends: null });
  Object.assign(a.nav.banner, { starts: null, ends: '2026-12-20' });
  const lines = plain(C.changes(C.build(SPEC, b), a, b));
  const starts = lines.find((x) => x.id === '/nav/banner/starts');
  const ends = lines.find((x) => x.id === '/nav/banner/ends');
  assert.deepEqual([starts.before, starts.after], ['(nothing)', 'Sunday, December 13']);
  assert.deepEqual([ends.before, ends.after], ['Sunday, December 20', '(nothing)']);
});

test('two people: saved, published and discarded, with and without unsaved changes, and in another tab', () => {
  const clock = (iso) => `[${iso}]`;
  const known = { draftId: 'd1', draftAt: '2030-01-10 17:00:00+00', publishedId: 'p5' };
  const pub = { id: 'p5', number: 5, published_at: '2030-01-09T12:00:00Z', published_by: 'Morgan Tidewell' };
  const state = (draft, published = pub, discarded = null) => ({ draft, published, discarded });
  const draft = (at, extra = {}) => ({ id: 'd1', number: 7, updated_at: at, updated_by: 'Morgan Tidewell', ...extra });

  assert.equal(C.elsewhere(known, state(draft('2030-01-10 17:00:00+00')), false, null, clock), null, 'nothing new');
  assert.equal(C.elsewhere(known, state(draft('2030-01-10T17:00:00.000+00:00')), false, null, clock), null, 'the same moment, written another way');

  let r = plain(C.elsewhere(known, state(draft('2030-01-10 17:04:00+00')), false, null, clock));
  assert.deepEqual([r.kind, r.text, r.more, r.load, r.restart], ['saved', 'Morgan Tidewell saved the draft at [2030-01-10 17:04:00+00].', 'Their changes are in your editor now.', true, false]);
  assert.equal(C.elsewhere(known, state(draft('2030-01-10 17:04:00+00')), false, r.sig, clock), null, 'told once');
  r = plain(C.elsewhere(known, state(draft('2030-01-10 17:04:00+00')), true, null, clock));
  assert.deepEqual([r.text, r.more, r.load, r.restart], ['Morgan Tidewell saved the draft at [2030-01-10 17:04:00+00].', '', false, false]);
  r = plain(C.elsewhere(known, state(draft('2030-01-10 17:04:00+00', { updated_by_you: true })), false, null, clock));
  assert.deepEqual([r.who, r.text, r.more], ['You', 'You saved the draft in another tab at [2030-01-10 17:04:00+00].', 'Those changes are in your editor now.']);
  r = plain(C.elsewhere({ draftId: null, draftAt: null, publishedId: 'p5' }, state(draft('2030-01-10 17:04:00+00')), false, null, clock));
  assert.equal(r.kind, 'saved', 'a draft appeared where there was none');

  const p6 = { id: 'p6', number: 6, published_at: '2030-01-10 17:05:00+00', published_by: 'Morgan Tidewell' };
  r = plain(C.elsewhere(known, state(null, p6), false, null, clock));
  assert.deepEqual([r.kind, r.text, r.more, r.load, r.restart, r.number], ['published', 'Morgan Tidewell published version 6 at [2030-01-10 17:05:00+00].', '', true, false, 6]);
  r = plain(C.elsewhere(known, state(null, p6), true, null, clock));
  assert.deepEqual([r.more, r.load, r.restart], ['Your changes will start a new draft when you save, compared with version 6.', false, true]);
  r = plain(C.elsewhere(known, state(null, { ...p6, published_by_you: true }), false, null, clock));
  assert.equal(r.text, 'You published version 6 in another tab at [2030-01-10 17:05:00+00].');

  const gone = { id: 'd1', discarded_at: '2030-01-10 17:06:00+00', discarded_by: 'Morgan Tidewell' };
  r = plain(C.elsewhere(known, state(null, pub, gone), false, null, clock));
  assert.deepEqual([r.kind, r.text, r.load, r.restart], ['discarded', 'Morgan Tidewell discarded the draft at [2030-01-10 17:06:00+00].', true, false]);
  r = plain(C.elsewhere(known, state(null, pub, gone), true, null, clock));
  assert.deepEqual([r.more, r.restart], ['Your changes will start a new draft when you save, compared with version 5.', true]);
  r = plain(C.elsewhere(known, state(null, pub, { ...gone, discarded_by_you: true }), false, null, clock));
  assert.equal(r.text, 'You discarded the draft in another tab at [2030-01-10 17:06:00+00].');
  r = plain(C.elsewhere(known, state(null, null), true, null, clock));
  assert.equal(r.more, 'Your changes will start a new draft when you save, compared with the live site.');
});

test('help: at least sixteen topics, each a question with 2 to 6 steps and a real "Take me there"', () => {
  assert.ok(H.topics.length >= 16);
  const groups = Object.keys(C.build(SPEC, DEF).byGroup).concat(['arrange', 'history', 'search']);
  const ids = new Set();
  for (const t of H.topics) {
    assert.ok(!ids.has(t.id), `${t.id} is used once`);
    ids.add(t.id);
    assert.match(t.title, /\?$/, `${t.id}: a question`);
    assert.ok(t.steps.length >= 2 && t.steps.length <= 6, `${t.id}: 2 to 6 steps`);
    assert.ok(t.steps.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 200), `${t.id}: short steps`);
    assert.ok(Array.isArray(t.keywords) && t.keywords.length, `${t.id}: keywords`);
    const m = /^#editor(?:\/(.+))?$/.exec(t.go);
    const real = (m && (!m[1] || groups.includes(m[1])))
      || /^#media\/(home|reel|drone|gallery|upload)$/.test(t.go)
      || /^#(today|events|messages|media|email|team)$/.test(t.go);
    assert.ok(real, `${t.id}: ${t.go} is an address the portal opens`);
  }
  // The sixteen the step asks for, in order, with step 39's after the banner's, and step 41's.
  assert.deepEqual(plain(H.topics.map((t) => t.id)), ['words', 'find', 'photos', 'places', 'arrange', 'add', 'banner', 'social', 'sponsors', 'podcast', 'look', 'questions', 'waiver', 'phone', 'share', 'publish', 'undo', 'together', 'elsewhere']);
  assert.deepEqual(plain(H.FIRST), ['words', 'phone', 'publish']);
  for (const id of H.FIRST) assert.ok(H.byId(id), id);
  // What each group's "?" opens.
  assert.equal(H.topicFor('banner').id, 'banner');
  assert.equal(H.topicFor('look').id, 'look');
  assert.equal(H.topicFor('arrange').id, 'arrange');
  assert.equal(H.topicFor('history').id, 'undo');
  assert.equal(H.topicFor('window-signup').id, 'waiver');
  assert.equal(H.topicFor('form-booking').id, 'questions');
  assert.equal(H.topicFor('lib-text-1').id, 'add');
  assert.equal(H.topicFor('section-faq').id, 'words');
  assert.equal(H.topicFor('section-podcast').id, 'podcast');
  assert.equal(H.topicFor('list-podcast').id, 'podcast');
  for (const g of groups) assert.ok(H.topicFor(g), `${g} has a topic`);
});

test('help: "How do I change the look?" speaks of the four colour sets', () => {
  const look = H.byId('look');
  assert.equal(look.title, 'How do I change the look?');
  assert.equal(look.go, '#editor/look');
  const text = look.steps.join(' ');
  for (const name of ['Colours', 'colour sets', 'Dusk', 'Graphite', 'Sunrise', 'High contrast']) assert.ok(text.includes(name), name);
  assert.doesNotMatch(text, /Start Line|theme/i);
});

test('help: the search finds by title and keyword, ignoring case and accents', () => {
  const first = (q) => H.search(q)[0] && H.search(q)[0].id;
  assert.equal(first('banner'), 'banner');
  assert.equal(first('BANNÉR'), 'banner');
  assert.equal(first('announcement'), 'banner');
  assert.equal(first('waiver'), 'waiver');
  assert.equal(first('undo a publish'), 'undo');
  assert.equal(first('theme'), 'look');
  assert.equal(first('colour set'), 'look');
  assert.equal(first('Graphite'), 'look');
  assert.equal(first('sunrise'), 'look');
  assert.equal(first('Prices'), 'elsewhere');
  assert.equal(first('two of us'), 'together');
  assert.equal(H.search('').length, H.topics.length, 'nothing typed: every topic');
  assert.deepEqual(plain(H.search('zzzz')), []);
  assert.equal(H.fold('Éditer Ça'), 'editer ca');
});

// Step 23: the portal's own topics, with Editor Mode's, on the help screen (#help): the jobs the step names, each a
// question with 2 to 6 steps and a "Take me there" to a place the portal opens; one search over both.
test('help: the portal\'s topics, and one search over them and Editor Mode\'s', () => {
  const asked = ['checkin', 'paid', 'find-person', 'email-entrants', 'pass-again', 'results', 'claim', 'event-status', 'new-event', 'teammate', 'today'];
  asked.push('reply', 'hand', 'bookings', 'volunteers'); // step 26
  asked.push('numbers', 'activity'); // step 27
  asked.push('flyer'); // step 40
  asked.push('episode'); // step 41
  asked.push('record-payment', 'find-payment', 'refund', 'payments-file'); // step 49
  const ids = plain(H.portal.map((t) => t.id));
  for (const id of asked) assert.ok(ids.includes(id), `${id} is a portal topic`);
  assert.equal(H.all.length, H.portal.length + H.topics.length);
  assert.equal(new Set(H.all.map((t) => t.id)).size, H.all.length, 'no id twice, across both');
  for (const t of H.portal) {
    assert.match(t.title, /\?$/, `${t.id}: a question`);
    assert.ok(t.steps.length >= 2 && t.steps.length <= 6, `${t.id}: 2 to 6 steps`);
    assert.ok(t.steps.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 200), `${t.id}: short steps`);
    assert.ok(Array.isArray(t.keywords) && t.keywords.length, `${t.id}: keywords`);
    assert.match(t.go, /^#(today|events|new-event|team|payments|setup|bookings|numbers|activity|messages(\/(new|mine|bookings|volunteers|claims|contact|all))?)$/, `${t.id}: ${t.go} is an address the portal opens`);
    assert.equal(H.byId(t.id), t, `${t.id} is found by its id`);
  }
  // Step 40: the flyers' topic says what a preview shares, and that a PDF is not taken.
  const flyer = H.byId('flyer').steps.join(' ');
  for (const said of [/A PDF is not taken/, /the event, the date, the time and the price/, /live site too/]) assert.match(flyer, said);
  // Step 41: the episode's topic says where it shows, what an Apple link loses and what a preview shares.
  const episode = H.byId('episode').steps.join(' ');
  for (const said of [/YouTube, Spotify, Apple Podcasts or Buzzsprout/, /results are published/, /opens the show/, /live site too/]) assert.match(episode, said);
  // Editor Mode's panel searches its own topics; the help screen searches both.
  assert.deepEqual(plain(H.search('', 'all').map((t) => t.id)), plain(H.all.map((t) => t.id)));
  assert.equal(H.search('').length, H.topics.length);
  const first = (q) => H.search(q, 'all')[0] && H.search(q, 'all')[0].id;
  assert.equal(first('check in'), 'checkin');
  assert.equal(first('mark paid'), 'paid');
  assert.equal(first('pass code'), 'find-person');
  assert.equal(first('reset password'), 'teammate');
  assert.equal(first('claim'), 'claim');
  assert.equal(first('hand to'), 'hand');
  assert.equal(first('confirm volunteers'), 'volunteers');
  assert.equal(first('how many signed up'), 'numbers');
  assert.equal(first('who did what'), 'activity');
  assert.equal(first('flyer'), 'flyer');
  assert.equal(first('no flyer yet'), 'flyer');
  assert.equal(first('pdf'), 'flyer');
  assert.equal(first('winners'), 'episode');
  assert.equal(first('spotify'), 'episode');
  assert.equal(first('banner'), 'banner', 'Editor Mode\'s topics too');
  assert.equal(first('CHÉCK IN'), 'checkin', 'capitals and accents ignored');
  assert.ok(H.search('check in').every((t) => H.topics.includes(t)), 'Editor Mode\'s panel: its own topics only');
  assert.ok(!H.search('check in').some((t) => t.id === 'checkin'));
});

// Step 42: what somebody on the team would type for each of 0.7's tasks, and for each question the portal asks before
// it does something. staff-tasks.spec.js does the tasks themselves, on a phone.
test('help: the words the team would type find the topic that says how', () => {
  const first = (q) => H.search(q, 'all')[0]?.id;
  for (const [id, asked] of Object.entries({
    flyer: ['add a flyer', 'How do I add a flyer?', 'upload a flyer', 'delete flyer', 'remove a flyer', 'poster'],
    'record-payment': ['record a payment', 'record payment', 'record cash'],
    'find-payment': ['find a payment', 'receipt', 'How do I find a payment?'],
    refund: ['refund someone', 'refund', 'money back', 'give back'],
    'payments-file': ['download for the books', 'download the payments', 'accountant', 'bookkeeping'],
    paid: ['mark paid', 'mark a sign-up paid'],
    payments: ['dispute', 'payment to check'],
    episode: ['add the winners\u2019 episode', "add the winners' episode", "winners' podcast", 'podcast episode', 'remove the episode'],
    sponsors: ['add a sponsor', 'give a sponsor months', 'sponsor months', 'sponsor dates', 'sponsor draft', 'remove a sponsor'],
    social: ['change a social link', 'remove a social link', 'facebook group', 'instagram'],
    // the questions: staff's, then the owners'
    checkin: ['undo check in', 'undo all'],
    paid: ['mark unpaid', 'paid by mistake'],
    waitlist: ['offer a spot'],
    results: ['publish results', 'delete a result', 'wrong result', 'take results down', 'set a record', 'record by hand'],
    photos: ['photo', 'delete a photo', 'hide a photo', 'remove a photo', 'unfinished uploads'],
    'event-status': ['delete a draft event'],
    'email-entrants': ['stop a message', 'stop an email'],
    'pass-again': ['waiting passes'],
    payments: ['dealt with', 'paypal payment to check'],
    teammate: ['deactivate', 'reset password'],
    elsewhere: ['what can\u2019t I change'],
  })) for (const q of asked) assert.equal(first(q), id, q);
  assert.equal(H.fold('Winners\u2019 \u201cshow\u201d'), 'winners\' "show"');
});
