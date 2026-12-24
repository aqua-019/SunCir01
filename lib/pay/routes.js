// The pay routes: what /api/pay/info, start, capture, webhook and bitcoin/... do. The dispatcher (lib/pay/router.js) has already
// checked the route, and for info, start and capture the origin, the JSON type, the rate limit and the body.
//
// Every handler gets ctx: { request, body (the page's own calls), config (paypalConfig), paypal (the client, or null when
// PayPal is off), bitcoin: { config, client (null when it is off) }, deps: { store, env, now, log } } and answers a Response.
//
// The rules (see also supabase/migrations/0007_paypal.sql, which holds them again under the sign-up's row lock):
//   * The amount is the sign-up's own total_cents, in USD, read from the database. Nothing the browser sends sets it.
//   * A sign-up that is not unpaid is never sent to PayPal: no order is made for it and no order of it is captured.
//   * Create and capture carry a PayPal-Request-Id derived from what they are for, so a second press, a second return
//     to the pay page and the webhook never charge or record twice.
//   * The return capture works on its own; the webhook is the backstop (and the only way refunds, reversals and
//     disputes arrive). Whichever reports a capture second changes nothing.
//
// Logs carry the route, the status and codes only. Never a pay token, an order id, a body, a pay link or anything
// about the payer.

import { json, errorResponse, readTextBody, codeOf } from '../http.js';
import { isPlainObject } from '../fields.js';
import { siteOrigins } from '../admin/origin.js';
import { dbCode } from '../admin/store.js';
import { dateShort } from '../email-templates.js';
import { PAY_TOKEN, ORDER_ID, requestIdFor, captureOf, refundOf, linkedId } from '../paypal.js';
import { invoiceFor, bitcoinInfo, bitcoinWebhook, bitcoinFailure, bitcoinOff, bitcoinDown } from './bitcoin.js';
import { REFUND_PENDING, REFUND_FAILED, REFUND_ARRIVED, askedBy, refundNote, refundState, totalWith } from './refunds.js';

export const PAY_OFF = 'Online payment is not available. Pay at check-in.';
export const BAD_TOKEN = 'This pay link is not complete. Open it again from your pass email or the sign-up page.';
export const NO_SIGNUP = 'This pay link does not match a sign-up. It may have been removed. Talk to the team at check-in.';
export const PAYPAL_DOWN = 'PayPal could not be reached just now. Nothing was charged. Try again in a minute, or pay at check-in.';
export const CAPTURE_DOWN = 'PayPal did not confirm the payment just now. Press the button to check again: you will never be charged twice.';
export const DB_DOWN = 'Payments cannot be checked right now. Try again in a minute, or pay at check-in.';
export const NOT_OURS = 'This payment was not started on this site. Open your pay link again.';
export const CROSS_ORIGIN_PAY = 'This request did not come from the pay page on this site.';
export const WEBHOOK_MAX_BYTES = 64 * 1024;

const EVENT_ID = /^[A-Za-z0-9_-]{1,100}$/;
const EVENT_TYPE = /^[A-Z0-9._-]{1,100}$/;
const WEBHOOK_HEADERS = ['paypal-auth-algo', 'paypal-cert-url', 'paypal-transmission-id', 'paypal-transmission-sig', 'paypal-transmission-time'];

// Capture refusals after which the person has to choose another way to pay at PayPal: the order is closed and the
// next press makes a new one.
const DECLINED_ISSUES = new Set([
  'INSTRUMENT_DECLINED', 'PAYER_ACTION_REQUIRED', 'REDIRECT_PAYER_FOR_ALTERNATE_FUNDING', 'TRANSACTION_REFUSED',
  'PAYER_CANNOT_PAY', 'MAX_NUMBER_OF_PAYMENT_ATTEMPTS_EXCEEDED', 'COMPLIANCE_VIOLATION',
]);

// ---------------------------------------------------------------- shapes

