// Names every test that passed only on its retry (step 22), so that it gets fixed instead of quietly passing. CI retries a
// failed test once (playwright.config.js); a test that fails and then passes is "flaky" to Playwright, and the run
// stays green. This reporter, beside the list and HTML reporters:
//   - adds a table to the job's summary on GitHub (the file GITHUB_STEP_SUMMARY names), one row per flaky test with its
//     project, file and line, and title;
//   - prints a GitHub warning for each (::warning file=…), which shows on the pull request's changed files and checks;
//   - says it on the console too, locally or on CI;
//   - writes flaky.json in the run's results folder (test-results/<SC_RUN>/), so that CI uploads that run's reports,
//     scrubbed, even though the job passed: the failed first attempt's screenshot, diff and (in WebKit) trace are there.
// Nothing is written when no test was flaky.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

export function flakyRows(suite, rootDir) {
  return suite.allTests().filter((t) => t.outcome() === 'flaky').map((t) => ({
    project: t.parent.project()?.name || '',
    file: relative(rootDir, t.location.file).split('\\').join('/'),
    line: t.location.line,
    title: t.titlePath().slice(3).join(' › '),
  }));
}

export function summaryOf(rows, run) {
  if (!rows.length) return '';
  return [
    `### Flaky: ${rows.length === 1 ? 'one test' : `${rows.length} tests`} passed only on a retry (${run})`,
    '',
    'Each failed once and then passed. Fix it at its cause; a retry hides it.',
    '',
    '| Project | File | Test |',
    '|---|---|---|',
    ...rows.map((r) => `| ${cell(r.project)} | \`${cell(`${r.file}:${r.line}`)}\` | ${cell(r.title)} |`),
    '',
  ].join('\n');
}

export default class FlakyReporter {
  onBegin(config, suite) {
    this.rootDir = config.rootDir;
    this.outputDir = config.projects[0]?.outputDir || null;
    this.suite = suite;
  }

  onEnd() {
    // Paths from the repository's root (the config's folder), as GitHub's annotations want them.
    const rows = flakyRows(this.suite, this.rootDir || process.cwd());
    if (!rows.length) return;
    const run = process.env.SC_RUN || 'local';
    for (const r of rows) {
      console.log(`flaky: [${r.project}] ${r.file}:${r.line} › ${r.title}`);
      if (process.env.GITHUB_ACTIONS) console.log(`::warning file=${r.file},line=${r.line},title=Flaky test (${r.project})::${r.title} passed only on its retry.`);
    }
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summaryOf(rows, run)}\n`);
    if (this.outputDir) {
      mkdirSync(this.outputDir, { recursive: true });
      writeFileSync(join(this.outputDir, 'flaky.json'), `${JSON.stringify({ run, flaky: rows }, null, 2)}\n`);
    }
  }

  printsToStdio() {
    return false;
  }
}
