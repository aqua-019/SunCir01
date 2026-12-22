// Today's "What needs you" (step 23): which rows show, in what order, and the next event, from what each source
// answered. Pure: no database, no clock, no words. The route (GET today, lib/admin/handlers/today.js) reads the
// sources; the portal (public/admin/portal-today.js) words each row and says where it leads.
//
// todayOf({ role, today, sources }) answers { rows, next, unchecked }:
//   role      'owner' or 'staff'. A row a role may not act on is never in its answer.
//   today     the day in New York, YYYY-MM-DD.
//   sources   what was read, each null when it could not be read (and undefined when it was not asked for):
//     events        admin_overview's events, as overviewEventOf shapes them
//     newMessages   admin_overview's new_messages
//     kinds         admin_list_messages_filtered's counts ({ booking: { new }, ... }); null before 0013 or when it
//                   failed: the messages row then keeps its total without the breakdown, and nothing is unchecked
//     passes        { waiting, test_addresses, undeliverable } (owners)
//     emailOn       whether email is on (owners)
//     paymentFlags  the PayPal payments still to check, an array (owners)
//     emails        the unfinished messages to entrants, an array of { id } (owners)
//     uploads       the uploads unfinished for more than 24 hours, an array (owners)
//     site          siteStateOf's answer: { draft: { updated_at, updated_by, updated_by_you } | null }
//     waitlists     admin_waitlist_today's answer (step 25): [{ slug, name, event_date, waiting, spots_free }]; undefined
//                   before 0015, which is no row and nothing unchecked
//     inbox         admin_messages_today's answer (step 26): { mine, bookings, volunteers: [{ slug, event_date,
//                   to_confirm }] }; undefined before 0016, which is no row and nothing unchecked
//     flyers        admin_events_without_flyer's answer (step 40), for today to FLYER_DAYS ahead: [{ slug, name,
//                   event_date }]; undefined before 0018, which is no row and nothing unchecked
//     place         the next event's { venue, city } (step 37); null when it could not be read: the line goes without it
//     crew          the next event's { confirmed, needed } (step 37): its confirmed volunteers and the spots the site's
//                   crew roles offer; null when either is not known, and the volunteers who offered are shown instead
//
// Each row: { id, kind, ... } with numbers and codes only. The kinds, in their order:
//   claims     per event: result claims to check             (owners, staff) { count, event }
//   messages   new messages                                  (owners, staff) { count, bookings, volunteers, claims }
//   mine       messages handed to the one asking, not done   (owners, staff) { count } (step 26)
//   bookings   booking requests waiting for an answer: New, not done, no reply  (owners, staff) { count } (step 26)
//   mark_past  per event: its day has passed, still open or closed  (owners) { event (with updated_at) }
//   results    per event: results entered, not published, its day come  (owners, staff) { count, event }
//   unpaid     per event in the next 14 days: unpaid sign-ups (owners, staff) { count, owed_cents, event }
//   waitlist   per open event ahead: people waiting and a spot free (owners, staff) { count, spots, event } (step 25)
//   volunteers the next event's volunteer offers still Offered (owners, staff) { count, event } (step 26)
//   flyer      per open event in the next 30 days: no flyer on the site (owners, staff) { event } (step 40)
//   passes     pass emails waiting, email on                 (owners) { count, test_addresses, undeliverable }
//   payments   PayPal payments to check                      (owners) { count }
//   emails     messages to entrants not finished             (owners) { count, first }
//   uploads    uploads unfinished for more than 24 hours     (owners) { count }
//   draft      a site draft not published                    (owners, staff) { at, by, by_you }
// unchecked: the sources that could not be read, as codes ('events', 'inbox', 'waitlist', 'flyers', 'passes',
// 'payments', 'emails', 'uploads', 'site'), so the screen can say once that some things could not be checked.

import { featured } from '../../public/shared/rules.js';

