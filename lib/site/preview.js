// Preview links for Editor Mode: a token that opens one version of the site document, drawn by api/page.js when the
// address carries ?preview=<token>. Pure apart from node:crypto.
//
//   v1.<version id>.<expires>.<signature>
//
// - expires is a time in Unix seconds;
// - the signature is HMAC-SHA256 over "v1.<id>.<expires>.<kind>", in base64url. The kind (frame or share) is signed
//   but not written, so a frame token cannot be passed off as a share one: verify() tries both;
// - the key is derived from SUPABASE_SECRET_KEY under its own label, as lib/ratelimit.js derives its own, so it is
//   never the secret key itself nor the rate limiter's key. Without SUPABASE_SECRET_KEY no token is made or accepted.
//
// A frame token (the Editor's own preview pane) lives 2 hours, a share token ("Copy a preview link") 24 hours. A token
// whose expiry is further ahead than its kind allows was not made here and is refused. Tokens are never logged.

import { createHmac, timingSafeEqual } from 'node:crypto';

export const LIFETIMES = Object.freeze({ frame: 2 * 60 * 60, share: 24 * 60 * 60 });
export const KINDS = Object.freeze(Object.keys(LIFETIMES));
const LABEL = 'sunset-circuit/site-preview/v1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHAPE = /^v1\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([1-9][0-9]{0,11})\.([A-Za-z0-9_-]{43})$/;
// A little slack for clocks that differ between function instances.
const SKEW = 60;

// The key, or null when there is no secret to derive it from.
export function previewKey(env = process.env) {
  const secret = String(env.SUPABASE_SECRET_KEY ?? '');
  if (!secret) return null;
  return createHmac('sha256', secret).update(LABEL).digest();
}

function sign(key, id, expires, kind) {
  return createHmac('sha256', key).update(`v1.${id}.${expires}.${kind}`).digest('base64url');
}

const nowSeconds = (now) => Math.floor((typeof now === 'function' ? now() : now ?? Date.now()) / 1000);

// A new token: { token, expires_at } with expires_at an ISO time. Throws a code when it cannot be made.
export function makeToken({ id, kind, key, now } = {}) {
  if (!key) { const e = new Error('preview_off'); e.code = 'preview_off'; throw e; }
  if (!UUID.test(String(id || ''))) { const e = new Error('invalid_id'); e.code = 'invalid_id'; throw e; }
  if (!KINDS.includes(kind)) { const e = new Error('invalid_kind'); e.code = 'invalid_kind'; throw e; }
  const expires = nowSeconds(now) + LIFETIMES[kind];
  return { token: `v1.${id}.${expires}.${sign(key, id, expires, kind)}`, expires_at: new Date(expires * 1000).toISOString() };
}

// What a token opens: { ok: true, id, kind, expires } or { ok: false, reason } with reason one of no_key, malformed,
// bad_signature, expired, too_long. The reason is a code for the logs; the visitor sees the same page for every one.
export function verifyToken(token, { key, now } = {}) {
  if (!key) return { ok: false, reason: 'no_key' };
  const m = SHAPE.exec(String(token ?? ''));
  if (!m) return { ok: false, reason: 'malformed' };
  const [, id, exp, sig] = m;
  const expires = Number(exp);
  // The signature's text is compared, not its decoded bytes: the last of base64url's 43 characters carries two unused
  // bits, so four spellings decode to the same bytes, and a token is only ever accepted exactly as it was made.
  const given = Buffer.from(sig, 'ascii');
  let kind = null;
  for (const k of KINDS) {
    const want = Buffer.from(sign(key, id, expires, k), 'ascii');
    if (want.length === given.length && timingSafeEqual(want, given)) kind = k;
  }
  if (!kind) return { ok: false, reason: 'bad_signature' };
  const t = nowSeconds(now);
  if (t >= expires) return { ok: false, reason: 'expired' };
  if (expires - t > LIFETIMES[kind] + SKEW) return { ok: false, reason: 'too_long' };
  return { ok: true, id, kind, expires };
}

// Where a version is previewed: the page's address with ?preview=. The home page and the gallery are framed at their
// own addresses; the pay page at /api/page?p=pay in the Editor's frame, because /pay may not be framed at all (its
// headers say DENY, for PayPal's sake), and at /pay when the link is shared.
export function previewPath(page, token, kind) {
  const t = encodeURIComponent(token);
  if (page === 'gallery') return `/gallery?preview=${t}`;
  if (page === 'pay') return kind === 'frame' ? `/api/page?p=pay&preview=${t}` : `/pay?preview=${t}`;
  return `/?preview=${t}`;
}
