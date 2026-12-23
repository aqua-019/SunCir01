// Portal journey 5: a new event starts as a draft, is opened, and shows on the public page; two tabs saving the same
// event: the second is told it changed elsewhere, and nothing of it is saved.
import { test, expect, unique, signIn, sql, homeReady, dropEvent, BASE } from '../support/fixtures.js';
import { eventCard } from '../support/site.js';

// A draft left behind would be on every later journey's Events.
const made = [];
test.afterEach(() => { for (const slug of made.splice(0)) dropEvent(slug); });

test('create a draft, open it, see it on the public page; a second tab is told it changed elsewhere', async ({ page, browser }) => {
  const u = unique();
  const name = `Cove Circuit ${u}`;
  const slug = `e2e-${u}`;
  await signIn(page, 'owner');
  await page.goto('/admin/#new-event');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await page.getByRole('textbox', { name: 'Date', exact: true }).fill('2030-11-16');
  await page.getByRole('textbox', { name: 'Web address', exact: true }).fill(slug);
  await page.getByRole('group', { name: 'Free, paid or hosted' }).getByRole('radio', { name: 'Free' }).check();
  await page.getByRole('textbox', { name: 'Capacity', exact: true }).fill('30');
  await page.getByRole('textbox', { name: 'City', exact: true }).fill('Neptune Beach, FL');
  await page.getByRole('button', { name: 'Save the draft' }).click();
  await expect(page).toHaveURL(new RegExp(`#event/${slug}/details$`));
  expect(sql.value(`select status from public.events where slug = ${sql.literal(slug)}`)).toBe('draft');

  // A draft is not on the site.
  const ctx = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
  const visitor = await ctx.newPage();
  await visitor.goto('/');
  await homeReady(visitor);
  await expect(eventCard(visitor, name)).toHaveCount(0);

  // Open it.
  const status = page.getByRole('group', { name: 'Status' });
  await status.getByRole('radio', { name: 'Open' }).check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(status.getByRole('radio', { name: 'Open' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  expect(sql.value(`select status from public.events where slug = ${sql.literal(slug)}`)).toBe('open');
  await visitor.reload();
  await homeReady(visitor);
  await expect(eventCard(visitor, name)).toContainText('30 of 30 left');
  await expect(eventCard(visitor, name).getByRole('button', { name: 'Register' })).toBeVisible();

  // Two tabs on the same event's Details: the first save wins, the second is told and saves nothing.
  const second = await page.context().newPage();
  await second.goto(`/admin/#event/${slug}/details`);
  await expect(second.getByRole('textbox', { name: 'Venue', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Venue', exact: true }).fill('Town Center Park');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await second.getByRole('textbox', { name: 'Name', exact: true }).fill(`${name} renamed`);
  await second.getByRole('button', { name: 'Save changes' }).click();
  await expect(second.getByRole('alert')).toContainText('Someone else saved this event since you opened it. Nothing you changed was saved.');
  expect(sql.rows(`select name, venue from public.events where slug = ${sql.literal(slug)}`)).toEqual([[name, 'Town Center Park']]);
  // It now shows the event as it is.
  await expect(second.getByRole('textbox', { name: 'Venue', exact: true })).toHaveValue('Town Center Park');
  await ctx.close();
});

// Step 48: an empty Sunset time offers the one worked out for the date and the city, and never fills itself in.
test('an empty Sunset time offers the one worked out for the date, on New event and on Details @phone', async ({ page }) => {
  const u = unique(), slug = `e2e-${u}`;
  made.push(slug);
  // (a screen that is left stays in the page, hidden, with its own Sunset field)
  const sunset = page.locator('[data-screen]:visible').getByLabel('Sunset', { exact: true }), offer = page.getByRole('button', { name: /worked out for this date$/ });
  await signIn(page, 'owner');
  await page.goto('/admin/#new-event');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`Bayshore Circuit ${u}`);
  await expect(offer).toHaveCount(0); // no date yet
  await page.getByLabel('Date', { exact: true }).fill('2027-04-10');
  await expect(offer).toHaveText('Use 7:50 pm, worked out for this date');
  await expect(page.getByText('When the sun sets in Jacksonville Beach that day: this event has no city yet.')).toBeVisible();
  await page.getByRole('textbox', { name: 'City', exact: true }).fill('Tampa, FL');
  await expect(offer).toHaveText('Use 7:52 pm, worked out for this date');
  await expect(page.getByText('When the sun sets in Tampa that day.', { exact: true })).toBeVisible();
  await expect(sunset).toHaveValue('');
  await page.getByRole('textbox', { name: 'Web address', exact: true }).fill(slug);
  await page.getByRole('button', { name: 'Save the draft' }).click();
  await expect(page).toHaveURL(new RegExp(`#event/${slug}/details$`));
  expect(sql.value(`select coalesce(sunset_time::text, 'none') from public.events where slug = ${sql.literal(slug)}`)).toBe('none');

  await expect(sunset).toHaveValue('');
  await offer.click();
  await expect(sunset).toHaveValue('19:52');
  await expect(sunset).toBeFocused();
  await expect(offer).toHaveCount(0);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  expect(sql.value(`select sunset_time::text from public.events where slug = ${sql.literal(slug)}`)).toBe('19:52:00');
});
