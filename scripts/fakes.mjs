// Fakes for the outside services, for the dev server under SC_FAKES=1 only. Never deployed, never imported by
// anything under api/, lib/ or public/.
//
// The process's fetch is wrapped. Requests to these hosts are answered here, in the shapes the real services use:
//   api.resend.com                 POST /emails: kept (from, to, subject, text, html, attachments, the idempotency
//                                  key), answered with an id. The same idempotency key answers the first id again, as Resend does.
//   api-m.sandbox.paypal.com       (and api-m.paypal.com, for a site set up as live: no money moves in either.)
//                                  The token, orders, capture, captures and webhook verification. An order waits for
//                                  "approval" (POST /__fakes/paypal/approve, which the browser tests call from their
//                                  stand-in for PayPal's approval page), which also says how its capture goes:
//                                  approve (COMPLETED), pending (PENDING) or decline (422 INSTRUMENT_DECLINED). The
//                                  same PayPal-Request-Id answers the first result again, so nothing is captured twice.
//                                  Step 50: refunds, whole and in part, and one refund by its id. POST
//                                  /__fakes/paypal/refunds says how the next ones go ({ next: ['pending', 'failed',
//                                  'cancelled', 'hold' or an error code] }), settles one ({ id, status }) or lets a held
//                                  answer go ({ release: true }). The webhook as it is set up at PayPal, which POST
//                                  /__fakes/paypal/webhook changes ({ url, without: [event names], gone }). A client
//                                  secret of the "refused" setup is refused a token.
//   vercel.com/api/blob            signed-token, head and delete, for the store named in BLOB_READ_WRITE_TOKEN. Files
//                                  arrive through POST /__fakes/blob/put (the browser tests forward the presigned PUT
//                                  there) and are kept in memory, so head() tells the truth.
//   the Bitcoin service (step 51)  Not a host: a stand-in for the four things lib/bitcoin/ asks of a service, put in
//                                  place of the real one. It makes invoices at $100,000 a bitcoin, and POST
//                                  /__fakes/bitcoin does to one what a person or time would ({ id, how: 'pay', 'seen',
//                                  'short', 'late' or 'expire', network, cents, rest, notify }): see pay() below. Its
//                                  answer holds the notifications to send on, none, one or two of them. { down: true }
//                                  stops it answering. Its invoices and addresses are nobody's and cannot be paid.
//   ok.links.example               Editor Mode's link check (step 16): 200 to anything. missing.links.example: 404.
// Requests to the Supabase host (SUPABASE_URL) and to loopback go through. Every other host is refused with a
// TypeError, as a network failure would be, so no test can reach a real service.
//
// /__fakes/* (what the fakes saw, PayPal's approval, Blob's files) and /__test/settings (email, PayPal and Blob on or
// off, PayPal set up in part ('half'), with a key PayPal refuses ('refused') or as live ('live'), Bitcoin on or off, as live, with a key refused or turned into 'dollars', the database reachable or not, VERCEL_ENV=preview or not, and from step 34 MEDIA_STORAGE_MB) and /__test/kit?set=<id>[&motion=off] (step 28:
// the kit page, scripts/kit-page.mjs) are added to the dev server. Settings are the environment variables the code
// already reads, set to fake values: nothing about them is secret, and none of them works anywhere real.

import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { Readable } from 'node:stream';
import { sendBytes } from './serve-bytes.mjs';
import { useStandIn, noticeHash, noticeId, invoiceOf } from '../lib/bitcoin/index.js';
import { satsFor } from '../public/shared/bitcoin.js';

export const FAKE_HOSTS = Object.freeze({
  resend: 'api.resend.com',
  paypal: 'api-m.sandbox.paypal.com',
  paypalLive: 'api-m.paypal.com',
  blob: 'vercel.com',
});
export const PAYPAL_APPROVAL_HOST = 'www.sandbox.paypal.com';
// The setups of /__test/settings { paypal }: true is all of it, for the sandbox.
export const PAYPAL_SETUPS = Object.freeze(['half', 'refused', 'live']);
// The same for { bitcoin }: true is the dev environment, keeping the bitcoin.
export const BITCOIN_SETUPS = Object.freeze(['live', 'refused', 'dollars']);
export const BITCOIN_RATE_CENTS = 10_000_000;
export const PAYPAL_EVENTS = Object.freeze([
  'CHECKOUT.ORDER.APPROVED', 'CHECKOUT.ORDER.COMPLETED', 'CHECKOUT.PAYMENT-APPROVAL.REVERSED',
  'PAYMENT.CAPTURE.COMPLETED', 'PAYMENT.CAPTURE.PENDING', 'PAYMENT.CAPTURE.DENIED', 'PAYMENT.CAPTURE.DECLINED', 'PAYMENT.CAPTURE.REFUNDED',
  'PAYMENT.CAPTURE.REVERSED', 'PAYMENT.REFUND.PENDING', 'PAYMENT.REFUND.FAILED',
  'CUSTOMER.DISPUTE.CREATED', 'CUSTOMER.DISPUTE.UPDATED', 'CUSTOMER.DISPUTE.RESOLVED',
]);
export const FAKE_STORE_ID = 'fakestore';
export const FAKE_BLOB_ORIGIN = `https://${FAKE_STORE_ID}.public.blob.vercel-storage.com`;

