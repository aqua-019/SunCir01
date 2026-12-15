// Email through Resend. Server only.
//
// sendEmail() sends one email to one recipient and never throws. It answers { status, id, reason }:
//   sent     Resend accepted it; id is Resend's id
//   skipped  nothing was sent on purpose: email is off (not_configured), the address is a reserved test address
//            (test_address), or there was nobody to send to (no_team_inbox)
//   failed   Resend refused it or could not be reached: reason is Resend's error name, timeout or network_error
// Every outcome is recorded in email_log and email_log_recipients through public.record_email, and logged as a code.
// Nothing personal is logged: no address, name, subject or body, and never the key.
//
// The call follows the Resend API reference (checked Dec 9, 2026): POST https://api.resend.com/emails with
// "Authorization: Bearer <key>", a JSON body of from, to (an array), subject, text, html and reply_to (an array),
// and an optional Idempotency-Key header of 1 to 256 characters that Resend keeps for 24 hours. Success is 200 { id }.
// From step 24 an email may carry attachments: [{ filename, content (base64), content_type, content_id }]. With a
// content_id (under 128 characters) the html shows it inline as <img src="cid:...">: the pass email's QR code.
// Errors are { statusCode, name, message }; a 429 is rate_limit_exceeded (retry-after says how many seconds to wait),
// daily_quota_exceeded or monthly_quota_exceeded. Plain fetch, no SDK.

import { createHash } from 'node:crypto';
import { db } from './db.js';
import { cleanLine, isEmail, oneLine } from './fields.js';

export { oneLine };

export const RESEND_URL = 'https://api.resend.com/emails';
export const TIMEOUT_MS = 5000;
export const SHORT_WAIT_MS = 2000; // a 429 rate_limit_exceeded is retried once only if Resend asks us to wait this long or less
export const RETRY_WAIT_MS = 600;  // before the one retry after a 5xx or a dropped connection
export const IDEMPOTENCY_KEY_MAX = 256;

// Reserved by RFC 2606 and RFC 6761. Test sign-ups use these; sending to them would bounce and hurt the sender.
const RESERVED_DOMAINS = ['example.com', 'example.org', 'example.net', 'localhost'];
const RESERVED_TLDS = ['test', 'example', 'invalid', 'localhost'];

export function isTestAddress(email) {
  const at = String(email ?? '').lastIndexOf('@');
  if (at < 0) return false;
  const domain = String(email).slice(at + 1).trim().toLowerCase().replace(/\.$/, '');
  const tld = domain.slice(domain.lastIndexOf('.') + 1);
  return RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith('.' + d)) || RESERVED_TLDS.includes(tld);
}

// TEAM_INBOX: one or more addresses, comma-separated. Blanks and anything that is not an address are dropped,
// and an address given twice counts once.
export function parseInbox(value) {
  const seen = new Set();
  const out = [];
  for (const part of String(value ?? '').split(',')) {
    const a = cleanLine(part);
    if (!a || !isEmail(a) || seen.has(a.toLowerCase())) continue;
    seen.add(a.toLowerCase());
    out.push(a);
  }
  return out;
}

// Read on every call, so settings added in Vercel take effect on the next deploy with no code change.
export function emailConfig(env = process.env) {
  const apiKey = String(env.RESEND_API_KEY ?? '').trim();
  const from = oneLine(env.EMAIL_FROM);
  return {
    configured: Boolean(apiKey && from),
    apiKey,
    from,
    replyTo: oneLine(env.EMAIL_REPLY_TO) || null,
    teamInbox: parseInbox(env.TEAM_INBOX),
  };
}

// What GET /api/health may show: a boolean and a count, never a value.
export function emailHealth(env = process.env) {
  const c = emailConfig(env);
  return { configured: c.configured, team_inbox: c.teamInbox.length };
}

// The same logical email always gets the same key, so a retry or a replay within 24 hours is never delivered
// twice. A key Resend would refuse (too long, or not plain ASCII) is replaced by a stable hash of it.
export function idempotencyKey(key) {
  const k = String(key ?? '');
  if (k.length >= 1 && k.length <= IDEMPOTENCY_KEY_MAX && /^[\x21-\x7e]+$/.test(k)) return k;
  return 'sha256/' + createHash('sha256').update(k).digest('hex');
}

// Seconds from retry-after (or ratelimit-reset) as milliseconds. Null when neither header can be read.
export function retryAfterMs(headers) {
  for (const name of ['retry-after', 'ratelimit-reset']) {
    const v = headers?.get?.(name);
    if (v == null || v === '') continue;
    const s = Number(v);
    if (Number.isFinite(s) && s >= 0) return Math.ceil(s * 1000);
    const at = Date.parse(v);
    if (Number.isFinite(at)) return Math.max(0, at - Date.now());
  }
  return null;
}

const ERROR_NAME = /^[a-z][a-z0-9_]{0,63}$/;

