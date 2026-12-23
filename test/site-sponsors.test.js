// Step 39: the sponsors, by tier and by month. The shared rules (public/shared/rules.js: the tiers' order, the two
// months, who is current, and whom an event thanks), the validator and the upgrade (schema 8: each Sponsors section's
// list moved to the site's one), what a section draws, what the page carries for the event cards and the board, and
// Editor Mode's group. Pure.
import { noEvening } from './fixtures/no-evening.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as R from '../public/shared/rules.js';
import { cleanLink } from '../public/shared/social.js';
import { validate } from '../lib/site/schema.js';
import { upgrade, WORDS_39, OLD_SPONSORS_PAGE } from '../lib/site/upgrade.js';
import { defaultDocument } from '../lib/site/default.js';
import { LISTS, LIBRARY, browserLists, browserWords, specJson } from '../lib/site/spec.js';
import { render, sponsorsIn, mediaIdsOf, mediaUsesOf } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { pageWindow, SHARED } from './site-window.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
const templates = loadTemplates();
const TODAY = '2030-01-10';
const draw = (doc, o = {}) => render(doc, 'home', { templates, today: TODAY, ...o });
const LOGO = '11111111-1111-4111-8111-111111111111', LOGO2 = '22222222-2222-4222-8222-222222222222';
const sp = (id, o = {}) => ({ id, name: id.toUpperCase(), logo: null, link: '', tier: '', from: null, to: null, ...o });
const section = (which = 'current', o = {}) => ({ id: 'sponsors-1', type: 'sponsors', show: 'all', layout: 'row', content: { kicker: '', heading: 'Thanks to', which }, ...o });
const docWith = (list, ...sections) => { const d = defaultDocument(); d.lists.sponsors = list; d.sections.push(...sections); return d; };
const part = (html) => { const at = html.indexOf('<section class="sec lib lib-sponsors'); return at < 0 ? '' : html.slice(at, html.indexOf('</section>', at)); };
const footerLink = (doc) => doc.footer.columns.flatMap((c) => c.links).find((l) => l.id === 'sponsors').target;

test('a sponsor has both months or neither, each a real one, the first no later than the last', () => {
  const code = (from, to) => { const p = R.monthsProblem(from, to); return p ? `${p.field} ${p.code}` : null; };
  assert.equal(code(null, null), null);
  assert.equal(code('', ''), null, 'the Editor\'s empty box');
  assert.equal(code('2027-01', '2027-01'), null, 'one month');
  assert.equal(code('2026-11', '2027-02'), null, 'over a year\'s end');
  assert.equal(code('2027-01', null), 'to one_month');
  assert.equal(code(null, '2027-01'), 'from one_month');
  assert.equal(code('2027-02', '2027-01'), 'to months_order');
  for (const bad of ['2027-13', '2027-00', '2027-1', '1999-01', '2027-01-01', 'January', 202701]) {
    assert.equal(code(bad, '2027-05'), 'from bad_month', String(bad));
    assert.equal(R.isMonth(bad), false, String(bad));
  }
});

test('tiers go founding, gold, silver, bronze, in kind, then none, each keeping the list\'s order', () => {
  assert.deepEqual(R.TIERS, ['founding', 'gold', 'silver', 'bronze', 'in_kind']);
  const list = [sp('a'), sp('b', { tier: 'in_kind' }), sp('c', { tier: 'gold' }), sp('d', { tier: 'founding' }), sp('e', { tier: 'gold' }), sp('f', { tier: 'silver' }), sp('g', { tier: 'bronze' }), sp('h')];
  assert.deepEqual(R.byTier(list).map((s) => s.id), ['d', 'c', 'e', 'f', 'g', 'b', 'a', 'h']);
  assert.equal(list[0].id, 'a', 'the list itself is left alone');
  assert.deepEqual(R.byTier(null), []);
});

