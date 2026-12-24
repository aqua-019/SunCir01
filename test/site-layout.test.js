// Step 13: the home page as the team arranges it. Schema 1 upgraded draws byte for byte as before; layouts and show add
// only classes; a hidden section is not drawn and nothing links to it; the library sections escape every word and
// leave out media that is not on the site; the banner follows its New York days on the server and in the browser
// alike; the share lines. Everything here is pure: no database, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { render, hiddenOf, bannerState, nyToday, mediaIdsOf, libraryParts } from '../lib/site/render.js';
import { hideLinks } from '../lib/site/rich.js';
import { loadTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';
import { upgrade } from '../lib/site/upgrade.js';
import { validate } from '../lib/site/schema.js';
import { LAYOUTS, LIBRARY_TYPES } from '../lib/site/spec.js';
import { handlePage } from '../lib/site/page.js';
import { arrangedDocument, librarySection } from './fixtures/arranged.js';
import { pageWindow, SHARED } from './site-window.js';

const templates = loadTemplates();
const draw = (doc, page = 'home', opts = {}) => render(doc, page, { templates, today: '2026-12-12', ...opts });
const V1 = JSON.parse(readFileSync(new URL('./fixtures/site-v1.json', import.meta.url), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));

const P = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
const VID = '55555555-5555-4555-8555-555555555555';
const IDS = { photos: P, video: VID };
function photo(id, i) {
  return { id, kind: 'photo', url: `https://abc.public.blob.vercel-storage.com/media/site/${i}.jpg`, thumb_url: `https://abc.public.blob.vercel-storage.com/media/site/${i}-thumb.jpg`, width: 1200, height: 800, alt: `Alt ${i}`, caption: `Caption ${i}`, note: null, date_label: 'Dec 19', credit: null, focus: null };
}
const MEDIA = Object.fromEntries(P.map((id, i) => [id, photo(id, i)]));
MEDIA[VID] = { id: VID, kind: 'video', url: 'https://abc.public.blob.vercel-storage.com/media/site/v.mp4', thumb_url: 'https://abc.public.blob.vercel-storage.com/media/site/v-poster.jpg', width: 1920, height: 1080, alt: null, caption: 'The reel', note: null, date_label: null, credit: null, focus: null, duration: 30 };

function sectionHtml(html, id) {
  const at = html.indexOf(`id="${id}"`);
  assert.ok(at > 0, `section ${id} is drawn`);
  const start = html.lastIndexOf('<section', at);
  return html.slice(start, html.indexOf('</section>', at) + 10);
}
function rootOf(html, id) {
  const at = html.indexOf(`id="${id}"`);
  return html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1);
}

/* ---------- the upgrade ---------- */

test('schema 1 (step 12\'s default, what production\'s version 1 started from) upgrades through schemas 2, 3 and 4 to the schema 5 default exactly', () => {
  assert.equal(V1.schema, 1);
  assert.deepEqual(upgrade(clone(V1)), defaultDocument());
  assert.deepEqual(V1.schema, 1, 'the upgrade leaves its argument alone');
  assert.equal(validate(upgrade(clone(V1))).ok, true);
});

test('schema 1 upgraded draws byte for byte as the default, on all three pages', () => {
  for (const page of ['home', 'gallery', 'pay']) assert.equal(draw(clone(V1), page), draw(defaultDocument(), page), page);
});

test('the upgrade: visible true is everywhere, false is hidden, each its first layout, the banner off; words untouched', () => {
  const v1 = clone(V1);
  v1.sections.find((s) => s.type === 'reel').visible = false;
  v1.words['hero.title'] = 'Changed <b>words</b>';
  const up = upgrade(v1);
  assert.equal(up.schema, 14);
  for (const s of up.sections) {
    assert.deepEqual(Object.keys(s).sort(), ['id', 'layout', 'show', 'type']);
    assert.equal(s.layout, LAYOUTS[s.type][0].id);
    assert.equal(s.show, s.type === 'reel' ? 'none' : 'all');
  }
  assert.deepEqual(up.nav.banner, { on: false, words: '', tone: 'gold', starts: null, ends: null });
  assert.equal(up.words['hero.title'], 'Changed <b>words</b>');
  assert.equal(validate(up).ok, true);
  assert.doesNotMatch(draw(up), /id="reel"/);
});

