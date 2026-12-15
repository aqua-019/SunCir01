// Messages to entrants, the waiting pass emails and a pass sent again: the request readers, who a message goes to,
// what one attempt means for its recipient row, the batch loop and the answer shapes. Pure: the batch loop does its
// I/O through the functions it is given.
//
// The database holds the same audience rule (admin_email_audience in 0006_email_entrants.sql) and has the last word:
// email/send saves nothing if its count differs from the one the preview showed.

import { isPlainObject, cleanLine, cleanText, length, UUID, isRequestId } from '../fields.js';
import { isTestAddress } from '../email.js';
import { readSlug } from './entrants.js';
import { readMessageCursor } from './team.js';

// Step 26: an event's volunteers too, every offer or the confirmed ones (lib/admin/inbox.js volunteerRecipientsOf).
export const VOLUNTEER_AUDIENCES = Object.freeze(['volunteers', 'volunteers_confirmed']);
export const AUDIENCES = Object.freeze(['all', 'unpaid', 'selected', ...VOLUNTEER_AUDIENCES]);
export const EMAIL_KINDS = Object.freeze(['event_message', 'pass', 'team_notice', 'test', 'reply']);
export const SUBJECT_MAX = 120;
export const BODY_MAX = 5000;
export const SELECTED_MAX = 500;
export const EXPECTED_MAX = 100000;

// One batch: at most BATCH_SIZE emails, one every PACE_MS (four a second per tab, under Resend's ten a second per
// team), and no new one started after BUDGET_MS, so a call ends well inside the function's time limit.
export const BATCH_SIZE = 10;
export const PACE_MS = 250;
export const BUDGET_MS = 20000;
export const HISTORY_PAGE = 50;
export const DEFAULT_DAILY_LIMIT = 100; // Resend's Free plan

// Answers that mean "not now": the recipient stays queued, and the batch stops.
export const QUOTA_REASONS = Object.freeze(['daily_quota_exceeded', 'monthly_quota_exceeded']);
export const WAIT_REASONS = Object.freeze(['rate_limit_exceeded', 'concurrent_idempotent_requests']);

const fail = (code, message, field = null, status = 400) => ({ ok: false, error: { status, code, message, field } });
const isUuid = (v) => typeof v === 'string' && UUID.test(v);

// ---------------------------------------------------------------- reading requests

// The composer's body, the same for email/preview, email/test and email/send:
//   { event, audience, registration_ids, subject, body, include_pass }
// email/test adds request_id; email/send adds request_id and expected_count.
export function readMessage(body, { requestId = false, expectedCount = false } = {}) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  const slug = readSlug(body.event, 'event');
  if (!slug.ok) return slug;

  const audience = body.audience;
  if (!AUDIENCES.includes(audience)) return fail('invalid', 'Choose who gets it: everyone, the unpaid, or the sign-ups you picked.', 'audience');

  let ids = null;
  const raw = body.registration_ids;
  if (audience === 'selected') {
    if (!Array.isArray(raw) || raw.length < 1) return fail('invalid', 'Pick at least one sign-up: tick the box on each one.', 'registration_ids');
    if (raw.length > SELECTED_MAX) return fail('invalid', `Pick at most ${SELECTED_MAX} sign-ups, or choose Everyone.`, 'registration_ids');
    if (!raw.every(isUuid)) return fail('invalid', 'A sign-up you picked could not be found. Refresh the list.', 'registration_ids');
    ids = [...new Set(raw.map((id) => id.toLowerCase()))];
  } else if (raw != null && !(Array.isArray(raw) && raw.length === 0)) {
    return fail('invalid', 'Picked sign-ups go with Selected only.', 'registration_ids');
  }

  const subject = cleanLine(body.subject);
  if (!subject) return fail('invalid', 'Write a subject.', 'subject');
  if (length(subject) > SUBJECT_MAX) return fail('invalid', `Keep the subject to ${SUBJECT_MAX} characters.`, 'subject');

  if (typeof body.body !== 'string') return fail('invalid', 'Write the message.', 'body');
  const text = cleanText(body.body);
  if (text === null) return fail('invalid', 'The message holds a character that cannot be sent. Retype the part you pasted.', 'body');
  if (!text) return fail('invalid', 'Write the message.', 'body');
  if (length(text) > BODY_MAX) return fail('invalid', `Keep the message to ${BODY_MAX.toLocaleString('en-US')} characters.`, 'body');

  if (body.include_pass != null && typeof body.include_pass !== 'boolean') {
    return fail('invalid', 'Say whether to add the pass codes.', 'include_pass');
  }
  if (body.include_pass === true && VOLUNTEER_AUDIENCES.includes(audience)) return fail('invalid', 'Volunteers have no pass to add.', 'include_pass');

  const value = { slug: slug.value, audience, ids, subject, body: text, includePass: body.include_pass === true };
  if (requestId) {
    if (!isRequestId(body.request_id)) return fail('invalid', 'This request could not be read. Reload the page and try again.', 'request_id');
    value.requestId = body.request_id.toLowerCase();
  }
  if (expectedCount) {
    const n = body.expected_count;
    if (!Number.isInteger(n) || n < 0 || n > EXPECTED_MAX) return fail('invalid', 'Preview the message again before you send it.', 'expected_count');
    value.expectedCount = n;
  }
  return { ok: true, value };
}

