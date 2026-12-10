// Online payments in the portal (step 7): the shapes the portal answers with, from the 0007 functions. Pure.
//
//   paypalOf(entry)     one sign-up's PayPal payments, from admin_registration_payments(): whether it is paid online
//                       now (the capture, the time, the environment), every payment taken, declined or clearing, and
//                       the flags nobody has dealt with yet
//   flagOf(row)         one flagged payment for the overview's list, from admin_payment_flags()
//   readPaymentId(body) { id } for POST payments/resolve
//
// Nothing here is about the payer: PayPal's answers were reduced to ids, statuses, amounts and times before they
// were stored.

import { UUID } from '../fields.js';

export const FLAG_REASONS = Object.freeze([
  'amount_mismatch', 'already_paid', 'signup_removed', 'sandbox_real_signup', 'partial_refund', 'reversed', 'dispute',
]);

const int = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.trunc(Number(v)) : null);
const flagOfReason = (v) => (FLAG_REASONS.includes(v) ? v : null);

function paymentOf(p) {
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
  };
}

// null for a sign-up with no PayPal payment taken, declined or clearing.
export function paypalOf(entry) {
  const list = (Array.isArray(entry?.payments) ? entry.payments : []).filter((p) => p && p.id).map(paymentOf);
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

export function flagOf(f) {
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
  };
}

export function readPaymentId(body) {
  const id = typeof body?.id === 'string' ? body.id.trim().toLowerCase() : '';
  if (!UUID.test(id)) {
    return { ok: false, error: { status: 400, code: 'invalid', message: 'This payment could not be found. Reload the overview.', field: 'id' } };
  }
  return { ok: true, value: id };
}
