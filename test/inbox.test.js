// Step 26: messages and volunteers, with no network and no database. The readers (a reply, Hand to, a booking's stage
// and a volunteer's state), the reply's email (escaping and links), the answer shapes, the volunteer list by role and
// who an email to an event's volunteers goes to; then the seven routes end to end through handleAdmin with a stand-in
// store, including 503 "This isn't ready yet." before migration 0016. The database's side is test/db/messages.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readReply, replySubject, canReply, readAssign, readDay, readStart, endOf, priceCents, readStage, readVolunteerState,
  extrasOf, inboxMessageOf, namesOf, volunteerGroups, volunteerRecipientsOf, GONE_ROLE,
} from '../lib/admin/inbox.js';
import { readMessage, AUDIENCES, EMAIL_KINDS } from '../lib/admin/mail.js';
import { replyEmail, volunteerWhyLine } from '../lib/email-templates.js';
import { defaultDocument } from '../lib/site/default.js';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { NOT_READY } from '../lib/admin/handlers/messages.js';

const ID = '5b0e7c1e-2f4a-4c39-9a51-6f1d2e3c4b5a';
const RID = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
const ROLE_NAMES = namesOf(defaultDocument().lists);

// ---------------------------------------------------------------- the readers

test('readReply: the message, the request, a one-line subject and the words as written', () => {
  const ok = readReply({ id: ID.toUpperCase(), request_id: RID, subject: '  Re: parking\n ', body: 'Park on 2nd Ave.\n\nSee you there.' });
  assert.deepEqual(ok, { ok: true, value: { id: ID, requestId: RID, subject: 'Re: parking', body: 'Park on 2nd Ave.\n\nSee you there.' } });
  const field = (b) => readReply({ id: ID, request_id: RID, subject: 'Re: x', body: 'y', ...b }).error?.field;
  assert.equal(readReply({ id: 'nope', request_id: RID, subject: 'x', body: 'y' }).error.field, 'id');
  assert.equal(field({ request_id: 'x' }), 'request_id');
  assert.equal(field({ subject: '   ' }), 'subject');
  assert.equal(field({ subject: 'x'.repeat(121) }), 'subject');
  assert.equal(field({ body: '  \n ' }), 'body');
  assert.equal(field({ body: 42 }), 'body');
  assert.equal(field({ body: 'x'.repeat(5001) }), 'body');
  assert.equal(readReply({ id: ID, request_id: RID, subject: 'x', body: 'x'.repeat(5000) }).ok, true, '5,000 characters is the most');
  assert.equal(readReply({ id: ID, request_id: RID, subject: 'x', body: 'x'.repeat(5001) }).error.message, 'Keep the reply to 5,000 characters.');
});

test('the subject a reply starts with: the message, the booking\'s words, the role\'s', () => {
  assert.equal(replySubject({ kind: 'contact', details: {} }), 'Re: your message to Sunset Circuit');
  assert.equal(replySubject({ kind: 'privacy', details: {} }), 'Re: your message to Sunset Circuit');
  assert.equal(replySubject({ kind: 'booking', details: { what: 'school', date: '2030-03-06' } }, ROLE_NAMES), 'Re: your booking request (Schools, Wed Mar 6)');
  assert.equal(replySubject({ kind: 'booking', details: { what: 'gone-offer' } }, ROLE_NAMES), 'Re: your booking request');
  assert.equal(replySubject({ kind: 'volunteer', details: { role: 'timers' }, event: { name: 'June Circuit' } }, ROLE_NAMES), 'Re: volunteering as Timers at June Circuit');
  assert.equal(replySubject({ kind: 'volunteer', details: { role: 'gone' }, event: null }, ROLE_NAMES), 'Re: volunteering');
  const long = replySubject({ kind: 'volunteer', details: { role: 'timers' }, event: { name: 'A'.repeat(200) } }, ROLE_NAMES);
  assert.equal([...long].length, 120);
  assert.ok(long.endsWith('…'));
  // Never a claim, and never a message with no address.
  assert.equal(canReply({ kind: 'claim', email: 'a@b.co' }), false);
  assert.equal(canReply({ kind: 'contact', email: null }), false);
  assert.equal(canReply({ kind: 'volunteer', email: 'a@b.co' }), true);
});

