// The rules the public page, the team portal and the server all follow (step 19): the one copy. An ES module that the
// server imports by path (lib/challenges.js, lib/forms.js, lib/site/render.js) and the browser loads as it is, with
// <script type="module">, before the classic scripts that read window.SCRULES (those carry defer, so they run after
// it, in document order).
//
// Pure: no DOM, no fetch, no keys, no process, no timers, and no import (a page tags its own scripts with the
// deployment's id; an import from inside a module would not carry it). The last line sets window.SCRULES in a
// browser and nothing in Node. Written for every browser that runs modules: no ?. or ??, no object spread.
//
// The database has the last word on the results' rules (supabase/migrations/0008_events_results.sql).
//
// The calendar: "today" is the day in New York, where the events are. An event is listed from its sign-up until the end
// of its day there. The featured event, which the hero, the countdown, the price, the Register buttons, the dock, the
// spots, the volunteer default and the schedule follow, is the earliest open event dated today or later; if there is
// none, the earliest closed one; if there is none either, nothing (the hero says the next date is coming soon).
//
// Results: four challenges, each with a unit, 'time' (seconds, 1 to 3599, typed and shown as m:ss) or 'reps' (1 to
// 999), and which way is best, 'low' or 'high'. Equal values share a place and the same points, and the next place
// skips (1, 1, 3). Points are the sample rule the page has always shown: 10 for first, one fewer for each place after,
// never less than 1.
//
// Sponsors (step 39): each has a tier or none, and two months ("2027-01"), the first and the last it supports, or
// neither. One with no months is always current and is on no event; one with months is current in them, and is on the
// events whose day falls in them. Tiers go founding, gold, silver, bronze, in kind, then no tier.

export const CHALLENGES = Object.freeze({
  run: Object.freeze({ name: '400m Run', short: '400m', unit: 'time', best: 'low' }),
  pushups: Object.freeze({ name: 'Pushups', short: 'Pushups', unit: 'reps', best: 'high' }),
  squats: Object.freeze({ name: 'Squat Jumps', short: 'Squats', unit: 'reps', best: 'high' }),
  plank: Object.freeze({ name: 'Plank', short: 'Plank', unit: 'time', best: 'high' }),
});

export const CHALLENGE_IDS = Object.freeze(['run', 'pushups', 'squats', 'plank']);

export const LIMITS = Object.freeze({ time: Object.freeze({ min: 1, max: 3599 }), reps: Object.freeze({ min: 1, max: 999 }) });

function pad(n) { return (n < 10 ? '0' : '') + n; }

// The day it is in New York at the moment `at` (a Date, or now), as "YYYY-MM-DD": the same day as
// (now() at time zone 'America/New_York')::date in the database.
export function venueToday(at) {
  const d = at || new Date();
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch (x) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
}

// An event's day as "YYYY-MM-DD", whichever shape it comes in: { event_date } from /api/events, { iso } on the page.
export function dayOf(e) { return e ? String(e.event_date || e.iso || e.date || '') : ''; }

// The events still to come: dated today or later. Their order is kept.
export function listed(events, today) {
  const t = today || venueToday();
  return (events || []).filter((e) => { const d = dayOf(e); return !!d && d >= t; });
}

// The event the page leads with: the earliest open one dated today or later, else the earliest closed one, else null.
export function featured(events, today) {
  const ahead = listed(events, today);
  const first = (status) => {
    let best = null;
    ahead.forEach((e) => { if (e.status === status && (!best || dayOf(e) < dayOf(best))) best = e; });
    return best;
  };
  return first('open') || first('closed') || null;
}

// A value as the database keeps it: a whole number within its unit's limits.
export function isValue(unit, v) {
  const l = Object.prototype.hasOwnProperty.call(LIMITS, unit) ? LIMITS[unit] : null;
  return !!l && Number.isInteger(v) && v >= l.min && v <= l.max;
}