test('an event thanks the sponsors whose months hold its day at the venue, and none without months', () => {
  const list = [sp('always'), sp('jan', { from: '2030-01', to: '2030-01' }), sp('season', { from: '2029-12', to: '2030-02', tier: 'gold' }), sp('feb', { from: '2030-02', to: '2030-02', tier: 'founding' })];
  const on = (event) => R.sponsorsOf(list, event).map((s) => s.id);
  assert.deepEqual(on({ event_date: '2030-01-31' }), ['season', 'jan'], 'the last day of the month, highest tier first');
  assert.deepEqual(on({ iso: '2030-02-01' }), ['feb', 'season'], 'the first day of the next');
  assert.deepEqual(on({ date: '2030-03-01' }), []);
  assert.deepEqual(on({}), [], 'an event with no date yet');
  assert.deepEqual(on(null), []);
  assert.deepEqual(R.sponsorsOf(undefined, { iso: '2030-01-01' }), []);
  // current: no months, or today's in New York, where the evening of January 31 is already February 1 in UTC
  const evening = new Date('2030-02-01T02:00:00Z');
  assert.equal(R.venueToday(evening), '2030-01-31');
  assert.deepEqual(list.filter((s) => R.isCurrent(s, R.venueToday(evening))).map((s) => s.id), ['always', 'jan', 'season']);
});

test('the browser has the same rules', () => {
  for (const k of ['TIERS', 'SPONSORS_MAX', 'isMonth', 'monthsProblem', 'hasMonths', 'inMonths', 'isCurrent', 'byTier', 'sponsorsOf']) assert.ok(k in SHARED.SCRULES, k);
});

test('the document: up to 40 sponsors, each field checked, and none to begin with', () => {
  assert.deepEqual(defaultDocument().lists.sponsors, []);
  assert.equal(LISTS.sponsors.max, 40);
  assert.ok(!browserLists('home').includes('sponsors'), 'drawn on the server');
  assert.ok(!('sponsors' in LIBRARY.sponsors.fields), 'a section has no list of its own');
  const errs = (list) => { const r = validate(docWith(list)); return r.ok ? [] : r.errors.map((e) => `${e.path} ${e.code}`); };
  const many = Array.from({ length: 41 }, (_, i) => sp('s' + i));
  assert.deepEqual(errs(many.slice(0, 40)), []);
  assert.deepEqual(errs(many), ['/lists/sponsors too_many']);
  assert.deepEqual(errs([sp('a', { tier: 'gold', from: '2027-01', to: '2027-03', logo: LOGO, link: 'https://example.com/a?page=2' })]), []);
  assert.deepEqual(errs([sp('a', { from: '2027-01' })]), ['/lists/sponsors/0/to one_month']);
  assert.deepEqual(errs([sp('a', { from: '2027-03', to: '2027-01' })]), ['/lists/sponsors/0/to months_order']);
  assert.deepEqual(errs([sp('a', { from: 'March', to: '2027-01' })]), ['/lists/sponsors/0/from bad_month']);
  assert.deepEqual(errs([sp('a', { tier: 'platinum' })]).length, 1);
  assert.deepEqual(errs([sp('a', { link: 'http://example.com' })]).length, 1, 'https only');
  assert.deepEqual(errs([sp('a', { logo: 'x' })]).length, 1);
  assert.deepEqual(errs([sp('a', { name: '' })]).length, 1);
  assert.deepEqual(errs([sp('a'), sp('a')]), ['/lists/sponsors/1/id duplicate_id']);
  const bad = validate(docWith([], section('everyone')));
  assert.deepEqual(bad.errors.map((e) => e.path), [`/sections/${defaultDocument().sections.length}/content/which`]);
});

// ---------------------------------------------------------------- the upgrade
const oldSection = (id, sponsors, o = {}) => ({ id, type: 'sponsors', show: 'all', layout: 'row', content: { kicker: 'K', heading: 'H ' + id, sponsors }, ...o });
function seven(...sections) {
  const d = { ...defaultDocument(), schema: 7 };
  for (const k of WORDS_39) delete d.words[k];
  delete d.lists.sponsors; delete d.lists.social;
  d.sections.push(...sections);
  return d;
}

test('the upgrade: with no Sponsors section, an empty list, and the footer\'s link as it was', () => {
  const up = upgrade(seven());
  assert.deepEqual(up, defaultDocument());
  assert.equal(footerLink(up), OLD_SPONSORS_PAGE);
});

