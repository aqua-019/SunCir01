// The ASSERT checks that close 0.6 (step 36): docs/design/0.6/SP-06.md's sixteen ASSERT lines, measured in a browser on
// every view axe opens (every page, window and state, in each of the four colour sets), at each of its widths. One
// test a view and width: the page is opened as every browser test opens it (reduced motion), read once for the
// ASSERTs about size, glass, colour and what is built (1, 2, 4, 6, 8, 10, 11, 12, 13), then motion is put back and it
// is read again for the curves (7) and for what never ends (14), and last every control is pressed (17). in-page.js is what runs in the page; verdicts.js turns
// a reading into findings, one soft expectation an ASSERT, each failure a line of
//   ASSERT <n> · <view> · <set> · <width> · <element> · <measured>
// ASSERT 5 and 15 are unit tests (test/look-asserts.test.js): axe measures the contrast, on these same views, and the
// sets' grounds and accents are read from their stylesheets. ASSERT 3 and 16 are about the stylesheets' own text,
// which no page shows: test/look-tokens.test.js holds 3, and test/look-motion.test.js holds 16 and the halves of 7 and
// 9 that the stylesheets alone can answer. A finding the team has decided to live with is in known.json, with its
// reason and what was measured; the test still records it, says so in an annotation and prints it.
//
// What a test prints, so that a job's log can be read with grep alone:
//   look-reading <view> at <width> {…}   each test of the loop as it ends, passed or failed: what each ASSERT measured
//                                        there, counts and extremes only (6: layers and elements; 2: the most
//                                        accent-filled controls at once; 11: the targets and the smallest)
//   look-known ASSERT <n> · <view> · …   each finding the known list covers, as its failure would read
// and a failure's own lines, in the test's error.
// Every test attaches look.json: the reading, the findings and what each ASSERT measured at most.
//   SC_LOOK_RECORD=1     also writes it to test-results/look-found/<view>-<width>.json
//   SC_LOOK_COVERAGE=1   also records which CSS rules the visit used, to test-results/look-coverage/<view>-<width>.json
//                        (scripts/look-coverage.mjs merges a folder of these and lists the rules no view used)
//   SC_LOOK_GREY=1       also runs the greyscale pictures (ASSERT 4), to test-results/look-grey/
// Beside the loop: ASSERT 8's water and Motion off, ASSERT 9's presses, ASSERT 14's canvases, ASSERT 19's fields (step 52),
// and one canary an ASSERT, which makes the fault on purpose and expects the check to find it (canaries.js).
//
// No screenshot is compared here, and nothing stills the page: these read the page as a visitor's browser draws it.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { test, expect, sql, signIn, adminCall, homeReady } from '../support/fixtures.js';
import { VIEWS, WIDTHS } from '../support/views.js';
import { look, countDraws, drawsAfter, armPress, pressSeen, pressEach } from './in-page.js';
import { cfgFor, findingsOf, maximaOf, excuse, messageOf, knownLine, readingLine, setOf, nothingMoves, stillWater, onlyTheWater, oneField, pressedInTime, SETS, PRESS_MS, EVERY_VARIANT } from './verdicts.js';
import { canaries } from './canaries.js';
import { quietGround } from './words-over-field.js';

const KNOWN = JSON.parse(readFileSync(new URL('./known.json', import.meta.url), 'utf8')).known;
const RECORD = process.env.SC_LOOK_RECORD === '1';
const COVERAGE = process.env.SC_LOOK_COVERAGE === '1';
const GREY = process.env.SC_LOOK_GREY === '1';
// The ASSERTs each visit of the loop reads, in the order a failure lists them.
const LOOP = [1, 2, 4, 6, 7, 8, 10, 11, 12, 13, 14, 17];
const sized = (page, width) => page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
const viewOf = (name) => VIEWS.find((v) => v.name === name && v.only !== 'screens');

/**
 * One visit's two readings: the page as it stands, then with motion put back for the stylesheets (the scripts read
 * the setting once, as they started, so nothing of theirs starts moving), and the setting returned to reduced.
 */
async function readLook(page, shown = {}) {
  const target = shown.target ? await shown.target.elementHandle() : null;
  const still = await page.evaluate(look, { ...cfgFor(shown, 'still'), target });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  try {
    return { still, motion: await page.evaluate(look, cfgFor(shown, 'motion')) };
  } finally {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  }
}

/** Chromium's CSS coverage for one visit, as the merge reads it: a stylesheet by its path, a page's own <style> by the
 *  page's path and its place among that page's; the text's length and hash, and the ranges of it that were used. */
