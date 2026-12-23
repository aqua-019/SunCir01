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

test('the top\'s facts are a dl of dt and dd pairs; the card holds See the board and no Register (step 29)', () => {
  const html = render(defaultDocument(), 'home', { templates: loadTemplates() });
  const board = /<div class="board lk-glass"[^>]*>([\s\S]*?)<\/section>/.exec(html)[1];
  const dl = /<dl>([\s\S]*?)<\/dl>/.exec(board)[1];
  const groups = [...dl.matchAll(/<div class="b-[a-z]+">([\s\S]*?)<\/dd><\/div>/g)].map((m) => m[1] + '</dd>');
  assert.deepEqual(groups.map((g) => /<dt[^>]*>([^<]*)<\/dt>/.exec(g)[1]), ['Next Circuit', 'Start', 'Where', 'Entry', 'Countdown']);
  for (const g of groups) assert.match(g, /^<dt(?: class="sr")?>[^<]*<\/dt><dd[^>]*>[\s\S]*<\/dd>$/, g);
  assert.equal(dl.replace(/<div class="b-[a-z]+">[\s\S]*?<\/dd><\/div>/g, '').trim(), '', 'nothing in the dl but its groups');
  // The countdown's four wells are hidden from assistive technology: its words are the days line beside them.
  assert.match(groups[4], /<span class="b-wells" data-sc-count aria-hidden="true">/);
  assert.match(groups[4], /<span class="b-days" data-sc-bind="featdays">/);
  assert.doesNotMatch(dl, /<button/);
  // Step 29: the date tile is a tile, not a button; See the board is a Clear glass link; Register is the dock's alone.
  assert.match(board, /<div class="b-tile lk-date" aria-hidden="true">/);
  assert.match(board, /<\/dl>\s*<div class="b-go"><a class="lk-btn lk-clear" href="#board">See the board<\/a><span class="lk-count b-spots" data-sc-bind="spotsleft" hidden><\/span><\/div>/);
  assert.doesNotMatch(board, /data-sc-open="reg"/);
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
  const review = /b = '<dl class="rev[^"]*"[\s\S]*?<\/dl>' \+/.exec(ui)[0];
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
