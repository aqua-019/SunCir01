// Emailing entrants (step 6): GET emails, GET email, POST email/preview, email/test, email/send, email/continue,
// email/stop and email/retry, POST passes/send and POST pass/resend.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx (step 18 moved them here from
// routes.js). Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse, codeOf } from '../../http.js';
import { emailHealth, emailConfig, sendEmail as realSendEmail } from '../../email.js';
import { siteUrl } from '../../paypal.js';
import { payingOnline, payLink } from '../../pay/online.js';
import { eventMessage, passEmail, volunteerWhyLine } from '../../email-templates.js';
import { dbCode, dbDetail } from '../store.js';
import { eventDetailOf } from '../entrants.js';
import {
  readMessage, readEmailId, readPassesRun, readResend, readHistoryQuery, dailyLimit, recipientsOf, signupForEmail,
  outcomeOf, resumeAt, sendBatch, countsOf, emailRowOf, emailDetailOf, cursorOf, BATCH_SIZE, HISTORY_PAGE, VOLUNTEER_AUDIENCES,
} from '../mail.js';
import { NO_EVENT, NO_EMAIL, dbAnswer, quietly, isUuid, passCounts, refused, passWaitingOf } from './shared.js';
import { volunteerAudience } from './messages.js';

// ---------------------------------------------------------------- email (step 6)

export const EMAIL_OFF =
  'Email is off on this deployment: nothing was sent and nothing was saved. To turn it on, add RESEND_API_KEY and ' +
  'EMAIL_FROM to the Vercel project and redeploy (see README).';

