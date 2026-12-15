// Step 25's portal routes end to end, with no network and no database: GET waitlist, POST waitlist/offer, POST
// waitlist/remove and waitlist/restore, GET waitlist/export (owners) and POST registration/note, through handleAdmin,
// against a small Auth and an in-memory store that keeps 0015_signups.sql's rules (an offer to an entry not on the
// event is refused, a removed entry can come back, a note is at most 500 characters and says who wrote it and when,
// and the audit rows carry ids and counts only). The emails go to a fake sendEmail. At the end, Today's waitlist row
// and the search's note words and waitlist group, fitted to step 23.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { PACE_MS } from '../lib/admin/handlers/waitlist.js';
import { todayOf } from '../lib/admin/today.js';
import { today as getToday, search as getSearch, searchAnswerOf, SEARCH_HEADER } from '../lib/admin/handlers/today.js';

const SITE = 'https://suncirc-git-step-25.vercel.app';
const START = Date.parse('2026-12-15T15:00:00Z');
let ids = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const pgMissing = () => Object.assign(new Error('Could not find the function'), { code: 'PGRST202' });
const raise = (code) => { throw Object.assign(new Error(code), { code: 'P0001', message: code }); };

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

function makeStore(clock) {
  const staff = [];
  const events = [];
  const entries = [];
  const regs = [];
  const auditRows = [];
  const iso = () => new Date(clock.now()).toISOString().replace('Z', '+00:00');
  const nameOf = (id) => staff.find((s) => s.id === id)?.display_name ?? null;
  const actor = (id, ownerOnly) => {
    const s = staff.find((x) => x.id === id && x.active);
    if (!s) raise('not_on_team');
    if (ownerOnly && s.role !== 'owner') raise('owner_only');
    return s;
  };
  const live = (e) => !e.removed_at;
  const stateOf = (w) => (w.signed_up_at ? 'signed_up' : w.offers ? 'offered' : 'waiting');
  const json = (w) => ({
    id: w.id, created_at: w.created_at, name: w.name, email: w.email, phone: w.phone, adults: w.adults, youth: w.youth,
    people: w.adults + w.youth, news_opt_in: w.news_opt_in, state: stateOf(w), offers: w.offers, offered_at: w.offered_at,
    offered_by: nameOf(w.offered_by), signed_up_at: w.signed_up_at, pass_code: null, offer_email: null,
  });
  const counts = (ev) => {
    const list = entries.filter((w) => w.event_id === ev.id && live(w));
    return {
      entries: list.length,
      waiting: list.filter((w) => stateOf(w) === 'waiting').length,
      offered: list.filter((w) => stateOf(w) === 'offered').length,
      signed_up: list.filter((w) => stateOf(w) === 'signed_up').length,
      people_waiting: list.filter((w) => !w.signed_up_at).reduce((n, w) => n + w.adults + w.youth, 0),
      capacity: ev.capacity, going: ev.going, spots_free: ev.capacity == null ? null : Math.max(ev.capacity - ev.going, 0),
    };
  };
  const store = {
    staff, events, entries, regs, auditRows, missing: false,
    addStaff(user, name, role) {
      const s = { id: uuid(), user_id: user.id, display_name: name, role, active: true, must_change_password: false };
      staff.push(s);
      return s;
    },
    addEvent(slug, over = {}) {
      const e = { id: uuid(), slug, name: 'December Circuit', status: 'open', kind: 'free', event_date: '2026-12-19', capacity: 2, going: 2, ...over };
      events.push(e);
      return e;
    },
    addEntry(ev, over = {}) {
      clock.t += 60_000;
      const w = { id: uuid(), event_id: ev.id, created_at: iso(), name: 'Ana Ruiz', email: 'ana@sunset-circuit.com', phone: '+1 904 555 0100',
        adults: 2, youth: 1, news_opt_in: false, offers: 0, offered_at: null, offered_by: null, signed_up_at: null, removed_at: null, ...over };
      entries.push(w);
      return w;
    },
    addReg(ev) {
      const r = { id: uuid(), event_id: ev.id, pass_code: 'SC-2345-6789-AFHK', created_at: iso(), contact_email: 'ana@sunset-circuit.com', contact_phone: null,
        news_opt_in: false, photo_permission: true, privacy_note: null, waiver_signed_name: 'Ana Ruiz', total_cents: 0, payment_status: 'free',
        people: [{ id: uuid(), name: 'Ana Ruiz', division: 'adult', checked_in_at: null, checked_in_by: null }], team_note: null, team_note_by: null, team_note_at: null };
      regs.push(r);
      return r;
    },
    async staffByUserId(userId) { const s = staff.find((x) => x.user_id === userId); return s ? { ...s } : null; },
    async seen() {},
    async audit(staffId, action, targetType, targetId, details) { auditRows.push({ staffId, action, targetType, targetId, details }); },

    async eventDetail(slug) {
      const e = events.find((x) => x.slug === slug);
      if (!e) return null;
      return { today: '2026-12-15', event: { ...e }, totals: { registrations: 0, people: e.going, capacity: e.capacity, spots_left: 0 },
        registrations: regs.filter((r) => r.event_id === e.id) };
    },
    async waitlistSummary(slug) {
      if (store.missing) throw pgMissing();
      const e = events.find((x) => x.slug === slug);
      return e ? counts(e) : null;
    },
    async waitlist(slug) {
      if (store.missing) throw pgMissing();
      const e = events.find((x) => x.slug === slug);
      if (!e) return null;
      return { today: '2026-12-15', event: { ...e }, counts: counts(e), entries: entries.filter((w) => w.event_id === e.id && live(w)).map(json) };
    },
    async waitlistOffer(actorId, slug, list) {
      if (store.missing) throw pgMissing();
      actor(actorId, false);
      const e = events.find((x) => x.slug === slug);
      if (!e) raise('event_not_found');
      const picked = list.map((id) => entries.find((w) => w.id === id && w.event_id === e.id && live(w)));
      if (picked.some((w) => !w)) raise('waitlist_not_found');
      const offered = [];
      for (const w of picked) {
        if (w.signed_up_at) continue;
        w.offers += 1;
        w.offered_at = iso();
        w.offered_by = actorId;
        offered.push({ id: w.id, name: w.name, email: w.email, offers: w.offers, adults: w.adults, youth: w.youth });
      }
      auditRows.push({ staffId: actorId, action: 'waitlist_offered', targetType: 'event', targetId: e.id, details: { event_id: e.id, entries: offered.length, waitlist_ids: offered.map((o) => o.id) } });
      return { offered, skipped: picked.length - offered.length, event: { id: e.id, slug: e.slug, name: e.name, event_date: e.event_date } };
    },
    async waitlistRemove(actorId, id) {
      if (store.missing) throw pgMissing();
      actor(actorId, false);
      const w = entries.find((x) => x.id === id && live(x));
      if (!w) raise('waitlist_not_found');
      w.removed_at = iso();
      const e = events.find((x) => x.id === w.event_id);
      auditRows.push({ staffId: actorId, action: 'waitlist_removed', targetType: 'waitlist', targetId: w.id, details: { event_id: e.id } });
      return { removed: { id: w.id }, counts: counts(e) };
    },
    async waitlistRestore(actorId, id) {
      if (store.missing) throw pgMissing();
      actor(actorId, false);
      const w = entries.find((x) => x.id === id && !live(x) && Date.parse(x.removed_at) > clock.now() - 10 * 60_000);
      if (!w) raise('waitlist_not_found');
      w.removed_at = null;
      const e = events.find((x) => x.id === w.event_id);
      auditRows.push({ staffId: actorId, action: 'waitlist_restored', targetType: 'waitlist', targetId: w.id, details: { event_id: e.id } });
      return { entry: json(w), counts: counts(e) };
    },
    async waitlistExport(actorId, slug) {
      if (store.missing) throw pgMissing();
      actor(actorId, true);
      const e = events.find((x) => x.slug === slug);
      if (!e) return null;
      const list = entries.filter((w) => w.event_id === e.id && live(w)).map(json);
      auditRows.push({ staffId: actorId, action: 'waitlist_export', targetType: 'event', targetId: e.id, details: { event_id: e.id, entries: list.length } });
      return { event: { ...e }, entries: list };
    },
    async registrationNote(actorId, regId, note) {
      if (store.missing) throw pgMissing();
      actor(actorId, false);
      const r = regs.find((x) => x.id === regId);
      if (!r) raise('registration_not_found');
      if (note && [...note].length > 500) raise('note_too_long');
      if ((r.team_note ?? null) === (note ?? null)) return { changed: 0, registration: { ...r }, totals: {} };
      r.team_note = note;
      r.team_note_by = note ? nameOf(actorId) : null;
      r.team_note_at = note ? iso() : null;
      auditRows.push({ staffId: actorId, action: 'registration_note', targetType: 'registration', targetId: r.id, details: { event_id: r.event_id } });
      return { changed: 1, registration: { ...r }, totals: { registrations: 1, people: 1 } };
    },
  };
  return store;
}

