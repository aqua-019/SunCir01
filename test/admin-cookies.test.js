import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readCookies, sessionFromCookies, serializeCookie, sessionCookies, clearedCookies,
  ACCESS_COOKIE, REFRESH_COOKIE, REFRESH_MAX_AGE,
} from '../lib/admin/cookies.js';

const attrs = (c) => c.split(';').slice(1).map((s) => s.trim());

test('the cookie names carry the __Host- prefix', () => {
  assert.equal(ACCESS_COOKIE, '__Host-sc-access');
  assert.equal(REFRESH_COOKIE, '__Host-sc-refresh');
});

test('readCookies: names, values, spacing, quotes and percent-encoding', () => {
  assert.deepEqual(readCookies('a=1; b=two;c = 3'), { a: '1', b: 'two', c: '3' });
  assert.deepEqual(readCookies('q="quoted"; p=a%3Db%20c'), { q: 'quoted', p: 'a=b c' });
  assert.deepEqual(readCookies('bad=%E0%A4%A'), { bad: '%E0%A4%A' }, 'broken percent-encoding is kept as sent');
  assert.deepEqual(readCookies('x=1; x=2'), { x: '1' }, 'the first of a name wins');
  assert.deepEqual(readCookies('=nameless; novalue; ok=1'), { ok: '1' });
  assert.deepEqual(readCookies(''), {});
  assert.deepEqual(readCookies(null), {});
  assert.deepEqual(readCookies('token=abc.def=='), { token: 'abc.def==' }, 'only the first = splits name from value');
});

test('sessionFromCookies: the two tokens, empty counts as missing', () => {
  assert.deepEqual(sessionFromCookies(`other=1; ${ACCESS_COOKIE}=aaa; ${REFRESH_COOKIE}=rrr`), { access: 'aaa', refresh: 'rrr' });
  assert.deepEqual(sessionFromCookies(`${ACCESS_COOKIE}=; ${REFRESH_COOKIE}=rrr`), { access: null, refresh: 'rrr' });
  assert.deepEqual(sessionFromCookies(undefined), { access: null, refresh: null });
  assert.deepEqual(sessionFromCookies('sc-access=aaa'), { access: null, refresh: null }, 'a cookie without the prefix is not ours');
});

test('serializeCookie: HttpOnly, Secure, SameSite=Lax, Path=/, no Domain, the value encoded', () => {
  const c = serializeCookie(ACCESS_COOKIE, 'a b;c', 3600);
  assert.equal(c.split(';')[0], '__Host-sc-access=a%20b%3Bc');
  const a = attrs(c);
  for (const want of ['Path=/', 'Max-Age=3600', 'HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(a.includes(want), want);
  assert.ok(!/domain=/i.test(c), '__Host- cookies must not name a Domain');
  assert.ok(!/expires=/i.test(c));
  assert.ok(attrs(serializeCookie('n', 'v', -5)).includes('Max-Age=0'));
  assert.ok(attrs(serializeCookie('n', 'v', 12.9)).includes('Max-Age=12'));
});

test('sessionCookies: access lives as long as the token, refresh 30 days', () => {
  const [access, refresh] = sessionCookies({ access_token: 'eyJ.a.b', refresh_token: 'r-1', expires_in: 3600 });
  assert.ok(access.startsWith(`${ACCESS_COOKIE}=eyJ.a.b;`));
  assert.ok(attrs(access).includes('Max-Age=3600'));
  assert.ok(refresh.startsWith(`${REFRESH_COOKIE}=r-1;`));
  assert.ok(attrs(refresh).includes(`Max-Age=${REFRESH_MAX_AGE}`));
  assert.equal(REFRESH_MAX_AGE, 2592000);
  const odd = (expires_in) => attrs(sessionCookies({ access_token: 'a', refresh_token: 'r', expires_in })[0]).find((s) => s.startsWith('Max-Age'));
  assert.equal(odd(undefined), 'Max-Age=3600');
  assert.equal(odd(5), 'Max-Age=60');
  assert.equal(odd(999999), 'Max-Age=86400');
});

test('clearedCookies: both cookies, empty, Max-Age=0, same attributes so the browser replaces them', () => {
  const [a, r] = clearedCookies();
  assert.ok(a.startsWith(`${ACCESS_COOKIE}=;`));
  assert.ok(r.startsWith(`${REFRESH_COOKIE}=;`));
  for (const c of [a, r]) {
    for (const want of ['Path=/', 'Max-Age=0', 'HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(attrs(c).includes(want), want);
  }
});