// 409 email_off while email is not set up. Everything that would send answers this before it saves anything.
function emailOff(ctx) {
  return emailConfig(ctx.deps.env).configured ? null : errorResponse(409, 'email_off', EMAIL_OFF);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function selectionChanged(n) {
  const missing = Math.max(1, Number(n) || 1);
  return json(409, {
    error: {
      code: 'selection_changed',
      message: `${missing === 1 ? 'One sign-up' : `${missing} sign-ups`} you picked ${missing === 1 ? 'is' : 'are'} no longer on this event. Refresh the list and check your picks.`,
      field: 'registration_ids',
    },
    missing,
  });
}

// Sends one claimed email through deps.sendEmail and records how it went (admin_email_result). Never throws.
//   build(item)  { subject, text, html, keep }: keep puts subject and text on the email_log row (a pass)
//   hold         false for a single email nobody will continue (a test, a pass again): "not now" is a failure
export function deliverer(ctx, claim, kind, build, { hold = true } = {}) {
  const { store, log } = ctx.deps;
  const config = emailConfig(ctx.deps.env);
  const send = ctx.deps.sendEmail || realSendEmail;
  return async (item) => {
    let t = null;
    let entry = null;
    let result;
    try {
      t = build(item);
      result = await send({
        kind, to: item.email, subject: t.subject, text: t.text, html: t.html, attachments: t.attachments,
        replyTo: config.replyTo, idempotencyKey: item.idempotency_key,
      }, { config, log, sleep: ctx.deps.sleep || wait, record: async (e) => { entry = e; } });
    } catch (err) {
      log.error(`admin: ${kind} could not be sent:`, codeOf(err));
      result = { status: 'failed', id: null, reason: 'error' };
    }
    const e = { ...(entry || {}), ...result, httpStatus: entry?.httpStatus ?? result?.httpStatus ?? null };
    let outcome = outcomeOf(e);
    if (!hold && outcome.status === 'queued') outcome = { status: 'failed', errorCode: outcome.errorCode };
    let stopped = false;
    try {
      const r = await store.emailResult({
        recipientId: item.recipient_id, claim, status: outcome.status, providerId: e.id ?? null,
        errorCode: outcome.errorCode, httpStatus: e.httpStatus, subject: t?.keep ? t.subject : null, body: t?.keep ? t.text : null,
      });
      stopped = r?.stopped === true;
    } catch (err) {
      // The claim runs out in five minutes and the next batch sends it again with the same idempotency key, so
      // Resend delivers it once.
      log.error(`admin: ${kind} ${outcome.status}, but the result could not be recorded:`, codeOf(err));
    }
    return { outcome, stopped };
  };
}

// Gives claimed emails a batch did not get to back to the queue.
function releaser(ctx, claim) {
  return async (item, reason) => {
    try {
      await ctx.deps.store.emailResult({ recipientId: item.recipient_id, claim, status: 'queued', errorCode: reason, httpStatus: reason ? 429 : null });
    } catch (err) {
      ctx.deps.log.error('admin: an email could not be given back to the queue:', codeOf(err));
    }
  };
}

function runBatch(ctx, items, claim, kind, build) {
  return sendBatch(items, {
    deliver: deliverer(ctx, claim, kind, build),
    release: releaser(ctx, claim),
    sleep: ctx.deps.sleep || wait,
    now: ctx.deps.now,
  });
}

// What a batch did, for the page: counts, and when to go on after a quota or a rate limit.
function batchOf(tally, now) {
  return {
    taken: tally.taken,
    sent: tally.sent,
    failed: tally.failed,
    not_sent: tally.not_sent,
    waiting: tally.waiting + tally.released,
    stopped: tally.stopped,
    quota: tally.quota,
    resume_at: tally.quota ? resumeAt(tally.quota, now) : null,
    wait_ms: tally.wait ? 1500 : 0,
  };
}

// The event, and who a message to its entrants goes to, as the preview and the test see it. { answer } on a refusal.
async function audienceFor(ctx, m, what) {
  if (VOLUNTEER_AUDIENCES.includes(m.audience)) return volunteerAudience(ctx, m, what); // step 26
  let data;
  try {
    data = await ctx.deps.store.eventDetail(m.slug);
  } catch (err) {
    return { answer: dbAnswer(ctx, err, what) };
  }
  if (!data) return { answer: errorResponse(404, 'not_found', NO_EVENT) };
  const detail = eventDetailOf(data);
  const who = recipientsOf(detail.registrations, m.audience, m.ids);
  if (who.missing > 0) return { answer: selectionChanged(who.missing) };
  return { detail, who };
}

// The pay links of these sign-ups, as a Map of registration id to link: only when paying online is on and SITE_URL
// is set, and only for sign-ups that owe something on an event still to come (pay_tokens). If the tokens cannot be
// read the emails go without links. Never logged.
async function payLinks(ctx, ids) {
  const out = new Map();
  const env = ctx.deps.env;
  const list = [...new Set((ids || []).filter(isUuid))];
  if (!list.length || !payingOnline(env) || !siteUrl(env)) return out;
  let tokens = null;
  await quietly(ctx, 'pay links', async () => { tokens = await ctx.deps.store.payTokens?.(list); });
  for (const [id, token] of Object.entries(tokens && typeof tokens === 'object' ? tokens : {})) {
    const link = payLink(token, env);
    if (link) out.set(id, link);
  }
  return out;
}

const withPayLink = (links) => (r) => ({ ...r, pay_url: links.get(String(r.id)) || null });

// The message as one address gets it. group is { email, registrations } from recipientsOf, or null. links: payLinks.
function messageFor(m, event, group, config, test = false, links = new Map()) {
  return eventMessage({
    subject: m.subject,
    body: m.body,
    event,
    signups: group ? group.registrations.map((r) => ({ ...signupForEmail(r), pay_url: links.get(String(r.id)) || null })) : [],
    includePass: m.includePass,
    canReply: Boolean(config.replyTo),
    test,
    why: VOLUNTEER_AUDIENCES.includes(m.audience) ? volunteerWhyLine(event) : null,
  });
}

const groupIds = (m, group) => (m.includePass && group ? group.registrations.map((r) => r.id) : []);

// GET emails?kind=&event=&before= (owners): the history, newest first, 50 at a time. On the first page, unfinished
// messages to entrants come too, whatever the filters, so they wait at the top with Continue and Stop.
export async function listEmails(ctx) {
  const q = readHistoryQuery(ctx.url.searchParams);
  if (!q.ok) return refused(q);
  let data;
  try {
    data = await ctx.deps.store.listEmails({ ...q.value, limit: HISTORY_PAGE + 1 });
  } catch (err) {
    return dbAnswer(ctx, err, 'email history');
  }
  const rows = Array.isArray(data?.emails) ? data.emails : [];
  const page = rows.slice(0, HISTORY_PAGE);
  return json(200, {
    emails: page.map(emailRowOf),
    next: rows.length > HISTORY_PAGE ? cursorOf(page[page.length - 1]) : null,
    unfinished: (Array.isArray(data?.unfinished) ? data.unfinished : []).map(emailRowOf),
    email: emailHealth(ctx.deps.env),
  });
}

// GET email?id= (owners): one email, its body and every recipient.
export async function emailDetail(ctx) {
  const id = ctx.url.searchParams.get('id');
  if (!isUuid(id)) return errorResponse(400, 'invalid', 'This email could not be found. Reload the history.', 'id');
  let d;
  try {
    d = await ctx.deps.store.emailDetail(id.toLowerCase());
  } catch (err) {
    return dbAnswer(ctx, err, 'email');
  }
  if (!d) return errorResponse(404, 'not_found', NO_EMAIL);
  return json(200, { email: emailDetailOf(d), sending: emailHealth(ctx.deps.env) });
}

// POST email/preview (owners): checks a message and answers how many emails it makes, who is left out and why, and
// the text as the first recipient gets it. Saves nothing, sends nothing, works with email off.
export async function emailPreview(ctx) {
  const r = readMessage(ctx.body);
  if (!r.ok) return refused(r);
  const m = r.value;
  const a = await audienceFor(ctx, m, 'email preview');
  if (a.answer) return a.answer;
  const { detail, who } = a;
  const config = emailConfig(ctx.deps.env);
  const limit = dailyLimit(ctx.deps.env);
  let sentToday = null;
  await quietly(ctx, 'sent today', async () => {
    const n = Number(await ctx.deps.store.emailsSentToday?.());
    sentToday = Number.isFinite(n) ? n : null;
  });
  const n = who.emails.length;
  const first = who.emails[0] || null;
  const t = first ? messageFor(m, detail.event, first, config, false, await payLinks(ctx, groupIds(m, first))) : null;
  return json(200, {
    ok: true,
    emails: n,
    signups: who.emails.reduce((sum, g) => sum + g.registrations.length, 0),
    ...(who.offers != null ? { offers: who.offers } : {}), // step 26: volunteers
    shared: who.emails.filter((g) => (g.offers ?? g.registrations.length) > 1).length,
    left_out: who.testAddresses.map((g) => ({
      email: g.email, pass_codes: g.registrations.map((x) => x.pass_code), reason: 'test_address',
    })),
    preview: t ? { to: first.email, subject: t.subject, text: t.text } : null,
    test_to: ctx.staff.email,
    email: { configured: config.configured },
    daily: {
      limit,
      sent_today: sentToday,
      left_today: limit && sentToday != null ? Math.max(limit - sentToday, 0) : null,
      fits: !limit || sentToday == null ? true : sentToday + n <= limit,
    },
  });
}

// POST email/test (owners): the message as the first recipient would get it, with "Test:" before the subject, to
// the owner's own address from their staff row. Nothing else is ever an address the portal sends a test to.
export async function emailTest(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readMessage(ctx.body, { requestId: true });
  if (!r.ok) return refused(r);
  const m = r.value;
  const a = await audienceFor(ctx, m, 'test email');
  if (a.answer) return a.answer;
  let t;
  try {
    t = await ctx.deps.store.testEmail(ctx.staff.id, m);
  } catch (err) {
    return dbAnswer(ctx, err, 'test email');
  }
  if (!t?.item) {
    return json(200, { ok: true, replayed: true, to: t?.to ?? ctx.staff.email, status: t?.status ?? null, reason: t?.reason ?? null });
  }
  const config = emailConfig(ctx.deps.env);
  const first = a.who.emails[0] || null;
  const links = await payLinks(ctx, groupIds(m, first));
  const deliver = deliverer(ctx, t.claim, 'test', () => messageFor(m, a.detail.event, first, config, true, links), { hold: false });
  const { outcome } = await deliver(t.item);
  return json(200, { ok: true, replayed: false, to: t.to ?? ctx.staff.email, status: outcome.status, reason: outcome.errorCode });
}

// POST email/send (owners): saves the message and one queued recipient per address, in one transaction, if the
// number of emails is still the one the preview showed. Sends nothing: the page then calls email/continue.
export async function emailSend(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readMessage(ctx.body, { requestId: true, expectedCount: true });
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.queueEmail(ctx.staff.id, r.value);
  } catch (err) {
    const code = dbCode(err);
    if (code === 'selection_changed') return selectionChanged(dbDetail(err));
    if (code === 'audience_changed') {
      const n = Number(dbDetail(err));
      if (Number.isInteger(n)) {
        return json(409, {
          error: {
            code: 'audience_changed',
            message: `Who gets this message has changed since the preview: it is now ${plural(n, 'email', 'emails')}. Nothing was sent. Look at the preview again, then send.`,
            field: null,
          },
          emails: n,
        });
      }
    }
    return dbAnswer(ctx, err, 'send');
  }
  return json(200, { ok: true, id: d?.id, replayed: d?.replayed === true, counts: countsOf(d?.counts) });
}

