// Screenshots of every page and window in e2e/support/views.js: the public ones at 390 and 1440, the portal at 390.
// Pages are taken full length; a window (a dialog, or the section an inline form opens in) on its own.
// The particle water and the videos' own controls are hidden; "Last seen" times are masked.
//
// Baselines are made on the CI runner (the update-screenshots workflow), never on a laptop: fonts and anti-aliasing
// differ between machines. They show only test data. A pull request that changes one says which and why.
import { test, expect } from '../support/fixtures.js';
import { VIEWS, WIDTHS } from '../support/views.js';

// The particle water moves on every frame and sits behind the hero's text: it is hidden, not masked, so the hero
// (the featured event, the countdown, "Coming soon") stays in the picture.
const STYLE = '#sea { visibility: hidden !important; }';

/** A video's own controls show how much has buffered, which depends on timing: they are switched off. The poster stays. */
const noVideoControls = (page) => page.evaluate(() => { for (const v of document.querySelectorAll('video')) v.controls = false; });

for (const view of VIEWS) {
  for (const width of WIDTHS[view.kind]) {
    test(`${view.name} at ${width}`, async ({ page, request, settings }) => {
      await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
      const shown = await view.open({ page, request, settings });
      try {
        const opts = { fullPage: !shown.target, mask: shown.mask || [], style: STYLE, timeout: 20_000 };
        const name = `${view.name}-${width}.png`;
        await noVideoControls(page);
        if (shown.target) await expect(shown.target).toHaveScreenshot(name, opts);
        else await expect(page).toHaveScreenshot(name, opts);
      } finally {
        shown.done?.();
      }
    });
  }
}
