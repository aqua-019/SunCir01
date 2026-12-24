// PayPal from the portal (step 50), for owners: POST payments/refund, and what the screens need to offer one (refundView);
// and POST payments/check, "Is PayPal ready?" (lib/pay/ready.js).
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx. The rules of a refund
// (docs/paypal.md, "Refunds"):
//   * The amount is what is left of the payment in the database, or a part of it. Nothing the browser sends can make it more.
//   * The browser says how much had gone back when the owner looked. If that has moved on, nothing is sent.
//   * The PayPal-Request-Id is made from the capture and what has been refunded before (and how often PayPal said no
//     since), so a second press, a retry after no answer and two phones at once are all one refund.
//   * An audit row is written before PayPal is asked. If it cannot be, nothing is sent.
//   * What PayPal says it sent is what is recorded, through pay_refund_record, as its webhook does: whichever comes
//     second changes nothing.
// Logs carry codes only: never an id, an address, a name, a key or PayPal's words.

import { json, errorResponse, codeOf } from '../../http.js';
import { paypalConfig, requestIdFor } from '../../paypal.js';
import { REFUND_PENDING, REFUND_FAILED, REFUND_ARRIVED, refundLeft, refundNote, refundState, refusalOf, totalWith, wholeOnly } from '../../pay/refunds.js';
import { checkPayPal, readyState, webhookAddress } from '../../pay/ready.js';
import { rateLimitedResponse } from '../../ratelimit.js';
import { readRefund, rowOf, whyNot } from '../payments.js';
import { dbAnswer, quietly, refused } from './shared.js';

export const REFUND_OFF = 'Paying online is off here, so nothing can be sent back from the portal. Refund it in PayPal.';

/** paypalOf()'s view: null for staff, and with PayPal off. rows: payments, to read the notes only when one could be on its way. */
export async function refundView(ctx, rows) {
  const { env } = paypalConfig(ctx.deps.env);
  if (!env || ctx.staff.role !== 'owner') return null;
  let notes = [];
  if ((rows || []).some((p) => p?.environment === env && refundLeft(p))) {
    await quietly(ctx, 'refund notes', async () => { notes = (await ctx.deps.store.refundNotes?.()) || []; });
  }
  return { env, notes };
}

export const CHECK_RATE_MESSAGE = 'PayPal has been asked six times in the last hour. Wait a while, then check again.';

// POST payments/check (owners, at most 6 an hour for the team): asks PayPal whether it takes the site's keys, and how its
// webhook is set up. { checked_at, state, address, lines }: yes, no or a code for each line, never a value.
export async function checkPayments(ctx) {
  const { env, log, now } = ctx.deps;
  // Previews share the database: their checks are counted apart from the live site's.
  const limit = await ctx.deps.limitFor('paypal_check', `paypal:${env.VERCEL_ENV || 'local'}`);
  if (!limit.ok) return rateLimitedResponse(limit.retryAfter, CHECK_RATE_MESSAGE);
  const lines = await checkPayPal({ env, request: ctx.request, paypal: ctx.deps.paypal(paypalConfig(env)) });
  log.info(`admin: paypal check ${lines.map((l) => `${l.part} ${l.code}`).join(', ')}`);
  return json(200, { ok: true, checked_at: new Date(now()).toISOString(), state: readyState(lines), address: webhookAddress(ctx.request, env), lines });
}

const money = (cents) => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;

