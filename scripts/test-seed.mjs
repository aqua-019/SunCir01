#!/usr/bin/env node
// Puts the LOCAL test database in a known state. Never point it at the hosted project: it empties every table.
//
//   node scripts/test-seed.mjs           empty every table in public and every Auth user, then seed
//   node scripts/test-seed.mjs --limits  only empty rate_limit_hits, so a test run does not trip the limits
//   node scripts/test-seed.mjs --big-event   add, on top of what is there, the event `big` (2030) with 300 sign-ups, for
//                                         measuring the portal's list (scripts/perf.mjs --list big). Not part of the
//                                         seed the tests use: its card would change the portal's screenshots
//
// What it seeds:
//   * the past events, their results and the four records (lib/seed.js's resultsSql, as seed-results --sql prints
//     them) and the photos and the reel (mediaSql, as seed-media --sql prints them);
//   * the events, sign-ups and messages in test/fixtures/seed.json: upcoming events dated in 2030 (a paid open event
//     with a running order, a full one, a free one, a hosted one, a closed one and a draft) and one past event with
//     people checked in and no results yet. Made-up names, @example.com addresses only;
//   * an owner and a staff member, made through Auth's admin API, with passwords made fresh on every run and written
//     to .env.test (SC_OWNER_EMAIL, SC_OWNER_PASSWORD, SC_STAFF_EMAIL, SC_STAFF_PASSWORD). Never printed.
// Times the portal shows (signed up, paid, checked in, messages) are set to fixed moments, and each sign-up's pass code
// is the one seed.json gives it (step 25), so screenshots do not move and need no mask.
//
// Reads .env.test (written by scripts/local-stack.mjs). Refuses to run unless SUPABASE_URL is on this machine.

import { randomBytes } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile, updateEnvFile } from './env-file.mjs';
import { runSql, literal, entriesSql } from './sql.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = join(ROOT, '.env.test');
export const FIXTURES = JSON.parse(readFileSync(join(ROOT, 'test/fixtures/seed.json'), 'utf8'));

// When the seed's moments are: before every test date, after the past events.
export const FIXED_MOMENT = '2026-12-01T15:00:00Z';

function assertLocal() {
  const u = new URL(process.env.SUPABASE_URL || 'http://unset');
  if (!['127.0.0.1', 'localhost', '[::1]', '::1'].includes(u.hostname)) {
    throw new Error('test-seed only runs against the local Supabase stack. Run `node scripts/local-stack.mjs` first.');
  }
}