function world({ email = true } = {}) {
  const clock = { t: START, now() { return this.t; } };
  const auth = makeAuth();
  const store = makeStore(clock);
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const sent = [];
  const slept = [];
  const env = email ? { RESEND_API_KEY: 're_test', EMAIL_FROM: 'Sunset Circuit <hi@sunset-circuit.com>', SITE_URL: 'https://sunset-circuit.com' } : {};
  const deps = {
    auth, store, env, log: { info: say, warn: say, error: say },
    limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }), now: () => clock.now(),
    sleep: async (ms) => { slept.push(ms); },
    sendEmail: async (msg) => { sent.push(msg); return email ? { status: 'sent', id: 'r' + sent.length, reason: null } : { status: 'skipped', id: null, reason: 'not_configured' }; },
    recordWaitlistEmail: () => async () => {},
  };
  const sashaUser = auth.addUser('sasha@example.com');
  const joUser = auth.addUser('jo@example.com');
  store.addStaff(sashaUser, 'Sasha', 'owner');
  store.addStaff(joUser, 'Jo', 'staff');
  const dec19 = store.addEvent('dec19');
  const ana = store.addEntry(dec19);
  const ben = store.addEntry(dec19, { name: 'Ben Ortiz', email: 'ben@sunset-circuit.com', phone: null, adults: 1, youth: 0 });
  const reg = store.addReg(dec19);

  async function call(method, route, { body, as = 'owner' } = {}) {
    const [name, query] = route.split('?');
    const url = `${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`;
    const h = new Headers();
    if (as) h.set('cookie', `${ACCESS_COOKIE}=${encodeURIComponent(as === 'owner' ? sashaUser.token : joUser.token)}`);
    if (method === 'POST') { h.set('origin', SITE); h.set('content-type', 'application/json'); }
    const res = await handleAdmin(new Request(url, { method, headers: h, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store', `${method} ${route} must say no-store`);
    const type = res.headers.get('content-type') || '';
    const bytes = Buffer.from(await res.arrayBuffer());
    const data = type.startsWith('application/json') ? JSON.parse(bytes.toString('utf8')) : null;
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, headers: res.headers, text: bytes.toString('utf8') };
  }
  return { clock, store, lines, sent, slept, deps, call, dec19, ana, ben, reg };
}

// ---------------------------------------------------------------- access

test('the routes: owners and staff see, offer, remove and write notes; only owners export the waitlist', async () => {
  for (const k of ['GET waitlist', 'POST waitlist/offer', 'POST waitlist/remove', 'POST waitlist/restore', 'POST registration/note']) {
    assert.deepEqual(ROUTES[k].roles, ['owner', 'staff'], k);
  }
  assert.deepEqual(ROUTES['GET waitlist/export'].roles, ['owner']);
  const w = world();
  const r = await w.call('GET', 'waitlist/export?event=dec19', { as: 'staff' });
  assert.equal(r.status, 403);
  const out = await w.call('GET', 'waitlist?event=dec19', { as: null });
  assert.equal(out.status, 401);
  assert.equal(w.store.auditRows.length, 0);
});

// ---------------------------------------------------------------- the list

test('GET waitlist: every entry, first joined first, the counts with the spots free, and whether email is on', async () => {
  const w = world();
  const r = await w.call('GET', 'waitlist?event=dec19', { as: 'staff' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.entries.map((e) => [e.name, e.state, e.people]), [['Ana Ruiz', 'waiting', 3], ['Ben Ortiz', 'waiting', 1]]);
  assert.deepEqual(r.data.counts, { entries: 2, waiting: 2, offered: 0, signed_up: 0, people_waiting: 4, capacity: 2, going: 2, spots_free: 0 });
  assert.equal(r.data.event.id, undefined);
  assert.deepEqual(r.data.email, { configured: true });
  assert.equal((await w.call('GET', 'waitlist?event=nope')).status, 404);
  assert.equal((await w.call('GET', 'waitlist?event=Bad Slug')).status, 400);
});

test('GET event says how many are on the waitlist, so the Waitlist part shows', async () => {
  const w = world();
  const r = await w.call('GET', 'event?slug=dec19');
  assert.equal(r.status, 200);
  assert.equal(r.data.waitlist.entries, 2);
  assert.equal(r.data.waitlist.spots_free, 0);
  w.store.missing = true;
  const before = await w.call('GET', 'event?slug=dec19');
  assert.equal(before.status, 200, 'before 0015 the event screen works as it did');
  assert.equal(before.data.waitlist, null);
});

// ---------------------------------------------------------------- offering a spot

test('POST waitlist/offer: each one marked, emailed the link to sign up for that event, one every 250 ms, and recorded', async () => {
  const w = world();
  w.store.events[0].going = 1; // a spot opened
  const r = await w.call('POST', 'waitlist/offer', { as: 'staff', body: { event: 'dec19', ids: [w.ana.id, w.ben.id] } });
  assert.equal(r.status, 200, r.message);
  assert.equal(r.data.offered, 2);
  assert.deepEqual(r.data.emails, { sent: 2, skipped: 0, failed: 0 });
  assert.deepEqual(r.data.waitlist.entries.map((e) => [e.state, e.offered_by]), [['offered', 'Jo'], ['offered', 'Jo']]);
  assert.deepEqual(w.sent.map((m) => [m.kind, m.to, m.idempotencyKey]), [
    ['waitlist_offer', 'ana@sunset-circuit.com', `waitlist-offer/${w.ana.id}/1`],
    ['waitlist_offer', 'ben@sunset-circuit.com', `waitlist-offer/${w.ben.id}/1`],
  ]);
  assert.ok(w.sent[0].text.includes('Sign up here: https://sunset-circuit.com/#signup/dec19'));
  assert.ok(w.sent[0].text.includes('Sign up soon.'));
  assert.deepEqual(w.slept, [PACE_MS], 'paced: one email, a pause, the next');
  const audit = w.store.auditRows.find((a) => a.action === 'waitlist_offered');
  assert.deepEqual(Object.keys(audit.details).sort(), ['entries', 'event_id', 'waitlist_ids'], 'ids and counts only');
  // offering again is a second email, with its own key
  await w.call('POST', 'waitlist/offer', { body: { event: 'dec19', ids: [w.ana.id] } });
  assert.equal(w.sent[2].idempotencyKey, `waitlist-offer/${w.ana.id}/2`);
});

test('POST waitlist/offer: someone signed up already is skipped; an entry not on the event is refused; email off still marks', async () => {
  const w = world({ email: false });
  w.ben.signed_up_at = new Date(START).toISOString();
  const r = await w.call('POST', 'waitlist/offer', { body: { event: 'dec19', ids: [w.ana.id, w.ben.id] } });
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.offered, r.data.skipped], [1, 1]);
  assert.deepEqual(r.data.emails, { sent: 0, skipped: 1, failed: 0 });
  assert.deepEqual(r.data.email, { configured: false });
  const gone = await w.call('POST', 'waitlist/offer', { body: { event: 'dec19', ids: ['00000000-0000-4000-8000-999999999999'] } });
  assert.equal(gone.status, 404);
  assert.match(gone.message, /no longer on the waitlist/);
  const none = await w.call('POST', 'waitlist/offer', { body: { event: 'dec19', ids: [] } });
  assert.equal(none.status, 400);
});

