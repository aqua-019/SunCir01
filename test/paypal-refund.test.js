// Refunds from the portal (step 50): POST payments/refund and PayPal's webhook for the same refund, against the stand-in
// PayPal of scripts/fakes.mjs, reached through the real client, and an in-memory store that follows pay_refund_record().
// The database's own part is in test/db/payments.test.js, and the whole of it in a browser in e2e/journeys/refunds.spec.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES } from '../lib/admin/routes.js';
import { handlePay } from '../lib/pay/router.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { paypalOf, rowOf } from '../lib/admin/payments.js';
import { paypalClient, paypalConfig, requestIdFor } from '../lib/paypal.js';
import { REFUND_NO, refusalOf, refundLeft, refundState } from '../lib/pay/refunds.js';
import { createFakes, settingValues } from '../scripts/fakes.mjs';

const SITE = 'https://suncirc-git-step-50.vercel.app';
const NOW = Date.parse('2026-12-20T14:00:00Z');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** A sign-up of $40 paid online, an owner, a staff member, and the stand-in PayPal that took it. */
async function world({ setup = 'live', cents = 4000 } = {}) {
  const env = settingValues('paypal', SITE, setup);
  const fakes = createFakes({ env, siteOrigin: () => SITE });
  const lines = [], requests = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const log = { info: say, warn: say, error: say };
  const down = {};
  const fetch = async (url, init) => {
    const u = new URL(url);
    if (init.method === 'POST' && u.pathname.endsWith('/refund')) requests.push({ id: init.headers['paypal-request-id'], body: init.body, prefer: init.headers.prefer });
    if (down.get && init.method !== 'POST' && u.pathname.includes('/refunds/')) return new Response(JSON.stringify({ name: 'RESOURCE_NOT_FOUND', details: [{ issue: 'INVALID_RESOURCE_ID' }] }), { status: down.get });
    if (down.answer && u.pathname.endsWith('/refund')) { const a = down.answer; down.answer = null; return a(() => fakes.fakeFetch(url, init)); }
    return fakes.fakeFetch(url, init);
  };
  const cache = new Map();
  const paypal = (config) => paypalClient(config, { fetch, log, cache });
  const client = paypal(paypalConfig(env));
  const { order } = await client.createOrder({ amountCents: cents, description: 'x', customId: 'c', returnUrl: `${SITE}/pay`, cancelUrl: `${SITE}/pay`, requestId: 'r1' });
  fakes.state.paypal.orders.get(order.id).status = 'APPROVED';
  const { order: done } = await client.captureOrder(order.id, 'r2');

  const reg = { id: randomUUID(), payment_status: 'paid', payment_method: 'paypal', payment_ref: done.captures[0].id };
  const p = {
    id: randomUUID(), registration_id: reg.id, event_id: randomUUID(), pass_code: 'SC-AAAA-BBBB-CCCC', environment: env.PAYPAL_ENV, status: 'completed',
    capture_id: reg.payment_ref, amount_cents: cents, captured_cents: cents, captured_currency: 'USD', fee_cents: 189, refunded_cents: 0,
    captured_at: '2026-12-19T20:00:00Z', flag_reason: null, flagged_at: null, flag_resolved_at: null,
  };
  const audit = [], record = [], hooks = new Set(), staff = [], tokens = {};
  const row = () => ({ ...p, registrations: { payment_status: reg.payment_status, payment_ref: reg.payment_ref } });
  const store = {
    staffByUserId: async (u) => staff.find((s) => s.user_id === u) || null,
    seen: async () => {},
    audit: async (who, action, type, target, details) => { if (down.audit) throw Object.assign(new Error('x'), { code: 'ECONNRESET' }); audit.push({ who, action, target_id: target, details }); },
    paypalPayment: async (id) => (id === p.id ? row() : null),
    paypalCapture: async (id) => (id === p.capture_id ? row() : null),
    refundNotes: async () => audit.filter((a) => /^payment_refund_/.test(a.action)).map((a) => ({ target_id: a.target_id, action: a.action, staff_id: a.who, details: a.details })).reverse(),
    refundNote: async (action, id, details) => { audit.push({ who: null, action, target_id: id, details }); },
    // pay_refund_record(): a total that is not more than what is written changes nothing.
    refundRecord: async (a) => {
      if (down.record) throw Object.assign(new Error('x'), { code: 'ECONNRESET' });
      if (a.captureId !== p.capture_id || a.env !== p.environment) return { changed: false, outcome: 'not_ours' };
      if (a.totalRefundedCents <= p.refunded_cents) return { changed: false, outcome: 'no_change', payment_id: p.id };
      if (p.environment === 'live') record.push(a.totalRefundedCents - p.refunded_cents);
      p.refunded_cents = a.totalRefundedCents;
      const whole = p.refunded_cents >= p.captured_cents;
      p.status = whole ? 'refunded' : 'partially_refunded';
      if (whole) reg.payment_status = 'refunded';
      else Object.assign(p, { flag_reason: 'partial_refund', flagged_at: 'now', flag_resolved_at: null });
      return { changed: true, outcome: whole ? 'refunded' : 'flagged', payment_id: p.id };
    },
    resolvePayment: async (who, id) => { audit.push({ who, action: 'payment_flag_resolved', target_id: id, details: {} }); p.flag_resolved_at = 'now'; return { changed: true }; },
    webhookSeen: async (id) => hooks.has(id),
    webhookRecord: async (a) => { hooks.add(a.eventId); return true; },
  };
  for (const role of ['owner', 'staff']) {
    const user = randomUUID();
    staff.push({ id: `s-${role}`, user_id: user, email: `${role}@example.com`, display_name: role, role, active: true, must_change_password: false, last_seen_at: new Date(NOW).toISOString() });
    tokens[role] = `h.${b64({ sub: user, sid: 's', exp: Math.floor(NOW / 1000) + 3600 })}.sig`;
  }
  const auth = {
    config: () => ({ url: 'https://example.supabase.co', key: 'pk', missing: [] }),
    getUser: async (t) => ({ ok: true, user: { id: readClaims(t).sub, email: 'x@example.com' } }),
    refresh: async () => ({ ok: false, error: { kind: 'rejected', code: 'refresh_token_not_found', status: 400 } }),
  };
  const deps = { auth, store, env, paypal, log, limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }), now: () => NOW };
  async function refund(body = {}, as = 'owner') {
    const res = await handleAdmin(new Request(`${SITE}/api/admin?route=payments/refund`, {
      method: 'POST', headers: { cookie: `${ACCESS_COOKIE}=${encodeURIComponent(tokens[as])}`, origin: SITE, 'content-type': 'application/json' },
      body: JSON.stringify({ id: p.id, refunded_cents: p.refunded_cents, ...body }),
    }), deps);
    const data = await res.json();
    return { status: res.status, data, code: data.error?.code, field: data.error?.field, message: data.error?.message };
  }
  async function hook(type, resource, id = `WH-${randomUUID()}`) {
    const res = await handlePay(new Request(`${SITE}/api/pay?route=webhook`, {
      method: 'POST', body: JSON.stringify({ id, event_type: type, resource }), headers: {
        'content-type': 'application/json', 'paypal-auth-algo': 'SHA256withRSA', 'paypal-cert-url': 'https://api.paypal.com/v1/notifications/certs/CERT-1',
        'paypal-transmission-id': randomUUID(), 'paypal-transmission-sig': 'FAKE-VALID-SIGNATURE', 'paypal-transmission-time': '2026-12-20T14:00:00Z',
      },
    }), deps);
    return { status: res.status, outcome: (await res.json()).outcome };
  }
  const made = () => fakes.snapshot().paypal.refunds;
  /** The refund as PayPal has it now, for an event about it. */
  const resource = (id) => fakes.refunds({ id }).refund;
  const actions = () => audit.map((a) => a.action);
  return { env, fakes, refund, hook, made, resource, requests, p, reg, audit, actions, record, lines, down, row };
}

