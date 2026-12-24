// Step 32: the portal's frame in the 0.6 look. On a phone the five places are a glass bar floating at the bottom (64 px
// tall, 12 px from the sides, 14 px above the screen's end), the current place marked, Messages with its count, and the
// last line of a long screen never under it. On a computer they are glass segmented tabs under the top bar, centred.
// Every screen opens from its place or from More, and Portal colours changes the frame at once.
import { test, expect, signIn, sql } from '../support/fixtures.js';

const places = (page) => page.getByRole('navigation', { name: 'Portal' });

async function open(page, hash, heading) {
  await page.goto(`/admin/${hash}`);
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
}

test('on a phone: the bar floats at the bottom, marks the current place, and covers no line of a long screen', { tag: '@phone' }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'owner');
  await open(page, '', 'Today');
  const bar = places(page);
  const box = await bar.boundingBox();
  expect(Math.round(box.height)).toBe(64);
  expect(Math.round(box.x)).toBe(12);
  expect(Math.round(390 - box.x - box.width)).toBe(12);
  expect(Math.round(844 - box.y - box.height)).toBe(14);

  // The current place: marked for a screen reader, and drawn in ink with its icon in the sun.
  const today = bar.getByRole('link', { name: 'Today' });
  await expect(today).toHaveAttribute('aria-current', 'page');
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);
  const fresh = Number(sql.value(`select count(*) from public.messages where status = 'new'`));
  const messages = bar.getByRole('link', { name: `Messages, ${fresh} new` });
  await expect(messages).toBeVisible();
  await expect(messages.locator('.count')).toHaveText(String(fresh));
  await messages.click();
  await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
  await expect(messages).toHaveAttribute('aria-current', 'page');
  await expect(today).not.toHaveAttribute('aria-current', 'page');

  // A long screen (the help's topics), scrolled to its end: its last line is above the bar.
  await open(page, '#help', 'How do I…');
  const last = page.locator('.hp-item').last();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(last).toBeInViewport();
  const lastBox = await last.boundingBox();
  const barBox = await bar.boundingBox();
  expect(lastBox.y + lastBox.height, 'the last line ends above the bar').toBeLessThanOrEqual(barBox.y);
});

test('on a computer: the five places as glass segmented tabs under the top bar, centred, the content at most 1280 px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'owner');
  await open(page, '', 'Today');
  const bar = places(page);
  await expect(bar.getByRole('link')).toHaveText(['Today', 'Events', /^Messages/, 'Editor', 'More']);
  const box = await bar.boundingBox();
  const top = await page.locator('header.ad-bar').boundingBox();
  expect(box.y, 'under the top bar').toBeGreaterThanOrEqual(top.y + top.height);
  expect(box.y, 'at the top of the screen').toBeLessThan(200);
  expect(Math.abs(box.x + box.width / 2 - 720), 'centred').toBeLessThanOrEqual(1);
  for (const link of await bar.getByRole('link').all()) expect(Math.round((await link.boundingBox()).height)).toBe(40);
  await expect(bar.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
  // The search is in the top bar on a computer, as a glass field.
  await expect(page.locator('header.ad-bar').getByRole('searchbox', { name: 'Find a person, pass code or message' })).toBeVisible();
  const main = await page.locator('main .screen:not([hidden])').boundingBox();
  expect(main.width, 'from 1100 px, up to 1280 (step 48)').toBe(1280);
  // 390 to 1099 px: as it was
  await page.setViewportSize({ width: 1099, height: 900 });
  expect((await page.locator('main .screen:not([hidden])').boundingBox()).width).toBe(1035);
});

test('every screen opens from its place or from More, in the new look', async ({ page }) => {
  await signIn(page, 'owner');
  await open(page, '', 'Today');
  const bar = places(page);
  await bar.getByRole('link', { name: 'Events' }).click();
  await expect(page.getByRole('heading', { name: 'Events', level: 1 })).toBeVisible();
  // New event is the owner's one Sun on Events; Bookings is Clear glass.
  await expect(page.getByRole('link', { name: 'New event' })).toHaveClass(/lk-sun/);
  await page.getByRole('link', { name: 'Bookings' }).click();
  await expect(page.getByRole('heading', { name: 'Bookings', level: 1 })).toBeVisible();

  const fromMore = [['Photos and video', 'Photos and video'], ['Email', 'Email'], ['Team', 'Team'], ['Payments', 'Payments'],
    ['Numbers', 'Numbers'], ['Activity', 'Activity'], ['How the site is set up', 'How the site is set up'], ['How do I…', 'How do I…']];
  for (const [row, heading] of fromMore) {
    await bar.getByRole('link', { name: 'More' }).click();
    await expect(page.getByRole('heading', { name: 'More', level: 1 })).toBeVisible();
    await page.locator('[data-screen="more"]').getByRole('link', { name: new RegExp(`^${row}`) }).click();
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'More' })).toHaveAttribute('aria-current', 'page');
  }
  await bar.getByRole('link', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('heading', { name: 'Set a new password', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save new password' })).toHaveClass(/lk-sun/);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: /^Sign out/ })).toHaveClass(/lk-ledge/);
});

test('Portal colours changes the frame at once', async ({ page }) => {
  await signIn(page, 'owner');
  await open(page, '#more', 'More');
  const barColour = () => page.locator('header.ad-bar').evaluate((el) => getComputedStyle(el).backgroundColor);
  const tabsColour = () => places(page).evaluate((el) => getComputedStyle(el).backgroundColor);
  const before = [await barColour(), await tabsColour()];
  const group = page.getByRole('group', { name: 'Portal colours' });
  await group.getByRole('radio', { name: 'Sunrise' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-portal-set', 'sunrise');
  await expect.poll(barColour).not.toBe(before[0]);
  await expect.poll(tabsColour).not.toBe(before[1]);
  await expect(group.locator('.set-opt', { has: page.getByRole('radio', { name: 'Sunrise' }) }).getByText('On this browser', { exact: true })).toBeVisible();
  await expect(group.getByText('On this browser', { exact: true }).filter({ visible: true })).toHaveCount(1);
  await group.getByRole('radio', { name: 'Dusk' }).check();
  await expect.poll(barColour).toBe(before[0]);
  await page.evaluate(() => localStorage.removeItem('sc-portal-set'));
});
