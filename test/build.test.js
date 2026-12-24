// The build step (step 43, scripts/build.mjs): public/ to dist/, one file in and one file out. What a visitor is sent
// is the source with its comments and spaces out, so these hold the two together: every declaration of every stylesheet
// in its order, every global the scripts set, every other file byte for byte, and a build that stops, loudly, when a
// file does not parse. The pages' own templates lose their comments as they are read (lib/site/templates.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, lighten, filesIn, kindOf, assetsOf, sizes, SOURCE } from '../scripts/build.mjs';
import { servedFolder } from '../scripts/dev-server.mjs';
import { loadTemplates, readTemplates, withoutComments } from '../lib/site/templates.js';
import { render } from '../lib/site/render.js';
import { defaultDocument } from '../lib/site/default.js';

const ROOT = join(import.meta.dirname, '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/** A folder of its own, thrown away after. */
async function inFolder(run) {
  const dir = mkdtempSync(join(tmpdir(), 'sc-build-'));
  try { return await run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

/**
 * Every declaration of a stylesheet in its order, each after the rules it stands in: "@media(…) { .a { color:red".
 * Two ways to write one thing are one: the spaces that say nothing, a quote's kind, quotes an attribute's value can do
 * without, and a character written as its escape.
 */
function declarationsOf(css) {
  css = css.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\/\*[\s\S]*?\*\//g, (m, s) => (s ? '"' + s.slice(1, -1) + '"' : ''))
    .replace(/\\([0-9a-fA-F]{1,6}) ?/g, (m, hex) => String.fromCodePoint(parseInt(hex, 16)));
  const out = [], open = [];
  const tidy = (t) => t.replace(/\s+/g, ' ').trim().replace(/ ?([,:;>(){}/~]) ?/g, '$1').replace(/="([\w-]+)"\]/g, '=$1]');
  const say = (t) => { if (tidy(t)) out.push([...open, tidy(t)].join(' { ')); };
  let from = 0, round = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '"') { i = css.indexOf('"', i + 1); continue; }
    if (c === '(') round++; else if (c === ')') round--;
    if (round || !'{};'.includes(c)) continue;
    if (c === '{') open.push(tidy(css.slice(from, i)));
    else say(css.slice(from, i));
    if (c === '}') open.pop();
    from = i + 1;
  }
  return out;
}

test('the test\'s own reader: at-rules, a brace in a string, a comment, and what is one thing written two ways', () => {
  assert.deepEqual(declarationsOf('/* {} */ @media (min-width: 9px) { .a[x="y"] > b { color : red; content: "}" } }\n.c::after { content: \'\\201C\'; }'),
    ['@media(min-width:9px) { .a[x=y]>b { color:red', '@media(min-width:9px) { .a[x=y]>b { content:"}"', '.c::after { content:"“"']);
  assert.notDeepEqual(declarationsOf('.a .b{x:1}'), declarationsOf('.a.b{x:1}'), 'a space between two selectors says something');
  assert.notDeepEqual(declarationsOf('.a{x:1;y:2}'), declarationsOf('.a{y:2;x:1}'));
});

test('one file in, one file out: every file of public/ is in dist/ under its own name, and nothing else is', async () => {
  await inFolder(async (dir) => {
    const files = await build({ out: join(dir, 'dist') });
    assert.deepEqual(filesIn(join(dir, 'dist')), filesIn(SOURCE));
    for (const f of files) {
      const was = readFileSync(join(SOURCE, f.path)), now = readFileSync(join(dir, 'dist', f.path));
      assert.equal(now.length, f.after, f.path);
      if (f.kind === 'copy') assert.ok(was.equals(now), `${f.path} is copied byte for byte`);
      else assert.ok(now.length < was.length, `${f.path} is lighter`);
    }
    const kinds = Object.fromEntries(files.map((f) => [f.path, f.kind]));
    assert.equal(kinds['ui.css'], 'css');
    assert.equal(kinds['fonts/v1/fonts.css'], 'css');
    assert.equal(kinds['shared/rules.js'], 'js');
    for (const path of ['admin/vendor/qr/index.js', 'admin/vendor/qr/decode.js', 'admin/vendor/qr/LICENSE', 'look/drift.webp', 'media/logo.jpg', 'fonts/v1/barlow-400-latin.woff2']) assert.equal(kinds[path], 'copy', path);
  });
});

test('each stylesheet keeps every declaration, in its order, -webkit- ones included, and no comment', async () => {
  let webkit = 0;
  for (const path of filesIn(SOURCE).filter((p) => kindOf(p) === 'css')) {
    const text = readFileSync(join(SOURCE, path), 'utf8'), sent = await lighten(text, path);
    const was = declarationsOf(text);
    assert.ok(was.length > 0, path);
    assert.deepEqual(declarationsOf(sent), was, path);
    assert.ok(!sent.includes('/*'), `${path} is sent without a comment`);
    webkit += was.filter((d) => d.includes('-webkit-backdrop-filter:')).length;
  }
  assert.ok(webkit > 10, 'the glass of older iPhones is among them');
});

