// What the portal's handlers share: the answers for a signed-out request (signedOut), Auth or the database being down
// (authDown, dbAnswer: the dispatcher, lib/admin/router.js, gives them too) and their messages, step 8's answers
// (step8Answer) and the helpers more than one area uses.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx (step 18 moved them here from
// routes.js). Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse, codeOf } from '../../http.js';
import { UUID } from '../../fields.js';
import { dbCode, dbDetail } from '../store.js';
import { RULE_MESSAGES } from '../events.js';
import { CHALLENGES, isChallenge } from '../../challenges.js';
import { versionOf } from '../../site/versions.js';
import { defaultDocument } from '../../site/default.js';

// ---------------------------------------------------------------- shared answers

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

export const NO_EVENT = 'There is no event with that name. It may have been removed. Go back to Events.';
export const NO_EMAIL = 'That email is no longer there. Reload the history.';

export const DB_ERRORS = {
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
  payment_online: [403, 'payment_online', 'This sign-up was paid online. Only an owner can change its payment.'],
  payment_not_found: [404, 'not_found', 'That payment is no longer there. Reload the page.'],
  // from 0021_bitcoin_invoices.sql
  bitcoin_not_found: [404, 'not_found', 'That payment is no longer there. Reload the page.'],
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
  // from 0019_episodes.sql
  invalid_episode: [400, 'invalid_episode', 'Check the episode\'s title and its link.'],
  // from 0009_media.sql (invalid_media carries a field and storage_full a number: see mediaAnswer)
  media_not_found: [404, 'not_found', 'This photo or video is no longer there. It may have been deleted on another phone. Reload the list.'],
  not_ready: [409, 'not_ready', 'This upload has not finished yet. Finish it, or clear it, first.'],
  alt_required: [409, 'alt_required', 'Describe the photo (alt text) before it goes on the site: it is what people who cannot see it hear.', 'alt'],
  caption_required: [409, 'caption_required', 'Give the video a caption before it goes on the site: it is shown as its title.', 'caption'],
  photos_only: [409, 'photos_only', 'Only photos go on the home strip.'],
  videos_only: [409, 'videos_only', 'Only a video can be the recap or the drone video.'],
  list_changed: [409, 'list_changed', 'The photos on this event changed on another phone. Reload the list and move it again.'],
  event_only: [409, 'event_only', 'A flyer is a photo on this event. Move the photo to this event first.'],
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

// A database function this database does not have yet, such as one a migration adds before it is applied
// (step 23: 0013's admin_search and admin_list_messages_filtered). PostgREST answers PGRST202 for it; Postgres 42883.
export function missingFunction(err) {
  return err?.code === 'PGRST202' || err?.code === '42883';
}

// Runs a side task whose failure must not change the answer, such as an audit row or last_seen_at.
export async function quietly(ctx, what, fn) {
  try {
    await fn();
  } catch (err) {
    ctx.deps.log.error(`admin: ${what} failed:`, codeOf(err));
  }
}

// After a change visitors would see in /api/results or /api/media (step 19), delete that answer's tag from the CDN
// (PUBLIC_DATA_TAGS in lib/http.js). If it cannot be deleted, the change stands, a code is logged, and the answer
// catches up within a minute.
export async function clearPublicData(ctx, tag) {
  try {
    await ctx.deps.purgeTag(tag);
  } catch (err) {
    ctx.deps.log.error('admin: ' + tag + ' cache not cleared:', codeOf(err));
  }
}

export const isUuid = (v) => typeof v === 'string' && UUID.test(v);

export async function passCounts(ctx) {
  let w = null;
  await quietly(ctx, 'passes waiting', async () => {
    w = ctx.deps.store.passCounts ? await ctx.deps.store.passCounts(null) : await ctx.deps.store.passWaiting?.(null);
  });
  return w;
}

// A refusal from the read* checks in lib/admin/entrants.js.
export function refused(r) {
  return errorResponse(r.error.status, r.error.code, r.error.message, r.error.field);
}

export function passWaitingOf(w) {
  if (!w || typeof w !== 'object') return null;
  return { waiting: Number(w.waiting) || 0, test_addresses: Number(w.test_addresses) || 0, undeliverable: Number(w.undeliverable) || 0 };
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

const listOf = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// The step 8 codes that carry a field name or a list in their DETAIL; anything else as dbAnswer answers it.
export function step8Answer(ctx, err, what) {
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

export function upgradedDoc(doc) {
  return versionOf({ doc })?.doc || null;
}

// The published site's lists (the default document's while nothing is published, or it cannot be read).
export async function siteLists(ctx) {
  let doc = null;
  await quietly(ctx, 'site lists', async () => {
    const row = await ctx.deps.store.publicSite?.();
    doc = row?.doc ? upgradedDoc(row.doc) : null;
  });
  return (doc || defaultDocument()).lists || {};
}