export const UNPAID_DAYS = 14;
export const FLYER_DAYS = 30;
export const ROW_KINDS = Object.freeze([
  'claims', 'messages', 'mine', 'bookings', 'mark_past', 'results', 'unpaid', 'waitlist', 'volunteers', 'flyer', 'passes',
  'payments', 'emails', 'uploads', 'draft',
]);
const OWNER_ONLY = new Set(['mark_past', 'passes', 'payments', 'emails', 'uploads']);

const DAY_MS = 86400000;
const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
const dayMs = (d) => Date.parse(`${d}T00:00:00Z`);

// Whole days from a to b (YYYY-MM-DD), negative when b is before a.
export function daysBetween(a, b) {
  const x = dayMs(a);
  const y = dayMs(b);
  return Number.isFinite(x) && Number.isFinite(y) ? Math.round((y - x) / DAY_MS) : null;
}

// The day `days` after a YYYY-MM-DD day.
export function addDays(day, days) {
  const t = dayMs(day);
  return Number.isFinite(t) ? new Date(t + days * DAY_MS).toISOString().slice(0, 10) : null;
}

const eventOf = (e) => ({ slug: e.slug, name: e.name, event_date: e.event_date });
const soonest = (a, b) => (a.event_date < b.event_date ? -1 : a.event_date > b.event_date ? 1 : a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);

const lineOf = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

// The crew spots a site document's roles offer in all, or null when no role says how many it needs.
export function crewNeeded(roles) {
  return (Array.isArray(roles) ? roles : []).reduce((sum, r) => sum + n(r?.need), 0) || null;
}

// The next event, as the home page picks it (featured in public/shared/rules.js), with what Today shows of it. From
// step 37 its place and its crew ({ confirmed, needed }, only with both), read apart from the overview's events.
export function nextEventOf(events, today, { place = null, crew = null } = {}) {
  const e = featured(events || [], today);
  if (!e) return null;
  const going = n(e.going);
  const cap = e.capacity == null ? null : n(e.capacity);
  return {
    slug: e.slug,
    name: e.name,
    event_date: e.event_date,
    start_time: e.start_time ?? null,
    status: e.status,
    days: daysBetween(today, e.event_date),
    going,
    capacity: cap,
    spots_left: cap == null ? null : Math.max(cap - going, 0),
    volunteers: n(e.volunteers),
    venue: lineOf(place?.venue),
    city: lineOf(place?.city) ?? lineOf(e.city),
    crew: crew && Number.isInteger(crew.confirmed) && n(crew.needed) ? { confirmed: n(crew.confirmed), needed: n(crew.needed) } : null,
  };
}

