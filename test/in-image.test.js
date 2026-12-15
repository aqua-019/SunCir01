// scripts/in-image.mjs (step 22): the screenshots run inside Playwright's Docker image, pinned to the installed
// @playwright/test, on a laptop as on CI. These check the image it names and the `docker run` it builds; they start no
// container.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { baseImage, imageTag, playwrightVersion, runArgs, PLATFORM } from '../scripts/in-image.mjs';

const ROOT = join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

test('the image follows the installed @playwright/test, which package.json pins exactly', () => {
  const version = playwrightVersion();
  assert.equal(pkg.devDependencies['@playwright/test'], version, 'package.json pins the version npm installed');
  assert.equal(baseImage(version), `mcr.microsoft.com/playwright:v${version}-noble`);
  assert.equal(baseImage('1.63.0'), 'mcr.microsoft.com/playwright:v1.63.0-noble');
});

test('the tag changes with the Playwright version and with the Dockerfile, and with nothing else', () => {
  const a = imageTag('1.63.0', 'FROM x');
  assert.match(a, /^suncir01-playwright:1\.63\.0-[0-9a-f]{12}$/);
  assert.equal(imageTag('1.63.0', 'FROM x'), a);
  assert.equal(imageTag('1.64.0', 'FROM x'), a.replace('1.63.0', '1.64.0'), 'a new version, the same Dockerfile hash');
  assert.notEqual(imageTag('1.63.0', 'FROM y'), a);
  assert.match(imageTag(playwrightVersion()), new RegExp(`^suncir01-playwright:${playwrightVersion().replace(/\./g, '\\.')}-`));
});

test('the Dockerfile adds psql and DejaVu to Playwright\'s image, and nothing else', () => {
  const file = readFileSync(join(ROOT, 'e2e/image/Dockerfile'), 'utf8');
  const lines = file.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  assert.deepEqual(lines.filter((l) => /^(FROM|ARG|RUN)/.test(l)).map((l) => l.split(' ')[0]), ['ARG', 'FROM', 'RUN']);
  assert.match(file, /^FROM \$\{BASE\}$/m);
  assert.match(file, /apt-get install -y --no-install-recommends postgresql-client fonts-dejavu-core \\$/m);
});

test('docker run: the host\'s network, the repository at its own path, the user who started it, and Playwright\'s own CLI', () => {
  const args = runArgs({ tag: 'img:1', args: ['--project=visual', '--shard=1/2'], root: '/work/repo', env: {}, uid: 501, gid: 20 });
  assert.deepEqual(args.slice(0, 8), ['run', '--rm', '--init', '--platform', PLATFORM, '--network', 'host', '--ipc']);
  assert.equal(PLATFORM, 'linux/amd64');
  assert.deepEqual(args.slice(args.indexOf('--user'), args.indexOf('--user') + 2), ['--user', '501:20']);
  assert.ok(args.includes('HOME=/tmp'), 'HOME is somewhere the user may write');
  assert.deepEqual(args.slice(args.indexOf('-v'), args.indexOf('-v') + 2), ['-v', '/work/repo:/work/repo']);
  assert.deepEqual(args.slice(-8), ['-w', '/work/repo', 'img:1', 'node', '/work/repo/node_modules/@playwright/test/cli.js', 'test', '--project=visual', '--shard=1/2']);
});

test('only CI\'s, the tests\' and Playwright\'s variables go in: never a key or a password from the host', () => {
  const env = {
    CI: 'true', GITHUB_ACTIONS: 'true', SC_RUN: 'visual', SC_SKIP_SEED: '1', PW_TEST_HTML_REPORT_OPEN: 'never',
    SUPABASE_SECRET_KEY: 'k', AWS_SECRET_ACCESS_KEY: 'k', PATH: '/bin', HOME: '/home/me', GH_TOKEN: 't',
  };
  const args = runArgs({ tag: 'img:1', args: [], root: '/r', env, uid: 1, gid: 1 });
  const passed = args.flatMap((a, i) => (args[i - 1] === '-e' && !a.includes('=') ? [a] : []));
  assert.deepEqual(passed, ['CI', 'GITHUB_ACTIONS', 'PW_TEST_HTML_REPORT_OPEN', 'SC_RUN', 'SC_SKIP_SEED']);
  // Names only: docker reads each value from this process's environment, so no value is on the command line. The test
  // accounts' passwords are not among them: the tests read .env.test themselves, from the mounted repository.
  assert.ok(!args.some((a) => a === 'k' || a === 't' || a.endsWith('=k')));
});

test('the step summary, outside the repository, is mounted at its own path so the flaky table reaches it', () => {
  const env = { GITHUB_STEP_SUMMARY: '/home/runner/work/_temp/_runner_file_commands/step_summary_1' };
  const args = runArgs({ tag: 'img:1', args: [], root: '/home/runner/work/r/r', env, uid: 1001, gid: 118 });
  assert.ok(args.includes('/home/runner/work/_temp/_runner_file_commands:/home/runner/work/_temp/_runner_file_commands'));
  const inside = runArgs({ tag: 'img:1', args: [], root: '/r', env: { GITHUB_STEP_SUMMARY: '/r/summary.md' }, uid: 1, gid: 1 });
  assert.equal(inside.filter((a) => a.includes(':/')).length, 1, 'a summary inside the repository needs no mount of its own');
});

test('colour only on a terminal, and never against NO_COLOR', () => {
  const on = runArgs({ tag: 't', args: [], root: '/r', env: {}, uid: 1, gid: 1, tty: true });
  assert.ok(on.includes('FORCE_COLOR=1'));
  assert.ok(!runArgs({ tag: 't', args: [], root: '/r', env: {}, uid: 1, gid: 1, tty: false }).includes('FORCE_COLOR=1'));
  assert.ok(!runArgs({ tag: 't', args: [], root: '/r', env: { NO_COLOR: '1' }, uid: 1, gid: 1, tty: true }).includes('FORCE_COLOR=1'));
});