function coverageOf(entries, pageUrl) {
  const places = {};
  return entries.map((entry) => {
    const path = new URL(entry.url || pageUrl).pathname;
    const file = /\.css$/.test(path);
    const place = file ? 0 : (places[path] = (places[path] || 0) + 1);
    return { key: file ? path : `${path} <style> ${place}`, path, file, length: entry.text.length, hash: createHash('sha256').update(entry.text).digest('hex').slice(0, 16),
      ranges: entry.ranges.map((r) => [r.start, r.end]).sort((a, b) => a[0] - b[0]) };
  });
}
const write = (folder, name, body) => {
  mkdirSync(`test-results/${folder}`, { recursive: true });
  writeFileSync(`test-results/${folder}/${name}`, body);
};
/** Findings against the known list: the ones that fail, as lines, and the ones an entry excuses, each said in the
 *  report and printed as a line of its own. */
function judge(info, findings, view, width) {
  const { failing, excused } = excuse(findings, KNOWN, { view, set: setOf(view), width });
  for (const reason of new Set(excused.map((x) => `ASSERT ${x.entry.assert}: ${x.entry.reason}`))) info.annotations.push({ type: 'known', description: reason });
  for (const x of excused) console.log(knownLine(x.finding, view, width));
  return { failing, excused, lines: failing.map((f) => messageOf(f, view, width)) };
}

// ------------------------------------------------------------------ the tests beside the loop
/** Publishes the site document changed by `change`, as Editor Mode does, signed in as the owner. */
async function publish(page, change) {
  await signIn(page, 'owner');
  const site = (await adminCall(page, 'site')).data;
  const doc = structuredClone(site.draft?.doc || site.published?.doc || site.default);
  change(doc);
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: site.draft?.updated_at ?? null, note: null });
  expect(saved.status, 'site/draft').toBe(200);
  const done = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
  expect(done.status, 'site/publish').toBe(200);
}
const clearSite = () => sql.run('truncate table public.site_versions restart identity;');
/** Whether this browser draws WebGL at all, asked on the blank page a test starts with, before the water has the
 *  image's software WebGL to itself. */
const hasWebGL = (page) => page.evaluate(() => { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); });
const NO_WEBGL = 'the browser draws WebGL, as Playwright\'s image does: without it the water cannot be seen to draw';
/** The canvases' draws once they have stopped: the same count over two looks, ten frames apart. Null if they never do. */
async function drawsOnceStill(page) {
  let was = await page.evaluate(drawsAfter, 10);
  for (let i = 0; i < 12; i++) {
    const now = await page.evaluate(drawsAfter, 10);
    if (JSON.stringify(now) === JSON.stringify(was)) return now;
    was = now;
  }
  return null;
}

/** In the page: whether the ground behind it is the drift's still picture (step 45), and how many canvases it made. */
function stillGround() {
  const s = getComputedStyle(document.body, '::before');
  return { canvas: document.querySelectorAll('canvas#drift').length, picture: /drift\.webp/.test(s.maskImage || s.webkitMaskImage) && s.display !== 'none' && Number(s.opacity) > 0 };
}

// What a press is, for ASSERT 9: a pointer goes down on the middle of the control and is held. "The pressed look has
// appeared" at the first frame after the pointerdown in which the control, or its ::before or ::after, computes a
// transform, scale, translate, shadow, fill, colour, opacity, filter or outline other than the one it had at rest
// with the pointer already over it (what its sheen or its busy ring moves all the while is left out). Each kind of
// control the kit has, on the kit page, with motion on.
const PRESSES = [
  ['Sun button', '.lk-btn.lk-sun.lk-48'], ['Clear glass button', '.lk-btn.lk-clear.lk-48'], ['Ledge button', '.lk-btn.lk-ledge.lk-48'], ['link with its arrow', '.lk-link'], ['icon button', '.lk-icon'],
  ['switch', '.lk-switch:not(:disabled)'], ['field', '#k-f2'], ['slider', '#k-sl'],
  ['segment', '.lk-seg:not(.lk-40) > :not(.lk-seg-i):not([aria-selected="true"]):not([aria-pressed="true"])'],
  ['underline tab', '.lk-tabs > :not([aria-current]):not([aria-selected="true"])'], ['filter chip', '.lk-filters > :not([aria-pressed="true"]):not(:disabled)'],
  ['checkbox', '.lk-check:not(:checked):not(:disabled)'], ['radio', '.lk-radio:not(:checked):not(:disabled)'], ['confirm knob', '.lk-confirm-knob'],
];
/** One press on the first control that matches, held until its look has settled, then let go off the control. */
async function pressOnce(page, kind, selector) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  if (await el.evaluate(armPress, { limit: 400 })) await page.mouse.down();
  const press = await page.evaluate(pressSeen);
  await page.mouse.move(1, 1);
  await page.mouse.up();
  return { kind, el: selector, ...press };
}

