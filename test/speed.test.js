// Step 17's additions to the drawn pages, each off unless its setting is on: ?dpl=&sc-dpl= on the page's own scripts and
// stylesheets while Skew Protection is on (lib/site/render.js tagAssets, lib/site/page.js pageOptions), Speed Insights'
// script with SPEED_INSIGHTS_SRC, and the CDN header's stale-while-revalidate. With none of the settings, every page
// is byte for byte as before (test/site-render.test.js holds them to 0.2's).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render, tagAssets, withSpeedInsights, speedInsightsSrc, DEPLOYMENT_ID } from '../lib/site/render.js';
import { handlePage, pageOptions, CDN_CACHE, BROWSER_CACHE } from '../lib/site/page.js';
import { defaultDocument } from '../lib/site/default.js';
import { loadTemplates } from '../lib/site/templates.js';
import { previewKey, makeToken } from '../lib/site/preview.js';

const T = loadTemplates();
const ID = 'dpl_7Gk2mQx9P4rT';
const SKEW = { VERCEL_SKEW_PROTECTION_ENABLED: '1', VERCEL_DEPLOYMENT_ID: ID };
// dpl for Skew Protection, which Vercel takes out of the query once it has routed the request, and sc-dpl, the same id,
// for vercel.json's year-long rule (written &amp; in the page).
const TAG = `?dpl=${ID}&amp;sc-dpl=${ID}`;
const SI = '/_vercel/speed-insights/script.js';
const req = (path) => new Request('https://sunset-circuit.test' + path);
const published = (doc) => async () => ({ number: 7, doc, share_image_url: null });
const quiet = () => {};

// Every script src and stylesheet href on a page.
const assets = (html) => [...html.matchAll(/<script\b[^>]*\ssrc="([^"]*)"|<link\b[^>]*\srel="stylesheet"[^>]*\shref="([^"]*)"/g)].map((m) => m[1] || m[2]);

test('Skew Protection on: every script and stylesheet of the site\'s own carries ?dpl= and sc-dpl=, on all three pages', () => {
  const doc = defaultDocument();
  doc.theme = { ...doc.theme, id: 'graphite' };
  for (const page of ['home', 'gallery', 'pay']) {
    const before = render(doc, page, { templates: T });
    const html = render(doc, page, { templates: T, deployment: ID });
    const list = assets(html);
    assert.ok(list.length >= 4, page);
    for (const a of list) assert.ok(a.endsWith(TAG), `${page}: ${a}`);
    assert.ok(list.includes('/fonts/v1/fonts.css' + TAG), `${page}: the fonts' stylesheet`);
    assert.ok(list.includes('/themes/graphite.css' + TAG), `${page}: the colour set's stylesheet`);
    // nothing else changed: take the tags away and it is the page as before
    assert.equal(html.split(TAG).join(''), before, page);
    // the font preloads stay the addresses fonts.css names
    assert.match(html, /<link rel="preload" href="\/fonts\/v1\/barlow-condensed-800-latin\.woff2" as="font" type="font\/woff2" crossorigin>/);
    assert.doesNotMatch(html, /\.woff2\?dpl=/);
    assert.doesNotMatch(html, /logo\.jpg\?dpl=/, 'images are not tagged');
  }
  const home = render(doc, 'home', { templates: T, deployment: ID });
  // step 19: the shared modules are the page's own files too, and tagged by the page: an import inside one would not be
  for (const f of ['shared/rich.js', 'shared/rules.js', 'site.js', 'data.js', 'shore.js', 'api.js', 'ui.js', 'home.js', 'ui.css']) assert.ok(home.includes(`"${f}${TAG}"`), f);
  const gallery = render(doc, 'gallery', { templates: T, deployment: ID });
  for (const f of ['/shared/rich.js', '/shared/rules.js', '/gallery/gallery.js', '/gallery/gallery.css']) assert.ok(gallery.includes(`"${f}${TAG}"`), f);
  const pay = render(doc, 'pay', { templates: T, deployment: ID });
  for (const f of ['/shared/rich.js', '/pay/pay.js', '/pay/pay.css']) assert.ok(pay.includes(`"${f}${TAG}"`), f);
});

