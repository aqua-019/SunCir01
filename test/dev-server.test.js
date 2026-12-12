// scripts/dev-server.mjs reads vercel.json and applies its redirects, rewrites and headers the way Vercel does, so the
// browser tests see the same addresses and headers as a deployment. One test starts the server on a free port, with no
// database settings, to see the headers and the page function end to end.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { loadVercelConfig, headersFor, route, resolvePath, sourceToRegExp, redirectFor, startServer } from '../scripts/dev-server.mjs';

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
  assert.match(at('/admin/').target.file, /public\/admin\/index\.html$/);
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

test('Vercel source patterns', () => {
  assert.ok(sourceToRegExp('/').test('/'));
  assert.ok(!sourceToRegExp('/').test('/x'));
  assert.ok(!sourceToRegExp('/gallery').test('/gallery/'));
  assert.ok(sourceToRegExp('/api/admin/:path*').test('/api/admin'));
  assert.ok(sourceToRegExp('/api/admin/:path*').test('/api/admin/a/b'));
  assert.ok(!sourceToRegExp('/pay').test('/payx'));
  assert.ok(sourceToRegExp('/(.*)').test('/anything/at/all'));
});
