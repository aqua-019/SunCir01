// The portal's routes: the table the dispatcher (lib/admin/router.js) reads, and one handler for each.
//
// Every handler gets ctx:
//   ctx.request, ctx.url     the request, and its URL (for query parameters)
//   ctx.body                 the JSON body of a POST, already read and checked to be an object; {} for a GET
//   ctx.user, ctx.staff      the Supabase user and the staff row (not set for the public login route)
//   ctx.accessToken          the access token this request was allowed with
//   ctx.setSession(s)        put a new Supabase session in the cookies on the answer
//   ctx.clearSession()       remove both cookies on the answer
//   ctx.deps                 { auth, store, limit, limitFor, env, now, pick, log }
// and answers a Response. The access rules in the table are applied before the handler runs.
//
// Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse, codeOf } from '../http.js';
import { cleanLine, isEmail, length, UUID } from '../fields.js';
import { emailHealth } from '../email.js';
import { emailSubject, rateLimitedResponse, RATE_LIMIT_EMAIL_MESSAGE } from '../ratelimit.js';
import { checkNewPassword, makeTemporaryPassword } from './passwords.js';
import { BAN_FOREVER, unknowablePassword } from './auth.js';
import { dbCode } from './store.js';
import {
  ROLES, MESSAGE_STATUSES, checkTeamChange, meOf, staffOf, overviewEventOf, messageOf, messageCursor, readMessageCursor,
} from './team.js';
import {
  readSlug, readCheckin, readPayment, readCorrection, readRemoval, eventDetailOf, registrationOf, totalsOf, exportRows,
  toCsv, exportFileName,
} from './entrants.js';

export const MESSAGES_PAGE = 50;
export const NAME_MAX = 80;
const LOGIN_PASSWORD_MAX = 1024; // anything longer cannot be a password Auth would accept; refuse it unread

// ---------------------------------------------------------------- shared answers

export const WRONG_LOGIN = 'Email or password is wrong.';
export const SIGNED_OUT = 'You are signed out. Sign in to continue.';

export function signedOut() {
  return errorResponse(401, 'signed_out', SIGNED_OUT);
}

// Auth could not be asked. Not configured gets its own plain answer, so a missing variable explains itself.
export function authDown(ctx, error, what = 'sign-in') {
  const code = error?.code || 'auth_unreachable';
  ctx.deps.log.error(`admin: auth unavailable during ${what}:`, code);
  if (code === 'auth_not_configured') {
    const missing = ctx.deps.auth.config?.().missing || [];
    return errorResponse(503, 'not_configured',
      `The team portal is not set up on this deployment: ${missing.join(' and ') || 'a Supabase setting'} ` +
      `${missing.length > 1 ? 'are' : 'is'} not set in the Vercel project's environment variables. ` +
      'SUPABASE_ANON_KEY works in place of SUPABASE_PUBLISHABLE_KEY.');
  }
  if (code === 'db_not_configured') {
    return errorResponse(503, 'not_configured', 'The team portal is not set up on this deployment: SUPABASE_URL or SUPABASE_SECRET_KEY is not set.');
  }
  return errorResponse(503, 'unavailable', 'The sign-in service cannot be reached right now. Try again in a minute.');
}

const DB_ERRORS = {
  forbidden: [403, 'forbidden', 'Only an active owner can change the team.'],
  staff_not_found: [404, 'not_found', 'That person is not on the team list any more. Reload the list.'],
  already_on_team: [409, 'already_on_team', 'This address is already on the team. Use Reset password if they need a new one.'],
  cannot_change_self: [409, 'cannot_change_self', 'You cannot demote or deactivate yourself. Ask another owner.'],
  last_owner: [409, 'last_owner', 'The team needs at least one active owner. Make someone else an owner first.'],
  inactive: [409, 'inactive', 'This person is deactivated. Re-activate them instead: that gives them a new temporary password.'],
  message_not_found: [404, 'not_found', 'That message is no longer there. Reload the list.'],
  invalid_admin_call: [400, 'invalid', 'This request could not be read. Reload the page and try again.'],
  // from 0005_entrants_checkin.sql
  not_on_team: [401, 'signed_out', SIGNED_OUT],
  owner_only: [403, 'forbidden', 'Only an owner can do this.'],
  payment_owner_only: [403, 'forbidden', 'This sign-up is marked comp or refunded. Only an owner can change it.'],
  registration_not_found: [404, 'not_found', 'This sign-up is no longer there. It may have been removed on another phone. Reload the list.'],
  entrant_not_found: [409, 'people_changed', 'Someone on this sign-up is no longer on it. Reload the list.'],
  payment_free: [409, 'payment_free', 'This sign-up is free: there is nothing to pay.'],
  not_paid: [409, 'not_paid', 'Only a sign-up marked paid can be refunded.'],
  payment_changed: [409, 'payment_changed', 'The payment on this sign-up changed since you opened it. Look at it again before you remove it.'],
};

