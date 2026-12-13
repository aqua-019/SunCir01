// The portal's routes: the table the dispatcher (lib/admin/router.js) reads, and one handler for each.
//
// Every handler gets ctx:
//   ctx.request, ctx.url     the request, and its URL (for query parameters)
//   ctx.body                 the JSON body of a POST, already read and checked to be an object; {} for a GET
//   ctx.user, ctx.staff      the Supabase user and the staff row (not set for the public login route)
//   ctx.accessToken          the access token this request was allowed with
//   ctx.setSession(s)        put a new Supabase session in the cookies on the answer
//   ctx.clearSession()       remove both cookies on the answer
//   ctx.deps                 { auth, store, blob, sendEmail, sleep, limit, limitFor, env, now, pick, log, purgeSite,
//                              checkLinks }
// and answers a Response. The access rules in the table are applied before the handler runs.
//
// Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse, codeOf } from '../http.js';
import { cleanLine, isEmail, length, UUID } from '../fields.js';
import { emailHealth, emailConfig, sendEmail as realSendEmail } from '../email.js';
import { paypalConfig, paypalHealth, payLink, siteUrl } from '../paypal.js';
import { eventMessage, passEmail } from '../email-templates.js';
import { emailSubject, rateLimitedResponse, RATE_LIMIT_EMAIL_MESSAGE } from '../ratelimit.js';
import { checkNewPassword, makeTemporaryPassword } from './passwords.js';
import { BAN_FOREVER, unknowablePassword } from './auth.js';
import { dbCode, dbDetail } from './store.js';
import {
  ROLES, MESSAGE_STATUSES, checkTeamChange, meOf, staffOf, overviewEventOf, messageOf, messageCursor, readMessageCursor,
} from './team.js';
import {
  readSlug, readCheckin, readPayment, readCorrection, readRemoval, eventDetailOf, registrationOf, totalsOf, exportRows,
  toCsv, exportFileName, waiverOfRow,
} from './entrants.js';
import {
  readMessage, readEmailId, readPassesRun, readResend, readHistoryQuery, dailyLimit, recipientsOf, signupForEmail,
  outcomeOf, resumeAt, sendBatch, countsOf, emailRowOf, emailDetailOf, passEmailOf, cursorOf, BATCH_SIZE, HISTORY_PAGE,
} from './mail.js';
import { paypalOf, flagOf, readPaymentId } from './payments.js';
import { readEventCreate, readEventUpdate, adminEventOf, warningsOf, RULE_MESSAGES } from './events.js';
import { readResultSave, readResultId, readPublish, readRecordSet, readClaimId, resultsScreenOf, recordsOf } from '../results.js';
import { CHALLENGES, isChallenge } from '../challenges.js';
import { blobConfig, mediaHealth } from '../blob.js';
import {
  readUpload, readUpdate as readMediaUpdate, readPlace, readFeature, readMediaId, readMediaQuery, filesOf, checkUploaded,
  mediaItemOf, mediaScreenOf, placesOf, storageOf, UPLOAD_PROBLEMS, sitePickerOf,
} from '../media.js';
import { specJson } from '../site/spec.js';
import { defaultDocument } from '../site/default.js';
import {
  readSiteDraft, readSiteDraftRef, readSiteVersionId, readPreviewLink, checkDocument, versionOf, siteOf, changesOf, firstsOf,
  siteStateOf, publishAllowed, PUBLISH_ON_PREVIEW, SITE_BODY_BYTES,
} from '../site/versions.js';
import { readCheckLinks, countsOf as linkCountsOf, LINKS_BODY_BYTES } from '../site/links.js';
import { previewKey, makeToken, previewPath } from '../site/preview.js';
import { mediaIdsOf, mediaUsesOf } from '../site/render.js';
import { formQuestions } from '../forms.js';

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

const NO_EVENT = 'There is no event with that name. Go back to the overview.';
const NO_EMAIL = 'That email is no longer there. Reload the history.';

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
  // from 0006_email_entrants.sql (audience_changed, selection_changed and too_soon carry a number: see their routes)
  event_not_found: [404, 'not_found', NO_EVENT],
  email_not_found: [404, 'not_found', NO_EMAIL],
  request_conflict: [409, 'request_conflict', 'This request was already used for something else. Reload the page and try again.'],
  no_recipients: [409, 'no_recipients', 'Nobody to email: no sign-up in this group has an address that can be emailed. Nothing was saved.'],
  audience_changed: [409, 'audience_changed', 'Who gets this message has changed since the preview. Nothing was sent. Look at the preview again.'],
  selection_changed: [409, 'selection_changed', 'A sign-up you picked is no longer on this event. Refresh the list and check your picks.'],
  too_soon: [409, 'too_soon', 'A pass went to this sign-up less than a minute ago. Wait a minute before sending it again.'],
  // from 0007_paypal.sql
  payment_online: [403, 'payment_online', 'This sign-up was paid online with PayPal. Only an owner can change its payment.'],
  payment_not_found: [404, 'not_found', 'That payment is no longer there. Reload the overview.'],
  // from 0008_events_results.sql (invalid_event, invalid_result, invalid_record, has_signups, has_results and in_use
  // carry a field or a list in their DETAIL: see step8Answer)
  slug_taken: [409, 'slug_taken', 'Another event already uses this web address. Pick another one.', 'slug'],
  fee_required: [400, 'fee_required', RULE_MESSAGES.fee_required, 'fee_adult_cents'],
  fees_not_allowed: [400, 'fees_not_allowed', RULE_MESSAGES.fees_not_allowed, 'fee_adult_cents'],
  host_only: [400, 'host_only', RULE_MESSAGES.host_only, 'host_fee_cents'],
  date_passed: [409, 'date_passed', 'This event\'s date has passed, so it cannot be open for sign-ups. Mark it past, or move the date.', 'status'],
  date_ahead: [409, 'date_ahead', 'An event can be marked past only on its date or after it.', 'status'],
  not_yet: [409, 'not_yet', 'Results can be entered and published from the day of the event on.'],
  challenge_not_on_event: [409, 'challenge_not_on_event', 'This challenge is not on this event. Add it under Details first.', 'challenge'],
  name_taken: [409, 'name_taken', 'That name already has a result in this challenge. Change that result, or add a last initial.', 'name'],
  result_not_found: [404, 'not_found', 'This result is no longer there. It may have been removed on another phone. Reload the list.'],
  event_draft: [409, 'event_draft', 'A draft is not on the site. Open or close the event before publishing its results.'],
  no_results: [409, 'no_results', 'There are no results to publish yet.'],
  unclaimed: [409, 'unclaimed', 'A result without a name cannot be the record. Give it a name first.'],
  not_published: [409, 'not_published', 'Publish the results before making one of them the record.'],
  not_a_record: [409, 'not_a_record', 'This result does not beat the record any more. Reload the list.'],
  claimed: [409, 'claimed', 'This result already has a name. Dismiss the claim, or change the name on the result.'],
  claim_closed: [409, 'claim_closed', 'This claim was already dealt with. Reload the list.'],
  changed_elsewhere: [409, 'changed_elsewhere', 'The record was changed on another phone at the same moment. Reload and look again.'],
  // from 0009_media.sql (invalid_media carries a field and storage_full a number: see mediaAnswer)
  media_not_found: [404, 'not_found', 'This photo or video is no longer there. It may have been deleted on another phone. Reload the list.'],
  not_ready: [409, 'not_ready', 'This upload has not finished yet. Finish it, or clear it, first.'],
  alt_required: [409, 'alt_required', 'Describe the photo (alt text) before it goes on the site: it is what people who cannot see it hear.', 'alt'],
  caption_required: [409, 'caption_required', 'Give the video a caption before it goes on the site: it is shown as its title.', 'caption'],
  photos_only: [409, 'photos_only', 'Only photos go on the home strip.'],
  videos_only: [409, 'videos_only', 'Only a video can be the recap or the drone video.'],
  list_changed: [409, 'list_changed', 'The photos on this event changed on another phone. Reload the list and move it again.'],
  not_yours: [403, 'forbidden', 'Staff can delete only their own uploads. Ask an owner to delete this one.'],
  was_shown: [403, 'forbidden', 'This has been on the site, so only an owner can delete it. Hide it instead, or ask an owner.'],
  // from 0010_site.sql
  invalid_document: [400, 'invalid_document', 'The document is not in a shape the site can use. Nothing was saved.', 'doc'],
  site_version_not_found: [404, 'not_found', 'That version of the site is no longer there. Reload the page.'],
  draft_exists: [409, 'draft_exists', 'There is already a draft. Publish it or discard it before restoring another version.'],
};

