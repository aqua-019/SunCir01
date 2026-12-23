// Step 45: the particles behind the page (public/shore.js, mode 3): one field at a time, what stops it, and what a touch
// does. Counted from the canvases' own draws, with motion on, as a phone has it. The browser draws WebGL in software here, and
// a phone that cannot keep up ends at the still picture (test/water.test.js holds that), so each frame draws its first
// 2,000 points only: how many there are is not what these ask.
import { test, expect, homeReady } from '../support/fixtures.js';
import { countDraws, drawsAfter } from '../look/in-page.js';

test.use({ reducedMotion: 'no-preference', viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(countDraws);
  await page.addInitScript(() => {
    for (const GL of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      if (!GL) continue;
      const draw = GL.prototype.drawArrays;
      GL.prototype.drawArrays = function (kind, first, count) { return draw.call(this, kind, first, Math.min(count, 2000)); };
    }
  });
});

const drawn = async (page, frames = 8) => {
  const of = (rows, id) => (rows.find((r) => r.el === `canvas#${id}`) || { draws: 0 }).draws;
  const a = await page.evaluate(drawsAfter, 2), b = await page.evaluate(drawsAfter, frames);
  return { sea: of(b, 'sea') - of(a, 'sea') > 0, drift: of(b, 'drift') - of(a, 'drift') > 0 };
};
const NONE = { sea: false, drift: false };
const goTo = (page, where) => page.evaluate((where) => scrollTo({ top: where === 'top' ? 0 : document.querySelector('.hero').offsetHeight + 300, behavior: 'instant' }), where);
const drifting = (page) => expect(page.locator('html')).toHaveAttribute('data-drift', '');

test('the hero\'s field runs on the hero and the drift after it, never both; Pause stops both, and is kept for the visit', async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  await expect.poll(() => drawn(page)).toEqual({ sea: true, drift: false });
  await expect(page.locator('#drift')).toHaveCount(0); // nothing of it is made before its turn
  await goTo(page, 'below');
  await drifting(page);
  await expect.poll(() => drawn(page)).toEqual({ sea: false, drift: true });
  const drift = page.locator('#drift');
  await expect(drift).toHaveAttribute('aria-hidden', 'true');
  expect(await drift.evaluate((c) => { const s = getComputedStyle(c); return [s.position, s.pointerEvents, s.zIndex, c.parentElement.tagName]; })).toEqual(['fixed', 'none', '-1', 'BODY']);
  await goTo(page, 'top');
  await expect.poll(() => drawn(page)).toEqual({ sea: true, drift: false });

  await page.getByRole('button', { name: 'Pause the water' }).click();
  await expect(page.getByRole('button', { name: 'Play the water' })).toBeVisible();
  await expect.poll(() => drawn(page)).toEqual(NONE);
  await goTo(page, 'below');
  await expect.poll(() => drawn(page)).toEqual(NONE);
  // The next page of the visit keeps the pause: its ground is the still picture.
  await page.goto('/gallery');
  await homeReady(page);
  expect(await drawn(page, 30)).toEqual(NONE);
  await expect(page.locator('#drift')).toHaveCount(0);
  await page.goto('/');
  await homeReady(page);
  await expect(page.getByRole('button', { name: 'Play the water' })).toBeVisible();
  expect((await drawn(page, 30)).drift).toBe(false);
});

test('an open window and twenty seconds of stillness stop the drift, and moving starts it again; a touch ripples on bare ground only', async ({ page }) => {
  await page.goto('/gallery');
  await homeReady(page);
  await drifting(page);
  await expect.poll(() => drawn(page)).toMatchObject({ drift: true });

  // A ripple: the one call shore.js makes for it, told by its uniform. Bare ground beside the title, then a tile.
  await page.evaluate(() => {
    window.__rings = 0; const lum = WebGL2RenderingContext.prototype.uniform2f, last = {};
    WebGL2RenderingContext.prototype.uniform2f = function (at, x, y) { if (this.canvas.id === 'drift' && last.x !== undefined && (x !== last.x || y !== last.y)) window.__rings++; if (this.canvas.id === 'drift') { last.x = x; last.y = y; } return lum.call(this, at, x, y); };
  });
  await page.evaluate(drawsAfter, 4);
  await page.evaluate(() => { window.__rings = 0; });
  await page.mouse.click(4, 400);
  await expect.poll(() => page.evaluate(() => window.__rings)).toBeGreaterThan(0);

  await page.getByRole('main').getByRole('button').first().click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await expect.poll(() => drawn(page)).toEqual(NONE);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect.poll(() => drawn(page)).toMatchObject({ drift: true });

  // Nobody touches it: it stops by itself, and the last frame stays.
  await expect.poll(() => drawn(page), { timeout: 30_000, intervals: [2000] }).toEqual(NONE);
  await drifting(page);
  await page.mouse.move(20, 300);
  await page.mouse.move(24, 320);
  await expect.poll(() => drawn(page)).toMatchObject({ drift: true });
});
