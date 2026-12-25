// The pay routes (lib/pay/router.js, lib/pay/routes.js) with a stand-in PayPal and an in-memory store. No network, no
// database. The stand-in PayPal answers like PayPal's REST API does, payer details included, and is reached through
// the real client in lib/paypal.js, so the request ids, the headers and what is kept are tested too. The store
// follows the rules of supabase/migrations/0007_paypal.sql (which were checked against Postgres separately).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handlePay, routeName } from '../lib/pay/router.js';
import { PAY_ROUTES, PAY_OFF, signupOf, orderDescription } from '../lib/pay/routes.js';
import { paypalClient, requestIdFor } from '../lib/paypal.js';
import { isTestAddress } from '../lib/email.js';

const SITE = 'https://suncirc-git-step-7.vercel.app';
const LIVE = { PAYPAL_CLIENT_ID: 'client-id-live', PAYPAL_CLIENT_SECRET: 'client-secret-live-XYZ', PAYPAL_ENV: 'live', PAYPAL_WEBHOOK_ID: '8PT597110X687430LKGECATA' };
const SANDBOX = { ...LIVE, PAYPAL_CLIENT_ID: 'client-id-sb', PAYPAL_CLIENT_SECRET: 'client-secret-sb-XYZ', PAYPAL_ENV: 'sandbox' };
const ACCESS_TOKEN = 'A21AAFAKEACCESSTOKEN0123456789';
// What PayPal says about the payer. None of it may be stored or logged.
const PAYER = {
  name: { given_name: 'Jamie', surname: 'Paywell' },
  email_address: 'jamie.paywell@personal-mail.net',
  payer_id: 'QYR5Z8XDVJNXQ',
  address: { address_line_1: '12 Hidden Lane', admin_area_2: 'Secretville', postal_code: '32250', country_code: 'US' },
  phone: { phone_number: { national_number: '9045550123' } },
};
const PAYER_BITS = ['Jamie', 'Paywell', 'jamie.paywell', 'QYR5Z8XDVJNXQ', 'Hidden Lane', 'Secretville', '9045550123'];

// ---------------------------------------------------------------- the stand-in PayPal

function fakePayPal() {
  const pp = {
    orders: new Map(), requestIds: new Map(), calls: [], creates: [], verifyBodies: [], n: 0,
    captureAmount: null, captureStatus: 'COMPLETED', captureIssue: null, verifyStatus: 'SUCCESS', blackout: false,
    afterCapture: null, tokenCalls: 0,
  };
  const id = (p) => `${p}${String(++pp.n).padStart(6, '0')}TN364715T`.slice(0, 17);
  const money = (c) => ({ currency_code: 'USD', value: `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, '0')}` });
  const reply = (status, body) => new Response(body == null ? '' : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const error = (status, name, issue) => reply(status, { name, details: issue ? [{ issue, description: 'stand-in' }] : [], debug_id: 'f00' });
  const orderBody = (o) => ({
    id: o.id,
    status: o.status,
    intent: 'CAPTURE',
    payer: PAYER,
    payment_source: { paypal: { email_address: PAYER.email_address, account_id: PAYER.payer_id, name: PAYER.name, address: PAYER.address } },
    purchase_units: [{
      reference_id: 'default', custom_id: o.customId, description: o.description, amount: money(o.amountCents),
      shipping: { name: { full_name: 'Jamie Paywell' }, address: PAYER.address },
      payments: o.captures.length ? { captures: o.captures.map(captureBody) } : undefined,
    }],
    links: [
      { rel: 'self', href: `https://api-m.paypal.com/v2/checkout/orders/${o.id}`, method: 'GET' },
      ...(o.status === 'PAYER_ACTION_REQUIRED' || o.status === 'CREATED'
        ? [{ rel: 'payer-action', href: `https://www.sandbox.paypal.com/checkoutnow?token=${o.id}`, method: 'GET' }] : []),
    ],
  });
  const captureBody = (c) => ({
    id: c.id, status: c.status, amount: money(c.amountCents), final_capture: true, custom_id: c.customId,
    seller_receivable_breakdown: { gross_amount: money(c.amountCents), paypal_fee: money(c.feeCents), net_amount: money(c.amountCents - c.feeCents) },
    create_time: c.createTime, update_time: c.createTime,
    supplementary_data: { related_ids: { order_id: c.orderId } },
    links: [{ rel: 'up', href: `https://api-m.paypal.com/v2/checkout/orders/${c.orderId}`, method: 'GET' }],
  });
  pp.capturesOf = (orderId) => pp.orders.get(orderId)?.captures || [];
  pp.allCaptures = () => [...pp.orders.values()].flatMap((o) => o.captures);
  pp.approve = (orderId) => { pp.orders.get(orderId).status = 'APPROVED'; };
  // PayPal captures an order without our asking (what a capture that landed anyway looks like).
  pp.captureNow = (orderId, over = {}) => {
    const o = pp.orders.get(orderId);
    const c = { id: id('CAP'), status: pp.captureStatus, amountCents: pp.captureAmount ?? o.amountCents, feeCents: 117, createTime: '2026-12-10T18:04:05Z', orderId, customId: o.customId, ...over };
    o.captures.push(c);
    o.status = 'COMPLETED';
    return c;
  };
  pp.captureEvent = (c, type = 'PAYMENT.CAPTURE.COMPLETED') => ({
    id: `WH-${randomUUID()}`, event_version: '1.0', create_time: '2026-12-10T18:04:09Z', resource_type: 'capture',
    event_type: type, summary: 'Payment completed', resource: captureBody(c),
  });

  pp.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || 'GET';
    const h = init.headers || {};
    pp.calls.push({ method, path: u.pathname, requestId: h['paypal-request-id'] || null, prefer: h.prefer || null, auth: h.authorization || null });
    if (pp.blackout) throw new TypeError('fetch failed');
    if (u.pathname === '/v1/oauth2/token') {
      pp.tokenCalls++;
      return reply(200, { scope: 'https://uri.paypal.com/services/payments', access_token: ACCESS_TOKEN, token_type: 'Bearer', app_id: 'APP-80W', expires_in: 32400, nonce: 'n' });
    }
    if (h.authorization !== `Bearer ${ACCESS_TOKEN}`) return error(401, 'AUTHENTICATION_FAILURE');
    if (u.pathname === '/v1/notifications/verify-webhook-signature') {
      pp.verifyBodies.push(init.body);
      if (typeof pp.verifyStatus === 'number') return error(pp.verifyStatus, 'INTERNAL_SERVER_ERROR');
      const b = JSON.parse(init.body);
      return reply(200, { verification_status: b.transmission_sig === 'good-signature' ? pp.verifyStatus : 'FAILURE' });
    }
    const rid = h['paypal-request-id'];
    let m;
    if (method === 'POST' && u.pathname === '/v2/checkout/orders') {
      if (rid && pp.requestIds.has(rid)) return reply(200, orderBody(pp.orders.get(pp.requestIds.get(rid))));
      const b = JSON.parse(init.body);
      pp.creates.push(b);
      const pu = b.purchase_units[0];
      const o = { id: id('ORD'), status: 'PAYER_ACTION_REQUIRED', amountCents: Math.round(Number(pu.amount.value) * 100), customId: pu.custom_id, description: pu.description, captures: [] };
      pp.orders.set(o.id, o);
      if (rid) pp.requestIds.set(rid, o.id);
      return reply(200, { id: o.id, status: o.status, payment_source: { paypal: {} }, links: orderBody(o).links });
    }
    if ((m = /^\/v2\/checkout\/orders\/([A-Z0-9]+)$/.exec(u.pathname)) && method === 'GET') {
      const o = pp.orders.get(m[1]);
      return o ? reply(200, orderBody(o)) : error(404, 'RESOURCE_NOT_FOUND', 'INVALID_RESOURCE_ID');
    }
    if ((m = /^\/v2\/checkout\/orders\/([A-Z0-9]+)\/capture$/.exec(u.pathname)) && method === 'POST') {
      const o = pp.orders.get(m[1]);
      if (!o) return error(404, 'RESOURCE_NOT_FOUND', 'INVALID_RESOURCE_ID');
      if (rid && pp.requestIds.get(rid) === `capture:${o.id}`) return reply(200, orderBody(o));
      if (o.status === 'COMPLETED') return error(422, 'UNPROCESSABLE_ENTITY', 'ORDER_ALREADY_CAPTURED');
      if (o.status !== 'APPROVED') return error(422, 'UNPROCESSABLE_ENTITY', 'ORDER_NOT_APPROVED');
      if (pp.captureIssue) return error(422, 'UNPROCESSABLE_ENTITY', pp.captureIssue);
      pp.captureNow(o.id);
      if (rid) pp.requestIds.set(rid, `capture:${o.id}`);
      if (pp.afterCapture) { const f = pp.afterCapture; pp.afterCapture = null; f(); }
      if (pp.blackout) throw new TypeError('fetch failed');
      return reply(201, orderBody(o));
    }
    if ((m = /^\/v2\/payments\/captures\/([A-Z0-9]+)$/.exec(u.pathname)) && method === 'GET') {
      const c = pp.allCaptures().find((x) => x.id === m[1]);
      return c ? reply(200, captureBody(c)) : error(404, 'RESOURCE_NOT_FOUND', 'INVALID_RESOURCE_ID');
    }
    return error(404, 'NOT_FOUND');
  };
  return pp;
}

