#!/usr/bin/env node
// The build step (step 43): public/ to dist/, which is what Vercel serves (vercel.json's buildCommand and
// outputDirectory). One file in, one file out, under the same name and in the same folder:
//
//   a stylesheet   its comments and spaces taken out, and nothing else: every declaration is there, in its order
//   a script       its comments and spaces taken out, and its syntax shortened. Names stay as they are, and an import
//                  is neither followed nor joined
//   the rest       copied byte for byte: public/admin/vendor/ (its scripts too, as their package published them), the
//                  fonts, the photos, the reel, the pictures
//
//   npm run build               writes dist/ (git-ignored), and says how many files and what they weigh
//   npm run build -- --sizes    the same, and what the home page and the portal send, compressed as Vercel sends them
//                               (Brotli), from public/ and from dist/: docs/perf.md, "Step 43"
//
// The browser tests build first and run on dist/ (scripts/in-image.mjs); the local server serves dist/ with SC_BUILT=1.
// lib/ and api/ go on importing public/shared/ from the source: a function's size is nothing a visitor downloads.
//
// A file that does not parse stops the build with its name, line and reason, and the deployment with it. esbuild only
// warns about a stylesheet it cannot read and guesses the rest, so a warning stops it too. dist/ is written only once
// every file is ready, so a build that stops leaves the last one as it was.
//
// esbuild is a devDependency, pinned: nothing of it reaches the browser. lightningcss is not used: without a list of
// browsers it drops -webkit-backdrop-filter, and glass goes on older iPhones.
import { transform } from 'esbuild';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE = join(ROOT, 'public');
export const OUT = join(ROOT, 'dist');

/** What becomes of a file, by its path in public/: 'css', 'js' or 'copy'. */
export const kindOf = (path) => (path.startsWith('admin/vendor/') ? 'copy' : path.endsWith('.css') ? 'css' : path.endsWith('.js') ? 'js' : 'copy');

const OPTIONS = {
  css: { loader: 'css', minifyWhitespace: true },
  js: { loader: 'js', minifyWhitespace: true, minifySyntax: true },
};

/** A stylesheet's or a script's text as it is sent. Throws, naming the file, when it does not parse. */
export async function lighten(text, path) {
  let result;
  try {
    result = await transform(text, { ...OPTIONS[kindOf(path)], charset: 'utf8', legalComments: 'none', sourcefile: path, logLevel: 'silent' });
  } catch (err) {
    throw new Error(faults(path, err.errors || [{ text: err.message }]), { cause: err });
  }
  if (result.warnings.length) throw new Error(faults(path, result.warnings));
  return result.code;
}
const faults = (path, list) => list.map((m) => `public/${path}${m.location ? `:${m.location.line}:${m.location.column + 1}` : ''}: ${m.text}`).join('\n');

/** Every file under a folder, as paths from it, in order. */
export function filesIn(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1).replaceAll('\\', '/')).sort();
}

/** Builds `source` into `out`: [{ path, kind, before, after }], in bytes. */
export async function build({ source = SOURCE, out = OUT } = {}) {
  const files = await Promise.all(filesIn(source).map(async (path) => {
    const bytes = readFileSync(join(source, path)), kind = kindOf(path);
    return { path, kind, before: bytes.length, body: kind === 'copy' ? bytes : Buffer.from(await lighten(bytes.toString('utf8'), path)) };
  }));
  rmSync(out, { recursive: true, force: true });
  for (const f of files) {
    mkdirSync(dirname(join(out, f.path)), { recursive: true });
    writeFileSync(join(out, f.path), f.body);
  }
  return files.map(({ path, kind, before, body }) => ({ path, kind, before, after: body.length }));
}

// ---------------------------------------------------------------- what is sent

const KB = (n) => (n / 1024).toFixed(1) + ' KB';
const sent = (bytes) => brotliCompressSync(bytes).length;

/** The stylesheets and scripts a page names, as paths in public/. `base` is the folder its relative addresses start at. */
export function assetsOf(html, base = '') {
  const out = [];
  for (const m of html.matchAll(/<(?:link rel="stylesheet" href|script[^>]*? src)="([^"?]+\.(?:css|js))"/g)) out.push(m[1].startsWith('/') ? m[1].slice(1) : base + m[1]);
  return out;
}

/** Payments' and Bitcoin's own files (PAY_FILES in admin.js, steps 49 to 51), which come only when they are needed: weighed apart, for they have a budget of their own. */
const PAYMENTS = ['admin/payments.css', 'admin/paypal.js', 'admin/payments.js', 'admin/bitcoin.css', 'admin/bitcoin.js'];
/** What a guide on Payments loads (step 52), only when somebody opens one: weighed apart, with the longer guide's words. */
const GUIDE = 'admin/guide.js';

/** What `/` and the portal send, compressed one file at a time: [[what, bytes from public/, bytes from dist/]]. */
export async function sizes() {
  const { render } = await import('../lib/site/render.js');
  const { loadTemplates, readTemplates } = await import('../lib/site/templates.js');
  const { defaultDocument } = await import('../lib/site/default.js');
  const page = (templates) => render(defaultDocument(), 'home', { templates });
  const now = page(loadTemplates()), was = page(readTemplates());
  const weigh = (paths, dir) => paths.reduce((n, p) => n + sent(readFileSync(join(dir, p))), 0);
  const { guideOf } = await import('../lib/admin/guides.js');
  const words = Math.max(...['paypal', 'bitcoin'].map((g) => sent(Buffer.from(JSON.stringify(guideOf(g))))));
  const row = (what, paths) => [what, weigh(paths, SOURCE), weigh(paths, OUT)];
  const of = (html, ext) => assetsOf(html).filter((p) => p.endsWith(ext));
  const admin = readTemplates().admin, all = filesIn(SOURCE).filter((p) => p.startsWith('admin/') && kindOf(p) === 'js' && !PAYMENTS.includes(p) && p !== GUIDE);
  return [
    ['Home page, the document', sent(Buffer.from(was)), sent(Buffer.from(now))],
    row('Home page, stylesheets', of(now, '.css')),
    row('Home page, scripts', of(now, '.js')),
    row('Portal, stylesheets', of(admin, '.css')),
    row('Portal, all scripts', [...new Set([...of(admin, '.js'), ...all])]),
    row('Payments, its own files', PAYMENTS),
    ['Payments, an open guide', ...row('', [GUIDE]).slice(1).map((n) => n + words)],
  ];
}

async function main() {
  const started = Date.now();
  const files = await build();
  const sum = (kind, key) => files.filter((f) => f.kind === kind).reduce((n, f) => n + f[key], 0);
  const say = (kind, what) => `${files.filter((f) => f.kind === kind).length} ${what} (${KB(sum(kind, 'before'))} to ${KB(sum(kind, 'after'))})`;
  console.log(`build: ${say('css', 'stylesheets')}, ${say('js', 'scripts')} and ${files.filter((f) => f.kind === 'copy').length} files copied, to dist/ in ${Date.now() - started} ms.`);
  if (!process.argv.includes('--sizes')) return;
  for (const [what, was, now] of await sizes()) console.log(`${what.padEnd(26)} ${KB(was).padStart(9)}  ${KB(now).padStart(9)}  ${Math.round((now / was - 1) * 100)}%`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (err) {
    console.error(`build: stopped, nothing written.\n${err.message}`);
    process.exitCode = 1;
  }
}
