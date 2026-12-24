// The portal's route table end to end, with no network and no database: handleAdmin runs against an in-memory Auth
// that behaves like Supabase Auth where it matters here (a new password deletes every session, a refresh token can be
// reused for 10 seconds, a revoked session or a banned user is refused by /user) and an in-memory store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin, routeName } from '../lib/admin/router.js';
import { ROUTES, WRONG_LOGIN } from '../lib/admin/routes.js';
import { readClaims } from '../lib/admin/session.js';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../lib/admin/cookies.js';
import { TEMP_PATTERN } from '../lib/admin/passwords.js';
import { supabaseAuth } from '../lib/admin/auth.js';
import { RATE_LIMITS, RATE_LIMIT_MESSAGE, RATE_LIMIT_EMAIL_MESSAGE } from '../lib/ratelimit.js';

const SITE = 'https://suncirc-git-step-4.vercel.app';
const START = Date.parse('2026-12-09T15:00:00Z');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
let ids = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;

// ---------------------------------------------------------------- an in-memory Supabase Auth

function makeAuth(clock) {
  const users = new Map(); // id -> { id, email, password, bannedUntil }
  const sessions = new Map(); // session id -> { userId }
  const refreshTokens = new Map(); // token -> { sid, usedAt, child }
  const calls = [];
  const down = { on: false };
  let seq = 0;
  const REUSE_MS = 10_000;

  const no = (code, status = 400) => ({ ok: false, error: { kind: 'rejected', code, status } });
  const outage = () => ({ ok: false, error: { kind: 'unavailable', code: 'auth_unreachable', status: 0 } });
  const find = (email) => [...users.values()].find((u) => u.email === String(email).toLowerCase());
  const banned = (u) => u.bannedUntil != null && u.bannedUntil > clock.now();
  const userOf = (u) => ({ id: u.id, email: u.email });

  function issue(u, sid) {
    const access_token = `h.${b64({ sub: u.id, sid, exp: Math.floor(clock.now() / 1000) + 3600, n: ++seq })}.sig`;
    const refresh_token = `rt-${++seq}-${sid}`;
    refreshTokens.set(refresh_token, { sid, usedAt: null, child: null });
    return { access_token, refresh_token, expires_in: 3600, token_type: 'bearer', user: userOf(u) };
  }

  return {
    users, sessions, calls, down,
    config: () => ({ url: 'https://example.supabase.co', key: 'pk', missing: [] }),
    addUser(email, password) {
      const u = { id: uuid(), email: email.toLowerCase(), password, bannedUntil: null };
      users.set(u.id, u);
      return u;
    },
    sessionsOf: (userId) => [...sessions.values()].filter((s) => s.userId === userId).length,

    async signIn(email, password) {
      calls.push('signIn');
      if (down.on) return outage();
      const u = find(email);
      if (!u || u.password !== password) return no('invalid_credentials');
      if (banned(u)) return no('user_banned', 400);
      const sid = `s${++seq}`;
      sessions.set(sid, { userId: u.id });
      return { ok: true, user: userOf(u), session: issue(u, sid) };
    },
    async refresh(token) {
      calls.push('refresh');
      if (down.on) return outage();
      const r = refreshTokens.get(token);
      if (!r || !sessions.has(r.sid)) return no('refresh_token_not_found');
      const u = users.get(sessions.get(r.sid).userId);
      if (banned(u)) return no('user_banned');
      if (r.usedAt != null) {
        if (clock.now() - r.usedAt <= REUSE_MS) return { ok: true, user: userOf(u), session: r.child };
        return no('refresh_token_already_used');
      }
      r.usedAt = clock.now();
      r.child = issue(u, r.sid);
      return { ok: true, user: userOf(u), session: r.child };
    },
    async getUser(token) {
      calls.push('getUser');
      if (down.on) return outage();
      const c = readClaims(token);
      if (!c || !(c.exp > clock.now() / 1000)) return no('bad_jwt', 403);
      if (!sessions.has(c.sid)) return no('session_not_found', 403);
      const u = users.get(c.sub);
      if (!u) return no('user_not_found', 403);
      if (banned(u)) return no('user_banned', 403);
      return { ok: true, user: userOf(u) };
    },
    async signOut(token, scope) {
      calls.push(`signOut:${scope}`);
      if (down.on) return outage();
      const c = readClaims(token);
      if (!c || !sessions.has(c.sid)) return { ok: true };
      for (const [sid, s] of sessions) {
        if (s.userId !== c.sub) continue;
        if ((scope === 'local' && sid === c.sid) || scope === 'global' || (scope === 'others' && sid !== c.sid)) sessions.delete(sid);
      }
      return { ok: true };
    },
    async createUser({ email, password }) {
      calls.push('createUser');
      if (down.on) return outage();
      if (find(email)) return no('email_exists', 422);
      return { ok: true, user: userOf(this.addUser(email, password)) };
    },
    async updateUser(id, attrs) {
      calls.push(`updateUser:${Object.keys(attrs).sort().join(',')}`);
      if (down.on) return outage();
      const u = users.get(id);
      if (!u) return no('user_not_found', 404);
      if ('password' in attrs) {
        u.password = attrs.password;
        for (const [sid, s] of sessions) if (s.userId === id) sessions.delete(sid);
      }
      if ('ban_duration' in attrs) u.bannedUntil = attrs.ban_duration === 'none' ? null : clock.now() + 1e12;
      return { ok: true, user: userOf(u) };
    },
    async findUserIdByEmail(email) {
      calls.push('findUserIdByEmail');
      const u = find(email);
      return { ok: true, userId: u ? u.id : null };
    },
  };
}

// ---------------------------------------------------------------- an in-memory store