// POST email/continue (owners): { id }. Sends the next batch of a saved message and answers the counts so far.
export async function emailContinue(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readEmailId(ctx.body);
  if (!r.ok) return refused(r);
  let t;
  try {
    t = await ctx.deps.store.takeEmail(ctx.staff.id, r.value, BATCH_SIZE);
  } catch (err) {
    return dbAnswer(ctx, err, 'continue');
  }
  const config = emailConfig(ctx.deps.env);
  const e = t?.email || {};
  const items = Array.isArray(t?.items) ? t.items : [];
  const links = e.include_pass === true
    ? await payLinks(ctx, items.flatMap((i) => (Array.isArray(i.signups) ? i.signups.map((x) => x.id) : [])))
    : new Map();
  const tally = await runBatch(ctx, items, t?.claim, 'event_message', (item) => eventMessage({
    subject: e.subject, body: e.body, event: e.event, signups: (item.signups || []).map(withPayLink(links)),
    includePass: e.include_pass === true, canReply: Boolean(config.replyTo),
    why: VOLUNTEER_AUDIENCES.includes(e.audience) ? volunteerWhyLine(e.event) : null,
  }));
  tally.not_sent += Number(t?.not_sent) || 0;

  let row;
  try {
    row = await ctx.deps.store.emailRow(r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'continue');
  }
  if (!row) return errorResponse(404, 'not_found', NO_EMAIL);
  const email = emailRowOf(row);
  return json(200, {
    ok: true,
    batch: batchOf(tally, ctx.deps.now()),
    email,
    left: email.counts.queued,
    // Nothing taken while some are queued: another tab or phone is sending them. Wait a moment and ask again.
    busy_elsewhere: items.length === 0 && (Number(t?.not_sent) || 0) === 0 && email.counts.queued > 0,
  });
}