// ---------------------------------------------------------------- the request id and what is sent

test('POST payments/refund is for owners only, and staff do not reach PayPal', async () => {
  assert.deepEqual([ROUTES['POST payments/refund'].roles, ROUTES['POST payments/refund'].access], [['owner'], 'signed_in']);
  const w = await world();
  const r = await w.refund({}, 'staff');
  assert.deepEqual([r.status, w.requests.length, w.audit.length], [403, 0, 0]);
});

test('the request id: made from the capture and what had been refunded before, and the next one only after PayPal said no', async () => {
  const w = await world();
  const id = (before, ...more) => requestIdFor('refund', 'live', w.p.capture_id, before, ...more);
  assert.notEqual(id(0), id(1000));
  assert.notEqual(id(0), id(0, 1));
  assert.notEqual(id(0), requestIdFor('refund', 'sandbox', w.p.capture_id, 0));
  await w.refund({ amount_cents: 1000 });
  await w.refund({ amount_cents: 500 });
  w.fakes.refunds({ next: ['failed'] });
  await w.refund({ amount_cents: 700 });
  await w.refund({ amount_cents: 700 });
  assert.deepEqual(w.requests.map((r) => r.id), [id(0), id(1000), id(1500), id(1500, 1)]);
  assert.ok(w.requests.every((r) => r.prefer === 'return=representation'));
});

