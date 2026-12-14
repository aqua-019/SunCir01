// POST /api/register: save one sign-up.
//
// Request: Content-Type application/json, at most 32 KB. See lib/signup.js for every field and rule. From step 15 it
// also carries site_version (the site version the page was drawn from, 0 for the default document), answers (the
// sign-up's own) and people[i].answers: see lib/forms.js.
// Answers:
//   201 { ok, registration, event }       saved
//   200 { ok, registration, event }       this request_id was already saved: the same registration again
//                                         registration.email is 'sent', 'skipped' or 'failed': the pass email
//                                         registration.pay_token is there only when paying online is on (lib/paypal.js)
//                                         and the sign-up owes something: the page links to /pay#<pay_token>
//   200 { ok: true }                      the hidden website field was filled; nothing is saved
//   400 { error: { code, message, field } } a field failed validation, or the body is not valid JSON
//   404 event_not_found                   no such event, or it is a draft
//   409 event_not_open | event_full | request_conflict
//   409 form_changed                      the page's version stopped being live more than 24 hours ago: reload
//   409 preview_only                      sent from a preview of a version never published: nothing is saved
//   429 rate_limited (with Retry-After)   20 sign-ups per 10 minutes per connection
//   405, 413 too_large, 415 not_json, 500 unavailable
//
// The fee comes from the event row (lib/fees.js), never from the browser. The pass code is made here
// (lib/passcode.js). The database function public.register_signup_v2 saves everything in one transaction under a
// lock on the event row; see supabase/migrations/0002_signup.sql and 0011_forms.sql. Nothing personal is written to
// the logs: never an answer.
//
// The questions (step 15) are those of the site version the page says it was drawn from, read from the database
// (site_form_version), never from the body. The waiver saved with the sign-up is that version's words, with the
// event's name, as the page showed them.
//
// Email comes after the save and never undoes it. When paying online is on and SITE_URL is set, the pass email of a
// sign-up that owes something carries its pay link. The pass email goes out when the registration has none recorded
// as sent, which covers a first save and a replay whose email was skipped or failed. A privacy note gets the same
// team notice as the contact form. Both outcomes are recorded in email_log (lib/email.js).

import { db } from '../lib/db.js';
import { readJsonBody, json, errorResponse, codeOf } from '../lib/http.js';
import { validateSignup, isHoneypotFilled } from '../lib/signup.js';
import { priceSignup } from '../lib/fees.js';
import { newPassCode } from '../lib/passcode.js';
import { checkRateLimit, rateLimitedResponse } from '../lib/ratelimit.js';
import { sendPassEmail, sendTeamNotices } from '../lib/notify.js';
import { paypalConfig, payLink } from '../lib/paypal.js';
import { readSiteVersion, resolveFormVersion, waiverOf, formQuestions } from '../lib/forms.js';
import { readFormVersion, versionExists } from '../lib/form-store.js';

const TIMEOUT_MS = 8000;
const ATTEMPTS = 3; // for a pass code collision or an event row that changed between reading and locking
const REGISTER_BODY_BYTES = 32 * 1024;

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'method_not_allowed', 'Use POST.', null, { allow: 'POST' });
    }

    const body = await readJsonBody(request, REGISTER_BODY_BYTES);
    if (!body.ok) return errorResponse(body.status, body.code, body.message);

    // Only a bot fills the hidden field. Answer as if all is well and save nothing.
    if (isHoneypotFilled(body.value)) {
      console.warn('register: hidden field filled, request dropped');
      return json(200, { ok: true });
    }

    // The version the page was drawn from, and so the questions it asked (step 15).
    const asked = readSiteVersion(body.value.site_version);
    if (!asked.ok) return errorResponse(400, asked.error.code, asked.error.message, asked.error.field);
    let version;
    try {
      version = await resolveFormVersion(asked.value, { read: readFormVersion, exists: versionExists, kind: 'signup' });
    } catch (err) {
      console.error('register: version not read:', codeOf(err));
      return errorResponse(500, 'unavailable', 'Your sign-up could not be saved just now. Press Register again in a minute.');
    }
    if (!version.ok) {
      console.info('register: refused,', version.error.code);
      return errorResponse(version.status, version.error.code, version.error.message, version.error.field);
    }

    const checked = validateSignup(body.value, { form: { questions: formQuestions(version.doc, 'signup') } });
    if (!checked.ok) {
      const { code, message, field } = checked.error;
      return errorResponse(400, code, message, field);
    }

    const limit = await checkRateLimit(request, 'register');
    if (!limit.ok) return rateLimitedResponse(limit.retryAfter);

    let row;
    try {
      row = await save(checked.value, version);
    } catch (err) {
      console.error('register: could not save:', codeOf(err));
      return errorResponse(500, 'unavailable', 'Your sign-up could not be saved just now. Press Register again in a minute.');
    }
    if (row instanceof Response) return row;

    // Saved. The pay token and the email come second and never change whether the sign-up worked.
    const payToken = await payTokenFor(row);
    const email = await emailAfterSave(row.registration_id, payLink(payToken));
    return saved(row, email, payToken);
  },
};

