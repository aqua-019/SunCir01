// A Bitcoin invoice for a sign-up (step 51): made, read again and shown, for the pay page (by its pay token) and for the
// door (by the sign-up's id, lib/admin/handlers/bitcoin.js). Server only. The rules are 0021_bitcoin_invoices.sql's, under
// the sign-up's lock; this file asks the service, tells the database what it said, and answers what a page may show.
//
//   * The amount is the sign-up's own total. Nothing the browser sends sets it.
//   * The service gets the amount, our invoice's id, how long, and where to send its notifications: never a name, an email
//     address or a pass code.
//   * What is believed is what the service answers when it is read, never a notification and never the page.
//   * A price that ran out here has run out, even while the service has not said so. Money that comes after still counts.
//
// The invoice's text and the address go to the page that shows them and nowhere else: they are not stored, and nothing
// here is logged but codes.

import { randomUUID } from 'node:crypto';
import { json, errorResponse, readTextBody, codeOf } from '../http.js';
import { dbCode } from '../admin/store.js';
import { bitcoinConfig, HOLD_MINUTES, WATCH_MINUTES, NOTICE_MAX_BYTES } from '../bitcoin/index.js';
import { lightningCode, onchainCode } from '../bitcoin/code.js';
import { centsFor } from '../../public/shared/bitcoin.js';

export const BITCOIN_OFF = 'Paying in bitcoin is not available. Pay at check-in.';
export const BITCOIN_NOT_READY = "Paying in bitcoin isn't ready yet. Pay at check-in.";
export const BITCOIN_DOWN = 'The bitcoin payment service could not be reached just now. Nothing was taken. Try again in a minute, or pay at check-in.';
const OPEN = ['waiting', 'seen', 'underpaid'];

/** SC-0142: what an invoice is called, on the page, on the receipt and in the portal. */
export const invoiceName = (number) => `SC-${String(number).padStart(4, '0')}`;

// { config, client } for this deployment; client is null while bitcoin is off.
export function bitcoinOf(deps) {
  const config = bitcoinConfig(deps.env);
  return { config, client: config.configured && deps.bitcoin ? deps.bitcoin(config) : null };
}

const missingFunction = (err) => err?.code === 'PGRST202' || err?.code === '42883';

// ---------------------------------------------------------------- what a page may show

// The Lightning invoice inside it has ended, and the service gave no other.
const lightningOut = (said, now) => Boolean(said?.lightning && Date.parse(said.lightningUntil) <= now);

// An invoice as the page shows it, from bitcoin_invoice_json(). said: the service's own answer, for its codes. left_s is
// counted here, so a phone whose clock is wrong still counts down right.
//   status: waiting, seen, underpaid, paid, expired, closed, failed, refunded, or flagged (paid, but the sign-up is not paid by it)
//   have:   what the page shows already: with nothing new the codes are left out
//   lightning_out: the Lightning invoice inside it ran out before the price did (lightningOut)
export function stateOf(i, { now, said = null, passCode = null, have = '' }) {
  const status = i.status === 'paid' && !i.paid_this ? 'flagged' : i.status;
  const missing = status === 'underpaid' ? Number(i.missing_sats) || 0 : 0;
  const s = {
    number: invoiceName(i.number), status, flag: status === 'flagged' ? i.flag ?? null : null, test: i.environment === 'dev',
    amount_cents: i.amount_cents, amount_sats: Number(i.amount_sats),
    missing_sats: missing || null, missing_cents: missing ? centsFor(missing, { cents: i.amount_cents, sats: Number(i.amount_sats) }) : null,
    network: i.network ?? null, hold_s: HOLD_MINUTES * 60,
    left_s: status === 'waiting' ? Math.max(0, Math.round((Date.parse(i.expires_at) - now) / 1000)) : 0,
    paid_at: status === 'paid' ? i.paid_at ?? null : null, pass_code: status === 'paid' ? passCode : null,
  };
  // What it shows, in a word, for the next question's have. A Lightning invoice's own end is in it, for another may take its
  // place; without the service's answer it is as it was.
  const shown = [s.number, status, missing].join(':');
  s.lightning_out = status === 'waiting' && (said ? lightningOut(said, now) : have === shown + ':0');
  s.at = said ? [shown, s.lightning_out ? 0 : Date.parse(said.lightningUntil) || ''].join(':') : have.startsWith(shown + ':') ? have : shown;
  if (said && s.at !== have) {
    if (status === 'waiting') {
      s.codes = {
        ...(said.lightning && !s.lightning_out ? { lightning: lightningCode(said.lightning) } : {}),
        ...(said.address ? { onchain: onchainCode(said.address, s.amount_sats) } : {}),
      };
    }
    // The rest goes to the same address, when the service gives one.
    if (status === 'underpaid') s.codes = said.address ? { onchain: onchainCode(said.address, missing) } : {};
  }
  return s;
}

