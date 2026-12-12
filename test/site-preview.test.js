// lib/site/preview.js: Editor Mode's preview tokens. Made, checked, expired, altered, for another version, with
// another key, both lifetimes, and an expiry further ahead than its kind allows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { previewKey, makeToken, verifyToken, previewPath, LIFETIMES, KINDS } from '../lib/site/preview.js';

const ENV = { SUPABASE_SECRET_KEY: 'sb_secret_for_the_tests_only' };
const KEY = previewKey(ENV);
const ID = '0b7a6f0e-3c1d-4e8a-9f2b-5d6c7e8f9a0b';
const OTHER = '1c8b7a1f-4d2e-4f9b-8a3c-6e7d8f9a0b1c';
const T0 = Date.parse('2030-01-10T17:00:00Z');
const at = (seconds) => T0 + seconds * 1000;
// A token signed as lib/site/preview.js signs one, for the cases it would never make itself.
const signed = (id, expires, kind, key = KEY) => `v1.${id}.${expires}.${createHmac('sha256', key).update(`v1.${id}.${expires}.${kind}`).digest('base64url')}`;

test('the key is derived from the secret key under its own label: never the secret itself, nor the rate limiter\'s key', () => {
  assert.ok(Buffer.isBuffer(KEY));
  assert.equal(KEY.length, 32);
  assert.notEqual(KEY.toString(), ENV.SUPABASE_SECRET_KEY);
  const rate = createHmac('sha256', ENV.SUPABASE_SECRET_KEY).update('sunset-circuit/rate-limit/v1').digest();
  assert.notDeepEqual(KEY, rate);
  assert.deepEqual(previewKey(ENV), KEY, 'the same secret gives the same key on every instance');
  assert.equal(previewKey({}), null);
  assert.equal(previewKey({ SUPABASE_SECRET_KEY: '' }), null);
});

test('a token is v1.<id>.<expires>.<signature>, and checks out as the version and kind it was made for', () => {
  for (const kind of KINDS) {
    const { token, expires_at } = makeToken({ id: ID, kind, key: KEY, now: T0 });
    assert.match(token, /^v1\.[0-9a-f-]{36}\.\d+\.[A-Za-z0-9_-]{43}$/);
    const expires = T0 / 1000 + LIFETIMES[kind];
    assert.equal(token.split('.')[2], String(expires));
    assert.equal(expires_at, new Date(expires * 1000).toISOString());
    assert.deepEqual(verifyToken(token, { key: KEY, now: T0 }), { ok: true, id: ID, kind, expires });
  }
});

test('the two lifetimes: the Editor\'s frame 2 hours, a shared link 24 hours', () => {
  assert.deepEqual(LIFETIMES, { frame: 7200, share: 86400 });
  const frame = makeToken({ id: ID, kind: 'frame', key: KEY, now: T0 }).token;
  const share = makeToken({ id: ID, kind: 'share', key: KEY, now: T0 }).token;
  assert.equal(verifyToken(frame, { key: KEY, now: at(7199) }).ok, true);
  assert.deepEqual(verifyToken(frame, { key: KEY, now: at(7200) }), { ok: false, reason: 'expired' });
  assert.equal(verifyToken(share, { key: KEY, now: at(7200) }).ok, true);
  assert.equal(verifyToken(share, { key: KEY, now: at(86399) }).ok, true);
  assert.deepEqual(verifyToken(share, { key: KEY, now: at(86400) }), { ok: false, reason: 'expired' });
  assert.deepEqual(verifyToken(share, { key: KEY, now: at(10 * 86400) }), { ok: false, reason: 'expired' });
});

