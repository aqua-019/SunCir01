// Refunds sent from the portal (step 50): what of a payment can go back, the notes that say how a refund stands, and
// why PayPal said no, in plain words. Pure: no database, no request. The portal's POST payments/refund
// (lib/admin/handlers/paypal.js) and PayPal's webhook (lib/pay/routes.js) both read it.
//
// The notes are audit rows about the payment, for the payments table has no place for a refund that has not arrived:
//   payment_refund_asked     an owner pressed: written before PayPal is asked, or nothing is sent
//   payment_refund_pending   PayPal took it and the money is on its way
//   payment_refund_failed    PayPal did not send it
//   payment_refund_arrived   one asked from here, or noted as on its way, has been recorded (pay_refund_record)
// Each one's details carry before_cents (what had been refunded when it was asked), amount_cents, try and, once PayPal
// gave one, refund_id; and asked_by, the owner, on what PayPal says of a refund that was asked from here.

export const REFUND_ASKED = 'payment_refund_asked';
export const REFUND_PENDING = 'payment_refund_pending';
export const REFUND_FAILED = 'payment_refund_failed';
export const REFUND_ARRIVED = 'payment_refund_arrived';

const int = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
const TAKEN = new Set(['completed', 'partially_refunded']);

/** What is left of a payment to send back, in cents: a row of payments, or one of admin_registration_payments. */
export function refundLeft(p) {
  if (!p?.capture_id || !TAKEN.has(p.status) || (p.captured_currency && p.captured_currency !== 'USD')) return 0;
  return Math.max(int(p.captured_cents) - int(p.refunded_cents), 0);
}

/**
 * How the refunds of one payment stand, from its notes, newest first, and what is refunded now:
 *   on       the ones on their way, each { refundId, amountCents, try, beforeCents, askedBy }: noted, and neither failed nor
 *            arrived since, whatever else has gone back meanwhile
 *   pending  the latest of them, or null
 *   over     the ids of those that failed or arrived
 *   try      which request comes next: 0, and one more after each that PayPal said no to. PayPal answers a request id it
 *            has seen with the same answer again, so what failed can be tried again only under the next one, and what may
 *            have gone through is only ever asked under the same one.
 */
export function refundState(notes, refundedCents) {
  const all = (Array.isArray(notes) ? notes : []).filter((n) => n?.details);
  const over = new Set(all.filter((n) => n.action === REFUND_FAILED || n.action === REFUND_ARRIVED).map((n) => n.details.refund_id).filter(Boolean));
  const on = [];
  for (const { action, details: d } of all) {
    if (action !== REFUND_PENDING || !d.refund_id || over.has(d.refund_id) || on.some((o) => o.refundId === d.refund_id)) continue;
    on.push({ refundId: d.refund_id, amountCents: int(d.amount_cents), try: int(d.try), beforeCents: int(d.before_cents), askedBy: d.asked_by || null });
  }
  return {
    on, over, pending: on[0] || null,
    try: all.filter((n) => n.action === REFUND_FAILED && int(n.details.before_cents) === refundedCents).reduce((n, f) => Math.max(n, int(f.details.try) + 1), 0),
  };
}

/**
 * How much of a payment has gone back once one that was on its way has arrived. PayPal's own total can be from the day the
 * refund was made, so another one since then is missing from it: this refund is added to what is written down, unless
 * that has grown by as much since it was noted, for then it may be in there already, and PayPal's total is all there is.
 */
export function totalWith(on, { amountCents, totalRefundedCents, refundedCents }) {
  if (refundedCents - on.beforeCents >= amountCents) return totalRefundedCents ?? refundedCents;
  return Math.max(totalRefundedCents ?? 0, refundedCents + amountCents);
}

/** The owner who asked for a refund PayPal speaks of, or null for one made in PayPal: the one noted as on its way, or
 *  the one asked for this amount while as much had gone back as now, unless PayPal said no to it. */
export function askedBy(notes, { refundId, amountCents, refundedCents }) {
  const on = refundState(notes, refundedCents).on.find((o) => o.refundId === refundId);
  if (on) return on.askedBy;
  const no = new Set((notes || []).filter((n) => n?.action === REFUND_FAILED && int(n.details?.before_cents) === refundedCents).map((n) => int(n.details.try)));
  const asked = (notes || []).find((n) => n?.action === REFUND_ASKED && n.staff_id && int(n.details?.before_cents) === refundedCents && int(n.details?.amount_cents) === amountCents && !no.has(int(n.details?.try)));
  return asked ? asked.staff_id : null;
}

/** A payment to check goes back whole or not at all: a part would put its own flag over the one that is open. */
export function wholeOnly(p) {
  return Boolean(p?.flagged_at && !p.flag_resolved_at && (p.flag_reason ?? p.reason) !== 'partial_refund');
}

