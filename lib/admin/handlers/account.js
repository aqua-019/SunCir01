// Signing in and out, who is asking and one's own password: POST login, POST logout, GET me and POST password.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx (step 18 moved them here from
// routes.js). Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse, codeOf } from '../../http.js';
import { cleanLine, isEmail } from '../../fields.js';
import { emailSubject, rateLimitedResponse, RATE_LIMIT_EMAIL_MESSAGE } from '../../ratelimit.js';
import { checkNewPassword } from '../passwords.js';
import { meOf } from '../team.js';
import { authDown, dbAnswer, quietly } from './shared.js';

const LOGIN_PASSWORD_MAX = 1024; // anything longer cannot be a password Auth would accept; refuse it unread

export const WRONG_LOGIN = 'Email or password is wrong.';

// The two sign-in limits: per connection, then per address. Every try counts, right or wrong. null to go on.
async function limitSignIn(ctx, email) {
  const conn = await ctx.deps.limit(ctx.request, 'login');
  if (!conn.ok) return rateLimitedResponse(conn.retryAfter);
  const addr = await ctx.deps.limitFor('login_email', emailSubject(email));
  if (!addr.ok) return rateLimitedResponse(addr.retryAfter, RATE_LIMIT_EMAIL_MESSAGE);
  return null;
}

// Supabase refused a password the person chose. reasons come from Auth's weak_password error.
function refusedPassword(error) {
  const reasons = error?.reasons || [];
  let message = 'The sign-in service refused this password. Choose a different one.';
  if (reasons.includes('pwned')) message = 'This password has appeared in a data breach. Choose a different one.';
  else if (reasons.includes('characters')) message = 'The sign-in service wants more kinds of characters in this password: mix letters, digits and symbols.';
  else if (reasons.includes('length')) message = 'The sign-in service wants a longer password.';
  return errorResponse(400, 'weak_password', message, 'new');
}

// ---------------------------------------------------------------- POST login

export async function login(ctx) {
  const { auth, store, log } = ctx.deps;
  const b = ctx.body;
  const email = typeof b.email === 'string' ? (cleanLine(b.email) || '').toLowerCase() : '';
  const password = typeof b.password === 'string' ? b.password : '';
  if (!email || !isEmail(email) || !password || password.length > LOGIN_PASSWORD_MAX) {
    return errorResponse(400, 'invalid_login', 'Enter your email address and your password.');
  }

  const limited = await limitSignIn(ctx, email);
  if (limited) return limited;

  const r = await auth.signIn(email, password);
  if (!r.ok) {
    if (r.error.kind === 'unavailable') return authDown(ctx, r.error);
    return errorResponse(401, 'invalid_login', WRONG_LOGIN);
  }

  let staff;
  try {
    staff = await store.staffByUserId(r.user.id);
  } catch (err) {
    await auth.signOut(r.session.access_token, 'local');
    return dbAnswer(ctx, err, 'sign-in');
  }
  // Not on the team, or no longer: the same answer as a wrong password, and the session Auth just made is ended.
  if (!staff || !staff.active) {
    const out = await auth.signOut(r.session.access_token, 'local');
    if (!out.ok) log.warn('admin: could not end a refused sign-in:', out.error.code);
    return errorResponse(401, 'invalid_login', WRONG_LOGIN);
  }

  await quietly(ctx, 'last seen', () => store.seen(staff.id, true));
  await quietly(ctx, 'audit', () => store.audit(staff.id, 'sign_in', 'staff', staff.id, {}));
  ctx.setSession(r.session);
  return json(200, { ok: true, me: meOf(staff) });
}

// ---------------------------------------------------------------- POST logout

export async function logout(ctx) {
  const { auth, store } = ctx.deps;
  const out = await auth.signOut(ctx.accessToken, 'local');
  // If Auth cannot be reached the session would live on, so keep the cookies and say so; the person can try again.
  if (!out.ok && out.error.kind === 'unavailable') return authDown(ctx, out.error, 'sign-out');
  await quietly(ctx, 'audit', () => store.audit(ctx.staff.id, 'sign_out', 'staff', ctx.staff.id, {}));
  ctx.clearSession();
  return json(200, { ok: true });
}

// ---------------------------------------------------------------- GET me

export async function me(ctx) {
  return json(200, { me: meOf(ctx.staff) });
}

// ---------------------------------------------------------------- POST password

export async function changePassword(ctx) {
  const { auth, store, log } = ctx.deps;
  const staff = ctx.staff;
  const current = typeof ctx.body.current === 'string' ? ctx.body.current : '';
  const next = ctx.body.new;
  if (!current || current.length > LOGIN_PASSWORD_MAX) return errorResponse(400, 'current_required', 'Enter your current password.', 'current');
  const check = checkNewPassword(next, { current, email: staff.email });
  if (!check.ok) return errorResponse(400, check.code, check.message, 'new');

  const limited = await limitSignIn(ctx, staff.email);
  if (limited) return limited;

  // 1. The current password is checked the way sign-in checks it.
  const v = await auth.signIn(staff.email, current);
  if (!v.ok) {
    if (v.error.kind === 'unavailable') return authDown(ctx, v.error, 'password change');
    return errorResponse(400, 'wrong_password', 'Your current password is wrong.', 'current');
  }
  if (v.user.id !== ctx.user.id) {
    await auth.signOut(v.session.access_token, 'local');
    log.error('admin: password change: the address signs in as another user');
    return errorResponse(400, 'wrong_password', 'Your current password is wrong.', 'current');
  }

  // 2. The new password. Auth deletes every session of this person when it changes, this request's included.
  const u = await auth.updateUser(ctx.user.id, { password: next });
  if (!u.ok) {
    await auth.signOut(v.session.access_token, 'local');
    if (u.error.kind === 'unavailable') return authDown(ctx, u.error, 'password change');
    if (u.error.code === 'weak_password' || u.error.code === 'same_password') return refusedPassword(u.error);
    log.error('admin: password change refused:', u.error.code);
    return errorResponse(400, 'password_refused', 'The sign-in service refused this password. Choose a different one.', 'new');
  }

  // 3. A fresh session with the new password, then every other session ended with the documented call as well.
  const s = await auth.signIn(staff.email, next);
  if (s.ok) {
    const others = await auth.signOut(s.session.access_token, 'others');
    if (!others.ok) log.warn('admin: password change: other sessions not signed out:', others.error.code);
    ctx.setSession(s.session);
  } else {
    log.warn('admin: password change: new sign-in failed:', s.error.code);
    ctx.clearSession();
  }

  try {
    await store.passwordChanged(staff.id);
  } catch (err) {
    log.error('admin: password change not recorded:', codeOf(err));
    return errorResponse(500, 'unavailable',
      'Your new password is saved, but the portal could not record the change. Use your new password from now on, and change it once more if asked.');
  }
  return json(200, { ok: true, signed_in: s.ok, me: meOf({ ...staff, must_change_password: false }) });
}
