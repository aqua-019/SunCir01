// The event screen's routes end to end, with no network and no database: handleAdmin runs against a small in-memory
// Auth and an in-memory store that applies the same rules as supabase/migrations/0005_entrants_checkin.sql, with a
// lock per sign-up like the row lock there, so two requests at once can be tested.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { checkPaymentChange, checkinAfter, paymentAfter, PEOPLE_FIXED } from '../lib/admin/entrants.js';

const SITE = 'https://suncirc-git-step-5.vercel.app';
const START = Date.parse('2026-12-19T21:00:00Z'); // 4:00 PM in New York, on the day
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

// ---------------------------------------------------------------- a store with the 0005 rules

function makeStore(clock) {
  const staff = [];
  const events = [];
  const regs = [];
  const people = [];
  const auditRows = [];
  const calls = [];
  const down = { on: false, audit: false };
  const locks = new Map();
  const iso = () => new Date(clock.now()).toISOString().replace('Z', '+00:00');
  const raise = (code) => { throw Object.assign(new Error(code), { code: 'P0001', message: code }); };
  const nameOf = (staffId) => staff.find((s) => s.id === staffId)?.display_name ?? null;

  // One change at a time per sign-up, like SELECT ... FOR UPDATE. The tick in the middle lets a second request run
  // up to the lock while the first is still inside it.
  async function locked(regId, fn) {
    const before = locks.get(regId) || Promise.resolve();
    let release;
    const mine = new Promise((r) => { release = r; });
    locks.set(regId, before.then(() => mine));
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

  function regJson(r) {
    return {
      id: r.id, event_id: r.event_id, pass_code: r.pass_code, created_at: r.created_at, contact_email: r.contact_email,
      contact_phone: r.contact_phone, news_opt_in: r.news_opt_in, photo_permission: r.photo_permission,
      privacy_note: r.privacy_note, waiver_signed_name: r.waiver_signed_name, waiver_signed_at: r.created_at,
      total_cents: r.total_cents, payment_status: r.payment_status, payment_method: r.payment_method,
      payment_note: r.payment_note, paid_at: r.paid_at, paid_by: nameOf(r.paid_by),
      answers: r.answers || [], form_version: r.form_version ?? null, waiver: r.waiver ?? null,
      people: people.filter((p) => p.registration_id === r.id).sort((a, b) => a.seq - b.seq).map((p) => ({
        id: p.id, name: p.full_name, division: p.division, checked_in_at: p.checked_in_at, checked_in_by: nameOf(p.checked_in_by),
        answers: p.answers || [],
      })),
    };
  }

  function totals(eventId) {
    const e = events.find((x) => x.id === eventId);
    const rs = regs.filter((r) => r.event_id === eventId);
    const ps = people.filter((p) => p.event_id === eventId);
    const unpaid = rs.filter((r) => r.payment_status === 'unpaid');
    return {
      registrations: rs.length, unpaid_registrations: unpaid.length, owed_cents: unpaid.reduce((n, r) => n + r.total_cents, 0),
      people: ps.length, adults: ps.filter((p) => p.division === 'adult').length, youth: ps.filter((p) => p.division === 'youth').length,
      checked_in: ps.filter((p) => p.checked_in_at).length, capacity: e.capacity,
      spots_left: e.capacity == null ? null : Math.max(e.capacity - ps.length, 0),
    };
  }

  const answer = (r, changed) => ({ changed, registration: regJson(r), totals: totals(r.event_id) });
  const findReg = (id) => regs.find((r) => r.id === id) || raise('registration_not_found');

  const waivers = new Map();
  let published = null;
  return {
    staff, events, regs, people, auditRows, calls, down, waivers,
    publish(doc) { published = doc; },
    async site() { if (down.site) throw Object.assign(new Error('x'), { code: 'ECONNRESET' }); return { published: published ? { id: uuid(), number: 3, doc: published } : null, draft: null, versions: [] }; },
    async waiver(id) { calls.push('waiver'); if (down.on) throw Object.assign(new Error('x'), { code: 'ECONNRESET' }); return waivers.get(id) || null; },
    addStaff(user, name, role) {
      const row = { id: uuid(), user_id: user.id, email: user.email, display_name: name, role, active: true, must_change_password: false, last_seen_at: new Date(START).toISOString() };
      staff.push(row);
      return row;
    },
    addEvent(slug, kind, over = {}) {
      const e = { id: uuid(), slug, name: over.name || slug, status: 'open', kind, event_date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00', venue: 'Oceanfront Park', city: 'Jacksonville Beach', capacity: 80, fee_adult_cents: kind === 'paid' ? 2000 : 0, fee_youth_cents: kind === 'paid' ? 1000 : 0, ...over };
      events.push(e);
      return e;
    },
    // A sign-up as register_signup_v2 saves it.
    addSignup(event, list, over = {}) {
      const total = event.kind === 'paid' ? list.reduce((n, [, d]) => n + (d === 'adult' ? event.fee_adult_cents : event.fee_youth_cents), 0) : 0;
      const r = {
        id: uuid(), event_id: event.id, pass_code: over.pass_code || `SC-2345-6789-${String(regs.length).padStart(4, 'A')}`,
        created_at: iso(), contact_email: 'family@example.com', contact_phone: '904 555 0100', news_opt_in: false,
        photo_permission: true, privacy_note: null, waiver_signed_name: list[0][0], total_cents: total,
        payment_status: total ? 'unpaid' : 'free', payment_method: null, payment_note: null, paid_at: null, paid_by: null, ...over,
      };
      regs.push(r);
      for (const [name, division] of list) {
        people.push({ id: uuid(), seq: people.length + 1, registration_id: r.id, event_id: event.id, full_name: name, division, checked_in_at: null, checked_in_by: null });
      }
      return r;
    },
    peopleOf: (regId) => people.filter((p) => p.registration_id === regId).sort((a, b) => a.seq - b.seq),

    async staffByUserId(userId) {
      if (down.on) throw Object.assign(new Error('x'), { code: 'ECONNRESET' });
      const s = staff.find((x) => x.user_id === userId);
      return s ? { ...s } : null;
    },
    async seen() {},
    async audit(staffId, action, targetType, targetId, details) {
      if (down.audit) throw Object.assign(new Error('x'), { code: 'ETIMEDOUT' });
      auditRows.push({ staffId, action, targetType, targetId, details });
    },

    async eventDetail(slug) {
      calls.push('eventDetail');
      if (down.on) throw Object.assign(new Error('x'), { code: 'ECONNRESET' });
      const e = events.find((x) => x.slug === slug);
      if (!e) return null;
      return {
        today: '2026-12-19',
        event: { ...e },
        totals: totals(e.id),
        registrations: regs.filter((r) => r.event_id === e.id).map(regJson),
      };
    },

    async checkin(actorId, { registrationId, entrantIds, checkedIn }) {
      calls.push('checkin');
      actor(actorId, false);
      return locked(registrationId, () => {
        const r = findReg(registrationId);
        const mine = people.filter((p) => p.registration_id === r.id);
        if (entrantIds && entrantIds.some((id) => !mine.some((p) => p.id === id))) raise('entrant_not_found');
        const after = checkinAfter(mine, { entrantIds, checkedIn }, actorId, iso());
        for (const p of after.people) Object.assign(people.find((x) => x.id === p.id), { checked_in_at: p.checked_in_at, checked_in_by: p.checked_in_by });
        if (after.changed.length) {
          auditRows.push({ staffId: actorId, action: checkedIn ? 'checkin' : 'checkin_undo', targetType: 'registration', targetId: r.id, details: { people: after.changed.length, entrant_ids: after.changed, whole_signup: entrantIds == null } });
        }
        return answer(r, after.changed.length);
      });
    },

    async setPayment(actorId, next) {
      calls.push('setPayment');
      const who = actor(actorId, false);
      return locked(next.registrationId, () => {
        const r = findReg(next.registrationId);
        const rule = checkPaymentChange({ role: who.role, from: r.payment_status, to: next.status });
        if (rule) raise(rule);
        const after = paymentAfter(r, next, actorId, iso());
        const keys = Object.keys(after);
        const changed = keys.some((k) => after[k] !== r[k]);
        if (changed) {
          auditRows.push({ staffId: actorId, action: 'payment', targetType: 'registration', targetId: r.id, details: { from: r.payment_status, to: next.status, method: after.payment_method, total_cents: r.total_cents } });
          Object.assign(r, after);
        }
        return answer(r, changed);
      });
    },

    async updateRegistration(actorId, { registrationId, email, phone, people: names }) {
      calls.push('updateRegistration');
      actor(actorId, true);
      return locked(registrationId, () => {
        const r = findReg(registrationId);
        const mine = people.filter((p) => p.registration_id === r.id);
        if (names.some((n) => !mine.some((p) => p.id === n.id))) raise('entrant_not_found');
        const emailChanged = r.contact_email !== email;
        const phoneChanged = r.contact_phone !== phone;
        let namesChanged = 0;
        for (const n of names) {
          const p = mine.find((x) => x.id === n.id);
          if (p.full_name !== n.name) { p.full_name = n.name; namesChanged++; }
        }
        Object.assign(r, { contact_email: email, contact_phone: phone });
        const changed = emailChanged || phoneChanged || namesChanged > 0;
        if (changed) auditRows.push({ staffId: actorId, action: 'registration_corrected', targetType: 'registration', targetId: r.id, details: { email_changed: emailChanged, phone_changed: phoneChanged, names_changed: namesChanged } });
        return answer(r, changed);
      });
    },

    async removeRegistration(actorId, { registrationId, reason, expected }) {
      calls.push('removeRegistration');
      actor(actorId, true);
      return locked(registrationId, () => {
        const r = findReg(registrationId);
        if (expected && expected !== r.payment_status) raise('payment_changed');
        const mine = people.filter((p) => p.registration_id === r.id);
        regs.splice(regs.indexOf(r), 1);
        for (const p of mine) people.splice(people.indexOf(p), 1);
        auditRows.push({
          staffId: actorId, action: 'registration_removed', targetType: 'registration', targetId: r.id,
          details: { pass_code: r.pass_code, adults: mine.filter((p) => p.division === 'adult').length, youth: mine.filter((p) => p.division === 'youth').length, total_cents: r.total_cents, payment_status: r.payment_status, payment_method: r.payment_method, reason },
        });
        return { removed: { id: r.id, pass_code: r.pass_code }, totals: totals(r.event_id) };
      });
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
  const deps = {
    auth, store, env: {}, log: { info: say, warn: say, error: say },
    limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }),
    now: () => clock.now(), pick: undefined,
  };
  const sashaUser = auth.addUser('sasha@example.com');
  const joUser = auth.addUser('jo@example.com');
  const owner = store.addStaff(sashaUser, 'Sasha', 'owner');
  const staffer = store.addStaff(joUser, 'Jo', 'staff');

  const dec19 = store.addEvent('dec19', 'paid', { name: 'December Circuit' });
  const tampa = store.addEvent('tampa', 'hosted', { name: 'Tampa', status: 'closed', capacity: 150, event_date: '2027-04-10' });
  const draft = store.addEvent('dec17', 'free', { name: 'Sample', status: 'draft', capacity: null });
  const past = store.addEvent('oct14', 'paid', { name: 'October', status: 'past', event_date: '2026-10-14' });

  const ruiz = store.addSignup(dec19, [['Ana Ruiz', 'adult'], ['Leo Ruiz', 'youth'], ['Mia Ruiz', 'youth']], {
    pass_code: 'SC-2345-6789-AFHK', contact_email: 'ana@example.com', contact_phone: '+1 904 555 0100', news_opt_in: true,
    photo_permission: false, privacy_note: 'Please no photos of the kids',
  });
  clock.t += 60_000;
  const formula = store.addSignup(dec19, [['=HYPERLINK("http://evil")', 'adult']], { pass_code: 'SC-MRWX-Y234-5678', contact_email: 'x@example.com', contact_phone: null });
  const guest = store.addSignup(tampa, [['Guest One', 'adult']], { pass_code: 'SC-HKMR-WXY2-3456' });

  async function call(method, route, { body, as = 'owner', origin = SITE } = {}) {
    const [name, query] = route.split('?');
    const url = `${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`;
    const h = new Headers();
    if (as) h.set('cookie', `${ACCESS_COOKIE}=${encodeURIComponent(as === 'owner' ? sashaUser.token : joUser.token)}`);
    if (method === 'POST') { h.set('origin', origin); h.set('content-type', 'application/json'); }
    const res = await handleAdmin(new Request(url, { method, headers: h, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store', `${method} ${route} must say no-store`);
    const type = res.headers.get('content-type') || '';
    const bytes = Buffer.from(await res.arrayBuffer());
    const data = type.startsWith('application/json') ? JSON.parse(bytes.toString('utf8')) : null;
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, field: data?.error?.field, headers: res.headers, bytes, text: bytes.toString('utf8') };
  }

  return { clock, auth, store, lines, deps, call, owner, staffer, dec19, tampa, draft, past, ruiz, formula, guest };
}

const STEP5 = ['GET event', 'POST checkin', 'POST payment', 'POST registration/update', 'POST registration/remove', 'GET export'];
const peopleIds = (w, reg) => w.store.peopleOf(reg.id).map((p) => p.id);
const correction = (w, over = {}) => ({
  registration_id: w.ruiz.id, contact_email: 'ana@example.com', contact_phone: '+1 904 555 0100',
  people: w.store.peopleOf(w.ruiz.id).map((p) => ({ id: p.id, name: p.full_name })), ...over,
});

// ---------------------------------------------------------------- access

test('the six new routes: owner and staff see and check in; corrections, removal and export are for owners', () => {
  for (const key of STEP5) assert.ok(ROUTES[key], key);
  assert.deepEqual(ROUTES['GET event'].roles, ['owner', 'staff']);
  assert.deepEqual(ROUTES['POST checkin'].roles, ['owner', 'staff']);
  assert.deepEqual(ROUTES['POST payment'].roles, ['owner', 'staff']);
  assert.deepEqual(ROUTES['POST registration/update'].roles, ['owner']);
  assert.deepEqual(ROUTES['POST registration/remove'].roles, ['owner']);
  assert.deepEqual(ROUTES['GET export'].roles, ['owner']);
  for (const key of STEP5) assert.ok(!ROUTES[key].duringPasswordChange, `${key} waits for a new password`);
});

test('signed out: every new route answers 401 and reaches no data', async () => {
  const w = world();
  for (const key of STEP5) {
    const [method, route] = key.split(' ');
    const r = await w.call(method, `${route}?slug=dec19&event=dec19`, { as: null, body: { registration_id: w.ruiz.id, checked_in: true } });
    assert.equal(r.status, 401, key);
    assert.equal(r.code, 'signed_out', key);
  }
  assert.deepEqual(w.store.calls, []);
  assert.equal(w.store.auditRows.length, 0);
});

test('staff are refused the owner-only routes, and nothing changes', async () => {
  const w = world();
  const ids = peopleIds(w, w.ruiz);
  const tries = [
    ['POST', 'registration/update', correction(w, { contact_email: 'other@example.com' })],
    ['POST', 'registration/remove', { registration_id: w.ruiz.id, reason: 'test' }],
    ['GET', 'export?event=dec19'],
  ];
  for (const [method, route, body] of tries) {
    const r = await w.call(method, route, { as: 'staff', body });
    assert.equal(r.status, 403, route);
    assert.equal(r.code, 'forbidden', route);
    assert.equal(r.text.includes('Ana'), false, `${route} answers no entrant data`);
  }
  assert.deepEqual(w.store.calls, []);
  assert.equal(w.store.regs.length, 3);
  assert.equal(w.ruiz.contact_email, 'ana@example.com');
  assert.deepEqual(peopleIds(w, w.ruiz), ids);
  assert.equal(w.store.auditRows.length, 0);
});

test('a POST from another site is refused before anything is read', async () => {
  const w = world();
  const r = await w.call('POST', 'checkin', { origin: 'https://evil.example', body: { registration_id: w.ruiz.id, checked_in: true } });
  assert.equal(r.status, 403);
  assert.equal(r.code, 'cross_origin');
  assert.deepEqual(w.store.calls, []);
});

// ---------------------------------------------------------------- GET event

test('GET event: the event, its totals, and every sign-up with its people in sign-up order', async () => {
  const w = world();
  const r = await w.call('GET', 'event?slug=dec19', { as: 'staff' });
  assert.equal(r.status, 200);
  const d = r.data;
  assert.equal(d.event.slug, 'dec19');
  assert.equal(d.event.start_time, '16:00');
  assert.deepEqual(d.totals, {
    registrations: 2, people: 4, adults: 2, youth: 2, checked_in: 0, unpaid_registrations: 2, owed_cents: 6000, capacity: 80, spots_left: 76,
  });
  assert.equal(d.registrations.length, 2);
  const ruiz = d.registrations[0];
  assert.equal(ruiz.pass_code, 'SC-2345-6789-AFHK');
  assert.deepEqual(ruiz.people.map((p) => [p.name, p.division, p.checked_in_at]), [['Ana Ruiz', 'adult', null], ['Leo Ruiz', 'youth', null], ['Mia Ruiz', 'youth', null]]);
  assert.equal(ruiz.contact_email, 'ana@example.com');
  assert.equal(ruiz.contact_phone, '+1 904 555 0100');
  assert.equal(ruiz.news_opt_in, true);
  assert.equal(ruiz.photo_permission, false);
  assert.equal(ruiz.privacy_note, 'Please no photos of the kids');
  assert.equal(ruiz.waiver_name, 'Ana Ruiz');
  assert.equal(ruiz.total_cents, 4000);
  assert.equal(ruiz.payment_status, 'unpaid');
  assert.ok(ruiz.signed_up_at);
});

test('GET event: drafts, past and hosted events open too; an unknown or malformed slug is a plain answer', async () => {
  const w = world();
  assert.equal((await w.call('GET', 'event?slug=dec17')).data.event.status, 'draft');
  assert.equal((await w.call('GET', 'event?slug=oct14')).data.event.status, 'past');
  const tampa = await w.call('GET', 'event?slug=tampa');
  assert.equal(tampa.data.registrations[0].payment_status, 'free');
  assert.equal(tampa.data.totals.spots_left, 149);
  const nolimit = await w.call('GET', 'event?slug=dec17');
  assert.equal(nolimit.data.totals.spots_left, null);

  const unknown = await w.call('GET', 'event?slug=nope');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.code, 'not_found');
  for (const q of ['event', 'event?slug=', 'event?slug=Dec19', 'event?slug=..%2Fx']) {
    const bad = await w.call('GET', q);
    assert.equal(bad.status, 400, q);
    assert.equal(bad.field, 'slug', q);
  }
});

test('GET event: the database unreachable is a plain 500 with a code in the log', async () => {
  const w = world();
  w.store.eventDetail = async () => { throw Object.assign(new Error('ana@example.com'), { code: 'ECONNRESET' }); };
  const r = await w.call('GET', 'event?slug=dec19');
  assert.equal(r.status, 500);
  assert.equal(r.code, 'unavailable');
  assert.ok(w.lines.some((l) => l.includes('ECONNRESET')));
  assert.ok(!w.lines.join('\n').includes('ana@example.com'));
});

// ---------------------------------------------------------------- check-in

test('check-in: everyone on a sign-up, then undo; who did it and when is recorded', async () => {
  const w = world();
  const r = await w.call('POST', 'checkin', { as: 'staff', body: { registration_id: w.ruiz.id, checked_in: true } });
  assert.equal(r.status, 200);
  assert.equal(r.data.changed, 3);
  assert.ok(r.data.registration.people.every((p) => p.checked_in_at && p.checked_in_by === 'Jo'));
  assert.equal(r.data.totals.checked_in, 3);
  assert.equal(r.data.registration.payment_status, 'unpaid', 'check-in works whatever the payment status');
  assert.deepEqual(w.store.auditRows.map((a) => [a.action, a.staffId, a.targetId, a.details.people]), [['checkin', w.staffer.id, w.ruiz.id, 3]]);

  const undo = await w.call('POST', 'checkin', { as: 'staff', body: { registration_id: w.ruiz.id, checked_in: false } });
  assert.equal(undo.data.changed, 3);
  assert.ok(undo.data.registration.people.every((p) => p.checked_in_at === null && p.checked_in_by === null));
  assert.equal(undo.data.totals.checked_in, 0);
  assert.equal(w.store.auditRows[1].action, 'checkin_undo');
});

test('check-in: person by person; anyone already in keeps their first time; pressing again changes nothing', async () => {
  const w = world();
  const [ana, leo, mia] = peopleIds(w, w.ruiz);
  const first = await w.call('POST', 'checkin', { as: 'staff', body: { registration_id: w.ruiz.id, entrant_ids: [leo], checked_in: true } });
  assert.equal(first.data.changed, 1);
  const leoTime = first.data.registration.people[1].checked_in_at;
  assert.ok(leoTime);
  assert.equal(first.data.registration.people[0].checked_in_at, null);

  w.clock.t += 5 * 60_000;
  const all = await w.call('POST', 'checkin', { body: { registration_id: w.ruiz.id, checked_in: true } });
  assert.equal(all.data.changed, 2);
  assert.equal(all.data.registration.people[1].checked_in_at, leoTime, 'Leo keeps his first time');
  assert.equal(all.data.registration.people[1].checked_in_by, 'Jo');
  assert.equal(all.data.registration.people[0].checked_in_by, 'Sasha');

  const again = await w.call('POST', 'checkin', { body: { registration_id: w.ruiz.id, entrant_ids: [ana, mia], checked_in: true } });
  assert.equal(again.status, 200);
  assert.equal(again.data.changed, 0);
  assert.equal(w.store.auditRows.length, 2, 'a press that changes nothing adds no audit row');

  const undoMia = await w.call('POST', 'checkin', { as: 'staff', body: { registration_id: w.ruiz.id, entrant_ids: [mia], checked_in: false } });
  assert.deepEqual(undoMia.data.registration.people.map((p) => !!p.checked_in_at), [true, true, false]);
});

test('check-in: someone not on the sign-up, a sign-up that is gone, and a bad request', async () => {
  const w = world();
  const other = peopleIds(w, w.formula)[0];
  const r = await w.call('POST', 'checkin', { body: { registration_id: w.ruiz.id, entrant_ids: [other], checked_in: true } });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'people_changed');
  assert.equal(w.store.peopleOf(w.formula.id)[0].checked_in_at, null);

  const gone = await w.call('POST', 'checkin', { body: { registration_id: uuid(), checked_in: true } });
  assert.equal(gone.status, 404);
  assert.equal(gone.code, 'not_found');

  const bad = await w.call('POST', 'checkin', { body: { registration_id: w.ruiz.id } });
  assert.equal(bad.status, 400);
  assert.equal(bad.field, 'checked_in');
  assert.equal(w.store.auditRows.length, 0);
});

test('two phones check in the same family at once: both answer, the same end state, one audit row', async () => {
  const w = world();
  const [a, b] = await Promise.all([
    w.call('POST', 'checkin', { as: 'staff', body: { registration_id: w.ruiz.id, checked_in: true } }),
    w.call('POST', 'checkin', { as: 'owner', body: { registration_id: w.ruiz.id, checked_in: true } }),
  ]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.deepEqual([a.data.changed, b.data.changed].sort(), [0, 3]);
  assert.deepEqual(a.data.registration, b.data.registration);
  assert.deepEqual(a.data.totals, b.data.totals);
  assert.equal(w.store.auditRows.filter((x) => x.action === 'checkin').length, 1);
});

// ---------------------------------------------------------------- payment

test('"Paid, check in": paid with its method, then everyone in; the totals follow; undoing each works', async () => {
  const w = world();
  const paid = await w.call('POST', 'payment', { as: 'staff', body: { registration_id: w.ruiz.id, status: 'paid', method: 'venmo' } });
  assert.equal(paid.status, 200);
  assert.equal(paid.data.changed, true);
  assert.equal(paid.data.registration.payment_status, 'paid');
  assert.equal(paid.data.registration.payment_method, 'venmo');
  assert.equal(paid.data.registration.paid_by, 'Jo');
  assert.ok(paid.data.registration.paid_at);
  assert.equal(paid.data.registration.total_cents, 4000, 'the amount is always the sign-up total');
  assert.deepEqual([paid.data.totals.unpaid_registrations, paid.data.totals.owed_cents], [1, 2000]);
  const inAll = await w.call('POST', 'checkin', { as: 'staff', body: { registration_id: w.ruiz.id, checked_in: true } });
  assert.equal(inAll.data.totals.checked_in, 3);

  const undoIn = await w.call('POST', 'checkin', { as: 'staff', body: { registration_id: w.ruiz.id, checked_in: false } });
  assert.equal(undoIn.data.totals.checked_in, 0);
  const undoPaid = await w.call('POST', 'payment', { as: 'staff', body: { registration_id: w.ruiz.id, status: 'unpaid' } });
  const r = undoPaid.data.registration;
  assert.deepEqual([r.payment_status, r.payment_method, r.payment_note, r.paid_at, r.paid_by], ['unpaid', null, null, null, null]);
  assert.deepEqual([undoPaid.data.totals.unpaid_registrations, undoPaid.data.totals.owed_cents], [2, 6000]);
  assert.deepEqual(w.store.auditRows.map((a) => a.action), ['payment', 'checkin', 'checkin_undo', 'payment']);
  assert.ok(w.store.auditRows.every((a) => a.staffId === w.staffer.id));
});

test('payment: paid needs a method, and the note is at most 200 characters', async () => {
  const w = world();
  const none = await w.call('POST', 'payment', { body: { registration_id: w.ruiz.id, status: 'paid' } });
  assert.equal(none.status, 400);
  assert.equal(none.code, 'method_required');
  assert.equal(none.field, 'method');
  const long = await w.call('POST', 'payment', { body: { registration_id: w.ruiz.id, status: 'paid', method: 'cash', note: 'x'.repeat(201) } });
  assert.equal(long.field, 'note');
  const ok = await w.call('POST', 'payment', { body: { registration_id: w.ruiz.id, status: 'paid', method: 'bitcoin', note: 'Lightning, at the tent' } });
  assert.equal(ok.data.registration.payment_note, 'Lightning, at the tent');
  assert.deepEqual(w.store.calls.filter((c) => c === 'setPayment').length, 1, 'refused requests never reach the database');
});

test('payment: a free sign-up has no payment; comp and refunded are for owners; only paid can be refunded', async () => {
  const w = world();
  const free = await w.call('POST', 'payment', { body: { registration_id: w.guest.id, status: 'paid', method: 'cash' } });
  assert.equal(free.status, 409);
  assert.equal(free.code, 'payment_free');
  assert.equal(w.guest.payment_status, 'free');

  for (const status of ['comp', 'refunded']) {
    const r = await w.call('POST', 'payment', { as: 'staff', body: { registration_id: w.ruiz.id, status } });
    assert.equal(r.status, 403, status);
    assert.equal(r.code, 'forbidden');
  }
  const refundUnpaid = await w.call('POST', 'payment', { body: { registration_id: w.ruiz.id, status: 'refunded' } });
  assert.equal(refundUnpaid.status, 409);
  assert.equal(refundUnpaid.code, 'not_paid');

  const comp = await w.call('POST', 'payment', { body: { registration_id: w.ruiz.id, status: 'comp', note: 'Volunteer family' } });
  assert.equal(comp.data.registration.payment_status, 'comp');
  assert.equal(comp.data.totals.owed_cents, 2000, 'a comp owes nothing');
  const staffUndo = await w.call('POST', 'payment', { as: 'staff', body: { registration_id: w.ruiz.id, status: 'unpaid' } });
  assert.equal(staffUndo.status, 403, 'staff cannot undo an owner’s comp');
  assert.equal(w.ruiz.payment_status, 'comp');

  await w.call('POST', 'payment', { body: { registration_id: w.formula.id, status: 'paid', method: 'card' } });
  const refund = await w.call('POST', 'payment', { body: { registration_id: w.formula.id, status: 'refunded' } });
  assert.equal(refund.data.registration.payment_status, 'refunded');
  assert.equal(refund.data.registration.payment_method, 'card', 'a refund keeps how it was paid');
  const actions = w.store.auditRows.map((a) => `${a.action}:${a.details.from}>${a.details.to}`);
  assert.deepEqual(actions, ['payment:unpaid>comp', 'payment:unpaid>paid', 'payment:paid>refunded']);
});

test('two phones mark the same sign-up paid at once: both answer, the same end state, one audit row', async () => {
  const w = world();
  const body = { registration_id: w.ruiz.id, status: 'paid', method: 'cash' };
  const [a, b] = await Promise.all([w.call('POST', 'payment', { as: 'staff', body }), w.call('POST', 'payment', { as: 'owner', body })]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.deepEqual([a.data.changed, b.data.changed].sort(), [false, true]);
  assert.deepEqual(a.data.registration, b.data.registration);
  assert.equal(w.store.auditRows.filter((x) => x.action === 'payment').length, 1);
});

// ---------------------------------------------------------------- corrections

test('correction: the contact email, the phone and names; the audit row says what changed, never the values', async () => {
  const w = world();
  const body = correction(w, { contact_email: 'ana.ruiz@example.com', contact_phone: '' });
  body.people[1].name = '  Leo   Ruiz-Diaz ';
  const r = await w.call('POST', 'registration/update', { body });
  assert.equal(r.status, 200);
  assert.equal(r.data.changed, true);
  assert.equal(r.data.registration.contact_email, 'ana.ruiz@example.com');
  assert.equal(r.data.registration.contact_phone, null);
  assert.deepEqual(r.data.registration.people.map((p) => p.name), ['Ana Ruiz', 'Leo Ruiz-Diaz', 'Mia Ruiz']);
  assert.deepEqual(r.data.registration.people.map((p) => p.division), ['adult', 'youth', 'youth']);
  const audit = w.store.auditRows[0];
  assert.equal(audit.action, 'registration_corrected');
  assert.equal(audit.staffId, w.owner.id);
  assert.deepEqual(audit.details, { email_changed: true, phone_changed: true, names_changed: 1 });
  assert.ok(!JSON.stringify(w.store.auditRows).match(/ana|leo|904/i));

  const same = await w.call('POST', 'registration/update', { body: { ...body, contact_phone: '', people: r.data.registration.people.map((p) => ({ id: p.id, name: p.name })) } });
  assert.equal(same.data.changed, false);
  assert.equal(w.store.auditRows.length, 1);
});

test('correction: adult or youth, or adding someone, is refused with the way to do it', async () => {
  const w = world();
  const body = correction(w);
  body.people[1].division = 'adult';
  const r = await w.call('POST', 'registration/update', { body });
  assert.equal(r.status, 400);
  assert.equal(r.code, 'people_fixed');
  assert.equal(r.message, PEOPLE_FIXED);
  const added = await w.call('POST', 'registration/update', { body: { ...correction(w), people: [...correction(w).people, { name: 'New Kid' }] } });
  assert.equal(added.code, 'people_fixed');
  const bad = await w.call('POST', 'registration/update', { body: correction(w, { contact_email: 'not an email' }) });
  assert.equal(bad.field, 'contact_email');
  const stranger = await w.call('POST', 'registration/update', { body: correction(w, { people: [{ id: peopleIds(w, w.formula)[0], name: 'X' }] }) });
  assert.equal(stranger.status, 409);
  assert.equal(stranger.code, 'people_changed');
  assert.deepEqual(w.store.peopleOf(w.ruiz.id).map((p) => p.division), ['adult', 'youth', 'youth']);
  assert.equal(w.store.auditRows.length, 0);
});

// ---------------------------------------------------------------- removal

test('removal: the sign-up and its people go, the places are freed, and the audit row keeps no names or contact details', async () => {
  const w = world();
  await w.call('POST', 'payment', { body: { registration_id: w.ruiz.id, status: 'paid', method: 'zelle' } });
  const r = await w.call('POST', 'registration/remove', { body: { registration_id: w.ruiz.id, reason: 'Signed up twice', payment_status: 'paid' } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.removed, { id: w.ruiz.id, pass_code: 'SC-2345-6789-AFHK' });
  assert.deepEqual([r.data.totals.people, r.data.totals.spots_left, r.data.totals.registrations], [1, 79, 1]);
  assert.equal(w.store.peopleOf(w.ruiz.id).length, 0);
  const ev = await w.call('GET', 'event?slug=dec19');
  assert.equal(ev.data.registrations.length, 1);
  assert.equal(ev.data.totals.spots_left, 79);

  const audit = w.store.auditRows.find((a) => a.action === 'registration_removed');
  assert.equal(audit.staffId, w.owner.id);
  assert.deepEqual(audit.details, {
    pass_code: 'SC-2345-6789-AFHK', adults: 1, youth: 2, total_cents: 4000, payment_status: 'paid', payment_method: 'zelle', reason: 'Signed up twice',
  });
  assert.ok(!JSON.stringify(audit).match(/ana|ruiz|904|example\.com/i));

  const twice = await w.call('POST', 'registration/remove', { body: { registration_id: w.ruiz.id, reason: 'Signed up twice' } });
  assert.equal(twice.status, 404, 'pressing again after a lost answer says it is gone');
});

test('removal: a payment marked on another phone since the owner looked stops it; a reason is required', async () => {
  const w = world();
  await w.call('POST', 'payment', { as: 'staff', body: { registration_id: w.ruiz.id, status: 'paid', method: 'cash' } });
  const stale = await w.call('POST', 'registration/remove', { body: { registration_id: w.ruiz.id, reason: 'Duplicate', payment_status: 'unpaid' } });
  assert.equal(stale.status, 409);
  assert.equal(stale.code, 'payment_changed');
  const noReason = await w.call('POST', 'registration/remove', { body: { registration_id: w.ruiz.id, reason: ' ' } });
  assert.equal(noReason.field, 'reason');
  assert.equal(w.store.peopleOf(w.ruiz.id).length, 3);
});

// ---------------------------------------------------------------- export

test('export: a CSV download, one row per person, Excel-ready, formulas made safe, and recorded', async () => {
  const w = world();
  await w.call('POST', 'checkin', { body: { registration_id: w.ruiz.id, entrant_ids: [peopleIds(w, w.ruiz)[0]], checked_in: true } });
  w.clock.t = Date.parse('2026-12-20T03:30:00Z'); // 10:30 PM on Dec 19 in New York
  const r = await w.call('GET', 'export?event=dec19');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename="sunset-circuit-dec19-entrants-2026-12-19.csv"');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.bytes.subarray(0, 3).toString('hex'), 'efbbbf', 'UTF-8 byte-order mark');

  const lines = r.text.slice(1).split('\r\n');
  assert.equal(lines.pop(), '');
  assert.equal(lines[0], 'Event,Pass code,Name,Adult or youth,Contact email,Phone,Payment status,Payment method,Sign-up total (USD),Checked in (New York),Photo permission,News opt-in,Signed up (New York),Waiver version,Walk-up,Team note');
  assert.equal(lines.length, 5, 'a header and one row per person');
  assert.equal(lines[1], "December Circuit,SC-2345-6789-AFHK,Ana Ruiz,Adult,ana@example.com,'+1 904 555 0100,Unpaid,,40.00,2026-12-19 16:01,No,Yes,2026-12-19 16:00,,No,", 'signed before waiver versions were kept: no version; not a walk-up; no team note');
  assert.ok(lines[2].startsWith('December Circuit,SC-2345-6789-AFHK,Leo Ruiz,Youth,'));
  // The sign-up's total is on its first person's row only: adding up the column counts each sign-up once.
  assert.equal(lines[2].split(',')[8], '', 'no total on the second person of a sign-up');
  assert.equal(lines[3].split(',')[8], '', 'nor on the third');
  assert.equal(lines[4], `December Circuit,SC-MRWX-Y234-5678,"'=HYPERLINK(""http://evil"")",Adult,x@example.com,,Unpaid,,20.00,,Yes,No,2026-12-19 16:01,,No,`);

  const audit = w.store.auditRows.find((a) => a.action === 'export');
  assert.equal(audit.staffId, w.owner.id);
  assert.equal(audit.targetType, 'event');
  assert.equal(audit.targetId, w.dec19.id);
  assert.deepEqual(audit.details, { event: 'dec19', registrations: 2, people: 4 });
});

test('export: unknown event, no event, and an audit row that cannot be written means no file', async () => {
  const w = world();
  assert.equal((await w.call('GET', 'export?event=nope')).status, 404);
  const none = await w.call('GET', 'export');
  assert.equal(none.status, 400);
  assert.equal(none.field, 'event');
  w.store.down.audit = true;
  const r = await w.call('GET', 'export?event=dec19');
  assert.equal(r.status, 500);
  assert.ok(r.headers.get('content-type').startsWith('application/json'));
  assert.ok(!r.text.includes('ana@example.com'));
});

// ---------------------------------------------------------------- answers and the waiver (step 15)

const WAIVER_ID = '7b9a6c1e-3f2d-4a5b-8c7d-112233445566';
function withAnswers(w) {
  const shirt = (shown, value) => ({ id: 'shirt', label: 'T-shirt size', type: 'choice', value, shown });
  Object.assign(w.ruiz, {
    form_version: 3, waiver: { id: WAIVER_ID, version: 2 },
    answers: [{ id: 'heard', label: 'How did you hear about us?', type: 'choices', value: ['friend'], shown: 'A friend' }, { id: 'rules', label: 'Rules read', type: 'tick', value: true, shown: 'Yes' }],
  });
  const ps = w.store.peopleOf(w.ruiz.id);
  ps[0].answers = [shirt('M', 'md')];
  ps[1].answers = [shirt('S', 'sm'), { id: 'school', label: 'School', type: 'short', value: '=1+1', shown: '=1+1' }];
  w.store.waivers.set(WAIVER_ID, { id: WAIVER_ID, title: 'Waiver for December Circuit', text: 'I agree.', full: 'Line one.\nLine two.', first_used_at: '2026-12-13T15:00:00+00:00' });
  const doc = { schema: 4, forms: { signup: { questions: [{ id: 'shirt' }, { id: 'school' }, { id: 'heard' }] }, booking: { questions: [] }, volunteer: { questions: [] }, contact: { questions: [] } } };
  w.store.publish(doc);
}

test('GET event: each sign-up\'s answers, each person\'s, the form version and the waiver accepted', async () => {
  const w = world();
  withAnswers(w);
  const r = await w.call('GET', 'event?slug=dec19', { as: 'staff' });
  assert.equal(r.status, 200);
  const ruiz = r.data.registrations.find((x) => x.id === w.ruiz.id);
  assert.deepEqual(ruiz.waiver, { id: WAIVER_ID, version: 2 });
  assert.equal(ruiz.form_version, 3);
  assert.deepEqual(ruiz.answers.map((a) => a.shown), ['A friend', 'Yes']);
  assert.deepEqual(ruiz.people[1].answers.map((a) => [a.label, a.shown]), [['T-shirt size', 'S'], ['School', '=1+1']]);
  const other = r.data.registrations.find((x) => x.id === w.formula.id);
  assert.equal(other.waiver, null, 'signed before waiver versions were kept');
  assert.deepEqual(other.answers, []);
});

test('GET waiver: the words a sign-up accepted, word for word, for owners and staff', async () => {
  const w = world();
  withAnswers(w);
  for (const as of ['owner', 'staff']) {
    const r = await w.call('GET', `waiver?id=${WAIVER_ID}`, { as });
    assert.equal(r.status, 200, as);
    assert.deepEqual(r.data.waiver, { id: WAIVER_ID, title: 'Waiver for December Circuit', text: 'I agree.', full: 'Line one.\nLine two.', first_used_at: '2026-12-13T15:00:00+00:00' });
  }
  const bad = await w.call('GET', 'waiver?id=nope');
  assert.deepEqual([bad.status, bad.code, bad.field], [400, 'invalid', 'id']);
  const none = await w.call('GET', 'waiver?id=8b9a6c1e-3f2d-4a5b-8c7d-112233445566');
  assert.deepEqual([none.status, none.code], [404, 'not_found']);
  w.store.down.on = true;
  assert.equal((await w.call('GET', `waiver?id=${WAIVER_ID}`)).status >= 500, true);
  assert.ok(!w.lines.join('\n').includes('I agree'), 'the waiver\'s words are never logged');
});

test('export: a waiver version column, then the questions in the published order, answers on their rows', async () => {
  const w = world();
  withAnswers(w);
  const r = await w.call('GET', 'export?event=dec19');
  assert.equal(r.status, 200);
  const lines = r.text.slice(1).split('\r\n');
  assert.ok(lines[0].endsWith(',Signed up (New York),Waiver version,T-shirt size,School,How did you hear about us?,Rules read,Walk-up,Team note'), lines[0]);
  assert.ok(lines[1].endsWith(',2,M,,A friend,Yes,No,'), lines[1]);
  assert.ok(lines[2].endsWith(",2,S,'=1+1,A friend,Yes,No,"), 'a person\'s answers on their row, the formula guard on every cell');
  assert.ok(lines[3].endsWith(',2,,,A friend,Yes,No,'));
  assert.ok(lines[4].endsWith(',2026-12-19 16:01,,,,,,No,'), 'signed before: empty cells');
  // The published document cannot be read: the columns follow the order the answers first appear in, and the file still goes.
  w.store.down.site = true;
  const later = await w.call('GET', 'export?event=dec19');
  assert.equal(later.status, 200);
  assert.ok(later.text.split('\r\n')[0].endsWith(',Waiver version,How did you hear about us?,Rules read,T-shirt size,School,Walk-up,Team note'));
  const audit = w.store.auditRows.filter((a) => a.action === 'export').pop();
  assert.deepEqual(Object.keys(audit.details).sort(), ['event', 'people', 'registrations'], 'no answers in the audit row');
});

// ---------------------------------------------------------------- logs

test('logs carry codes only: no name, address, phone or pass code from any of the new routes', async () => {
  const w = world();
  const ids = peopleIds(w, w.ruiz);
  await w.call('GET', 'event?slug=dec19');
  await w.call('POST', 'payment', { body: { registration_id: w.ruiz.id, status: 'paid', method: 'cash', note: 'Ana paid at the gate' } });
  await w.call('POST', 'checkin', { body: { registration_id: w.ruiz.id, entrant_ids: [ids[0]], checked_in: true } });
  await w.call('POST', 'registration/update', { body: correction(w, { contact_email: 'ana2@example.com' }) });
  await w.call('GET', 'export?event=dec19');
  await w.call('POST', 'registration/remove', { body: { registration_id: w.ruiz.id, reason: 'Ana asked' } });
  w.store.eventDetail = async () => { throw Object.assign(new Error('Ana Ruiz ana@example.com'), { code: 'XX000' }); };
  await w.call('GET', 'event?slug=dec19');
  const all = w.lines.join('\n');
  assert.ok(all.includes('admin: GET event 200'));
  assert.ok(all.includes('admin: POST registration/remove 200'));
  assert.ok(!/ana|ruiz|904|SC-2345|example\.com|gate|asked/i.test(all), all);
});
