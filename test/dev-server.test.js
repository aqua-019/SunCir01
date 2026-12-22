// scripts/dev-server.mjs reads vercel.json and applies its redirects, rewrites and headers the way Vercel does, so the
// browser tests see the same addresses and headers as a deployment. One test starts the server on a free port, with no
// database settings, to see the headers and the page function end to end. One (step 25) holds its keep-alive: an idle
// connection outlives Node's client's idle time, so the client always lets go first.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request as httpsRequest, Agent, globalAgent } from 'node:https';
import { loadVercelConfig, imageFor, headersFor, route, resolvePath, sourceToRegExp, redirectFor, startServer, CLIENT_IDLE_MS, KEEP_ALIVE_MS, HEADERS_TIMEOUT_MS } from '../scripts/dev-server.mjs';
import { loadTemplates } from '../lib/site/templates.js';

const RAW = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const config = loadVercelConfig();
const at = (path) => route(config, new URL(path, 'https://localhost:3443'));

test('every rewrite in vercel.json is read, and each leads somewhere real', () => {
  assert.equal(config.rewrites.length, RAW.rewrites.length);
  for (const r of RAW.rewrites) {
    const sample = r.source.replace(/:([A-Za-z_]+)\*/g, 'login').replace(/:([A-Za-z_]+)/g, 'x');
    const hit = at(sample);
    assert.ok(hit, `${r.source} leads nowhere`);
  }
});

test('the portal and pay routes reach their one function with ?route=', () => {
  const admin = at('/api/admin/event/create?x=1');
  assert.deepEqual(admin.target, { kind: 'function', name: 'admin' });
  assert.equal(admin.url.searchParams.get('route'), 'event/create');
  assert.equal(admin.url.searchParams.get('x'), '1');
  const pay = at('/api/pay/webhook');
  assert.deepEqual(pay.target, { kind: 'function', name: 'pay' });
  assert.equal(pay.url.searchParams.get('route'), 'webhook');
  assert.deepEqual(at('/api/events').target, { kind: 'function', name: 'events' });
});

test('/, /gallery and /pay are drawn by /api/page (step 11); files come from public/ only', () => {
  for (const [path, p] of [['/', 'home'], ['/gallery', 'gallery'], ['/gallery/', 'gallery'], ['/pay', 'pay'], ['/pay/', 'pay']]) {
    const hit = at(path);
    assert.deepEqual(hit.target, { kind: 'function', name: 'page' }, path);
    assert.equal(hit.url.pathname, '/api/page', path);
    assert.equal(hit.url.searchParams.get('p'), p, path);
  }
  // PayPal's return keeps its query, so the page knows not to be cached
  const back = at('/pay?paypal=return&token=ABC');
  assert.equal(back.url.searchParams.get('p'), 'pay');
  assert.equal(back.url.searchParams.get('token'), 'ABC');
  // 0.2's three HTML files are gone from public/
  for (const p of ['/index.html', '/gallery/index.html', '/pay/index.html']) assert.equal(resolvePath(p), null, p);
  assert.match(at('/pay/pay.js').target.file, /public\/pay\/pay\.js$/);
  assert.match(at('/site.js').target.file, /public\/site\.js$/);
  assert.equal(resolvePath('/../site/templates/home.html'), null, 'the templates are not served');
  // Step 20: the portal's page is drawn by /api/page too, from site/templates/admin.html; public/admin/ holds its files
  for (const path of ['/admin', '/admin/']) {
    const hit = at(path);
    assert.deepEqual(hit.target, { kind: 'function', name: 'page' }, path);
    assert.equal(hit.url.searchParams.get('p'), 'admin', path);
  }
  assert.equal(resolvePath('/admin/index.html'), null);
  assert.equal(resolvePath('/admin/'), null, 'no index.html in public/admin/');
  assert.match(at('/admin/admin.js').target.file, /public\/admin\/admin\.js$/);
  for (const p of ['/../package.json', '/%2e%2e/.env.test', '/../lib/db.js', '/api/../lib/db.js', '/api/nope', '/.env.test']) {
    assert.equal(resolvePath(p), null, p);
  }
});

