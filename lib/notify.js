// The two emails the site sends on its own, built from database rows. Server only. Neither function throws.
//
//   sendPassEmail(details)   to the person who signed up, once its registration has a pass email recorded as sent
//   sendTeamNotices(notice)  one email to each TEAM_INBOX address that does not have this message yet
//
// details is what public.pass_email_details returns; notice is what public.message_for_notice returns.
// Idempotency keys: pass/<registration id> and msg/<message id>/<recipient>, so a replay never delivers twice.

import { sendEmail, emailConfig } from './email.js';
import { passEmail, teamNotice } from './email-templates.js';

// deps.payUrl: the sign-up's pay link (lib/pay/online.js payLink), or null. Shown under "What you owe" while unpaid.
// From step 24 the pass's QR code goes with it as an inline image (passEmail's attachments). deps.send: the sender
// (sendEmail unless a caller such as the portal's walk-up route passes its own).
export async function sendPassEmail(d, deps = {}) {
  if (d.pass_email_sent) return { status: 'sent', id: null, reason: 'already_sent' };
  const config = deps.config || emailConfig(deps.env || process.env);
  const t = passEmail(d, { canReply: Boolean(config.replyTo), payUrl: deps.payUrl ?? null });
  const send = deps.send || sendEmail;
  return send({
    kind: 'pass',
    to: d.contact_email,
    subject: t.subject,
    text: t.text,
    html: t.html,
    attachments: t.attachments,
    replyTo: config.replyTo,
    idempotencyKey: `pass/${d.registration_id}`,
    eventId: d.event?.id ?? null,
    registrationId: d.registration_id,
  }, { ...deps, config });
}

// sent when every team address has it, failed when any attempt failed, skipped otherwise.
export function summarize(results) {
  if (results.length && results.every((r) => r.status === 'sent')) return 'sent';
  if (results.some((r) => r.status === 'failed')) return 'failed';
  return 'skipped';
}

export async function sendTeamNotices(m, deps = {}) {
  const config = deps.config || emailConfig(deps.env || process.env);
  const t = teamNotice(m);
  const base = {
    kind: 'team_notice',
    subject: t.subject,
    text: t.text,
    html: t.html,
    replyTo: m.from_email, // the team answers by pressing Reply
    eventId: m.event?.id ?? null,
    messageId: m.id,
  };

  if (!config.teamInbox.length) {
    const r = await sendEmail({ ...base, to: '', skipReason: 'no_team_inbox', idempotencyKey: `msg/${m.id}` }, { ...deps, config });
    return { status: 'skipped', results: [r] };
  }

  const already = new Set((Array.isArray(m.notice_sent_to) ? m.notice_sent_to : []).map((a) => String(a).toLowerCase()));
  const results = await Promise.all(config.teamInbox.map((addr) => {
    const to = addr.toLowerCase();
    if (already.has(to)) return { status: 'sent', id: null, reason: 'already_sent' };
    return sendEmail({ ...base, to: addr, idempotencyKey: `msg/${m.id}/${to}` }, { ...deps, config });
  }));
  return { status: summarize(results), results };
}
