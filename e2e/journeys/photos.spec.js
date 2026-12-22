// Step 38: photos through Vercel Image Optimization. The dev server answers the optimizer's address with the original
// file (scripts/dev-server.mjs), so here: which address each picture asks for, that it loads, and what happens when the
// optimizer refuses (Vercel answers 402 past the plan's limit): the original JPEG, asked for once, with no loop.
import { test, expect, homeReady } from '../support/fixtures.js';

const OPTIMIZED = /\/_vercel\/image\?url=[^&]+&w=(384|640|1280|2048)&q=75$/;

/** Every address of a picture the page asked for, in order: a path, or "copy of <path>" for an optimized one. */
function pictures(page) {
  const asked = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname === '/_vercel/image') asked.push('copy of ' + u.searchParams.get('url'));
    else if (u.pathname.endsWith('.jpg') && !u.pathname.endsWith('/logo.jpg')) asked.push(u.pathname);
  });
  return asked;
}

/** Brings each picture into view in turn, for two frames, so a lazy one is asked for. */
const lookAtEach = (page) => page.evaluate(async () => {
  for (const i of document.querySelectorAll('main img')) {
    i.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  }
});

/** Scrolls through the page so every lazy picture is asked for, then waits until each has loaded or failed. */
async function seeAll(page) {
  await lookAtEach(page);
  await page.waitForFunction(() => [...document.querySelectorAll('main img')].every((i) => i.complete && i.currentSrc));
}
const drawn = (page) => page.locator('main img').evaluateAll((list) => list.map((i) => ({ from: i.currentSrc, wide: i.naturalWidth, srcset: i.hasAttribute('srcset') })));

test('every photo on the home page and in the gallery, the reel\'s poster and the viewer load the optimized copy', { tag: '@phone' }, async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  await seeAll(page);
  let list = await drawn(page);
  expect(list.length).toBeGreaterThan(5);
  for (const i of list) {
    expect(i.from).toMatch(OPTIMIZED);
    expect(i.wide, i.from).toBeGreaterThan(0);
  }
  const reel = page.locator('#reel [data-sc="reel"] video');
  await expect(reel).toHaveAttribute('poster', '/_vercel/image?url=%2Fmedia%2Freel-poster.jpg&w=1280&q=75');

  await page.goto('/gallery');
  await homeReady(page);
  await seeAll(page);
  list = await drawn(page);
  expect(list.length).toBeGreaterThan(5);
  for (const i of list) {
    expect(i.from).toMatch(OPTIMIZED);
    expect(i.wide, i.from).toBeGreaterThan(0);
  }

  // The viewer: the photo whole, at its own shape, inside the window.
  await page.getByRole('main').getByRole('button').first().click();
  const photo = page.getByRole('dialog', { name: 'Media viewer' }).getByRole('img');
  await expect.poll(() => photo.evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  const shown = await photo.evaluate((i) => ({ from: i.currentSrc, w: i.clientWidth, h: i.clientHeight, shape: i.getAttribute('width') / i.getAttribute('height'), max: innerWidth }));
  expect(shown.from).toMatch(OPTIMIZED);
  expect(shown.w).toBeGreaterThan(shown.max * 0.3);
  expect(shown.w).toBeLessThanOrEqual(shown.max);
  expect(Math.abs(shown.w / shown.h - shown.shape)).toBeLessThan(0.02);
});

test('when the optimizer refuses, every picture goes back to its original, each asked for once', { tag: '@phone' }, async ({ page }) => {
  await page.route('**/_vercel/image?*', (route) => route.fulfill({ status: 402, contentType: 'text/plain', body: 'Payment required' }));
  const asked = pictures(page);
  await page.goto('/');
  await homeReady(page);
  await seeAll(page);
  await expect.poll(async () => (await drawn(page)).filter((i) => i.srcset || !i.wide)).toEqual([]);
  for (const i of await drawn(page)) expect(i.from).toMatch(/\/media\/[a-z0-9/-]+\.jpg$/);
  await expect(page.locator('#reel [data-sc="reel"] video')).toHaveAttribute('poster', '/media/reel-poster.jpg');
  expect(asked.filter((a, i) => asked.indexOf(a) !== i), 'nothing asked for twice').toEqual([]);

  // The viewer too.
  await page.locator('[data-light]').first().click();
  const photo = page.getByRole('dialog', { name: 'Media viewer' }).getByRole('img');
  await expect.poll(() => photo.evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  expect(await photo.evaluate((i) => i.currentSrc)).toMatch(/\/media\/[a-z0-9-]+\.jpg$/);
});

test('when the original fails too, the page stops there', async ({ page }) => {
  await page.route(/\/_vercel\/image\?|\/media\/thumbs\//, (route) => route.fulfill({ status: 500, body: 'no' }));
  const asked = pictures(page);
  await page.goto('/gallery');
  await homeReady(page);
  const count = await page.locator('main img').count();
  expect(count).toBeGreaterThan(5);
  await lookAtEach(page);
  await expect.poll(() => asked.length).toBe(count * 2);
  await page.waitForTimeout(500); // long enough for a loop to show
  expect(asked.length, 'the copy, then the original, and no more').toBe(count * 2);
});
