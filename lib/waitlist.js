// The waitlist (step 25) and the team's note on a sign-up: the request readers, the shapes the portal gets, the
// waitlist's CSV and the link an offer email carries. Pure: no I/O, no clock unless one is passed in.
//
// Joining comes through POST /api/message with kind 'waitlist' (the same checks as every form: the rate limit, the
// hidden field, a 32 KB body and site_version), and is saved by public.waitlist_join (0015_signups.sql), which has the
// last word: the event must be open, dated today or later and have no spot free, and the same address on the same
// event answers the first entry unchanged.
//
// An entry is personal information: these functions never log, and nothing here goes to audit_log.

import { isPlainObject, isRequestId, cleanLine, cleanText, length, readEmail, readPhone, SLUG, UUID } from './fields.js';
import { readSlug, csvField, nyTime, nyDate } from './admin/entrants.js';

export const WAITLIST_LIMITS = Object.freeze({ nameMax: 80, peopleMax: 8, offerMax: 20, slugMax: 64 });
export const NOTE_MAX = 500;
export const WAITLIST_STATES = Object.freeze(['waiting', 'offered', 'signed_up']);
// How long a removed entry can be brought back (the database deletes it for good after this): waitlist_purge.
export const UNDO_MINUTES = 10;

const RELOAD = 'This form could not be read. Reload the page and try again.';
const fail = (code, message, field = null, status = 400) => ({ ok: false, error: { status, code, message, field } });
const isUuid = (v) => typeof v === 'string' && UUID.test(v);
const count = (v) => (Number.isInteger(v) && v >= 0 && v <= WAITLIST_LIMITS.peopleMax ? v : null);

// ---------------------------------------------------------------- joining (POST /api/message, kind 'waitlist')

// { request_id, kind: 'waitlist', event, adults, youth, name, email, phone, news_opt_in, site_version, website }.
// No message, details or answers: the waitlist form asks nothing else, and anything else filled in is refused.
// Checked in the order the form asks: how many, then name, email and phone.
export function readWaitlistJoin(body) {
  if (!isPlainObject(body)) return fail('invalid_body', 'Send the form as a JSON object.');
  if (!isRequestId(body.request_id)) return fail('invalid_request_id', RELOAD, 'request_id');
  if (body.kind !== 'waitlist') return fail('invalid_kind', RELOAD, 'kind');
  for (const f of ['message', 'details', 'answers']) {
    if (body[f] != null && body[f] !== '') return fail('invalid_waitlist', RELOAD, f);
  }
  if (typeof body.event !== 'string' || body.event.length > WAITLIST_LIMITS.slugMax || !SLUG.test(body.event)) {
    return fail('invalid_event', 'Choose an event to wait for.', 'event');
  }
  const adults = count(body.adults ?? 0);
  const youth = count(body.youth ?? 0);
  if (adults === null || youth === null || adults + youth < 1 || adults + youth > WAITLIST_LIMITS.peopleMax) {
    return fail('invalid_people', `Say how many are coming: 1 to ${WAITLIST_LIMITS.peopleMax} in all.`, 'adults');
  }
  const name = cleanLine(body.name);
  if (!name) return fail('invalid_name', 'Add your name.', 'name');
  if (length(name) > WAITLIST_LIMITS.nameMax) {
    return fail('name_too_long', `Names can be up to ${WAITLIST_LIMITS.nameMax} characters.`, 'name');
  }
  const email = readEmail(body.email);
  if (!email.ok) return fail('invalid_email', email.message, 'email');
  const phone = readPhone(body.phone);
  if (!phone.ok) return fail('invalid_phone', phone.message, 'phone');
  if (body.news_opt_in != null && typeof body.news_opt_in !== 'boolean') return fail('invalid_waitlist', RELOAD, 'news_opt_in');
  return {
    ok: true,
    value: {
      requestId: body.request_id.toLowerCase(),
      eventSlug: body.event,
      adults,
      youth,
      name,
      email: email.value,
      phone: phone.value,
      newsOptIn: body.news_opt_in === true,
    },
  };
}

// ---------------------------------------------------------------- the portal's requests

// POST waitlist/offer: { event, ids } with 1 to 20 different entries.
export function readOffer(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  const slug = readSlug(body.event, 'event');
  if (!slug.ok) return slug;
  const ids = body.ids;
  if (!Array.isArray(ids) || ids.length < 1) return fail('invalid', 'Pick at least one person: tick the box beside them.', 'ids');
  if (ids.length > WAITLIST_LIMITS.offerMax) {
    return fail('invalid', `Offer a spot to at most ${WAITLIST_LIMITS.offerMax} people at a time.`, 'ids');
  }
  if (!ids.every(isUuid)) return fail('invalid', 'Someone you picked is no longer on the waitlist. Reload the list.', 'ids');
  const unique = [...new Set(ids.map((id) => id.toLowerCase()))];
  return { ok: true, value: { slug: slug.value, ids: unique } };
}

// POST waitlist/remove and waitlist/restore: { id }.
export function readEntryId(body) {
  if (!isPlainObject(body) || !isUuid(body.id)) return fail('invalid', 'This entry could not be found. Reload the list.', 'id');
  return { ok: true, value: body.id.toLowerCase() };
}