function beside() {
  // ---------------------------------------------------------------- ASSERT 8: the water, under reduced motion
  for (const width of [390, 1440]) {
    test(`ASSERT 8: the water draws its still frame and no frame after it, under reduced motion, at ${width}`, async ({ page, request, settings }, info) => {
      await page.addInitScript(countDraws);
      await sized(page, width);
      expect(await hasWebGL(page), NO_WEBGL).toBe(true);
      const view = viewOf('home');
      const shown = await view.open({ page, request, settings });
      try {
        await expect(page.locator('canvas#sea')).toBeAttached();
        const first = await drawsOnceStill(page);
        expect(first, 'the water stops drawing').not.toBeNull();
        const later = await page.evaluate(drawsAfter, 90);
        await info.attach('water.json', { body: JSON.stringify({ first, later }, null, 1), contentType: 'application/json' });
        expect(judge(info, stillWater(first, later), view, width).lines).toEqual([]);
        // Step 45: nothing drifts either. The ground shows the still picture, and no canvas is made for it.
        await page.evaluate(() => scrollTo({ top: document.querySelector('.hero').offsetHeight + 200, behavior: 'instant' }));
        await page.evaluate(drawsAfter, 60);
        expect(await page.evaluate(stillGround)).toEqual({ canvas: 0, picture: true });
      } finally { shown.done?.(); }
    });
  }

  test.describe('with motion on from the start', () => {
    test.use({ reducedMotion: 'no-preference' });

    // -------------------------------------------------------------- ASSERT 8: Motion off, the site's own switch
    for (const name of ['home', 'gallery', 'pay-payable']) {
      test(`ASSERT 8: with Motion off nothing runs, no sheen is built and the water stands still: ${name}`, async ({ page, request, settings }, info) => {
        await page.addInitScript(countDraws);
        await sized(page, 390);
        if (name === 'home') expect(await hasWebGL(page), NO_WEBGL).toBe(true);
        clearSite();
        await publish(page, (doc) => { doc.theme.motion = false; });
        const view = viewOf(name);
        let shown = {};
        try {
          shown = await view.open({ page, request, settings });
          await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
          expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), 'the visitor allows motion: only the switch is off').toBe(false);
          const still = await page.evaluate(look, cfgFor(shown, 'still'));
          await info.attach('look.json', { body: JSON.stringify(still), contentType: 'application/json' });
          expect(judge(info, nothingMoves(still), view, 390).lines).toEqual([]);
          if (name === 'home') {
            const first = await drawsOnceStill(page);
            expect(first, 'the water stops drawing').not.toBeNull();
            expect(judge(info, stillWater(first, await page.evaluate(drawsAfter, 60)), view, 390).lines).toEqual([]);
            await page.evaluate(() => scrollTo({ top: document.querySelector('.hero').offsetHeight + 200, behavior: 'instant' }));
          }
          await page.evaluate(drawsAfter, 60);
          expect(await page.evaluate(stillGround), 'the drift\'s still picture, and no canvas for it').toEqual({ canvas: 0, picture: true });
        } finally { shown.done?.(); clearSite(); }
      });
    }
    test('ASSERT 8: with Motion off nothing runs and no sheen is built: the kit', async ({ page }, info) => {
      await sized(page, 390);
      await page.goto('/__test/kit?set=dusk&motion=off');
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
      await expect(page.locator('.lk-btn.lk-sun').first()).toBeVisible();
      expect(judge(info, nothingMoves(await page.evaluate(look, cfgFor({}, 'still'))), viewOf('kit-dusk'), 390).lines).toEqual([]);
    });

    // -------------------------------------------------------------- ASSERT 9: a press shows within 150 ms
    for (const [kind, selector] of PRESSES) {
      test(`ASSERT 9: a press shows within ${PRESS_MS} ms: the ${kind}`, async ({ page }, info) => {
        await sized(page, 390);
        await page.goto('/__test/kit?set=dusk');
        await page.evaluate(() => document.fonts.ready);
        const press = await pressOnce(page, kind, selector);
        await info.attach('press.json', { body: JSON.stringify(press, null, 1), contentType: 'application/json' });
        expect(judge(info, pressedInTime(press), viewOf('kit-dusk'), 390).lines).toEqual([]);
      });
    }

    // -------------------------------------------------------------- ASSERT 14: one set-piece, the particle water
    // The home page is opened here by its address, not as its view. The view fixes the page's clock, and under a fixed
    // clock a page is given a frame every 16 ms whether or not its last one has been drawn: the image's software
    // WebGL cannot keep up with the water at that pace, and nothing after it is ever drawn. With the browser's own
    // frames the water draws one frame at a time. It is read as a phone has it: on a computer the water is 3,000,000
    // points, about a frame a second in this image.
    test('ASSERT 14: with motion on, the water moves and no other canvas does: home', async ({ page }, info) => {
      await page.addInitScript(countDraws);
      await sized(page, 390);
      expect(await hasWebGL(page), NO_WEBGL).toBe(true);
      await page.goto('/');
      await homeReady(page);
      await expect(page.locator('canvas#sea')).toBeAttached();
      const first = await page.evaluate(drawsAfter, 2);
      const later = await page.evaluate(drawsAfter, 8);
      await info.attach('canvases.json', { body: JSON.stringify({ first, later }, null, 1), contentType: 'application/json' });
      expect(judge(info, onlyTheWater(first, later, 'canvas#sea'), viewOf('home'), 390).lines).toEqual([]);
    });
    // Step 45: the gallery and the pay page have the drift, opened by address for the same reason.
    for (const path of ['/gallery', '/pay']) {
      test(`ASSERT 14: with motion on, the drift moves and no other canvas does: ${path}`, async ({ page }, info) => {
        await page.addInitScript(countDraws);
        await sized(page, 390);
        expect(await hasWebGL(page), NO_WEBGL).toBe(true);
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-drift', '');
        const first = await page.evaluate(drawsAfter, 2);
        const later = await page.evaluate(drawsAfter, 8);
        await info.attach('canvases.json', { body: JSON.stringify({ first, later }, null, 1), contentType: 'application/json' });
        expect(judge(info, onlyTheWater(first, later, 'canvas#drift'), viewOf(path === '/pay' ? 'pay-payable' : 'gallery'), 390).lines).toEqual([]);
      });
    }

    // -------------------------------------------------------------- ASSERT 19: one particle field at a time (step 52)
    // By its turn, on the page a visitor scrolls: the hero's field, then the drift, and neither when it should be still. An
    // open window, Pause and twenty seconds of stillness are e2e/journeys/drift.spec.js's; Motion off is ASSERT 8's, above.
    const fields = async (page, info, want, view = 'home') => {
      await page.evaluate(drawsAfter, 4); // the frame a change of turn was already on its way
      const first = await page.evaluate(drawsAfter, 2), later = await page.evaluate(drawsAfter, 8);
      return judge(info, oneField(first, later, want), viewOf(view), 390).lines;
    };
    const hide = (page, hidden) => page.evaluate((hidden) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
    const below = (page) => page.evaluate(() => scrollTo({ top: document.querySelector('.hero').offsetHeight + 300, behavior: 'instant' }));
    test('ASSERT 19: one field draws at a time, and none in a hidden tab: home', async ({ page }, info) => {
      await page.addInitScript(countDraws);
      await sized(page, 390);
      expect(await hasWebGL(page), NO_WEBGL).toBe(true);
      await page.goto('/');
      await homeReady(page);
      await expect.poll(() => fields(page, info, 'sea')).toEqual([]);
      await hide(page, true);
      await expect.poll(() => fields(page, info, '')).toEqual([]);
      await hide(page, false);
      await below(page);
      await expect(page.locator('html')).toHaveAttribute('data-drift', '');
      await expect.poll(() => fields(page, info, 'drift')).toEqual([]);
      await hide(page, true);
      await expect.poll(() => fields(page, info, '')).toEqual([]);
      await hide(page, false);
      await expect.poll(() => fields(page, info, 'drift')).toEqual([]);
    });
    for (const [what, look, picture] of [['High contrast', { id: 'high-contrast' }, false], ['Particle water off', { water: false }, false]]) {
      test(`ASSERT 19: no field behind the page, and no still picture of one: ${what}`, async ({ page }, info) => {
        await page.addInitScript(countDraws);
        await sized(page, 390);
        expect(await hasWebGL(page), NO_WEBGL).toBe(true);
        clearSite();
        await publish(page, (doc) => { Object.assign(doc.theme, look); });
        try {
          for (const path of ['/', '/gallery', '/pay']) {
            await page.goto(path);
            await page.waitForFunction(() => document.readyState === 'complete' && !document.querySelector('.ld'));
            if (path === '/') await below(page);
            await page.evaluate(drawsAfter, 60); // long enough for the drift to have been made
            expect(await fields(page, info, '', path === '/' ? 'home' : path === '/pay' ? 'pay-payable' : 'gallery'), path).toEqual([]);
            expect(await page.evaluate(stillGround), path).toEqual({ canvas: 0, picture });
          }
        } finally { clearSite(); }
      });
    }
    for (const name of ['portal-today', 'kit-dusk']) {
      test(`ASSERT 14: with motion on, no canvas moves: ${name}`, async ({ page, request, settings }, info) => {
        await page.addInitScript(countDraws);
        await sized(page, 1440);
        const view = viewOf(name);
        const shown = await view.open({ page, request, settings });
        try {
          const first = await page.evaluate(drawsAfter, 2);
          const later = await page.evaluate(drawsAfter, 40);
          await info.attach('canvases.json', { body: JSON.stringify({ first, later }, null, 1), contentType: 'application/json' });
          expect(judge(info, onlyTheWater(first, later, null), view, 1440).lines).toEqual([]);
        } finally { shown.done?.(); }
      });
    }
  });

  canaries({ test, expect, readLook, pressOnce, pressAll: (page) => page.evaluate(pressEach, cfgFor({})), sized });

  // Step 45: the same for the quiet patch: each fault made on purpose on the home page, and found.
  test('the quiet patch: a bare word, a patch on a fill, an edge left on a fill, an edge over a word and a hidden colour are each found', async ({ page, request, settings }) => {
    await sized(page, 390);
    const shown = await viewOf('home').open({ page, request, settings });
    try {
      const patch = 'color-mix(in oklab,var(--bg) 91%,transparent)';
      const broken = (css) => page.evaluate((text) => { const sheet = new CSSStyleSheet(); sheet.replaceSync(text); document.adoptedStyleSheets = text ? [sheet] : []; }, css);
      expect(await page.evaluate(quietGround)).toEqual({ bare: [], over: [], dimmed: [], unseen: [], stained: [], high: [] });
      for (const [fault, css] of [
        ['bare', 'main h2{background:none!important}'],
        ['over', `.lk-raised{--quiet:${patch}!important}`],
        ['over', `.lk-raised{box-shadow:var(--soft) ${patch}!important}`],
        ['dimmed', '.lk-podium>li>span{clip-path:none!important}'],
        ['unseen', '.lk-stat>b{color:var(--ok)!important}'],
        ['stained', '.lk-eve{--quiet:color-mix(in oklab,var(--bg) 91%,transparent)!important}'],
        ['high', '#lanes .lk-kicker{margin-top:-30px!important}'],
      ]) {
        await broken(css);
        expect((await page.evaluate(quietGround))[fault], css).not.toEqual([]);
        await broken('');
      }
    } finally { shown.done?.(); }
  });

  // ---------------------------------------------------------------- ASSERT 4: the greyscale pictures, for a person
  // Only when asked (SC_LOOK_GREY=1): four views in the four sets, drawn without colour, to test-results/look-grey/.
  // The verdict of ASSERT 4 is the loop's; this fails only when a picture cannot be taken or is not grey.
  if (GREY) {
    for (const [what, name, width] of [['signups', 'portal-event-signups', 1440], ['door', 'portal-door-found', 390], ['numbers', 'portal-numbers', 1440], ['board', 'board-claimed', 390]]) {
      for (const set of SETS) {
        test(`greyscale: ${what} in ${set} at ${width}`, async ({ page, request, settings }, info) => {
          const view = viewOf(set === 'dusk' ? name : `${set}-${name}`);
          expect(view, `${set}-${name} is a view`).toBeTruthy();
          await sized(page, width);
          const shown = await view.open({ page, request, settings });
          try {
            // Chromium's own emulation of seeing no colour: it greys what the screenshot takes, and moves nothing.
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'achromatopsia' });
            const picture = await (shown.target || page).screenshot({ type: 'jpeg', quality: 80, animations: 'disabled', caret: 'hide', ...(shown.target ? {} : { fullPage: true }) });
            await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'none' });
            write('look-grey', `${what}-${set}-${width}.jpg`, picture);
            await info.attach(`${what}-${set}-${width}.jpg`, { body: picture, contentType: 'image/jpeg' });
            // Read back on a page of its own: every sampled point has the same red, green and blue, to JPEG's rounding.
            const reader = await page.context().newPage();
            const share = await reader.evaluate(async (data) => {
              const image = new Image();
              image.src = data;
              await image.decode();
              const canvas = document.createElement('canvas');
              canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
              const ctx = canvas.getContext('2d');
              ctx.drawImage(image, 0, 0);
              const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
              let grey = 0, all = 0;
              for (let i = 0; i < px.length; i += 4 * 97) { all++; if (Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]) <= 6) grey++; }
              return grey / all;
            }, 'data:image/jpeg;base64,' + picture.toString('base64'));
            await reader.close();
            expect(share, 'the picture is grey').toBeGreaterThan(0.995);
          } finally { shown.done?.(); }
        });
      }
    }
  }
}