function makeStore(clock) {
  const staff = [];
  const auditRows = [];
  const messages = [];
  const raise = (code) => { throw Object.assign(new Error(code), { code: 'P0001', message: code }); };
  const copy = (r) => (r ? { ...r } : null);
  const iso = () => new Date(clock.now()).toISOString();

  return {
    staff, auditRows, messages,
    addRow(user, name, role, over = {}) {
      const row = { id: uuid(), user_id: user.id, email: user.email, display_name: name, role, active: true, must_change_password: false, last_seen_at: null, created_at: iso(), ...over };
      staff.push(row);
      return row;
    },
    row: (id) => staff.find((s) => s.id === id),

    async staffByUserId(userId) { return copy(staff.find((s) => s.user_id === userId)); },
    async staffById(id) { return copy(staff.find((s) => s.id === id)); },
    async staffByEmail(email) { return copy(staff.find((s) => s.email === email.toLowerCase())); },
    async listStaff() { return staff.map(copy); },
    async seen(id) { const s = staff.find((r) => r.id === id); if (s) s.last_seen_at = iso(); },
    async audit(staffId, action, targetType, targetId, details) { auditRows.push({ staffId, action, targetType, targetId, details }); },
    async overview() {
      return {
        today: '2026-12-09',
        events: [{ id: 'e1', slug: 'dec19', name: 'December Circuit', status: 'open', kind: 'paid', event_date: '2026-12-19', start_time: '16:00:00', city: 'Jacksonville Beach', capacity: 80, upcoming: true, registrations: 2, going: 3, adults: 2, youth: 1, unpaid_registrations: 1, owed_cents: 3000, volunteers: 1, new_messages: 1 }],
        new_messages: messages.filter((m) => m.status === 'new').length,
        pass_emails_waiting: 2,
      };
    },
    async listMessages(beforeAt, beforeId, limit) {
      const key = (m) => `${m.created_at}|${m.id}`;
      let rows = [...messages].sort((a, b) => (key(a) < key(b) ? 1 : -1));
      if (beforeAt) rows = rows.filter((m) => key(m) < `${beforeAt}|${beforeId}`);
      return rows.slice(0, limit).map(copy);
    },
    async setMessageStatus(actorId, id, status) {
      const m = messages.find((x) => x.id === id);
      if (!m) raise('message_not_found');
      const previous = m.status;
      m.status = status;
      if (previous !== status) auditRows.push({ staffId: actorId, action: 'message_status', targetType: 'message', targetId: id, details: { from: previous, to: status } });
      return { id, status, previous };
    },
    async addStaff(actorId, { userId, email, name, role }) {
      const old = staff.find((s) => s.user_id === userId || s.email === email);
      if (old && old.active) raise('already_on_team');
      if (old) {
        Object.assign(old, { active: true, must_change_password: true, role, display_name: name });
        auditRows.push({ staffId: actorId, action: 'staff_reactivated', targetType: 'staff', targetId: old.id, details: { role } });
        return { staff: copy(old), reactivated: true };
      }
      const row = { id: uuid(), user_id: userId, email, display_name: name, role, active: true, must_change_password: true, last_seen_at: null, created_at: iso() };
      staff.push(row);
      auditRows.push({ staffId: actorId, action: 'staff_added', targetType: 'staff', targetId: row.id, details: { role } });
      return { staff: copy(row), reactivated: false };
    },
    async updateStaff(actorId, { id, name, role, active }) {
      const s = staff.find((r) => r.id === id);
      if (!s) raise('staff_not_found');
      const deactivated = s.active && !active;
      const reactivated = !s.active && active;
      Object.assign(s, { display_name: name, role, active });
      if (reactivated) s.must_change_password = true;
      auditRows.push({ staffId: actorId, action: deactivated ? 'staff_deactivated' : reactivated ? 'staff_reactivated' : 'staff_updated', targetType: 'staff', targetId: id, details: {} });
      return { staff: copy(s), deactivated, reactivated, changed: true };
    },
    async resetStaffPassword(actorId, id) {
      const s = staff.find((r) => r.id === id);
      if (!s) raise('staff_not_found');
      s.must_change_password = true;
      auditRows.push({ staffId: actorId, action: 'staff_password_reset', targetType: 'staff', targetId: id, details: {} });
      return { staff: copy(s) };
    },
    async passwordChanged(id) {
      const s = staff.find((r) => r.id === id);
      s.must_change_password = false;
      auditRows.push({ staffId: id, action: 'password_changed', targetType: 'staff', targetId: id, details: {} });
    },
  };
}

// ---------------------------------------------------------------- a browser and a world to run it in

const OWNER = { email: 'sasha@example.com', password: 'owner password one' };
const STAFF = { email: 'jo@example.com', password: 'staff password one' };