// A database error as an answer: a known rule code becomes its own answer, anything else a plain 500.
export function dbAnswer(ctx, err, what) {
  const known = DB_ERRORS[dbCode(err)];
  if (known) return errorResponse(known[0], known[1], known[2], known[3] ?? null);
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
  // The waiting passes as the portal sends them: test addresses and undeliverable ones apart. Missing (an older
  // database) is null.
  const owner = ctx.staff.role === 'owner';
  const [waiting, flags] = await Promise.all([
    passCounts(ctx),
    owner ? paymentFlags(ctx) : null,
  ]);
  return json(200, {
    today: data?.today ?? null,
    events: (data?.events || []).map(overviewEventOf),
    new_messages: Number(data?.new_messages) || 0,
    pass_emails_waiting: Number(data?.pass_emails_waiting) || 0,
    pass_emails: passWaitingOf(waiting),
    email: emailHealth(ctx.deps.env),
    paypal: paypalStatus(ctx.deps.env),
    media: mediaHealth(ctx.deps.env),
    // Owners only: flagged PayPal payments nobody has dealt with yet. null when they could not be read.
    ...(owner ? { payment_flags: flags } : {}),
  });
}

// Whether paying online is on, in which environment, and whether the webhook is set up. Never a value.
export function paypalStatus(env) {
  const c = paypalConfig(env);
  return { ...paypalHealth(env), webhook: c.configured && Boolean(c.webhookId), links_in_email: c.configured && Boolean(siteUrl(env)) };
}

async function passCounts(ctx) {
  let w = null;
  await quietly(ctx, 'passes waiting', async () => {
    w = ctx.deps.store.passCounts ? await ctx.deps.store.passCounts(null) : await ctx.deps.store.passWaiting?.(null);
  });
  return w;
}

async function paymentFlags(ctx) {
  let rows = null;
  await quietly(ctx, 'payment flags', async () => { rows = await ctx.deps.store.paymentFlags?.(); });
  return Array.isArray(rows) ? rows.map(flagOf) : null;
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
  let passes = null;
  let payments = null;
  try {
    [data] = await Promise.all([
      ctx.deps.store.eventDetail(slug.value),
      quietly(ctx, 'pass emails', async () => { passes = await ctx.deps.store.eventPassEmails?.(slug.value); }),
      quietly(ctx, 'payments', async () => { payments = await ctx.deps.store.registrationPayments?.(slug.value, null); }),
    ]);
  } catch (err) {
    return dbAnswer(ctx, err, 'event');
  }
  if (!data) return errorResponse(404, 'not_found', NO_EVENT);
  const detail = eventDetailOf(data);
  // How each sign-up's latest pass email went (step 6). If that cannot be read, the list still shows.
  if (Array.isArray(passes)) {
    const byId = new Map(passes.map((p) => [String(p.registration_id), p]));
    for (const r of detail.registrations) r.pass_email = passEmailOf(byId.get(String(r.id)));
  }
  // Its PayPal payments (step 7): paid online, and any flag. null for a sign-up with none. Not set if unreadable.
  if (Array.isArray(payments)) {
    const byId = new Map(payments.map((p) => [String(p.registration_id), p]));
    for (const r of detail.registrations) r.paypal = paypalOf(byId.get(String(r.id)));
  }
  detail.email = { configured: emailConfig(ctx.deps.env).configured };
  detail.paypal = paypalHealth(ctx.deps.env);
  return json(200, detail);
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

// POST payment: { registration_id, status, method, note }. A sign-up PayPal marked paid is for owners only
// (payment_online); the answer carries its PayPal payments again, since the change may have moved them.
async function payment(ctx) {
  const r = readPayment(ctx.body, ctx.staff.role);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.setPayment(ctx.staff.id, r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'payment');
  }
  const answer = { ok: true, changed: d?.changed === true, registration: registrationOf(d.registration), totals: totalsOf(d.totals) };
  await quietly(ctx, 'payments', async () => {
    const rows = await ctx.deps.store.registrationPayments?.(null, r.value.registrationId);
    if (Array.isArray(rows)) answer.registration.paypal = paypalOf(rows[0]);
  });
  return json(200, answer);
}