// ---------------------------------------------------------------- remove and Undo

test('POST waitlist/remove, then waitlist/restore (Undo) within 10 minutes; after that it is gone', async () => {
  const w = world();
  const r = await w.call('POST', 'waitlist/remove', { as: 'staff', body: { id: w.ana.id } });
  assert.equal(r.status, 200);
  assert.equal(r.data.counts.entries, 1);
  assert.equal((await w.call('GET', 'waitlist?event=dec19')).data.entries.length, 1);
  const back = await w.call('POST', 'waitlist/restore', { as: 'staff', body: { id: w.ana.id } });
  assert.equal(back.status, 200);
  assert.equal(back.data.entry.name, 'Ana Ruiz');
  assert.equal(back.data.counts.entries, 2);
  await w.call('POST', 'waitlist/remove', { body: { id: w.ana.id } });
  w.clock.t += 11 * 60_000;
  assert.equal((await w.call('POST', 'waitlist/restore', { body: { id: w.ana.id } })).status, 404);
  assert.deepEqual(w.store.auditRows.map((a) => a.action), ['waitlist_removed', 'waitlist_restored', 'waitlist_removed']);
  for (const a of w.store.auditRows) assert.deepEqual(Object.keys(a.details), ['event_id']);
});

// ---------------------------------------------------------------- the export

