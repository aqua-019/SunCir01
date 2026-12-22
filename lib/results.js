// Results, records and claims: the portal's request readers and answer shapes, and the public shape of
// GET /api/results. Pure: no I/O, no clock.
//
// The database (supabase/migrations/0008_events_results.sql) holds the rules under row locks and has the last word.
// Ranking, places, points and the shown value are worked out here from the rows it answers (lib/challenges.js).

import { isPlainObject, isRequestId, UUID, SLUG } from './fields.js';
import { CHALLENGES, CHALLENGE_IDS, isChallenge, isValue, rankResults, formatValue, readResultName, recordOffer } from './challenges.js';
import { TITLE_MAX, podcastProblem, cleanEpisode } from '../public/shared/podcast.js';

const fail = (code, message, field = null, status = 400) => ({ ok: false, error: { status, code, message, field } });
const isUuid = (v) => typeof v === 'string' && UUID.test(v);
const isSlug = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64 && SLUG.test(v);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// "2025-11-09" is a day; "2025-02-30" is not.
function isRealDate(v) {
  if (typeof v !== 'string' || !DATE.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

// ---------------------------------------------------------------- request readers

// POST results/save: { event, challenge, id, name, value, request_id }. No id means add. value is the whole number
// (seconds or reps); the screen reads "1:18", "118" or "78" into it.
export function readResultSave(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isSlug(body.event)) return fail('invalid', 'Choose an event from the overview.', 'event');
  if (!isChallenge(body.challenge)) return fail('invalid', 'Choose a challenge.', 'challenge');
  let id = null;
  if (body.id != null) {
    if (!isUuid(body.id)) return fail('invalid', 'This result could not be found. Reload the list.', 'id');
    id = body.id.toLowerCase();
  }
  const name = readResultName(body.name);
  if (!name.ok) return fail('invalid_result', name.message, 'name');
  if (!isValue(body.challenge, body.value)) {
    const unit = CHALLENGES[body.challenge].unit;
    return fail('invalid_result', unit === 'time' ? 'Enter the time as m:ss, such as 1:18, from 0:01 to 59:59.' : 'Enter the reps as a whole number from 1 to 999.', 'value');
  }
  let requestId = null;
  if (id == null) {
    if (!isRequestId(body.request_id)) return fail('invalid', 'Reload the page and add the result again.', 'request_id');
    requestId = body.request_id.toLowerCase();
  }
  return { ok: true, value: { event: body.event, challenge: body.challenge, id, name: name.value, value: body.value, requestId } };
}

// POST results/remove: { id }
export function readResultId(body, field = 'id') {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isUuid(body[field])) return fail('invalid', 'This result could not be found. Reload the list.', field);
  return { ok: true, value: body[field].toLowerCase() };
}

// POST results/publish: { event, published }
export function readPublish(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isSlug(body.event)) return fail('invalid', 'Choose an event from the overview.', 'event');
  if (typeof body.published !== 'boolean') return fail('invalid', 'Say whether to publish or take down.', 'published');
  return { ok: true, value: { event: body.event, published: body.published } };
}

// POST results/episode (step 41): { event, episode: { title, url } } sets the winners' episode, episode: null clears it.
// The link is kept without its tracking part, so what is checked and saved is what cleanEpisode leaves of it.
export function readEpisode(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isSlug(body.event)) return fail('invalid', 'Choose an event from the overview.', 'event');
  if (body.episode === null) return { ok: true, value: { event: body.event, title: null, url: null } };
  if (!isPlainObject(body.episode)) return fail('invalid', 'This request could not be read.', 'episode');
  const { title: rawTitle, url: rawUrl } = body.episode;
  const title = typeof rawTitle === 'string' ? rawTitle.replace(/\s+/g, ' ').trim() : '';
  if (!title) return fail('invalid_episode', 'Give the episode its title.', 'title');
  if ([...title].length > TITLE_MAX) return fail('invalid_episode', `The title can be at most ${TITLE_MAX} characters.`, 'title');
  if (/[\u0000-\u001f\u007f-\u009f]/.test(title)) return fail('invalid_episode', 'The title has a character that cannot be shown.', 'title');
  const url = cleanEpisode(typeof rawUrl === 'string' ? rawUrl : '').url;
  const problem = podcastProblem(url);
  if (problem) return fail('invalid_episode', problem.message, 'url');
  return { ok: true, value: { event: body.event, title, url } };
}

// POST record/set: { result_id } from a result, or { challenge, name, value, date } by hand (owners).
export function readRecordSet(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (body.result_id != null) {
    if (!isUuid(body.result_id)) return fail('invalid', 'This result could not be found. Reload the list.', 'result_id');
    return { ok: true, value: { resultId: body.result_id.toLowerCase(), byHand: false } };
  }
  if (!isChallenge(body.challenge)) return fail('invalid_record', 'Choose a challenge.', 'challenge');
  const name = readResultName(body.name, { required: true });
  if (!name.ok) return fail('invalid_record', name.message, 'name');
  if (!isValue(body.challenge, body.value)) {
    const unit = CHALLENGES[body.challenge].unit;
    return fail('invalid_record', unit === 'time' ? 'Enter the time as m:ss, such as 1:06.' : 'Enter the reps as a whole number from 1 to 999.', 'value');
  }
  if (!isRealDate(body.date)) {
    return fail('invalid_record', 'Pick the day it was done.', 'date');
  }
  return { ok: true, value: { byHand: true, challenge: body.challenge, name: name.value, value: body.value, date: body.date } };
}

