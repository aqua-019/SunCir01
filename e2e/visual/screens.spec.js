// Screenshots of every page and window in e2e/support/views.js: the public ones at 390 and 1440, the portal at 390, and
// from step 23 the portal in five places at 390 and 1440.
// Pages are taken full length; a window (a dialog, or the section an inline form opens in) on its own; Editor Mode, whose
// panes and bar are sized to the screen, as the screen shows it.
// The particle water and the videos' own controls are hidden, and so are the fixed header and bottom bar in a window
// taken on its own; the portal's bar at phone width is drawn once at the end of the page (step 23); "Last seen" times
// are masked.
//
// Baselines are made, and compared, inside Playwright's Docker image (step 22: npm run test:visual:update, on a laptop or
// by the update-screenshots workflow), never on the machine itself: fonts and anti-aliasing differ between machines,
// not between runs of the image. They show only test data. A pull request that changes one says which and why.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../support/fixtures.js';
import { VIEWS, WIDTHS } from '../support/views.js';

// The stylesheets applied while a screenshot is taken (toHaveScreenshot takes them as files: stylePath).
const PAGE = [join(import.meta.dirname, 'still.css')];
const WHOLE_PAGE = [...PAGE, join(import.meta.dirname, 'whole-page.css')];
const ON_ITS_OWN = [...PAGE, join(import.meta.dirname, 'on-its-own.css')];
// The portal's at phone width (step 23): its CSP refuses the <style> element stylePath makes, so this one is adopted as
// a constructable stylesheet, which the CSP does not cover. The page is closed after the test, and the sheet with it.
const PORTAL_PHONE = readFileSync(join(import.meta.dirname, 'portal-still.css'), 'utf8');
// The kit page has a CSP of its own, so its whole page is adopted in the same way.
const ADOPTED_WHOLE = readFileSync(join(import.meta.dirname, 'whole-page.css'), 'utf8');
const adopt = (page, css) => page.evaluate((text) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}, css);

/** A video's own controls show how much has buffered, which depends on timing: they are switched off. The poster stays. */
const noVideoControls = (page) => page.evaluate(() => { for (const v of document.querySelectorAll('video')) v.controls = false; });

/** Editor Mode's panes (position: sticky at 1440, at a fractional top) were drawn one of two ways, a pixel apart in the
 *  boxes inside them, depending on whether the web fonts arrived before or after the Editor first laid them out: on CI
 *  that is a race between the fonts and GET /api/admin/site (step 19). Laid out afresh once everything is in, they are
 *  always drawn the same way, whichever came first. Every scroll place is put back. Nothing else on the screen moves.
 *  An open sheet is laid out afresh too (step 22): Publish opens at once and "Before you publish" fills in as the photos,
 *  the events and the link check arrive, moving the words under it down. If Chromium painted a frame before that, the
 *  edge pixel of the colour fringe of a letter at the sheet's left side ("What goes live" at 390, x 20) could stay
 *  behind where the letter had been, and the letter's new edge pixel was not drawn: editor-publish at 390 then came out
 *  one pixel apart, on any machine, about half the time. Drawn whole once everything is in, it is always the same. */
const relayPanes = (page) => page.evaluate(() => {
  const boxes = [document.querySelector('.ed-panes'), document.querySelector('.ed-sheet:not([hidden])')].filter(Boolean);
  if (!boxes.length) return;
  const scrolled = [document.scrollingElement, ...boxes.flatMap((b) => [...b.querySelectorAll('*')])]
    .filter((el) => el && (el.scrollTop || el.scrollLeft)).map((el) => [el, el.scrollTop, el.scrollLeft]);
  for (const box of boxes) {
    const was = [box.style.getPropertyValue('display'), box.style.getPropertyPriority('display')];
    box.style.setProperty('display', 'none', 'important');
    void document.body.offsetHeight;
    if (was[0]) box.style.setProperty('display', ...was);
    else box.style.removeProperty('display');
    void document.body.offsetHeight;
  }
  for (const [el, top, left] of scrolled) { el.scrollTop = top; el.scrollLeft = left; }
});

/** Step 29: the preview's hero card is glass (a backdrop blur) in a frame drawn smaller. Its rounded top corners came out
 *  one of two ways, a few pixels apart, about two times in five on the same machine, though its place was the same to a
 *  hundredth of a pixel each time. Laid out afresh once everything is in, it is always drawn the same way. */
const relayCard = (page) => Promise.all(page.frames().filter((f) => f !== page.mainFrame()).map((f) => f.evaluate(() => {
  const card = document.querySelector('.board');
  if (!card) return;
  card.style.setProperty('display', 'none', 'important');
  void document.body.offsetHeight;
  card.style.removeProperty('display');
  void document.body.offsetHeight;
}).catch(() => {})));

/** Step 42: a window or section taller than the screen is taken by making the page as tall as it is. On a busy machine a
 *  glass segmented row (its backdrop blur makes it a layer of its own) then kept its chosen tab as it was painted before
 *  that, without the fraction of a pixel the row stands at: "Jun 15" a pixel off its neighbours, and the fill behind it a
 *  pixel short (volunteer-window at 390, 79 px; forms-volunteer at 1440, 128 px). As a visitor's screen shows the row it
 *  is right, on a busy machine and with fonts seconds late, so the site has nothing to mend. Laid out before the picture
 *  the row goes wrong again at the resize, so it is laid out afresh at the resize itself: always the baseline's picture. */
const relaySegs = (page) => page.evaluate(() => addEventListener('resize', () => {
  for (const row of document.querySelectorAll('.lk-seg')) {
    const was = [row.style.getPropertyValue('display'), row.style.getPropertyPriority('display')];
    row.style.setProperty('display', 'none', 'important');
    void document.body.offsetHeight;
    if (was[0]) row.style.setProperty('display', ...was);
    else row.style.removeProperty('display');
    void document.body.offsetHeight;
  }
}));

for (const view of VIEWS.filter((v) => v.only !== 'a11y')) {
  for (const width of WIDTHS[view.kind]) {
    test(`${view.name} at ${width}`, async ({ page, request, settings }) => {
      await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
      const shown = await view.open({ page, request, settings });
      try {
        const whole = !shown.target && !shown.screen;
        const opts = { fullPage: whole, mask: shown.mask || [], stylePath: shown.target ? ON_ITS_OWN : whole ? WHOLE_PAGE : PAGE, timeout: 20_000 };
        const name = `${view.name}-${width}.png`;
        await noVideoControls(page);
        if (view.kind.startsWith('editor')) await relayPanes(page);
        if (view.kind.startsWith('editor')) await relayCard(page);
        if (view.kind.startsWith('portal') && width < 1000) await adopt(page, PORTAL_PHONE);
        if ((view.kind.startsWith('portal') || view.known === 'kit') && whole) await adopt(page, ADOPTED_WHOLE);
        if (shown.target) await relaySegs(page);
        if (shown.target) await expect(shown.target).toHaveScreenshot(name, opts);
        else await expect(page).toHaveScreenshot(name, opts);
      } finally {
        shown.done?.();
      }
    });
  }
}