// POST payments/resolve (owners): { id }. A flagged PayPal payment has been dealt with (refunded or checked in
// PayPal). Answers the flags still open.
async function resolvePayment(ctx) {
  const r = readPaymentId(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.resolvePayment(ctx.staff.id, r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'payment flag');
  }
  return json(200, { ok: true, changed: d?.changed === true, payment_flags: await paymentFlags(ctx) });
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
  // The question columns follow the published sign-up form's order (step 15). If it cannot be read, they follow the
  // order the answers first appear in.
  let order = [];
  await quietly(ctx, 'site', async () => {
    const site = await store.site();
    const doc = site?.published?.doc ? upgradedDoc(site.published.doc) : null;
    order = formQuestions(doc, 'signup').map((q) => q.id);
  });
  const rows = exportRows(detail, order);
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

// GET waiver?id=<uuid> (owners, staff): one waiver wording a sign-up accepted (step 15), word for word.
async function waiver(ctx) {
  const id = ctx.url.searchParams.get('id');
  if (!isUuid(id)) return errorResponse(400, 'invalid', 'This waiver could not be found. Reload the sign-up.', 'id');
  let w;
  try {
    w = await ctx.deps.store.waiver(id);
  } catch (err) {
    return dbAnswer(ctx, err, 'waiver');
  }
  if (!w) return errorResponse(404, 'not_found', 'This waiver could not be found. Reload the sign-up.');
  return json(200, { waiver: waiverOfRow(w) });
}

// ---------------------------------------------------------------- email (step 6)

export const EMAIL_OFF =
  'Email is off on this deployment: nothing was sent and nothing was saved. To turn it on, add RESEND_API_KEY and ' +
  'EMAIL_FROM to the Vercel project and redeploy (see README).';

// 409 email_off while email is not set up. Everything that would send answers this before it saves anything.
function emailOff(ctx) {
  return emailConfig(ctx.deps.env).configured ? null : errorResponse(409, 'email_off', EMAIL_OFF);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function passWaitingOf(w) {
  if (!w || typeof w !== 'object') return null;
  return { waiting: Number(w.waiting) || 0, test_addresses: Number(w.test_addresses) || 0, undeliverable: Number(w.undeliverable) || 0 };
}

function selectionChanged(n) {
  const missing = Math.max(1, Number(n) || 1);
  return json(409, {
    error: {
      code: 'selection_changed',
      message: `${missing === 1 ? 'One sign-up' : `${missing} sign-ups`} you picked ${missing === 1 ? 'is' : 'are'} no longer on this event. Refresh the list and check your picks.`,
      field: 'registration_ids',
    },
    missing,
  });
}

// Sends one claimed email through deps.sendEmail and records how it went (admin_email_result). Never throws.
//   build(item)  { subject, text, html, keep }: keep puts subject and text on the email_log row (a pass)
//   hold         false for a single email nobody will continue (a test, a pass again): "not now" is a failure
function deliverer(ctx, claim, kind, build, { hold = true } = {}) {
  const { store, log } = ctx.deps;
  const config = emailConfig(ctx.deps.env);
  const send = ctx.deps.sendEmail || realSendEmail;
  return async (item) => {
    let t = null;
    let entry = null;
    let result;
    try {
      t = build(item);
      result = await send({
        kind, to: item.email, subject: t.subject, text: t.text, html: t.html, replyTo: config.replyTo,
        idempotencyKey: item.idempotency_key,
      }, { config, log, sleep: ctx.deps.sleep || wait, record: async (e) => { entry = e; } });
    } catch (err) {
      log.error(`admin: ${kind} could not be sent:`, codeOf(err));
      result = { status: 'failed', id: null, reason: 'error' };
    }
    const e = { ...(entry || {}), ...result, httpStatus: entry?.httpStatus ?? result?.httpStatus ?? null };
    let outcome = outcomeOf(e);
    if (!hold && outcome.status === 'queued') outcome = { status: 'failed', errorCode: outcome.errorCode };
    let stopped = false;
    try {
      const r = await store.emailResult({
        recipientId: item.recipient_id, claim, status: outcome.status, providerId: e.id ?? null,
        errorCode: outcome.errorCode, httpStatus: e.httpStatus, subject: t?.keep ? t.subject : null, body: t?.keep ? t.text : null,
      });
      stopped = r?.stopped === true;
    } catch (err) {
      // The claim runs out in five minutes and the next batch sends it again with the same idempotency key, so
      // Resend delivers it once.
      log.error(`admin: ${kind} ${outcome.status}, but the result could not be recorded:`, codeOf(err));
    }
    return { outcome, stopped };
  };
}

// Gives claimed emails a batch did not get to back to the queue.
function releaser(ctx, claim) {
  return async (item, reason) => {
    try {
      await ctx.deps.store.emailResult({ recipientId: item.recipient_id, claim, status: 'queued', errorCode: reason, httpStatus: reason ? 429 : null });
    } catch (err) {
      ctx.deps.log.error('admin: an email could not be given back to the queue:', codeOf(err));
    }
  };
}

function runBatch(ctx, items, claim, kind, build) {
  return sendBatch(items, {
    deliver: deliverer(ctx, claim, kind, build),
    release: releaser(ctx, claim),
    sleep: ctx.deps.sleep || wait,
    now: ctx.deps.now,
  });
}

// What a batch did, for the page: counts, and when to go on after a quota or a rate limit.
function batchOf(tally, now) {
  return {
    taken: tally.taken,
    sent: tally.sent,
    failed: tally.failed,
    not_sent: tally.not_sent,
    waiting: tally.waiting + tally.released,
    stopped: tally.stopped,
    quota: tally.quota,
    resume_at: tally.quota ? resumeAt(tally.quota, now) : null,
    wait_ms: tally.wait ? 1500 : 0,
  };
}

// The event, and who a message to its entrants goes to, as the preview and the test see it. { answer } on a refusal.
async function audienceFor(ctx, m, what) {
  let data;
  try {
    data = await ctx.deps.store.eventDetail(m.slug);
  } catch (err) {
    return { answer: dbAnswer(ctx, err, what) };
  }
  if (!data) return { answer: errorResponse(404, 'not_found', NO_EVENT) };
  const detail = eventDetailOf(data);
  const who = recipientsOf(detail.registrations, m.audience, m.ids);
  if (who.missing > 0) return { answer: selectionChanged(who.missing) };
  return { detail, who };
}

// The pay links of these sign-ups, as a Map of registration id to link: only when paying online is on and SITE_URL
// is set, and only for sign-ups that owe something on an event still to come (pay_tokens). If the tokens cannot be
// read the emails go without links. Never logged.
async function payLinks(ctx, ids) {
  const out = new Map();
  const env = ctx.deps.env;
  const list = [...new Set((ids || []).filter(isUuid))];
  if (!list.length || !paypalConfig(env).configured || !siteUrl(env)) return out;
  let tokens = null;
  await quietly(ctx, 'pay links', async () => { tokens = await ctx.deps.store.payTokens?.(list); });
  for (const [id, token] of Object.entries(tokens && typeof tokens === 'object' ? tokens : {})) {
    const link = payLink(token, env);
    if (link) out.set(id, link);
  }
  return out;
}

const withPayLink = (links) => (r) => ({ ...r, pay_url: links.get(String(r.id)) || null });

// The message as one address gets it. group is { email, registrations } from recipientsOf, or null. links: payLinks.
function messageFor(m, event, group, config, test = false, links = new Map()) {
  return eventMessage({
    subject: m.subject,
    body: m.body,
    event,
    signups: group ? group.registrations.map((r) => ({ ...signupForEmail(r), pay_url: links.get(String(r.id)) || null })) : [],
    includePass: m.includePass,
    canReply: Boolean(config.replyTo),
    test,
  });
}

const groupIds = (m, group) => (m.includePass && group ? group.registrations.map((r) => r.id) : []);

// GET emails?kind=&event=&before= (owners): the history, newest first, 50 at a time. On the first page, unfinished
// messages to entrants come too, whatever the filters, so they wait at the top with Continue and Stop.
async function listEmails(ctx) {
  const q = readHistoryQuery(ctx.url.searchParams);
  if (!q.ok) return refused(q);
  let data;
  try {
    data = await ctx.deps.store.listEmails({ ...q.value, limit: HISTORY_PAGE + 1 });
  } catch (err) {
    return dbAnswer(ctx, err, 'email history');
  }
  const rows = Array.isArray(data?.emails) ? data.emails : [];
  const page = rows.slice(0, HISTORY_PAGE);
  return json(200, {
    emails: page.map(emailRowOf),
    next: rows.length > HISTORY_PAGE ? cursorOf(page[page.length - 1]) : null,
    unfinished: (Array.isArray(data?.unfinished) ? data.unfinished : []).map(emailRowOf),
    email: emailHealth(ctx.deps.env),
  });
}

// GET email?id= (owners): one email, its body and every recipient.
async function emailDetail(ctx) {
  const id = ctx.url.searchParams.get('id');
  if (!isUuid(id)) return errorResponse(400, 'invalid', 'This email could not be found. Reload the history.', 'id');
  let d;
  try {
    d = await ctx.deps.store.emailDetail(id.toLowerCase());
  } catch (err) {
    return dbAnswer(ctx, err, 'email');
  }
  if (!d) return errorResponse(404, 'not_found', NO_EMAIL);
  return json(200, { email: emailDetailOf(d), sending: emailHealth(ctx.deps.env) });
}

// POST email/preview (owners): checks a message and answers how many emails it makes, who is left out and why, and
// the text as the first recipient gets it. Saves nothing, sends nothing, works with email off.
async function emailPreview(ctx) {
  const r = readMessage(ctx.body);
  if (!r.ok) return refused(r);
  const m = r.value;
  const a = await audienceFor(ctx, m, 'email preview');
  if (a.answer) return a.answer;
  const { detail, who } = a;
  const config = emailConfig(ctx.deps.env);
  const limit = dailyLimit(ctx.deps.env);
  let sentToday = null;
  await quietly(ctx, 'sent today', async () => {
    const n = Number(await ctx.deps.store.emailsSentToday?.());
    sentToday = Number.isFinite(n) ? n : null;
  });
  const n = who.emails.length;
  const first = who.emails[0] || null;
  const t = first ? messageFor(m, detail.event, first, config, false, await payLinks(ctx, groupIds(m, first))) : null;
  return json(200, {
    ok: true,
    emails: n,
    signups: who.emails.reduce((sum, g) => sum + g.registrations.length, 0),
    shared: who.emails.filter((g) => g.registrations.length > 1).length,
    left_out: who.testAddresses.map((g) => ({
      email: g.email, pass_codes: g.registrations.map((x) => x.pass_code), reason: 'test_address',
    })),
    preview: t ? { to: first.email, subject: t.subject, text: t.text } : null,
    test_to: ctx.staff.email,
    email: { configured: config.configured },
    daily: {
      limit,
      sent_today: sentToday,
      left_today: limit && sentToday != null ? Math.max(limit - sentToday, 0) : null,
      fits: !limit || sentToday == null ? true : sentToday + n <= limit,
    },
  });
}

// POST email/test (owners): the message as the first recipient would get it, with "Test:" before the subject, to
// the owner's own address from their staff row. Nothing else is ever an address the portal sends a test to.
async function emailTest(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readMessage(ctx.body, { requestId: true });
  if (!r.ok) return refused(r);
  const m = r.value;
  const a = await audienceFor(ctx, m, 'test email');
  if (a.answer) return a.answer;
  let t;
  try {
    t = await ctx.deps.store.testEmail(ctx.staff.id, m);
  } catch (err) {
    return dbAnswer(ctx, err, 'test email');
  }
  if (!t?.item) {
    return json(200, { ok: true, replayed: true, to: t?.to ?? ctx.staff.email, status: t?.status ?? null, reason: t?.reason ?? null });
  }
  const config = emailConfig(ctx.deps.env);
  const first = a.who.emails[0] || null;
  const links = await payLinks(ctx, groupIds(m, first));
  const deliver = deliverer(ctx, t.claim, 'test', () => messageFor(m, a.detail.event, first, config, true, links), { hold: false });
  const { outcome } = await deliver(t.item);
  return json(200, { ok: true, replayed: false, to: t.to ?? ctx.staff.email, status: outcome.status, reason: outcome.errorCode });
}

// POST email/send (owners): saves the message and one queued recipient per address, in one transaction, if the
// number of emails is still the one the preview showed. Sends nothing: the page then calls email/continue.
async function emailSend(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readMessage(ctx.body, { requestId: true, expectedCount: true });
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.queueEmail(ctx.staff.id, r.value);
  } catch (err) {
    const code = dbCode(err);
    if (code === 'selection_changed') return selectionChanged(dbDetail(err));
    if (code === 'audience_changed') {
      const n = Number(dbDetail(err));
      if (Number.isInteger(n)) {
        return json(409, {
          error: {
            code: 'audience_changed',
            message: `Who gets this message has changed since the preview: it is now ${plural(n, 'email', 'emails')}. Nothing was sent. Look at the preview again, then send.`,
            field: null,
          },
          emails: n,
        });
      }
    }
    return dbAnswer(ctx, err, 'send');
  }
  return json(200, { ok: true, id: d?.id, replayed: d?.replayed === true, counts: countsOf(d?.counts) });
}

// POST email/continue (owners): { id }. Sends the next batch of a saved message and answers the counts so far.
async function emailContinue(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readEmailId(ctx.body);
  if (!r.ok) return refused(r);
  let t;
  try {
    t = await ctx.deps.store.takeEmail(ctx.staff.id, r.value, BATCH_SIZE);
  } catch (err) {
    return dbAnswer(ctx, err, 'continue');
  }
  const config = emailConfig(ctx.deps.env);
  const e = t?.email || {};
  const items = Array.isArray(t?.items) ? t.items : [];
  const links = e.include_pass === true
    ? await payLinks(ctx, items.flatMap((i) => (Array.isArray(i.signups) ? i.signups.map((x) => x.id) : [])))
    : new Map();
  const tally = await runBatch(ctx, items, t?.claim, 'event_message', (item) => eventMessage({
    subject: e.subject, body: e.body, event: e.event, signups: (item.signups || []).map(withPayLink(links)),
    includePass: e.include_pass === true, canReply: Boolean(config.replyTo),
  }));
  tally.not_sent += Number(t?.not_sent) || 0;

  let row;
  try {
    row = await ctx.deps.store.emailRow(r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'continue');
  }
  if (!row) return errorResponse(404, 'not_found', NO_EMAIL);
  const email = emailRowOf(row);
  return json(200, {
    ok: true,
    batch: batchOf(tally, ctx.deps.now()),
    email,
    left: email.counts.queued,
    // Nothing taken while some are queued: another tab or phone is sending them. Wait a moment and ask again.
    busy_elsewhere: items.length === 0 && (Number(t?.not_sent) || 0) === 0 && email.counts.queued > 0,
  });
}

// POST email/stop (owners): { id }. Everyone still queued is marked not sent, reason stopped. Works with email off.
async function emailStop(ctx) {
  const r = readEmailId(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.stopEmail(ctx.staff.id, r.value);
    return json(200, { ok: true, changed: d?.changed === true, stopped: Number(d?.stopped) || 0, email: emailRowOf(d.email) });
  } catch (err) {
    return dbAnswer(ctx, err, 'stop');
  }
}

// POST email/retry (owners): { id }. Failed recipients go back in the queue, except failures that can never work.
async function emailRetry(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readEmailId(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.retryEmail(ctx.staff.id, r.value);
    return json(200, { ok: true, changed: d?.changed === true, requeued: Number(d?.requeued) || 0, email: emailRowOf(d.email) });
  } catch (err) {
    return dbAnswer(ctx, err, 'retry');
  }
}

// POST passes/send (owners): { event, after }. Sends the next batch of waiting pass emails: sign-ups on listed events
// that have not taken place, with no pass recorded as sent, the same as scripts/send-pending-passes.mjs. A test
// address is never sent to. after is the cursor the last batch of this run answered.
async function passesSend(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readPassesRun(ctx.body);
  if (!r.ok) return refused(r);
  let t;
  try {
    t = await ctx.deps.store.takePasses(ctx.staff.id, { ...r.value, limit: BATCH_SIZE });
  } catch (err) {
    return dbAnswer(ctx, err, 'waiting passes');
  }
  const config = emailConfig(ctx.deps.env);
  const items = Array.isArray(t?.items) ? t.items : [];
  const links = await payLinks(ctx, items.map((i) => i.details?.registration_id));
  const tally = await runBatch(ctx, items, t?.claim, 'pass', (item) => ({
    ...passEmail(item.details, { canReply: Boolean(config.replyTo), payUrl: links.get(String(item.details?.registration_id)) || null }),
    keep: true,
  }));

  // The run goes on after the last pass that is done with (sent, failed or not sent), so a failure is not tried again
  // and again within one run. A pass held back by a quota or a rate limit ends the batch and stays queued, and any the
  // batch gave back are queued too: the cursor stays before them, and the next call takes them again.
  const done = items.length - tally.released - tally.waiting;
  const last = done > 0 ? items[done - 1] : null;
  const after = last ? cursorOf(last.cursor) : (r.value.afterAt ? `${r.value.afterAt}~${r.value.afterId}` : null);
  const left = (Number(t?.left) || 0) + tally.released + tally.waiting;

  const waiting = await passCounts(ctx);
  return json(200, { ok: true, batch: batchOf(tally, ctx.deps.now()), after, left, pass_emails: passWaitingOf(waiting) });
}

// POST pass/resend (owners and staff): { registration_id, request_id }. Emails that sign-up its pass again, to its
// contact address as it is now. A new request_id per press: a double tap sends one. Not within a minute of the last.
async function passResend(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readResend(ctx.body);
  if (!r.ok) return refused(r);
  let t;
  try {
    t = await ctx.deps.store.resendPass(ctx.staff.id, r.value);
  } catch (err) {
    if (dbCode(err) === 'too_soon') {
      const s = Math.min(60, Math.max(1, Number(dbDetail(err)) || 60));
      return json(409, {
        error: {
          code: 'too_soon',
          message: `A pass went to this sign-up less than a minute ago. Wait ${plural(s, 'second', 'seconds')} before sending it again.`,
          field: null,
        },
        retry_after: s,
      });
    }
    return dbAnswer(ctx, err, 'pass again');
  }
  if (!t?.item) {
    return json(200, { ok: true, replayed: true, status: t?.status ?? null, reason: t?.reason ?? null, at: t?.at ?? null });
  }
  const config = emailConfig(ctx.deps.env);
  const links = await payLinks(ctx, [t.item.details?.registration_id]);
  const deliver = deliverer(ctx, t.claim, 'pass', (item) => ({
    ...passEmail(item.details, { canReply: Boolean(config.replyTo), payUrl: links.get(String(item.details?.registration_id)) || null }),
    keep: true,
  }), { hold: false });
  const { outcome } = await deliver(t.item);
  return json(200, {
    ok: true,
    replayed: t.replayed === true,
    status: outcome.status,
    reason: outcome.errorCode,
    at: new Date(ctx.deps.now()).toISOString(),
    resume_at: resumeAt(outcome.errorCode, ctx.deps.now()),
  });
}

// ---------------------------------------------------------------- events, results, records and claims (step 8)

const EVENT_LABELS = {
  slug: 'the web address', name: 'the name', event_date: 'the date', checkin_time: 'the check-in time',
  start_time: 'the start time', sunset_time: 'the sunset time', venue: 'the venue', address: 'the address',
  city: 'the city', kind: 'free, paid or hosted', fee_adult_cents: 'the adult fee', fee_youth_cents: 'the youth fee',
  capacity: 'the capacity', host_fee_cents: 'the host fee', host_up_to: 'how many guests the host fee covers',
  status: 'the status', challenges: 'the challenges', schedule: 'the schedule',
};

const RESULT_FIELD_TEXT = {
  challenge: 'Choose a challenge.',
  name: 'Keep the name to one line of at most 40 characters.',
  value: 'Enter a time from 0:01 to 59:59, or reps from 1 to 999.',
  date: 'Pick a day that has already come, from 2000 on.',
  request_id: 'Reload the page and add the result again.',
};

const IN_USE = {
  status: 'Only a draft can be deleted. Close the event or mark it past instead.',
  registrations: 'This event has sign-ups, so it cannot be deleted.',
  messages: 'Messages are linked to this event, so it cannot be deleted.',
  emails: 'Emails were sent about this event, so it cannot be deleted.',
  results: 'This event has results, so it cannot be deleted.',
  payments: 'Payments are linked to this event, so it cannot be deleted.',
  media: 'This event has photos or videos, so it cannot be deleted. Delete them, or move them to no event, first.',
};

export const CHANGED_ELSEWHERE =
  'Someone else saved this event since you opened it. Nothing you changed was saved. Here it is as it is now: make your change again.';

const listOf = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// The step 8 codes that carry a field name or a list in their DETAIL; anything else as dbAnswer answers it.
function step8Answer(ctx, err, what) {
  const code = dbCode(err);
  const detail = dbDetail(err);
  if (code === 'invalid_event') {
    const field = Object.hasOwn(EVENT_LABELS, detail ?? '') ? detail : null;
    return errorResponse(400, 'invalid_event', field ? `Check ${EVENT_LABELS[field]}.` : 'This request could not be read. Reload the page and try again.', field);
  }
  if (code === 'invalid_result' || code === 'invalid_record') {
    const field = Object.hasOwn(RESULT_FIELD_TEXT, detail ?? '') ? detail : null;
    return errorResponse(400, code, field ? RESULT_FIELD_TEXT[field] : 'This request could not be read. Reload the page and try again.', field);
  }
  if (code === 'has_signups') {
    return detail === 'kind'
      ? errorResponse(409, 'has_signups', 'This event has sign-ups, so free, paid or hosted cannot change.', 'kind')
      : errorResponse(409, 'has_signups', 'This event has sign-ups, so it cannot go back to a draft. Close it instead.', 'status');
  }
  if (code === 'has_results') {
    const ids = String(detail ?? '').split(',').filter(isChallenge);
    const names = ids.map((c) => CHALLENGES[c].name);
    return json(409, {
      error: {
        code: 'has_results',
        message: names.length
          ? `${listOf(names)} already ${names.length === 1 ? 'has' : 'have'} results on this event. Remove those results first, or keep the challenge.`
          : 'A challenge you took off already has results on this event. Remove those results first, or keep the challenge.',
        field: 'challenges',
      },
      challenges: ids,
    });
  }
  if (code === 'in_use') {
    const why = Object.hasOwn(IN_USE, detail ?? '') ? detail : null;
    return json(409, { error: { code: 'in_use', message: why ? IN_USE[why] : 'This event is in use, so it cannot be deleted.', field: null }, in_use: why });
  }
  return dbAnswer(ctx, err, what);
}

// POST event/create (owners): { slug, name, event_date, kind, ...any other field but status }. Always a draft.
async function createEvent(ctx) {
  const r = readEventCreate(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.createEvent(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'new event');
  }
  return json(200, { ok: true, event: adminEventOf(d?.event) });
}

// POST event/update (owners): { slug, updated_at, ...the fields that changed }. If someone saved the event since
// updated_at, nothing is saved: 409 changed_elsewhere with the event as it is now, so the screen can show it.
async function updateEvent(ctx) {
  const r = readEventUpdate(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.updateEvent(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'event change');
  }
  const event = adminEventOf(d?.event);
  if (d?.changed_elsewhere === true) {
    return json(409, { error: { code: 'changed_elsewhere', message: CHANGED_ELSEWHERE, field: null }, event });
  }
  return json(200, {
    ok: true,
    changed: d?.changed === true,
    fields: Array.isArray(d?.fields) ? d.fields.filter((f) => typeof f === 'string') : [],
    event,
    warnings: warningsOf(d?.warnings),
  });
}

// POST event/delete (owners): { slug }. Only a draft that nothing refers to (409 in_use otherwise).
async function deleteEvent(ctx) {
  const slug = readSlug(ctx.body.slug);
  if (!slug.ok) return refused(slug);
  let d;
  try {
    d = await ctx.deps.store.deleteEvent(ctx.staff.id, slug.value);
  } catch (err) {
    return step8Answer(ctx, err, 'event delete');
  }
  return json(200, { ok: true, deleted: { slug: d?.deleted?.slug ?? slug.value } });
}

// GET results?event=dec19 (owner, staff): the Results screen. Any status; drafts too, though nothing can be entered
// before the event's date.
async function resultsScreen(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('event'), 'event');
  if (!slug.ok) return refused(slug);
  let d;
  try {
    d = await ctx.deps.store.results(slug.value);
  } catch (err) {
    return step8Answer(ctx, err, 'results');
  }
  if (!d) return errorResponse(404, 'not_found', NO_EVENT);
  return json(200, resultsScreenOf(d));
}

