// Numbers and Activity (step 27): reading their queries, shaping the database's answers (0017_numbers.sql), the
// Numbers CSV, and which actions each of Activity's kinds holds. Pure: no database, no request. Server only.
//
// Every number comes from the database; this file only picks the fields and turns them into numbers. Nothing here
// adds anything up.

import { SLUG, UUID } from '../fields.js';
import { SLUG_MAX, toCsv, nyDate } from './entrants.js';

export const COMPARE_MAX = 3;
export const ACTIVITY_PAGE = 50;

export const NOT_READY = "This isn't ready yet.";

// The kinds Activity filters by, and the audit actions each holds. Every action the portal writes is in exactly one
// kind (test/numbers.test.js reads them from the migrations and the handlers). A new action needs a line here and a
// sentence in public/admin/portal-activity.js.
export const ACTIVITY_KINDS = Object.freeze({
  signups: Object.freeze([
    'registration_corrected', 'registration_removed', 'payment', 'payment_started', 'payment_captured',
    'payment_pending', 'payment_declined', 'payment_voided', 'payment_flagged', 'payment_refunded', 'payment_reversed',
    'payment_flag_resolved', 'payment_refund_asked', 'payment_refund_pending', 'payment_refund_failed', 'payment_refund_arrived', 'export', 'numbers_export', 'payments_export',
    // step 51: a Bitcoin invoice
    'bitcoin_started', 'bitcoin_seen', 'bitcoin_underpaid', 'bitcoin_paid', 'bitcoin_expired', 'bitcoin_closed', 'bitcoin_failed',
    'bitcoin_refunded', 'bitcoin_flagged', 'bitcoin_flag_resolved',
    // step 25: the waitlist and the team's note on a sign-up
    'waitlist_offered', 'waitlist_removed', 'waitlist_restored', 'waitlist_export', 'registration_note',
  ]),
  // step 24: a walk-up is added at the door
  checkin: Object.freeze(['checkin', 'checkin_undo', 'walk_up_added']),
  results: Object.freeze([
    'result_added', 'result_changed', 'result_removed', 'results_published', 'results_unpublished', 'record_set',
    'claim_assigned', 'claim_dismissed',
    // step 41: the winners' episode
    'episode_set', 'episode_removed',
  ]),
  emails: Object.freeze([
    'email_queued', 'email_batch', 'email_stopped', 'email_retried', 'email_test', 'passes_batch', 'pass_resent',
  ]),
  site: Object.freeze(['site_draft_saved', 'site_published', 'site_discarded', 'site_restored', 'site_preview_link']),
  photos: Object.freeze([
    'media_upload_started', 'media_uploaded', 'media_updated', 'media_placed', 'media_featured', 'media_deleted',
    'media_cleared',
  ]),
  events: Object.freeze(['event_created', 'event_updated', 'event_deleted']),
  // step 26: replies, handing a message to a teammate, a booking request's stage and a volunteer's state
  messages: Object.freeze(['message_status', 'message_replied', 'message_assigned', 'message_stage', 'message_volunteer']),
  team: Object.freeze([
    'sign_in', 'sign_out', 'password_changed', 'staff_added', 'staff_updated', 'staff_deactivated', 'staff_reactivated',
    'staff_password_reset',
  ]),
});

const fail = (code, message, field = null, status = 400) => ({ ok: false, error: { status, code, message, field } });
const none = (v) => v === undefined || v === null || v === '';
const isSlug = (v) => typeof v === 'string' && v.length > 0 && v.length <= SLUG_MAX && SLUG.test(v);
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------- the queries

// GET numbers?event=<slug>&compare=<slug>,<slug>: the event to chart (none: the next event) and up to three past
// events to lay over it.
export function readNumbersQuery(params) {
  const event = params.get('event');
  if (!none(event) && !isSlug(event)) return fail('invalid', 'Choose an event from the list.', 'event');
  const raw = params.get('compare');
  const compare = [];
  if (!none(raw)) {
    for (const slug of String(raw).split(',')) {
      if (!isSlug(slug)) return fail('invalid', 'Choose the events to compare from the list.', 'compare');
      if (!compare.includes(slug) && slug !== event) compare.push(slug);
    }
    if (compare.length > COMPARE_MAX) return fail('invalid', `Compare at most ${COMPARE_MAX} past events.`, 'compare');
  }
  return { ok: true, event: none(event) ? null : event, compare };
}