// POST email/stop (owners): { id }. Everyone still queued is marked not sent, reason stopped. Works with email off.
export async function emailStop(ctx) {
  const r = readEmailId(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.stopEmail(ctx.staff.id, r.value);
    return json(200, { ok: true, changed: d?.changed === true, stopped: Number(d?.stopped) || 0, email: emailRowOf(d.email) });
  } catch (err) {
    return dbAnswer(ctx, err, 'stop');
  }
}

// POST email/retry (owners): { id }. Failed recipients go back in the queue, except failures that can never work.
export async function emailRetry(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readEmailId(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.retryEmail(ctx.staff.id, r.value);
    return json(200, { ok: true, changed: d?.changed === true, requeued: Number(d?.requeued) || 0, email: emailRowOf(d.email) });
  } catch (err) {
    return dbAnswer(ctx, err, 'retry');
  }
}

// POST passes/send (owners): { event, after }. Sends the next batch of waiting pass emails: sign-ups on listed events
// that have not taken place, with no pass recorded as sent, the same as scripts/send-pending-passes.mjs. A test
// address is never sent to. after is the cursor the last batch of this run answered.
export async function passesSend(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readPassesRun(ctx.body);
  if (!r.ok) return refused(r);
  let t;
  try {
    t = await ctx.deps.store.takePasses(ctx.staff.id, { ...r.value, limit: BATCH_SIZE });
  } catch (err) {
    return dbAnswer(ctx, err, 'waiting passes');
  }
  const config = emailConfig(ctx.deps.env);
  const items = Array.isArray(t?.items) ? t.items : [];
  const links = await payLinks(ctx, items.map((i) => i.details?.registration_id));
  const tally = await runBatch(ctx, items, t?.claim, 'pass', (item) => ({
    ...passEmail(item.details, { canReply: Boolean(config.replyTo), payUrl: links.get(String(item.details?.registration_id)) || null }),
    keep: true,
  }));

  // The run goes on after the last pass that is done with (sent, failed or not sent), so a failure is not tried again
  // and again within one run. A pass held back by a quota or a rate limit ends the batch and stays queued, and any the
  // batch gave back are queued too: the cursor stays before them, and the next call takes them again.
  const done = items.length - tally.released - tally.waiting;
  const last = done > 0 ? items[done - 1] : null;
  const after = last ? cursorOf(last.cursor) : (r.value.afterAt ? `${r.value.afterAt}~${r.value.afterId}` : null);
  const left = (Number(t?.left) || 0) + tally.released + tally.waiting;

  const waiting = await passCounts(ctx);
  return json(200, { ok: true, batch: batchOf(tally, ctx.deps.now()), after, left, pass_emails: passWaitingOf(waiting) });
}

