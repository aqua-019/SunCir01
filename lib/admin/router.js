// The portal's dispatcher: every /api/admin/<route> request comes through handleAdmin, from api/admin.js.
//
// For each request, in this order:
//   1. The route name: the "route" query parameter the vercel.json rewrite adds, or else the path after /api/admin/.
//      Unknown names answer 404; a known name with the wrong method answers 405.
//   2. A POST must come from this site and say it is JSON (lib/admin/origin.js), before anything else is read.
//   3. Every route but login needs a session (lib/admin/session.js): 401 signed_out without one, 503 when Auth
//      cannot be reached.
//   4. The staff row: missing or inactive is signed_out too. While must_change_password is set, only me, password
//      and logout are allowed: 403 password_change_required. The wrong role: 403 forbidden.
//   5. Then the JSON body is read (10 KB at most, or the route's own maxBody) and the handler runs.
// Every answer is JSON in the public routes' error shape, with Cache-Control: no-store. Set-Cookie is added only by
// sign-in, a refresh, a password change and sign-out.
//
// deps (all injectable for tests): { auth, store, blob, sendEmail, paypal(config), sleep, limit, limitFor, env, now, pick, log, purgeSite, purgeTag, purgePhotos,
// checkLinks }.
// sendEmail is lib/email.js's, blob is lib/blob.js's and paypal makes lib/paypal.js's client: a test passes stand-ins, so
// no route ever needs Resend, Vercel Blob or PayPal to be tested.

import { errorResponse, readJsonBody, codeOf, MAX_BODY_BYTES } from '../http.js';
import { sendEmail } from '../email.js';
import { isPlainObject } from '../fields.js';
import { checkRateLimit, checkRateLimitFor } from '../ratelimit.js';
import { sessionFromCookies, sessionCookies, clearedCookies } from './cookies.js';
import { checkPost } from './origin.js';
import { authenticate } from './session.js';
import { supabaseAuth } from './auth.js';
import { supabaseStore } from './store.js';
import { vercelBlob } from '../blob.js';
import { paypalClient } from '../paypal.js';
import { bitcoinClient } from '../bitcoin/index.js';
import { clearSiteCache, clearTag, clearPhotos } from '../site/purge.js';
import { checkLinks } from '../site/links.js';
import { ROUTES } from './routes.js';
import { signedOut, authDown, dbAnswer } from './handlers/shared.js';

const SEEN_EVERY_MS = 5 * 60 * 1000;

export function defaultDeps(env = process.env) {
  return {
    auth: supabaseAuth(env),
    store: supabaseStore(),
    blob: vercelBlob(env),
    sendEmail,
    paypal: (config) => paypalClient(config), // step 50: a refund, and Check now
    bitcoin: (config) => bitcoinClient(config), // step 51: a code at the door, and Check now
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    limit: (request, route) => checkRateLimit(request, route),
    limitFor: (route, subject) => checkRateLimitFor(route, subject),
    env,
    now: Date.now,
    pick: undefined, // lib/admin/passwords.js uses node:crypto's randomInt
    log: console,
    purgeSite: clearSiteCache,
    // Deletes a public answer's tag from the CDN, `results` or `media` (step 19).
    purgeTag: clearTag,
    // Deletes a deleted photo's optimized copies from the CDN (step 38).
    purgePhotos: clearPhotos,
    // Editor Mode's link check (step 16). fetch is read when a check runs, so the test fakes' wrapper applies.
    checkLinks: (urls) => checkLinks(urls, { fakes: env.SC_FAKES === '1' }),
  };
}

// "messages/status" from /api/admin?route=messages/status or from /api/admin/messages/status. Lower case, with no
// leading, trailing or doubled slashes. '' when there is none.
export function routeName(url) {
  const q = url.searchParams.get('route');
  let raw = q;
  if (!raw) {
    const m = /^\/api\/admin(?:\/(.*))?$/.exec(url.pathname);
    raw = m ? m[1] || '' : '';
  }
  return String(raw).split('/').filter(Boolean).join('/').toLowerCase();
}

