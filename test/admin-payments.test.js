// Online payments in the portal (step 7), end to end through handleAdmin with no network and no database: the
// overview's PayPal state and the owners' flag list, the event screen's "Paid online with PayPal", the staff lock on
// a sign-up PayPal marked paid, and "Mark as dealt with". The store applies the 0007 rules the routes depend on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { paypalOf, flagOf, readPaymentId, FLAG_REASONS } from '../lib/admin/payments.js';

const SITE = 'https://suncirc-git-step-7.vercel.app';
const START = Date.parse('2026-12-10T17:00:00Z');
let ids = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const raise = (code) => { throw Object.assign(new Error(code), { code: 'P0001', message: code }); };

const PAYPAL = { PAYPAL_CLIENT_ID: 'AXid', PAYPAL_CLIENT_SECRET: 'ELsecret', PAYPAL_ENV: 'sandbox', PAYPAL_WEBHOOK_ID: 'WH-1', SITE_URL: SITE };

function makeAuth() {
  const users = new Map();
  return {
    config: () => ({ url: 'https://example.supabase.co', key: 'pk', missing: [] }),
    addUser(email) {
      const u = { id: uuid(), email };
      users.set(u.id, u);
      return { ...u, token: `h.${b64({ sub: u.id, sid: 's', exp: Math.floor(START / 1000) + 86400 })}.sig` };
    },
    async getUser(token) {
      const c = readClaims(token);
      const u = c && users.get(c.sub);
      return u ? { ok: true, user: { id: u.id, email: u.email } } : { ok: false, error: { kind: 'rejected', code: 'bad_jwt', status: 403 } };
    },
    async refresh() { return { ok: false, error: { kind: 'rejected', code: 'refresh_token_not_found', status: 400 } }; },
    async signOut() { return { ok: true }; },
  };
}

