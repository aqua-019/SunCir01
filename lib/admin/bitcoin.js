// Bitcoin payments in the portal (step 51): what a sign-up, a receipt and a payment to check say of an invoice, from rows
// of bitcoin_invoices (0021_bitcoin_invoices.sql). Pure. The sentences are made here, for they need the invoice's own price:
// the screens show them as they are.
//
//   bitcoinLine(row)       a sign-up's line, while money is on its way or in; null for an invoice nobody paid
//   bitcoinReceipt(row)    a receipt's: the satoshis, the rate, the network and the number
//   bitcoinFlagOf(row)     one payment for an owner to look at, in the list that has PayPal's too
//
// Nothing here is about the payer: nothing about them is kept.

import { centsFor, dollars, grouped, rateOf } from '../../public/shared/bitcoin.js';
import { invoiceName } from '../pay/bitcoin.js';

const NETWORK = { lightning: 'Lightning', onchain: 'On-chain' };
const sats = (n) => `${grouped(Number(n))} sats`;
const test = (r) => (r.environment === 'dev' ? 'test money' : null);
const open = (r) => Boolean(r.flagged_at && !r.flag_resolved_at);

export const bitcoinReceipt = (r) => [
  sats(r.amount_sats), `1 BTC = ${dollars(rateOf(r.amount_cents, Number(r.amount_sats)) * 100)}`, NETWORK[r.network], `invoice ${invoiceName(r.number)}`, test(r),
].filter(Boolean).join(' · ');

/** "$25 (25,000 sats) of $40 came, and $15 (15,000 sats) is missing" */
function short(r) {
  const of = { cents: r.amount_cents, sats: Number(r.amount_sats) };
  const missing = Number(r.missing_sats) || 0;
  const gone = centsFor(missing, of);
  return `${dollars(of.cents - gone)} (${sats(of.sats - missing)}) of ${dollars(of.cents)} came in bitcoin, and ${dollars(gone)} (${sats(missing)}) is missing`;
}

export function bitcoinLine(r) {
  if (r.status === 'seen') return `A bitcoin payment of ${dollars(r.amount_cents)} is on its way. It is final after one confirmation, about 10 minutes, and marks them paid by itself. Invoice ${invoiceName(r.number)}.`;
  if (r.status === 'underpaid') return `${short(r)}. The rest can still be sent to the same code. Invoice ${invoiceName(r.number)}.`;
  if (open(r) && r.flag_reason !== 'dev_real_signup') return `A bitcoin payment came in that did not fit this sign-up. ${bitcoinReceipt(r)}.`;
  return r.status === 'paid' && r.paid_this ? `In bitcoin: ${bitcoinReceipt(r)}.` : null;
}

const FLAG = {
  amount_mismatch: (r) => `${dollars(r.amount_cents)} came in bitcoin, and this sign-up owes another amount now, so it was not marked paid. Settle the difference, or send it back from the wallet.`,
  already_paid: (r) => `Paid twice: this sign-up was already paid another way when ${dollars(r.amount_cents)} came in bitcoin. Send it back from the wallet.`,
  signup_removed: (r) => `${dollars(r.amount_cents)} came in bitcoin after this sign-up was removed. Send it back from the wallet, then mark it here: that writes the refund down.`,
  dev_real_signup: () => 'A test payment in bitcoin was made on a real sign-up. No bitcoin moved and nothing was changed.',
  underpaid: (r) => (Number(r.missing_sats) ? `${short(r)}. Take the rest at check-in, or send back what came.` : `Less than ${dollars(r.amount_cents)} came in bitcoin. Take the rest at check-in, or send back what came.`),
};

/** In the shape of a PayPal payment to check (lib/admin/payments.js flagOf), with its words made here. */
export function bitcoinFlagOf(r) {
  return {
    id: r.id, service: 'bitcoin', reason: r.flag_reason, at: r.flagged_at ?? null, pass_code: r.pass_code ?? null, removed: !r.registration_id,
    event: r.events ? { slug: r.events.slug ?? null, name: r.events.name ?? null, event_date: r.events.event_date ?? null } : null,
    amount_cents: r.amount_cents, text: (FLAG[r.flag_reason] || (() => 'This bitcoin payment needs a look.'))(r), line: bitcoinReceipt(r),
  };
}

/** One line for each sign-up that has one: { <registration id>: line }. rows: latest first, and the latest that has something to say says it. */
export function linesOf(rows) {
  const out = {};
  for (const r of rows) {
    if (!r.registration_id || out[r.registration_id]) continue;
    const line = bitcoinLine(r);
    if (line) out[r.registration_id] = line;
  }
  return out;
}
