// The four challenges and the rules for their results, by challenge id. Pure: no I/O, no clock.
//
// The rules themselves (the four challenges' names, units and which way is best, the value limits, reading and
// showing a value, ranking and points) are public/shared/rules.js, the one copy the browser loads too (step 19). This
// file gives them the server's names, keyed by challenge rather than unit, and adds what is server-only: result names
// and the record offer. The database holds the same rules as checks (supabase/migrations/0008_events_results.sql).
//   time  run and plank: seconds, 1 to 3599, typed and shown as m:ss. The run is best low, the plank best high.
//   reps  pushups and squats: 1 to 999, best high.
// Ranking: best first. Equal values share a place and the same points, and the next place skips (1, 1, 3). Points are
// the sample rule the page has always shown: 10 for first, one fewer for each place after, never less than 1.

import { CHALLENGES, CHALLENGE_IDS, LIMITS, isValue as unitValue, parseValue as parseUnit, formatValue as formatUnit, points, beats, rank } from '../public/shared/rules.js';

export { CHALLENGES, CHALLENGE_IDS };
export const VALUE_LIMITS = LIMITS;

export const NAME_MAX = 40;
export const UNCLAIMED = 'Unknown Athlete';

export function isChallenge(c) {
  return typeof c === 'string' && Object.hasOwn(CHALLENGES, c);
}

const unitOf = (challenge) => (isChallenge(challenge) ? CHALLENGES[challenge].unit : null);

export function isValue(challenge, v) {
  return isChallenge(challenge) && unitValue(unitOf(challenge), v);
}

// What someone typed into the value box, as the whole number the database keeps.
//   time: "1:18" -> 78, "118" -> 78 (the last two digits are seconds), "78" -> 78 (one or two digits are seconds)
//   reps: "55" -> 55
// Returns { ok: true, value } or { ok: false, message } ("Pick a challenge." for anything but the four).
export function parseValue(challenge, text) {
  return parseUnit(unitOf(challenge), text);
}

// The value as people read it: "1:18" for a time, "55" for reps; '' for anything but the four.
export function formatValue(challenge, v) {
  return isChallenge(challenge) ? formatUnit(unitOf(challenge), v) : '';
}

// True when a beats b in this challenge. Equal is not better.
export function better(challenge, a, b) {
  return beats(isChallenge(challenge) ? CHALLENGES[challenge].best : null, a, b);
}

export const pointsFor = points;

// Results of one challenge, best first, each with its place, points and shown value. Equal values share a place and
// the same points; the next place skips. Among equal values a named result comes before an unclaimed one, then by
// name, then by id, so the order never changes between loads.
export function rankResults(challenge, rows) {
  return rank(rows, isChallenge(challenge) ? CHALLENGES[challenge].best : null)
    .map((r) => ({ ...r, shown: formatValue(challenge, r.value) }));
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