// { id } for email/continue, email/stop and email/retry.
export function readEmailId(body) {
  if (!isPlainObject(body) || !isUuid(body.id)) return fail('invalid', 'This email could not be found. Reload the history.', 'id');
  return { ok: true, value: body.id.toLowerCase() };
}

// { event, after } for passes/send. Both optional: no event is every listed, upcoming event; after is the cursor the
// last batch of this run answered.
export function readPassesRun(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  let slug = null;
  if (body.event != null && body.event !== '') {
    const s = readSlug(body.event, 'event');
    if (!s.ok) return s;
    slug = s.value;
  }
  const after = readMessageCursor(body.after);
  if (!after.ok) return fail('invalid', 'Start sending again from the overview.', 'after');
  return { ok: true, value: { slug, afterAt: after.at, afterId: after.id } };
}

// { registration_id, request_id } for pass/resend.
export function readResend(body) {
  if (!isPlainObject(body) || !isUuid(body.registration_id)) {
    return fail('invalid', 'This sign-up could not be found. Reload the list.', 'registration_id');
  }
  if (!isRequestId(body.request_id)) return fail('invalid', 'This request could not be read. Reload the page and try again.', 'request_id');
  return { ok: true, value: { registrationId: body.registration_id.toLowerCase(), requestId: body.request_id.toLowerCase() } };
}

// ?kind=&event=&before= for GET emails.
export function readHistoryQuery(params) {
  const kind = params.get('kind') || null;
  if (kind !== null && !EMAIL_KINDS.includes(kind)) return fail('invalid', 'Choose a kind of email from the list.', 'kind');
  let slug = null;
  const ev = params.get('event');
  if (ev) {
    const s = readSlug(ev, 'event');
    if (!s.ok) return s;
    slug = s.value;
  }
  const before = readMessageCursor(params.get('before'));
  if (!before.ok) return fail('bad_cursor', 'This page of the history could not be found. Reload it.', 'before');
  return { ok: true, value: { kind, slug, beforeAt: before.at, beforeId: before.id } };
}

// EMAIL_DAILY_LIMIT: how many emails the Resend plan sends a day. Unset is 100 (the Free plan), 0 is no limit.
export function dailyLimit(env = {}) {
  const v = String(env.EMAIL_DAILY_LIMIT ?? '').trim();
  if (v === '') return DEFAULT_DAILY_LIMIT;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_DAILY_LIMIT;
}

// ---------------------------------------------------------------- who a message goes to

// The same rule as admin_email_audience: the event's sign-ups in the order they came in, kept by audience, then one
// email per address, compared without regard to case. An address on a reserved test domain is left out.
//   registrations: as eventDetailOf() gives them (id, contact_email, payment_status, ...)
// Answers { emails: [{ email, registrations }], testAddresses: [...the same], missing } where missing is how many
// picked ids are not sign-ups on this event.
export function recipientsOf(registrations, audience, ids = null) {
  const picked = audience === 'selected' ? new Set((ids || []).map((id) => String(id).toLowerCase())) : null;
  const found = new Set();
  const groups = new Map();
  for (const r of registrations || []) {
    const id = String(r.id).toLowerCase();
    if (audience === 'unpaid' && r.payment_status !== 'unpaid') continue;
    if (picked) {
      if (!picked.has(id)) continue;
      found.add(id);
    }
    const email = String(r.contact_email ?? '').trim();
    const key = email.toLowerCase();
    let g = groups.get(key);
    if (!g) {
      g = { email, test: isTestAddress(email), registrations: [] };
      groups.set(key, g);
    }
    g.registrations.push(r);
  }
  const all = [...groups.values()];
  return {
    emails: all.filter((g) => !g.test).map(({ email, registrations: rs }) => ({ email, registrations: rs })),
    testAddresses: all.filter((g) => g.test).map(({ email, registrations: rs }) => ({ email, registrations: rs })),
    missing: picked ? picked.size - found.size : 0,
  };
}

// A sign-up as the pass block of a message needs it.
export function signupForEmail(r) {
  return {
    pass_code: r.pass_code,
    total_cents: r.total_cents,
    payment_status: r.payment_status,
    people: (r.people || []).map((p) => ({ name: p.name, division: p.division })),
  };
}

// ---------------------------------------------------------------- one attempt

// What a result from sendEmail() means for the recipient row: { status, errorCode }, where status is sent, failed,
// skipped, or queued (not now: it stays in the queue).
//   * invalid_idempotent_request: Resend has already accepted an email with this key (its payload has changed since,
//     say a payment was marked): it was sent, and is recorded as sent with already_sent.
//   * a quota, a rate limit, or the same key in flight on another call: it stays queued.
export function outcomeOf(r) {
  const reason = r?.reason || null;
  if (r?.status === 'sent') return { status: 'sent', errorCode: null };
  if (r?.status === 'skipped') return { status: 'skipped', errorCode: reason };
  if (reason === 'invalid_idempotent_request') return { status: 'sent', errorCode: 'already_sent' };
  if (QUOTA_REASONS.includes(reason) || WAIT_REASONS.includes(reason)) return { status: 'queued', errorCode: reason };
  return { status: 'failed', errorCode: reason || 'error' };
}

