// GET /api/results
// 200 { events, records }   cached by Vercel's CDN (step 19): see below
//     events: every listed event with published results, newest first:
//             { slug, name, date, challenges: [{ challenge, results: [{ id, name, value, shown }] }] }, the
//             challenges in the event's order and each one's results best first. name is null for an unclaimed
//             result ("Unknown Athlete" on the page). An event with a winners' episode (step 41) also has
//             episode: { title, url }.
//     records: [{ challenge, name, value, shown, date }], one per challenge that has one.
// 500 { error: { code: 'unavailable', message, field: null } } when the database cannot be read (never stored).
// Caching (lib/http.js, publicData): Cache-Control: public, max-age=0, must-revalidate for browsers;
// Vercel-CDN-Cache-Control: public, max-age=60, stale-while-revalidate=300, stale-if-error=86400; Vercel-Cache-Tag: results.
// The portal deletes the tag at once after a change visitors would see here. Any query string: no-store.
// Nothing unpublished, no claims, nothing about sign-ups: public.public_results() answers only these columns, and
// lib/results.js keeps only these keys. See supabase/migrations/0008_events_results.sql and 0019_episodes.sql.

import { publicResultsOf } from '../lib/results.js';
import { publicData, errorResponse, codeOf, PUBLIC_DATA_TAGS } from '../lib/http.js';

const TIMEOUT_MS = 5000;

// The database call, swappable for the tests.
export async function readPublicResults() {
  const { db } = await import('../lib/db.js');
  const { data, error } = await db().rpc('public_results').abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data;
}

export async function handleResults(request, read = readPublicResults) {
  if (request.method !== 'GET') {
    return errorResponse(405, 'method_not_allowed', 'Use GET.', null, { allow: 'GET' });
  }
  try {
    return publicData(request, PUBLIC_DATA_TAGS.results, publicResultsOf(await read()));
  } catch (err) {
    console.error('results: could not read results:', codeOf(err));
    return errorResponse(500, 'unavailable', 'Results cannot be loaded right now.');
  }
}

export default {
  fetch: (request) => handleResults(request),
};
