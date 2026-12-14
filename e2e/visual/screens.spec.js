// Screenshots of every page and window in e2e/support/views.js: the public ones at 390 and 1440, the portal at 390.
// Pages are taken full length; a window (a dialog, or the section an inline form opens in) on its own; Editor Mode, whose
// panes and bar are sized to the screen, as the screen shows it.
// The particle water and the videos' own controls are hidden, and so are the fixed header and bottom bar in a window
// taken on its own; "Last seen" times are masked.
//
// Baselines are made on the CI runner (the update-screenshots workflow), never on a laptop: fonts and anti-aliasing
// differ between machines. They show only test data. A pull request that changes one says which and why.
import { join } from 'node:path';
import { test, expect } from '../support/fixtures.js';
import { VIEWS, WIDTHS } from '../support/views.js';

// The stylesheets applied while a screenshot is taken (toHaveScreenshot takes them as files: stylePath).
const PAGE = [join(import.meta.dirname, 'still.css')];
const ON_ITS_OWN = [...PAGE, join(import.meta.dirname, 'on-its-own.css')];

/** A video's own controls show how much has buffered, which depends on timing: they are switched off. The poster stays. */
const noVideoControls = (page) => page.evaluate(() => { for (const v of document.querySelectorAll('video')) v.controls = false; });

/** Editor Mode's panes (position: sticky at 1440, at a fractional top) were drawn one of two ways, a pixel apart in the
 *  boxes inside them, depending on whether the web fonts arrived before or after the Editor first laid them out: on CI
 *  that is a race between the fonts and GET /api/admin/site (step 19). Laid out afresh once everything is in, they are
 *  always drawn the same way, whichever came first. Every scroll place is put back. Nothing else on the screen moves. */
const relayPanes = (page) => page.evaluate(() => {
  const panes = document.querySelector('.ed-panes');
  if (!panes) return;
  const scrolled = [document.scrollingElement, ...panes.querySelectorAll('*')].filter((el) => el && (el.scrollTop || el.scrollLeft))
    .map((el) => [el, el.scrollTop, el.scrollLeft]);
  const was = [panes.style.getPropertyValue('display'), panes.style.getPropertyPriority('display')];
  panes.style.setProperty('display', 'none', 'important');
  void document.body.offsetHeight;
  if (was[0]) panes.style.setProperty('display', ...was);
  else panes.style.removeProperty('display');
  void document.body.offsetHeight;
  for (const [el, top, left] of scrolled) { el.scrollTop = top; el.scrollLeft = left; }
});

for (const view of VIEWS.filter((v) => v.only !== 'a11y')) {
  for (const width of WIDTHS[view.kind]) {
    test(`${view.name} at ${width}`, async ({ page, request, settings }) => {
      await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
      const shown = await view.open({ page, request, settings });
      try {
        const opts = { fullPage: !shown.target && !shown.screen, mask: shown.mask || [], stylePath: shown.target ? ON_ITS_OWN : PAGE, timeout: 20_000,
          maxDiffPixels: view.runnerPixels?.[width] ?? 0 };
        const name = `${view.name}-${width}.png`;
        await noVideoControls(page);
        if (view.kind.startsWith('editor')) await relayPanes(page);
        if (shown.target) await expect(shown.target).toHaveScreenshot(name, opts);
        else await expect(page).toHaveScreenshot(name, opts);
      } finally {
        shown.done?.();
      }
    });
  }
}
