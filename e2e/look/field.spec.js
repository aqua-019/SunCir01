// Step 45, and ASSERT 21 from step 52: the words over the particles, on the drawn page (docs/design/0.8/depth.md, "The particles"): the field may
// lower no word's contrast by more than .3. words-over-field.js reads it: each line of words on the bare ground, with the
// field behind it and without. The three public pages in the three sets that have particles, on a phone and a computer,
// a screen at a time: over the still picture everywhere, and over the moving field on the home page, held on one frame
// (it is fixed to the screen, so the words pass over all of it). The portal has the still picture, at the same strength,
// and the loop beside this (asserts.spec.js) checks on every view that words on the bare ground have the quiet patch.

import { test, expect } from '../support/fixtures.js';
import { VIEWS } from '../support/views.js';
import { wordsOverField } from './words-over-field.js';
import { wordsStayRead } from './verdicts.js';

const MOST = .3;
const PAGES = ['home', 'gallery', 'pay-payable'];
const SETS = ['dusk', 'graphite', 'sunrise'];
const viewOf = (set, name) => VIEWS.find((v) => v.name === (set === 'dusk' ? name : `${set}-${name}`));
const sized = (page, width) => page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
const wear = (page, set) => page.evaluate((set) => (set === 'dusk' || document.querySelector(`link[href*="/themes/${set}.css"]`) ? null : new Promise((done, failed) => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `/themes/${set}.css`; l.onload = done; l.onerror = failed; document.head.append(l);
})), set);

/** Every line of words on the page, a screen at a time, the ones that lose most first. */
async function readAll(page, from = 0) {
  const { tall, screen } = await page.evaluate(() => ({ tall: document.documentElement.scrollHeight, screen: innerHeight }));
  const rows = [];
  for (let y = from; ; y += Math.round(screen * .8)) {
    await page.evaluate((y) => new Promise((done) => { scrollTo({ top: y, behavior: 'instant' }); requestAnimationFrame(() => requestAnimationFrame(done)); }), y);
    rows.push(...await wordsOverField(page));
    if (y + screen >= tall) break;
  }
  return rows.sort((a, b) => b.lost - a.lost);
}
function judge(info, what, rows) {
  const line = (r) => `${r.lost.toFixed(2)} of ${r.off.toFixed(2)}: ${r.words}`;
  console.log(`words over the field: ${what}: ${rows.length} lines, the most lost ${rows.length ? line(rows[0]) : 'none'}`);
  info.annotations.push({ type: 'field', description: `${what}: ${rows.slice(0, 3).map(line).join(' | ')}` });
  expect(rows.length, 'words on the bare ground were read').toBeGreaterThan(what.includes('home') ? 20 : 0);
  // Step 52, ASSERT 21: and with the field, on the ground as it is drawn (the evening's seven stops on the home page), every
  // word still has what it needs: nothing behind it is brighter, or in Sunrise darker, than that allows.
  expect(wordsStayRead(rows, MOST).map((f) => `ASSERT 21 · ${what} · ${f.element} · ${f.measured}`)).toEqual([]);
}

for (const set of SETS) {
  for (const width of [390, 1440]) {
    test(`words over the still picture: ${set} at ${width}`, async ({ page, request, settings }, info) => {
      await sized(page, width);
      for (const name of PAGES) {
        const shown = await viewOf('dusk', name).open({ page, request, settings });
        try {
          await wear(page, set);
          judge(info, `${name} in ${set} at ${width}, still`, await readAll(page));
        } finally { shown.done?.(); }
      }
    });
  }

  test.describe('with motion on', () => {
    test.use({ reducedMotion: 'no-preference' });
    test(`words over the moving field: ${set}`, async ({ page }, info) => {
      await sized(page, 390);
      await page.goto('/');
      await page.waitForFunction(() => !document.querySelector('.ld'));
      await wear(page, set);
      const below = await page.evaluate(() => { const y = document.querySelector('.hero').getBoundingClientRect().bottom + scrollY + 40; scrollTo({ top: y, behavior: 'instant' }); return y; });
      await expect(page.locator('html')).toHaveAttribute('data-drift', '');
      // An open window holds the field on the frame it is at, and this one shows nothing.
      await page.evaluate(() => { const d = document.createElement('dialog'); d.style.display = 'none'; document.body.append(d); d.setAttribute('open', ''); });
      await expect.poll(() => page.locator('#drift').evaluate((c) => getComputedStyle(c).opacity)).toBe('1');
      judge(info, `home in ${set} at 390, moving`, await readAll(page, below));
      expect(await page.locator('#drift').count(), 'the field was there all the while').toBe(1);
    });
  });
}