test('readAssign: a teammate\'s id, or null for Nobody', () => {
  assert.deepEqual(readAssign({ id: ID, to: RID.toUpperCase() }), { ok: true, value: { id: ID, to: RID } });
  assert.deepEqual(readAssign({ id: ID, to: null }), { ok: true, value: { id: ID, to: null } });
  assert.equal(readAssign({ id: ID }).error.field, 'to', 'Nobody is null, not missing');
  assert.equal(readAssign({ id: ID, to: 'Morgan' }).error.field, 'to');
});

test('a booking\'s day, start and end: always an hour; the price in dollars kept in cents', () => {
  assert.equal(readDay('2030-03-06'), '2030-03-06');
  for (const bad of ['2030-02-30', '1999-12-31', '2101-01-01', '2030-3-6', '', null]) assert.equal(readDay(bad), null, String(bad));
  assert.equal(readStart('16:00'), '16:00');
  assert.equal(readStart('7:05'), '07:05');
  for (const bad of ['24:00', '16:60', '4pm', '16:00:30', '']) assert.equal(readStart(bad), null, bad);
  assert.equal(endOf('16:00'), '17:00');
  assert.equal(endOf('09:45'), '10:45');
  assert.equal(endOf('23:30'), '00:30', 'past midnight on the clock');
  assert.equal(endOf('nope'), null);
  assert.equal(priceCents('350'), 35000);
  assert.equal(priceCents('$1,250.50'), 125050);
  assert.equal(priceCents('99.9'), 9990);
  assert.equal(priceCents(' $ 0 '), 0);
  assert.equal(priceCents(12), 1200);
  assert.equal(priceCents(''), null);
  assert.equal(priceCents(null), null);
  assert.equal(priceCents('100000'), 10000000, '$100,000 is the most');
  for (const bad of ['100000.01', '-5', '3.505', '1,25', 'ten', '1e3', {}]) assert.equal(priceCents(bad), undefined, String(bad));
});

test('readStage: Booked needs a day and a start; the other stages take none of them', () => {
  assert.deepEqual(readStage({ id: ID, stage: 'talking' }), { ok: true, value: { id: ID, stage: 'talking', day: null, start: null, priceCents: null } });
  assert.deepEqual(readStage({ id: ID, stage: 'new', day: '', start: null, price: '' }).value.stage, 'new');
  assert.deepEqual(readStage({ id: ID, stage: 'booked', day: '2030-03-06', start: '16:00', price: '350' }).value,
    { id: ID, stage: 'booked', day: '2030-03-06', start: '16:00', priceCents: 35000 });
  assert.equal(readStage({ id: ID, stage: 'booked', day: '2030-03-06', start: '16:00' }).value.priceCents, null, 'the price is optional');
  const err = (b) => readStage({ id: ID, ...b }).error;
  assert.deepEqual([err({ stage: 'booked', start: '16:00' }).field, err({ stage: 'booked', start: '16:00' }).message], ['day', 'Choose the day it is booked for.']);
  assert.deepEqual([err({ stage: 'booked', day: '2030-03-06' }).field, err({ stage: 'booked', day: '2030-03-06' }).message], ['start', 'Choose the start time. It lasts an hour.']);
  assert.equal(err({ stage: 'booked', day: '2030-03-06', start: '16:00', price: 'lots' }).field, 'price');
  assert.equal(err({ stage: 'talking', day: '2030-03-06' }).field, 'stage');
  assert.equal(err({ stage: 'maybe' }).field, 'stage');
});

test('readVolunteerState: Offered, Confirmed or Not needed', () => {
  for (const s of ['offered', 'confirmed', 'not_needed']) assert.deepEqual(readVolunteerState({ id: ID, state: s }), { ok: true, value: { id: ID, state: s } });
  assert.equal(readVolunteerState({ id: ID, state: 'yes' }).error.field, 'state');
  assert.equal(readVolunteerState({ id: 'x', state: 'confirmed' }).error.field, 'id');
});

// ---------------------------------------------------------------- the reply's email