// ---------------------------------------------------------------- the store, following 0007

function dbError(code) {
  return Object.assign(new Error(code), { code: 'P0001', message: code });
}

function fakeStore(today = '2026-12-10') {
  const s = { events: new Map(), regs: new Map(), payments: [], audit: [], hooks: new Map(), calls: [] };
  const ev = { id: randomUUID(), slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00' };
  const past = { id: randomUUID(), slug: 'nov21', name: 'November Circuit', event_date: '2026-11-21', checkin_time: '15:30:00', start_time: '16:00:00' };
  s.events.set(ev.id, ev);
  s.events.set(past.id, past);
  s.event = ev;
  s.pastEvent = past;
  const copy = (v) => JSON.parse(JSON.stringify(v ?? null));
  const log = (name, args) => s.calls.push([name, copy(args)]);
  const info = (r) => {
    const e = s.events.get(r.event_id);
    return {
      event: { name: e.name, event_date: e.event_date, checkin_time: e.checkin_time, start_time: e.start_time },
      adults: r.adults, youth: r.youth, total_cents: r.total_cents, status: r.payment_status,
      paid_online: r.payment_status === 'paid' && r.payment_method === 'paypal' && Boolean(r.payment_ref),
      pending: s.payments.some((p) => p.registration_id === r.id && p.status === 'pending'),
      event_over: e.event_date < today,
    };
  };
  const audit = (action, p, details = {}) => s.audit.push({ staff_id: null, action, target_id: p.id, details: { order_id: p.order_id, ...details } });
  const byOrder = (id) => s.payments.find((p) => p.order_id === id);

  s.addSignup = ({ email = 'ana@sunsetfamily.org', total = 3000, status = total ? 'unpaid' : 'free', method = null, event = ev } = {}) => {
    const r = {
      id: randomUUID(), event_id: event.id, pass_code: `SC-${String(s.regs.size).padStart(4, '0')}-6789-AFHK`,
      pay_token: randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''), contact_email: email,
      adults: 1, youth: 1, total_cents: total, payment_status: status, payment_method: method, paid_at: null, paid_by: null,
      payment_note: null, payment_ref: null,
    };
    s.regs.set(r.id, r);
    return r;
  };
  s.markPaid = (r, method = 'cash') => Object.assign(r, { payment_status: 'paid', payment_method: method, paid_at: new Date().toISOString(), paid_by: 'staff', payment_ref: null });
  s.remove = (r) => { s.regs.delete(r.id); for (const p of s.payments) if (p.registration_id === r.id) p.registration_id = null; };

  s.info = async (token) => {
    log('info', { token });
    const r = [...s.regs.values()].find((x) => x.pay_token === token);
    return r ? info(r) : null;
  };
  s.start = async (token, env) => {
    log('start', { token, env });
    const r = [...s.regs.values()].find((x) => x.pay_token === token);
    if (!r) throw dbError('pay_not_found');
    const i = info(r);
    const reason = r.payment_status !== 'unpaid' ? 'not_unpaid' : r.total_cents <= 0 ? 'nothing_owed' : i.event_over ? 'event_over' : i.pending ? 'pending' : null;
    const mine = s.payments.filter((p) => p.registration_id === r.id && p.environment === env);
    const open = mine.filter((p) => p.status === 'created' || p.status === 'approved').sort((a, b) => b.attempt - a.attempt)[0];
    const e = s.events.get(r.event_id);
    return {
      registration_id: r.id, payable: reason === null, reason, info: i, amount_cents: r.total_cents, pass_code: r.pass_code,
      event_name: e.name, event_date: e.event_date,
      open: open ? { order_id: open.order_id, status: open.status, amount_cents: open.amount_cents, attempt: open.attempt } : null,
      next_attempt: Math.max(0, ...mine.map((p) => p.attempt)) + 1,
    };
  };
  s.orderCreated = async (a) => {
    log('orderCreated', a);
    const r = s.regs.get(a.registrationId);
    if (!r) throw dbError('registration_not_found');
    let payable = r.payment_status === 'unpaid' && r.total_cents === a.amountCents && a.currency === 'USD';
    let p = byOrder(a.orderId);
    if (!p) {
      p = { id: randomUUID(), registration_id: r.id, event_id: r.event_id, pass_code: r.pass_code, environment: a.env, attempt: a.attempt,
        order_id: a.orderId, status: !payable ? 'voided' : String(a.status).toUpperCase() === 'APPROVED' ? 'approved' : 'created',
        amount_cents: a.amountCents, currency: a.currency, capture_id: null, captured_cents: null, refunded_cents: 0,
        flag_reason: null, flagged_at: null, flag_resolved_at: null, captured_at: null };
      s.payments.push(p);
      audit('payment_started', p, { offered: payable });
    } else {
      payable = payable && (p.status === 'created' || p.status === 'approved');
    }
    return { payment_id: p.id, payable, status: p.status, info: info(r) };
  };
  // Step 50: which event's sunset a receipt is drawn with.
  s.sunsetOf = async ({ token, orderId }) => {
    log('sunsetOf', { by: token ? 'token' : 'order' });
    if (s.noSunset) throw dbError('gone');
    const r = token ? [...s.regs.values()].find((x) => x.pay_token === token) : s.regs.get(byOrder(orderId)?.registration_id);
    return r ? { slug: 'dec19', sunset_time: '17:28:00' } : null;
  };
  s.orderStatus = async (orderId, status) => {
    log('orderStatus', { orderId, status });
    const p = byOrder(orderId);
    if (!p) throw dbError('order_not_found');
    if (!['created', 'approved'].includes(p.status) || p.status === status) return { changed: false, status: p.status };
    p.status = status;
    if (status !== 'approved') audit(`payment_${status}`, p);
    return { changed: true, status };
  };
  s.captureBegin = async (orderId, env) => {
    log('captureBegin', { orderId, env });
    const p = byOrder(orderId);
    if (!p) throw dbError('order_not_found');
    const r = p.registration_id ? s.regs.get(p.registration_id) : null;
    const reason = p.environment !== env ? 'wrong_environment'
      : ['completed', 'refunded', 'partially_refunded', 'reversed'].includes(p.status) ? 'already_captured'
        : p.status === 'pending' ? 'pending'
          : ['voided', 'declined'].includes(p.status) ? 'not_open'
            : !r ? 'signup_removed'
              : r.payment_status !== 'unpaid' ? 'not_unpaid' : null;
    return { go: reason === null, reason, payment_id: p.id, registration_id: p.registration_id, status: p.status, attempt: p.attempt, amount_cents: p.amount_cents, info: r ? info(r) : null };
  };
  s.captureRecord = async (a) => {
    log('captureRecord', a);
    const p = byOrder(a.orderId);
    if (!p) throw dbError('order_not_found');
    const r = p.registration_id ? s.regs.get(p.registration_id) : null;
    const st = String(a.status || '').toUpperCase();
    if (p.capture_id && p.capture_id !== a.captureId) return { changed: false, outcome: 'other_capture', payment_id: p.id, info: r ? info(r) : null };
    if (p.capture_id === a.captureId && !(p.status === 'pending' && ['COMPLETED', 'DECLINED', 'FAILED'].includes(st))) {
      const outcome = p.flag_reason === 'sandbox_real_signup' ? 'test'
        : ['amount_mismatch', 'already_paid', 'signup_removed'].includes(p.flag_reason) ? 'flagged'
          : p.status === 'pending' ? 'pending' : p.status === 'declined' ? 'declined' : 'paid';
      return { changed: false, outcome, flag: p.flag_reason, payment_id: p.id, info: r ? info(r) : null };
    }
    let outcome;
    let flag = null;
    if (st === 'COMPLETED') {
      Object.assign(p, { capture_id: a.captureId, status: 'completed', captured_cents: a.amountCents, captured_currency: a.currency, fee_cents: a.feeCents, captured_at: a.capturedAt });
      flag = !r ? 'signup_removed'
        : a.env === 'sandbox' && !isTestAddress(r.contact_email) ? 'sandbox_real_signup'
          : a.currency !== 'USD' || a.amountCents !== r.total_cents || a.amountCents !== p.amount_cents ? 'amount_mismatch'
            : r.payment_status === 'paid' && r.payment_ref === a.captureId ? null
              : r.payment_status !== 'unpaid' ? 'already_paid' : null;
      if (!flag) {
        Object.assign(r, { payment_status: 'paid', payment_method: 'paypal', paid_at: a.capturedAt, paid_by: null, payment_note: null, payment_ref: a.captureId });
        outcome = 'paid';
        audit('payment_captured', p, { capture_id: a.captureId, amount_cents: a.amountCents });
      } else {
        Object.assign(p, { flag_reason: flag, flagged_at: 'now', flag_resolved_at: null });
        outcome = flag === 'sandbox_real_signup' ? 'test' : 'flagged';
        audit('payment_flagged', p, { capture_id: a.captureId, reason: flag });
      }
    } else if (st === 'PENDING') {
      Object.assign(p, { capture_id: a.captureId, status: 'pending' });
      outcome = 'pending';
    } else if (st === 'DECLINED' || st === 'FAILED') {
      Object.assign(p, { capture_id: a.captureId, status: 'declined' });
      outcome = 'declined';
    } else {
      throw dbError('invalid_pay_call');
    }
    return { changed: true, outcome, flag, payment_id: p.id, info: r ? info(r) : null };
  };
  s.refundRecord = async (a) => {
    log('refundRecord', a);
    const p = s.payments.find((x) => x.capture_id === a.captureId && x.environment === a.env);
    if (!p) return { changed: false, outcome: 'not_ours' };
    const r = p.registration_id ? s.regs.get(p.registration_id) : null;
    const total = a.totalRefundedCents ?? p.refunded_cents + (a.refundCents || 0);
    if (total <= p.refunded_cents) return { changed: false, outcome: 'no_change', payment_id: p.id };
    const full = total >= (p.captured_cents ?? p.amount_cents);
    Object.assign(p, { refunded_cents: total, status: full ? 'refunded' : 'partially_refunded' });
    if (full) {
      if (r && r.payment_status === 'paid' && r.payment_ref === a.captureId) r.payment_status = 'refunded';
      if (p.flagged_at && !p.flag_resolved_at && !['reversed', 'dispute'].includes(p.flag_reason)) p.flag_resolved_at = 'now';
      audit('payment_refunded', p, { refunded_cents: total });
    } else {
      Object.assign(p, { flag_reason: 'partial_refund', flagged_at: 'now', flag_resolved_at: null });
      audit('payment_flagged', p, { reason: 'partial_refund', refunded_cents: total });
    }
    return { changed: true, outcome: full ? 'refunded' : 'flagged', payment_id: p.id };
  };
  // Step 50: the payment as the portal's refunds read it, and the notes about them (test/paypal-refund.test.js has their rules).
  s.paypalCapture = async (captureId) => s.payments.find((x) => x.capture_id === captureId) || null;
  s.refundNotes = async () => [];
  s.refundNote = async (action, id, details) => { log('refundNote', { action, id, details }); };
  s.flagRecord = async (a) => {
    log('flagRecord', a);
    const p = s.payments.find((x) => x.environment === a.env && ((a.captureId && x.capture_id === a.captureId) || (a.orderId && x.order_id === a.orderId)));
    if (!p) return { changed: false, outcome: 'not_ours' };
    if (p.flag_reason === a.reason && !p.flag_resolved_at) return { changed: false, outcome: 'no_change', payment_id: p.id };
    Object.assign(p, { flag_reason: a.reason, flagged_at: 'now', flag_resolved_at: null });
    if (a.reason === 'reversed' && ['completed', 'partially_refunded'].includes(p.status)) p.status = 'reversed';
    audit(a.reason === 'reversed' ? 'payment_reversed' : 'payment_flagged', p, { reason: a.reason });
    return { changed: true, outcome: 'flagged', payment_id: p.id };
  };
  s.webhookSeen = async (eventId) => { log('webhookSeen', { eventId }); return s.hooks.has(eventId); };
  s.webhookRecord = async (a) => {
    log('webhookRecord', a);
    if (s.hooks.has(a.eventId)) return false;
    s.hooks.set(a.eventId, a);
    return true;
  };
  s.tokens = async () => ({});
  return s;
}

