// Events in the portal: the request readers for create, update and delete, the rules the database applies (stated
// here for the tests and the in-memory store), and the answer shapes. Pure: no I/O, no clock unless one is passed in.
//
// The database holds the same rules under a lock on the event's row (supabase/migrations/0008_events_results.sql)
// and has the last word: the read* functions check a request's shape first, so a mistake gets a plain answer without a
// round trip. Money goes over the wire in cents; the form shows dollars.

import { isPlainObject, cleanLine, length } from '../fields.js';
import { KINDS } from '../fees.js';
import { CHALLENGE_IDS } from '../challenges.js';

// "15:30:00" -> "15:30"; null for anything else
function hhmm(t) {
  const m = /^(\d{2}):(\d{2})/.exec(String(t ?? ''));
  return m ? `${m[1]}:${m[2]}` : null;
}

export const EVENT_STATUSES = Object.freeze(['draft', 'open', 'closed', 'past']);
export const NEW_SLUG = /^[a-z0-9][a-z0-9-]{1,31}$/;
export const LIMITS = Object.freeze({
  nameMax: 60,
  placeMax: 80,
  feeMaxCents: 100_000,
  hostFeeMaxCents: 1_000_000,
  capacityMax: 2000,
  scheduleMax: 20,
  titleMax: 40,
  noteMax: 80,
});
// Every field the portal may set. slug only at creation; status only by an update (a new event is a draft).
export const EVENT_FIELDS = Object.freeze([
  'name', 'event_date', 'checkin_time', 'start_time', 'sunset_time', 'venue', 'address', 'city', 'kind',
  'fee_adult_cents', 'fee_youth_cents', 'capacity', 'host_fee_cents', 'host_up_to', 'status', 'challenges', 'schedule',
]);
export const DEFAULT_CHALLENGES = Object.freeze([...CHALLENGE_IDS]);

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/;
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const fail = (code, message, field = null, status = 400) => ({ ok: false, error: { status, code, message, field } });
const none = (v) => v === undefined || v === null || v === '';

