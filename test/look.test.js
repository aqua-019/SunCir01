// The 0.6 look's kit (step 28): public/look.js's pure parts (SCLOOK.pure), public/look.css's rules that a test can
// hold (glass on controls only, the springs as the one voice, the still frame under reduced motion and Motion off,
// the pattern), and the portal's own colours (public/admin/set.js: the stored set read before the first paint, an
// unknown or refused one as Dusk, and its list the same as lib/site/themes.js's).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { THEME_LIST } from '../lib/site/themes.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

// ---------------------------------------------------------------- SCLOOK
function loadLook() {
  const window = {};
  vm.runInNewContext(read('public/look.js'), { window, document: undefined }, { filename: 'look.js' });
  return window.SCLOOK;
}
const L = loadLook();

test('SCLOOK: the segmented chip sits on the chosen segment, measured from the row', () => {
  assert.deepEqual(plain(L.pure.indicator({ left: 100, width: 300 }, { left: 104, width: 80 })), { x: 4, w: 80 });
  assert.deepEqual(plain(L.pure.indicator({ left: 10 }, { left: 190.25, width: 72.5 })), { x: 180.25, w: 72.5 });
  assert.equal(L.pure.indicator({ left: 0 }, null), null, 'nothing chosen: no chip');
  assert.equal(L.pure.indicator({ left: 0 }, { left: 5, width: 0 }), null, 'a hidden segment: no chip');
});

test('SCLOOK: slide to confirm goes 0 to 1 with the drag, and confirms past 90% only', () => {
  assert.equal(L.pure.progress(0, 300), 0);
  assert.equal(L.pure.progress(150, 300), 0.5);
  assert.equal(L.pure.progress(-40, 300), 0, 'never below the start');
  assert.equal(L.pure.progress(400, 300), 1, 'never past the end');
  assert.equal(L.pure.progress(50, 0), 0, 'no track yet: nothing moves');
  assert.equal(L.pure.CONFIRM_AT, 0.9);
  assert.equal(L.pure.confirms(0.89), false);
  assert.equal(L.pure.confirms(0.9), true);
  assert.equal(L.pure.confirms(1), true);
  assert.equal(L.pure.confirms(L.pure.progress(269, 300)), false, 'a drag to 89.7% springs back');
  assert.equal(L.pure.confirms(L.pure.progress(271, 300)), true);
});

test('SCLOOK: a number that changes rolls the digits that changed, counted from the right (step 47)', () => {
  assert.deepEqual(plain(L.pure.digits('47', '48')), [['4', '4'], ['7', '8']]);
  assert.deepEqual(plain(L.pure.digits('9', '10')), [['', '1'], ['9', '0']], 'a new digit has none before it');
  assert.deepEqual(plain(L.pure.digits('100', '99')), [['0', '9'], ['0', '9']]);
});

test('SCLOOK: a hold takes 0.9 seconds, its fill following the time, in four steps where nothing may move (step 47)', () => {
  assert.equal(L.pure.HOLD_MS, 900);
  assert.deepEqual([-5, 0, 225, 450, 899, 900, 2000].map((ms) => Math.round(L.pure.heldFor(ms) * 1000) / 1000), [0, 0, 0.25, 0.5, 0.999, 1, 1]);
  assert.deepEqual([0, 224, 225, 449, 450, 674, 675, 899, 900].map((ms) => L.pure.heldFor(ms, 4)), [0, 0, 0.25, 0.25, 0.5, 0.5, 0.75, 0.75, 1]);
});

