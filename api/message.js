// POST /api/message: the contact form, a booking request, a volunteer offer or a claim on a result.
//
// Request: Content-Type application/json, at most 32 KB.
//   { request_id, kind: 'contact' | 'booking' | 'volunteer', name, email, phone, message, event, details, site_version,
//     answers, website }
//   { request_id, kind: 'claim', name, details: { result_id }, website }   (never site_version or answers)
//   See lib/messages.js for every field and rule.
// Answers:
//   201 { ok: true, message: { kind, replayed: false } }   saved
//   200 { ok: true, message: { kind, replayed: true } }    this request_id was already saved: nothing saved twice
//   200 { ok: true }                                        the hidden website field was filled; nothing is saved
//   400 { error: { code, message, field } }                 a field failed validation, or the body is not valid JSON
//   404 event_not_found                                     a volunteer named an event that is not listed
//   404 result_not_found                                    a claim on a result that is not on the public board
//   409 claimed                                             a claim on a result that already has a name
//   409 name_taken                                          a claim by a name that has a result in that challenge
//   409 request_conflict                                    this request_id was used for another kind of message
//   409 form_changed                                        the page's version stopped being live over 24 hours ago
//   409 preview_only                                        sent from a preview of a version never published
//   429 rate_limited (with Retry-After)                     6 messages per 10 minutes per connection
//   405, 413 too_large, 415 not_json, 500 unavailable
//
// The message is saved first, by public.submit_message (supabase/migrations/0003_email_forms.sql, replaced in 0008).
// Then each TEAM_INBOX address gets one notice with reply_to set to the sender (a claim has none). A notice that
// fails, times out or is switched off never fails the request: the outcome is recorded in email_log. Nothing personal
// is written to the logs: never an answer.
//
// From step 15 the answers are checked against the questions of the site version the page was drawn from
// (site_form_version, migration 0011), never against the body, and saved with the message by submit_message_v2.

import { db } from '../lib/db.js';
import { readJsonBody, json, errorResponse, codeOf } from '../lib/http.js';
import { isHoneypotFilled } from '../lib/fields.js';
import { validateMessage } from '../lib/messages.js';
import { checkRateLimit, rateLimitedResponse } from '../lib/ratelimit.js';
import { sendTeamNotices } from '../lib/notify.js';
import { readSiteVersion, resolveFormVersion, formQuestions } from '../lib/forms.js';
import { readFormVersion, versionExists } from '../lib/form-store.js';

const TIMEOUT_MS = 8000;
const MESSAGE_BODY_BYTES = 32 * 1024;
// The form each kind's questions come from. A claim takes none.
const FORM_OF = { contact: 'contact', booking: 'booking', volunteer: 'volunteer' };

function todayInNewYork() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'method_not_allowed', 'Use POST.', null, { allow: 'POST' });
    }

    const body = await readJsonBody(request, MESSAGE_BODY_BYTES);
    if (!body.ok) return errorResponse(body.status, body.code, body.message);

    // Only a bot fills the hidden field. Answer as if all is well and save nothing.
    if (isHoneypotFilled(body.value)) {
      console.warn('message: hidden field filled, request dropped');
      return json(200, { ok: true });
    }

    // The version the page was drawn from, and so the questions it asked (step 15). A claim has none: it may send
    // neither, which validateMessage checks.
    const form = body.value && FORM_OF[body.value.kind];
    let version = null;
    if (form) {
      const asked = readSiteVersion(body.value.site_version);
      if (!asked.ok) return errorResponse(400, asked.error.code, asked.error.message, asked.error.field);
      try {
        version = await resolveFormVersion(asked.value, { read: readFormVersion, exists: versionExists, kind: form });
      } catch (err) {
        console.error('message: version not read:', codeOf(err));
        return errorResponse(500, 'unavailable', 'Your message could not be sent just now. Press Send again in a minute.');
      }
      if (!version.ok) {
        console.info('message: refused,', version.error.code);
        return errorResponse(version.status, version.error.code, version.error.message, version.error.field);
      }
    }

    const checked = validateMessage(body.value, {
      today: todayInNewYork(),
      form: version ? { questions: formQuestions(version.doc, form) } : null,
    });
    if (!checked.ok) {
      const { code, message, field } = checked.error;
      return errorResponse(400, code, message, field);
    }

    const limit = await checkRateLimit(request, 'message');
    if (!limit.ok) return rateLimitedResponse(limit.retryAfter);

    let saved;
    try {
      saved = await save(checked.value, version);
    } catch (err) {
      console.error('message: could not save:', codeOf(err));
      return errorResponse(500, 'unavailable', 'Your message could not be sent just now. Press Send again in a minute.');
    }
    if (saved instanceof Response) return saved;

    // Saved. The team notice comes second and never changes the answer.
    if (saved.notice) {
      const out = await sendTeamNotices(saved.notice).catch(() => ({ status: 'failed' }));
      console.info(`message: ${saved.kind} ${saved.replayed ? 'replayed' : 'saved'}, team notice ${out.status}`);
    } else {
      console.error('message: saved, but the notice could not be built');
    }

    return json(saved.replayed ? 200 : 201, { ok: true, message: { kind: saved.kind, replayed: saved.replayed } });
  },
};

async function save(m, version) {
  const { data, error } = await db()
    .rpc('submit_message_v2', {
      p_request_id: m.requestId,
      p_kind: m.kind,
      p_event_slug: m.eventSlug,
      p_from_name: m.name,
      p_from_email: m.email,
      p_from_phone: m.phone,
      p_body: m.body,
      p_details: m.details,
      p_answers: m.answers || [],
      p_form_version: version ? version.number : null,
    })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (!error) return { kind: data.kind, replayed: data.replayed === true, notice: data.notice };

  const code = error.code === 'P0001' ? error.message : null;
  if (code === 'event_not_found') {
    return errorResponse(404, 'event_not_found', 'That event is not on the schedule. Reload the page to see the current dates.', 'event');
  }
  if (code === 'result_not_found') {
    return errorResponse(404, 'result_not_found', 'This result is no longer on the board. Reload the page.', 'details.result_id');
  }
  if (code === 'claimed') {
    return errorResponse(409, 'claimed', 'This result already has a name. If it is yours, use Message the team.', 'details.result_id');
  }
  if (code === 'name_taken') {
    return errorResponse(409, 'name_taken', 'That name already has a result in this challenge.', 'name');
  }
  if (code === 'request_conflict') {
    return errorResponse(409, 'request_conflict', 'This form was already used for another message. Reload the page and try again.', 'request_id');
  }
  if (code === 'invalid_message') {
    return errorResponse(400, 'invalid_message', 'This form could not be read. Reload the page and try again.');
  }
  throw error;
}
