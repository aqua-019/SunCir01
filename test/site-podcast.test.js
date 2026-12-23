// Step 41: the podcast on the site: the Podcast section and the show's links (schema 10), the upgrade that adds them,
// the checks on them, what the server draws with links and with none, and Editor Mode's part. The link rule itself is in
// podcast.test.js; what the browser draws (the episodes, Listen to the winners, the winners' headphones) is in
// e2e/journeys/podcast.spec.js. Pure: no database, no network.
import { noEvening } from './fixtures/no-evening.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { render, showLinksOf } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';
import { upgrade, WORDS_41 } from '../lib/site/upgrade.js';
import { validate } from '../lib/site/schema.js';
import { WORDS, LISTS, SECTION_TYPES, browserWords, browserLists, specJson } from '../lib/site/spec.js';
import { SERVICE_IDS } from '../public/shared/podcast.js';
import { pageWindow } from './site-window.js';

const templates = loadTemplates();
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
const draw = (doc, opts = {}) => render(doc, 'home', { templates, today: '2026-12-22', ...opts });
const sectionOf = (html) => (/<section class="sec[^"]*" id="podcast"[\s\S]*?<\/section>/.exec(html) || [''])[0];
const THREE = [
  ['spotify', 'Spotify', 'https://open.spotify.com/show/1WvQhyGtuEg4itUPJBORzJ'],
  ['apple', 'Apple Podcasts', 'https://podcasts.apple.com/us/podcast/hodlcast/id1436249038'],
  ['youtube', 'YouTube', 'https://www.youtube.com/@sashahodder'],
];
const OLD_PAGE = 'https://sunset-circuit.com/podcast';
// A version saved under step 40: schema 9.
function nine(change = () => {}) {
  const d = { ...defaultDocument(), schema: 9 };
  for (const k of WORDS_41) delete d.words[k];
  delete d.lists.podcast;
  d.sections = d.sections.filter((s) => s.type !== 'podcast');
  d.footer.columns.flatMap((c) => c.links).find((l) => l.id === 'podcast').target = OLD_PAGE;
  change(d);
  return d;
}

test('the section is the eleventh fixed type, after the board, with the old site\'s words and its three links', () => {
  const d = defaultDocument();
  assert.equal(SECTION_TYPES.indexOf('podcast'), SECTION_TYPES.indexOf('board') + 1);
  assert.deepEqual(d.sections.find((s) => s.type === 'podcast'), { id: 'podcast', type: 'podcast', show: 'all', layout: 'standard' });
  assert.equal(d.words['podcast.title'], 'The Sunset Circuit Podcast');
  assert.equal(d.words['podcast.words'], 'Each episode is like an after-race cool-down session — relaxed, real, and full of insights you won\'t hear anywhere else.');
  assert.deepEqual(d.lists.podcast.map((s) => [s.service, s.label, s.url]), THREE);
  assert.deepEqual([...LISTS.podcast.item.service.choices], [...SERVICE_IDS]);
  assert.ok(!browserLists('home').includes('podcast'), 'drawn on the server: the page\'s own code is not sent them');
  for (const k of WORDS_41) assert.ok(WORDS[k], k);
  for (const k of ['board.listen', 'board.listen_to', 'podcast.listen', 'podcast.listen_to']) assert.ok(browserWords('home').includes(k), k);
  assert.equal(validate(d).ok, true);
});

test('schema 10: a schema 9 document takes the section after the board, its words, its links and the footer\'s link', () => {
  assert.equal(validate(nine()).ok, false, 'not the current schema');
  const old = nine();
  assert.deepEqual(upgrade(old), defaultDocument());
  assert.equal(old.schema, 9, 'the upgrade leaves its argument alone');
  assert.ok(!old.sections.some((s) => s.type === 'podcast'));
  // wherever the team has put the board, and whether or not it shows
  const moved = upgrade(nine((d) => { const b = d.sections.findIndex((s) => s.type === 'board'); d.sections.push({ ...d.sections.splice(b, 1)[0], show: 'none' }); }));
  assert.deepEqual(moved.sections.slice(-2).map((s) => [s.type, s.show]), [['board', 'none'], ['podcast', 'all']]);
  assert.equal(validate(moved).ok, true);
});