test('a schema 5 document goes through the upgrade unchanged', () => {
  const doc = arrangedDocument(IDS);
  assert.deepEqual(upgrade(clone(doc)), doc);
});

/* ---------- layouts and show ---------- */

test('each 0.2 section\'s first layout adds nothing; every other layout adds only l-<id> to the section\'s root', () => {
  const base = draw(defaultDocument());
  for (const [type, list] of Object.entries(LAYOUTS)) {
    if (LIBRARY_TYPES.includes(type)) continue;
    for (const l of list.slice(1)) {
      const doc = defaultDocument();
      doc.sections.find((s) => s.type === type).layout = l.id;
      const html = draw(doc);
      assert.match(html, new RegExp(`class="[^"]*\\bl-${l.id}\\b`), `${type} ${l.id}`);
      // take the class out, and the section stylesheet line, and the page is the default again
      const back = html.replace(new RegExp(` class="l-${l.id}"| l-${l.id}(?=[ "])`), '').replace(/<link rel="stylesheet" href="\/?sections\.css">\n?/, '');
      assert.equal(back, base, `${type} ${l.id} adds only its class and the stylesheet`);
    }
  }
});

test('show: phone and computer put sc-phone or sc-computer on the root; none leaves the section out', () => {
  const doc = defaultDocument();
  doc.sections.find((s) => s.type === 'reel').show = 'computer';
  doc.sections.find((s) => s.type === 'faq').show = 'phone';
  doc.sections.find((s) => s.type === 'crew').show = 'none';
  const html = draw(doc);
  assert.match(rootOf(html, 'reel'), /\bsc-computer\b/);
  assert.match(rootOf(html, 'faq'), /\bsc-phone\b/);
  assert.doesNotMatch(html, /id="crew"/);
  assert.deepEqual(hiddenOf(doc), { reel: 'computer', faq: 'phone', crew: 'none' });
});

