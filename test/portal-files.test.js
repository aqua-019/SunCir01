// Step 18: the portal and its routes in parts. Every script the portal's page (site/templates/admin.html from step 20)
// loads exists, and so does every file Editor Mode and the other screens load on demand (EDITOR_FILES and, from step
// 20, SCREEN_FILES in public/admin/admin.js); no portal or Editor Mode file is over
// 1,000 lines and no file in lib/admin/handlers/ over 600; and the element maker h is defined once, in dom.js
// (window.SCDOM), for the whole portal. Step 37: nothing in public/ opens the browser's own box.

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

test('every script the portal\'s page loads exists', () => {
  const srcs = [...read('site/templates/admin.html').matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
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

// Step 20: the screens' files, loaded on demand: each exists, each is named once, none is also on the page, and every
// portal script is either on the page, in SCREEN_FILES or in EDITOR_FILES.
test('every file in SCREEN_FILES exists, and every portal script is loaded one way, once', () => {
  const admin = read('public/admin/admin.js');
  const m = admin.match(/var SCREEN_FILES = (\[[\s\S]*?\]\]);/);
  assert.ok(m, 'admin.js has SCREEN_FILES');
  const screens = JSON.parse(m[1].replace(/'/g, '"'));
  const editor = JSON.parse(admin.match(/var EDITOR_FILES = (\[[\s\S]*?\]\]);/)[1].replace(/'/g, '"'));
  // step 49: Payments' own, a stylesheet with it (no name: it adds nothing to window); step 50: PayPal's, which a sign-up loads too; step 51: Bitcoin's, for the door's code
  const pay = JSON.parse(admin.match(/var PAY_FILES = (\[[\s\S]*?\]\]);/)[1].replace(/'/g, '"'));
  assert.deepEqual(pay, [['/admin/payments.css'], ['/admin/paypal.js', 'drawRefunds'], ['/admin/payments.js', 'loadPayments'],
    ['/admin/bitcoin.css'], ['/admin/bitcoin.js', 'openBitcoin']]);
  assert.ok(pay.every((f) => existsSync(path.join(ROOT, fileOf(f[0])))));
  for (const file of screens) assert.equal(file.length, 2, String(file));
  assert.deepEqual(screens.map((f) => f[0]).filter((src) => !existsSync(path.join(ROOT, fileOf(src)))), []);
  const page = [...read('site/templates/admin.html').matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((x) => x[1]);
  // step 52: the guide's, only when one is opened
  const guide = admin.match(/P\.guideFiles = fileGroup\(\[\['([^']+)', 'drawGuide'\]\]/)[1];
  const all = page.concat(screens.map((f) => f[0]), editor.map((f) => f[0]), pay.map((f) => f[0]), guide);
  assert.equal(new Set(all).size, all.length, 'no file twice');
  const portal = ADMIN.map((f) => '/admin/' + f);
  assert.deepEqual(portal.filter((f) => !all.includes(f)), [], 'every portal script is loaded');
  assert.ok(screens.findIndex((f) => f[0] === '/admin/media.js') < screens.findIndex((f) => f[0] === '/admin/portal-media.js'), 'media.js first');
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

// Step 37: every question is the kit's alert (SCDOM.ask, or a window of the page's own). The browser's own boxes hold
// the page still, look like nothing else in it, and a phone may offer to turn them off for good.
test('nothing in public/ calls confirm(, alert( or prompt(', () => {
  const files = readdirSync(path.join(ROOT, 'public'), { recursive: true }).map((f) => f.split(path.sep).join('/'))
    .filter((f) => /\.(js|html)$/.test(f) && !f.split('/').includes('vendor'));
  assert.ok(files.includes('admin/dom.js') && files.includes('ui.js') && files.includes('shared/rules.js'));
  const uncommented = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
  const BOX = /(?<![\w$.-])(?:(?:window|self|globalThis|top|parent)\s*\.\s*)?(?:confirm|alert|prompt)\s*\(/;
  const found = files.flatMap((f) => uncommented(read(`public/${f}`)).split('\n')
    .map((line, i) => (BOX.test(line) ? `public/${f}:${i + 1} ${line.trim().slice(0, 80)}` : null)).filter(Boolean));
  assert.deepEqual(found, []);
  // and the pattern finds what it is for
  for (const s of ["if (!window.confirm('Delete?')) return;", 'alert(x)', "ok = prompt ('Why?')", 'self.confirm(t)']) assert.ok(BOX.test(uncommented(s)), s);
  for (const s of ['A.mediaConfirm(id)', 'function slideConfirm(track) {', "// confirm('x')", "addEventListener('lk-confirm', go)", 'removeAlert(r, k)']) assert.ok(!BOX.test(uncommented(s)), s);
});
