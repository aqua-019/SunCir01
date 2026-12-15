// The door screen's routes (step 24) end to end with no network and no database: GET walkup, POST walkup and GET pass
// run through handleAdmin against a small in-memory Auth and a store that answers as admin_add_walk_up
// (supabase/migrations/0014_walk_ups.sql) does: the price and the capacity from the event row, a repeated request id
// answering the first walk-up, and 503 walkups_not_ready while 0014 is not applied. Also the walk-up reader
// (lib/admin/walkups.js) and the pass email's QR (lib/qr.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import decodeQR from 'qr/decode.js';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES, WALKUP_BODY_BYTES } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { readWalkUp, methodFor, WALKUPS_NOT_READY } from '../lib/admin/walkups.js';
import { passQrModules, passQrPng, pngOf, crc32, QR_SCALE, QR_BORDER } from '../lib/qr.js';
import { passEmail, PASS_QR_ID, PASS_QR_FILE, qrAlt } from '../lib/email-templates.js';
import { attachmentsOf } from '../lib/email.js';
import { sendPassEmail } from '../lib/notify.js';
import { waiverOf } from '../lib/forms.js';
import { defaultDocument } from '../lib/site/default.js';

const SITE = 'https://suncirc-git-step-24.vercel.app';
const START = Date.parse('2026-12-19T21:00:00Z'); // 4:00 PM in New York, on the day
let ids = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

// ---------------------------------------------------------------- a world

