// Numbers and Activity (step 27) with no database: the queries' readers, the answers' shapes, the routes end to end
// against an in-memory store (staff never get how people paid or the returning athletes, the CSV has no name and is
// audited first, 0017 missing answers 503), and Activity's words: every action the migrations and the handlers write
// has its kind and its sentence, read from the files themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { handleAdmin } from '../lib/admin/router.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import {
  ACTIVITY_KINDS, readNumbersQuery, readActivityQuery, numbersOf, activityOf, numbersCsvRows, sharesOf, NOT_READY,
} from '../lib/admin/numbers.js';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');

// ---------------------------------------------------------------- every action written, read from the code

// The top-level, comma-separated parts of the parenthesised list that starts at text[from].
function parts(text, from) {
  let depth = 0, cur = '', quoted = false;
  const out = [];
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quoted) { cur += c; if (c === "'") quoted = false; continue; }
    if (c === "'") { quoted = true; cur += c; continue; }
    if (c === '(' && ++depth === 1) continue;
    if (c === ')' && --depth === 0) { out.push(cur.trim()); return out; }
    if (c === ',' && depth === 1) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  throw new Error('an unclosed list');
}

// The actions an expression can give: a literal, a case's then and else literals, or one of the two known forms.
const KNOWN = {
  // 0007 pay_record_status: p_status is checked to be approved, voided or declined, and approved writes no row
  "'payment_' || p_status": ['payment_voided', 'payment_declined'],
  // 0021 bitcoin_change: p_status is checked to be one of the six
  "case when v_flag is not null and v_flag <> 'underpaid' then 'bitcoin_flagged' else 'bitcoin_' || p_status end":
    ['bitcoin_flagged', 'bitcoin_seen', 'bitcoin_underpaid', 'bitcoin_paid', 'bitcoin_expired', 'bitcoin_failed', 'bitcoin_refunded'],
};
function actionsOf(expr, file, sql) {
  const e = expr.replace(/\s+/g, ' ').trim();
  if (KNOWN[e]) return KNOWN[e];
  if (/^'[a-z][a-z0-9_]*'$/.test(e)) return [e.slice(1, -1)];
  if (/^case when .* end$/.test(e)) return [...e.matchAll(/(?:then|else) '([a-z][a-z0-9_]*)'/g)].map((m) => m[1]);
  if (e === 'v_action') {
    const set = [...sql.matchAll(/v_action\s*:=\s*([\s\S]*?);/g)].flatMap((m) => actionsOf(m[1], file, sql));
    assert.ok(set.length, `${file}: v_action is never set`);
    return set;
  }
  if (e === 'p_action') return []; // admin_audit: the handlers name these (below)
  throw new Error(`${file}: an audit action this test cannot read: ${e}. Add it to KNOWN with the actions it can be.`);
}