test('schema 10 keeps the team\'s own: words, links, a link that goes elsewhere, and 20 added sections', () => {
  const own = upgrade(nine((d) => {
    d.words['podcast.title'] = 'Our show'; d.words['hero.title'] = 'Our own title';
    d.lists.podcast = [];
    d.nav.links = [{ id: 'pod', label: 'Podcast', target: 'https://www.sunset-circuit.com/podcast/' }, { id: 'show', label: 'Podcast', target: 'https://example.com/podcast' }];
    d.footer.columns[0].links.push({ id: 'more', label: 'Podcast', target: 'https://sunset-circuit.com/podcast/3' });
    for (let i = 1; i <= 20; i += 1) d.sections.push({ id: `text-${i}`, type: 'text', show: 'all', layout: 'narrow', content: { kicker: '', heading: 'One', body: 'Words.' } });
  }));
  assert.equal(own.words['podcast.title'], 'Our show');
  assert.equal(own.words['hero.title'], 'Our own title');
  assert.deepEqual(own.lists.podcast, [], 'a list the team has emptied stays empty');
  assert.deepEqual(own.nav.links.map((l) => l.target), ['#podcast', 'https://example.com/podcast']);
  assert.equal(own.footer.columns[0].links.at(-1).target, 'https://sunset-circuit.com/podcast/3');
  assert.equal(own.sections.length, 31);
  assert.deepEqual(validate(own).errors, [], 'thirty sections before are thirty-one now, and pass');
});

test('the links are checked as the browser checks them: the place, its own hosts, https and no tracking', () => {
  const errs = (change) => { const d = defaultDocument(); change(d.lists.podcast, d); return validate(d).errors.map((e) => `${e.path} ${e.code}`); };
  assert.deepEqual(errs((l) => { l[0].url = 'https://www.youtube.com/@sashahodder'; }), ['/lists/podcast/0/url bad_link']);
  assert.deepEqual(errs((l) => { l[0].url += '?si=abc'; }), ['/lists/podcast/0/url bad_link']);
  assert.deepEqual(errs((l) => { l[1].url = 'http://podcasts.apple.com/us/podcast/x/id1'; }), ['/lists/podcast/1/url bad_link']);
  assert.deepEqual(errs((l) => { l[2].url = ''; }), ['/lists/podcast/2/url empty']);
  assert.deepEqual(errs((l) => { l[2].service = 'soundcloud'; }), ['/lists/podcast/2/service bad_choice'], 'the place\'s own error, once');
  assert.deepEqual(errs((l) => { l[2].label = ''; }), ['/lists/podcast/2/label empty']);
  assert.deepEqual(errs((l) => { l.push({ id: 'buzz', service: 'buzzsprout', label: 'Buzzsprout', url: 'https://www.buzzsprout.com/2500000' }); }), []);
  assert.deepEqual(errs((l) => { for (let i = 0; i < 4; i += 1) l.push({ ...l[0], id: `s${i}` }); }), ['/lists/podcast too_many']);
});

test('the server draws the words and each link with its glyph and its word, and leaves the episodes to the browser', () => {
  const html = noEvening(draw(defaultDocument())), sec = sectionOf(html);
  assert.ok(html.indexOf('id="board"') < html.indexOf('id="podcast"') && html.indexOf('id="podcast"') < html.indexOf('id="events"'));
  assert.match(sec, /^<section class="sec" id="podcast">/, 'shown');
  const links = [...sec.matchAll(/<li><a class="lk-icon lk-iconlink lk-worded" href="([^"]+)" rel="noopener noreferrer"><svg aria-hidden="true" viewBox="0 0 24 24"><use href="\/look\/social\/icons\.svg#([a-z]+)"\/><\/svg><span>([^<]+)<\/span><\/a><\/li>/g)];
  assert.deepEqual(links.map((m) => [m[2], m[3], m[1]]), [['spotify', ...THREE[0].slice(1)], ['applepodcasts', ...THREE[1].slice(1)], ['youtube', ...THREE[2].slice(1)]]);
  assert.match(sec, /<div class="pcast-b" data-sc="episodes" hidden>/, 'the episodes\' place, empty and hidden');
  assert.doesNotMatch(sec, /<script|<iframe|<img|<audio|<!--/, 'nothing of theirs, and no marker');
  assert.match(html, /<a href="#podcast">Podcast<\/a>/, 'the footer\'s link comes here');
  for (const page of ['gallery', 'pay']) assert.doesNotMatch(render(defaultDocument(), page, { templates }), /id="podcast"|lk-worded/, page);
  const all = read('public/look/social/icons.svg');
  for (const id of ['spotify', 'applepodcasts', 'youtube', 'headphones']) assert.ok(all.includes(`<symbol id="${id}"`), id);
});