export function isRealDate(v) {
  const m = DATE.exec(typeof v === 'string' ? v : '');
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// A slug to offer for a new event: "2027-01-16" -> "jan16".
export function suggestSlug(date) {
  const m = DATE.exec(String(date ?? ''));
  return m && isRealDate(date) ? `${MON[+m[2] - 1]}${+m[3]}` : '';
}

// ---------------------------------------------------------------- one field at a time

const READERS = {
  name(v) {
    const s = cleanLine(v);
    if (!s) return fail('invalid_event', 'Give the event a name.', 'name');
    if (length(s) > LIMITS.nameMax) return fail('invalid_event', `Names can be up to ${LIMITS.nameMax} characters.`, 'name');
    return { ok: true, value: s };
  },
  event_date(v) {
    if (!isRealDate(v) || v < '2020-01-01' || v > '2100-12-31') return fail('invalid_event', 'Pick the date of the event.', 'event_date');
    return { ok: true, value: v };
  },
  checkin_time: (v) => readTime(v, 'checkin_time', 'check-in'),
  start_time: (v) => readTime(v, 'start_time', 'start'),
  sunset_time: (v) => readTime(v, 'sunset_time', 'sunset'),
  venue: (v) => readPlace(v, 'venue', 'The venue'),
  address: (v) => readPlace(v, 'address', 'The address'),
  city: (v) => readPlace(v, 'city', 'The city'),
  kind(v) {
    if (!KINDS.includes(v)) return fail('invalid_event', 'Choose free, paid or hosted.', 'kind');
    return { ok: true, value: v };
  },
  fee_adult_cents: (v) => readCents(v, 'fee_adult_cents', 'The adult fee', LIMITS.feeMaxCents),
  fee_youth_cents: (v) => readCents(v, 'fee_youth_cents', 'The youth fee', LIMITS.feeMaxCents),
  capacity(v) {
    if (none(v)) return { ok: true, value: null };
    if (!Number.isInteger(v) || v < 1 || v > LIMITS.capacityMax) {
      return fail('invalid_event', `Capacity is a number of people from 1 to ${LIMITS.capacityMax}, or empty for no limit.`, 'capacity');
    }
    return { ok: true, value: v };
  },
  host_fee_cents(v) {
    if (none(v)) return { ok: true, value: null };
    return readCents(v, 'host_fee_cents', 'The host fee', LIMITS.hostFeeMaxCents);
  },
  host_up_to(v) {
    if (none(v)) return { ok: true, value: null };
    if (!Number.isInteger(v) || v < 1 || v > LIMITS.capacityMax) {
      return fail('invalid_event', `How many guests the host fee covers: 1 to ${LIMITS.capacityMax}, or empty.`, 'host_up_to');
    }
    return { ok: true, value: v };
  },
  status(v) {
    if (!EVENT_STATUSES.includes(v)) return fail('invalid_event', 'Choose draft, open, closed or past.', 'status');
    return { ok: true, value: v };
  },
  challenges(v) {
    if (!Array.isArray(v) || v.length < 1 || v.length > 4 || !v.every((c) => CHALLENGE_IDS.includes(c)) || new Set(v).size !== v.length) {
      return fail('invalid_event', 'Choose one to four challenges, each once.', 'challenges');
    }
    return { ok: true, value: [...v] };
  },
  schedule(v) {
    if (!Array.isArray(v) || v.length > LIMITS.scheduleMax) {
      return fail('invalid_event', `The schedule holds up to ${LIMITS.scheduleMax} lines.`, 'schedule');
    }
    const lines = [];
    for (let i = 0; i < v.length; i++) {
      const line = v[i];
      const at = `Schedule line ${i + 1}`;
      if (!isPlainObject(line) || Object.keys(line).some((k) => !['time', 'title', 'note'].includes(k))) {
        return fail('invalid_event', `${at} could not be read.`, 'schedule');
      }
      if (typeof line.time !== 'string' || !TIME.test(line.time)) return fail('invalid_event', `${at}: give a time such as 15:30.`, 'schedule');
      const title = cleanLine(line.title);
      if (!title) return fail('invalid_event', `${at}: give it a title.`, 'schedule');
      if (length(title) > LIMITS.titleMax) return fail('invalid_event', `${at}: titles can be up to ${LIMITS.titleMax} characters.`, 'schedule');
      let note = null;
      if (!none(line.note)) {
        note = cleanLine(line.note);
        if (note === null) return fail('invalid_event', `${at}: the note could not be read.`, 'schedule');
        if (length(note) > LIMITS.noteMax) return fail('invalid_event', `${at}: notes can be up to ${LIMITS.noteMax} characters.`, 'schedule');
        note ||= null;
      }
      lines.push({ time: line.time, title, note, n: i });
    }
    // in time order; lines at the same time keep the order they were given in
    lines.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : a.n - b.n));
    return { ok: true, value: lines.map(({ time, title, note }) => ({ time, title, note })) };
  },
};

function readTime(v, field, what) {
  if (none(v)) return { ok: true, value: null };
  if (typeof v !== 'string' || !TIME.test(v)) return fail('invalid_event', `Give the ${what} time as hours and minutes, such as 16:00, or leave it empty.`, field);
  return { ok: true, value: v };
}

function readPlace(v, field, what) {
  if (none(v)) return { ok: true, value: null };
  const s = cleanLine(v);
  if (s === null) return fail('invalid_event', `${what} could not be read.`, field);
  if (!s) return { ok: true, value: null };
  if (length(s) > LIMITS.placeMax) return fail('invalid_event', `${what} can be up to ${LIMITS.placeMax} characters.`, field);
  return { ok: true, value: s };
}

function readCents(v, field, what, max) {
  if (!Number.isInteger(v) || v < 0 || v > max) {
    return fail('invalid_event', `${what} is whole dollars and cents from $0 to $${(max / 100).toLocaleString('en-US')}.`, field);
  }
  return { ok: true, value: v };
}

// The fee and host rules of lib/fees.js, on an event as it would be saved. null when they hold.
export function feeRule(e) {
  if (e.kind === 'paid' && !(e.fee_adult_cents > 0) && !(e.fee_youth_cents > 0)) {
    return { code: 'fee_required', field: 'fee_adult_cents' };
  }
  if (e.kind !== 'paid' && (e.fee_adult_cents > 0 || e.fee_youth_cents > 0)) {
    return { code: 'fees_not_allowed', field: 'fee_adult_cents' };
  }
  if (e.kind !== 'hosted' && (e.host_fee_cents != null || e.host_up_to != null)) {
    return { code: 'host_only', field: 'host_fee_cents' };
  }
  return null;
}

