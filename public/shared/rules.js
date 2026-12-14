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

// The announcement banner's days (step 13): New York days as YYYY-MM-DD, inclusive, either may be empty. 'ended' after
// its last day, 'waiting' before its first, else 'showing'. today defaults to the day in New York now.
export function bannerDays(starts, ends, today) {
  const t = today || venueToday();
  if (ends && t > ends) return 'ended';
  if (starts && t < starts) return 'waiting';
  return 'showing';
}
export function bannerShows(starts, ends, today) { return bannerDays(starts, ends, today) === 'showing'; }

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

if (typeof window !== 'undefined') window.SCRULES = { CHALLENGES, CHALLENGE_IDS, LIMITS, venueToday, dayOf, listed, featured, isValue, parseValue, formatValue, points, beats, rank, bannerDays, bannerShows, questionsFor };