// What someone typed into a value box, as the whole number the database keeps. For a time "1:18", "118" and "78" are
// all 78 seconds (one or two digits are seconds; with three or four, the last two are). { ok, value } or
// { ok, message }.
export function parseValue(unit, text) {
  const s = typeof text === 'number' ? String(text) : typeof text === 'string' ? text.trim() : '';
  let m, v;
  if (unit === 'reps') {
    const badReps = { ok: false, message: 'Enter the reps as a whole number from 1 to 999.' };
    if (!/^\d{1,3}$/.test(s)) return badReps;
    v = Number(s);
    return isValue(unit, v) ? { ok: true, value: v } : badReps;
  }
  if (unit !== 'time') return { ok: false, message: 'Pick a challenge.' };
  const bad = { ok: false, message: 'Enter the time as m:ss, such as 1:18, from 0:01 to 59:59.' };
  if ((m = /^(\d{1,2}):([0-5]\d)$/.exec(s))) v = Number(m[1]) * 60 + Number(m[2]);
  else if (/^\d{1,2}$/.test(s)) v = Number(s);
  else if ((m = /^(\d{1,2})([0-5]\d)$/.exec(s))) v = Number(m[1]) * 60 + Number(m[2]);
  else return bad;
  return isValue(unit, v) ? { ok: true, value: v } : bad;
}

// The value as people read it: "1:18" for a time, "55" for reps.
export function formatValue(unit, v) {
  if (!Number.isInteger(v)) return '';
  if (unit === 'reps') return String(v);
  return Math.floor(v / 60) + ':' + pad(v % 60);
}

export function points(place) { return Math.max(1, 11 - place); }

// True when a beats b. Equal is not better.
export function beats(best, a, b) { return best === 'low' ? a < b : a > b; }

// Rows { id, name, value } of one challenge, best first, each with place and points (copies; the rows are not
// changed). Among equal values a named row comes before an unclaimed one, then by name, then by id, so the order never
// changes between loads.
export function rank(rows, best) {
  const low = best === 'low';
  const list = (rows || []).filter((r) => r && Number.isInteger(r.value)).slice();
  list.sort((a, b) => (a.value - b.value) * (low ? 1 : -1)
    || ((a.name == null) - (b.name == null))
    || String(a.name == null ? '' : a.name).localeCompare(String(b.name == null ? '' : b.name), 'en', { sensitivity: 'base' })
    || String(a.id == null ? '' : a.id).localeCompare(String(b.id == null ? '' : b.id)));
  let place = 0;
  return list.map((r, i) => {
    if (i === 0 || r.value !== list[i - 1].value) place = i + 1;
    return Object.assign({}, r, { place, points: points(place) });
  });
}

// A record's history (step 46): events { day: "YYYY-MM-DD", values: [whole numbers] } of one challenge, and the best mark so
// far after each, oldest first. An event without a value in it is left out. Fewer than three make no history: [].
export function bestSoFar(events, best) {
  const list = (events || []).map((e) => ({ day: dayOf(e) || String((e && e.day) || ''), values: ((e && e.values) || []).filter(Number.isInteger) }))
    .filter((e) => e.day && e.values.length).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  if (list.length < 3) return [];
  let top = null;
  return list.map((e) => { e.values.forEach((v) => { if (top === null || beats(best, v, top)) top = v; }); return top; });
}

// The announcement banner's days (step 13): New York days as YYYY-MM-DD, inclusive, either may be empty. 'ended' after
// its last day, 'waiting' before its first, else 'showing'. today defaults to the day in New York now.
export function bannerDays(starts, ends, today) {
  const t = today || venueToday();
  if (ends && t > ends) return 'ended';
  if (starts && t < starts) return 'waiting';
  return 'showing';
}
export function bannerShows(starts, ends, today) { return bannerDays(starts, ends, today) === 'showing'; }