test('the reply\'s email: their words escaped, only https:// becomes a link, signed with the sender\'s name', () => {
  const r = replyEmail({
    subject: 'Re: your message\n to Sunset Circuit', from: 'Morgan Tidewell', received_at: '2026-12-09T15:04:05Z', canReply: true,
    body: 'Park <b>here</b> & there.\nMap: https://sunset-circuit.com/#where\nNot this: http://example.com or javascript:alert(1)',
  });
  assert.equal(r.subject, 'Re: your message to Sunset Circuit');
  assert.match(r.text, /^Park <b>here<\/b> & there\.\nMap: https:\/\/sunset-circuit\.com\/#where\n/);
  assert.match(r.text, /\n\nMorgan Tidewell\nSunset Circuit\nhttps:\/\/sunset-circuit\.com\n\n--\nThis answers your message to Sunset Circuit of Wednesday, December 9, 2026\.\nTo write back, reply to this email\.\n$/);
  assert.match(r.html, /Park &lt;b&gt;here&lt;\/b&gt; &amp; there\./);
  assert.match(r.html, /<a href="https:\/\/sunset-circuit\.com\/#where">https:\/\/sunset-circuit\.com\/#where<\/a>/);
  assert.doesNotMatch(r.html, /href="http:\/\/example|href="javascript/);
  assert.doesNotMatch(r.html, /<b>here/);
  // With no reply-to address, it does not say to reply.
  assert.doesNotMatch(replyEmail({ subject: 'Re: x', body: 'y', from: 'Jo', received_at: null, canReply: false }).text, /reply to this email/);
  assert.equal(volunteerWhyLine({ name: 'June Circuit', event_date: '2030-06-15' }), 'You are getting this because you offered to volunteer at June Circuit on Saturday, June 15, 2030.');
});

// ---------------------------------------------------------------- the answer shapes

const ROW = {
  id: ID, created_at: '2026-12-09T15:04:05Z', kind: 'volunteer', status: 'new', from_name: 'Iris Calloway', from_email: 'iris@example.com',
  from_phone: null, body: 'I can time.', details: { role: 'timers' }, event_slug: 'jun15', event_name: 'June Circuit', event_date: '2030-06-15',
  pass_code: null, answers: [],
};

test('extrasOf and inboxMessageOf: who has it, the stage, the booking, the state, the replies; nothing before 0016', () => {
  assert.deepEqual(extrasOf(undefined), { assigned: null, stage: null, booked: null, volunteer_state: null, replies: [] });
  const x = extrasOf({
    assigned: { to: { id: RID, name: 'Jordan' }, by: { id: ID, name: 'Morgan' }, at: '2026-12-09T17:04:00Z' },
    stage: 'booked', booked: { at: '2030-03-06T21:00:00Z', day: '2030-03-06', start: '16:00', end: '17:00', price_cents: 35000 },
    volunteer_state: 'nonsense',
    replies: [{ id: RID, at: '2026-12-09T17:05:00Z', by: { id: ID, name: 'Morgan' }, subject: 'Re: x', body: 'y', email: { status: 'sent', reason: null } }, { id: 'bad' }],
  });
  assert.deepEqual(x.assigned, { to: { id: RID, name: 'Jordan' }, by: { id: ID, name: 'Morgan' }, at: '2026-12-09T17:04:00Z' });
  assert.deepEqual(x.booked, { at: '2030-03-06T21:00:00Z', day: '2030-03-06', start: '16:00', end: '17:00', price_cents: 35000 });
  assert.equal(x.volunteer_state, null);
  assert.equal(x.replies.length, 1);
  const m = inboxMessageOf({ id: ID, kind: 'volunteer', email: 'iris@example.com', details: { role: 'timers' }, event: { name: 'June Circuit' } }, { volunteer_state: 'confirmed', replies: [] }, ROLE_NAMES);
  assert.deepEqual(m.role, { id: 'timers', name: 'Timers' });
  assert.deepEqual(m.reply, { can: true, subject: 'Re: volunteering as Timers at June Circuit' });
  assert.equal(m.volunteer_state, 'confirmed');
});

test('the volunteer list: every role in the site\'s order with its counts, then a role no longer on the site', () => {
  const offers = [
    { id: '1', details: { role: 'setup' }, volunteer_state: 'confirmed' },
    { id: '2', details: { role: 'timers' }, volunteer_state: null },
    { id: '3', details: { role: 'timers' }, volunteer_state: 'confirmed' },
    { id: '4', details: { role: 'juggling' }, volunteer_state: 'not_needed' },
  ];
  const g = volunteerGroups(offers, defaultDocument().lists.roles);
  assert.deepEqual(g.map((x) => x.id), ['timers', 'reps', 'checkin', 'setup', 'dj', null]);
  assert.equal(g.at(-1).name, GONE_ROLE);
  assert.deepEqual(g[0].counts, { offers: 2, offered: 1, confirmed: 1, not_needed: 0 });
  assert.equal(g[0].need, 4);
  assert.deepEqual(g[0].offers.map((o) => o.id), ['2', '3']);
  assert.deepEqual(g.at(-1).counts, { offers: 1, offered: 0, confirmed: 0, not_needed: 1 });
  assert.equal(volunteerGroups(offers.slice(0, 3), defaultDocument().lists.roles).some((x) => x.gone), false, 'no gone group when none');
});

test('emailing the volunteers: one email per address, the confirmed or everyone, test addresses left out', () => {
  const offers = [
    { id: 'a', received_at: '2026-12-01T10:00:00Z', email: 'Tess@e2e.sunset-circuit.local', volunteer_state: 'confirmed' },
    { id: 'b', received_at: '2026-12-02T10:00:00Z', email: 'tess@e2e.sunset-circuit.local', volunteer_state: null },
    { id: 'c', received_at: '2026-12-03T10:00:00Z', email: 'rory@e2e.sunset-circuit.local', volunteer_state: 'not_needed' },
    { id: 'd', received_at: '2026-12-04T10:00:00Z', email: 'iris@example.com', volunteer_state: 'confirmed' },
  ];
  const confirmed = volunteerRecipientsOf(offers, 'volunteers_confirmed');
  assert.deepEqual(confirmed.emails, [{ email: 'Tess@e2e.sunset-circuit.local', registrations: [], offers: 1 }]);
  assert.deepEqual(confirmed.testAddresses.map((g) => g.email), ['iris@example.com']);
  assert.equal(confirmed.offers, 1);
  const all = volunteerRecipientsOf(offers, 'volunteers');
  assert.deepEqual(all.emails.map((g) => [g.email, g.offers]), [['Tess@e2e.sunset-circuit.local', 2], ['rory@e2e.sunset-circuit.local', 1]]);
  assert.equal(all.offers, 3);
  // The composer's reader takes the two new audiences, with no pass to add.
  assert.deepEqual(AUDIENCES, ['all', 'unpaid', 'selected', 'volunteers', 'volunteers_confirmed']);
  assert.ok(EMAIL_KINDS.includes('reply'));
  const msg = { event: 'jun15', audience: 'volunteers_confirmed', registration_ids: [], subject: 'Where to meet', body: 'At the tower.', include_pass: false };
  assert.equal(readMessage(msg).ok, true);
  assert.equal(readMessage({ ...msg, include_pass: true }).error.field, 'include_pass');
});

// ---------------------------------------------------------------- the routes, end to end

const SITE = 'https://suncirc-git-step-26-messages.vercel.app';
const START = Date.parse('2026-12-15T17:00:00Z');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ON = { RESEND_API_KEY: 're_test', EMAIL_FROM: 'Sunset Circuit <passes@sunset-circuit.com>', EMAIL_REPLY_TO: 'team@sunset-circuit.com' };
const MISSING = Object.assign(new Error('Could not find the function public.admin_message_reply'), { code: 'PGRST202' });
const raised = (code) => Object.assign(new Error(code), { code: 'P0001', message: code });

function world({ env = ON } = {}) {
  let n = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const users = new Map();
  const staff = [];
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const calls = [];
  const sent = [];
  const plan = {};
  const auth = {
    async getUser(token) {
      const c = readClaims(token);
      const u = c && users.get(c.sub);
      return u ? { ok: true, user: { id: u.id, email: u.email } } : { ok: false, error: { kind: 'rejected', code: 'bad_jwt', status: 403 } };
    },
    async refresh() { return { ok: false, error: { kind: 'rejected', code: 'refresh_token_not_found', status: 400 } }; },
    async signOut() { return { ok: true }; },
  };
  const answer = (name, args, fallback) => {
    calls.push([name, ...args]);
    const p = plan[name];
    if (p instanceof Error) throw p;
    return typeof p === 'function' ? p(...args) : p ?? fallback;
  };
  const store = {
    async staffByUserId(userId) { const s = staff.find((x) => x.user_id === userId); return s ? { ...s } : null; },
    async seen() {},
    async publicSite() { return null; },
    async replyMessage(...a) { return answer('replyMessage', a); },
    async assignMessage(...a) { return answer('assignMessage', a); },
    async stageMessage(...a) { return answer('stageMessage', a); },
    async volunteerMessage(...a) { return answer('volunteerMessage', a); },
    async teammates(...a) { return answer('teammates', a, []); },
    async bookings(...a) { return answer('bookings', a, { upcoming: [], past: [], past_count: 0 }); },
    async eventVolunteers(...a) { return answer('eventVolunteers', a); },
    async emailResult(...a) { calls.push(['emailResult', ...a]); return { stopped: false }; },
  };
  const sendEmail = async (msg, deps) => {
    sent.push(msg);
    await deps.record({ kind: msg.kind, status: 'sent', errorCode: null, idempotencyKey: msg.idempotencyKey, httpStatus: 200 });
    return { status: 'sent', id: `re_${sent.length}`, reason: null };
  };
  const deps = {
    auth, store, env: { ...env }, log: { info: say, warn: say, error: say }, now: () => START, pick: undefined, sendEmail,
    sleep: async () => {}, limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }),
  };
  const person = (email, name, role) => {
    const u = { id: uuid(), email };
    users.set(u.id, u);
    const row = { id: uuid(), user_id: u.id, email, display_name: name, role, active: true, must_change_password: false, last_seen_at: null };
    staff.push(row);
    return { row, token: `h.${b64({ sub: u.id, sid: 's', exp: Math.floor(START / 1000) + 86400 })}.sig` };
  };
  const owner = person('owner@example.com', 'Morgan Tidewell', 'owner');
  const staffer = person('staff@example.com', 'Jordan Saltmarsh', 'staff');
  async function call(method, route, { body, as = 'staff' } = {}) {
    const h = new Headers();
    h.set('cookie', `${ACCESS_COOKIE}=${encodeURIComponent((as === 'owner' ? owner : staffer).token)}`);
    if (method === 'POST') { h.set('origin', SITE); h.set('content-type', 'application/json'); }
    const res = await handleAdmin(new Request(`${SITE}/api/admin?route=${route}`, { method, headers: h, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }), deps);
    const data = JSON.parse(await res.text());
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, field: data?.error?.field };
  }
  return { owner: owner.row, staffer: staffer.row, plan, calls, sent, lines, call, deps };
}

