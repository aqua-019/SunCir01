// Step 20: the particle water steps down on a device that cannot keep up (public/shore.js). The frames of the first 2
// seconds of play are timed; a median over 25 ms halves the particles, then 2 more seconds over 25 ms set the pixel
// ratio to 1. At most two steps, never back up. The frame times are passed in here; shore.js runs in a context of its
// own, as the browser runs it, with nothing mounted.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../public/shore.js', import.meta.url), 'utf8');
function shore() {
  const window = {};
  vm.runInNewContext(SRC, { window });
  return window.SCShore;
}

// Frames of `ms` each until `total` ms have gone by; what the stepper answered, in order, without the nulls.
function feed(s, ms, total) {
  const out = [];
  for (let t = 0; t < total; t += ms) { const step = s.frame(ms); if (step) out.push(step); }
  return out;
}

test('a device that keeps up is never touched, and is no longer watched after its first 2 seconds', () => {
  const s = shore().stepper();
  assert.deepEqual(feed(s, 16.7, 2000), []);
  assert.equal(s.done(), true);
  assert.deepEqual(feed(s, 200, 10000), [], 'a slow patch later changes nothing');
  assert.equal(s.steps(), 0);
});

test('a slow device: half the particles first, then a pixel ratio of 1, then nothing more', () => {
  const s = shore().stepper();
  for (let i = 0; i < 49; i++) assert.equal(s.frame(40), null, 'nothing before 2 seconds have gone by');
  assert.equal(s.frame(40), 'half', 'the 50th frame of 40 ms ends the first 2 seconds');
  assert.equal(s.steps(), 1);
  assert.deepEqual(feed(s, 40, 2000), ['dpr']);
  assert.equal(s.steps(), 2);
  assert.equal(s.done(), true);
  assert.deepEqual(feed(s, 100, 20000), [], 'at most two steps');
});

test('it never steps back up: fast after the first step ends the watch', () => {
  const s = shore().stepper();
  assert.deepEqual(feed(s, 50, 2000), ['half']);
  assert.deepEqual(feed(s, 16, 2000), []);
  assert.equal(s.done(), true);
  assert.equal(s.steps(), 1);
  assert.deepEqual(feed(s, 80, 4000), []);
});

test('the median decides: a few long frames do not step down, 25 ms itself does not, just over does', () => {
  let s = shore().stepper();
  const times = [...Array(110).fill(16), ...Array(10).fill(300)]; // 4.8 s by the clock, but a median of 16 ms
  const steps = times.map((t) => s.frame(t)).filter(Boolean);
  assert.deepEqual(steps, []);
  s = shore().stepper();
  assert.deepEqual(feed(s, 25, 2000), []);
  s = shore().stepper();
  assert.deepEqual(feed(s, 25.5, 2000), ['half']);
  // an even count takes the middle two: [20, 20, 30, 30, ...] has a median of 25, so no step
  s = shore().stepper();
  const even = [];
  for (let i = 0; i < 80; i++) even.push(i % 2 ? 30 : 20);
  assert.deepEqual(even.map((t) => s.frame(t)).filter(Boolean), []);
});

test('each stepper is its own: two mounts do not share a watch', () => {
  const S = shore();
  const a = S.stepper(), b = S.stepper();
  assert.deepEqual(feed(a, 40, 2000), ['half']);
  assert.equal(b.steps(), 0);
  assert.deepEqual(feed(b, 16, 2000), []);
});