// What the pay page shows, from pay_info_json(). No names, no contact details, no pass code.
export function signupOf(i) {
  if (!i || typeof i !== 'object') return null;
  const e = i.event || {};
  return {
    event: { name: e.name ?? null, date: e.event_date ?? null, checkin_time: e.checkin_time ?? null, start_time: e.start_time ?? null },
    adults: Number(i.adults) || 0,
    youth: Number(i.youth) || 0,
    total_cents: Number(i.total_cents) || 0,
    status: i.status ?? null,
    paid_online: i.paid_online === true,
    pending: i.pending === true,
    event_over: i.event_over === true,
  };
}

// The order's description at PayPal, which the payer sees: the event, its date, who it is for in numbers and the
// pass code. At most 127 characters (PayPal cuts the rest).
export function orderDescription(d) {
  const i = d.info || {};
  const a = Number(i.adults) || 0;
  const y = Number(i.youth) || 0;
  const who = [a ? `${a} ${a === 1 ? 'adult' : 'adults'}` : '', y ? `${y} youth` : ''].filter(Boolean).join(', ');
  const day = dateShort(d.event_date);
  return `Sunset Circuit: ${d.event_name || 'entry'}${day ? `, ${day}` : ''}${who ? ` (${who})` : ''}. Pass ${d.pass_code}`.slice(0, 127);
}

// Where PayPal sends the person back to: the pay page on the site the request came from (a preview returns to
// itself). checkPost has already matched Origin against this site.
export function pageOrigin(request) {
  const o = request.headers.get('origin');
  if (o) return o.replace(/\/+$/, '');
  const all = [...siteOrigins(request)];
  return all[all.length - 1] || '';
}

function readToken(v) {
  const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return PAY_TOKEN.test(t) ? t : null;
}

function readOrderId(v) {
  const t = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return ORDER_ID.test(t) ? t : null;
}

const off = () => errorResponse(503, 'paypal_off', PAY_OFF);
const paypalDown = () => errorResponse(502, 'paypal_unavailable', PAYPAL_DOWN);

function dbDown(ctx, err, what) {
  ctx.deps.log.error(`pay: database error during ${what}:`, codeOf(err));
  return errorResponse(503, 'unavailable', DB_DOWN);
}

export function notPayable(reason, signup) {
  const status = signup?.status;
  const message =
    reason === 'event_over' ? 'This event has already taken place, so it cannot be paid online.'
      : reason === 'pending' ? 'A PayPal payment for this sign-up is still clearing. It shows as paid once PayPal finishes.'
      : reason === 'bitcoin' ? 'A bitcoin payment for this sign-up is on its way. It shows as paid once it is final.'
        : status === 'paid' ? 'This sign-up is already paid.'
          : status === 'refunded' ? 'This sign-up was refunded. Talk to the team if you have a question.'
            : 'There is nothing to pay for this sign-up.';
  return json(409, { error: { code: 'not_payable', message, field: null }, reason: reason || 'not_unpaid', signup });
}

function online(ctx) {
  return { online: ctx.config.configured, sandbox: ctx.config.env === 'sandbox' };
}

// ---------------------------------------------------------------- capture, shared by the pay page and the webhook

// Captures one of our orders, unless the sign-up may not be charged, and records what PayPal says. Throws only a
// database error. Answers one of:
//   { kind: 'recorded', outcome, flag, signup, paymentId }   outcome: paid, pending, declined, test, flagged, refunded
//   { kind: 'not_go', reason, signup, paymentId }             not captured: see pay_capture_begin
//   { kind: 'expired' | 'declined' | 'not_approved', signup } nothing was charged
//   { kind: 'paypal_down' }                                    nothing known: safe to try again
export async function captureFlow(ctx, orderId, source) {
  const { store } = ctx.deps;
  const env = ctx.config.env;
  const b = await store.captureBegin(orderId, env);
  const signup = signupOf(b?.info);
  if (!b?.go) return { kind: 'not_go', reason: b?.reason || 'not_open', signup, paymentId: b?.payment_id ?? null };

  const pp = ctx.paypal;
  const r = await pp.captureOrder(orderId, requestIdFor('capture', env, orderId));
  let capture = r.ok ? r.order?.captures?.[0] || null : null;

  if (!capture) {
    // Already captured, refused, not approved, gone, or no answer: PayPal's order says which.
    const g = await pp.getOrder(orderId);
    if (!g.ok) {
      if (g.status === 404) {
        await store.orderStatus(orderId, 'voided');
        return { kind: 'expired', signup };
      }
      return { kind: 'paypal_down' };
    }
    const o = g.order || {};
    capture = o.captures?.[0] || null;
    if (!capture) {
      if (o.status === 'VOIDED') {
        await store.orderStatus(orderId, 'voided');
        return { kind: 'expired', signup };
      }
      if (o.status === 'APPROVED' && !r.ok && DECLINED_ISSUES.has(r.issue)) {
        await store.orderStatus(orderId, 'declined');
        return { kind: 'declined', signup };
      }
      if (o.status === 'CREATED' || o.status === 'PAYER_ACTION_REQUIRED' || o.status === 'SAVED') {
        return { kind: 'not_approved', signup };
      }
      return { kind: 'paypal_down' };
    }
  }
  if (!capture.id || !capture.status) return { kind: 'paypal_down' };

  const d = await store.captureRecord({
    orderId, captureId: capture.id, status: capture.status, amountCents: capture.amountCents, currency: capture.currency,
    feeCents: capture.feeCents, capturedAt: capture.createTime, env, source,
  });
  return { kind: 'recorded', outcome: d?.outcome ?? null, flag: d?.flag ?? null, signup: signupOf(d?.info), paymentId: d?.payment_id ?? null, changed: d?.changed === true };
}

