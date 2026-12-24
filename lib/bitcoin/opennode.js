// OpenNode, the service behind the Bitcoin invoices (step 51): the four things lib/bitcoin/index.js asks, over its REST API
// with plain fetch. Server only, and called by index.js alone.
//
// From its documentation, developers.opennode.com, read on December 24, 2026:
//   * dev and live are two hosts with keys of their own (docs/environments). The key goes in Authorization, with no word
//     before it.
//   * POST /v1/charges makes a charge: a Lightning invoice and an address for the same amount. With currency USD the amount
//     is in dollars; the answer's amount is in satoshis. ttl is in minutes, 10 to 4,320. Times are in seconds.
//   * GET /v2/charge/{id} reads one: price in satoshis, missing_amt too, times in ISO. An id it does not know is a 400,
//     "Invalid ID".
//   * After a charge expires "we stop monitoring for payments", so it is made for longer than its price is held
//     (WATCH_MINUTES in index.js): bitcoin sent a little late is still seen.
//   * The Lightning invoice inside a charge lasts 10 minutes in every example, whatever the charge's ttl. When it ran out
//     goes with it as lightningUntil.
//   * A Lightning payment goes straight to paid; processing and underpaid happen on-chain only (docs/charge-lifecycle).
// What it does not say, and what stands here instead, is in docs/bitcoin.md, "What was read, and what was not".
//
// It is sent the amount, our invoice's id, the address for its notifications, how long, what becomes of the bitcoin, and the
// words a wallet shows. Never a name, an email address or a pass code.
//
// Logs carry the call, the HTTP status and a code: never the key, an invoice, an address, an id or its message.

import { invoiceOf, noticeId, SERVICE_ID } from './index.js';

export const HOSTS = Object.freeze({ dev: 'https://dev-api.opennode.com', live: 'https://api.opennode.com' });
const TIMEOUT_MS = 8000;
// What the payer's wallet shows beside the amount.
const SHOWN = 'Sunset Circuit sign-up';
// An id no charge has: reading it says whether the key is taken, and asks for nothing the smallest kind of key cannot do.
const NOBODY = '00000000-0000-4000-8000-000000000000';

const iso = (seconds) => (Number.isSafeInteger(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : null);

/** A new charge, as POST /v1/charges answers it. */
function madeOf(d) {
  return invoiceOf({
    id: d.id, orderId: d.order_id, status: d.status, amountSats: d.amount, expiresAt: iso(d.created_at + d.ttl * 60),
    lightning: d.lightning_invoice?.payreq, lightningUntil: iso(d.lightning_invoice?.expires_at), address: d.address || d.chain_invoice?.address,
  });
}

/** A charge, as GET /v2/charge/{id} answers it. */
function readOf(d) {
  return invoiceOf({
    id: d.id, orderId: d.order_id, status: d.status, amountSats: d.price, missingSats: d.missing_amt,
    // It says how a charge was paid once it is. Before that, only an on-chain payment is ever on its way or too little.
    network: d.payment_method || (['processing', 'underpaid'].includes(d.status) ? 'onchain' : null),
    expiresAt: d.expires_at, paidAt: d.settled_at,
    lightning: d.lightning?.payreq, lightningUntil: d.lightning?.expires_at, address: d.address,
  });
}

export function openNode(config, deps = {}) {
  const fetchFn = deps.fetch || globalThis.fetch;
  const log = deps.log || console;
  const base = HOSTS[config.env];

  // { ok, status, issue, data }. Never throws.
  async function send(what, path, init = {}) {
    let res, body = null;
    try {
      res = await fetchFn(base + path, {
        ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { authorization: config.key, 'content-type': 'application/json', accept: 'application/json' },
      });
      body = JSON.parse((await res.text()) || 'null');
    } catch (err) {
      if (!res) {
        const issue = err?.name === 'TimeoutError' ? 'timeout' : 'network_error';
        log.warn(`bitcoin: ${what} ${issue}`);
        return { ok: false, status: 0, issue, data: null };
      }
    }
    if (res.ok && body?.data && typeof body.data === 'object') return { ok: true, status: res.status, issue: null, data: body.data };
    // An id it does not know, in the one sentence its documentation gives for that.
    const unknown = res.status === 404 || (res.status === 400 && /^invalid id$/i.test(String(body?.message ?? '').trim()));
    const issue = res.ok ? 'bad_answer' : unknown ? 'not_found' : `http_${res.status}`;
    if (what !== 'check' || !unknown) log.warn(`bitcoin: ${what} ${res.status} ${issue}`);
    return { ok: false, status: res.ok ? 502 : unknown ? 404 : res.status, issue, data: null };
  }

  const answer = (r, invoice, what) => {
    if (!r.ok) return { ok: false, status: r.status, issue: r.issue, invoice: null };
    if (invoice) return { ok: true, status: r.status, issue: null, invoice };
    log.warn(`bitcoin: ${what} bad_answer`);
    return { ok: false, status: 502, issue: 'bad_answer', invoice: null };
  };

  return {
    async make({ invoiceId, amountCents, minutes, callbackUrl }) {
      const amount = amountCents / 100;
      const r = await send('make', '/v1/charges', {
        method: 'POST',
        body: JSON.stringify({
          amount, currency: 'USD', order_id: invoiceId, callback_url: callbackUrl, ttl: minutes,
          auto_settle: config.settle === 'dollars', description: SHOWN,
        }),
      });
      // The charge has to be the one asked for: ours, and for so many dollars.
      const ours = r.ok && r.data.order_id === invoiceId && r.data.currency === 'USD' && Math.round(Number(r.data.source_fiat_value) * 100) === amountCents;
      return answer(r, ours ? madeOf(r.data) : null, 'make');
    },
    async read(id) {
      if (!SERVICE_ID.test(id)) return { ok: false, status: 404, issue: 'not_found', invoice: null };
      const r = await send('read', `/v2/charge/${id}`);
      return answer(r, r.ok && r.data.id === id ? readOf(r.data) : null, 'read');
    },
    notice: (text) => noticeId(text, config.key),
    // The key is taken when it may ask about a charge that is not there. Any other refusal is about the key.
    async check() {
      const r = await send('check', `/v2/charge/${NOBODY}`);
      const ok = r.ok || r.issue === 'not_found';
      return { ok, refused: !ok && r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429 };
    },
  };
}