const withExtras = (row, x = {}) => ({ ...row, replies: [], assigned: null, stage: null, booked: null, volunteer_state: null, ...x });

test('the seven routes: owners and staff, signed in', () => {
  for (const r of ['POST message/reply', 'POST message/assign', 'POST message/stage', 'POST message/volunteer', 'GET teammates', 'GET bookings', 'GET volunteers']) {
    assert.deepEqual(ROUTES[r].roles, ['owner', 'staff'], r);
  }
});

test('POST message/reply: one email to that address, under its key, signed by the sender; the answer has the thread', async () => {
  const w = world();
  const contact = { ...ROW, kind: 'contact', details: {}, event_slug: null, from_email: 'hal@e2e.sunset-circuit.local', status: 'read' };
  w.plan.replyMessage = (actor, r) => ({
    replayed: false, reply_id: RID, claim: '2026-12-15T17:00:00Z',
    item: { recipient_id: 'r1', email: contact.from_email, idempotency_key: `reply/${r.id}/${r.requestId}` },
    message: withExtras(contact, { replies: [{ id: RID, at: '2026-12-15T17:00:00Z', by: { id: actor, name: 'Jordan Saltmarsh' }, subject: r.subject, body: r.body, email: { status: 'queued', reason: null } }] }),
  });
  const r = await w.call('POST', 'message/reply', { body: { id: ID, request_id: RID, subject: 'Re: your message to Sunset Circuit', body: 'Park on 2nd Ave.' } });
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.ok, r.data.replayed, r.data.status, r.data.reason], [true, false, 'sent', null]);
  assert.equal(r.data.message.replies[0].email.status, 'sent', 'the thread shows how it went');
  assert.equal(r.data.message.reply.can, true);
  assert.equal(w.sent.length, 1);
  const m = w.sent[0];
  assert.deepEqual([m.kind, m.to, m.subject, m.idempotencyKey, m.replyTo], ['reply', 'hal@e2e.sunset-circuit.local', 'Re: your message to Sunset Circuit', `reply/${ID}/${RID}`, 'team@sunset-circuit.com']);
  assert.match(m.text, /^Park on 2nd Ave\.\n\nJordan Saltmarsh\nSunset Circuit\n/);
  assert.deepEqual(w.calls.find((c) => c[0] === 'replyMessage').slice(1), [w.staffer.id, { id: ID, requestId: RID, subject: 'Re: your message to Sunset Circuit', body: 'Park on 2nd Ave.' }]);
  assert.equal(w.calls.find((c) => c[0] === 'emailResult')[1].status, 'sent');
  // Logs carry codes only: never the address, the subject or the words.
  assert.doesNotMatch(w.lines.join('\n'), /hal@|Park on|Re: your/);
});

