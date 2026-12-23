// lib/site/page.js, behind GET /api/page: the published document drawn, the default when there is none or it cannot
// be read in time, the caching headers, 404, 405 and HEAD. The database call is a stand-in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlePage, documentToDraw, pageOf, adminPage, adminTag, namesTag, CDN_CACHE, BROWSER_CACHE, CACHE_TAG, ADMIN_CACHE_TAG, TIMEOUT_MS } from '../lib/site/page.js';
import { defaultDocument } from '../lib/site/default.js';
import { render } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';

const req = (path, method = 'GET', headers = {}) => new Request('https://sunset-circuit.test' + path, { method, headers });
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
  assert.equal(res.headers.get('vercel-cdn-cache-control'), 'public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400');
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
    assert.equal(await res.text(), render(doc, p, { templates, version: 7 }), p);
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
  for (const path of ['/api/page', '/api/page?p=ADMIN', '/api/page?p=', '/api/page?p=home&p=pay', '/api/page?p=HOME', '/nope']) {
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

// Step 20: the portal's page (/admin and /admin/), drawn from site/templates/admin.html with no site document.
const SKEW = { VERCEL_SKEW_PROTECTION_ENABLED: '1', VERCEL_DEPLOYMENT_ID: 'dpl_7Gk2mQ' };
const noRead = async () => { throw new Error('the portal page reads no site document'); };
test('the portal\'s page: the template as it is, cached on the CDN under its own tag, never reading the database', async () => {
  const template = loadTemplates().admin;
  for (const path of ['/api/page?p=admin', '/admin', '/admin/']) {
    const logged = [];
    const res = await handlePage(req(path), { read: noRead, env: {}, log: (...a) => logged.push(a) });
    assert.equal(res.status, 200, path);
    assert.equal(await res.text(), template, `${path}: byte for byte without Skew Protection`);
    assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(res.headers.get('cache-control'), BROWSER_CACHE);
    assert.equal(res.headers.get('vercel-cdn-cache-control'), CDN_CACHE.published);
    assert.equal(res.headers.get('vercel-cache-tag'), ADMIN_CACHE_TAG);
    assert.notEqual(ADMIN_CACHE_TAG, CACHE_TAG, 'a publish (which deletes `site`) leaves it');
    assert.deepEqual(logged, []);
  }
  assert.match(template, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(template, /<meta name="referrer" content="same-origin">/);
});

test('the portal\'s page with Skew Protection: every script and stylesheet tagged, the id in a meta tag, nothing else', async () => {
  const template = loadTemplates().admin;
  const res = await handlePage(req('/admin/'), { read: noRead, env: { ...SKEW, SPEED_INSIGHTS_SRC: '/_vercel/speed-insights/script.js' }, log: () => {} });
  const html = await res.text();
  assert.equal(html, adminPage(template, 'dpl_7Gk2mQ'));
  const TAG = '?dpl=dpl_7Gk2mQ&amp;sc-dpl=dpl_7Gk2mQ';
  const srcs = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
  const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(srcs.length >= 8 && css.length >= 4);
  for (const u of srcs.concat(css)) assert.ok(u.endsWith(TAG), u);
  for (const m of html.matchAll(/<link rel="preload" href="([^"]+)"/g)) assert.ok(!m[1].includes('dpl='), 'a font preload stays as fonts.css names it');
  assert.match(html, /<meta name="sc-dpl" content="dpl_7Gk2mQ">\n<title>Sunset Circuit Team<\/title>/);
  assert.doesNotMatch(html, /speed-insights/, 'never Speed Insights in the portal');
  // with the tags and the meta line taken out, it is the template
  assert.equal(html.split(TAG).join('').replace('<meta name="sc-dpl" content="dpl_7Gk2mQ">\n', ''), template);
  // an id that is not one, or Skew Protection off: untouched
  assert.equal(adminPage(template, 'x"><script>'), template);
  assert.equal(adminPage(template, null), template);
  const off = await handlePage(req('/admin/'), { read: noRead, env: { VERCEL_DEPLOYMENT_ID: 'dpl_7Gk2mQ' }, log: () => {} });
  assert.equal(await off.text(), template);
});

test('the portal\'s page: a query is never cached, HEAD has no body, and only GET and HEAD', async () => {
  const q = await handlePage(req('/admin/?x=1'), { read: noRead, env: SKEW, log: () => {} });
  assert.equal(q.status, 200);
  assert.equal(q.headers.get('cache-control'), 'no-store');
  assert.equal(q.headers.get('vercel-cdn-cache-control'), null);
  assert.equal(q.headers.get('vercel-cache-tag'), null);
  const head = await handlePage(req('/admin', 'HEAD'), { read: noRead, env: {}, log: () => {} });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal(head.headers.get('vercel-cache-tag'), 'admin');
  const post = await handlePage(req('/admin', 'POST'), { read: noRead, env: {}, log: () => {} });
  assert.equal(post.status, 405);
});

test('the portal\'s page: a strong ETag from its bytes, and a 304 when the browser names it', async () => {
  const first = await handlePage(req('/admin/'), { read: noRead, env: SKEW, log: () => {} });
  const tag = first.headers.get('etag');
  assert.match(tag, /^"[A-Za-z0-9_-]{27}"$/);
  assert.equal(tag, adminTag(await first.text()));
  // the same bytes give the same tag; another deployment's page another
  const again = await handlePage(req('/admin'), { read: noRead, env: SKEW, log: () => {} });
  assert.equal(again.headers.get('etag'), tag);
  const other = await handlePage(req('/admin/'), { read: noRead, env: { ...SKEW, VERCEL_DEPLOYMENT_ID: 'dpl_other1' }, log: () => {} });
  assert.notEqual(other.headers.get('etag'), tag);

  for (const named of [tag, `W/${tag}`, `"x", ${tag}`, '*']) {
    const res = await handlePage(req('/admin/', 'GET', { 'if-none-match': named }), { read: noRead, env: SKEW, log: () => {} });
    assert.equal(res.status, 304, named);
    assert.equal(await res.text(), '');
    assert.equal(res.headers.get('etag'), tag);
    assert.equal(res.headers.get('cache-control'), BROWSER_CACHE);
    assert.equal(res.headers.get('vercel-cache-tag'), 'admin');
  }
  const stale = await handlePage(req('/admin/', 'GET', { 'if-none-match': '"old"' }), { read: noRead, env: SKEW, log: () => {} });
  assert.equal(stale.status, 200);
  assert.ok((await stale.text()).length > 1000);
  // with a query: no-store, no tag, never a 304
  const q = await handlePage(req('/admin/?x=1', 'GET', { 'if-none-match': tag }), { read: noRead, env: SKEW, log: () => {} });
  assert.equal(q.status, 200);
  assert.equal(q.headers.get('etag'), null);

  assert.equal(namesTag(null, tag), false);
  assert.equal(namesTag('', tag), false);
  assert.equal(namesTag('"abc"', tag), false);
});

test('the page comes from ?p=, or from the address itself if the rewrite left it as typed', () => {
  const u = (p) => new URL('https://x.test' + p);
  assert.equal(pageOf(u('/api/page?p=home')), 'home');
  assert.equal(pageOf(u('/api/page?p=pay')), 'pay');
  assert.equal(pageOf(u('/')), 'home');
  assert.equal(pageOf(u('/gallery/')), 'gallery');
  assert.equal(pageOf(u('/pay')), 'pay');
  assert.equal(pageOf(u('/api/page')), null);
  // Step 20: the portal's page too, from ?p=admin or its own two addresses
  assert.equal(pageOf(u('/api/page?p=admin')), 'admin');
  assert.equal(pageOf(u('/admin')), 'admin');
  assert.equal(pageOf(u('/admin/')), 'admin');
  assert.equal(pageOf(u('/admin/x')), null);
  assert.equal(pageOf(u('/api/page?p=admin&p=home')), null);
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

// ---------------------------------------------------------------- preview mode (step 12)
import { PREVIEW_HEADERS, bannerText } from '../lib/site/page.js';
import { previewKey, makeToken } from '../lib/site/preview.js';

const PKEY = previewKey({ SUPABASE_SECRET_KEY: 'sb_secret_for_the_tests_only' });
const VID = '0b7a6f0e-3c1d-4e8a-9f2b-5d6c7e8f9a0b';
const NOW = Date.parse('2030-01-10T17:00:00Z');
const tokenFor = (kind, id = VID, now = NOW) => makeToken({ id, kind, key: PKEY, now }).token;
function version(over = {}) {
  return { id: VID, number: 4, status: 'draft', updated_at: '2030-01-10T16:30:00Z', doc: withHero('A draft line for the top'), share_image_url: null, ...over };
}
function previewDeps(row = version(), extra = {}) {
  const asked = [];
  const deps = {
    previewKey: PKEY, now: NOW, log: logger(),
    readVersion: async (id) => { asked.push(id); return typeof row === 'function' ? row(id) : row; },
    read: async () => { throw new Error('the published version is never read for a preview'); },
    ...extra,
  };
  deps.asked = asked;
  return deps;
}
const MARK = / data-sc-(?:key|attr|section)="[^"]*"| data-sc-whole/g;

test('a shared preview link draws that version, never cached, noindex, no-referrer, with the banner and no marks', async () => {
  const token = tokenFor('share');
  const deps = previewDeps();
  const res = await handlePage(req('/api/page?p=home&preview=' + token), deps);
  assert.equal(res.status, 200);
  for (const [k, v] of Object.entries(PREVIEW_HEADERS)) assert.equal(res.headers.get(k), v, k);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('vercel-cdn-cache-control'), null, 'no CDN cache');
  assert.equal(res.headers.get('vercel-cache-tag'), null);
  const html = await res.text();
  assert.match(html, /A draft line for the top/);
  assert.match(html, /<meta name="sc-version" content="4">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /<div class="sc-preview-bar" role="note">Preview of version 4 \(draft\), not live\. Made January 10, 2030 at 11:30 AM\.<\/div>/);
  assert.equal(html.match(MARK), null, 'no click-to-edit marks on a shared link');
  assert.doesNotMatch(html, /"preview":true/);
  assert.deepEqual(deps.asked, [VID], 'only the version the token names is read');
  assert.deepEqual(deps.log.lines, []);
});

test('the Editor\'s frame: the marks and preview: true in the words block, no banner', async () => {
  const res = await handlePage(req('/?preview=' + tokenFor('frame')), previewDeps());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const html = await res.text();
  assert.doesNotMatch(html, /sc-preview-bar/);
  assert.ok(html.match(MARK).length > 50, 'the home page\'s words are marked');
  assert.match(html, /data-sc-key="hero\.title"/);
  assert.match(html, /data-sc-section="faq"/);
  assert.match(html, /<script type="application\/json" id="sc-site">\{[^<]*"preview":true\}<\/script>/);
});

test('the marks only add attributes: the frame\'s page is the shared link\'s page with them and the note to the team taken out', async () => {
  const templates = loadTemplates();
  const doc = defaultDocument();
  for (const p of ['home', 'gallery', 'pay']) {
    const plainHtml = render(doc, p, { templates, version: 3, preview: { banner: 'x' } }).replace('<div class="sc-preview-bar" role="note">x</div>\n', '');
    const framed = render(doc, p, { templates, version: 3, preview: { frame: true } });
    const notes = /\n? *<p class="hint smp">[^<]*<\/p>/g; // drawn in the frame only (step 46)
    assert.equal((framed.replace(MARK, '').match(notes) || []).length, p === 'home' ? 1 : 0, `the notes of the ${p} page`);
    assert.equal(framed.replace(MARK, '').replace(notes, '').replace(',"preview":true}</script>', '}</script>'), plainHtml, p);
    assert.equal(render(doc, p, { templates, version: 3 }).match(MARK), null, `no marks on the live ${p} page`);
  }
});

test('each page previews: the gallery and the pay page too, with the version\'s own words', async () => {
  for (const [path, title] of [['/gallery?preview=', /<title>[^<]+<\/title>/], ['/api/page?p=pay&preview=', /<title>[^<]+<\/title>/]]) {
    const res = await handlePage(req(path + tokenFor('share')), previewDeps());
    assert.equal(res.status, 200, path);
    const html = await res.text();
    assert.match(html, title);
    assert.match(html, /<meta name="sc-version" content="4">/);
    assert.match(html, /noindex, nofollow/);
    assert.match(html, /sc-preview-bar/);
  }
});

test('the banner follows the version as it is now: a draft, an earlier version, or now live', () => {
  assert.equal(bannerText({ number: 4, status: 'draft', updated_at: '2030-01-10T16:30:00Z' }), 'Preview of version 4 (draft), not live. Made January 10, 2030 at 11:30 AM.');
  assert.equal(bannerText({ number: 2, status: 'archived', updated_at: '2030-07-04T00:05:00Z' }), 'Preview of version 2 (earlier version), not live. Made July 3, 2030 at 8:05 PM.');
  assert.equal(bannerText({ number: 5, status: 'published', updated_at: '2030-01-10T16:30:00Z' }), 'Version 5, now live.');
});

test('a draft\'s link shows the draft as it is now, and once it is published says so', async () => {
  let row = version();
  const token = tokenFor('share');
  const deps = previewDeps(() => row);
  assert.match(await (await handlePage(req('/?preview=' + token), deps)).text(), /A draft line for the top/);
  row = version({ doc: withHero('Changed since the link was made'), updated_at: '2030-01-10T16:45:00Z' });
  const later = await (await handlePage(req('/?preview=' + token), deps)).text();
  assert.match(later, /Changed since the link was made/);
  assert.match(later, /Made January 10, 2030 at 11:45 AM\./);
  row = version({ status: 'published' });
  assert.match(await (await handlePage(req('/?preview=' + token), deps)).text(), /<div class="sc-preview-bar" role="note">Version 4, now live\.<\/div>/);
});

test('an expired, altered or unknown token gets the plain "preview has ended" page with a 404', async () => {
  const good = tokenFor('share');
  const cases = {
    expired: [tokenFor('share', VID, NOW - 86400 * 1000), version()],
    altered: [good.slice(0, -1) + (good.endsWith('A') ? 'B' : 'A'), version()],
    garbage: ['garbage', version()],
    empty: ['', version()],
    unknown: [good, null],
    twice: [good + '&preview=' + good, version()],
  };
  for (const [name, [token, row]] of Object.entries(cases)) {
    const deps = previewDeps(row);
    const res = await handlePage(req('/?preview=' + token), deps);
    assert.equal(res.status, 404, name);
    for (const [k, v] of Object.entries(PREVIEW_HEADERS)) assert.equal(res.headers.get(k), v, `${name}: ${k}`);
    const html = await res.text();
    assert.match(html, /<h1>This preview has ended<\/h1>/, name);
    assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
    assert.match(html, /<meta name="referrer" content="no-referrer">/);
    assert.doesNotMatch(html, /A draft line|sc-site/, `${name}: nothing of the version`);
    assert.equal(deps.log.lines.length, 1, name);
    assert.equal(deps.log.lines[0][0], 'preview_ended', name);
  }
});

test('with no key (no SUPABASE_SECRET_KEY) every preview has ended', async () => {
  const res = await handlePage(req('/?preview=' + tokenFor('share')), previewDeps(version(), { previewKey: null }));
  assert.equal(res.status, 404);
});

test('a preview the database cannot answer says so (503), never cached, and never draws the live page instead', async () => {
  const boom = () => { const e = new Error('timeout'); e.code = 'timeout'; throw e; };
  const deps = previewDeps(boom);
  const res = await handlePage(req('/?preview=' + tokenFor('share')), deps);
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(await res.text(), /This preview cannot be shown right now/);
  assert.deepEqual(deps.log.lines, [['preview_unreadable', 'timeout']]);
  const bad = previewDeps(version({ doc: { schema: 1 } }));
  assert.equal((await handlePage(req('/?preview=' + tokenFor('share')), bad)).status, 503);
  assert.equal(bad.log.lines[0][0], 'preview_invalid');
});

test('HEAD answers the headers only', async () => {
  const res = await handlePage(req('/?preview=' + tokenFor('share'), 'HEAD'), previewDeps());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(await res.text(), '');
});

test('the logs never carry a token or the address of a preview request', async () => {
  const lines = [];
  const capture = (...a) => lines.push(a);
  const token = tokenFor('share');
  const reqs = [
    ['/?preview=' + token, previewDeps()],
    ['/?preview=' + token.slice(0, -2) + 'xx', previewDeps()],
    ['/?preview=' + tokenFor('share', VID, NOW - 90000 * 1000), previewDeps()],
    ['/?preview=' + token, previewDeps(null)],
    ['/?preview=' + token, previewDeps(() => { throw new Error('select failed for /?preview=' + token); })],
  ];
  for (const [path, deps] of reqs) await handlePage(req(path), { ...deps, log: capture });
  const all = JSON.stringify(lines);
  assert.ok(lines.length >= 4);
  assert.doesNotMatch(all, /v1\.|preview=|0b7a6f0e/);
  for (const l of lines) for (const part of l) assert.match(String(part), /^[A-Za-z0-9_]+$/, 'codes only');
});

test('"nothing published yet" is logged at info level; a failure at error level', async () => {
  const info = console.info, error = console.error;
  const seen = [];
  console.info = (...a) => seen.push(['info', ...a]);
  console.error = (...a) => seen.push(['error', ...a]);
  try {
    await handlePage(req('/api/page?p=home'), { read: async () => null });
    await handlePage(req('/api/page?p=home'), { read: async () => { throw Object.assign(new Error('x'), { code: 'ECONNREFUSED' }); } });
    await handlePage(req('/?preview=garbage'), { previewKey: PKEY });
  } finally {
    console.info = info; console.error = error;
  }
  assert.deepEqual(seen, [['info', 'page:', 'site_none_published'], ['error', 'page:', 'site_unreadable', 'ECONNREFUSED'], ['info', 'page:', 'preview_ended', 'malformed']]);
});

test('every page says the version it draws: 0 for the default document', async () => {
  const none = await (await handlePage(req('/api/page?p=gallery'), { read: async () => null, log: () => {} })).text();
  assert.match(none, /<meta name="sc-version" content="0">/);
  const fallback = await (await handlePage(req('/api/page?p=pay'), { read: async () => { throw new Error('x'); }, log: () => {} })).text();
  assert.match(fallback, /<meta name="sc-version" content="0">/);
  const live = await (await handlePage(req('/api/page?p=home'), { read: published(defaultDocument()), log: () => {} })).text();
  assert.match(live, /<meta name="sc-version" content="7">/);
});
