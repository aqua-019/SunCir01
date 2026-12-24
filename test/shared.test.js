// public/shared/ (step 19): the rules written once, as ES modules the server imports by path and the browser loads as
// they are. Every file there is pure and stand-alone, sets its browser global on one guarded last line, and loads before
// the scripts that read it, on the three pages and in the portal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { defaultDocument } from '../lib/site/default.js';
import { renderedPage, SHARED } from './site-window.js';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
const FILES = readdirSync(new URL('public/shared/', ROOT)).filter((f) => f.endsWith('.js')).sort();
// Each file's browser global, the name the classic scripts already read.
const GLOBALS = { 'bitcoin.js': 'SCBTC', 'photos.js': 'SCPHOTO', 'podcast.js': 'SCPODCAST', 'rich.js': 'SCRICH', 'rules.js': 'SCRULES', 'social.js': 'SCSOCIAL', 'sun.js': 'SCSUN', 'sunset.js': 'SCSUNSET' };

// The code without its comments: block comments, whole-line comments and comments after code (" // ").
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/\s.*$/, '')).join('\n');
const GUARD = /^if \(typeof window !== 'undefined'\) window\.(SC[A-Z]+) = \{ ([A-Za-z_, ]+) \};$/;

test('public/shared/ holds the shared files, each with its global', () => {
  assert.deepEqual(FILES, Object.keys(GLOBALS).sort());
});

