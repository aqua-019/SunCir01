// The public shape of an event, as GET /api/events returns it. Pure: no I/O.
//
// Rows come from public.list_public_events(), which already leaves out draft and past events and, from step 8, events
// dated before today in New York. This filters the status again so a draft can never reach the page even if the query
// changes.

import { episodeOf } from './results.js';

export const LISTED_STATUSES = Object.freeze(['open', 'closed']);

// "15:30:00" -> "15:30". Wall-clock time at the venue, America/New_York.
export function hhmm(t) {
  if (t == null) return null;
  const m = /^(\d{2}):(\d{2})/.exec(String(t));
  return m ? `${m[1]}:${m[2]}` : null;
}

// Rows from public.list_volunteer_counts() -> { dec19: { timers: 3, reps: 2 }, ... }
export function volunteerCounts(rows) {
  const out = {};
  for (const r of rows || []) {
    if (!r || !r.slug || !r.role) continue;
    (out[r.slug] ||= {})[r.role] = Number(r.volunteers) || 0;
  }
  return out;
}

// counts: what volunteerCounts() made, or null when the counts could not be read. Then volunteers is null too.
export function toPublicEvent(row, counts = {}) {
  const going = Number(row.going) || 0;
  const capacity = row.capacity == null ? null : Number(row.capacity);
  const episode = episodeOf(row.episode);
  return {
    slug: row.slug,
    name: row.name,
    event_date: row.event_date,
    checkin_time: hhmm(row.checkin_time),
    start_time: hhmm(row.start_time),
    sunset_time: hhmm(row.sunset_time),
    venue: row.venue ?? null,
    address: row.address ?? null,
    city: row.city ?? null,
    kind: row.kind,
    status: row.status,
    fee_adult_cents: row.fee_adult_cents,
    fee_youth_cents: row.fee_youth_cents,
    capacity,
    going,
    spots_left: capacity == null ? null : Math.max(0, capacity - going),
    volunteers: counts ? { ...(counts[row.slug] || {}) } : null,
    schedule: scheduleOf(row.schedule),
    // step 41: the winners' episode, { title, url }, when the event has one
    ...(episode ? { episode } : {}),
  };
}

// The running order, from events.schedule: [{ time: 'HH:MM', title, note }], in time order. [] when there is none.
export function scheduleOf(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((l) => l && typeof l.time === 'string' && /^\d{2}:\d{2}$/.test(l.time) && typeof l.title === 'string')
    .map((l) => ({ time: l.time, title: l.title, note: typeof l.note === 'string' && l.note ? l.note : null }));
}

export function publicEvents(rows, counts = {}) {
  return (rows || []).filter((r) => r && LISTED_STATUSES.includes(r.status)).map((r) => toPublicEvent(r, counts));
}