// What every results change answers: the Results screen as saved.
const screenOf = (d) => (d && typeof d === 'object' ? resultsScreenOf(d) : null);

// POST results/save (owner, staff): { event, challenge, id, name, value, request_id }. No id adds one, idempotent on
// request_id; an id changes that result.
async function saveResult(ctx) {
  const r = readResultSave(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.saveResult(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'result');
  }
  return json(200, {
    ok: true, changed: d?.changed === true, replayed: d?.replayed === true, result_id: d?.result_id ?? r.value.id,
    results: screenOf(d?.results),
  });
}

// POST results/remove (owner, staff): { id }. Its open claims are closed; a record made from it stays.
async function removeResult(ctx) {
  const r = readResultId(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.removeResult(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'result removal');
  }
  return json(200, { ok: true, removed: d?.removed ?? r.value, claims_closed: Number(d?.claims_closed) || 0, results: screenOf(d?.results) });
}

// POST results/publish: { event, published }. Anyone on the team publishes; only an owner takes results down.
async function publishResults(ctx) {
  const r = readPublish(ctx.body);
  if (!r.ok) return refused(r);
  if (!r.value.published && ctx.staff.role !== 'owner') {
    return errorResponse(403, 'forbidden', 'Only an owner can take results off the site.');
  }
  let d;
  try {
    d = await ctx.deps.store.publishResults(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'publish');
  }
  return json(200, { ok: true, changed: d?.changed === true, results: screenOf(d?.results) });
}