test('POST message/reply: a replay sends nothing; email off is refused first and saves nothing', async () => {
  const w = world();
  w.plan.replyMessage = { replayed: true, reply_id: RID, status: 'sent', reason: null, message: withExtras({ ...ROW, kind: 'contact' }) };
  const again = await w.call('POST', 'message/reply', { body: { id: ID, request_id: RID, subject: 'Re: x', body: 'y' } });
  assert.deepEqual([again.status, again.data.replayed, again.data.status], [200, true, 'sent']);
  assert.equal(w.sent.length, 0);

  const off = world({ env: {} });
  const r = await off.call('POST', 'message/reply', { body: { id: ID, request_id: RID, subject: 'Re: x', body: 'y' } });
  assert.deepEqual([r.status, r.code], [409, 'email_off']);
  assert.match(r.message, /^Email is off on this deployment: nothing was sent and nothing was saved\./);
  assert.equal(off.calls.length, 0, 'the store is never asked');

  const bad = await w.call('POST', 'message/reply', { body: { id: ID, request_id: RID, subject: 'Re: x', body: '   ' } });
  assert.deepEqual([bad.status, bad.field], [400, 'body']);
  w.plan.replyMessage = raised('message_no_reply');
  const claim = await w.call('POST', 'message/reply', { body: { id: ID, request_id: RID, subject: 'Re: x', body: 'y' } });
  assert.deepEqual([claim.status, claim.code], [409, 'no_reply']);
});

