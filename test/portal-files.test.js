// Step 18: the portal and its routes in parts. Every script public/admin/index.html loads exists, and so does every
// file Editor Mode loads on demand (EDITOR_FILES in public/admin/admin.js); no portal or Editor Mode file is over
// 1,000 lines and no file in lib/admin/handlers/ over 600; and the element maker h is defined once, in dom.js
// (window.SCDOM), for the whole portal.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const lines = (text) => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
const ADMIN = readdirSync(path.join(ROOT, 'public/admin')).filter((f) => f.endsWith('.js')).sort();
const HANDLERS = readdirSync(path.join(ROOT, 'lib/admin/handlers')).filter((f) => f.endsWith('.js')).sort();

// A site path (/admin/admin.js) as the file under public/.
const fileOf = (src) => path.join('public', src.split(/[?#]/)[0]);

test('every script public/admin/index.html loads exists', () => {
  const srcs = [...read('public/admin/index.html').matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(srcs.includes('/admin/dom.js') && srcs.includes('/admin/portal.js') && srcs.includes('/admin/admin.js'));
  const missing = srcs.filter((src) => !src.startsWith('/') || !existsSync(path.join(ROOT, fileOf(src))));
  assert.deepEqual(missing, []);
});

test('every file in EDITOR_FILES exists', () => {
  const m = read('public/admin/admin.js').match(/var EDITOR_FILES = (\[[\s\S]*?\]\]);/);
  assert.ok(m, 'admin.js has EDITOR_FILES');
  const files = JSON.parse(m[1].replace(/'/g, '"'));
  assert.ok(files.length > 0);
  for (const file of files) assert.equal(file.length, 2, String(file));
  const missing = files.map((f) => f[0]).filter((src) => !existsSync(path.join(ROOT, fileOf(src))));
  assert.deepEqual(missing, []);
});

test('no portal or Editor Mode file is over 1,000 lines', () => {
  const over = ADMIN.map((f) => [f, lines(read(`public/admin/${f}`))]).filter(([, n]) => n > 1000);
  assert.deepEqual(over, []);
});

test('no file in lib/admin/handlers/ is over 600 lines', () => {
  assert.ok(HANDLERS.length > 0);
  const over = HANDLERS.map((f) => [f, lines(read(`lib/admin/handlers/${f}`))]).filter(([, n]) => n > 600);
  assert.deepEqual(over, []);
});

test('function h( is defined only in dom.js', () => {
  const defining = ADMIN.filter((f) => /\bfunction h\(/.test(read(`public/admin/${f}`)));
  assert.deepEqual(defining, ['dom.js']);
});
