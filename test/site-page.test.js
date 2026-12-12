// lib/site/page.js, behind GET /api/page: the published document drawn, the default when there is none or it cannot
// be read in time, the caching headers, 404, 405 and HEAD. The database call is a stand-in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlePage, documentToDraw, pageOf, CDN_CACHE, BROWSER_CACHE, CACHE_TAG, TIMEOUT_MS } from '../lib/site/page.js';
import { defaultDocument } from '../lib/site/default.js';
import { render } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';

const req = (path, method = 'GET') => new Request('https://sunset-circuit.test' + path, { method });
const published = (doc) => async () => ({ number: 7, doc, share_image_url: null });
function logger() { const lines = []; const log = (...a) => lines.push(a); log.lines = lines; return log; }

function withHero(text) {
  const doc = defaultDocument();
  doc.words['hero.title'] = text;
  return doc;
}

test('the published document is drawn, cached for an hour on the CDN with the site tag, never in the browser', async () => {
  const log = logger();
  const res = await handlePage(req('/api/page?p=home'), { read: published(withHero('Run the shore at golden hour')), log });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(res.headers.get('cache-control'), BROWSER_CACHE);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  assert.equal(res.headers.get('vercel-cdn-cache-control'), 'public, max-age=3600, stale-if-error=86400');
  assert.equal(res.headers.get('vercel-cache-tag'), 'site');
  assert.equal(CACHE_TAG, 'site');
  const html = await res.text();
  assert.match(html, /Run the shore at golden hour/);
  assert.deepEqual(log.lines, []);
});

test('each page is drawn: home, gallery, pay', async () => {
  const doc = defaultDocument();
  const templates = loadTemplates();
  for (const p of ['home', 'gallery', 'pay']) {
    const res = await handlePage(req('/api/page?p=' + p), { read: published(doc), log: () => {} });
    assert.equal(await res.text(), render(doc, p, { templates }), p);
  }
});

test('nothing published yet: the default document, cached as normal, and a code logged', async () => {
  const log = logger();
  const res = await handlePage(req('/api/page?p=home'), { read: async () => null, log });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('vercel-cdn-cache-control'), CDN_CACHE.published);
  assert.equal(await res.text(), render(defaultDocument(), 'home', { templates: loadTemplates() }));
  assert.deepEqual(log.lines, [['site_none_published']]);
});

test('the database fails or is slow: the default document, cached for a minute only, and a code logged', async () => {
  const boom = async () => { const e = new Error('connection refused to db.example: password=hunter2'); e.code = 'ECONNREFUSED'; throw e; };
  let log = logger();
  let res = await handlePage(req('/api/page?p=home'), { read: boom, log });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('vercel-cdn-cache-control'), 'public, max-age=60');
  assert.equal(res.headers.get('vercel-cache-tag'), 'site', 'a publish clears the fallback too');
  assert.match(await res.text(), /id="sc-site"/);
  assert.deepEqual(log.lines, [['site_unreadable', 'ECONNREFUSED']], 'a code, never the message');

  log = logger();
  const started = Date.now();
  res = await handlePage(req('/api/page?p=gallery'), { read: () => new Promise(() => {}), log, timeoutMs: 50 });
  assert.ok(Date.now() - started < 1000);
  assert.equal(res.headers.get('vercel-cdn-cache-control'), CDN_CACHE.fallback);
  assert.deepEqual(log.lines, [['site_unreadable', 'timeout']]);
  assert.equal(TIMEOUT_MS, 3000);
});