test('the body holds the amount only when it is a part: no note, and nothing about the person', async () => {
  const w = await world();
  await w.refund({ amount_cents: 1000, note: 'sorry', name: 'Ana' });
  await w.refund({ amount_cents: 3000 }); // what is left, in so many words
  assert.deepEqual(w.requests.map((r) => JSON.parse(r.body)), [{ amount: { currency_code: 'USD', value: '10.00' } }, {}]);
});

// ---------------------------------------------------------------- each status

test('COMPLETED, all of it: recorded at once, and the sign-up is refunded; asked again, nothing more is sent', async () => {
  const w = await world();
  const r = await w.refund();
  assert.deepEqual([r.status, r.data], [200, { ok: true, outcome: 'refunded', amount_cents: 4000, refunded_cents: 4000, of_cents: 4000 }]);
  assert.deepEqual([w.reg.payment_status, w.record], ['refunded', [4000]]);
  assert.deepEqual(w.actions(), ['payment_refund_asked', 'payment_refund_arrived']);
  const again = await w.refund();
  assert.deepEqual([again.status, w.requests.length, w.made().length], [409, 1, 1]);
});

test('COMPLETED, a part and then the rest: the sign-up stays paid until all of it is back, and the part needs no checking', async () => {
  const w = await world();
  const a = await w.refund({ amount_cents: 1000 });
  assert.deepEqual([a.data.outcome, a.data.amount_cents, a.data.refunded_cents, a.data.of_cents], ['part', 1000, 1000, 4000]);
  assert.deepEqual([w.reg.payment_status, w.p.status, Boolean(w.p.flag_resolved_at)], ['paid', 'partially_refunded', true]);
  const b = await w.refund();
  assert.deepEqual([b.data.outcome, b.data.amount_cents, b.data.refunded_cents], ['refunded', 3000, 4000]);
  assert.deepEqual([w.reg.payment_status, w.record], ['refunded', [1000, 3000]]);
});

test('a part of a payment to check is not sent: its flag would be lost. All of it is, and a part once it is dealt with', async () => {
  for (const reason of ['already_paid', 'signup_removed', 'amount_mismatch', 'dispute']) {
    const w = await world();
    const part = () => paypalOf({ payments: [rowOf(w.row())] }, { env: 'live', notes: [] }, 'paid').payments[0].whole_only;
    Object.assign(w.p, { flag_reason: reason, flagged_at: 'before', flag_resolved_at: null });
    const r = await w.refund({ amount_cents: 1000 });
    assert.deepEqual([r.status, r.field, w.requests.length, w.p.flag_reason, part()], [400, 'amount_cents', 0, reason, true]);
    w.p.flag_resolved_at = 'now';
    assert.equal(part(), false);
    assert.equal((await w.refund({ amount_cents: 1000 })).data.outcome, 'part');
  }
  const w = await world();
  Object.assign(w.p, { flag_reason: 'already_paid', flagged_at: 'before', flag_resolved_at: null });
  assert.equal((await w.refund()).data.outcome, 'refunded');
});

test('a part made in PayPal leaves its flag for a person to look at, also when a part is then sent from here', async () => {
  const w = await world();
  Object.assign(w.p, { flag_reason: 'partial_refund', flagged_at: 'before', flag_resolved_at: null });
  await w.refund({ amount_cents: 1000 });
  assert.equal(w.p.flag_resolved_at, null);
  assert.ok(!w.actions().includes('payment_flag_resolved'));
});

