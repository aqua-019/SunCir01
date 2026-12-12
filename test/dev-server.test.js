// scripts/dev-server.mjs reads vercel.json and applies its rewrites and headers the way Vercel does, so the browser
// tests see the same addresses and headers as a deployment. Pure: no server is started.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadVercelConfig, headersFor, route, resolvePath, sourceToRegExp } from '../scripts/dev-server.mjs';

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

test('/pay and /gallery serve their pages; files come from public/ only', () => {
  assert.match(at('/pay').target.file, /public\/pay\/index\.html$/);
  assert.match(at('/gallery').target.file, /public\/gallery\/index\.html$/);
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

test('Vercel source patterns', () => {
  assert.ok(sourceToRegExp('/api/admin/:path*').test('/api/admin'));
  assert.ok(sourceToRegExp('/api/admin/:path*').test('/api/admin/a/b'));
  assert.ok(!sourceToRegExp('/pay').test('/payx'));
  assert.ok(sourceToRegExp('/(.*)').test('/anything/at/all'));
});