export function todayOf({ role, today, sources = {} }) {
  const owner = role === 'owner';
  const s = sources;
  const rows = [];
  const unchecked = [];
  const add = (row) => { if (owner || !OWNER_ONLY.has(row.kind)) rows.push(row); };
  const events = Array.isArray(s.events) ? [...s.events].sort(soonest) : null;
  if (s.events === null) unchecked.push('events');

  if (events) {
    for (const e of events) if (n(e.open_claims)) add({ id: `claims:${e.slug}`, kind: 'claims', count: n(e.open_claims), event: eventOf(e) });
  }
  if (events && n(s.newMessages)) {
    const k = s.kinds && typeof s.kinds === 'object' ? s.kinds : null;
    add({
      id: 'messages', kind: 'messages', count: n(s.newMessages),
      bookings: k ? n(k.booking?.new) : null, volunteers: k ? n(k.volunteer?.new) : null, claims: k ? n(k.claim?.new) : null,
    });
  }
  // Step 26: what is handed to you, and the booking requests no one has answered. Their own source, as the waitlist's.
  const inbox = s.inbox && typeof s.inbox === 'object' ? s.inbox : null;
  if (s.inbox === null) unchecked.push('inbox');
  if (inbox && n(inbox.mine)) add({ id: 'mine', kind: 'mine', count: n(inbox.mine) });
  if (inbox && n(inbox.bookings)) add({ id: 'bookings', kind: 'bookings', count: n(inbox.bookings) });
  if (events) {
    for (const e of events) {
      if (e.date_passed) add({ id: `mark_past:${e.slug}`, kind: 'mark_past', event: { ...eventOf(e), updated_at: e.updated_at ?? null } });
    }
    for (const e of events) {
      if ((e.status === 'open' || e.status === 'closed' || e.status === 'past') && n(e.results) && !e.results_published_at && e.event_date <= today) {
        add({ id: `results:${e.slug}`, kind: 'results', count: n(e.results), event: eventOf(e) });
      }
    }
    const until = addDays(today, UNPAID_DAYS);
    for (const e of events) {
      if ((e.status === 'open' || e.status === 'closed') && e.event_date >= today && e.event_date <= until && n(e.unpaid_registrations)) {
        add({ id: `unpaid:${e.slug}`, kind: 'unpaid', count: n(e.unpaid_registrations), owed_cents: n(e.owed_cents), event: eventOf(e) });
      }
    }
  }

  // Step 25: someone could have a spot. The waitlist's own source, so it shows even when the overview failed.
  if (s.waitlists === null) unchecked.push('waitlist');
  else if (Array.isArray(s.waitlists)) {
    for (const w of [...s.waitlists].filter((x) => x && x.slug && x.event_date >= today).sort(soonest)) {
      if (n(w.waiting) && n(w.spots_free)) add({ id: `waitlist:${w.slug}`, kind: 'waitlist', count: n(w.waiting), spots: n(w.spots_free), event: eventOf(w) });
    }
  }

  // Step 26: the next event's volunteers still to confirm (the next event as the home page picks it).
  const next = events ? nextEventOf(events, today, { place: s.place, crew: s.crew }) : null;
  if (next && inbox && Array.isArray(inbox.volunteers)) {
    const v = inbox.volunteers.find((x) => x && x.slug === next.slug);
    if (v && n(v.to_confirm)) add({ id: `volunteers:${next.slug}`, kind: 'volunteers', count: n(v.to_confirm), event: eventOf(next) });
  }

  // Step 40: an open event soon with no flyer on the site. Its own source, as the waitlist's.
  if (s.flyers === null) unchecked.push('flyers');
  else if (Array.isArray(s.flyers)) {
    const until = addDays(today, FLYER_DAYS);
    for (const e of [...s.flyers].filter((x) => x && x.slug && x.event_date >= today && x.event_date <= until).sort(soonest)) {
      add({ id: `flyer:${e.slug}`, kind: 'flyer', event: eventOf(e) });
    }
  }

  if (owner) {
    if (s.emailOn === true) {
      if (s.passes === null) unchecked.push('passes');
      else if (s.passes && n(s.passes.waiting)) {
        add({ id: 'passes', kind: 'passes', count: n(s.passes.waiting), test_addresses: n(s.passes.test_addresses), undeliverable: n(s.passes.undeliverable) });
      }
    }
    if (s.paymentFlags === null) unchecked.push('payments');
    else if (Array.isArray(s.paymentFlags) && s.paymentFlags.length) add({ id: 'payments', kind: 'payments', count: s.paymentFlags.length });
    if (s.emails === null) unchecked.push('emails');
    else if (Array.isArray(s.emails) && s.emails.length) add({ id: 'emails', kind: 'emails', count: s.emails.length, first: s.emails[0]?.id ?? null });
    if (s.uploads === null) unchecked.push('uploads');
    else if (Array.isArray(s.uploads) && s.uploads.length) add({ id: 'uploads', kind: 'uploads', count: s.uploads.length });
  }

  if (s.site === null) unchecked.push('site');
  else if (s.site?.draft) {
    const d = s.site.draft;
    add({ id: 'draft', kind: 'draft', at: d.updated_at ?? null, by: d.updated_by ?? null, by_you: d.updated_by_you === true });
  }

  return { rows, next, unchecked };
}