test('GET waitlist/export (owners): the waitlist alone as CSV, recorded with a count', async () => {
  const w = world();
  const r = await w.call('GET', 'waitlist/export?event=dec19');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/csv/);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="sunset-circuit-dec19-waitlist-2026-12-15\.csv"/);
  const lines = r.text.slice(1).split('\r\n');
  assert.equal(lines[0], 'Event,Joined (New York),Name,Email,Phone,Adults,Youth,News opt-in,State,Offered a spot (New York),Offered by,Times offered,Signed up (New York),Pass code');
  assert.equal(lines.length, 4);
  assert.ok(lines[1].includes('Ana Ruiz,ana@sunset-circuit.com'));
  assert.deepEqual(w.store.auditRows.at(-1).details, { event_id: w.dec19.id, entries: 2 });
});

// ---------------------------------------------------------------- notes

test('POST registration/note: written, changed and removed by owners and staff, with who and when; at most 500 characters', async () => {
  const w = world();
  const r = await w.call('POST', 'registration/note', { as: 'staff', body: { registration_id: w.reg.id, note: 'Needs the ramp at the north gate.' } });
  assert.equal(r.status, 200, r.message);
  assert.equal(r.data.changed, 1);
  assert.equal(r.data.registration.team_note, 'Needs the ramp at the north gate.');
  assert.equal(r.data.registration.team_note_by, 'Jo');
  assert.ok(r.data.registration.team_note_at);
  const same = await w.call('POST', 'registration/note', { body: { registration_id: w.reg.id, note: ' Needs the ramp at the north gate. ' } });
  assert.equal(same.data.changed, 0, 'the same note again changes nothing');
  const long = await w.call('POST', 'registration/note', { body: { registration_id: w.reg.id, note: 'x'.repeat(501) } });
  assert.equal(long.status, 400);
  assert.equal(long.message, 'A note can be up to 500 characters.');
  const gone = await w.call('POST', 'registration/note', { body: { registration_id: w.reg.id, note: '' } });
  assert.equal(gone.data.registration.team_note, null);
  assert.equal(gone.data.registration.team_note_by, null);
  assert.deepEqual(w.store.auditRows.map((a) => [a.action, Object.keys(a.details)]), [['registration_note', ['event_id']], ['registration_note', ['event_id']]],
    'the audit row says only that the note changed');
});

