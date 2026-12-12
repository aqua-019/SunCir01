#!/usr/bin/env node
// Before CI uploads the Playwright reports and traces of a failed run, this takes every secret out of them.
//
// A secret is a value in .env.test whose name holds PASSWORD, KEY or SECRET (the test accounts' passwords, made fresh
// on every seed, and the local stack's keys), a password a journey made while it ran (written to .e2e-secrets by
// secret() in e2e/support/fixtures.js), or anything shaped like the portal's temporary passwords. Traces keep what a test typed and the bodies of the requests it made, so a
// sign-in would otherwise travel in the artifact. Each one is replaced by asterisks of the same length in every file
// under test-results/ and playwright-report/, in the zipped traces, and in the zip the HTML report keeps inside its
// index.html. Then .e2e-secrets is deleted.
//
// It prints counts only, never a value. It exits 1 if it cannot finish, and CI then uploads nothing.
// Needs zip and unzip (both on GitHub's Ubuntu runners).
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { readEnvFile } from './env-file.mjs';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
export const SECRETS_FILE = join(ROOT, '.e2e-secrets');
const DIRS = ['test-results', 'playwright-report'].map((d) => join(ROOT, d));
const EMBEDDED = /data:application\/zip;base64,([A-Za-z0-9+/=]+)/g;
// A temporary password as the portal makes it (lib/admin/passwords.js): four groups of four from the pass-code
// alphabet. Taken out wherever it shows, so one read off the screen goes even if the test failed before listing it.
// A pass code (SC-XXXX-XXXX-XXXX) has three groups after SC and does not match.
export const TEMP_PASSWORD = /(?<![A-Za-z0-9-])[23456789AFHKMRWXY]{4}(?:-[23456789AFHKMRWXY]{4}){3}(?![A-Za-z0-9-])/g;

/** The values to take out, longest first, with the forms a trace may hold them in. */
export function secretValues({ env = {}, extra = [] } = {}) {
  const raw = [
    ...Object.entries(env).filter(([k, v]) => /PASSWORD|KEY|SECRET/.test(k) && v).map(([, v]) => v),
    ...extra,
  ].map((v) => String(v).trim()).filter((v) => v.length >= 8);
  const forms = new Set();
  for (const v of raw) {
    forms.add(v);
    forms.add(encodeURIComponent(v));
    forms.add(encodeURIComponent(v).replace(/%20/g, '+'));
    forms.add(JSON.stringify(v).slice(1, -1));
  }
  return [...forms].sort((a, b) => b.length - a.length).map((v) => Buffer.from(v));
}

/** Replaces every occurrence in buf, and every temporary password, in place, with asterisks. Answers how many. */
export function scrubBuffer(buf, values) {
  let n = 0;
  for (const m of buf.toString('latin1').matchAll(TEMP_PASSWORD)) {
    buf.fill(0x2a, m.index, m.index + m[0].length);
    n++;
  }
  for (const v of values) {
    let at = buf.indexOf(v);
    while (at !== -1) {
      buf.fill(0x2a, at, at + v.length);
      n++;
      at = buf.indexOf(v, at + v.length);
    }
  }
  return n;
}

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.isFile() ? [p] : [];
  });
}

function scrubZip(file, values, count) {
  const dir = mkdtempSync(join(tmpdir(), 'sc-scrub-'));
  try {
    execFileSync('unzip', ['-q', '-o', file, '-d', dir], { stdio: ['ignore', 'ignore', 'pipe'] });
    const changed = walk(dir).reduce((n, f) => n + scrubFile(f, values, count), 0);
    if (changed) {
      rmSync(file);
      execFileSync('zip', ['-q', '-r', '-X', file, '.'], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
    }
    return changed;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function scrubEmbedded(text, values, count) {
  let n = 0;
  const out = text.replace(EMBEDDED, (whole, b64) => {
    const dir = mkdtempSync(join(tmpdir(), 'sc-embed-'));
    try {
      const zip = join(dir, 'report.zip');
      writeFileSync(zip, Buffer.from(b64, 'base64'));
      const changed = scrubZip(zip, values, count);
      if (!changed) return whole;
      n += changed;
      return 'data:application/zip;base64,' + readFileSync(zip).toString('base64');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  return { out, n };
}

function scrubFile(file, values, count) {
  count.files++;
  if (file.endsWith('.zip')) return scrubZip(file, values, count);
  let buf = readFileSync(file);
  let n = 0;
  if (file.endsWith('.html') && buf.includes('data:application/zip;base64,')) {
    const r = scrubEmbedded(buf.toString('utf8'), values, count);
    if (r.n) { buf = Buffer.from(r.out, 'utf8'); n += r.n; }
  }
  n += scrubBuffer(buf, values);
  if (n) writeFileSync(file, buf);
  return n;
}

export function scrub({ dirs = DIRS, values }) {
  const count = { files: 0 };
  let replaced = 0;
  for (const dir of dirs) for (const f of walk(dir)) replaced += scrubFile(f, values, count);
  // Check: no value is left in a plain file.
  for (const dir of dirs) {
    for (const f of walk(dir)) {
      if (f.endsWith('.zip')) continue;
      const buf = readFileSync(f);
      TEMP_PASSWORD.lastIndex = 0;
      if (values.some((v) => buf.includes(v)) || TEMP_PASSWORD.test(buf.toString('latin1'))) {
        throw new Error('a secret is still in a file after scrubbing');
      }
    }
  }
  return { files: count.files, replaced };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  try {
    const envFile = join(ROOT, '.env.test');
    const env = existsSync(envFile) ? readEnvFile(envFile) : {};
    const extra = existsSync(SECRETS_FILE) ? readFileSync(SECRETS_FILE, 'utf8').split('\n').filter(Boolean) : [];
    const values = secretValues({ env, extra });
    const { files, replaced } = scrub({ values });
    rmSync(SECRETS_FILE, { force: true });
    const size = DIRS.filter(existsSync).map((d) => walk(d).reduce((s, f) => s + statSync(f).size, 0)).reduce((a, b) => a + b, 0);
    console.log(`scrub-artifacts: ${files} files checked, ${replaced} secret values replaced, ${Math.round(size / 1024)} KB left to upload`);
  } catch (e) {
    console.error(`scrub-artifacts: could not finish (${e.code || e.name}); nothing should be uploaded`);
    process.exit(1);
  }
}
