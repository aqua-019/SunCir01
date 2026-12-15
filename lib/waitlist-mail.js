// The waitlist's emails (step 25). Server only. No function throws, and nothing personal is logged.
//
//   sendWaitlistJoined(d)          to the person who joined: "You're on the waitlist for <event>"
//   sendWaitlistNotices(d)         one notice to each TEAM_INBOX address that does not have it yet
//   sendWaitlistOffer(o, deps)     a spot opened: the link to sign up for that event
//
// d is what public.waitlist_join returns. Each attempt is recorded through public.waitlist_email_record, with the entry
// it was about, so the address and the body are blanked when the entry goes (0015_signups.sql). A reserved test
// address is never emailed (lib/email.js skips it). Idempotency keys: waitlist/<id>, wl/<id>/<team address> and
// waitlist-offer/<id>/<offer number>, so a replay never delivers twice. deps.send stands in for lib/email.js sendEmail
// in tests, and deps.record for the recorder.

import { db } from './db.js';
import { sendEmail, emailConfig, TIMEOUT_MS } from './email.js';
import { waitlistJoined, waitlistNotice, waitlistOffer } from './email-templates.js';
import { summarize } from './notify.js';

// The recorder for one entry's emails: waitlist_email_record instead of record_email_attempt.
export function waitlistRecorder(waitlistId, sentBy = null) {
  return async (entry) => {
    const { error } = await db()
      .rpc('waitlist_email_record', {
        p_waitlist_id: waitlistId,
        p_sent_by: sentBy,
        p_kind: entry.kind,
        p_subject: entry.subject,
        p_body: entry.text,
        p_email: entry.to,
        p_status: entry.status,
        p_provider_id: entry.id ?? null,
        p_error_code: entry.reason ?? null,
        p_idempotency_key: entry.idempotencyKey ?? null,
        p_http_status: entry.httpStatus ?? null,
      })
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) throw error;
  };
}

export async function sendWaitlistJoined(d, deps = {}) {
  if (d.email_tried) return { status: 'sent', id: null, reason: 'already_tried' };
  const config = deps.config || emailConfig(deps.env || process.env);
  const t = waitlistJoined(d, { canReply: Boolean(config.replyTo) });
  return (deps.send || sendEmail)({
    kind: 'waitlist',
    to: d.email,
    subject: t.subject,
    text: t.text,
    html: t.html,
    replyTo: config.replyTo,
    idempotencyKey: `waitlist/${d.id}`,
    eventId: d.event?.id ?? null,
  }, { ...deps, config, record: deps.record || waitlistRecorder(d.id) });
}

export async function sendWaitlistNotices(d, deps = {}) {
  const config = deps.config || emailConfig(deps.env || process.env);
  const t = waitlistNotice(d);
  const record = deps.record || waitlistRecorder(d.id);
  const base = { kind: 'team_notice', subject: t.subject, text: t.text, html: t.html, replyTo: d.email, eventId: d.event?.id ?? null };

  if (!config.teamInbox.length) {
    if (Array.isArray(d.notice_sent_to) && d.notice_sent_to.length) return { status: 'skipped', results: [] };
    const r = await (deps.send || sendEmail)({ ...base, to: '', skipReason: 'no_team_inbox', idempotencyKey: `wl/${d.id}` }, { ...deps, config, record });
    return { status: 'skipped', results: [r] };
  }
  const already = new Set((Array.isArray(d.notice_sent_to) ? d.notice_sent_to : []).map((a) => String(a).toLowerCase()));
  const results = await Promise.all(config.teamInbox.map((addr) => {
    const to = addr.toLowerCase();
    if (already.has(to)) return { status: 'sent', id: null, reason: 'already_sent' };
    return (deps.send || sendEmail)({ ...base, to: addr, idempotencyKey: `wl/${d.id}/${to}` }, { ...deps, config, record });
  }));
  return { status: summarize(results), results };
}

// o: { id, name, email, offers, event, url, sentBy }
export async function sendWaitlistOffer(o, deps = {}) {
  const config = deps.config || emailConfig(deps.env || process.env);
  const t = waitlistOffer({ name: o.name, event: o.event, url: o.url }, { canReply: Boolean(config.replyTo) });
  return (deps.send || sendEmail)({
    kind: 'waitlist_offer',
    to: o.email,
    subject: t.subject,
    text: t.text,
    html: t.html,
    replyTo: config.replyTo,
    idempotencyKey: `waitlist-offer/${o.id}/${o.offers}`,
    eventId: o.event?.id ?? null,
  }, { ...deps, config, record: deps.record || waitlistRecorder(o.id, o.sentBy ?? null) });
}