// POST payments/refund (owners): { id, refunded_cents, amount_cents }. amount_cents only for a part. Answers
//   { ok, outcome, amount_cents, refunded_cents, of_cents }: outcome refunded (all of it is back now), part, or pending
//   ("On its way"). Asked again while one is on its way, it asks PayPal how that one stands, and sends nothing; with
//   only_ask it never sends anything, whatever has become of that one since.
export async function refundPayment(ctx) {
  const r = readRefund(ctx.body);
  if (!r.ok) return refused(r);
  const { store, env, log } = ctx.deps;
  const config = paypalConfig(env);
  if (!config.configured) return errorResponse(503, 'paypal_off', REFUND_OFF);

  let p;
  let was;
  try {
    const row = await store.paypalPayment(r.value.id);
    if (!row) return errorResponse(404, 'not_found', 'That payment is no longer there. Reload the page.');
    p = rowOf(row);
    was = refundState(await store.refundNotes(p.id), p.refunded_cents);
  } catch (err) {
    return dbAnswer(ctx, err, 'refund');
  }
  const before = p.refunded_cents;
  const of = p.captured_cents;
  if (before !== r.value.refundedCents) {
    return errorResponse(409, 'refund_changed', `This payment changed since you opened it: ${money(before)} of ${money(of)} has gone back. Nothing more was sent. Reload and look again.`);
  }
  if (r.value.onlyAsk && !was.pending) return errorResponse(409, 'refund_changed', 'That refund is not on its way any more. Reload and look again.');
  const no = whyNot(p, config.env);
  if (no) return errorResponse(409, no[0], no[1]);
  const left = refundLeft(p);
  const amount = r.value.amountCents ?? left;
  if (amount > left) return errorResponse(400, 'invalid', `Only ${money(left)} of this payment is left to send back.`, 'amount_cents');
  if (amount < left && !was.pending && wholeOnly(p)) {
    return errorResponse(400, 'invalid', 'This payment is one to check, so all of it goes back or nothing. To send a part, mark it as dealt with first.', 'amount_cents');
  }

  const paypal = ctx.deps.paypal(config);
  const attempt = was.pending ? was.pending.try : was.try;
  const note = (amountCents, more) => refundNote(p, { env: config.env, beforeCents: was.pending?.beforeCents ?? before, amountCents, attempt, ...more });
  const asked = was.pending ? was.pending.askedBy : ctx.staff.id;

  let a;
  if (was.pending) {
    a = await paypal.getRefund(was.pending.refundId);
  } else {
    try {
      await store.audit(ctx.staff.id, 'payment_refund_asked', 'payment', p.id, note(amount));
    } catch (err) {
      return dbAnswer(ctx, err, 'refund');
    }
    // Everything that is left goes without an amount: PayPal then sends what it has left, whatever it did by itself.
    a = await paypal.refundCapture(p.capture_id, amount === left ? null : amount,
      requestIdFor('refund', config.env, p.capture_id, before, ...(attempt ? [attempt] : [])));
    // 200 is an earlier press's answer: how it stood then. The refund says how it stands now; if it cannot be read, the
    // answer stands, for a refund there is was never refused.
    if (a.ok && a.status === 200 && a.refund?.id && a.refund.status !== 'COMPLETED') {
      const g = await paypal.getRefund(a.refund.id);
      if (g.ok && g.refund?.status) a = g;
    }
  }

  if (!a.ok) {
    // Asked about one on its way: whatever PayPal answers but the refund itself says nothing about it.
    const why = refusalOf(was.pending && a.status !== 401 ? { status: 0 } : a);
    if (why.kind === 'done') return fullyRefunded();
    log.warn(`admin: refund ${why.kind} ${a.status} ${a.issue}`);
    if (why.kind === 'no') await quietly(ctx, 'refund note', () => store.refundNote(REFUND_FAILED, p.id, note(amount, { reason: a.issue })));
    return errorResponse(why.kind === 'no' ? 409 : 502, why.kind === 'no' ? 'refund_refused' : why.kind === 'keys' ? 'paypal_keys' : 'paypal_unavailable', why.text);
  }

  // What went is PayPal's to say: an earlier press for another amount has the same request id, and that one is the answer.
  const refund = a.refund || {};
  const cents = refund.amountCents ?? was.pending?.amountCents ?? amount;
  if (refund.status === 'PENDING' && refund.id) {
    if (!was.pending) await quietly(ctx, 'refund note', () => store.refundNote(REFUND_PENDING, p.id, note(cents, { refundId: refund.id, askedBy: asked })));
    return json(200, { ok: true, outcome: 'pending', amount_cents: cents, refunded_cents: before, of_cents: of });
  }
  if (refund.status === 'FAILED' || refund.status === 'CANCELLED') {
    await quietly(ctx, 'refund note', () => store.refundNote(REFUND_FAILED, p.id, note(cents, { refundId: refund.id, reason: refund.status })));
    return errorResponse(409, 'refund_failed', refund.status === 'FAILED'
      ? `PayPal could not send the ${money(cents)} back, so they do not have it. Nothing changed here. Look at the payment in PayPal, or try again.`
      : `The refund of ${money(cents)} was cancelled in PayPal, so nothing was sent back. Nothing changed here.`);
  }
  if (refund.status !== 'COMPLETED') {
    log.warn('admin: refund: PayPal answered no status');
    return errorResponse(502, 'paypal_unavailable', refusalOf({ status: 0 }).text);
  }
  const total = totalWith(was.pending || { beforeCents: before }, { amountCents: cents, totalRefundedCents: refund.totalRefundedCents, refundedCents: before });
  return recorded(cents, total, refund.id);

  // PayPal has nothing left of it: the capture says whether all of it went back, there or in an earlier press.
  async function fullyRefunded() {
    const g = await paypal.getCapture(p.capture_id);
    if (g.ok && g.capture?.status === 'REFUNDED') return recorded(left, of);
    return errorResponse(502, 'paypal_unavailable', 'PayPal says this payment was already refunded, but not how much. Look at it in PayPal.');
  }

  async function recorded(sent, total, refundId = null) {
    try {
      await store.refundRecord({ captureId: p.capture_id, refundCents: sent, totalRefundedCents: total, currency: 'USD', env: config.env });
    } catch (err) {
      log.error('admin: refund sent but not recorded:', codeOf(err));
      return errorResponse(503, 'refund_not_saved', `PayPal sent the ${money(sent)} back, but it could not be written down here just now. Press again in a minute to write it down: nothing is sent twice.`);
    }
    if (refundId) await quietly(ctx, 'refund note', () => store.refundNote(REFUND_ARRIVED, p.id, note(sent, { refundId, askedBy: asked })));
    const whole = total >= of;
    // A part raises a flag, for one made in PayPal. One an owner asked for here is dealt with, unless a flag was open before.
    if (!whole && asked && !(p.flagged_at && !p.flag_resolved_at)) await quietly(ctx, 'payment flag', () => store.resolvePayment(ctx.staff.id, p.id));
    return json(200, { ok: true, outcome: whole ? 'refunded' : 'part', amount_cents: sent, refunded_cents: Math.min(total, of), of_cents: of });
  }
}
