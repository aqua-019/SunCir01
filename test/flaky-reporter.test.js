// e2e/support/flaky-reporter.js (step 22): a test that passes only on its retry is named, with its file and project, on
// the job's summary page and as a warning on the pull request, and the run stays green.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import FlakyReporter, { flakyRows, summaryOf } from '../e2e/support/flaky-reporter.js';

const fake = (outcome, project, file, line, title) => ({
  outcome: () => outcome,
  parent: { project: () => ({ name: project }) },
  location: { file, line },
  titlePath: () => ['', project, file.split('/e2e/')[1], title],
});
const suite = (tests) => ({ allTests: () => tests });

const TESTS = [
  fake('expected', 'chromium', '/repo/e2e/journeys/public-home.spec.js', 10, 'the home page'),
  fake('flaky', 'visual', '/repo/e2e/visual/screens.spec.js', 47, 'editor-publish at 390'),
  fake('unexpected', 'a11y', '/repo/e2e/a11y/axe.spec.js', 20, 'home at 390'),
  fake('flaky', 'webkit', '/repo/e2e/journeys/portal-layout.spec.js', 190, 'the portal | on a phone @phone'),
];

test('only the tests that failed and then passed are listed, with project, file, line and title', () => {
  assert.deepEqual(flakyRows(suite(TESTS), '/repo'), [
    { project: 'visual', file: 'e2e/visual/screens.spec.js', line: 47, title: 'editor-publish at 390' },
    { project: 'webkit', file: 'e2e/journeys/portal-layout.spec.js', line: 190, title: 'the portal | on a phone @phone' },
  ]);
  assert.deepEqual(flakyRows(suite(TESTS.filter((t) => t.outcome() !== 'flaky')), '/repo'), []);
});

test('the summary is a table, its cells safe for Markdown; nothing at all when no test was flaky', () => {
  const text = summaryOf(flakyRows(suite(TESTS), '/repo'), 'journeys');
  assert.match(text, /^### Flaky: 2 tests passed only on a retry \(journeys\)$/m);
  assert.match(text, /^\| visual \| `e2e\/visual\/screens\.spec\.js:47` \| editor-publish at 390 \|$/m);
  assert.match(text, /^\| webkit \| `e2e\/journeys\/portal-layout\.spec\.js:190` \| the portal \\\| on a phone @phone \|$/m);
  assert.match(summaryOf(flakyRows(suite(TESTS.slice(1, 2)), '/repo'), 'visual'), /Flaky: one test passed/);
  assert.equal(summaryOf([], 'visual'), '');
});

test('at the end of a run: a line each, a warning each on GitHub, and the table in the step summary', () => {
  const dir = mkdtempSync(join(tmpdir(), 'flaky-'));
  const file = join(dir, 'summary.md');
  const keep = { ...process.env };
  const lines = [];
  const log = console.log;
  try {
    Object.assign(process.env, { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: file, SC_RUN: 'visual' });
    console.log = (s) => lines.push(s);
    const r = new FlakyReporter();
    r.onBegin({ rootDir: '/repo', projects: [{ outputDir: join(dir, 'results', 'visual') }] }, suite(TESTS));
    r.onEnd();
    assert.equal(r.printsToStdio(), false);
  } finally {
    console.log = log;
    for (const k of ['GITHUB_ACTIONS', 'GITHUB_STEP_SUMMARY', 'SC_RUN']) if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k];
  }
  assert.deepEqual(lines, [
    'flaky: [visual] e2e/visual/screens.spec.js:47 › editor-publish at 390',
    '::warning file=e2e/visual/screens.spec.js,line=47,title=Flaky test (visual)::editor-publish at 390 passed only on its retry.',
    'flaky: [webkit] e2e/journeys/portal-layout.spec.js:190 › the portal | on a phone @phone',
    '::warning file=e2e/journeys/portal-layout.spec.js,line=190,title=Flaky test (webkit)::the portal | on a phone @phone passed only on its retry.',
  ]);
  assert.match(readFileSync(file, 'utf8'), /^### Flaky: 2 tests passed only on a retry \(visual\)/);
  // flaky.json in the run's results folder: CI uploads the run's reports (scrubbed) when it is there.
  const marker = JSON.parse(readFileSync(join(dir, 'results', 'visual', 'flaky.json'), 'utf8'));
  assert.equal(marker.run, 'visual');
  assert.deepEqual(marker.flaky.map((r) => `${r.project} ${r.file}:${r.line}`), ['visual e2e/visual/screens.spec.js:47', 'webkit e2e/journeys/portal-layout.spec.js:190']);
});

test('a run with no flaky test writes nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'flaky-'));
  const file = join(dir, 'summary.md');
  const keep = process.env.GITHUB_STEP_SUMMARY;
  process.env.GITHUB_STEP_SUMMARY = file;
  try {
    const r = new FlakyReporter();
    r.onBegin({ rootDir: '/repo', projects: [{ outputDir: join(dir, 'results') }] }, suite(TESTS.filter((t) => t.outcome() !== 'flaky')));
    r.onEnd();
  } finally {
    if (keep === undefined) delete process.env.GITHUB_STEP_SUMMARY; else process.env.GITHUB_STEP_SUMMARY = keep;
  }
  assert.equal(existsSync(file), false);
  assert.equal(existsSync(join(dir, 'results', 'flaky.json')), false);
});

test('Playwright runs it beside its own reporters, on CI and off', async () => {
  const src = readFileSync(join(import.meta.dirname, '../playwright.config.js'), 'utf8');
  assert.equal((src.match(/\['\.\/e2e\/support\/flaky-reporter\.js'\]/g) || []).length, 2);
  assert.match(src, /retries: CI \? 1 : 0/, 'retries stay at 1 on CI');
  assert.match(src, /name: 'webkit'.*trace: CI \? 'retain-on-first-failure' : 'off'/, 'WebKit keeps a failed first attempt\'s trace on CI');
});
