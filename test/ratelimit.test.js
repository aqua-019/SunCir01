import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rateKey, clientIp, clientBucket, utcDate, secretFromEnv, checkRateLimit, rateLimitedResponse, RATE_LIMITS, RATE_LIMIT_MESSAGE,
  subjectKey, emailSubject, checkRateLimitFor, RATE_LIMIT_EMAIL_MESSAGE,
} from '../lib/ratelimit.js';

const secret = secretFromEnv({ SUPABASE_SECRET_KEY: 'sb_secret_test_only' });
const key = (over = {}) => rateKey({ route: 'message', ip: '203.0.113.7', date: '2026-12-09', secret, ...over });

test('the key is 64 hex characters and holds no IP', () => {
  const k = key();
  assert.match(k, /^[0-9a-f]{64}$/);
  assert.ok(!k.includes('203.0.113.7'));
  assert.equal(k, key(), 'the same route, client and day give the same key');
});

test('the key changes with the route, the client, the UTC day and the secret', () => {
  const k = key();
  assert.notEqual(key({ route: 'register' }), k);
  assert.notEqual(key({ ip: '203.0.113.8' }), k);
  assert.notEqual(key({ date: '2026-12-10' }), k);
  assert.notEqual(key({ secret: secretFromEnv({ SUPABASE_SECRET_KEY: 'another' }) }), k);
});

test('IPv6 clients are counted by their /64', () => {
  assert.equal(key({ ip: '2001:db8:1:2:aaaa::1' }), key({ ip: '2001:db8:1:2:bbbb:cccc:dddd:eeee' }));
  assert.notEqual(key({ ip: '2001:db8:1:2::1' }), key({ ip: '2001:db8:1:3::1' }));
  assert.equal(clientBucket('2001:DB8::1'), '2001:0db8:0000:0000::/64');
  assert.equal(clientBucket('203.0.113.7'), '203.0.113.7');
  assert.equal(clientBucket('::ffff:203.0.113.7'), '::ffff:203.0.113.7');
  assert.equal(clientBucket(''), 'unknown');
});

test('clientIp reads the headers Vercel sets, first address only', () => {
  const h = (o) => new Headers(o);
  assert.equal(clientIp(h({ 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' })), '203.0.113.7');
  assert.equal(clientIp(h({ 'x-vercel-forwarded-for': '198.51.100.2' })), '198.51.100.2');
  assert.equal(clientIp(h({ 'x-forwarded-for': '198.51.100.3, 10.0.0.1' })), '198.51.100.3');
  assert.equal(clientIp(h({})), 'unknown');
});

test('utcDate is the UTC calendar day', () => {
  assert.equal(utcDate(new Date('2026-12-10T03:30:00Z')), '2026-12-10');
  assert.equal(utcDate(new Date('2026-12-09T23:59:59-05:00')), '2026-12-10');
});

const req = (ip = '203.0.113.7') => new Request('https://example.invalid/api/message', { method: 'POST', headers: { 'x-real-ip': ip } });
const quiet = () => { const lines = []; return { lines, log: { error: (...a) => lines.push(a.join(' ')) } }; };

test('checkRateLimit: allowed, with the limit for the route', async () => {
  const calls = [];
  const rpc = async (name, args) => { calls.push([name, args]); return { data: { allowed: true, remaining: 5 }, error: null }; };
  assert.deepEqual(await checkRateLimit(req(), 'message', { rpc, secret, now: () => new Date('2026-12-09T12:00:00Z') }), { ok: true });
  assert.equal(calls[0][0], 'rate_limit_hit');
  assert.deepEqual(calls[0][1], { p_key: key(), p_limit: RATE_LIMITS.message.max, p_window_seconds: 600 });
  await checkRateLimit(req(), 'register', { rpc, secret });
  assert.equal(calls[1][1].p_limit, 20);
  assert.equal(RATE_LIMITS.message.max, 6);
});

test('checkRateLimit: over the limit answers with the wait in seconds', async () => {
  const rpc = async () => ({ data: { allowed: false, retry_after: 412.3 }, error: null });
  assert.deepEqual(await checkRateLimit(req(), 'message', { rpc, secret }), { ok: false, retryAfter: 413 });
  const odd = async () => ({ data: { allowed: false, retry_after: null }, error: null });
  assert.deepEqual(await checkRateLimit(req(), 'message', { rpc: odd, secret }), { ok: false, retryAfter: 600 });
});

test('checkRateLimit: a broken limiter lets the request through and logs a code only', async () => {
  const q = quiet();
  const rpc = async () => ({ data: null, error: { code: 'PGRST202', message: 'function not found' } });
  assert.deepEqual(await checkRateLimit(req(), 'message', { rpc, secret, log: q.log }), { ok: true });
  const throws = async () => { throw Object.assign(new Error('boom'), { name: 'TimeoutError' }); };
  assert.deepEqual(await checkRateLimit(req(), 'register', { rpc: throws, secret, log: q.log }), { ok: true });
  assert.equal(q.lines.length, 2);
  assert.ok(q.lines[0].includes('PGRST202') && q.lines[1].includes('TimeoutError'));
  assert.ok(q.lines.every((l) => !l.includes('203.0.113.7')));
});

test('the 429 answer', async () => {
  const r = rateLimitedResponse(413);
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '413');
  assert.deepEqual(await r.json(), { error: { code: 'rate_limited', message: RATE_LIMIT_MESSAGE, field: null } });
  assert.equal(RATE_LIMIT_MESSAGE, 'Too many tries from this connection. Wait a few minutes and try again.');
});

test('the portal sign-in limits sit with the others', () => {
  assert.deepEqual(RATE_LIMITS.login, { max: 20, windowSeconds: 600 });
  assert.deepEqual(RATE_LIMITS.login_email, { max: 10, windowSeconds: 900 });
});

test('rateKey is subjectKey with the client bucket as the subject', () => {
  assert.equal(key(), subjectKey({ route: 'message', subject: clientBucket('203.0.113.7'), date: '2026-12-09', secret }));
});

test('emailSubject: one key per address, whatever the case or spacing, and never the address itself', () => {
  assert.equal(emailSubject(' Sasha@Example.COM '), emailSubject('sasha@example.com'));
  assert.notEqual(emailSubject('sasha@example.com'), emailSubject('jo@example.com'));
  const k = subjectKey({ route: 'login_email', subject: emailSubject('sasha@example.com'), date: '2026-12-09', secret });
  assert.match(k, /^[0-9a-f]{64}$/);
  assert.ok(!k.includes('sasha'));
  assert.notEqual(k, subjectKey({ route: 'login', subject: emailSubject('sasha@example.com'), date: '2026-12-09', secret }));
});

test('checkRateLimitFor: counts against the subject, with the limit for the route', async () => {
  const calls = [];
  const rpc = async (name, args) => { calls.push(args); return { data: { allowed: calls.length < 2, retry_after: 300 }, error: null }; };
  const subject = emailSubject('sasha@example.com');
  const deps = { rpc, secret, now: () => new Date('2026-12-09T12:00:00Z') };
  assert.deepEqual(await checkRateLimitFor('login_email', subject, deps), { ok: true });
  assert.deepEqual(await checkRateLimitFor('login_email', subject, deps), { ok: false, retryAfter: 300 });
  assert.deepEqual(calls[0], { p_key: subjectKey({ route: 'login_email', subject, date: '2026-12-09', secret }), p_limit: 10, p_window_seconds: 900 });
  assert.equal(rateLimitedResponse(300, RATE_LIMIT_EMAIL_MESSAGE).status, 429);
});
