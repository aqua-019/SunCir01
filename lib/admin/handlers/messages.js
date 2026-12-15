// Messages and volunteers (step 26): POST message/reply, message/assign, message/stage and message/volunteer,
// GET teammates, GET bookings and GET volunteers, the extras GET messages gains, and who an email to an event's
// volunteers goes to (email/preview, email/test and email/send take the two volunteer audiences).
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx. The readers and shapes are
// in lib/admin/inbox.js. Logs carry codes only: never an address, a name, a subject, a reply's words, a day or a price.
//
// Until migration 0016 is applied, its functions are missing: the new actions answer 503 "This isn't ready yet.", and
// GET messages answers as before, without the extras.

import { json, errorResponse } from '../../http.js';
import { emailConfig } from '../../email.js';
import { replyEmail } from '../../email-templates.js';
import { defaultDocument } from '../../site/default.js';
import { dbCode } from '../store.js';
import { messageOf } from '../team.js';
import { readSlug } from '../entrants.js';
import {
  readReply, readAssign, readStage, readVolunteerState, inboxMessageOf, namesOf, volunteerGroups, volunteerRecipientsOf,
} from '../inbox.js';
import { EMAIL_OFF, deliverer } from './email.js';
import { NO_EVENT, dbAnswer, quietly, refused, upgradedDoc } from './shared.js';

export const NOT_READY = "This isn't ready yet.";
export const PAST_BOOKINGS = 50;

// The codes 0016's functions raise that the shared table does not know.
const ERRORS = {
  message_no_reply: [409, 'no_reply', 'This message cannot be answered by email: it has no address.'],
  not_a_booking: [409, 'not_a_booking', 'Only a booking request has stages. Reload the list.'],
  not_a_volunteer: [409, 'not_a_volunteer', 'Only a volunteer offer can be confirmed. Reload the list.'],
};

// Postgres or PostgREST saying a function, column or table is not there: 0016 is not applied yet.
const MISSING = new Set(['PGRST202', 'PGRST204', '42883', '42703', '42P01']);
const notReady = (err) => MISSING.has(String(err?.code || ''));

function answerOf(ctx, err, what) {
  if (notReady(err)) return errorResponse(503, 'not_ready', NOT_READY);
  const known = ERRORS[dbCode(err)];
  if (known) return errorResponse(known[0], known[1], known[2]);
  return dbAnswer(ctx, err, what);
}

// The published site's lists (the default document's while nothing is published, or it cannot be read).
async function siteLists(ctx) {
  let doc = null;
  await quietly(ctx, 'site lists', async () => {
    const row = await ctx.deps.store.publicSite?.();
    doc = row?.doc ? upgradedDoc(row.doc) : null;
  });
  return (doc || defaultDocument()).lists || {};
}

// A message as admin_message_json answers it, with its extras, as the portal gets it.
const full = (row, names) => (row ? inboxMessageOf(messageOf(row), row, names) : null);

// ---------------------------------------------------------------- GET messages gains the extras

// The page of messages GET messages answers (messageOf), each with who it is handed to, a booking's stage, a
// volunteer's state, its replies and what a reply starts with. Before 0016, or if the extras cannot be read, the
// messages come as they are.
export async function withExtras(ctx, messages) {
  if (!messages.length) return messages;
  let extras = null;
  const [lists] = await Promise.all([
    siteLists(ctx),
    quietly(ctx, 'message extras', async () => { extras = await ctx.deps.store.messagesExtras?.(messages.map((m) => m.id)); }),
  ]);
  if (!extras || typeof extras !== 'object') return messages;
  const names = namesOf(lists);
  return messages.map((m) => inboxMessageOf(m, extras[m.id], names));
}

// ---------------------------------------------------------------- POST message/reply

// { id, request_id, subject, body } (owners and staff): one email to the message's address, signed with the sender's
// name, from EMAIL_FROM with EMAIL_REPLY_TO. With email off: 409 email_off and nothing saved. The reply is saved with
// the email's record before it is sent, and a replay answers the first one.
export async function replyToMessage(ctx) {
  const config = emailConfig(ctx.deps.env);
  if (!config.configured) return errorResponse(409, 'email_off', EMAIL_OFF);
  const r = readReply(ctx.body);
  if (!r.ok) return refused(r);
  let t;
  try {
    t = await ctx.deps.store.replyMessage(ctx.staff.id, r.value);
  } catch (err) {
    return answerOf(ctx, err, 'reply');
  }
  const names = namesOf(await siteLists(ctx));
  const message = full(t?.message, names);
  if (!t?.item) {
    return json(200, { ok: true, replayed: true, status: t?.status ?? null, reason: t?.reason ?? null, message });
  }
  const deliver = deliverer(ctx, t.claim, 'reply', () => replyEmail({
    subject: r.value.subject, body: r.value.body, from: ctx.staff.display_name, received_at: message?.received_at,
    canReply: Boolean(config.replyTo),
  }), { hold: false });
  const { outcome } = await deliver(t.item);
  // The answer's thread shows how this email went (the message was read before it was sent).
  const y = message?.replies.find((x) => x.id === t.reply_id);
  if (y) y.email = { status: outcome.status, reason: outcome.errorCode };
  return json(200, { ok: true, replayed: false, status: outcome.status, reason: outcome.errorCode, message });
}