test('before migration 0016: the new actions answer 503 "This isn\'t ready yet."', async () => {
  const w = world();
  for (const k of ['replyMessage', 'assignMessage', 'stageMessage', 'volunteerMessage', 'teammates', 'bookings', 'eventVolunteers']) w.plan[k] = MISSING;
  const tries = [
    ['POST', 'message/reply', { id: ID, request_id: RID, subject: 'Re: x', body: 'y' }],
    ['POST', 'message/assign', { id: ID, to: null }],
    ['POST', 'message/stage', { id: ID, stage: 'talking' }],
    ['POST', 'message/volunteer', { id: ID, state: 'confirmed' }],
    ['GET', 'teammates'], ['GET', 'bookings'], ['GET', 'volunteers&event=jun15'],
  ];
  for (const [method, route, body] of tries) {
    const r = await w.call(method, route, { body });
    assert.deepEqual([r.status, r.code, r.message], [503, 'not_ready', NOT_READY], route);
  }
  assert.equal(NOT_READY, "This isn't ready yet.");
  assert.equal(w.sent.length, 0);
});

test('Hand to, stages and states answer { ok, changed, message }; their refusals are plain', async () => {
  const w = world();
  const msg = withExtras({ ...ROW, kind: 'booking', details: { what: 'school', date: '2030-03-06' } }, { stage: 'booked', booked: { at: 'x', day: '2030-03-06', start: '16:00', end: '17:00', price_cents: 35000 } });
  w.plan.assignMessage = { changed: true, message: msg };
  w.plan.stageMessage = { changed: true, message: msg };
  w.plan.volunteerMessage = raised('not_a_volunteer');
  const a = await w.call('POST', 'message/assign', { body: { id: ID, to: w.owner.id } });
  assert.deepEqual([a.status, a.data.ok, a.data.changed], [200, true, true]);
  assert.equal(a.data.message.reply.subject, 'Re: your booking request (Schools, Wed Mar 6)');
  const s = await w.call('POST', 'message/stage', { body: { id: ID, stage: 'booked', day: '2030-03-06', start: '16:00', price: '$350' } });
  assert.equal(s.status, 200);
  assert.deepEqual(w.calls.find((c) => c[0] === 'stageMessage').slice(1), [w.staffer.id, { id: ID, stage: 'booked', day: '2030-03-06', start: '16:00', priceCents: 35000 }]);
  assert.deepEqual(s.data.message.booked, { at: 'x', day: '2030-03-06', start: '16:00', end: '17:00', price_cents: 35000 });
  const noDay = await w.call('POST', 'message/stage', { body: { id: ID, stage: 'booked', start: '16:00' } });
  assert.deepEqual([noDay.status, noDay.field, noDay.message], [400, 'day', 'Choose the day it is booked for.']);
  const v = await w.call('POST', 'message/volunteer', { body: { id: ID, state: 'confirmed' } });
  assert.deepEqual([v.status, v.code], [409, 'not_a_volunteer']);
  w.plan.assignMessage = raised('staff_not_found');
  assert.equal((await w.call('POST', 'message/assign', { body: { id: ID, to: RID } })).status, 404);
});

