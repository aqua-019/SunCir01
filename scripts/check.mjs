#!/usr/bin/env node
// npm run check: runs on this machine what CI runs, in CI's order (step 22), and stops at the first part that fails.
//
//   npm run check                         every part: unit, db, journeys, visual, a11y
//   npm run check -- db                   one part
//   npm run check -- visual --shard=1/2   one part, with arguments for Playwright (journeys, visual and a11y only)
//
// CI's jobs call it too (.github/workflows/ci.yml runs `npm run check -- <part>` in each), so the two cannot drift
// apart; test/check.test.js holds them to the same suites.
//
// What each part needs:
//   - unit: nothing but npm ci.
//   - db, journeys, visual, a11y: the local Supabase stack (Docker). It is started, or found running, once, by
//     scripts/local-stack.mjs, which also writes .env.test. db seeds first; each Playwright run seeds in its global set-up.
//   - journeys: Chromium, and WebKit for the @phone journeys. WebKit runs if it is installed here; if not, this says so
//     and runs Chromium alone (CI always runs both, and fails if WebKit is missing).
//   - visual: Docker, for Playwright's image (scripts/in-image.mjs). The screenshots are compared there, never on the
//     machine itself, so a laptop and the CI runner compare the same pixels.
//
// It prints part names, timings and exit codes only.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLAYWRIGHT = join(ROOT, 'node_modules/@playwright/test/cli.js');

/** The parts, in CI's order. `suites` are what each runs, as test/check.test.js compares them with CI and with the
 *  Playwright projects: 'node:<glob>' for node --test, 'playwright:<project>' for a Playwright project. */
export const PARTS = [
  { name: 'unit', title: 'the unit tests', stack: false, suites: ['node:test/*.test.js'] },
  { name: 'db', title: 'the database tests', stack: true, suites: ['node:test/db/*.test.js'] },
  { name: 'journeys', title: 'the browser journeys (Chromium at 1440, WebKit as an iPhone)', stack: true, suites: ['playwright:chromium', 'playwright:webkit'] },
  { name: 'visual', title: 'the screenshots, in Playwright\'s image', stack: true, suites: ['playwright:visual'] },
  { name: 'a11y', title: 'the accessibility checks', stack: true, suites: ['playwright:a11y'] },
];

export const PART_NAMES = PARTS.map((p) => p.name);

/** Whether Playwright's WebKit is installed on this machine. */
export async function webkitInstalled() {
  try {
    const { webkit } = await import('@playwright/test');
    return existsSync(webkit.executablePath());
  } catch {
    return false;
  }
}

/** The commands one part runs: [{ cmd, args, env }]. `extra` goes to Playwright; `ci` and `hasWebkit` decide WebKit. */
export function commandsFor(name, { extra = [], ci = false, hasWebkit = true } = {}) {
  const node = process.execPath;
  const pw = (run, projects) => ({ cmd: node, args: [PLAYWRIGHT, 'test', ...projects.map((p) => `--project=${p}`), ...extra], env: { SC_RUN: run } });
  switch (name) {
    case 'unit':
      return [{ cmd: node, args: ['--test', 'test/*.test.js', 'test/db/*.test.js'] }];
    case 'db':
      return [
        { cmd: node, args: ['scripts/test-seed.mjs'] },
        { cmd: node, args: ['--env-file-if-exists=.env.test', '--test', '--test-concurrency=1', 'test/db/*.test.js'] },
      ];
    case 'journeys':
      return [pw('journeys', ci || hasWebkit ? ['chromium', 'webkit'] : ['chromium'])];
    case 'visual':
      return [{ cmd: node, args: ['scripts/in-image.mjs', '--project=visual', ...extra], env: { SC_RUN: 'visual' } }];
    case 'a11y':
      return [pw('a11y', ['a11y'])];
    default:
      throw new Error(`check: no part "${name}"`);
  }
}

/** Reads the command line: the part (or every part) and the arguments that go on to Playwright. */
export function parseArgs(argv) {
  const [first, ...rest] = argv;
  if (first === undefined || first.startsWith('-')) {
    if (first !== undefined) return { error: 'check: arguments for Playwright need a part first, e.g. `npm run check -- visual --shard=1/2`.' };
    return { parts: PART_NAMES, extra: [] };
  }
  if (!PART_NAMES.includes(first)) return { error: `check: there is no part "${first}". The parts: ${PART_NAMES.join(', ')}.` };
  if (rest.length && !PARTS.find((p) => p.name === first).suites.some((s) => s.startsWith('playwright:'))) {
    return { error: `check: ${first} takes no arguments.` };
  }
  return { parts: [first], extra: rest };
}

const seconds = (ms) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);

function run({ cmd, args, env }) {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
  return r.status ?? 1;
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(parsed.error);
    return 2;
  }
  const ci = !!process.env.CI;
  const hasWebkit = parsed.parts.includes('journeys') ? await webkitInstalled() : true;
  const started = Date.now();
  let stackUp = false;
  for (const [i, name] of parsed.parts.entries()) {
    const part = PARTS.find((p) => p.name === name);
    const t0 = Date.now();
    console.log(`\ncheck: ${name}: ${part.title}`);
    if (part.stack && !stackUp) {
      if (run({ cmd: process.execPath, args: ['scripts/local-stack.mjs'] }) !== 0) {
        console.error(`check: stopped at ${name}: the local Supabase stack did not start (see above). Parts not run: ${parsed.parts.slice(i).join(', ')}.`);
        return 1;
      }
      stackUp = true;
    }
    if (name === 'journeys' && !hasWebkit) {
      if (ci) {
        console.error('check: stopped at journeys: WebKit is not installed, and CI runs the @phone journeys in it. Install it with `npx playwright install --with-deps webkit`.');
        return 1;
      }
      console.log('check: WebKit is not installed here, so the @phone journeys on an iPhone are skipped and Chromium runs alone. '
        + '`npx playwright install webkit` installs it; CI always runs both.');
    }
    for (const command of commandsFor(name, { extra: parsed.extra, ci, hasWebkit })) {
      const status = run(command);
      if (status !== 0) {
        const after = parsed.parts.slice(i + 1);
        console.error(`\ncheck: stopped at ${name}: ${part.title} failed (exit ${status}) after ${seconds(Date.now() - t0)}.`
          + (after.length ? ` Not run: ${after.join(', ')}.` : ''));
        return status;
      }
    }
    console.log(`check: ${name} passed in ${seconds(Date.now() - t0)}.`);
  }
  if (parsed.parts.length > 1) console.log(`\ncheck: every part passed (${parsed.parts.join(', ')}) in ${seconds(Date.now() - started)}.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