for (const file of FILES) {
  test(`public/shared/${file} is pure and stand-alone`, async () => {
    const src = read(`public/shared/${file}`);
    const body = code(src);
    const lines = body.split('\n').filter((l) => l.trim());
    const last = lines.pop();
    // no import of any kind: a page tags its scripts with the deployment's id, and an import would not carry it
    assert.doesNotMatch(body, /^\s*import\b|\bimport\s*\(|\bimport\.meta\b|\brequire\s*\(/m, 'no import');
    // nothing but the guarded last line touches the browser
    const m = GUARD.exec(last);
    assert.ok(m, `the last line sets the global, guarded: ${last}`);
    assert.equal(m[1], GLOBALS[file]);
    const rest = lines.join('\n');
    for (const [name, re] of [
      ['window', /\bwindow\b/], ['document', /\bdocument\b/], ['globalThis', /\bglobalThis\b/], ['self', /\bself\b/],
      ['fetch', /\bfetch\b/], ['XMLHttpRequest', /\bXMLHttpRequest\b/], ['sendBeacon', /\bsendBeacon\b/], ['WebSocket', /\bWebSocket\b/],
      ['process', /\bprocess\b/], ['timers', /\b(setTimeout|setInterval|setImmediate|requestAnimationFrame|queueMicrotask)\b/],
      ['storage', /\b(localStorage|sessionStorage|indexedDB|document\.cookie)\b/], ['navigator', /\bnavigator\b/], ['location', /\blocation\b/],
      ['eval', /\beval\s*\(|\bnew Function\b/], ['keys', /SUPABASE|SECRET|API_KEY|sk_live|service_role/i],
    ]) assert.doesNotMatch(rest, re, `${file} uses ${name} outside the guarded line`);
    // syntax every browser that runs modules can parse: no optional chaining, no nullish operators, no object spread
    assert.doesNotMatch(rest, /\?\.(?![0-9])|\?\?|\{\s*\.\.\./, `${file} keeps to syntax every module-capable browser reads`);
    // the global is the module's exports, every one of them
    const mod = await import(`../public/shared/${file}`);
    assert.deepEqual(m[2].split(', ').sort(), Object.keys(mod).sort(), 'the global lists every export');
    assert.deepEqual(Object.keys(SHARED[GLOBALS[file]]).sort(), Object.keys(mod).sort(), 'and a browser gets them');
    // and only top-level declarations are exported
    for (const ex of body.matchAll(/^export\s+(\w+)/gm)) assert.ok(['const', 'function'].includes(ex[1]), `${file}: export ${ex[1]}`);
  });
}

// The scripts a page loads, in order: [{ src, module, defer, async }], and the inline scripts that would run.
function scriptsOf(html) {
  const tags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  const run = tags.filter((t) => !/\btype="application\/json"/.test(t[1]) && !/\bsrc="/.test(t[1]));
  const list = tags.filter((t) => /\bsrc="/.test(t[1])).map((t) => ({
    src: /\bsrc="([^"]+)"/.exec(t[1])[1].replace(/^\//, ''),
    module: /\btype="module"/.test(t[1]),
    defer: /\sdefer\b/.test(t[1]),
    async: /\sasync\b/.test(t[1]),
  }));
  return { list, inline: run.map((t) => t[2].trim()) };
}

// `early`: the one script a page may run at once, as the parser meets it (from step 28 the portal's admin/set.js, which
// writes the person's colour set before the first paint): first of all, before every stylesheet, and nothing else.
function holdsOrder(label, html, before, early = []) {
  const { list, inline } = scriptsOf(html);
  assert.deepEqual(inline, [], `${label}: no inline script runs`);
  early.forEach((src, i) => {
    assert.equal(list[i] && list[i].src, src, `${label}: ${src} is first`);
    assert.ok(!list[i].module && !list[i].defer && !list[i].async, `${label}: ${src} runs at once`);
    const sheet = html.search(/<link rel="stylesheet"/);
    assert.ok(sheet > 0 && html.indexOf(`src="/${src}"`) < sheet, `${label}: ${src} comes before every stylesheet`);
  });
  const firstClassic = list.findIndex((s, i) => !s.module && i >= early.length);
  list.forEach((s, i) => {
    assert.ok(!s.async, `${label}: ${s.src} is not async`);
    if (i < early.length) return;
    if (s.module) {
      assert.match(s.src, /^shared\/[a-z]+\.js$/, `${label}: only the shared files are modules`);
      assert.ok(i < firstClassic, `${label}: ${s.src} comes before every classic script`);
    } else assert.ok(s.defer, `${label}: ${s.src} is deferred, so it runs after the modules`);
    assert.ok(existsSync(new URL('public/' + s.src, ROOT)), `${label}: ${s.src} exists`);
  });
  const at = (src) => list.findIndex((s) => s.src === src);
  for (const [a, b] of before) {
    assert.ok(at(a) >= 0 && at(b) >= 0 && at(a) < at(b), `${label}: ${a} before ${b}`);
  }
  return list.map((s) => s.src);
}

test('the load order holds on all three pages: the shared modules, then every script deferred, in order', async () => {
  const home = holdsOrder('home', await renderedPage('home'), [
    ['shared/rich.js', 'site.js'], ['shared/rules.js', 'site.js'], ['site.js', 'data.js'], ['data.js', 'ui.js'], ['api.js', 'ui.js'],
    ['shared/photos.js', 'ui.js'], ['shared/sunset.js', 'ui.js'], ['shore.js', 'home.js'], ['ui.js', 'home.js'], ['look.js', 'ui.js']]);
  assert.deepEqual(home, ['shared/rich.js', 'shared/rules.js', 'shared/photos.js', 'shared/sunset.js', 'site.js', 'data.js', 'shore.js', 'api.js', 'look.js', 'ui.js', 'home.js']);
  const gallery = holdsOrder('gallery', await renderedPage('gallery'), [
    ['shared/rich.js', 'site.js'], ['shared/rules.js', 'site.js'], ['site.js', 'ui.js'], ['ui.js', 'gallery/gallery.js'], ['look.js', 'ui.js'], ['gallery/gallery.js', 'shore.js']]);
  assert.deepEqual(gallery, ['shared/rich.js', 'shared/rules.js', 'shared/photos.js', 'shared/sunset.js', 'site.js', 'data.js', 'api.js', 'look.js', 'ui.js', 'gallery/gallery.js', 'shore.js']);
  const pay = holdsOrder('pay', await renderedPage('pay'), [['shared/rich.js', 'site.js'], ['site.js', 'pay/pay.js'], ['shared/sunset.js', 'pay/pay.js']]);
  assert.deepEqual(pay, ['shared/rich.js', 'shared/sunset.js', 'site.js', 'api.js', 'look.js', 'pay/pay.js', 'shore.js']);
  // with the particle water off there is no shore.js, and home.js starts the page without it
  const doc = defaultDocument();
  doc.theme = { ...doc.theme, water: false };
  const dry = holdsOrder('home, water off', await renderedPage('home', doc), [['ui.js', 'home.js']]);
  assert.ok(!dry.includes('shore.js'));
  assert.match(read('public/home.js'), /if \(window\.SCShore\)/);
});

test('the portal loads the shared modules up front and defers every script; Editor Mode\'s files still wait for #editor', () => {
  const html = read('site/templates/admin.html');
  const list = holdsOrder('portal', html, [['shared/rules.js', 'admin/portal-today.js'], ['shared/rich.js', 'admin/admin.js'], ['shared/photos.js', 'admin/dom.js'], ['look.js', 'admin/admin.js']], ['admin/set.js']);
  assert.equal(list[list.length - 1], 'admin/admin.js', 'admin.js last');
  assert.ok(!list.includes('site.js') && !list.some((s) => /editor/.test(s)), 'Editor Mode is not loaded up front');
  // Step 20: nor are the other screens' files (admin.js loads them on demand); from step 23 the overview's file is one,
  // from step 25 the sign-ups' two, and from step 26 the messages' and the volunteers'
  for (const f of ['admin/media.js', 'admin/portal-overview.js', 'admin/portal-email.js', 'admin/portal-event.js', 'admin/portal-details.js', 'admin/portal-results.js', 'admin/portal-media.js', 'admin/portal-team.js', 'admin/portal-help.js', 'admin/help.js',
    'admin/signups.js', 'admin/portal-signups.js', 'admin/portal-messages.js', 'admin/portal-volunteers.js']) {
    assert.ok(!list.includes(f), `${f} is not loaded up front`);
  }
  const admin = read('public/admin/admin.js');
  const editorFiles = /var EDITOR_FILES = (\[[\s\S]*?\]\]);/.exec(admin)[1];
  assert.doesNotMatch(editorFiles, /shared\//, 'the shared files are not loaded again with Editor Mode');
  assert.match(editorFiles, /^\[\['\/site\.js', 'SCSITE'\]/, 'site.js first, after the modules index.html ran');
});

// Step 24: public/admin/vendor/ holds third-party code as it was published, with its licence: the QR decoder, an ES
// module that only the door screen loads, with import(), the first time Scan a pass is pressed.
test('public/admin/vendor/ holds the QR decoder with its licence, loaded only by the door screen', () => {
  const vendor = readdirSync(new URL('public/admin/vendor/', ROOT), { recursive: true }).sort();
  assert.deepEqual(vendor, ['qr', 'qr/LICENSE', 'qr/LICENSE-MIT', 'qr/decode.js', 'qr/index.js']);
  const users = readdirSync(new URL('public/', ROOT), { recursive: true })
    .filter((f) => /\.(js|html)$/.test(f) && !f.startsWith('admin/vendor/') && read('public/' + f).includes('vendor/qr'));
  assert.deepEqual(users, ['admin/portal-door.js']);
  assert.match(read('public/admin/portal-door.js'), /import\(DECODER\)/);
});

test('nothing loads public/rules.js any more, and every classic script is a classic script', () => {
  assert.equal(existsSync(new URL('public/rules.js', ROOT)), false);
  const browserFiles = (dir) => readdirSync(new URL(dir, ROOT), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? (e.name === 'shared' || e.name === 'vendor' ? [] : browserFiles(`${dir}${e.name}/`)) : e.name.endsWith('.js') ? [`${dir}${e.name}`] : []));
  const files = [...browserFiles('public/'), 'site/templates/admin.html', 'site/templates/home.html', 'site/templates/gallery.html', 'site/templates/pay.html', 'lib/site/render.js'];
  for (const f of files) {
    const src = read(f);
    assert.doesNotMatch(src, /(["'])\/?rules\.js\1/, `${f} names the old rules.js`);
    if (f.endsWith('.js') && f.startsWith('public/')) assert.doesNotMatch(code(src), /^\s*(import|export)\s/m, `${f} stays a classic script`);
  }
});