function writtenActions() {
  const found = new Map(); // action -> where
  const dir = new URL('supabase/migrations/', ROOT);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file, dir), 'utf8');
    for (const m of sql.matchAll(/insert into public\.audit_log\s*\(([^)]*)\)\s*values\s*/g)) {
      const cols = m[1].split(',').map((c) => c.trim());
      const vals = parts(sql, m.index + m[0].length);
      for (const a of actionsOf(vals[cols.indexOf('action')], file, sql)) found.set(a, file);
    }
    // a row for each of a query's (0021, closing what is open)
    for (const m of sql.matchAll(/insert into public\.audit_log\s*\([^)]*\)\s*select\s+null,\s*'([a-z_]+)'/g)) found.set(m[1], file);
  }
  const handlers = new URL('lib/admin/handlers/', ROOT);
  for (const file of readdirSync(handlers).filter((f) => f.endsWith('.js'))) {
    const js = readFileSync(new URL(file, handlers), 'utf8');
    for (const m of js.matchAll(/\.audit\(\s*[^,]+,\s*'([a-z][a-z0-9_]*)'/g)) found.set(m[1], file);
    assert.ok(!/\.audit\(\s*[^,]+,\s*[^'\s]/.test(js), `${file}: an audit action that is not a literal`);
  }
  // PayPal's word on a refund (step 50): written by the portal and by the webhook, under the names lib/pay/refunds.js gives.
  for (const m of read('lib/pay/refunds.js').matchAll(/^export const REFUND_[A-Z]+ = '([a-z_]+)';$/gm)) found.set(m[1], 'refunds.js');
  return found;
}

// Activity's words as the browser has them: portal-activity.js run in a bare window.
function activityWindow() {
  const window = {};
  vm.runInNewContext(read('public/admin/portal-activity.js'), { window }, { filename: 'portal-activity.js' });
  const A = window.SCACTIVITY;
  // plain arrays, so deepEqual compares them across the vm's own Array
  return { SENTENCES: A.SENTENCES, KINDS: JSON.parse(JSON.stringify(A.KINDS)), sentence: A.sentence };
}

test('every action the migrations and handlers write is found, and there are as many as before plus numbers_export', () => {
  const found = writtenActions();
  // a few from each place, so the reading itself is checked
  for (const a of ['sign_in', 'message_status', 'staff_deactivated', 'checkin_undo', 'payment_voided', 'payment_captured',
    'payment_reversed', 'results_unpublished', 'media_cleared', 'site_restored', 'site_preview_link', 'numbers_export']) {
    assert.ok(found.has(a), a);
  }
  assert.ok(found.size >= 55, `${found.size} actions`);
});

test('Activity: every action written has a sentence and is in exactly one kind; nothing is there for an action never written', () => {
  const found = [...writtenActions().keys()].sort();
  const A = activityWindow();
  assert.deepEqual(Object.keys(A.SENTENCES).sort(), found, 'a sentence for each action, and no other');
  const inKinds = Object.values(ACTIVITY_KINDS).flat();
  assert.deepEqual([...inKinds].sort(), found, 'each action in a kind, and no other');
  assert.equal(new Set(inKinds).size, inKinds.length, 'no action in two kinds');
  // The browser's kinds are the server's, in the order the filter lists them.
  assert.deepEqual(A.KINDS.map((k) => k[0]), Object.keys(ACTIVITY_KINDS));
  // Each sentence says something even with no details at all.
  for (const action of found) {
    const s = A.sentence({ action, who: 'Morgan Tidewell', details: {} });
    assert.ok(typeof s === 'string' && s.length > 5 && s !== action && !/undefined|NaN|null/.test(s), `${action}: ${s}`);
  }
});

test('Activity: the sentences read as the team would say them; an action with no sentence shows as its code', () => {
  const { sentence } = activityWindow();
  const row = (over) => ({ who: 'Morgan Tidewell', event_slug: 'dec19', event_name: 'December Circuit', target_name: null, details: {}, ...over });
  assert.equal(sentence(row({ action: 'checkin', details: { people: 3 } })), 'Morgan checked in 3 people at the December Circuit');
  assert.equal(sentence(row({ action: 'checkin', details: { people: 1 } }), 'dec19'), 'Morgan checked in 1 person', 'the list is already the event’s');
  assert.equal(sentence(row({ action: 'site_published', who: 'Sasha Reed', event_slug: null, event_name: null, details: { version: 7 } })),
    'Sasha published version 7 of the site');
  assert.equal(sentence(row({ action: 'payment', who: 'Sam Ortiz', event_slug: null, event_name: null, details: { from: 'unpaid', to: 'paid', method: 'cash' } })),
    'Sam marked a sign-up paid (cash)');
  assert.equal(sentence(row({ action: 'payment_captured', who: null, event_name: 'The Big One' })), 'PayPal took a payment for The Big One');
  assert.equal(sentence(row({ action: 'staff_updated', target_name: 'Jordan Saltmarsh', details: { role: ['staff', 'owner'] } })), 'Morgan made Jordan an owner');
  assert.equal(sentence(row({ action: 'staff_updated', target_name: 'Jordan Saltmarsh', details: { name_changed: true } })), 'Morgan changed Jordan’s name');
  assert.equal(sentence(row({ action: 'event_updated', details: { status_from: 'draft', status_to: 'open' } })), 'Morgan opened sign-up for the December Circuit');
  assert.equal(sentence(row({ action: 'event_deleted', event_slug: 'dec19', event_name: null })), 'Morgan deleted the event dec19');
  // steps 24 to 26
  assert.equal(sentence(row({ action: 'walk_up_added', details: { people: 2, adults: 1, youth: 1 } })), 'Morgan added 2 walk-ups at the December Circuit');
  assert.equal(sentence(row({ action: 'walk_up_added', details: { people: 1 } }), 'dec19'), 'Morgan added a walk-up');
  assert.equal(sentence(row({ action: 'waitlist_offered', details: { entries: 2 } })), 'Morgan offered a spot to 2 on the waitlist for the December Circuit');
  assert.equal(sentence(row({ action: 'waitlist_removed' })), 'Morgan took someone off the waitlist for the December Circuit');
  assert.equal(sentence(row({ action: 'registration_note' })), 'Morgan wrote a note on a sign-up for the December Circuit');
  assert.equal(sentence(row({ action: 'message_assigned', event_slug: null, event_name: null, target_name: 'Jordan Saltmarsh' })), 'Morgan handed a message to Jordan');
  assert.equal(sentence(row({ action: 'message_assigned', event_slug: null, event_name: null, target_name: 'Morgan Tidewell' })), 'Morgan took a message');
  assert.equal(sentence(row({ action: 'message_assigned', event_slug: null, event_name: null, details: { to: null } })), 'Morgan put a message back for anyone to take');
  assert.equal(sentence(row({ action: 'message_stage', event_slug: null, event_name: null, details: { from: 'talking', to: 'booked' } })), 'Morgan moved a booking request to Booked');
  assert.equal(sentence(row({ action: 'message_volunteer', event_slug: null, event_name: null, details: { from: 'offered', to: 'confirmed' } })), 'Morgan confirmed a volunteer');
  assert.equal(sentence(row({ action: 'message_replied', event_slug: null, event_name: null })), 'Morgan answered a message by email');
  assert.equal(sentence(row({ action: 'something_new' })), 'something_new');
  assert.equal(sentence(row({ action: 'toString' })), 'toString', 'only the table’s own actions');
});

// ---------------------------------------------------------------- the readers

const q = (s) => new URLSearchParams(s);

test('readNumbersQuery: an event or none, up to three past events to compare, each a slug', () => {
  assert.deepEqual(readNumbersQuery(q('')), { ok: true, event: null, compare: [] });
  assert.deepEqual(readNumbersQuery(q('event=dec19&compare=oct14,sep12,oct14,dec19')), { ok: true, event: 'dec19', compare: ['oct14', 'sep12'] });
  assert.equal(readNumbersQuery(q('event=Dec19')).error.field, 'event');
  assert.equal(readNumbersQuery(q('event=dec19&compare=a,b,c,d')).error.field, 'compare');
  assert.equal(readNumbersQuery(q('compare=a,,b')).error.field, 'compare');
  assert.equal(readNumbersQuery(q(`event=${'a'.repeat(65)}`)).ok, false);
});

test('readActivityQuery: a cursor, a person, an event and a kind, each checked; the kind becomes its actions', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const r = readActivityQuery(q(`before=${encodeURIComponent(`2026-12-09T15:04:05.123456+00:00~${id}`)}&staff=${id.toUpperCase()}&event=dec19&kind=checkin`));
  assert.deepEqual(r, { ok: true, beforeAt: '2026-12-09T15:04:05.123456+00:00', beforeId: id, staff: id, event: 'dec19', kind: 'checkin', actions: ['checkin', 'checkin_undo', 'walk_up_added'] });
  assert.deepEqual(readActivityQuery(q('')), { ok: true, beforeAt: null, beforeId: null, staff: null, event: null, kind: null, actions: null });
  assert.equal(readActivityQuery(q('before=yesterday')).error.field, 'before');
  assert.equal(readActivityQuery(q('staff=morgan')).error.field, 'staff');
  assert.equal(readActivityQuery(q('kind=constructor')).error.field, 'kind');
  assert.equal(readActivityQuery(q('event=../x')).error.field, 'event');
});

// ---------------------------------------------------------------- the answers

const EVENTS = {
  today: '2026-12-15',
  events: [
    { slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19', status: 'open', upcoming: true, registrations: 2, people: '3', adults: 2, youth: 1, checked_in: 0, no_shows: null, volunteers: 1, capacity: 80, kind: 'paid' },
    { slug: 'oct14', name: 'October Circuit', event_date: '2026-10-14', status: 'past', upcoming: false, registrations: 1, people: 2, adults: 2, youth: 0, checked_in: 1, no_shows: 1, volunteers: 0 },
  ],
};
const SIGNUPS = {
  today: '2026-12-15',
  chosen: { slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19', past: false, opened_on: '2026-12-01', first_day: '2026-12-01', last_day: '2026-12-19', people: 3,
    days: [{ day: '2026-12-01', days_before: 18, people: 1, total: 1 }, { day: '2026-12-09', days_before: 10, people: 2, total: 3 }] },
  compare: [{ slug: 'oct14', name: 'October Circuit', event_date: '2026-10-14', past: true, opened_on: '2026-10-01', first_day: '2026-10-01', last_day: '2026-10-14', people: 2,
    days: [{ day: '2026-10-01', days_before: 13, people: 2, total: 2 }] }],
};
const PAYMENTS = {
  events: [{ slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19', rows: [{ kind: 'at_checkin', method: 'cash', count: 1, cents: '2000' }, { kind: 'unpaid', method: null, count: 1, cents: 3000 }] }],
  all: [{ kind: 'at_checkin', method: 'cash', count: 1, cents: 2000 }, { kind: 'unpaid', method: null, count: 2, cents: 7000 }],
};
const RETURNING = { people: 1, list: [{ name: 'Ana Ruiz', count: 2, events: [{ slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19' }, { slug: 'oct14', name: 'October Circuit', event_date: '2026-10-14' }] }] };

test('numbersOf: staff get the events and the sign-ups only, with no key for payments or returning athletes', () => {
  const staff = numbersOf({ events: EVENTS, signups: SIGNUPS, payments: null, returning: null }, false);
  assert.deepEqual(Object.keys(staff).sort(), ['events', 'owner', 'signups', 'today']);
  assert.equal(staff.events[0].people, 3, 'numbers are numbers');
  assert.equal(staff.events[0].capacity, undefined, 'only the fields Numbers uses');
  const owner = numbersOf({ events: EVENTS, signups: SIGNUPS, payments: PAYMENTS, returning: RETURNING }, true);
  assert.deepEqual(Object.keys(owner).sort(), ['events', 'owner', 'payments', 'returning', 'signups', 'today']);
  assert.equal(owner.payments.events[0].rows[0].cents, 2000);
  assert.deepEqual(owner.payments.all.map((r) => r.share), [33, 67], 'each way of paying as a share of the sign-ups');
  assert.deepEqual(owner.returning.list[0].events.map((e) => e.slug), ['dec19', 'oct14']);
  assert.deepEqual(owner.signups.chosen.days, SIGNUPS.chosen.days);
});

test('sharesOf: whole percents that add up to 100, the points left to the largest remainders', () => {
  assert.deepEqual(sharesOf([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(sharesOf([2, 1]), [67, 33]);
  assert.deepEqual(sharesOf([1, 0, 3]), [25, 0, 75]);
  assert.deepEqual(sharesOf([0, 0]), [0, 0]);
  assert.deepEqual(sharesOf([]), []);
  for (const c of [[7, 5, 3, 1], [1, 1, 1, 1, 1, 1, 1], [97, 2, 1]]) assert.equal(sharesOf(c).reduce((a, b) => a + b, 0), 100);
});

test('how people paid (step 49): money given back in part, and a removed sign-up’s, are rows with no share; the shares of the rest still add up to 100', () => {
  const rows = [['at_checkin', 'cash', 2, 4000], ['online', null, 1, 2000], ['part_refunded', null, 1, -500], ['removed', null, 1, 2000], ['unpaid', null, 1, 2000]]
    .map(([kind, method, count, cents]) => ({ kind, method, count, cents }));
  const p = numbersOf({ events: EVENTS, signups: SIGNUPS, payments: { all: rows, events: [] }, returning: RETURNING }, true);
  assert.deepEqual(p.payments.all.map((r) => r.share), [50, 25, null, null, 25]);
  const csv = numbersCsvRows(p, new Date('2026-12-15T17:00:00Z'));
  assert.ok(csv.some((r) => r[0] === 'Given back in part' && r[3] === '-5.00') && csv.some((r) => r[0] === 'From sign-ups removed since' && r[3] === '20.00'));
});

test('the CSV rows: the numbers shown, never a returning athlete’s name', () => {
  const answer = numbersOf({ events: EVENTS, signups: SIGNUPS, payments: PAYMENTS, returning: RETURNING }, true);
  const rows = numbersCsvRows(answer, new Date('2026-12-15T17:00:00Z'));
  const text = JSON.stringify(rows);
  assert.ok(!text.includes('Ana Ruiz'));
  assert.deepEqual(rows[0], ['Sunset Circuit numbers', '2026-12-15']);
  assert.ok(rows.some((r) => r[0] === 'December Circuit' && r[3] === 3));
  assert.ok(rows.some((r) => r.join('|') === '2026-12-09|10|2|3'));
  assert.ok(rows.some((r) => r.join('|') === 'Paid at check-in|Cash|1|20.00'));
  assert.ok(rows.some((r) => r[0] === 'People checked in at more than one event, by email and name' && r[1] === 1));
});

test('activityOf: 50 rows, the next cursor from the last one shown, and only the fields Activity uses', () => {
  const rows = Array.from({ length: 51 }, (_, i) => ({ id: `id-${i}`, at: `2026-12-09T15:${String(59 - i).padStart(2, '0')}:00+00:00`, action: 'checkin', staff_id: 's', who: 'Morgan', event_slug: 'dec19', event_name: 'December Circuit', target_name: null, details: { people: 1 }, extra: 'x' }));
  const a = activityOf({ rows, staff: [{ id: 's', name: 'Morgan', active: true }], events: [] }, 50);
  assert.equal(a.rows.length, 50);
  assert.equal(a.next, `${rows[49].at}~${rows[49].id}`);
  assert.equal(a.rows[0].extra, undefined);
  assert.equal(activityOf({ rows: rows.slice(0, 50) }, 50).next, null);
});

// ---------------------------------------------------------------- the routes, end to end

const SITE = 'https://suncirc-git-step-27.vercel.app';
const NOW = Date.parse('2026-12-15T17:00:00Z');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function world({ ready = true } = {}) {
  const users = new Map();
  const auth = {
    config: () => ({ url: 'https://example.supabase.co', key: 'pk', missing: [] }),
    async getUser(token) {
      const c = readClaims(token);
      const u = c && users.get(c.sub);
      return u ? { ok: true, user: u } : { ok: false, error: { kind: 'rejected', code: 'bad_jwt', status: 403 } };
    },
    async refresh() { return { ok: false, error: { kind: 'rejected', code: 'refresh_token_not_found', status: 400 } }; },
    async signOut() { return { ok: true }; },
  };
  const staff = [];
  const calls = [];
  const auditRows = [];
  const missing = () => { throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202' }); };
  const store = {
    calls, auditRows,
    async staffByUserId(id) { const s = staff.find((x) => x.user_id === id); return s ? { ...s } : null; },
    async seen() {},
    async audit(staffId, action, targetType, targetId, details) { calls.push('audit'); auditRows.push({ staffId, action, targetType, targetId, details }); },
    async numbersEvents() { calls.push('events'); if (!ready) missing(); return EVENTS; },
    async numbersSignups(event, compare) { calls.push(`signups ${event} ${compare.join(',')}`); if (!ready) missing(); return event === 'gone' ? { ...SIGNUPS, chosen: null, compare: [] } : SIGNUPS; },
    async numbersPayments() { calls.push('payments'); return PAYMENTS; },
    async numbersReturning() { calls.push('returning'); return RETURNING; },
    async activity(f) {
      calls.push(`activity ${JSON.stringify(f)}`);
      if (!ready) missing();
      return { rows: [{ id: '1', at: '2026-12-09T15:00:00+00:00', action: 'checkin', staff_id: 's', who: 'Morgan', event_slug: 'dec19', event_name: 'December Circuit', target_name: null, details: { people: 3 } }], staff: [], events: [] };
    },
  };
  const tokens = {};
  for (const [name, role] of [['owner', 'owner'], ['staff', 'staff']]) {
    const id = `00000000-0000-4000-8000-00000000000${name === 'owner' ? 1 : 2}`;
    users.set(id, { id, email: `${name}@example.com` });
    staff.push({ id: `s-${name}`, user_id: id, email: `${name}@example.com`, display_name: name, role, active: true, must_change_password: false, last_seen_at: new Date(NOW).toISOString() });
    tokens[name] = `h.${b64({ sub: id, sid: 's', exp: Math.floor(NOW / 1000) + 3600 })}.sig`;
  }
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const deps = { auth, store, env: {}, log: { info: say, warn: say, error: say }, limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }), now: () => NOW, pick: undefined };
  async function call(route, as = 'owner') {
    const [name, query] = route.split('?');
    const h = new Headers({ cookie: `${ACCESS_COOKIE}=${encodeURIComponent(tokens[as])}` });
    const res = await handleAdmin(new Request(`${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`, { headers: h }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const type = res.headers.get('content-type') || '';
    const text = await res.text();
    const data = type.startsWith('application/json') ? JSON.parse(text) : null;
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, text, headers: res.headers };
  }
  return { store, call, lines };
}

test('GET numbers: one request; staff never get how people paid or who came back, and the database is not even asked', async () => {
  const w = world();
  const s = await w.call('numbers', 'staff');
  assert.equal(s.status, 200);
  assert.equal(s.data.owner, false);
  assert.ok(!('payments' in s.data) && !('returning' in s.data));
  assert.ok(!s.text.includes('Ana Ruiz') && !s.text.includes('cents'));
  assert.deepEqual(w.store.calls, ['events', 'signups null ']);

  w.store.calls.length = 0;
  const o = await w.call('numbers?event=dec19&compare=oct14');
  assert.equal(o.status, 200);
  assert.deepEqual(w.store.calls.sort(), ['events', 'payments', 'returning', 'signups dec19 oct14']);
  assert.equal(o.data.returning.list[0].name, 'Ana Ruiz');
  assert.equal(o.data.payments.all[1].cents, 7000);

  assert.equal((await w.call('numbers?event=gone')).status, 404);
  assert.equal((await w.call('numbers?event=NOPE')).code, 'invalid');
  assert.equal(w.store.auditRows.length, 0, 'looking writes nothing');
});

test('GET numbers/export: owners only; the audit row first, then a CSV with the numbers and no name', async () => {
  const w = world();
  assert.equal((await w.call('numbers/export', 'staff')).status, 403);
  assert.equal(w.store.calls.length, 0);
  const r = await w.call('numbers/export?event=dec19&compare=oct14');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/csv/);
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename="sunset-circuit-numbers-2026-12-15.csv"');
  assert.ok(r.text.includes('December Circuit'));
  assert.ok(!r.text.includes('Ana Ruiz'));
  assert.equal(w.store.calls.at(-1), 'audit');
  assert.deepEqual(w.store.auditRows, [{ staffId: 's-owner', action: 'numbers_export', targetType: null, targetId: null, details: { event: 'dec19', compare: 1, events: 2 } }]);
  assert.ok(!w.lines.join('\n').includes('Ana'));
});

test('GET activity: owners only, 50 at a time, the kind sent as its actions', async () => {
  const w = world();
  assert.equal((await w.call('activity', 'staff')).status, 403);
  const r = await w.call('activity?kind=checkin&event=dec19');
  assert.equal(r.status, 200);
  assert.equal(r.data.rows[0].action, 'checkin');
  assert.equal(r.data.next, null);
  assert.deepEqual(JSON.parse(w.store.calls[0].slice('activity '.length)),
    { beforeAt: null, beforeId: null, staff: null, event: 'dec19', actions: ['checkin', 'checkin_undo', 'walk_up_added'], limit: 51 });
  assert.equal((await w.call('activity?before=nope')).status, 400);
});

test('until 0017 is applied, Numbers and Activity answer 503 not_ready: "This isn’t ready yet."', async () => {
  const w = world({ ready: false });
  for (const route of ['numbers', 'numbers/export', 'activity']) {
    const r = await w.call(route);
    assert.equal(r.status, 503, route);
    assert.equal(r.code, 'not_ready');
    assert.equal(r.message, NOT_READY);
    assert.equal(r.message, "This isn't ready yet.");
  }
  assert.equal(w.store.auditRows.length, 0);
});
