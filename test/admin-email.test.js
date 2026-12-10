// The email routes end to end, with no network and no database: handleAdmin runs against a small in-memory Auth, a
// store that follows the rules of supabase/migrations/0006_email_entrants.sql (claims, sent always wins, stop, retry,
// the waiting passes, a pass again) and a stand-in for Resend that records every email it is handed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES, EMAIL_OFF } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { isFinalFailure, QUOTA_REASONS, BATCH_SIZE } from '../lib/admin/mail.js';
import { isTestAddress } from '../lib/email.js';

const SITE = 'https://suncirc-git-step-6.vercel.app';
const START = Date.parse('2026-12-10T16:00:00Z'); // 11:00 AM in New York
const STALE_MS = 5 * 60 * 1000;
let ids = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tick = () => new Promise((r) => setImmediate(r));
const ON = { RESEND_API_KEY: 're_test', EMAIL_FROM: 'Sunset Circuit <passes@sunset-circuit.com>' };

// ---------------------------------------------------------------- a small Auth: a token names its user

function makeAuth() {
  const users = new Map();
  return {
    config: () => ({ url: 'https://example.supabase.co', key: 'pk', missing: [] }),
    addUser(email) {
      const u = { id: uuid(), email };
      users.set(u.id, u);
      return { ...u, token: `h.${b64({ sub: u.id, sid: 's', exp: Math.floor(START / 1000) + 86400 })}.sig` };
    },
    async getUser(token) {
      const c = readClaims(token);
      const u = c && users.get(c.sub);
      return u ? { ok: true, user: { id: u.id, email: u.email } } : { ok: false, error: { kind: 'rejected', code: 'bad_jwt', status: 403 } };
    },
    async refresh() { return { ok: false, error: { kind: 'rejected', code: 'refresh_token_not_found', status: 400 } }; },
    async signOut() { return { ok: true }; },
  };
}

// ---------------------------------------------------------------- a store with the 0006 rules

