import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sendEmail, emailConfig, emailHealth, parseInbox, isTestAddress, idempotencyKey, retryAfterMs, RESEND_URL, IDEMPOTENCY_KEY_MAX,
} from '../lib/email.js';

const KEY = 're_test_not_a_real_key_0000';
const ON = { RESEND_API_KEY: KEY, EMAIL_FROM: 'Sunset Circuit <passes@sunset-circuit.com>', TEAM_INBOX: '' };

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

// A fetch that answers from a list, one answer per call, and remembers every call.
function fakeFetch(...answers) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const a = answers[Math.min(calls.length - 1, answers.length - 1)];
    if (a instanceof Error) throw a;
    return typeof a === 'function' ? a() : a;
  };
  fn.calls = calls;
  return fn;
}

// Everything sendEmail would record and log, kept for the assertions.
function harness(env, ...answers) {
  const fetch = fakeFetch(...answers);
  const records = [];
  const lines = [];
  const sleeps = [];
  const log = { info: (...a) => lines.push(a.join(' ')), warn: (...a) => lines.push(a.join(' ')), error: (...a) => lines.push(a.join(' ')) };
  const deps = { fetch, env, record: async (e) => { records.push(e); }, sleep: async (ms) => { sleeps.push(ms); }, log };
  return { fetch, records, lines, sleeps, deps };
}

const msg = (over = {}) => ({
  kind: 'pass',
  to: 'ana@sunsetfamily.org',
  subject: 'Your pass for December Circuit, Sat Dec 19',
  text: 'Your check-in pass: SC-2345-6789-AFHK',
  html: '<p>Your check-in pass</p>',
  replyTo: 'hello@sunset-circuit.com',
  idempotencyKey: 'pass/0b8f6a2e-3c1d-4e5f-9a7b-1c2d3e4f5a6b',
  registrationId: '0b8f6a2e-3c1d-4e5f-9a7b-1c2d3e4f5a6b',
  ...over,
});

// Logs carry codes only: no address, no subject, no body and never the key.
function assertQuietLogs(lines) {
  for (const l of lines) {
    assert.ok(!l.includes('@'), `a log line holds an address: ${l}`);
    assert.ok(!l.includes(KEY), 'a log line holds the key');
    assert.ok(!/SC-2345|December Circuit/.test(l), `a log line holds content: ${l}`);
  }
}

test('sent: one POST to Resend with the documented body and headers', async () => {
  const h = harness(ON, json(200, { id: 'email_123' }));
  const r = await sendEmail(msg(), h.deps);
  assert.deepEqual(r, { status: 'sent', id: 'email_123', reason: null });
  assert.equal(h.fetch.calls.length, 1);
  const { url, init, body } = h.fetch.calls[0];
  assert.equal(url, RESEND_URL);
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.authorization, `Bearer ${KEY}`);
  assert.equal(init.headers['idempotency-key'], 'pass/0b8f6a2e-3c1d-4e5f-9a7b-1c2d3e4f5a6b');
  assert.deepEqual(body, {
    from: ON.EMAIL_FROM,
    to: ['ana@sunsetfamily.org'],
    subject: 'Your pass for December Circuit, Sat Dec 19',
    text: 'Your check-in pass: SC-2345-6789-AFHK',
    html: '<p>Your check-in pass</p>',
    reply_to: ['hello@sunset-circuit.com'],
  });
  assert.equal(h.records.length, 1);
  assert.equal(h.records[0].status, 'sent');
  assert.equal(h.records[0].id, 'email_123');
  assert.equal(h.records[0].registrationId, '0b8f6a2e-3c1d-4e5f-9a7b-1c2d3e4f5a6b');
  assert.deepEqual(h.lines, ['email: pass sent']);
  assertQuietLogs(h.lines);
});

test('skipped with no key or no sender: nothing is sent, the attempt is recorded', async () => {
  for (const env of [{}, { EMAIL_FROM: ON.EMAIL_FROM }, { RESEND_API_KEY: KEY }, { RESEND_API_KEY: '  ', EMAIL_FROM: ON.EMAIL_FROM }]) {
    const h = harness(env, json(200, { id: 'never' }));
    const r = await sendEmail(msg(), h.deps);
    assert.deepEqual(r, { status: 'skipped', id: null, reason: 'not_configured' });
    assert.equal(h.fetch.calls.length, 0);
    assert.equal(h.records.length, 1);
    assert.equal(h.records[0].status, 'skipped');
    assert.equal(h.records[0].reason, 'not_configured');
    assertQuietLogs(h.lines);
  }
});

