// Fakes for the three outside services, for the dev server under SC_FAKES=1 only. Never deployed, never imported by
// anything under api/, lib/ or public/.
//
// The process's fetch is wrapped. Requests to these hosts are answered here, in the shapes the real services use:
//   api.resend.com                 POST /emails: kept (from, to, subject, text, html, attachments, the idempotency
//                                  key), answered with an id. The same idempotency key answers the first id again, as Resend does.
//   api-m.sandbox.paypal.com       the token, orders, capture, captures and webhook verification. An order waits for
//                                  "approval" (POST /__fakes/paypal/approve, which the browser tests call from their
//                                  stand-in for PayPal's approval page), which also says how its capture goes:
//                                  approve (COMPLETED), pending (PENDING) or decline (422 INSTRUMENT_DECLINED). The
//                                  same PayPal-Request-Id answers the first result again, so nothing is captured twice.
//   vercel.com/api/blob            signed-token, head and delete, for the store named in BLOB_READ_WRITE_TOKEN. Files
//                                  arrive through POST /__fakes/blob/put (the browser tests forward the presigned PUT
//                                  there) and are kept in memory, so head() tells the truth.
//   ok.links.example               Editor Mode's link check (step 16): 200 to anything. missing.links.example: 404.
// Requests to the Supabase host (SUPABASE_URL) and to loopback go through. Every other host is refused with a
// TypeError, as a network failure would be, so no test can reach a real service.
//
// /__fakes/* (what the fakes saw, PayPal's approval, Blob's files) and /__test/settings (email, PayPal and Blob on or
// off, the database reachable or not, VERCEL_ENV=preview or not, and from step 34 MEDIA_STORAGE_MB) and /__test/kit?set=<id>[&motion=off] (step 28:
// the kit page, scripts/kit-page.mjs) are added to the dev server. Settings are the environment variables the code
// already reads, set to fake values: nothing about them is secret, and none of them works anywhere real.

import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { Readable } from 'node:stream';
import { sendBytes } from './serve-bytes.mjs';

export const FAKE_HOSTS = Object.freeze({
  resend: 'api.resend.com',
  paypal: 'api-m.sandbox.paypal.com',
  blob: 'vercel.com',
});
export const PAYPAL_APPROVAL_HOST = 'www.sandbox.paypal.com';
export const FAKE_STORE_ID = 'fakestore';
export const FAKE_BLOB_ORIGIN = `https://${FAKE_STORE_ID}.public.blob.vercel-storage.com`;

// Addresses the fakes use. A .local domain is not on the code's list of reserved test addresses (so a pass email to it
// is really "sent", to the Resend fake) and can never receive mail on the internet.
export const FAKE_DOMAIN = 'e2e.sunset-circuit.local';

const alnum = (n) => Array.from(randomBytes(n), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
const lower = (n) => Array.from(randomBytes(n), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

// What /__test/settings turns on and off. Values are fake; turning a service off deletes its variables.
export function settingValues(name, siteOrigin) {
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
        PAYPAL_CLIENT_SECRET: `fake-secret-${lower(24)}`,
        PAYPAL_ENV: 'sandbox',
        PAYPAL_WEBHOOK_ID: `FAKEWEBHOOK${alnum(8)}`,
        SITE_URL: siteOrigin,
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
    paypal: { tokens: new Set(), orders: new Map(), captures: new Map(), requests: new Map(), charges: 0 },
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

  const PAYPAL_API = `https://${FAKE_HOSTS.paypal}`;
  const pp = state.paypal;

  function orderBody(o, full = true) {
    const links = [
      { href: `${PAYPAL_API}/v2/checkout/orders/${o.id}`, rel: 'self', method: 'GET' },
    ];
    if (o.status === 'PAYER_ACTION_REQUIRED') {
      links.push({ href: `https://${PAYPAL_APPROVAL_HOST}/checkoutnow?token=${o.id}`, rel: 'payer-action', method: 'GET' });
    }
    if (o.status === 'APPROVED') links.push({ href: `${PAYPAL_API}/v2/checkout/orders/${o.id}/capture`, rel: 'capture', method: 'POST' });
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
        { href: `${PAYPAL_API}/v2/payments/captures/${id}`, rel: 'self', method: 'GET' },
        { href: `${PAYPAL_API}/v2/checkout/orders/${o.id}`, rel: 'up', method: 'GET' },
      ],
    };
    if (status === 'PENDING') c.status_details = { reason: 'PENDING_REVIEW' };
    pp.captures.set(id, c);
    o.captureIds.push(id);
    if (status === 'COMPLETED' || status === 'PENDING') pp.charges++;
    return c;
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
      if (!/^Basic /.test(headers.get('authorization') || '')) return json(401, { error: 'invalid_client' });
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
    if (url.hostname === FAKE_HOSTS.paypal) return paypal(url, method, headers, await readBody(input, init));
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
    if (on) Object.assign(env, settingValues(name, siteOrigin()));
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
      },
      blob: { files: [...state.blob.files.entries()].map(([pathname, f]) => ({ pathname, url: blobUrl(pathname), size: f.bytes.length, type: f.type })) },
    };
  }

  return { state, fakeFetch, realFetch, approve, putFile, setting, storageLimit, setClock, atClock, settings, reset, snapshot, blobFile: (p) => state.blob.files.get(p) };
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

  // On at start-up, so local work with `npm run dev:local` sees everything. Tests set what they need.
  for (const name of ['email', 'paypal', 'blob']) {
    if (process.env.SC_FAKES_DEFAULT !== 'off') fakes.setting(name, true);
  }

  // true when the request was one of ours.
  async function handle(req, res, url) {
    const p = url.pathname;
    try {
      if (p === '/__test/settings') {
        if (req.method === 'POST') {
          const b = JSON.parse((await bodyOf(req, 10_000)).toString('utf8') || '{}');
          for (const name of ['email', 'paypal', 'blob', 'database', 'preview']) if (typeof b[name] === 'boolean') fakes.setting(name, b[name]);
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