function makeStore(clock) {
  const staff = [];
  const events = [];
  const regs = [];
  const people = [];
  const logs = [];
  const recips = [];
  const links = []; // email_recipient_registrations
  const auditRows = [];
  const calls = [];
  const locks = new Map();
  const iso = () => new Date(clock.now()).toISOString();
  const raise = (code, details) => { throw Object.assign(new Error(code), { code: 'P0001', message: code, details: details == null ? undefined : String(details) }); };
  const key = (e) => String(e ?? '').trim().toLowerCase();
  const nameOf = (id) => staff.find((s) => s.id === id)?.display_name ?? null;

  // One at a time per key, like the row locks and the advisory lock in 0006.
  async function locked(k, fn) {
    const before = locks.get(k) || Promise.resolve();
    let release;
    const mine = new Promise((r) => { release = r; });
    locks.set(k, before.then(() => mine));
    await before;
    try {
      await tick();
      return await fn();
    } finally {
      release();
    }
  }

  function actor(id, ownerOnly) {
    const s = staff.find((x) => x.id === id && x.active);
    if (!s) raise('not_on_team');
    if (ownerOnly && s.role !== 'owner') raise('owner_only');
    return s;
  }

  // A claim is the moment of the take; each take gets its own, as clock_timestamp() does.
  function claimNow() {
    clock.t += 1;
    return iso();
  }

  const peopleOf = (regId) => people.filter((p) => p.registration_id === regId).map((p) => ({ id: p.id, name: p.full_name, division: p.division }));
  const regJson = (r) => ({
    id: r.id, event_id: r.event_id, pass_code: r.pass_code, created_at: r.created_at, contact_email: r.contact_email,
    contact_phone: null, news_opt_in: false, photo_permission: true, privacy_note: null, waiver_signed_name: 'x',
    total_cents: r.total_cents, payment_status: r.payment_status, payment_method: null, payment_note: null, paid_at: null,
    paid_by: null, people: peopleOf(r.id).map((p) => ({ ...p, checked_in_at: null, checked_in_by: null })),
  });
  const signupOf = (r) => ({ id: r.id, pass_code: r.pass_code, total_cents: r.total_cents, payment_status: r.payment_status, people: peopleOf(r.id) });
  const passDetails = (r) => {
    const e = events.find((x) => x.id === r.event_id);
    return { registration_id: r.id, pass_code: r.pass_code, total_cents: r.total_cents, payment_status: r.payment_status, event: { ...e }, people: peopleOf(r.id) };
  };

  // admin_email_audience: one group per address, compared without regard to case; test addresses apart.
  function audience(eventId, aud, picked) {
    const groups = new Map();
    let reserved = 0;
    const seen = new Set();
    for (const r of regs.filter((x) => x.event_id === eventId)) {
      if (aud === 'unpaid' && r.payment_status !== 'unpaid') continue;
      if (aud === 'selected' && !picked.includes(r.id)) continue;
      seen.add(r.id);
      const k = key(r.contact_email);
      if (!groups.has(k)) groups.set(k, { email: r.contact_email.trim(), regs: [], reserved: isTestAddress(k) });
      groups.get(k).regs.push(r);
    }
    const list = [...groups.values()];
    reserved = list.filter((g) => g.reserved).length;
    return { send: list.filter((g) => !g.reserved), reserved, missing: aud === 'selected' ? picked.filter((id) => !seen.has(id)).length : 0 };
  }

  function counts(logId) {
    const rs = recips.filter((r) => r.log_id === logId);
    const by = (s) => rs.filter((r) => r.status === s).length;
    const quota = rs.find((r) => r.status === 'queued' && QUOTA_REASONS.includes(r.error_code))?.error_code ?? null;
    return {
      total: rs.length, sent: by('sent'), failed: by('failed'), not_sent: by('skipped'), queued: by('queued'),
      retryable: rs.filter((r) => r.status === 'failed' && !isFinalFailure(r.error_code, r.http_status)).length, quota,
    };
  }

  function row(log) {
    const e = events.find((x) => x.id === log.event_id);
    return {
      id: log.id, created_at: log.created_at, kind: log.kind, event: e ? { slug: e.slug, name: e.name, event_date: e.event_date } : null,
      subject: log.subject, sent_by: nameOf(log.sent_by), audience: log.audience, include_pass: log.include_pass,
      stopped_at: log.stopped_at, stopped_by: nameOf(log.stopped_by), counts: counts(log.id),
    };
  }

  function newLog(over) {
    const log = { id: uuid(), created_at: iso(), kind: 'event_message', event_id: null, subject: null, body: null, audience: null, include_pass: false, request_id: null, sent_by: null, stopped_at: null, stopped_by: null, registration_id: null, ...over };
    logs.push(log);
    return log;
  }
  function newRecipient(log, email, over = {}) {
    const r = { id: uuid(), created_at: iso(), log_id: log.id, email, status: 'queued', error_code: null, http_status: null, provider_id: null, claimed_at: null, attempts: 0, attempted_at: null, ...over };
    recips.push(r);
    return r;
  }

  // Pass emails of a sign-up, newest first.
  const passRows = (regId) => logs.filter((l) => l.kind === 'pass' && l.registration_id === regId)
    .flatMap((l) => recips.filter((r) => r.log_id === l.id).map((r) => ({ ...r, log: l })))
    .sort((a, b) => (b.attempted_at || b.created_at).localeCompare(a.attempted_at || a.created_at));

  // The waiting passes: sign-ups on listed events that have not taken place, with no pass sent.
  function waitingPasses(slug) {
    const today = '2026-12-10';
    return regs
      .filter((r) => {
        const e = events.find((x) => x.id === r.event_id);
        return (e.status === 'open' || e.status === 'closed') && e.event_date >= today && (!slug || e.slug === slug);
      })
      .filter((r) => !passRows(r.id).some((p) => p.status === 'sent'))
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  }

  return {
    staff, events, regs, people, logs, recips, links, auditRows, calls,
    addStaff(user, name, role) {
      const r = { id: uuid(), user_id: user.id, email: user.email, display_name: name, role, active: true, must_change_password: false, last_seen_at: new Date(START).toISOString() };
      staff.push(r);
      return r;
    },
    addEvent(slug, over = {}) {
      const e = { id: uuid(), slug, name: over.name || slug, status: 'open', kind: 'paid', event_date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00', venue: 'Oceanfront Park', city: 'Jacksonville Beach', capacity: 80, fee_adult_cents: 2000, fee_youth_cents: 1000, ...over };
      events.push(e);
      return e;
    },
    addSignup(event, email, list, over = {}) {
      clock.t += 1000;
      const total = list.reduce((n, [, d]) => n + (d === 'adult' ? event.fee_adult_cents : event.fee_youth_cents), 0);
      const r = { id: uuid(), event_id: event.id, pass_code: `SC-2345-6789-${String(regs.length).padStart(4, 'A')}`, created_at: iso(), contact_email: email, total_cents: total, payment_status: total ? 'unpaid' : 'free', ...over };
      regs.push(r);
      for (const [name, division] of list) people.push({ id: uuid(), registration_id: r.id, event_id: event.id, full_name: name, division });
      return r;
    },
    // A removal: the sign-up and its links go, as the foreign keys cascade.
    remove(reg) {
      regs.splice(regs.indexOf(reg), 1);
      for (let i = links.length - 1; i >= 0; i--) if (links[i].registration_id === reg.id) links.splice(i, 1);
    },
    sentPasses: (regId) => passRows(regId).filter((p) => p.status === 'sent').length,

    async staffByUserId(userId) {
      const s = staff.find((x) => x.user_id === userId);
      return s ? { ...s } : null;
    },
    async seen() {},
    async audit(staffId, action, targetType, targetId, details) { auditRows.push({ staffId, action, targetType, targetId, details }); },

    async eventDetail(slug) {
      calls.push('eventDetail');
      const e = events.find((x) => x.slug === slug);
      if (!e) return null;
      return { today: '2026-12-10', event: { ...e }, totals: {}, registrations: regs.filter((r) => r.event_id === e.id).map(regJson) };
    },
    async eventPassEmails(slug) {
      const e = events.find((x) => x.slug === slug);
      return regs.filter((r) => r.event_id === e.id).map((r) => {
        const p = passRows(r.id);
        const last = p[0];
        const sent = p.find((x) => x.status === 'sent');
        return {
          registration_id: r.id, status: last?.status ?? null, reason: last?.error_code ?? null, at: last?.attempted_at ?? null,
          last_sent_at: sent?.attempted_at ?? null, sent_to_current: Boolean(sent && key(sent.email) === key(r.contact_email)),
        };
      });
    },
    async emailsSentToday() { return recips.filter((r) => r.status === 'sent').length; },
    async passWaiting(slug = null) {
      const w = waitingPasses(slug);
      const test = w.filter((r) => isTestAddress(r.contact_email)).length;
      return { waiting: w.length - test, test_addresses: test };
    },

    async listEmails({ kind, slug, beforeAt, beforeId, limit }) {
      calls.push('listEmails');
      const e = slug ? events.find((x) => x.slug === slug) : null;
      const rows = logs
        .filter((l) => (!kind || l.kind === kind) && (!slug || l.event_id === e?.id))
        .filter((l) => !beforeAt || l.created_at < beforeAt || (l.created_at === beforeAt && l.id < beforeId))
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
      return {
        emails: rows.slice(0, limit).map(row),
        unfinished: beforeAt ? [] : logs.filter((l) => l.kind === 'event_message' && counts(l.id).queued > 0).map(row),
      };
    },
    async emailRow(id) {
      const log = logs.find((l) => l.id === id);
      return log ? row(log) : null;
    },
    async emailDetail(id) {
      calls.push('emailDetail');
      const log = logs.find((l) => l.id === id);
      if (!log) return null;
      return {
        ...row(log), body: log.body,
        recipients: recips.filter((r) => r.log_id === id).map((r) => ({
          id: r.id, email: r.email, status: r.status, reason: r.error_code, http_status: r.http_status, at: r.attempted_at,
          attempts: r.attempts, erased: false, final: r.status === 'failed' && isFinalFailure(r.error_code, r.http_status),
          pass_codes: links.filter((x) => x.recipient_id === r.id).map((x) => regs.find((g) => g.id === x.registration_id)?.pass_code).filter(Boolean),
        })),
      };
    },

    async queueEmail(actorId, m) {
      calls.push('queueEmail');
      const who = actor(actorId, true);
      return locked('queue', () => {
        const again = logs.find((l) => l.request_id === m.requestId);
        if (again) return { id: again.id, replayed: true, counts: counts(again.id) };
        const e = events.find((x) => x.slug === m.slug) || raise('event_not_found');
        const a = audience(e.id, m.audience, m.ids || []);
        if (a.missing) raise('selection_changed', a.missing);
        if (a.send.length !== m.expectedCount) raise('audience_changed', a.send.length);
        if (!a.send.length) raise('no_recipients');
        const log = newLog({ event_id: e.id, subject: m.subject, body: m.body, audience: m.audience, include_pass: m.includePass, request_id: m.requestId, sent_by: who.id });
        for (const g of a.send) {
          const r = newRecipient(log, g.email);
          for (const reg of g.regs) links.push({ recipient_id: r.id, registration_id: reg.id });
        }
        auditRows.push({ staffId: who.id, action: 'email_queued', targetType: 'email', targetId: log.id, details: { event_id: e.id, audience: m.audience, include_pass: m.includePass, recipients: a.send.length, test_addresses: a.reserved } });
        return { id: log.id, replayed: false, counts: counts(log.id) };
      });
    },

    async takeEmail(actorId, id, limit) {
      calls.push('takeEmail');
      const who = actor(actorId, true);
      return locked(`log/${id}`, () => {
        const log = logs.find((l) => l.id === id) || raise('email_not_found');
        const claim = claimNow();
        const e = events.find((x) => x.id === log.event_id);
        const email = { id: log.id, subject: log.subject, body: log.body, include_pass: log.include_pass, audience: log.audience, event: e ? { ...e } : null };
        const ready = recips.filter((r) => r.log_id === id && r.status === 'queued' && (!r.claimed_at || clock.now() - Date.parse(r.claimed_at) > STALE_MS));
        const items = [];
        let notSent = 0;
        for (const r of ready) {
          if (items.length >= limit) break;
          const linked = links.filter((x) => x.recipient_id === r.id).map((x) => regs.find((g) => g.id === x.registration_id)).filter(Boolean);
          let live = linked.filter((g) => key(g.contact_email) === key(r.email));
          let reason = !linked.length ? 'signup_removed' : !live.length ? 'address_changed' : null;
          if (!reason && log.audience === 'unpaid') {
            live = live.filter((g) => g.payment_status === 'unpaid');
            if (!live.length) reason = 'no_longer_unpaid';
          }
          if (reason) {
            Object.assign(r, { status: 'skipped', error_code: reason, attempted_at: iso(), claimed_at: null });
            notSent++;
            continue;
          }
          r.claimed_at = claim;
          r.attempts++;
          items.push({ recipient_id: r.id, email: r.email, idempotency_key: `entrants/${log.id}/${r.id}`, signups: live.map(signupOf) });
        }
        if (items.length || notSent) auditRows.push({ staffId: who.id, action: 'email_batch', targetType: 'email', targetId: log.id, details: { taken: items.length, not_sent: notSent } });
        return { claim, email, items, not_sent: notSent };
      });
    },

    // admin_email_result: sent always wins; a failure or a skip changes only a queued row; "not now" gives the row
    // back only to the claim that holds it.
    async emailResult({ recipientId, claim, status, providerId, errorCode, httpStatus, subject, body }) {
      const r = recips.find((x) => x.id === recipientId);
      if (!r) return { recorded: false, stopped: false };
      const log = logs.find((l) => l.id === r.log_id);
      const stopped = Boolean(log.stopped_at && log.stopped_at >= claim);
      if (subject != null && log.subject == null) Object.assign(log, { subject, body });
      if (status === 'sent') {
        if (r.status !== 'sent') Object.assign(r, { status: 'sent', error_code: errorCode, http_status: httpStatus, provider_id: providerId, attempted_at: iso(), claimed_at: null });
        return { recorded: true, stopped };
      }
      if (r.status !== 'queued') return { recorded: false, stopped };
      if (status === 'queued') {
        if (r.claimed_at !== claim) return { recorded: false, stopped };
        r.claimed_at = null;
        if (errorCode) Object.assign(r, { error_code: errorCode, http_status: httpStatus, attempted_at: iso() });
        return { recorded: true, stopped };
      }
      Object.assign(r, { status, error_code: errorCode, http_status: httpStatus, attempted_at: iso(), claimed_at: null });
      return { recorded: true, stopped };
    },

    async stopEmail(actorId, id) {
      calls.push('stopEmail');
      const who = actor(actorId, true);
      return locked(`log/${id}`, () => {
        const log = logs.find((l) => l.id === id) || raise('email_not_found');
        const q = recips.filter((r) => r.log_id === id && r.status === 'queued');
        for (const r of q) Object.assign(r, { status: 'skipped', error_code: 'stopped', claimed_at: null });
        if (q.length) {
          Object.assign(log, { stopped_at: iso(), stopped_by: who.id });
          auditRows.push({ staffId: who.id, action: 'email_stopped', targetType: 'email', targetId: id, details: { not_sent: q.length } });
        }
        return { changed: q.length > 0, stopped: q.length, email: row(log) };
      });
    },

    async retryEmail(actorId, id) {
      calls.push('retryEmail');
      const who = actor(actorId, true);
      return locked(`log/${id}`, () => {
        const log = logs.find((l) => l.id === id) || raise('email_not_found');
        const f = recips.filter((r) => r.log_id === id && r.status === 'failed' && !isFinalFailure(r.error_code, r.http_status));
        for (const r of f) Object.assign(r, { status: 'queued', claimed_at: null });
        if (f.length) auditRows.push({ staffId: who.id, action: 'email_retried', targetType: 'email', targetId: id, details: { requeued: f.length } });
        return { changed: f.length > 0, requeued: f.length, email: row(log) };
      });
    },

    async testEmail(actorId, { requestId, slug, subject, body }) {
      calls.push('testEmail');
      const who = actor(actorId, true);
      return locked('test', () => {
        const again = logs.find((l) => l.kind === 'test' && l.request_id === requestId);
        if (again) {
          const r = recips.find((x) => x.log_id === again.id);
          return { replayed: true, to: r.email, status: r.status, reason: r.error_code };
        }
        const e = events.find((x) => x.slug === slug) || raise('event_not_found');
        const log = newLog({ kind: 'test', event_id: e.id, subject, body, request_id: requestId, sent_by: who.id });
        const r = newRecipient(log, who.email, { claimed_at: claimNow(), attempts: 1 });
        auditRows.push({ staffId: who.id, action: 'email_test', targetType: 'email', targetId: log.id, details: { event_id: e.id } });
        return { replayed: false, to: who.email, claim: r.claimed_at, item: { recipient_id: r.id, email: r.email, idempotency_key: `test/${log.id}` } };
      });
    },

    async takePasses(actorId, { slug, afterAt, afterId, limit }) {
      calls.push('takePasses');
      const who = actor(actorId, true);
      return locked('passes', () => {
        const claim = claimNow();
        const after = (r) => !afterAt || r.created_at > afterAt || (r.created_at === afterAt && r.id > afterId);
        const candidates = waitingPasses(slug).filter((r) => !isTestAddress(r.contact_email)).filter(after)
          .filter((r) => !passRows(r.id).some((p) => p.status === 'queued' && p.claimed_at && clock.now() - Date.parse(p.claimed_at) <= STALE_MS));
        const items = [];
        for (const r of candidates.slice(0, limit)) {
          let q = passRows(r.id).find((p) => p.status === 'queued' && !p.log.request_id);
          if (!q) {
            const log = newLog({ kind: 'pass', event_id: r.event_id, registration_id: r.id, sent_by: who.id });
            q = newRecipient(log, r.contact_email);
          }
          const rec = recips.find((x) => x.id === q.id);
          rec.claimed_at = claim;
          rec.attempts++;
          items.push({ recipient_id: rec.id, email: rec.email, idempotency_key: `pass/${r.id}`, cursor: { created_at: r.created_at, id: r.id }, details: passDetails(r) });
        }
        if (items.length) auditRows.push({ staffId: who.id, action: 'passes_batch', targetType: 'event', targetId: null, details: { taken: items.length } });
        return { claim, items, left: Math.max(candidates.length - items.length, 0) };
      });
    },

    async resendPass(actorId, { registrationId, requestId }) {
      calls.push('resendPass');
      const who = actor(actorId, false);
      return locked(`reg/${registrationId}`, () => {
        const again = logs.find((l) => l.request_id === requestId);
        if (again) {
          if (again.registration_id !== registrationId) raise('request_conflict');
          const r = recips.find((x) => x.log_id === again.id);
          return { replayed: true, status: r.status, reason: r.error_code, at: r.attempted_at };
        }
        const reg = regs.find((x) => x.id === registrationId) || raise('registration_not_found');
        const recent = passRows(reg.id).find((p) => (p.status === 'sent' && clock.now() - Date.parse(p.attempted_at) < 60_000) || (p.status === 'queued' && p.claimed_at && clock.now() - Date.parse(p.claimed_at) < 60_000));
        if (recent) raise('too_soon', Math.ceil((60_000 - (clock.now() - Date.parse(recent.attempted_at || recent.claimed_at))) / 1000));
        const log = newLog({ kind: 'pass', event_id: reg.event_id, registration_id: reg.id, request_id: requestId, sent_by: who.id });
        const r = newRecipient(log, reg.contact_email, { claimed_at: claimNow(), attempts: 1 });
        auditRows.push({ staffId: who.id, action: 'pass_resent', targetType: 'registration', targetId: reg.id, details: { pass_code: reg.pass_code } });
        return { replayed: false, claim: r.claimed_at, item: { recipient_id: r.id, email: r.email, idempotency_key: `pass/${reg.id}/${requestId}`, details: passDetails(reg) } };
      });
    },
  };
}

// ---------------------------------------------------------------- a stand-in for Resend

// Hands back what a script says for an address (a list is used up in order), records every email, and is called the
// way lib/email.js is: (msg, { config, log, sleep, record }). Like Resend, a key it has accepted is never delivered
// twice: the second answer is invalid_idempotent_request.
function makeSender(clock) {
  const sent = [];
  const keys = new Set();
  const script = new Map();
  const fn = async (msg, deps) => {
    await tick();
    const plan = script.get(msg.to);
    const next = Array.isArray(plan) ? plan.shift() : plan;
    let result;
    let http = 200;
    if (next) {
      result = { status: 'failed', id: null, reason: next.reason };
      http = next.http ?? null;
    } else if (keys.has(msg.idempotencyKey)) {
      result = { status: 'failed', id: null, reason: 'invalid_idempotent_request' };
      http = 409;
    } else {
      keys.add(msg.idempotencyKey);
      sent.push({ ...msg, at: clock.now() });
      result = { status: 'sent', id: `re_${sent.length}`, reason: null };
    }
    await deps.record({ kind: msg.kind, status: result.status, errorCode: result.reason, idempotencyKey: msg.idempotencyKey, httpStatus: http });
    return result;
  };
  return { fn, sent, script, to: (addr) => sent.filter((m) => m.to === addr) };
}

// ---------------------------------------------------------------- a world to run requests in

function world({ env = ON } = {}) {
  const clock = { t: START, now() { return this.t; } };
  const auth = makeAuth();
  const store = makeStore(clock);
  const sender = makeSender(clock);
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const deps = {
    auth, store, env: { ...env }, log: { info: say, warn: say, error: say },
    sendEmail: sender.fn, sleep: async (ms) => { clock.t += ms; },
    limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }), now: () => clock.now(), pick: undefined,
  };
  const sashaUser = auth.addUser('sasha@sunset-circuit.com');
  const joUser = auth.addUser('jo@sunset-circuit.com');
  const owner = store.addStaff(sashaUser, 'Sasha', 'owner');
  const staffer = store.addStaff(joUser, 'Jo', 'staff');

  const dec19 = store.addEvent('dec19', { name: 'December Circuit' });
  const past = store.addEvent('oct14', { name: 'October', status: 'past', event_date: '2026-10-14' });
  const ruiz = store.addSignup(dec19, 'ana@family.org', [['Ana Ruiz', 'adult'], ['Leo Ruiz', 'youth']]);
  const ruiz2 = store.addSignup(dec19, 'Ana@Family.ORG', [['Mia Ruiz', 'adult']], { payment_status: 'paid' });
  const dee = store.addSignup(dec19, 'dee@mail.net', [['Dee Dot', 'adult']]);
  const kim = store.addSignup(dec19, 'kim@mail.net', [['Kim Kay', 'adult']], { payment_status: 'paid' });
  const tester = store.addSignup(dec19, 'qa@example.com', [['Test Person', 'adult']]);
  const old = store.addSignup(past, 'old@mail.net', [['Ole Old', 'adult']]);

  async function call(method, route, { body, as = 'owner' } = {}) {
    const [name, query] = route.split('?');
    const url = `${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`;
    const h = new Headers();
    if (as) h.set('cookie', `${ACCESS_COOKIE}=${encodeURIComponent(as === 'owner' ? sashaUser.token : joUser.token)}`);
    if (method === 'POST') { h.set('origin', SITE); h.set('content-type', 'application/json'); }
    const res = await handleAdmin(new Request(url, { method, headers: h, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store', `${method} ${route} must say no-store`);
    const data = await res.json();
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, field: data?.error?.field };
  }

  return { clock, store, sender, lines, deps, call, owner, staffer, dec19, past, ruiz, ruiz2, dee, kim, tester, old };
}

const msg = (over = {}) => ({ event: 'dec19', audience: 'all', subject: 'Parking on Saturday', body: 'Park at lot B.', include_pass: false, ...over });
const send = (w, over = {}) => w.call('POST', 'email/send', { body: msg({ request_id: uuid(), expected_count: 3, ...over }) });
async function sendAll(w, id) {
  let r;
  for (let i = 0; i < 20; i++) {
    r = await w.call('POST', 'email/continue', { body: { id } });
    if (r.status !== 200 || r.data.left === 0 || r.data.batch.quota || r.data.batch.stopped) break;
  }
  return r;
}
// Nothing personal in the logs or the audit log: no address, no subject, no body.
function nothingPersonal(w) {
  for (const line of w.lines) assert.ok(!line.includes('@') && !line.includes('Parking'), `log line: ${line}`);
  const audit = JSON.stringify(w.store.auditRows);
  assert.ok(!audit.includes('@') && !audit.includes('Parking') && !audit.includes('lot B'), audit);
}

const STEP6 = ['GET emails', 'GET email', 'POST email/preview', 'POST email/test', 'POST email/send', 'POST email/continue', 'POST email/stop', 'POST email/retry', 'POST passes/send', 'POST pass/resend'];

// ---------------------------------------------------------------- access

test('the ten email routes: owners only, except a pass again, which staff may send', () => {
  for (const k of STEP6) {
    assert.ok(ROUTES[k], k);
    assert.deepEqual(ROUTES[k].roles, k === 'POST pass/resend' ? ['owner', 'staff'] : ['owner'], k);
    assert.ok(!ROUTES[k].duringPasswordChange, k);
  }
});

test('signed out: every email route answers 401 and reaches no data', async () => {
  const w = world();
  for (const k of STEP6) {
    const [method, route] = k.split(' ');
    const r = await w.call(method, `${route}?id=${w.ruiz.id}`, { as: null, body: { ...msg(), id: w.ruiz.id, registration_id: w.ruiz.id, request_id: uuid() } });
    assert.equal(r.status, 401, k);
    assert.equal(r.code, 'signed_out', k);
  }
  assert.deepEqual(w.store.calls, []);
  assert.equal(w.sender.sent.length, 0);
});

test('staff are refused everything but a pass again', async () => {
  const w = world();
  for (const k of STEP6.filter((x) => x !== 'POST pass/resend')) {
    const [method, route] = k.split(' ');
    const r = await w.call(method, `${route}?id=${w.ruiz.id}`, { as: 'staff', body: { ...msg(), id: w.ruiz.id, request_id: uuid(), expected_count: 3 } });
    assert.equal(r.status, 403, k);
    assert.equal(r.code, 'forbidden', k);
  }
  assert.deepEqual(w.store.calls, []);
  const r = await w.call('POST', 'pass/resend', { as: 'staff', body: { registration_id: w.dee.id, request_id: uuid() } });
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'sent');
  assert.equal(w.sender.to('dee@mail.net').length, 1);
  assert.equal(w.store.auditRows.at(-1).staffId, w.staffer.id);
});