test('the library sections\' stylesheet is tagged too, when the page links it', () => {
  const doc = defaultDocument();
  doc.nav.banner = { on: true, words: 'Sign-up for **January** is open.', tone: 'gold', starts: null, ends: null };
  const html = render(doc, 'home', { templates: T, deployment: ID });
  assert.ok(html.includes(`href="sections.css${TAG}"`));
});

test('another site\'s address, a data: address, an inline script and the words block are never tagged', () => {
  const html = [
    '<script src="https://cdn.example/x.js"></script>', '<script src="//cdn.example/y.js"></script>',
    '<link rel="stylesheet" href="https://fonts.example/z.css">', '<link rel="stylesheet" href="data:text/css,a{}">',
    '<script type="application/json" id="sc-site">{"a":".js"}</script>', '<script>var x = "/ui.js";</script>',
    '<link rel="icon" href="/media/logo.jpg">', '<link rel="preload" href="/a.js" as="script">',
    '<script src="/q.js?v=2"></script>', '<script src="/already.js?dpl=dpl_old"></script>', '<img src="/b.js">',
  ].join('\n');
  const out = tagAssets(html, ID);
  assert.equal(out, html.replace('/q.js?v=2', `/q.js?v=2&amp;dpl=${ID}&amp;sc-dpl=${ID}`));
});

test('an id that is not a plain deployment id tags nothing', () => {
  const page = '<script src="/ui.js"></script>';
  for (const bad of ['', 'dpl x', 'dpl"><script>', 'a'.repeat(101), null, 7]) assert.equal(tagAssets(page, bad), page, String(bad));
  assert.ok(DEPLOYMENT_ID.test('dpl_7Gk2mQx9P4rT'));
});

test('the environment: tagged only with VERCEL_SKEW_PROTECTION_ENABLED=1 and VERCEL_DEPLOYMENT_ID both set', () => {
  assert.deepEqual(pageOptions({}), { deployment: null, speedInsights: null });
  assert.deepEqual(pageOptions(SKEW), { deployment: ID, speedInsights: null });
  assert.equal(pageOptions({ VERCEL_DEPLOYMENT_ID: ID }).deployment, null, 'Skew Protection off: a ?dpl= would pin nothing');
  assert.equal(pageOptions({ VERCEL_SKEW_PROTECTION_ENABLED: '1' }).deployment, null);
  assert.equal(pageOptions({ VERCEL_SKEW_PROTECTION_ENABLED: 'true', VERCEL_DEPLOYMENT_ID: ID }).deployment, null);
  assert.equal(pageOptions({ ...SKEW, VERCEL_DEPLOYMENT_ID: 'dpl_<x>' }).deployment, null);
});

test('handlePage: the settings reach the published page and the fallback alike; without them, the page as before', async () => {
  const doc = defaultDocument();
  const plain = await (await handlePage(req('/api/page?p=home'), { read: published(doc), log: quiet, env: {} })).text();
  assert.equal(plain, render(doc, 'home', { templates: T, version: 7 }));
  assert.doesNotMatch(plain, /dpl=|speed-insights/);

  const env = { ...SKEW, SPEED_INSIGHTS_SRC: SI };
  const on = await (await handlePage(req('/api/page?p=gallery'), { read: published(doc), log: quiet, env })).text();
  assert.ok(on.includes(`src="/ui.js${TAG}"`));
  assert.ok(on.includes(`<script defer src="${SI}"></script>\n</body>`), 'Speed Insights before </body>, not tagged');
  const fell = await (await handlePage(req('/api/page?p=pay'), { read: async () => { throw new Error('down'); }, log: quiet, env })).text();
  assert.ok(fell.includes(`src="/pay/pay.js${TAG}"`));
  assert.equal(fell.split(SI).length, 2);
});

