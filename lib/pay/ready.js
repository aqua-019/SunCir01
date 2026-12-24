// Is PayPal ready? (step 50): one line for each part of paying online, from the settings alone (readyLines) and then from
// what PayPal says of them (checkPayPal, behind the portal's POST payments/check). Every line is a code, yes, no or not
// known, and the names of what is missing: never a key, a part of one, an id or PayPal's own words. The words for the
// codes are the portal's (public/admin/paypal.js), the guide is docs/paypal-turn-on.md.
//
// A line: { part, ok, code, missing? }. ok: true, false, or null for not known (not asked yet, PayPal did not answer, or
// it does not apply here). The mode's says too which one belongs where the site is running: want, live or sandbox.
//   built    ready
//   keys     missing (names) | set | accepted | refused | unreachable
//   mode     missing | unknown | fits | sandbox_on_live | live_on_preview
//   webhook  missing | set | waiting (the keys come first) | ready | ready_preview (Vercel's sign-in may be in the way) | not_found | other_address | events (names) | unreachable
//   links    on | missing (SITE_URL) | email_off | preview (nothing is emailed from one)

import { emailConfig } from '../email.js';
import { siteOrigins } from '../admin/origin.js';
import { paypalConfig, siteUrl } from '../paypal.js';

export const WEBHOOK_PATH = '/api/pay/webhook';
// docs/paypal.md, "Webhook events": the ones the webhook handles, so the ones PayPal must send.
export const WEBHOOK_EVENTS = Object.freeze([
  'CHECKOUT.ORDER.APPROVED', 'CHECKOUT.ORDER.COMPLETED', 'CHECKOUT.PAYMENT-APPROVAL.REVERSED',
  'PAYMENT.CAPTURE.COMPLETED', 'PAYMENT.CAPTURE.PENDING', 'PAYMENT.CAPTURE.DENIED', 'PAYMENT.CAPTURE.DECLINED',
  'PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.REVERSED', 'PAYMENT.REFUND.PENDING', 'PAYMENT.REFUND.FAILED',
  'CUSTOMER.DISPUTE.CREATED', 'CUSTOMER.DISPUTE.UPDATED',
]);

const text = (v) => String(v ?? '').trim();
const isLive = (env) => env.VERCEL_ENV === 'production';
const isPreview = (env) => env.VERCEL_ENV === 'preview';
const host = (v) => (/^[a-z0-9.-]+$/i.test(text(v)) ? `https://${text(v).toLowerCase()}` : null);

function modeLine(env) {
  const raw = text(env.PAYPAL_ENV).toLowerCase();
  const line = (ok, code) => ({ part: 'mode', ok, code, want: isLive(env) ? 'live' : 'sandbox' });
  if (!raw) return line(false, 'missing');
  if (raw !== 'live' && raw !== 'sandbox') return line(false, 'unknown');
  if (raw === 'live') return isLive(env) ? line(true, 'fits') : line(false, 'live_on_preview');
  return isLive(env) ? line(false, 'sandbox_on_live') : line(true, 'fits');
}

function linksLine(env) {
  const line = (ok, code) => ({ part: 'links', ok, code });
  const site = siteUrl(env);
  const email = emailConfig(env).configured;
  if (site && email) return line(true, 'on');
  if (isPreview(env)) return line(null, 'preview');
  return line(false, site ? 'email_off' : 'missing');
}

/** What the settings alone say. */
export function readyLines(env = process.env) {
  const c = paypalConfig(env);
  const missing = [['PAYPAL_CLIENT_ID', c.clientId], ['PAYPAL_CLIENT_SECRET', c.clientSecret]].filter(([, v]) => !v).map(([name]) => name);
  return [
    { part: 'built', ok: true, code: 'ready' },
    missing.length ? { part: 'keys', ok: false, code: 'missing', missing } : { part: 'keys', ok: null, code: 'set' },
    modeLine(env),
    !c.webhookId ? { part: 'webhook', ok: false, code: 'missing' } : { part: 'webhook', ok: null, code: c.configured ? 'set' : 'waiting' },
    linksLine(env),
  ];
}