function finish(ctx, res) {
  if (ctx.cookies === 'clear') for (const c of clearedCookies()) res.headers.append('set-cookie', c);
  else if (ctx.cookies) for (const c of sessionCookies(ctx.cookies)) res.headers.append('set-cookie', c);
  res.headers.set('cache-control', 'no-store');
  return res;
}

async function dispatch(request, url, name, deps) {
  const method = request.method.toUpperCase();
  const route = ROUTES[`${method} ${name}`];
  if (!route) {
    const allowed = ['GET', 'POST'].filter((m) => ROUTES[`${m} ${name}`]);
    if (allowed.length) return errorResponse(405, 'method_not_allowed', `Use ${allowed.join(' or ')}.`, null, { allow: allowed.join(', ') });
    return errorResponse(404, 'not_found', 'There is no such portal route.');
  }

  const ctx = {
    request,
    url,
    route: name,
    body: {},
    deps,
    cookies: null,
    setSession(session) {
      this.cookies = session;
    },
    clearSession() {
      this.cookies = 'clear';
    },
  };

  if (method === 'POST') {
    const bad = checkPost(request);
    if (bad) return errorResponse(bad.status, bad.code, bad.message);
  }

  if (route.access !== 'public') {
    const a = await authenticate(sessionFromCookies(request.headers.get('cookie')), deps.auth, { now: deps.now });
    if (!a.ok) return a.unavailable ? authDown(ctx, a, 'session check') : signedOut();
    ctx.user = a.user;
    ctx.accessToken = a.accessToken;

    let staff;
    try {
      staff = await deps.store.staffByUserId(a.user.id);
    } catch (err) {
      return dbAnswer(ctx, err, 'session check');
    }
    if (!staff || !staff.active) return signedOut();
    ctx.staff = staff;
    // A refreshed session goes on every answer from here on, refusals included, so the browser keeps the new tokens.
    if (a.session) ctx.setSession(a.session);

    if (staff.must_change_password && !route.duringPasswordChange) {
      return finish(ctx, errorResponse(403, 'password_change_required', 'Set a new password before you go on.'));
    }
    if (!route.roles.includes(staff.role)) {
      return finish(ctx, errorResponse(403, 'forbidden', 'Only an owner can do this.'));
    }

    const seen = Date.parse(staff.last_seen_at ?? '');
    if (!Number.isFinite(seen) || deps.now() - seen > SEEN_EVERY_MS) {
      try {
        await deps.store.seen(staff.id);
      } catch (err) {
        deps.log.error('admin: last seen failed:', codeOf(err));
      }
    }
  }

  if (method === 'POST') {
    const body = await readJsonBody(request, route.maxBody || MAX_BODY_BYTES);
    if (!body.ok) return finish(ctx, errorResponse(body.status, body.code, body.message));
    if (!isPlainObject(body.value)) return finish(ctx, errorResponse(400, 'bad_json', 'The request body must be a JSON object.'));
    ctx.body = body.value;
  }

  return finish(ctx, await route.handler(ctx));
}

export async function handleAdmin(request, deps = defaultDeps()) {
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return errorResponse(400, 'bad_request', 'The request URL could not be read.');
  }
  const name = routeName(url);
  let res;
  try {
    res = await dispatch(request, url, name, deps);
  } catch (err) {
    deps.log.error('admin: unexpected error:', codeOf(err));
    res = errorResponse(500, 'unavailable', 'Something went wrong in the portal. Try again in a minute.');
  }
  res.headers.set('cache-control', 'no-store');
  const known = ROUTES[`GET ${name}`] || ROUTES[`POST ${name}`];
  deps.log.info(`admin: ${request.method} ${known ? name : '(unknown)'} ${res.status}`);
  return res;
}
