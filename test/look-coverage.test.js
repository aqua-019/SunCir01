// scripts/look-coverage.mjs (step 36): the ASSERT checks, run with SC_LOOK_COVERAGE=1, record which CSS rules each view
// used; the script merges a folder of those recordings with the stylesheets on disk and lists the rules no view used.
// Here, without a browser: how a stylesheet is read into rules, how recordings merge, how a recording is matched to
// its file, and that the script reads what the spec writes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FOLDER, hashOf, rulesOf, union, merge, unusedOf, stylesIn, report, format, parseArgs } from '../scripts/look-coverage.mjs';
import { lighten } from '../scripts/build.mjs';
import { withoutComments } from '../lib/site/templates.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('a stylesheet is read into its style rules, each with its line; what holds no style rule is left out', () => {
  const css = [
    '/* a comment with a brace { in it */',
    ':root{--a:1;--b:url(data:image/svg+xml;utf8,x{y})}',
    '.a,',
    '.b > c{color:red;content:"}"}',
    '@media (min-width:800px){',
    '  .c{color:blue}',
    '  @supports (display:grid){.d{display:grid}}',
    '}',
    '@keyframes turn{from{rotate:0deg}to{rotate:1turn}}',
    '@font-face{font-family:x;src:url(x.woff2)}',
    '@import url("x.css");',
    '.e{color:green;.f{color:red}}',
    ".g::after{content:'{'}",
  ].join('\n');
  const rules = rulesOf(css);
  assert.deepEqual(rules.map((r) => [r.line, r.selector]), [[2, ':root'], [3, '.a, .b > c'], [6, '.c'], [7, '.d'], [12, '.e'], [13, '.g::after']]);
  for (const r of rules) {
    assert.equal(css.slice(r.start, r.start + r.selector.length).replace(/\s+/g, ' '), r.selector, 'it starts at its selector');
    assert.equal(css[r.end - 1], '}', 'and ends at its closing brace');
  }
  assert.equal(css.slice(rules[4].start, rules[4].end), '.e{color:green;.f{color:red}}', 'what is nested in a rule is part of it');
  assert.deepEqual(rulesOf(''), []);
  assert.deepEqual(rulesOf('/* only a comment */'), []);
  // The kit's own stylesheet: every rule but the steps of its @keyframes and its @property.
  const look = read('public/look.css');
  const steps = [...look.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/@keyframes[^{]+\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].flatMap((m) => m[1].match(/\{/g) || []).length;
  const blocks = [...look.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@property[^}]*\}/g, '').matchAll(/[^{}@;]+\{[^{}]*\}/g)].length;
  assert.ok(steps > 0 && blocks > 100);
  assert.equal(rulesOf(look).length, blocks - steps);
  assert.ok(!rulesOf(look).some((r) => /^(@|from$|to$|\d)/.test(r.selector)));
  assert.deepEqual(rulesOf(read('public/fonts/v1/fonts.css')), [], 'a sheet of @font-face has no style rule');
});

test('ranges are joined where they overlap or touch, and recordings of one text are joined into one', () => {
  assert.deepEqual(union([[10, 20], [0, 5], [18, 30], [30, 31], [40, 41]]), [[0, 5], [10, 31], [40, 41]]);
  assert.deepEqual(union([]), []);
  const sheet = (key, hash, ranges, more = {}) => ({ key, path: key.split(' ')[0], file: !key.includes('<style>'), length: 100, hash, ranges, ...more });
  const merged = merge([
    { view: 'home', width: 390, sheets: [sheet('/look.css', 'aa', [[0, 10]]), sheet('/ <style> 1', 'bb', [[5, 6]])] },
    { view: 'home', width: 1440, sheets: [sheet('/look.css', 'aa', [[8, 20], [50, 60]])] },
    { view: 'gallery', width: 390, sheets: [sheet('/look.css', 'cc', [[0, 1]])] },
  ]);
  assert.equal(merged.visits, 3);
  assert.deepEqual([...merged.sheets.keys()], ['/look.css', '/ <style> 1']);
  const look = merged.sheets.get('/look.css');
  assert.deepEqual([...look.keys()], ['aa', 'cc'], 'a text that differs is kept apart');
  assert.deepEqual(look.get('aa').ranges, [[0, 20], [50, 60]]);
  assert.deepEqual([...look.get('aa').visits], ['home at 390', 'home at 1440']);
});