test('GET teammates, bookings and volunteers: their shapes', async () => {
  const w = world();
  w.plan.teammates = [{ id: w.owner.id, name: 'Morgan Tidewell', role: 'owner', email: 'never@example.com' }];
  const t = await w.call('GET', 'teammates');
  assert.deepEqual(t.data, { team: [{ id: w.owner.id, name: 'Morgan Tidewell', role: 'owner' }], me: w.staffer.id });

  const booked = withExtras({ ...ROW, kind: 'booking', details: { what: 'gym', date: '2030-03-06' } }, { stage: 'booked' });
  w.plan.bookings = { upcoming: [booked], past: [booked, booked], past_count: 7 };
  const b = await w.call('GET', 'bookings');
  assert.deepEqual([b.data.upcoming.length, b.data.past.length, b.data.past_count], [1, 2, 7]);
  assert.equal(b.data.upcoming[0].reply.subject, 'Re: your booking request (Gyms, Wed Mar 6)');
  assert.deepEqual(w.calls.find((c) => c[0] === 'bookings').slice(1), [50]);

  w.plan.eventVolunteers = {
    event: { id: 'e1', slug: 'jun15', name: 'June Circuit', event_date: '2030-06-15', status: 'open' },
    offers: [withExtras(ROW, { volunteer_state: 'confirmed' }), withExtras({ ...ROW, id: RID, details: { role: 'juggling' } })],
  };
  const v = await w.call('GET', 'volunteers&event=jun15');
  assert.equal(v.status, 200);
  assert.deepEqual(v.data.event, { slug: 'jun15', name: 'June Circuit', event_date: '2030-06-15', status: 'open' });
  assert.deepEqual(v.data.counts, { offers: 2, confirmed: 1 });
  assert.deepEqual(v.data.email, { configured: true });
  assert.deepEqual(v.data.roles.map((g) => [g.name, g.counts.offers]), [['Timers', 1], ['Rep counters', 0], ['Check-in', 0], ['Setup', 0], ['DJ or emcee', 0], [GONE_ROLE, 1]]);
  assert.equal(v.data.roles[0].offers[0].reply.subject, 'Re: volunteering as Timers at June Circuit');
  assert.equal((await w.call('GET', 'volunteers&event=Bad Slug')).status, 400);
  w.plan.eventVolunteers = null;
  assert.equal((await w.call('GET', 'volunteers&event=jun15')).status, 404);
});