test('PENDING: on its way, nothing in the record; asked again nothing is sent; then the webhook finishes it, once', async () => {
  const w = await world();
  w.fakes.refunds({ next: ['pending'] });
  const r = await w.refund({ amount_cents: 1000 });
  assert.deepEqual([r.status, r.data.outcome, r.data.refunded_cents, w.record], [200, 'pending', 0, []]);
  const view = (notes) => paypalOf({ payments: [rowOf(w.row())] }, { env: 'live', notes }, 'paid').payments[0];
  assert.deepEqual([view(w.audit).on_its_way_cents, view(w.audit).can_refund_cents], [1000, 0]);
  assert.equal((await w.refund()).data.outcome, 'pending');
  assert.equal((await w.refund({ only_ask: true })).data.outcome, 'pending');
  assert.equal(w.requests.length, 1, 'a press while one is on its way asks about that one');

  const [{ id }] = w.made();
  const done = w.fakes.refunds({ id, status: 'COMPLETED' }).refund;
  assert.equal((await w.hook('PAYMENT.CAPTURE.REFUNDED', done)).outcome, 'flagged');
  assert.equal((await w.hook('PAYMENT.CAPTURE.REFUNDED', done)).outcome, 'no_change');
  assert.deepEqual([w.record, w.p.refunded_cents], [[1000], 1000]);
  // Asked for here, so it is nothing for PayPal payments to check, and the owner who asked is who dealt with it.
  assert.deepEqual(w.audit.filter((a) => a.action === 'payment_flag_resolved').map((a) => a.who), ['s-owner']);
  assert.deepEqual([view(w.audit).on_its_way_cents, view(w.audit).can_refund_cents], [0, 3000]);
  assert.deepEqual([(await w.refund({ only_ask: true })).code, w.requests.length], ['refund_changed', 1], 'only asking never sends the rest');
});

test('FAILED and CANCELLED, at once or while on its way: nothing changes, it says why, and it can be tried again', async () => {
  for (const [next, said] of [['failed', /could not send the \$40 back/], ['cancelled', /was cancelled in PayPal/]]) {
    const w = await world();
    w.fakes.refunds({ next: [next] });
    const r = await w.refund();
    assert.deepEqual([r.status, r.code, w.record, w.reg.payment_status], [409, 'refund_failed', [], 'paid'], next);
    assert.match(r.message, said);
    assert.equal((await w.refund()).data.outcome, 'refunded', 'the next request id');
  }
  const w = await world();
  w.fakes.refunds({ next: ['pending'] });
  await w.refund();
  w.fakes.refunds({ id: w.made()[0].id, status: 'FAILED' });
  assert.equal((await w.refund()).code, 'refund_failed');
  assert.equal((await w.refund()).data.outcome, 'refunded');
  assert.deepEqual(w.record, [4000]);
});

// ---------------------------------------------------------------- the same refund, more than once

test('a double press is one refund and one entry, whichever answer comes first', async () => {
  const w = await world();
  const both = await Promise.all([w.refund({ refunded_cents: 0 }), w.refund({ refunded_cents: 0 })]);
  assert.ok(both.some((r) => r.status === 200), JSON.stringify(both));
  assert.deepEqual([w.made().length, w.record], [1, [4000]]);
});

test('no answer: it says it may have gone; pressed again it is the same refund', async () => {
  const w = await world();
  w.down.answer = async (go) => { await go(); throw Object.assign(new Error('t'), { name: 'TimeoutError' }); };
  const r = await w.refund();
  assert.deepEqual([r.status, r.code], [502, 'paypal_unavailable']);
  assert.match(r.message, /may or may not have gone/);
  assert.equal((await w.refund()).data.outcome, 'refunded');
  assert.deepEqual([w.made().length, w.record, new Set(w.requests.map((x) => x.id)).size], [1, [4000], 1]);
});

