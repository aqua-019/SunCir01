// Numbers and Activity (step 27, 0017_numbers.sql) against the local stack, through the portal's own store (the secret
// key, as /api/admin calls them): every number of two events made by hand (test/fixtures/numbers.mjs) checked against
// the answer worked out by hand, New York days either side of midnight, returning athletes by email and name with
// accents, drafts left out, and Activity's filters, paging and what it may show of a row.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { skip, rows, value, run, lit, actors, makeEvent, makeSignup, cleanup } from './helpers.js';
import { numbersSql, numbersGoneSql, slugs, EXPECTED, FALL, SPRING } from '../fixtures/numbers.mjs';
import { supabaseStore } from '../../lib/admin/store.js';
import { ACTIVITY_KINDS } from '../../lib/admin/numbers.js';

const PREFIX = 'dbt-num-';
const S = slugs(PREFIX);
const store = skip ? null : supabaseStore();
const FUNCTIONS = ['admin_numbers_events', 'admin_numbers_signups', 'admin_numbers_payments', 'admin_numbers_returning',
  'activity_details', 'admin_activity'];

let paidBefore = null;

before(async () => {
  if (skip) return;
  run(numbersGoneSql(PREFIX));
  paidBefore = await store.numbersPayments();
  run(numbersSql(PREFIX));
});
after(() => {
  if (skip) return;
  run(numbersGoneSql(PREFIX));
  cleanup();
});

const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

test('0017: six functions, service_role only, security invoker, an empty search_path, and none can change a row', { skip }, () => {
  const fns = rows(`select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'),
                           has_function_privilege('service_role', p.oid, 'execute'), p.prosecdef, array_to_string(p.proconfig, ','), p.provolatile
                      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (${lit(`{${FUNCTIONS.join(',')}}`)}::text[]) order by 1`);
  assert.deepEqual(fns.map((r) => r[0]), [...FUNCTIONS].sort());
  for (const f of fns) {
    assert.deepEqual(f.slice(1, 6), ['f', 'f', 't', 'f', 'search_path=""'], `${f[0]}: service_role only, security invoker, empty search_path`);
    // stable or immutable: Postgres refuses an insert, update or delete inside them
    assert.ok(['s', 'i'].includes(f[6]), `${f[0]} is a read`);
  }
  // The file itself adds, changes and removes nothing: functions, comments and grants only.
  const sql = readFileSync(new URL('../../supabase/migrations/0017_numbers.sql', import.meta.url), 'utf8')
    .replace(/\$\$[\s\S]*?\$\$/g, '').replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''");
  const statements = sql.split(';').map((x) => x.trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase()).filter(Boolean);
  for (const st of statements) {
    assert.ok(['begin', 'commit', 'create function', 'comment on', 'revoke all', 'grant execute'].includes(st), `0017 runs only reads: ${st}`);
  }
});

test('each event: sign-ups made ahead, people going (adults, youth), walk-ups, checked in, no-shows, volunteers confirmed and the waitlist, as worked out by hand', { skip }, async () => {
  const ans = await store.numbersEvents();
  assert.match(ans.today, /^\d{4}-\d{2}-\d{2}$/);
  const fall = ans.events.find((e) => e.slug === S.fall);
  const spring = ans.events.find((e) => e.slug === S.spring);
  const keys = ['registrations', 'people', 'adults', 'youth', 'walk_ups', 'checked_in', 'no_shows', 'volunteers', 'waitlist', 'waitlist_people'];
  assert.deepEqual(pick(fall, keys), pick(EXPECTED.fall, keys));
  assert.deepEqual(pick(spring, keys), pick(EXPECTED.spring, keys));
  assert.deepEqual([fall.name, fall.event_date, fall.upcoming], [FALL.name, FALL.event_date, false]);
  // Upcoming events first, soonest first; then the past, latest first; a coming event has no no-shows yet.
  const upcoming = ans.events.filter((e) => e.upcoming);
  assert.deepEqual(ans.events.slice(0, upcoming.length), upcoming);
  assert.deepEqual(upcoming.map((e) => e.event_date), upcoming.map((e) => e.event_date).sort());
  const past = ans.events.filter((e) => !e.upcoming).map((e) => e.event_date);
  assert.deepEqual(past, [...past].sort().reverse());
  for (const e of upcoming) assert.equal(e.no_shows, null, `${e.slug} has no no-shows yet`);
  assert.ok(ans.events.indexOf(fall) < ans.events.indexOf(spring));
});

