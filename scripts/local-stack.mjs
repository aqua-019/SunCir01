#!/usr/bin/env node
// The Supabase CLI's local stack (Docker) for the tests and local work. Changes nothing about the hosted project.
//
//   node scripts/local-stack.mjs          start it (the database, Auth, the REST API and its gateway), apply
//                                         supabase/migrations/0001 to 0009 if the database is new, and write the
//                                         connection values to .env.test
//   node scripts/local-stack.mjs --reset  start it if needed, then drop the database and apply every migration again
//   node scripts/local-stack.mjs --stop   stop it and throw its data away
//
// The CLI is `supabase` on PATH (CI installs the version below), or else that version through npx. The version is
// pinned in package.json under config.supabase_cli, so CI and local work use the same one.
//
// Migration names: the CLI takes the number before the first underscore as the version, and 0001 to 0009 work as
// they are (checked with CLI 3.6.0: `supabase start` and `supabase db reset` apply them in order and record
// versions 0001 to 0009). The files are not renamed.
//
// .env.test gets, under the names the code reads, SUPABASE_URL, SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY,
// and SC_TEST_DB_URL for the database tests. They come from `supabase status -o env --override-name ...` (CLI 3.x;
// older CLIs spelled the export differently). These are the local stack's own well-known development values, but
// they are still never printed: only the names are.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv, updateEnvFile } from './env-file.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const ENV_FILE = join(ROOT, '.env.test');
export const CLI_VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).config.supabase_cli;

// Everything the tests do not use stays off.
const EXCLUDE = ['studio', 'imgproxy', 'edge-runtime', 'logflare', 'vector', 'supavisor', 'realtime', 'storage-api', 'mailpit', 'postgres-meta'];
const NAMES = {
  'api.url': 'SUPABASE_URL',
  'auth.secret_key': 'SUPABASE_SECRET_KEY',
  'auth.publishable_key': 'SUPABASE_PUBLISHABLE_KEY',
  'db.url': 'SC_TEST_DB_URL',
};

function cli() {
  if (process.env.SUPABASE_CLI) return [process.env.SUPABASE_CLI];
  const probe = spawnSync('supabase', ['--version'], { encoding: 'utf8' });
  if (probe.status === 0) {
    const v = probe.stdout.trim();
    if (v !== CLI_VERSION) console.warn(`local-stack: supabase on PATH is ${v}; this project pins ${CLI_VERSION}.`);
    return ['supabase'];
  }
  return ['npx', '--yes', `supabase@${CLI_VERSION}`];
}

function run(args, { capture = false } = {}) {
  const [cmd, ...pre] = cli();
  const r = spawnSync(cmd, [...pre, ...args, '--agent', 'no'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' },
  });
  if (r.status !== 0) {
    console.error(`local-stack: supabase ${args[0]} failed (exit ${r.status}).`);
    process.exit(r.status || 1);
  }
  return r.stdout;
}

export function writeEnv() {
  const out = run(['status', '-o', 'env', '--override-name', Object.entries(NAMES).map(([k, v]) => `${k}=${v}`).join(',')], { capture: true });
  const all = parseEnv(out);
  const values = {};
  for (const name of Object.values(NAMES)) {
    if (!all[name]) {
      console.error(`local-stack: supabase status did not give ${name}.`);
      process.exit(1);
    }
    values[name] = all[name];
  }
  updateEnvFile(ENV_FILE, values);
  console.log(`local-stack: wrote ${Object.keys(values).join(', ')} to .env.test`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2] || '';
  if (arg === '--stop') {
    run(['stop', '--no-backup']);
  } else {
    // start prints the stack's keys when it is already running: kept out of the log.
    run(['start', '-x', EXCLUDE.join(',')], { capture: true });
    console.log('local-stack: the local Supabase stack is running');
    if (arg === '--reset') run(['db', 'reset', '--no-seed']);
    writeEnv();
  }
}
