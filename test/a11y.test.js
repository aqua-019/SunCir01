// Step 21: the accessibility problems e2e/a11y/known.json recorded from step 10 are fixed, and the file is empty. Here,
// without a browser: the file is empty and the axe check still reads it; the home page's facts are a dl of dt and dd
// pairs only, with the Register button after it; the results board's scrollers take the keyboard and have a name; the
// sign-up review puts each Change button inside its dd; and the portal's two buttons axe flagged are named with their
// visible words first. The journeys (e2e/journeys/public-a11y.spec.js) check the same in the browser, and axe every view.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('known.json lists no problem, and the axe check still reads it', () => {
  const known = JSON.parse(read('e2e/a11y/known.json'));
  assert.deepEqual(known.problems, []);
  assert.ok(known.about);
  const axe = read('e2e/a11y/axe.spec.js');
  assert.match(axe, /readFileSync\(new URL\('\.\/known\.json', import\.meta\.url\), 'utf8'\)\)\.problems/);
  assert.match(axe, /const GATED = \['serious', 'critical'\]/);
  assert.match(axe, /KNOWN\.find\(/);
});

test('the top\'s facts are a dl of dt and dd pairs, with the Register button after it', () => {
  const html = render(defaultDocument(), 'home', { templates: loadTemplates() });
  const board = /<div class="board"[^>]*>([\s\S]*?)<\/section>/.exec(html)[1];
  const dl = /<dl>([\s\S]*?)<\/dl>/.exec(board)[1];
  const groups = [...dl.matchAll(/<div[^>]*>([\s\S]*?)<\/div>/g)].map((m) => m[1]);
  assert.equal(groups.length, 5);
  for (const g of groups) assert.match(g, /^<dt>[^<]*<\/dt><dd[^>]*>[^<]*<\/dd>$/, g);
  assert.equal(dl.replace(/<div[^>]*>[\s\S]*?<\/div>/g, '').trim(), '', 'nothing in the dl but its groups');
  assert.doesNotMatch(dl, /<button/);
  // Step 28: the button says the header's Register; See the board waits, hidden, for step 29's glass button.
  assert.match(board, /<\/dl>\s*<div class="b-go" data-sc-feat><button class="btn" data-sc-open="reg" data-ev="dec19">Register<\/button><!--[^>]*--><span hidden>See the board<\/span><\/div>/);
});

test('the results board\'s scrollers are in the tab order and named: the standings by their heading, a challenge by its tab', () => {
  const ui = read('public/ui.js');
  assert.match(ui, /<h3 id="res-o">' \+ esc\(T\('results\.overall'\)\) \+ '<\/h3><div class="res-x" role="region" tabindex="0" aria-labelledby="res-o">/);
  assert.match(ui, /'<div class="res-x" role="tabpanel" tabindex="0" aria-labelledby="res-t" id="res-p">/);
  assert.match(ui, /aria-controls="res-p"[^']*' \+ \(k === S\.tab \? 0 : -1\) \+ '" data-tab="' \+ k \+ '"' \+ \(k === S\.tab \? ' id="res-t"' : ''\)/);
  // One region per table: the standings' card is no longer a region of the same name around it.
  assert.doesNotMatch(ui, /<section class="res-card" aria-labelledby="res-o">/);
  // The grey board while results load is hidden from screen readers, so its scrollers stay out of the tab order.
  const waiting = /function renderResultsWaiting\(\) \{([\s\S]*?)\n {2}\}/.exec(ui)[1];
  assert.doesNotMatch(waiting, /tabindex/);
});

test('the sign-up review puts each Change button inside the dd it changes', () => {
  const ui = read('public/ui.js');
  const review = /b = '<dl class="rev"[\s\S]*?<\/dl>' \+/.exec(ui)[0];
  assert.doesNotMatch(review, /'<\/dd>' \+ change\(/, 'no Change button after a dd');
  assert.equal((review.match(/changeable\(/g) || []).length, 5, 'who is coming, contact, answers, waiver, photos');
  assert.match(ui, /function changeable\(html, step, key\) \{ return '<dd class="ch"><div>' \+ html \+ '<\/div>' \+ change\(step, key\) \+ '<\/dd>'; \}/);
  assert.match(read('public/ui.css'), /\.rev dd\.ch\{grid-column:2\/-1;display:grid;grid-template-columns:1fr auto;grid-template-columns:subgrid;align-items:start\}/);
});

test('the running order\'s and the media lists\' buttons are named with their visible words first', () => {
  assert.match(read('public/admin/portal-details.js'), /text: 'Remove line', 'aria-label': 'Remove line ' \+ \(i \+ 1\),/);
  assert.match(read('public/admin/portal-media.js'), /'aria-label': 'Take off: ' \+ itemName\(m\), text: 'Take off',/);
  for (const f of ['public/admin/portal-details.js', 'public/admin/portal-media.js']) {
    assert.doesNotMatch(read(f), /'Remove schedule line '|'Take ' \+ itemName\(m\) \+ ' off'/, f);
  }
});