test('sign-ups per New York day: either side of midnight, in summer and winter time, with the total so far', { skip }, async () => {
  const ans = await store.numbersSignups(S.fall, [S.spring]);
  const keys = ['opened_on', 'first_day', 'last_day', 'people'];
  assert.deepEqual(pick(ans.chosen, ['slug', ...keys]), { slug: S.fall, ...pick({ ...EXPECTED.fall, people: 9 }, keys) });
  // 23:30 on October 19 in New York is October 20 in UTC: it counts on the 19th; 00:30 on the 20th counts on the 20th.
  // 23:30 on November 4 (winter time) is November 5 in UTC: it counts on the 4th.
  assert.deepEqual(ans.chosen.days, EXPECTED.fall.days);
  assert.equal(ans.chosen.past, true);
  assert.equal(ans.compare.length, 1);
  assert.deepEqual(pick(ans.compare[0], ['slug', ...keys]), { slug: S.spring, ...pick({ ...EXPECTED.spring, people: 4 }, keys) });
  assert.deepEqual(ans.compare[0].days, EXPECTED.spring.days);
});

test('the chosen event: the next one when none is named, an unknown or draft one is none; compare takes up to three past events', { skip }, async () => {
  const events = await store.numbersEvents();
  const next = await store.numbersSignups(null, []);
  assert.equal(next.chosen.slug, events.events[0].slug);
  assert.deepEqual(next.compare, []);
  assert.equal((await store.numbersSignups('dbt-num-nothing-here', [])).chosen, null);

  const draft = makeEvent({ status: 'draft', event_date: '2025-06-01' });
  makeSignup(draft);
  assert.equal((await store.numbersSignups(draft.slug, [])).chosen, null, 'a draft is never chosen');
  assert.ok(!events.events.some((e) => e.slug === draft.slug));
  assert.ok(!(await store.numbersEvents()).events.some((e) => e.slug === draft.slug), 'drafts are left out of every number');

  // Only past events that are not drafts and not the chosen one, in the order given, at most three.
  const olderPast = events.events.filter((e) => !e.upcoming && e.slug !== S.fall && e.slug !== S.spring).map((e) => e.slug);
  assert.ok(olderPast.length >= 3, 'the seed has past events');
  const asked = [S.fall, events.events[0].slug, draft.slug, S.spring, ...olderPast.slice(0, 3)];
  const ans = await store.numbersSignups(S.fall, asked);
  assert.deepEqual(ans.compare.map((c) => c.slug), [S.spring, ...olderPast.slice(0, 2)]);
});

test('how people paid: each sign-up once by status, method and PayPal capture, per event and across all, counts and cents', { skip }, async () => {
  const ans = await store.numbersPayments();
  const fall = ans.events.find((e) => e.slug === S.fall);
  const spring = ans.events.find((e) => e.slug === S.spring);
  assert.deepEqual(fall.rows, EXPECTED.fall.payments);
  assert.deepEqual(spring.rows, EXPECTED.spring.payments);
  // Across all events: what was there before, plus these two.
  const key = (r) => `${r.kind}|${r.method}`;
  const total = new Map();
  for (const r of [...paidBefore.all]) total.set(key(r), { ...r });
  for (const r of [...EXPECTED.fall.payments, ...EXPECTED.spring.payments]) {
    const t = total.get(key(r)) || { kind: r.kind, method: r.method, count: 0, cents: 0 };
    total.set(key(r), { ...t, count: t.count + r.count, cents: t.cents + r.cents });
  }
  const byKey = (list) => Object.fromEntries(list.map((r) => [key(r), [r.count, r.cents]]));
  assert.deepEqual(byKey(ans.all), byKey([...total.values()]));
  // the kinds in their order: at check-in, online, comp, free, refunded, unpaid
  const order = ['at_checkin', 'online', 'comp', 'free', 'refunded', 'unpaid'];
  const kinds = ans.all.map((r) => order.indexOf(r.kind));
  assert.deepEqual(kinds, [...kinds].sort((a, b) => a - b));
});