function world({ ready = true } = {}) {
  const users = new Map();
  const auth = {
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
  const staff = [];
  const events = [];
  const regs = [];
  const calls = [];
  const raise = (code, detail) => { throw Object.assign(new Error(code), { code: 'P0001', message: code, details: detail ?? null }); };
  const missing = () => { throw Object.assign(new Error('Could not find the function public.admin_add_walk_up'), { code: 'PGRST202' }); };
  const state = { ready, raceOnce: null };

  const store = {
    async staffByUserId(userId) { const s = staff.find((x) => x.user_id === userId); return s ? { ...s } : null; },
    async seen() {},
    // nothing published: site_form_version answers version 0, the default document
    async formVersion(n) { return n == null || n === 0 ? { number: 0, doc: null, live_until: null } : null; },
    async versionExists() { return false; },
    async walkUpEvent(slug) { calls.push(['walkUpEvent', slug]); const e = events.find((x) => x.slug === slug); return e ? { ...e } : null; },
    async walkUpsReady() { if (!state.ready) throw Object.assign(new Error('column registrations.walk_up does not exist'), { code: '42703' }); },
    async addWalkUp(actorId, w) {
      calls.push(['addWalkUp', w]);
      if (!state.ready) missing();
      if (state.raceOnce) { const c = state.raceOnce; state.raceOnce = null; raise(c); }
      const e = events.find((x) => x.slug === w.eventSlug);
      const seen = regs.find((r) => r.request_id === w.requestId);
      if (seen) {
        if (!seen.walk_up) raise('request_conflict');
        return { registration_id: seen.id, replayed: true, pass_code: seen.pass_code, registration: json(seen), totals: totals(e) };
      }
      const going = regs.filter((r) => r.event_id === e.id).reduce((n, r) => n + r.people.length, 0);
      if (e.capacity != null && going + w.people.length > e.capacity) raise('event_full', String(Math.max(0, e.capacity - going)));
      if (w.totalCents !== (e.kind === 'paid' ? w.people.reduce((n, p) => n + (p.division === 'adult' ? e.fee_adult_cents : e.fee_youth_cents), 0) : 0)) raise('price_changed');
      const at = new Date(START).toISOString();
      const r = {
        id: uuid(), request_id: w.requestId, event_id: e.id, pass_code: w.passCode, created_at: at, contact_email: w.email,
        contact_phone: w.phone, news_opt_in: w.newsOptIn, photo_permission: w.photoPermission, privacy_note: null,
        waiver_signed_name: w.waiverName, total_cents: w.totalCents, payment_status: w.method ? 'paid' : w.paymentStatus,
        payment_method: w.method, paid_at: w.method ? at : null, paid_by: w.method ? 'Jo' : null, walk_up: true, waiver: w.waiver,
        people: w.people.map((p) => ({ id: uuid(), name: p.name, division: p.division, checked_in_at: w.checkIn ? at : null, checked_in_by: w.checkIn ? 'Jo' : null })),
      };
      regs.push(r);
      return { registration_id: r.id, replayed: false, pass_code: r.pass_code, registration: json(r), totals: totals(e) };
    },
    async passEmailDetails(id) {
      const r = regs.find((x) => x.id === id);
      const e = events.find((x) => x.id === r.event_id);
      return { registration_id: r.id, pass_code: r.pass_code, contact_email: r.contact_email, total_cents: r.total_cents,
        payment_status: r.payment_status, people: r.people.map((p) => ({ name: p.name, division: p.division })),
        event: { id: e.id, name: e.name, event_date: e.event_date, kind: e.kind }, pass_email_sent: false };
    },
    async passEvent(code) {
      const r = regs.find((x) => x.pass_code === code);
      if (!r) return null;
      const e = events.find((x) => x.id === r.event_id);
      return { slug: e.slug, name: e.name, event_date: e.event_date, status: e.status };
    },
  };
  function json(r) { return { ...r }; }
  function totals(e) {
    const mine = regs.filter((r) => r.event_id === e.id);
    const people = mine.reduce((n, r) => n + r.people.length, 0);
    return { registrations: mine.length, people, capacity: e.capacity, spots_left: e.capacity == null ? null : e.capacity - people };
  }
  function addEvent(slug, kind, over = {}) {
    const e = { id: uuid(), slug, name: over.name || slug, status: 'open', kind, event_date: '2026-12-19', capacity: 80,
      fee_adult_cents: kind === 'paid' ? 2000 : 0, fee_youth_cents: kind === 'paid' ? 1000 : 0, ...over };
    events.push(e);
    return e;
  }
  const jo = auth.addUser('jo@example.com');
  staff.push({ id: uuid(), user_id: jo.id, email: jo.email, display_name: 'Jo', role: 'staff', active: true, must_change_password: false, last_seen_at: new Date(START).toISOString() });
  const dec19 = addEvent('dec19', 'paid', { name: 'December Circuit' });
  const small = addEvent('small', 'paid', { name: 'Small Circuit', capacity: 2 });
  addEvent('free', 'free', { name: 'Free Circuit' });
  addEvent('draft', 'paid', { name: 'Draft', status: 'draft' });

  const sent = [];
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const deps = {
    auth, store, env: {}, log: { info: say, warn: say, error: say },
    limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }),
    now: () => START, pick: undefined, sleep: async () => {},
    sendEmail: async (msg) => { sent.push(msg); return { status: 'sent', id: 'em_1' }; },
  };

  async function call(method, route, body) {
    const [name, query] = route.split('?');
    const url = `${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`;
    const h = new Headers({ cookie: `${ACCESS_COOKIE}=${encodeURIComponent(jo.token)}` });
    if (method === 'POST') { h.set('origin', SITE); h.set('content-type', 'application/json'); }
    const res = await handleAdmin(new Request(url, { method, headers: h, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }), deps);
    const data = await res.json();
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, field: data?.error?.field };
  }
  return { state, store, regs, calls, sent, lines, deps, call, dec19, small };
}

const walkUp = (over = {}) => ({
  request_id: '7b1f3c2e-8a4d-4e5f-9a6b-1c2d3e4f5a6b', event: 'dec19', site_version: 0,
  people: [{ name: 'Ana Ruiz', division: 'adult' }, { name: 'Leo Ruiz', division: 'youth' }],
  email: 'ana@sunset-circuit.test', phone: '', news_opt_in: false, waiver_agreed: true, guardian_confirmed: true,
  waiver_name: 'Ana Ruiz', photo_permission: false, paid: 'cash', check_in: true, ...over,
});