// POST record/set: { result_id } (anyone on the team: a named result on a published event that beats the record),
// or { challenge, name, value, date } by hand (owners). A record never changes by itself.
async function setRecord(ctx) {
  const r = readRecordSet(ctx.body);
  if (!r.ok) return refused(r);
  if (r.value.byHand && ctx.staff.role !== 'owner') {
    return errorResponse(403, 'forbidden', 'Only an owner can set a record by hand.');
  }
  let d;
  try {
    d = await ctx.deps.store.setRecord(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'record');
  }
  return json(200, { ok: true, changed: d?.changed === true, records: recordsOf(d?.records) });
}

// POST claims/assign (owner, staff): { id } of a claim. The result gets the claimed name; this claim and the other
// open claims on that result are marked done.
async function assignClaim(ctx) {
  const r = readClaimId(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.assignClaim(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'claim');
  }
  return json(200, {
    ok: true, changed: d?.changed === true, event: d?.event ?? null, result_id: d?.result_id ?? null,
    other_claims_closed: Number(d?.other_claims_closed) || 0, results: screenOf(d?.results),
  });
}

// POST claims/dismiss (owner, staff): { id } of a claim. Marked done; nothing else changes.
async function dismissClaim(ctx) {
  const r = readClaimId(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.dismissClaim(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'claim');
  }
  return json(200, { ok: true, changed: d?.changed === true, event: d?.event ?? null });
}

// ---------------------------------------------------------------- photos and videos (step 9)

export const MEDIA_OFF =
  'Uploading is off on this deployment: no Vercel Blob store is connected. Photos and videos already on the site stay as they are.';
export const STORE_DOWN =
  'The photo store cannot be reached right now. Nothing was changed. Try again in a minute.';