test('two different amounts at once: the second gets the first one\'s answer, and that is what is recorded', async () => {
  const w = await world();
  w.down.record = true;
  assert.equal((await w.refund({ amount_cents: 1000 })).code, 'refund_not_saved');
  w.down.record = false;
  const r = await w.refund({ amount_cents: 2500 });
  assert.deepEqual([r.data.outcome, r.data.amount_cents, w.record, w.made().length], ['part', 1000, [1000], 1]);
});

test('sent, but the database is away: it says so, and pressing again writes it down without sending it twice', async () => {
  const w = await world();
  w.down.record = true;
  const r = await w.refund();
  assert.deepEqual([r.status, r.code], [503, 'refund_not_saved']);
  w.down.record = false;
  assert.equal((await w.refund()).data.outcome, 'refunded');
  assert.deepEqual([w.made().length, w.record], [1, [4000]]);
});

test('the webhook first, second or twice makes one entry', async () => {
  const w = await world();
  w.down.record = true;
  await w.refund({ amount_cents: 1000 });
  w.down.record = false;
  const res = w.resource(w.made()[0].id);
  await w.hook('PAYMENT.CAPTURE.REFUNDED', res);
  const late = await w.refund({ amount_cents: 1000, refunded_cents: 0 });
  assert.deepEqual([late.code, w.record, w.made().length], ['refund_changed', [1000], 1]);
  assert.match(late.message, /\$10 of \$40 has gone back/);
  await w.hook('PAYMENT.CAPTURE.REFUNDED', res);
  assert.deepEqual(w.record, [1000]);
});

test('one on its way whose answer was lost, and PayPal cannot say how it stands: still on its way, never refused, never sent again', async () => {
  const w = await world();
  w.fakes.refunds({ next: ['pending'] });
  w.down.answer = async (go) => { await go(); throw Object.assign(new Error('t'), { name: 'TimeoutError' }); };
  assert.equal((await w.refund({ amount_cents: 1000 })).code, 'paypal_unavailable');
  w.down.get = 404;
  assert.equal((await w.refund({ amount_cents: 1000 })).data.outcome, 'pending');
  w.down.get = 0;
  assert.equal((await w.refund({ amount_cents: 1000 })).data.outcome, 'pending');
  assert.deepEqual([w.made().length, new Set(w.requests.map((x) => x.id)).size, w.record], [1, 1, []]);
});

test('one on its way stays on its way when another goes back in PayPal meanwhile; however PayPal counts, $15 is in the record at the end', async () => {
  // Whether PayPal's total has a refund in it before it has arrived is not written anywhere, so both.
  for (const counted of [true, false]) {
    for (const finish of ['webhook', 'portal']) {
      const w = await world(), say = `${counted} ${finish}`;
      const total = (r, cents) => ({ ...r, seller_payable_breakdown: { ...r.seller_payable_breakdown, total_refunded_amount: { currency_code: 'USD', value: (cents / 100).toFixed(2) } } });
      w.fakes.refunds({ next: ['pending'] });
      await w.refund({ amount_cents: 1000 });
      const [mine] = w.made();
      const c = paypalClient(paypalConfig(w.env), { fetch: w.fakes.fakeFetch, log: console, cache: new Map() });
      const { refund: there } = await c.refundCapture(w.p.capture_id, 500, 'made-there');
      assert.equal((await w.hook('PAYMENT.CAPTURE.REFUNDED', total(w.resource(there.id), counted ? 1500 : 500))).outcome, 'flagged', say);
      assert.equal(w.p.flag_resolved_at, null, 'the one made in PayPal is for an owner to look at');
      const p = () => paypalOf({ payments: [rowOf(w.row())] }, { env: 'live', notes: [...w.audit].reverse() }, 'paid').payments[0];
      assert.deepEqual([p().on_its_way_cents, p().can_refund_cents], [1000, 0], say);
      assert.equal((await w.refund({ amount_cents: 1000 })).data.outcome, 'pending', say);
      assert.equal(w.requests.length, 1, 'nothing more is sent');
      w.fakes.refunds({ id: mine.id, status: 'COMPLETED' });
      if (finish === 'portal') assert.equal((await w.refund({ only_ask: true })).data.outcome, 'part', say);
      for (let n = 0; n < 2; n++) await w.hook('PAYMENT.CAPTURE.REFUNDED', total(w.resource(mine.id), 1000));
      assert.deepEqual([p().on_its_way_cents, p().can_refund_cents, w.p.refunded_cents, w.record.reduce((a, b) => a + b)], [0, 2500, 1500, 1500], say);
    }
  }
});