// A name on a result or a claim (step 24 moved it here from lib/challenges.js, so the results screen's paste reader
// checks a name as the server does): one line, 1 to 40 characters, as typed with white space folded. Empty means
// unclaimed where that is allowed (opts.required false). Answers { ok: true, value } (null when empty and allowed) or
// { ok: false, message }.
export const RESULT_NAME_MAX = 40;
export function readResultName(v, opts) {
  const required = !!(opts && opts.required);
  const unread = { ok: false, message: 'The name could not be read. Type it again.' };
  const missing = required ? { ok: false, message: 'Add the name to show.' } : { ok: true, value: null };
  if (v == null || v === '') return missing;
  if (typeof v !== 'string') return unread;
  const s = v.normalize('NFC').replace(/\s+/g, ' ').trim();
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f]/.test(s)) return unread;
  if (!s) return missing;
  if (Array.from(s).length > RESULT_NAME_MAX) return { ok: false, message: 'Names can be up to ' + RESULT_NAME_MAX + ' characters.' };
  return { ok: true, value: s };
}

// Which of a form's questions apply (step 15). form is a form ({ questions }) or its list of questions. A sign-up
// question applies when its events are empty or hold the event's slug. With a division ('adult' or 'youth', any
// case), the questions asked of a person of that division: asked for each person, for everyone or that division.
// Without one, the questions asked once (on sign-up, ask 'signup'; on the other forms, every one).
export function questionsFor(form, opts) {
  const o = opts || {};
  const qs = Array.isArray(form) ? form : (form && Array.isArray(form.questions) ? form.questions : []);
  const event = o.event == null ? null : String(o.event);
  const d = typeof o.division === 'string' && o.division ? o.division.toLowerCase() : null;
  return qs.filter((q) => {
    if (!q || typeof q !== 'object') return false;
    if (Array.isArray(q.events) && q.events.length && q.events.indexOf(event) < 0) return false;
    if (d === null) return q.ask !== 'person';
    if (q.ask !== 'person') return false;
    const p = q.people || 'everyone';
    return p === 'everyone' || (p === 'adults' && d === 'adult') || (p === 'youth' && d === 'youth');
  });
}