// The same rule as email_failure_is_final: a failure that trying again can never fix.
export function isFinalFailure(errorCode, httpStatus) {
  return Number(httpStatus) === 422 || errorCode === 'invalid_recipient';
}

// When a quota lets sending go on: the next midnight UTC for the daily quota (Resend's day is the UTC calendar
// day), as an ISO time. null for the monthly quota, which depends on the plan.
export function resumeAt(reason, now) {
  if (reason !== 'daily_quota_exceeded') return null;
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
}

// ---------------------------------------------------------------- the batch loop

// Sends the items a take answered, one at a time.
//   deliver(item)            sends one and records it; answers { outcome, stopped }
//   release(item, reason)    gives a claimed item back to the queue: reason is the quota that stopped the batch, or
//                            null when the batch ran out of time before it
//   sleep(ms), now()
// Stops early at a quota (the rest stay queued), at a rate limit (the page waits a moment), when the message was
// stopped, and when the time budget is spent. Never throws for one email: deliver records its own failures.
export async function sendBatch(items, { deliver, release, sleep, now, paceMs = PACE_MS, budgetMs = BUDGET_MS }) {
  const start = now();
  const tally = { taken: items.length, sent: 0, failed: 0, not_sent: 0, waiting: 0, released: 0, stopped: false, quota: null, wait: false };
  let i = 0;
  while (i < items.length) {
    if (i > 0) {
      if (now() - start >= budgetMs) break;
      await sleep(paceMs);
    }
    const { outcome, stopped } = await deliver(items[i]);
    i += 1;
    if (outcome.status === 'sent') tally.sent += 1;
    else if (outcome.status === 'failed') tally.failed += 1;
    else if (outcome.status === 'skipped') tally.not_sent += 1;
    else tally.waiting += 1;
    if (stopped) {
      tally.stopped = true;
      break;
    }
    if (outcome.status === 'queued' && QUOTA_REASONS.includes(outcome.errorCode)) {
      tally.quota = outcome.errorCode;
      break;
    }
    if (outcome.status === 'queued') {
      tally.wait = true;
      break;
    }
  }
  // A stop has already marked the rest not sent; otherwise they go back to the queue for the next call.
  if (!tally.stopped) {
    for (const item of items.slice(i)) {
      await release(item, tally.quota);
      tally.released += 1;
    }
  }
  return tally;
}

// ---------------------------------------------------------------- answer shapes

const int = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function countsOf(c) {
  const x = c || {};
  return {
    total: int(x.total),
    sent: int(x.sent),
    failed: int(x.failed),
    not_sent: int(x.not_sent),
    queued: int(x.queued),
    retryable: int(x.retryable),
    quota: QUOTA_REASONS.includes(x.quota) ? x.quota : null,
  };
}

// One email in the history, from admin_email_row().
export function emailRowOf(row) {
  const counts = countsOf(row.counts);
  return {
    id: row.id,
    created_at: row.created_at ?? null,
    kind: row.kind,
    event: row.event ? { slug: row.event.slug, name: row.event.name, event_date: row.event.event_date } : null,
    subject: row.subject ?? '',
    sent_by: row.sent_by ?? null,
    audience: row.audience ?? null,
    include_pass: row.include_pass === true,
    pass_code: row.pass_code ?? null,
    stopped_at: row.stopped_at ?? null,
    stopped_by: row.stopped_by ?? null,
    erased: row.erased === true,
    counts,
    unfinished: row.kind === 'event_message' && counts.queued > 0,
  };
}

// One email with its body and recipients, from admin_email_detail().
export function emailDetailOf(d) {
  return {
    ...emailRowOf(d),
    body: d.body ?? '',
    recipients: (Array.isArray(d.recipients) ? d.recipients : []).map((x) => ({
      id: x.id,
      email: x.email ?? '',
      status: x.status,
      reason: x.reason ?? null,
      http_status: x.http_status == null ? null : int(x.http_status),
      at: x.at ?? null,
      attempts: int(x.attempts),
      erased: x.erased === true,
      final: x.final === true,
      pass_codes: Array.isArray(x.pass_codes) ? x.pass_codes : [],
    })),
  };
}

// How a sign-up's latest pass email went, from admin_event_pass_emails(). null when none was ever tried.
export function passEmailOf(p) {
  if (!p || (!p.status && !p.last_sent_at)) return null;
  return {
    status: p.status,
    reason: p.reason ?? null,
    at: p.at ?? null,
    last_sent_at: p.last_sent_at ?? null,
    sent_to_current: p.sent_to_current === true,
  };
}

// The cursor for the next page of the history, or the next batch of a pass run: "<created_at>~<id>".
export function cursorOf(row) {
  return row && row.created_at && row.id ? `${row.created_at}~${row.id}` : null;
}
