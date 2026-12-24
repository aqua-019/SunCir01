// The pay routes' database calls: the pay_ functions of supabase/migrations/0007_paypal.sql and the bitcoin_ ones of
// 0021_bitcoin_invoices.sql, through the shared secret-key client (lib/db.js). Server only. Every function throws the
// Supabase error on failure; a P0001 error carries a short code as its message (see dbCode in lib/admin/store.js).

import { db } from '../db.js';
import { REFUND_ASKED, REFUND_PENDING, REFUND_FAILED, REFUND_ARRIVED } from './refunds.js';

const TIMEOUT_MS = 8000;

async function rpc(name, args) {
  const { data, error } = await db().rpc(name, args).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data;
}

async function rows(query) {
  const { data, error } = await query.abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data || [];
}

// Refunds sent from the portal (step 50): one payment, by its id or its capture, or a sign-up's, by the pass code (which
// stays when the sign-up is removed); and the notes that say how a refund stands (lib/pay/refunds.js). The portal's store
// has these too.
const PAYMENT = 'id, registration_id, event_id, pass_code, environment, status, capture_id, amount_cents, captured_cents, captured_currency, '
  + 'fee_cents, refunded_cents, captured_at, flag_reason, flagged_at, flag_resolved_at, created_at, '
  + 'registrations!payments_registration_id_fkey(payment_status, payment_ref)';
const paymentWhere = async (column, value) => (await rows(db().from('payments').select(PAYMENT).eq(column, value)))[0] || null;
export const refundStore = Object.freeze({
  paypalPayment: (id) => paymentWhere('id', id),
  paypalCapture: (captureId) => paymentWhere('capture_id', captureId),
  paypalPaymentsOf: (passCode) => rows(db().from('payments').select(PAYMENT).eq('pass_code', passCode).not('capture_id', 'is', null).order('created_at')),
  // Newest first. id: one payment's; without one, the latest of all, for a list of payments.
  refundNotes(id) {
    const q = db().from('audit_log').select('target_id, action, staff_id, details').eq('target_type', 'payment').in('action', [REFUND_ASKED, REFUND_PENDING, REFUND_FAILED, REFUND_ARRIVED]);
    return rows((id ? q.eq('target_id', id) : q).order('created_at', { ascending: false }).limit(500));
  },
  // PayPal's word on a refund: no staff member said it.
  refundNote: (action, paymentId, details) =>
    rpc('admin_audit', { p_staff_id: null, p_action: action, p_target_type: 'payment', p_target_id: paymentId, p_details: details }),
  refundRecord: ({ captureId, refundCents, totalRefundedCents, currency, env }) =>
    rpc('pay_refund_record', {
      p_capture_id: captureId, p_refund_cents: refundCents, p_total_refunded_cents: totalRefundedCents,
      p_currency: currency, p_environment: env,
    }),
  // A flag dealt with, by an owner.
  resolvePayment: (actorId, id) => rpc('admin_payment_resolve', { p_actor: actorId, p_payment_id: id }),
});

// A sign-up's Bitcoin invoices (step 51, 0021_bitcoin_invoices.sql): the pay page's, by its token, and the portal's, by the
// sign-up's id. lib/pay/bitcoin.js.
export const bitcoinStore = Object.freeze({
  bitcoinSignup: ({ token = null, registrationId = null, env }) => rpc('bitcoin_signup', { p_token: token, p_registration_id: registrationId, p_environment: env }),
  bitcoinInvoiceMade: ({ id, registrationId, env, attempt, serviceId, amountCents, amountSats, expiresAt }) =>
    rpc('bitcoin_invoice_made', {
      p_id: id, p_registration_id: registrationId, p_environment: env, p_attempt: attempt, p_service_id: serviceId,
      p_amount_cents: amountCents, p_amount_sats: amountSats, p_expires_at: expiresAt,
    }),
  bitcoinChange: ({ serviceId, invoiceId, env, status, amountSats, missingSats, network, paidAt, source }) =>
    rpc('bitcoin_change', {
      p_service_id: serviceId, p_invoice_id: invoiceId ?? null, p_environment: env, p_status: status, p_amount_sats: amountSats ?? null,
      p_missing_sats: missingSats ?? null, p_network: network ?? null, p_paid_at: paidAt ?? null, p_source: source,
    }),
});