const MEDIA_FIELD_TEXT = {
  alt: 'Check the description (alt text).', caption: 'Check the caption.', note: 'Check the note.',
  date_label: 'Check the date.', credit: 'Check the credit.', focus: 'The focus point is two percentages, such as 50% 24%.',
  kind: 'Pick a photo or a video.', type: 'Photos go up as JPEG, videos as MP4 or MOV.', size: 'This file is empty. Pick it again.',
};

function mediaOff() {
  return errorResponse(503, 'media_off', MEDIA_OFF);
}

// The store could not be reached, or refused: a code in the log, a plain answer.
function storeDown(ctx, err, what) {
  ctx.deps.log.error(`admin: blob ${what} failed:`, err?.code || codeOf(err));
  return errorResponse(502, 'storage_unavailable', STORE_DOWN);
}

// The step 9 codes that carry a field or a number in their DETAIL; anything else as step8Answer answers it.
function mediaAnswer(ctx, err, what) {
  const code = dbCode(err);
  const detail = dbDetail(err);
  if (code === 'invalid_media') {
    const field = Object.hasOwn(MEDIA_FIELD_TEXT, detail ?? '') ? detail : null;
    return errorResponse(400, 'invalid', field ? MEDIA_FIELD_TEXT[field] : 'This request could not be read. Reload the page and try again.', field);
  }
  if (code === 'storage_full') {
    const { storageBytes } = blobConfig(ctx.deps.env);
    const storage = storageOf(Number(detail) || 0, storageBytes);
    return json(409, {
      error: {
        code: 'storage_full',
        message: `The photo store is nearly full (${storage.text}). Delete photos or videos nobody needs, or ask an owner to raise the limit, then try again.`,
        field: null,
      },
      storage,
    });
  }
  return step8Answer(ctx, err, what);
}

const meFor = (ctx) => ({ id: ctx.staff.id, role: ctx.staff.role });

// GET media?event=<slug> (owner, staff): the event's Photos part, or without it the Media tab.
async function mediaScreen(ctx) {
  const q = readMediaQuery(ctx.url);
  if (!q.ok) return refused(q);
  let d;
  try {
    d = await ctx.deps.store.media(q.value);
  } catch (err) {
    return mediaAnswer(ctx, err, 'media');
  }
  if (!d) return errorResponse(404, 'not_found', NO_EVENT);
  const out = mediaScreenOf(d, meFor(ctx), blobConfig(ctx.deps.env));
  // Where the site document uses each item (step 13), live and in the draft, in words only. A nicety: without it the
  // tab still works, and hiding or deleting asks no second tap.
  let site = null;
  await quietly(ctx, 'media on site', async () => { site = await ctx.deps.store.site(); });
  const live = mediaUsesOf(site?.published?.doc ? upgradedDoc(site.published.doc) : null);
  const draft = mediaUsesOf(site?.draft?.doc ? upgradedDoc(site.draft.doc) : null);
  for (const item of out.items) item.on_site = { published: live[item.id] || [], draft: draft[item.id] || [] };
  return json(200, out);
}

function upgradedDoc(doc) {
  return versionOf({ doc })?.doc || null;
}

// After a change to an item the published version uses (step 13), clear the site's pages from the CDN, as a publish
// does: the item's words or file are drawn into the page. If it cannot, the change stands and a code is logged.
async function purgeIfUsed(ctx, id) {
  let site = null;
  try {
    site = await ctx.deps.store.site();
  } catch (err) {
    ctx.deps.log.error('admin: site cache not checked:', codeOf(err));
    return;
  }
  const doc = site?.published?.doc ? upgradedDoc(site.published.doc) : null;
  if (!doc || !mediaIdsOf(doc).includes(id)) return;
  try {
    await ctx.deps.purgeSite();
  } catch (err) {
    ctx.deps.log.error('admin: site cache not cleared:', codeOf(err));
  }
}

// POST media/upload (owner, staff): { request_id, event, kind, width, height, duration, files }. Makes the row
// (uploading, hidden) and answers one presigned PUT URL per file. The same request_id answers the same row with fresh
// URLs; once it is ready, with none.
async function mediaUpload(ctx) {
  const config = blobConfig(ctx.deps.env);
  if (!config.configured) return mediaOff();
  const r = readUpload(ctx.body, config);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.mediaUpload(ctx.staff.id, r.value, config.storageBytes);
  } catch (err) {
    return mediaAnswer(ctx, err, 'upload');
  }
  const media = mediaItemOf(d?.media || {}, meFor(ctx));
  if (media.status === 'ready') return json(200, { ok: true, replayed: true, media, uploads: [] });
  let uploads;
  try {
    uploads = await Promise.all(filesOf(d?.files).map(async (f) => {
      const p = await ctx.deps.blob.presignPut(f.pathname, { type: f.type, size: f.size, now: ctx.deps.now() });
      return { role: f.role, url: p.url, type: f.type, size: f.size, valid_until: p.valid_until };
    }));
  } catch (err) {
    return storeDown(ctx, err, 'presign');
  }
  return json(200, { ok: true, replayed: d?.replayed === true, media, uploads });
}

// POST media/confirm (owner, staff): { id }. Checks both files in the store (there, the size sent, the type sent),
// then the row is ready and hidden. A file that does not match changes nothing: 409 upload_incomplete.
async function mediaConfirm(ctx) {
  const id = readMediaId(ctx.body);
  if (!id.ok) return refused(id);
  let item;
  let files;
  try {
    [item, files] = await Promise.all([ctx.deps.store.mediaItem(id.value), ctx.deps.store.mediaFiles(id.value)]);
  } catch (err) {
    return mediaAnswer(ctx, err, 'confirm');
  }
  if (!item) return errorResponse(404, 'not_found', DB_ERRORS.media_not_found[2]);
  if (item.status === 'ready') return json(200, { ok: true, changed: false, media: mediaItemOf(item, meFor(ctx)) });
  if (!blobConfig(ctx.deps.env).configured) return mediaOff();
  const expected = filesOf(files);
  let heads;
  try {
    heads = await Promise.all(expected.map((f) => ctx.deps.blob.head(f.pathname)));
  } catch (err) {
    return storeDown(ctx, err, 'head');
  }
  const check = checkUploaded(expected, heads);
  if (!check.ok) {
    ctx.deps.log.error('admin: media confirm refused:', check.role, check.reason);
    return json(409, {
      error: { code: 'upload_incomplete', message: UPLOAD_PROBLEMS[check.reason], field: null },
      problem: { role: check.role, reason: check.reason },
    });
  }
  let d;
  try {
    d = await ctx.deps.store.mediaConfirm(ctx.staff.id, id.value, check.fileUrl, check.thumbUrl);
  } catch (err) {
    return mediaAnswer(ctx, err, 'confirm');
  }
  return json(200, { ok: true, changed: d?.changed === true, media: mediaItemOf(d?.media || {}, meFor(ctx)) });
}

// POST media/update (owner, staff): { id, ...any of caption, alt, note, date_label, credit, focus, visible, event }.
async function mediaUpdate(ctx) {
  const r = readMediaUpdate(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.mediaUpdate(ctx.staff.id, r.value.id, r.value.fields);
  } catch (err) {
    return mediaAnswer(ctx, err, 'media change');
  }
  if (d?.changed === true) await purgeIfUsed(ctx, r.value.id);
  return json(200, {
    ok: true,
    changed: d?.changed === true,
    fields: Array.isArray(d?.fields) ? d.fields.filter((f) => typeof f === 'string') : [],
    media: mediaItemOf(d?.media || {}, meFor(ctx)),
  });
}

// POST media/place (owner, staff): { list: 'event' | 'gallery' | 'home', event, ids }.
async function mediaPlace(ctx) {
  const r = readPlace(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.mediaPlace(ctx.staff.id, r.value);
  } catch (err) {
    return mediaAnswer(ctx, err, 'media order');
  }
  return json(200, {
    ok: true, changed: d?.changed === true, list: r.value.list, event: r.value.event,
    ids: Array.isArray(d?.ids) ? d.ids : r.value.ids, places: placesOf(d?.places),
  });
}

