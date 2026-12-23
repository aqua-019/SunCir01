// Step 46: the home page as one evening. lib/site/evening.js gives each section after the hero, and the footer, its stop
// (--eve-0 under the hero to --eve-6 at the foot) and the stop above it; the renderer writes both on the section.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stops, grounds } from '../lib/site/evening.js';
import { render } from '../lib/site/render.js';
import { readTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';

const templates = readTemplates();
const css = readFileSync(new URL('../public/look.css', import.meta.url), 'utf8');
const draw = (doc, extra) => render(doc, 'home', { templates, ...extra });
/** Each ground as drawn, top to bottom: [what it is, its stop, the stop above, is its band its first child]. */
const drawn = (html) => [...html.matchAll(/<(section|footer) ([^>]*)>(\n <i class="lk-band" aria-hidden="true"><\/i>)?/g)]
  .map(([, tag, attrs, band]) => {
    const eve = /style="--eve:var\(--eve-(\d)\);--eve-up:var\(--eve-(\d)\)"/.exec(attrs);
    return [tag === 'footer' ? 'footer' : (/id="([^"]+)"/.exec(attrs) || /class="sec (\w+)/.exec(attrs))[1], eve && Number(eve[1]), eve && Number(eve[2]), !!band && /\blk-eve\b/.test(attrs)];
  });