// POST registration/note: { registration_id, note }. Plain text up to 500 characters, line breaks kept; an empty note
// removes it. A control character (other than a line break or a tab) is refused.
export function readNote(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isUuid(body.registration_id)) return fail('invalid', 'This sign-up could not be found. Reload the list.', 'registration_id');
  if (body.note != null && typeof body.note !== 'string') return fail('invalid', 'The note could not be read. Write it again.', 'note');
  const note = cleanText(body.note ?? '');
  if (note === null) return fail('invalid', 'The note could not be read. Write it again.', 'note');
  if (length(note) > NOTE_MAX) return fail('note_too_long', `A note can be up to ${NOTE_MAX} characters.`, 'note');
  return { ok: true, value: { registrationId: body.registration_id.toLowerCase(), note: note || null } };
}

// ---------------------------------------------------------------- shapes

const int = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const intOrNull = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));

// An event's waitlist in numbers, from waitlist_counts. spots_free is null when the event has no capacity.
export function countsOf(c) {
  const x = c || {};
  return {
    entries: int(x.entries),
    waiting: int(x.waiting),
    offered: int(x.offered),
    signed_up: int(x.signed_up),
    people_waiting: int(x.people_waiting),
    capacity: intOrNull(x.capacity),
    going: int(x.going),
    spots_free: intOrNull(x.spots_free),
  };
}

// One entry, from waitlist_entry_json.
export function entryOf(w) {
  const x = w || {};
  const e = x.offer_email;
  return {
    id: x.id,
    joined_at: x.created_at ?? null,
    name: x.name ?? '',
    email: x.email ?? '',
    phone: x.phone ?? null,
    adults: int(x.adults),
    youth: int(x.youth),
    people: int(x.adults) + int(x.youth),
    news_opt_in: x.news_opt_in === true,
    state: WAITLIST_STATES.includes(x.state) ? x.state : 'waiting',
    offers: int(x.offers),
    offered_at: x.offered_at ?? null,
    offered_by: x.offered_by ?? null,
    signed_up_at: x.signed_up_at ?? null,
    pass_code: x.pass_code ?? null,
    offer_email: e && typeof e === 'object' ? { status: e.status ?? null, reason: e.reason ?? null, at: e.at ?? null } : null,
  };
}

// GET waitlist, from admin_waitlist.
export function waitlistOf(d) {
  const ev = d?.event || {};
  return {
    today: d?.today ?? null,
    event: { slug: ev.slug, name: ev.name, event_date: ev.event_date, status: ev.status, capacity: intOrNull(ev.capacity) },
    counts: countsOf(d?.counts),
    entries: (Array.isArray(d?.entries) ? d.entries : []).map(entryOf),
  };
}

// ---------------------------------------------------------------- the waitlist's CSV (owners)

export const WAITLIST_COLUMNS = Object.freeze([
  'Event', 'Joined (New York)', 'Name', 'Email', 'Phone', 'Adults', 'Youth', 'News opt-in', 'State',
  'Offered a spot (New York)', 'Offered by', 'Times offered', 'Signed up (New York)', 'Pass code',
]);
const STATE_WORD = { waiting: 'Waiting', offered: 'Spot offered', signed_up: 'Signed up' };

// One row per entry, first joined first, the header row first. Every cell passes the formula guard (toCsv).
export function waitlistRows(eventName, entries) {
  const rows = [[...WAITLIST_COLUMNS]];
  for (const e of entries) {
    rows.push([
      eventName ?? '',
      nyTime(e.joined_at),
      e.name,
      e.email,
      e.phone ?? '',
      String(e.adults),
      String(e.youth),
      e.news_opt_in ? 'Yes' : 'No',
      STATE_WORD[e.state] || e.state,
      nyTime(e.offered_at),
      e.offered_by ?? '',
      String(e.offers),
      nyTime(e.signed_up_at),
      e.pass_code ?? '',
    ]);
  }
  return rows;
}

export function waitlistCsv(rows) {
  return '﻿' + rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

// "sunset-circuit-dec19-waitlist-2026-12-09.csv"
export function waitlistFileName(slug, at) {
  return `sunset-circuit-${slug}-waitlist-${nyDate(at)}.csv`;
}

// ---------------------------------------------------------------- the offer email's link

// The page that opens sign-up for one event: <origin>/#signup/<slug>. ui.js reads it once the events have loaded.
export function signupLink(origin, slug) {
  const o = String(origin ?? '').replace(/\/+$/, '');
  if (!/^https:\/\/[^\s/<>"']+$/.test(o) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return null;
  if (typeof slug !== 'string' || !SLUG.test(slug) || slug.length > WAITLIST_LIMITS.slugMax) return null;
  return `${o}/#signup/${slug}`;
}

// "2 adults, 1 youth", "1 adult", "3 youth".
export function peopleText(adults, youth) {
  const a = int(adults);
  const y = int(youth);
  return [a ? `${a} ${a === 1 ? 'adult' : 'adults'}` : '', y ? `${y} youth` : ''].filter(Boolean).join(', ') || '1 person';
}
