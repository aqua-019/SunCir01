// PayPal: the settings, the pay links, and the few REST calls the pay routes make. Server only.
//
// Paying online is off unless PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET and PAYPAL_ENV (sandbox or live) are all set.
// With it off nothing about paying online shows anywhere: no pay link in an email or on the sign-up screen, and the
// pay routes answer that online payment is not available.
//
// The calls follow PayPal's REST reference as checked in December 2026: the OpenAPI files in
// github.com/paypal/paypal-rest-api-specifications, and PayPal's REST docs as indexed by Context7. developer.paypal.com
// itself could not be reached from where this was written, so check anything surprising there:
//   POST /v1/oauth2/token                        Basic auth, grant_type=client_credentials; the token is reused until
//                                                a minute before expires_in runs out
//   POST /v2/checkout/orders                     intent CAPTURE, one purchase unit in USD, and
//                                                payment_source.paypal.experience_context (the top-level
//                                                application_context is deprecated). Answers 200 PAYER_ACTION_REQUIRED
//                                                with a payer-action link (or 201 CREATED with approve): either rel is
//                                                taken, as PayPal advises
//   GET  /v2/checkout/orders/{id}                the order as PayPal has it now
//   POST /v2/checkout/orders/{id}/capture        body {}, Prefer: return=representation for the capture id and fee.
//                                                201 first time, 200 for a repeated PayPal-Request-Id
//   GET  /v2/payments/captures/{id}              COMPLETED, REFUNDED (in full) or PARTIALLY_REFUNDED, ...
//   POST /v2/payments/captures/{id}/refund       (step 50) body {} for everything that is left, or { amount } for a
//                                                part. Prefer: return=representation for the status and the total
//                                                refunded so far. 201 first time, 200 for a repeated PayPal-Request-Id
//   GET  /v2/payments/refunds/{id}               a refund as it is now: PENDING, COMPLETED, FAILED or CANCELLED
//   GET  /v1/notifications/webhooks/{id}         (step 50) the webhook's own address and its events, for Check now
//   POST /v1/notifications/verify-webhook-signature
//                                                the five PAYPAL-* headers, our webhook id and the event exactly as
//                                                received: re-serialising a parsed body can fail verification, so the
//                                                raw text is spliced into the request body
// PayPal-Request-Id makes create and capture safe to repeat: PayPal keeps it for 6 hours and answers a repeat with the
// order as it is now. Ours are derived from the order's purpose (see requestIdFor), so a second press, a retry and
// the webhook all use the same one. A refund's is kept for up to 45 days, and answers with the refund as it was made:
// how it stands now is read from the refund itself.
//
// What is kept from PayPal's answers: ids, statuses, amounts, currency, PayPal's fee and times (orderOf, captureOf).
// Never the payer's name, email, address or account, never a whole body, never a token or the client secret.
// Logs carry the call, the HTTP status and PayPal's error code only.

import { createHash } from 'node:crypto';

export const PAYPAL_BASE = Object.freeze({
  sandbox: 'https://api-m.sandbox.paypal.com',
  live: 'https://api-m.paypal.com',
});
export const TIMEOUT_MS = Object.freeze({ token: 10000, create: 15000, get: 10000, capture: 20000, refund: 20000, verify: 10000, check: 8000 });
export const BRAND_NAME = 'Sunset Circuit';
export const PAY_TOKEN = /^[0-9a-f]{64}$/;
export const ORDER_ID = /^[A-Z0-9]{1,36}$/;
const ISSUE = /^[A-Z0-9_]{1,64}$/;
const TOKEN_MARGIN_MS = 60 * 1000;

const clean = (v) => String(v ?? '').trim();

// { configured, env, clientId, clientSecret, webhookId, base }. env is 'sandbox' or 'live' when configured, else null.
export function paypalConfig(env = process.env) {
  const clientId = clean(env.PAYPAL_CLIENT_ID);
  const clientSecret = clean(env.PAYPAL_CLIENT_SECRET);
  const mode = clean(env.PAYPAL_ENV).toLowerCase();
  const name = mode === 'sandbox' || mode === 'live' ? mode : null;
  const configured = Boolean(clientId && clientSecret && name);
  return {
    configured,
    env: configured ? name : null,
    clientId,
    clientSecret,
    webhookId: clean(env.PAYPAL_WEBHOOK_ID),
    base: configured ? PAYPAL_BASE[name] : null,
  };
}

// What /api/health shows: a boolean and the environment, never a value.
export function paypalHealth(env = process.env) {
  const c = paypalConfig(env);
  return { configured: c.configured, env: c.env };
}

