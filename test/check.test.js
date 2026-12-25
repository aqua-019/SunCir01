// npm run check and CI name the same suites (step 22). CI's jobs each run one part of `npm run check`; this holds the
// workflow, the parts, the npm scripts and Playwright's projects to one another, so a suite added to one and not the
// others fails here, not on a laptop that ran less than CI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PARTS, PART_NAMES, commandsFor, parseArgs } from '../scripts/check.mjs';
import config from '../playwright.config.js';

const ROOT = join(import.meta.dirname, '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const SCRIPTS = JSON.parse(read('package.json')).scripts;

/** The `run:` commands of each job in a workflow, in order: { job: [command, ...] }. A small reader for the shape our
 *  workflows have (two-space indents, `run: x` or `run: |` blocks), so no YAML library is needed. */
export function runsByJob(yml) {
  const jobs = {};
  let job = null;
  let block = null;
  let inJobs = false;
  for (const line of yml.split('\n')) {
    if (/^jobs:\s*$/.test(line)) { inJobs = true; continue; }
    if (!inJobs) continue;
    const j = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (j) { job = j[1]; jobs[job] = []; block = null; continue; }
    if (!job) continue;
    if (block) {
      const indent = line.match(/^ */)[0].length;
      if (line.trim() && indent > block.indent) { jobs[job].push(...line.trim().split(/\s*&&\s*/)); continue; }
      if (!line.trim()) continue;
      block = null;
    }
    const r = /^( *)(?:- )?run:\s*(.*)$/.exec(line);
    if (r) {
      if (r[2] === '|' || r[2] === '>-' || r[2] === '>') block = { indent: r[1].length + (line.includes('- run:') ? 2 : 0) };
      else jobs[job].push(...r[2].trim().split(/\s*&&\s*/));
    }
  }
  return jobs;
}

/** One job's lines in a workflow, up to the next job. */
function jobBody(yml, job) {
  const start = yml.indexOf(`\n  ${job}:\n`);
  assert.notEqual(start, -1, `no job ${job}`);
  const next = yml.slice(start + 1).search(/\n {2}[A-Za-z0-9_-]+:\n/);
  return next === -1 ? yml.slice(start) : yml.slice(start, start + 1 + next);
}

const CI = read('.github/workflows/ci.yml');
const UPDATE = read('.github/workflows/update-screenshots.yml');
const CHECK = /^npm run check -- (\S+)(.*)$/;

test('the parts are in CI\'s order: unit, db, journeys, visual, a11y, look', () => {
  assert.deepEqual(PART_NAMES, ['unit', 'db', 'journeys', 'visual', 'a11y', 'look']);
});

test('CI runs every part of npm run check, each once, in the parts\' order, and nothing else that tests', () => {
  const jobs = runsByJob(CI);
  assert.deepEqual(Object.keys(jobs), ['unit', 'db', 'journeys', 'visual', 'a11y', 'look']);
  const ran = [];
  for (const [job, runs] of Object.entries(jobs)) {
    for (const cmd of runs) {
      const m = CHECK.exec(cmd);
      if (m) { ran.push({ job, part: m[1], args: m[2].trim() }); continue; }
      // Anything else a job runs sets up or cleans up; it runs no suite of its own.
      assert.doesNotMatch(cmd, /playwright test|node --test|npm (run )?test|test-seed|in-image\.mjs(?! --(prepare|tag))/, `${job} runs a suite outside npm run check: ${cmd}`);
    }
  }
  assert.deepEqual(ran.map((r) => r.part), PART_NAMES, 'the parts CI runs, in order');
  assert.deepEqual(ran.map((r) => r.job), ['unit', 'db', 'journeys', 'visual', 'a11y', 'look']);
  // The screenshots are split in three (in two before step 52), from step 28 the accessibility checks in three (every view in each of the four
  // colour sets) and from step 49 the journeys in two, by matrix; the others are not split.
  const SHARDS = { journeys: 2, visual: 3, a11y: 6, look: 10 }; // axe in four from step 32 and in six from step 36; the ASSERT checks in ten
  for (const r of ran) assert.equal(r.args, SHARDS[r.part] ? `--shard=\${{ matrix.shard }}/${SHARDS[r.part]}` : '', `${r.part}'s arguments`);
  for (const [job, n] of Object.entries(SHARDS)) {
    const body = jobBody(CI, job);
    const list = Array.from({ length: n }, (_, i) => i + 1).join(', ');
    assert.ok(body.includes(`matrix:\n        shard: [${list}]`), `${job} runs as ${n} shards`);
    assert.ok(body.includes(`of ${n})`), `${job}'s name says ${n}`);
    assert.match(body, /fail-fast: false/, `${job}'s shards all finish`);
  }
  // The journeys' shards are whole files, and an iPhone's journey takes longer than a computer's: weighed, and handed on.
  assert.match(jobBody(CI, 'journeys'), /env:\n {10}PWTEST_SHARD_WEIGHTS: '63:37'\n {8}run: npm run check -- journeys /);
  assert.match(read('scripts/in-image.mjs'), /const PASSED = [^\n]*PWTEST_SHARD_WEIGHTS/);
  // On a miss every screenshot shard builds the image; only the first writes and saves it, so none finds the key taken.
  const visual = jobBody(CI, 'visual');
  for (const step of ['docker save', 'actions/cache/save@']) {
    const at = visual.indexOf(step);
    assert.ok(at > 0, `the visual job has ${step}`);
    const before = visual.slice(0, at);
    const cond = before.slice(before.lastIndexOf('if:')).split('\n')[0];
    assert.match(cond, /cache-hit != 'true' && matrix\.shard == 1$/, `${step} runs on a miss, in the first shard only`);
  }
});

test('no job installs a browser or system libraries: each that runs browsers restores Playwright\'s image (step 24)', () => {
  assert.doesNotMatch(CI, /playwright install|install-deps|--with-deps|apt-get|apt install|ms-playwright/, 'nothing is installed on a runner');
  assert.doesNotMatch(jobBody(CI, 'db'), /image/i, 'the database tests run no browser, so they need no image');
  for (const job of ['journeys', 'visual', 'a11y', 'look']) {
    const body = jobBody(CI, job);
    assert.match(body, /echo "image=\$\(node scripts\/in-image\.mjs --tag\)" >> "\$GITHUB_OUTPUT"/, `${job} names the image's tag`);
    assert.match(body, /uses: actions\/cache\/restore@v4\n {8}with:\n {10}path: ~\/image\.tar\n {10}key: image-\$\{\{ steps\.pins\.outputs\.image \}\}/, `${job} restores the image`);
    assert.match(body, /if: steps\.image\.outputs\.cache-hit == 'true'\n {8}run: docker load -i ~\/image\.tar/, `${job} loads it on a hit`);
    assert.match(body, /if: steps\.image\.outputs\.cache-hit != 'true'\n {8}run: node scripts\/in-image\.mjs --prepare/, `${job} builds it on a miss`);
    // Only the screenshots' first shard saves it (see above); the others would find the key taken.
    assert.equal(/actions\/cache\/save@|docker save/.test(body), job === 'visual', `${job} ${job === 'visual' ? 'saves' : 'does not save'} the image`);
  }
});

test('every Playwright project is run by one part, and each part\'s projects exist', () => {
  const projects = config.projects.map((p) => p.name);
  const suites = PARTS.flatMap((p) => p.suites);
  const named = suites.filter((s) => s.startsWith('playwright:')).map((s) => s.slice('playwright:'.length));
  assert.deepEqual([...named].sort(), [...projects].sort());
  assert.equal(new Set(named).size, named.length, 'no project in two parts');
});

test('each part runs what its npm script runs, so npm test, npm run test:… and npm run check agree', () => {
  const words = (s) => s.split(' ').map((w) => w.replace(/^"|"$/g, ''));
  const tail = (cmd) => cmd.args.map((a) => a.replace(/^.*node_modules\/@playwright\/test\/cli\.js$/, 'playwright'));
  // unit: the same files as npm test.
  assert.deepEqual(tail(commandsFor('unit')[0]), words(SCRIPTS.test).slice(1));
  // db: seeds, then the same command as npm run test:db.
  const db = commandsFor('db');
  assert.deepEqual(db[0].args, ['scripts/test-seed.mjs']);
  assert.deepEqual(tail(db[1]), words(SCRIPTS['test:db']).slice(1));
  // journeys, visual, a11y and look: npm run test:e2e, test:visual, test:a11y and test:look, each in Playwright's image
  // (journeys and a11y since step 24), and the journeys always in Chromium and WebKit, which the image has.
  for (const [part, script] of [['journeys', 'test:e2e'], ['visual', 'test:visual'], ['a11y', 'test:a11y'], ['look', 'test:look']]) {
    assert.deepEqual(commandsFor(part)[0].args, words(SCRIPTS[script]).slice(1), `${part} runs npm run ${script}`);
    assert.match(SCRIPTS[script], /^node scripts\/in-image\.mjs /, `npm run ${script} runs in the image`);
  }
  assert.deepEqual(commandsFor('journeys')[0].args.slice(1), ['--project=chromium', '--project=webkit']);
  // No npm script runs Playwright on the machine itself.
  for (const [name, script] of Object.entries(SCRIPTS)) assert.doesNotMatch(script, /^playwright /, `npm run ${name}`);
  // Each Playwright run keeps its own report and results (SC_RUN), as before.
  assert.deepEqual(['journeys', 'visual', 'a11y', 'look'].map((p) => commandsFor(p)[0].env.SC_RUN), ['journeys', 'visual', 'a11y', 'look']);
  // Arguments after the part go to Playwright.
  assert.deepEqual(commandsFor('visual', { extra: ['--shard=2/2'] })[0].args.slice(-2), ['--project=visual', '--shard=2/2']);
  assert.deepEqual(commandsFor('a11y', { extra: ['--shard=1/2'] })[0].args.slice(-1), ['--shard=1/2']);
  assert.deepEqual(commandsFor('look', { extra: ['--shard=3/10'] })[0].args, ['scripts/in-image.mjs', '--project=look', '--shard=3/10']);
  assert.equal(SCRIPTS.check, 'node scripts/check.mjs');
});

test('the command line: every part, one part, arguments for Playwright, and what is refused', () => {
  assert.deepEqual(parseArgs([]), { parts: PART_NAMES, extra: [] });
  assert.deepEqual(parseArgs(['db']), { parts: ['db'], extra: [] });
  assert.deepEqual(parseArgs(['visual', '--shard=1/2']), { parts: ['visual'], extra: ['--shard=1/2'] });
  assert.deepEqual(parseArgs(['look', '--shard=1/10', '--grep', 'home']), { parts: ['look'], extra: ['--shard=1/10', '--grep', 'home'] });
  assert.match(parseArgs(['lint']).error, /no part "lint".*unit, db, journeys, visual, a11y, look\./);
  assert.match(parseArgs(['--shard=1/2']).error, /need a part first/);
  assert.match(parseArgs(['unit', '--shard=1/2']).error, /unit takes no arguments/);
  assert.match(parseArgs(['db', '-x']).error, /db takes no arguments/);
});

test('the screenshots are made the way they are compared: npm run test:visual:update, in the image', () => {
  assert.equal(SCRIPTS['test:visual:update'], `${SCRIPTS['test:visual']} --update-snapshots=changed`);
  const runs = runsByJob(UPDATE).update;
  assert.ok(runs.includes('npm run test:visual:update'), 'the workflow makes them with npm run test:visual:update');
  assert.ok(!runs.some((c) => /playwright test/.test(c)), 'and not with Playwright on the runner');
});

test('one CI run per commit: the bot\'s commit says [skip ci] and starts CI once itself; runs on one branch share a group', () => {
  assert.match(UPDATE, /git commit -m "[^"]*\[skip ci\]"/);
  assert.match(UPDATE, /actions\/workflows\/ci\.yml\/dispatches" -f ref="\$BRANCH"/);
  assert.match(CI, /\n {2}workflow_dispatch:\n/);
  // A pull request's run (head_ref) and the run the workflow starts on the branch (ref_name) are in one group.
  assert.match(CI, /group: ci-\$\{\{ github\.head_ref \|\| github\.ref_name \}\}/);
  assert.match(CI, /cancel-in-progress: \$\{\{ github\.ref != 'refs\/heads\/main' \}\}/);
  // Pull requests and main only: a push to another branch is not run twice (push and pull_request).
  assert.match(CI, /push:\n {4}branches: \[main\]/);
});

test('every job that runs browsers uploads its reports on failure or after a flaky test, scrubbed first, named by job and shard', () => {
  const names = [...CI.matchAll(/name: ([^\n]+-run\$\{\{ github\.run_id \}\}-attempt\$\{\{ github\.run_attempt \}\})/g)].map((m) => m[1]);
  // The ASSERT checks' job has a second artifact, the greyscale pictures, which goes up on every run (the test below).
  assert.deepEqual(names.map((n) => n.split('-run')[0]), ['journeys-shard${{ matrix.shard }}of2', 'visual-shard${{ matrix.shard }}of3', 'a11y-shard${{ matrix.shard }}of6',
    'look-grey-shard${{ matrix.shard }}of10', 'look-shard${{ matrix.shard }}of10']);
  assert.equal((CI.match(/uses: actions\/upload-artifact@v4/g) || []).length, 5, 'four reports and the pictures: nothing else goes up');
  const scrubs = CI.match(/if: failure\(\) \|\| hashFiles\('test-results\/\*\/flaky\.json'\) != ''\n {8}run: node scripts\/scrub-artifacts\.mjs/g) || [];
  assert.equal(scrubs.length, 4, 'each scrubs on failure, or when flaky.json says a test passed only on its retry');
  const uploads = CI.match(/if: \(failure\(\) \|\| hashFiles\('test-results\/\*\/flaky\.json'\) != ''\) && steps\.scrub\.outcome == 'success'\n {8}uses: actions\/upload-artifact@v4/g) || [];
  assert.equal(uploads.length, 4, 'and uploads only what was scrubbed');
});

test('the ASSERT checks\' job sets the three switches the checks read, and its greyscale pictures go up on every run, passed or failed', () => {
  const body = jobBody(CI, 'look');
  const spec = read('e2e/look/asserts.spec.js');
  // The switches are set on the step that runs the part, and each is one the checks read. A laptop has the same with
  // them set before `npm run check -- look`, which hands its environment on (scripts/check.mjs says so).
  assert.match(body, /\n {8}env:\n {10}SC_LOOK_RECORD: '1'\n {10}SC_LOOK_COVERAGE: '1'\n {10}SC_LOOK_GREY: '1'\n {8}run: npm run check -- look --shard=\$\{\{ matrix\.shard \}\}\/10\n/);
  const switches = [...new Set(CI.match(/SC_LOOK_[A-Z_]+/g))].sort();
  assert.deepEqual(switches, ['SC_LOOK_COVERAGE', 'SC_LOOK_GREY', 'SC_LOOK_RECORD']);
  for (const name of switches) {
    assert.ok(spec.includes(`process.env.${name} === '1'`), `the checks read ${name}`);
    assert.ok(read('scripts/check.mjs').includes(name), `scripts/check.mjs names ${name}`);
    assert.ok(body.includes(`${name}: '1'`), `${name} is set in the look job, and nowhere else`);
  }
  for (const job of ['unit', 'db', 'journeys', 'visual', 'a11y']) assert.doesNotMatch(jobBody(CI, job), /SC_LOOK_/, job);
  // They reach the tests: scripts/in-image.mjs hands every SC_ variable to the container.
  assert.match(read('scripts/in-image.mjs'), /const PASSED = \/\^\(CI\|[^\n]*\|SC_\[A-Z0-9_\]\+\|/);
  // The pictures: written to one folder, which goes up whole and alone, whatever the tests did, from the shard that
  // took them (the others find no such folder and upload nothing).
  assert.match(spec, /write\('look-grey', `\$\{what\}-\$\{set\}-\$\{width\}\.jpg`, picture\);/);
  assert.match(spec, /mkdirSync\(`test-results\/\$\{folder\}`, \{ recursive: true \}\);/);
  const upload = /\n {6}- name: Upload the greyscale pictures\n {8}if: \$\{\{ !cancelled\(\) \}\}\n {8}uses: actions\/upload-artifact@v4\n {8}with:\n {10}name: look-grey-shard\$\{\{ matrix\.shard \}\}of10-run\$\{\{ github\.run_id \}\}-attempt\$\{\{ github\.run_attempt \}\}\n {10}path: test-results\/look-grey\/\n {10}retention-days: 14\n {10}if-no-files-found: ignore\n/;
  assert.match(body, upload);
  assert.ok(body.search(upload) > body.indexOf('run: npm run check -- look'), 'after the checks have run');
});

test('the reader finds the run lines of a workflow', () => {
  const yml = 'on: push\njobs:\n  a:\n    steps:\n      - run: npm ci\n      - name: x\n        run: |\n          rm -f y\n          npm run check -- db\n  b:\n    steps:\n      - run: one && two\n';
  assert.deepEqual(runsByJob(yml), { a: ['npm ci', 'rm -f y', 'npm run check -- db'], b: ['one', 'two'] });
});
