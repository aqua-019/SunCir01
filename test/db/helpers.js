// What the database tests share. They run against the local Supabase stack only (node scripts/local-stack.mjs, then
// node scripts/test-seed.mjs), and skip when SC_TEST_DB_URL is not set, so `npm test` passes with no Docker.
//
// `npm run test:db` loads .env.test, which has SC_TEST_DB_URL, SUPABASE_URL, SUPABASE_SECRET_KEY and
// SUPABASE_PUBLISHABLE_KEY for the local stack. Every address must be on this machine: the tests refuse to start
// otherwise, so they can never reach the hosted project.

import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { runSql, entriesGoneSql } from '../../scripts/sql.mjs';

export const DB_URL = process.env.SC_TEST_DB_URL || '';
/** node:test's skip option: a reason when there is no local database, false when there is. */
export const skip = DB_URL ? false : 'SC_TEST_DB_URL is not set (start the local stack: npm run dev:local or node scripts/local-stack.mjs)';

const LOCAL = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
if (DB_URL) {
  for (const name of ['SC_TEST_DB_URL', 'SUPABASE_URL']) {
    const v = process.env[name];
    if (!v) throw new Error(`${name} is not set: run node scripts/local-stack.mjs to write .env.test.`);
    if (!LOCAL.has(new URL(v).hostname)) throw new Error(`${name} is not on this machine: the database tests only run against the local stack.`);
  }
}

/** One psql session as the superuser; answers rows of text values. */
export function rows(query, opts) {
  const out = runSql(`\\pset fieldsep '\\t'\n${query}`, opts).replace(/\n+$/, '');
  return out ? out.split('\n').map((l) => l.split('\t')) : [];
}
export function value(query, opts) {
  const r = rows(query, opts);
  return r.length ? r[0][0] : null;
}
export function run(query, opts) {
  runSql(query, opts);
}
export const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);

export const uid = () => randomUUID().replace(/-/g, '').slice(0, 8);

/** The publishable-key client: what a browser would have, if it ever talked to Supabase. */
export function anonClient() {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new Error('SUPABASE_PUBLISHABLE_KEY is not set: run node scripts/local-stack.mjs to write .env.test.');
  return createClient(process.env.SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** The seeded owner's and staff member's staff ids (scripts/test-seed.mjs makes them). */
export function actors() {
  const r = Object.fromEntries(rows(`select email, id from public.staff where email in ('owner@example.com', 'staff@example.com')`));
  if (!r['owner@example.com'] || !r['staff@example.com']) throw new Error('No seeded team: run node scripts/test-seed.mjs first.');
  return { owner: r['owner@example.com'], staff: r['staff@example.com'] };
}

/**
 * A throwaway event for one test, slug dbt-<8 characters>, removed by cleanup(). fields override the defaults: an open,
 * paid event on a date in 2030.
 */
export function makeEvent(fields = {}) {
  const e = {
    slug: `dbt-${uid()}`, name: 'Database Test', event_date: '2030-10-05', checkin_time: '15:30', start_time: '16:00',
    venue: 'Test Park', city: 'Testville, FL', kind: 'paid', fee_adult_cents: 2000, fee_youth_cents: 1000,
    capacity: 40, status: 'open', ...fields,
  };
  const cols = Object.keys(e);
  const r = rows(`insert into public.events (${cols.join(', ')}) values (${cols.map((c) => lit(e[c])).join(', ')})
                  returning id, updated_at`);
  return { ...e, id: r[0][0], updated_at: r[0][1] };
}

/** A sign-up saved straight into the tables (no rules): adults and youth by name, unpaid unless told otherwise. */
export function makeSignup(event, { people = [['Test Adult', 'adult']], email = `t.${uid()}@example.com`, total = 2000, status = 'unpaid', method = null, ref = null } = {}) {
  const reg = value(`insert into public.registrations (event_id, pass_code, contact_email, waiver_signed_name, waiver_signed_at, total_cents, payment_status, payment_method, payment_ref, paid_at)
    values (${lit(event.id)}, ${lit(`SC-T${uid().slice(0, 3).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}`)}, ${lit(email)}, 'Test Signer', now(), ${total},
            ${lit(status)}, ${lit(method)}, ${lit(ref)}, ${status === 'paid' ? 'now()' : 'null'})
    returning id`);
  const ids = people.map(([name, division]) => value(`insert into public.entrants (registration_id, event_id, full_name, division)
    values (${lit(reg)}, ${lit(event.id)}, ${lit(name)}, ${lit(division)}) returning id`));
  return { id: reg, entrants: ids, email };
}

/** Removes every dbt- event and what hangs off it. */
export function cleanup() {
  if (!DB_URL) return;
  run(`
    begin;
    create temporary table dbt_events on commit drop as select id from public.events where slug like 'dbt-%';
    create temporary table dbt_regs on commit drop as select id from public.registrations where event_id in (select id from dbt_events);
    delete from public.email_log where event_id in (select id from dbt_events) or registration_id in (select id from dbt_regs);
    delete from public.email_log_recipients where registration_id in (select id from dbt_regs);
    ${entriesGoneSql(`e.registration_id in (select id from dbt_regs) or e.event_id in (select id from dbt_events)
      or e.payment_id in (select id from public.payments where registration_id in (select id from dbt_regs) or event_id in (select id from dbt_events))`)}
    delete from public.payments where registration_id in (select id from dbt_regs) or event_id in (select id from dbt_events);
    delete from public.bitcoin_invoices where registration_id in (select id from dbt_regs) or event_id in (select id from dbt_events);
    delete from public.messages where event_id in (select id from dbt_events) or registration_id in (select id from dbt_regs);
    delete from public.media where event_id in (select id from dbt_events);
    delete from public.records where event_id in (select id from dbt_events);
    delete from public.results where event_id in (select id from dbt_events);
    delete from public.registrations where id in (select id from dbt_regs);
    delete from public.events where id in (select id from dbt_events);
    -- waiver wordings the tests made (their words carry dbt-) that no sign-up holds any longer
    delete from public.waiver_texts as w where w.title like 'dbt-%' and not exists (select 1 from public.registrations as r where r.waiver_id = w.id);
    commit;`);
}

/** The short code a database function raised (P0001), or the error itself when it is anything else. */
export async function refusal(promise) {
  try {
    await promise;
  } catch (err) {
    return err && err.code === 'P0001' ? err.message : err;
  }
  return null;
}