// A moment as Postgres or JSON writes it (step 22), "2026-12-09 15:04:05.123456+00" or "2026-12-09T15:04:05.123+00:00",
// as milliseconds since 1970, or NaN when it is not one. The space becomes a T, digits past the millisecond go (some
// browsers read three at most) and an offset of hours alone gets its minutes, so every browser reads it alike.
export function momentOf(value) {
  return Date.parse(String(value).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
}

// An event's limits (step 22): what the server refuses an event with (lib/admin/events.js, and the database has the last
// word), in the server's own words, which the portal also checks before it sends. Money in cents; times as hours and
// minutes, 15:30. Only the limits are here: each side reads the words typed (names, places, a line's title) its own way.
export const EVENT_LIMITS = Object.freeze({ feeMaxCents: 100000, hostFeeMaxCents: 1000000, capacityMax: 2000, challengesMax: 4, scheduleMax: 20 });
export const EVENT_SLUG = /^[a-z0-9][a-z0-9-]{1,31}$/; // a new event's web address, such as jan16
export const EVENT_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function noValue(v) { return v === undefined || v === null || v === ''; }
function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function centsOver(v, what, max) {
  return Number.isInteger(v) && v >= 0 && v <= max ? null : what + ' is whole dollars and cents from $0 to $' + thousands(max / 100) + '.';
}
const TIME_OF = { checkin_time: 'check-in', start_time: 'start', sunset_time: 'sunset' };

// The words the server refuses one of an event's fields with, or null when it is within the limits. Fields without a
// limit here answer null.
export function eventFieldProblem(field, v) {
  const L = EVENT_LIMITS;
  if (field === 'fee_adult_cents') return centsOver(v, 'The adult fee', L.feeMaxCents);
  if (field === 'fee_youth_cents') return centsOver(v, 'The youth fee', L.feeMaxCents);
  if (field === 'host_fee_cents') return noValue(v) ? null : centsOver(v, 'The host fee', L.hostFeeMaxCents);
  if (field === 'capacity') {
    return noValue(v) || (Number.isInteger(v) && v >= 1 && v <= L.capacityMax) ? null
      : 'Capacity is a number of people from 1 to ' + L.capacityMax + ', or empty for no limit.';
  }
  if (field === 'host_up_to') {
    return noValue(v) || (Number.isInteger(v) && v >= 1 && v <= L.capacityMax) ? null
      : 'How many guests the host fee covers: 1 to ' + L.capacityMax + ', or empty.';
  }
  if (field === 'challenges') {
    const ok = Array.isArray(v) && v.length >= 1 && v.length <= L.challengesMax
      && v.every((c, i) => CHALLENGE_IDS.indexOf(c) >= 0 && v.indexOf(c) === i);
    return ok ? null : 'Choose one to four challenges, each once.';
  }
  // The running order: how many lines. Each line's time is EVENT_TIME, read by each side with its line.
  if (field === 'schedule') return Array.isArray(v) && v.length <= L.scheduleMax ? null : 'The schedule holds up to ' + L.scheduleMax + ' lines.';
  if (Object.prototype.hasOwnProperty.call(TIME_OF, field)) {
    return noValue(v) || (typeof v === 'string' && EVENT_TIME.test(v)) ? null
      : 'Give the ' + TIME_OF[field] + ' time as hours and minutes, such as 16:00, or leave it empty.';
  }
  return null;
}

// The sponsors' tiers, highest first. '' is no tier, which always comes last.
export const TIERS = Object.freeze(['founding', 'gold', 'silver', 'bronze', 'in_kind']);
export const SPONSORS_MAX = 40;

// A month as "YYYY-MM".
export function isMonth(v) { return typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(v); }

// What is wrong with a sponsor's two months, { field: 'from' or 'to', code, message }, or null when they may be used:
// both or neither, and the first no later than the last.
export function monthsProblem(from, to) {
  const none = (v) => v == null || v === '';
  if (!none(from) && !isMonth(from)) return { field: 'from', code: 'bad_month', message: 'Choose a month, such as 2027-01.' };
  if (!none(to) && !isMonth(to)) return { field: 'to', code: 'bad_month', message: 'Choose a month, such as 2027-01.' };
  if (none(from) && none(to)) return null;
  if (none(from)) return { field: 'from', code: 'one_month', message: 'Choose the first month too, or no months at all.' };
  if (none(to)) return { field: 'to', code: 'one_month', message: 'Choose the last month too, or no months at all.' };
  return from > to ? { field: 'to', code: 'months_order', message: 'The last month cannot be before the first.' } : null;
}

// Whether a sponsor has months, and whether a day ("YYYY-MM-DD", the venue's) falls in them.
export function hasMonths(s) { return !!s && isMonth(s.from) && isMonth(s.to); }
export function inMonths(s, day) {
  const m = String(day || '').slice(0, 7);
  return hasMonths(s) && isMonth(m) && m >= s.from && m <= s.to;
}
// Current: no months, or today's among them.
export function isCurrent(s, today) { return !!s && (!hasMonths(s) || inMonths(s, today || venueToday())); }

function tierRank(s) { const i = TIERS.indexOf(s && s.tier); return i < 0 ? TIERS.length : i; }

// Sponsors by tier, highest first and those with no tier last, each tier in the order the list has it.
export function byTier(list) {
  return (list || []).map((s, i) => ({ s, i })).sort((a, b) => tierRank(a.s) - tierRank(b.s) || a.i - b.i).map((x) => x.s);
}

// The sponsors of an event ({ event_date }, { iso } or { date }): those whose months hold its day, highest tier first.
export function sponsorsOf(list, event) {
  const day = dayOf(event);
  return byTier((list || []).filter((s) => inMonths(s, day)));
}

if (typeof window !== 'undefined') window.SCRULES = { CHALLENGES, CHALLENGE_IDS, LIMITS, venueToday, dayOf, listed, featured, isValue, parseValue, formatValue, points, beats, rank, bestSoFar, bannerDays, bannerShows, questionsFor, momentOf, EVENT_LIMITS, EVENT_SLUG, EVENT_TIME, eventFieldProblem, RESULT_NAME_MAX, readResultName, TIERS, SPONSORS_MAX, isMonth, monthsProblem, hasMonths, inMonths, isCurrent, byTier, sponsorsOf };