function world({ env = {} } = {}) {
  const clock = { t: START, now() { return this.t; } };
  const auth = makeAuth(clock);
  const store = makeStore(clock);
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const log = { info: say, warn: say, error: say };
  const hits = new Map();
  const count = (key, max) => {
    const n = (hits.get(key) || 0) + 1;
    hits.set(key, n);
    return n > max ? { ok: false, retryAfter: 600 } : { ok: true };
  };
  const deps = {
    auth, store, env, log,
    limit: async (request, route) => count(`${route}|${request.headers.get('x-real-ip') || '203.0.113.7'}`, RATE_LIMITS[route].max),
    limitFor: async (route, subject) => count(`${route}|${subject}`, RATE_LIMITS[route].max),
    now: () => clock.now(),
    pick: undefined,
  };

  const owner = store.addRow(auth.addUser(OWNER.email, OWNER.password), 'Sasha', 'owner');
  const staffer = store.addRow(auth.addUser(STAFF.email, STAFF.password), 'Jo', 'staff');

  // One request. path: true sends /api/admin/<route> as Vercel's original URL; otherwise the rewritten ?route= form.
  async function call(method, route, { body, jar, origin = SITE, type = 'application/json', path = false, headers = {}, raw } = {}) {
    const [name, query] = route.split('?');
    const url = path ? `${SITE}/api/admin/${route}` : `${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`;
    const h = new Headers(headers);
    if (jar) h.set('cookie', cookieHeader(jar));
    if (method === 'POST') {
      if (origin) h.set('origin', origin);
      if (type) h.set('content-type', type);
    }
    const res = await handleAdmin(new Request(url, { method, headers: h, body: method === 'POST' ? (raw ?? JSON.stringify(body ?? {})) : undefined }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store', `${method} ${route} must say no-store`);
    const data = await res.json();
    return { status: res.status, data, code: data?.error?.code, setCookies: res.headers.getSetCookie(), headers: res.headers };
  }

  async function signIn(who = OWNER) {
    const r = await call('POST', 'login', { body: who });
    assert.equal(r.status, 200, `sign-in for ${who === OWNER ? 'the owner' : 'a test person'}`);
    return apply({}, r.setCookies);
  }

  return { clock, auth, store, lines, deps, call, signIn, owner, staffer };
}

// A cookie jar: what the browser would hold after these Set-Cookie headers.
function apply(jar, setCookies) {
  const next = { ...jar };
  for (const c of setCookies) {
    const [pair, ...attrs] = c.split(';');
    const eq = pair.indexOf('=');
    const name = pair.slice(0, eq);
    const value = decodeURIComponent(pair.slice(eq + 1));
    if (attrs.some((a) => a.trim() === 'Max-Age=0')) delete next[name];
    else next[name] = value;
  }
  return next;
}
const cookieHeader = (jar) => Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
const HOUR = 3600 * 1000;

// ---------------------------------------------------------------- the routes

test('the route table: eighty-seven routes, login the only public one', () => {
  assert.deepEqual(Object.keys(ROUTES).sort(), [
    'GET email', 'GET emails', 'GET event', 'GET export', 'GET me', 'GET media', 'GET messages', 'GET overview', 'GET pass',
    'GET results', 'GET search', 'GET site', 'GET site/media', 'GET site/state', 'GET site/version', 'GET staff', 'GET today', 'GET waitlist', 'GET waitlist/export', 'GET waiver', 'GET walkup', 'POST checkin', 'POST claims/assign', 'POST claims/dismiss', 'POST email/continue',
    'POST email/preview', 'POST email/retry', 'POST email/send', 'POST email/stop', 'POST email/test',
    'POST event/create', 'POST event/delete', 'POST event/update', 'POST login', 'POST logout', 'POST media/clear',
    'POST media/confirm', 'POST media/delete', 'POST media/feature', 'POST media/place', 'POST media/update',
    'POST media/upload', 'POST messages/status', 'POST pass/resend', 'POST passes/send',
    'POST password', 'POST payment', 'POST payments/resolve', 'POST record/set', 'POST registration/note', 'POST registration/remove',
    'POST registration/update', 'POST results/episode', 'POST results/publish', 'POST results/remove', 'POST results/save', 'POST site/check-links', 'POST site/discard',
    'POST site/draft', 'POST site/preview-link', 'POST site/publish', 'POST site/restore', 'POST staff', 'POST staff/reset', 'POST staff/update',
    'POST waitlist/offer', 'POST waitlist/remove', 'POST waitlist/restore', 'POST walkup',
    // step 51
    'POST bitcoin/check', 'POST bitcoin/code',
    // step 26
    'GET bookings', 'GET teammates', 'GET volunteers', 'POST message/assign', 'POST message/reply', 'POST message/stage',
    'POST message/volunteer',
    // step 27
    'GET activity', 'GET numbers', 'GET numbers/export',
    // step 49
    'GET payments', 'GET payments/entry', 'GET payments/export',
    // step 52
    'GET payments/guide',
    // step 48
    'GET timeline',
    // step 50
    'POST payments/check', 'POST payments/refund',
  ].sort());
  for (const [k, r] of Object.entries(ROUTES)) assert.equal(r.access === 'public', k === 'POST login', k);
  const ownerOnly = Object.entries(ROUTES).filter(([, r]) => r.roles && !r.roles.includes('staff')).map(([k]) => k).sort();
  assert.deepEqual(ownerOnly, [
    'GET activity', 'GET email', 'GET emails', 'GET export', 'GET numbers/export', 'GET payments', 'GET payments/entry', 'GET payments/export', 'GET payments/guide', 'GET staff', 'GET waitlist/export', 'POST bitcoin/check', 'POST email/continue', 'POST email/preview', 'POST email/retry',
    'POST email/send', 'POST email/stop', 'POST email/test', 'POST event/create', 'POST event/delete', 'POST event/update',
    'POST media/clear', 'POST passes/send', 'POST payments/check', 'POST payments/refund', 'POST payments/resolve', 'POST registration/remove',
    'POST registration/update', 'POST staff', 'POST staff/reset', 'POST staff/update',
  ]);
  // Only the composer's routes, a reply (step 26), an event's details, the media order, a site draft, the link check and
  // a walk-up (step 24) read more than 10 KB.
  const big = Object.entries(ROUTES).filter(([, r]) => r.maxBody).map(([k]) => k).sort();
  assert.deepEqual(big, ['POST email/preview', 'POST email/send', 'POST email/test', 'POST event/create', 'POST event/update', 'POST media/place',
    'POST message/reply', 'POST site/check-links', 'POST site/draft', 'POST walkup']);
  const duringChange = Object.entries(ROUTES).filter(([, r]) => r.duringPasswordChange).map(([k]) => k).sort();
  assert.deepEqual(duringChange, ['GET me', 'POST logout', 'POST password']);
});

test('routeName: from ?route= (the vercel.json rewrite) or from the path', () => {
  const n = (u) => routeName(new URL(u, SITE));
  assert.equal(n('/api/admin?route=messages/status'), 'messages/status');
  assert.equal(n('/api/admin?route=messages&before=x'), 'messages');
  assert.equal(n('/api/admin?route=/Staff/Reset/'), 'staff/reset');
  assert.equal(n('/api/admin/messages/status'), 'messages/status');
  assert.equal(n('/api/admin/staff//update/'), 'staff/update');
  assert.equal(n('/api/admin/me?x=1'), 'me');
  assert.equal(n('/api/admin'), '');
  assert.equal(n('/api/administrator'), '');
});

test('signed out: every route but login answers 401 signed_out, and sets no cookie', async () => {
  const w = world();
  for (const key of Object.keys(ROUTES)) {
    if (key === 'POST login') continue;
    const [method, route] = key.split(' ');
    for (const jar of [undefined, { [ACCESS_COOKIE]: 'garbage', [REFRESH_COOKIE]: 'garbage' }, { other: 'cookie' }]) {
      const r = await w.call(method, route, { jar, body: {} });
      assert.equal(r.status, 401, key);
      assert.equal(r.code, 'signed_out', key);
      assert.deepEqual(r.setCookies, [], key);
    }
  }
  assert.equal(w.store.auditRows.length, 0);
});

test('unknown routes 404 and wrong methods 405, both no-store', async () => {
  const w = world();
  assert.equal((await w.call('GET', 'nothing')).status, 404);
  assert.equal((await w.call('GET', '')).status, 404);
  const r = await w.call('GET', 'login');
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('allow'), 'POST');
  assert.equal((await w.call('POST', 'overview')).headers.get('allow'), 'GET');
  assert.equal((await w.call('DELETE', 'staff')).headers.get('allow'), 'GET, POST');
});

test('the path form works as well as the rewritten form', async () => {
  const w = world();
  const jar = await w.signIn();
  assert.equal((await w.call('GET', 'me', { jar, path: true })).status, 200);
  const r = await w.call('POST', 'messages/status', { jar, path: true, body: { id: uuid(), status: 'read' } });
  assert.equal(r.code, 'not_found', 'reached the messages/status handler');
});

// ---------------------------------------------------------------- POST checks

test('a POST from another site, or not JSON, is refused before anything is read', async () => {
  const w = world();
  const jar = await w.signIn();
  const before = w.auth.calls.length;
  const evil = await w.call('POST', 'staff', { jar, origin: 'https://evil.example', body: { name: 'X', email: 'x@example.com', role: 'owner' } });
  assert.equal(evil.status, 403);
  assert.equal(evil.code, 'cross_origin');
  const noOrigin = await w.call('POST', 'login', { origin: null, body: OWNER });
  assert.equal(noOrigin.code, 'cross_origin');
  const crossSite = await w.call('POST', 'login', { headers: { 'sec-fetch-site': 'cross-site' }, body: OWNER });
  assert.equal(crossSite.code, 'cross_origin');
  for (const type of [null, 'text/plain', 'application/x-www-form-urlencoded']) {
    const r = await w.call('POST', 'login', { type, body: OWNER });
    assert.equal(r.status, 415, String(type));
    assert.equal(r.code, 'not_json');
  }
  assert.equal(w.auth.calls.length, before, 'Auth was not asked');
  assert.equal(w.store.staff.length, 2, 'nobody was added');
  // Sec-Fetch-Site: same-origin stands in for a missing Origin.
  const ok = await w.call('POST', 'login', { origin: null, headers: { 'sec-fetch-site': 'same-origin' }, body: OWNER });
  assert.equal(ok.status, 200);
});

test('a body that is not a JSON object, or too big, is refused', async () => {
  const w = world();
  const jar = await w.signIn();
  assert.equal((await w.call('POST', 'messages/status', { jar, raw: '[1,2]' })).code, 'bad_json');
  assert.equal((await w.call('POST', 'messages/status', { jar, raw: '{oops' })).status, 400);
  assert.equal((await w.call('POST', 'messages/status', { jar, raw: JSON.stringify({ x: 'y'.repeat(11000) }) })).status, 413);
});

// ---------------------------------------------------------------- sign-in

test('sign-in: a wrong password, an unknown address, someone not on the team and someone deactivated get one answer', async () => {
  const w = world();
  const outsider = w.auth.addUser('outsider@example.com', 'outsider password');
  const gone = w.store.addRow(w.auth.addUser('gone@example.com', 'gone password one'), 'Gone', 'staff', { active: false });
  const tries = [
    { email: OWNER.email, password: 'not the password' },
    { email: 'nobody@example.com', password: 'whatever it is' },
    { email: outsider.email, password: 'outsider password' },
    { email: 'gone@example.com', password: 'gone password one' },
  ];
  const answers = [];
  for (const t of tries) {
    const r = await w.call('POST', 'login', { body: t, headers: { 'x-real-ip': `198.51.100.${answers.length}` } });
    answers.push({ status: r.status, data: r.data, cookies: r.setCookies });
  }
  for (const a of answers) assert.deepEqual(a, answers[0]);
  assert.deepEqual(answers[0], { status: 401, data: { error: { code: 'invalid_login', message: WRONG_LOGIN, field: null } }, cookies: [] });
  assert.equal(w.auth.sessionsOf(outsider.id), 0, 'the session Auth made for someone not on the team was ended');
  assert.equal(w.auth.sessionsOf(gone.user_id), 0);
  assert.equal(w.store.auditRows.length, 0);
});

test('sign-in: an empty or malformed request is a plain 400', async () => {
  const w = world();
  for (const body of [{}, { email: 'x' }, { email: OWNER.email }, { email: OWNER.email, password: 123 }, { email: 'not an email', password: 'x'.repeat(12) }]) {
    const r = await w.call('POST', 'login', { body });
    assert.equal(r.status, 400);
    assert.equal(r.code, 'invalid_login');
  }
});

test('sign-in: two HttpOnly __Host- cookies, who you are, and an audit row', async () => {
  const w = world();
  const r = await w.call('POST', 'login', { body: { email: ' Sasha@Example.com ', password: OWNER.password } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { ok: true, me: { id: w.owner.id, name: 'Sasha', email: OWNER.email, role: 'owner', must_change_password: false } });
  assert.equal(r.setCookies.length, 2);
  const [access, refresh] = r.setCookies;
  assert.ok(access.startsWith(`${ACCESS_COOKIE}=`));
  assert.ok(refresh.startsWith(`${REFRESH_COOKIE}=`));
  for (const c of r.setCookies) for (const a of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(c.includes(a), a);
  assert.ok(refresh.includes('Max-Age=2592000'));
  assert.ok(!JSON.stringify(r.data).includes('rt-'), 'no token in the body');
  assert.deepEqual(w.store.auditRows.map((a) => a.action), ['sign_in']);
  assert.ok(w.store.row(w.owner.id).last_seen_at);
});

test('sign-in limits: 20 tries per connection in 10 minutes, 10 per address in 15, counted right or wrong', async () => {
  assert.deepEqual(RATE_LIMITS.login, { max: 20, windowSeconds: 600 });
  assert.deepEqual(RATE_LIMITS.login_email, { max: 10, windowSeconds: 900 });
  const w = world();
  for (let i = 1; i <= 20; i++) {
    const r = await w.call('POST', 'login', { body: { email: `person${i}@example.com`, password: 'wrong password' } });
    assert.equal(r.status, 401, `try ${i}`);
  }
  const signIns = w.auth.calls.filter((c) => c === 'signIn').length;
  const r21 = await w.call('POST', 'login', { body: OWNER });
  assert.equal(r21.status, 429, 'the 21st try, even with the right password');
  assert.equal(r21.code, 'rate_limited');
  assert.equal(r21.data.error.message, RATE_LIMIT_MESSAGE);
  assert.equal(r21.headers.get('retry-after'), '600');
  assert.equal(w.auth.calls.filter((c) => c === 'signIn').length, signIns, 'Auth was not asked');

  const v = world();
  for (let i = 1; i <= 10; i++) {
    const r = await v.call('POST', 'login', { body: { email: OWNER.email, password: 'wrong password' }, headers: { 'x-real-ip': `198.51.100.${i}` } });
    assert.equal(r.status, 401);
  }
  const r11 = await v.call('POST', 'login', { body: OWNER, headers: { 'x-real-ip': '198.51.100.99' } });
  assert.equal(r11.status, 429, 'the 11th try at one address, from another connection');
  assert.equal(r11.data.error.message, RATE_LIMIT_EMAIL_MESSAGE);
});

// ---------------------------------------------------------------- guarding

test('wrong role: staff see everything but the team, which answers 403 forbidden', async () => {
  const w = world();
  w.store.messages.push({ id: uuid(), created_at: '2026-12-09 14:00:00+00', kind: 'contact', status: 'new', from_name: 'Pat', body: 'Hi' });
  const jar = await w.signIn(STAFF);
  assert.equal((await w.call('GET', 'overview', { jar })).status, 200);
  assert.equal((await w.call('GET', 'messages', { jar })).status, 200);
  assert.equal((await w.call('POST', 'messages/status', { jar, body: { id: w.store.messages[0].id, status: 'read' } })).status, 200);
  for (const [method, route, body] of [['GET', 'staff'], ['POST', 'staff', { name: 'X', email: 'x@example.com', role: 'owner' }], ['POST', 'staff/reset', { id: w.owner.id }], ['POST', 'staff/update', { id: w.owner.id, name: 'X', role: 'staff', active: false }]]) {
    const r = await w.call(method, route, { jar, body });
    assert.equal(r.status, 403, route);
    assert.equal(r.code, 'forbidden', route);
  }
  assert.equal(w.store.row(w.owner.id).role, 'owner');
  assert.equal(w.store.staff.length, 2);
});

test('a temporary password reaches nothing until it is changed', async () => {
  const w = world();
  const ownerJar = await w.signIn();
  const add = await w.call('POST', 'staff', { jar: ownerJar, body: { name: 'Robin', email: 'Robin@Example.com', role: 'owner' } });
  assert.equal(add.status, 201);
  const temp = add.data.temporary_password;
  assert.match(temp, TEMP_PATTERN);

  const login = await w.call('POST', 'login', { body: { email: 'robin@example.com', password: temp } });
  assert.equal(login.status, 200);
  assert.equal(login.data.me.must_change_password, true);
  let jar = apply({}, login.setCookies);

  for (const [method, route, body] of [['GET', 'overview'], ['GET', 'messages'], ['POST', 'messages/status', { id: uuid(), status: 'read' }], ['GET', 'staff'], ['POST', 'staff', { name: 'Y', email: 'y@example.com', role: 'staff' }]]) {
    const r = await w.call(method, route, { jar, body });
    assert.equal(r.status, 403, route);
    assert.equal(r.code, 'password_change_required', route);
  }
  assert.equal((await w.call('GET', 'me', { jar })).data.me.must_change_password, true);

  const change = await w.call('POST', 'password', { jar, body: { current: temp, new: 'robin chose this one' } });
  assert.equal(change.status, 200);
  assert.equal(change.data.signed_in, true);
  assert.equal(change.data.me.must_change_password, false);
  const oldJar = jar;
  jar = apply(jar, change.setCookies);
  assert.equal((await w.call('GET', 'overview', { jar })).status, 200);
  assert.equal((await w.call('GET', 'staff', { jar })).status, 200, 'Robin is an owner');
  assert.equal((await w.call('GET', 'me', { jar: oldJar })).status, 401, 'the cookies from the temporary password are dead');
  assert.equal((await w.call('POST', 'login', { body: { email: 'robin@example.com', password: temp } })).status, 401);
});

test('inactive: a staff row switched off refuses a live session at once', async () => {
  const w = world();
  const jar = await w.signIn(STAFF);
  assert.equal((await w.call('GET', 'me', { jar })).status, 200);
  w.store.row(w.staffer.id).active = false; // nothing changed in Auth: the session there is still good
  const r = await w.call('GET', 'me', { jar });
  assert.equal(r.status, 401);
  assert.equal(r.code, 'signed_out');
  assert.deepEqual(r.setCookies, []);
});

// ---------------------------------------------------------------- sessions

test('an expired access token is refreshed once; the new cookies go on the answer', async () => {
  const w = world();
  let jar = await w.signIn();
  w.clock.t += 2 * HOUR;
  const r = await w.call('GET', 'overview', { jar });
  assert.equal(r.status, 200);
  assert.equal(r.setCookies.length, 2);
  const next = apply(jar, r.setCookies);
  assert.notEqual(next[ACCESS_COOKIE], jar[ACCESS_COOKIE]);
  assert.notEqual(next[REFRESH_COOKIE], jar[REFRESH_COOKIE]);
  jar = next;
  const refreshes = w.auth.calls.filter((c) => c === 'refresh').length;
  assert.equal((await w.call('GET', 'me', { jar })).status, 200);
  assert.equal(w.auth.calls.filter((c) => c === 'refresh').length, refreshes, 'the new access token is used, not refreshed again');
});

test('a refresh that fails answers 401 and clears nothing', async () => {
  const w = world();
  const jar = await w.signIn();
  w.clock.t += 2 * HOUR;
  const first = await w.call('GET', 'me', { jar });
  assert.equal(first.status, 200);
  w.clock.t += 60 * 1000; // past the 10 second reuse interval
  const stale = await w.call('GET', 'me', { jar }); // the old refresh token, as a stale tab would send it
  assert.equal(stale.status, 401);
  assert.equal(stale.code, 'signed_out');
  assert.deepEqual(stale.setCookies, [], 'no Set-Cookie: the browser keeps whatever newer cookies it has');
  assert.equal((await w.call('GET', 'me', { jar: apply(jar, first.setCookies) })).status, 200, 'the renewed cookies still work');
});

test('two requests with the same expired token at once: neither signs the person out', async () => {
  const w = world();
  const jar = await w.signIn();
  w.clock.t += 2 * HOUR;
  const [a, b] = await Promise.all([w.call('GET', 'overview', { jar }), w.call('GET', 'messages', { jar })]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  for (const r of [a, b]) {
    assert.equal(r.setCookies.length, 2);
    assert.ok(r.setCookies.every((c) => !c.includes('Max-Age=0')), 'nothing cleared');
  }
  assert.equal((await w.call('GET', 'me', { jar: apply(jar, a.setCookies) })).status, 200);
  assert.equal((await w.call('GET', 'me', { jar: apply(jar, b.setCookies) })).status, 200);
});

test('Auth unreachable: 503, never signed out, cookies kept', async () => {
  const w = world();
  const jar = await w.signIn();
  w.auth.down.on = true;
  for (const [method, route] of [['GET', 'overview'], ['GET', 'me'], ['POST', 'login']]) {
    const r = await w.call(method, route, { jar, body: OWNER });
    assert.equal(r.status, 503, route);
    assert.equal(r.code, 'unavailable', route);
    assert.deepEqual(r.setCookies, []);
  }
  w.clock.t += 2 * HOUR;
  assert.equal((await w.call('GET', 'me', { jar })).status, 503, 'a refresh that cannot be tried is not a sign-out');
  w.auth.down.on = false;
  assert.equal((await w.call('GET', 'me', { jar })).status, 200);
});

test('Supabase settings missing: the portal says which variables', async () => {
  const w = world();
  w.deps.auth = supabaseAuth({ SUPABASE_URL: 'https://example.supabase.co' });
  const r = await w.call('POST', 'login', { body: OWNER });
  assert.equal(r.status, 503);
  assert.equal(r.code, 'not_configured');
  assert.match(r.data.error.message, /SUPABASE_PUBLISHABLE_KEY/);
  assert.doesNotMatch(r.data.error.message, /SUPABASE_URL is/);
  const me = await w.call('GET', 'me', { jar: { [ACCESS_COOKIE]: 'h.e30.s', [REFRESH_COOKIE]: 'r' } });
  assert.equal(me.code, 'not_configured');
});

test('sign-out ends the session at Supabase and the old cookies stop working', async () => {
  const w = world();
  const jar = await w.signIn();
  const out = await w.call('POST', 'logout', { jar });
  assert.equal(out.status, 200);
  assert.equal(out.setCookies.length, 2);
  assert.ok(out.setCookies.every((c) => c.includes('Max-Age=0')));
  assert.deepEqual(apply(jar, out.setCookies), {});
  assert.equal(w.auth.sessionsOf(w.owner.user_id), 0);
  const replay = await w.call('GET', 'overview', { jar });
  assert.equal(replay.status, 401, 'a copy of the old cookies is refused');
  w.clock.t += 2 * HOUR;
  assert.equal((await w.call('GET', 'overview', { jar })).status, 401, 'and its refresh token cannot bring it back');
  assert.ok(w.store.auditRows.some((a) => a.action === 'sign_out'));
});

test('sign-out while Auth is down keeps the cookies and says so', async () => {
  const w = world();
  const jar = await w.signIn();
  w.auth.calls.length = 0;
  const origSignOut = w.auth.signOut;
  w.auth.signOut = async () => ({ ok: false, error: { kind: 'unavailable', code: 'auth_unreachable' } });
  const r = await w.call('POST', 'logout', { jar });
  assert.equal(r.status, 503);
  assert.deepEqual(r.setCookies, []);
  w.auth.signOut = origSignOut;
});

// ---------------------------------------------------------------- password change

test('password change: the rules, a wrong current password, and every other session ends', async () => {
  const w = world();
  let phone = await w.signIn();
  const laptop = await w.signIn();
  const tryNew = async (current, next) => w.call('POST', 'password', { jar: phone, body: { current, new: next } });

  const cases = [
    [OWNER.password, 'short', 'password_too_short'],
    [OWNER.password, 'x'.repeat(73), 'password_too_long'],
    [OWNER.password, OWNER.password, 'password_unchanged'],
    [OWNER.password, OWNER.email, 'password_is_email'],
    [OWNER.password, undefined, 'password_required'],
    ['', 'a good new password', 'current_required'],
  ];
  for (const [current, next, code] of cases) {
    const r = await tryNew(current, next);
    assert.equal(r.status, 400, code);
    assert.equal(r.code, code);
    assert.equal(r.data.error.field, code === 'current_required' ? 'current' : 'new');
  }
  const wrong = await tryNew('not my password', 'a good new password');
  assert.equal(wrong.code, 'wrong_password');
  assert.equal(wrong.data.error.field, 'current');

  const ok = await tryNew(OWNER.password, 'a good new password');
  assert.equal(ok.status, 200);
  assert.equal(ok.data.signed_in, true);
  const oldPhone = phone;
  phone = apply(phone, ok.setCookies);
  assert.equal((await w.call('GET', 'me', { jar: phone })).status, 200, 'this device stays signed in');
  assert.equal((await w.call('GET', 'me', { jar: laptop })).status, 401, 'the other device is signed out');
  assert.equal((await w.call('GET', 'me', { jar: oldPhone })).status, 401, 'this device\'s old cookies are dead too');
  assert.equal(w.auth.sessionsOf(w.owner.user_id), 1);
  assert.equal((await w.call('POST', 'login', { body: OWNER })).status, 401);
  assert.equal((await w.call('POST', 'login', { body: { email: OWNER.email, password: 'a good new password' } })).status, 200);
  assert.ok(w.store.auditRows.some((a) => a.action === 'password_changed'));
});

// ---------------------------------------------------------------- the team

test('add a person: a temporary password once, lower-case email, must change it', async () => {
  const w = world();
  const jar = await w.signIn();
  const r = await w.call('POST', 'staff', { jar, body: { name: '  Lee  Park ', email: 'Lee@Example.com', role: 'staff' } });
  assert.equal(r.status, 201);
  assert.match(r.data.temporary_password, TEMP_PATTERN);
  assert.equal(r.data.reactivated, false);
  assert.deepEqual({ ...r.data.staff, id: 'x', created_at: 'x' }, { id: 'x', name: 'Lee Park', email: 'lee@example.com', role: 'staff', active: true, must_change_password: true, last_seen_at: null, created_at: 'x', you: false });
  assert.equal(w.auth.users.size, 3);
  assert.ok(w.auth.calls.includes('createUser'));

  const list = await w.call('GET', 'staff', { jar });
  assert.equal(list.data.staff.length, 3);
  assert.ok(!JSON.stringify(list.data).includes(r.data.temporary_password), 'the list never shows a temporary password');
  assert.equal(list.data.staff.find((s) => s.you).id, w.owner.id);

  const again = await w.call('POST', 'staff', { jar, body: { name: 'Lee', email: 'lee@example.com', role: 'owner' } });
  assert.equal(again.status, 409);
  assert.equal(again.code, 'already_on_team');

  for (const [body, field] of [[{ name: '', email: 'a@example.com', role: 'staff' }, 'name'], [{ name: 'A', email: 'nope', role: 'staff' }, 'email'], [{ name: 'A', email: 'a@example.com', role: 'admin' }, 'role'], [{ name: 'x'.repeat(81), email: 'a@example.com', role: 'staff' }, 'name']]) {
    const bad = await w.call('POST', 'staff', { jar, body });
    assert.equal(bad.status, 400, field);
    assert.equal(bad.data.error.field, field);
  }
});

test('add a person Auth already knows: their account is reused, not duplicated', async () => {
  const w = world();
  const jar = await w.signIn();
  const known = w.auth.addUser('known@example.com', 'some old password');
  w.auth.sessions.set('old-session', { userId: known.id });
  const r = await w.call('POST', 'staff', { jar, body: { name: 'Known', email: 'known@example.com', role: 'staff' } });
  assert.equal(r.status, 201);
  assert.equal(w.auth.users.size, 3, 'no second Auth user');
  assert.equal(w.store.staff.find((s) => s.email === 'known@example.com').user_id, known.id);
  assert.equal(w.auth.sessionsOf(known.id), 0, 'their old sessions ended with the new password');
  assert.equal((await w.call('POST', 'login', { body: { email: 'known@example.com', password: r.data.temporary_password } })).status, 200);
});

test('add the address of someone deactivated: they are re-activated with a new temporary password', async () => {
  const w = world();
  const jar = await w.signIn();
  const off = await w.call('POST', 'staff/update', { jar, body: { id: w.staffer.id, name: 'Jo', role: 'staff', active: false } });
  assert.equal(off.status, 200);
  const r = await w.call('POST', 'staff', { jar, body: { name: 'Jo Again', email: STAFF.email, role: 'staff' } });
  assert.equal(r.status, 201);
  assert.equal(r.data.reactivated, true);
  assert.equal(r.data.staff.id, w.staffer.id);
  assert.equal(r.data.staff.must_change_password, true);
  const login = await w.call('POST', 'login', { body: { email: STAFF.email, password: r.data.temporary_password } });
  assert.equal(login.status, 200, 'the ban was lifted');
});

test('reset a password: a new temporary one, and their sessions end at once', async () => {
  const w = world();
  const ownerJar = await w.signIn();
  const joJar = await w.signIn(STAFF);
  const r = await w.call('POST', 'staff/reset', { jar: ownerJar, body: { id: w.staffer.id } });
  assert.equal(r.status, 200);
  assert.match(r.data.temporary_password, TEMP_PATTERN);
  assert.equal(r.data.staff.must_change_password, true);
  assert.equal((await w.call('GET', 'me', { jar: joJar })).status, 401, 'their old session is refused');
  assert.equal(w.auth.sessionsOf(w.staffer.user_id), 0);
  assert.equal((await w.call('POST', 'login', { body: STAFF })).status, 401, 'their old password is gone');
  const login = await w.call('POST', 'login', { body: { email: STAFF.email, password: r.data.temporary_password } });
  assert.equal(login.data.me.must_change_password, true);

  const self = await w.call('POST', 'staff/reset', { jar: ownerJar, body: { id: w.owner.id } });
  assert.equal(self.status, 409);
  assert.equal(self.code, 'cannot_change_self');
  assert.equal((await w.call('POST', 'staff/reset', { jar: ownerJar, body: { id: 'nope' } })).status, 400);
  assert.equal((await w.call('POST', 'staff/reset', { jar: ownerJar, body: { id: uuid() } })).code, 'not_found');
  w.store.row(w.staffer.id).active = false;
  assert.equal((await w.call('POST', 'staff/reset', { jar: ownerJar, body: { id: w.staffer.id } })).code, 'inactive');
});

test('update: roles, deactivation that takes effect at once, re-activation, and no changing yourself', async () => {
  const w = world();
  const ownerJar = await w.signIn();
  let joJar = await w.signIn(STAFF);

  const demoteSelf = await w.call('POST', 'staff/update', { jar: ownerJar, body: { id: w.owner.id, name: 'Sasha', role: 'staff', active: true } });
  assert.equal(demoteSelf.status, 409);
  assert.equal(demoteSelf.code, 'cannot_change_self');
  const offSelf = await w.call('POST', 'staff/update', { jar: ownerJar, body: { id: w.owner.id, name: 'Sasha', role: 'owner', active: false } });
  assert.equal(offSelf.code, 'cannot_change_self');
  assert.equal((await w.call('POST', 'staff/update', { jar: ownerJar, body: { id: w.owner.id, name: 'Sasha B', role: 'owner', active: true } })).status, 200, 'renaming yourself is fine');

  const promote = await w.call('POST', 'staff/update', { jar: ownerJar, body: { id: w.staffer.id, name: 'Jo', role: 'owner', active: true } });
  assert.equal(promote.status, 200);
  assert.equal((await w.call('GET', 'staff', { jar: joJar })).status, 200, 'Jo is an owner now');

  const off = await w.call('POST', 'staff/update', { jar: ownerJar, body: { id: w.staffer.id, name: 'Jo', role: 'owner', active: false } });
  assert.equal(off.status, 200);
  assert.equal(off.data.staff.active, false);
  assert.equal(off.data.warning, undefined);
  assert.equal((await w.call('GET', 'me', { jar: joJar })).status, 401, 'refused at once');
  assert.equal(w.auth.sessionsOf(w.staffer.user_id), 0, 'Auth sessions ended too');
  assert.ok(w.auth.users.get(w.staffer.user_id).bannedUntil > w.clock.now(), 'banned at Auth');
  assert.equal((await w.call('POST', 'login', { body: STAFF })).code, 'invalid_login');

  const on = await w.call('POST', 'staff/update', { jar: ownerJar, body: { id: w.staffer.id, name: 'Jo', role: 'staff', active: true } });
  assert.equal(on.status, 200);
  assert.match(on.data.temporary_password, TEMP_PATTERN);
  assert.equal(on.data.staff.must_change_password, true);
  const login = await w.call('POST', 'login', { body: { email: STAFF.email, password: on.data.temporary_password } });
  assert.equal(login.status, 200);
  joJar = apply({}, login.setCookies);
  assert.equal((await w.call('GET', 'overview', { jar: joJar })).code, 'password_change_required');

  for (const [body, field] of [[{ id: 'x', name: 'A', role: 'staff', active: true }, 'id'], [{ id: w.staffer.id, name: '', role: 'staff', active: true }, 'name'], [{ id: w.staffer.id, name: 'A', role: 'boss', active: true }, 'role'], [{ id: w.staffer.id, name: 'A', role: 'staff', active: 'yes' }, 'active']]) {
    const bad = await w.call('POST', 'staff/update', { jar: ownerJar, body });
    assert.equal(bad.status, 400, field);
    assert.equal(bad.data.error.field, field);
  }
  assert.equal((await w.call('POST', 'staff/update', { jar: ownerJar, body: { id: uuid(), name: 'A', role: 'staff', active: true } })).code, 'not_found');
});

test('deactivation while Auth is down still locks them out of the portal, with a warning', async () => {
  const w = world();
  const ownerJar = await w.signIn();
  const joJar = await w.signIn(STAFF);
  const orig = w.auth.updateUser;
  w.auth.updateUser = async () => ({ ok: false, error: { kind: 'unavailable', code: 'auth_unreachable' } });
  const off = await w.call('POST', 'staff/update', { jar: ownerJar, body: { id: w.staffer.id, name: 'Jo', role: 'staff', active: false } });
  w.auth.updateUser = orig;
  assert.equal(off.status, 200);
  assert.ok(off.data.warning);
  assert.equal((await w.call('GET', 'me', { jar: joJar })).status, 401);
  assert.equal((await w.call('POST', 'login', { body: STAFF })).code, 'invalid_login');
});

// ---------------------------------------------------------------- overview and messages

test('overview: every event with its numbers, and whether email is on', async () => {
  const w = world();
  const jar = await w.signIn();
  const r = await w.call('GET', 'overview', { jar });
  assert.equal(r.status, 200);
  assert.equal(r.data.events.length, 1);
  assert.deepEqual(r.data.events[0], { slug: 'dec19', name: 'December Circuit', status: 'open', kind: 'paid', event_date: '2026-12-19', start_time: '16:00', city: 'Jacksonville Beach', capacity: 80, upcoming: true, registrations: 2, going: 3, adults: 2, youth: 1, unpaid_registrations: 1, owed_cents: 3000, volunteers: 1, new_messages: 1, updated_at: null, results: 0, results_published_at: null, open_claims: 0, media: 0, date_passed: false });
  assert.equal(r.data.pass_emails_waiting, 2);
  assert.deepEqual(r.data.email, { configured: false, team_inbox: 0 });

  const on = world({ env: { RESEND_API_KEY: 're_test', EMAIL_FROM: 'Sunset Circuit <passes@example.com>', TEAM_INBOX: 'a@example.com, b@example.com' } });
  const r2 = await on.call('GET', 'overview', { jar: await on.signIn() });
  assert.deepEqual(r2.data.email, { configured: true, team_inbox: 2 });
});

test('messages: newest first, 50 at a time, then the rest; status new, read and done', async () => {
  const w = world();
  for (let i = 0; i < 60; i++) {
    const t = new Date(START - i * 60000).toISOString().replace('T', ' ').replace('Z', '+00');
    w.store.messages.push({ id: uuid(), created_at: t, kind: i % 2 ? 'contact' : 'booking', status: 'new', from_name: `Sender ${i}`, from_email: `s${i}@example.com`, body: `Message ${i}`, details: i % 2 ? {} : { guests: 40 } });
  }
  const jar = await w.signIn(STAFF);
  const p1 = await w.call('GET', 'messages', { jar });
  assert.equal(p1.data.messages.length, 50);
  assert.equal(p1.data.messages[0].text, 'Message 0', 'newest first');
  assert.ok(p1.data.next);
  const p2 = await w.call('GET', `messages?before=${encodeURIComponent(p1.data.next)}`, { jar });
  assert.equal(p2.data.messages.length, 10);
  assert.equal(p2.data.messages[0].text, 'Message 50');
  assert.equal(p2.data.next, null);
  const viaPath = await w.call('GET', `messages?before=${encodeURIComponent(p1.data.next)}`, { jar, path: true });
  assert.deepEqual(viaPath.data, p2.data, 'the cursor passes through the path form too');
  assert.equal((await w.call('GET', 'messages?before=nonsense', { jar })).code, 'bad_cursor');

  const id = p1.data.messages[0].id;
  for (const status of ['read', 'done', 'new']) {
    const r = await w.call('POST', 'messages/status', { jar, body: { id, status } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { ok: true, message: { id, status } });
  }
  assert.equal(w.store.auditRows.filter((a) => a.action === 'message_status').length, 3);
  assert.equal((await w.call('POST', 'messages/status', { jar, body: { id, status: 'archived' } })).data.error.field, 'status');
  assert.equal((await w.call('POST', 'messages/status', { jar, body: { id: 'x', status: 'read' } })).data.error.field, 'id');
  assert.equal((await w.call('POST', 'messages/status', { jar, body: { id: uuid(), status: 'read' } })).status, 404);
});

// ---------------------------------------------------------------- logs

test('logs carry codes and counts only: no address, name, password, token or cookie', async () => {
  const w = world();
  const secrets = [OWNER.email, OWNER.password, STAFF.email, STAFF.password, 'Sasha', 'Robin', 'robin@example.com'];
  let jar = await w.signIn();
  const add = await w.call('POST', 'staff', { jar, body: { name: 'Robin', email: 'robin@example.com', role: 'staff' } });
  secrets.push(add.data.temporary_password);
  const reset = await w.call('POST', 'staff/reset', { jar, body: { id: add.data.staff.id } });
  secrets.push(reset.data.temporary_password);
  await w.call('POST', 'login', { body: { email: OWNER.email, password: 'a wrong one here' } });
  const change = await w.call('POST', 'password', { jar, body: { current: OWNER.password, new: 'the next password' } });
  secrets.push('the next password');
  jar = apply(jar, change.setCookies);
  w.clock.t += 2 * HOUR;
  await w.call('GET', 'overview', { jar });
  w.auth.down.on = true;
  await w.call('GET', 'me', { jar });
  w.auth.down.on = false;
  await w.call('POST', 'logout', { jar });
  for (const v of Object.values(jar)) secrets.push(v);
  for (const t of w.auth.calls) assert.equal(typeof t, 'string');

  assert.ok(w.lines.length > 5);
  for (const line of w.lines) {
    for (const s of secrets) assert.ok(!line.includes(s), `a log line holds something private: ${line.slice(0, 60)}`);
    assert.doesNotMatch(line, /rt-\d|h\.ey|__Host-/);
  }
  assert.ok(w.lines.some((l) => /^admin: POST login 200$/.test(l)));
  assert.ok(w.lines.some((l) => /^admin: GET me 503$/.test(l)));
});