test('headers: every rule in vercel.json, in order, as Vercel applies them', () => {
  assert.equal(config.headers.length, RAW.headers.length);
  const home = headersFor(config, '/');
  assert.equal(home.get('x-robots-tag'), 'noindex, nofollow');
  const admin = headersFor(config, '/admin/');
  const adminRule = RAW.headers.find((h) => h.source === '/admin/(.*)');
  for (const { key, value } of adminRule.headers) assert.equal(admin.get(key.toLowerCase()), value, key);
  assert.ok(headersFor(config, '/api/pay').size > 0);
  // The public pages carry no CSP of their own.
  assert.equal(home.get('content-security-policy'), undefined);
});

test('/index.html redirects to /, with its query', () => {
  const u = (p) => new URL(p, 'https://localhost:3443');
  assert.deepEqual(redirectFor(config, u('/index.html')), { status: 308, location: '/' });
  assert.deepEqual(redirectFor(config, u('/index.html?x=1')), { status: 308, location: '/?x=1' });
  assert.equal(redirectFor(config, u('/')), null);
  assert.equal(redirectFor(config, u('/gallery')), null);
  // Step 20: the portal's old file address leads to its page
  assert.deepEqual(redirectFor(config, u('/admin/index.html')), { status: 308, location: '/admin/' });
  assert.equal(redirectFor(config, u('/admin/')), null);
});

// The rule the launch relies on: headers follow the address the browser asked for, never the path a rewrite leads
// to. So once the site-wide rule goes, / and /gallery (drawn by /api/page) carry no X-Robots-Tag, while /pay and
// /api/* keep theirs. On Vercel this was checked on the preview: /pay, rewritten to /api/page, carries /pay's CSP.
test('after launch: no X-Robots-Tag on / and /gallery; /pay and /api/* keep theirs', () => {
  const launched = { ...config, headers: config.headers.filter((h) => h.source !== '/(.*)') };
  assert.equal(launched.headers.length, config.headers.length - 1, 'one site-wide rule, removed at launch');
  const robots = (path) => headersFor(launched, path).get('x-robots-tag');
  for (const path of ['/', '/gallery', '/gallery/']) {
    assert.equal(robots(path), undefined, path);
    assert.equal(at(path).url.pathname, '/api/page', `${path} is drawn by /api/page, whose own path would match /api/(.*)`);
    assert.equal(robots(at(path).url.pathname), 'noindex, nofollow', 'which is why headers must follow the browser\'s path');
  }
  for (const path of ['/pay', '/pay/', '/api/page', '/api/events', '/admin', '/admin/']) assert.equal(robots(path), 'noindex, nofollow', path);
  // /pay keeps its CSP and no-referrer
  const pay = headersFor(launched, '/pay');
  assert.match(pay.get('content-security-policy'), /script-src 'self'/);
  assert.equal(pay.get('referrer-policy'), 'no-referrer');
});

// Editor Mode's preview (step 12) relies on this: a rewrite keeps the visitor's query, so /?preview=<token> reaches
// /api/page?p=home&preview=<token>. Where the destination names a parameter itself, its own value wins, so ?p= in the
// address cannot turn the home page into another. Vercel does both: checked on the step 12 preview deployment on
// December 12, 2026, /?preview=, /gallery?preview= and /pay?preview= reached api/page with the token, and /?p=pay drew
// the home page.
test('a rewrite keeps the visitor\'s query: ?preview= reaches /api/page, and the destination\'s own p wins', () => {
  for (const [path, p] of [['/', 'home'], ['/gallery', 'gallery'], ['/gallery/', 'gallery'], ['/pay', 'pay']]) {
    const hit = at(path + '?preview=v1.abc.123.sig');
    assert.equal(hit.url.pathname, '/api/page', path);
    assert.deepEqual(hit.url.searchParams.getAll('p'), [p], path);
    assert.deepEqual(hit.url.searchParams.getAll('preview'), ['v1.abc.123.sig'], path);
  }
  const sneaky = at('/?p=pay&preview=x');
  assert.deepEqual(sneaky.url.searchParams.getAll('p'), ['home']);
  assert.deepEqual(sneaky.url.searchParams.getAll('preview'), ['x']);
});

