import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteOrigins, isSameOrigin, checkPost } from '../lib/admin/origin.js';

const URL_ = 'https://suncirc-git-step-4.vercel.app/api/admin?route=login';
const post = (headers = {}, url = URL_) => new Request(url, { method: 'POST', headers });

test('siteOrigins: the URL the function saw and the host the browser asked for', () => {
  const r = post({ host: 'sunset-circuit.com', 'x-forwarded-host': 'www.sunset-circuit.com', 'x-forwarded-proto': 'https' });
  assert.deepEqual([...siteOrigins(r)].sort(), ['https://suncirc-git-step-4.vercel.app', 'https://www.sunset-circuit.com']);
  const local = post({ host: 'localhost:3000', 'x-forwarded-proto': 'http' }, 'http://localhost:3000/api/admin/login');
  assert.deepEqual([...siteOrigins(local)], ['http://localhost:3000']);
  const odd = post({ 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'javascript' });
  assert.deepEqual([...siteOrigins(odd)], ['https://suncirc-git-step-4.vercel.app'], 'a strange protocol adds nothing');
});

test('same origin: a matching Origin passes, in any letter case', () => {
  assert.equal(isSameOrigin(post({ origin: 'https://suncirc-git-step-4.vercel.app' })), true);
  assert.equal(isSameOrigin(post({ origin: 'HTTPS://SUNCIRC-GIT-STEP-4.VERCEL.APP' })), true);
  assert.equal(isSameOrigin(post({ origin: 'https://sunset-circuit.com', 'x-forwarded-host': 'sunset-circuit.com' })), true);
  assert.equal(isSameOrigin(post({ origin: 'https://suncirc-git-step-4.vercel.app', 'sec-fetch-site': 'same-origin' })), true);
});

test('another site is refused', () => {
  assert.equal(isSameOrigin(post({ origin: 'https://evil.example' })), false);
  assert.equal(isSameOrigin(post({ origin: 'http://suncirc-git-step-4.vercel.app' })), false, 'http is not https');
  assert.equal(isSameOrigin(post({ origin: 'https://suncirc-git-step-4.vercel.app.evil.example' })), false);
  assert.equal(isSameOrigin(post({ origin: 'null' })), false);
  assert.equal(isSameOrigin(post({ origin: 'https://evil.example', 'sec-fetch-site': 'same-origin' })), false);
});

test('Sec-Fetch-Site: same-origin stands in for a missing Origin; anything else refuses', () => {
  assert.equal(isSameOrigin(post({ 'sec-fetch-site': 'same-origin' })), true);
  assert.equal(isSameOrigin(post({ 'sec-fetch-site': 'same-site' })), false);
  assert.equal(isSameOrigin(post({ 'sec-fetch-site': 'cross-site' })), false);
  assert.equal(isSameOrigin(post({ 'sec-fetch-site': 'none' })), false);
  assert.equal(isSameOrigin(post({ origin: 'https://suncirc-git-step-4.vercel.app', 'sec-fetch-site': 'cross-site' })), false,
    'a cross-site fetch is refused even when Origin looks right');
  assert.equal(isSameOrigin(post({})), false, 'neither header: refused');
});

test('checkPost: origin first, then JSON', () => {
  const origin = 'https://suncirc-git-step-4.vercel.app';
  assert.equal(checkPost(post({ origin, 'content-type': 'application/json' })), null);
  assert.equal(checkPost(post({ origin, 'content-type': 'application/json; charset=utf-8' })), null);
  assert.deepEqual(checkPost(post({ origin: 'https://evil.example', 'content-type': 'application/json' })),
    { status: 403, code: 'cross_origin', message: 'This request did not come from the team portal on this site.' });
  for (const type of [undefined, 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
    const headers = { origin };
    if (type) headers['content-type'] = type;
    assert.equal(checkPost(post(headers))?.status, 415, String(type));
    assert.equal(checkPost(post(headers))?.code, 'not_json');
  }
});