test('a rule is used when a used range reaches into it, and unused rules are listed by line', () => {
  const css = '.a{color:red}\n.b{color:blue}\n@media print{.c{color:black}}\n.d{color:green}';
  const [a, b, c, d] = rulesOf(css);
  assert.deepEqual(unusedOf(css, []), { rules: 4, unused: [{ line: 1, selector: '.a' }, { line: 2, selector: '.b' }, { line: 3, selector: '.c' }, { line: 4, selector: '.d' }] });
  assert.deepEqual(unusedOf(css, [[a.start, a.end], [c.start, c.end]]).unused.map((u) => u.selector), ['.b', '.d']);
  assert.deepEqual(unusedOf(css, [[a.start, a.end]]).unused.map((u) => u.selector), ['.b', '.c', '.d'], 'a range that ends where the next rule starts does not reach it');
  assert.deepEqual(unusedOf(css, [[b.start + 2, b.start + 3], [d.end - 1, d.end]]).unused.map((u) => u.selector), ['.a', '.c']);
  assert.deepEqual(unusedOf(css, [[0, css.length]]).unused, []);
});

test('the report: each recording matched to its file by its text, what no view used, and what could not be matched', async () => {
  const root = mkdtempSync(join(tmpdir(), 'sc-look-coverage-'));
  try {
    mkdirSync(join(root, 'public/admin'), { recursive: true });
    mkdirSync(join(root, 'site/templates'), { recursive: true });
    const look = '.a{color:red}\n.b{color:blue}\n', admin = '.x{color:red}\n', never = '.n{color:red}\n';
    const style = '\n.h{color:red}\n.i{color:blue}\n';
    writeFileSync(join(root, 'public/look.css'), look);
    writeFileSync(join(root, 'public/admin/admin.css'), admin);
    writeFileSync(join(root, 'public/never.css'), never);
    writeFileSync(join(root, 'site/templates/home.html'), `<!doctype html>\n<html>\n<head>\n<style>${style}</style>\n</head>\n</html>\n`);
    assert.deepEqual(stylesIn(readFileSync(join(root, 'site/templates/home.html'), 'utf8')), [{ text: style, line: 4 }]);
    const sheet = (key, text, ranges) => ({ key, path: key.split(' ')[0], file: !key.includes('<style>'), length: text.length, hash: hashOf(text), ranges });
    const r = await report(merge([
      { view: 'home', width: 390, sheets: [sheet('/look.css', look, [[0, 13]]), sheet('/ <style> 1', style, [[15, 30]]), sheet('/__test/kit.css', '.k{}', [])] },
      { view: 'portal-today', width: 1440, sheets: [sheet('/look.css', look, []), sheet('/admin/admin.css', admin + '.y{}', [[0, 5]]), sheet('/pay <style> 1', '.p{}', [])] },
    ]), { root });
    assert.equal(r.visits, 2);
    assert.deepEqual(r.files, [
      { file: 'public/look.css', rules: 2, unused: [{ line: 2, selector: '.b' }], visits: 2 },
      { file: 'site/templates/home.html <style>', rules: 2, unused: [{ line: 5, selector: '.h' }], visits: 1 },
    ]);
    assert.deepEqual(r.unmatched, [
      { key: '/__test/kit.css', visits: 1, why: 'no such file under public/' },
      { key: '/admin/admin.css', visits: 1, why: 'the file is not the text the views were given: run them again' },
      { key: '/pay <style> 1', visits: 1, why: 'no page template has this <style>' },
    ]);
    assert.deepEqual(r.unseen, ['public/admin/admin.css', 'public/never.css'], 'a file no recording was matched to is said');
    assert.deepEqual(format(r), [
      '2 recordings (a view at a width each).', '',
      'public/look.css: 1 of 2 rules used by no view (2 recordings loaded it)', '  public/look.css:2  .b', '',
      'site/templates/home.html <style>: 1 of 2 rules used by no view (1 recording loaded it)', '  site/templates/home.html:5  .h', '',
      'In all: 2 of 4 rules used by no view, in 2 stylesheets.',
      'Left out: /__test/kit.css (1 recording): no such file under public/.',
      'Left out: /admin/admin.css (1 recording): the file is not the text the views were given: run them again.',
      'Left out: /pay <style> 1 (1 recording): no page template has this <style>.',
      'No view loaded public/admin/admin.css.', 'No view loaded public/never.css.',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('step 43: a recording of the text as it is sent is matched to the file as it is written, with the file\'s own lines', async () => {
  const root = mkdtempSync(join(tmpdir(), 'sc-look-coverage-'));
  try {
    mkdirSync(join(root, 'public'), { recursive: true });
    mkdirSync(join(root, 'site/templates'), { recursive: true });
    const css = '/* the kit */\n.a { color: red }\n\n/* a part */\n@media print {\n  .b { color: blue }\n}\n.c{}\n';
    const page = `<html>\n<style>\n/* a rule {of} no use */\n.h{color:red}\n.i{color:blue}\n</style>\n</html>\n`;
    writeFileSync(join(root, 'public/look.css'), css);
    writeFileSync(join(root, 'site/templates/home.html'), page);
    const sent = await lighten(css, 'look.css'), style = stylesIn(withoutComments(page))[0].text;
    assert.ok(sent.length < css.length && !sent.includes('/*') && !style.includes('/*'));
    const at = (text, part) => { const start = text.indexOf(part); return [[start, start + part.length]]; };
    const sheet = (key, text, ranges) => ({ key, path: key.split(' ')[0], file: !key.includes('<style>'), length: text.length, hash: hashOf(text), ranges });
    const r = await report(merge([{ view: 'home', width: 390, sheets: [sheet('/look.css', sent, at(sent, '.b{')), sheet('/ <style> 1', style, at(style, '.i{color:blue}'))] }]), { root });
    assert.deepEqual(r.unmatched, []);
    assert.deepEqual(r.files.map((f) => [f.file, f.rules, f.unused]), [
      ['public/look.css', 3, [{ line: 2, selector: '.a' }, { line: 8, selector: '.c' }]],
      ['site/templates/home.html <style>', 2, [{ line: 4, selector: '.h' }]],
    ]);
    assert.throws(() => unusedOf('.a{}\n.b{}', [], '.a{}'), /2 rules as written and 1 as sent/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the command line, and the script reads what the spec writes', () => {
  assert.deepEqual(parseArgs([]), { folder: FOLDER, json: false });
  assert.deepEqual(parseArgs(['out/cov', '--json']), { folder: 'out/cov', json: true });
  assert.match(parseArgs(['a', 'b']).error, /^look-coverage: /);
  assert.match(parseArgs(['--all']).error, /^look-coverage: /);
  assert.equal(FOLDER, 'test-results/look-coverage');
  const spec = read('e2e/look/asserts.spec.js');
  assert.match(spec, /write\('look-coverage', `\$\{view\.name\}-\$\{width\}\.json`, JSON\.stringify\(\{ view: view\.name, width, sheets: coverageOf\(/);
  assert.match(spec, /key: file \? path : `\$\{path\} <style> \$\{place\}`, path, file, length: entry\.text\.length, hash: createHash\('sha256'\)\.update\(entry\.text\)\.digest\('hex'\)\.slice\(0, 16\)/);
  assert.match(hashOf('.a{}'), /^[0-9a-f]{16}$/);
  // The home page's own CSS is a <style> of its template, and that is where a recording of it is looked for.
  assert.equal(stylesIn(read('site/templates/home.html')).length, 1);
  assert.ok(rulesOf(stylesIn(read('site/templates/home.html'))[0].text).length > 100);
});