test('an altered token is refused: any character of the signature, the id, the expiry or the prefix', () => {
  const { token } = makeToken({ id: ID, kind: 'share', key: KEY, now: T0 });
  const [v, id, exp, sig] = token.split('.');
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  for (let i = 0; i < sig.length; i++) {
    const c = B64[(B64.indexOf(sig[i]) + 1) % 64];
    const bad = [v, id, exp, sig.slice(0, i) + c + sig.slice(i + 1)].join('.');
    assert.equal(verifyToken(bad, { key: KEY, now: T0 }).ok, false, `signature character ${i}`);
  }
  // The last of the 43 characters carries two bits base64url does not use: every other spelling of it is refused too,
  // though three of them decode to the same bytes.
  for (const c of B64) {
    if (c === sig[42]) continue;
    const bad = [v, id, exp, sig.slice(0, 42) + c].join('.');
    assert.deepEqual(verifyToken(bad, { key: KEY, now: T0 }), { ok: false, reason: 'bad_signature' }, `last character ${c}`);
  }
  assert.deepEqual(verifyToken([v, id, String(Number(exp) + 60), sig].join('.'), { key: KEY, now: T0 }), { ok: false, reason: 'bad_signature' });
  assert.deepEqual(verifyToken([v, id.replace(/.$/, (d) => (d === 'b' ? 'c' : 'b')), exp, sig].join('.'), { key: KEY, now: T0 }), { ok: false, reason: 'bad_signature' });
  assert.deepEqual(verifyToken(['v2', id, exp, sig].join('.'), { key: KEY, now: T0 }), { ok: false, reason: 'malformed' });
  assert.deepEqual(verifyToken(token.toUpperCase(), { key: KEY, now: T0 }), { ok: false, reason: 'malformed' });
  assert.deepEqual(verifyToken(token + '=', { key: KEY, now: T0 }), { ok: false, reason: 'malformed' });
  assert.deepEqual(verifyToken(' ' + token, { key: KEY, now: T0 }), { ok: false, reason: 'malformed' });
  for (const nothing of ['', null, undefined, 42, {}, 'v1..1.x']) {
    assert.deepEqual(verifyToken(nothing, { key: KEY, now: T0 }), { ok: false, reason: 'malformed' });
  }
});

test('a token opens only its own version: its signature does not hold for another id', () => {
  const { token } = makeToken({ id: ID, kind: 'frame', key: KEY, now: T0 });
  const moved = token.replace(ID, OTHER);
  assert.deepEqual(verifyToken(moved, { key: KEY, now: T0 }), { ok: false, reason: 'bad_signature' });
  assert.equal(verifyToken(makeToken({ id: OTHER, kind: 'frame', key: KEY, now: T0 }).token, { key: KEY, now: T0 }).id, OTHER);
});

test('a token made with another key is refused; with no key nothing is made or accepted', () => {
  const otherKey = previewKey({ SUPABASE_SECRET_KEY: 'another_project_secret' });
  const { token } = makeToken({ id: ID, kind: 'share', key: otherKey, now: T0 });
  assert.deepEqual(verifyToken(token, { key: KEY, now: T0 }), { ok: false, reason: 'bad_signature' });
  assert.deepEqual(verifyToken(token, { key: null, now: T0 }), { ok: false, reason: 'no_key' });
  assert.throws(() => makeToken({ id: ID, kind: 'share', key: null, now: T0 }), { code: 'preview_off' });
});

test('the kind is signed, not written: a frame token cannot be stretched to a shared link\'s day', () => {
  // Signed as a frame token, but with a shared link's expiry: no kind's signature matches it with a lifetime that fits.
  const stretched = signed(ID, T0 / 1000 + LIFETIMES.share, 'frame');
  assert.deepEqual(verifyToken(stretched, { key: KEY, now: T0 }), { ok: false, reason: 'too_long' });
  // A minute of slack for clocks that differ between instances, and no more.
  assert.equal(verifyToken(signed(ID, T0 / 1000 + LIFETIMES.frame + 60, 'frame'), { key: KEY, now: T0 }).ok, true);
  assert.deepEqual(verifyToken(signed(ID, T0 / 1000 + LIFETIMES.frame + 61, 'frame'), { key: KEY, now: T0 }), { ok: false, reason: 'too_long' });
  assert.deepEqual(verifyToken(signed(ID, T0 / 1000 + LIFETIMES.share + 61, 'share'), { key: KEY, now: T0 }), { ok: false, reason: 'too_long' });
});

test('only a version id and a known kind make a token', () => {
  assert.throws(() => makeToken({ id: 'not-a-uuid', kind: 'share', key: KEY }), { code: 'invalid_id' });
  assert.throws(() => makeToken({ id: ID.toUpperCase(), kind: 'share', key: KEY }), { code: 'invalid_id' });
  assert.throws(() => makeToken({ id: ID, kind: 'forever', key: KEY }), { code: 'invalid_kind' });
  assert.throws(() => makeToken({ id: ID, key: KEY }), { code: 'invalid_kind' });
});

test('where a version is previewed: each page at its own address, the pay page framed through /api/page', () => {
  const t = 'v1.x.1.y';
  assert.equal(previewPath('home', t, 'frame'), '/?preview=v1.x.1.y');
  assert.equal(previewPath('home', t, 'share'), '/?preview=v1.x.1.y');
  assert.equal(previewPath('gallery', t, 'share'), '/gallery?preview=v1.x.1.y');
  assert.equal(previewPath('pay', t, 'share'), '/pay?preview=v1.x.1.y');
  assert.equal(previewPath('pay', t, 'frame'), '/api/page?p=pay&preview=v1.x.1.y', '/pay may not be framed (X-Frame-Options: DENY)');
  assert.equal(previewPath('home', 'a b&c', 'share'), '/?preview=a%20b%26c');
});