// POST media/feature (owner, staff): { id, feature: 'reel' | 'drone' | null }.
async function mediaFeature(ctx) {
  const r = readFeature(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.mediaFeature(ctx.staff.id, r.value.id, r.value.feature);
  } catch (err) {
    return mediaAnswer(ctx, err, 'media feature');
  }
  return json(200, { ok: true, changed: d?.changed === true, media: mediaItemOf(d?.media || {}, meFor(ctx)), places: placesOf(d?.places) });
}

// POST media/delete: { id }. Owners delete anything; staff only their own upload while it has never been shown. The
// files go from the store first, then the row. If the store refuses, the row stays and the answer says try again.
async function mediaDelete(ctx) {
  const id = readMediaId(ctx.body);
  if (!id.ok) return refused(id);
  let what;
  try {
    what = await ctx.deps.store.mediaDeletable(ctx.staff.id, id.value);
  } catch (err) {
    if (dbCode(err) === 'media_not_found') return json(200, { ok: true, deleted: id.value, already: true });
    return mediaAnswer(ctx, err, 'media delete');
  }
  const pathnames = Array.isArray(what?.pathnames) ? what.pathnames.filter((p) => typeof p === 'string') : [];
  if (pathnames.length) {
    if (!blobConfig(ctx.deps.env).configured) return mediaOff();
    try {
      await ctx.deps.blob.del(pathnames);
    } catch (err) {
      return storeDown(ctx, err, 'delete');
    }
  }
  let d;
  try {
    d = await ctx.deps.store.mediaDelete(ctx.staff.id, id.value);
  } catch (err) {
    if (dbCode(err) === 'media_not_found') return json(200, { ok: true, deleted: id.value, already: true });
    return mediaAnswer(ctx, err, 'media delete');
  }
  await purgeIfUsed(ctx, id.value);
  return json(200, { ok: true, deleted: id.value, places: placesOf(d?.places) });
}

// POST media/clear (owners): deletes every upload started more than 24 hours ago and never finished, files first.
async function mediaClear(ctx) {
  let rows;
  try {
    rows = await ctx.deps.store.mediaUnfinished();
  } catch (err) {
    return mediaAnswer(ctx, err, 'unfinished uploads');
  }
  rows = (Array.isArray(rows) ? rows : []).filter((x) => x && typeof x.id === 'string');
  if (!rows.length) return json(200, { ok: true, cleared: 0 });
  const pathnames = rows.filter((x) => x.storage === 'blob')
    .flatMap((x) => (Array.isArray(x.pathnames) ? x.pathnames : [])).filter((p) => typeof p === 'string');
  if (pathnames.length) {
    if (!blobConfig(ctx.deps.env).configured) return mediaOff();
    try {
      // the store takes at most 1,000 at a time
      for (let i = 0; i < pathnames.length; i += 1000) await ctx.deps.blob.del(pathnames.slice(i, i + 1000));
    } catch (err) {
      return storeDown(ctx, err, 'clear');
    }
  }
  let d;
  try {
    d = await ctx.deps.store.mediaClear(ctx.staff.id, rows.map((x) => x.id));
  } catch (err) {
    return mediaAnswer(ctx, err, 'unfinished uploads');
  }
  return json(200, { ok: true, cleared: Number(d?.cleared) || 0 });
}

// ---------------------------------------------------------------- the table

const ANY_ROLE = ROLES;
// A message of 5,000 characters and 500 picked sign-ups fit with room to spare; every other route keeps 10 KB.
export const COMPOSER_BODY_BYTES = 64 * 1024;
// An event with a schedule of 20 lines in any script fits in 32 KB.
export const EVENT_BODY_BYTES = 32 * 1024;
// A gallery of 500 ids fits in 24 KB.
export const PLACE_BODY_BYTES = 24 * 1024;

// access: 'public' (no session needed) or 'signed_in'. roles: who may call it. duringPasswordChange: still allowed
// while must_change_password is set. maxBody: the largest JSON body the route reads, when not 10 KB.
// ---------------------------------------------------------------- the site document (step 11)

const SITE_CHANGED = 'The draft was changed on another phone at the same moment. Look at it as it is now before saving again.';

function invalidDocument(errors) {
  return json(400, {
    error: { code: 'invalid_document', message: `The document has ${errors.length === 1 ? 'a problem' : `${errors.length} problems`}. Nothing was saved.`, field: 'doc' },
    errors,
  });
}

function siteChanged(d) {
  return json(409, { error: { code: 'changed_elsewhere', message: SITE_CHANGED, field: null }, draft: versionOf(d?.draft) });
}

// GET site (owner, staff): the draft and the published version with their documents, the last 50 versions, the spec
// the editor follows and the default document, and whether publishing is allowed here.
async function siteScreen(ctx) {
  let d;
  try {
    d = await ctx.deps.store.site();
  } catch (err) {
    return dbAnswer(ctx, err, 'site');
  }
  // The history's counts are a nicety: without them the screen still works.
  let changes = {};
  let firsts = {};
  const ids = (Array.isArray(d?.versions) ? d.versions : []).map((v) => v?.id).filter(isUuid);
  await quietly(ctx, 'site changes', async () => {
    const rows = await ctx.deps.store.siteChanges?.(ids);
    changes = changesOf(rows);
    firsts = firstsOf(rows);
  });
  return json(200, {
    ok: true, ...siteOf(d, changes, firsts), spec: specJson(), default: defaultDocument(), publish_here: publishAllowed(ctx.deps.env),
  });
}

// POST site/preview-link (owner, staff): { id, kind, page }. A preview address for one version (lib/site/preview.js):
// kind frame for the Editor's own pane (2 hours), share for "Copy a preview link" (24 hours). Recorded in the audit
// log first (the version's number and the kind, never the token); no row, no link. The token is never logged.
async function sitePreviewLink(ctx) {
  const r = readPreviewLink(ctx.body);
  if (!r.ok) return refused(r);
  const key = previewKey(ctx.deps.env);
  if (!key) return errorResponse(503, 'preview_off', 'Preview links need the server\'s secret key, which is not set here.');
  let v;
  try {
    v = await ctx.deps.store.siteVersion(r.value.id);
  } catch (err) {
    return dbAnswer(ctx, err, 'site preview link');
  }
  if (!v || !isUuid(v.id)) return errorResponse(404, 'not_found', 'That version is not there any more.');
  const made = makeToken({ id: v.id, kind: r.value.kind, key, now: ctx.deps.now });
  try {
    await ctx.deps.store.audit(ctx.staff.id, 'site_preview_link', 'site_version', v.id,
      { version: Number.isInteger(v.number) ? v.number : null, kind: r.value.kind });
  } catch (err) {
    return dbAnswer(ctx, err, 'site preview link');
  }
  return json(200, { ok: true, url: ctx.url.origin + previewPath(r.value.page, made.token, r.value.kind), expires_at: made.expires_at });
}

// GET site/media (owner, staff): the ready photos for the share-picture picker, and what the site's photo places
// show, for Editor Mode's Photos and video group. Only what a picker needs (lib/media.js sitePickerOf).
async function siteMedia(ctx) {
  let d;
  try {
    d = await ctx.deps.store.media(null);
  } catch (err) {
    return dbAnswer(ctx, err, 'site media');
  }
  return json(200, { ok: true, ...sitePickerOf(d, { configured: blobConfig(ctx.deps.env).configured }) });
}

// GET site/version?id= (owner, staff): one version with its document.
async function siteVersion(ctx) {
  const id = readSiteVersionId(ctx.url.searchParams.get('id'));
  if (!id.ok) return refused(id);
  let d;
  try {
    d = await ctx.deps.store.siteVersion(id.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'site version');
  }
  return json(200, { ok: true, version: versionOf(d) });
}

// POST site/draft (owner, staff): { doc, updated_at, note }. The document is validated first: 400 invalid_document with
// every error, and nothing saved. updated_at is the draft's as loaded, or null when there was none. If the draft has
// changed since, nothing is saved: 409 changed_elsewhere with the draft as it is now.
async function siteDraft(ctx) {
  const r = readSiteDraft(ctx.body);
  if (!r.ok) return refused(r);
  const doc = checkDocument(r.value.doc);
  if (!doc.ok) return invalidDocument(doc.errors);
  let d;
  try {
    d = await ctx.deps.store.siteSave(ctx.staff.id, { doc: doc.value, updatedAt: r.value.updatedAt, note: r.value.note });
  } catch (err) {
    return dbAnswer(ctx, err, 'site draft');
  }
  if (d?.changed_elsewhere === true) return siteChanged(d);
  return json(200, { ok: true, created: d?.created === true, draft: versionOf(d?.draft) });
}