// ---------------------------------------------------------------- email off

test('email off: the preview still works; send, test, passes, pass again, continue and retry answer email_off and save nothing', async () => {
  const w = world({ env: {} });
  const p = await w.call('POST', 'email/preview', { body: msg() });
  assert.equal(p.status, 200);
  assert.equal(p.data.emails, 3);
  assert.equal(p.data.email.configured, false);

  const tries = [
    ['email/send', msg({ request_id: uuid(), expected_count: 3 })],
    ['email/test', msg({ request_id: uuid() })],
    ['passes/send', {}],
    ['pass/resend', { registration_id: w.dee.id, request_id: uuid() }],
    ['email/continue', { id: uuid() }],
    ['email/retry', { id: uuid() }],
  ];
  for (const [route, body] of tries) {
    const r = await w.call('POST', route, { body });
    assert.equal(r.status, 409, route);
    assert.equal(r.code, 'email_off', route);
    assert.equal(r.message, EMAIL_OFF);
  }
  assert.deepEqual(w.store.calls, ['eventDetail'], 'only the preview read anything');
  assert.equal(w.store.logs.length, 0);
  assert.equal(w.store.auditRows.length, 0);
  assert.equal(w.sender.sent.length, 0);
});

// ---------------------------------------------------------------- preview

test('preview: one email per address, test addresses left out, the text as the first recipient gets it', async () => {
  const w = world();
  w.deps.env.EMAIL_DAILY_LIMIT = '4';
  w.store.recips.push({ id: uuid(), log_id: 'x', email: 'a@b.org', status: 'sent' }, { id: uuid(), log_id: 'x', email: 'c@d.org', status: 'sent' });
  const r = await w.call('POST', 'email/preview', { body: msg({ include_pass: true }) });
  assert.equal(r.status, 200);
  assert.equal(r.data.emails, 3);
  assert.equal(r.data.signups, 4);
  assert.equal(r.data.shared, 1);
  assert.deepEqual(r.data.left_out.map((x) => [x.email, x.reason]), [['qa@example.com', 'test_address']]);
  assert.equal(r.data.preview.to, 'ana@family.org');
  assert.ok(r.data.preview.text.includes('Pass SC-2345-6789-AAA0') && r.data.preview.text.includes('Pass SC-2345-6789-AAA1'));
  assert.ok(r.data.preview.text.includes('You are getting this because you signed up for December Circuit on Saturday, December 19, 2026.'));
  assert.equal(r.data.test_to, 'sasha@sunset-circuit.com');
  assert.deepEqual(r.data.daily, { limit: 4, sent_today: 2, left_today: 2, fits: false });

  const u = await w.call('POST', 'email/preview', { body: msg({ audience: 'unpaid' }) });
  assert.equal(u.data.emails, 2, 'Ana for her unpaid sign-up, and Dee');
  const s = await w.call('POST', 'email/preview', { body: msg({ audience: 'selected', registration_ids: [w.ruiz2.id, w.kim.id] }) });
  assert.equal(s.data.emails, 2);
  const gone = await w.call('POST', 'email/preview', { body: msg({ audience: 'selected', registration_ids: [w.kim.id, w.old.id] }) });
  assert.equal(gone.status, 409);
  assert.equal(gone.code, 'selection_changed');
  assert.equal(gone.data.missing, 1);
  const none = await w.call('POST', 'email/preview', { body: msg({ event: 'nope' }) });
  assert.equal(none.status, 404);
  assert.equal(w.store.logs.length, 0, 'a preview saves nothing');
  assert.equal(w.sender.sent.length, 0);
});

