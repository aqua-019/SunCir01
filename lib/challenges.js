// The four challenges and the rules for their results. Pure: no I/O, no clock.
//
// The same four live in public/data.js as SC.challenges (name, short, unit, best) for the page, and in
// supabase/migrations/0008_events_results.sql as checks. Values are whole numbers:
//   time  run and plank: seconds, 1 to 3599, typed and shown as m:ss. The run is best low, the plank best high.
//   reps  pushups and squats: 1 to 999, best high.
// Ranking: best first. Equal values share a place and the same points, and the next place skips (1, 1, 3). Points are
// the sample rule the page has always shown: 10 for first, one fewer for each place after, never less than 1.

export const CHALLENGES = Object.freeze({
  run: Object.freeze({ name: '400m Run', short: '400m', unit: 'time', best: 'low' }),
  pushups: Object.freeze({ name: 'Pushups', short: 'Pushups', unit: 'reps', best: 'high' }),
  squats: Object.freeze({ name: 'Squat Jumps', short: 'Squats', unit: 'reps', best: 'high' }),
  plank: Object.freeze({ name: 'Plank', short: 'Plank', unit: 'time', best: 'high' }),
});

export const CHALLENGE_IDS = Object.freeze(['run', 'pushups', 'squats', 'plank']);

export const VALUE_LIMITS = Object.freeze({ time: Object.freeze({ min: 1, max: 3599 }), reps: Object.freeze({ min: 1, max: 999 }) });

export const NAME_MAX = 40;
export const UNCLAIMED = 'Unknown Athlete';

export function isChallenge(c) {
  return typeof c === 'string' && Object.hasOwn(CHALLENGES, c);
}

export function isValue(challenge, v) {
  if (!isChallenge(challenge) || !Number.isInteger(v)) return false;
  const { min, max } = VALUE_LIMITS[CHALLENGES[challenge].unit];
  return v >= min && v <= max;
}

// What someone typed into the value box, as the whole number the database keeps.
//   time: "1:18" -> 78, "118" -> 78 (the last two digits are seconds), "78" -> 78 (one or two digits are seconds)
//   reps: "55" -> 55
// Returns { ok: true, value } or { ok: false, message }.
export function parseValue(challenge, text) {
  if (!isChallenge(challenge)) return { ok: false, message: 'Pick a challenge.' };
  const unit = CHALLENGES[challenge].unit;
  const s = typeof text === 'number' ? String(text) : typeof text === 'string' ? text.trim() : '';
  if (unit === 'reps') {
    const bad = { ok: false, message: 'Enter the reps as a whole number from 1 to 999.' };
    if (!/^\d{1,3}$/.test(s)) return bad;
    const v = Number(s);
    return isValue(challenge, v) ? { ok: true, value: v } : bad;
  }
  const bad = { ok: false, message: 'Enter the time as m:ss, such as 1:18, from 0:01 to 59:59.' };
  let m;
  let v;
  if ((m = /^(\d{1,2}):([0-5]\d)$/.exec(s))) v = Number(m[1]) * 60 + Number(m[2]);
  else if (/^\d{1,2}$/.test(s)) v = Number(s);
  else if ((m = /^(\d{1,2})([0-5]\d)$/.exec(s))) v = Number(m[1]) * 60 + Number(m[2]);
  else return bad;
  return isValue(challenge, v) ? { ok: true, value: v } : bad;
}

// The value as people read it: "1:18" for a time, "55" for reps.
export function formatValue(challenge, v) {
  if (!isChallenge(challenge) || !Number.isInteger(v)) return '';
  if (CHALLENGES[challenge].unit === 'reps') return String(v);
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
}

// True when a beats b in this challenge. Equal is not better.
export function better(challenge, a, b) {
  return CHALLENGES[challenge]?.best === 'low' ? a < b : a > b;
}

export function pointsFor(place) {
  return Math.max(1, 11 - place);
}

// Results of one challenge, best first, each with its place, points and shown value. Equal values share a place and
// the same points; the next place skips. Among equal values a named result comes before an unclaimed one, then by
// name, then by id, so the order never changes between loads.
export function rankResults(challenge, rows) {
  const lowFirst = CHALLENGES[challenge]?.best === 'low';
  const list = (rows || []).filter((r) => r && Number.isInteger(r.value)).slice();
  list.sort((a, b) => (a.value - b.value) * (lowFirst ? 1 : -1)
    || (a.name == null) - (b.name == null)
    || String(a.name ?? '').localeCompare(String(b.name ?? ''), 'en', { sensitivity: 'base' })
    || String(a.id ?? '').localeCompare(String(b.id ?? '')));
  let place = 0;
  return list.map((r, i) => {
    if (i === 0 || r.value !== list[i - 1].value) place = i + 1;
    return { ...r, place, points: pointsFor(place), shown: formatValue(challenge, r.value) };
  });
}

// A name for a result or a claim: one line, 1 to 40 characters, as typed (white space folded). Empty means unclaimed
// where that is allowed. Returns { ok: true, value } (null when empty and allowed) or { ok: false, message }.
export function readResultName(v, { required = false } = {}) {
  if (v == null || v === '') {
    return required ? { ok: false, message: 'Add the name to show.' } : { ok: true, value: null };
  }
  if (typeof v !== 'string') return { ok: false, message: 'The name could not be read. Type it again.' };
  const s = v.normalize('NFC').replace(/\s+/g, ' ').trim();
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f]/.test(s)) return { ok: false, message: 'The name could not be read. Type it again.' };
  if (!s) return required ? { ok: false, message: 'Add the name to show.' } : { ok: true, value: null };
  if ([...s].length > NAME_MAX) return { ok: false, message: `Names can be up to ${NAME_MAX} characters.` };
  return { ok: true, value: s };
}

// The record offer: the best named result of a challenge on a published event, when it beats the record (or there
// is none yet). Answers the result, or null. The database decides again when someone presses "Make it the record".
export function recordOffer(challenge, rows, record, { published } = {}) {
  if (!published || !isChallenge(challenge)) return null;
  const named = rankResults(challenge, (rows || []).filter((r) => r.name != null && r.challenge === challenge));
  const top = named[0];
  if (!top) return null;
  if (record && record.result_id === top.id) return null;
  if (record && !better(challenge, top.value, record.value)) return null;
  return top;
}
