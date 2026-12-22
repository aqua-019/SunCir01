// The home page's top half in the 0.6 look (step 29): the phone menu, one Register at a time on a phone, the hero
// card's See the board, and the top with no event ahead.
// Journeys tagged @phone also run at 1440 in Chromium; the phone ones set a phone's width there, since a computer has
// no menu and no bottom bar.
import { test, expect, homeReady, signIn, adminCall, sql } from '../support/fixtures.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');

async function phoneHome(page) {
  if ((page.viewportSize()?.width ?? 0) > 900) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await homeReady(page);
}

/** The bottom bar's Register and the header's, as a phone shows them (one of the two at a time). */
const dockRegister = (page) => page.getByRole('banner').getByRole('button', { name: 'Register', exact: true });
const barRegister = (page) => page.locator('.dock').getByRole('button');

test('@phone the menu opens and closes by its button and by Escape, takes focus and gives it back, and a link goes there', async ({ page }) => {
  await phoneHome(page);
  const open = page.getByRole('button', { name: 'Menu', exact: true });
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeHidden();

  // The button opens it; focus goes in, to Close; the curtain covers the page, which is inert behind it.
  await open.click();
  await expect(menu).toBeVisible();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  const close = menu.getByRole('button', { name: 'Close the menu' });
  await expect(close).toBeFocused();
  expect(await page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight - 40)?.closest('#sc-menu'))).toBe(true);
  expect(await page.evaluate(() => document.querySelector('main').matches(':modal, :modal *'))).toBe(false);
  await expect(menu.getByRole('navigation').getByRole('link')).toHaveText(['Results', 'Events', 'Book', 'Volunteer', 'FAQ']);

  // Escape closes it, and focus is back on the menu button.
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(open).toBeFocused();
  await expect(open).toHaveAttribute('aria-expanded', 'false');

  // So does its close button.
  await open.click();
  await close.click();
  await expect(menu).toBeHidden();
  await expect(open).toBeFocused();

  // A link closes it and goes to its section.
  await open.click();
  await menu.getByRole('link', { name: 'FAQ', exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(/#faq$/);
  await expect(page.locator('#faq')).toBeInViewport();
});

test('@phone a hidden section has no link in the menu', async ({ page }) => {
  clear();
  try {
    await signIn(page, 'owner');
    const site = await adminCall(page, 'site');
    const doc = structuredClone(site.data.default);
    doc.sections.find((s) => s.type === 'crew').show = 'none';
    const saved = await adminCall(page, 'site/draft', { doc, updated_at: null });
    expect(saved.status).toBe(200);
    expect((await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at })).status).toBe(200);

    await phoneHome(page);
    await expect(page.locator('#crew')).toHaveCount(0);
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'Menu' });
    await expect(menu.getByRole('navigation').getByRole('link')).toHaveText(['Results', 'Events', 'Book', 'FAQ']);
    await expect(page.locator('#sc-menu a[href="#crew"]')).toHaveCount(0);
  } finally {
    clear();
  }
});

test('@phone one Register at a time: the header\'s on the hero, the bottom bar\'s once the hero has gone by', async ({ page }) => {
  await phoneHome(page);
  await expect(dockRegister(page)).toBeVisible();
  await expect(barRegister(page)).toBeHidden();

  await page.locator('#events').scrollIntoViewIfNeeded();
  await expect(barRegister(page)).toBeVisible();
  await expect(dockRegister(page)).toBeHidden();
  await expect(page.locator('.dock')).toContainText(/\$\d+/);

  // Back at the top, the header's again.
  await page.evaluate(() => scrollTo(0, 0));
  await expect(dockRegister(page)).toBeVisible();
  await expect(barRegister(page)).toBeHidden();

  // Either one opens sign-up for the featured event.
  await page.locator('#events').scrollIntoViewIfNeeded();
  await barRegister(page).click();
  await expect(page.getByRole('dialog', { name: 'Register' })).toBeVisible();
});

test('the hero card\'s See the board goes to the results board', async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  await page.locator('.board').getByRole('link', { name: 'See the board' }).click();
  await expect(page).toHaveURL(/#board$/);
  await expect(page.locator('#board')).toBeInViewport();
});

test('with no event ahead there is no Register anywhere, and the card says Coming soon', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2031-01-10T17:00:00Z')); // after every test event
  await page.goto('/');
  await homeReady(page);
  await expect(page.locator('.board').getByText('Coming soon')).toBeVisible();
  await expect(page.locator('.board').locator('.b-wells')).toHaveText('–days–hrs–min–sec'); // the wells are empty, their units stay (step 37)
  await expect(page.getByRole('banner').getByRole('button', { name: 'Register' })).toHaveCount(0);
  await expect(page.locator('.dock').getByRole('button')).toHaveCount(0);
  await expect(page.locator('.board').getByRole('button')).toHaveCount(0);
});