test('skipped for a reserved test address, even with email on', async () => {
  for (const to of ['ana@example.com', 'ana@mail.example.org', 'ana@example.net', 'a@shop.localhost', 'a@family.test', 'a@x.example', 'a@x.invalid']) {
    const h = harness(ON, json(200, { id: 'never' }));
    const r = await sendEmail(msg({ to }), h.deps);
    assert.deepEqual(r, { status: 'skipped', id: null, reason: 'test_address' }, to);
    assert.equal(h.fetch.calls.length, 0);
    assert.equal(h.records[0].reason, 'test_address');
  }
});

test('no recipient is skipped with the reason given, a bad one fails', async () => {
  let h = harness(ON);
  assert.deepEqual(await sendEmail(msg({ to: '', skipReason: 'no_team_inbox' }), h.deps), { status: 'skipped', id: null, reason: 'no_team_inbox' });
  h = harness(ON);
  assert.deepEqual(await sendEmail(msg({ to: 'not an address' }), h.deps), { status: 'failed', id: null, reason: 'invalid_recipient' });
  assert.equal(h.fetch.calls.length, 0);
});

test('failed on a 4xx: no retry, only the error name is kept', async () => {
  const h = harness(ON, json(422, { statusCode: 422, name: 'validation_error', message: 'Invalid `to` field: ana@sunsetfamily.org' }));
  const r = await sendEmail(msg(), h.deps);
  assert.deepEqual(r, { status: 'failed', id: null, reason: 'validation_error' });
  assert.equal(h.fetch.calls.length, 1);
  assert.equal(h.sleeps.length, 0);
  assert.equal(h.records[0].reason, 'validation_error');
  assertQuietLogs(h.lines);
});

test('an error name that is not a plain code is replaced by the status', async () => {
  const h = harness(ON, json(403, { name: 'Forbidden: ana@sunsetfamily.org' }));
  assert.equal((await sendEmail(msg(), h.deps)).reason, 'http_403');
});

test('one retry on a 5xx, with the same idempotency key', async () => {
  const h = harness(ON, json(500, { name: 'application_error' }), json(200, { id: 'email_456' }));
  const r = await sendEmail(msg(), h.deps);
  assert.deepEqual(r, { status: 'sent', id: 'email_456', reason: null });
  assert.equal(h.fetch.calls.length, 2);
  assert.equal(h.sleeps.length, 1);
  assert.equal(h.fetch.calls[0].init.headers['idempotency-key'], h.fetch.calls[1].init.headers['idempotency-key']);
  assert.equal(h.records.length, 1, 'one email, one record');
});

test('a 5xx twice fails after two tries', async () => {
  const h = harness(ON, () => json(503, { name: 'internal_server_error' }));
  const r = await sendEmail(msg(), h.deps);
  assert.deepEqual(r, { status: 'failed', id: null, reason: 'internal_server_error' });
  assert.equal(h.fetch.calls.length, 2);
});

test('the daily quota is not retried', async () => {
  const h = harness(ON, json(429, { name: 'daily_quota_exceeded' }, { 'retry-after': '1' }));
  const r = await sendEmail(msg(), h.deps);
  assert.deepEqual(r, { status: 'failed', id: null, reason: 'daily_quota_exceeded' });
  assert.equal(h.fetch.calls.length, 1);
});

test('rate_limit_exceeded is retried once only when the wait is short', async () => {
  let h = harness(ON, json(429, { name: 'rate_limit_exceeded' }, { 'retry-after': '1' }), json(200, { id: 'email_789' }));
  assert.equal((await sendEmail(msg(), h.deps)).status, 'sent');
  assert.deepEqual(h.sleeps, [1000]);
  h = harness(ON, json(429, { name: 'rate_limit_exceeded' }, { 'retry-after': '30' }));
  assert.deepEqual(await sendEmail(msg(), h.deps), { status: 'failed', id: null, reason: 'rate_limit_exceeded' });
  assert.equal(h.fetch.calls.length, 1);
});

