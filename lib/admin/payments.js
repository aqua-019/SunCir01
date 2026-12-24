// Online payments in the portal (step 7): the shapes the portal answers with, from the 0007 functions. Pure.
//
//   paypalOf(entry)     one sign-up's PayPal payments, from admin_registration_payments(): whether it is paid online
//                       now (the capture, the time, the environment), every payment taken, declined or clearing, and
//                       the flags nobody has dealt with yet
//   flagOf(row)         one flagged payment for the overview's list, from admin_payment_flags()
//   readPaymentId(body) { id } for POST payments/resolve
//   readRefund(body)    { id, refundedCents, amountCents, onlyAsk } for POST payments/refund (step 50)
//   whyNot(row, env)    why a payment cannot be refunded from here, or null
//
// view (step 50), for an owner with paying online on: { env, notes }, the environment the keys are for and the notes on
// refunds (lib/pay/refunds.js). With it each payment says what can go back from here, can_refund_cents, and what is on
// its way, on_its_way_cents. Without it (staff, or PayPal off) neither is there, and no refund shows.
//
// Nothing here is about the payer: PayPal's answers were reduced to ids, statuses, amounts and times before they
// were stored.

import { UUID } from '../fields.js';
import { refundLeft, refundState, wholeOnly } from '../pay/refunds.js';

export const FLAG_REASONS = Object.freeze([
  'amount_mismatch', 'already_paid', 'signup_removed', 'sandbox_real_signup', 'partial_refund', 'reversed', 'dispute',
]);

const int = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.trunc(Number(v)) : null);
const flagOfReason = (v) => (FLAG_REASONS.includes(v) ? v : null);

// byHand: the sign-up it paid was marked refunded by the team, so its money has gone back another way.
function refundsOf(p, view, byHand) {
  if (!view) return {};
  const here = p.environment === view.env && !byHand;
  const { pending } = refundState(view.notes.filter((n) => n.target_id === p.id), int(p.refunded_cents) || 0);
  const left = here ? refundLeft(p) : 0;
  return { can_refund_cents: pending ? 0 : left, on_its_way_cents: pending && left ? pending.amountCents : 0, whole_only: wholeOnly(p) };
}

function paymentOf(p, view, byHand) {
  return {
    id: p.id,
    environment: p.environment === 'sandbox' ? 'sandbox' : 'live',
    status: p.status ?? null,
    capture_id: p.capture_id ?? null,
    amount_cents: int(p.captured_cents) ?? int(p.amount_cents),
    fee_cents: int(p.fee_cents),
    refunded_cents: int(p.refunded_cents) || 0,
    captured_at: p.captured_at ?? null,
    flag: p.flagged_at && !p.flag_resolved_at ? flagOfReason(p.flag_reason) : null,
    flagged_at: p.flagged_at && !p.flag_resolved_at ? p.flagged_at : null,
    paid_this: p.paid_this === true,
    ...refundsOf(p, view, byHand && p.paid_this === true),
  };
}

// null for a sign-up with no PayPal payment taken, declined or clearing. status: the sign-up's, for view.
export function paypalOf(entry, view = null, status = null) {
  const list = (Array.isArray(entry?.payments) ? entry.payments : []).filter((p) => p && p.id).map((p) => paymentOf(p, view, status === 'refunded'));
  if (!list.length) return null;
  const now = list.find((p) => p.paid_this) || null;
  return {
    paid_online: now
      ? { capture_id: now.capture_id, paid_at: now.captured_at, environment: now.environment, amount_cents: now.amount_cents, fee_cents: now.fee_cents }
      : null,
    payments: list,
    flags: list.filter((p) => p.flag).map((p) => ({
      payment_id: p.id, reason: p.flag, at: p.flagged_at, capture_id: p.capture_id, amount_cents: p.amount_cents,
      refunded_cents: p.refunded_cents, environment: p.environment,
    })),
  };
}

export function flagOf(f, view = null) {
  return {
    id: f.id,
    reason: flagOfReason(f.reason),
    at: f.flagged_at ?? null,
    pass_code: f.pass_code ?? null,
    removed: !f.registration_id,
    event: f.event ? { slug: f.event.slug ?? null, name: f.event.name ?? null, event_date: f.event.event_date ?? null } : null,
    environment: f.environment === 'sandbox' ? 'sandbox' : 'live',
    capture_id: f.capture_id ?? null,
    amount_cents: int(f.captured_cents) ?? int(f.amount_cents),
    refunded_cents: int(f.refunded_cents) || 0,
    captured_at: f.captured_at ?? null,
    ...refundsOf(f, view, false),
  };
}

// A row of payments with its sign-up (lib/pay/store.js), as admin_registration_payments() gives one.
export function rowOf(p) {
  const r = p.registrations || null;
  return { ...p, paid_this: Boolean(r?.payment_ref && r.payment_ref === p.capture_id), signup_status: r?.payment_status ?? null };
}

// service: 'bitcoin' for a Bitcoin invoice's flag (step 51); without it, a PayPal payment's.
export function readPaymentId(body) {
  const id = typeof body?.id === 'string' ? body.id.trim().toLowerCase() : '';
  if (!UUID.test(id)) {
    return { ok: false, error: { status: 400, code: 'invalid', message: 'This payment could not be found. Reload the overview.', field: 'id' } };
  }
  return { ok: true, value: id };
}

// What an owner asked for: the payment, how much had gone back when they looked, and the part, or null for all that is left.
export function readRefund(body) {
  const id = readPaymentId(body);
  if (!id.ok) return id;
  const cents = (v, min) => Number.isInteger(v) && v >= min && v <= 100000000;
  const refunded = body.refunded_cents;
  // Not there: all that is left. There but not an amount, null too (what a wrong sum becomes in JSON): refused.
  const part = Object.hasOwn(body, 'amount_cents');
  const amount = part ? body.amount_cents : null;
  if (!cents(refunded, 0)) return { ok: false, error: { status: 400, code: 'invalid', message: 'This refund could not be read. Reload the page and try again.', field: 'refunded_cents' } };
  if (part && !cents(amount, 1)) return { ok: false, error: { status: 400, code: 'invalid', message: 'Say how much to send back, in dollars and cents.', field: 'amount_cents' } };
  return { ok: true, value: { id: id.value, refundedCents: refunded, amountCents: amount, onlyAsk: body.only_ask === true } };
}

// p: a rowOf(). env: the environment the site's keys are for.
export function whyNot(p, env) {
  if (p.environment !== env) {
    return ['other_environment', p.environment === 'live'
      ? 'This is a real payment, and this copy of the site works with PayPal\'s test money only. Refund it on the live site.'
      : 'This was paid with PayPal\'s test money. There is nothing real to send back.'];
  }
  if (p.paid_this && p.signup_status === 'refunded') return ['refund_by_hand', 'This sign-up is already marked refunded by hand. If the money is still in PayPal, refund it there.'];
  if (p.status === 'pending') return ['not_refundable', 'PayPal is still clearing this payment. It can be refunded once it has.'];
  if (p.status === 'reversed') return ['not_refundable', 'PayPal took this payment back already.'];
  return refundLeft(p) ? null : ['not_refundable', 'There is nothing left of this payment to send back.'];
}