// GET activity?before=<at>~<id>&staff=<id>&event=<slug>&kind=<kind>
export function readActivityQuery(params) {
  const before = params.get('before');
  let beforeAt = null;
  let beforeId = null;
  if (!none(before)) {
    const s = String(before);
    const cut = s.lastIndexOf('~');
    beforeAt = s.slice(0, cut);
    beforeId = s.slice(cut + 1);
    if (cut < 1 || !TIMESTAMP.test(beforeAt) || !UUID.test(beforeId)) {
      return fail('invalid', 'The list moved on. Reload Activity.', 'before');
    }
  }
  const staff = params.get('staff');
  if (!none(staff) && !UUID.test(staff)) return fail('invalid', 'Choose a person from the list.', 'staff');
  const event = params.get('event');
  if (!none(event) && !isSlug(event)) return fail('invalid', 'Choose an event from the list.', 'event');
  const kind = params.get('kind');
  if (!none(kind) && !Object.hasOwn(ACTIVITY_KINDS, kind)) return fail('invalid', 'Choose a kind from the list.', 'kind');
  return {
    ok: true, beforeAt, beforeId,
    staff: none(staff) ? null : staff.toLowerCase(),
    event: none(event) ? null : event,
    kind: none(kind) ? null : kind,
    actions: none(kind) ? null : [...ACTIVITY_KINDS[kind]],
  };
}

// The database does not have 0017 yet: PostgREST cannot find the function (PGRST202), or Postgres (42883).
export function isNotReady(err) {
  return err?.code === 'PGRST202' || err?.code === '42883';
}

// ---------------------------------------------------------------- the answers

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const day = (v) => (typeof v === 'string' && DAY.test(v.slice(0, 10)) ? v.slice(0, 10) : null);
const text = (v) => (typeof v === 'string' ? v : '');

export function numbersEventOf(e) {
  return {
    slug: text(e.slug), name: text(e.name), event_date: day(e.event_date), status: text(e.status),
    upcoming: e.upcoming === true,
    // registrations: sign-ups made ahead; walk_ups: the people added at the door (step 24), counted apart
    registrations: n(e.registrations), people: n(e.people), adults: n(e.adults), youth: n(e.youth),
    walk_ups: n(e.walk_ups), checked_in: n(e.checked_in),
    // past events only: going and not checked in
    no_shows: e.no_shows == null ? null : n(e.no_shows),
    // volunteers confirmed (step 26); the waitlist (step 25): entries and people not signed up yet
    volunteers: n(e.volunteers), waitlist: n(e.waitlist), waitlist_people: n(e.waitlist_people),
  };
}

export function signupsOf(s) {
  if (!s || typeof s !== 'object') return null;
  return {
    slug: text(s.slug), name: text(s.name), event_date: day(s.event_date), past: s.past === true,
    opened_on: day(s.opened_on), first_day: day(s.first_day), last_day: day(s.last_day), people: n(s.people),
    days: (Array.isArray(s.days) ? s.days : []).map((d) => ({
      day: day(d.day), days_before: n(d.days_before), people: n(d.people), total: n(d.total),
    })),
  };
}

// Each way of paying, with its share of the sign-ups as a whole percent (step 34: the bar and its words on Numbers).
// The shares add up to 100: each is rounded down, and the points left go to the largest remainders, first row first.
export function sharesOf(counts) {
  const total = counts.reduce((a, c) => a + c, 0);
  if (!total) return counts.map(() => 0);
  const exact = counts.map((c) => (c * 100) / total);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((a, c) => a + c, 0);
  const order = exact.map((e, i) => [e - Math.floor(e), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k][1]] += 1;
  return out;
}

const NOT_A_SHARE = ['part_refunded', 'removed'];
const rowsOf = (rows) => {
  const list = (Array.isArray(rows) ? rows : []).map((r) => ({
    kind: text(r.kind), method: r.method == null ? null : text(r.method), count: n(r.count), cents: n(r.cents),
  }));
  // 0020's two kinds of money that are no way a sign-up paid (part given back, and a removed sign-up's) have no share.
  const asked = list.filter((r) => !NOT_A_SHARE.includes(r.kind));
  const shares = sharesOf(asked.map((r) => r.count));
  return list.map((r) => ({ ...r, share: asked.includes(r) ? shares[asked.indexOf(r)] : null }));
};

export function paymentsOf(p) {
  return {
    all: rowsOf(p?.all),
    events: (Array.isArray(p?.events) ? p.events : []).map((e) => ({
      slug: text(e.slug), name: text(e.name), event_date: day(e.event_date), rows: rowsOf(e.rows),
    })),
  };
}

export function returningOf(r) {
  return {
    people: n(r?.people),
    list: (Array.isArray(r?.list) ? r.list : []).map((p) => ({
      name: text(p.name), count: n(p.count),
      events: (Array.isArray(p.events) ? p.events : []).map((e) => ({ slug: text(e.slug), name: text(e.name), event_date: day(e.event_date) })),
    })),
  };
}

