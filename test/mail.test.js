// lib/admin/mail.js and the message template: no network, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readMessage, readEmailId, readPassesRun, readResend, readHistoryQuery, dailyLimit, recipientsOf, outcomeOf,
  isFinalFailure, resumeAt, sendBatch, emailRowOf, passEmailOf, SUBJECT_MAX, BODY_MAX, SELECTED_MAX,
} from '../lib/admin/mail.js';
import { eventMessage, linkify, owedLine, whyLine, nextSteps } from '../lib/email-templates.js';
import { isTestAddress } from '../lib/email.js';

const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const REQ = '5b1d7a8e-2c3f-4d5e-8f9a-0b1c2d3e4f5a';
const base = (over = {}) => ({ event: 'dec19', audience: 'all', subject: 'Parking on Saturday', body: 'Park at lot B.', ...over });

// ---------------------------------------------------------------- reading the composer

test('readMessage: a plain message, subject one line, body with its line breaks', () => {
  const r = readMessage(base({ subject: '  Parking\non   Saturday ', body: 'Line one\r\nLine two\n\n  Sign-off  ' }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, {
    slug: 'dec19', audience: 'all', ids: null, subject: 'Parking on Saturday', body: 'Line one\nLine two\n\n  Sign-off', includePass: false,
  });
  assert.equal(readMessage(base({ include_pass: true })).value.includePass, true);
});

test('readMessage: each rule answers its own field', () => {
  const field = (over, opts) => readMessage(base(over), opts).error?.field;
  assert.equal(field({ event: 'Dec 19' }), 'event');
  assert.equal(field({ audience: 'everyone' }), 'audience');
  assert.equal(field({ subject: '' }), 'subject');
  assert.equal(field({ subject: 'x'.repeat(SUBJECT_MAX + 1) }), 'subject');
  assert.equal(readMessage(base({ subject: 'x'.repeat(SUBJECT_MAX) })).ok, true);
  assert.equal(field({ body: '   ' }), 'body');
  assert.equal(field({ body: 42 }), 'body');
  assert.equal(field({ body: 'x'.repeat(BODY_MAX + 1) }), 'body');
  assert.equal(readMessage(base({ body: 'é'.repeat(BODY_MAX) })).ok, true, 'characters, not bytes');
  assert.equal(field({ body: 'bell \u0007' }), 'body');
  assert.equal(field({ include_pass: 'yes' }), 'include_pass');
  assert.equal(field({ registration_ids: [ID(1)] }), 'registration_ids', 'picks go with selected only');
  assert.equal(readMessage(base({ registration_ids: [] })).ok, true);
  assert.equal(field({}, { requestId: true }), 'request_id');
  assert.equal(field({ request_id: REQ }, { requestId: true, expectedCount: true }), 'expected_count');
  assert.equal(field({ request_id: REQ, expected_count: 1.5 }, { requestId: true, expectedCount: true }), 'expected_count');
  const send = readMessage(base({ request_id: REQ.toUpperCase(), expected_count: 0 }), { requestId: true, expectedCount: true });
  assert.equal(send.value.requestId, REQ);
  assert.equal(send.value.expectedCount, 0);
});

test('readMessage: selected takes 1 to 500 sign-ups, each once', () => {
  const sel = (ids) => readMessage(base({ audience: 'selected', registration_ids: ids }));
  assert.equal(sel([]).error.field, 'registration_ids');
  assert.equal(sel(undefined).error.field, 'registration_ids');
  assert.equal(sel(['nope']).error.field, 'registration_ids');
  assert.equal(sel(Array.from({ length: SELECTED_MAX + 1 }, (_, i) => ID(i))).error.field, 'registration_ids');
  assert.equal(sel(Array.from({ length: SELECTED_MAX }, (_, i) => ID(i))).ok, true);
  assert.deepEqual(sel([ID(1), ID(1).toUpperCase(), ID(2)]).value.ids, [ID(1), ID(2)]);
});

test('the other readers', () => {
  assert.equal(readEmailId({ id: ID(3) }).value, ID(3));
  assert.equal(readEmailId({ id: 'x' }).ok, false);
  assert.deepEqual(readPassesRun({}).value, { slug: null, afterAt: null, afterId: null });
  assert.deepEqual(readPassesRun({ event: 'dec19', after: `2026-12-10T16:00:00.123456+00:00~${ID(4)}` }).value,
    { slug: 'dec19', afterAt: '2026-12-10T16:00:00.123456+00:00', afterId: ID(4) });
  assert.equal(readPassesRun({ after: 'garbage' }).error.field, 'after');
  assert.equal(readResend({ registration_id: ID(5), request_id: REQ }).ok, true);
  assert.equal(readResend({ registration_id: ID(5) }).error.field, 'request_id');
  const q = (s) => readHistoryQuery(new URLSearchParams(s));
  assert.deepEqual(q('').value, { kind: null, slug: null, beforeAt: null, beforeId: null });
  assert.equal(q('kind=event_message&event=dec19').value.kind, 'event_message');
  assert.equal(q('kind=newsletter').ok, false);
  assert.equal(q('before=x').error.code, 'bad_cursor');
});

test('EMAIL_DAILY_LIMIT: 100 unless set; 0 means no limit', () => {
  assert.equal(dailyLimit({}), 100);
  assert.equal(dailyLimit({ EMAIL_DAILY_LIMIT: '' }), 100);
  assert.equal(dailyLimit({ EMAIL_DAILY_LIMIT: '0' }), 0);
  assert.equal(dailyLimit({ EMAIL_DAILY_LIMIT: ' 50000 ' }), 50000);
  assert.equal(dailyLimit({ EMAIL_DAILY_LIMIT: 'lots' }), 100);
  assert.equal(dailyLimit({ EMAIL_DAILY_LIMIT: '-3' }), 100);
});

// ---------------------------------------------------------------- who gets it

const reg = (n, email, status = 'unpaid') => ({ id: ID(n), contact_email: email, payment_status: status, pass_code: `SC-${n}` });
const REGS = [
  reg(1, 'ana@family.org'),
  reg(2, 'Ana@Family.ORG', 'paid'), // the same address, another sign-up
  reg(3, 'test@example.com'),
  reg(4, 'dee@mail.net', 'paid'),
  reg(5, ' ana@family.org ', 'comp'),
  reg(6, 'kid@school.test'),
];

test('one email per address, compared without regard to case; test addresses left out', () => {
  const all = recipientsOf(REGS, 'all');
  assert.deepEqual(all.emails.map((g) => [g.email, g.registrations.map((r) => r.id)]), [
    ['ana@family.org', [ID(1), ID(2), ID(5)]],
    ['dee@mail.net', [ID(4)]],
  ]);
  assert.deepEqual(all.testAddresses.map((g) => g.email), ['test@example.com', 'kid@school.test']);
  assert.equal(all.missing, 0);
});

test('unpaid keeps unpaid sign-ups only; an address is emailed about those alone', () => {
  const u = recipientsOf(REGS, 'unpaid');
  assert.deepEqual(u.emails.map((g) => [g.email, g.registrations.map((r) => r.id)]), [['ana@family.org', [ID(1)]]]);
  assert.deepEqual(u.testAddresses.map((g) => g.email), ['test@example.com', 'kid@school.test']);
});

test('selected: only the picks, and picks that are not on the event are counted as missing', () => {
  const s = recipientsOf(REGS, 'selected', [ID(2), ID(4), ID(99)]);
  assert.deepEqual(s.emails.map((g) => [g.email, g.registrations.length]), [['Ana@Family.ORG', 1], ['dee@mail.net', 1]]);
  assert.equal(s.missing, 1);
  assert.equal(recipientsOf(REGS, 'selected', [ID(3)]).emails.length, 0);
});

test('test addresses: the same rule as email_is_reserved in 0006', () => {
  // The cases checked against the SQL function on Postgres 16 while writing the migration.
  const cases = {
    'a@example.com': true, 'a@EXAMPLE.org': true, 'a@sub.example.net': true, 'a@localhost': true, 'a@x.test': true,
    'a@x.example': true, 'a@x.invalid': true, 'a@x.localhost': true, 'a@example.com.': true, 'a@gmail.com': false,
    'a@notexample.com': false, noat: false, 'a@b@example.com': true,
  };
  for (const [email, want] of Object.entries(cases)) assert.equal(isTestAddress(email), want, email);
});

// ---------------------------------------------------------------- one attempt

test('outcomeOf: what an answer from Resend means for the recipient', () => {
  assert.deepEqual(outcomeOf({ status: 'sent', id: 're_1' }), { status: 'sent', errorCode: null });
  assert.deepEqual(outcomeOf({ status: 'skipped', reason: 'test_address' }), { status: 'skipped', errorCode: 'test_address' });
  assert.deepEqual(outcomeOf({ status: 'failed', reason: 'invalid_idempotent_request' }), { status: 'sent', errorCode: 'already_sent' });
  for (const reason of ['daily_quota_exceeded', 'monthly_quota_exceeded', 'rate_limit_exceeded', 'concurrent_idempotent_requests']) {
    assert.deepEqual(outcomeOf({ status: 'failed', reason }), { status: 'queued', errorCode: reason }, reason);
  }
  assert.deepEqual(outcomeOf({ status: 'failed', reason: 'timeout' }), { status: 'failed', errorCode: 'timeout' });
  assert.deepEqual(outcomeOf({ status: 'failed' }), { status: 'failed', errorCode: 'error' });
});

test('isFinalFailure: 422 and a non-address are never retried; settings and outages are', () => {
  assert.equal(isFinalFailure('validation_error', 422), true);
  assert.equal(isFinalFailure('invalid_parameter', 422), true);
  assert.equal(isFinalFailure('invalid_recipient', null), true);
  assert.equal(isFinalFailure('validation_error', 403), false, 'an unverified domain can be fixed');
  assert.equal(isFinalFailure('internal_server_error', 500), false);
  assert.equal(isFinalFailure('timeout', null), false);
});

test('resumeAt: the daily quota starts again at midnight UTC; the monthly one has no fixed time', () => {
  assert.equal(resumeAt('daily_quota_exceeded', Date.parse('2026-12-10T21:15:00Z')), '2026-12-11T00:00:00.000Z');
  assert.equal(resumeAt('daily_quota_exceeded', Date.parse('2026-12-31T23:59:59Z')), '2027-01-01T00:00:00.000Z');
  assert.equal(resumeAt('monthly_quota_exceeded', Date.now()), null);
  assert.equal(resumeAt('timeout', Date.now()), null);
});

// ---------------------------------------------------------------- the batch loop

function loop(script, { budgetMs, stepMs = 100 } = {}) {
  const clock = { t: 0 };
  const delivered = [];
  const released = [];
  const sleeps = [];
  const opts = {
    now: () => clock.t,
    sleep: async (ms) => { sleeps.push(ms); clock.t += ms; },
    deliver: async (item) => {
      clock.t += stepMs;
      delivered.push(item.id);
      const s = script[item.id] || {};
      return { outcome: s.outcome || { status: 'sent', errorCode: null }, stopped: s.stopped === true };
    },
    release: async (item, reason) => { released.push([item.id, reason]); },
  };
  if (budgetMs != null) opts.budgetMs = budgetMs;
  return { opts, delivered, released, sleeps };
}
const items = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}` }));

test('sendBatch: one at a time, paced, counted', async () => {
  const l = loop({ r2: { outcome: { status: 'failed', errorCode: 'timeout' } }, r3: { outcome: { status: 'skipped', errorCode: 'signup_removed' } } });
  const t = await sendBatch(items(4), l.opts);
  assert.deepEqual(l.delivered, ['r1', 'r2', 'r3', 'r4']);
  assert.deepEqual(l.sleeps, [250, 250, 250], 'a pause between emails, none before the first or after the last');
  assert.deepEqual(t, { taken: 4, sent: 2, failed: 1, not_sent: 1, waiting: 0, released: 0, stopped: false, quota: null, wait: false });
});

test('sendBatch: a quota stops the batch and the rest go back to the queue with that reason', async () => {
  const l = loop({ r2: { outcome: { status: 'queued', errorCode: 'daily_quota_exceeded' } } });
  const t = await sendBatch(items(5), l.opts);
  assert.deepEqual(l.delivered, ['r1', 'r2']);
  assert.deepEqual(l.released, [['r3', 'daily_quota_exceeded'], ['r4', 'daily_quota_exceeded'], ['r5', 'daily_quota_exceeded']]);
  assert.equal(t.quota, 'daily_quota_exceeded');
  assert.equal(t.sent, 1);
  assert.equal(t.waiting, 1);
  assert.equal(t.released, 3);
});

test('sendBatch: a rate limit stops the batch and asks the page to wait', async () => {
  const l = loop({ r1: { outcome: { status: 'queued', errorCode: 'rate_limit_exceeded' } } });
  const t = await sendBatch(items(3), l.opts);
  assert.equal(t.wait, true);
  assert.deepEqual(l.released, [['r2', null], ['r3', null]]);
});

test('sendBatch: a stop ends the batch after the email in hand, and releases nothing', async () => {
  const l = loop({ r2: { stopped: true } });
  const t = await sendBatch(items(5), l.opts);
  assert.deepEqual(l.delivered, ['r1', 'r2']);
  assert.deepEqual(l.released, [], 'the stop already marked the rest not sent');
  assert.equal(t.stopped, true);
  assert.equal(t.sent, 2);
});

test('sendBatch: no new email once the time budget is spent', async () => {
  const l = loop({}, { budgetMs: 1000, stepMs: 400 });
  const t = await sendBatch(items(6), l.opts);
  assert.deepEqual(l.delivered, ['r1', 'r2']);
  assert.equal(t.released, 4);
  assert.deepEqual(l.released.map(([, reason]) => reason), [null, null, null, null]);
});

// ---------------------------------------------------------------- the email

const EV = { name: 'December Circuit', event_date: '2026-12-19' };
const signup = (over = {}) => ({
  pass_code: 'SC-2345-6789-AFHK', total_cents: 4000, payment_status: 'unpaid',
  people: [{ name: 'Ana Ruiz', division: 'adult' }, { name: 'Leo Ruiz', division: 'youth' }], ...over,
});

test('eventMessage: the body as written, then why they got it, the team and the site', () => {
  const t = eventMessage({ subject: 'Parking\r\non Saturday', body: 'Hello all,\r\n\r\nPark at lot B.', event: EV });
  assert.equal(t.subject, 'Parking on Saturday');
  assert.equal(t.text, [
    'Hello all,', '', 'Park at lot B.', '', '--',
    'You are getting this because you signed up for December Circuit on Saturday, December 19, 2026.',
    '', 'Sunset Circuit', 'https://sunset-circuit.com', '',
  ].join('\n'));
  assert.ok(!t.text.includes('Reply'), 'no reply line without a reply-to');
  assert.ok(!/unsubscribe/i.test(t.text + t.html), 'event messages only: no unsubscribe link');
  const r = eventMessage({ subject: 's', body: 'b', event: EV, canReply: true });
  assert.ok(r.text.includes('Questions? Reply to this email.'));
  assert.equal(eventMessage({ subject: 'Parking', body: 'b', event: EV, test: true }).subject, 'Test: Parking');
});

test('eventMessage: the pass block lists each sign-up of the address, and only when asked', () => {
  const two = [signup(), signup({ pass_code: 'SC-MRWX-Y234-5678', total_cents: 2000, payment_status: 'paid', people: [{ name: 'Ana Ruiz', division: 'adult' }] })];
  assert.ok(!eventMessage({ subject: 's', body: 'b', event: EV, signups: two }).text.includes('SC-'), 'off unless chosen');
  const t = eventMessage({ subject: 's', body: 'b', event: EV, signups: two, includePass: true });
  assert.ok(t.text.includes([
    'Your sign-ups', '  Pass SC-2345-6789-AFHK', '  Ana Ruiz, adult', '  Leo Ruiz, youth', '  Pay $40 at check-in', '',
    '  Pass SC-MRWX-Y234-5678', '  Ana Ruiz, adult', '  Paid', '',
  ].join('\n')));
  const one = eventMessage({ subject: 's', body: 'b', event: EV, signups: [signup()], includePass: true });
  assert.ok(one.text.includes('Your sign-up\n'));
  assert.ok(one.html.includes('SC-2345-6789-AFHK') && one.html.includes('Pay $40 at check-in'));
});

test('owedLine: unpaid, paid, free, comp and refunded', () => {
  assert.equal(owedLine({ payment_status: 'unpaid', total_cents: 4050 }), 'Pay $40.50 at check-in');
  assert.equal(owedLine({ payment_status: 'paid', total_cents: 4000 }), 'Paid');
  assert.equal(owedLine({ payment_status: 'free', total_cents: 0 }), 'Free');
  assert.equal(owedLine({ payment_status: 'comp', total_cents: 4000 }), 'Nothing to pay');
  assert.equal(owedLine({ payment_status: 'refunded', total_cents: 4000 }), 'Refunded');
});

test('eventMessage html: everything escaped, line breaks kept, plain look', () => {
  const t = eventMessage({
    subject: '<b>Hi</b> & "you"', body: '<script>alert(1)</script>\nLine & more', event: { ...EV, name: 'Dec <Circuit>' },
    signups: [signup({ people: [{ name: '<img src=x onerror=alert(1)>', division: 'adult' }], pass_code: '<SC>' })], includePass: true,
  });
  assert.ok(!t.html.includes('<script>') && !t.html.includes('<img') && !t.html.includes('<SC>') && !t.html.includes('<b>Hi'));
  assert.ok(t.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;\nLine &amp; more'));
  assert.ok(t.html.includes('white-space:pre-wrap'));
  assert.ok(t.html.includes('<title>&lt;b&gt;Hi&lt;/b&gt; &amp; &quot;you&quot;</title>'));
  assert.ok(t.html.includes('Dec &lt;Circuit&gt;'));
  assert.ok(!/<img|background|@import|url\(/i.test(t.html), 'no images, no remote styles');
});

test('links: only text starting with https:// becomes a link', () => {
  assert.equal(linkify('See https://sunset-circuit.com/faq.'), 'See <a href="https://sunset-circuit.com/faq">https://sunset-circuit.com/faq</a>.');
  assert.equal(linkify('(map: https://maps.example.org/b?x=1&y=2)'),
    '(map: <a href="https://maps.example.org/b?x=1&amp;y=2">https://maps.example.org/b?x=1&amp;y=2</a>)');
  assert.equal(linkify('https://en.wikipedia.org/wiki/Foo_(bar)'), '<a href="https://en.wikipedia.org/wiki/Foo_(bar)">https://en.wikipedia.org/wiki/Foo_(bar)</a>');
  assert.equal(linkify('http://plain.example.org and www.site.org'), 'http://plain.example.org and www.site.org');
  assert.equal(linkify('javascript:alert(1)'), 'javascript:alert(1)');
  assert.equal(linkify('https://x.org/"onmouseover="alert(1)'), '<a href="https://x.org/">https://x.org/</a>&quot;onmouseover=&quot;alert(1)');
  assert.equal(linkify('https://'), 'https://');
  assert.equal(linkify('<https://a.org/<b>'), '&lt;<a href="https://a.org/">https://a.org/</a>&lt;b&gt;');
});

test('whyLine and the pass email check-in sentence', () => {
  assert.equal(whyLine(EV), 'You are getting this because you signed up for December Circuit on Saturday, December 19, 2026.');
  assert.equal(nextSteps(1)[1], 'On the day, show this code. One scan checks you in.');
  assert.equal(nextSteps(3)[1], 'On the day, show this code. One scan checks in all 3 of you.');
});

// ---------------------------------------------------------------- shapes

test('emailRowOf and passEmailOf', () => {
  const row = emailRowOf({
    id: ID(1), created_at: '2026-12-10T16:00:00+00:00', kind: 'event_message', event: { slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19' },
    subject: 'Parking', sent_by: 'Sasha', audience: 'all', include_pass: true, counts: { total: 3, sent: 1, queued: 2, quota: 'daily_quota_exceeded' },
  });
  assert.equal(row.unfinished, true);
  assert.deepEqual(row.counts, { total: 3, sent: 1, failed: 0, not_sent: 0, queued: 2, retryable: 0, quota: 'daily_quota_exceeded' });
  assert.equal(emailRowOf({ id: ID(2), kind: 'pass', counts: { queued: 1 } }).unfinished, false, 'only messages to entrants wait for Continue');
  assert.equal(passEmailOf(null), null);
  assert.equal(passEmailOf({ registration_id: ID(1), status: null, last_sent_at: null }), null);
  assert.deepEqual(passEmailOf({ status: 'skipped', reason: 'not_configured', at: 'x', last_sent_at: null, sent_to_current: false }),
    { status: 'skipped', reason: 'not_configured', at: 'x', last_sent_at: null, sent_to_current: false });
});

test('eventMessage: with the pass, each unpaid sign-up given a link says "Pay now online"', () => {
  const url = `https://sunset-circuit.com/pay#${'cd'.repeat(32)}`;
  const two = [signup({ pay_url: url }), signup({ pass_code: 'SC-MRWX-Y234-5678', payment_status: 'paid', pay_url: url, people: [{ name: 'Ana Ruiz', division: 'adult' }] })];
  const t = eventMessage({ subject: 's', body: 'b', event: EV, signups: two, includePass: true });
  assert.ok(t.text.includes(['  Pay $40 at check-in', `  Pay now online: ${url}`, '', '  Pass SC-MRWX-Y234-5678', '  Ana Ruiz, adult', '  Paid', ''].join('\n')));
  assert.equal(t.text.split('Pay now online').length - 1, 1, 'not on the paid one');
  assert.ok(t.html.includes(`<a href="${url}">sunset-circuit.com/pay</a>`));
  const without = eventMessage({ subject: 's', body: 'b', event: EV, signups: [signup()], includePass: true });
  assert.ok(!without.text.includes('Pay now online'));
  assert.ok(!eventMessage({ subject: 's', body: 'b', event: EV, signups: [signup({ pay_url: url })] }).text.includes('Pay now'), 'only with the pass');
});