// A paid sign-up's answer also says which event's sunset its receipt is drawn with, the home page's own (step 50). When it
// cannot be read the page draws one from the event's name and date.
async function withSunset(ctx, signup, where) {
  if (signup?.status !== 'paid') return signup;
  try {
    const e = await ctx.deps.store.sunsetOf(where);
    return e ? { ...signup, event: { ...signup.event, slug: e.slug ?? null, sunset_time: e.sunset_time ?? null } } : signup;
  } catch (err) {
    ctx.deps.log.warn('pay: no sunset:', codeOf(err));
    return signup;
  }
}

// A captureFlow result as the pay page's answer.
async function captureAnswer(ctx, flow, orderId) {
  const base = { ok: true, ...online(ctx) };
  const c = { ...flow, signup: await withSunset(ctx, flow.signup, { orderId }) };
  switch (c.kind) {
    case 'recorded':
      if (c.outcome === 'flagged' && !c.signup) {
        return errorResponse(409, 'signup_removed', 'This sign-up is no longer on the list. The team has been told, and will refund the payment.');
      }
      return json(200, { ...base, outcome: c.outcome, flag: c.flag, signup: c.signup });
    case 'not_go':
      if (c.reason === 'signup_removed') {
        return errorResponse(409, 'signup_removed', 'This sign-up is no longer on the list, so nothing was charged. Talk to the team if you have a question.');
      }
      if (c.reason === 'not_unpaid') return json(200, { ...base, outcome: 'not_needed', signup: c.signup });
      if (c.reason === 'pending') return json(200, { ...base, outcome: 'pending', signup: c.signup });
      if (c.reason === 'already_captured') return json(200, { ...base, outcome: 'already', signup: c.signup });
      return json(200, { ...base, outcome: 'expired', signup: c.signup });
    case 'expired':
    case 'declined':
    case 'not_approved':
      return json(200, { ...base, outcome: c.kind, signup: c.signup });
    default:
      return errorResponse(502, 'paypal_unavailable', CAPTURE_DOWN);
  }
}

// ---------------------------------------------------------------- POST info

export async function info(ctx) {
  const token = readToken(ctx.body.token);
  if (!token) return errorResponse(400, 'invalid_token', BAD_TOKEN, 'token');
  let d;
  try {
    d = await ctx.deps.store.info(token);
  } catch (err) {
    return dbDown(ctx, err, 'info');
  }
  if (!d) return errorResponse(404, 'not_found', NO_SIGNUP, 'token');
  const [signup, bitcoin] = await Promise.all([withSunset(ctx, signupOf(d), { token }), bitcoinInfo(ctx, ctx.bitcoin, token)]);
  return json(200, { ok: true, ...online(ctx), bitcoin: bitcoin.on, invoice: bitcoin.invoice, signup });
}

// ---------------------------------------------------------------- POST start