// ---------------------------------------------------------------- POST message/assign

// { id, to } (owners and staff): hands the message to an active teammate (yourself: Take it), or to Nobody (null).
// Nobody is emailed.
export async function assignMessage(ctx) {
  const r = readAssign(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.assignMessage(ctx.staff.id, r.value);
    return json(200, { ok: true, changed: d?.changed === true, message: full(d?.message, namesOf(await siteLists(ctx))) });
  } catch (err) {
    return answerOf(ctx, err, 'hand to');
  }
}

// ---------------------------------------------------------------- POST message/stage

// { id, stage, day, start, price } (owners and staff): a booking request's stage. Booked takes the day and the start
// time at the venue (it lasts an hour) and an optional price in dollars, kept in cents.
export async function setStage(ctx) {
  const r = readStage(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.stageMessage(ctx.staff.id, r.value);
    return json(200, { ok: true, changed: d?.changed === true, message: full(d?.message, namesOf(await siteLists(ctx))) });
  } catch (err) {
    return answerOf(ctx, err, 'booking stage');
  }
}

// ---------------------------------------------------------------- POST message/volunteer

// { id, state } (owners and staff): offered, confirmed or not_needed. The public counts still count every offer.
export async function setVolunteerState(ctx) {
  const r = readVolunteerState(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.volunteerMessage(ctx.staff.id, r.value);
    return json(200, { ok: true, changed: d?.changed === true, message: full(d?.message, namesOf(await siteLists(ctx))) });
  } catch (err) {
    return answerOf(ctx, err, 'volunteer state');
  }
}

// ---------------------------------------------------------------- GET teammates

// The active owners and staff, for Hand to: { team: [{ id, name, role }], me }.
export async function listTeammates(ctx) {
  try {
    const rows = await ctx.deps.store.teammates();
    const team = (Array.isArray(rows) ? rows : []).map((s) => ({ id: s.id, name: s.name, role: s.role }));
    return json(200, { team, me: ctx.staff.id });
  } catch (err) {
    return answerOf(ctx, err, 'teammates');
  }
}

// ---------------------------------------------------------------- GET bookings

// Booked requests (owners and staff): { upcoming, past, past_count }. Those still to come soonest first, then past
// ones latest first (the latest 50).
export async function listBookings(ctx) {
  let d;
  const [lists] = await Promise.all([
    siteLists(ctx),
    ctx.deps.store.bookings(PAST_BOOKINGS).then((x) => { d = x; }, (err) => { d = { err }; }),
  ]);
  if (d?.err) return answerOf(ctx, d.err, 'bookings');
  const names = namesOf(lists);
  const each = (list) => (Array.isArray(list) ? list : []).map((row) => full(row, names));
  return json(200, { upcoming: each(d?.upcoming), past: each(d?.past), past_count: Number(d?.past_count) || 0 });
}

// ---------------------------------------------------------------- GET volunteers?event=

// Every volunteer offer on an event (owners and staff), grouped by role in the site's order, each group with its
// counts: { event, roles: [{ id, name, need, gone, counts, offers }], counts: { offers, confirmed }, email }.
export async function eventVolunteers(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('event'), 'event');
  if (!slug.ok) return refused(slug);
  let d;
  const [lists] = await Promise.all([
    siteLists(ctx),
    ctx.deps.store.eventVolunteers(slug.value).then((x) => { d = x; }, (err) => { d = { err }; }),
  ]);
  if (d?.err) return answerOf(ctx, d.err, 'volunteers');
  if (!d?.event) return errorResponse(404, 'not_found', NO_EVENT);
  const names = namesOf(lists);
  const offers = (Array.isArray(d.offers) ? d.offers : []).map((row) => full(row, names));
  const roles = volunteerGroups(offers, lists.roles);
  return json(200, {
    event: { slug: d.event.slug, name: d.event.name, event_date: d.event.event_date, status: d.event.status },
    roles,
    counts: { offers: offers.length, confirmed: offers.filter((o) => o.volunteer_state === 'confirmed').length },
    email: { configured: emailConfig(ctx.deps.env).configured },
  });
}

// ---------------------------------------------------------------- emailing an event's volunteers

// Who a message to an event's volunteers goes to, in the shape audienceFor in ./email.js answers:
// { detail: { event }, who } or { answer } on a refusal.
export async function volunteerAudience(ctx, m, what) {
  let d;
  try {
    d = await ctx.deps.store.eventVolunteers(m.slug);
  } catch (err) {
    return { answer: answerOf(ctx, err, what) };
  }
  if (!d?.event) return { answer: errorResponse(404, 'not_found', NO_EVENT) };
  const offers = (Array.isArray(d.offers) ? d.offers : []).map((row) => inboxMessageOf(messageOf(row), row));
  return { detail: { event: d.event }, who: volunteerRecipientsOf(offers, m.audience) };
}