test('the upgrade moves a section\'s own list into the site\'s, and the section draws the same', () => {
  const list = [{ id: 'beach', name: 'Beach Co', logo: LOGO, link: 'https://example.com/b' }, { id: 'dune', name: 'Dune', logo: null, link: '' }];
  const old = seven(oldSection('sponsors-1', list));
  const up = upgrade(old);
  assert.equal(validate(up).ok, true);
  assert.deepEqual(up.lists.sponsors, list.map((x) => ({ ...x, tier: '', from: null, to: null })), 'the same ids, no tier, no months');
  assert.deepEqual(up.sections.at(-1).content, { kicker: 'K', heading: 'H sponsors-1', which: 'current' });
  assert.equal(footerLink(up), '#sponsors-1', 'the footer\'s link goes to it');
  assert.deepEqual(old.sections.at(-1).content.sponsors, list, 'the upgrade leaves its argument alone');
  // One plain list with no heading of a tier, each tile as schema 7 drew it (its link now also says noopener).
  const media = { [LOGO]: { id: LOGO, kind: 'photo', url: '/media/b.jpg', thumb_url: '/media/thumbs/b.jpg', width: 400, height: 200, alt: '' } };
  const html = noEvening(part(draw(up, { media })));
  assert.equal(html.match(/<ul/g).length, 1);
  assert.doesNotMatch(html, /lib-tier|lib-rest|hidden|data-from/);
  assert.match(html, /<ul class="lib-logos" data-current><li><a class="lib-logo" href="https:\/\/example\.com\/b" rel="noopener noreferrer"><img src="\/media\/thumbs\/b\.jpg"[^>]* alt="Beach Co" width="400" height="200" loading="lazy" decoding="async"><\/a><\/li><li><div class="lib-logo"><span>Dune<\/span><\/div><\/li><\/ul>/);
});

test('the upgrade: a sponsor in two sections goes in once, another with its id gets its own, and nobody is lost', () => {
  const up = upgrade(seven(
    oldSection('sponsors-1', [{ id: 'a', name: 'Beach Co', logo: null, link: '' }, { id: 'b', name: 'Twice', logo: null, link: '' }, { id: 'c', name: 'Twice', logo: null, link: '' }], { show: 'none' }),
    oldSection('sponsors-2', [{ id: 'x', name: ' beach  co ', logo: LOGO, link: 'https://example.com/b' }, { id: 'a', name: 'Another', logo: null, link: '' }]),
  ));
  assert.deepEqual(up.lists.sponsors.map((x) => [x.id, x.name, x.logo, x.link]), [
    ['a', 'Beach Co', LOGO, 'https://example.com/b'], // what the first section's lacked, from the second's
    ['b', 'Twice', null, ''], ['c', 'Twice', null, ''], // two tiles in one section stay two
    ['a-2', 'Another', null, ''],
  ]);
  assert.equal(footerLink(up), '#sponsors-2', 'the first section the page draws');
  assert.equal(validate(up).ok, true);
  const crowd = (n, k) => Array.from({ length: n }, (_, i) => ({ id: k + i, name: k + ' ' + i, logo: null, link: '' }));
  assert.equal(upgrade(seven(oldSection('sponsors-1', crowd(16, 'p')), oldSection('sponsors-2', crowd(16, 'q')), oldSection('sponsors-3', crowd(16, 'r')))).lists.sponsors.length, 48,
    'more than the list may hold are all kept: the Editor asks for fewer before it saves');
});

test('the upgrade keeps the team\'s own: a list, a section\'s choice, a footer link somewhere else, and words', () => {
  const d = seven(oldSection('sponsors-1', []));
  d.lists.sponsors = [sp('own', { tier: 'gold' })];
  d.sections.at(-1).content = { kicker: '', heading: 'H', which: 'all' };
  d.footer.columns.flatMap((c) => c.links).find((l) => l.id === 'sponsors').target = '#board';
  d.words['sponsors.thanks'] = 'Brought to you by';
  const up = upgrade(d);
  assert.deepEqual(up.lists.sponsors, d.lists.sponsors);
  assert.equal(up.sections.at(-1).content.which, 'all');
  assert.equal(footerLink(up), '#board');
  assert.equal(up.words['sponsors.thanks'], 'Brought to you by');
  assert.deepEqual(upgrade(up), up, 'and once is enough');
});

// ---------------------------------------------------------------- the section
test('a section draws each tier under its heading, then those with none', () => {
  const html = part(draw(docWith([sp('plain'), sp('ag', { tier: 'silver' }), sp('one', { tier: 'founding' }), sp('au', { tier: 'gold' }), sp('kind', { tier: 'in_kind' }), sp('cu', { tier: 'bronze' })], section())));
  assert.deepEqual([...html.matchAll(/<h3 class="lib-tier-h">([^<]+)<\/h3>|<span>([A-Z]+)<\/span>/g)].map((m) => m[1] || m[2]),
    ['Founding partners', 'ONE', 'Gold partners', 'AU', 'Silver partners', 'AG', 'Bronze partners', 'CU', 'In-kind support', 'KIND', 'PLAIN']);
  assert.match(html, /<ul class="lib-logos lib-rest" data-current><li><div class="lib-logo"><span>PLAIN/);
});