// A database error as an answer: a known rule code becomes its own answer, anything else a plain 500.
export function dbAnswer(ctx, err, what) {
  const known = DB_ERRORS[dbCode(err)];
  if (known) return errorResponse(known[0], known[1], known[2]);
  if (err?.code === 'db_not_configured') return authDown(ctx, err, what);
  ctx.deps.log.error(`admin: database error during ${what}:`, codeOf(err));
  return errorResponse(500, 'unavailable', 'The portal cannot reach the database right now. Try again in a minute.');
}

// Runs a side task whose failure must not change the answer, such as an audit row or last_seen_at.
async function quietly(ctx, what, fn) {
  try {
    await fn();
  } catch (err) {
    ctx.deps.log.error(`admin: ${what} failed:`, codeOf(err));
  }
}

const isUuid = (v) => typeof v === 'string' && UUID.test(v);

function readName(v) {
  const name = cleanLine(v);
  if (!name) return { ok: false, message: 'Enter their name.' };
  if (length(name) > NAME_MAX) return { ok: false, message: `Keep the name to ${NAME_MAX} characters.` };
  return { ok: true, value: name };
}

function readTeamEmail(v) {
  const email = cleanLine(v);
  if (!email || !isEmail(email)) return { ok: false, message: 'Enter their email address. It should look like name@example.com.' };
  return { ok: true, value: email.toLowerCase() };
}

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

// Auth refused a temporary password the server made. Only a project setting can cause this.
function refusedTemporary(ctx, error) {
  ctx.deps.log.error('admin: temporary password refused by auth:', error?.code || 'error');
  return errorResponse(500, 'temporary_password_refused',
    'Supabase refused the temporary password. In the Supabase dashboard, Authentication settings, set the password ' +
    'requirements back to none and a minimum length of 16 or less (see README), then try again.');
}

// After an owner sets someone's temporary password: Auth has already deleted their sessions. To make sure of it with
// a documented call as well, sign in once with the temporary password and sign out everywhere. Failures are logged:
// Auth's own revocation still stands.
async function endEverySession(ctx, email, password) {
  const { auth, log } = ctx.deps;
  const s = await auth.signIn(email, password);
  if (!s.ok) {
    log.warn('admin: could not sign in to end sessions:', s.error.code);
    return false;
  }
  const out = await auth.signOut(s.session.access_token, 'global');
  if (!out.ok) log.warn('admin: global sign-out failed:', out.error.code);
  return out.ok;
}

// ---------------------------------------------------------------- POST login