// SITE_URL as an origin for links in emails, such as https://suncirc.vercel.app. https only (http for localhost).
// null when unset or not a usable address: then emails carry no pay link.
export function siteUrl(env = process.env) {
  const raw = clean(env.SITE_URL);
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
    if (u.username || u.password) return null;
    return u.origin;
  } catch {
    return null;
  }
}

// The link an email carries: <SITE_URL>/pay#<pay token>. null unless paying online is on and SITE_URL is set.
export function payLink(token, env = process.env) {
  if (!paypalConfig(env).configured) return null;
  const site = siteUrl(env);
  if (!site || !PAY_TOKEN.test(String(token ?? ''))) return null;
  return `${site}/pay#${token}`;
}

// 3000 -> "30.00". Integer cents only.
export function centsToValue(cents) {
  const c = Number(cents);
  if (!Number.isInteger(c) || c < 0) throw new RangeError('cents must be a whole number');
  return `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, '0')}`;
}

// "30.00" -> 3000, "30" -> 3000, "30.5" -> 3050. null for anything else (negative, more than two decimals, not text).
export function valueToCents(value) {
  const m = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(String(value ?? '').trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] || '0').padEnd(2, '0'));
}

// A PayPal-Request-Id: the same purpose always gives the same id, in UUID form (36 characters, within every limit
// PayPal documents). parts are, for example, ['order', 'live', <registration id>, 2] or ['capture', 'live', <order id>].
export function requestIdFor(...parts) {
  const h = createHash('sha256').update(['sunset-circuit/paypal/v1', ...parts].join('\n')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// ---------------------------------------------------------------- what is kept from PayPal's answers

function money(m) {
  if (!m || typeof m !== 'object') return { cents: null, currency: null };
  const currency = /^[A-Z]{3}$/.test(String(m.currency_code ?? '')) ? m.currency_code : null;
  return { cents: valueToCents(m.value), currency };
}

const idOf = (v) => (typeof v === 'string' && ORDER_ID.test(v) ? v : null);
const statusOf = (v) => (typeof v === 'string' && /^[A-Z_]{1,40}$/.test(v) ? v : null);
const timeOf = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

// The last path segment of a link with this rel, when it is an id: links up to the order or the capture.
export function linkedId(links, rel, kind) {
  if (!Array.isArray(links)) return null;
  for (const l of links) {
    if (l && l.rel === rel && typeof l.href === 'string') {
      const m = new RegExp(`/${kind}/([A-Z0-9]{1,36})/?$`).exec(l.href);
      if (m) return m[1];
    }
  }
  return null;
}

// A link we may send a person to: https on paypal.com.
function approveLink(links) {
  if (!Array.isArray(links)) return null;
  for (const rel of ['payer-action', 'approve']) {
    const l = links.find((x) => x && x.rel === rel && typeof x.href === 'string');
    if (!l) continue;
    try {
      const u = new URL(l.href);
      if (u.protocol === 'https:' && (u.hostname === 'paypal.com' || u.hostname.endsWith('.paypal.com'))) return u.href;
    } catch {
      // not a link
    }
  }
  return null;
}

// A capture: { id, status, amountCents, currency, feeCents, createTime, orderId, customId }.
export function captureOf(c) {
  if (!c || typeof c !== 'object') return null;
  const amount = money(c.amount);
  const fee = money(c.seller_receivable_breakdown?.paypal_fee);
  return {
    id: idOf(c.id),
    status: statusOf(c.status),
    amountCents: amount.cents,
    currency: amount.currency,
    feeCents: fee.cents,
    createTime: timeOf(c.create_time) || timeOf(c.update_time),
    orderId: idOf(c.supplementary_data?.related_ids?.order_id) || linkedId(c.links, 'up', 'orders'),
    customId: typeof c.custom_id === 'string' ? c.custom_id.slice(0, 255) : null,
  };
}

// An order: { id, status, approveUrl, amountCents, currency, customId, captures }.
export function orderOf(o) {
  if (!o || typeof o !== 'object') return null;
  const pu = Array.isArray(o.purchase_units) ? o.purchase_units[0] : null;
  const amount = money(pu?.amount);
  const captures = Array.isArray(pu?.payments?.captures) ? pu.payments.captures.map(captureOf).filter((c) => c?.id) : [];
  return {
    id: idOf(o.id),
    status: statusOf(o.status),
    approveUrl: approveLink(o.links),
    amountCents: amount.cents,
    currency: amount.currency,
    customId: typeof pu?.custom_id === 'string' ? pu.custom_id.slice(0, 255) : null,
    captures,
  };
}

// A refund, from PayPal's answer or a PAYMENT.CAPTURE.REFUNDED event:
// { id, status, amountCents, currency, totalRefundedCents, captureId }. The total is of everything refunded from the capture.
export function refundOf(r) {
  if (!r || typeof r !== 'object') return null;
  const amount = money(r.amount);
  const total = money(r.seller_payable_breakdown?.total_refunded_amount);
  return {
    id: idOf(r.id),
    status: statusOf(r.status),
    amountCents: amount.cents,
    currency: amount.currency,
    totalRefundedCents: total.cents,
    captureId: linkedId(r.links, 'up', 'captures'),
  };
}

// PayPal's error code, from { name, details: [{ issue }] }: the issue when there is one, else the name.
function issueOf(data) {
  const issue = Array.isArray(data?.details) ? data.details.find((d) => d && ISSUE.test(String(d.issue ?? '')))?.issue : null;
  if (issue) return issue;
  return ISSUE.test(String(data?.name ?? '')) ? data.name : null;
}

// ---------------------------------------------------------------- the client

// Tokens are kept per client id and environment while the function instance lives.
const tokenCache = new Map();

// deps: { fetch, now, log, cache } for tests.
export function paypalClient(config, deps = {}) {
  const fetchFn = deps.fetch || globalThis.fetch;
  const now = deps.now || Date.now;
  const log = deps.log || console;
  const cache = deps.cache || tokenCache;
  const cacheKey = `${config.env}\n${config.clientId}`;

  async function send(what, url, init, timeoutMs) {
    let res;
    try {
      res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      const issue = err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'timeout' : 'network_error';
      log.warn(`paypal: ${what} ${issue}`);
      return { ok: false, status: 0, issue, data: null };
    }
    let data = null;
    try {
      const text = await res.text();
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (res.ok) return { ok: true, status: res.status, issue: null, data };
    const issue = issueOf(data) || `http_${res.status}`;
    log.warn(`paypal: ${what} ${res.status} ${issue}`);
    return { ok: false, status: res.status, issue, data: null };
  }

  async function accessToken(fresh = false, timeoutMs = TIMEOUT_MS.token) {
    const hit = cache.get(cacheKey);
    if (!fresh && hit && hit.until > now()) return { ok: true, token: hit.token };
    const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
    const r = await send('token', `${config.base}/v1/oauth2/token`, {
      method: 'POST',
      headers: { authorization: `Basic ${basic}`, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: 'grant_type=client_credentials',
    }, timeoutMs);
    const token = r.ok && typeof r.data?.access_token === 'string' ? r.data.access_token : null;
    if (!token) return { ok: false, status: r.status, issue: r.issue || 'no_token' };
    const life = Number(r.data.expires_in) > 0 ? Number(r.data.expires_in) * 1000 : 5 * 60 * 1000;
    cache.set(cacheKey, { token, until: now() + Math.max(life - TOKEN_MARGIN_MS, 0) });
    return { ok: true, token };
  }

  // One authorised call. A 401 means the token was revoked or ran out early: get a new one and try once more.
  async function call(what, method, path, { body, requestId, prefer, timeoutMs }) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const t = await accessToken(attempt > 1);
      if (!t.ok) return { ok: false, status: t.status, issue: t.issue, data: null };
      const headers = { authorization: `Bearer ${t.token}`, accept: 'application/json' };
      if (body !== undefined) headers['content-type'] = 'application/json';
      if (requestId) headers['paypal-request-id'] = requestId;
      if (prefer) headers.prefer = prefer;
      const r = await send(what, `${config.base}${path}`, { method, headers, body }, timeoutMs);
      if (r.status === 401 && attempt === 1) continue;
      return r;
    }
    return { ok: false, status: 401, issue: 'unauthorized', data: null };
  }

  return {
    // { amountCents, description, customId, returnUrl, cancelUrl, requestId } -> { ok, status, issue, order }
    async createOrder(o) {
      const body = JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{
          custom_id: o.customId,
          description: String(o.description ?? '').slice(0, 127),
          amount: { currency_code: 'USD', value: centsToValue(o.amountCents) },
        }],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: BRAND_NAME,
              locale: 'en-US',
              shipping_preference: 'NO_SHIPPING',
              user_action: 'PAY_NOW',
              payment_method_preference: 'IMMEDIATE_PAYMENT_REQUIRED',
              // PayPal's page opens on paying by card, for people without an account, with signing in beside it (step 50).
              // It does so only where the account allows it: docs/paypal-turn-on.md, "PayPal account optional".
              landing_page: 'GUEST_CHECKOUT',
              return_url: o.returnUrl,
              cancel_url: o.cancelUrl,
            },
          },
        },
      });
      const r = await call('create', 'POST', '/v2/checkout/orders', {
        body, requestId: o.requestId, prefer: 'return=minimal', timeoutMs: TIMEOUT_MS.create,
      });
      return { ok: r.ok, status: r.status, issue: r.issue, order: r.ok ? orderOf(r.data) : null };
    },

    // -> { ok, status, issue, order }
    async getOrder(id) {
      const r = await call('get order', 'GET', `/v2/checkout/orders/${encodeURIComponent(id)}`, { timeoutMs: TIMEOUT_MS.get });
      return { ok: r.ok, status: r.status, issue: r.issue, order: r.ok ? orderOf(r.data) : null };
    },

    // -> { ok, status, issue, order } with order.captures
    async captureOrder(id, requestId) {
      const r = await call('capture', 'POST', `/v2/checkout/orders/${encodeURIComponent(id)}/capture`, {
        body: '{}', requestId, prefer: 'return=representation', timeoutMs: TIMEOUT_MS.capture,
      });
      return { ok: r.ok, status: r.status, issue: r.issue, order: r.ok ? orderOf(r.data) : null };
    },

    // -> { ok, status, issue, capture }
    async getCapture(id) {
      const r = await call('get capture', 'GET', `/v2/payments/captures/${encodeURIComponent(id)}`, { timeoutMs: TIMEOUT_MS.get });
      return { ok: r.ok, status: r.status, issue: r.issue, capture: r.ok ? captureOf(r.data) : null };
    },

    // Sends money back (step 50). amountCents: a part, or null for everything that is left. Nothing about the person and
    // no note to them goes with it. -> { ok, status, issue, refund }; status 200 is an earlier press's answer again.
    async refundCapture(id, amountCents, requestId) {
      const body = amountCents == null ? '{}' : JSON.stringify({ amount: { currency_code: 'USD', value: centsToValue(amountCents) } });
      const r = await call('refund', 'POST', `/v2/payments/captures/${encodeURIComponent(id)}/refund`, {
        body, requestId, prefer: 'return=representation', timeoutMs: TIMEOUT_MS.refund,
      });
      return { ok: r.ok, status: r.status, issue: r.issue, refund: r.ok ? refundOf(r.data) : null };
    },

    // -> { ok, status, issue, refund }
    async getRefund(id) {
      const r = await call('get refund', 'GET', `/v2/payments/refunds/${encodeURIComponent(id)}`, { timeoutMs: TIMEOUT_MS.get });
      return { ok: r.ok, status: r.status, issue: r.issue, refund: r.ok ? refundOf(r.data) : null };
    },

    // Whether PayPal takes the id and the secret (step 50): a new token, never the one in hand. -> { ok, refused }
    async checkKeys() {
      const t = await accessToken(true, TIMEOUT_MS.check);
      return { ok: t.ok, refused: !t.ok && (t.status === 401 || t.status === 400) };
    },

    // The webhook as it is set up at PayPal. -> { ok, status, issue, webhook: { url, events: [names] } }
    async getWebhook(id) {
      const r = await call('get webhook', 'GET', `/v1/notifications/webhooks/${encodeURIComponent(id)}`, { timeoutMs: TIMEOUT_MS.check });
      const events = Array.isArray(r.data?.event_types) ? r.data.event_types.map((e) => String(e?.name ?? '')) : [];
      return { ok: r.ok, status: r.status, issue: r.issue, webhook: r.ok ? { url: String(r.data?.url ?? ''), events } : null };
    },

    // headers: the request's Headers; rawBody: the event exactly as received. -> { ok, status, issue, verified }
    async verifyWebhook(headers, rawBody) {
      const head = JSON.stringify({
        auth_algo: headers.get('paypal-auth-algo') || '',
        cert_url: headers.get('paypal-cert-url') || '',
        transmission_id: headers.get('paypal-transmission-id') || '',
        transmission_sig: headers.get('paypal-transmission-sig') || '',
        transmission_time: headers.get('paypal-transmission-time') || '',
        webhook_id: config.webhookId,
      });
      const body = `${head.slice(0, -1)},"webhook_event":${rawBody}}`;
      const r = await call('verify webhook', 'POST', '/v1/notifications/verify-webhook-signature', {
        body, timeoutMs: TIMEOUT_MS.verify,
      });
      return { ok: r.ok, status: r.status, issue: r.issue, verified: r.ok && r.data?.verification_status === 'SUCCESS' };
    },
  };
}