test('current is by month; one about to start is there, hidden, for a page the CDN keeps; All is everyone', () => {
  const list = [sp('always'), sp('now', { from: '2030-01', to: '2030-01' }), sp('past', { from: '2029-11', to: '2029-12' }), sp('later', { from: '2030-06', to: '2030-08', tier: 'gold' })];
  const doc = docWith(list, section()), names = (h) => [...h.matchAll(/<li([^>]*)>.*?<span>([A-Z]+)<\/span>/g)].map((m) => m[2] + (/ hidden/.test(m[1]) ? ' (hidden)' : ''));
  assert.deepEqual(names(part(draw(doc))), ['ALWAYS', 'NOW']);
  assert.match(part(draw(doc)), /<li data-from="2030-01" data-to="2030-01"><div/);
  assert.deepEqual(names(part(draw(doc, { today: '2030-05-29' }))), ['ALWAYS']);
  const eve = part(draw(doc, { today: '2030-05-30' }));
  assert.deepEqual(names(eve), ['LATER (hidden)', 'ALWAYS']);
  assert.match(eve, /<div class="lib-tier" hidden><h3/, 'its tier\'s heading waits with it');
  const all = part(draw(docWith(list, section('all'))));
  assert.deepEqual(names(all), ['LATER', 'ALWAYS', 'NOW', 'PAST']);
  assert.doesNotMatch(all, /data-current| hidden/);
  assert.deepEqual(sponsorsIn(section(), doc, TODAY).map((x) => [x.sponsor.id, x.at, x.now]), [['always', 0, true], ['now', 1, true]]);
});

test('with nobody to thank, no section and no link to it', () => {
  const doc = docWith([sp('past', { from: '2029-11', to: '2029-12' })], section());
  doc.footer.columns.flatMap((c) => c.links).find((l) => l.id === 'sponsors').target = '#sponsors-1';
  const html = draw(doc);
  assert.equal(part(html), '');
  assert.doesNotMatch(html, /href="#sponsors-1"/);
  doc.lists.sponsors.push(sp('b'));
  assert.match(draw(doc), /href="#sponsors-1"/);
});

test('a logo\'s photo counts as used, by the sponsor\'s name; a name is text and a link is https, without its tracking part', () => {
  const doc = docWith([sp('a', { name: 'A <b> & Co', logo: LOGO, link: 'https://example.com/a?utm_source=x&page=2' }), sp('b', { logo: LOGO2 })], section());
  assert.ok(mediaIdsOf(doc).includes(LOGO) && mediaIdsOf(doc).includes(LOGO2));
  assert.deepEqual(mediaUsesOf(doc)[LOGO] || mediaUsesOf(doc).get?.(LOGO), ['the sponsor “A <b> & Co”']);
  const html = part(draw(doc));
  assert.match(html, /<a class="lib-logo" href="https:\/\/example\.com\/a\?page=2" rel="noopener noreferrer"><span>A &lt;b&gt; &amp; Co<\/span>/, 'a photo that is not shown now: the name');
  assert.deepEqual(cleanLink(' https://e.com/?utm_source=a&fbclid=b#top '), { url: 'https://e.com/#top', removed: true });
  assert.deepEqual(cleanLink('https://e.com/?id=1#a?b'), { url: 'https://e.com/?id=1#a?b', removed: false });
  assert.deepEqual(cleanLink('https://e.com/#a?utm_source=x'), { url: 'https://e.com/#a?utm_source=x', removed: false });
});