// ---------------------------------------------------------------- the reader

test('readWalkUp: what the public sign-up reads, plus how they paid and whether to check them in', () => {
  const r = readWalkUp(walkUp());
  assert.equal(r.ok, true);
  assert.equal(r.value.paid, 'cash');
  assert.equal(r.value.checkIn, true);
  assert.equal(r.value.privacyNote, null);
  assert.deepEqual(r.value.people, [{ name: 'Ana Ruiz', division: 'adult', answers: [] }, { name: 'Leo Ruiz', division: 'youth', answers: [] }].map((p) => ({ ...p, answers: r.value.people.find((x) => x.name === p.name).answers })));
  // check_in is on unless it is false; paid null is "pays later"
  assert.equal(readWalkUp(walkUp({ check_in: undefined })).value.checkIn, true);
  assert.equal(readWalkUp(walkUp({ check_in: false })).value.checkIn, false);
  assert.equal(readWalkUp(walkUp({ paid: null })).value.paid, null);
  // a privacy note is not asked at the door, so none is kept
  assert.equal(readWalkUp(walkUp({ privacy_note: 'no photos please' })).value.privacyNote, null);
});

test('readWalkUp: a method that is not one, a check-in that is not yes or no, and the public form\'s own refusals', () => {
  assert.deepEqual(readWalkUp(walkUp({ paid: 'iou' })).error, { status: 400, code: 'invalid_method', message: 'Choose how they paid: cash, card, PayPal, Venmo, Zelle, Bitcoin or other, or Pays later.', field: 'paid' });
  assert.equal(readWalkUp(walkUp({ check_in: 'yes' })).error.field, 'check_in');
  assert.equal(readWalkUp(walkUp({ waiver_agreed: false })).error.code, 'waiver_not_agreed');
  assert.equal(readWalkUp(walkUp({ guardian_confirmed: false })).error.code, 'guardian_required');
  assert.equal(readWalkUp(walkUp({ waiver_name: '' })).error.field, 'waiver_name');
  assert.equal(readWalkUp(walkUp({ photo_permission: undefined })).error.field, 'photo_permission');
  assert.equal(readWalkUp(walkUp({ email: 'not an email' })).error.field, 'email');
  assert.equal(readWalkUp(walkUp({ people: Array.from({ length: 9 }, (_, i) => ({ name: `P ${i}`, division: 'adult' })) })).error.field, 'people');
  assert.equal(readWalkUp(walkUp({ people: [{ name: 'Ana', division: 'kid' }] })).error.field, 'people.0.division');
  assert.equal(readWalkUp(walkUp({ answers: { nope: 'x' } })).error.code, 'form_changed');
  assert.equal(readWalkUp('nope').error.code, 'invalid');
});

test('methodFor: a method is saved only with a sign-up that owes something', () => {
  assert.equal(methodFor({ payment_status: 'unpaid', total_cents: 3000 }, 'cash'), 'cash');
  assert.equal(methodFor({ payment_status: 'unpaid', total_cents: 3000 }, null), null);
  assert.equal(methodFor({ payment_status: 'free', total_cents: 0 }, 'cash'), null);
});

// ---------------------------------------------------------------- the routes

test('the door routes: owners and staff, POST walkup with room for a full form', () => {
  for (const k of ['GET walkup', 'POST walkup', 'GET pass']) assert.deepEqual(ROUTES[k].roles, ['owner', 'staff'], k);
  assert.equal(ROUTES['POST walkup'].maxBody, WALKUP_BODY_BYTES);
});

