#!/usr/bin/env node
// npm run check: runs on this machine what CI runs, in CI's order (step 22), and stops at the first part that fails.
//
//   npm run check                         every part: unit, db, journeys, visual, a11y, look
//   npm run check -- db                   one part
//   npm run check -- visual --shard=1/2   one part, with arguments for Playwright (journeys, visual, a11y and look only)
//
// CI's jobs call it too (.github/workflows/ci.yml runs `npm run check -- <part>` in each), so the two cannot drift
// apart; test/check.test.js holds them to the same suites.
//
// A part runs with the environment it was started in. CI's look job sets three switches of e2e/look/asserts.spec.js,
// and so can a laptop, to run the part as CI runs it:
//   SC_LOOK_GREY=1 npm run check -- look       also ASSERT 4's 16 greyscale pictures, to test-results/look-grey/
//   SC_LOOK_RECORD=1, SC_LOOK_COVERAGE=1       also each view's reading and the CSS rules its visit used, as files
//
// What each part needs:
//   - unit: nothing but npm ci.
//   - db, journeys, visual, a11y, look: the local Supabase stack (Docker). It is started, or found running, once, by
//     scripts/local-stack.mjs, which also writes .env.test. db seeds first; each Playwright run seeds in its global set-up.
//   - journeys, visual, a11y, look: Docker, for Playwright's image (scripts/in-image.mjs). Every Playwright run happens there,
//     never on the machine itself: the screenshots since step 22, so a laptop and the CI runner compare the same pixels,
//     and the journeys and axe since step 24, so no machine, CI's runners included, installs a browser or its system
//     libraries. The image has Chromium and WebKit, so the @phone journeys run in WebKit everywhere.
//
// It prints part names, timings and exit codes only.

import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The parts, in CI's order. `suites` are what each runs, as test/check.test.js compares them with CI and with the
 *  Playwright projects: 'node:<glob>' for node --test, 'playwright:<project>' for a Playwright project. */
export const PARTS = [
  { name: 'unit', title: 'the unit tests', stack: false, suites: ['node:test/*.test.js'] },
  { name: 'db', title: 'the database tests', stack: true, suites: ['node:test/db/*.test.js'] },
  { name: 'journeys', title: 'the browser journeys (Chromium at 1440, WebKit as an iPhone), in Playwright\'s image', stack: true, suites: ['playwright:chromium', 'playwright:webkit'] },
  { name: 'visual', title: 'the screenshots, in Playwright\'s image', stack: true, suites: ['playwright:visual'] },
  { name: 'a11y', title: 'the accessibility checks, in Playwright\'s image', stack: true, suites: ['playwright:a11y'] },
  { name: 'look', title: 'the look\'s ASSERT checks, in Playwright\'s image', stack: true, suites: ['playwright:look'] },
];

export const PART_NAMES = PARTS.map((p) => p.name);

/** The commands one part runs: [{ cmd, args, env }]. `extra` goes to Playwright. Every Playwright part runs in
 *  Playwright's image, through scripts/in-image.mjs, with its own report and results (SC_RUN). */
export function commandsFor(name, { extra = [] } = {}) {
  const node = process.execPath;
  const image = (run, projects) => ({ cmd: node, args: ['scripts/in-image.mjs', ...projects.map((p) => `--project=${p}`), ...extra], env: { SC_RUN: run } });
  switch (name) {
    case 'unit':
      return [{ cmd: node, args: ['--test', 'test/*.test.js', 'test/db/*.test.js'] }];
    case 'db':
      return [
        { cmd: node, args: ['scripts/test-seed.mjs'] },
        { cmd: node, args: ['--env-file-if-exists=.env.test', '--test', '--test-concurrency=1', 'test/db/*.test.js'] },
      ];
    case 'journeys':
      return [image('journeys', ['chromium', 'webkit'])];
    case 'visual':
      return [image('visual', ['visual'])];
    case 'a11y':
      return [image('a11y', ['a11y'])];
    case 'look':
      return [image('look', ['look'])];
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
    for (const command of commandsFor(name, { extra: parsed.extra })) {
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