export async function start(ctx) {
  if (!ctx.paypal) return off();
  const token = readToken(ctx.body.token);
  if (!token) return errorResponse(400, 'invalid_token', BAD_TOKEN, 'token');
  const { store, log } = ctx.deps;
  const env = ctx.config.env;

  try {
    const d = await store.start(token, env);
    if (!d.payable) return notPayable(d.reason, signupOf(d.info));

    // The order already made for this sign-up, if PayPal can still use it. Approved but not captured: capture now.
    if (d.open?.order_id) {
      const g = await ctx.paypal.getOrder(d.open.order_id);
      if (g.ok) {
        const o = g.order || {};
        if ((o.status === 'CREATED' || o.status === 'PAYER_ACTION_REQUIRED') && o.approveUrl
            && o.amountCents === d.amount_cents && o.currency === 'USD') {
          return json(200, { ok: true, ...online(ctx), approve_url: o.approveUrl });
        }
        if (o.status === 'APPROVED' || o.status === 'COMPLETED') {
          return await captureAnswer(ctx, await captureFlow(ctx, d.open.order_id, 'start'), d.open.order_id);
        }
        await store.orderStatus(d.open.order_id, 'voided');
      } else if (g.status === 404) {
        await store.orderStatus(d.open.order_id, 'voided');
      } else {
        return paypalDown();
      }
    }

    const attempt = Number(d.next_attempt) || 1;
    const origin = pageOrigin(ctx.request);
    const c = await ctx.paypal.createOrder({
      amountCents: d.amount_cents,
      description: orderDescription(d),
      customId: d.registration_id,
      returnUrl: `${origin}/pay?paypal=return`,
      cancelUrl: `${origin}/pay?paypal=cancel`,
      requestId: requestIdFor('order', env, d.registration_id, attempt),
    });
    if (!c.ok || !c.order?.id) return paypalDown();

    const rec = await store.orderCreated({
      registrationId: d.registration_id, env, attempt, orderId: c.order.id, status: c.order.status,
      amountCents: d.amount_cents, currency: 'USD',
    });
    if (!rec.payable) return notPayable('not_unpaid', signupOf(rec.info));
    if (c.order.approveUrl) return json(200, { ok: true, ...online(ctx), approve_url: c.order.approveUrl });
    if (c.order.status === 'APPROVED' || c.order.status === 'COMPLETED') {
      return await captureAnswer(ctx, await captureFlow(ctx, c.order.id, 'start'), c.order.id);
    }
    log.warn('pay: start: PayPal answered no approval link');
    return paypalDown();
  } catch (err) {
    if (dbCode(err) === 'pay_not_found') return errorResponse(404, 'not_found', NO_SIGNUP, 'token');
    return dbDown(ctx, err, 'start');
  }
}

// ---------------------------------------------------------------- POST capture

export async function capture(ctx) {
  if (!ctx.paypal) return off();
  const orderId = readOrderId(ctx.body.order_id);
  if (!orderId) return errorResponse(400, 'invalid_order', NOT_OURS, 'order_id');
  try {
    return await captureAnswer(ctx, await captureFlow(ctx, orderId, 'return'), orderId);
  } catch (err) {
    if (dbCode(err) === 'order_not_found') return errorResponse(404, 'not_found', NOT_OURS, 'order_id');
    return dbDown(ctx, err, 'capture');
  }
}

// ---------------------------------------------------------------- POST webhook

// A refund PayPal has taken but not sent, or could not send (step 50): a note on the payment, which the portal shows as
// "On its way", or stops showing. Nothing in the payment, the sign-up or the record changes. One made in PayPal itself is
// noted while it is on its way; when it fails, only a refund that was noted needs the word.
async function refundOnItsWay(ctx, captureId, rf) {
  const { store } = ctx.deps;
  const env = ctx.config.env;
  const p = await store.paypalCapture(captureId);
  if (!p || p.environment !== env) return { outcome: 'not_ours' };
  const notes = await store.refundNotes(p.id);
  const now = refundState(notes, p.refunded_cents);
  const known = now.on.find((o) => o.refundId === rf.id);
  const failed = rf.status !== 'PENDING';
  if (failed !== Boolean(known) || now.over.has(rf.id)) return { outcome: 'no_change', paymentId: p.id };
  await store.refundNote(failed ? REFUND_FAILED : REFUND_PENDING, p.id, refundNote(p, {
    env, beforeCents: known ? known.beforeCents : p.refunded_cents, amountCents: rf.amountCents, attempt: known ? known.try : now.try, refundId: rf.id,
    reason: failed ? rf.status : null, askedBy: askedBy(notes, { refundId: rf.id, amountCents: rf.amountCents, refundedCents: p.refunded_cents }),
  }));
  return { outcome: failed ? 'refund_failed' : 'refund_pending', paymentId: p.id };
}

