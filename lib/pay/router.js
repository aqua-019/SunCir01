// The pay routes' dispatcher: every /api/pay/<route> request comes through handlePay, from api/pay.js.
//
// For each request, in this order:
//   1. The route name: the "route" query parameter the vercel.json rewrite adds, or else the path after /api/pay/.
//      Unknown names answer 404; a known name with the wrong method answers 405.
//   2. info, start, capture, bitcoin/start and bitcoin/status are the pay page's own calls: they must come from this site and say they are JSON
//      (lib/admin/origin.js, the same check as the portal's POSTs), then pass the rate limit (lib/ratelimit.js), then
//      the JSON body is read (10 KB at most) and must be an object.
//   3. webhook is PayPal's: no origin check and no rate limit. Its handler verifies every event with PayPal before
//      it reads anything from it. bitcoin/webhook is the Bitcoin service's: its handler checks the notification's hash and
//      then reads the charge itself.
// Every answer is JSON with Cache-Control: no-store.
//
// deps (all injectable for tests): { store, paypal(config), bitcoin(config), limit, env, now, log }. paypal(config) makes
// the PayPal client and bitcoin(config) the Bitcoin service's; a test passes stand-ins, so no route ever needs either to
// be tested.

import { errorResponse, readJsonBody, codeOf } from '../http.js';
import { isPlainObject } from '../fields.js';
import { checkRateLimit, rateLimitedResponse } from '../ratelimit.js';
import { paypalConfig, paypalClient } from '../paypal.js';
import { bitcoinClient } from '../bitcoin/index.js';
import { bitcoinOf } from './bitcoin.js';
import { checkPost } from '../admin/origin.js';
import { payStore } from './store.js';
import { PAY_ROUTES, CROSS_ORIGIN_PAY } from './routes.js';

export function payDeps(env = process.env) {
  return {
    store: payStore(),
    paypal: (config) => paypalClient(config),
    bitcoin: (config) => bitcoinClient(config),
    limit: (request, route) => checkRateLimit(request, route),
    env,
    now: Date.now,
    log: console,
  };
}

// "capture" from /api/pay?route=capture or from /api/pay/capture. Lower case; '' when there is none.
export function routeName(url) {
  const q = url.searchParams.get('route');
  let raw = q;
  if (!raw) {
    const m = /^\/api\/pay(?:\/(.*))?$/.exec(url.pathname);
    raw = m ? m[1] || '' : '';
  }
  return String(raw).split('/').filter(Boolean).join('/').toLowerCase();
}

async function dispatch(request, deps) {
  const url = new URL(request.url);
  const name = routeName(url);
  const key = `${request.method} ${name}`;
  const route = PAY_ROUTES[key];
  if (!route) {
    const methods = Object.keys(PAY_ROUTES).filter((k) => k.split(' ')[1] === name).map((k) => k.split(' ')[0]);
    if (methods.length) return errorResponse(405, 'method_not_allowed', `Use ${methods.join(' or ')}.`, null, { allow: methods.join(', ') });
    return errorResponse(404, 'not_found', 'There is no such pay route.');
  }

  const config = paypalConfig(deps.env);
  const ctx = { request, url, body: {}, config, paypal: config.configured ? deps.paypal(config) : null, bitcoin: bitcoinOf(deps), deps };

  if (route.kind === 'page') {
    const refused = checkPost(request, CROSS_ORIGIN_PAY);
    if (refused) return errorResponse(refused.status, refused.code, refused.message);
    const limit = await deps.limit(request, route.limit);
    if (!limit.ok) return rateLimitedResponse(limit.retryAfter);
    const body = await readJsonBody(request);
    if (!body.ok) return errorResponse(body.status, body.code, body.message);
    if (!isPlainObject(body.value)) return errorResponse(400, 'bad_json', 'Send a JSON object.');
    ctx.body = body.value;
  }
  return route.handler(ctx);
}

export async function handlePay(request, deps) {
  let res;
  let name = '';
  try {
    name = routeName(new URL(request.url));
    res = await dispatch(request, deps);
  } catch (err) {
    deps.log.error('pay: unexpected error:', codeOf(err));
    res = errorResponse(500, 'unavailable', 'Payments cannot be checked right now. Try again in a minute, or pay at check-in.');
  }
  if (!res.headers.get('cache-control')) res.headers.set('cache-control', 'no-store');
  // The route and the status, never a token, an id or a body.
  deps.log.info(`pay: ${request.method} ${/^[a-z/]{1,20}$/.test(name) ? name : '?'} ${res.status}`);
  return res;
}

