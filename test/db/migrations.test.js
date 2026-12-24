// All twenty-one migrations apply from scratch, in order, without error: on a new, empty database in the local stack's
// Postgres, each file in its own psql session that stops at the first error. Supabase's own auth schema is copied in
// first (the migrations refer to auth.users), and the result must match the database the CLI built.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dbContainer } from '../../scripts/sql.mjs';
import { skip, run, rows, uid } from './helpers.js';

const DIR = new URL('../../supabase/migrations/', import.meta.url).pathname;
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
const FRESH = `sc_fresh_${uid()}`;

// The public schema's shape: tables with RLS, functions with their arguments, policies.
const SHAPE = `
  select 'table ' || c.relname || ' rls=' || c.relrowsecurity from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  union all
  select 'function ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' from pg_proc p
   where p.pronamespace = 'public'::regnamespace
  union all
  select 'policy ' || tablename || '.' || policyname from pg_policies where schemaname = 'public'
  order by 1`;

/** Copies Supabase's auth schema (structure only) from the stack's database into the fresh one. */
function copyAuthSchema(database) {
  const r = spawnSync('docker', ['exec', dbContainer(), 'sh', '-c',
    `pg_dump -U postgres --schema-only --no-owner --no-privileges --schema=auth postgres | psql -U postgres -X -q -v ON_ERROR_STOP=1 -d ${database}`],
  { encoding: 'utf8' });
  assert.equal(r.status, 0, `copying the auth schema failed: ${(r.stderr || '').split('\n').slice(0, 3).join(' | ')}`);
}

after(() => {
  if (!skip) run(`drop database if exists ${FRESH} with (force);`);
});

test('the migration files are 0001 to 0021, named as they always were', { skip }, () => {
  assert.deepEqual(FILES.map((f) => f.slice(0, 4)), ['0001', '0002', '0003', '0004', '0005', '0006', '0007', '0008', '0009', '0010', '0011', '0012', '0013', '0014', '0015', '0016', '0017', '0018', '0019', '0020', '0021']);
  assert.equal(FILES[11], '0012_drop_old_signup.sql');
  assert.equal(FILES[12], '0013_portal.sql');
  assert.equal(FILES[13], '0014_walk_ups.sql');
  assert.equal(FILES[14], '0015_signups.sql');
  assert.equal(FILES[15], '0016_messages_volunteers.sql');
  assert.equal(FILES[16], '0017_numbers.sql');
  assert.equal(FILES[17], '0018_flyers.sql');
  assert.equal(FILES[18], '0019_episodes.sql');
  assert.equal(FILES[19], '0020_payments_record.sql');
  assert.equal(FILES[20], '0021_bitcoin_invoices.sql');
  // The CLI records each file's number as its version: the stack's history shows all twenty-one, in order.
  assert.deepEqual(rows('select version from supabase_migrations.schema_migrations order by version').map((r) => r[0]),
    FILES.map((f) => f.slice(0, 4)));
});

test('all twenty-one apply from scratch, in order, without error, and build what the CLI built', { skip }, () => {
  run(`create database ${FRESH};`);
  copyAuthSchema(FRESH);
  for (const file of FILES) {
    assert.doesNotThrow(() => run(readFileSync(join(DIR, file), 'utf8'), { database: FRESH }), `${file} did not apply`);
  }
  const fresh = rows(SHAPE, { database: FRESH }).map((r) => r[0]);
  const stack = rows(SHAPE).map((r) => r[0]);
  assert.ok(fresh.length > 100, 'the fresh database has the tables and functions');
  assert.deepEqual(fresh, stack);
  // Every table has RLS on and no policy.
  assert.deepEqual(fresh.filter((s) => s.startsWith('table ') && !s.endsWith('rls=true')), []);
  assert.deepEqual(fresh.filter((s) => s.startsWith('policy ')), []);
});