// A refund that has arrived. One an owner asked for from the portal is noted as arrived, so that it is on its way no more
// and is never counted twice, and a part of it raises no flag: the flag is for what was done in PayPal itself.
async function refundArrived(ctx, captureId, rf, total) {
  const { store, log } = ctx.deps;
  const env = ctx.config.env;
  const p = await store.paypalCapture(captureId);
  if (!p || p.environment !== env) return { outcome: 'not_ours' };
  const notes = await store.refundNotes(p.id);
  const now = refundState(notes, p.refunded_cents);
  const over = Boolean(rf.id) && now.over.has(rf.id);
  if (over && total == null) return { outcome: 'no_change', paymentId: p.id }; // it would be added a second time
  const by = askedBy(notes, { refundId: rf.id, amountCents: rf.amountCents, refundedCents: p.refunded_cents });
  const on = now.on.find((o) => o.refundId === rf.id);
  const d = await store.refundRecord({
    captureId, refundCents: rf.amountCents, currency: rf.currency, env,
    totalRefundedCents: on && rf.amountCents ? totalWith(on, { amountCents: rf.amountCents, totalRefundedCents: total, refundedCents: p.refunded_cents }) : total,
  });
  if (rf.id && !over && (by || on)) {
    await store.refundNote(REFUND_ARRIVED, p.id, refundNote(p, { env, beforeCents: p.refunded_cents, amountCents: rf.amountCents, attempt: now.try, refundId: rf.id, askedBy: by }));
  }
  if (by && d?.changed && d.outcome === 'flagged' && !(p.flagged_at && !p.flag_resolved_at)) {
    // The owner may have left the team since: then it stays on the list, which is no harm.
    try { await store.resolvePayment(by, p.id); } catch (err) { log.warn('pay: webhook: flag not cleared:', dbCode(err) || 'error'); }
  }
  return { outcome: d?.outcome || 'no_change', paymentId: d?.payment_id ?? null };
}