async function login(ctx) {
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

async function logout(ctx) {
  const { auth, store } = ctx.deps;
  const out = await auth.signOut(ctx.accessToken, 'local');
  // If Auth cannot be reached the session would live on, so keep the cookies and say so; the person can try again.
  if (!out.ok && out.error.kind === 'unavailable') return authDown(ctx, out.error, 'sign-out');
  await quietly(ctx, 'audit', () => store.audit(ctx.staff.id, 'sign_out', 'staff', ctx.staff.id, {}));
  ctx.clearSession();
  return json(200, { ok: true });
}

// ---------------------------------------------------------------- GET me

async function me(ctx) {
  return json(200, { me: meOf(ctx.staff) });
}

// ---------------------------------------------------------------- POST password

async function changePassword(ctx) {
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

// ---------------------------------------------------------------- GET overview

async function overview(ctx) {
  let data;
  try {
    data = await ctx.deps.store.overview();
  } catch (err) {
    return dbAnswer(ctx, err, 'overview');
  }
  return json(200, {
    today: data?.today ?? null,
    events: (data?.events || []).map(overviewEventOf),
    new_messages: Number(data?.new_messages) || 0,
    pass_emails_waiting: Number(data?.pass_emails_waiting) || 0,
    email: emailHealth(ctx.deps.env),
  });
}

// ---------------------------------------------------------------- GET messages

async function listMessages(ctx) {
  const cursor = readMessageCursor(ctx.url.searchParams.get('before'));
  if (!cursor.ok) return errorResponse(400, 'bad_cursor', 'This page of messages could not be found. Reload the list.');
  let rows;
  try {
    rows = await ctx.deps.store.listMessages(cursor.at, cursor.id, MESSAGES_PAGE + 1);
  } catch (err) {
    return dbAnswer(ctx, err, 'messages');
  }
  rows = rows || [];
  const page = rows.slice(0, MESSAGES_PAGE);
  return json(200, {
    messages: page.map(messageOf),
    next: rows.length > MESSAGES_PAGE ? messageCursor(page[page.length - 1]) : null,
  });
}

// ---------------------------------------------------------------- POST messages/status

async function setMessageStatus(ctx) {
  const { id, status } = ctx.body;
  if (!isUuid(id)) return errorResponse(400, 'invalid', 'This message could not be found. Reload the list.', 'id');
  if (!MESSAGE_STATUSES.includes(status)) return errorResponse(400, 'invalid', 'The status must be new, read or done.', 'status');
  try {
    const r = await ctx.deps.store.setMessageStatus(ctx.staff.id, id, status);
    return json(200, { ok: true, message: { id, status: r?.status ?? status } });
  } catch (err) {
    return dbAnswer(ctx, err, 'message status');
  }
}

// ---------------------------------------------------------------- GET staff

async function listStaff(ctx) {
  try {
    const rows = await ctx.deps.store.listStaff();
    return json(200, { staff: rows.map((r) => staffOf(r, ctx.staff.id)) });
  } catch (err) {
    return dbAnswer(ctx, err, 'team list');
  }
}

// ---------------------------------------------------------------- POST staff

async function addStaff(ctx) {
  const { auth, store } = ctx.deps;
  const name = readName(ctx.body.name);
  if (!name.ok) return errorResponse(400, 'invalid', name.message, 'name');
  const email = readTeamEmail(ctx.body.email);
  if (!email.ok) return errorResponse(400, 'invalid', email.message, 'email');
  const role = ctx.body.role;
  if (!ROLES.includes(role)) return errorResponse(400, 'invalid', 'Choose owner or staff.', 'role');

  let existing;
  try {
    existing = await store.staffByEmail(email.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'add person');
  }
  if (existing && existing.active) return dbAnswer(ctx, { code: 'P0001', message: 'already_on_team' }, 'add person');

  // Auth first: the staff row needs the user's id. An address Auth already knows gets the temporary password and
  // any ban lifted, instead of failing.
  const temp = makeTemporaryPassword(ctx.deps.pick);
  let userId = existing ? existing.user_id : null;
  let created = false;
  if (!userId) {
    const c = await auth.createUser({ email: email.value, password: temp });
    if (c.ok) {
      userId = c.user.id;
      created = true;
    } else if (c.error.kind === 'rejected' && (c.error.code === 'email_exists' || c.error.code === 'user_already_exists')) {
      const f = await auth.findUserIdByEmail(email.value);
      if (!f.ok) return authDown(ctx, f.error, 'add person');
      if (!f.userId) return authDown(ctx, { code: 'user_not_listed' }, 'add person');
      userId = f.userId;
    } else if (c.error.code === 'weak_password') {
      return refusedTemporary(ctx, c.error);
    } else if (c.error.kind === 'unavailable') {
      return authDown(ctx, c.error, 'add person');
    } else {
      ctx.deps.log.error('admin: add person refused by auth:', c.error.code);
      return errorResponse(400, 'invalid', 'The sign-in service refused this address. Check it and try again.', 'email');
    }
  }
  if (!created) {
    // A person Auth already knew: the temporary password replaces theirs (which ends any old session) and a ban
    // from an earlier deactivation is lifted.
    const u = await auth.updateUser(userId, { password: temp, ban_duration: 'none' });
    if (!u.ok) return u.error.code === 'weak_password' ? refusedTemporary(ctx, u.error) : authDown(ctx, u.error, 'add person');
  }

  let r;
  try {
    r = await store.addStaff(ctx.staff.id, { userId, email: email.value, name: name.value, role });
  } catch (err) {
    return dbAnswer(ctx, err, 'add person');
  }
  return json(201, {
    ok: true,
    staff: staffOf(r.staff, ctx.staff.id),
    temporary_password: temp,
    reactivated: r.reactivated === true,
  });
}

// ---------------------------------------------------------------- POST staff/reset

async function resetStaff(ctx) {
  const { auth, store } = ctx.deps;
  const id = ctx.body.id;
  if (!isUuid(id)) return errorResponse(400, 'invalid', 'This person could not be found. Reload the list.', 'id');

  let target;
  try {
    target = await store.staffById(id);
  } catch (err) {
    return dbAnswer(ctx, err, 'reset');
  }
  if (!target) return dbAnswer(ctx, { code: 'P0001', message: 'staff_not_found' }, 'reset');
  if (target.id === ctx.staff.id) {
    return errorResponse(409, 'cannot_change_self', 'To change your own password, use Change password.');
  }
  if (!target.active) return dbAnswer(ctx, { code: 'P0001', message: 'inactive' }, 'reset');

  // The database decides first, under the team lock. If Auth then fails, the person is only asked to choose a new
  // password the next time they sign in, which is harmless; pressing Reset again puts it right.
  let r;
  try {
    r = await store.resetStaffPassword(ctx.staff.id, id);
  } catch (err) {
    return dbAnswer(ctx, err, 'reset');
  }

  const temp = makeTemporaryPassword(ctx.deps.pick);
  const u = await auth.updateUser(target.user_id, { password: temp, ban_duration: 'none' });
  if (!u.ok) {
    if (u.error.code === 'weak_password') return refusedTemporary(ctx, u.error);
    if (u.error.kind === 'unavailable') return authDown(ctx, u.error, 'reset');
    ctx.deps.log.error('admin: reset refused by auth:', u.error.code);
    return errorResponse(502, 'reset_failed', 'The password was not reset: the sign-in service refused it. Try again.');
  }
  await endEverySession(ctx, target.email, temp);

  return json(200, { ok: true, staff: staffOf(r.staff, ctx.staff.id), temporary_password: temp });
}

// ---------------------------------------------------------------- POST staff/update

async function updateStaff(ctx) {
  const { auth, store, log } = ctx.deps;
  const { id, role, active } = ctx.body;
  if (!isUuid(id)) return errorResponse(400, 'invalid', 'This person could not be found. Reload the list.', 'id');
  const name = readName(ctx.body.name);
  if (!name.ok) return errorResponse(400, 'invalid', name.message, 'name');
  if (!ROLES.includes(role)) return errorResponse(400, 'invalid', 'Choose owner or staff.', 'role');
  if (typeof active !== 'boolean') return errorResponse(400, 'invalid', 'Say whether they are active.', 'active');

  let target, team;
  try {
    [target, team] = await Promise.all([store.staffById(id), store.listStaff()]);
  } catch (err) {
    return dbAnswer(ctx, err, 'update person');
  }
  if (!target) return dbAnswer(ctx, { code: 'P0001', message: 'staff_not_found' }, 'update person');
  const rule = checkTeamChange({ actorId: ctx.staff.id, target, next: { role, active }, team });
  if (rule) return dbAnswer(ctx, { code: 'P0001', message: rule }, 'update person');

  let r;
  try {
    r = await store.updateStaff(ctx.staff.id, { id, name: name.value, role, active });
  } catch (err) {
    return dbAnswer(ctx, err, 'update person');
  }
  const answer = { ok: true, staff: staffOf(r.staff, ctx.staff.id) };

  if (r.deactivated) {
    // The portal refuses them from this moment: every request checks staff.active. Auth follows: a password nobody
    // knows ends every session they have, and the ban stops them signing in or refreshing.
    const u = await auth.updateUser(target.user_id, { password: unknowablePassword(), ban_duration: BAN_FOREVER });
    if (!u.ok) {
      log.error('admin: deactivated, but auth was not updated:', u.error.code);
      answer.warning = 'They can no longer use the portal. The sign-in service could not be reached to lock their account there as well; deactivating again later will finish that.';
    }
  }

  if (r.reactivated) {
    const temp = makeTemporaryPassword(ctx.deps.pick);
    const u = await auth.updateUser(target.user_id, { password: temp, ban_duration: 'none' });
    if (!u.ok) {
      if (u.error.code === 'weak_password') return refusedTemporary(ctx, u.error);
      log.error('admin: re-activated, but auth was not updated:', u.error.code);
      return errorResponse(503, 'unavailable',
        'They are active again, but their temporary password could not be set. Press Reset password for them to try again.');
    }
    answer.temporary_password = temp;
  }

  return json(200, answer);
}

// ---------------------------------------------------------------- the event screen (step 5)

// A refusal from the read* checks in lib/admin/entrants.js.
function refused(r) {
  return errorResponse(r.error.status, r.error.code, r.error.message, r.error.field);
}

const NO_EVENT = 'There is no event with that name. Go back to the overview.';

// What every change answers: the sign-up as it is now and the event's totals, so the screen can redraw that one
// row and the numbers at the top without reloading the list.
function changed(d, count) {
  return json(200, { ok: true, changed: count, registration: registrationOf(d.registration), totals: totalsOf(d.totals) });
}

// GET event?slug=dec19: the event, its totals, and every sign-up with its people. Any status, drafts included.
async function eventDetail(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('slug'));
  if (!slug.ok) return refused(slug);
  let data;
  try {
    data = await ctx.deps.store.eventDetail(slug.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'event');
  }
  if (!data) return errorResponse(404, 'not_found', NO_EVENT);
  return json(200, eventDetailOf(data));
}

// POST checkin: { registration_id, entrant_ids, checked_in }. Leave entrant_ids out for everyone on the sign-up.
async function checkin(ctx) {
  const r = readCheckin(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.checkin(ctx.staff.id, r.value);
    return changed(d, Number(d?.changed) || 0);
  } catch (err) {
    return dbAnswer(ctx, err, 'check-in');
  }
}

// POST payment: { registration_id, status, method, note }.
async function payment(ctx) {
  const r = readPayment(ctx.body, ctx.staff.role);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.setPayment(ctx.staff.id, r.value);
    return changed(d, d?.changed === true);
  } catch (err) {
    return dbAnswer(ctx, err, 'payment');
  }
}