export async function adminClient() {
  assertLocal();
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function emptyLimits() {
  assertLocal();
  runSql('truncate table public.rate_limit_hits;');
}

const password = () => randomBytes(18).toString('base64url');

function check({ data, error }, what) {
  if (error) throw new Error(`${what}: ${error.code || ''} ${error.message || ''}`.trim());
  return data;
}

export async function seed({ log = console } = {}) {
  assertLocal();
  const db = await adminClient();
  const { loadSiteData, resultsSql, mediaSql, mediaFilesOf } = await import('../lib/seed.js');
  const { priceSignup } = await import('../lib/fees.js');
  const { newPassCode } = await import('../lib/passcode.js');

  // 1. Empty everything: every table in public (audit_log included) and every Auth user.
  runSql(`
    do $$
    declare r record;
    begin
      for r in select tablename from pg_tables where schemaname = 'public' loop
        execute format('truncate table public.%I restart identity cascade', r.tablename);
      end loop;
    end $$;
    delete from auth.users;
  `);

  // 2. The existing seeds, as their --sql prints them.
  const SC = loadSiteData(join(ROOT, 'public/data.js'));
  runSql(resultsSql(SC));
  const sizes = Object.fromEntries(mediaFilesOf(SC).map((name) => [name, statSync(join(ROOT, 'public/media', name)).size]));
  runSql(mediaSql(SC, sizes));

  // 3. The team, through Auth's admin API, as the portal makes people.
  const env = {};
  const staffIds = {};
  for (const s of FIXTURES.staff) {
    const pw = password();
    const user = check(await db.auth.admin.createUser({ email: s.email, password: pw, email_confirm: true }), `auth user ${s.key}`).user;
    const row = check(await db.from('staff').insert({ user_id: user.id, email: s.email, display_name: s.name, role: s.role }).select('id').single(), `staff ${s.key}`);
    staffIds[s.key] = row.id;
    env[`SC_${s.key.toUpperCase()}_EMAIL`] = s.email;
    env[`SC_${s.key.toUpperCase()}_PASSWORD`] = pw;
  }
  updateEnvFile(ENV_FILE, env);
  Object.assign(process.env, env);
  const owner = staffIds.owner;

  // 4. The events. A past event is made open in 2030 first, so its sign-ups go through register_signup_v2, and moved
  //    back to its date afterwards.
  const events = {};
  for (const e of FIXTURES.events) {
    const { past, about, ...row } = e;
    const insert = past ? { ...row, event_date: `2030${row.event_date.slice(4)}`, status: 'open' } : row;
    events[e.slug] = check(await db.from('events').insert(insert).select('*').single(), `event ${e.slug}`);
  }

  // 5. Sign-ups through register_signup_v2, priced as /api/register prices them, with no answers and no waiver (the
  //    rows the old register_signup saved, which 0012 dropped). Then payments and check-ins through the portal's own
  //    functions, as the owner.
  let n = 0;
  for (const s of FIXTURES.signups) {
    const event = events[s.event];
    const price = priceSignup(event, s.people);
    const youth = s.people.some((p) => p.division === 'youth');
    const r = check(await db.rpc('register_signup_v2', {
      p_request_id: crypto.randomUUID(),
      p_event_slug: s.event,
      p_entrants: s.people.map((p) => ({ full_name: p.name, division: p.division })),
      p_contact_email: s.email,
      p_contact_phone: s.phone,
      p_news_opt_in: s.news_opt_in === true,
      p_waiver_signed_name: s.people[0].name,
      p_guardian_confirmed: youth,
      p_photo_permission: s.photo_permission !== false,
      p_privacy_note: s.privacy_note || null,
      p_pass_code: s.pass_code || newPassCode(),
      p_total_cents: price.total_cents,
      p_payment_status: price.payment_status,
      p_answers: [],
      p_form_version: null,
      p_waiver: null,
    }), `sign-up ${s.email}`);
    const id = r.registration_id;
    if (s.paid) {
      check(await db.rpc('admin_set_payment', { p_actor: owner, p_registration_id: id, p_status: 'paid', p_method: s.paid, p_note: null }), `payment ${s.email}`);
    }
    if (s.checked_in) {
      check(await db.rpc('admin_checkin', { p_actor: owner, p_registration_id: id, p_entrant_ids: null, p_checked_in: true }), `check-in ${s.email}`);
    }
    n++;
  }
  for (const e of FIXTURES.events.filter((x) => x.past)) {
    runSql(`update public.events set event_date = ${literal(e.event_date)}, status = ${literal(e.status)} where slug = ${literal(e.slug)};`);
  }

  // 6. Messages through submit_message_v2, as /api/message saves them, with no answers.
  for (const m of FIXTURES.messages) {
    check(await db.rpc('submit_message_v2', {
      p_request_id: crypto.randomUUID(),
      p_kind: m.kind,
      p_event_slug: m.event || null,
      p_from_name: m.name,
      p_from_email: m.email,
      p_from_phone: null,
      p_body: m.body || null,
      p_details: m.role ? { role: m.role } : {},
      p_answers: [],
      p_form_version: null,
    }), `message ${m.kind}`);
  }

  // 7. Fixed moments for everything the portal shows as a time, one minute apart in the order they were made.
  runSql(`
    with r as (select id, row_number() over (order by created_at, id) as n from public.registrations)
    update public.registrations g
       set created_at = ${literal(FIXED_MOMENT)}::timestamptz + (r.n || ' minutes')::interval,
           paid_at = case when g.paid_at is null then null else ${literal(FIXED_MOMENT)}::timestamptz + interval '2 days' + (r.n || ' minutes')::interval end
      from r where r.id = g.id;
    update public.entrants
       set checked_in_at = ${literal(FIXED_MOMENT)}::timestamptz + interval '3 days'
     where checked_in_at is not null;
    with m as (select id, row_number() over (order by created_at, id) as n from public.messages)
    update public.messages x set created_at = ${literal(FIXED_MOMENT)}::timestamptz + interval '1 day' + (m.n || ' hours')::interval
      from m where m.id = x.id;
    update public.email_log set created_at = ${literal(FIXED_MOMENT)}::timestamptz;
    update public.staff set last_seen_at = null, created_at = ${literal(FIXED_MOMENT)}::timestamptz;
    update public.events set created_at = ${literal(FIXED_MOMENT)}::timestamptz;
    -- The results seed publishes at now(): pin it to the event's own evening (it shows on the Results screen).
    update public.events
       set results_published_at = (event_date + time '21:00') at time zone 'America/New_York'
     where results_published_at is not null;
    -- The media seed inserts every row in one statement, so they share one created_at and the Media tab's newest
    -- first would follow their random ids: give them one minute each, in the order of their files.
    with m as (select id, row_number() over (order by file_url, id) as n from public.media)
    update public.media x
       set created_at = ${literal(FIXED_MOMENT)}::timestamptz + (m.n || ' minutes')::interval,
           changed_at = case when x.changed_at is null then null else ${literal(FIXED_MOMENT)}::timestamptz end,
           first_shown_at = case when x.first_shown_at is null then null else ${literal(FIXED_MOMENT)}::timestamptz end
      from m where m.id = x.id;
    -- The payments record (0020): each payment at its sign-up's own time.
    begin;
    ${entriesSql('update public.payment_entries x set happened_at = r.paid_at, created_at = r.paid_at from public.registrations r where r.id = x.registration_id')}
    commit;
    truncate table public.rate_limit_hits;
    truncate table public.audit_log;
  `);

  log.info(`test-seed: ${FIXTURES.events.length} test events, ${n} sign-ups, ${FIXTURES.messages.length} messages, ${FIXTURES.staff.length} staff, plus the past events, results, records and media; passwords written to .env.test`);
  return { staffIds };
}

// Step 20: one open event with 300 sign-ups of one to three people each, made-up names and @example.com addresses,
// through register_signup_v2 as /api/register saves them; every fifth paid in cash, every seventh checked in.
export const BIG_EVENT = {
  slug: 'big', name: 'Big Night Circuit', event_date: '2030-07-04', checkin_time: '17:30', start_time: '18:00',
  venue: 'Oceanfront Park', address: '429 1st St S', city: 'Jacksonville Beach, FL', kind: 'paid',
  fee_adult_cents: 2000, fee_youth_cents: 1000, capacity: null, status: 'open', challenges: ['run', 'pushups', 'squats', 'plank'],
};
const FIRST = ['Avery', 'Blake', 'Casey', 'Devon', 'Emery', 'Finley', 'Harper', 'Jules', 'Kendall', 'Logan', 'Marlow', 'Noel', 'Parker', 'Quinn', 'Reese', 'Sage'];
const LAST = ['Seabright', 'Dunmore', 'Ashcombe', 'Brightwater', 'Coldharbour', 'Fernley', 'Greystone', 'Hollowell', 'Kestrel', 'Larkspur', 'Millbrook', 'Northcott'];

export async function bigEvent({ log = console, count = 300 } = {}) {
  assertLocal();
  const db = await adminClient();
  const { priceSignup } = await import('../lib/fees.js');
  const { newPassCode } = await import('../lib/passcode.js');
  const have = check(await db.from('events').select('id').eq('slug', BIG_EVENT.slug).maybeSingle(), 'event big');
  if (have) { log.info('test-seed: the event big is already there'); return; }
  const event = check(await db.from('events').insert(BIG_EVENT).select('*').single(), 'event big');
  const owner = check(await db.from('staff').select('id').eq('role', 'owner').limit(1).maybeSingle(), 'owner');
  for (let i = 0; i < count; i++) {
    const last = LAST[i % LAST.length];
    const size = 1 + (i % 3);
    const people = Array.from({ length: size }, (_, j) => ({ name: `${FIRST[(i + j * 5) % FIRST.length]} ${last}`, division: j === 2 ? 'youth' : 'adult' }));
    const price = priceSignup(event, people);
    const r = check(await db.rpc('register_signup_v2', {
      p_request_id: crypto.randomUUID(), p_event_slug: BIG_EVENT.slug,
      p_entrants: people.map((p) => ({ full_name: p.name, division: p.division })),
      p_contact_email: `big-${String(i + 1).padStart(3, '0')}@example.com`, p_contact_phone: null, p_news_opt_in: false,
      p_waiver_signed_name: people[0].name, p_guardian_confirmed: people.some((p) => p.division === 'youth'),
      p_photo_permission: i % 11 !== 0, p_privacy_note: null, p_pass_code: newPassCode(),
      p_total_cents: price.total_cents, p_payment_status: price.payment_status, p_answers: [], p_form_version: null, p_waiver: null,
    }), `big sign-up ${i + 1}`);
    if (owner && i % 5 === 0) check(await db.rpc('admin_set_payment', { p_actor: owner.id, p_registration_id: r.registration_id, p_status: 'paid', p_method: 'cash', p_note: null }), 'big payment');
    if (owner && i % 7 === 0) check(await db.rpc('admin_checkin', { p_actor: owner.id, p_registration_id: r.registration_id, p_entrant_ids: null, p_checked_in: true }), 'big check-in');
  }
  log.info(`test-seed: the event big with ${count} sign-ups`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
// `node --test` with no paths would pick this file up by its name (test-*.mjs): it is not a test, so it does nothing.
if (isMain && !process.env.NODE_TEST_CONTEXT) {
  loadEnvFile(ENV_FILE);
  try {
    if (process.argv[2] === '--limits') emptyLimits();
    else if (process.argv[2] === '--big-event') await bigEvent();
    else await seed();
  } catch (err) {
    console.error(`test-seed failed: ${err.message}`);
    process.exit(1);
  }
}