/** A button held by SCLOOK.hold, on a clock the test moves a frame at a time. */
function holding() {
  let now = 0, frames = [], attrs = {}, disabled = false;
  const heard = {}, onDoc = {}, style = {}, said = [];
  const add = (to) => (type, fn) => { (to[type] = to[type] || []).push(fn); };
  const document = { documentElement: { getAttribute: () => null }, addEventListener: add(onDoc), removeEventListener: (type, fn) => { onDoc[type] = (onDoc[type] || []).filter((f) => f !== fn); }, querySelectorAll: () => [] };
  const window = {};
  vm.runInNewContext(read('public/look.js'), { window, document, navigator: {}, performance: { now: () => now }, requestAnimationFrame: (fn) => frames.push(fn), setTimeout: (fn) => fn() }, { filename: 'look.js' });
  const el = { isConnected: true, matches: () => disabled, getAttribute: (k) => attrs[k] || null, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; },
    style: { setProperty: (k, v) => { style[k] = v; } }, addEventListener: add(heard), getBoundingClientRect: () => ({ left: 0, right: 200, top: 0, bottom: 48 }) };
  window.SCLOOK.hold(el, () => said.push('done'), () => said.push('asked'));
  const send = (type, e = {}) => { const ev = { type, button: 0, isPrimary: true, width: 30, height: 30, pressure: 0.5, pointerType: 'touch', clientX: 100, clientY: 20, preventDefault() {}, stopPropagation() {}, ...e }; [...(onDoc[type] || []), ...(heard[type] || [])].forEach((fn) => fn(ev)); };
  const pass = (ms) => { for (const end = now + ms; now < end;) { now = Math.min(end, now + 16); const due = frames; frames = []; due.forEach((fn) => fn()); } };
  return { send, pass, said, el, held: () => 'data-lk-held' in attrs, fill: () => Number(style['--lk-p'] || 0), turnOff: () => { disabled = true; } };
}

test('SCLOOK.hold: held to the end it is done, once; let go, slid off or scrolled away early, nothing is (step 47)', () => {
  const h = holding();
  h.send('pointerdown'); h.pass(450);
  assert.ok(h.held() && Math.abs(h.fill() - 0.5) < 0.03, `half way: ${h.fill()}`);
  h.pass(470);
  assert.deepEqual(h.said, ['done']);
  h.send('pointerup'); h.send('click'); h.pass(2000);
  assert.deepEqual(h.said, ['done'], 'the finger coming up, and its click, do nothing more');
  for (const [why, end] of [['let go', 'pointerup'], ['left', 'pointerleave'], ['a scroll took it', 'pointercancel'], ['the window went', 'blur']]) {
    const one = holding();
    one.send('pointerdown'); one.pass(880); one.send(end);
    assert.ok(!one.held() && one.fill() === 0, why);
    one.pass(2000);
    if (end === 'pointerup') one.send('click');
    assert.deepEqual(one.said, end === 'pointerup' ? ['asked'] : [], why);
  }
  const slid = holding();
  slid.send('pointerdown'); slid.pass(300); slid.send('pointermove', { clientX: 260 }); slid.pass(2000);
  assert.deepEqual(slid.said, []);
});

test('SCLOOK.hold: the click a short press leaves says nothing; a click nobody held asks; a key holds; a control that is off does not (step 47)', () => {
  const short = holding();
  short.send('pointerdown'); short.pass(200); short.send('pointerup'); short.send('click');
  assert.deepEqual(short.said, [], 'a tap');
  // What VoiceOver sends before its click (no size), then TalkBack (a mouse with no pressure).
  for (const by of [{ width: 0, height: 0 }, { pointerType: 'mouse', pressure: 0 }]) {
    const reader = holding();
    reader.pass(1000); reader.send('pointerdown', by); reader.pass(50); assert.ok(!reader.held()); reader.send('pointerup', by); reader.send('click');
    assert.deepEqual(reader.said, ['asked']);
  }
  const key = holding();
  key.send('keydown', { key: ' ' }); key.pass(500); assert.ok(key.held()); key.send('keydown', { key: ' ', repeat: true }); key.pass(420);
  assert.deepEqual(key.said, ['done']);
  const early = holding();
  early.send('keydown', { key: 'Enter' }); early.pass(500); early.send('keyup', { key: 'Enter' }); early.pass(2000);
  assert.deepEqual(early.said, []);
  const off = holding();
  off.turnOff(); off.send('pointerdown'); off.pass(2000); off.send('click');
  assert.deepEqual(off.said, []);
});