// POST pass/resend (owners and staff): { registration_id, request_id }. Emails that sign-up its pass again, to its
// contact address as it is now. A new request_id per press: a double tap sends one. Not within a minute of the last.
export async function passResend(ctx) {
  const off = emailOff(ctx);
  if (off) return off;
  const r = readResend(ctx.body);
  if (!r.ok) return refused(r);
  let t;
  try {
    t = await ctx.deps.store.resendPass(ctx.staff.id, r.value);
  } catch (err) {
    if (dbCode(err) === 'too_soon') {
      const s = Math.min(60, Math.max(1, Number(dbDetail(err)) || 60));
      return json(409, {
        error: {
          code: 'too_soon',
          message: `A pass went to this sign-up less than a minute ago. Wait ${plural(s, 'second', 'seconds')} before sending it again.`,
          field: null,
        },
        retry_after: s,
      });
    }
    return dbAnswer(ctx, err, 'pass again');
  }
  if (!t?.item) {
    return json(200, { ok: true, replayed: true, status: t?.status ?? null, reason: t?.reason ?? null, at: t?.at ?? null });
  }
  const config = emailConfig(ctx.deps.env);
  const links = await payLinks(ctx, [t.item.details?.registration_id]);
  const deliver = deliverer(ctx, t.claim, 'pass', (item) => ({
    ...passEmail(item.details, { canReply: Boolean(config.replyTo), payUrl: links.get(String(item.details?.registration_id)) || null }),
    keep: true,
  }), { hold: false });
  const { outcome } = await deliver(t.item);
  return json(200, {
    ok: true,
    replayed: t.replayed === true,
    status: outcome.status,
    reason: outcome.errorCode,
    at: new Date(ctx.deps.now()).toISOString(),
    resume_at: resumeAt(outcome.errorCode, ctx.deps.now()),
  });
}