// One request to Resend. Never throws. retry says whether one more try is worth it, and after how long.
async function post(fetchFn, apiKey, payload, key) {
  let res;
  try {
    res = await fetchFn(RESEND_URL, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        'idempotency-key': key,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    // A timeout is not retried: the email may be on its way, and the person is waiting for the page.
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return { status: 'failed', reason: timeout ? 'timeout' : 'network_error', retry: timeout ? null : RETRY_WAIT_MS };
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  const http = res.status;
  if (res.ok) {
    if (data && typeof data.id === 'string' && data.id) return { status: 'sent', id: data.id, http };
    return { status: 'failed', reason: 'bad_response', retry: null, http };
  }

  // Only the error name is kept. Resend's message can quote the address, so it is never read.
  const name = data && typeof data.name === 'string' && ERROR_NAME.test(data.name) ? data.name : `http_${res.status}`;
  if (res.status === 429 && name === 'rate_limit_exceeded') {
    const wait = retryAfterMs(res.headers) ?? 1000;
    return { status: 'failed', reason: name, retry: wait <= SHORT_WAIT_MS ? wait : null, http };
  }
  if (res.status >= 500) return { status: 'failed', reason: name, retry: RETRY_WAIT_MS, http };
  // Any other 4xx, daily_quota_exceeded and monthly_quota_exceeded included: trying again will not help.
  return { status: 'failed', reason: name, retry: null, http };
}

// The default recorder: one email_log row and one email_log_recipients row, through public.record_email_attempt
// (0007), which also keeps Resend's HTTP status so a refusal that can never work is known. On a database without
// 0007 yet, public.record_email (0003) records the rest.
export async function recordAttempt(entry) {
  const args = {
    p_kind: entry.kind,
    p_subject: entry.subject,
    p_body: entry.text,
    p_event_id: entry.eventId ?? null,
    p_registration_id: entry.registrationId ?? null,
    p_message_id: entry.messageId ?? null,
    p_email: entry.to,
    p_status: entry.status,
    p_provider_id: entry.id ?? null,
    p_error_code: entry.reason ?? null,
    p_idempotency_key: entry.idempotencyKey ?? null,
  };
  const first = await db()
    .rpc('record_email_attempt', { ...args, p_http_status: entry.httpStatus ?? null })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (!first.error) return;
  if (first.error.code !== 'PGRST202') throw first.error; // PGRST202: no such function (0007 not applied yet)
  const { error } = await db().rpc('record_email', args).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// msg:  { kind, to, subject, text, html, replyTo, idempotencyKey, eventId, registrationId, messageId, skipReason }
// deps: { fetch, env, config, record, sleep, log } for tests; every one has a working default.
// record gets the attempt with the result: { ...msg fields, status, id, reason, httpStatus } (httpStatus is the HTTP
// status of Resend's last answer, or null when there was none).
// The attachments an email may carry, as Resend takes them: each a file name, base64 content, a type and, for an
// inline image, a content id. Anything else is left out.
export function attachmentsOf(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((a) => a && typeof a.filename === 'string' && typeof a.content === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(a.content))
    .map((a) => ({
      filename: a.filename,
      content: a.content,
      ...(typeof a.content_type === 'string' ? { content_type: a.content_type } : {}),
      ...(typeof a.content_id === 'string' && a.content_id.length < 128 ? { content_id: a.content_id } : {}),
    }));
}

export async function sendEmail(msg, deps = {}) {
  const log = deps.log || console;
  const kind = oneLine(msg?.kind) || 'email';
  let result = { status: 'failed', id: null, reason: 'error' };
  let entry = null;

  try {
    const config = deps.config || emailConfig(deps.env || process.env);
    const to = cleanLine(msg.to) || '';
    const subject = oneLine(msg.subject);
    const text = String(msg.text ?? '');
    const key = idempotencyKey(msg.idempotencyKey);
    entry = { kind, to, subject, text, idempotencyKey: key, eventId: msg.eventId, registrationId: msg.registrationId, messageId: msg.messageId };

    if (!to) result = { status: 'skipped', id: null, reason: msg.skipReason || 'no_recipient' };
    else if (!isEmail(to)) result = { status: 'failed', id: null, reason: 'invalid_recipient' };
    else if (isTestAddress(to)) result = { status: 'skipped', id: null, reason: 'test_address' };
    else if (!config.configured) result = { status: 'skipped', id: null, reason: 'not_configured' };
    else {
      const payload = { from: config.from, to: [to], subject, text };
      if (msg.html) payload.html = String(msg.html);
      const replyTo = oneLine(msg.replyTo);
      if (replyTo) payload.reply_to = [replyTo];
      const files = attachmentsOf(msg.attachments);
      if (files.length) payload.attachments = files;

      const fetchFn = deps.fetch || globalThis.fetch;
      const sleep = deps.sleep || wait;
      let r = await post(fetchFn, config.apiKey, payload, key);
      if (r.status === 'failed' && r.retry != null) {
        await sleep(r.retry);
        r = await post(fetchFn, config.apiKey, payload, key);
      }
      result = { status: r.status, id: r.id ?? null, reason: r.reason ?? null };
      entry.httpStatus = r.http ?? null; // recorded, so a refusal that can never work is not tried again
    }
  } catch (err) {
    result = { status: 'failed', id: null, reason: 'error' };
    log.error(`email: ${kind} could not be sent:`, err?.name || 'error');
  }

  if (entry) {
    try {
      await (deps.record || recordAttempt)({ ...entry, ...result });
    } catch (err) {
      log.error(`email: ${kind} ${result.status}, but the attempt could not be recorded:`, err?.code || err?.name || 'error');
    }
  }

  const line = `email: ${kind} ${result.status}${result.reason ? ' ' + result.reason : ''}`;
  if (result.status === 'failed') log.warn(line);
  else log.info(line);
  return result;
}