test('1 to 20 sections: from the afterglow to first light, never back, no stop left out that has room', () => {
  for (let sections = 1; sections <= 20; sections++) {
    const all = stops(sections + 1); // the footer is the last ground
    assert.equal(all.length, sections + 1);
    assert.equal(all[0], 0, `${sections}: the first section is the afterglow`);
    assert.equal(all.at(-1), 6, `${sections}: the footer is first light`);
    const steps = all.slice(1).map((s, i) => s - all[i]);
    assert.ok(steps.every((d) => d >= 0), `${sections}: ${all}`);
    if (all.length <= 7) assert.ok(Math.max(...steps) - Math.min(...steps) <= 1, `${sections}: fewer sections spread evenly: ${all}`);
    else {
      assert.ok(steps.every((d) => d <= 1), `${sections}: ${all}`);
      for (const once of [0, 1, 5, 6]) assert.equal(all.filter((s) => s === once).length, 1, `${sections}: stop ${once} once: ${all}`);
      const middle = [2, 3, 4].map((m) => all.filter((s) => s === m).length);
      assert.ok(Math.max(...middle) - Math.min(...middle) <= 1, `${sections}: the middle stops repeat in turn: ${all}`);
    }
  }
  assert.deepEqual(stops(7), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(stops(4), [0, 2, 4, 6]);
  assert.deepEqual(stops(1), [6]);
});

test('each ground starts where the one above it ends; one that some visitors do not have takes no step', () => {
  const chained = (g) => g.every((x, i) => i === 0 || x.from === g[i - 1].at);
  assert.deepEqual(grounds([true, true, true]), [{ at: 0, from: 0 }, { at: 2, from: 0 }, { at: 4, from: 2 }, { at: 6, from: 4 }]);
  const some = grounds([true, false, true, true]);
  assert.deepEqual(some.map((g) => g.at), [0, 0, 2, 4, 6], 'the ground of the section above it');
  assert.equal(some[2].from, 0, 'so where it is missing the next one still starts on what is above it');
  assert.deepEqual(grounds([false, true]).map((g) => g.at), [0, 0, 6]);
  assert.deepEqual(grounds([false]), [{ at: 0, from: 0 }, { at: 6, from: 0 }]);
  assert.deepEqual(grounds([]), [{ at: 6, from: 0 }]);
  for (let n = 0; n < 2 ** 7; n++) assert.ok(chained(grounds([...n.toString(2).padStart(7, '0')].map((c) => c === '1'))), String(n));
});

test('the page as it comes: every section after the hero, and the footer, on its stop, with its band first in it', () => {
  const g = drawn(draw(defaultDocument()));
  assert.deepEqual(g[0], ['top', null, null, false], 'the hero has its own sky');
  assert.deepEqual(g.map((x) => x[0]), ['top', 'intro', 'recs', 'lanes', 'board', 'podcast', 'events', 'reel', 'book', 'crew', 'faq', 'footer']);
  assert.deepEqual(g.slice(1).map((x) => x[1]), stops(11));
  g.slice(2).forEach((x, i) => assert.equal(x[2], g[i + 1][1], `${x[0]} starts on ${g[i + 1][0]}'s`));
  assert.ok(g.slice(1).every((x) => x[3]));
});

test('moved, hidden, added, on one kind of screen or waiting for an episode: still no seam', () => {
  const chain = (doc) => {
    const g = drawn(draw(doc)).slice(1);
    g.slice(1).forEach((x, i) => assert.equal(x[2], g[i][1], `${x[0]} after ${g[i][0]}`));
    assert.deepEqual([g[0][1], g.at(-1)[1]], [0, 6]);
    return g;
  };
  const doc = defaultDocument();
  const [faq] = doc.sections.splice(doc.sections.findIndex((s) => s.type === 'faq'), 1);
  doc.sections.splice(1, 0, faq);
  assert.equal(chain(doc)[0][0], 'faq', 'the FAQ moved up is the afterglow');
  doc.sections.find((s) => s.type === 'board').show = 'none';
  assert.equal(chain(doc).length, 10);
  doc.sections.splice(3, 0, { id: 'text-1', type: 'text', show: 'all', layout: 'narrow', content: { kicker: '', heading: 'H', body: 'B' } },
    { id: 'cta-1', type: 'cta', show: 'all', layout: 'band', content: { heading: 'H', words: 'W', button: 'Go', target: '#faq' } });
  assert.equal(chain(doc).length, 12);
  doc.sections.find((s) => s.type === 'lanes').show = 'phone';
  let g = chain(doc);
  const lanes = g.findIndex((x) => x[0] === 'lanes');
  assert.equal(g[lanes][1], g[lanes - 1][1], 'a section on phones only has the ground of the one above it');
  doc.lists.podcast = [];
  g = chain(doc);
  const podcast = g.findIndex((x) => x[0] === 'podcast');
  assert.equal(g[podcast][1], g[podcast - 1][1], 'and so has the podcast while it may have nothing to show');
  doc.sections = doc.sections.filter((s) => ['hero', 'events', 'faq'].includes(s.type) || (s.show = 'none', true));
  assert.deepEqual(chain(doc).map((x) => x.slice(0, 2)), [['faq', 0], ['events', 3], ['footer', 6]]);
});

test('the blend has the space it needs: every section, the footer and the call to action say how tall theirs is', () => {
  const home = readFileSync(new URL('../site/templates/home.html', import.meta.url), 'utf8'), lib = readFileSync(new URL('../public/sections.css', import.meta.url), 'utf8');
  assert.match(home, /\.sec\{--sec-t:[^;]+;padding:var\(--sec-t\) 0 /);
  assert.match(home, /footer\.foot\{--sec-t:[^;]+;padding:var\(--sec-t\) 0 /);
  assert.match(lib, /\.lib-cta\{--sec-t:[^;]+;padding:var\(--sec-t\) 0\}/);
  for (const [name, html] of Object.entries(templates.sections)) if (name !== 'hero') assert.match(html, /^<section class="(?:[^"]* )?(?:sec|lib-cta)(?: [^"]*)?"/, name);
  assert.match(home, /body\{--ground:var\(--eve-0\);background:var\(--eve-0\)\}\s*body\[data-sc-past\]\{background:var\(--eve-6\)\}/, 'past the page\'s two ends');
  assert.match(css, /\.lk-eve\{--ground:var\(--eve\)\}/);
});