test('with no link to the show the section waits hidden, and so does every link to it', () => {
  const none = defaultDocument();
  none.lists.podcast = [];
  none.words['intro.big'] = 'Hear [the winners](#podcast) talk.';
  const html = noEvening(draw(none)), sec = sectionOf(html);
  assert.match(sec, /^<section class="sec" id="podcast" data-sc-podcast hidden>/);
  assert.doesNotMatch(sec, /lk-iconlinks|Listen on/);
  assert.match(html, /<a href="#podcast" data-sc-podcast hidden>Podcast<\/a>/);
  assert.match(html, /Hear the winners talk\./, 'a link in a sentence keeps its words');
  // a link the rule refuses (a document changed by hand) is left out, not drawn
  const bad = defaultDocument();
  bad.lists.podcast = [{ id: 'x', service: 'spotify', label: 'X', url: 'javascript:alert(1)' }, { id: 'y', service: 'nowhere', label: 'Y', url: 'https://open.spotify.com/show/1' },
    { id: 'z', service: 'spotify', label: ' ', url: 'https://open.spotify.com/show/1' }];
  assert.deepEqual(showLinksOf(bad), []);
  assert.doesNotMatch(draw(bad), /javascript:/);
  // hidden by the team: neither the section nor a link to it
  const off = defaultDocument();
  off.sections.find((s) => s.type === 'podcast').show = 'none';
  assert.doesNotMatch(draw(off), /"#podcast"|id="podcast"/);
  const odd = defaultDocument(); odd.lists.podcast[0].label = 'Us "<b>here</b>"';
  assert.match(draw(odd), /<span>Us &quot;&lt;b&gt;here&lt;\/b&gt;&quot;<\/span>|<span>Us "&lt;b&gt;here&lt;\/b&gt;"<\/span>/);
});

test('in the Editor\'s frame the words and the row of links open their own fields', () => {
  const sec = sectionOf(draw(defaultDocument(), { preview: { frame: true } }));
  for (const k of ['podcast.kicker', 'podcast.title', 'podcast.words', 'podcast.on', 'podcast.latest']) assert.ok(sec.includes(`data-sc-key="${k}"`), k);
  assert.match(sec, /<ul class="lk-iconlinks pcast-on"[^>]* data-sc-key="\/lists\/podcast">/);
});

test('Editor Mode: the podcast\'s group and its links, checked in the server\'s words, and in the changes list', () => {
  const ctx = pageWindow();
  for (const f of ['editor-core.js', 'editor-tools.js']) vm.runInNewContext(read('public/admin/' + f), ctx);
  const C = ctx.SCEDITCORE, spec = plain(specJson()), doc = plain(defaultDocument()), m = C.build(spec, doc);
  assert.equal(m.byGroup['list-podcast'].label, 'Podcast links');
  assert.equal(m.byGroup['section-podcast'].anchor, '#podcast');
  assert.ok(m.byGroup['section-podcast'].links.includes('list-podcast'), 'the section says where its links are');
  assert.equal(m.fields['podcast.title'].group, 'section-podcast');
  assert.equal(m.fields['board.listen'].group, 'section-board');
  assert.equal(C.resolve(m, '/lists/podcast').group.id, 'list-podcast');
  const it = C.newItem(m.fields['/lists/podcast'].item, ['spotify']);
  assert.deepEqual(plain(it), { id: 'item', service: 'spotify', label: '', url: '' });
  assert.deepEqual(plain(C.checkDoc(spec, m, doc, doc)), []);
  const d = plain(doc); d.lists.podcast.push(plain(it)); d.lists.podcast[2].service = 'apple';
  assert.deepEqual(plain(C.checkDoc(spec, C.build(spec, d), d, doc)).map((e) => e.pointer), ['/lists/podcast/2/url', '/lists/podcast/3/label', '/lists/podcast/3/url']);
  assert.deepEqual(plain(C.changes(m, doc, d)).map((c) => [c.label, c.summary]), [['Podcast links', '1 link added, 1 changed']]);
  const urls = plain(C.checkUrls(spec, m, doc, null));
  for (const [, , url] of THREE) assert.ok(urls.includes(url), url);
});