test('a published version that does not validate, or cannot be upgraded, is not drawn', async () => {
  const bad = defaultDocument();
  bad.words['hero.title'] = '<script>alert(1)</script>\n'.repeat(50);
  bad.words.extra_key = 'x';
  let log = logger();
  let res = await handlePage(req('/api/page?p=home'), { read: published(bad), log });
  const html = await res.text();
  assert.doesNotMatch(html, /alert\(1\)/);
  assert.equal(res.headers.get('vercel-cdn-cache-control'), CDN_CACHE.fallback);
  assert.equal(log.lines.length, 1);
  assert.equal(log.lines[0][0], 'site_invalid');
  assert.equal(typeof log.lines[0][1], 'number', 'how many errors, never which words');

  log = logger();
  res = await handlePage(req('/api/page?p=home'), { read: published({ schema: 999 }), log });
  assert.equal(res.headers.get('vercel-cdn-cache-control'), CDN_CACHE.fallback);
  assert.equal(log.lines[0][0], 'site_invalid');

  log = logger();
  res = await handlePage(req('/api/page?p=home'), { read: published('not an object'), log });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('vercel-cdn-cache-control'), CDN_CACHE.fallback);
});

test('an address with a query is never cached', async () => {
  for (const path of ['/api/page?p=pay&paypal=return&token=ABC', '/api/page?p=home&utm_source=x', '/?x=1']) {
    const res = await handlePage(req(path), { read: published(defaultDocument()), log: () => {} });
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('cache-control'), 'no-store', path);
    assert.equal(res.headers.get('vercel-cdn-cache-control'), null, path);
    assert.equal(res.headers.get('vercel-cache-tag'), null, path);
  }
});

test('an unknown page is 404, anything but GET and HEAD is 405, and HEAD has no body', async () => {
  const read = published(defaultDocument());
  for (const path of ['/api/page', '/api/page?p=admin', '/api/page?p=', '/api/page?p=home&p=pay', '/api/page?p=HOME', '/nope']) {
    const res = await handlePage(req(path), { read, log: () => {} });
    assert.equal(res.status, 404, path);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
  for (const m of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
    const res = await handlePage(req('/api/page?p=home', m), { read, log: () => {} });
    assert.equal(res.status, 405, m);
    assert.equal(res.headers.get('allow'), 'GET, HEAD');
  }
  const head = await handlePage(req('/api/page?p=home', 'HEAD'), { read, log: () => {} });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(head.headers.get('vercel-cache-tag'), 'site');
  assert.equal(await head.text(), '');
});

test('the page comes from ?p=, or from the address itself if the rewrite left it as typed', () => {
  const u = (p) => new URL('https://x.test' + p);
  assert.equal(pageOf(u('/api/page?p=home')), 'home');
  assert.equal(pageOf(u('/api/page?p=pay')), 'pay');
  assert.equal(pageOf(u('/')), 'home');
  assert.equal(pageOf(u('/gallery/')), 'gallery');
  assert.equal(pageOf(u('/pay')), 'pay');
  assert.equal(pageOf(u('/api/page')), null);
  assert.equal(pageOf(u('/admin')), null);
});

test('the share image comes with the published version; any other address is left out', async () => {
  const doc = defaultDocument();
  let r = await documentToDraw({ read: async () => ({ number: 2, doc, share_image_url: 'https://abc.public.blob.vercel-storage.com/media/x.jpg' }), log: () => {} });
  assert.equal(r.source, 'published');
  let html = render(r.doc, 'home', { templates: loadTemplates(), shareImage: r.shareImage });
  assert.match(html, /<meta property="og:image" content="https:\/\/abc\.public\.blob\.vercel-storage\.com\/media\/x\.jpg">/);
  r = await documentToDraw({ read: async () => ({ number: 2, doc, share_image_url: 'javascript:alert(1)' }), log: () => {} });
  html = render(r.doc, 'home', { templates: loadTemplates(), shareImage: r.shareImage });
  assert.doesNotMatch(html, /og:image|javascript:/);
});

test('words in a published document are escaped where they land', async () => {
  const doc = withHero('<b>Bold</b> & "quoted"');
  const res = await handlePage(req('/api/page?p=home'), { read: published(doc), log: () => {} });
  const html = await res.text();
  assert.match(html, /&lt;b&gt;Bold&lt;\/b&gt; &amp; "quoted"/);
  assert.doesNotMatch(html, /<b>Bold<\/b>/);
});