test('GET walkup: the event, the live version\'s questions and waiver word for word, and the public form\'s words', async () => {
  const w = world();
  const r = await w.call('GET', 'walkup?event=dec19');
  assert.equal(r.status, 200);
  assert.equal(r.data.ready, true);
  assert.equal(r.data.today, '2026-12-19');
  assert.deepEqual(r.data.event, { slug: 'dec19', name: 'December Circuit', status: 'open', kind: 'paid', event_date: '2026-12-19', fee_adult_cents: 2000, fee_youth_cents: 1000, capacity: 80 });
  assert.equal(r.data.site_version, 0);
  // the waiver is the public sign-up's, with its sha256
  assert.deepEqual(r.data.waiver, waiverOf(defaultDocument(), 'December Circuit'));
  const words = defaultDocument().words;
  assert.equal(r.data.consent.agree, words['signup.step3.agree']);
  assert.equal(r.data.consent.guardian, words['signup.step3.guardian']);
  assert.equal(r.data.consent.sig, words['signup.step3.sig']);
  assert.equal(r.data.consent.news, words['signup.step2.news']);
  assert.ok(Array.isArray(r.data.questions));
  // a draft is no event, as on the public form; an address that is not a slug is refused
  assert.equal((await w.call('GET', 'walkup?event=draft')).status, 404);
  assert.equal((await w.call('GET', 'walkup?event=nope')).status, 404);
  assert.equal((await w.call('GET', 'walkup?event=Not%20A%20Slug')).status, 400);
});

test('GET walkup says ready: false until 0014 is applied, and POST walkup answers 503 walkups_not_ready', async () => {
  const w = world({ ready: false });
  const form = await w.call('GET', 'walkup?event=dec19');
  assert.equal(form.status, 200);
  assert.equal(form.data.ready, false);
  const r = await w.call('POST', 'walkup', walkUp());
  assert.equal(r.status, 503);
  assert.equal(r.code, 'walkups_not_ready');
  assert.equal(r.message, WALKUPS_NOT_READY);
  assert.equal(r.message, 'Walk-ups aren\'t ready yet.');
  assert.equal(w.sent.length, 0);
});

test('POST walkup: priced from the event, paid and checked in, the pass emailed with its QR; again answers the first', async () => {
  const w = world();
  const r = await w.call('POST', 'walkup', walkUp({ total_cents: 1, price: 0 }));
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.replayed, false);
  assert.match(r.data.pass_code, /^SC-[23456789AFHKMRWXY]{4}-[23456789AFHKMRWXY]{4}-[23456789AFHKMRWXY]{4}$/);
  assert.equal(r.data.email, 'sent');
  const reg = r.data.registration;
  assert.equal(reg.walk_up, true);
  assert.equal(reg.total_cents, 3000, 'an adult and a youth at the event\'s fees: nothing in the body sets it');
  assert.equal(reg.payment_status, 'paid');
  assert.equal(reg.payment_method, 'cash');
  assert.deepEqual(reg.people.map((p) => [p.name, !!p.checked_in_at]), [['Ana Ruiz', true], ['Leo Ruiz', true]]);
  const saved = w.calls.find((c) => c[0] === 'addWalkUp')[1];
  assert.equal(saved.totalCents, 3000);
  assert.equal(saved.paymentStatus, 'unpaid');
  assert.equal(saved.method, 'cash');
  assert.equal(saved.checkIn, true);
  assert.equal(saved.formVersion, 0);
  assert.deepEqual(saved.waiver, waiverOf(defaultDocument(), 'December Circuit'), 'the waiver as the public sign-up saves it');
  // the pass email: to the address given, with the QR as an inline image by content id
  assert.equal(w.sent.length, 1);
  const m = w.sent[0];
  assert.equal(m.kind, 'pass');
  assert.equal(m.to, 'ana@sunset-circuit.test');
  assert.equal(m.attachments.length, 1);
  assert.equal(m.attachments[0].content_id, PASS_QR_ID);
  assert.match(m.html, new RegExp(`<img src="cid:${PASS_QR_ID}"[^>]* alt="QR code for pass ${r.data.pass_code}"`));
  // the same request again: the first walk-up, not a second, and no second email
  const again = await w.call('POST', 'walkup', walkUp());
  assert.equal(again.status, 200);
  assert.equal(again.data.replayed, true);
  assert.equal(again.data.pass_code, r.data.pass_code);
  assert.equal(w.regs.length, 1);
  // logs carry no address or name
  assert.doesNotMatch(w.lines.join('\n'), /ana@|Ana Ruiz/);
});