test('an event with no running total, after the portal wrote the refund down: not added a second time', async () => {
  const w = await world();
  await w.refund({ amount_cents: 1000 });
  const { seller_payable_breakdown: _, ...bare } = w.resource(w.made()[0].id);
  w.down.get = 404; // nor can it be read there
  assert.equal((await w.hook('PAYMENT.CAPTURE.REFUNDED', bare)).outcome, 'no_change');
  assert.deepEqual([w.record, w.p.refunded_cents], [[1000], 1000]);
});

test('a refund made in PayPal itself: on its way is shown here, and one that fails there stops showing', async () => {
  const w = await world();
  w.fakes.refunds({ next: ['pending'] });
  const c = paypalClient(paypalConfig(w.env), { fetch: w.fakes.fakeFetch, log: console, cache: new Map() });
  const { refund } = await c.refundCapture(w.p.capture_id, 1000, 'made-there');
  assert.equal((await w.hook('PAYMENT.REFUND.PENDING', w.resource(refund.id))).outcome, 'refund_pending');
  assert.equal((await w.hook('PAYMENT.REFUND.PENDING', w.resource(refund.id))).outcome, 'no_change');
  assert.equal(refundState([...w.audit].reverse(), 0).pending.refundId, refund.id);
  w.fakes.refunds({ id: refund.id, status: 'FAILED' });
  assert.equal((await w.hook('PAYMENT.REFUND.FAILED', w.resource(refund.id))).outcome, 'refund_failed');
  assert.equal(refundState([...w.audit].reverse(), 0).pending, null);
  assert.deepEqual([w.record, w.p.refunded_cents], [[], 0]);
});

// ---------------------------------------------------------------- what is refused here, and PayPal's errors

test('refused before PayPal is asked: a moved amount, more than is left, not an amount, another payment, no audit row, PayPal off', async () => {
  const w = await world();
  assert.deepEqual([(await w.refund({ refunded_cents: 500 })).code, (await w.refund({ amount_cents: 4001 })).field], ['refund_changed', 'amount_cents']);
  for (const bad of [0, -100, 10.5, '1000', NaN, null]) assert.equal((await w.refund({ amount_cents: bad })).status, 400, String(bad));
  assert.equal((await w.refund({ id: randomUUID() })).status, 404);
  assert.equal((await w.refund({ id: 'nope' })).status, 400);
  w.down.audit = true;
  assert.equal((await w.refund()).status, 500);
  w.down.audit = false;
  w.env.PAYPAL_CLIENT_SECRET = '';
  assert.equal((await w.refund()).code, 'paypal_off');
  assert.deepEqual([w.requests.length, w.record, w.audit], [0, [], []]);
});

test('refused: the other environment, one marked refunded by hand, one still clearing, one PayPal took back', async () => {
  for (const [over, code] of [
    [{ p: { environment: 'sandbox' } }, 'other_environment'], [{ reg: { payment_status: 'refunded' } }, 'refund_by_hand'],
    [{ p: { status: 'pending' } }, 'not_refundable'], [{ p: { status: 'reversed' } }, 'not_refundable'], [{ p: { captured_currency: 'EUR' } }, 'not_refundable'],
  ]) {
    const w = await world();
    Object.assign(w.p, over.p);
    Object.assign(w.reg, over.reg);
    const r = await w.refund();
    assert.deepEqual([r.status, r.code, w.requests.length], [409, code, 0]);
  }
});

test('a sandbox refund goes through PayPal\'s sandbox and never touches the record', async () => {
  const w = await world({ setup: true });
  assert.equal(w.env.PAYPAL_ENV, 'sandbox');
  assert.equal((await w.refund()).data.outcome, 'refunded');
  assert.deepEqual([w.made().length, w.record], [1, []]);
});

