// A small rate limiter for the public POST routes, the pay page and the portal's sign-in, backed by Postgres
// (public.rate_limit_hit). Server only.
//
// The key is an HMAC-SHA256 of the route, the client IP (or, for the per-address sign-in limit, the lower-case email
// address) and the UTC date, so no IP address or email address is ever stored and the same connection cannot be
// followed from one day to the next. The HMAC key is derived from SUPABASE_SECRET_KEY, so
// the stored hashes cannot be reversed by trying every IPv4 address. IPv6 clients are counted by their /64, the
// block one household or phone is given.
//
// If the limiter itself fails, the request goes through and a code is logged: a broken limiter must not stop sign-up.

import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { db } from './db.js';
import { errorResponse } from './http.js';

// Every limit in one place. The portal's two sign-in limits count every try, right or wrong, and also count the
// current-password check when someone changes their password.
export const RATE_LIMITS = Object.freeze({
  register: Object.freeze({ max: 20, windowSeconds: 600 }), // families at the beach share one Wi-Fi
  message: Object.freeze({ max: 6, windowSeconds: 600 }),
  login: Object.freeze({ max: 20, windowSeconds: 600 }), // per connection
  login_email: Object.freeze({ max: 10, windowSeconds: 900 }), // per email address, whoever is trying it
  // The pay page (step 7). Opening it, pressing Pay and coming back from PayPal, per connection. Generous enough for
  // a family paying several sign-ups on one Wi-Fi, small enough that pay tokens and order ids cannot be guessed.
  pay_info: Object.freeze({ max: 60, windowSeconds: 600 }),
  pay_start: Object.freeze({ max: 20, windowSeconds: 600 }),
  pay_capture: Object.freeze({ max: 30, windowSeconds: 600 }),
  // The pay page asking how its Bitcoin invoice stands (step 51), every 3 seconds: six people on one Wi-Fi at once.
  pay_status: Object.freeze({ max: 1200, windowSeconds: 600 }),
  // Editor Mode's link check (step 16), per staff member: each call asks other sites about up to 40 links.
  site_links: Object.freeze({ max: 10, windowSeconds: 600 }),
  // "Is PayPal ready?" (step 50), for the whole team at once: each check asks PayPal for a new token.
  paypal_check: Object.freeze({ max: 6, windowSeconds: 3600 }),
  // "Is Bitcoin ready?" (step 51), the same: each check asks the service, and looks at the open invoices again.
  bitcoin_check: Object.freeze({ max: 6, windowSeconds: 3600 }),
});

export const RATE_LIMIT_MESSAGE = 'Too many tries from this connection. Wait a few minutes and try again.';
export const RATE_LIMIT_EMAIL_MESSAGE = 'Too many tries for this email address. Wait 15 minutes and try again.';
const TIMEOUT_MS = 3000;

// The client IP as Vercel reports it. Vercel sets x-real-ip, x-vercel-forwarded-for and x-forwarded-for itself and
// overwrites whatever a client sends, so none of them can be spoofed on a deployment
// (vercel.com/docs/headers/request-headers). Locally under `vercel dev` they may be missing: then all callers share
// one key, "unknown".
export function clientIp(headers) {
  for (const name of ['x-real-ip', 'x-vercel-forwarded-for', 'x-forwarded-for']) {
    const v = (headers?.get?.(name) || '').split(',')[0].trim();
    if (v) return v;
  }
  return 'unknown';
}

function expandIpv6(ip) {
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const a = head ? head.split(':') : [];
  const b = ip.includes('::') && tail ? tail.split(':') : [];
  const missing = ip.includes('::') ? 8 - a.length - b.length : 0;
  return [...a, ...Array(Math.max(0, missing)).fill('0'), ...b].map((h) => h.padStart(4, '0'));
}

// What the limit counts: an IPv4 address as it is, an IPv6 address by its first 64 bits.
export function clientBucket(ip) {
  const v = String(ip ?? '').trim();
  if (isIP(v) === 6 && !v.includes('.')) return expandIpv6(v).slice(0, 4).join(':') + '::/64';
  return v || 'unknown';
}

export function utcDate(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

// 64 hex characters. Different for every route, subject and UTC day.
export function subjectKey({ route, subject, date, secret }) {
  return createHmac('sha256', secret).update(`${route}\n${subject}\n${date}`).digest('hex');
}

// The subject for a per-address limit: the address in lower case, trimmed.
export function emailSubject(email) {
  return 'email:' + String(email ?? '').trim().toLowerCase();
}

export function secretFromEnv(env = process.env) {
  return createHmac('sha256', String(env.SUPABASE_SECRET_KEY ?? '')).update('sunset-circuit/rate-limit/v1').digest();
}

function rpc(name, args) {
  return db().rpc(name, args).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
}

// Counts this request from this connection. { ok: true } to go ahead, or { ok: false, retryAfter } in seconds.
// deps: { rpc, now, secret, log } for tests.
export async function checkRateLimit(request, route, deps = {}) {
  return count(route, () => clientBucket(clientIp(request.headers)), deps);
}

// Counts one try against a subject other than the connection, such as an email address (see emailSubject).
export async function checkRateLimitFor(route, subject, deps = {}) {
  return count(route, () => String(subject), deps);
}

async function count(route, subjectOf, deps) {
  const limit = RATE_LIMITS[route];
  const log = deps.log || console;
  try {
    const key = subjectKey({
      route,
      subject: subjectOf(),
      date: utcDate(deps.now ? deps.now() : new Date()),
      secret: deps.secret ?? secretFromEnv(),
    });
    const { data, error } = await (deps.rpc || rpc)('rate_limit_hit', { p_key: key, p_limit: limit.max, p_window_seconds: limit.windowSeconds });
    if (error) throw error;
    if (data && data.allowed === false) {
      const s = Number(data.retry_after);
      return { ok: false, retryAfter: Number.isFinite(s) && s >= 1 ? Math.ceil(s) : limit.windowSeconds };
    }
    return { ok: true };
  } catch (err) {
    log.error(`ratelimit: ${route} check failed, request let through:`, err?.code || err?.name || 'error');
    return { ok: true };
  }
}

export function rateLimitedResponse(retryAfter, message = RATE_LIMIT_MESSAGE) {
  return errorResponse(429, 'rate_limited', message, null, { 'retry-after': String(retryAfter) });
}