test('returning athletes: checked in at more than one event, the same email (any case) and name (case, accents and spaces ignored)', { skip }, async () => {
  const ans = await store.numbersReturning();
  assert.equal(ans.people, ans.list.length);
  for (const want of EXPECTED.returning) {
    const p = ans.list.find((x) => x.name === want.name);
    assert.ok(p, `${want.name} came back`);
    assert.equal(p.count, want.count);
    assert.deepEqual(p.events.map((e) => e.slug), [S.fall, S.spring], 'the events, latest first');
    assert.deepEqual(p.events.map((e) => e.name), [FALL.name, SPRING.name]);
  }
  for (const name of EXPECTED.notReturning) assert.ok(!ans.list.some((x) => x.name === name), `${name} is not counted`);
  assert.ok(!ans.list.some((x) => x.name === 'jose nunez' || x.name === 'Dee  Moss'), 'the name is the latest sign-up’s, as typed');
  // the most events first
  assert.deepEqual(ans.list.map((p) => p.count), ans.list.map((p) => p.count).sort((a, b) => b - a));
});

// ---------------------------------------------------------------- Activity

function audit(at, staffId, action, targetType, targetId, details) {
  run(`insert into public.audit_log (created_at, staff_id, action, target_type, target_id, details)
       values (${lit(at)}, ${lit(staffId)}, ${lit(action)}, ${lit(targetType)}, ${lit(targetId)}, ${lit(JSON.stringify(details))}::jsonb)`);
}

test('activity: newest first, 50 a page with the next cursor, and the filters by person, event and kind', { skip }, async () => {
  const { owner, staff } = actors();
  const fallId = value(`select id from public.events where slug = ${lit(S.fall)}`);
  // 55 check-ins at the fall event, a minute apart, every fifth by the staff member; two at the same moment.
  for (let i = 0; i < 55; i++) {
    const at = new Date(Date.UTC(2025, 10, 8, 20, i)).toISOString();
    audit(at, i % 5 === 0 ? staff : owner, 'checkin', 'registration', null, { event_id: fallId, people: 1, whole_signup: true });
  }
  audit('2025-11-08T20:54:00Z', owner, 'checkin_undo', 'registration', null, { event_id: fallId, people: 1 });

  const page1 = await store.activity({ event: S.fall, limit: 51 });
  assert.equal(page1.rows.length, 51);
  const at = (r) => `${new Date(r.at).toISOString()}|${r.id}`;
  assert.deepEqual(page1.rows.map(at), page1.rows.map(at).sort().reverse(), 'newest first, then by id');
  assert.equal(page1.rows[0].event_slug, S.fall);
  assert.equal(page1.rows[0].event_name, FALL.name);
  const last = page1.rows[49];
  const page2 = await store.activity({ event: S.fall, beforeAt: last.at, beforeId: last.id, limit: 51 });
  // 57 rows for the event: 55 check-ins, the undo and the day sign-up opened
  assert.equal(page2.rows.length, 57 - 50);
  assert.ok(!page2.rows.some((r) => page1.rows.slice(0, 50).some((x) => x.id === r.id)), 'no row twice');
  assert.equal(page2.rows.at(-1).action, 'event_updated');

  const byStaff = await store.activity({ event: S.fall, staff, limit: 101 });
  assert.equal(byStaff.rows.length, 11);
  assert.ok(byStaff.rows.every((r) => r.staff_id === staff && r.who === 'Jordan Saltmarsh'));
  const undo = await store.activity({ event: S.fall, actions: [...ACTIVITY_KINDS.checkin], limit: 101 });
  assert.equal(undo.rows.length, 56);
  const events = await store.activity({ event: S.fall, actions: [...ACTIVITY_KINDS.events], limit: 101 });
  assert.deepEqual(events.rows.map((r) => [r.action, r.who, r.details]), [['event_updated', null, { fields: ['status'], status_from: 'draft', status_to: 'open' }]]);
  assert.equal((await store.activity({ event: S.spring, limit: 101 })).rows.length, 0);
  // The filters' choices: every staff member and every event.
  assert.ok(page1.staff.some((s) => s.id === owner && s.name === 'Morgan Tidewell' && s.active === true));
  assert.ok(page1.events.some((e) => e.slug === S.fall && e.name === FALL.name));
  // The limit is kept between 1 and 101.
  assert.equal((await store.activity({ event: S.fall, limit: 500 })).rows.length, 57);
  assert.equal((await store.activity({ event: S.fall, limit: 0 })).rows.length, 1);
});