// ---------------------------------------------------------------- before 0015

test('until 0015 is applied: the waitlist answers 503 "isn\'t ready", a note 503 "Notes aren\'t ready yet."', async () => {
  const w = world();
  w.store.missing = true;
  for (const [m, route, body] of [['GET', 'waitlist?event=dec19'], ['POST', 'waitlist/offer', { event: 'dec19', ids: [w.ana.id] }],
    ['POST', 'waitlist/remove', { id: w.ana.id }], ['GET', 'waitlist/export?event=dec19']]) {
    const r = await w.call(m, route, { body });
    assert.equal(r.status, 503, route);
    assert.equal(r.code, 'waitlist_not_ready', route);
  }
  const n = await w.call('POST', 'registration/note', { body: { registration_id: w.reg.id, note: 'x' } });
  assert.equal(n.status, 503);
  assert.equal(n.code, 'notes_not_ready');
  assert.equal(n.message, "Notes aren't ready yet.");
  assert.equal(w.sent.length, 0);
});

// ---------------------------------------------------------------- logs

test('logs carry codes only: no name, address, phone or note from any of the new routes', async () => {
  const w = world();
  await w.call('GET', 'waitlist?event=dec19');
  await w.call('POST', 'waitlist/offer', { body: { event: 'dec19', ids: [w.ana.id] } });
  await w.call('POST', 'waitlist/remove', { body: { id: w.ben.id } });
  await w.call('POST', 'waitlist/restore', { body: { id: w.ben.id } });
  await w.call('GET', 'waitlist/export?event=dec19');
  await w.call('POST', 'registration/note', { body: { registration_id: w.reg.id, note: 'Needs the ramp at the north gate.' } });
  w.store.waitlist = async () => { throw Object.assign(new Error('Ana Ruiz ana@sunset-circuit.com'), { code: 'XX000' }); };
  await w.call('GET', 'waitlist?event=dec19');
  const all = w.lines.join('\n');
  assert.ok(all.includes('admin: GET waitlist 200'));
  assert.ok(all.includes('admin: POST registration/note 200'));
  assert.ok(!/ana|ruiz|ben|ortiz|904|sunset-circuit\.com|ramp|gate/i.test(all), all);
});