test('a preview is tagged (the same deployment) but never loads Speed Insights', async () => {
  const PKEY = previewKey({ SUPABASE_SECRET_KEY: 'sb_secret_for_the_tests_only' });
  const VID = '0b7a6f0e-3c1d-4e8a-9f2b-5d6c7e8f9a0b';
  const NOW = Date.parse('2030-01-10T17:00:00Z');
  const row = { id: VID, number: 4, status: 'draft', updated_at: '2030-01-10T16:30:00Z', doc: defaultDocument(), share_image_url: null };
  for (const kind of ['frame', 'share']) {
    const token = makeToken({ id: VID, kind, key: PKEY, now: NOW }).token;
    const res = await handlePage(req('/api/page?p=home&preview=' + token), {
      previewKey: PKEY, now: NOW, log: quiet, readVersion: async () => row, env: { ...SKEW, SPEED_INSIGHTS_SRC: SI },
    });
    assert.equal(res.status, 200, kind);
    const html = await res.text();
    assert.ok(html.includes(`src="ui.js${TAG}"`), kind);
    assert.doesNotMatch(html, /speed-insights/, kind);
  }
});

test('SPEED_INSIGHTS_SRC: a path on this site, added once before </body>, escaped; anything else adds nothing', () => {
  const page = '<html><body>\n<p>x</p>\n</body>\n</html>\n';
  assert.equal(withSpeedInsights(page, SI), `<html><body>\n<p>x</p>\n<script defer src="${SI}"></script>\n</body>\n</html>\n`);
  assert.equal(withSpeedInsights(page, '/si/script.js?a=1&b=2'), page.replace('</body>', '<script defer src="/si/script.js?a=1&amp;b=2"></script>\n</body>'));
  for (const bad of ['', '  ', 'https://va.vercel-scripts.com/v1/speed-insights/script.js', '//cdn.example/s.js', 'script.js',
    '/a b.js', '/a".js', '/a<b.js', "/a'b.js", '/a\\b.js', 'javascript:alert(1)', '/' + 'a'.repeat(200), undefined, null]) {
    assert.equal(speedInsightsSrc(bad), null, String(bad));
    assert.equal(withSpeedInsights(page, bad), page, String(bad));
  }
  assert.equal(speedInsightsSrc('  /_vercel/speed-insights/script.js '), SI, 'spaces around it are dropped');
  const html = render(defaultDocument(), 'home', { templates: T, speedInsights: SI, deployment: ID });
  assert.equal(html.split('speed-insights/script.js').length, 2, 'once');
  assert.ok(html.includes(`<script defer src="${SI}"></script>\n</body>`), 'and not tagged');
});

test('the CDN keeps a page an hour, then serves it while it is drawn again; the fallback and queries as before', async () => {
  assert.equal(CDN_CACHE.published, 'public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400');
  assert.equal(CDN_CACHE.fallback, 'public, max-age=60');
  const doc = defaultDocument();
  const live = await handlePage(req('/api/page?p=home'), { read: published(doc), log: quiet, env: {} });
  assert.equal(live.headers.get('vercel-cdn-cache-control'), CDN_CACHE.published);
  assert.equal(live.headers.get('cache-control'), BROWSER_CACHE);
  assert.equal(live.headers.get('vercel-cache-tag'), 'site');
  const fell = await handlePage(req('/api/page?p=home'), { read: async () => { throw new Error('down'); }, log: quiet, env: {} });
  assert.equal(fell.headers.get('vercel-cdn-cache-control'), 'public, max-age=60');
  const query = await handlePage(req('/api/page?p=pay&paypal=cancel'), { read: published(doc), log: quiet, env: {} });
  assert.equal(query.headers.get('cache-control'), 'no-store');
  assert.equal(query.headers.get('vercel-cdn-cache-control'), null);
});