test('the device classes are CSS only: phones up to 900 px, computers from 901 px', () => {
  const css = readFileSync(new URL('../public/sections.css', import.meta.url), 'utf8');
  assert.match(css, /@media ?\(max-width: ?900px\) ?\{[^}]*\.sc-computer ?\{ ?display: ?none/);
  assert.match(css, /@media ?\(min-width: ?901px\) ?\{[^}]*\.sc-phone ?\{ ?display: ?none/);
});

/* ---------- links to hidden sections ---------- */

test('no link to a section that is not drawn: header, footer, rich words and the templates\' own links', () => {
  for (const [type, anchor] of [['reel', 'reel'], ['board', 'board'], ['podcast', 'podcast'], ['crew', 'crew'], ['events', 'events'], ['faq', 'faq'], ['book', 'book'], ['lanes', 'lanes']]) {
    const doc = defaultDocument();
    doc.sections.find((s) => s.type === type).show = 'none';
    const html = draw(doc);
    assert.doesNotMatch(html, new RegExp(`href="#${anchor}"`), type);
    assert.equal(validate(doc).ok, true, 'a link to a hidden section is allowed in the document');
  }
});

test('a link to a section shown on one device carries the same device class', () => {
  const doc = defaultDocument();
  doc.sections.find((s) => s.type === 'crew').show = 'computer';
  const html = draw(doc);
  const links = html.match(/<a\b[^>]*href="#crew"[^>]*>/g) || [];
  assert.ok(links.length > 0);
  for (const a of links) assert.match(a, /\bsc-computer\b/, a);
});

test('hideLinks: a plain link is dropped, a link in words keeps its words, a device link gets the class', () => {
  const html = '<p>See <a class="lnk" href="#reel">the reel</a> now.</p><nav><a href="#reel">Reel</a><a href="#faq">FAQ</a></nav>';
  assert.equal(hideLinks(html, { reel: 'none' }), '<p>See the reel now.</p><nav><a href="#faq">FAQ</a></nav>');
  assert.equal(hideLinks(html, {}), html);
  const phone = hideLinks(html, { reel: 'phone' });
  // on the other device the words stay, without the link
  assert.match(phone, /<a class="lnk sc-phone" href="#reel">the reel<\/a><span class="sc-computer">the reel<\/span>/);
  assert.match(phone, /<nav><a class="sc-phone" href="#reel">Reel<\/a>/);
});

test('site.js hides links with the server\'s own rule (public/shared/rich.js, window.SCRICH)', () => {
  const window = pageWindow();
  vm.runInNewContext(readFileSync(new URL('../public/site.js', import.meta.url), 'utf8'), { window, document: { getElementById: () => null, querySelector: () => null }, console }, { filename: 'site.js' });
  const B = window.SCSITE.render.hideLinks;
  assert.equal(B, SHARED.SCRICH.hideLinks);
  const cases = [
    ['<a class="lnk" href="#reel">x <b>y</b></a>', { reel: 'none' }],
    ['<a class="lnk" href="#reel">x</a> and <a href="#reel" title="t">y</a>', { reel: 'computer' }],
    ['<a href="#text-1">Our story</a><a href="#faq">f</a>', { 'text-1': 'phone', faq: 'none' }],
    ['<a href="https://example.com/#reel">out</a><a href="#reel2">no</a>', { reel: 'none' }],
    ['<a href="#top">top</a>', {}],
  ];
  for (const [html, hidden] of cases) assert.equal(B(html, hidden), hideLinks(html, hidden), html);
});

/* ---------- #<id> targets ---------- */

test('#<id> targets: a 0.2 anchor or a library section in the same document; anything else is refused', () => {
  const doc = arrangedDocument(IDS);
  doc.words['intro.big'] = doc.words['intro.big'] + ' [Our story](#text-1)';
  assert.deepEqual(validate(doc).errors, []);
  doc.nav.links[0].target = '#text-1';
  assert.deepEqual(validate(doc).errors, []);
  doc.nav.links[0].target = '#nowhere';
  assert.ok(validate(doc).errors.some((e) => e.path === '/nav/links/0/target'));
  const html = draw(arrangedDocument(IDS), 'home', { media: MEDIA });
  assert.match(html, /id="text-1"/);
});

/* ---------- the library sections ---------- */

test('the everything page validates and draws each library type once, with its heading as an h2', () => {
  const doc = arrangedDocument(IDS);
  assert.deepEqual(validate(doc).errors, []);
  const html = draw(doc, 'home', { media: MEDIA });
  for (const type of LIBRARY_TYPES) {
    const s = sectionHtml(html, doc.sections.find((x) => x.type === type).id);
    assert.match(s, new RegExp(`\\blib-${type.replace('_', '-')}\\b|\\blib\\b`), type);
    if (type !== 'quote') assert.match(s, /<h2\b/, type);
  }
  assert.match(html, /<link rel="stylesheet" href="sections\.css">/);
  assert.match(draw(doc, 'gallery', { media: MEDIA }), /<link rel="stylesheet" href="\/sections\.css">/);
});

test('hostile words in a library section are text, never markup', () => {
  const doc = defaultDocument();
  const s = librarySection('text', IDS);
  s.content.kicker = '"><script>alert(1)</script>';
  s.content.heading = '<img src=x onerror=alert(1)>';
  s.content.body = '<b>bold?</b> [x](javascript:alert(1)) **real bold**';
  doc.sections.splice(2, 0, s);
  const html = draw(doc);
  const sec = sectionHtml(html, 'text-1');
  assert.doesNotMatch(sec, /<script>|<img|href="javascript/);
  assert.match(sec, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(sec, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(sec, /<strong>real bold<\/strong>|<b>real bold<\/b>/);
  assert.ok(validate(doc).errors.some((e) => e.path.startsWith('/sections/2/content/body')), 'the validator refuses the javascript: link');
});

test('media that is missing, hidden or not ready is left out; a section with nothing to show is not drawn', () => {
  const doc = arrangedDocument(IDS);
  const none = draw(doc, 'home', { media: {} });
  assert.doesNotMatch(none, /id="photos-1"/, 'photos with no photo on the site');
  assert.doesNotMatch(none, /id="video-1"/, 'a video section with no video');
  assert.match(rootOf(none, 'text-image-1'), /\blib-solo\b/, 'text and image without its photo is text alone');
  assert.match(none, /id="quote-1"/);
  doc.sections.find((s) => s.id === 'quote-1').layout = 'photo';
  const q = draw(doc, 'home', { media: {} });
  assert.doesNotMatch(rootOf(q, 'quote-1'), /\bl-photo\b/, 'With photo without a photo draws as Large');
  assert.match(rootOf(draw(doc, 'home', { media: MEDIA }), 'quote-1'), /\bl-photo\b/);
  // two photos of four are on the site: those two show
  const some = draw(arrangedDocument(IDS), 'home', { media: { [P[0]]: MEDIA[P[0]], [P[1]]: MEDIA[P[1]] } });
  const ph = sectionHtml(some, 'photos-1');
  assert.equal((ph.match(/<img\b/g) || []).length, 2);
  assert.equal(libraryParts(doc.sections.find((s) => s.id === 'photos-1'), {}), null);
});

test('photos carry their alt text, open the viewer, and videos have a poster and preload="metadata"', () => {
  const html = draw(arrangedDocument(IDS), 'home', { media: MEDIA });
  const ti = sectionHtml(html, 'text-image-1');
  assert.match(ti, /alt="Alt 0"/);
  assert.match(ti, /src="https:\/\/abc\.public\.blob\.vercel-storage\.com\/media\/site\/0-thumb\.jpg"|src="https:\/\/abc\.public\.blob\.vercel-storage\.com\/media\/site\/0\.jpg"/);
  assert.match(ti, /<button type="button" class="ph lk-media" data-light="m:11111111-1111-4111-8111-111111111111">/);
  const v = sectionHtml(html, 'video-1');
  assert.match(v, /preload="metadata"/);
  assert.match(v, /poster="https:\/\/abc\.public\.blob\.vercel-storage\.com\/media\/site\/v-poster\.jpg"/);
  assert.deepEqual(mediaIdsOf(arrangedDocument(IDS)).sort(), [...P, VID].sort());
});

test('the CTA\'s window:signup button opens sign-up and follows the featured event; nowhere else may use it', () => {
  const doc = arrangedDocument(IDS);
  const cta = sectionHtml(draw(doc, 'home', { media: MEDIA }), 'cta-1');
  assert.match(cta, /<button type="button" class="lk-btn lk-ledge lk-48" data-sc-open="reg" data-sc-feat>Register<\/button>/);
  const bad = arrangedDocument(IDS);
  bad.nav.links[0].target = 'window:signup';
  assert.ok(validate(bad).errors.some((e) => e.path === '/nav/links/0/target'));
});

/* ---------- the banner ---------- */

test('bannerState: off, waiting before its first day, showing on both days inclusive, ended after the last', () => {
  const b = { on: true, words: 'Hello', tone: 'gold', starts: '2026-12-15', ends: '2026-12-20' };
  assert.equal(bannerState({ ...b, on: false }, '2026-12-16'), 'off');
  assert.equal(bannerState({ ...b, words: '  ' }, '2026-12-16'), 'off');
  assert.equal(bannerState(b, '2026-12-14'), 'waiting');
  assert.equal(bannerState(b, '2026-12-15'), 'showing');
  assert.equal(bannerState(b, '2026-12-20'), 'showing');
  assert.equal(bannerState(b, '2026-12-21'), 'ended');
  assert.equal(bannerState({ ...b, starts: null, ends: null }, '2030-01-01'), 'showing');
});

test('the banner\'s day is the New York day, at both edges of midnight there, on the server and in site.js alike', () => {
  const R = SHARED.SCRULES; // what site.js reads in a browser
  const moments = ['2026-12-20T04:59:59Z', '2026-12-20T05:00:00Z', '2026-07-01T03:59:59Z', '2026-07-01T04:00:00Z', '2026-03-08T06:59:59Z', '2026-03-08T07:00:00Z'];
  const days = ['', '2026-03-07', '2026-03-08', '2026-06-30', '2026-07-01', '2026-12-19', '2026-12-20'];
  for (const m of moments) {
    const at = new Date(m);
    assert.equal(nyToday(at), R.venueToday(at), m);
    for (const starts of days) for (const ends of days) {
      if (starts && ends && ends < starts) continue;
      const today = nyToday(at);
      const server = bannerState({ on: true, words: 'x', starts: starts || null, ends: ends || null }, today);
      assert.equal(server === 'showing', R.bannerShows(starts, ends, today), `${m} ${starts}..${ends}`);
    }
  }
});

test('the banner is drawn on the home page and the gallery, never on the pay page; hidden until its first day', () => {
  const doc = defaultDocument();
  doc.nav.banner = { on: true, words: 'Sign-up for **Saturday** is open. [See the events](#events)', tone: 'coral', starts: '2026-12-10', ends: '2026-12-13' };
  for (const page of ['home', 'gallery']) {
    const html = draw(doc, page);
    assert.match(html, /<div class="sc-banner t-coral" role="note" data-sc-banner data-starts="2026-12-10" data-ends="2026-12-13"><p class="sc-banner-in">Sign-up for <strong>Saturday<\/strong>|<b>Saturday<\/b>/, page);
  }
  assert.doesNotMatch(draw(doc, 'pay'), /sc-banner/);
  assert.match(draw(doc, 'home', { today: '2026-12-09' }), /data-sc-banner[^>]*hidden>/);
  assert.doesNotMatch(draw(doc, 'home', { today: '2026-12-14' }), /sc-banner/);
});

test('with the banner off the pages are the default\'s exactly; its words are checked as one line of bold and links', () => {
  const doc = defaultDocument();
  doc.nav.banner = { on: false, words: 'Draft words kept while off', tone: 'night', starts: null, ends: null };
  for (const page of ['home', 'gallery', 'pay']) assert.equal(draw(doc, page), draw(defaultDocument(), page));
  const bad = defaultDocument();
  bad.nav.banner = { on: true, words: 'A ==highlight== here', tone: 'gold', starts: '2026-12-20', ends: '2026-12-19' };
  const codes = validate(bad).errors.map((e) => e.path + ' ' + e.code);
  assert.ok(codes.includes('/nav/banner/words bad_mark'), codes.join());
  assert.ok(codes.includes('/nav/banner/ends ends_before_starts'), codes.join());
  bad.nav.banner = { on: true, words: '', tone: 'gold', starts: null, ends: null };
  assert.ok(validate(bad).errors.some((e) => e.path === '/nav/banner/words'));
  bad.nav.banner = { on: true, words: 'Two\nlines', tone: 'gold', starts: null, ends: null };
  assert.ok(validate(bad).errors.some((e) => e.path === '/nav/banner/words'));
});

/* ---------- search and sharing ---------- */

test('the share lines: og:type, og:site_name, og:title, og:description, og:image when there is a picture', () => {
  const html = draw(defaultDocument(), 'home', { shareImage: 'https://abc.public.blob.vercel-storage.com/media/site/s.jpg' });
  assert.match(html, /<meta property="og:type" content="website">/);
  assert.match(html, /<meta property="og:site_name" content="[^"]+">/);
  assert.match(html, /<meta property="og:title" content="Sunset Circuit · Fitness on the sand at Jacksonville Beach">/);
  assert.match(html, /<meta property="og:description" content="[^"]+">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/abc\.public\.blob\.vercel-storage\.com\/media\/site\/s\.jpg">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  const plain = draw(defaultDocument(), 'gallery');
  assert.doesNotMatch(plain, /og:image/);
  assert.match(plain, /<meta name="twitter:card" content="summary">/);
  const doc = defaultDocument();
  doc.meta.pages.home.title = 'A "quoted" <title>';
  assert.match(draw(doc), /<meta property="og:title" content="A &quot;quoted&quot; &lt;title&gt;">/);
});

/* ---------- api/page.js: the media read ---------- */

const req = (path) => new Request('https://sunset-circuit.test' + path);
function logger() { const lines = []; const log = (...a) => lines.push(a); log.lines = lines; return log; }

test('page.js reads the media the published document names, once, and draws them', async () => {
  const asked = [];
  const doc = arrangedDocument(IDS);
  const rows = Object.values(MEDIA).map((m) => ({ ...m, file_url: m.url }));
  const res = await handlePage(req('/api/page?p=home'), { read: async () => ({ number: 3, doc, share_image_url: null }), readMedia: async (ids) => { asked.push(ids); return rows; }, log: logger() });
  assert.equal(res.status, 200);
  assert.equal(asked.length, 1);
  assert.deepEqual([...asked[0]].sort(), [...P, VID].sort());
  assert.equal(res.headers.get('vercel-cdn-cache-control'), 'public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400');
  assert.match(await res.text(), /id="photos-1"/);
});

test('the media read fails: the page draws without them, logs a code, and is kept a minute only', async () => {
  const log = logger();
  const doc = arrangedDocument(IDS);
  const res = await handlePage(req('/api/page?p=home'), { read: async () => ({ number: 3, doc, share_image_url: null }), readMedia: async () => { const e = new Error('nope'); e.code = 'PGRST301'; throw e; }, log });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('vercel-cdn-cache-control'), 'public, max-age=60');
  const html = await res.text();
  assert.doesNotMatch(html, /id="photos-1"/);
  assert.match(html, /id="text-1"/);
  assert.deepEqual(log.lines.map((l) => l[0]), ['site_media_unreadable']);
  assert.ok(log.lines.every((l) => l.every((x) => typeof x !== 'string' || !/example|@/.test(x))));
});

test('no media named, no media read', async () => {
  let asked = 0;
  const res = await handlePage(req('/api/page?p=home'), { read: async () => ({ number: 3, doc: defaultDocument(), share_image_url: null }), readMedia: async () => { asked++; return []; }, log: logger() });
  assert.equal(res.status, 200);
  assert.equal(asked, 0);
});

test('step 30: the library in the 0.6 kit: media cards with glass caption pills, a play pill, the two buttons, wells', () => {
  const html = draw(arrangedDocument(IDS, { layouts: { cta: 'quiet' } }), 'home', { media: MEDIA });
  const photos = sectionHtml(html, 'photos-1');
  assert.match(photos, /<p class="lk-kicker">Moments<\/p><h2 class="lk-h2">From the last Circuit<\/h2>/);
  assert.match(photos, /<button type="button" class="ph lk-media" data-light="m:[^"]+"><img [^>]+><span class="lk-caption lk-flat lib-cap"><b>Caption 0<\/b><small>Dec 19<\/small><\/span><\/button>/);
  assert.match(sectionHtml(html, 'video-1'), /<\/video><span class="lk-icon lk-flat reel-go" aria-hidden="true"><svg aria-hidden="true"[^>]*>[^]*?<\/svg><\/span>/);
  assert.match(sectionHtml(html, 'cta-1'), /<button type="button" class="lk-btn lk-ledge lk-48" data-sc-open="reg" data-sc-feat>/);
  assert.match(sectionHtml(html, 'numbers-1'), /<div class="lk-well lk-stat"><dt>Races held<\/dt><dd class="num lk-num">24<\/dd><\/div>/);
  assert.match(sectionHtml(html, 'quote-1'), /<figcaption><b class="lk-label">/);
});