test('a dropped connection is retried once, a timeout is not', async () => {
  let h = harness(ON, new TypeError('fetch failed'), json(200, { id: 'email_1' }));
  assert.equal((await sendEmail(msg(), h.deps)).status, 'sent');
  assert.equal(h.fetch.calls.length, 2);
  const timeout = new Error('timed out'); timeout.name = 'TimeoutError';
  h = harness(ON, timeout, json(200, { id: 'never' }));
  assert.deepEqual(await sendEmail(msg(), h.deps), { status: 'failed', id: null, reason: 'timeout' });
  assert.equal(h.fetch.calls.length, 1);
});

test('a 200 without an id is a failure', async () => {
  const h = harness(ON, json(200, {}));
  assert.deepEqual(await sendEmail(msg(), h.deps), { status: 'failed', id: null, reason: 'bad_response' });
});

test('CR and LF never reach the subject or the sender name', async () => {
  const h = harness({ ...ON, EMAIL_FROM: 'Sunset\r\nBcc: x@evil.test Circuit <passes@sunset-circuit.com>' }, json(200, { id: 'e' }));
  await sendEmail(msg({ subject: 'Your pass\r\nBcc: someone@evil.test' }), h.deps);
  const { body } = h.fetch.calls[0];
  assert.ok(!/[\r\n]/.test(body.subject), body.subject);
  assert.ok(!/[\r\n]/.test(body.from), body.from);
  assert.equal(body.subject, 'Your pass Bcc: someone@evil.test');
});

test('a recorder that fails does not change the answer, and never throws', async () => {
  const h = harness(ON, json(200, { id: 'email_2' }));
  h.deps.record = async () => { throw Object.assign(new Error('down'), { code: 'PGRST000' }); };
  assert.equal((await sendEmail(msg(), h.deps)).status, 'sent');
  assert.ok(h.lines.some((l) => l.includes('could not be recorded') && l.includes('PGRST000')));
  assertQuietLogs(h.lines);
});

test('emailConfig and emailHealth read the four settings', () => {
  const c = emailConfig({ ...ON, EMAIL_REPLY_TO: ' hello@sunset-circuit.com ', TEAM_INBOX: 'sasha@sunset-circuit.com, , Team@Sunset-Circuit.com,team@sunset-circuit.com,nope' });
  assert.equal(c.configured, true);
  assert.equal(c.replyTo, 'hello@sunset-circuit.com');
  assert.deepEqual(c.teamInbox, ['sasha@sunset-circuit.com', 'Team@Sunset-Circuit.com']);
  assert.deepEqual(emailHealth({}), { configured: false, team_inbox: 0 });
  assert.deepEqual(emailHealth({ ...ON, TEAM_INBOX: 'a@sunset-circuit.com,b@sunset-circuit.com' }), { configured: true, team_inbox: 2 });
  assert.equal(emailConfig({ EMAIL_FROM: 'x' }).replyTo, null);
});

test('parseInbox and isTestAddress', () => {
  assert.deepEqual(parseInbox(undefined), []);
  assert.deepEqual(parseInbox('a@b.co,A@B.CO'), ['a@b.co']);
  assert.equal(isTestAddress('ana@sunsetfamily.org'), false);
  assert.equal(isTestAddress('ana@EXAMPLE.com'), true);
  assert.equal(isTestAddress('ana@notexample.com'), false);
});

test('idempotency keys: kept when Resend accepts them, otherwise a stable hash', () => {
  assert.equal(idempotencyKey('msg/abc/sasha@sunset-circuit.com'), 'msg/abc/sasha@sunset-circuit.com');
  const long = 'msg/' + 'x'.repeat(IDEMPOTENCY_KEY_MAX);
  assert.match(idempotencyKey(long), /^sha256\/[0-9a-f]{64}$/);
  assert.equal(idempotencyKey(long), idempotencyKey(long));
  assert.match(idempotencyKey('pass/é'), /^sha256\//);
  assert.match(idempotencyKey(''), /^sha256\//);
});

test('retryAfterMs reads seconds', () => {
  assert.equal(retryAfterMs(new Headers({ 'retry-after': '2' })), 2000);
  assert.equal(retryAfterMs(new Headers({ 'ratelimit-reset': '0.5' })), 500);
  assert.equal(retryAfterMs(new Headers({})), null);
});