// The portal's own (step 51): an event's or a sign-up's invoices that something came of, latest first; the payments an owner
// should look at; the ones the service may have news of; and a flag dealt with. Before 0021 there is no table, and none.
const INVOICE = 'id, number, registration_id, pass_code, environment, service_id, status, amount_cents, amount_sats, missing_sats, network, '
  + 'expires_at, paid_at, flag_reason, flagged_at, flag_resolved_at, '
  + 'registrations!bitcoin_invoices_registration_id_fkey(payment_status, payment_ref), events!bitcoin_invoices_event_id_fkey(slug, name, event_date)';
const paidThis = (r) => ({ ...r, paid_this: ['paid', 'refunded'].includes(r.registrations?.payment_status) && r.registrations.payment_ref === r.service_id });
async function invoices(narrow) {
  try {
    return (await rows(narrow(db().from('bitcoin_invoices').select(INVOICE)))).map(paidThis);
  } catch (err) {
    if (err?.code === 'PGRST205' || err?.code === '42P01') return [];
    throw err;
  }
}
export const bitcoinTeamStore = Object.freeze({
  bitcoinInvoicesOf: ({ slug, passCode }) => invoices((q) => {
    const some = q.in('status', ['seen', 'underpaid', 'paid', 'refunded']).order('number', { ascending: false });
    return passCode ? some.eq('pass_code', passCode) : some.not('registration_id', 'is', null).eq('events.slug', slug).not('events', 'is', null);
  }),
  bitcoinFlags: () => invoices((q) => q.not('flagged_at', 'is', null).is('flag_resolved_at', null).order('flagged_at', { ascending: false }).limit(100)),
  // What can still change: money on its way, and whatever the service may still be watching (WATCH_MINUTES), run out or not.
  bitcoinOpen: (env, since) => invoices((q) => q.eq('environment', env)
    .or(`status.in.(seen,underpaid),and(status.in.(waiting,expired,closed),created_at.gte.${since})`).order('number', { ascending: false }).limit(20)),
  resolveBitcoin: (actorId, id) => rpc('admin_bitcoin_resolve', { p_actor: actorId, p_invoice_id: id }),
});

export function payStore() {
  return {
    ...refundStore,
    ...bitcoinStore,
    info: (token) => rpc('pay_info', { p_token: token }),
    // What the receipt's sunset is drawn from (step 50), by the pay token or by PayPal's order: { slug, sunset_time }.
    async sunsetOf({ token, orderId }) {
      const q = token ? db().from('registrations').select('events!registrations_event_id_fkey(slug, sunset_time)').eq('pay_token', token)
        : db().from('payments').select('events!payments_event_id_fkey(slug, sunset_time)').eq('order_id', orderId);
      return (await rows(q))[0]?.events || null;
    },
    start: (token, env) => rpc('pay_start', { p_token: token, p_environment: env }),

    orderCreated: ({ registrationId, env, attempt, orderId, status, amountCents, currency }) =>
      rpc('pay_order_created', {
        p_registration_id: registrationId, p_environment: env, p_attempt: attempt, p_order_id: orderId,
        p_order_status: status, p_amount_cents: amountCents, p_currency: currency,
      }),
    orderStatus: (orderId, status) => rpc('pay_order_status', { p_order_id: orderId, p_status: status }),

    captureBegin: (orderId, env) => rpc('pay_capture_begin', { p_order_id: orderId, p_environment: env }),
    captureRecord: ({ orderId, captureId, status, amountCents, currency, feeCents, capturedAt, env, source }) =>
      rpc('pay_capture_record', {
        p_order_id: orderId, p_capture_id: captureId, p_capture_status: status, p_amount_cents: amountCents,
        p_currency: currency, p_fee_cents: feeCents, p_captured_at: capturedAt, p_environment: env, p_source: source,
      }),

    flagRecord: ({ captureId, orderId, reason, env }) =>
      rpc('pay_flag_record', { p_capture_id: captureId, p_order_id: orderId, p_reason: reason, p_environment: env }),

    webhookSeen: (eventId) => rpc('pay_webhook_seen', { p_event_id: eventId }),
    webhookRecord: ({ eventId, eventType, env, outcome, paymentId }) =>
      rpc('pay_webhook_record', {
        p_event_id: eventId, p_event_type: eventType, p_environment: env, p_outcome: outcome, p_payment_id: paymentId ?? null,
      }),

    // { <registration id>: <pay token> } for the sign-ups among ids that a pay link can go to.
    tokens: (ids) => rpc('pay_tokens', { p_registration_ids: ids }),
  };
}
