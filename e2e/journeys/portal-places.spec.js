// Portal journeys: changes of place (step 47, docs/look.md "Page changes"). Each ends on the right screen with the focus
// where it was before step 47, already there while the picture moves; a second press ends the first; a swipe back the
// browser draws itself, reduced motion and Motion off start none.
import { test, expect, signIn } from '../support/fixtures.js';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Every view transition the page starts: which change it is, and how it ended.
  await page.addInitScript(() => {
    window.changes = [];
    const start = Document.prototype.startViewTransition;
    if (!start) return;
    Document.prototype.startViewTransition = function (update) {
      const one = { kind: document.documentElement.getAttribute('data-lk-go'), drawn: null, over: false };
      window.changes.push(one);
      const t = start.call(this, update);
      t.ready.then(() => { one.drawn = true; one.focus = document.activeElement && (document.activeElement.id || document.activeElement.getAttribute('href')); }, () => { one.drawn = false; });
      t.finished.then(() => { one.over = true; });
      return t;
    };
  });
});
const kinds = (page) => page.evaluate(() => window.changes.map((c) => c.kind));
const settled = (page) => expect.poll(() => page.evaluate(() => window.changes.every((c) => c.over))).toBe(true);
const places = (page) => page.getByRole('navigation', { name: 'Portal' });
const parts = (page) => page.getByRole('navigation', { name: 'This event' });

test('between the portal\'s places a chevron crosses in the direction of the bar; between an event\'s parts the content fades through', { tag: '@phone' }, async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/#today');
  const events = places(page).getByRole('link', { name: 'Events' }), today = places(page).getByRole('link', { name: 'Today' });
  await expect(events).toBeVisible();

  await events.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Events' })).toBeVisible();
  await expect(events).toHaveAttribute('aria-current', 'page');
  await settled(page);
  await today.click();
  await expect(page.getByRole('heading', { level: 1, name: /^(Today|Good )/ })).toBeVisible();
  await settled(page);
  expect(await kinds(page)).toEqual(['next', 'back']);
  expect(await page.evaluate(() => window.changes.every((c) => c.drawn))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-lk-go')), 'and it leaves nothing behind').toBe(false);

  // The parts of an event, its door among them, with the focus in Find as ever.
  await page.goto('/admin/#event/jun15');
  await expect(parts(page)).toBeVisible();
  await settled(page);
  await page.evaluate(() => { window.changes.length = 0; });
  await parts(page).getByRole('link', { name: 'Results' }).click();
  await expect(parts(page).getByRole('link', { name: 'Results' })).toHaveAttribute('aria-current', 'page');
  await settled(page);
  expect(await kinds(page)).toEqual(['part']);
  await page.goto('/admin/#event/jun15/door');
  await expect(page.getByRole('searchbox', { name: 'Find someone' })).toBeFocused();
  await settled(page);
  expect(await kinds(page)).toEqual(['part', 'part']);
});

test('the focus is where it goes before the picture has finished', async ({ page }) => {
  await signIn(page, 'staff');
  await page.goto('/admin/#messages');
  await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => { window.changes.length = 0; location.hash = '#event/jun15/door'; });
  const find = page.getByRole('searchbox', { name: 'Find someone' });
  await expect(find).toBeFocused();
  await settled(page);
  expect(await page.evaluate(() => window.changes.map((c) => [c.kind, c.focus]))).toEqual([['back', await find.getAttribute('id')]]);
});

test('a second press during a change ends the first at once, and lands', async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/#today');
  const go = (name) => places(page).getByRole('link', { name });
  await expect(go('Events')).toBeVisible();
  await page.waitForLoadState('networkidle');
  // Pressed through the picture of the first change, 80 ms in: with the mouse itself, where the link stands.
  const more = await go('More').boundingBox();
  await go('Events').click();
  await page.waitForTimeout(80);
  expect(await page.evaluate(() => window.changes[0].over), 'the first is still under way').toBe(false);
  await page.mouse.click(more.x + more.width / 2, more.y + more.height / 2);
  await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
  await expect(go('More')).toHaveAttribute('aria-current', 'page');
  await settled(page);
  expect(await kinds(page)).toEqual(['next', 'next']);
});

test('none is started where the browser drew its own, under reduced motion, or with Motion off', { tag: '@phone' }, async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/#today');
  const events = places(page).getByRole('link', { name: 'Events' }), messages = places(page).getByRole('link', { name: 'Messages' });
  await expect(events).toBeVisible();
  // A swipe that the browser draws itself says so on popstate, just before the address changes.
  const swipe = (on) => page.evaluate((v) => Object.defineProperty(PopStateEvent.prototype, 'hasUAVisualTransition', { configurable: true, get: () => v }), on);
  await swipe(true);
  await page.evaluate(() => { location.hash = '#more'; });
  await expect(places(page).getByRole('link', { name: 'More' })).toHaveAttribute('aria-current', 'page');
  await swipe(false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await events.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Events' })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => document.documentElement.setAttribute('data-motion', 'off'));
  await messages.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
  expect(await kinds(page)).toEqual([]);
});
