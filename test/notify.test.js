import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendPassEmail, sendTeamNotices, summarize } from '../lib/notify.js';
import { emailConfig } from '../lib/email.js';

const ON = { RESEND_API_KEY: 're_test_not_a_real_key_0000', EMAIL_FROM: 'Sunset Circuit <passes@sunset-circuit.com>', EMAIL_REPLY_TO: 'hello@sunset-circuit.com' };

function deps(env) {
  const sent = [];
  const records = [];
  const fetch = async (url, init) => { const body = JSON.parse(init.body); sent.push({ body, key: init.headers['idempotency-key'] }); return new Response(JSON.stringify({ id: 'e' + sent.length }), { status: 200 }); };
  return { sent, records, d: { fetch, config: emailConfig(env), record: async (e) => { records.push(e); }, log: { info() {}, warn() {}, error() {} } } };
}

const details = (over = {}) => ({
  registration_id: 'r1', pass_code: 'SC-2345-6789-AFHK', contact_email: 'ana@sunsetfamily.org', total_cents: 0, payment_status: 'not_required',
  event: { id: 'e1', name: 'December Circuit', event_date: '2026-12-19' }, people: [{ name: 'Ana Ruiz', division: 'adult' }], pass_email_sent: false, ...over,
});

const notice = (over = {}) => ({
  id: 'm1', kind: 'contact', created_at: '2026-12-09T17:48:00Z', from_name: 'Ana Ruiz', from_email: 'ana@sunsetfamily.org', from_phone: null,
  body: 'Is there parking?', details: {}, event: null, pass_code: null, notice_sent_to: [], ...over,
});

test('pass email: key pass/<registration id>, reply-to from the settings', async () => {
  const t = deps(ON);
  const r = await sendPassEmail(details(), t.d);
  assert.equal(r.status, 'sent');
  assert.equal(t.sent[0].key, 'pass/r1');
  assert.deepEqual(t.sent[0].body.to, ['ana@sunsetfamily.org']);
  assert.deepEqual(t.sent[0].body.reply_to, ['hello@sunset-circuit.com']);
  assert.equal(t.sent[0].body.subject, 'Your pass for December Circuit, Sat Dec 19');
  assert.equal(t.records[0].registrationId, 'r1');
});

test('pass email: not sent again once one is recorded as sent', async () => {
  const t = deps(ON);
  assert.deepEqual(await sendPassEmail(details({ pass_email_sent: true }), t.d), { status: 'sent', id: null, reason: 'already_sent' });
  assert.equal(t.sent.length, 0);
  assert.equal(t.records.length, 0);
});

test('team notice with no TEAM_INBOX: one skipped record, nothing sent', async () => {
  const t = deps(ON);
  const r = await sendTeamNotices(notice(), t.d);
  assert.equal(r.status, 'skipped');
  assert.equal(t.sent.length, 0);
  assert.equal(t.records.length, 1);
  assert.equal(t.records[0].reason, 'no_team_inbox');
  assert.equal(t.records[0].messageId, 'm1');
});

test('team notice: one email per inbox address, reply-to the sender, skipping addresses that already have it', async () => {
  const t = deps({ ...ON, TEAM_INBOX: 'Sasha@Sunset-Circuit.com, crew@sunset-circuit.com' });
  const r = await sendTeamNotices(notice({ notice_sent_to: ['crew@sunset-circuit.com'] }), t.d);
  assert.equal(r.status, 'sent');
  assert.equal(t.sent.length, 1);
  assert.deepEqual(t.sent[0].body.to, ['Sasha@Sunset-Circuit.com']);
  assert.equal(t.sent[0].key, 'msg/m1/sasha@sunset-circuit.com');
  assert.deepEqual(t.sent[0].body.reply_to, ['ana@sunsetfamily.org']);
  assert.equal(t.sent[0].body.subject, '[Sunset Circuit] Message from Ana Ruiz');
});

test('summarize', () => {
  assert.equal(summarize([{ status: 'sent' }, { status: 'sent' }]), 'sent');
  assert.equal(summarize([{ status: 'sent' }, { status: 'failed' }]), 'failed');
  assert.equal(summarize([{ status: 'sent' }, { status: 'skipped' }]), 'skipped');
  assert.equal(summarize([]), 'skipped');
});