// Addresses the fakes use. A .local domain is not on the code's list of reserved test addresses (so a pass email to it
// is really "sent", to the Resend fake) and can never receive mail on the internet.
export const FAKE_DOMAIN = 'e2e.sunset-circuit.local';

const alnum = (n) => Array.from(randomBytes(n), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
const lower = (n) => Array.from(randomBytes(n), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

// What /__test/settings turns on and off. Values are fake; turning a service off deletes its variables.
export function settingValues(name, siteOrigin, setup = true) {
  switch (name) {
    case 'email':
      return {
        RESEND_API_KEY: `re_fake_${lower(24)}`,
        EMAIL_FROM: `Sunset Circuit <passes@${FAKE_DOMAIN}>`,
        EMAIL_REPLY_TO: `team@${FAKE_DOMAIN}`,
        TEAM_INBOX: `team@${FAKE_DOMAIN}`,
      };
    case 'paypal':
      return {
        PAYPAL_CLIENT_ID: `fake-client-${lower(12)}`,
        PAYPAL_CLIENT_SECRET: `${setup === 'refused' ? 'fake-refused' : 'fake-secret'}-${lower(24)}`,
        PAYPAL_ENV: setup === 'live' ? 'live' : 'sandbox',
        ...(setup === 'half' ? {} : { PAYPAL_WEBHOOK_ID: `FAKEWEBHOOK${alnum(8)}`, SITE_URL: siteOrigin }),
      };
    case 'bitcoin':
      return {
        OPENNODE_API_KEY: `${setup === 'refused' ? 'fake-refused' : 'fake-opennode'}-${lower(24)}`,
        OPENNODE_ENV: setup === true ? 'dev' : 'live',
        ...(setup === 'dollars' ? { BITCOIN_SETTLE: 'dollars' } : {}),
      };
    case 'blob':
      return { BLOB_READ_WRITE_TOKEN: `vercel_blob_rw_${FAKE_STORE_ID}_${lower(24)}` };
    default:
      return null;
  }
}
const SETTING_VARS = {
  email: ['RESEND_API_KEY', 'EMAIL_FROM', 'EMAIL_REPLY_TO', 'TEAM_INBOX'],
  paypal: ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_ENV', 'PAYPAL_WEBHOOK_ID', 'SITE_URL'],
  bitcoin: ['OPENNODE_API_KEY', 'OPENNODE_ENV', 'BITCOIN_SETTLE'],
  blob: ['BLOB_READ_WRITE_TOKEN', 'BLOB_STORE_ID'],
};

// @vercel/blob calls the `fetch` of the undici package, not the process's. While the fakes are on, that import is
// answered with the process's fetch instead (what the package itself does in a browser), so the one wrapper below
// sees Blob's calls too.
let hooked = false;
function routeBlobThroughGlobalFetch() {
  if (hooked) return;
  hooked = true;
  const shim = new URL('./fakes-undici-shim.mjs', import.meta.url).href;
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'undici' && /[\\/]@vercel[\\/]blob[\\/]/.test(context.parentURL || '')) {
        return { url: shim, shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
}

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

async function readBody(input, init) {
  if (init && init.body != null) {
    if (typeof init.body === 'string') return init.body;
    return new Response(init.body).text();
  }
  if (input instanceof Request) return input.text();
  return '';
}

export function createFakes({ siteOrigin = () => 'https://localhost:3443', env = process.env } = {}) {
  const state = {
    emails: [],
    resendKeys: new Map(), // idempotency key -> response body
    resendFailures: [], // error names to answer next, one per email
    paypal: { tokens: new Set(), orders: new Map(), captures: new Map(), requests: new Map(), charges: 0, refunds: new Map(), next: [], held: [], webhook: {} },
    bitcoin: { charges: new Map(), down: false },
    blob: { files: new Map() },
  };

  // ------------------------------------------------------------ Resend

  async function resend(url, method, headers, body) {
    if (method !== 'POST' || url.pathname !== '/emails') return json(404, { statusCode: 404, name: 'not_found', message: 'Not found' });
    if (!/^Bearer re_fake_/.test(headers.get('authorization') || '')) {
      return json(401, { statusCode: 401, name: 'missing_api_key', message: 'Missing API key' });
    }
    const key = headers.get('idempotency-key');
    if (key && state.resendKeys.has(key)) return json(200, state.resendKeys.get(key));
    const failure = state.resendFailures.shift();
    if (failure) return json(failure === 'rate_limit_exceeded' || failure.endsWith('_quota_exceeded') ? 429 : 422, { statusCode: 429, name: failure, message: failure });
    let msg;
    try {
      msg = JSON.parse(body);
    } catch {
      return json(422, { statusCode: 422, name: 'validation_error', message: 'Invalid JSON' });
    }
    const id = randomUUID();
    state.emails.push({
      id, from: msg.from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html,
      reply_to: msg.reply_to, idempotency_key: key, at: new Date().toISOString(),
      // step 24: the pass email's QR code, as sent (file name, type, content id and the base64 content)
      ...(Array.isArray(msg.attachments) ? { attachments: msg.attachments } : {}),
    });
    const answer = { id };
    if (key) state.resendKeys.set(key, answer);
    return json(200, answer);
  }

  // ------------------------------------------------------------ PayPal

  const live = () => env.PAYPAL_ENV === 'live';
  const API = () => `https://${live() ? FAKE_HOSTS.paypalLive : FAKE_HOSTS.paypal}`;
  const pp = state.paypal;

  function orderBody(o, full = true) {
    const links = [
      { href: `${API()}/v2/checkout/orders/${o.id}`, rel: 'self', method: 'GET' },
    ];
    if (o.status === 'PAYER_ACTION_REQUIRED') {
      links.push({ href: `https://${live() ? 'www.paypal.com' : PAYPAL_APPROVAL_HOST}/checkoutnow?token=${o.id}`, rel: 'payer-action', method: 'GET' });
    }
    if (o.status === 'APPROVED') links.push({ href: `${API()}/v2/checkout/orders/${o.id}/capture`, rel: 'capture', method: 'POST' });
    if (!full) return { id: o.id, status: o.status, links };
    const unit = { reference_id: 'default', custom_id: o.customId, description: o.description, amount: o.amount };
    if (o.captureIds.length) unit.payments = { captures: o.captureIds.map((id) => pp.captures.get(id)) };
    return { id: o.id, intent: 'CAPTURE', status: o.status, purchase_units: [unit], create_time: o.createTime, links };
  }

  function makeCapture(o, status) {
    const id = alnum(17);
    const cents = Math.round(Number(o.amount.value) * 100);
    const fee = Math.round(cents * 0.0349) + 49;
    const now = new Date().toISOString();
    const c = {
      id, status,
      amount: { currency_code: o.amount.currency_code, value: o.amount.value },
      final_capture: true,
      custom_id: o.customId,
      seller_receivable_breakdown: {
        gross_amount: { currency_code: 'USD', value: o.amount.value },
        paypal_fee: { currency_code: 'USD', value: (fee / 100).toFixed(2) },
        net_amount: { currency_code: 'USD', value: ((cents - fee) / 100).toFixed(2) },
      },
      create_time: now,
      update_time: now,
      supplementary_data: { related_ids: { order_id: o.id } },
      links: [
        { href: `${API()}/v2/payments/captures/${id}`, rel: 'self', method: 'GET' },
        { href: `${API()}/v2/checkout/orders/${o.id}`, rel: 'up', method: 'GET' },
      ],
    };
    if (status === 'PENDING') c.status_details = { reason: 'PENDING_REVIEW' };
    pp.captures.set(id, c);
    o.captureIds.push(id);
    if (status === 'COMPLETED' || status === 'PENDING') pp.charges++;
    return c;
  }

  // A refund (step 50), as PayPal's v2 payments answer one, and what of its capture has gone back.
  const usd = (cents) => ({ currency_code: 'USD', value: (cents / 100).toFixed(2) });
  const centsOf = (m) => Math.round(Number(m?.value) * 100);
  const sentOf = (captureId) => [...pp.refunds.values()].filter((r) => r.captureId === captureId && ['COMPLETED', 'PENDING'].includes(r.status)).reduce((n, r) => n + r.cents, 0);
  const refundBody = (r) => ({
    id: r.id, status: r.status, amount: usd(r.cents), ...(r.status === 'PENDING' ? { status_details: { reason: 'ECHECK' } } : {}),
    seller_payable_breakdown: { gross_amount: usd(r.cents), paypal_fee: usd(0), net_amount: usd(r.cents), total_refunded_amount: usd(r.total) },
    create_time: r.at, update_time: r.at,
    links: [
      { href: `${API()}/v2/payments/refunds/${r.id}`, rel: 'self', method: 'GET' },
      { href: `${API()}/v2/payments/captures/${r.captureId}`, rel: 'up', method: 'GET' },
    ],
  });
  function settleRefund(r, status) {
    r.status = status;
    const c = pp.captures.get(r.captureId), sent = sentOf(r.captureId);
    c.status = !sent ? 'COMPLETED' : sent >= centsOf(c.amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  }
  // body: {} for everything that is left, or { amount } for a part.
  function makeRefund(c, body, next) {
    const left = centsOf(c.amount) - sentOf(c.id), cents = body.amount ? centsOf(body.amount) : left;
    if (/^[A-Z_]+$/.test(next || '')) return issue(next === 'INTERNAL_SERVER_ERROR' ? 500 : 422, 'UNPROCESSABLE_ENTITY', next);
    if (!left) return issue(422, 'UNPROCESSABLE_ENTITY', 'CAPTURE_FULLY_REFUNDED');
    if (cents > left) return issue(422, 'UNPROCESSABLE_ENTITY', 'REFUND_AMOUNT_EXCEEDED');
    const r = { id: alnum(17), captureId: c.id, cents, at: new Date().toISOString(), total: 0, keys: Object.keys(body) };
    pp.refunds.set(r.id, r);
    settleRefund(r, { pending: 'PENDING', failed: 'FAILED', cancelled: 'CANCELLED' }[next] || 'COMPLETED');
    r.total = sentOf(c.id);
    return answer(201, refundBody(r));
  }

  // The same PayPal-Request-Id answers the first answer again, as PayPal does for six hours.
  function remembered(kind, requestId, make) {
    if (!requestId) return make();
    const k = `${kind}\n${requestId}`;
    if (!pp.requests.has(k)) pp.requests.set(k, make());
    const r = pp.requests.get(k);
    return json(r.status, r.body);
  }
  const answer = (status, body) => ({ status, body });
  const issue = (status, name, iss) => answer(status, { name, message: iss, details: [{ issue: iss, description: iss }] });

  async function paypal(url, method, headers, body) {
    const path = url.pathname;
    if (method === 'POST' && path === '/v1/oauth2/token') {
      const basic = /^Basic (.+)$/.exec(headers.get('authorization') || '');
      if (!basic || Buffer.from(basic[1], 'base64').toString().includes(':fake-refused-')) return json(401, { error: 'invalid_client', error_description: 'Client Authentication failed' });
      const token = `FAKE-ACCESS-${alnum(24)}`;
      pp.tokens.add(token);
      return json(200, { access_token: token, token_type: 'Bearer', expires_in: 32400, app_id: 'APP-FAKE' });
    }
    const bearer = /^Bearer (.+)$/.exec(headers.get('authorization') || '');
    if (!bearer || !pp.tokens.has(bearer[1])) return json(401, { name: 'AUTHENTICATION_FAILURE', message: 'Authentication failed' });
    const requestId = headers.get('paypal-request-id');

    if (method === 'POST' && path === '/v2/checkout/orders') {
      const r = remembered('create', requestId, () => {
        const b = JSON.parse(body);
        const unit = b.purchase_units?.[0] || {};
        const ctx = b.payment_source?.paypal?.experience_context || {};
        const o = {
          id: alnum(17), status: 'PAYER_ACTION_REQUIRED', amount: unit.amount, customId: unit.custom_id,
          description: unit.description, returnUrl: ctx.return_url, cancelUrl: ctx.cancel_url, outcome: null,
          captureIds: [], createTime: new Date().toISOString(),
        };
        pp.orders.set(o.id, o);
        const minimal = (headers.get('prefer') || '').includes('return=minimal');
        return answer(200, orderBody(o, !minimal));
      });
      return r instanceof Response ? r : json(r.status, r.body);
    }

    let m = /^\/v2\/checkout\/orders\/([A-Z0-9]+)$/.exec(path);
    if (method === 'GET' && m) {
      const o = pp.orders.get(m[1]);
      if (!o) return json(404, { name: 'RESOURCE_NOT_FOUND', details: [{ issue: 'INVALID_RESOURCE_ID' }] });
      return json(200, orderBody(o));
    }

    m = /^\/v2\/checkout\/orders\/([A-Z0-9]+)\/capture$/.exec(path);
    if (method === 'POST' && m) {
      const r = remembered('capture', requestId, () => {
        const o = pp.orders.get(m[1]);
        if (!o) return issue(404, 'RESOURCE_NOT_FOUND', 'INVALID_RESOURCE_ID');
        if (o.status === 'COMPLETED') return issue(422, 'UNPROCESSABLE_ENTITY', 'ORDER_ALREADY_CAPTURED');
        if (o.status !== 'APPROVED') return issue(422, 'UNPROCESSABLE_ENTITY', 'ORDER_NOT_APPROVED');
        if (o.outcome === 'decline') return issue(422, 'UNPROCESSABLE_ENTITY', 'INSTRUMENT_DECLINED');
        makeCapture(o, o.outcome === 'pending' ? 'PENDING' : 'COMPLETED');
        o.status = 'COMPLETED';
        return answer(201, orderBody(o));
      });
      return r instanceof Response ? r : json(r.status, r.body);
    }

    m = /^\/v2\/payments\/captures\/([A-Z0-9]+)$/.exec(path);
    if (method === 'GET' && m) {
      const c = pp.captures.get(m[1]);
      return c ? json(200, c) : json(404, { name: 'RESOURCE_NOT_FOUND', details: [{ issue: 'INVALID_RESOURCE_ID' }] });
    }

    // Step 50: a refund. A repeated request id gets the refund as it was made, whatever has become of it since, and 200.
    m = /^\/v2\/payments\/captures\/([A-Z0-9]+)\/refund$/.exec(path);
    if (method === 'POST' && m) {
      const k = `refund\n${requestId}`, again = Boolean(requestId) && pp.requests.has(k), next = again ? null : pp.next.shift();
      const c = pp.captures.get(m[1]);
      const r = again ? pp.requests.get(k) : c ? makeRefund(c, JSON.parse(body || '{}'), next) : issue(404, 'RESOURCE_NOT_FOUND', 'INVALID_RESOURCE_ID');
      if (requestId && r.status < 500) pp.requests.set(k, r);
      if (next === 'hold') await new Promise((go) => { pp.held.push(go); });
      return json(again && r.status === 201 ? 200 : r.status, r.body);
    }
    m = /^\/v2\/payments\/refunds\/([A-Z0-9]+)$/.exec(path);
    if (method === 'GET' && m) {
      const r = pp.refunds.get(m[1]);
      return r ? json(200, refundBody(r)) : json(404, { name: 'RESOURCE_NOT_FOUND', details: [{ issue: 'INVALID_RESOURCE_ID' }] });
    }

    // Step 50: the webhook as it is set up at PayPal, for Check now.
    m = /^\/v1\/notifications\/webhooks\/([A-Za-z0-9_-]+)$/.exec(path);
    if (method === 'GET' && m) {
      const w = pp.webhook;
      if (w.gone || m[1] !== env.PAYPAL_WEBHOOK_ID) return json(404, { name: 'INVALID_RESOURCE_ID', message: 'Invalid webhook id' });
      return json(200, { id: m[1], url: w.url || `${siteOrigin()}/api/pay/webhook`, event_types: PAYPAL_EVENTS.filter((e) => !(w.without || []).includes(e)).map((name) => ({ name, status: 'ENABLED' })) });
    }

    if (method === 'POST' && path === '/v1/notifications/verify-webhook-signature') {
      let b = {};
      try {
        b = JSON.parse(body);
      } catch {
        // stays empty
      }
      const ok = b.transmission_sig === 'FAKE-VALID-SIGNATURE' && b.webhook_id === env.PAYPAL_WEBHOOK_ID;
      return json(200, { verification_status: ok ? 'SUCCESS' : 'FAILURE' });
    }
    return json(404, { name: 'RESOURCE_NOT_FOUND', details: [{ issue: 'INVALID_RESOURCE_ID' }] });
  }

  // What the stand-in for PayPal's approval page does: the person approves (choosing how the capture will go) or
  // cancels, and is sent back to the site as PayPal sends them. Answers { location }.
  function approve(token, outcome) {
    const o = pp.orders.get(String(token || ''));
    if (!o) return null;
    if (outcome === 'cancel') {
      const back = new URL(o.cancelUrl);
      back.searchParams.set('token', o.id);
      return { location: back.href };
    }
    if (o.status === 'PAYER_ACTION_REQUIRED' || o.status === 'APPROVED') {
      o.status = 'APPROVED';
      o.outcome = ['approve', 'pending', 'decline'].includes(outcome) ? outcome : 'approve';
    }
    const back = new URL(o.returnUrl);
    back.searchParams.set('token', o.id);
    back.searchParams.set('PayerID', 'FAKEPAYER01');
    return { location: back.href };
  }

  // ------------------------------------------------------------ the Bitcoin service (step 51)

  const bc = state.bitcoin;
  const bech = (n) => Array.from(randomBytes(n), (b) => 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'[b % 32]).join('');
  const isoIn = (ms) => new Date(Date.now() + ms).toISOString();

  // What lib/bitcoin/index.js asks of a service, with the service's own words for how a charge stands.
  function bitcoinStandIn(config) {
    const no = (status, issue) => ({ ok: false, status, issue, invoice: null });
    const refused = /^fake-refused/.test(config.key);
    const shut = () => (bc.down ? no(0, 'network_error') : refused ? no(401, 'unauthorized') : null);
    const said = (c) => ({ ok: true, status: 200, issue: null, invoice: invoiceOf(c) });
    return {
      async make(asked) {
        if (shut()) return shut();
        const c = {
          id: randomUUID(), orderId: asked.invoiceId, status: 'unpaid', amountCents: asked.amountCents, amountSats: satsFor(asked.amountCents, BITCOIN_RATE_CENTS),
          missingSats: null, network: null, expiresAt: isoIn(asked.minutes * 60_000), paidAt: null,
          lightningUntil: isoIn(600_000), // as OpenNode's: ten minutes, however long the charge itself is
          // as long as a real one, and nobody's: "standin" is in both, and neither has a checksum
          lightning: `lntb${asked.amountCents}standin${bech(270)}`, address: `tb1qstandin${bech(31)}`,
          asked: Object.keys(asked).sort(), minutes: asked.minutes, settle: config.settle, callbackUrl: asked.callbackUrl, key: config.key, held: null,
        };
        bc.charges.set(c.id, c);
        return said(c);
      },
      async read(id) {
        if (shut()) return shut();
        const c = bc.charges.get(id);
        if (!c) return no(404, 'not_found');
        if (c.status === 'unpaid' && Date.parse(c.expiresAt) <= Date.now()) c.status = 'expired';
        const answer = said(c);
        if (c.held) { Object.assign(c, c.held); c.held = null; }
        return answer;
      },
      notice: (text) => noticeId(text, config.key),
      check: async () => ({ ok: !shut(), refused: !bc.down && refused }),
    };
  }

  // What a person, or time, does to a charge. how: pay (Lightning: paid; on-chain: seen, then paid at the next 'pay'), seen,
  // short (cents of it came; rest: false when the service gives no way to send the rest), late (paid after it ran out),
  // expire, fail or refund, or dark (its Lightning invoice has ended, and nothing else). notify: last (the default: it has happened, and here is the notification), first (the service
  // says so before a read shows it: the change waits for the read after next), twice, or never.
  function pay({ id, how = 'pay', network, cents = 0, rest = true, notify = 'last' }) {
    const c = bc.charges.get(String(id || '')) || [...bc.charges.values()].at(-1);
    if (!c) return null;
    const net = network || c.network || 'lightning', now = new Date().toISOString();
    const to = {
      pay: { status: 'paid', network: net, paidAt: now, missingSats: null },
      late: { status: 'paid', network: 'onchain', paidAt: now, missingSats: null, expiresAt: isoIn(-60_000) },
      seen: { status: 'processing', network: 'onchain' },
      short: { status: 'underpaid', network: 'onchain', missingSats: c.amountSats - satsFor(cents, BITCOIN_RATE_CENTS), ...(rest ? {} : { address: null }) },
      expire: { status: 'expired', expiresAt: isoIn(-1000) },
      dark: { status: c.status, lightningUntil: isoIn(-1000) },
      fail: { status: 'failed' },
      refund: { status: 'refunded' },
    }[how];
    if (!to) return null;
    if (notify === 'first') c.held = to;
    else Object.assign(c, to);
    const form = new URLSearchParams({ id: c.id, callback_url: c.callbackUrl, status: to.status, order_id: c.orderId, price: String(c.amountSats),
      ...(to.missingSats ? { missing_amt: String(to.missingSats) } : {}), hashed_order: noticeHash(c.key, c.id) }).toString();
    return { id: c.id, notices: how === 'dark' ? [] : { never: [], twice: [form, form] }[notify] || [form] };
  }

  // ------------------------------------------------------------ Vercel Blob

  const blobUrl = (pathname) => `${FAKE_BLOB_ORIGIN}/${pathname}`;
  const blobType = (pathname) => (/\.jpe?g$/i.test(pathname) ? 'image/jpeg' : /\.mp4$/i.test(pathname) ? 'video/mp4' : /\.mov$/i.test(pathname) ? 'video/quicktime' : 'application/octet-stream');
  const pathOf = (urlOrPathname) => {
    const s = String(urlOrPathname || '');
    return s.startsWith(FAKE_BLOB_ORIGIN + '/') ? decodeURIComponent(s.slice(FAKE_BLOB_ORIGIN.length + 1)) : s;
  };
  const b64url = (s) => Buffer.from(s).toString('base64url');

  async function blob(url, method, headers, body) {
    if (!/^Bearer vercel_blob_rw_/.test(headers.get('authorization') || '')) {
      return json(403, { error: { code: 'forbidden', message: 'Access denied' } });
    }
    const path = url.pathname.replace(/\/+$/, '');
    if (method === 'POST' && path === '/api/blob/signed-token') {
      const b = JSON.parse(body || '{}');
      const scope = { storeId: `store_${FAKE_STORE_ID}`, pathname: b.pathname, operations: b.operations, validUntil: b.validUntil, maximumSizeInBytes: b.maximumSizeInBytes, allowedContentTypes: b.allowedContentTypes };
      return json(200, { delegationToken: `${b64url(JSON.stringify(scope))}.${b64url('fake-signature')}`, clientSigningToken: lower(32), validUntil: b.validUntil });
    }
    if (method === 'GET' && path === '/api/blob') {
      const pathname = pathOf(url.searchParams.get('url'));
      const f = state.blob.files.get(pathname);
      if (!f) return json(404, { error: { code: 'not_found', message: 'The requested blob does not exist' } });
      return json(200, {
        url: blobUrl(pathname), downloadUrl: `${blobUrl(pathname)}?download=1`, pathname, size: f.bytes.length,
        contentType: f.type, contentDisposition: 'inline', cacheControl: 'public, max-age=2592000', uploadedAt: f.at, etag: `"${f.etag}"`,
      });
    }
    if (method === 'POST' && path === '/api/blob/delete') {
      const b = JSON.parse(body || '{}');
      for (const u of b.urls || []) state.blob.files.delete(pathOf(u));
      return json(200, {});
    }
    return json(400, { error: { code: 'bad_request', message: 'Not handled by the fake' } });
  }

  // A file arriving through the presigned PUT, as the browser tests forward it. The scope the server signed is in
  // the URL; the fake checks the pathname, the type and the size against it, as the CDN does.
  function putFile(searchParams, bytes) {
    const pathname = searchParams.get('pathname');
    if (!pathname) return { status: 400, body: { error: { code: 'bad_request', message: 'pathname is missing' } } };
    const type = blobType(pathname);
    const delegation = searchParams.get('vercel-blob-delegation') || searchParams.get('delegation') || '';
    let scope = null;
    try {
      scope = JSON.parse(Buffer.from(delegation.split('.')[0], 'base64url').toString('utf8'));
    } catch {
      scope = null;
    }
    if (scope) {
      if (scope.pathname && scope.pathname !== pathname) return { status: 403, body: { error: { code: 'forbidden', message: 'pathname does not match' } } };
      if (Array.isArray(scope.allowedContentTypes) && !scope.allowedContentTypes.includes(type)) {
        return { status: 400, body: { error: { code: 'bad_request', message: `contentType ${type} is not allowed` } } };
      }
      if (Number.isFinite(scope.maximumSizeInBytes) && bytes.length > scope.maximumSizeInBytes) {
        return { status: 400, body: { error: { code: 'bad_request', message: 'the file length cannot be greater than the maximum' } } };
      }
    }
    state.blob.files.set(pathname, { bytes, type, at: new Date().toISOString(), etag: lower(16) });
    return { status: 200, body: { url: blobUrl(pathname), downloadUrl: `${blobUrl(pathname)}?download=1`, pathname, contentType: type, contentDisposition: 'inline' } };
  }

  // ------------------------------------------------------------ the wrapper

  const realFetch = globalThis.fetch;
  const passHosts = () => {
    const hosts = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
    try {
      hosts.add(new URL(env.SUPABASE_URL).hostname);
    } catch {
      // not set yet
    }
    return hosts;
  };

  // The database setting: off makes every request to the Supabase host fail as a stopped database would, without
  // touching the stack itself.
  let databaseDown = false;
  const supabaseOrigin = () => {
    try {
      return new URL(env.SUPABASE_URL).origin;
    } catch {
      return null;
    }
  };

  async function fakeFetch(input, init) {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (databaseDown && url.origin === supabaseOrigin()) throw new TypeError('fetch failed: the database is stopped (test setting)');
    const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    if (url.hostname === FAKE_HOSTS.resend) return resend(url, method, headers, await readBody(input, init));
    if (url.hostname === FAKE_HOSTS.paypal || url.hostname === FAKE_HOSTS.paypalLive) return paypal(url, method, headers, await readBody(input, init));
    if (url.hostname === FAKE_HOSTS.blob && url.pathname.startsWith('/api/blob')) return blob(url, method, headers, await readBody(input, init));
    // Editor Mode's link check (step 16): one host that answers and one whose pages are gone. No body is ever read.
    if (url.hostname === 'ok.links.example') return new Response(null, { status: 200 });
    if (url.hostname === 'missing.links.example') return new Response(null, { status: 404 });
    if (passHosts().has(url.hostname)) return realFetch(input, init);
    throw new TypeError(`fetch failed: ${url.hostname} is not reachable while the test fakes are on`);
  }

  function setting(name, on) {
    if (name === 'database') {
      databaseDown = !on;
      return;
    }
    // A preview deployment, as Vercel marks one: publishing the site document is refused (step 12).
    if (name === 'preview') {
      if (on) env.VERCEL_ENV = 'preview';
      else delete env.VERCEL_ENV;
      return;
    }
    for (const k of SETTING_VARS[name]) delete env[k];
    if (on) Object.assign(env, settingValues(name, siteOrigin(), on));
  }
  // Step 34: the photo store's size (MEDIA_STORAGE_MB, read on every call), so a test can show the storage meter's three
  // states. null puts back what it was when the fakes started.
  const storageAtStart = env.MEDIA_STORAGE_MB;
  function storageLimit(mb) {
    if (mb == null) {
      if (storageAtStart === undefined) delete env.MEDIA_STORAGE_MB;
      else env.MEDIA_STORAGE_MB = storageAtStart;
      return;
    }
    if (Number.isInteger(mb) && mb >= 0) env.MEDIA_STORAGE_MB = String(mb);
  }
  // Step 48: the time on New York's clocks that GET today answers for ("15:30", the day staying today), so a journey can
  // walk through an event's day; null for the real one. A handler takes Date.now as its clock when it is called, before
  // it waits for anything, so the clock is put back at once and nothing else in the server sees another time.
  let clock = null;
  function atClock(call) {
    if (clock === null) return call();
    const real = Date.now;
    const [hour, minute] = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
      .formatToParts(real()).filter((p) => p.type !== 'literal').map((p) => Number(p.value));
    const moved = (clock - hour * 60 - minute) * 60_000;
    Date.now = () => real() + moved;
    try {
      return call();
    } finally {
      Date.now = real;
    }
  }
  function setClock(hhmm) {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm ?? '');
    clock = m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  function settings() {
    return {
      clock,
      media_storage_mb: env.MEDIA_STORAGE_MB === undefined ? null : Number(env.MEDIA_STORAGE_MB),
      email: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM),
      paypal: Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET && env.PAYPAL_ENV),
      bitcoin: Boolean(env.OPENNODE_API_KEY && env.OPENNODE_ENV),
      blob: Boolean(env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID),
      database: !databaseDown,
      preview: env.VERCEL_ENV === 'preview',
    };
  }

  function reset() {
    state.emails.length = 0;
    state.resendKeys.clear();
    state.resendFailures.length = 0;
    pp.orders.clear();
    pp.captures.clear();
    pp.requests.clear();
    pp.charges = 0;
    pp.refunds.clear();
    pp.next.length = 0;
    pp.webhook = {};
    pp.held.splice(0).forEach((go) => go());
    bc.charges.clear();
    bc.down = false;
    state.blob.files.clear();
  }

  // What a test may read: no tokens, no secrets.
  function snapshot() {
    return {
      settings: settings(),
      emails: state.emails,
      paypal: {
        charges: pp.charges,
        orders: [...pp.orders.values()].map((o) => ({ id: o.id, status: o.status, amount: o.amount, custom_id: o.customId, captures: o.captureIds.map((id) => ({ id, status: pp.captures.get(id).status })) })),
        // keys: what the request's body held: nothing, or the amount
        refunds: [...pp.refunds.values()].map((r) => ({ id: r.id, capture: r.captureId, status: r.status, cents: r.cents, total: r.total, keys: r.keys })),
      },
      // asked: the names of what the site sent, and how long, how it settles and where to notify
      bitcoin: { charges: [...bc.charges.values()].map((c) => ({ id: c.id, order_id: c.orderId, status: c.status, cents: c.amountCents, sats: c.amountSats, asked: c.asked, minutes: c.minutes, settle: c.settle, callback: c.callbackUrl })) },
      blob: { files: [...state.blob.files.entries()].map(([pathname, f]) => ({ pathname, url: blobUrl(pathname), size: f.bytes.length, type: f.type })) },
    };
  }

  // /__fakes/paypal/refunds and /__fakes/paypal/webhook (step 50). Answers the refund it settled, as PayPal would send it.
  function refunds(b) {
    if (Array.isArray(b.next)) pp.next.push(...b.next.map(String));
    if (b.release) pp.held.splice(0).forEach((go) => go());
    const r = pp.refunds.get(String(b.id || ''));
    if (r && b.status) settleRefund(r, String(b.status));
    return { ok: true, refund: r ? refundBody(r) : null };
  }
  function webhookAt(b) {
    pp.webhook = b;
    return { ok: true };
  }

  return { state, bitcoinStandIn, pay, refunds, webhookAt, fakeFetch, realFetch, approve, putFile, setting, storageLimit, setClock, atClock, settings, reset, snapshot, blobFile: (p) => state.blob.files.get(p) };
}

// ---------------------------------------------------------------- the dev server's side

async function bodyOf(req, max = 200 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) throw Object.assign(new Error('too large'), { code: 'too_large' });
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function installFakes({ log = console, siteOrigin } = {}) {
  routeBlobThroughGlobalFetch();
  const fakes = createFakes({ siteOrigin });
  globalThis.fetch = fakes.fakeFetch;
  useStandIn(fakes.bitcoinStandIn);

  // On at start-up, so local work with `npm run dev:local` sees everything. Tests set what they need.
  for (const name of ['email', 'paypal', 'bitcoin', 'blob']) {
    if (process.env.SC_FAKES_DEFAULT !== 'off') fakes.setting(name, true);
  }

  // true when the request was one of ours.
  async function handle(req, res, url) {
    const p = url.pathname;
    try {
      if (p === '/__test/settings') {
        if (req.method === 'POST') {
          const b = JSON.parse((await bodyOf(req, 10_000)).toString('utf8') || '{}');
          for (const name of ['email', 'paypal', 'bitcoin', 'blob', 'database', 'preview']) if (typeof b[name] === 'boolean') fakes.setting(name, b[name]);
          if (PAYPAL_SETUPS.includes(b.paypal)) fakes.setting('paypal', b.paypal);
          if (BITCOIN_SETUPS.includes(b.bitcoin)) fakes.setting('bitcoin', b.bitcoin);
          if (Object.hasOwn(b, 'media_storage_mb')) fakes.storageLimit(b.media_storage_mb);
          if (Object.hasOwn(b, 'clock')) fakes.setClock(b.clock);
        }
        sendJson(res, 200, fakes.settings());
        return true;
      }
      // Step 28: the kit page, every component of public/look.css in one colour set (scripts/kit-page.mjs).
      if ((p === '/__test/kit' || p === '/__test/kit.css') && req.method === 'GET') {
        const { kitPage, kitCss, KIT_CSP } = await import('./kit-page.mjs');
        const css = p.endsWith('.css');
        res.writeHead(200, {
          'content-type': css ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          ...(css ? {} : { 'content-security-policy': KIT_CSP, 'x-robots-tag': 'noindex, nofollow' }),
        });
        res.end(css ? kitCss() : kitPage(url.searchParams.get('set') || 'dusk', { motion: url.searchParams.get('motion') !== 'off' }));
        return true;
      }
      if (p === '/__fakes/state' && req.method === 'GET') {
        sendJson(res, 200, fakes.snapshot());
        return true;
      }
      if (p === '/__fakes/reset' && req.method === 'POST') {
        fakes.reset();
        sendJson(res, 200, { ok: true });
        return true;
      }
      if (p === '/__fakes/resend/fail' && req.method === 'POST') {
        const b = JSON.parse((await bodyOf(req, 10_000)).toString('utf8') || '{}');
        fakes.state.resendFailures.push(...(Array.isArray(b.names) ? b.names.map(String) : []));
        sendJson(res, 200, { ok: true });
        return true;
      }
      if (p === '/__fakes/paypal/approve' && req.method === 'POST') {
        const b = JSON.parse((await bodyOf(req, 10_000)).toString('utf8') || '{}');
        const r = fakes.approve(b.token, b.outcome);
        sendJson(res, r ? 200 : 404, r || { error: 'no such order' });
        return true;
      }
      if ((p === '/__fakes/paypal/refunds' || p === '/__fakes/paypal/webhook') && req.method === 'POST') {
        const b = JSON.parse((await bodyOf(req, 10_000)).toString('utf8') || '{}');
        sendJson(res, 200, p.endsWith('refunds') ? fakes.refunds(b) : fakes.webhookAt(b));
        return true;
      }
      if (p === '/__fakes/bitcoin' && req.method === 'POST') {
        const b = JSON.parse((await bodyOf(req, 10_000)).toString('utf8') || '{}');
        if (typeof b.down === 'boolean') fakes.state.bitcoin.down = b.down;
        const r = b.how ? fakes.pay(b) : { ok: true };
        sendJson(res, r ? 200 : 404, r || { error: 'no such charge' });
        return true;
      }
      if (p === '/__fakes/blob/put' && (req.method === 'PUT' || req.method === 'POST')) {
        const r = fakes.putFile(url.searchParams, await bodyOf(req));
        // The browser tests send the presigned PUT (to vercel.com) on to here: answer as vercel.com would, with CORS.
        res.setHeader('access-control-allow-origin', '*');
        sendJson(res, r.status, r.body);
        return true;
      }
      if (p.startsWith('/__fakes/blob/file/') && (req.method === 'GET' || req.method === 'HEAD')) {
        const f = fakes.blobFile(decodeURIComponent(p.slice('/__fakes/blob/file/'.length)));
        if (!f) {
          res.writeHead(404, { 'content-type': 'text/plain' });
          res.end('The requested blob does not exist');
          return true;
        }
        sendBytes(req, res, {
          size: f.bytes.length, type: f.type, cacheControl: 'public, max-age=2592000',
          open: (start, end) => Readable.from([f.bytes.subarray(start, end + 1)]),
        });
        return true;
      }
    } catch (err) {
      log.error('fakes: request failed:', err?.code || err?.name || 'error');
      sendJson(res, 400, { error: 'bad request' });
      return true;
    }
    return false;
  }

  return { handle, fakes };
}