test('POST walkup: pays later, not checked in; a free event saves no method', async () => {
  const w = world();
  const later = await w.call('POST', 'walkup', walkUp({ paid: null, check_in: false }));
  assert.equal(later.status, 201);
  assert.equal(later.data.registration.payment_status, 'unpaid');
  assert.equal(later.data.registration.payment_method, null);
  assert.deepEqual(later.data.registration.people.map((p) => p.checked_in_at), [null, null]);
  const free = await w.call('POST', 'walkup', walkUp({ request_id: '8b1f3c2e-8a4d-4e5f-9a6b-1c2d3e4f5a6b', event: 'free', paid: 'cash' }));
  assert.equal(free.status, 201);
  assert.equal(free.data.registration.total_cents, 0);
  assert.equal(free.data.registration.payment_status, 'free');
  assert.equal(free.data.registration.payment_method, null);
});

test('POST walkup: a full event is refused as a sign-up is; a draft is no event; the fees changing is tried again', async () => {
  const w = world();
  const three = walkUp({ event: 'small', people: [{ name: 'A One', division: 'adult' }, { name: 'B Two', division: 'adult' }, { name: 'C Three', division: 'adult' }], guardian_confirmed: false });
  const full = await w.call('POST', 'walkup', three);
  assert.equal(full.status, 409);
  assert.equal(full.code, 'event_full');
  assert.equal(full.message, 'Only 2 spots are left, and this walk-up has 3 people.');
  assert.equal(full.data.spots_left, 2);
  assert.equal(w.sent.length, 0);
  const two = await w.call('POST', 'walkup', { ...three, request_id: '9b1f3c2e-8a4d-4e5f-9a6b-1c2d3e4f5a6b', people: three.people.slice(0, 2) });
  assert.equal(two.status, 201);
  const none = await w.call('POST', 'walkup', { ...three, request_id: 'ab1f3c2e-8a4d-4e5f-9a6b-1c2d3e4f5a6b', people: three.people.slice(0, 1) });
  assert.equal(none.status, 409);
  assert.equal(none.message, 'This event is full.');
  assert.equal((await w.call('POST', 'walkup', walkUp({ event: 'draft' }))).status, 404);
  w.state.raceOnce = 'price_changed';
  const raced = await w.call('POST', 'walkup', walkUp({ request_id: 'cb1f3c2e-8a4d-4e5f-9a6b-1c2d3e4f5a6b' }));
  assert.equal(raced.status, 201, 'read the event again and saved');
});