export const RULE_MESSAGES = Object.freeze({
  fee_required: 'A paid event needs an adult or youth fee above $0.',
  fees_not_allowed: 'Free and hosted events keep both guest fees at $0. Make it a paid event to charge guests.',
  host_only: 'The host fee and how many guests it covers are for hosted events only.',
});

function readFields(body, names) {
  const out = {};
  for (const k of names) {
    if (!Object.hasOwn(body, k)) continue;
    const r = READERS[k](body[k]);
    if (!r.ok) return r;
    out[k] = r.value;
  }
  return { ok: true, value: out };
}

// ---------------------------------------------------------------- POST event/create

// { slug, name, event_date, kind, ...any other field but status }. Answers { slug, fields } with the defaults filled.
export function readEventCreate(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (typeof body.slug !== 'string' || !NEW_SLUG.test(body.slug)) {
    return fail('invalid_event', 'The web address is 2 to 32 lower-case letters, digits and dashes, starting with a letter or digit, such as jan16.', 'slug');
  }
  const extra = Object.keys(body).find((k) => k !== 'slug' && !EVENT_FIELDS.includes(k));
  if (extra) return fail('invalid', 'This request could not be read.', extra);
  if (Object.hasOwn(body, 'status')) return fail('invalid_event', 'A new event starts as a draft. Open it once it is filled in.', 'status');
  for (const k of ['name', 'event_date', 'kind']) {
    if (!Object.hasOwn(body, k)) return READERS[k](undefined);
  }
  const r = readFields(body, EVENT_FIELDS);
  if (!r.ok) return r;
  const fields = {
    fee_adult_cents: 0, fee_youth_cents: 0, capacity: null, host_fee_cents: null, host_up_to: null,
    checkin_time: null, start_time: null, sunset_time: null, venue: null, address: null, city: null,
    challenges: [...DEFAULT_CHALLENGES], schedule: [],
    ...r.value,
  };
  const rule = feeRule(fields);
  if (rule) return fail(rule.code, RULE_MESSAGES[rule.code], rule.field);
  return { ok: true, value: { slug: body.slug, fields: r.value } };
}

// ---------------------------------------------------------------- POST event/update

// { slug, updated_at, ...the fields that changed }. The fee and host rules need the event as it is and are checked by
// the database (and by eventUpdateRules below).
export function readEventUpdate(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (typeof body.slug !== 'string' || !body.slug || body.slug.length > 64 || !/^[a-z0-9][a-z0-9-]*$/.test(body.slug)) {
    return fail('invalid', 'Choose an event from the overview.', 'slug');
  }
  if (typeof body.updated_at !== 'string' || !TIMESTAMP.test(body.updated_at)) {
    return fail('invalid', 'Reload the event and make the change again.', 'updated_at');
  }
  const names = Object.keys(body).filter((k) => k !== 'slug' && k !== 'updated_at');
  const extra = names.find((k) => !EVENT_FIELDS.includes(k));
  // slug names the event and never changes: there is no field to change it with
  if (extra) return fail('invalid', 'This request could not be read.', extra);
  if (!names.length) return fail('invalid', 'Nothing to save.', null);
  const r = readFields(body, names);
  if (!r.ok) return r;
  return { ok: true, value: { slug: body.slug, updatedAt: body.updated_at, fields: r.value } };
}

// ---------------------------------------------------------------- the rules the database applies