// GET numbers' answer. Staff get the events and the sign-ups only: no payments key and no returning key at all.
export function numbersOf({ events, signups, payments, returning }, owner) {
  const out = {
    today: day(events?.today) ?? day(signups?.today),
    events: (Array.isArray(events?.events) ? events.events : []).map(numbersEventOf),
    signups: { chosen: signupsOf(signups?.chosen), compare: (Array.isArray(signups?.compare) ? signups.compare : []).map(signupsOf) },
    owner: owner === true,
  };
  if (owner === true) {
    out.payments = paymentsOf(payments);
    out.returning = returningOf(returning);
  }
  return out;
}

// One row of GET activity: ids, codes and numbers, and only the names the portal already shows (the staff member's,
// the team member a change was about, the event's).
export function activityRowOf(r) {
  return {
    id: text(r.id), at: text(r.at), action: text(r.action),
    staff_id: r.staff_id == null ? null : text(r.staff_id), who: r.who == null ? null : text(r.who),
    target_name: r.target_name == null ? null : text(r.target_name),
    event_slug: r.event_slug == null ? null : text(r.event_slug), event_name: r.event_name == null ? null : text(r.event_name),
    details: r.details && typeof r.details === 'object' && !Array.isArray(r.details) ? r.details : {},
  };
}

export const activityCursor = (row) => `${row.at}~${row.id}`;

export function activityOf(data, limit = ACTIVITY_PAGE) {
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const page = rows.slice(0, limit).map(activityRowOf);
  return {
    rows: page,
    next: rows.length > limit && page.length ? activityCursor(page[page.length - 1]) : null,
    staff: (Array.isArray(data?.staff) ? data.staff : []).map((s) => ({ id: text(s.id), name: text(s.name), active: s.active !== false })),
    events: (Array.isArray(data?.events) ? data.events : []).map((e) => ({ slug: text(e.slug), name: text(e.name), event_date: day(e.event_date) })),
  };
}

// ---------------------------------------------------------------- the CSV (owners)

const KIND_WORD = {
  at_checkin: 'Paid at check-in', online: 'Paid online with PayPal', part_refunded: 'Given back in part', removed: 'From sign-ups removed since',
  comp: 'Comp', free: 'Free', refunded: 'Refunded', unpaid: 'Still unpaid', test: 'Test payments',
};
const METHOD_WORD = {
  cash: 'Cash', card: 'Card', paypal: 'PayPal', venmo: 'Venmo', zelle: 'Zelle', bitcoin: 'Bitcoin', other: 'Other',
  none: 'Not recorded',
};
const dollars = (cents) => (n(cents) / 100).toFixed(2);

// The numbers the screen shows, as rows of a CSV: each event, the chosen event's sign-ups per day (and the events laid
// over it), how people paid, and how many people came back. Never a returning athlete's name.
export function numbersCsvRows(answer, at) {
  const rows = [['Sunset Circuit numbers', nyDate(at)], []];
  rows.push(['Each event']);
  rows.push(['Event', 'Date', 'Sign-ups', 'People going', 'Adults', 'Youth', 'Walk-ups', 'Checked in', 'No-shows',
    'Volunteers confirmed', 'On the waitlist', 'People on the waitlist']);
  for (const e of answer.events) {
    rows.push([e.name, e.event_date, e.registrations, e.people, e.adults, e.youth, e.walk_ups, e.checked_in, e.no_shows ?? '',
      e.volunteers, e.waitlist, e.waitlist_people]);
  }
  for (const s of [answer.signups.chosen, ...answer.signups.compare].filter(Boolean)) {
    rows.push([], ['Sign-ups per day (walk-ups apart)', s.name, s.event_date]);
    rows.push(['Day', 'Days before the event', 'People signed up', 'Total so far']);
    for (const d of s.days) rows.push([d.day, d.days_before, d.people, d.total]);
  }
  if (answer.payments) {
    const block = (title, list) => {
      rows.push([], ['How people paid', title]);
      rows.push(['How', 'Method', 'Sign-ups', 'Dollars']);
      for (const r of list) rows.push([KIND_WORD[r.kind] || r.kind, r.method ? METHOD_WORD[r.method] || r.method : '', r.count, dollars(r.cents)]);
    };
    block('All events', answer.payments.all);
    for (const e of answer.payments.events) block(e.name, e.rows);
  }
  if (answer.returning) {
    rows.push([], ['People checked in at more than one event, by email and name', answer.returning.people]);
  }
  return rows;
}

export function numbersCsv(answer, at) {
  return toCsv(numbersCsvRows(answer, at));
}

export function numbersFileName(at) {
  return `sunset-circuit-numbers-${nyDate(at)}.csv`;
}