test('SCLOOK: a slider\'s fill is its value\'s share of the range', () => {
  assert.equal(L.pure.share(70, 0, 120), 58.33);
  assert.equal(L.pure.share('5', '0', '10'), 50);
  assert.equal(L.pure.share(-3, 0, 10), 0);
  assert.equal(L.pure.share(12, 0, 10), 100);
  assert.equal(L.pure.share(5, 10, 10), 0, 'an empty range');
  assert.equal(L.pure.share('x', 0, 10), 0);
});

test('SCLOOK: a tooltip centred on its control is moved only as far as keeps it on the screen, 8 px in', () => {
  assert.equal(L.pure.tipShift(100, 200, 390), 0, 'it fits: it stays centred');
  assert.equal(L.pure.tipShift(-62, 200, 390), 70, 'past the left: 8 px from it');
  assert.equal(L.pure.tipShift(200, 220, 390), -38, 'past the right');
  assert.equal(L.pure.tipShift(20, 400, 390), -12, 'wider than the screen: its start is what shows');
});

// ---------------------------------------------------------------- look.css
// The kit is two files from step 45: the parts a public page draws, and public/admin/kit.css, the portal's own. What is
// asked of the kit is asked of both, in the order the portal links them.
const KIT = ['public/look.css', 'public/admin/kit.css'];
const css = KIT.map(read).join('\n');
const rules = (text) => [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

test('look.css: glass only on controls, never on a panel, a raised card, a well or a photo', () => {
  const CONTROLS = ['.lk-clear', '.lk-search', '.lk-word', '.lk-seg', '.lk-caption', '.lk-dock', '.lk-tabbar', '.lk-toast', '.lk-alert', '.lk-sheet', '.lk-confirm', '.lk-icon',
    // Step 44: a pill with no blur of its own, and the hero's card, the one card that is glass.
    '.lk-flat', '.lk-glass',
    // Step 44: the windows, the glass header of an opaque one, and a viewer's buttons and words, solid on black.
    '.lk-window', '.lk-head', '.lk-viewer .lk-icon', '.lk-viewer-l',
    '.lk-reveal-b[aria-pressed="true"]'];
  const glassy = rules(css).filter((r) => /backdrop-filter:\s*var|background-color:\s*var\(--glass(-solid)?\)|--glass-depth\)/.test(r.body));
  assert.ok(glassy.length >= 3, 'the recipe is there');
  // Behind a modal window the same controls are solid (step 44): one rule names them all, and nothing else.
  const behind = glassy.findIndex((r) => r.sel.startsWith(':root:has(dialog:modal,.lk-scrim:not([hidden])) :is('));
  assert.ok(behind >= 0, 'the glass behind a window is solid');
  for (const one of /:is\(([^)]*)\)/.exec(glassy.splice(behind, 1)[0].sel)[1].split(',')) assert.ok(CONTROLS.some((c) => c === one || c.startsWith(one + ':') || c.startsWith(one + '[')), `${one} is a control`);
  for (const r of glassy) {
    for (const sel of r.sel.split(',').map((s) => s.trim())) {
      assert.ok(CONTROLS.some((c) => sel === c || sel.startsWith(c + ':') || sel.startsWith(c + '::')), `${sel} is a control`);
    }
  }
  for (const r of rules(css)) {
    if (/\.lk-(panel|raised|well|media|table)\b/.test(r.sel)) assert.doesNotMatch(r.body, /backdrop-filter|--glass\b/, `${r.sel} stays opaque`);
  }
});