// A store with one event, three sign-ups and their PayPal payments, as the 0007 functions answer.
function makeStore() {
  const staff = [];
  const auditRows = [];
  const event = { id: uuid(), slug: 'dec19', name: 'December Circuit', status: 'open', kind: 'paid', event_date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00', venue: 'Curtis Hixon Park', city: 'Tampa, FL', capacity: 80, fee_adult_cents: 3000, fee_youth_cents: 1500 };
  const reg = (over) => ({
    id: uuid(), event_id: event.id, pass_code: over.pass_code, created_at: '2026-12-09T18:00:00+00:00', contact_email: 'family@mail.net',
    contact_phone: null, news_opt_in: false, photo_permission: true, privacy_note: null, waiver_signed_name: 'A Person',
    total_cents: 3000, payment_status: 'unpaid', payment_method: null, payment_note: null, payment_ref: null, paid_at: null, paid_by: null,
    people: [{ id: uuid(), name: 'A Person', division: 'adult', checked_in_at: null, checked_in_by: null }], ...over,
  });
  // Paid online: PayPal's capture is its payment_ref, paid_by is nobody.
  const online = reg({ pass_code: 'SC-AAAA-BBBB-CCCC', payment_status: 'paid', payment_method: 'paypal', payment_ref: '7XK12345AB678901C', paid_at: '2026-12-09T18:04:00+00:00' });
  // Paid in cash at the table, then a PayPal capture landed too (the race): flagged already_paid.
  const twice = reg({ pass_code: 'SC-DDDD-EEEE-FFFF', payment_status: 'paid', payment_method: 'cash', paid_at: '2026-12-09T18:10:00+00:00', paid_by: 'Sasha' });
  const plain = reg({ pass_code: 'SC-GGGG-HHHH-JJJJ' });
  const regs = [online, twice, plain];
  const payments = [
    { id: uuid(), registration_id: online.id, environment: 'sandbox', status: 'completed', order_id: '5O190127TN364715T', capture_id: online.payment_ref, amount_cents: 3000, captured_cents: 3000, fee_cents: 117, refunded_cents: 0, captured_at: online.paid_at, flag_reason: null, flagged_at: null, flag_resolved_at: null, created_at: '1' },
    { id: uuid(), registration_id: twice.id, environment: 'sandbox', status: 'completed', order_id: '8AB12345CD678901E', capture_id: '2GG27925MX1234567', amount_cents: 3000, captured_cents: 3000, fee_cents: 117, refunded_cents: 0, captured_at: '2026-12-09T18:11:00+00:00', flag_reason: 'already_paid', flagged_at: '2026-12-09T18:11:00+00:00', flag_resolved_at: null, created_at: '2' },
    // An order nobody approved: never shown.
    { id: uuid(), registration_id: plain.id, environment: 'sandbox', status: 'created', order_id: '9ZZ12345CD678901E', capture_id: null, amount_cents: 3000, captured_cents: null, fee_cents: null, refunded_cents: 0, captured_at: null, flag_reason: null, flagged_at: null, flag_resolved_at: null, created_at: '3' },
  ];
  const calls = [];
  const down = {};
  const actor = (id, ownerOnly) => {
    const s = staff.find((x) => x.id === id && x.active) || raise('not_on_team');
    if (ownerOnly && s.role !== 'owner') raise('owner_only');
    return s;
  };
  const regJson = (r) => {
    const { people, payment_ref, ...rest } = r;
    return { ...rest, people: people.map((p) => ({ ...p })) };
  };
  const totals = () => ({ registrations: regs.length, people: regs.length, adults: regs.length, youth: 0, checked_in: 0, unpaid_registrations: regs.filter((r) => r.payment_status === 'unpaid').length, owed_cents: regs.filter((r) => r.payment_status === 'unpaid').reduce((n, r) => n + r.total_cents, 0), capacity: 80, spots_left: 77 });

  return {
    staff, regs, payments, auditRows, calls, down, online, twice, plain,
    addStaff(user, name, role) {
      const row = { id: uuid(), user_id: user.id, email: user.email, display_name: name, role, active: true, must_change_password: false, last_seen_at: new Date(START).toISOString() };
      staff.push(row);
      return row;
    },
    async staffByUserId(userId) { const s = staff.find((x) => x.user_id === userId); return s ? { ...s } : null; },
    async seen() {},
    async audit(staffId, action, targetType, targetId, details) { auditRows.push({ staffId, action, targetType, targetId, details }); },

    async overview() {
      return { today: '2026-12-10', events: [{ ...event, registrations: 3, people: 3, adults: 3, youth: 0, unpaid_registrations: 1, owed_cents: 3000, volunteers: 0 }], new_messages: 0, pass_emails_waiting: 2 };
    },
    async passCounts() {
      calls.push('passCounts');
      if (down.passCounts) throw Object.assign(new Error('x'), { code: 'PGRST202' });
      return { waiting: 1, test_addresses: 2, undeliverable: 1 };
    },
    async passWaiting() { calls.push('passWaiting'); return { waiting: 2, test_addresses: 2 }; },
    // admin_payment_flags()
    async paymentFlags() {
      calls.push('paymentFlags');
      if (down.flags) throw Object.assign(new Error('x'), { code: 'ECONNRESET' });
      return payments.filter((p) => p.flagged_at && !p.flag_resolved_at).map((p) => {
        const r = regs.find((x) => x.id === p.registration_id);
        return { id: p.id, reason: p.flag_reason, flagged_at: p.flagged_at, pass_code: r?.pass_code ?? null, registration_id: r?.id ?? null, event: { slug: event.slug, name: event.name, event_date: event.event_date }, environment: p.environment, status: p.status, order_id: p.order_id, capture_id: p.capture_id, amount_cents: p.amount_cents, captured_cents: p.captured_cents, refunded_cents: p.refunded_cents, captured_at: p.captured_at };
      });
    },
    async eventDetail(slug) {
      if (slug !== event.slug) return null;
      return { today: '2026-12-10', event: { ...event }, totals: totals(), registrations: regs.map(regJson) };
    },
    async eventPassEmails() { return []; },
    // admin_registration_payments(slug, id): sign-ups with a payment taken, declined or clearing only.
    async registrationPayments(slug, registrationId) {
      calls.push(['registrationPayments', slug, registrationId]);
      if (down.payments) throw Object.assign(new Error('x'), { code: 'ECONNRESET' });
      return regs
        .filter((r) => (!slug || slug === event.slug) && (!registrationId || r.id === registrationId))
        .map((r) => ({
          registration_id: r.id,
          payments: payments.filter((p) => p.registration_id === r.id && !['created', 'approved', 'voided'].includes(p.status))
            .map((p) => ({ ...p, paid_this: r.payment_ref != null && r.payment_ref === p.capture_id })),
        }))
        .filter((e) => e.payments.length);
    },
    // admin_set_payment as 0007 replaced it: a sign-up PayPal marked paid is changed by owners only.
    async setPayment(actorId, next) {
      const who = actor(actorId, false);
      const r = regs.find((x) => x.id === next.registrationId) || raise('registration_not_found');
      if (who.role !== 'owner' && r.payment_method === 'paypal' && r.payment_ref) raise('payment_online');
      const keepRef = (next.status === 'paid' && next.method === 'paypal') || next.status === 'refunded';
      Object.assign(r, {
        payment_status: next.status, payment_method: next.status === 'paid' ? next.method : next.status === 'refunded' ? r.payment_method : null,
        payment_ref: keepRef ? r.payment_ref : null, paid_at: next.status === 'unpaid' ? null : r.paid_at, paid_by: next.status === 'unpaid' ? null : r.paid_by,
      });
      auditRows.push({ staffId: actorId, action: 'payment', targetType: 'registration', targetId: r.id, details: { to: next.status } });
      return { changed: true, registration: regJson(r), totals: totals() };
    },
    // admin_payment_resolve(actor, id)
    async resolvePayment(actorId, id) {
      actor(actorId, true);
      const p = payments.find((x) => x.id === id) || raise('payment_not_found');
      if (!p.flagged_at || p.flag_resolved_at) return { changed: false };
      p.flag_resolved_at = new Date(START).toISOString();
      auditRows.push({ staffId: actorId, action: 'payment_flag_resolved', targetType: 'payment', targetId: p.id, details: { reason: p.flag_reason, capture_id: p.capture_id } });
      return { changed: true };
    },
  };
}

function world({ env = PAYPAL } = {}) {
  const auth = makeAuth();
  const store = makeStore();
  const lines = [];
  const say = (...a) => lines.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
  const deps = { auth, store, env: { ...env }, log: { info: say, warn: say, error: say }, limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }), now: () => START, pick: undefined };
  const sasha = auth.addUser('sasha@sunset-circuit.com');
  const jo = auth.addUser('jo@sunset-circuit.com');
  const owner = store.addStaff(sasha, 'Sasha', 'owner');
  const staffer = store.addStaff(jo, 'Jo', 'staff');

  async function call(method, route, { body, as = 'owner' } = {}) {
    const [name, query] = route.split('?');
    const url = `${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`;
    const h = new Headers();
    h.set('cookie', `${ACCESS_COOKIE}=${encodeURIComponent(as === 'owner' ? sasha.token : jo.token)}`);
    if (method === 'POST') { h.set('origin', SITE); h.set('content-type', 'application/json'); }
    const res = await handleAdmin(new Request(url, { method, headers: h, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const data = await res.json();
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message };
  }
  return { store, lines, call, owner, staffer };
}

// ---------------------------------------------------------------- the route

test('payments/resolve is a POST for owners only', () => {
  assert.deepEqual(ROUTES['POST payments/resolve'].roles, ['owner']);
  assert.equal(ROUTES['POST payments/resolve'].access, 'signed_in');
});

// ---------------------------------------------------------------- the overview

test('overview: whether paying online is on, sandbox or live, and the webhook and email links, never a value', async () => {
  const w = world();
  const r = await w.call('GET', 'overview');
  assert.equal(r.status, 200);
  const four = ({ configured, env, webhook, links_in_email }) => ({ configured, env, webhook, links_in_email }); // the rest (step 50): test/paypal-ready.test.js
  assert.deepEqual(four(r.data.paypal), { configured: true, env: 'sandbox', webhook: true, links_in_email: true });
  const text = JSON.stringify(r.data);
  for (const secret of ['AXid', 'ELsecret', 'WH-1']) assert.ok(!text.includes(secret), `${secret} is never answered`);

  for (const [env, want] of [
    [{}, { configured: false, env: null, webhook: false, links_in_email: false }],
    [{ ...PAYPAL, PAYPAL_ENV: 'live' }, { configured: true, env: 'live', webhook: true, links_in_email: true }],
    [{ ...PAYPAL, PAYPAL_ENV: 'production' }, { configured: false, env: null, webhook: false, links_in_email: false }],
    [{ ...PAYPAL, PAYPAL_WEBHOOK_ID: '', SITE_URL: '' }, { configured: true, env: 'sandbox', webhook: false, links_in_email: false }],
  ]) {
    const o = await world({ env }).call('GET', 'overview');
    assert.deepEqual(four(o.data.paypal), want, JSON.stringify(env));
  }
});

test('overview: owners see the flagged payments, staff never do; a flag list that cannot be read is null', async () => {
  const w = world();
  const o = await w.call('GET', 'overview');
  assert.equal(o.data.payment_flags.length, 1);
  const f = o.data.payment_flags[0];
  assert.equal(f.reason, 'already_paid');
  assert.equal(f.pass_code, 'SC-DDDD-EEEE-FFFF');
  assert.equal(f.capture_id, '2GG27925MX1234567');
  assert.equal(f.amount_cents, 3000);
  assert.equal(f.environment, 'sandbox');
  assert.deepEqual(f.event, { slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19' });
  assert.equal(f.removed, false);

  const before = w.store.calls.filter((c) => c === 'paymentFlags').length;
  const s = await w.call('GET', 'overview', { as: 'staff' });
  assert.equal(s.status, 200);
  assert.ok(!('payment_flags' in s.data), 'no flag list for staff');
  assert.equal(w.store.calls.filter((c) => c === 'paymentFlags').length, before, 'not even read for staff');
  assert.deepEqual(s.data.paypal.env, 'sandbox', 'staff still see whether paying online is on');

  w.store.down.flags = true;
  const d = await w.call('GET', 'overview');
  assert.equal(d.status, 200, 'the overview still answers');
  assert.equal(d.data.payment_flags, null);
});

test('overview: the waiting passes leave out the ones Resend refused, counted apart; an older database falls back', async () => {
  const w = world();
  const o = await w.call('GET', 'overview');
  assert.deepEqual(o.data.pass_emails, { waiting: 1, test_addresses: 2, undeliverable: 1 });

  const old = world();
  delete old.store.passCounts;
  const p = await old.call('GET', 'overview');
  assert.deepEqual(p.data.pass_emails, { waiting: 2, test_addresses: 2, undeliverable: 0 }, 'before 0007: admin_pass_waiting');

  const broken = world();
  broken.store.down.passCounts = true;
  const b = await broken.call('GET', 'overview');
  assert.equal(b.status, 200);
  assert.equal(b.data.pass_emails, null);
});

// ---------------------------------------------------------------- the event screen

test('event: a sign-up paid online says so, with the time and the capture id; a flag shows on its sign-up', async () => {
  const w = world();
  const r = await w.call('GET', 'event?slug=dec19');
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.paypal, { configured: true, env: 'sandbox' });
  const byCode = Object.fromEntries(r.data.registrations.map((x) => [x.pass_code, x]));

  const on = byCode['SC-AAAA-BBBB-CCCC'];
  assert.equal(on.payment_status, 'paid');
  assert.equal(on.payment_method, 'paypal');
  assert.equal(on.paid_by, null, 'nobody on the team marked it');
  assert.deepEqual(on.paypal.paid_online, { capture_id: '7XK12345AB678901C', paid_at: '2026-12-09T18:04:00+00:00', environment: 'sandbox', amount_cents: 3000, fee_cents: 117 });
  assert.deepEqual(on.paypal.flags, []);
  assert.ok(!('payment_ref' in on), 'the raw column is not answered');

  const tw = byCode['SC-DDDD-EEEE-FFFF'];
  assert.equal(tw.paypal.paid_online, null, 'paid in cash, not by this capture');
  assert.equal(tw.paypal.flags.length, 1);
  assert.equal(tw.paypal.flags[0].reason, 'already_paid');
  assert.equal(tw.paypal.flags[0].capture_id, '2GG27925MX1234567');

  assert.equal(byCode['SC-GGGG-HHHH-JJJJ'].paypal, null, 'an order nobody approved is not shown');
  assert.ok(w.store.calls.some((c) => Array.isArray(c) && c[1] === 'dec19' && c[2] === null), 'read by event, once');
});

test('event: if the payments cannot be read the list still shows, without paypal on the sign-ups', async () => {
  const w = world();
  w.store.down.payments = true;
  const r = await w.call('GET', 'event?slug=dec19');
  assert.equal(r.status, 200);
  assert.equal(r.data.registrations.length, 3);
  assert.ok(r.data.registrations.every((x) => !('paypal' in x)));
});

// ---------------------------------------------------------------- changing a payment

test('payment: staff cannot change a sign-up PayPal marked paid; an owner can, and the answer carries its payments', async () => {
  const w = world();
  const id = w.store.online.id;
  const s = await w.call('POST', 'payment', { as: 'staff', body: { registration_id: id, status: 'unpaid' } });
  assert.equal(s.status, 403);
  assert.equal(s.code, 'payment_online');
  assert.match(s.message, /paid online with PayPal\. Only an owner can change its payment/);
  assert.equal(w.store.online.payment_status, 'paid', 'nothing changed');
  assert.equal(w.store.auditRows.length, 0);

  // Staff still mark other sign-ups as before.
  const ok = await w.call('POST', 'payment', { as: 'staff', body: { registration_id: w.store.plain.id, status: 'paid', method: 'cash' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.registration.paypal, null, 'a sign-up with no PayPal payment: null (left out only when unreadable)');

  // An owner, after the screen's warning: back to unpaid. The capture still shows, no longer as how it is paid.
  const o = await w.call('POST', 'payment', { body: { registration_id: id, status: 'unpaid' } });
  assert.equal(o.status, 200);
  assert.equal(o.data.changed, true);
  assert.equal(o.data.registration.payment_status, 'unpaid');
  assert.equal(o.data.registration.paypal.paid_online, null);
  assert.equal(o.data.registration.paypal.payments.length, 1);
  assert.ok(w.store.calls.some((c) => Array.isArray(c) && c[1] === null && c[2] === id), 'read for that sign-up alone');

  // Once it is no longer PayPal's, staff may change it again.
  const again = await w.call('POST', 'payment', { as: 'staff', body: { registration_id: id, status: 'paid', method: 'cash' } });
  assert.equal(again.status, 200);
});

test('payment: if its payments cannot be read afterwards, the change still answers', async () => {
  const w = world();
  w.store.down.payments = true;
  const o = await w.call('POST', 'payment', { body: { registration_id: w.store.online.id, status: 'paid', method: 'paypal' } });
  assert.equal(o.status, 200);
  assert.equal(o.data.registration.payment_status, 'paid');
  assert.ok(!('paypal' in o.data.registration));
});

// ---------------------------------------------------------------- dealing with a flag

test('event and payment: each sign-up’s own entries of the payments record (step 49), for staff too; absent, and no error, before 0020', async () => {
  const w = world();
  const plain = (await w.call('GET', 'event?slug=dec19')).data.registrations;
  assert.ok(plain.every((r) => !('entries' in r)), 'a store without the record');
  const mine = plain[1];
  const entry = { id: uuid(), kind: 'payment', method: 'cash', amount_cents: 3000, happened_at: '2026-12-09T18:10:00+00:00', source: 'team', by: 'Sasha', contact_email: 'family@mail.net' };
  w.store.registrationEntries = async (slug, id) => { w.asked = [slug, id]; return [{ registration_id: mine.id, entries: [entry] }]; };
  const list = (await w.call('GET', 'event?slug=dec19', { as: 'staff' })).data.registrations;
  assert.deepEqual(w.asked, ['dec19', null]);
  assert.deepEqual(list.map((r) => r.entries.length), [0, 1, 0]);
  assert.deepEqual([list[1].entries[0].by, list[1].entries[0].amount_cents, 'contact_email' in list[1].entries[0]], ['Sasha', 3000, false]);
  const paid = await w.call('POST', 'payment', { body: { registration_id: mine.id, status: 'paid', method: 'cash' }, as: 'staff' });
  assert.deepEqual(w.asked, [null, mine.id]);
  assert.equal(paid.data.registration.entries[0].id, entry.id);

  for (const [err, logs] of [[{ code: 'PGRST202' }, 0], [{ code: 'ECONNRESET' }, 1]]) {
    w.lines.length = 0;
    w.store.registrationEntries = async () => { throw Object.assign(new Error('x'), err); };
    const r = await w.call('GET', 'event?slug=dec19');
    assert.equal(r.status, 200);
    assert.ok(r.data.registrations.every((x) => !('entries' in x)));
    assert.equal(w.lines.filter((l) => /payments record failed/.test(l)).length, logs, `${err.code}: ${w.lines.join()}`);
  }
});

test('payments/resolve: an owner marks a flag as dealt with, once; the answer is the flags still open', async () => {
  const w = world();
  const flagId = w.store.payments[1].id;
  const staff = await w.call('POST', 'payments/resolve', { as: 'staff', body: { id: flagId } });
  assert.equal(staff.status, 403);
  assert.equal(staff.code, 'forbidden');

  const r = await w.call('POST', 'payments/resolve', { body: { id: flagId } });
  assert.equal(r.status, 200);
  assert.equal(r.data.changed, true);
  assert.deepEqual(r.data.payment_flags, []);
  assert.equal(w.store.auditRows.filter((a) => a.action === 'payment_flag_resolved').length, 1);

  const twice = await w.call('POST', 'payments/resolve', { body: { id: flagId.toUpperCase() } });
  assert.equal(twice.status, 200);
  assert.equal(twice.data.changed, false, 'the second press changes nothing');
  assert.equal(w.store.auditRows.filter((a) => a.action === 'payment_flag_resolved').length, 1);

  const gone = await w.call('POST', 'payments/resolve', { body: { id: uuid() } });
  assert.equal(gone.status, 404);
  assert.equal(gone.code, 'not_found');

  const bad = await w.call('POST', 'payments/resolve', { body: { id: 'nope' } });
  assert.equal(bad.status, 400);
  assert.equal(bad.code, 'invalid');
});

// ---------------------------------------------------------------- the shapes

test('paypalOf, flagOf and readPaymentId keep to the shapes, whatever the row holds', () => {
  assert.equal(paypalOf(null), null);
  assert.equal(paypalOf({ payments: [] }), null);
  const p = paypalOf({ payments: [{ id: 'p1', environment: 'live', status: 'refunded', capture_id: 'C1', amount_cents: '3000', captured_cents: 3000, fee_cents: null, refunded_cents: 3000, captured_at: 't', flag_reason: 'nonsense', flagged_at: 't', flag_resolved_at: null, paid_this: false }] });
  assert.equal(p.paid_online, null);
  assert.equal(p.payments[0].refunded_cents, 3000);
  assert.equal(p.payments[0].flag, null, 'an unknown reason is no flag');
  assert.deepEqual(p.flags, []);
  const resolved = paypalOf({ payments: [{ id: 'p2', environment: 'sandbox', flag_reason: 'dispute', flagged_at: 't', flag_resolved_at: 'u' }] });
  assert.deepEqual(resolved.flags, [], 'a flag dealt with is not shown again');

  const f = flagOf({ id: 'f', reason: 'signup_removed', flagged_at: 't', pass_code: 'SC-1', registration_id: null, event: null, environment: 'live', capture_id: 'C', amount_cents: 3000, captured_cents: null, refunded_cents: null, captured_at: null });
  assert.equal(f.removed, true);
  assert.equal(f.amount_cents, 3000);
  assert.equal(f.refunded_cents, 0);
  assert.equal(f.event, null);

  assert.deepEqual(FLAG_REASONS, ['amount_mismatch', 'already_paid', 'signup_removed', 'sandbox_real_signup', 'partial_refund', 'reversed', 'dispute']);
  assert.equal(readPaymentId({ id: ' 00000000-0000-4000-8000-00000000000A ' }).value, '00000000-0000-4000-8000-00000000000a');
  assert.equal(readPaymentId({}).ok, false);
});

test('nothing about a payer or a secret reaches the portal\'s answers or logs', async () => {
  const w = world();
  w.store.down.flags = true;
  const all = [await w.call('GET', 'overview'), await w.call('GET', 'event?slug=dec19')];
  const text = JSON.stringify(all.map((r) => r.data)) + w.lines.join('\n');
  for (const s of ['ELsecret', 'payer', 'given_name', 'email_address', 'WH-1']) assert.ok(!text.includes(s), s);
  assert.ok(w.lines.every((l) => !l.includes('family@mail.net')), 'no address is logged');
});