test('a past event can be messaged too', async () => {
  const w = world();
  const r = await w.call('POST', 'email/preview', { body: msg({ event: 'oct14' }) });
  assert.equal(r.data.emails, 1);
});

// ---------------------------------------------------------------- send and continue

test('send saves the message and queues one recipient per address; continue sends each once', async () => {
  const w = world();
  w.deps.env.EMAIL_REPLY_TO = 'team@sunset-circuit.com';
  const s = await send(w, { include_pass: true });
  assert.equal(s.status, 200);
  assert.equal(s.data.replayed, false);
  assert.deepEqual(s.data.counts, { total: 3, sent: 0, failed: 0, not_sent: 0, queued: 3, retryable: 0, quota: null });
  assert.equal(w.sender.sent.length, 0, 'send sends nothing yet');

  const c = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(c.status, 200);
  assert.equal(c.data.batch.sent, 3);
  assert.equal(c.data.left, 0);
  assert.equal(c.data.email.unfinished, false);
  assert.deepEqual(w.sender.sent.map((m) => m.to).sort(), ['ana@family.org', 'dee@mail.net', 'kim@mail.net']);
  for (const m of w.sender.sent) {
    assert.equal(typeof m.to, 'string', 'one address per email: never a list, Cc or Bcc');
    assert.equal(m.replyTo, 'team@sunset-circuit.com');
    assert.match(m.idempotencyKey, /^entrants\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/);
    assert.ok(m.text.includes('Questions? Reply to this email.'));
  }
  const ana = w.sender.to('ana@family.org')[0];
  assert.ok(ana.text.includes('Pass SC-2345-6789-AAA0') && ana.text.includes('Pay $30 at check-in'));
  assert.ok(ana.text.includes('Pass SC-2345-6789-AAA1') && ana.text.includes('Paid'));
  assert.ok(!w.sender.to('dee@mail.net')[0].text.includes('AAA0'), 'each address sees its own sign-ups only');

  const again = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(again.data.batch.taken, 0);
  assert.equal(w.sender.sent.length, 3);
  assert.deepEqual(w.store.auditRows.map((a) => a.action), ['email_queued', 'email_batch']);
  assert.deepEqual(w.store.auditRows[0].details.recipients, 3);
  nothingPersonal(w);
});