test('look.css: every motion is a spring; reduced motion and Motion off build no sheen', () => {
  const bodies = rules(css).map((r) => r.body).join(';');
  for (const m of bodies.matchAll(/(?:transition|animation)(?:-timing-function)?:([^;]+)/g)) {
    const v = m[1];
    if (/^\s*none/.test(v) || /^\s*lk-sheen 5s linear/.test(v) || /^\s*lk-turn/.test(v)) continue;
    assert.match(v, /var\(--spring(-fx)?\)/, `a spring: ${v.trim()}`);
  }
  assert.match(css, /--spring:linear\(0,\.0267,/);
  assert.match(css, /--spring-fx:linear\(0,\.0576,/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\s*\.lk-sun::after\{content:none\}/);
  assert.match(css, /html\[data-motion=off\] \.lk-sun::after\{content:none\}/);
  assert.match(css, /animation:lk-sheen 5s linear 1\.2s infinite/, 'the sheen every 5 s, after 1.2 s');
});

test('look.css: the ground is the drift\'s still picture, as a mask, behind everything, never printed', () => {
  assert.match(css, /body::before,\.lk-ground::before\{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;opacity:var\(--drift\);/);
  assert.match(css, /background:linear-gradient\(142deg,var\(--water-coral\),var\(--tide\)\);/, 'the particles\' two colours');
  assert.match(css, /-webkit-mask:url\(\/look\/drift\.webp\) 0 0\/512px 512px repeat;mask:url\(\/look\/drift\.webp\) 0 0\/512px 512px repeat/);
  assert.match(css, /html\[data-water=off\] body::before\{display:none\}/, 'Particle water off: no still picture either');
  assert.match(css, /@media print\{\s*body::before,\.lk-ground::before\{display:none\}/);
  // A section's ground is under the one fixed layer (step 46): its colour is an element of its own, below the field. It is
  // flat behind the words: the last step of the blend is inside the top padding.
  assert.match(css, /\.lk-band\{position:absolute;inset:0;z-index:-2;background:var\(--eve\)\}/);
  const blend = /\.lk-band::before\{content:"";position:absolute;inset:0 0 auto;height:var\(--sec-t\);\s*background:linear-gradient\((.*)\)\}/.exec(css);
  assert.ok(blend, 'the blend');
  assert.match(blend[1], /^var\(--eve-up\),/, 'it starts on the stop above');
  assert.match(blend[1], /,var\(--eve\) 90%$/, 'and is its own before the words begin');
  assert.doesNotMatch(css, /lk-alt/);
});

test('drift.webp: 512 px, see-through, at most 20 KB; the tide tile it replaced is gone (step 45)', () => {
  const file = readFileSync(new URL('../public/look/drift.webp', import.meta.url));
  assert.ok(file.length <= 20 * 1024, `${file.length} bytes`);
  assert.equal(file.toString('latin1', 0, 4) + file.toString('latin1', 8, 12), 'RIFFWEBP');
  const at = file.indexOf('VP8L');
  assert.ok(at > 0, 'packed without loss');
  const bits = file.readUInt32LE(at + 9); // after the chunk's name, its length and the signature byte
  assert.deepEqual([(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1, (bits >> 28) & 1], [512, 512, 1], 'width, height, alpha');
  assert.equal(existsSync(new URL('../public/look/tide.svg', import.meta.url)), false);
});

test('nothing bright passes behind words: words on the bare ground lay a patch of it; what has a fill turns the patch off', () => {
  assert.match(css, /:where\(h1,h2,h3,h4,p,[^{}]*\)\{background:var\(--quiet\);box-shadow:var\(--soft\) var\(--quiet\)\}/, 'no weight, so any rule of a part\'s own wins');
  assert.match(css, /body,\.lk-ground\{--ground:var\(--bg\)\}\s*\.lk-eve\{--ground:var\(--eve\)\}\s*body,\.lk-ground,\.lk-eve\{--quiet:color-mix\(in oklab,var\(--ground\) 91%,transparent\);--quiet-w:fit-content\}/, 'a patch is its own ground\'s colour');
  assert.match(css, /:where\(h2,h3,h4,\.lk-kicker\)\{width:var\(--quiet-w\)\}/, 'a heading\'s patch is as wide as its words');
  const off = rules(css).filter((r) => r.body.includes('--quiet:transparent')).map((r) => r.sel).join(',').split(',');
  for (const part of ['dialog', '.lk-panel', '.lk-raised', '.lk-well', '.lk-glass', '.lk-window-b']) assert.ok(off.includes(part), part);
  // What turns the patch off gives a heading its column back, or a centred title in a window would stand at the left.
  for (const f of ['public/look.css', 'public/ui.css', 'public/sections.css', 'public/gallery/gallery.css', 'public/pay/pay.css', 'public/admin/kit.css', 'public/admin/admin.css', 'public/admin/editor.css', 'public/admin/payments.css', 'site/templates/home.html']) {
    assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /--quiet:transparent(?!;--quiet-w:auto)/, f);
  }
});

test('look.css: a line, mark or icon that is a state\'s only sign is --coral-text, never --coral', () => {
  // --coral is for fills with their own words on them; on Sunrise's light grounds it is about 2.1 to 2.5:1 (docs/look.md).
  const state = rules(css).filter((r) => /\[aria-(selected|current|pressed|checked)|:checked/.test(r.sel));
  assert.ok(state.length >= 5, 'the chosen states are there');
  for (const r of state) {
    if (/^\.lk-pick:/.test(r.sel)) continue; // the photo picked has its tick (lk-pick-ck): the ring is not its only sign
    for (const d of r.body.split(';')) {
      const at = d.indexOf(':');
      const prop = d.slice(0, at).trim();
      if (/^(box-shadow|border[\w-]*|outline[\w-]*|color|fill|stroke|text-decoration[\w-]*)$/.test(prop)) {
        assert.doesNotMatch(d.slice(at + 1), /var\(--coral\)/, `${r.sel}: its ${prop} marks a state, so --coral-text`);
      }
    }
  }
  assert.match(css, /\.lk-tabs>\[aria-selected=true\],\.lk-tabs>\[aria-current\]:not\(\[aria-current=false\]\)\{color:var\(--ink\);box-shadow:inset 0 -2px 0 var\(--coral-text\)\}/);
});

test('look.css: no shadow in High contrast: every blurred drop is --shadow or drawn at --glass-fx', () => {
  // A box-shadow's layers, split at the commas outside brackets.
  const layers = (v) => {
    const out = [];
    let depth = 0;
    let cur = '';
    for (const ch of v) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    return cur.trim() ? [...out, cur.trim()] : out;
  };
  let drops = 0;
  for (const r of rules(css)) {
    for (const d of r.body.split(';')) {
      const at = d.indexOf(':');
      if (!/^(box-shadow|--depth-[\w-]+|--glass-depth)$/.test(d.slice(0, at).trim())) continue;
      for (const layer of layers(d.slice(at + 1))) {
        if (/^inset\b/.test(layer)) continue;
        // --shadow is transparent in High contrast, and --glass-fx is 0 there; the depth tokens are built from --shadow.
        if (/var\(--shadow\)|var\(--glass-fx\)|var\(--(depth-[\w-]+|glass-depth)\)/.test(layer)) { drops++; continue; }
        const blur = /^(-?[\d.]+(?:px)?)\s+(-?[\d.]+(?:px)?)(?:\s+(-?[\d.]+)(?:px)?)?/.exec(layer)?.[3];
        assert.ok(!blur || Number(blur) === 0, `${r.sel}: a blurred drop that High contrast would keep: ${layer}`);
      }
    }
  }
  assert.ok(drops >= 6, 'the drops are there');
  assert.match(css, /0 calc\(18px \* var\(--glass-fx\)\) calc\(28px \* var\(--glass-fx\)\) calc\(-12px \* var\(--glass-fx\)\) color-mix\(in oklab,var\(--coral\) 60%,transparent\)/, 'the Sun\'s glow');
});

test('look.css: no style here needs an inline style or a font that is not the site\'s', () => {
  assert.doesNotMatch(css, /@import|url\((?!\/look\/drift\.webp\))/, 'the still picture is the only file it names');
  assert.doesNotMatch(css, /font-family:(?!var\(--font-[db]\))|font:[^;]*?(Arial|Helvetica|serif)/);
});

// ---------------------------------------------------------------- the portal's own set
function fakeStorage(values = {}, { refuse = false } = {}) {
  const data = { ...values };
  return {
    getItem(k) { if (refuse) throw new Error('SecurityError'); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k, v) { if (refuse) throw new Error('QuotaExceededError'); data[k] = String(v); },
    data,
  };
}
// The set script in a page that has only a <head>: what it writes before the stylesheets, and the attributes it sets.
function loadSet({ storage, dpl = null, refuseStorage = false } = {}) {
  const written = [];
  const attrs = {};
  const metas = { 'meta[name="sc-dpl"]': dpl ? { getAttribute: () => dpl } : null, 'meta[name="theme-color"]': { content: '#0F1423', setAttribute(k, v) { this[k] = v; } } };
  const document = {
    readyState: 'loading',
    write: (s) => written.push(s),
    documentElement: { setAttribute: (k, v) => { attrs[k] = v; } },
    querySelector: (q) => metas[q] || null,
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const window = {};
  Object.defineProperty(window, 'localStorage', { get() { if (refuseStorage) throw new Error('SecurityError'); return storage; } });
  vm.runInNewContext(read('public/admin/set.js'), { window, document }, { filename: 'set.js' });
  return { S: window.SCSET, written, attrs, themeColor: metas['meta[name="theme-color"]'].content };
}

test('portal colours: the list is themes.js\'s, Dusk first', () => {
  const { S } = loadSet({ storage: fakeStorage() });
  assert.deepEqual(plain(S.LIST), THEME_LIST.map((t) => ({ id: t.id, name: t.name, line: t.line, swatches: t.swatches.map((s) => s.color), theme_color: t.theme_color, stylesheet: t.stylesheet })));
  assert.equal(S.KEY, 'sc-portal-set');
  assert.equal(S.NOTE, 'This changes how the portal looks on this browser only. The site keeps its own colours.');
});

test('portal colours: a stored set is written in before the stylesheets, tagged with the deployment', () => {
  const { S, written, attrs, themeColor } = loadSet({ storage: fakeStorage({ 'sc-portal-set': 'sunrise' }), dpl: 'dpl_abc123' });
  assert.equal(S.current, 'sunrise');
  assert.deepEqual(written, ['<link rel="stylesheet" href="/themes/sunrise.css?dpl=dpl_abc123&amp;sc-dpl=dpl_abc123" data-portal-set="sunrise">']);
  assert.equal(attrs['data-portal-set'], 'sunrise');
  assert.equal(themeColor, '#F5EFE7', 'the browser\'s bar in the set\'s ground');
  assert.equal(S.href('graphite', null), '/themes/graphite.css');
  assert.equal(S.href('graphite', 'x"><script>'), '/themes/graphite.css', 'a strange deployment id is left out');
  assert.equal(S.href('dusk', 'dpl_1'), null, 'Dusk has no file');
});

test('portal colours: nothing stored, an unknown value or a refusing browser is Dusk, with nothing written', () => {
  for (const [what, opts] of [
    ['nothing stored', { storage: fakeStorage() }],
    ['an unknown set', { storage: fakeStorage({ 'sc-portal-set': 'blue-hour' }) }],
    ['a value that is not a set', { storage: fakeStorage({ 'sc-portal-set': '<b>' }) }],
    ['storage that throws', { storage: fakeStorage({ 'sc-portal-set': 'sunrise' }, { refuse: true }) }],
    ['no storage at all', { refuseStorage: true }],
  ]) {
    const { S, written, attrs, themeColor } = loadSet(opts);
    assert.equal(S.current, 'dusk', what);
    assert.deepEqual(written, [], `${what}: nothing written`);
    assert.equal(attrs['data-portal-set'], 'dusk');
    assert.equal(themeColor, '#0F1423');
  }
  const { S } = loadSet({ storage: fakeStorage() });
  assert.equal(S.read(null), 'dusk');
  assert.equal(S.read({ getItem: () => 'high-contrast' }), 'high-contrast');
  assert.equal(S.read({ getItem: () => { throw new Error('no'); } }), 'dusk');
});

// Step 44, one kit: what the table in docs/look.md names is in look.css, and on the kit page.
test('every kit part docs/look.md names is drawn by the kit\'s CSS and shown on the kit page', () => {
  const doc = read('docs/look.md'), page = read('scripts/kit-page.mjs');
  const rows = doc.slice(doc.indexOf('\n## The kit\n'), doc.indexOf('\n## SCLOOK')).split('\n').filter((l) => /^\| .*\| `/.test(l));
  assert.ok(rows.length >= 44, `${rows.length} rows`);
  // Not on the page as they are written: what look.js or a screen's own state sets, and what is fixed to the screen's edges.
  const ELSEWHERE = ['lk-say', 'lk-done-words', 'lk-words', 'lk-more-start', 'lk-more-end', 'lk-bad', 'lk-scrim', 'lk-bottom', 'lk-full', 'lk-hit'];
  for (const row of rows) {
    for (const name of new Set([...row.matchAll(/\blk-[a-z0-9-]+/g)].map((m) => m[0]))) {
      if (!['lk-say', 'lk-done-words', 'lk-words'].includes(name)) assert.match(css, new RegExp(`\\.${name}(?![\\w-])`), `${name} is in the kit's CSS`);
      if (!ELSEWHERE.includes(name)) assert.match(page, new RegExp(`\\b${name}(?![\\w-])`), `${name} is on the kit page`);
    }
  }
});

test('SCLOOK: a row that scrolls sideways says at which edge there is more', () => {
  assert.deepEqual(plain(L.pure.more(0, 500, 300)), { start: false, end: true });
  assert.deepEqual(plain(L.pure.more(100, 500, 300)), { start: true, end: true });
  assert.deepEqual(plain(L.pure.more(200, 500, 300)), { start: true, end: false });
  assert.deepEqual(plain(L.pure.more(0, 300, 300)), { start: false, end: false }, 'the whole row is in view');
});

// Step 47, three ranks of button: Ink went into the Ledge and the start-line cut into the Ledge or a link with its arrow.
test('three ranks of button: the names Ink and cut had may not come back', () => {
  const files = [...readdirSync(new URL('../public', import.meta.url), { recursive: true }).map((f) => `public/${f}`), ...listed('site/templates'), ...listed('lib'),
    'api/page.js', 'scripts/kit-page.mjs', 'docs/look.md', 'e2e/look/verdicts.js'].filter((f) => /\.(js|mjs|css|html|md)$/.test(f) && !f.includes('/vendor/'));
  assert.ok(files.length > 100, `${files.length} files`);
  assert.deepEqual(files.filter((f) => /\blk-(ink|cut)(?![\w-])/.test(read(f))), []);
  // A button names one rank, whole: a rank picked at the moment it is drawn is still one of the three.
  for (const f of files.filter((x) => /\.(js|html)$/.test(x))) {
    for (const [, cls] of read(f).matchAll(/["'](lk-btn [^"']*)["']/g)) {
      const ranks = cls.split(/\s+/).filter((c) => ['lk-sun', 'lk-clear', 'lk-ledge'].includes(c));
      assert.ok(ranks.length === 1 || cls.endsWith(' '), `${f}: "${cls}" has ${ranks.length} ranks`);
    }
  }
});

// Step 45, the kit in two files: public/admin/kit.css holds the parts no public page draws. Decided by what the public
// side writes (its templates, its scripts, and the server's renderer), never by a part's name.
const listed = (dir) => readdirSync(new URL('../' + dir, import.meta.url), { recursive: true }).map((f) => `${dir}/${String(f).replaceAll('\\', '/')}`);
const PUBLIC_SIDE = [...listed('site/templates').filter((f) => f.endsWith('.html') && !f.endsWith('/admin.html')),
  ...listed('public').filter((f) => f.endsWith('.js') && !f.startsWith('public/admin/')), ...listed('lib/site').filter((f) => f.endsWith('.js')), 'api/page.js'];
// Comments out, but not the renderer's own marks (<!--sc:...-->), which hold nothing of the kit's.
const written = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '');
// SCLOOK (public/look.js) serves both layers: the classes it only looks for are written by whoever draws them.
const FOUND_BY_SCLOOK = new Set(['lk-fade', 'lk-more-start', 'lk-more-end', 'lk-confirm', 'lk-confirm-knob']);
const PUBLIC_CLASSES = new Set(PUBLIC_SIDE.flatMap((f) => [...written(f).matchAll(/(?<![\w-])lk-[a-z0-9-]*/g)].map((m) => [f, m[0]]))
  .filter(([f, c]) => !(f === 'public/look.js' && FOUND_BY_SCLOOK.has(c))).map(([, c]) => c));

/** What a selector asks for, one list of classes for each way :is() and :where() can go; :not() asks for nothing. */
function asks(selector) {
  const sel = selector.replace(/:not\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, '');
  const at = /:(is|where|has)\(/.exec(sel);
  if (!at) return [[...sel.matchAll(/\.([\w-]+)/g)].map((m) => m[1])];
  let depth = 0, end = at.index + at[0].length - 1;
  const from = end;
  for (; end < sel.length; end++) { if (sel[end] === '(') depth++; if (sel[end] === ')' && --depth === 0) break; }
  return splitList(sel.slice(from + 1, end)).flatMap((one) => asks(`${sel.slice(0, at.index)} ${one} ${sel.slice(end + 1)}`));
}
function splitList(text) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of text) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { out.push(cur); cur = ''; } else cur += ch; }
  return [...out, cur];
}
/** The kit's classes in each way a rule can match, that no public page writes. */
const missing = (sel) => splitList(sel).flatMap(asks).map((c) => c.filter((x) => x.startsWith('lk-') && !PUBLIC_CLASSES.has(x)));

test('the kit in two files: a public page writes no class that only the portal\'s kit.css draws', () => {
  assert.ok(PUBLIC_SIDE.length >= 40 && PUBLIC_CLASSES.has('lk-raised'), 'the public side is read');
  const reached = rules(read('public/admin/kit.css')).filter((r) => !/^(from|to|[\d.]+%)$/.test(r.sel) && missing(r.sel).some((m) => m.length === 0)).map((r) => r.sel);
  assert.deepEqual(reached, [], 'these rules would draw something on a public page, which never loads kit.css: move them to look.css');
  // A name joined from parts would pass unseen: every lk- the public side writes is a whole class of the kit's.
  const known = new Set([...css.matchAll(/\.(lk-[a-z0-9-]+)/g)].map((m) => m[1]));
  // An event's name and the tokens SCLOOK sets (--lk-x) are no classes; the word before "lk-" tells the last.
  assert.deepEqual([...PUBLIC_CLASSES].filter((c) => !known.has(c)), []);
});

test('the kit in two files: look.css keeps no part that no public page draws', () => {
  const idle = rules(read('public/look.css')).filter((r) => r.sel.includes('.lk-') && missing(r.sel).every((m) => m.length > 0)).map((r) => r.sel);
  assert.deepEqual(idle, ['.lk-alert,.lk-sheet'], 'only the blur of 14 px, which stays with the one recipe of the glass');
  for (const page of ['home', 'gallery', 'pay']) assert.doesNotMatch(read(`site/templates/${page}.html`), /kit\.css/, `${page} loads look.css alone`);
  const links = [...read('site/templates/admin.html').matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
  assert.equal(links[links.indexOf('/look.css') + 1], '/admin/kit.css', 'the portal links it straight after look.css');
});
