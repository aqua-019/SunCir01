// The public shape of an event, as GET /api/events returns it. Pure: no I/O.
//
// Rows come from public.list_public_events(), which already leaves out draft and past events. This filters
// again so a draft can never reach the page even if the query changes.

export const LISTED_STATUSES = Object.freeze(['open', 'closed']);

// "15:30:00" -> "15:30". Wall-clock time at the venue, America/New_York.
export function hhmm(t) {
  if (t == null) return null;
  const m = /^(\d{2}):(\d{2})/.exec(String(t));
  return m ? `${m[1]}:${m[2]}` : null;
}

export function toPublicEvent(row) {
  const going = Number(row.going) || 0;
  const capacity = row.capacity == null ? null : Number(row.capacity);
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
  };
}

export function publicEvents(rows) {
  return (rows || []).filter((r) => r && LISTED_STATUSES.includes(r.status)).map(toPublicEvent);
}