// ---------------------------------------------------------------- the world

function world({ env = LIVE, today } = {}) {
  const pp = fakePayPal();
  const store = fakeStore(today);
  const lines = [];
  const log = { info: (...a) => lines.push(a.join(' ')), warn: (...a) => lines.push(a.join(' ')), error: (...a) => lines.push(a.join(' ')) };
  const limited = { on: false };
  const deps = {
    store,
    paypal: (config) => paypalClient(config, { fetch: pp.fetch, log, cache: new Map() }),
    limit: async () => (limited.on ? { ok: false, retryAfter: 60 } : { ok: true }),
    env,
    now: Date.now,
    log,
  };
  async function call(route, body = {}, o = {}) {
    const headers = { 'content-type': o.type ?? 'application/json', ...(o.origin === null ? {} : { origin: o.origin ?? SITE }), ...(o.headers || {}) };
    const res = await handlePay(new Request(`${SITE}/api/pay?route=${route}`, {
      method: o.method || 'POST', headers, body: (o.method || 'POST') === 'POST' ? (o.raw ?? JSON.stringify(body)) : undefined,
    }), deps);
    const data = await res.json().catch(() => null);
    return { status: res.status, data, code: data?.error?.code ?? null, headers: res.headers };
  }
  async function hook(event, o = {}) {
    const raw = o.raw ?? JSON.stringify(event);
    const headers = {
      'content-type': 'application/json',
      'paypal-auth-algo': 'SHA256withRSA',
      'paypal-cert-url': 'https://api.paypal.com/v1/notifications/certs/CERT-360caa42-fca2a594-1d93a270',
      'paypal-transmission-id': randomUUID(),
      'paypal-transmission-sig': o.sig ?? 'good-signature',
      'paypal-transmission-time': '2026-12-10T18:04:10Z',
      ...(o.headers || {}),
    };
    for (const k of o.drop || []) delete headers[k];
    const res = await handlePay(new Request(`${SITE}/api/pay?route=webhook`, { method: 'POST', headers, body: raw }), deps);
    const data = await res.json().catch(() => null);
    return { status: res.status, data, code: data?.error?.code ?? null };
  }
  // Start paying, and approve the order at PayPal as the person would.
  async function startAndApprove(r) {
    const s = await call('start', { token: r.pay_token });
    assert.equal(s.status, 200, JSON.stringify(s.data));
    const orderId = new URL(s.data.approve_url).searchParams.get('token');
    pp.approve(orderId);
    return orderId;
  }
  const event = (type, resource) => ({ id: `WH-${randomUUID()}`, event_version: '1.0', create_time: '2026-12-10T18:05:00Z', event_type: type, resource });
  return { pp, store, lines, call, hook, startAndApprove, event, limited, deps };
}