test('each script parses, sets the globals its source sets under their own names, and carries no comment', async () => {
  const set = (text) => [...new Set([...text.matchAll(/\bwindow\.(SC\w*) ?= ?(?!=)/g)].map((m) => m[1]))].sort();
  const all = new Set();
  await inFolder(async (dir) => {
    for (const path of filesIn(SOURCE).filter((p) => kindOf(p) === 'js')) {
      const text = readFileSync(join(SOURCE, path), 'utf8'), sent = await lighten(text, path);
      assert.deepEqual(set(sent), set(text), path);
      set(text).forEach((name) => all.add(name));
      assert.doesNotMatch(sent, /^\s*\/[/*]/m, `${path} is sent without its opening comment`);
      const names = (t) => [...t.matchAll(/^import .*|\bimport\((['"])(.*?)\1\)/gm)].length;
      assert.equal(names(sent), names(text), `${path}: an import is neither followed nor joined`);
      const file = join(dir, path.replaceAll('/', '-').replace(/\.js$/, path.startsWith('shared/') ? '.mjs' : '.cjs'));
      writeFileSync(file, sent);
      const check = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      assert.equal(check.status, 0, `${path}: ${check.stderr}`);
    }
  });
  for (const name of ['SCAPI', 'SCADMIN', 'SCSITE', 'SCUI', 'SCLOOK', 'SCSET', 'SCDOM', 'SCRULES', 'SCRICH', 'SCPHOTO', 'SCSOCIAL', 'SCPODCAST', 'SCSUNSET']) assert.ok(all.has(name), `window.${name}`);
});

test('a file that does not parse stops the build, says which and where, and leaves the last build as it was', async () => {
  await assert.rejects(lighten('.a{color:red}\n.b{color:blue', 'ui.css'), /^Error: public\/ui\.css:2:\d+: Expected "}"/);
  await assert.rejects(lighten('var a = 1;\nfunction () {}', 'ui.js'), /^Error: public\/ui\.js:2:\d+: /);
  await inFolder(async (dir) => {
    const source = join(dir, 'public'), out = join(dir, 'dist');
    mkdirSync(join(source, 'admin'), { recursive: true });
    writeFileSync(join(source, 'ui.css'), '.a { color: red }\n');
    writeFileSync(join(source, 'admin/admin.js'), 'window.SCA = 1; // one\n');
    await build({ source, out });
    assert.equal(readFileSync(join(out, 'ui.css'), 'utf8').trim(), '.a{color:red}');
    writeFileSync(join(source, 'ui.css'), '.a { color: green }\n');
    writeFileSync(join(source, 'admin/admin.js'), 'window.SCA = ;\n');
    await assert.rejects(build({ source, out }), /public\/admin\/admin\.js:1:14: /);
    assert.equal(readFileSync(join(out, 'ui.css'), 'utf8').trim(), '.a{color:red}');
    // The command itself: it exits with 1, so Vercel stops the deployment, and prints the file and the reason.
    mkdirSync(join(dir, 'scripts'));
    for (const p of ['scripts/build.mjs', 'package.json']) cpSync(join(ROOT, p), join(dir, p));
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'junction');
    const run = () => spawnSync(process.execPath, [join(dir, 'scripts/build.mjs')], { encoding: 'utf8' });
    const stopped = run();
    assert.equal(stopped.status, 1, stopped.stdout);
    assert.match(stopped.stderr, /^build: stopped, nothing written\.\npublic\/admin\/admin\.js:1:14: /);
    writeFileSync(join(source, 'admin/admin.js'), 'window.SCA = 2;\n');
    const done = run();
    assert.equal(done.status, 0, done.stderr);
    assert.match(done.stdout, /^build: 1 stylesheets? .*, 1 scripts? .* and 0 files copied, to dist\/ in \d+ ms\.$/m);
    assert.equal(readFileSync(join(out, 'ui.css'), 'utf8').trim(), '.a{color:green}');
  });
});

test('Vercel runs the build and serves dist/; esbuild is a pinned tool of the build, and nothing the site loads', () => {
  const vercel = JSON.parse(read('vercel.json')), pkg = JSON.parse(read('package.json'));
  assert.equal(vercel.buildCommand, 'npm run build');
  assert.equal(vercel.outputDirectory, 'dist');
  assert.equal(pkg.scripts.build, 'node scripts/build.mjs');
  assert.match(pkg.devDependencies.esbuild, /^\d+\.\d+\.\d+$/, 'an exact version');
  assert.equal(pkg.dependencies.esbuild, undefined);
  assert.match(read('.gitignore'), /^dist\/$/m);
  for (const dir of ['public', 'lib', 'api']) {
    for (const path of filesIn(join(ROOT, dir)).filter((p) => /\.m?js$/.test(p))) assert.doesNotMatch(read(`${dir}/${path}`), /from ['"](?:esbuild|[./]*scripts\/)/, `${dir}/${path}`);
  }
});

test('the local server serves public/, and dist/ with SC_BUILT=1; the browser tests build first and set it', () => {
  assert.equal(servedFolder({}), join(ROOT, 'public'));
  assert.equal(servedFolder({ SC_BUILT: '0' }), join(ROOT, 'public'));
  assert.equal(servedFolder({ SC_BUILT: '1' }), join(ROOT, 'dist'));
  const image = read('scripts/in-image.mjs');
  assert.match(image, /process\.env\.SC_BUILT \?\?= '1';[\s\S]*scripts\/build\.mjs[\s\S]*spawnSync\('docker', runArgs/);
});

test('a template loses its comments as it is read, keeps the switch blocks\' marks, and its style every declaration', () => {
  assert.equal(withoutComments('<p>a</p>\n <!-- one\n  two -->\n<p>b <!-- in --> c</p>\n<!--sc:water-->\n<i></i>\n<!--/sc:water-->\n<!--sc:!sound-->\n'),
    '<p>a</p>\n<p>b  c</p>\n<!--sc:water-->\n<i></i>\n<!--/sc:water-->\n<!--sc:!sound-->\n');
  assert.equal(withoutComments('<style>\n/* a */\n.a{b:c}/* d */\n\n/* e\n f */\n.g{h:i}\n</style>\n<p>/* not CSS */</p>'), '<style>\n.a{b:c}\n.g{h:i}\n</style>\n<p>/* not CSS */</p>');
  const flat = ({ sections, ...pages }) => ({ ...pages, ...sections });
  const was = flat(readTemplates()), now = flat(loadTemplates());
  const marks = (html) => html.match(/<!--\/?sc:!?[a-z]+-->/g) || [];
  const styles = (html) => declarationsOf([...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n'));
  assert.deepEqual(Object.keys(now), Object.keys(was));
  for (const name of Object.keys(was)) {
    assert.deepEqual(marks(now[name]), marks(was[name]), name);
    assert.deepEqual(now[name].match(/<!--[\s\S]*?-->/g) || [], marks(now[name]), `${name}: no other comment is left`);
    assert.deepEqual(styles(now[name]), styles(was[name]), name);
  }
  assert.ok(styles(was.home).length > 300);
  for (const page of ['home', 'gallery', 'pay']) {
    const html = render(defaultDocument(), page, { templates: loadTemplates() });
    assert.doesNotMatch(html, /<!--|\/\*/, `/${page === 'home' ? '' : page} is sent without a comment`);
  }
});

test('what a page asks for: its own stylesheets and scripts, by their paths in public/', () => {
  assert.deepEqual(assetsOf('<link rel="stylesheet" href="look.css"><link rel="icon" href="a.jpg"><script defer src="/admin/a.js"></script><script type="module" src="shared/b.js?dpl=1"></script>'), ['look.css', 'admin/a.js']);
  const home = assetsOf(render(defaultDocument(), 'home', { templates: loadTemplates() }));
  for (const path of home) assert.ok(existsSync(join(SOURCE, path)), path);
  assert.ok(home.includes('look.css') && home.includes('shared/rules.js') && home.includes('ui.js'));
});

// Step 52: the version's promise, "+12 KB for the home page and +20 KB for the portal at most, after the build step has taken
// out what it can" (docs/design/0.8/README.md), and what steps 49 to 51 agreed for Payments' own files (docs/perf.md). Weighed
// from dist/ as the build that is there now left it, so this builds first.
test('the weights 0.8 agreed: the home page, what every portal screen loads, and Payments\' own files', async () => {
  await build();
  const kb = Object.fromEntries((await sizes()).map(([what, , now]) => [what, now / 1024]));
  const of = (...names) => names.reduce((n, name) => { assert.ok(kb[name] > 0, name); return n + kb[name]; }, 0);
  const home = of('Home page, the document', 'Home page, stylesheets', 'Home page, scripts');
  const portal = of('Portal, stylesheets', 'Portal, all scripts');
  assert.ok(home <= 72.9 + 12, `the home page is ${home.toFixed(1)} KB, of 84.9`);
  assert.ok(portal <= 220.3 + 20, `the portal is ${portal.toFixed(1)} KB, of 240.3`);
  assert.ok(of('Payments, its own files') <= 15, `Payments' own files are ${kb['Payments, its own files'].toFixed(1)} KB, of 15`);
  assert.ok(of('Payments, an open guide') <= 5, `an open guide is ${kb['Payments, an open guide'].toFixed(1)} KB, of 5: it comes only when somebody opens one`);
});
