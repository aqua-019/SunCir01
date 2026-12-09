// POST /api/register: save one sign-up.
//
// Request: Content-Type application/json, at most 10 KB. See lib/signup.js for every field and rule.
// Answers:
//   201 { ok, registration, event }       saved
//   200 { ok, registration, event }       this request_id was already saved: the same registration again
//   200 { ok: true }                      the hidden website field was filled; nothing is saved
//   400 { error: { code, message, field } } a field failed validation, or the body is not valid JSON
//   404 event_not_found                   no such event, or it is a draft
//   409 event_not_open | event_full | request_conflict
//   405, 413 too_large, 415 not_json, 500 unavailable
//
// The fee comes from the event row (lib/fees.js), never from the browser. The pass code is made here
// (lib/passcode.js). The database function public.register_signup saves everything in one transaction under a
// lock on the event row; see supabase/migrations/0002_signup.sql. Nothing personal is written to the logs.

import { db } from '../lib/db.js';
import { readJsonBody, json, errorResponse } from '../lib/http.js';
import { validateSignup, isHoneypotFilled } from '../lib/signup.js';
import { priceSignup } from '../lib/fees.js';
import { newPassCode } from '../lib/passcode.js';

const TIMEOUT_MS = 8000;
const ATTEMPTS = 3; // for a pass code collision or an event row that changed between reading and locking

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'method_not_allowed', 'Use POST.', null, { allow: 'POST' });
    }

    const body = await readJsonBody(request);
    if (!body.ok) return errorResponse(body.status, body.code, body.message);

    // Only a bot fills the hidden field. Answer as if all is well and save nothing.
    if (isHoneypotFilled(body.value)) {
      console.warn('register: hidden field filled, request dropped');
      return json(200, { ok: true });
    }

    const checked = validateSignup(body.value);
    if (!checked.ok) {
      const { code, message, field } = checked.error;
      return errorResponse(400, code, message, field);
    }

    try {
      return await save(checked.value);
    } catch (err) {
      console.error('register: could not save:', err?.code || '', err?.message || err);
      return errorResponse(500, 'unavailable', 'Your sign-up could not be saved just now. Press Register again in a minute.');
    }
  },
};

async function loadEvent(slug) {
  const { data, error } = await db()
    .from('events')
    .select('slug, status, kind, fee_adult_cents, fee_youth_cents')
    .eq('slug', slug)
    .maybeSingle()
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data && data.status !== 'draft' ? data : null;
}

const notFound = () =>
  errorResponse(404, 'event_not_found', 'That event is not on the schedule. Reload the page to see the current dates.', 'event');

async function save(s) {
  let event = await loadEvent(s.eventSlug);
  if (!event) return notFound();
  // Status, capacity and a repeated request_id are decided by register_signup under the row lock, so a retry
  // of a saved sign-up still gets its pass back after the event fills or closes.

  for (let attempt = 1; ; attempt++) {
    const price = priceSignup(event, s.people);
    const { data, error } = await db()
      .rpc('register_signup', {
        p_request_id: s.requestId,
        p_event_slug: s.eventSlug,
        p_entrants: s.people.map((p) => ({ full_name: p.name, division: p.division })),
        p_contact_email: s.email,
        p_contact_phone: s.phone,
        p_news_opt_in: s.newsOptIn,
        p_waiver_signed_name: s.waiverName,
        p_guardian_confirmed: s.guardianConfirmed,
        p_photo_permission: s.photoPermission,
        p_privacy_note: s.privacyNote,
        p_pass_code: newPassCode(),
        p_total_cents: price.total_cents,
        p_payment_status: price.payment_status,
      })
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

    if (!error) return saved(data);

    const code = error.code === 'P0001' ? error.message : null;
    if (code === 'pass_code_taken' && attempt < ATTEMPTS) continue;
    if (code === 'price_changed' && attempt < ATTEMPTS) {
      event = await loadEvent(s.eventSlug);
      if (!event) return notFound();
      continue;
    }
    if (code === 'event_not_found') return notFound();
    if (code === 'event_not_open') {
      const past = error.details === 'past';
      return errorResponse(409, 'event_not_open', past ? 'This event has already taken place.' : 'Sign-up for this event is not open right now.');
    }
    if (code === 'event_full') {
      const left = Number.parseInt(error.details, 10) || 0;
      if (left === 0) return errorResponse(409, 'event_full', 'This event is full.');
      const n = s.people.length;
      return errorResponse(409, 'event_full',
        `Only ${left} ${left === 1 ? 'spot is' : 'spots are'} left, and this sign-up has ${n} people. Remove ${n - left === 1 ? 'one person' : n - left + ' people'} to fit.`,
        'people');
    }
    if (code === 'request_conflict') {
      return errorResponse(409, 'request_conflict', 'This sign-up was already used for another event. Reload the page and try again.', 'request_id');
    }
    throw error;
  }
}

function saved(r) {
  return json(r.replayed ? 200 : 201, {
    ok: true,
    registration: {
      pass_code: r.pass_code,
      event: r.event_slug,
      people: r.people,
      adults: r.adults,
      youth: r.youth,
      total_cents: r.total_cents,
      payment_status: r.payment_status,
      replayed: r.replayed,
    },
    event: {
      slug: r.event_slug,
      capacity: r.capacity,
      going: r.going,
      spots_left: r.spots_left,
    },
  });
}