// What one verified event does. { outcome, paymentId } or { retry: true } when PayPal could not be asked: the
// event is then answered 502 and PayPal sends it again later.
export async function handleEvent(ctx, event) {
  const { store } = ctx.deps;
  const env = ctx.config.env;
  const type = event.event_type;
  const res = isPlainObject(event.resource) ? event.resource : {};
  const ours = async (fn) => {
    try {
      return await fn();
    } catch (err) {
      if (dbCode(err) === 'order_not_found') return { outcome: 'not_ours' };
      throw err;
    }
  };

  switch (type) {
    case 'PAYMENT.CAPTURE.COMPLETED':
    case 'PAYMENT.CAPTURE.PENDING':
    case 'PAYMENT.CAPTURE.DENIED':
    case 'PAYMENT.CAPTURE.DECLINED': {
      const c = captureOf(res);
      if (!c?.id || !c.orderId) return { outcome: 'not_ours' };
      const fromType = type.split('.').pop();
      const status = c.status === 'DENIED' || (!c.status && fromType === 'DENIED') ? 'DECLINED' : c.status || fromType;
      return ours(async () => {
        const d = await store.captureRecord({
          orderId: c.orderId, captureId: c.id, status, amountCents: c.amountCents, currency: c.currency,
          feeCents: c.feeCents, capturedAt: c.createTime, env, source: 'webhook',
        });
        return { outcome: d?.changed ? d.outcome : 'no_change', paymentId: d?.payment_id ?? null };
      });
    }

    case 'CHECKOUT.ORDER.APPROVED':
    case 'CHECKOUT.ORDER.COMPLETED': {
      const id = readOrderId(res.id);
      if (!id) return { outcome: 'not_ours' };
      return ours(async () => {
        const c = await captureFlow(ctx, id, 'webhook');
        if (c.kind === 'paypal_down') return { retry: true };
        if (c.kind === 'recorded') return { outcome: c.changed ? c.outcome : 'no_change', paymentId: c.paymentId };
        if (c.kind === 'not_go') return { outcome: 'no_change', paymentId: c.paymentId };
        return { outcome: c.kind === 'expired' ? 'voided' : c.kind };
      });
    }

    case 'CHECKOUT.PAYMENT-APPROVAL.REVERSED': {
      const id = readOrderId(res.order_id) || readOrderId(res.id);
      if (!id) return { outcome: 'not_ours' };
      return ours(async () => {
        const d = await store.orderStatus(id, 'voided');
        return { outcome: d?.changed ? 'voided' : 'no_change' };
      });
    }

    case 'PAYMENT.CAPTURE.REFUNDED':
    case 'PAYMENT.REFUND.PENDING':
    case 'PAYMENT.REFUND.FAILED': {
      let rf = refundOf(res);
      const { captureId } = rf || {};
      if (!captureId) return { outcome: 'not_ours' };
      // Only a refund that has arrived is recorded. One that has not, or that has no total in the event, is read from
      // PayPal: events come late and out of order, and the refund says how it stands now.
      const arrived = type === 'PAYMENT.CAPTURE.REFUNDED' && (rf.status == null || rf.status === 'COMPLETED');
      if (rf.id && (!arrived || rf.totalRefundedCents == null)) {
        const g = await ctx.paypal.getRefund(rf.id);
        if (g.ok) rf = g.refund;
        else if (g.status !== 404) return { retry: true };
        else if (!arrived) return { outcome: 'not_ours' };
      }
      if (rf.status && rf.status !== 'COMPLETED') return refundOnItsWay(ctx, captureId, rf);
      let total = rf.totalRefundedCents;
      if (total == null) {
        // Not there either: the capture's own status says whether it is refunded in full.
        const g = await ctx.paypal.getCapture(captureId);
        if (!g.ok) return g.status === 404 ? { outcome: 'not_ours' } : { retry: true };
        if (g.capture?.status === 'REFUNDED') total = g.capture.amountCents;
      }
      return refundArrived(ctx, captureId, rf, total);
    }

    case 'PAYMENT.CAPTURE.REVERSED': {
      const captureId = linkedId(res.links, 'up', 'captures') || readOrderId(res.id);
      if (!captureId) return { outcome: 'not_ours' };
      const d = await store.flagRecord({ captureId, orderId: null, reason: 'reversed', env });
      return { outcome: d?.outcome || 'no_change', paymentId: d?.payment_id ?? null };
    }

    case 'CUSTOMER.DISPUTE.CREATED':
    case 'CUSTOMER.DISPUTE.UPDATED': {
      const ids = (Array.isArray(res.disputed_transactions) ? res.disputed_transactions : [])
        .map((t) => readOrderId(t?.seller_transaction_id))
        .filter(Boolean)
        .slice(0, 10);
      let outcome = 'not_ours';
      let paymentId = null;
      for (const captureId of ids) {
        const d = await store.flagRecord({ captureId, orderId: null, reason: 'dispute', env });
        if (d?.outcome === 'flagged' || (d?.outcome === 'no_change' && outcome === 'not_ours')) {
          outcome = d.outcome;
          paymentId = d.payment_id ?? paymentId;
        }
      }
      return { outcome, paymentId };
    }

    default:
      // Recorded and otherwise ignored, CUSTOMER.DISPUTE.RESOLVED included: the flag from CREATED stays until an
      // owner deals with it.
      return { outcome: 'ignored' };
  }
}

