#!/usr/bin/env node
// npm run dev:local: the whole site on this machine, with no Vercel login and no hosted database.
//
//   1. node scripts/local-stack.mjs   the Supabase CLI's local stack (Docker), migrations 0001 to 0012, .env.test
//   2. node scripts/test-seed.mjs     the test data (events in 2030, the past results and photos, two accounts)
//   3. node scripts/dev-server.mjs    https://localhost:3443 with SC_FAKES=1: Resend, PayPal and Vercel Blob are fakes
//
// The two accounts' passwords are fresh on every run and are only in .env.test (SC_OWNER_EMAIL, SC_OWNER_PASSWORD,
// SC_STAFF_EMAIL, SC_STAFF_PASSWORD). The certificate is self-signed and thrown away when the server stops: the
// browser warns once.

import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const node = (script, env = {}) => [process.execPath, [join(ROOT, 'scripts', script)], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } }];

for (const step of ['local-stack.mjs', 'test-seed.mjs']) {
  const r = spawnSync(...node(step));
  if (r.status !== 0) process.exit(r.status || 1);
}

const server = spawn(...node('dev-server.mjs', { SC_FAKES: '1' }));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.kill(sig));
server.on('exit', (code) => process.exit(code ?? 0));