const captureCalls = (pp) => pp.calls.filter((c) => c.method === 'POST' && /\/capture$/.test(c.path));
const createCalls = (pp) => pp.calls.filter((c) => c.method === 'POST' && c.path === '/v2/checkout/orders');

// ---------------------------------------------------------------- routes and refusals

test('the route table: info, start and capture from the pay page, the webhook from PayPal, and Bitcoin’s three', () => {
  assert.deepEqual(Object.keys(PAY_ROUTES).sort(), ['POST bitcoin/start', 'POST bitcoin/status', 'POST bitcoin/webhook', 'POST capture', 'POST info', 'POST start', 'POST webhook']);
  assert.deepEqual(Object.entries(PAY_ROUTES).filter(([, r]) => r.kind === 'page').map(([k, r]) => [k, r.limit]),
    [['POST info', 'pay_info'], ['POST start', 'pay_start'], ['POST capture', 'pay_capture'], ['POST bitcoin/start', 'pay_start'], ['POST bitcoin/status', 'pay_status']]);
  assert.equal(routeName(new URL(`${SITE}/api/pay?route=capture`)), 'capture');
  assert.equal(routeName(new URL(`${SITE}/api/pay/Start/`)), 'start');
  assert.equal(routeName(new URL(`${SITE}/api/payments`)), '');
});

test('PayPal off: nothing about paying online works or calls PayPal, and the page says to pay at check-in', async () => {
  for (const env of [{}, { ...LIVE, PAYPAL_CLIENT_SECRET: '' }, { ...LIVE, PAYPAL_ENV: 'production' }, { ...LIVE, PAYPAL_CLIENT_ID: ' ' }]) {
    const w = world({ env });
    const r = w.store.addSignup();
    const i = await w.call('info', { token: r.pay_token });
    assert.equal(i.status, 200);
    assert.equal(i.data.online, false);
    for (const route of ['start', 'capture']) {
      const a = await w.call(route, { token: r.pay_token, order_id: 'ORD000001TN36471' });
      assert.equal(a.status, 503, route);
      assert.equal(a.code, 'paypal_off');
      assert.equal(a.data.error.message, PAY_OFF);
    }
    const h = await w.hook(w.event('PAYMENT.CAPTURE.COMPLETED', {}));
    assert.equal(h.status, 503);
    assert.equal(w.pp.calls.length, 0);
    assert.equal(r.payment_status, 'unpaid');
  }
});