// POST registration/update (owners): { registration_id, contact_email, contact_phone, people: [{ id, name }] }.
async function updateRegistration(ctx) {
  const r = readCorrection(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.updateRegistration(ctx.staff.id, r.value);
    return changed(d, d?.changed === true);
  } catch (err) {
    return dbAnswer(ctx, err, 'correction');
  }
}

// POST registration/remove (owners): { registration_id, reason, payment_status }.
async function removeRegistration(ctx) {
  const r = readRemoval(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.removeRegistration(ctx.staff.id, r.value);
    return json(200, { ok: true, removed: { id: d?.removed?.id ?? r.value.registrationId, pass_code: d?.removed?.pass_code ?? null }, totals: totalsOf(d?.totals) });
  } catch (err) {
    return dbAnswer(ctx, err, 'removal');
  }
}

// GET export?event=dec19 (owners): one row per person as a CSV download. The export is recorded before the file is
// answered: if the audit row cannot be written, nothing leaves.
async function exportCsv(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('event'), 'event');
  if (!slug.ok) return refused(slug);
  const { store } = ctx.deps;
  let data;
  try {
    data = await store.eventDetail(slug.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'export');
  }
  if (!data) return errorResponse(404, 'not_found', NO_EVENT);

  const detail = eventDetailOf(data);
  const rows = exportRows(detail);
  try {
    await store.audit(ctx.staff.id, 'export', 'event', data.event?.id ?? null, {
      event: slug.value, registrations: detail.registrations.length, people: rows.length - 1,
    });
  } catch (err) {
    return dbAnswer(ctx, err, 'export');
  }
  return new Response(toCsv(rows), {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${exportFileName(slug.value, new Date(ctx.deps.now()))}"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

// ---------------------------------------------------------------- the table

const ANY_ROLE = ROLES;

// access: 'public' (no session needed) or 'signed_in'. roles: who may call it. duringPasswordChange: still allowed
// while must_change_password is set.
export const ROUTES = Object.freeze({
  'POST login': { access: 'public', handler: login },
  'POST logout': { access: 'signed_in', roles: ANY_ROLE, duringPasswordChange: true, handler: logout },
  'GET me': { access: 'signed_in', roles: ANY_ROLE, duringPasswordChange: true, handler: me },
  'POST password': { access: 'signed_in', roles: ANY_ROLE, duringPasswordChange: true, handler: changePassword },
  'GET overview': { access: 'signed_in', roles: ['owner', 'staff'], handler: overview },
  'GET messages': { access: 'signed_in', roles: ['owner', 'staff'], handler: listMessages },
  'POST messages/status': { access: 'signed_in', roles: ['owner', 'staff'], handler: setMessageStatus },
  'GET staff': { access: 'signed_in', roles: ['owner'], handler: listStaff },
  'POST staff': { access: 'signed_in', roles: ['owner'], handler: addStaff },
  'POST staff/reset': { access: 'signed_in', roles: ['owner'], handler: resetStaff },
  'POST staff/update': { access: 'signed_in', roles: ['owner'], handler: updateStaff },
  'GET event': { access: 'signed_in', roles: ['owner', 'staff'], handler: eventDetail },
  'POST checkin': { access: 'signed_in', roles: ['owner', 'staff'], handler: checkin },
  'POST payment': { access: 'signed_in', roles: ['owner', 'staff'], handler: payment },
  'POST registration/update': { access: 'signed_in', roles: ['owner'], handler: updateRegistration },
  'POST registration/remove': { access: 'signed_in', roles: ['owner'], handler: removeRegistration },
  'GET export': { access: 'signed_in', roles: ['owner'], handler: exportCsv },
});