test('PayPal\'s errors: each code that says no in plain words, with the next request id; anything unknown keeps the same one', async () => {
  for (const code of REFUND_NO) {
    const w = await world();
    w.fakes.refunds({ next: [code] });
    const r = await w.refund();
    assert.deepEqual([r.status, r.code], [409, 'refund_refused'], code);
    assert.match(r.message, /Nothing was sent back\.$/, code);
    assert.ok(!r.message.includes(code), code);
    assert.equal((await w.refund()).data.outcome, 'refunded');
    assert.notEqual(w.requests[0].id, w.requests[1].id, code);
    assert.deepEqual(w.record, [4000]);
  }
  for (const code of ['SOMETHING_NEW', 'INTERNAL_SERVER_ERROR']) {
    const w = await world();
    w.fakes.refunds({ next: [code] });
    const r = await w.refund();
    assert.deepEqual([r.status, r.code, w.record], [502, 'paypal_unavailable', []], code);
    await w.refund();
    assert.equal(w.requests[0].id, w.requests[1].id, code);
  }
  assert.equal(refusalOf({ status: 409, issue: 'PREVIOUS_REQUEST_IN_PROGRESS' }).kind, 'ask');
  assert.equal(refusalOf({ status: 429, issue: 'RATE_LIMIT_REACHED' }).kind, 'ask');
  assert.equal(refusalOf({ status: 0, issue: 'timeout' }).kind, 'ask');
});

test('already refunded in full in PayPal, and the webhook never came: the record catches up', async () => {
  const w = await world();
  const c = paypalClient(paypalConfig(w.env), { fetch: w.fakes.fakeFetch, log: console, cache: new Map() });
  await c.refundCapture(w.p.capture_id, null, 'made-there');
  const r = await w.refund();
  assert.deepEqual([r.status, r.data.outcome, w.record, w.reg.payment_status], [200, 'refunded', [4000], 'refunded']);
});

test('a key PayPal refuses: nothing is sent, it says where to look, and no key, token, id or name is in an answer or a log', async () => {
  const w = await world();
  const { PAYPAL_CLIENT_SECRET: good } = w.env;
  w.env.PAYPAL_CLIENT_SECRET = 'fake-refused-abcdefghijkl';
  w.fakes.state.paypal.tokens.clear(); // the token in hand is refused too
  const no = await w.refund();
  assert.deepEqual([no.status, no.code, w.made().length], [502, 'paypal_keys', 0]);
  w.env.PAYPAL_CLIENT_SECRET = good;
  const yes = await w.refund();
  const said = [JSON.stringify([no.data, yes.data]), w.lines.join('\n')];
  for (const s of said) for (const bad of [good, 'fake-refused', w.env.PAYPAL_CLIENT_ID, w.env.PAYPAL_WEBHOOK_ID, 'FAKE-ACCESS', w.p.capture_id, w.made()[0].id]) assert.ok(!s.includes(bad), `${bad} in ${s}`);
});

// ---------------------------------------------------------------- the notes and the shapes

test('refundLeft: what a payment that was taken has left, and nothing for any other', () => {
  const p = { capture_id: 'C1', status: 'completed', captured_cents: 4000, refunded_cents: 0 };
  assert.equal(refundLeft(p), 4000);
  assert.equal(refundLeft({ ...p, status: 'partially_refunded', refunded_cents: 1000 }), 3000);
  for (const over of [{ status: 'refunded' }, { status: 'pending' }, { status: 'declined' }, { capture_id: null }, { captured_currency: 'EUR' }]) assert.equal(refundLeft({ ...p, ...over }), 0);
  assert.equal(refundLeft(null), 0);
});

test('what a screen is told: owners with PayPal on what can go back; staff, or PayPal off, not even the names of it', () => {
  const p = { id: 'p1', environment: 'live', status: 'completed', capture_id: 'C1', captured_cents: 4000, refunded_cents: 0, paid_this: true };
  const one = (view, status = 'paid', over = {}) => paypalOf({ payments: [{ ...p, ...over }] }, view, status).payments[0];
  assert.ok(!('can_refund_cents' in one(null)) && !('on_its_way_cents' in one(null)));
  const view = { env: 'live', notes: [] };
  assert.equal(one(view).can_refund_cents, 4000);
  assert.equal(one(view, 'refunded').can_refund_cents, 0, 'marked refunded by hand');
  assert.equal(one({ env: 'sandbox', notes: [] }).can_refund_cents, 0, 'the other environment');
});