test('refusals: another site, not JSON, the wrong method, an unknown route, a bad or unknown token, the rate limit', async () => {
  const w = world();
  const r = w.store.addSignup();
  let a = await w.call('start', { token: r.pay_token }, { origin: 'https://evil.example' });
  assert.equal(a.status, 403);
  assert.equal(a.code, 'cross_origin');
  a = await w.call('start', { token: r.pay_token }, { origin: null });
  assert.equal(a.status, 403);
  a = await w.call('start', { token: r.pay_token }, { origin: null, headers: { 'sec-fetch-site': 'same-origin' } });
  assert.equal(a.status, 200, 'Sec-Fetch-Site same-origin stands in for a missing Origin');
  a = await w.call('info', { token: r.pay_token }, { type: 'text/plain' });
  assert.equal(a.status, 415);
  a = await w.call('info', null, { method: 'GET' });
  assert.equal(a.status, 405);
  assert.equal(a.headers.get('allow'), 'POST');
  a = await w.call('refund', {});
  assert.equal(a.status, 404);
  a = await w.call('info', { token: 'not-a-token' });
  assert.equal(a.status, 400);
  assert.equal(a.code, 'invalid_token');
  a = await w.call('info', { token: 'f'.repeat(64) });
  assert.equal(a.status, 404);
  a = await w.call('start', { token: 'f'.repeat(64) });
  assert.equal(a.status, 404);
  a = await w.call('info', null, { raw: '[1,2]' });
  assert.equal(a.status, 400);
  a = await w.call('capture', { order_id: 'NOTOURS12345' });
  assert.equal(a.status, 404, 'an order that is not ours is never captured');
  assert.equal(captureCalls(w.pp).length, 0);
  w.limited.on = true;
  a = await w.call('info', { token: r.pay_token });
  assert.equal(a.status, 429);
  const h = await w.hook(w.event('BILLING.PLAN.CREATED', {}));
  assert.equal(h.status, 200, 'the webhook is not rate limited');
  for (const res of [a]) assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('info shows the event, the numbers, the total and the status, never a name, an address or the pass code', async () => {
  const w = world();
  const r = w.store.addSignup({ email: 'someone@sunsetfamily.org' });
  const a = await w.call('info', { token: r.pay_token });
  assert.equal(a.status, 200);
  assert.deepEqual(a.data, {
    ok: true, online: true, sandbox: false, bitcoin: false, invoice: null,
    signup: { event: { name: 'December Circuit', date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00' }, adults: 1, youth: 1, total_cents: 3000, status: 'unpaid', paid_online: false, pending: false, event_over: false },
  });
  assert.ok(!JSON.stringify(a.data).includes('sunsetfamily'));
  assert.ok(!JSON.stringify(a.data).includes(r.pass_code));
  assert.equal(signupOf(null), null);
});

// ---------------------------------------------------------------- start

test('start: the amount is the sign-up\'s own total in USD, whatever the browser sends, with a PayPal-Request-Id', async () => {
  const w = world();
  const r = w.store.addSignup({ total: 3000 });
  const a = await w.call('start', { token: r.pay_token, amount: 1, total_cents: 1, currency: 'EUR', value: '0.01' });
  assert.equal(a.status, 200);
  assert.match(a.data.approve_url, /^https:\/\/www\.sandbox\.paypal\.com\/checkoutnow\?token=ORD/);
  assert.equal(w.pp.creates.length, 1);
  const body = w.pp.creates[0];
  assert.deepEqual(body.purchase_units[0].amount, { currency_code: 'USD', value: '30.00' });
  assert.equal(body.intent, 'CAPTURE');
  assert.equal(body.purchase_units[0].custom_id, r.id);
  assert.ok(body.purchase_units[0].description.length <= 127);
  assert.ok(body.purchase_units[0].description.includes(r.pass_code));
  const ctx = body.payment_source.paypal.experience_context;
  assert.equal(ctx.return_url, `${SITE}/pay?paypal=return`);
  assert.equal(ctx.cancel_url, `${SITE}/pay?paypal=cancel`);
  assert.equal(ctx.shipping_preference, 'NO_SHIPPING');
  assert.equal(ctx.user_action, 'PAY_NOW');
  assert.equal(ctx.landing_page, 'GUEST_CHECKOUT', 'paying by card is offered first, for people without an account (step 50)');
  assert.equal(createCalls(w.pp)[0].requestId, requestIdFor('order', 'live', r.id, 1));
  assert.ok(createCalls(w.pp)[0].requestId.length <= 108);
  assert.equal(w.store.audit.filter((x) => x.action === 'payment_started').length, 1);
  assert.equal(w.store.audit[0].staff_id, null, 'rows PayPal causes have no staff member');
});

// Step 52: read as someone trying to cheat it.
test('another person’s order: it pays the sign-up it was made for and no other, and says nobody’s name, address or pass code', async () => {
  const w = world();
  const theirs = w.store.addSignup({ total: 3000 });
  const mine = w.store.addSignup({ total: 6000 });
  const order = await w.startAndApprove(theirs);
  const c = await w.call('capture', { order_id: order, token: mine.pay_token, registration_id: mine.id, amount: 6000 });
  assert.deepEqual([c.status, c.data.outcome, c.data.signup.total_cents], [200, 'paid', 3000]);
  assert.deepEqual([theirs.payment_status, mine.payment_status], ['paid', 'unpaid']);
  const said = JSON.stringify(c.data);
  for (const r of [theirs, mine]) for (const v of [r.pass_code, r.contact_email, r.pay_token, r.id]) assert.ok(v && !said.includes(v), 'nothing of either sign-up');
  assert.equal((await w.call('capture', { order_id: 'ORD999999TN36471' })).status, 404, 'a made-up order');
  assert.equal(captureCalls(w.pp).length, 1, 'and PayPal is not asked for it');
});

test('start again reuses the open order: one order at PayPal, the same link', async () => {
  const w = world();
  const r = w.store.addSignup();
  const a = await w.call('start', { token: r.pay_token });
  const b = await w.call('start', { token: r.pay_token });
  assert.equal(b.status, 200);
  assert.equal(b.data.approve_url, a.data.approve_url);
  assert.equal(createCalls(w.pp).length, 1);
  assert.equal(w.store.payments.length, 1);
  // An order PayPal no longer has (it expired) is voided and a new one made, with a new request id.
  w.pp.orders.delete(w.store.payments[0].order_id);
  const c = await w.call('start', { token: r.pay_token });
  assert.equal(c.status, 200);
  assert.notEqual(c.data.approve_url, a.data.approve_url);
  assert.equal(w.store.payments[0].status, 'voided');
  assert.equal(createCalls(w.pp)[1].requestId, requestIdFor('order', 'live', r.id, 2));
});

test('start never sends a sign-up that is paid, comp, free, refunded or over to PayPal', async () => {
  const w = world();
  const cases = [
    [w.store.markPaid(w.store.addSignup()), 'not_unpaid'],
    [w.store.addSignup({ status: 'comp' }), 'not_unpaid'],
    [w.store.addSignup({ total: 0 }), 'not_unpaid'],
    [w.store.addSignup({ status: 'refunded', method: 'cash' }), 'not_unpaid'],
    [w.store.addSignup({ event: w.store.pastEvent }), 'event_over'],
  ];
  for (const [r, reason] of cases) {
    const a = await w.call('start', { token: r.pay_token });
    assert.equal(a.status, 409);
    assert.equal(a.code, 'not_payable');
    assert.equal(a.data.reason, reason);
    assert.equal(a.data.signup.status, r.payment_status);
  }
  assert.equal(w.pp.calls.length, 0, 'PayPal was never asked');
});

// ---------------------------------------------------------------- capture

test('return capture marks paid: paypal, at the capture time, by nobody, the capture id kept, a request id on the capture', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.status, 200);
  assert.equal(a.data.outcome, 'paid');
  assert.equal(a.data.signup.status, 'paid');
  assert.equal(a.data.signup.paid_online, true);
  const cap = w.pp.capturesOf(orderId)[0];
  assert.equal(r.payment_status, 'paid');
  assert.equal(r.payment_method, 'paypal');
  assert.equal(r.paid_by, null);
  assert.equal(r.paid_at, '2026-12-10T18:04:05.000Z');
  assert.equal(r.payment_ref, cap.id);
  const p = w.store.payments[0];
  assert.equal(p.capture_id, cap.id);
  assert.equal(p.fee_cents, 117);
  assert.equal(p.captured_cents, 3000);
  const cc = captureCalls(w.pp);
  assert.equal(cc.length, 1);
  assert.equal(cc[0].requestId, requestIdFor('capture', 'live', orderId));
  assert.equal(cc[0].prefer, 'return=representation');
  assert.deepEqual(w.store.audit.map((x) => x.action), ['payment_started', 'payment_captured']);
});

test('a paid sign-up’s answer says which event’s sunset its receipt has (step 50); no other does, and paying never waits for it', async () => {
  const w = world();
  const r = w.store.addSignup();
  const face = (a) => [a.data.signup.event.slug, a.data.signup.event.sunset_time];
  assert.deepEqual(face(await w.call('info', { token: r.pay_token })), [undefined, undefined]);
  await w.call('start', { token: r.pay_token });
  const orderId = w.store.payments[0].order_id;
  w.pp.approve(orderId);
  const paid = await w.call('capture', { order_id: orderId });
  assert.deepEqual([paid.data.outcome, ...face(paid)], ['paid', 'dec19', '17:28:00']);
  assert.deepEqual(face(await w.call('info', { token: r.pay_token })), ['dec19', '17:28:00']);
  assert.deepEqual(w.store.calls.filter((c) => (c.name || c[0]) === 'sunsetOf').length, 2);
  // Approved, the tab closed and the link opened again: pressing Pay captures it, and the receipt is the same one.
  const v = world(), q = v.store.addSignup();
  await v.call('start', { token: q.pay_token });
  v.pp.approve(v.store.payments[0].order_id);
  const later = await v.call('start', { token: q.pay_token });
  assert.deepEqual([later.data.outcome, ...face(later)], ['paid', 'dec19', '17:28:00']);
  w.store.noSunset = true;
  const without = await w.call('info', { token: r.pay_token });
  assert.deepEqual([without.status, without.data.signup.status, ...face(without)], [200, 'paid', undefined, undefined]);
});

test('return twice, or pay twice: charged and recorded once', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  const a = await w.call('capture', { order_id: orderId });
  const b = await w.call('capture', { order_id: orderId });
  assert.equal(a.data.outcome, 'paid');
  assert.equal(b.data.outcome, 'already');
  assert.equal(b.data.signup.status, 'paid');
  const c = await w.call('start', { token: r.pay_token });
  assert.equal(c.status, 409, 'a paid sign-up cannot start paying again');
  assert.equal(w.pp.allCaptures().length, 1);
  assert.equal(captureCalls(w.pp).length, 1, 'the second return never reached PayPal');
  assert.equal(w.store.audit.filter((x) => x.action === 'payment_captured').length, 1);
});

test('the return capture, then the webhook: the second changes nothing', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  await w.call('capture', { order_id: orderId });
  const cap = w.pp.capturesOf(orderId)[0];
  const h = await w.hook(w.pp.captureEvent(cap));
  assert.equal(h.status, 200);
  assert.equal(h.data.outcome, 'no_change');
  const approved = await w.hook(w.event('CHECKOUT.ORDER.APPROVED', { id: orderId, status: 'APPROVED', payer: PAYER }));
  assert.equal(approved.data.outcome, 'no_change');
  assert.equal(captureCalls(w.pp).length, 1);
  assert.equal(w.store.audit.filter((x) => x.action === 'payment_captured').length, 1);
  assert.equal(r.payment_status, 'paid');
});

