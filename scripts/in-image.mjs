#!/usr/bin/env node
// Runs Playwright inside Playwright's own Docker image, locally and on CI alike. Since step 22 the screenshots run here
// (`npm run test:visual` and `npm run test:visual:update`), so a screenshot comes out the same on a laptop as on the CI
// runner. Since step 24 the journeys and axe do too (`npm run test:e2e`, `npm run test:a11y`), and since step 36 the
// look's ASSERT checks (`npm run test:look`): the image already has Chromium, WebKit and their system libraries, so no
// CI job installs them (one did, from a slow Ubuntu mirror, for up to 17 minutes), and WebKit's @phone journeys run on
// any machine that has Docker.
//
//   node scripts/in-image.mjs [playwright test arguments]   e.g. --project=visual --shard=1/2
//   node scripts/in-image.mjs --prepare                     pull and build the image only (CI does this once, then caches it)
//   node scripts/in-image.mjs --tag                         print the image's tag
//
// The image: mcr.microsoft.com/playwright:v<version>-noble, where <version> is the installed @playwright/test's own
// (node_modules/@playwright/test/package.json), so a Playwright upgrade moves the image with it, and psql added
// (e2e/image/Dockerfile, which says why). Always linux/amd64, the CI runner's platform: on an Apple Silicon Mac, Docker
// runs it emulated, slower but drawing the same pixels.
//
// How it meets the rest:
//   - The container shares the host's network (--network host). The tests, the dev server Playwright starts inside it
//     (https://localhost:3443) and the local Supabase stack (Docker on the host, ports 54321 and 54322) meet on
//     localhost, as they do without the image. Docker Desktop (macOS, Windows) needs host networking turned on.
//   - The repository is mounted at its own path, so .env.test, node_modules, the baselines and the reports are the same
//     files inside and out, and the paths in a report are the ones on the host.
//   - From step 43 it builds first (scripts/build.mjs, on the host: esbuild's program is the host's own) and the dev
//     server serves dist/ (SC_BUILT=1), so what is tested is what Vercel serves. SC_BUILT=0 tests public/ as written.
//   - It runs as the user who started it (--user), so what it writes belongs to them, not root.
//   - Only CI's variables, the tests' own (SC_...), Playwright's (PW_...) and the step summary go in; nothing else from
//     the host's environment.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DOCKERFILE = join(ROOT, 'e2e/image/Dockerfile');
export const PLATFORM = 'linux/amd64';

/** The version of @playwright/test that npm installed: the image's tag follows it. */
export function playwrightVersion(root = ROOT) {
  const file = join(root, 'node_modules/@playwright/test/package.json');
  if (!existsSync(file)) throw new Error('in-image: @playwright/test is not installed: run `npm ci` first.');
  return JSON.parse(readFileSync(file, 'utf8')).version;
}

export const baseImage = (version) => `mcr.microsoft.com/playwright:v${version}-noble`;

/** The tag of the image built on it: the Playwright version and the Dockerfile's own hash, so a change to either makes
 *  a new one. */
export function imageTag(version, dockerfile = readFileSync(DOCKERFILE)) {
  return `suncir01-playwright:${version}-${createHash('sha256').update(dockerfile).digest('hex').slice(0, 12)}`;
}

const PASSED = /^(CI|GITHUB_ACTIONS|GITHUB_STEP_SUMMARY|FORCE_COLOR|NO_COLOR|SC_[A-Z0-9_]+|PW_[A-Z0-9_]+|PWTEST_SHARD_WEIGHTS)$/;

/** The `docker run` arguments for one run of `args` inside the image. */
export function runArgs({ tag, args, root = ROOT, env = process.env, uid = process.getuid?.(), gid = process.getgid?.(), tty = false }) {
  const out = ['run', '--rm', '--init', '--platform', PLATFORM, '--network', 'host', '--ipc', 'host'];
  if (uid !== undefined) out.push('--user', `${uid}:${gid}`);
  out.push('-e', 'HOME=/tmp');
  if (tty && env.FORCE_COLOR === undefined && env.NO_COLOR === undefined) out.push('-e', 'FORCE_COLOR=1');
  for (const name of Object.keys(env).filter((n) => PASSED.test(n)).sort()) out.push('-e', name);
  out.push('-v', `${root}:${root}`);
  // The step summary (CI) lives outside the repository: its folder goes in too, at the same path.
  const summary = env.GITHUB_STEP_SUMMARY;
  if (summary && isAbsolute(summary)) {
    const rel = relative(root, summary);
    if (rel.startsWith('..') || isAbsolute(rel)) out.push('-v', `${dirname(summary)}:${dirname(summary)}`);
  }
  out.push('-w', root, tag, 'node', join(root, 'node_modules/@playwright/test/cli.js'), 'test', ...args);
  return out;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function docker(args, opts = {}) {
  const r = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...opts });
  if (r.error?.code === 'ENOENT') fail('in-image: docker is not installed. The browser tests run inside Playwright\'s Docker image: install Docker, start it and run this again.');
  return r;
}

/** Pulls Playwright's image if it is not here, adds psql once, and answers the tag. */
export function prepare() {
  const version = playwrightVersion();
  const base = baseImage(version);
  const tag = imageTag(version);
  if (docker(['version', '--format', '{{.Server.Version}}']).status !== 0) {
    fail('in-image: Docker is not running. The browser tests run inside Playwright\'s Docker image: start Docker and run this again.');
  }
  if (docker(['image', 'inspect', tag]).status === 0) return tag;
  if (docker(['image', 'inspect', base]).status !== 0) {
    console.log(`in-image: pulling ${base} (once for each Playwright version)`);
    const pull = docker(['pull', '--platform', PLATFORM, base], { stdio: ['ignore', 'inherit', 'pipe'] });
    if (pull.status !== 0) {
      const why = (pull.stderr || '').trim();
      if (/manifest unknown|not found|no such manifest/i.test(why)) {
        fail(`in-image: there is no image ${base}. The tag follows the installed @playwright/test (${version}), and Playwright `
          + 'publishes no image with that tag. Check the version in package.json against the tags at '
          + 'https://mcr.microsoft.com/en-us/artifact/mar/playwright/tags.');
      }
      fail(`in-image: could not pull ${base}: ${why.split('\n').at(-1)}`);
    }
  }
  console.log(`in-image: adding psql to ${base} (once): ${tag}`);
  const build = docker(['build', '--platform', PLATFORM, '--build-arg', `BASE=${base}`, '-t', tag, '-f', DOCKERFILE, dirname(DOCKERFILE)], { stdio: 'inherit' });
  if (build.status !== 0) fail(`in-image: building ${tag} failed (exit ${build.status}).`);
  return tag;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--tag') {
    console.log(imageTag(playwrightVersion()));
  } else {
    const tag = prepare();
    if (args[0] !== '--prepare') {
      process.env.SC_BUILT ??= '1';
      if (process.env.SC_BUILT === '1') {
        const r = spawnSync(process.execPath, [join(ROOT, 'scripts/build.mjs')], { cwd: ROOT, stdio: 'inherit' });
        if (r.status !== 0) process.exit(r.status || 1);
      }
      const r = spawnSync('docker', runArgs({ tag, args, tty: !!process.stdout.isTTY }), { stdio: 'inherit' });
      process.exit(r.status ?? 1);
    }
  }
}