test('the page carries only the sponsors with months, for the event cards and the board', () => {
  const block = (html) => JSON.parse(html.match(/<script type="application\/json" id="sc-site">([\s\S]*?)<\/script>/)[1]);
  const media = { [LOGO]: { id: LOGO, kind: 'photo', url: '/media/b.jpg', thumb_url: '/media/thumbs/b.jpg', width: 400, height: 200, alt: '' } };
  const doc = docWith([sp('a'), sp('b', { from: '2030-01', to: '2030-03', tier: 'gold', logo: LOGO, link: 'https://example.com/b' }), sp('c', { from: '2030-02', to: '2030-02', logo: LOGO2 })]);
  assert.deepEqual(block(draw(doc, { media })).sponsors, [
    { name: 'B', tier: 'gold', from: '2030-01', to: '2030-03', link: 'https://example.com/b', logo: { src: '/media/thumbs/b.jpg', width: 400, height: 200 } },
    { name: 'C', tier: '', from: '2030-02', to: '2030-02' }]);
  assert.ok(!('sponsors' in block(draw(docWith([sp('a')])))), 'nothing extra on a site that gives no months');
  assert.ok(!('sponsors' in block(render(doc, 'gallery', { templates }))));
  for (const k of ['sponsors.thanks', 'sponsors.more']) assert.ok(browserWords('home').includes(k), k);
});

// ---------------------------------------------------------------- Editor Mode
test('Editor Mode: the Sponsors group, its checks, its lines, and why a section is not on the page', () => {
  const ctx = pageWindow();
  for (const f of ['editor-core.js', 'editor-tools.js']) vm.runInNewContext(read('public/admin/' + f), ctx);
  const C = ctx.SCEDITCORE, spec = plain(specJson()), doc = plain(docWith([sp('a')], section()));
  const m = C.build(spec, doc), g = m.byGroup['list-sponsors'];
  assert.equal(g.label, 'Sponsors');
  assert.equal(g.fields[0], '/lists/sponsors', 'the list first, then its words');
  assert.deepEqual(plain(g.fields.slice(1)), ['founding', 'gold', 'silver', 'bronze', 'in_kind'].map((t) => 'sponsors.tier.' + t).concat(['sponsors.thanks', 'sponsors.more']));
  for (const s of ['section-events', 'section-board']) assert.ok(m.byGroup[s].links.includes('list-sponsors'), s);
  assert.equal(C.resolve(m, '/lists/sponsors/0/name').group.id, 'list-sponsors', 'a tap on a tile');
  const which = m.fields['lib:sponsors-1.which'];
  assert.match(C.choiceText(which, 'current'), /^Current: /);
  assert.deepEqual(plain(C.newItem(m.fields['/lists/sponsors'].item, ['a'])), { id: 'item', name: '', logo: null, link: '', tier: '', from: null, to: null });

  const wrong = plain(doc); wrong.lists.sponsors.push(sp('b', { from: '2030-02', to: '2030-01' }), sp('c', { from: '2030-02' }));
  assert.deepEqual(plain(C.checkDoc(spec, C.build(spec, wrong), wrong, doc)).map((e) => e.pointer), ['/lists/sponsors/1/to', '/lists/sponsors/2/to']);
  assert.deepEqual(validate(wrong).errors.map((e) => e.path), ['/lists/sponsors/1/to', '/lists/sponsors/2/to'], 'as the server says');

  const events = [{ name: 'Beach Circuit', date: '2030-02-07', status: 'draft' }, { name: 'Dusk Dash', date: '2030-01-17', status: 'open' }, { name: 'June', date: '2030-06-15', status: 'open' }];
  assert.match(C.sponsorShows(sp('a'), events), /^No months: in the Sponsors section all year, and on no event\./);
  assert.equal(C.sponsorShows(sp('a', { from: '2030-01', to: '2030-02' }), events), 'Shows on Dusk Dash (January 17) and Beach Circuit (February 7, a draft).');
  assert.equal(C.sponsorShows(sp('a', { from: '2030-03', to: '2030-04' }), events), 'No event is in March 2030 to April 2030 yet. It will show on one you add there.');
  assert.equal(C.sponsorShows(sp('a', { from: '2030-03', to: '2030-03' }), null), 'Shows on the events in March 2030.');

  const s = doc.sections.at(-1);
  assert.equal(C.emptyReason(spec, s, null, doc), null);
  assert.match(C.emptyReason(spec, s, null, plain(docWith([]))), /nobody is in the Sponsors list yet/);
  const past = plain(docWith([sp('a', { from: '2020-01', to: '2020-02' })], section()));
  assert.match(C.emptyReason(spec, s, null, past), /no sponsor's months include today/);
  assert.equal(C.emptyReason(spec, { ...s, content: { ...s.content, which: 'all' } }, null, past), null);
});