// ---------------------------------------------------------------- Today and search (fitted to step 23)
// Today's row "N people on the waitlist for <event>, and a spot is free" (lib/admin/today.js, GET today), and search
// finding a note's words and waitlist entries (searchAnswerOf, GET search). The portal words the row in portal-today.js.

const wlRow = (slug, over = {}) => ({ slug, name: `Event ${slug}`, event_date: '2026-12-19', waiting: 2, spots_free: 1, ...over });

test('Today: a row per open event ahead with people waiting and a spot free, soonest first, for owners and staff', () => {
  const sources = (waitlists) => ({ events: [], newMessages: 0, site: { draft: null }, waitlists });
  const rows = (w, role = 'staff') => todayOf({ role, today: '2026-12-15', sources: sources(w) }).rows;
  assert.deepEqual(rows([wlRow('jan30', { event_date: '2027-01-30', waiting: 5, spots_free: 3 }), wlRow('dec19')]), [
    { id: 'waitlist:dec19', kind: 'waitlist', count: 2, spots: 1, event: { slug: 'dec19', name: 'Event dec19', event_date: '2026-12-19' } },
    { id: 'waitlist:jan30', kind: 'waitlist', count: 5, spots: 3, event: { slug: 'jan30', name: 'Event jan30', event_date: '2027-01-30' } },
  ]);
  assert.equal(rows([wlRow('a')], 'owner').length, 1, 'owners too');
  assert.deepEqual(rows([wlRow('a', { waiting: 0 })]), [], 'nobody waiting');
  assert.deepEqual(rows([wlRow('a', { spots_free: 0 })]), [], 'no spot free');
  assert.deepEqual(rows([wlRow('a', { event_date: '2026-12-14' })]), [], 'its day has gone');
  assert.equal(rows([wlRow('a', { event_date: '2026-12-15' })]).length, 1, 'today still counts');
  assert.deepEqual(todayOf({ role: 'staff', today: '2026-12-15', sources: sources(undefined) }).unchecked, [], 'before 0015: nothing unchecked');
  assert.deepEqual(todayOf({ role: 'staff', today: '2026-12-15', sources: sources(null) }).unchecked, ['waitlist']);
});