/**
 * All of them in one word, for the one line on "How the site is set up" and the card's own heading:
 *   waiting  no key has been set yet
 *   not_yet  something is missing or wrong
 *   set      everything is set, and PayPal has not been asked (or did not answer)
 *   ready    PayPal takes the keys and sends its notifications here
 * The links in emails do not count: people pay from the page they sign up on, with email off too.
 */
export function readyState(all) {
  const lines = all.filter((l) => l.part !== 'links');
  if (lines.some((l) => l.ok === false)) return lines.some((l) => l.part === 'keys' && l.missing?.length === 2) ? 'waiting' : 'not_yet';
  return lines.every((l) => l.ok) ? 'ready' : 'set';
}

// The addresses that are this site: the one asked for, and the ones Vercel and SITE_URL give. A preview is not the live
// site, so the live site's addresses do not count there. Nor do one deployment's or the branch's on the live site: they
// can be behind Vercel's sign-in, and a deployment's stays with that deployment after the next one.
function ourOrigins(request, env) {
  const own = siteOrigins(request);
  const made = [host(env.VERCEL_BRANCH_URL), host(env.VERCEL_URL)].filter(Boolean);
  const more = isPreview(env) ? made : isLive(env) ? [siteUrl(env), host(env.VERCEL_PROJECT_PRODUCTION_URL)] : [siteUrl(env), ...made];
  if (isLive(env)) for (const v of made) own.delete(v);
  for (const v of more) if (v) own.add(v.toLowerCase());
  return own;
}

/** Where PayPal's notifications must go: the site's own address, and on a preview the branch's, which stays the same. */
export function webhookAddress(request, env = process.env) {
  const asked = [...siteOrigins(request)].at(-1) || '';
  const home = isPreview(env) ? host(env.VERCEL_BRANCH_URL) : siteUrl(env) || (isLive(env) ? host(env.VERCEL_PROJECT_PRODUCTION_URL) : null);
  return `${home || asked}${WEBHOOK_PATH}`;
}

function webhookLine(r, origins, preview) {
  const line = (ok, code, missing) => ({ part: 'webhook', ok, code, ...(missing?.length ? { missing } : {}) });
  if (!r.ok) return r.status === 404 || r.status === 400 ? line(false, 'not_found') : line(null, 'unreachable');
  const names = new Set(r.webhook.events);
  const missing = names.has('*') ? [] : WEBHOOK_EVENTS.filter((e) => !names.has(e));
  let here = false;
  let pass = false;
  try {
    const u = new URL(r.webhook.url); // a preview's may carry Vercel's bypass secret after the ?: only the address is compared
    here = origins.has(u.origin.toLowerCase()) && u.pathname.replace(/\/$/, '') === WEBHOOK_PATH;
    pass = u.searchParams.has('x-vercel-protection-bypass');
  } catch {
    // not an address
  }
  return !here ? line(false, 'other_address', missing) : missing.length ? line(false, 'events', missing) : line(true, preview && !pass ? 'ready_preview' : 'ready');
}

/** The lines again, with what PayPal says: whether it takes the keys, and how its webhook is set up. */
export async function checkPayPal({ env, request, paypal }) {
  const lines = readyLines(env);
  const c = paypalConfig(env);
  if (!c.configured) return lines;
  const put = (line) => { lines[lines.findIndex((l) => l.part === line.part)] = line; };
  const k = await paypal.checkKeys();
  put({ part: 'keys', ok: k.ok ? true : k.refused ? false : null, code: k.ok ? 'accepted' : k.refused ? 'refused' : 'unreachable' });
  if (!c.webhookId) return lines;
  if (!k.ok) put({ part: 'webhook', ok: null, code: 'waiting' });
  else put(webhookLine(await paypal.getWebhook(c.webhookId), ourOrigins(request, env), isPreview(env)));
  return lines;
}