// Paid, but not what the sign-up owes, and no owner has looked yet: nobody is asked to pay again meanwhile. A test payment
// for a real sign-up is not that: nothing came.
const heldFor = (i) => i.status === 'paid' && !i.paid_this && Boolean(i.flag) && i.flag !== 'dev_real_signup';

// ---------------------------------------------------------------- the service, and what it said, into the database

// What the service's answer does to our invoice. Answers bitcoin_change()'s.
export function applyRead(store, config, said, { source, invoiceId = said.invoiceId, status = said.status }) {
  return store.bitcoinChange({
    serviceId: said.id, invoiceId, env: config.env, status, amountSats: said.amountSats, missingSats: said.missingSats,
    network: said.network, paidAt: said.paidAt, source,
  });
}

// One of our invoices, read again. { ok, said, change }: ok is false when the service could not be asked, and then nothing
// changed. A charge the service does not know any more has run out.
async function readAgain(ctx, bitcoin, invoice, source) {
  const { store, now } = ctx.deps;
  const r = await bitcoin.client.read(invoice.service_id);
  if (!r.ok && r.status !== 404) return { ok: false, said: null, change: null };
  const said = r.ok ? r.invoice : null;
  const over = !said || Date.parse(invoice.expires_at) <= now();
  const waiting = !said || said.status === 'waiting';
  if (waiting && !(over && invoice.status === 'waiting')) return { ok: true, said, change: null };
  if (said && !said.status) return { ok: true, said, change: null }; // a word of theirs we do not know
  const change = await applyRead(store, bitcoin.config, said || { id: invoice.service_id }, { source, invoiceId: invoice.id, status: waiting ? 'expired' : said.status });
  return { ok: true, said, change };
}

// Nobody is asked for what the sign-up does not owe any more: it was paid at the door meanwhile, say, or the rest was.
const notOwed = (i, d, info = d.info) => (i.status === 'waiting' && !d.payable) || (i.status === 'underpaid' && info?.status !== 'unpaid');

/**
 * A sign-up's invoice, for a page. who: { token } or { registrationId }. make: a new one may be made (Pay with Bitcoin, or
 * a new code); without it only what there is is read (the page asking every few seconds).
 *   { kind: 'invoice', state, info }       what to show
 *   { kind: 'none', info, reason }         there is none, or it is not wanted any more, and why (reason) none can be made
 *   { kind: 'down' }                       the service could not be asked: nothing was taken
 */
export async function invoiceFor(ctx, bitcoin, who, { make = false, have = '', source = 'page' } = {}) {
  const { store, now } = ctx.deps;
  const { config, client } = bitcoin;
  const d = await store.bitcoinSignup({ ...who, env: config.env });
  const show = (i, said, info) => ({ kind: 'invoice', state: stateOf(i, { now: now(), said, passCode: d.pass_code, have }), info: info || d.info });

  // One that ran out is read too: bitcoin sent at the last moment may have come since, and then nobody pays again.
  if (d.invoice && [...OPEN, 'expired'].includes(d.invoice.status)) {
    const r = await readAgain(ctx, bitcoin, d.invoice, source);
    if (!r.ok && make && ['waiting', 'expired'].includes(d.invoice.status)) return { kind: 'down' };
    if (!r.ok && !notOwed(d.invoice, d)) return show(d.invoice, null);
    const i = r.change?.invoice || d.invoice;
    if (notOwed(i, d, r.change?.info)) return { kind: 'none', info: r.change?.info || d.info, reason: d.reason };
    // Still good, or money is on its way or in: this one is shown. Only one that has run out, or whose Lightning invoice has,
    // makes room for another.
    const over = ['expired', 'failed', 'closed'].includes(i.status) || (i.status === 'waiting' && lightningOut(r.said, now()));
    if (!make || !over) return show(i, r.said, r.change?.info);
  } else if (d.invoice && (!make || d.invoice.paid_this || heldFor(d.invoice))) return show(d.invoice, null);
  if (!make) return { kind: 'none', info: d.info, reason: d.reason };
  if (!d.payable) return { kind: 'none', info: d.info, reason: d.reason || 'not_unpaid' };

  const id = randomUUID();
  const c = await client.make({ invoiceId: id, amountCents: d.amount_cents, minutes: WATCH_MINUTES, callbackUrl: `${ctx.origin}/api/pay/bitcoin/webhook` });
  if (!c.ok || !c.invoice?.id || !c.invoice.amountSats || !(c.invoice.lightning || c.invoice.address)) return { kind: 'down' };
  // The price is held for as long as we say, while the service looks for a payment for longer.
  const ends = Math.min(Date.parse(c.invoice.expiresAt) || Infinity, now() + HOLD_MINUTES * 60_000);
  const made = await store.bitcoinInvoiceMade({
    id, registrationId: d.registration_id, env: config.env, attempt: Number(d.next_attempt) || 1, serviceId: c.invoice.id,
    amountCents: d.amount_cents, amountSats: c.invoice.amountSats, expiresAt: new Date(ends).toISOString(),
  });
  if (!made.payable) return { kind: 'none', info: made.info, reason: 'not_unpaid' };
  return show(made.invoice, c.invoice, made.info);
}