test('GET today: the waitlists before 0015 are quiet; a failure is unchecked and logged as a code', async () => {
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const ctxOf = (waitlistToday) => ({
    request: new Request('https://x.test/api/admin?route=today'),
    url: new URL('https://x.test/api/admin?route=today'),
    staff: { id: 'me', role: 'staff' },
    deps: {
      env: {}, log: { info: say, warn: say, error: say }, now: () => START,
      store: { overview: async () => ({ today: '2026-12-15', events: [], new_messages: 0 }), siteState: async () => ({ versions: [], staff: [] }), waitlistToday },
    },
  });
  const ok = await (await getToday(ctxOf(async () => [wlRow('dec19')]))).json();
  assert.deepEqual(ok.rows.map((r) => r.id), ['waitlist:dec19']);
  const before = await (await getToday(ctxOf(async () => { throw pgMissing(); }))).json();
  assert.deepEqual(before.rows, []);
  assert.deepEqual(before.unchecked, []);
  assert.deepEqual(lines, [], 'a missing 0015 function is expected, not an error');
  const down = await (await getToday(ctxOf(async () => { throw Object.assign(new Error('Ada ada@example.com'), { code: 'ECONNRESET' }); }))).json();
  assert.deepEqual(down.unchecked, ['waitlist']);
  assert.ok(lines.some((l) => l.includes('waitlists not read') && l.includes('ECONNRESET')));
  assert.ok(!lines.join('\n').includes('@') && !lines.join('\n').includes('Ada'));
});

test('search: a note\'s words find the person (marked, never the words); waitlist entries open their event\'s Waitlist', async () => {
  const d = searchAnswerOf({
    people: { total: 1, items: [{ entrant_id: 'n1', registration_id: 'r1', name: 'Marlow', payment_status: 'paid', has_note: true, event: { slug: 'jun29', name: 'June', event_date: '2027-06-29' } }] },
    waitlist: {
      total: 3,
      items: [
        { id: 'w1', name: 'Ada', state: 'waiting', joined_at: '2026-12-10T10:00:00Z', event: { slug: 'jun29', name: 'June', event_date: '2027-06-29' } },
        { id: 'w2', name: 'Bo', state: 'offered', joined_at: '2026-12-11T10:00:00Z', event: { slug: 'jun29', name: 'June', event_date: '2027-06-29' } },
      ],
    },
  });
  assert.equal(d.people.items[0].has_note, true);
  assert.equal('team_note' in d.people.items[0], false, 'the note itself never comes back from a search');
  assert.deepEqual(d.waitlist, {
    total: 3, more: 1,
    items: [
      { id: 'w1', name: 'Ada', state: 'waiting', joined_at: '2026-12-10T10:00:00Z', event: { slug: 'jun29', name: 'June', event_date: '2027-06-29' }, open: '#event/jun29/waitlist' },
      { id: 'w2', name: 'Bo', state: 'offered', joined_at: '2026-12-11T10:00:00Z', event: { slug: 'jun29', name: 'June', event_date: '2027-06-29' }, open: '#event/jun29/waitlist' },
    ],
  });

  // the log: counts, with the waitlist's, never the words
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const q = 'ramp ada@example.com';
  const res = await getSearch({
    request: new Request('https://x.test/api/admin?route=search', { headers: { [SEARCH_HEADER]: encodeURIComponent(q) } }),
    url: new URL('https://x.test/api/admin?route=search'),
    staff: { id: 'me', role: 'staff' },
    deps: { env: {}, log: { info: say, warn: say, error: say }, store: { search: async () => ({ waitlist: { total: 1, items: [{ id: 'w1', name: 'Ada', state: 'waiting', event: { slug: 'jun29', name: 'June', event_date: '2027-06-29' } }] } }) } },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(lines, ['admin: search 0 people, 0 messages, 0 events, 1 on waitlists']);
});
