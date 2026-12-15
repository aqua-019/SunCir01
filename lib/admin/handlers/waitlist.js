// The portal's waitlist and notes routes (step 25): GET waitlist, POST waitlist/offer, POST waitlist/remove,
// POST waitlist/restore, GET waitlist/export (owners) and POST registration/note.
//
// Each change goes through one admin_ function in 0015_signups.sql, so the rule check, the change and its audit row
// (ids and counts only) happen in one transaction. Until 0015 is applied the functions are missing (PGRST202): the
// waitlist answers 503 waitlist_not_ready and a note 503 notes_not_ready.
//
// Waitlist entries and notes are personal information: no answer here is logged, only the route and its status.

import { json, errorResponse, respond } from '../../http.js';
import { emailConfig } from '../../email.js';
import { siteUrl } from '../../paypal.js';
import { dbCode } from '../store.js';
import { registrationOf, totalsOf, readSlug } from '../entrants.js';
import {
  readOffer, readEntryId, readNote, waitlistOf, countsOf, entryOf, waitlistRows, waitlistCsv, waitlistFileName, signupLink,
} from '../../waitlist.js';
import { sendWaitlistOffer } from '../../waitlist-mail.js';
import { NO_EVENT, dbAnswer, refused } from './shared.js';

// One offer email every PACE_MS, as the batch of messages to entrants goes (lib/admin/mail.js).
export const PACE_MS = 250;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const WAITLIST_ERRORS = {
  waitlist_not_found: [404, 'not_found', 'This entry is no longer on the waitlist. It may have been removed on another phone. Reload the list.'],
  note_too_long: [400, 'note_too_long', 'A note can be up to 500 characters.', 'note'],
};
const NOT_READY = { waitlist: ["The waitlist isn't ready yet. Try again soon.", 'waitlist_not_ready'], notes: ["Notes aren't ready yet.", 'notes_not_ready'] };

// PGRST202 (or 42883): the function is missing, so 0015 is not applied yet.
const missing = (err) => err && (err.code === 'PGRST202' || err.code === '42883');

function answer(ctx, err, what, kind = 'waitlist') {
  if (missing(err)) return errorResponse(503, NOT_READY[kind][1], NOT_READY[kind][0]);
  const known = WAITLIST_ERRORS[dbCode(err)];
  if (known) return errorResponse(known[0], known[1], known[2], known[3] ?? null);
  return dbAnswer(ctx, err, what);
}

// The site's address for the link in an offer email: SITE_URL, else the address the portal was reached at.
export function siteOrigin(ctx) {
  const set = siteUrl(ctx.deps.env);
  if (set) return set;
  try {
    return new URL(ctx.request.url).origin;
  } catch {
    return null;
  }
}

// GET waitlist?event=dec19 (owners and staff): every entry, first joined first, with the counts and the spots free.
export async function waitlistScreen(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('event'), 'event');
  if (!slug.ok) return refused(slug);
  let d;
  try {
    d = await ctx.deps.store.waitlist(slug.value);
  } catch (err) {
    return answer(ctx, err, 'waitlist');
  }
  if (!d) return errorResponse(404, 'not_found', NO_EVENT);
  return json(200, { ...waitlistOf(d), email: { configured: emailConfig(ctx.deps.env).configured } });
}

// POST waitlist/offer (owners and staff): { event, ids }. Marks each entry offered a spot, then emails each one the
// link to sign up for that event. An entry signed up already is skipped. While email is off each is still marked, and
// its offer email is recorded as not sent: the answer says so, so the team can call or text instead.
export async function waitlistOffer(ctx) {
  const r = readOffer(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.waitlistOffer(ctx.staff.id, r.value.slug, r.value.ids);
  } catch (err) {
    return answer(ctx, err, 'waitlist offer');
  }
  const offered = Array.isArray(d?.offered) ? d.offered : [];
  const url = signupLink(siteOrigin(ctx), d?.event?.slug ?? r.value.slug);
  const tally = { sent: 0, skipped: 0, failed: 0 };
  for (const [i, o] of offered.entries()) {
    if (i) await (ctx.deps.sleep || wait)(PACE_MS);
    const out = await sendWaitlistOffer({ ...o, event: d.event, url, sentBy: ctx.staff.id },
      { env: ctx.deps.env, send: ctx.deps.sendEmail, record: ctx.deps.recordWaitlistEmail?.(o.id, ctx.staff.id) })
      .catch(() => ({ status: 'failed' }));
    tally[out.status in tally ? out.status : 'failed'] += 1;
  }
  // The list as it is now, with how each offer email went. If it cannot be read, the page reloads it.
  let list = null;
  try {
    list = await ctx.deps.store.waitlist(r.value.slug);
  } catch {
    list = null;
  }
  return json(200, {
    ok: true,
    offered: offered.length,
    skipped: Number(d?.skipped) || 0,
    emails: tally,
    email: { configured: emailConfig(ctx.deps.env).configured },
    waitlist: list ? waitlistOf(list) : null,
  });
}

// POST waitlist/remove (owners and staff): { id }. Undo (POST waitlist/restore) works for 10 minutes.
export async function waitlistRemove(ctx) {
  const r = readEntryId(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.waitlistRemove(ctx.staff.id, r.value);
    return json(200, { ok: true, removed: { id: d?.removed?.id ?? r.value }, counts: countsOf(d?.counts) });
  } catch (err) {
    return answer(ctx, err, 'waitlist removal');
  }
}

// POST waitlist/restore (owners and staff): { id }, an entry removed less than 10 minutes ago.
export async function waitlistRestore(ctx) {
  const r = readEntryId(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.waitlistRestore(ctx.staff.id, r.value);
    return json(200, { ok: true, entry: entryOf(d?.entry), counts: countsOf(d?.counts) });
  } catch (err) {
    return answer(ctx, err, 'waitlist undo');
  }
}

// GET waitlist/export?event=dec19 (owners): the waitlist as a CSV download, on its own, apart from the entrants'. The
// export is recorded (counts only) before anything leaves.
export async function waitlistExport(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('event'), 'event');
  if (!slug.ok) return refused(slug);
  let d;
  try {
    d = await ctx.deps.store.waitlistExport(ctx.staff.id, slug.value);
  } catch (err) {
    return answer(ctx, err, 'waitlist export');
  }
  const entries = (Array.isArray(d?.entries) ? d.entries : []).map(entryOf);
  return respond(200, waitlistCsv(waitlistRows(d?.event?.name, entries)), {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${waitlistFileName(slug.value, new Date(ctx.deps.now()))}"`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
}

// POST registration/note (owners and staff): { registration_id, note }. An empty note removes it. Answers the sign-up
// as saved and the event's totals, as every change on the event screen does.
export async function registrationNote(ctx) {
  const r = readNote(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.registrationNote(ctx.staff.id, r.value.registrationId, r.value.note);
    return json(200, { ok: true, changed: Number(d?.changed) || 0, registration: registrationOf(d.registration), totals: totalsOf(d.totals) });
  } catch (err) {
    return answer(ctx, err, 'note', 'notes');
  }
}