test('GET pass: the event a pass code is for, so the door can say "This pass is for the …"', async () => {
  const w = world();
  const r = await w.call('POST', 'walkup', walkUp());
  const found = await w.call('GET', `pass?code=${r.data.pass_code.toLowerCase()}`);
  assert.equal(found.status, 200);
  assert.deepEqual(found.data, { event: { slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19' } });
  const none = await w.call('GET', 'pass?code=SC-2345-6789-AFHK');
  assert.equal(none.status, 404);
  assert.equal(none.message, 'No sign-up has this pass code.');
  assert.equal((await w.call('GET', 'pass?code=hello')).status, 404);
});

// ---------------------------------------------------------------- the QR on the pass

test('the QR holds the pass code and nothing else, and reads back from the PNG the email carries', () => {
  const code = 'SC-2345-6789-AFHK';
  const modules = passQrModules(code);
  assert.equal(modules.length, modules[0].length);
  assert.equal(passQrModules('not a code at all!'), null);
  const png = passQrPng(code);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  assert.equal(width, modules.length * QR_SCALE);
  assert.equal(height, width);
  assert.equal(png[24], 1, '1 bit per pixel');
  assert.equal(png[25], 0, 'greyscale');
  // every chunk's CRC is right
  for (let at = 8; at < png.length;) {
    const len = png.readUInt32BE(at);
    const body = png.subarray(at + 4, at + 8 + len);
    assert.equal(png.readUInt32BE(at + 8 + len), crc32(body));
    at += 12 + len;
  }
  // decode it the way a phone's camera would: pixels to text
  const idatStart = png.indexOf('IDAT') + 4;
  const idat = png.subarray(idatStart, idatStart + png.readUInt32BE(idatStart - 8));
  const raw = inflateSync(idat);
  const stride = Math.ceil(width / 8) + 1;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bit = (raw[y * stride + 1 + (x >> 3)] >> (7 - (x & 7))) & 1;
      const v = bit ? 255 : 0;
      data.set([v, v, v, 255], (y * width + x) * 4);
    }
  }
  assert.equal(decodeQR({ width, height, data }), code);
  assert.equal(QR_BORDER, 4, 'the quiet zone a reader needs');
  assert.ok(pngOf([[true]], 1).length > 50);
});

test('the pass email: the QR as an inline image by content id, above the code, with the code as its alt; text unchanged', () => {
  const d = { registration_id: uuid(), pass_code: 'SC-2345-6789-AFHK', contact_email: 'ana@example.com', total_cents: 0, payment_status: 'free',
    people: [{ name: 'Ana Ruiz', division: 'adult' }], event: { name: 'December Circuit', event_date: '2026-12-19' } };
  const t = passEmail(d);
  assert.equal(t.attachments.length, 1);
  const [a] = t.attachments;
  assert.deepEqual(Object.keys(a).sort(), ['content', 'content_id', 'content_type', 'filename']);
  assert.equal(a.content_id, PASS_QR_ID);
  assert.equal(a.filename, PASS_QR_FILE);
  assert.equal(a.content_type, 'image/png');
  assert.deepEqual(Buffer.from(a.content, 'base64'), passQrPng('SC-2345-6789-AFHK'));
  assert.equal(qrAlt('SC-2345-6789-AFHK'), 'QR code for pass SC-2345-6789-AFHK');
  assert.match(t.html, /<img src="cid:pass-qr" width="174" height="174" alt="QR code for pass SC-2345-6789-AFHK"/);
  assert.ok(t.html.indexOf('cid:pass-qr') < t.html.lastIndexOf('SC-2345-6789-AFHK'), 'the QR above the code');
  assert.doesNotMatch(t.html, /data:image/, 'Gmail shows no data: images');
  assert.doesNotMatch(t.text, /QR|cid:/);
  assert.match(t.text, /SC-2345-6789-AFHK/);
  // no code, no QR
  assert.deepEqual(passEmail({ ...d, pass_code: '' }).attachments, []);
});

test('attachmentsOf: only a file\'s name, its bytes in base64, its type and a short content id go to Resend', () => {
  assert.deepEqual(attachmentsOf([
    { filename: 'pass-qr.png', content: 'iVBORw0KGgo=', content_type: 'image/png', content_id: 'pass-qr', path: '/etc/passwd' },
    { filename: 'x.png', content: 'not base64!' },
    { content: 'iVBORw0KGgo=' },
    { filename: 'y.png', content: 'iVBORw0KGgo=', content_id: 'x'.repeat(200) },
    null,
  ]), [
    { filename: 'pass-qr.png', content: 'iVBORw0KGgo=', content_type: 'image/png', content_id: 'pass-qr' },
    { filename: 'y.png', content: 'iVBORw0KGgo=' },
  ]);
  assert.deepEqual(attachmentsOf(undefined), []);
});

test('sendPassEmail passes the QR on to the sender', async () => {
  const sent = [];
  const d = { registration_id: uuid(), pass_code: 'SC-2345-6789-AFHK', contact_email: 'ana@example.com', total_cents: 0, payment_status: 'free',
    people: [{ name: 'Ana Ruiz', division: 'adult' }], event: { id: uuid(), name: 'December Circuit', event_date: '2026-12-19' } };
  await sendPassEmail(d, { config: { replyTo: null }, send: async (m) => { sent.push(m); return { status: 'sent' }; } });
  assert.equal(sent[0].attachments[0].content_id, 'pass-qr');
});