test('activity shows numbers and codes only: no words, no pass code, no ids, no names but the team’s and the event’s', { skip }, async () => {
  const { owner, staff } = actors();
  const fallId = value(`select id from public.events where slug = ${lit(S.fall)}`);
  const regId = value(`select id from public.registrations where event_id = ${lit(fallId)} limit 1`);
  audit('2025-11-09T15:00:00Z', owner, 'registration_removed', 'registration', regId, {
    event_id: fallId, event: S.fall, pass_code: 'SC-ABCD-EFGH-JKLM', adults: 1, youth: 0, reason: 'duplicate',
    payment_status: 'paid', payment_method: 'cash', total_cents: 2000,
  });
  audit('2025-11-09T15:01:00Z', owner, 'payment', 'registration', regId, {
    event_id: fallId, from: 'unpaid', to: 'paid', method: 'cash', note_changed: true, entrant_ids: [regId], previous_method: null,
  });
  audit('2025-11-09T15:02:00Z', owner, 'staff_updated', 'staff', staff, {
    event_id: fallId, name: ['Jordan Saltmarsh', 'Jordan S.'], role: ['staff', 'owner'], active: [true, true],
  });
  audit('2025-11-09T15:03:00Z', owner, 'checkin', 'registration', regId, { event_id: fallId, people: 2, status: 'Words With Spaces' });
  const ans = await store.activity({ event: S.fall, limit: 4 });
  const [checkin, staffRow, payment, removed] = ans.rows;
  assert.deepEqual(removed.details, { adults: 1, youth: 0, payment_status: 'paid', payment_method: 'cash', total_cents: 2000 },
    'the reason (the owner’s own words) and the pass code are left out');
  assert.deepEqual(payment.details, { from: 'unpaid', to: 'paid', method: 'cash', note_changed: true, previous_method: null });
  assert.deepEqual(staffRow.details, { role: ['staff', 'owner'], active: [true, true], name_changed: true }, 'no name, old or new');
  assert.equal(staffRow.target_name, 'Jordan Saltmarsh', 'the team member a change was about');
  assert.equal(staffRow.who, 'Morgan Tidewell');
  assert.deepEqual(checkin.details, { people: 2 }, 'a string that is not a short code is left out');
  for (const r of ans.rows) {
    assert.deepEqual(Object.keys(r).sort(), ['action', 'at', 'details', 'event_name', 'event_slug', 'id', 'staff_id', 'target_name', 'who']);
    assert.ok(!JSON.stringify(r.details).includes('@'));
    assert.ok(!JSON.stringify(r.details).includes(regId));
  }
  // An event that is gone still shows by its slug, from the row's own details.
  audit('2025-11-09T15:04:00Z', owner, 'event_deleted', 'event', '00000000-0000-4000-8000-000000000000', { event: 'dbt-num-gone' });
  const gone = await store.activity({ actions: ['event_deleted'], limit: 101 });
  const row = gone.rows.find((r) => r.event_slug === 'dbt-num-gone');
  assert.ok(row);
  assert.equal(row.event_name, null);
  run(`delete from public.audit_log where details ->> 'event' = 'dbt-num-gone'`);

  // Step 26: a message handed to a teammate names them (a team name), and never shows their id; handed back to
  // nobody, the details keep to: null (an id in from or to is left out); anything else in to is left out too, and
  // breaks nothing.
  const msg = '00000000-0000-4000-8000-0000000000aa';
  run(`delete from public.audit_log where target_id = ${lit(msg)}`);
  audit('2025-11-09T15:05:00Z', owner, 'message_assigned', 'message', msg, { from: null, to: staff });
  audit('2025-11-09T15:06:00Z', owner, 'message_assigned', 'message', msg, { from: staff, to: null });
  audit('2025-11-09T15:07:00Z', owner, 'message_assigned', 'message', msg, { from: null, to: 'Not An Id' });
  const handed = (await store.activity({ actions: ['message_assigned'], limit: 101 })).rows.filter((r) => r.at.startsWith('2025-11-09'));
  assert.deepEqual(handed.map((r) => [r.target_name, r.details]), [
    [null, { from: null }],
    [null, { to: null }],
    ['Jordan Saltmarsh', { from: null }],
  ]);
  run(`delete from public.audit_log where target_id = ${lit(msg)}`);
});