/** What a note says: ids and cents, as every other audit row about a payment. */
export function refundNote(p, { env, beforeCents, amountCents, attempt = 0, refundId = null, reason = null, askedBy: by = null }) {
  return {
    registration_id: p.registration_id ?? null, event_id: p.event_id ?? null, pass_code: p.pass_code ?? null,
    capture_id: p.capture_id, environment: env, before_cents: beforeCents, amount_cents: amountCents, try: attempt,
    ...(refundId ? { refund_id: refundId } : {}), ...(by ? { asked_by: by } : {}), ...(reason ? { reason: String(reason).toLowerCase() } : {}),
  };
}

// Why PayPal said no, by its code. Every code here says that nothing was sent, so the same can be tried again. The ones
// in PayPal's published specification are marked; the rest are from its error list, which could not be read from here.
const NO = {
  REFUND_AMOUNT_EXCEEDED: 'PayPal has less than that left of this payment. Part of it may have been refunded in PayPal itself. Look at it there.', // spec
  TRANSACTION_DISPUTED: 'There is a dispute open on this payment. Answer it in PayPal: the money is dealt with there.', // spec
  NOT_AUTHORIZED: 'The PayPal app the site uses may not send refunds. In PayPal, look at the app\'s permissions.', // spec
  PERMISSION_DENIED: 'The PayPal app the site uses may not send refunds. In PayPal, look at the app\'s permissions.',
  RESOURCE_NOT_FOUND: 'PayPal does not know this payment. It may have been taken with the keys of another PayPal account.', // spec
  INVALID_RESOURCE_ID: 'PayPal does not know this payment. It may have been taken with the keys of another PayPal account.', // spec
  CAPTURE_DISPUTED_PARTIAL_REFUND_NOT_ALLOWED: 'There is a dispute open on this payment, so PayPal sends back all of it or nothing.',
  PARTIAL_REFUND_NOT_ALLOWED: 'PayPal sends back only the whole of this payment.',
  REFUND_FAILED_INSUFFICIENT_FUNDS: 'There is not enough money in the PayPal account. Add some in PayPal, then try again.',
  REFUND_TIME_LIMIT_EXCEEDED: 'This payment is too old for PayPal to send back. Give the money back another way, then mark it refunded on the sign-up.',
  MAX_NUMBER_OF_REFUNDS_EXCEEDED: 'PayPal has sent parts of this payment back as often as it allows. Give the rest back another way.',
  REFUND_NOT_ALLOWED: 'PayPal does not allow a refund of this payment. Look at it in PayPal.',
  PENDING_CAPTURE: 'PayPal is still clearing this payment. It can be refunded once it has.',
  PAYEE_ACCOUNT_RESTRICTED: 'The PayPal account is limited. PayPal says what to do when you sign in there.',
  PAYEE_ACCOUNT_LOCKED_OR_CLOSED: 'The PayPal account is locked or closed. Sign in to PayPal to see why.',
  PAYER_ACCOUNT_RESTRICTED: 'Their PayPal account cannot take money just now. Give it back another way, or try again later.',
  PAYER_ACCOUNT_LOCKED_OR_CLOSED: 'Their PayPal account is locked or closed. Give the money back another way, then mark it refunded on the sign-up.',
};
export const REFUND_NO = Object.freeze(Object.keys(NO));
export const FULLY_REFUNDED = 'CAPTURE_FULLY_REFUNDED';

/**
 * What an answer that is no refund means: { kind, text }.
 *   'done'  everything had already gone back: the capture says so
 *   'keys'  PayPal does not take the site's keys
 *   'no'    PayPal said why not, and nothing was sent
 *   'ask'   not known: no answer, PayPal busy, or a code this list does not have. Asked again under the same request
 *           id, it is never sent twice.
 */
export function refusalOf({ status, issue }) {
  if (issue === FULLY_REFUNDED) return { kind: 'done', text: '' };
  if (status === 401) return { kind: 'keys', text: 'PayPal does not accept the site\'s keys, so nothing was sent back. Look at "Is PayPal ready?" on Payments.' };
  if (Object.hasOwn(NO, issue ?? '')) return { kind: 'no', text: `${NO[issue]} Nothing was sent back.` };
  if (status >= 400 && status < 500 && status !== 409 && status !== 429 && status !== 408) {
    return { kind: 'ask', text: `PayPal did not take this refund (${issue || status}). Look at the payment in PayPal before you try again.` };
  }
  return { kind: 'ask', text: 'PayPal did not answer in time, so this refund may or may not have gone. Try again in a minute: it is never sent twice.' };
}