test('shore.js: reduced motion builds at once with one still frame; with motion the build waits; the draw loop feeds the stepper', () => {
  assert.match(SRC, /if \(reduce\) \{ build\(canvas, o, api, true\); return api; \}/);
  assert.match(SRC, /whenIdle\(function \(\) \{\n\s+build\(canvas, o, api, false\);/);
  assert.match(SRC, /var step = watch\.frame\(took\);/);
  assert.match(SRC, /if \(step === 'half'\) n = Math\.round\(n \/ 2\); else dprMax = 1; layout\(\);/);
  assert.doesNotMatch(SRC, /console\.(log|info|warn)\(/, 'nothing is logged');
  assert.doesNotMatch(SRC, /ema > 50/, 'the old safety valve is gone');
});

// ---------------------------------------------------------------- step 45: the drift, and the one rule for both fields
const PAGE = { paused: false, hidden: false, open: false, still: 0, hero: false };

test('one field at a time: the hero\'s while the hero is on the screen, the drift after it, never both', () => {
  const { field } = shore();
  assert.equal(field({ ...PAGE, hero: true }), 'hero');
  assert.equal(field(PAGE), 'drift');
});

test('nothing is drawn while the visitor paused them, the tab is hidden, a window is open or the page has stood still for 20 seconds', () => {
  const { field } = shore();
  for (const hero of [true, false]) {
    for (const why of [{ paused: true }, { hidden: true }, { open: true }, { still: 20000 }, { still: 3600000 }]) assert.equal(field({ ...PAGE, hero, ...why }), '', JSON.stringify({ hero, ...why }));
    assert.notEqual(field({ ...PAGE, hero, still: 19999 }), '', 'not before 20 seconds; moving puts it back to 0');
  }
});

test('the drift steps down as the hero does, then stops at the still picture; the hero\'s own two steps are as they were', () => {
  const s = shore().stepper(['half', 'dpr', 'still']);
  assert.deepEqual(feed(s, 40, 2000), ['half']);
  assert.deepEqual(feed(s, 40, 2000), ['dpr']);
  assert.deepEqual(feed(s, 40, 2000), ['still']);
  assert.equal(s.done(), true);
  assert.deepEqual(feed(shore().stepper(), 40, 20000), ['half', 'dpr']);
  assert.match(SRC, /steps: STEPS\.concat\('still'\)/);
  assert.match(SRC, /if \(step === 'still'\) \{ api\.pause\(\); o\.onLost\(\); return; \}/);
});

test('the drift\'s numbers are depth.md\'s, and the shader is written from them', () => {
  const { DRIFT: D } = shore();
  assert.deepEqual([D.COUNT, D.PHONE], [240000, 60000]);
  assert.deepEqual([D.POWER, 1 + D.SIZE1], [2.6, 3.3], 'sizes 1 to 3.3 px, by a power of 2.6');
  assert.deepEqual([D.ALPHA0, +(D.ALPHA0 + D.ALPHA1).toFixed(2)], [.1, .72], 'alpha by size');
  assert.deepEqual([D.NEAR0, +(D.NEAR0 + D.NEAR1).toFixed(2)], [.22, 1.17], 'and by how near a tide line');
  assert.ok(1 / (D.SPEED0 + D.SPEED1) >= 120, 'a point crosses the screen in two minutes or more');
  const depth = readFileSync(new URL('../docs/design/0.8/depth.md', import.meta.url), 'utf8');
  assert.match(depth, /240,000 on a computer, 60,000 on a phone/);
  assert.match(depth, /alpha \.10 to \.72 by size, times \.22 to 1\.17 by how near a point is to a tide line, times \.55/);
  for (const k of Object.keys(D)) if (!/^(COUNT|PHONE)$/.test(k)) assert.match(SRC, new RegExp(`'[^\\n]*\\b${k}\\b[^\\n]*',?`), `${k} is in the shader`);
});

test('the still picture is made from the same numbers, whole at its edges', async () => {
  const { tile, alpha } = await import('../scripts/drift-tile.mjs');
  const a = tile(), levels = new Set(alpha(a));
  assert.equal(a.length, 512 * 512);
  assert.equal(levels.size, 3, 'nothing, and two strengths');
  const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length;
  const row = (y) => mean(a.slice(y * 512, y * 512 + 512)), all = mean(a);
  assert.ok(all > .05 && all < .09, `how much is covered: ${all}`);
  assert.ok(Math.abs(row(0) - row(511)) < .04, 'the last row meets the first');
});
