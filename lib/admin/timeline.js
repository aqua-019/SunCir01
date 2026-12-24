// What Events' timeline shows beside GET overview's rows (step 48): for a past event who won and how many came, for the
// one coming up what is ready. Pure: the store's rows in, codes, numbers and the winners' names out; the words are the
// portal's (public/admin/portal-overview.js).
import { featured, rank, CHALLENGES } from '../../public/shared/rules.js';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const listOf = (v) => (Array.isArray(v) ? v : []);
const DAY_MS = 86_400_000;

// An email to everyone going counts as the reminder when it went in the event's last days.
export const REMINDER_DAYS = 7;

/**
 * Who has the most points over an event's challenges, as the home page's standings add them up: an athlete is one name,
 * whatever its case, and a result nobody has claimed wins nothing. More than one name when they are level. [] when none.
 */
export function winnersOf(results) {
  const points = new Map();
  for (const [c, { best }] of Object.entries(CHALLENGES)) {
    for (const r of rank(listOf(results).filter((x) => x?.challenge === c), best)) {
      if (r.name == null) continue;
      const key = r.name.toLowerCase();
      const at = points.get(key) || { name: r.name, points: 0 };
      at.points += r.points;
      points.set(key, at);
    }
  }
  const top = Math.max(0, ...[...points.values()].map((p) => p.points));
  return [...points.values()].filter((p) => p.points === top).map((p) => p.name).sort((a, b) => a.localeCompare(b, 'en'));
}

// How many different people an event's results name; each unclaimed one is somebody of its own in its challenge.
function named(results) {
  const list = listOf(results);
  const unknown = Object.keys(CHALLENGES).map((c) => list.filter((r) => r?.challenge === c && r.name == null).length);
  return new Set(list.filter((r) => r?.name != null).map((r) => r.name.toLowerCase())).size + Math.max(0, ...unknown);
}

/**
 * rows: the store's timeline(); numbers: admin_numbers_events' events; flyers: the events ahead with no flyer on the
 * site; needed: the crew spots (crewNeeded) or null. Any but rows may be null when it could not be read: what it would
 * say is null too. Answers { next, past }:
 *
 *   next: { slug, sunset_time, page, flyer, crew: { confirmed, needed }, reminder } or null, as the site picks it; page: on the site with its
 *         time and place; reminder (owners only): the day an email to everyone went in its last REMINDER_DAYS, or null
 *   past: { slug: { winners, came, results } }; came: checked in at the door, or null when nobody was; results: how many
 *         people the results name, for an event from before the door list
 */
export function timelineOf({ role, today, rows, numbers, flyers, needed }) {
  const next = featured(rows, today);
  const door = new Map(listOf(numbers).map((e) => [e?.slug, n(e?.checked_in)]));
  const past = {};
  for (const e of rows) {
    if (e.status !== 'past') continue;
    past[e.slug] = { winners: winnersOf(e.results), came: door.get(e.slug) || null, results: named(e.results) };
  }
  if (!next) return { next: null, past };
  const from = Date.parse(`${next.event_date}T00:00:00Z`) - REMINDER_DAYS * DAY_MS;
  const sent = listOf(next.email_log).map((m) => m?.created_at).filter((at) => Date.parse(at ?? '') >= from).sort();
  return {
    next: {
      slug: next.slug,
      sunset_time: next.sunset_time ?? null,
      page: Boolean(next.start_time && next.venue),
      // The read names open events only: of a closed one it cannot say.
      flyer: Array.isArray(flyers) && next.status === 'open' ? !flyers.some((f) => f?.slug === next.slug) : null,
      crew: { confirmed: listOf(next.messages).length, needed },
      ...(role === 'owner' ? { reminder: sent.pop() ?? null } : {}),
    },
    past,
  };
}