test('the webhook first (the return was lost), then the return: the second changes nothing', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  // The person approved, then closed the tab: PayPal tells us the order is approved and we capture it.
  const h = await w.hook(w.event('CHECKOUT.ORDER.APPROVED', { id: orderId, status: 'APPROVED', payer: PAYER, purchase_units: [] }));
  assert.equal(h.status, 200);
  assert.equal(h.data.outcome, 'paid');
  assert.equal(r.payment_status, 'paid');
  const cap = w.pp.capturesOf(orderId)[0];
  const again = await w.hook(w.pp.captureEvent(cap));
  assert.equal(again.data.outcome, 'no_change');
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.data.outcome, 'already');
  assert.equal(w.pp.allCaptures().length, 1);
  assert.equal(captureCalls(w.pp).length, 1);
});

test('a capture whose answer was lost: the page says check again, the webhook marks it paid, check again changes nothing', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  w.pp.afterCapture = () => { w.pp.blackout = true; };
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.status, 502);
  assert.equal(a.code, 'paypal_unavailable');
  assert.equal(r.payment_status, 'unpaid');
  w.pp.blackout = false;
  const h = await w.hook(w.pp.captureEvent(w.pp.capturesOf(orderId)[0]));
  assert.equal(h.data.outcome, 'paid');
  assert.equal(r.payment_status, 'paid');
  const b = await w.call('capture', { order_id: orderId });
  assert.equal(b.data.outcome, 'already');
  assert.equal(w.pp.allCaptures().length, 1);
});

test('the answer lost but PayPal reachable: the capture is read back from the order and recorded once', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  // PayPal captured on a first attempt we never heard back from; our capture now meets ORDER_ALREADY_CAPTURED.
  w.pp.captureNow(orderId);
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.data.outcome, 'paid');
  assert.equal(r.payment_ref, w.pp.capturesOf(orderId)[0].id);
  assert.equal(w.pp.allCaptures().length, 1);
});

test('a capture of the wrong amount is recorded and flagged, and does not mark the sign-up paid', async () => {
  const w = world();
  const r = w.store.addSignup({ total: 3000 });
  const orderId = await w.startAndApprove(r);
  w.pp.captureAmount = 2500;
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.status, 200);
  assert.equal(a.data.outcome, 'flagged');
  assert.equal(a.data.flag, 'amount_mismatch');
  assert.equal(r.payment_status, 'unpaid');
  assert.equal(w.store.payments[0].flag_reason, 'amount_mismatch');
  assert.equal(w.store.payments[0].captured_cents, 2500);
  assert.ok(w.store.audit.some((x) => x.action === 'payment_flagged' && x.details.reason === 'amount_mismatch'));
});

test('paid another way meanwhile: never captured; a capture that lands anyway is flagged for a refund', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  w.store.markPaid(r, 'cash');
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.status, 200);
  assert.equal(a.data.outcome, 'not_needed');
  assert.equal(captureCalls(w.pp).length, 0, 'a paid sign-up is never sent to PayPal');
  // The race: PayPal captured it anyway, and says so.
  const cap = w.pp.captureNow(orderId);
  const h = await w.hook(w.pp.captureEvent(cap));
  assert.equal(h.data.outcome, 'flagged');
  assert.equal(w.store.payments[0].flag_reason, 'already_paid');
  assert.equal(r.payment_status, 'paid');
  assert.equal(r.payment_method, 'cash', 'still the cash payment');
  assert.equal(r.payment_ref, null);
});

test('a capture for a sign-up removed meanwhile is flagged, and the page says the team will refund it', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  w.store.remove(r);
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.status, 409);
  assert.equal(a.code, 'signup_removed');
  assert.equal(captureCalls(w.pp).length, 0);
  const h = await w.hook(w.pp.captureEvent(w.pp.captureNow(orderId)));
  assert.equal(h.data.outcome, 'flagged');
  assert.equal(w.store.payments[0].flag_reason, 'signup_removed');
});