test('the same request_id again answers the first message and saves nothing', async () => {
  const w = world();
  const body = msg({ request_id: uuid(), expected_count: 3 });
  const [a, b] = await Promise.all([w.call('POST', 'email/send', { body }), w.call('POST', 'email/send', { body })]);
  assert.equal(a.data.id, b.data.id);
  assert.deepEqual([a.data.replayed, b.data.replayed].sort(), [false, true]);
  assert.equal(w.store.logs.length, 1);
  assert.equal(w.store.recips.length, 3);
});

test('audience_changed: the number the preview showed is no longer right, so nothing is saved', async () => {
  const w = world();
  const r = await send(w, { expected_count: 4 });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'audience_changed');
  assert.equal(r.data.emails, 3);
  assert.match(r.message, /now 3 emails/);
  assert.equal(w.store.logs.length, 0);
  const picked = await send(w, { audience: 'selected', registration_ids: [w.kim.id, uuid()], expected_count: 1 });
  assert.equal(picked.code, 'selection_changed');
  const nobody = await send(w, { audience: 'selected', registration_ids: [w.tester.id], expected_count: 0 });
  assert.equal(nobody.code, 'no_recipients');
  assert.equal(w.store.logs.length, 0);
  assert.equal(w.store.auditRows.length, 0);
});

test('two tabs pressing Continue at once send each email once', async () => {
  const w = world();
  for (let i = 0; i < 2 * BATCH_SIZE + 3; i++) w.store.addSignup(w.dec19, `p${i}@mail.net`, [[`P ${i}`, 'adult']]);
  const s = await send(w, { expected_count: 2 * BATCH_SIZE + 6 });
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => w.call('POST', 'email/continue', { body: { id: s.data.id } })));
  assert.deepEqual([a, b, c].map((r) => r.status), [200, 200, 200]);
  assert.equal(a.data.batch.taken + b.data.batch.taken + c.data.batch.taken, 2 * BATCH_SIZE + 6);
  const per = new Map();
  for (const m of w.sender.sent) per.set(m.to, (per.get(m.to) || 0) + 1);
  assert.equal(per.size, 2 * BATCH_SIZE + 6);
  assert.ok([...per.values()].every((n) => n === 1), 'nobody gets it twice');
  const last = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(last.data.left, 0);
});

test('a batch that died leaves its emails claimed; after five minutes they are taken again, with the same key', async () => {
  const w = world();
  const s = await send(w);
  const dead = await w.store.takeEmail(w.owner.id, s.data.id, BATCH_SIZE); // taken, then the function died
  assert.equal(dead.items.length, 3);
  const early = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(early.data.batch.taken, 0);
  assert.equal(early.data.busy_elsewhere, true, 'another tab may be sending them');
  w.clock.t += STALE_MS + 1000;
  const late = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(late.data.batch.sent, 3);
  assert.deepEqual(w.sender.sent.map((m) => m.idempotencyKey).sort(), dead.items.map((i) => i.idempotency_key).sort());
});