// POST site/publish (owner, staff): { id, updated_at }. Refused on a preview deployment. The draft is validated again,
// published, and the pages are cleared from the CDN. If the clearing fails, the publish still stands and the answer
// says cache: 'not_cleared': the pages catch up within the hour.
async function sitePublish(ctx) {
  if (!publishAllowed(ctx.deps.env)) return errorResponse(409, 'publish_on_live_site', PUBLISH_ON_PREVIEW);
  const r = readSiteDraftRef(ctx.body);
  if (!r.ok) return refused(r);
  let version;
  try {
    version = await ctx.deps.store.siteVersion(r.value.id);
  } catch (err) {
    return dbAnswer(ctx, err, 'site publish');
  }
  if (version?.status === 'draft') {
    const doc = checkDocument(version.doc);
    if (!doc.ok) return invalidDocument(doc.errors);
  }
  let d;
  try {
    d = await ctx.deps.store.sitePublish(ctx.staff.id, r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'site publish');
  }
  if (d?.published !== true) return siteChanged(d);
  let cache = 'cleared';
  try {
    await ctx.deps.purgeSite();
  } catch (err) {
    cache = 'not_cleared';
    ctx.deps.log.error('admin: site cache not cleared:', codeOf(err));
  }
  return json(200, { ok: true, published: versionOf(d.version), previous: Number.isInteger(d.previous) ? d.previous : null, cache });
}

// POST site/discard (owner, staff): { id, updated_at }. The draft is put away, kept as an archived version.
async function siteDiscard(ctx) {
  const r = readSiteDraftRef(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.siteDiscard(ctx.staff.id, r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'site discard');
  }
  if (d?.discarded !== true) return siteChanged(d);
  return json(200, { ok: true, discarded: versionOf(d.version) });
}

// POST site/restore (owner, staff): { id }. A new draft with that version's document. 409 draft_exists while there is
// a draft.
async function siteRestore(ctx) {
  const id = readSiteVersionId(ctx.body.id);
  if (!id.ok) return refused(id);
  let d;
  try {
    d = await ctx.deps.store.siteRestore(ctx.staff.id, id.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'site restore');
  }
  return json(200, { ok: true, draft: versionOf(d?.draft) });
}

// ---------------------------------------------------------------- help, the checklist and two editors (step 16)

export const LINKS_RATE_MESSAGE = 'Links were checked many times in the last few minutes. Wait a few minutes and try again.';

// GET site/state (owner, staff): where the draft and the published version stand, with names and no documents, for
// Editor Mode's check every 30 seconds (lib/site/versions.js siteStateOf).
async function siteState(ctx) {
  let d;
  try {
    d = await ctx.deps.store.siteState();
  } catch (err) {
    return dbAnswer(ctx, err, 'site state');
  }
  return json(200, { ok: true, ...siteStateOf(d, ctx.staff.id) });
}

// POST site/check-links (owner, staff): { urls }, 1 to 40 distinct https:// addresses from the draft. Each is answered
// ok, not_found, server_error, no_such_site or could_not_check (lib/site/links.js holds the rules). 10 calls per 10
// minutes per staff member. Nothing is kept and there is no audit row; the log has counts only, never an address.
async function siteCheckLinks(ctx) {
  const r = readCheckLinks(ctx.body);
  if (!r.ok) return refused(r);
  const limit = await ctx.deps.limitFor('site_links', `staff:${ctx.staff.id}`);
  if (!limit.ok) return rateLimitedResponse(limit.retryAfter, LINKS_RATE_MESSAGE);
  let results;
  try {
    results = await ctx.deps.checkLinks(r.value);
  } catch (err) {
    ctx.deps.log.error('admin: link check failed:', codeOf(err));
    return errorResponse(503, 'unavailable', 'Links could not be checked right now. Open them yourself to check.');
  }
  ctx.deps.log.info(`admin: links checked ${results.length}: ${linkCountsOf(results)}`);
  return json(200, {
    ok: true,
    results: results.map((x) => ({ url: x.url, state: x.state, status: Number.isInteger(x.status) ? x.status : null })),
  });
}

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
  'GET waiver': { access: 'signed_in', roles: ['owner', 'staff'], handler: waiver },
  'GET emails': { access: 'signed_in', roles: ['owner'], handler: listEmails },
  'GET email': { access: 'signed_in', roles: ['owner'], handler: emailDetail },
  'POST email/preview': { access: 'signed_in', roles: ['owner'], maxBody: COMPOSER_BODY_BYTES, handler: emailPreview },
  'POST email/test': { access: 'signed_in', roles: ['owner'], maxBody: COMPOSER_BODY_BYTES, handler: emailTest },
  'POST email/send': { access: 'signed_in', roles: ['owner'], maxBody: COMPOSER_BODY_BYTES, handler: emailSend },
  'POST email/continue': { access: 'signed_in', roles: ['owner'], handler: emailContinue },
  'POST email/stop': { access: 'signed_in', roles: ['owner'], handler: emailStop },
  'POST email/retry': { access: 'signed_in', roles: ['owner'], handler: emailRetry },
  'POST passes/send': { access: 'signed_in', roles: ['owner'], handler: passesSend },
  'POST pass/resend': { access: 'signed_in', roles: ['owner', 'staff'], handler: passResend },
  'POST payments/resolve': { access: 'signed_in', roles: ['owner'], handler: resolvePayment },
  'POST event/create': { access: 'signed_in', roles: ['owner'], maxBody: EVENT_BODY_BYTES, handler: createEvent },
  'POST event/update': { access: 'signed_in', roles: ['owner'], maxBody: EVENT_BODY_BYTES, handler: updateEvent },
  'POST event/delete': { access: 'signed_in', roles: ['owner'], handler: deleteEvent },
  'GET results': { access: 'signed_in', roles: ['owner', 'staff'], handler: resultsScreen },
  'POST results/save': { access: 'signed_in', roles: ['owner', 'staff'], handler: saveResult },
  'POST results/remove': { access: 'signed_in', roles: ['owner', 'staff'], handler: removeResult },
  // taking results down is for owners: the handler checks it
  'POST results/publish': { access: 'signed_in', roles: ['owner', 'staff'], handler: publishResults },
  // a record by hand is for owners: the handler checks it
  'POST record/set': { access: 'signed_in', roles: ['owner', 'staff'], handler: setRecord },
  'POST claims/assign': { access: 'signed_in', roles: ['owner', 'staff'], handler: assignClaim },
  'POST claims/dismiss': { access: 'signed_in', roles: ['owner', 'staff'], handler: dismissClaim },
  'GET media': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaScreen },
  'POST media/upload': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaUpload },
  'POST media/confirm': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaConfirm },
  'POST media/update': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaUpdate },
  'POST media/place': { access: 'signed_in', roles: ['owner', 'staff'], maxBody: PLACE_BODY_BYTES, handler: mediaPlace },
  'POST media/feature': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaFeature },
  // staff may delete only their own upload while it has never been shown: the database checks it
  'POST media/delete': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaDelete },
  'POST media/clear': { access: 'signed_in', roles: ['owner'], handler: mediaClear },
  'GET site': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteScreen },
  'GET site/version': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteVersion },
  'POST site/draft': { access: 'signed_in', roles: ['owner', 'staff'], maxBody: SITE_BODY_BYTES, handler: siteDraft },
  // refused on a preview deployment: the handler checks it
  'POST site/publish': { access: 'signed_in', roles: ['owner', 'staff'], handler: sitePublish },
  'POST site/discard': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteDiscard },
  'POST site/restore': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteRestore },
  'POST site/preview-link': { access: 'signed_in', roles: ['owner', 'staff'], handler: sitePreviewLink },
  'GET site/media': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteMedia },
  'GET site/state': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteState },
  'POST site/check-links': { access: 'signed_in', roles: ['owner', 'staff'], maxBody: LINKS_BODY_BYTES, handler: siteCheckLinks },
});
