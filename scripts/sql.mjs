// Runs SQL against the local Supabase database as the postgres superuser, for the test seed and the database tests.
// Local stack only: it refuses any address that is not on this machine.
//
// It uses psql inside the stack's own database container (docker exec), so the client always matches the server's
// Postgres version and nothing needs installing. When that container is not there, it falls back to a psql on PATH
// with SC_TEST_DB_URL.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// supabase_db_<project_id>, as the CLI names it.
export function dbContainer() {
  const m = /^project_id\s*=\s*"([^"]+)"/m.exec(readFileSync(join(ROOT, 'supabase/config.toml'), 'utf8'));
  return `supabase_db_${m ? m[1] : 'suncir01'}`;
}

function localUrl(url) {
  const u = new URL(url);
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(u.hostname)) {
    throw new Error('sql.mjs only runs against the local Supabase stack (SC_TEST_DB_URL must be on this machine).');
  }
  return u;
}

let useDocker = null;
function viaDocker() {
  if (useDocker === null) {
    const r = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', dbContainer()], { encoding: 'utf8' });
    useDocker = r.status === 0 && r.stdout.trim() === 'true';
  }
  return useDocker;
}

// Runs the SQL in one psql session that stops at the first error. Answers stdout (tuples only, | between columns).
// opts: { database: 'postgres', url: SC_TEST_DB_URL }
export function runSql(sql, { database, url = process.env.SC_TEST_DB_URL } = {}) {
  const flags = ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'];
  let r;
  if (viaDocker()) {
    r = spawnSync('docker', ['exec', '-i', dbContainer(), 'psql', '-U', 'postgres', '-d', database || 'postgres', ...flags], {
      input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    });
  } else {
    if (!url) throw new Error('SC_TEST_DB_URL is not set: run `node scripts/local-stack.mjs` first.');
    const u = localUrl(url);
    if (database) u.pathname = `/${database}`;
    r = spawnSync('psql', [u.href, ...flags], { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  }
  if (r.error) throw r.error;
  if (r.status !== 0) {
    const err = new Error(`SQL failed: ${(r.stderr || '').trim().split('\n').slice(0, 6).join(' | ')}`);
    err.stderr = r.stderr;
    throw err;
  }
  return r.stdout;
}

// Rows as arrays of strings.
export function rows(sql, opts) {
  return runSql(sql, opts).split('\n').filter((l) => l !== '').map((l) => l.split('|'));
}

// One value.
export function value(sql, opts) {
  return runSql(sql, opts).trim();
}

/**
 * SQL that changes rows of the payments record (0020), which refuses every change and delete by a trigger: only to pin the
 * seed's times and to take away what a test made, on the local stack. It must run inside begin and commit: the setting
 * that leaves the trigger out lasts for these statements alone.
 */
export const entriesSql = (sql) => `set local session_replication_role = replica; ${sql.trim().replace(/;$/, '')}; set local session_replication_role = origin;`;
/** Takes away the entries of the payments record that match (the local stack only): where, on public.payment_entries as e. */
export const entriesGoneSql = (where) => entriesSql(`with gone as (select e.id from public.payment_entries as e where ${where})
  delete from public.payment_entries as x where x.id in (select id from gone) or x.corrects in (select id from gone)`);

export const literal = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