test('the portal may frame its own site (frame-src \'self\'), and nothing else', () => {
  for (const source of ['/admin', '/admin/(.*)']) {
    const rule = RAW.headers.find((h) => h.source === source && h.headers.some((x) => x.key === 'Content-Security-Policy'));
    assert.ok(rule, source);
    const csp = rule.headers.find((x) => x.key === 'Content-Security-Policy').value;
    assert.match(csp, /(^|; )frame-src 'self'(;|$)/, source);
    assert.match(csp, /frame-ancestors 'none'/, `${source}: the portal itself is never framed`);
  }
});

function get(port, path, method = 'GET') {
  return new Promise((ok, fail) => {
    const req = httpsRequest({ host: '127.0.0.1', port, path, method, rejectUnauthorized: false }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', fail);
    req.end();
  });
}

test('the server applies headers by the browser\'s path, redirects /index.html, and draws / with no database', async () => {
  const saved = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SECRET_KEY };
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY;
  const quiet = { info() {}, error() {} };
  const errors = [];
  const origError = console.error;
  console.error = (...a) => errors.push(a.join(' '));
  const srv = await startServer({ port: 0, hosts: ['127.0.0.1'], log: quiet });
  try {
    const port = srv.servers[0].address().port;
    const home = await get(port, '/');
    assert.equal(home.status, 200);
    assert.equal(home.headers['content-type'], 'text/html; charset=utf-8');
    assert.match(home.body, /<script type="application\/json" id="sc-site">/);
    assert.equal(home.headers['vercel-cdn-cache-control'], 'public, max-age=60', 'the default, drawn because the database cannot be read');
    assert.equal(home.headers['content-security-policy'], undefined, 'no rule of /api/(.*) or /pay reaches /');
    const pay = await get(port, '/pay?paypal=cancel');
    assert.equal(pay.status, 200);
    assert.match(pay.headers['content-security-policy'], /script-src 'self'/);
    assert.equal(pay.headers['cache-control'], 'no-store');
    const moved = await get(port, '/index.html');
    assert.equal(moved.status, 308);
    assert.equal(moved.headers.location, '/');
    // Step 20: the portal's page, drawn by /api/page with the portal's own headers and no database
    const adminRule = RAW.headers.find((x) => x.source === '/admin/(.*)');
    for (const path of ['/admin', '/admin/']) {
      const portal = await get(port, path);
      assert.equal(portal.status, 200, path);
      assert.equal(portal.headers['content-type'], 'text/html; charset=utf-8');
      assert.equal(portal.body, loadTemplates().admin, 'untagged without Skew Protection');
      assert.equal(portal.headers['vercel-cache-tag'], 'admin');
      for (const { key, value } of RAW.headers.find((x) => x.source === (path === '/admin' ? '/admin' : '/admin/(.*)')).headers) {
        assert.equal(portal.headers[key.toLowerCase()], value, `${path} ${key}`);
      }
    }
    assert.ok(adminRule);
    const oldPortal = await get(port, '/admin/index.html');
    assert.equal(oldPortal.status, 308);
    assert.equal(oldPortal.headers.location, '/admin/');
    assert.equal((await get(port, '/gallery/index.html')).status, 404);
    const head = await get(port, '/gallery/', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    const ended = await get(port, '/?preview=v1.not-a-real-token');
    assert.equal(ended.status, 404);
    assert.match(ended.body, /This preview has ended/);
    assert.equal(ended.headers['cache-control'], 'no-store');
    assert.equal(ended.headers['referrer-policy'], 'no-referrer');
    assert.match(ended.headers['x-robots-tag'], /noindex, nofollow/);
    assert.equal(ended.headers['vercel-cdn-cache-control'], undefined);
    assert.ok(errors.every((e) => /^page: site_unreadable db_not_configured$/.test(e)), 'codes only in the logs');
  } finally {
    console.error = origError;
    await srv.close();
    if (saved.url !== undefined) process.env.SUPABASE_URL = saved.url;
    if (saved.key !== undefined) process.env.SUPABASE_SECRET_KEY = saved.key;
  }
});

// Step 17: long caching. Vercel's docs (read December 14, 2026): a header rule's "has" with type "query" matches on the
// request's query; query strings are not part of a static file's cache key, and a deployment's own files are cached
// under that deployment. So the year-long rule goes only on a request that names its deployment, and an untagged
// request (the portal's, a page drawn before Skew Protection) keeps today's header. On the step 17 preview Vercel took a
// dpl naming a real deployment out of the query before the header rules ran (a dpl naming none stayed), so the rule
// keys on sc-dpl, the same id under the site's own name; the pages write both.
const IMMUTABLE = 'public, max-age=31536000, immutable';
test('step 17: a .js or .css with sc-dpl= is kept a year; without it, as before; fonts a year, media a day', () => {
  const cc = (path, query = '') => headersFor(config, path, new URLSearchParams(query)).get('cache-control');
  for (const path of ['/ui.js', '/ui.css', '/site.js', '/data.js', '/api.js', '/home.js', '/shared/rules.js', '/shared/rich.js', '/shore.js', '/sections.css', '/themes/graphite.css',
    '/gallery/gallery.js', '/gallery/gallery.css', '/pay/pay.js', '/pay/pay.css', '/fonts/v1/fonts.css',
    '/admin/admin.js', '/admin/portal-event.js', '/admin/admin.css', '/admin/editor.js']) {
    assert.equal(cc(path, 'dpl=dpl_7Gk2mQ&sc-dpl=dpl_7Gk2mQ'), IMMUTABLE, path);
    assert.equal(cc(path, 'sc-dpl=dpl_7Gk2mQ'), IMMUTABLE, `${path}: as Vercel hands it on, without dpl`);
  }
  for (const path of ['/ui.js', '/ui.css', '/site.js', '/pay/pay.js', '/admin/admin.js', '/admin/editor.js', '/admin/admin.css']) {
    assert.equal(cc(path), undefined, `${path} untagged keeps the platform's own header`);
  }
  assert.equal(cc('/ui.js', 'x=1'), undefined, 'only sc-dpl tags a file');
  assert.equal(cc('/ui.js', 'dpl=dpl_7Gk2mQ'), undefined, 'dpl alone is Skew Protection\'s, and Vercel takes it out');
  assert.equal(cc('/media/a01.jpg', 'sc-dpl=x'), 'public, max-age=86400, stale-while-revalidate=604800');
  assert.equal(cc('/api/page', 'p=home&sc-dpl=x'), undefined, 'the pages are not files');
  assert.equal(cc('/api/admin', 'route=me&sc-dpl=x'), 'no-store');
  assert.equal(cc('/fonts/v1/barlow-400-latin.woff2'), IMMUTABLE);
  assert.equal(cc('/fonts/v1/fonts.css'), IMMUTABLE, 'the fonts folder is versioned: a change goes in v2');
  assert.equal(cc('/media/a01.jpg'), 'public, max-age=86400, stale-while-revalidate=604800');
  assert.equal(cc('/media/thumbs/a01.jpg'), 'public, max-age=86400, stale-while-revalidate=604800');
  assert.equal(cc('/media/reel.mp4'), 'public, max-age=86400, stale-while-revalidate=604800');
  // the portal's own files keep theirs: no rule names them
  for (const rule of RAW.headers.filter((r) => r.headers.some((x) => x.key === 'Cache-Control'))) {
    assert.ok(!/^\/admin/.test(rule.source), rule.source);
  }
});

test('step 17: the fonts come from the site, so the portal and pay CSPs allow no other font or style host', () => {
  for (const source of ['/admin', '/admin/(.*)', '/pay', '/pay/(.*)']) {
    const csp = RAW.headers.find((h) => h.source === source && h.headers.some((x) => x.key === 'Content-Security-Policy'))
      .headers.find((x) => x.key === 'Content-Security-Policy').value;
    assert.match(csp, /(^|; )font-src 'self'(;|$)/, source);
    assert.match(csp, /(^|; )style-src 'self'(;|$)/, source);
    assert.doesNotMatch(csp, /fonts\.googleapis\.com|fonts\.gstatic\.com/, source);
  }
  assert.doesNotMatch(JSON.stringify(RAW), /googleapis|gstatic/);
});

test('step 17: "has" and "missing" on the query, as Vercel reads them; any other condition is refused', () => {
  const rules = (has, missing) => ({ headers: [{ re: sourceToRegExp('/(.*)\\.(js|css)'), has, missing, headers: [{ key: 'X-T', value: '1' }] }] });
  const t = (c, q) => headersFor(c, '/a.js', new URLSearchParams(q)).get('x-t');
  assert.equal(t(rules([{ type: 'query', key: 'dpl' }]), 'dpl=a'), '1');
  assert.equal(t(rules([{ type: 'query', key: 'dpl' }]), 'dpl='), '1', 'present is enough');
  assert.equal(t(rules([{ type: 'query', key: 'dpl' }]), ''), undefined);
  assert.equal(t(rules([{ type: 'query', key: 'dpl', value: 'dpl_.*' }]), 'dpl=dpl_1'), '1');
  assert.equal(t(rules([{ type: 'query', key: 'dpl', value: 'dpl_.*' }]), 'dpl=x'), undefined);
  assert.equal(t(rules(undefined, [{ type: 'query', key: 'dpl' }]), 'dpl=a'), undefined);
  assert.equal(t(rules(undefined, [{ type: 'query', key: 'dpl' }]), ''), '1');
  assert.throws(() => t(rules([{ type: 'header', key: 'x' }]), ''), /not supported/);
  assert.ok(sourceToRegExp('/(.*)\\.(js|css)').test('/pay/pay.css'));
  assert.ok(!sourceToRegExp('/(.*)\\.(js|css)').test('/payxcss'), 'an escaped dot is a dot');
});

test('step 17: the server sends the long-caching headers by the browser\'s path and query', async () => {
  const srv = await startServer({ port: 0, hosts: ['127.0.0.1'], log: { info() {}, error() {} } });
  try {
    const port = srv.servers[0].address().port;
    const tagged = await get(port, '/ui.js?dpl=dpl_7Gk2mQ&sc-dpl=dpl_7Gk2mQ', 'HEAD');
    assert.equal(tagged.status, 200);
    assert.equal(tagged.headers['cache-control'], IMMUTABLE);
    const plain = await get(port, '/ui.js', 'HEAD');
    assert.equal(plain.headers['cache-control'], 'public, max-age=0, must-revalidate');
    const font = await get(port, '/fonts/v1/barlow-condensed-800-latin.woff2', 'HEAD');
    assert.equal(font.status, 200);
    assert.equal(font.headers['content-type'], 'font/woff2');
    assert.equal(font.headers['cache-control'], IMMUTABLE);
    const thumb = await get(port, '/media/thumbs/c31.jpg', 'HEAD');
    assert.equal(thumb.status, 200);
    assert.equal(thumb.headers['cache-control'], 'public, max-age=86400, stale-while-revalidate=604800');
    const portal = await get(port, '/admin/admin.js', 'HEAD');
    assert.equal(portal.headers['cache-control'], 'public, max-age=0, must-revalidate');
  } finally {
    await srv.close();
  }
});

test('step 38: /_vercel/image answers the original for an address vercel.json\'s images allow, and refuses any other', async () => {
  assert.deepEqual(imageFor(null, new URLSearchParams({ url: '/media/a20.jpg', w: '640', q: '75' })), { status: 404 }, 'no images in vercel.json: no such address');
  const srv = await startServer({ port: 0, hosts: ['127.0.0.1'], log: { info() {}, error() {} } });
  try {
    const port = srv.servers[0].address().port;
    const ask = (url, w = '640', q = '75') => get(port, '/_vercel/image?' + new URLSearchParams({ url, w, q }), 'HEAD');
    const [copy, original] = [await ask('/media/thumbs/c31.jpg'), await get(port, '/media/thumbs/c31.jpg', 'HEAD')];
    assert.equal(copy.status, 200);
    assert.equal(copy.headers['content-type'], 'image/jpeg');
    assert.equal(copy.headers['content-length'], original.headers['content-length'], 'the whole original, not resized');
    assert.equal(copy.headers['x-robots-tag'], 'noindex, nofollow');
    // the photo's own, as the live site answers (step 42): the browser keeps the copy a day
    assert.equal(copy.headers['cache-control'], 'public, max-age=86400, stale-while-revalidate=604800');
    assert.equal(copy.headers['cache-control'], original.headers['cache-control']);
    for (const [url, w, q] of [['/media/thumbs/c31.jpg', '600'], ['/media/thumbs/c31.jpg', '640', '90'], ['/media/thumbs/c31.jpg', ''], ['/ui.js'], ['/media/reel.mp4'],
      ['https://example.com/media/a.jpg'], ['//example.com/media/a.jpg'], ['nonsense']]) {
      assert.equal((await ask(url, w, q)).status, 400, [url, w, q].join(' '));
    }
    // one that is allowed and is not there
    assert.equal((await ask('/media/nothing.jpg')).status, 404);
    assert.equal((await ask('https://abc.public.blob.vercel-storage.com/media/site/x.jpg')).status, 404, 'no Blob fake here');
  } finally {
    await srv.close();
  }
});

test('Vercel source patterns', () => {
  assert.ok(sourceToRegExp('/').test('/'));
  assert.ok(!sourceToRegExp('/').test('/x'));
  assert.ok(!sourceToRegExp('/gallery').test('/gallery/'));
  assert.ok(sourceToRegExp('/api/admin/:path*').test('/api/admin'));
  assert.ok(sourceToRegExp('/api/admin/:path*').test('/api/admin/a/b'));
  assert.ok(!sourceToRegExp('/pay').test('/payx'));
  assert.ok(sourceToRegExp('/(.*)').test('/anything/at/all'));
});

test('step 25: an idle connection outlives every test client\'s idle time, so a reused one is never closed under it', async () => {
  // the client's side: Node's default agent (Playwright's request fixture) keeps an idle connection this long
  assert.equal(globalAgent.options.timeout, CLIENT_IDLE_MS);
  assert.ok(KEEP_ALIVE_MS >= CLIENT_IDLE_MS * 10, 'a wide margin over the client');
  assert.ok(HEADERS_TIMEOUT_MS > KEEP_ALIVE_MS && HEADERS_TIMEOUT_MS - KEEP_ALIVE_MS <= 5000, 'headersTimeout just above it');
  const srv = await startServer({ port: 0, hosts: ['127.0.0.1'], log: { info() {}, error() {} } });
  const agent = new Agent({ keepAlive: true, maxSockets: 1, timeout: CLIENT_IDLE_MS * 3, rejectUnauthorized: false });
  try {
    const [server] = srv.servers;
    assert.equal(server.keepAliveTimeout, KEEP_ALIVE_MS);
    assert.equal(server.headersTimeout, HEADERS_TIMEOUT_MS);
    const port = server.address().port;
    const one = (path) => new Promise((ok, fail) => {
      const req = httpsRequest({ host: '127.0.0.1', port, path, method: 'HEAD', agent }, (res) => {
        res.resume();
        res.on('end', () => ok({ status: res.statusCode, keepAlive: res.headers['keep-alive'], reused: req.reusedSocket }));
      });
      req.on('error', fail);
      req.end();
    });
    const first = await one('/ui.js');
    assert.equal(first.status, 200);
    assert.equal(first.keepAlive, `timeout=${KEEP_ALIVE_MS / 1000}`, 'the server says how long it keeps an idle connection');
    // Idle past Node's default server keep-alive (5 seconds), then sent again on the same connection: it is still open.
    await new Promise((ok) => setTimeout(ok, CLIENT_IDLE_MS + 500));
    const again = await one('/ui.js');
    assert.equal(again.status, 200);
    assert.equal(again.reused, true, 'the same connection, not a new one');
  } finally {
    agent.destroy();
    await srv.close();
  }
});
