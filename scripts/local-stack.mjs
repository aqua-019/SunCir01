#!/usr/bin/env node
// The Supabase CLI's local stack (Docker) for the tests and local work. Changes nothing about the hosted project.
//
//   node scripts/local-stack.mjs          start it (the database, Auth, the REST API and its gateway), apply
//                                         supabase/migrations/0001 to 0012 if the database is new, and write the
//                                         connection values to .env.test
//   node scripts/local-stack.mjs --reset  start it if needed, then drop the database and apply every migration again
//   node scripts/local-stack.mjs --stop   stop it and throw its data away
//
// The CLI is `supabase` on PATH (CI installs the version below), or else that version through npx. The version is
// pinned in package.json under config.supabase_cli, so CI and local work use the same one.
//
// Migration names: the CLI takes the number before the first underscore as the version, and 0001 to 0012 work as
// they are (checked with CLI 3.6.0: `supabase start` and `supabase db reset` apply them in order and record
// versions 0001 to 0010; `supabase start` again in step 19 for 0001 to 0012). The files are not renamed.
//
// Its ports (step 19): [api] port and [db] port in supabase/config.toml, 54321 and 54322. Before starting, each is
// checked: one that something else holds stops the start with which port it is and, when it can tell, what holds it
// (a Docker container, a program listening on it, or a connection using it as its local end). On December 13, 2026
// a CI run failed this way: "failed to bind host port for 0.0.0.0:54322 ... address already in use", right after the
// CLI had pulled its images. A port in Linux's range for outgoing connections (32768 to 60999 holds both) can be the
// local end of a connection for a moment, so if `supabase start` itself fails, the ports are checked again, what holds
// one is said, and the start is tried once more if nothing is listening there.
//
// .env.test gets, under the names the code reads, SUPABASE_URL, SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY,
// and SC_TEST_DB_URL for the database tests. They come from `supabase status -o env --override-name ...` (CLI 3.x;
// older CLIs spelled the export differently). These are the local stack's own well-known development values, but
// they are still never printed: only the names are.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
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

function run(args, { capture = false, mayFail = false } = {}) {
  const [cmd, ...pre] = cli();
  const r = spawnSync(cmd, [...pre, ...args, '--agent', 'no'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' },
  });
  if (r.status !== 0) {
    console.error(`local-stack: supabase ${args[0]} failed (exit ${r.status}).`);
    if (mayFail) return null;
    process.exit(r.status || 1);
  }
  return r.stdout;
}

// ---------------------------------------------------------------- the stack's ports
const PROJECT_ID = /^project_id\s*=\s*"([^"]+)"/m.exec(readFileSync(join(ROOT, 'supabase/config.toml'), 'utf8'))?.[1] || '';
const PORT_NAMES = { api: 'the REST API and Auth gateway', db: 'the database' };

// [{ port, what }] for [api] port and [db] port in supabase/config.toml.
export function stackPorts(toml = readFileSync(join(ROOT, 'supabase/config.toml'), 'utf8')) {
  const out = [];
  let section = '';
  for (const line of toml.split('\n')) {
    const head = /^\[([^\]]+)\]/.exec(line);
    if (head) { section = head[1]; continue; }
    const p = /^port\s*=\s*(\d+)/.exec(line);
    if (p && PORT_NAMES[section]) out.push({ port: Number(p[1]), what: PORT_NAMES[section] });
  }
  return out;
}

// True when nothing holds the port: it can be bound on every address, as Docker binds it.
export function portFree(port, host = '0.0.0.0') {
  return new Promise((done) => {
    const srv = createServer();
    srv.once('error', () => done(false));
    srv.listen({ port, host, exclusive: true }, () => srv.close(() => done(true)));
  });
}

function shell(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return r.status === 0 ? r.stdout : '';
}