export async function webhook(ctx) {
  const { store, log } = ctx.deps;
  if (!ctx.paypal || !ctx.config.webhookId) {
    return errorResponse(503, 'not_configured', 'PayPal webhooks are not set up on this deployment. Nothing was changed.');
  }
  const raw = await readTextBody(ctx.request, WEBHOOK_MAX_BYTES);
  if (!raw.ok) return errorResponse(raw.status, raw.code, raw.message);

  let event;
  try {
    event = JSON.parse(raw.text);
  } catch {
    event = null;
  }
  if (!isPlainObject(event) || !EVENT_ID.test(String(event.id ?? '')) || !EVENT_TYPE.test(String(event.event_type ?? ''))) {
    return errorResponse(400, 'bad_event', 'This is not a PayPal webhook event. Nothing was changed.');
  }
  const unverified = () => errorResponse(400, 'unverified', 'This event could not be verified with PayPal. Nothing was changed.');
  if (!WEBHOOK_HEADERS.every((h) => ctx.request.headers.get(h))) return unverified();

  // Verified by PayPal first, with the body exactly as it came. Nothing is read from an event before that.
  const v = await ctx.paypal.verifyWebhook(ctx.request.headers, raw.text);
  if (!v.ok && (v.status === 0 || v.status >= 500 || v.status === 401 || v.status === 403)) {
    return errorResponse(502, 'paypal_unavailable', 'PayPal could not be asked to verify this event. Send it again later.');
  }
  if (!v.verified) {
    log.warn('pay: webhook not verified');
    return unverified();
  }

  try {
    if (await store.webhookSeen(event.id)) return json(200, { ok: true, outcome: 'no_change' });
    const r = await handleEvent(ctx, event);
    if (r.retry) return errorResponse(502, 'paypal_unavailable', 'PayPal could not be reached while handling this event. Send it again later.');
    await store.webhookRecord({ eventId: event.id, eventType: event.event_type, env: ctx.config.env, outcome: r.outcome, paymentId: r.paymentId });
    log.info(`pay: webhook ${event.event_type} ${r.outcome}`);
    return json(200, { ok: true, outcome: r.outcome });
  } catch (err) {
    log.error('pay: webhook could not be handled:', codeOf(err));
    return errorResponse(500, 'unavailable', 'This event could not be handled just now. Send it again later.');
  }
}

// ---------------------------------------------------------------- POST bitcoin/start and bitcoin/status

// start: the sign-up's invoice, made when there is none to go on with. status: how it stands, every few seconds while the
// page shows it. have: what the page shows, so that a code it has is not sent again. lib/pay/bitcoin.js.
const bitcoinRoute = (make) => async (ctx) => {
  if (!ctx.bitcoin.client) return bitcoinOff();
  const token = readToken(ctx.body.token);
  if (!token) return errorResponse(400, 'invalid_token', BAD_TOKEN, 'token');
  const have = !make && typeof ctx.body.have === 'string' ? ctx.body.have.slice(0, 80) : '';
  try {
    const r = await invoiceFor({ ...ctx, origin: pageOrigin(ctx.request) }, ctx.bitcoin, { token }, { make, have });
    if (r.kind === 'down') return bitcoinDown();
    if (r.kind === 'invoice') return json(200, { ok: true, invoice: r.state, signup: signupOf(r.info) });
    return make ? notPayable(r.reason, signupOf(r.info)) : json(200, { ok: true, invoice: null, signup: signupOf(r.info) });
  } catch (err) {
    return bitcoinFailure(ctx, err, make ? 'bitcoin/start' : 'bitcoin/status', () => errorResponse(404, 'not_found', NO_SIGNUP, 'token'));
  }
};

// ---------------------------------------------------------------- the table

// page: the pay page's own calls (same origin, JSON, rate limited). webhook: PayPal's, verified by PayPal, and the Bitcoin
// service's, whose hash is checked and whose charge is then read.
export const PAY_ROUTES = Object.freeze({
  'POST info': { kind: 'page', limit: 'pay_info', handler: info },
  'POST start': { kind: 'page', limit: 'pay_start', handler: start },
  'POST capture': { kind: 'page', limit: 'pay_capture', handler: capture },
  'POST webhook': { kind: 'webhook', handler: webhook },
  'POST bitcoin/start': { kind: 'page', limit: 'pay_start', handler: bitcoinRoute(true) },
  'POST bitcoin/status': { kind: 'page', limit: 'pay_status', handler: bitcoinRoute(false) },
  'POST bitcoin/webhook': { kind: 'webhook', handler: (ctx) => bitcoinWebhook(ctx, ctx.bitcoin) },
});