test('sandbox never touches a real sign-up: recorded as a test, flagged, nothing changes; test addresses are marked paid', async () => {
  const w = world({ env: SANDBOX });
  const real = w.store.addSignup({ email: 'ana@gmail.com' });
  const testy = w.store.addSignup({ email: 'qa+dec19@example.com' });
  const i = await w.call('info', { token: real.pay_token });
  assert.equal(i.data.sandbox, true);
  const o1 = await w.startAndApprove(real);
  const a = await w.call('capture', { order_id: o1 });
  assert.equal(a.data.outcome, 'test');
  assert.equal(real.payment_status, 'unpaid');
  assert.equal(real.payment_method, null);
  assert.equal(w.store.payments[0].flag_reason, 'sandbox_real_signup');
  assert.equal(w.store.payments[0].environment, 'sandbox');
  const again = await w.call('capture', { order_id: o1 });
  assert.equal(again.data.outcome, 'already');
  const o2 = await w.startAndApprove(testy);
  const b = await w.call('capture', { order_id: o2 });
  assert.equal(b.data.outcome, 'paid');
  assert.equal(testy.payment_status, 'paid');
  // A sandbox order is never captured by a live deployment, nor the other way round.
  const live = world({ env: LIVE });
  live.store.payments.push({ ...w.store.payments[1], status: 'approved', capture_id: null });
  const c = await live.call('capture', { order_id: w.store.payments[1].order_id });
  assert.equal(c.data.outcome, 'expired');
  assert.equal(captureCalls(live.pp).length, 0);
});

test('declined at PayPal: nothing charged, and the next press makes a new order', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  w.pp.captureIssue = 'INSTRUMENT_DECLINED';
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.data.outcome, 'declined');
  assert.equal(r.payment_status, 'unpaid');
  assert.equal(w.store.payments[0].status, 'declined');
  w.pp.captureIssue = null;
  const b = await w.call('start', { token: r.pay_token });
  assert.equal(b.status, 200);
  assert.equal(createCalls(w.pp).length, 2);
});

test('back from PayPal without approving (cancelled): nothing charged', async () => {
  const w = world();
  const r = w.store.addSignup();
  const s = await w.call('start', { token: r.pay_token });
  const orderId = new URL(s.data.approve_url).searchParams.get('token');
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.data.outcome, 'not_approved');
  assert.equal(w.pp.allCaptures().length, 0);
  const b = await w.call('start', { token: r.pay_token });
  assert.equal(b.data.approve_url, s.data.approve_url, 'the same order is offered again');
});

test('an order already approved when start is pressed again is captured, not paid for twice', async () => {
  const w = world();
  const r = w.store.addSignup();
  await w.startAndApprove(r);
  const a = await w.call('start', { token: r.pay_token });
  assert.equal(a.status, 200);
  assert.equal(a.data.outcome, 'paid');
  assert.equal(createCalls(w.pp).length, 1);
  assert.equal(r.payment_status, 'paid');
});

test('a pending capture: the sign-up stays unpaid, says so, and is marked paid when PayPal completes it', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  w.pp.captureStatus = 'PENDING';
  const a = await w.call('capture', { order_id: orderId });
  assert.equal(a.data.outcome, 'pending');
  assert.equal(a.data.signup.pending, true);
  assert.equal(r.payment_status, 'unpaid');
  const s = await w.call('start', { token: r.pay_token });
  assert.equal(s.status, 409);
  assert.equal(s.data.reason, 'pending');
  const cap = w.pp.capturesOf(orderId)[0];
  cap.status = 'COMPLETED';
  const h = await w.hook(w.pp.captureEvent(cap));
  assert.equal(h.data.outcome, 'paid');
  assert.equal(r.payment_status, 'paid');
});

// ---------------------------------------------------------------- the webhook

test('webhook: an unverified event gets a 400 and changes nothing', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  const cap = w.pp.captureNow(orderId);
  const before = w.store.calls.length;
  let h = await w.hook(w.pp.captureEvent(cap), { sig: 'forged' });
  assert.equal(h.status, 400);
  assert.equal(h.code, 'unverified');
  h = await w.hook(w.pp.captureEvent(cap), { drop: ['paypal-transmission-sig'] });
  assert.equal(h.status, 400);
  h = await w.hook(null, { raw: 'not json' });
  assert.equal(h.status, 400);
  assert.equal(h.code, 'bad_event');
  h = await w.hook({ id: 'x y', event_type: 'PAYMENT.CAPTURE.COMPLETED' });
  assert.equal(h.status, 400);
  assert.equal(w.store.calls.length, before, 'the store was not touched');
  assert.equal(r.payment_status, 'unpaid');
  // PayPal could not be asked: 502, so PayPal sends it again later.
  w.pp.verifyStatus = 503;
  h = await w.hook(w.pp.captureEvent(cap));
  assert.equal(h.status, 502);
  assert.equal(r.payment_status, 'unpaid');
  // No webhook id on this deployment: refused, nothing changed.
  const none = world({ env: { ...LIVE, PAYPAL_WEBHOOK_ID: '' } });
  h = await none.hook(w.pp.captureEvent(cap));
  assert.equal(h.status, 503);
  assert.equal(none.pp.calls.length, 0);
});

test('webhook: verified with the body exactly as it came and our webhook id', async () => {
  const w = world();
  const raw = '{ "id":"WH-1A2B", "event_type" : "BILLING.PLAN.CREATED",\n "resource": {"x":1.50, "y":"é"} }';
  const h = await w.hook(null, { raw });
  assert.equal(h.status, 200);
  assert.equal(h.data.outcome, 'ignored');
  const body = w.pp.verifyBodies[0];
  assert.ok(body.endsWith(`"webhook_event":${raw}}`), 'the raw event is spliced in, not re-serialised');
  const parsed = JSON.parse(body);
  assert.equal(parsed.webhook_id, LIVE.PAYPAL_WEBHOOK_ID);
  assert.equal(parsed.transmission_sig, 'good-signature');
  assert.equal(parsed.auth_algo, 'SHA256withRSA');
});

test('webhook: the same event twice changes nothing the second time', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  const e = w.pp.captureEvent(w.pp.captureNow(orderId));
  const a = await w.hook(e);
  const b = await w.hook(e);
  assert.equal(a.data.outcome, 'paid');
  assert.equal(b.data.outcome, 'no_change');
  assert.equal(w.store.calls.filter(([n]) => n === 'captureRecord').length, 1, 'handled once');
  assert.equal(w.store.hooks.size, 1);
  assert.equal(w.store.hooks.get(e.id).outcome, 'paid');
});