test('a sign-up removed or no longer unpaid after the message was saved is not emailed', async () => {
  const w = world();
  const s = await send(w, { audience: 'unpaid', expected_count: 2 });
  w.store.remove(w.dee);
  w.ruiz.payment_status = 'paid';
  const c = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(c.data.batch.sent, 0);
  assert.equal(c.data.batch.not_sent, 2);
  assert.equal(w.sender.sent.length, 0);
  const d = await w.call('GET', `email?id=${s.data.id}`);
  assert.deepEqual(d.data.email.recipients.map((r) => r.reason).sort(), ['no_longer_unpaid', 'signup_removed']);
});

// ---------------------------------------------------------------- failures, quota, stop and retry

test('a quota stops the batch, the rest stay queued, and the answer says when to go on', async () => {
  const w = world();
  for (let i = 0; i < 4; i++) w.store.addSignup(w.dec19, `q${i}@mail.net`, [[`Q ${i}`, 'adult']]);
  const s = await send(w, { expected_count: 7 });
  w.sender.script.set('kim@mail.net', [{ reason: 'daily_quota_exceeded', http: 429 }]);
  const c = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(c.data.batch.quota, 'daily_quota_exceeded');
  assert.equal(c.data.batch.resume_at, '2026-12-11T00:00:00.000Z', 'midnight UTC: 7:00 PM in New York');
  assert.equal(c.data.batch.sent, 2);
  assert.equal(c.data.left, 5);
  assert.equal(c.data.email.counts.quota, 'daily_quota_exceeded');
  assert.equal(c.data.email.unfinished, true);
  const h = await w.call('GET', 'emails');
  assert.equal(h.data.unfinished.length, 1, 'it waits at the top of the history');
  w.clock.t = Date.parse('2026-12-11T00:01:00Z');
  const next = await sendAll(w, s.data.id);
  assert.equal(next.data.left, 0);
  assert.equal(w.sender.sent.length, 7);
});

test('a monthly quota has no time to go on', async () => {
  const w = world();
  const s = await send(w);
  w.sender.script.set('ana@family.org', { reason: 'monthly_quota_exceeded', http: 429 });
  const c = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(c.data.batch.quota, 'monthly_quota_exceeded');
  assert.equal(c.data.batch.resume_at, null);
  assert.equal(c.data.left, 3);
});

test('a rate limit asks the page to wait, and nothing is lost', async () => {
  const w = world();
  const s = await send(w);
  w.sender.script.set('dee@mail.net', [{ reason: 'rate_limit_exceeded', http: 429 }]);
  const c = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(c.data.batch.wait_ms, 1500);
  const done = await sendAll(w, s.data.id);
  assert.equal(done.data.left, 0);
  assert.equal(w.sender.sent.length, 3);
});

test('stop: everyone still queued is not sent, and a stopped message sends no more', async () => {
  const w = world();
  const s = await send(w);
  const st = await w.call('POST', 'email/stop', { body: { id: s.data.id } });
  assert.equal(st.data.stopped, 3);
  assert.equal(st.data.email.counts.not_sent, 3);
  const c = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(c.data.batch.taken, 0);
  assert.equal(w.sender.sent.length, 0);
  const d = await w.call('GET', `email?id=${s.data.id}`);
  assert.ok(d.data.email.recipients.every((r) => r.status === 'skipped' && r.reason === 'stopped'));
  assert.equal(d.data.email.stopped_by, 'Sasha');
  const twice = await w.call('POST', 'email/stop', { body: { id: s.data.id } });
  assert.equal(twice.data.changed, false);
  assert.deepEqual(w.store.auditRows.map((a) => a.action), ['email_queued', 'email_stopped']);
});

test('stop works with email off', async () => {
  const w = world();
  const s = await send(w);
  w.deps.env = {};
  const st = await w.call('POST', 'email/stop', { body: { id: s.data.id } });
  assert.equal(st.status, 200);
  assert.equal(st.data.stopped, 3);
});

test('a stop pressed in another tab during a batch ends that batch after the email in hand', async () => {
  const w = world();
  for (let i = 0; i < 4; i++) w.store.addSignup(w.dec19, `s${i}@mail.net`, [[`S ${i}`, 'adult']]);
  const s = await send(w, { expected_count: 7 });
  const real = w.sender.fn;
  let n = 0;
  w.deps.sendEmail = async (m, d) => {
    if (++n === 2) await w.store.stopEmail(w.owner.id, s.data.id);
    return real(m, d);
  };
  const c = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(c.data.batch.stopped, true);
  assert.equal(c.data.batch.sent, 2, 'the email in hand when the stop came still counts as sent');
  assert.equal(w.sender.sent.length, 2);
  assert.equal(c.data.left, 0);
  assert.equal(c.data.email.counts.not_sent, 5);
});

test('retry puts back only failures that can work, and resends only them', async () => {
  const w = world();
  const s = await send(w);
  w.sender.script.set('dee@mail.net', [{ reason: 'internal_server_error', http: 500 }]);
  w.sender.script.set('kim@mail.net', [{ reason: 'validation_error', http: 422 }]);
  const c = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.deepEqual([c.data.batch.sent, c.data.batch.failed], [1, 2]);
  assert.equal(c.data.email.counts.retryable, 1);
  const d = await w.call('GET', `email?id=${s.data.id}`);
  assert.deepEqual(d.data.email.recipients.filter((r) => r.status === 'failed').map((r) => [r.email, r.final]).sort(),
    [['dee@mail.net', false], ['kim@mail.net', true]]);
  const r = await w.call('POST', 'email/retry', { body: { id: s.data.id } });
  assert.equal(r.data.requeued, 1);
  const again = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(again.data.batch.sent, 1);
  assert.deepEqual(w.sender.sent.map((m) => m.to).sort(), ['ana@family.org', 'dee@mail.net']);
  const none = await w.call('POST', 'email/retry', { body: { id: s.data.id } });
  assert.equal(none.data.requeued, 0);
  assert.equal(none.data.changed, false);
});

test('a key Resend already accepted is recorded as sent, not failed', async () => {
  const w = world();
  const s = await send(w);
  const t = await w.store.takeEmail(w.owner.id, s.data.id, 1);
  await w.sender.fn({ to: t.items[0].email, idempotencyKey: t.items[0].idempotency_key, kind: 'event_message' }, { record: async () => {} });
  w.clock.t += STALE_MS + 1000; // that batch died after Resend took the email
  const c = await w.call('POST', 'email/continue', { body: { id: s.data.id } });
  assert.equal(c.data.batch.sent, 3);
  assert.equal(w.sender.sent.length, 3, 'still one email per address');
  const d = await w.call('GET', `email?id=${s.data.id}`);
  assert.deepEqual(d.data.email.recipients.filter((r) => r.reason === 'already_sent').length, 1);
});

// ---------------------------------------------------------------- the test email

