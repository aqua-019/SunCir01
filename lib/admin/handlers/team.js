// Messages and the team: GET messages, POST messages/status, GET staff, POST staff, POST staff/reset and
// POST staff/update.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx (step 18 moved them here from
// routes.js). Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse } from '../../http.js';
import { cleanLine, isEmail, length } from '../../fields.js';
import { makeTemporaryPassword } from '../passwords.js';
import { BAN_FOREVER, unknowablePassword } from '../auth.js';
import {
  ROLES, MESSAGE_STATUSES, checkTeamChange, staffOf, messageOf, messageCursor, readMessageCursor,
} from '../team.js';
import { authDown, dbAnswer, isUuid, missingFunction } from './shared.js';
import { withExtras, NOT_READY } from './messages.js';

export const MESSAGES_PAGE = 50;
export const NAME_MAX = 80;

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

// ---------------------------------------------------------------- GET messages

// The kinds a message can be (the messages.kind check): the contact form, a sign-up's privacy note, a booking, a
// volunteer, a claim. Step 23's filters pick one, or a status, or both.
export const MESSAGE_FILTER_KINDS = Object.freeze(['contact', 'privacy', 'booking', 'volunteer', 'claim']);
export const FILTERS_NOT_READY = "Filters aren't ready yet.";

// ?kind= and ?status= (step 23), each optional, and from step 26 ?mine=1 (the messages handed to the one asking and
// not done): { ok, kind, status, mine } with null for one not given, or { ok: false }.
export function readMessageFilters(params) {
  const kind = params.get('kind') || null;
  const status = params.get('status') || null;
  const mine = params.get('mine');
  if (kind !== null && !MESSAGE_FILTER_KINDS.includes(kind)) return { ok: false, field: 'kind' };
  if (status !== null && !MESSAGE_STATUSES.includes(status)) return { ok: false, field: 'status' };
  if (mine !== null && mine !== '1') return { ok: false, field: 'mine' };
  return { ok: true, kind, status, mine: mine === '1' };
}

const count = (c) => ({ total: Math.max(Number(c?.total) || 0, 0), new: Math.max(Number(c?.new) || 0, 0) });
export function messageCountsOf(c) {
  if (!c || typeof c !== 'object') return null;
  const out = { all: count(c.all) };
  for (const k of MESSAGE_FILTER_KINDS) out[k] = count(c[k]);
  if (c.mine) out.mine = count(c.mine); // step 26, once 0016 is applied
  return out;
}

// GET messages (owners, staff): a page of messages, newest first, with every filter's counts (step 23). ?kind= and
// ?status= filter it in the database, and from step 26 ?mine=1 (with counts.mine). Before 0013 is applied: the whole
// list as before with counts null, and a filtered request answers 503 filters_not_ready; before 0016, ?mine=1
// answers 503 not_ready and the rest as step 23 made it.
export async function listMessages(ctx) {
  const params = ctx.url.searchParams;
  const cursor = readMessageCursor(params.get('before'));
  if (!cursor.ok) return errorResponse(400, 'bad_cursor', 'This page of messages could not be found. Reload the list.');
  const f = readMessageFilters(params);
  if (!f.ok) return errorResponse(400, 'invalid', 'This list could not be read. Reload the page and try again.', f.field);
  const { store } = ctx.deps;
  let rows = null;
  let counts = null;
  // Step 26 (0016): the same list with Mine. Before 0016 it is not there, and the list is read as step 23 reads it.
  if (store.listMessagesV2) {
    try {
      const d = await store.listMessagesV2({
        staffId: ctx.staff.id, kind: f.kind, status: f.status, mine: f.mine,
        beforeAt: cursor.at, beforeId: cursor.id, limit: MESSAGES_PAGE + 1,
      });
      rows = Array.isArray(d?.messages) ? d.messages : [];
      counts = messageCountsOf(d?.counts);
    } catch (err) {
      if (!missingFunction(err)) return dbAnswer(ctx, err, 'messages');
    }
  }
  if (rows === null && f.mine) return errorResponse(503, 'not_ready', NOT_READY);
  if (rows === null && store.listMessagesFiltered) {
    try {
      const d = await store.listMessagesFiltered({ kind: f.kind, status: f.status, beforeAt: cursor.at, beforeId: cursor.id, limit: MESSAGES_PAGE + 1 });
      rows = Array.isArray(d?.messages) ? d.messages : [];
      counts = messageCountsOf(d?.counts);
    } catch (err) {
      if (!missingFunction(err)) return dbAnswer(ctx, err, 'messages');
    }
  }
  if (rows === null) {
    if (f.kind || f.status) return errorResponse(503, 'filters_not_ready', FILTERS_NOT_READY);
    try {
      rows = await store.listMessages(cursor.at, cursor.id, MESSAGES_PAGE + 1);
    } catch (err) {
      return dbAnswer(ctx, err, 'messages');
    }
  }
  rows = Array.isArray(rows) ? rows : [];
  const page = rows.slice(0, MESSAGES_PAGE);
  return json(200, {
    messages: await withExtras(ctx, page.map(messageOf)), // step 26: handing, stages, volunteers, replies
    next: rows.length > MESSAGES_PAGE ? messageCursor(page[page.length - 1]) : null,
    counts,
  });
}

// ---------------------------------------------------------------- POST messages/status

export async function setMessageStatus(ctx) {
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

export async function listStaff(ctx) {
  try {
    const rows = await ctx.deps.store.listStaff();
    return json(200, { staff: rows.map((r) => staffOf(r, ctx.staff.id)) });
  } catch (err) {
    return dbAnswer(ctx, err, 'team list');
  }
}

// ---------------------------------------------------------------- POST staff

export async function addStaff(ctx) {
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

export async function resetStaff(ctx) {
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

export async function updateStaff(ctx) {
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
