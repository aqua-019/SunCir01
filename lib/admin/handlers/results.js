// Results, records and claims (step 8): GET results, POST results/save, results/remove, results/publish, record/set,
// claims/assign and claims/dismiss; and the winners' episode (step 41): POST results/episode.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx (step 18 moved them here from
// routes.js). Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse, PUBLIC_DATA_TAGS } from '../../http.js';
import { readSlug } from '../entrants.js';
import {
  readResultSave, readResultId, readPublish, readEpisode, readRecordSet, readClaimId, resultsScreenOf, recordsOf,
} from '../../results.js';
import { NO_EVENT, refused, step8Answer, missingFunction, clearPublicData } from './shared.js';

const EPISODES_NOT_READY = "The winners' episode isn't ready yet. Nothing was saved.";

// GET results?event=dec19 (owner, staff): the Results screen. Any status; drafts too, though nothing can be entered
// before the event's date.
export async function resultsScreen(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('event'), 'event');
  if (!slug.ok) return refused(slug);
  let d;
  try {
    d = await ctx.deps.store.results(slug.value);
  } catch (err) {
    return step8Answer(ctx, err, 'results');
  }
  if (!d) return errorResponse(404, 'not_found', NO_EVENT);
  return json(200, resultsScreenOf(d));
}

// What every results change answers: the Results screen as saved.
const screenOf = (d) => (d && typeof d === 'object' ? resultsScreenOf(d) : null);
// GET /api/results changes when a result on an event with published results changes, when results are published or
// taken down, when their winners' episode does, when a record is set and when a claim is assigned: its CDN copy is then deleted at once (step 19).
const onSite = (screen) => screen?.event?.published === true;
const clearResults = (ctx) => clearPublicData(ctx, PUBLIC_DATA_TAGS.results);

// POST results/save (owner, staff): { event, challenge, id, name, value, request_id }. No id adds one, idempotent on
// request_id; an id changes that result.
export async function saveResult(ctx) {
  const r = readResultSave(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.saveResult(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'result');
  }
  const results = screenOf(d?.results);
  if (d?.changed === true && onSite(results)) await clearResults(ctx);
  return json(200, {
    ok: true, changed: d?.changed === true, replayed: d?.replayed === true, result_id: d?.result_id ?? r.value.id,
    results,
  });
}

// POST results/remove (owner, staff): { id }. Its open claims are closed; a record made from it stays.
export async function removeResult(ctx) {
  const r = readResultId(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.removeResult(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'result removal');
  }
  const results = screenOf(d?.results);
  if (onSite(results)) await clearResults(ctx);
  return json(200, { ok: true, removed: d?.removed ?? r.value, claims_closed: Number(d?.claims_closed) || 0, results });
}

// POST results/publish: { event, published }. Anyone on the team publishes; only an owner takes results down.
export async function publishResults(ctx) {
  const r = readPublish(ctx.body);
  if (!r.ok) return refused(r);
  if (!r.value.published && ctx.staff.role !== 'owner') {
    return errorResponse(403, 'forbidden', 'Only an owner can take results off the site.');
  }
  let d;
  try {
    d = await ctx.deps.store.publishResults(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'publish');
  }
  if (d?.changed === true) await clearResults(ctx);
  return json(200, { ok: true, changed: d?.changed === true, results: screenOf(d?.results) });
}

// POST results/episode (owner, staff; step 41): { event, episode: { title, url } }, or episode: null to clear it. Before
// 0019_episodes.sql is applied: 503 episodes_not_ready.
export async function setEpisode(ctx) {
  const r = readEpisode(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.setEpisode(ctx.staff.id, r.value);
  } catch (err) {
    if (missingFunction(err)) return errorResponse(503, 'episodes_not_ready', EPISODES_NOT_READY);
    return step8Answer(ctx, err, 'episode');
  }
  const results = screenOf(d?.results);
  if (d?.changed === true && onSite(results)) await clearResults(ctx);
  return json(200, { ok: true, changed: d?.changed === true, results });
}

// POST record/set: { result_id } (anyone on the team: a named result on a published event that beats the record),
// or { challenge, name, value, date } by hand (owners). A record never changes by itself.
export async function setRecord(ctx) {
  const r = readRecordSet(ctx.body);
  if (!r.ok) return refused(r);
  if (r.value.byHand && ctx.staff.role !== 'owner') {
    return errorResponse(403, 'forbidden', 'Only an owner can set a record by hand.');
  }
  let d;
  try {
    d = await ctx.deps.store.setRecord(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'record');
  }
  if (d?.changed === true) await clearResults(ctx);
  return json(200, { ok: true, changed: d?.changed === true, records: recordsOf(d?.records) });
}

// POST claims/assign (owner, staff): { id } of a claim. The result gets the claimed name; this claim and the other
// open claims on that result are marked done.
export async function assignClaim(ctx) {
  const r = readClaimId(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.assignClaim(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'claim');
  }
  if (d?.changed === true) await clearResults(ctx);
  return json(200, {
    ok: true, changed: d?.changed === true, event: d?.event ?? null, result_id: d?.result_id ?? null,
    other_claims_closed: Number(d?.other_claims_closed) || 0, results: screenOf(d?.results),
  });
}

// POST claims/dismiss (owner, staff): { id } of a claim. Marked done; nothing else changes.
export async function dismissClaim(ctx) {
  const r = readClaimId(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.dismissClaim(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'claim');
  }
  return json(200, { ok: true, changed: d?.changed === true, event: d?.event ?? null });
}