// An update, as admin_event_update() decides it. current is the event's row; ctx holds today (New York), how many
// sign-ups and people it has, and the challenges that have results on it. Answers one of
//   { changedElsewhere: true }
//   { error: { code, detail } }
//   { changed: [field names], after, warnings }      changed is empty when nothing would change
export function eventUpdateRules(current, { updatedAt, fields }, { today, registrations = 0, going = 0, resultChallenges = [] }) {
  if (!updatedAt || current.updated_at !== updatedAt) return { changedElsewhere: true };
  const after = { ...current, ...fields };
  const changed = Object.keys(fields)
    .filter((k) => JSON.stringify(after[k] ?? null) !== JSON.stringify(current[k] ?? null))
    .sort();
  if (!changed.length) return { changed, after: current, warnings: [] };
  const has = (k) => changed.includes(k);
  if (changed.some((k) => ['kind', 'fee_adult_cents', 'fee_youth_cents', 'host_fee_cents', 'host_up_to'].includes(k))) {
    const rule = feeRule(after);
    if (rule) return { error: { code: rule.code } };
  }
  if (has('status') || has('event_date')) {
    if (after.status === 'open' && after.event_date < today) return { error: { code: 'date_passed' } };
    if (after.status === 'past' && after.event_date > today) return { error: { code: 'date_ahead' } };
  }
  if (has('status') && after.status === 'draft' && registrations > 0) return { error: { code: 'has_signups', detail: 'status' } };
  if (has('kind') && registrations > 0) return { error: { code: 'has_signups', detail: 'kind' } };
  if (has('challenges')) {
    const gone = [...new Set(resultChallenges)].filter((c) => !after.challenges.includes(c)).sort();
    if (gone.length) return { error: { code: 'has_results', detail: gone.join(',') } };
  }
  const warnings = [];
  if (has('capacity') && after.capacity != null && going > after.capacity) {
    warnings.push({ code: 'capacity_below_going', going, capacity: after.capacity });
  }
  if (has('event_date') && registrations > 0) warnings.push({ code: 'date_moved', registrations });
  if ((has('fee_adult_cents') || has('fee_youth_cents')) && registrations > 0) warnings.push({ code: 'fees_new_signups_only', registrations });
  return { changed, after, warnings };
}

// A delete, as admin_event_delete() decides it: null when allowed, or what is in the way.
export function eventDeleteRule(e, { registrations = 0, messages = 0, emails = 0, results = 0, payments = 0 } = {}) {
  if (e.status !== 'draft') return 'status';
  if (registrations) return 'registrations';
  if (messages) return 'messages';
  if (emails) return 'emails';
  if (results) return 'results';
  if (payments) return 'payments';
  return null;
}

// ---------------------------------------------------------------- answer shapes

const int = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const intOrNull = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));

// One event with every field, from admin_event_json().
export function adminEventOf(e) {
  const x = e || {};
  return {
    slug: x.slug,
    name: x.name,
    status: x.status,
    kind: x.kind,
    event_date: x.event_date,
    checkin_time: hhmm(x.checkin_time),
    start_time: hhmm(x.start_time),
    sunset_time: hhmm(x.sunset_time),
    venue: x.venue ?? null,
    address: x.address ?? null,
    city: x.city ?? null,
    capacity: intOrNull(x.capacity),
    fee_adult_cents: int(x.fee_adult_cents),
    fee_youth_cents: int(x.fee_youth_cents),
    host_fee_cents: intOrNull(x.host_fee_cents),
    host_up_to: intOrNull(x.host_up_to),
    challenges: Array.isArray(x.challenges) ? x.challenges.filter((c) => CHALLENGE_IDS.includes(c)) : [...DEFAULT_CHALLENGES],
    schedule: (Array.isArray(x.schedule) ? x.schedule : []).map((l) => ({ time: l.time, title: l.title, note: l.note ?? null })),
    updated_at: x.updated_at ?? null,
    results_published_at: x.results_published_at ?? null,
    can_delete: x.can_delete === true,
  };
}

// The short results summary on GET event, from admin_results_summary().
export function resultsSummaryOf(s) {
  const x = s || {};
  const by = {};
  for (const c of CHALLENGE_IDS) if (x.by_challenge && x.by_challenge[c] != null) by[c] = int(x.by_challenge[c]);
  return {
    count: int(x.count),
    by_challenge: by,
    published_at: x.published_at ?? null,
    published_by: x.published_by ?? null,
    open_claims: int(x.open_claims),
  };
}

const WARNING_TEXT = {
  capacity_below_going: (w) => `${w.going} people are already going, more than the new capacity of ${w.capacity}. Nobody is removed; new sign-ups stop until places free up.`,
  date_moved: (w) => `${w.registrations} ${w.registrations === 1 ? 'sign-up has' : 'sign-ups have'} the old date in their pass email. Email entrants to tell them.`,
  fees_new_signups_only: (w) => `The new fees apply to new sign-ups only. The ${w.registrations} already made keep what they owe.`,
};

// Warnings from admin_event_update(), each with plain words for the screen.
export function warningsOf(list) {
  return (Array.isArray(list) ? list : [])
    .filter((w) => w && WARNING_TEXT[w.code])
    .map((w) => ({ ...w, message: WARNING_TEXT[w.code](w) }));
}
