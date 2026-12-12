// Locked down: with the publishable key (what a browser would hold) every table answers nothing and every function is
// refused, and the anon and authenticated roles hold no privilege on any table, sequence or function.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, rows, anonClient } from './helpers.js';

const ROLES = ['anon', 'authenticated'];

function tables() {
  return rows(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') order by 1`).map((r) => r[0]);
}

test('the catalog: no privilege for anon or authenticated on any table, view, sequence or function', { skip }, () => {
  for (const role of ROLES) {
    const rels = rows(`
      select c.relname || ' (' || c.relkind::text || ')' from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
         and has_table_privilege('${role}', c.oid, 'select, insert, update, delete, truncate, references, trigger')
      union all
      select c.relname || ' (sequence)' from pg_class c
       where c.relnamespace = 'public'::regnamespace
         and case when c.relkind = 'S' then has_sequence_privilege('${role}', c.oid, 'usage, select, update') else false end
      union all
      select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' from pg_proc p
       where p.pronamespace = 'public'::regnamespace and has_function_privilege('${role}', p.oid, 'execute')`);
    assert.deepEqual(rels.map((r) => r[0]), [], `${role} holds a privilege`);
    // Nor any column-level grant.
    assert.equal(rows(`select 1 from information_schema.column_privileges where table_schema = 'public' and grantee = '${role}'`).length, 0);
  }
  // Something was checked: the public tables, sequences and functions exist.
  assert.ok(Number(rows(`select count(*) from pg_proc where pronamespace = 'public'::regnamespace`)[0][0]) > 90);
  assert.ok(rows(`select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind = 'S'`).length > 0);
});

test('every table has row level security on and no policy', { skip }, () => {
  assert.deepEqual(rows(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity`), []);
  assert.deepEqual(rows(`select tablename, policyname from pg_policies where schemaname = 'public'`), []);
});

test('with the publishable key every table answers nothing: no read, no write', { skip }, async () => {
  const anon = anonClient();
  const names = tables();
  assert.ok(names.length >= 15, 'the tables are listed');
  for (const t of names) {
    const read = await anon.from(t).select('*').limit(1);
    assert.ok(!read.data || read.data.length === 0, `${t} gave rows`);
    assert.equal(read.error?.code, '42501', `${t}: read was not refused`);
    const write = await anon.from(t).insert({});
    assert.equal(write.error?.code, '42501', `${t}: insert was not refused`);
    const del = await anon.from(t).delete().not('id', 'is', null);
    assert.equal(del.error?.code, '42501', `${t}: delete was not refused`);
  }
});

test('with the publishable key every function is refused', { skip }, async () => {
  const anon = anonClient();
  // Each function with its input arguments' names, called with nulls so the REST API finds it and asks Postgres.
  // Trigger functions cannot be called this way; the catalog test covers them.
  const fns = rows(`
    select p.proname,
           case when p.pronargs = 0 then ''
                when p.proargnames is null then '?'
                when p.proargmodes is null then array_to_string(p.proargnames, ',')
                else coalesce((select string_agg(n, ',' order by i) from unnest(p.proargnames, p.proargmodes::text[])
                                 with ordinality as a(n, m, i) where m in ('i', 'b', 'v')), '') end
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prorettype <> 'trigger'::regtype
     order by 1, 2`);
  assert.ok(fns.length > 90, 'the functions are listed');
  const unnamed = [];
  for (const [name, args] of fns) {
    const params = Object.fromEntries(args ? args.split(',').map((a) => [a, null]) : []);
    if (args === '?' || args.split(',').some((a) => a === '') && args !== '') { unnamed.push(name); continue; }
    const r = await anon.rpc(name, params);
    assert.equal(r.error?.code, '42501', `${name}: not refused (${r.status} ${r.error?.code || 'no error'})`);
    assert.equal(r.data, null, `${name} answered data`);
  }
  assert.deepEqual(unnamed, [], 'every function names its arguments');
});