// POST claims/assign and claims/dismiss: { id } of the claim message
export function readClaimId(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isUuid(body.id)) return fail('invalid', 'This claim could not be found. Reload the list.', 'id');
  return { ok: true, value: body.id.toLowerCase() };
}

// ---------------------------------------------------------------- answer shapes

const int = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function recordOf(r) {
  return {
    challenge: r.challenge,
    name: r.name,
    value: int(r.value),
    shown: formatValue(r.challenge, int(r.value)),
    date: r.record_date ?? null,
    event: r.event ?? null,
    event_name: r.event_name ?? null,
    result_id: r.result_id ?? null,
    set_at: r.set_at ?? null,
    set_by: r.set_by ?? null,
  };
}

// The winners' episode as the database holds it, { title, url }, or null: none, not a pair, or (before 0019) no such key.
// Its link passed podcastProblem before it was saved, and is checked again so that nothing else is ever a link here.
export function episodeOf(e) {
  if (!e || typeof e.title !== 'string' || !e.title || podcastProblem(e.url)) return null;
  return { title: e.title, url: e.url };
}

// The four records, from admin_records_json(), in challenge order.
export function recordsOf(list) {
  return (Array.isArray(list) ? list : [])
    .filter((r) => r && isChallenge(r.challenge))
    .sort((a, b) => CHALLENGE_IDS.indexOf(a.challenge) - CHALLENGE_IDS.indexOf(b.challenge))
    .map(recordOf);
}

// GET results, from admin_results(): the Results screen. Each of the event's challenges, in its order, with its
// results best first (place, points and shown value), the record and the result that beats it, if any.
export function resultsScreenOf(d) {
  const e = d.event || {};
  const challenges = (Array.isArray(e.challenges) ? e.challenges : []).filter(isChallenge);
  const published = e.results_published_at != null;
  const rows = Array.isArray(d.results) ? d.results : [];
  const records = (Array.isArray(d.records) ? d.records : []).filter((r) => isChallenge(r.challenge)).map(recordOf);
  const recordFor = (c) => records.find((r) => r.challenge === c) || null;
  return {
    today: d.today ?? null,
    event: {
      slug: e.slug,
      name: e.name,
      status: e.status,
      event_date: e.event_date,
      challenges,
      published,
      published_at: e.results_published_at ?? null,
      published_by: e.results_published_by ?? null,
      episode: episodeOf(e.episode),
    },
    count: rows.filter((r) => challenges.includes(r.challenge)).length,
    challenges: challenges.map((c) => {
      const mine = rows.filter((r) => r.challenge === c).map((r) => ({
        id: r.id,
        challenge: c,
        name: r.name ?? null,
        value: int(r.value),
        entered_at: r.entered_at ?? null,
        entered_by: r.entered_by ?? null,
        changed_at: r.changed_at ?? null,
        changed_by: r.changed_by ?? null,
      }));
      const record = recordFor(c);
      const offer = recordOffer(c, mine, record, { published: published && e.status !== 'draft' });
      return {
        id: c,
        name: CHALLENGES[c].name,
        unit: CHALLENGES[c].unit,
        best: CHALLENGES[c].best,
        results: rankResults(c, mine),
        record,
        record_offer: offer ? offer.id : null,
      };
    }),
    claims: (Array.isArray(d.claims) ? d.claims : []).map((m) => ({
      id: m.id,
      received_at: m.created_at ?? null,
      status: m.status,
      name: m.name,
      result_id: m.result_id ?? null,
      challenge: isChallenge(m.challenge) ? m.challenge : null,
      value: m.value == null ? null : int(m.value),
      shown: isChallenge(m.challenge) && m.value != null ? formatValue(m.challenge, int(m.value)) : null,
    })),
    records,
    suggestions: (Array.isArray(d.suggestions) ? d.suggestions : []).filter((s) => typeof s === 'string'),
  };
}

// GET /api/results, from public_results(): every listed event with published results, newest first, each challenge's
// results best first with id, name (null when unclaimed), value and shown, and its winners' episode, { title, url }, when
// it has one (step 41); and the records. Only these keys leave:
// nothing unpublished, no claims, nothing about sign-ups.
export function publicResultsOf(d) {
  const events = (Array.isArray(d?.events) ? d.events : [])
    .filter((e) => e && typeof e.slug === 'string' && DATE.test(String(e.event_date ?? '')))
    .map((e) => {
      const challenges = (Array.isArray(e.challenges) ? e.challenges : []).filter(isChallenge);
      const rows = Array.isArray(e.results) ? e.results : [];
      const episode = episodeOf(e.episode);
      return {
        slug: e.slug,
        name: e.name,
        date: e.event_date,
        challenges: challenges.map((c) => ({
          challenge: c,
          results: rankResults(c, rows.filter((r) => r.challenge === c && Number.isInteger(r.value)).map((r) => ({
            id: r.id, name: typeof r.name === 'string' ? r.name : null, value: r.value,
          }))).map((r) => ({ id: r.id, name: r.name, value: r.value, shown: r.shown })),
        })).filter((c) => c.results.length > 0),
        ...(episode ? { episode } : {}),
      };
    })
    .filter((e) => e.challenges.length > 0)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug.localeCompare(b.slug)));
  const records = (Array.isArray(d?.records) ? d.records : [])
    .filter((r) => r && isChallenge(r.challenge) && typeof r.name === 'string' && Number.isInteger(r.value))
    .sort((a, b) => CHALLENGE_IDS.indexOf(a.challenge) - CHALLENGE_IDS.indexOf(b.challenge))
    .map((r) => ({ challenge: r.challenge, name: r.name, value: r.value, shown: formatValue(r.challenge, r.value), date: r.record_date ?? null }));
  return { events, records };
}
