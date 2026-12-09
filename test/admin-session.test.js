import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readClaims, isExpired, authenticate } from '../lib/admin/session.js';
import { classifyAuthError, authConfig, supabaseAuth } from '../lib/admin/auth.js';

const NOW = Date.parse('2026-12-09T15:00:00Z');
const now = () => NOW;
const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const fresh = jwt({ exp: NOW / 1000 + 3600, sub: 'u1' });
const stale = jwt({ exp: NOW / 1000 - 1, sub: 'u1' });
const user = { id: 'u1' };
const session = { access_token: fresh, refresh_token: 'r2', expires_in: 3600 };
const rejected = (code) => ({ ok: false, error: { kind: 'rejected', code } });
const unavailable = (code = 'auth_unreachable') => ({ ok: false, error: { kind: 'unavailable', code } });

function fakeAuth({ getUser = { ok: true, user }, refresh = { ok: true, user, session } } = {}) {
  const calls = [];
  return {
    calls,
    async getUser(t) { calls.push(['getUser', t]); return getUser; },
    async refresh(t) { calls.push(['refresh', t]); return refresh; },
  };
}

test('readClaims and isExpired: read without trusting, 10 seconds of leeway', () => {
  assert.equal(readClaims(fresh).sub, 'u1');
  assert.equal(readClaims('not a jwt'), null);
  assert.equal(readClaims('a.%%%.c'), null);
  assert.equal(isExpired(fresh, NOW), false);
  assert.equal(isExpired(stale, NOW), true);
  assert.equal(isExpired(jwt({ exp: NOW / 1000 + 5 }), NOW), true, 'within the leeway counts as expired');
  assert.equal(isExpired(jwt({ sub: 'u1' }), NOW), true, 'no exp: expired');
  assert.equal(isExpired(null, NOW), true);
});

test('no cookies: signed out, Auth is not asked', async () => {
  const auth = fakeAuth();
  assert.deepEqual(await authenticate({ access: null, refresh: null }, auth, { now }), { ok: false, code: 'no_session' });
  assert.deepEqual(await authenticate(undefined, auth, { now }), { ok: false, code: 'no_session' });
  assert.equal(auth.calls.length, 0);
});

test('a live access token is checked with the Auth server, and no refresh happens', async () => {
  const auth = fakeAuth();
  const a = await authenticate({ access: fresh, refresh: 'r1' }, auth, { now });
  assert.deepEqual(a, { ok: true, user, accessToken: fresh, session: null });
  assert.deepEqual(auth.calls, [['getUser', fresh]]);
});

test('an expired access token is refreshed once, without asking getUser', async () => {
  const auth = fakeAuth();
  const a = await authenticate({ access: stale, refresh: 'r1' }, auth, { now });
  assert.equal(a.ok, true);
  assert.equal(a.session, session);
  assert.equal(a.accessToken, fresh);
  assert.deepEqual(auth.calls, [['refresh', 'r1']]);
});

test('only a refresh cookie (the access cookie ran out): refreshed', async () => {
  const auth = fakeAuth();
  const a = await authenticate({ access: null, refresh: 'r1' }, auth, { now });
  assert.equal(a.ok, true);
  assert.deepEqual(auth.calls, [['refresh', 'r1']]);
});

test('a refused refresh is signed out', async () => {
  const auth = fakeAuth({ refresh: rejected('refresh_token_not_found') });
  assert.deepEqual(await authenticate({ access: stale, refresh: 'r1' }, auth, { now }), { ok: false, code: 'refresh_token_not_found' });
  assert.deepEqual(await authenticate({ access: stale, refresh: null }, fakeAuth(), { now }), { ok: false, code: 'expired' });
});

test('a revoked session, a deleted or banned user: signed out at once, no refresh tried', async () => {
  for (const code of ['session_not_found', 'user_not_found', 'user_banned']) {
    const auth = fakeAuth({ getUser: rejected(code) });
    assert.deepEqual(await authenticate({ access: fresh, refresh: 'r1' }, auth, { now }), { ok: false, code });
    assert.deepEqual(auth.calls.map((c) => c[0]), ['getUser'], code);
  }
});

test('another refusal of a live token (a bad signature, say) falls back to one refresh', async () => {
  const auth = fakeAuth({ getUser: rejected('bad_jwt') });
  const a = await authenticate({ access: fresh, refresh: 'r1' }, auth, { now });
  assert.equal(a.ok, true);
  assert.deepEqual(auth.calls.map((c) => c[0]), ['getUser', 'refresh']);
});

test('Auth unreachable is "unavailable", never signed out', async () => {
  assert.deepEqual(await authenticate({ access: fresh, refresh: 'r1' }, fakeAuth({ getUser: unavailable() }), { now }),
    { ok: false, unavailable: true, code: 'auth_unreachable' });
  assert.deepEqual(await authenticate({ access: stale, refresh: 'r1' }, fakeAuth({ refresh: unavailable('request_timeout') }), { now }),
    { ok: false, unavailable: true, code: 'request_timeout' });
});

test('classifyAuthError: refusals and outages', () => {
  assert.deepEqual(classifyAuthError({ status: 400, code: 'invalid_credentials' }), { kind: 'rejected', code: 'invalid_credentials', status: 400, reasons: undefined });
  assert.deepEqual(classifyAuthError({ status: 422, code: 'weak_password', reasons: ['length', 'pwned'] }).reasons, ['length', 'pwned']);
  assert.equal(classifyAuthError({ status: 403, code: 'session_not_found' }).kind, 'rejected');
  assert.equal(classifyAuthError({ status: 0, name: 'AuthRetryableFetchError' }).kind, 'unavailable');
  assert.equal(classifyAuthError({ status: 0, name: 'AuthRetryableFetchError' }).code, 'AuthRetryableFetchError');
  assert.equal(classifyAuthError({ status: 502 }).kind, 'unavailable');
  assert.equal(classifyAuthError({ status: 429, code: 'over_request_rate_limit' }).kind, 'unavailable');
  assert.equal(classifyAuthError({ code: 'auth_not_configured' }).kind, 'unavailable');
  assert.equal(classifyAuthError({}).code, 'auth_unreachable');
});

test('authConfig: the publishable key, or the anon key, and plain names for what is missing', () => {
  assert.deepEqual(authConfig({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'pk', SUPABASE_ANON_KEY: 'ak' }),
    { url: 'https://x.supabase.co', key: 'pk', missing: [] });
  assert.equal(authConfig({ SUPABASE_URL: 'u', SUPABASE_ANON_KEY: 'ak' }).key, 'ak');
  assert.deepEqual(authConfig({}).missing, ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY']);
  assert.ok(!('SUPABASE_SECRET_KEY' in authConfig({ SUPABASE_SECRET_KEY: 's' })), 'the secret key is never the session key');
  assert.equal(authConfig({ SUPABASE_URL: 'u', SUPABASE_SECRET_KEY: 's' }).key, '');
});

test('supabaseAuth without settings: every call answers "unavailable" with auth_not_configured, nothing throws', async () => {
  const auth = supabaseAuth({});
  for (const r of [await auth.signIn('a@example.com', 'x'), await auth.refresh('r'), await auth.getUser('t')]) {
    assert.deepEqual(r, { ok: false, error: { kind: 'unavailable', code: 'auth_not_configured', status: 0 } });
  }
});