// What holds a port, when it can tell: { kind: 'container', name, ours } (ours: this project's own stack),
// { kind: 'listener' | 'connection', state, program } from ss (Linux) or lsof (macOS), or null.
export function holderOf(port, sh = shell) {
  for (const line of sh('docker', ['ps', '--format', '{{.Names}}\t{{.Ports}}']).split('\n')) {
    const [name, ports] = line.split('\t');
    if (name && ports && ports.includes(':' + port + '->')) return { kind: 'container', name, ours: PROJECT_ID !== '' && name.endsWith('_' + PROJECT_ID) };
  }
  const ss = sh('ss', ['-Htanp', `sport = :${port}`]).split('\n').find((l) => l.trim());
  if (ss) {
    const state = ss.trim().split(/\s+/)[0];
    const u = /users:\(\("([^"]+)",pid=(\d+)/.exec(ss);
    return { kind: state === 'LISTEN' ? 'listener' : 'connection', state, program: u ? `${u[1]} (pid ${u[2]})` : null };
  }
  const lsof = sh('lsof', ['-nP', `-iTCP:${port}`]).split('\n').slice(1).find((l) => l.trim());
  if (lsof) {
    const f = lsof.trim().split(/\s+/);
    const listen = /\(LISTEN\)/.test(lsof);
    return { kind: listen ? 'listener' : 'connection', state: listen ? 'LISTEN' : (/\((\w+)\)$/.exec(lsof.trim())?.[1] || ''), program: `${f[0]} (pid ${f[1]})` };
  }
  return null;
}

// One line: which port, and what holds it when that is known.
export function takenText({ port, what }, holder) {
  const head = `local-stack: port ${port} (${what}) is taken`;
  if (!holder) return `${head}, by something this script cannot name. Free it, or change its port in supabase/config.toml.`;
  if (holder.kind === 'container') return `${head} by the Docker container "${holder.name}". Stop it (docker stop ${holder.name}), or change its port in supabase/config.toml.`;
  if (holder.kind === 'listener') return `${head} by ${holder.program || 'a program'}, listening on it. Stop it, or change its port in supabase/config.toml.`;
  const by = [holder.program, holder.state].filter(Boolean).join(', ');
  return `${head} as the local end of a connection${by ? ` (${by})` : ''}. That is usually free again within a minute.`;
}

// The ports something other than this project's own stack holds: [{ port, what, holder }].
export async function takenPorts({ ports = stackPorts(), free = portFree, holder = holderOf } = {}) {
  const out = [];
  for (const p of ports) {
    if (await free(p.port)) continue;
    const h = holder(p.port);
    if (h?.kind === 'container' && h.ours) continue; // already running: start says so and carries on
    out.push({ ...p, holder: h });
  }
  return out;
}

// Starts the stack. Stops first if a port is held by a container or a listener; if start fails, says what holds a
// port, and tries once more when none is held by something that stays (a container or a listener).
export async function start({ ports, free, holder, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), startOnce } = {}) {
  const check = () => takenPorts({ ports, free, holder });
  const staying = (t) => t.holder && (t.holder.kind === 'container' || t.holder.kind === 'listener');
  let taken = await check();
  for (const t of taken) console.error(takenText(t, t.holder));
  if (taken.some(staying)) return false;
  if (taken.length) await sleep(15000);
  // start prints the stack's keys when it is already running: kept out of the log.
  const once = startOnce || (() => run(['start', '-x', EXCLUDE.join(',')], { capture: true, mayFail: true }) !== null);
  if (once()) return true;
  taken = await check();
  for (const t of taken) console.error(takenText(t, t.holder));
  if (taken.some(staying)) return false;
  console.error('local-stack: trying supabase start once more.');
  await sleep(taken.length ? 15000 : 3000);
  return once();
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
    if (!(await start())) process.exit(1);
    console.log('local-stack: the local Supabase stack is running');
    if (arg === '--reset') run(['db', 'reset', '--no-seed']);
    writeEnv();
  }
}
