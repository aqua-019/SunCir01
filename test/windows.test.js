// The windows in the 0.6 look (step 31): ui.js's pure parts, read out of the file (they run inside the page's
// closure), and the few rules of the windows' markup the journeys cannot see at a glance.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ui = read('public/ui.js');

function loadRail() {
  const src = /function railSteps\(step, total\) \{.*\}\n/.exec(ui);
  assert.ok(src, 'ui.js has railSteps');
  return vm.runInNewContext(src[0] + '; railSteps');
}

test('the progress row: the steps before the current one are done, the current one now, the rest next', () => {
  const rail = loadRail();
  assert.deepEqual([...rail(0, 4)], ['now', 'next', 'next', 'next'], 'step 1');
  assert.deepEqual([...rail(1, 4)], ['done', 'now', 'next', 'next'], 'step 2');
  assert.deepEqual([...rail(2, 4)], ['done', 'done', 'now', 'next'], 'step 3');
  assert.deepEqual([...rail(3, 4)], ['done', 'done', 'done', 'now'], 'step 4');
  assert.equal(rail(2, 4).filter((s) => s === 'now').length, 1, 'one current step');
});

test('the progress row carries its words, not colour alone: a number or a tick, the step\'s word, and "Step n of 4"', () => {
  const html = /function railHtml\(s\) \{[\s\S]*?\n {2}\}\n/.exec(ui)[0];
  assert.match(html, /\(st === 'done' \? I\.check : i \+ 1\)/, 'a done step shows a tick, the others their number');
  assert.match(html, /stepTitle\(i\)/, 'each segment names its step');
  assert.match(html, /T\('signup\.rail', \{ n: s \+ 1, total: 4 \}\)/, 'the counter is always there');
});

test('a window\'s footer puts the Clear glass button first and the Sun last', () => {
  assert.match(ui, /var BTN2 = 'lk-btn lk-clear lk-48', BTN1 = 'lk-btn lk-sun lk-48';/);
  const footers = ui.match(/<footer class="lk-window-f dlg-f">[^\n]*/g) || [];
  assert.ok(footers.length >= 6, 'sign-up, done, photo, waitlist, contact and their done screens');
  for (const f of footers.filter((x) => x.includes('BTN1'))) {
    const two = f.indexOf('BTN2'), one = f.indexOf('BTN1');
    if (two >= 0) assert.ok(two < one, 'Clear glass before the Sun: ' + f.slice(0, 90));
  }
  assert.doesNotMatch(ui, /<footer class="lk-window-f dlg-f">[^\n]*class="btn/, 'no window keeps the old buttons');
});

test('the toast is the kit\'s, one at a time, for four seconds (D3685)', () => {
  const toast = /function toast\(msg, kind\) \{[\s\S]*?\n {2}\}\n/.exec(ui)[0];
  assert.match(toast, /class="sc-toast lk-toast lk-bottom" role="status" aria-live="polite"/);
  assert.match(toast, /, 4000\);/);
  assert.match(toast, /lk-toast-i/);
});

test('an error stands under the control it is about, and marks it', () => {
  const err = /function errAt\(root, sel, msg\) \{[\s\S]*?\n {2}\}\n/.exec(ui)[0];
  assert.match(err, /role="alert"/);
  assert.match(err, /I\.alert/);
  assert.match(err, /aria-invalid/);
  assert.match(err, /aria-describedby/);
  assert.doesNotMatch(ui, /<p class="err" role="alert" hidden><\/p>' \+\n\s+field\('(wl|ct)-/, 'the waitlist and message forms no longer open with an empty error');
});