// The sign-up's pay token, when paying online is on and it owes something; otherwise null. Never throws.
async function payTokenFor(r) {
  if (!paypalConfig().configured || r.payment_status !== 'unpaid' || !(r.total_cents > 0)) return null;
  try {
    const { data, error } = await db()
      .rpc('pay_tokens', { p_registration_ids: [r.registration_id] })
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) throw error;
    const t = data?.[r.registration_id];
    return typeof t === 'string' ? t : null;
  } catch (err) {
    console.error('register: pay token not read:', codeOf(err));
    return null;
  }
}

// Sends the pass email (and the team notice for a privacy note) for a saved registration.
// Answers 'sent', 'skipped' or 'failed'. Never throws.
async function emailAfterSave(registrationId, payUrl) {
  try {
    const { data, error } = await db()
      .rpc('pass_email_details', { p_registration_id: registrationId })
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) throw error;
    if (!data) throw Object.assign(new Error('registration not found'), { code: 'registration_not_found' });
    const [pass] = await Promise.all([
      sendPassEmail(data, { payUrl }),
      data.privacy_message ? sendTeamNotices(data.privacy_message) : null,
    ]);
    return pass.status;
  } catch (err) {
    console.error('register: pass email not attempted:', codeOf(err));
    return 'failed';
  }
}

async function loadEvent(slug) {
  const { data, error } = await db()
    .from('events')
    .select('slug, name, status, kind, fee_adult_cents, fee_youth_cents')
    .eq('slug', slug)
    .maybeSingle()
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data && data.status !== 'draft' ? data : null;
}

const notFound = () =>
  errorResponse(404, 'event_not_found', 'That event is not on the schedule. Reload the page to see the current dates.', 'event');

async function save(s, version) {
  let event = await loadEvent(s.eventSlug);
  if (!event) return notFound();
  // The waiver as the version worded it for this event, word for word; its row is shared by every sign-up that
  // accepted the same words.
  const waiver = waiverOf(version.doc, event.name);
  // Status, capacity and a repeated request_id are decided by register_signup_v2 under the row lock, so a retry
  // of a saved sign-up still gets its pass back after the event fills or closes.

  for (let attempt = 1; ; attempt++) {
    const price = priceSignup(event, s.people);
    const { data, error } = await db()
      .rpc('register_signup_v2', {
        p_request_id: s.requestId,
        p_event_slug: s.eventSlug,
        p_entrants: s.people.map((p) => ({ full_name: p.name, division: p.division, answers: p.answers || [] })),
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
        p_answers: s.answers || [],
        p_form_version: version.number,
        p_waiver: waiver,
      })
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

    if (!error) return data;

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

function saved(r, email, payToken) {
  return json(r.replayed ? 200 : 201, {
    ok: true,
    registration: {
      ...(payToken ? { pay_token: payToken } : {}),
      pass_code: r.pass_code,
      event: r.event_slug,
      people: r.people,
      adults: r.adults,
      youth: r.youth,
      total_cents: r.total_cents,
      payment_status: r.payment_status,
      replayed: r.replayed,
      email,
    },
    event: {
      slug: r.event_slug,
      capacity: r.capacity,
      going: r.going,
      spots_left: r.spots_left,
    },
  });
}