// ------------------------------------------------------------------ the loop
// The tests beside the loop are declared half-way down it: CI's shards are equal counts in this order, and the views
// in the middle of the list are the quickest to open (docs/testing.md).
const LIST = VIEWS.filter((v) => v.only !== 'screens');
const HALF = Math.floor(LIST.reduce((n, v) => n + WIDTHS[v.kind].length, 0) / 2);
let declared = 0;
for (const view of LIST) {
  for (const width of WIDTHS[view.kind]) {
    if (declared++ === HALF) beside();
    test(`${view.name} at ${width}`, async ({ page, request, settings }, info) => {
      // CI runs a failed test once more, to tell a slip from a fault: the second attempt opens the view and reads it
      // again, as the first did, so a fault fails both and a slip is named as flaky.
      await sized(page, width);
      if (COVERAGE) await page.coverage.startCSSCoverage({ resetOnNavigation: false });
      const began = Date.now();
      const shown = await view.open({ page, request, settings });
      const opened = Date.now();
      try {
        const found = await readLook(page, shown);
        found.pressed = await page.evaluate(pressEach, cfgFor(shown));
        const quiet = await page.evaluate(quietGround);
        // What the visit took, for the shards' sums: to open the view, and to read it.
        const ms = { open: opened - began, read: Date.now() - opened };
        if (COVERAGE) write('look-coverage', `${view.name}-${width}.json`, JSON.stringify({ view: view.name, width, sheets: coverageOf(await page.coverage.stopCSSCoverage(), page.url()) }));
        const { failing, excused, lines } = judge(info, findingsOf(found).filter((f) => !(EVERY_VARIANT.test(view.name) && (f.assert === 2 || f.assert === 6))), view, width);
        const maxima = maximaOf(found);
        console.log(readingLine(view, width, maxima));
        const record = JSON.stringify({ view: view.name, set: setOf(view), width, ms, findings: lines,
          known: excused.map((x) => ({ finding: messageOf(x.finding, view, width), reason: x.entry.reason })), maxima, reading: found });
        await info.attach('look.json', { body: record, contentType: 'application/json' });
        if (RECORD) write('look-found', `${view.name}-${width}.json`, record);
        const byAssert = LOOP.map((n) => failing.filter((f) => f.assert === n).map((f) => messageOf(f, view, width)));
        expect(found.still.scopeFound, `the view's own part of the page (${shown.scope}) is there to read`).toBeGreaterThan(0);
        expect.soft(found.still.framesMissed, 'every scroll step was followed by a drawn frame').toBe(0);
        LOOP.forEach((n, i) => expect.soft(byAssert[i], `ASSERT ${n}`).toEqual([]));
        // Step 45: no particle shows behind a word (docs/look.md, "The particles").
        if (!EVERY_VARIANT.test(view.name)) expect.soft(quiet.bare, 'words on the bare ground lay a quiet patch under themselves').toEqual([]);
        expect.soft(quiet.over, 'and nothing with a fill of its own has one laid on it').toEqual([]);
        expect.soft(quiet.dimmed, 'and no patch\'s soft edge is painted over the words before it').toEqual([]);
        expect.soft(quiet.unseen, 'a number drawn as its fill has the fill, and no colour of its own under it').toEqual([]);
        expect.soft(quiet.stained, 'a patch is the colour of the ground it lies on (step 46)').toEqual([]);
        expect.soft(quiet.high, 'and no word stands where that ground still blends from the one above').toEqual([]);
      } finally {
        shown.done?.();
      }
    });
  }
}