test('send a test to me: the owner\'s own address, "Test:" before the subject, and never anyone else', async () => {
  const w = world();
  const body = msg({ request_id: uuid(), include_pass: true });
  const r = await w.call('POST', 'email/test', { body: { ...body, to: 'someone@else.org', email: 'x@y.org' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.to, 'sasha@sunset-circuit.com');
  assert.equal(r.data.status, 'sent');
  assert.equal(w.sender.sent.length, 1);
  const m = w.sender.sent[0];
  assert.equal(m.to, 'sasha@sunset-circuit.com');
  assert.equal(m.subject, 'Test: Parking on Saturday');
  assert.ok(m.text.includes('Pass SC-2345-6789-AAA0'), 'as the first recipient gets it');
  const again = await w.call('POST', 'email/test', { body });
  assert.equal(again.data.replayed, true);
  assert.equal(w.sender.sent.length, 1);
  assert.deepEqual(w.store.auditRows.map((a) => a.action), ['email_test']);
  nothingPersonal(w);
});

test('a test that hits the quota says so at once, and stays failed', async () => {
  const w = world();
  w.sender.script.set('sasha@sunset-circuit.com', { reason: 'daily_quota_exceeded', http: 429 });
  const r = await w.call('POST', 'email/test', { body: msg({ request_id: uuid() }) });
  assert.equal(r.data.status, 'failed');
  assert.equal(r.data.reason, 'daily_quota_exceeded');
  assert.equal(w.store.recips[0].status, 'failed');
});

// ---------------------------------------------------------------- the waiting passes

test('the waiting passes go in batches, test addresses apart, and the overview count follows', async () => {
  const w = world();
  for (let i = 0; i < BATCH_SIZE + 2; i++) w.store.addSignup(w.dec19, `w${i}@mail.net`, [[`W ${i}`, 'adult']]);
  const before = await w.store.passWaiting(null);
  assert.deepEqual(before, { waiting: BATCH_SIZE + 6, test_addresses: 1 });
  const a = await w.call('POST', 'passes/send', { body: {} });
  assert.equal(a.status, 200);
  assert.equal(a.data.batch.sent, BATCH_SIZE);
  assert.equal(a.data.left, 6);
  assert.deepEqual(a.data.pass_emails, { waiting: 6, test_addresses: 1, undeliverable: 0 });
  const b = await w.call('POST', 'passes/send', { body: { after: a.data.after } });
  assert.equal(b.data.batch.sent, 6);
  assert.equal(b.data.left, 0);
  assert.deepEqual(b.data.pass_emails, { waiting: 0, test_addresses: 1, undeliverable: 0 }, 'the real number reaches zero');
  assert.equal(w.sender.to('qa@example.com').length, 0);
  assert.equal(w.sender.to('old@mail.net').length, 0, 'a past event is not a waiting pass');
  for (const m of w.sender.sent) {
    assert.match(m.idempotencyKey, /^pass\/[0-9a-f-]{36}$/, 'the same key as the sign-up and the script');
    assert.ok(m.text.includes('One scan checks you in.') || m.text.includes('One scan checks in all'));
  }
  assert.equal(w.store.auditRows.filter((x) => x.action === 'passes_batch').length, 2);
  nothingPersonal(w);
});

test('a pass the quota held back is taken again by the next batch', async () => {
  const w = world();
  w.sender.script.set('dee@mail.net', [{ reason: 'daily_quota_exceeded', http: 429 }]);
  const a = await w.call('POST', 'passes/send', { body: { event: 'dec19' } });
  assert.equal(a.data.batch.quota, 'daily_quota_exceeded');
  assert.equal(a.data.batch.sent, 2);
  assert.equal(a.data.left, 2, 'Dee and Kim wait');
  w.clock.t = Date.parse('2026-12-11T00:01:00Z');
  const b = await w.call('POST', 'passes/send', { body: { event: 'dec19', after: a.data.after } });
  assert.equal(b.data.batch.sent, 2);
  assert.equal(w.store.sentPasses(w.dee.id), 1);
  assert.equal(b.data.pass_emails.waiting, 0);
});

test('two tabs sending the waiting passes send each once', async () => {
  const w = world();
  for (let i = 0; i < BATCH_SIZE; i++) w.store.addSignup(w.dec19, `t${i}@mail.net`, [[`T ${i}`, 'adult']]);
  await Promise.all([w.call('POST', 'passes/send', { body: {} }), w.call('POST', 'passes/send', { body: {} })]);
  await w.call('POST', 'passes/send', { body: {} });
  const per = new Map();
  for (const m of w.sender.sent) per.set(m.to, (per.get(m.to) || 0) + 1);
  assert.equal(per.size, BATCH_SIZE + 4);
  assert.ok([...per.values()].every((n) => n === 1));
});

// ---------------------------------------------------------------- a pass again

test('a pass again: a double tap sends one, a second press within a minute is refused, and later it goes', async () => {
  const w = world();
  const body = { registration_id: w.ruiz.id, request_id: uuid() };
  const [a, b] = await Promise.all([w.call('POST', 'pass/resend', { body }), w.call('POST', 'pass/resend', { body })]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  assert.equal(w.sender.sent.length, 1);
  assert.equal([a.data.replayed, b.data.replayed].filter(Boolean).length, 1);
  assert.match(w.sender.sent[0].idempotencyKey, new RegExp(`^pass/${w.ruiz.id}/${body.request_id}$`));

  w.clock.t += 20_000;
  const soon = await w.call('POST', 'pass/resend', { body: { registration_id: w.ruiz.id, request_id: uuid() } });
  assert.equal(soon.status, 409);
  assert.equal(soon.code, 'too_soon');
  assert.ok(soon.data.retry_after > 0 && soon.data.retry_after <= 60);
  assert.equal(w.sender.sent.length, 1);

  w.clock.t += 60_000;
  const later = await w.call('POST', 'pass/resend', { body: { registration_id: w.ruiz.id, request_id: uuid() } });
  assert.equal(later.data.status, 'sent');
  assert.equal(w.sender.sent.length, 2);
  assert.deepEqual(w.store.auditRows.map((x) => x.action), ['pass_resent', 'pass_resent']);
  nothingPersonal(w);
});

test('a pass again goes to the address as it is now, and the event screen says how the pass went', async () => {
  const w = world();
  const first = await w.call('GET', 'event?slug=dec19');
  assert.equal(first.data.registrations.find((r) => r.id === w.dee.id).pass_email, null, 'never tried');
  await w.call('POST', 'pass/resend', { body: { registration_id: w.dee.id, request_id: uuid() } });
  w.dee.contact_email = 'dee@new.net';
  const ev = await w.call('GET', 'event?slug=dec19');
  const pe = ev.data.registrations.find((r) => r.id === w.dee.id).pass_email;
  assert.equal(pe.status, 'sent');
  assert.equal(pe.sent_to_current, false, 'the screen offers "Send the pass to the new address"');
  assert.equal(ev.data.email.configured, true);
  w.clock.t += 61_000;
  await w.call('POST', 'pass/resend', { body: { registration_id: w.dee.id, request_id: uuid() } });
  assert.equal(w.sender.to('dee@new.net').length, 1);
});

test('a pass again: a request_id used for another sign-up, a sign-up that is gone, and a bad body', async () => {
  const w = world();
  const req = uuid();
  await w.call('POST', 'pass/resend', { body: { registration_id: w.dee.id, request_id: req } });
  const clash = await w.call('POST', 'pass/resend', { body: { registration_id: w.kim.id, request_id: req } });
  assert.equal(clash.code, 'request_conflict');
  const gone = await w.call('POST', 'pass/resend', { body: { registration_id: uuid(), request_id: uuid() } });
  assert.equal(gone.status, 404);
  const bad = await w.call('POST', 'pass/resend', { body: { registration_id: w.kim.id } });
  assert.equal(bad.status, 400);
  assert.equal(bad.field, 'request_id');
});

// ---------------------------------------------------------------- history

test('history: newest first, a kind filter, who sent it or Automatic, and one email in full', async () => {
  const w = world();
  // A pass the site emailed by itself at sign-up has no sender: the history says Automatic.
  w.store.logs.push({ id: uuid(), created_at: new Date(w.clock.t).toISOString(), kind: 'pass', event_id: w.dec19.id, subject: 'Your pass', sent_by: null });
  w.clock.t += 1000;
  const s = await send(w);
  await sendAll(w, s.data.id);
  w.clock.t += 61_000;
  await w.call('POST', 'passes/send', { body: {} });
  const all = await w.call('GET', 'emails');
  assert.equal(all.status, 200);
  assert.equal(all.data.emails[0].kind, 'pass');
  assert.equal(all.data.emails[0].sent_by, 'Sasha', 'waiting passes sent from the portal name who sent them');
  assert.equal(all.data.emails.at(-1).sent_by, null, 'a pass sent at sign-up is Automatic');
  assert.equal(all.data.emails.at(-2).kind, 'event_message');
  assert.equal(all.data.emails.at(-2).sent_by, 'Sasha');
  assert.equal(all.data.next, null);
  const only = await w.call('GET', 'emails?kind=event_message');
  assert.deepEqual(only.data.emails.map((e) => e.id), [s.data.id]);
  const bad = await w.call('GET', 'emails?kind=newsletter');
  assert.equal(bad.status, 400);
  const d = await w.call('GET', `email?id=${s.data.id}`);
  assert.equal(d.data.email.subject, 'Parking on Saturday');
  assert.equal(d.data.email.body, 'Park at lot B.');
  assert.equal(d.data.email.recipients.length, 3);
  assert.ok(d.data.email.recipients.every((r) => r.status === 'sent' && r.at));
  const missing = await w.call('GET', `email?id=${uuid()}`);
  assert.equal(missing.status, 404);
});

test('history pages 50 at a time', async () => {
  const w = world();
  for (let i = 0; i < 53; i++) {
    w.clock.t += 1000;
    w.store.logs.push({ id: uuid(), created_at: new Date(w.clock.t).toISOString(), kind: 'team_notice', event_id: null, subject: `n${i}`, sent_by: null });
  }
  const a = await w.call('GET', 'emails');
  assert.equal(a.data.emails.length, 50);
  assert.ok(a.data.next);
  const b = await w.call('GET', `emails?before=${encodeURIComponent(a.data.next)}`);
  assert.equal(b.data.emails.length, 3);
  assert.equal(b.data.next, null);
});

// ---------------------------------------------------------------- the sender's record

test('lib/email.js hands the HTTP status to record(), and the result keeps its shape', async () => {
  const { sendEmail } = await import('../lib/email.js');
  const entries = [];
  const fetch = async () => new Response(JSON.stringify({ name: 'validation_error', message: 'bad' }), { status: 422, headers: { 'content-type': 'application/json' } });
  const r = await sendEmail(
    { kind: 'event_message', to: 'ana@family.org', subject: 's', text: 't', html: '<p>t</p>', idempotencyKey: 'entrants/a/b' },
    { config: { configured: true, apiKey: 're_x', from: 'Sunset Circuit <passes@sunset-circuit.com>' }, fetch, log: { info() {}, warn() {}, error() {} }, sleep: async () => {}, record: async (e) => entries.push(e) },
  );
  assert.deepEqual(Object.keys(r).sort(), ['id', 'reason', 'status']);
  assert.equal(r.status, 'failed');
  assert.equal(entries[0].httpStatus, 422);
});

// ---------------------------------------------------------------- pay links (step 7)

const PAYPAL_ON = { ...ON, PAYPAL_CLIENT_ID: 'AXid', PAYPAL_CLIENT_SECRET: 'ELsecret', PAYPAL_ENV: 'sandbox', SITE_URL: 'https://suncirc-git-step-7.vercel.app' };
const tokenOf = (id) => id.replace(/-/g, '').padEnd(64, 'a');

// pay_tokens: { <registration id>: <pay token> }. The SQL leaves out sign-ups that owe nothing; this one answers for
// every id, so the email's own check (payLinkFor) is what keeps a paid sign-up's link out.
function withTokens(w) {
  w.store.tokenCalls = [];
  w.store.payTokens = async (ids) => {
    w.store.tokenCalls.push(ids);
    return Object.fromEntries(ids.filter((id) => w.store.regs.some((r) => r.id === id)).map((id) => [id, tokenOf(id)]));
  };
  return w;
}

test('pay links: a pass again and the waiting passes carry "Pay now online" for an unpaid sign-up, only with PayPal and SITE_URL set', async () => {
  const w = withTokens(world({ env: PAYPAL_ON }));
  await w.call('POST', 'pass/resend', { body: { registration_id: w.dee.id, request_id: uuid() } });
  const mail = w.sender.to('dee@mail.net')[0];
  const link = `https://suncirc-git-step-7.vercel.app/pay#${tokenOf(w.dee.id)}`;
  assert.ok(mail.text.includes(`Pay now online: ${link}`), 'the text has the whole link');
  assert.ok(mail.html.includes(`href="${link}"`), 'the html links it');

  await w.call('POST', 'pass/resend', { body: { registration_id: w.kim.id, request_id: uuid() } });
  assert.ok(!w.sender.to('kim@mail.net')[0].text.includes('Pay now online'), 'a paid sign-up has no pay link');

  const r = await w.call('POST', 'passes/send', { body: { event: 'dec19' } });
  assert.equal(r.status, 200);
  const ana = w.sender.to('ana@family.org').find((m) => m.text.includes(w.ruiz.pass_code));
  assert.ok(ana.text.includes(`/pay#${tokenOf(w.ruiz.id)}`), 'each pass has its own sign-up\'s link');
  assert.ok(w.lines.every((l) => !l.includes(tokenOf(w.dee.id)) && !l.includes('/pay#')), 'no pay link is logged');

  for (const env of [ON, { ...PAYPAL_ON, SITE_URL: '' }, { ...PAYPAL_ON, PAYPAL_ENV: 'test' }]) {
    const off = withTokens(world({ env }));
    await off.call('POST', 'pass/resend', { body: { registration_id: off.dee.id, request_id: uuid() } });
    assert.equal(off.sender.to('dee@mail.net').length, 1);
    assert.ok(!off.sender.to('dee@mail.net')[0].text.includes('Pay now online'), 'no link without PayPal and SITE_URL');
    assert.equal(off.store.tokenCalls.length, 0, 'the tokens are not even read');
  }
});

test('pay links: a message with the pass shows each unpaid sign-up\'s link to its own address, the preview included', async () => {
  const w = withTokens(world({ env: PAYPAL_ON }));
  const p = await w.call('POST', 'email/preview', { body: msg({ include_pass: true }) });
  assert.equal(p.status, 200);
  const s = await send(w, { include_pass: true });
  assert.equal(s.status, 200);
  await sendAll(w, s.data.id);
  const ana = w.sender.to('ana@family.org')[0];
  assert.ok(ana.text.includes(`/pay#${tokenOf(w.ruiz.id)}`), 'the unpaid sign-up on the shared address has its link');
  assert.ok(!ana.text.includes(tokenOf(w.ruiz2.id)), 'the paid one on the same address has none');
  assert.ok(!w.sender.to('dee@mail.net')[0].text.includes(tokenOf(w.ruiz.id)), 'nobody sees another sign-up\'s link');
  assert.ok(!w.sender.to('kim@mail.net')[0].text.includes('Pay now online'));

  const plain = withTokens(world({ env: PAYPAL_ON }));
  const t = await send(plain, { include_pass: false });
  await sendAll(plain, t.data.id);
  assert.ok(plain.sender.sent.every((m) => !m.text.includes('Pay now online')), 'without the pass, no link');
});