// A failure of any of these as an answer. what: for the log, a code only.
export function bitcoinFailure(ctx, err, what, notFound) {
  if (missingFunction(err)) return errorResponse(503, 'bitcoin_not_ready', BITCOIN_NOT_READY);
  if (dbCode(err) === 'pay_not_found') return notFound();
  ctx.deps.log.error(`pay: database error during ${what}:`, codeOf(err));
  return errorResponse(503, 'unavailable', 'Payments cannot be checked right now. Try again in a minute, or pay at check-in.');
}

export const bitcoinOff = () => errorResponse(503, 'bitcoin_off', BITCOIN_OFF);
export const bitcoinDown = () => errorResponse(502, 'bitcoin_unavailable', BITCOIN_DOWN);

// ---------------------------------------------------------------- what else the pay page needs to know

/** For the pay page's first answer: whether bitcoin is on, and the invoice to go back to. null when it cannot be read. */
export async function bitcoinInfo(ctx, bitcoin, token) {
  if (!bitcoin.client) return { on: false, invoice: null };
  try {
    const d = await ctx.deps.store.bitcoinSignup({ token, env: bitcoin.config.env });
    const i = d.invoice;
    const back = i && ((OPEN.includes(i.status) && !notOwed(i, d)) || i.paid_this || heldFor(i));
    return { on: true, invoice: back ? stateOf(i, { now: ctx.deps.now(), passCode: d.pass_code }) : null };
  } catch (err) {
    if (!missingFunction(err)) ctx.deps.log.warn('pay: no bitcoin invoice read:', codeOf(err));
    return { on: false, invoice: null };
  }
}

// ---------------------------------------------------------------- the service's notifications

// A nudge and nothing more: its hash proves the charge's id, and what is believed is what the service says when it is read.
export async function bitcoinWebhook(ctx, bitcoin) {
  const { store, log } = ctx.deps;
  if (!bitcoin.client) return errorResponse(503, 'not_configured', 'Bitcoin is not set up on this deployment. Nothing was changed.');
  const raw = await readTextBody(ctx.request, NOTICE_MAX_BYTES);
  if (!raw.ok) return errorResponse(raw.status, raw.code, raw.message);
  const id = bitcoin.client.notice(raw.text);
  if (!id) {
    log.warn('pay: bitcoin notification not verified');
    return errorResponse(400, 'unverified', 'This notification could not be verified. Nothing was changed.');
  }
  try {
    const r = await bitcoin.client.read(id);
    if (!r.ok && r.status !== 404) return errorResponse(502, 'bitcoin_unavailable', 'The payment service could not be read. Send it again later.');
    const d = r.ok && r.invoice?.status && r.invoice.invoiceId ? await applyRead(store, bitcoin.config, r.invoice, { source: 'notice' }) : { outcome: 'not_ours' };
    log.info(`pay: bitcoin notification ${d.outcome}`);
    return json(200, { ok: true, outcome: d.outcome });
  } catch (err) {
    if (missingFunction(err)) return errorResponse(503, 'bitcoin_not_ready', BITCOIN_NOT_READY);
    log.error('pay: bitcoin notification could not be handled:', codeOf(err));
    return errorResponse(500, 'unavailable', 'This notification could not be handled just now. Send it again later.');
  }
}
