// Step 8's portal routes end to end, with no network and no database: handleAdmin runs against a small in-memory Auth
// and an in-memory store that applies the rules of supabase/migrations/0008_events_results.sql (through the same pure
// rules in lib/admin/events.js and lib/challenges.js), with a lock per event like the row lock there, so two phones at
// once can be tested. The database functions themselves are checked against Postgres separately (see the PR).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES, CHANGED_ELSEWHERE } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { eventUpdateRules, eventDeleteRule, feeRule } from '../lib/admin/events.js';
import { better, isValue } from '../lib/challenges.js';
import { nyDate } from '../lib/admin/entrants.js';

const SITE = 'https://suncirc-git-step-8.vercel.app';
const START = Date.parse('2026-12-19T21:00:00Z'); // 4:00 PM in New York, on the day of dec19
let ids = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tick = () => new Promise((r) => setImmediate(r));

// ---------------------------------------------------------------- a small Auth: a token names its user

function makeAuth() {
  const users = new Map();
  return {
    users,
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

// ---------------------------------------------------------------- a store with the 0008 rules

function makeStore(clock) {
  const staff = [];
  const events = [];
  const results = [];
  const records = [];
  const messages = [];
  const people = []; // { event_id, full_name, checked_in }
  const auditRows = [];
  const calls = [];
  const locks = new Map();
  const iso = () => new Date(clock.now()).toISOString();
  const today = () => nyDate(new Date(clock.now()));
  const raise = (code, details) => { throw Object.assign(new Error(code), { code: 'P0001', message: code, details }); };
  const nameOf = (id) => staff.find((s) => s.id === id)?.display_name ?? null;
  const audit = (staffId, action, targetType, targetId, details) => auditRows.push({ staffId, action, targetType, targetId, details });

  // One change at a time per event, like SELECT ... FOR UPDATE / FOR SHARE on its row.
  async function locked(key, fn) {
    const before = locks.get(key) || Promise.resolve();
    let release;
    const mine = new Promise((r) => { release = r; });
    locks.set(key, before.then(() => mine));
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
  const bySlug = (slug) => events.find((e) => e.slug === slug) || raise('event_not_found');
  const regsOf = (e) => people.filter((p) => p.event_id === e.id).length ? new Set(people.filter((p) => p.event_id === e.id).map((p) => p.reg)).size : 0;
  const goingOf = (e) => people.filter((p) => p.event_id === e.id).length;
  const resultsOf = (e) => results.filter((r) => r.event_id === e.id);
  const openClaims = (e) => messages.filter((m) => m.kind === 'claim' && m.event_id === e.id && m.status !== 'done');

  function eventJson(e) {
    return {
      ...e,
      can_delete: e.status === 'draft' && !regsOf(e) && !messages.some((m) => m.event_id === e.id) && !resultsOf(e).length,
    };
  }
  function summary(e) {
    const by = {};
    for (const r of resultsOf(e)) by[r.challenge] = (by[r.challenge] || 0) + 1;
    return { count: resultsOf(e).length, by_challenge: by, published_at: e.results_published_at, published_by: nameOf(e.results_published_by), open_claims: openClaims(e).length };
  }
  function recordsJson() {
    return records.map((r) => ({ ...r, event: events.find((e) => e.id === r.event_id)?.slug ?? null, set_by: nameOf(r.set_by) }));
  }
  function screen(e) {
    const short = (n) => { const w = n.trim().split(/\s+/); return w.length > 1 ? `${w[0]} ${w[w.length - 1][0]}.` : w[0]; };
    const names = [...people.filter((p) => p.event_id === e.id && p.checked_in).map((p) => short(p.full_name)), ...resultsOf(e).filter((r) => r.name).map((r) => r.name)];
    const seen = new Set();
    return {
      today: today(),
      event: { id: e.id, slug: e.slug, name: e.name, status: e.status, event_date: e.event_date, challenges: e.challenges, results_published_at: e.results_published_at, results_published_by: nameOf(e.results_published_by), episode: e.episode ?? null },
      results: resultsOf(e).map((r) => ({ ...r, entered_by: nameOf(r.entered_by), changed_by: nameOf(r.changed_by) })),
      claims: openClaims(e).map((m) => ({ id: m.id, created_at: m.created_at, status: m.status, name: m.from_name, ...m.details })),
      records: recordsJson(),
      suggestions: names.filter((n) => { const k = n.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).sort(),
    };
  }
  const nameTaken = (e, challenge, name, notId) => name != null
    && results.some((r) => r.event_id === e.id && r.challenge === challenge && r.id !== notId && r.name != null && r.name.toLowerCase() === name.toLowerCase());
  const nextStamp = (old) => new Date(Math.max(clock.now(), Date.parse(old) + 1)).toISOString();

  return {
    staff, events, resultRows: results, records, messages, people, auditRows, calls,
    addStaff(user, name, role) {
      const row = { id: uuid(), user_id: user.id, email: user.email, display_name: name, role, active: true, must_change_password: false, last_seen_at: null, created_at: iso() };
      staff.push(row);
      return row;
    },
    addEvent(slug, over = {}) {
      const e = {
        id: uuid(), slug, name: 'December Circuit', status: 'open', kind: 'paid', event_date: '2026-12-19',
        checkin_time: '15:30:00', start_time: '16:00:00', sunset_time: '17:29:00', venue: 'Oceanfront Park', address: '429 1st St S',
        city: 'Jacksonville Beach', fee_adult_cents: 2000, fee_youth_cents: 1000, capacity: 80, host_fee_cents: null, host_up_to: null,
        challenges: ['run', 'pushups', 'squats', 'plank'], schedule: [], updated_at: '2026-12-01T12:00:00.000Z',
        results_published_at: null, results_published_by: null, ...over,
      };
      events.push(e);
      return e;
    },
    addPeople(e, list) { const reg = uuid(); for (const [full_name, checked_in] of list) people.push({ event_id: e.id, reg, full_name, checked_in }); },
    addResult(e, challenge, name, value) {
      const r = { id: uuid(), event_id: e.id, challenge, name, value, entered_by: null, entered_at: iso(), changed_by: null, changed_at: null, request_id: uuid() };
      results.push(r);
      return r;
    },
    addClaim(result, name) {
      const e = events.find((x) => x.id === result.event_id);
      const m = { id: uuid(), kind: 'claim', status: 'new', event_id: e.id, from_name: name, created_at: iso(), details: { result_id: result.id, challenge: result.challenge, value: result.value } };
      messages.push(m);
      return m;
    },

    async staffByUserId(userId) { const s = staff.find((x) => x.user_id === userId); return s ? { ...s } : null; },
    async seen() {},
    async audit(staffId, action, targetType, targetId, details) { calls.push('audit'); audit(staffId, action, targetType, targetId, details); },
    async eventDetail(slug) {
      calls.push('eventDetail');
      const e = events.find((x) => x.slug === slug);
      if (!e) return null;
      return { today: today(), event: eventJson(e), results: summary(e), totals: { registrations: regsOf(e), people: goingOf(e) }, registrations: [] };
    },

    async createEvent(actorId, { slug, fields }) {
      calls.push('createEvent');
      actor(actorId, true);
      if (events.some((e) => e.slug === slug)) raise('slug_taken');
      const e = {
        id: uuid(), slug, status: 'draft', fee_adult_cents: 0, fee_youth_cents: 0, capacity: null, host_fee_cents: null, host_up_to: null,
        checkin_time: null, start_time: null, sunset_time: null, venue: null, address: null, city: null,
        challenges: ['run', 'pushups', 'squats', 'plank'], schedule: [], ...fields, updated_at: iso(), results_published_at: null, results_published_by: null,
      };
      const rule = feeRule(e);
      if (rule) raise(rule.code);
      events.push(e);
      audit(actorId, 'event_created', 'event', e.id, { event: slug, fields: Object.keys(fields).sort(), challenges: e.challenges, schedule_lines: e.schedule.length });
      return { event: eventJson(e) };
    },
    async updateEvent(actorId, { slug, updatedAt, fields }) {
      calls.push('updateEvent');
      actor(actorId, true);
      const e0 = bySlug(slug);
      return locked(e0.id, () => {
        const e = bySlug(slug);
        const res = eventUpdateRules(e, { updatedAt, fields }, {
          today: today(), registrations: regsOf(e), going: goingOf(e), resultChallenges: resultsOf(e).map((r) => r.challenge),
        });
        if (res.changedElsewhere) return { changed: false, changed_elsewhere: true, event: eventJson(e), warnings: [] };
        if (res.error) raise(res.error.code, res.error.detail);
        if (!res.changed.length) return { changed: false, event: eventJson(e), warnings: [] };
        const from = e.status;
        for (const k of res.changed) e[k] = res.after[k];
        e.updated_at = nextStamp(e.updated_at);
        audit(actorId, 'event_updated', 'event', e.id, { event: slug, fields: res.changed, ...(res.changed.includes('status') ? { status_from: from, status_to: e.status } : {}) });
        return { changed: true, fields: res.changed, event: eventJson(e), warnings: res.warnings };
      });
    },
    async deleteEvent(actorId, slug) {
      calls.push('deleteEvent');
      actor(actorId, true);
      const e = bySlug(slug);
      const what = eventDeleteRule(e, { registrations: regsOf(e), messages: messages.filter((m) => m.event_id === e.id).length, results: resultsOf(e).length });
      if (what) raise('in_use', what);
      events.splice(events.indexOf(e), 1);
      audit(actorId, 'event_deleted', 'event', e.id, { event: slug });
      return { deleted: { id: e.id, slug } };
    },

    async results(slug) {
      calls.push('results');
      const e = events.find((x) => x.slug === slug);
      return e ? screen(e) : null;
    },
    async saveResult(actorId, { event, challenge, id, name, value, requestId }) {
      calls.push('saveResult');
      actor(actorId, false);
      const e0 = bySlug(event);
      return locked(e0.id, () => {
        const e = bySlug(event);
        if (today() < e.event_date) raise('not_yet');
        if (!e.challenges.includes(challenge)) raise('challenge_not_on_event');
        if (!isValue(challenge, value)) raise('invalid_result', 'value');
        if (id == null) {
          const old = results.find((r) => r.request_id === requestId);
          if (old) {
            if (old.event_id !== e.id || old.challenge !== challenge) raise('request_conflict');
            return { changed: false, replayed: true, result_id: old.id, results: screen(e) };
          }
          if (nameTaken(e, challenge, name)) raise('name_taken');
          const r = { id: uuid(), event_id: e.id, challenge, name, value, request_id: requestId, entered_by: actorId, entered_at: iso(), changed_by: null, changed_at: null };
          results.push(r);
          audit(actorId, 'result_added', 'result', r.id, { event: e.slug, event_id: e.id, challenge, named: name != null });
          return { changed: true, replayed: false, result_id: r.id, results: screen(e) };
        }
        const r = results.find((x) => x.id === id && x.event_id === e.id) || raise('result_not_found');
        const changed = [];
        if ((r.name ?? null) !== (name ?? null)) changed.push('name');
        if (r.value !== value) changed.push('value');
        if (r.challenge !== challenge) changed.push('challenge');
        if (!changed.length) return { changed: false, replayed: false, result_id: r.id, results: screen(e) };
        if (nameTaken(e, challenge, name, r.id)) raise('name_taken');
        Object.assign(r, { name, value, challenge, changed_by: actorId, changed_at: iso() });
        audit(actorId, 'result_changed', 'result', r.id, { event: e.slug, event_id: e.id, challenge, fields: changed, named: name != null });
        return { changed: true, replayed: false, result_id: r.id, results: screen(e) };
      });
    },
    async removeResult(actorId, id) {
      calls.push('removeResult');
      actor(actorId, false);
      const r0 = results.find((x) => x.id === id) || raise('result_not_found');
      return locked(r0.event_id, () => {
        const r = results.find((x) => x.id === id) || raise('result_not_found');
        const e = events.find((x) => x.id === r.event_id);
        let closed = 0;
        for (const m of messages) if (m.kind === 'claim' && m.status !== 'done' && m.details.result_id === r.id) { m.status = 'done'; closed++; }
        for (const rec of records) if (rec.result_id === r.id) rec.result_id = null;
        results.splice(results.indexOf(r), 1);
        audit(actorId, 'result_removed', 'result', r.id, { event: e.slug, event_id: e.id, challenge: r.challenge, named: r.name != null, claims_closed: closed });
        return { removed: r.id, claims_closed: closed, results: screen(e) };
      });
    },
    async publishResults(actorId, { event, published }) {
      calls.push('publishResults');
      const who = actor(actorId, false);
      const e0 = bySlug(event);
      return locked(e0.id, () => {
        const e = bySlug(event);
        if (!published) {
          if (who.role !== 'owner') raise('owner_only');
          if (!e.results_published_at) return { changed: false, results: screen(e) };
          e.results_published_at = null;
          e.results_published_by = null;
          audit(actorId, 'results_unpublished', 'event', e.id, { event: e.slug, results: resultsOf(e).length });
          return { changed: true, results: screen(e) };
        }
        if (e.status === 'draft') raise('event_draft');
        if (today() < e.event_date) raise('not_yet');
        if (!resultsOf(e).length) raise('no_results');
        if (e.results_published_at) return { changed: false, results: screen(e) };
        e.results_published_at = iso();
        e.results_published_by = actorId;
        audit(actorId, 'results_published', 'event', e.id, { event: e.slug, results: resultsOf(e).length });
        return { changed: true, results: screen(e) };
      });
    },
    // step 41 (0019_episodes.sql)
    async setEpisode(actorId, { event, title, url }) {
      calls.push('setEpisode');
      actor(actorId, false);
      const e = bySlug(event);
      const fields = [];
      if ((e.episode?.title ?? null) !== title) fields.push('title');
      if ((e.episode?.url ?? null) !== url) fields.push('url');
      if (!fields.length) return { changed: false, results: screen(e) };
      e.episode = url ? { title, url } : null;
      audit(actorId, url ? 'episode_set' : 'episode_removed', 'event', e.id, { event: e.slug, fields });
      return { changed: true, results: screen(e) };
    },
    async setRecord(actorId, { resultId, challenge, name, value, date }) {
      calls.push('setRecord');
      const who = actor(actorId, false);
      const current = (c) => records.find((x) => x.challenge === c);
      const put = (row) => {
        const old = current(row.challenge);
        if (old) Object.assign(old, row);
        else records.push({ id: uuid(), ...row });
      };
      if (resultId) {
        const r = results.find((x) => x.id === resultId) || raise('result_not_found');
        const e = events.find((x) => x.id === r.event_id);
        if (r.name == null) raise('unclaimed');
        if (!e.results_published_at || e.status === 'draft') raise('not_published');
        const old = current(r.challenge);
        if (old && old.result_id === r.id) return { changed: false, records: recordsJson() };
        if (old && !better(r.challenge, r.value, old.value)) raise('not_a_record');
        put({ challenge: r.challenge, name: r.name, value: r.value, record_date: e.event_date, event_id: e.id, result_id: r.id, set_by: actorId, set_at: iso() });
        audit(actorId, 'record_set', 'record', r.id, { challenge: r.challenge, by_hand: false, result_id: r.id, event_id: e.id });
        return { changed: true, records: recordsJson() };
      }
      if (who.role !== 'owner') raise('owner_only');
      if (date > today()) raise('invalid_record', 'date');
      put({ challenge, name, value, record_date: date, event_id: null, result_id: null, set_by: actorId, set_at: iso() });
      audit(actorId, 'record_set', 'record', null, { challenge, by_hand: true, result_id: null, event_id: null });
      return { changed: true, records: recordsJson() };
    },
    async assignClaim(actorId, id) {
      calls.push('assignClaim');
      actor(actorId, false);
      const m0 = messages.find((x) => x.id === id && x.kind === 'claim') || raise('message_not_found');
      const r0 = results.find((x) => x.id === m0.details.result_id) || raise('result_not_found');
      return locked(r0.event_id, () => {
        const m = messages.find((x) => x.id === id);
        const r = results.find((x) => x.id === m.details.result_id) || raise('result_not_found');
        const e = events.find((x) => x.id === r.event_id);
        if (m.status === 'done') raise('claim_closed');
        if (r.name != null) raise('claimed');
        if (nameTaken(e, r.challenge, m.from_name, r.id)) raise('name_taken');
        Object.assign(r, { name: m.from_name, changed_by: actorId, changed_at: iso() });
        m.status = 'done';
        let others = 0;
        for (const x of messages) if (x.kind === 'claim' && x.status !== 'done' && x.details.result_id === r.id) { x.status = 'done'; others++; }
        audit(actorId, 'claim_assigned', 'message', m.id, { event: e.slug, event_id: e.id, challenge: r.challenge, result_id: r.id, other_claims_closed: others });
        return { changed: true, event: e.slug, result_id: r.id, other_claims_closed: others, results: screen(e) };
      });
    },
    async dismissClaim(actorId, id) {
      calls.push('dismissClaim');
      actor(actorId, false);
      const m = messages.find((x) => x.id === id && x.kind === 'claim') || raise('message_not_found');
      const e = events.find((x) => x.id === m.event_id);
      if (m.status === 'done') return { changed: false, event: e.slug };
      m.status = 'done';
      audit(actorId, 'claim_dismissed', 'message', m.id, { event: e.slug, event_id: e.id, challenge: m.details.challenge, result_id: m.details.result_id });
      return { changed: true, event: e.slug };
    },
  };
}

// ---------------------------------------------------------------- a world to run requests in

function world() {
  const clock = { t: START, now() { return this.t; } };
  const auth = makeAuth();
  const store = makeStore(clock);
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const cleared = [];
  const deps = {
    auth, store, env: {}, log: { info: say, warn: say, error: say },
    limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }),
    now: () => clock.now(), pick: undefined,
    purgeTag: async (tag) => { cleared.push(tag); },
  };
  const sashaUser = auth.addUser('sasha@example.com');
  const joUser = auth.addUser('jo@example.com');
  const owner = store.addStaff(sashaUser, 'Sasha', 'owner');
  const staffer = store.addStaff(joUser, 'Jo', 'staff');

  const dec19 = store.addEvent('dec19');
  const tampa = store.addEvent('tampa', { name: 'Tampa', kind: 'hosted', status: 'closed', event_date: '2027-04-10', fee_adult_cents: 0, fee_youth_cents: 0, host_fee_cents: 180000, host_up_to: 150, capacity: 150 });
  const oct14 = store.addEvent('oct14', { name: 'October Circuit', status: 'past', kind: 'free', event_date: '2026-10-14', fee_adult_cents: 0, fee_youth_cents: 0 });
  store.addPeople(dec19, [['Ben Smith', true], ['Carla Diaz', true], ['Dana Lee', false]]);

  async function call(method, route, { body, as = 'owner', origin = SITE } = {}) {
    const [name, query] = route.split('?');
    const url = `${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`;
    const h = new Headers();
    if (as) h.set('cookie', `${ACCESS_COOKIE}=${encodeURIComponent(as === 'owner' ? sashaUser.token : joUser.token)}`);
    if (method === 'POST') { h.set('origin', origin); h.set('content-type', 'application/json'); }
    const res = await handleAdmin(new Request(url, { method, headers: h, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store', `${method} ${route} must say no-store`);
    const text = await res.text();
    const data = JSON.parse(text);
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, field: data?.error?.field, text };
  }

  let n = 0;
  const rid = () => `11111111-1111-4111-8111-${String(++n).padStart(12, '0')}`;
  const save = (body, as = 'owner') => call('POST', 'results/save', { as, body: { event: 'dec19', request_id: rid(), ...body } });

  return { clock, store, lines, cleared, deps, call, save, rid, owner, staffer, dec19, tampa, oct14 };
}

const STEP8 = {
  'POST event/create': ['owner'],
  'POST event/update': ['owner'],
  'POST event/delete': ['owner'],
  'GET results': ['owner', 'staff'],
  'POST results/save': ['owner', 'staff'],
  'POST results/remove': ['owner', 'staff'],
  'POST results/publish': ['owner', 'staff'],
  'POST results/episode': ['owner', 'staff'],
  'POST record/set': ['owner', 'staff'],
  'POST claims/assign': ['owner', 'staff'],
  'POST claims/dismiss': ['owner', 'staff'],
};

// ---------------------------------------------------------------- access

test('the ten new routes and step 41\'s: event changes are for owners; results, records and claims for anyone on the team', () => {
  for (const [key, roles] of Object.entries(STEP8)) {
    assert.ok(ROUTES[key], key);
    assert.deepEqual(ROUTES[key].roles, roles, key);
    assert.equal(ROUTES[key].access, 'signed_in', key);
    assert.ok(!ROUTES[key].duringPasswordChange, `${key} waits for a new password`);
  }
});

test('signed out: every new route answers 401 and reaches no data', async () => {
  const w = world();
  for (const key of Object.keys(STEP8)) {
    const [method, route] = key.split(' ');
    const r = await w.call(method, `${route}?event=dec19`, { as: null, body: { slug: 'dec19', event: 'dec19' } });
    assert.equal(r.status, 401, key);
    assert.equal(r.code, 'signed_out', key);
  }
  assert.deepEqual(w.store.calls, []);
});

test('staff cannot create, edit or delete events, take results down or set a record by hand; nothing changes', async () => {
  const w = world();
  w.store.addResult(w.dec19, 'run', 'Ben S.', 80);
  w.dec19.results_published_at = '2026-12-19T22:00:00.000Z';
  const tries = [
    ['POST', 'event/create', { slug: 'jan16', name: 'January', event_date: '2027-01-16', kind: 'free' }],
    ['POST', 'event/update', { slug: 'dec19', updated_at: w.dec19.updated_at, name: 'Changed' }],
    ['POST', 'event/delete', { slug: 'dec19' }],
    ['POST', 'results/publish', { event: 'dec19', published: false }],
    ['POST', 'record/set', { challenge: 'run', name: 'Jo', value: 50, date: '2026-12-01' }],
  ];
  for (const [method, route, body] of tries) {
    const r = await w.call(method, route, { as: 'staff', body });
    assert.equal(r.status, 403, route);
    assert.equal(r.code, 'forbidden', route);
  }
  assert.deepEqual(w.store.calls, [], 'refused before the database is asked');
  assert.equal(w.store.events.length, 3);
  assert.equal(w.dec19.name, 'December Circuit');
  assert.ok(w.dec19.results_published_at);
  assert.equal(w.store.records.length, 0);
  assert.equal(w.store.auditRows.length, 0);
});

test('staff can read results, enter, change and remove them, publish, make a result the record and deal with claims', async () => {
  const w = world();
  assert.equal((await w.call('GET', 'results?event=dec19', { as: 'staff' })).status, 200);
  const a = await w.save({ challenge: 'run', name: 'Ben S.', value: 80 }, 'staff');
  assert.equal(a.status, 200);
  const b = await w.save({ challenge: 'run', name: null, value: 90 }, 'staff');
  assert.equal((await w.call('POST', 'results/save', { as: 'staff', body: { event: 'dec19', challenge: 'run', id: a.data.result_id, name: 'Ben S.', value: 79 } })).status, 200);
  assert.equal((await w.call('POST', 'results/publish', { as: 'staff', body: { event: 'dec19', published: true } })).status, 200);
  assert.equal((await w.call('POST', 'record/set', { as: 'staff', body: { result_id: a.data.result_id } })).status, 200);
  const unk = w.store.resultRows.find((r) => r.id === b.data.result_id);
  const c1 = w.store.addClaim(unk, 'Dana L.');
  const c2 = w.store.addClaim(unk, 'Someone');
  assert.equal((await w.call('POST', 'claims/dismiss', { as: 'staff', body: { id: c2.id } })).status, 200);
  assert.equal((await w.call('POST', 'claims/assign', { as: 'staff', body: { id: c1.id } })).status, 200);
  assert.equal((await w.call('POST', 'results/remove', { as: 'staff', body: { id: b.data.result_id } })).status, 200);
});

test('a POST from another site is refused before anything is read', async () => {
  const w = world();
  for (const route of ['event/create', 'results/save', 'results/publish', 'claims/assign']) {
    const r = await w.call('POST', route, { origin: 'https://evil.example', body: {} });
    assert.equal(r.status, 403, route);
    assert.equal(r.code, 'cross_origin', route);
  }
  assert.deepEqual(w.store.calls, []);
});

// ---------------------------------------------------------------- events

test('GET event: every field, updated_at and a short results summary', async () => {
  const w = world();
  w.store.addResult(w.dec19, 'run', 'Ben S.', 80);
  w.store.addResult(w.dec19, 'plank', null, 200);
  const r = await w.call('GET', 'event?slug=dec19', { as: 'staff' });
  assert.equal(r.status, 200);
  const e = r.data.event;
  for (const k of ['slug', 'name', 'status', 'kind', 'event_date', 'checkin_time', 'start_time', 'sunset_time', 'venue', 'address', 'city',
    'capacity', 'fee_adult_cents', 'fee_youth_cents', 'host_fee_cents', 'host_up_to', 'challenges', 'schedule', 'updated_at', 'results_published_at', 'can_delete']) {
    assert.ok(Object.hasOwn(e, k), k);
  }
  assert.equal(e.sunset_time, '17:29');
  assert.equal(e.updated_at, w.dec19.updated_at);
  assert.deepEqual(r.data.results, { count: 2, by_challenge: { run: 1, plank: 1 }, published_at: null, published_by: null, open_claims: 0 });
});

test('create: always a draft, the defaults filled in, and the web address checked', async () => {
  const w = world();
  const body = {
    slug: 'jan16', name: '  January   Circuit ', event_date: '2027-01-16', kind: 'paid', fee_adult_cents: 2500, fee_youth_cents: 0,
    schedule: [{ time: '16:00', title: 'Start' }, { time: '15:30', title: 'Check-in opens', note: 'Bring your pass' }],
  };
  const r = await w.call('POST', 'event/create', { body });
  assert.equal(r.status, 200);
  assert.equal(r.data.event.status, 'draft');
  assert.equal(r.data.event.name, 'January Circuit');
  assert.deepEqual(r.data.event.challenges, ['run', 'pushups', 'squats', 'plank']);
  assert.deepEqual(r.data.event.schedule.map((l) => l.time), ['15:30', '16:00'], 'kept in time order');
  assert.equal(r.data.event.can_delete, true);
  const row = w.store.auditRows.at(-1);
  assert.equal(row.action, 'event_created');
  assert.ok(!JSON.stringify(row).includes('January'), 'the audit row names fields, not values');

  const again = await w.call('POST', 'event/create', { body: { ...body } });
  assert.equal(again.status, 409);
  assert.equal(again.code, 'slug_taken');
  assert.equal(again.field, 'slug');

  for (const [over, code, field] of [
    [{ slug: 'Jan 16' }, 'invalid_event', 'slug'],
    [{ slug: 'j' }, 'invalid_event', 'slug'],
    [{ status: 'open' }, 'invalid_event', 'status'],
    [{ name: '' }, 'invalid_event', 'name'],
    [{ name: 'x'.repeat(61) }, 'invalid_event', 'name'],
    [{ event_date: '2027-02-30' }, 'invalid_event', 'event_date'],
    [{ kind: 'paid', fee_adult_cents: 0 }, 'fee_required', 'fee_adult_cents'],
    [{ kind: 'free', fee_adult_cents: 500 }, 'fees_not_allowed', 'fee_adult_cents'],
    [{ kind: 'free', fee_adult_cents: 0, host_fee_cents: 1000 }, 'host_only', 'host_fee_cents'],
    [{ challenges: [] }, 'invalid_event', 'challenges'],
    [{ challenges: ['run', 'run'] }, 'invalid_event', 'challenges'],
    [{ challenges: ['swim'] }, 'invalid_event', 'challenges'],
    [{ capacity: 0 }, 'invalid_event', 'capacity'],
    [{ capacity: 2001 }, 'invalid_event', 'capacity'],
    [{ checkin_time: '3:30 pm' }, 'invalid_event', 'checkin_time'],
    [{ venue: 'v'.repeat(81) }, 'invalid_event', 'venue'],
    [{ schedule: [{ time: '25:00', title: 'x' }] }, 'invalid_event', 'schedule'],
    [{ schedule: [{ time: '15:00', title: '' }] }, 'invalid_event', 'schedule'],
    [{ schedule: [{ time: '15:00', title: 't'.repeat(41) }] }, 'invalid_event', 'schedule'],
    [{ schedule: [{ time: '15:00', title: 'x', note: 'n'.repeat(81) }] }, 'invalid_event', 'schedule'],
    [{ schedule: Array.from({ length: 21 }, () => ({ time: '15:00', title: 'x' })) }, 'invalid_event', 'schedule'],
  ]) {
    const bad = await w.call('POST', 'event/create', { body: { ...body, slug: 'feb20', ...over } });
    assert.equal(bad.status, code === 'invalid_event' || code.startsWith('fee') || code === 'host_only' ? 400 : 409, JSON.stringify(over));
    assert.equal(bad.code, code, JSON.stringify(over));
    assert.equal(bad.field, field, JSON.stringify(over));
  }
  assert.equal(w.store.events.filter((e) => e.slug === 'feb20').length, 0);
});

test('update: open it, then a second phone with the old updated_at changes nothing and gets the event as it is', async () => {
  const w = world();
  const made = await w.call('POST', 'event/create', { body: { slug: 'jan16', name: 'January', event_date: '2027-01-16', kind: 'free' } });
  const loaded = made.data.event.updated_at;
  w.clock.t += 1000;
  const a = await w.call('POST', 'event/update', { body: { slug: 'jan16', updated_at: loaded, status: 'open', schedule: [{ time: '16:00', title: 'Start' }] } });
  assert.equal(a.status, 200);
  assert.equal(a.data.changed, true);
  assert.deepEqual(a.data.fields, ['schedule', 'status']);
  assert.equal(a.data.event.status, 'open');
  assert.notEqual(a.data.event.updated_at, loaded);

  const b = await w.call('POST', 'event/update', { body: { slug: 'jan16', updated_at: loaded, name: 'From phone B' } });
  assert.equal(b.status, 409);
  assert.equal(b.code, 'changed_elsewhere');
  assert.equal(b.message, CHANGED_ELSEWHERE);
  assert.equal(b.data.event.status, 'open', 'the answer carries the event as saved on phone A');
  assert.equal(b.data.event.updated_at, a.data.event.updated_at);
  assert.equal(w.store.events.find((e) => e.slug === 'jan16').name, 'January');

  const same = await w.call('POST', 'event/update', { body: { slug: 'jan16', updated_at: a.data.event.updated_at, name: 'January' } });
  assert.equal(same.status, 200);
  assert.equal(same.data.changed, false);
  assert.equal(same.data.event.updated_at, a.data.event.updated_at, 'a save that changes nothing keeps updated_at');
});

test('update: two phones at once with the same updated_at: one saves, the other gets changed_elsewhere', async () => {
  const w = world();
  const at = w.dec19.updated_at;
  const [a, b] = await Promise.all([
    w.call('POST', 'event/update', { body: { slug: 'dec19', updated_at: at, venue: 'From phone A' } }),
    w.call('POST', 'event/update', { body: { slug: 'dec19', updated_at: at, venue: 'From phone B' } }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const lost = a.status === 409 ? a : b;
  assert.equal(lost.code, 'changed_elsewhere');
  assert.equal(lost.data.event.venue, w.dec19.venue);
  assert.equal(w.store.auditRows.filter((r) => r.action === 'event_updated').length, 1);
});

test('update: the calendar, sign-ups, results and the slug decide what may change', async () => {
  const w = world();
  const up = (slug, fields) => w.call('POST', 'event/update', { body: { slug, updated_at: w.store.events.find((e) => e.slug === slug).updated_at, ...fields } });
  w.store.addEvent('nov9', { name: 'November', status: 'closed', event_date: '2026-11-09', kind: 'free', fee_adult_cents: 0, fee_youth_cents: 0 });

  let r = await up('nov9', { status: 'open' });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'date_passed');
  r = await up('tampa', { status: 'past' });
  assert.equal(r.code, 'date_ahead');
  r = await up('dec19', { status: 'past' });
  assert.equal(r.status, 200, 'past on the day itself');
  r = await up('dec19', { status: 'draft' });
  assert.equal(r.code, 'has_signups');
  assert.equal(r.field, 'status');
  r = await up('dec19', { kind: 'free', fee_adult_cents: 0, fee_youth_cents: 0 });
  assert.equal(r.code, 'has_signups');
  assert.equal(r.field, 'kind');
  r = await up('dec19', { name: 'Fixed name' });
  assert.equal(r.status, 200, 'other details of a date-passed event can still be corrected');

  w.store.addResult(w.oct14, 'plank', 'Trey', 223);
  r = await up('oct14', { challenges: ['run', 'pushups'] });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'has_results');
  assert.deepEqual(r.data.challenges, ['plank']);
  assert.match(r.message, /^Plank already has results/);
  r = await up('oct14', { challenges: ['plank', 'run'] });
  assert.equal(r.status, 200, 'reordering keeps the challenge that has results');

  r = await w.call('POST', 'event/update', { body: { slug: 'dec19', updated_at: w.dec19.updated_at, slug2: 'x' } });
  assert.equal(r.status, 400);
  r = await w.call('POST', 'event/update', { body: { slug: 'dec19', updated_at: 'yesterday', name: 'x' } });
  assert.equal(r.status, 400);
  assert.equal(r.field, 'updated_at');
});

test('update: allowed with a warning: capacity below the people going, a new date with sign-ups, new fees', async () => {
  const w = world();
  const r = await w.call('POST', 'event/update', { body: { slug: 'dec19', updated_at: w.dec19.updated_at, capacity: 2, event_date: '2026-12-20', fee_adult_cents: 2500 } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.warnings.map((x) => x.code), ['capacity_below_going', 'date_moved', 'fees_new_signups_only']);
  for (const x of r.data.warnings) assert.ok(x.message.length > 20, x.code);
  assert.match(r.data.warnings[1].message, /Email entrants/);
});

test('delete: only a draft that nothing refers to', async () => {
  const w = world();
  let r = await w.call('POST', 'event/delete', { body: { slug: 'tampa' } });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'in_use');
  assert.equal(r.data.in_use, 'status');
  await w.call('POST', 'event/create', { body: { slug: 'jan16', name: 'January', event_date: '2027-01-16', kind: 'free' } });
  r = await w.call('POST', 'event/delete', { body: { slug: 'jan16' } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.deleted, { slug: 'jan16' });
  r = await w.call('POST', 'event/delete', { body: { slug: 'jan16' } });
  assert.equal(r.status, 404);
});

// ---------------------------------------------------------------- results

test('results: nothing before the event day; on the day, added best first with shared places', async () => {
  const w = world();
  w.clock.t = Date.parse('2026-12-19T04:59:00Z'); // 11:59 PM on Dec 18 in New York
  let r = await w.save({ challenge: 'run', name: 'Ben S.', value: 80 });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'not_yet');
  w.clock.t = Date.parse('2026-12-19T05:00:00Z'); // midnight in New York
  r = await w.save({ challenge: 'run', name: 'Ben S.', value: 80 });
  assert.equal(r.status, 200);
  await w.save({ challenge: 'run', name: 'Carla D.', value: 75 });
  await w.save({ challenge: 'run', name: 'Ana', value: 80 });
  await w.save({ challenge: 'run', name: null, value: 99 });
  r = await w.save({ challenge: 'run', name: '', value: 99 });
  assert.equal(r.status, 200, 'unclaimed results never clash');
  const run = r.data.results.challenges.find((c) => c.id === 'run');
  assert.deepEqual(run.results.map((x) => [x.place, x.name, x.shown, x.points]), [
    [1, 'Carla D.', '1:15', 10], [2, 'Ana', '1:20', 9], [2, 'Ben S.', '1:20', 9], [4, null, '1:39', 7], [4, null, '1:39', 7],
  ]);
  assert.deepEqual(r.data.results.suggestions, ['Ana', 'Ben S.', 'Carla D.'], 'checked-in people as first name and last initial, never full names');
  assert.ok(!r.text.includes('Smith') && !r.text.includes('Diaz') && !r.text.includes('Dana'), 'no full names and nobody not checked in');
});

test('results: the same name twice in one challenge is refused, whatever the case; another challenge is fine', async () => {
  const w = world();
  await w.save({ challenge: 'run', name: 'Ben S.', value: 80 });
  let r = await w.save({ challenge: 'run', name: 'ben s.', value: 81 });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'name_taken');
  assert.equal(r.field, 'name');
  r = await w.save({ challenge: 'pushups', name: 'Ben S.', value: 40 });
  assert.equal(r.status, 200);
  for (const [body, field] of [
    [{ challenge: 'run', name: 'x'.repeat(41), value: 80 }, 'name'],
    [{ challenge: 'run', name: 'A', value: 0 }, 'value'],
    [{ challenge: 'run', name: 'A', value: 3600 }, 'value'],
    [{ challenge: 'pushups', name: 'A', value: 1000 }, 'value'],
    [{ challenge: 'pushups', name: 'A', value: 5.5 }, 'value'],
    [{ challenge: 'swim', name: 'A', value: 5 }, 'challenge'],
  ]) {
    r = await w.save(body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.field, field, JSON.stringify(body));
  }
  w.dec19.challenges = ['run', 'pushups'];
  r = await w.save({ challenge: 'plank', name: 'A', value: 60 });
  assert.equal(r.code, 'challenge_not_on_event');
});

test('two phones enter results at once: the same name clashes once, different names both save, a repeated request saves once', async () => {
  const w = world();
  const [a, b] = await Promise.all([
    w.save({ challenge: 'run', name: 'Ben S.', value: 80 }),
    w.save({ challenge: 'run', name: 'BEN S.', value: 82 }, 'staff'),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal((a.status === 409 ? a : b).code, 'name_taken');

  const [c, d] = await Promise.all([
    w.save({ challenge: 'squats', name: 'Carla D.', value: 50 }),
    w.save({ challenge: 'squats', name: 'Ana', value: 52 }, 'staff'),
  ]);
  assert.equal(c.status, 200);
  assert.equal(d.status, 200);

  const id = w.rid();
  const body = { event: 'dec19', challenge: 'plank', name: 'Trey', value: 223, request_id: id };
  const [e, f] = await Promise.all([w.call('POST', 'results/save', { body }), w.call('POST', 'results/save', { body, as: 'staff' })]);
  assert.equal(e.status, 200);
  assert.equal(f.status, 200);
  assert.deepEqual([e.data.replayed, f.data.replayed].sort(), [false, true]);
  assert.equal(e.data.result_id, f.data.result_id);
  assert.equal(w.store.resultRows.filter((r) => r.name === 'Trey').length, 1);
});

test('results: change and remove; removing closes its claims and keeps a record made from it', async () => {
  const w = world();
  const a = await w.save({ challenge: 'run', name: 'Ben S.', value: 80 });
  const id = a.data.result_id;
  let r = await w.call('POST', 'results/save', { body: { event: 'dec19', challenge: 'run', id, name: 'Ben S.', value: 78 } });
  assert.equal(r.data.changed, true);
  assert.equal(w.store.auditRows.at(-1).action, 'result_changed');
  assert.deepEqual(w.store.auditRows.at(-1).details.fields, ['value']);
  r = await w.call('POST', 'results/save', { body: { event: 'dec19', challenge: 'run', id, name: 'Ben S.', value: 78 } });
  assert.equal(r.data.changed, false);
  await w.call('POST', 'results/publish', { body: { event: 'dec19', published: true } });
  await w.call('POST', 'record/set', { body: { result_id: id } });
  const u = await w.save({ challenge: 'run', name: null, value: 99 });
  const claim = w.store.addClaim(w.store.resultRows.find((x) => x.id === u.data.result_id), 'Dana L.');
  r = await w.call('POST', 'results/remove', { body: { id: u.data.result_id } });
  assert.equal(r.status, 200);
  assert.equal(r.data.claims_closed, 1);
  assert.equal(claim.status, 'done');
  r = await w.call('POST', 'results/remove', { body: { id } });
  assert.equal(r.status, 200);
  assert.equal(w.store.records[0].name, 'Ben S.', 'the record stays');
  assert.equal(w.store.records[0].result_id, null);
  r = await w.call('POST', 'results/remove', { body: { id } });
  assert.equal(r.status, 404);
});

// ---------------------------------------------------------------- publishing and records

test('publish: not a draft, not before the day, not with nothing to show; staff publish, only owners take down', async () => {
  const w = world();
  let r = await w.call('POST', 'results/publish', { as: 'staff', body: { event: 'dec19', published: true } });
  assert.equal(r.code, 'no_results');
  await w.save({ challenge: 'run', name: 'Ben S.', value: 80 });
  r = await w.call('POST', 'results/publish', { as: 'staff', body: { event: 'dec19', published: true } });
  assert.equal(r.status, 200);
  assert.equal(r.data.results.event.published, true);
  r = await w.call('POST', 'results/publish', { as: 'staff', body: { event: 'dec19', published: true } });
  assert.equal(r.data.changed, false, 'publishing again changes nothing');
  r = await w.call('POST', 'results/publish', { as: 'staff', body: { event: 'dec19', published: false } });
  assert.equal(r.status, 403);
  assert.ok(w.dec19.results_published_at, 'still live');
  r = await w.call('POST', 'results/publish', { body: { event: 'dec19', published: false } });
  assert.equal(r.status, 200);
  assert.equal(r.data.results.event.published, false);

  r = await w.call('POST', 'results/publish', { body: { event: 'tampa', published: true } });
  assert.equal(r.code, 'not_yet');
  w.store.addEvent('jan16', { status: 'draft', event_date: '2026-12-01', kind: 'free', fee_adult_cents: 0, fee_youth_cents: 0 });
  r = await w.call('POST', 'results/publish', { body: { event: 'jan16', published: true } });
  assert.equal(r.code, 'event_draft');
  r = await w.call('POST', 'results/publish', { body: { event: 'dec19', published: 'yes' } });
  assert.equal(r.status, 400);
});

test('record offer: a named result on a published event that beats the record; the record changes only when asked', async () => {
  const w = world();
  w.store.records.push({ id: uuid(), challenge: 'pushups', name: 'Shaun', value: 82, record_date: '2026-10-14', event_id: w.oct14.id, result_id: null });
  const unk = await w.save({ challenge: 'pushups', name: null, value: 95 });
  const ben = await w.save({ challenge: 'pushups', name: 'Ben S.', value: 85 });
  await w.save({ challenge: 'pushups', name: 'Ana', value: 60 });
  let s = (await w.call('GET', 'results?event=dec19')).data;
  assert.equal(s.challenges.find((c) => c.id === 'pushups').record_offer, null, 'no offer before publishing');

  await w.call('POST', 'results/publish', { body: { event: 'dec19', published: true } });
  s = (await w.call('GET', 'results?event=dec19')).data;
  const push = s.challenges.find((c) => c.id === 'pushups');
  assert.equal(push.record_offer, ben.data.result_id, 'the unclaimed 95 is never offered');
  assert.equal(push.record.name, 'Shaun');

  let r = await w.call('POST', 'record/set', { as: 'staff', body: { result_id: unk.data.result_id } });
  assert.equal(r.code, 'unclaimed');
  const ana = s.challenges.find((c) => c.id === 'pushups').results.find((x) => x.name === 'Ana');
  r = await w.call('POST', 'record/set', { as: 'staff', body: { result_id: ana.id } });
  assert.equal(r.code, 'not_a_record');
  assert.equal(w.store.records[0].name, 'Shaun', 'refusals change nothing');

  r = await w.call('POST', 'record/set', { as: 'staff', body: { result_id: ben.data.result_id } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.records.map((x) => [x.challenge, x.name, x.shown, x.date]), [['pushups', 'Ben S.', '85', '2026-12-19']]);
  r = await w.call('POST', 'record/set', { as: 'staff', body: { result_id: ben.data.result_id } });
  assert.equal(r.data.changed, false);
  s = (await w.call('GET', 'results?event=dec19')).data;
  assert.equal(s.challenges.find((c) => c.id === 'pushups').record_offer, null, 'the offer goes once it is the record');

  r = await w.call('POST', 'record/set', { body: { challenge: 'run', name: 'David H.', value: 66, date: '2025-11-09' } });
  assert.equal(r.status, 200);
  r = await w.call('POST', 'record/set', { body: { challenge: 'run', name: 'Later', value: 60, date: '2026-12-20' } });
  assert.equal(r.status, 400);
  assert.equal(r.field, 'date');
  r = await w.call('POST', 'record/set', { body: { challenge: 'run', name: '', value: 60, date: '2026-12-01' } });
  assert.equal(r.field, 'name');
});

// ---------------------------------------------------------------- the CDN's copy of /api/results (step 19)

test('/api/results is cleared from the CDN after every change visitors would see there, and only then', async () => {
  const w = world();
  const a = await w.save({ challenge: 'run', name: 'Ben S.', value: 80 });
  assert.deepEqual(w.cleared, [], 'results not published: nothing on the site changes');
  await w.call('POST', 'results/publish', { as: 'staff', body: { event: 'dec19', published: true } });
  assert.deepEqual(w.cleared, ['results'], 'published');
  await w.call('POST', 'results/publish', { as: 'staff', body: { event: 'dec19', published: true } });
  assert.deepEqual(w.cleared, ['results'], 'publishing again changes nothing');
  const b = await w.save({ challenge: 'run', name: 'Carla D.', value: 75 });
  assert.deepEqual(w.cleared, ['results', 'results'], 'a result added on a published event');
  await w.save({ challenge: 'run', id: b.data.result_id, name: 'Carla D.', value: 74 });
  assert.equal(w.cleared.length, 3, 'changed');
  await w.call('POST', 'results/remove', { body: { id: a.data.result_id } });
  assert.equal(w.cleared.length, 4, 'removed');
  await w.call('POST', 'record/set', { body: { result_id: b.data.result_id } });
  assert.equal(w.cleared.length, 5, 'a record set');
  const u = await w.save({ challenge: 'squats', name: null, value: 52 });
  assert.equal(w.cleared.length, 6);
  const claim = w.store.addClaim(w.store.resultRows.find((r) => r.id === u.data.result_id), 'Dana L.');
  await w.call('POST', 'claims/assign', { as: 'staff', body: { id: claim.id } });
  assert.equal(w.cleared.length, 7, 'a claim assigned');
  await w.call('POST', 'results/publish', { body: { event: 'dec19', published: false } });
  assert.equal(w.cleared.length, 8, 'taken down');
  await w.save({ challenge: 'run', name: 'Eve', value: 90 });
  assert.equal(w.cleared.length, 8, 'taken down: a new result is not on the site');
  assert.ok(w.cleared.every((t) => t === 'results'));
});

test('an event change /api/results and /api/media show clears both; any other change clears neither', async () => {
  const w = world();
  const up = (fields) => w.call('POST', 'event/update', { body: { slug: 'dec19', updated_at: w.store.events.find((e) => e.slug === 'dec19').updated_at, ...fields } });
  let r = await up({ venue: 'Somewhere else' });
  assert.equal(r.status, 200);
  assert.equal(r.data.changed, true);
  assert.deepEqual(w.cleared, [], 'the venue is not in either answer');
  r = await up({ name: 'Renamed' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.fields, ['name']);
  assert.deepEqual(w.cleared, ['results', 'media'], 'the name is in both');
  r = await up({ name: 'Renamed' });
  assert.equal(r.data.changed, false);
  assert.deepEqual(w.cleared, ['results', 'media'], 'nothing changed, nothing cleared');
});

test('a clear of /api/results that fails: the change stands and only a code is logged', async () => {
  const w = world();
  w.deps.purgeTag = async () => { throw Object.assign(new Error('Too many requests 429 for ben@example.com'), { code: 'purge_rate_limited' }); };
  await w.save({ challenge: 'run', name: 'Ben S.', value: 80 });
  w.lines.length = 0;
  const r = await w.call('POST', 'results/publish', { body: { event: 'dec19', published: true } });
  assert.equal(r.status, 200);
  assert.equal(r.data.results.event.published, true);
  assert.deepEqual(w.lines.filter((l) => !/^admin: POST /.test(l)), ['admin: results cache not cleared: purge_rate_limited']);
});

// ---------------------------------------------------------------- claims

// ---------------------------------------------------------------- the winners' episode (step 41)

test('episode: owners and staff save, change and remove it; a draft may have one; the link loses its tracking part', async () => {
  const w = world();
  const put = (episode, as = 'staff', event = 'dec19') => w.call('POST', 'results/episode', { as, body: { event, episode } });
  let r = await put({ title: '  The December   winners ', url: ' https://open.spotify.com/episode/4rOoJ6?si=abc#x ' });
  assert.equal(r.status, 200);
  assert.equal(r.data.changed, true);
  assert.deepEqual(r.data.results.event.episode, { title: 'The December winners', url: 'https://open.spotify.com/episode/4rOoJ6' });
  assert.equal((await put({ title: 'The December winners', url: 'https://open.spotify.com/episode/4rOoJ6?si=other' })).data.changed, false, 'the same link, shared again');
  r = await put({ title: 'The December winners', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s' }, 'owner');
  assert.equal(r.data.results.event.episode.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.deepEqual(w.store.auditRows.at(-1).details, { event: 'dec19', fields: ['url'] });
  assert.deepEqual((await w.call('GET', 'results?event=dec19')).data.event.episode, r.data.results.event.episode);
  r = await put(null);
  assert.deepEqual([r.data.changed, r.data.results.event.episode, w.store.auditRows.at(-1).action], [true, null, 'episode_removed']);
  w.oct14.status = 'draft';
  assert.equal((await put({ title: 'October', url: 'https://youtu.be/abc' }, 'staff', 'oct14')).status, 200);
});

test('episode: a missing title, a link on another site, http, or nothing at all is refused before the database is asked', async () => {
  const w = world();
  const put = (episode, event = 'dec19') => w.call('POST', 'results/episode', { body: { event, episode } });
  const ok = 'https://youtu.be/abc';
  for (const [episode, field] of [
    [{ title: '', url: ok }, 'title'], [{ url: ok }, 'title'], [{ title: 'x'.repeat(121), url: ok }, 'title'],
    [{ title: 'Winners' }, 'url'], [{ title: 'Winners', url: 'http://youtu.be/abc' }, 'url'],
    [{ title: 'Winners', url: 'https://example.com/episode' }, 'url'], [{ title: 'Winners', url: 'https://open.spotify.com.example.com/e' }, 'url'],
    [{ title: 'Winners', url: 'javascript:alert(1)' }, 'url'],
  ]) {
    const r = await put(episode);
    assert.deepEqual([r.status, r.code, r.field], [400, 'invalid_episode', field], JSON.stringify(episode));
    assert.ok(r.message.length > 10);
  }
  assert.equal((await put(undefined)).status, 400, 'clearing is said with null');
  assert.equal((await put('x')).status, 400);
  assert.deepEqual(w.store.calls, []);
  assert.equal((await put({ title: 'Winners', url: ok }, 'nowhere')).status, 404);
});

test('episode: /api/results is cleared when the results are on the site, and only then', async () => {
  const w = world();
  w.store.addResult(w.dec19, 'run', 'Ben S.', 80);
  const put = (episode) => w.call('POST', 'results/episode', { body: { event: 'dec19', episode } });
  await put({ title: 'Winners', url: 'https://youtu.be/abc' });
  assert.deepEqual(w.cleared, [], 'not published yet');
  w.dec19.results_published_at = '2026-12-19T22:00:00.000Z';
  await put({ title: 'Winners', url: 'https://youtu.be/abc' });
  assert.deepEqual(w.cleared, [], 'nothing changed');
  await put({ title: 'The winners', url: 'https://youtu.be/abc' });
  await put(null);
  assert.deepEqual(w.cleared, ['results', 'results']);
});

test('episode: until 0019 is applied, saving answers 503 episodes_not_ready and the Results screen has none', async () => {
  const w = world();
  for (const code of ['PGRST202', '42883']) {
    w.store.setEpisode = async () => { throw Object.assign(new Error('Could not find the function'), { code }); };
    const r = await w.call('POST', 'results/episode', { body: { event: 'dec19', episode: { title: 'Winners', url: 'https://youtu.be/abc' } } });
    assert.deepEqual([r.status, r.code], [503, 'episodes_not_ready']);
  }
  const before = w.store.results;
  w.store.results = async (slug) => { const d = await before(slug); delete d.event.episode; return d; };
  const r = await w.call('GET', 'results?event=dec19');
  assert.deepEqual([r.status, r.data.event.episode], [200, null]);
  assert.equal((await w.save({ challenge: 'run', name: 'Ben S.', value: 80 })).status, 200, 'the rest works as before');
});

test('claims: assign names the result and closes the other claims; a closed claim and a named result are refused', async () => {
  const w = world();
  const u = await w.save({ challenge: 'squats', name: null, value: 52 });
  const result = w.store.resultRows.find((r) => r.id === u.data.result_id);
  const c1 = w.store.addClaim(result, 'Dana L.');
  const c2 = w.store.addClaim(result, 'Not Dana');
  let s = (await w.call('GET', 'results?event=dec19', { as: 'staff' })).data;
  assert.deepEqual(s.claims.map((c) => [c.name, c.shown]), [['Dana L.', '52'], ['Not Dana', '52']]);

  let r = await w.call('POST', 'claims/assign', { as: 'staff', body: { id: c1.id } });
  assert.equal(r.status, 200);
  assert.equal(r.data.other_claims_closed, 1);
  assert.equal(result.name, 'Dana L.');
  assert.equal(c2.status, 'done');
  assert.equal(r.data.results.claims.length, 0);

  r = await w.call('POST', 'claims/assign', { as: 'staff', body: { id: c2.id } });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'claim_closed');
  const c3 = w.store.addClaim(result, 'Third');
  r = await w.call('POST', 'claims/assign', { body: { id: c3.id } });
  assert.equal(r.code, 'claimed');
  assert.equal(result.name, 'Dana L.');

  r = await w.call('POST', 'claims/dismiss', { body: { id: c3.id } });
  assert.equal(r.status, 200);
  assert.equal(r.data.changed, true);
  assert.equal(c3.status, 'done');
  r = await w.call('POST', 'claims/dismiss', { body: { id: c3.id } });
  assert.equal(r.data.changed, false);
  r = await w.call('POST', 'claims/assign', { body: { id: 'not-an-id' } });
  assert.equal(r.status, 400);
});

test('claims: assigning a name that already has a result in that challenge is refused, and nothing changes', async () => {
  const w = world();
  await w.save({ challenge: 'squats', name: 'Ana', value: 40 });
  const u = await w.save({ challenge: 'squats', name: null, value: 52 });
  const result = w.store.resultRows.find((r) => r.id === u.data.result_id);
  const c = w.store.addClaim(result, 'ana');
  const r = await w.call('POST', 'claims/assign', { body: { id: c.id } });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'name_taken');
  assert.equal(result.name, null);
  assert.equal(c.status, 'new');
});

// ---------------------------------------------------------------- what is written down

test('no names in logs or audit rows from any of the new routes', async () => {
  const w = world();
  await w.call('POST', 'event/create', { body: { slug: 'jan16', name: 'Secret Name Circuit', event_date: '2027-01-16', kind: 'free', venue: 'Hidden Venue' } });
  const a = await w.save({ challenge: 'run', name: 'Benjamin Q.', value: 80 });
  await w.save({ challenge: 'run', name: 'benjamin q.', value: 81 });
  const u = await w.save({ challenge: 'run', name: null, value: 99 });
  await w.call('POST', 'results/publish', { body: { event: 'dec19', published: true } });
  await w.call('POST', 'record/set', { body: { result_id: a.data.result_id } });
  await w.call('POST', 'record/set', { body: { challenge: 'plank', name: 'Hand Record', value: 200, date: '2026-01-01' } });
  const c = w.store.addClaim(w.store.resultRows.find((r) => r.id === u.data.result_id), 'Claimy McClaim');
  await w.call('POST', 'claims/assign', { as: 'staff', body: { id: c.id } });
  w.store.saveResult = async () => { throw Object.assign(new Error('Benjamin Q. sasha@example.com'), { code: 'XX000' }); };
  const fail = await w.save({ challenge: 'run', name: 'Benjamin Q.', value: 70 });
  assert.equal(fail.status, 500);
  assert.ok(!fail.text.includes('Benjamin'));

  const logs = w.lines.join('\n');
  assert.ok(logs.includes('admin: POST results/save 200'));
  assert.ok(logs.includes('admin: POST results/save 500'));
  const audits = JSON.stringify(w.store.auditRows);
  for (const secret of ['Secret Name', 'Hidden Venue', 'Benjamin', 'benjamin', 'Hand Record', 'Claimy', 'Ben Smith', 'example.com']) {
    assert.ok(!logs.includes(secret), `log: ${secret}`);
    assert.ok(!audits.includes(secret), `audit: ${secret}`);
  }
});