test('webhook: a full refund makes the sign-up refunded; a partial one flags it and the status stays', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  await w.call('capture', { order_id: orderId });
  const cap = w.pp.capturesOf(orderId)[0];
  const refund = (id, cents, total) => w.event('PAYMENT.CAPTURE.REFUNDED', {
    id, status: 'COMPLETED', amount: { currency_code: 'USD', value: (cents / 100).toFixed(2) },
    seller_payable_breakdown: { total_refunded_amount: { currency_code: 'USD', value: (total / 100).toFixed(2) } },
    links: [{ rel: 'up', href: `https://api.paypal.com/v2/payments/captures/${cap.id}`, method: 'GET' }],
    payer: PAYER,
  });
  let h = await w.hook(refund('REF1', 1000, 1000));
  assert.equal(h.data.outcome, 'flagged');
  assert.equal(r.payment_status, 'paid');
  assert.equal(w.store.payments[0].flag_reason, 'partial_refund');
  assert.equal(w.store.payments[0].status, 'partially_refunded');
  h = await w.hook(refund('REF1', 1000, 1000));
  assert.equal(h.data.outcome, 'no_change', 'a refund already recorded (a new event id) changes nothing');
  h = await w.hook(refund('REF2', 2000, 3000));
  assert.equal(h.data.outcome, 'refunded');
  assert.equal(r.payment_status, 'refunded');
  assert.equal(r.payment_method, 'paypal', 'the method stays');
  assert.equal(w.store.payments[0].status, 'refunded');
  assert.ok(w.store.payments[0].flag_resolved_at, 'the money is back: the partial-refund flag is dealt with');
});

test('webhook: a full refund without the running total asks PayPal for the capture', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  await w.call('capture', { order_id: orderId });
  const cap = w.pp.capturesOf(orderId)[0];
  cap.status = 'REFUNDED';
  const h = await w.hook(w.event('PAYMENT.CAPTURE.REFUNDED', {
    id: 'REF9', status: 'COMPLETED', amount: { currency_code: 'USD', value: '30.00' },
    links: [{ rel: 'up', href: `https://api.paypal.com/v2/payments/captures/${cap.id}`, method: 'GET' }],
  }));
  assert.equal(h.data.outcome, 'refunded');
  assert.equal(r.payment_status, 'refunded');
});

test('webhook: a reversal or a dispute is flagged and the status stays; anything else is recorded and ignored', async () => {
  const w = world();
  const r = w.store.addSignup();
  const orderId = await w.startAndApprove(r);
  await w.call('capture', { order_id: orderId });
  const cap = w.pp.capturesOf(orderId)[0];
  let h = await w.hook(w.event('CUSTOMER.DISPUTE.CREATED', {
    dispute_id: 'PP-D-27803', reason: 'MERCHANDISE_OR_SERVICE_NOT_RECEIVED', status: 'OPEN',
    disputed_transactions: [{ seller_transaction_id: cap.id, buyer: { name: 'Jamie Paywell' } }],
  }));
  assert.equal(h.data.outcome, 'flagged');
  assert.equal(w.store.payments[0].flag_reason, 'dispute');
  h = await w.hook(w.event('CUSTOMER.DISPUTE.UPDATED', { disputed_transactions: [{ seller_transaction_id: cap.id }] }));
  assert.equal(h.data.outcome, 'no_change');
  h = await w.hook(w.event('PAYMENT.CAPTURE.REVERSED', {
    id: 'REV1', status: 'COMPLETED', amount: { currency_code: 'USD', value: '-30.00' },
    links: [{ rel: 'up', href: `https://api.paypal.com/v2/payments/captures/${cap.id}`, method: 'GET' }],
  }));
  assert.equal(h.data.outcome, 'flagged');
  assert.equal(w.store.payments[0].flag_reason, 'reversed');
  assert.equal(r.payment_status, 'paid');
  h = await w.hook(w.event('CUSTOMER.DISPUTE.RESOLVED', { disputed_transactions: [{ seller_transaction_id: cap.id }] }));
  assert.equal(h.data.outcome, 'ignored');
  h = await w.hook(w.event('CHECKOUT.ORDER.APPROVED', { id: 'UNKNOWN0001' }));
  assert.equal(h.data.outcome, 'not_ours');
  assert.equal(w.store.hooks.size, 5, 'every verified event is recorded');
  assert.deepEqual(w.store.audit.filter((x) => x.action === 'payment_reversed' || x.action === 'payment_flagged').map((x) => x.staff_id), [null, null]);
});

// ---------------------------------------------------------------- nothing about the payer

test('nothing about the payer is stored or logged, and no token, secret, pay token or pay link is logged', async () => {
  const w = world({ env: SANDBOX });
  const r = w.store.addSignup({ email: 'qa@example.com' });
  const orderId = await w.startAndApprove(r);
  const s = await w.call('start', { token: r.pay_token }); // captures the approved order
  assert.equal(s.data.outcome, 'paid');
  await w.call('capture', { order_id: orderId });
  const cap = w.pp.capturesOf(orderId)[0];
  await w.hook(w.pp.captureEvent(cap));
  await w.hook(w.event('CUSTOMER.DISPUTE.CREATED', { disputed_transactions: [{ seller_transaction_id: cap.id, buyer: { name: 'Jamie Paywell', email: PAYER.email_address } }] }));
  await w.hook(w.event('PAYMENT.CAPTURE.REFUNDED', { id: 'REF1', amount: { currency_code: 'USD', value: '30.00' }, seller_payable_breakdown: { total_refunded_amount: { currency_code: 'USD', value: '30.00' } }, links: [{ rel: 'up', href: `https://api.paypal.com/v2/payments/captures/${cap.id}` }], payer: PAYER }));
  w.pp.captureIssue = 'INSTRUMENT_DECLINED';
  await w.call('capture', { order_id: 'NOPE0001' });
  await w.hook(w.pp.captureEvent(cap), { sig: 'forged' });

  const stored = JSON.stringify([w.store.calls, w.store.payments, w.store.audit, [...w.store.hooks.values()], [...w.store.regs.values()]]);
  const logged = w.lines.join('\n');
  for (const bit of PAYER_BITS) {
    assert.ok(!stored.includes(bit), `stored: ${bit}`);
    assert.ok(!logged.includes(bit), `logged: ${bit}`);
  }
  for (const secret of [ACCESS_TOKEN, SANDBOX.PAYPAL_CLIENT_SECRET, SANDBOX.PAYPAL_CLIENT_ID, r.pay_token, 'checkoutnow', orderId, cap.id]) {
    assert.ok(!logged.includes(secret), `logged: ${secret}`);
  }
  assert.ok(w.lines.length > 5);
  for (const line of w.lines) assert.match(line, /^(pay|paypal): [a-zA-Z0-9 ._:/?-]+$/, line);
});

test('orderDescription: the event, the date, the numbers and the pass code in at most 127 characters', () => {
  const d = orderDescription({ info: { adults: 2, youth: 1 }, event_name: 'December Circuit', event_date: '2026-12-19', pass_code: 'SC-2345-6789-AFHK' });
  assert.equal(d, 'Sunset Circuit: December Circuit, Sat Dec 19 (2 adults, 1 youth). Pass SC-2345-6789-AFHK');
  assert.equal(orderDescription({ info: {}, event_name: 'x'.repeat(300), pass_code: 'SC' }).length, 127);
});
