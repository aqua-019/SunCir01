// Bitcoin: the interface the rest of the site knows, whatever service stands behind it (step 51). Server only.
//
// The site never holds a wallet, a private key or anyone's bitcoin. A payment service makes each invoice and says when it
// is paid. bitcoinClient(config) answers four things, and nothing outside lib/bitcoin/ knows how they are done:
//   make({ invoiceId, amountCents, minutes, callbackUrl })   an invoice for so many dollars, watched for so long
//   read(id)                                                 that invoice as the service has it now
//   notice(text)                                             a notification's body: the invoice's id, or null when it is
//                                                            not the service's
//   check()                                                  whether the service answers and takes the key
// make and read answer { ok, status, issue, invoice }, check { ok, refused }; none of them throws. An invoice is what
// invoiceOf() lets through: ids, the status in our words, whole cents and satoshis, times, and the two texts to pay with.
//
// The service is OpenNode (opennode.js). Bitcoin is off unless OPENNODE_API_KEY and OPENNODE_ENV (dev or live) are both set, and dev is
// for Preview and live for Production, never the other way round: that way round is off too. BITCOIN_SETTLE says what is
// asked of the service, to keep the bitcoin or to turn it into dollars (bitcoin when unset).
//
// What OpenNode says of its notifications: form-encoded, with hashed_order, an HMAC-SHA256 of the
// charge's id under the API key. It proves the id and nothing else, not the status, so a notification is only a nudge:
// notice() answers the id alone, and what is believed is what read() then says.
//
// Logs carry the call, the HTTP status and a code: never the key, an invoice, an address or an id.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { openNode } from './opennode.js';

// How long the price is held: what the page counts down, and after which its code is no longer shown.
export const HOLD_MINUTES = 15;
// How long the service goes on looking for a payment: a day, OpenNode's own default. What it stops looking for it never
// tells us of, so bitcoin sent just after the price ran out would come, and nobody would know whose it is.
export const WATCH_MINUTES = 24 * 60;
export const NOTICE_MAX_BYTES = 32 * 1024;
export const SERVICE = 'OpenNode';
export const SERVICE_ID = /^[A-Za-z0-9-]{8,64}$/;

// OpenNode's word for a charge -> ours. A word we do not know changes nothing.
export const STATUS_OF = Object.freeze({
  unpaid: 'waiting', processing: 'seen', underpaid: 'underpaid', paid: 'paid', expired: 'expired', failed: 'failed', refunded: 'refunded',
});

const clean = (v) => String(v ?? '').trim();

// scripts/fakes.mjs puts its stand-in here, in tests and local work. null takes it away. Nothing else calls this.
let standIn = null;
export function useStandIn(make) {
  standIn = make;
}

// { configured, env, key, settle, wrong }. env is 'dev' or 'live' when configured, else null. wrong: dev in Production or
// live in Preview.
export function bitcoinConfig(env = process.env) {
  const key = clean(env.OPENNODE_API_KEY);
  const mode = clean(env.OPENNODE_ENV).toLowerCase();
  const name = mode === 'dev' || mode === 'live' ? mode : null;
  const place = clean(env.VERCEL_ENV);
  const wrong = (place === 'production' && name === 'dev') || (place === 'preview' && name === 'live');
  const configured = Boolean(key && name && !wrong);
  return {
    configured, env: configured ? name : null, key, wrong,
    settle: clean(env.BITCOIN_SETTLE).toLowerCase() === 'dollars' ? 'dollars' : 'bitcoin',
  };
}

// What /api/health shows: a boolean and the environment, never a value.
export function bitcoinHealth(env = process.env) {
  const c = bitcoinConfig(env);
  return { configured: c.configured, env: c.env };
}

// The four things for this config, or null when bitcoin is off.
export function bitcoinClient(config, deps = {}) {
  return config.configured ? (standIn || openNode)(config, deps) : null;
}

// ---------------------------------------------------------------- what every adapter shares

export const noticeHash = (key, id) => createHmac('sha256', key).update(id).digest('hex');

// The charge's id from a notification's body, when its hash is right: compared in constant time. null for anything else.
export function noticeId(text, key) {
  const form = new URLSearchParams(typeof text === 'string' ? text : '');
  const id = form.get('id') || '';
  const hash = (form.get('hashed_order') || '').toLowerCase();
  if (!key || !SERVICE_ID.test(id) || !/^[0-9a-f]{64}$/.test(hash)) return null;
  return timingSafeEqual(Buffer.from(noticeHash(key, id), 'hex'), Buffer.from(hash, 'hex')) ? id : null;
}

const whole = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
const timeOf = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
const textOf = (v, shape) => (typeof v === 'string' && shape.test(v) ? v : null);

// What is let through of a service's invoice, from the fields an adapter picked. Nothing about the person who paid.
//   lightning: the invoice's text, good until lightningUntil. address: the on-chain one, which also takes the rest of a payment that was too little.
export function invoiceOf(i) {
  const id = textOf(i?.id, SERVICE_ID);
  if (!id) return null;
  const missing = whole(i.missingSats);
  // Too little, with no word on how much is missing, is no answer.
  const status = Object.hasOwn(STATUS_OF, i.status) && (i.status !== 'underpaid' || missing) ? STATUS_OF[i.status] : null;
  return {
    id, status,
    invoiceId: textOf(i.orderId, /^[0-9a-f-]{36}$/),
    amountSats: whole(i.amountSats),
    missingSats: status === 'underpaid' ? missing : null,
    network: ['lightning', 'onchain'].includes(i.network) ? i.network : null,
    expiresAt: timeOf(i.expiresAt),
    paidAt: timeOf(i.paidAt),
    lightning: textOf(i.lightning, /^ln[a-z0-9]{20,2000}$/i),
    lightningUntil: timeOf(i.lightningUntil),
    address: textOf(i.address, /^[a-z0-9]{20,100}$/i),
  };
}
