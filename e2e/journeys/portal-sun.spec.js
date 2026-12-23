// Step 48: the portal follows the sun. Today through an event's day at four hours (the fakes' clock), the next job and
// where it opens; a day with no event, and nothing planned; Events as a line in time; and, on a computer, an open message
// beside the list. All of it on a phone as well.
import { test, expect, signIn, sql, unique } from '../support/fixtures.js';
import { dayIn, makeNight, addResults, publish, dropNight } from '../support/night.js';

const band = (page) => page.getByRole('region', { name: 'The day' });
const job = (page) => band(page).locator('.lk-job');
const phone = (page) => page.viewportSize().width < 1000;

/** Today, read afresh at this hour of today. */
async function at(page, settings, clock) {
  await settings({ clock });
  await page.goto('/admin/');
  await page.reload();
  await expect(band(page).locator('.lk-sky-t')).toBeVisible();
}

test('@phone an event\'s day: the next job at each hour, and where it opens', async ({ page, settings }) => {
  const u = unique(), night = makeNight(u, { people: 12, here: 5, paid: 9, unsigned: 2 }), slug = night.slug;
  try {
    await signIn(page, 'owner');

    // Noon: the doors are at 3. Who has not paid, and the event's sign-ups, filtered.
    await at(page, settings, '12:00');
    await expect(band(page).locator('.lk-sky-t')).toHaveText('12:00 PM');
    await expect(band(page)).toContainText(/Doors 3:00 PM, Start 4:00 PM, Sunset 5:49 PM/);
    await expect(band(page)).toContainText('in, of 12 going');
    await expect(band(page)).toContainText('$180');
    await expect(band(page)).toContainText('2waivers to sign');
    await expect(band(page).locator('.lk-dots > *')).toHaveCount(12);
    await expect(job(page)).toContainText('Get the door list ready');
    await expect(job(page)).toContainText('3 not paid');
    await job(page).click();
    await expect(page).toHaveURL(new RegExp(`#event/${slug}\\?show=unpaid$`));
    await expect(page.getByRole('radio', { name: 'Unpaid' })).toBeChecked();

    // Half past three: people come in. The door.
    await at(page, settings, '15:30');
    await expect(job(page)).toContainText('Check people in');
    await expect(job(page)).toContainText('7 still to come');
    await job(page).click();
    await expect(page).toHaveURL(new RegExp(`#event/${slug}/door$`));

    // Half past four: it has started, and no challenge has results.
    await at(page, settings, '16:30');
    await expect(job(page)).toContainText('Enter results');
    await expect(job(page)).toContainText('3 challenges have no results yet');
    await job(page).click();
    await expect(page).toHaveURL(new RegExp(`#event/${slug}/results$`));

    // Eight in the evening: they are in, with two level for a prize place.
    addResults(slug, { run: [['Trey', 62], ['Ana', 65], ['Kai', 70]], pushups: [['Trey', 50], ['Ana', 48], ['Kai', 48]], plank: [['Trey', 90], ['Ana', 95], ['Kai', 80]] });
    await at(page, settings, '20:00');
    await expect(job(page)).toContainText('Check the ties');
    await job(page).click();
    await expect(page).toHaveURL(new RegExp(`#event/${slug}/results\\?at=ties$`));
    await expect(page.getByRole('tab', { name: /^Pushups/ }).or(page.getByRole('radio', { name: /^Pushups/ })).or(page.getByRole('link', { name: /^Pushups/ })).or(page.getByRole('button', { name: /^Pushups/ })).first()).toBeVisible();
    await expect(page.locator(':focus')).toContainText(/Ana|Kai/);

    // The tie settled: the button that puts them on the site.
    sql.run(`update public.results set value = 47 where name = 'Kai' and challenge = 'pushups' and event_id = (select id from public.events where slug = ${sql.literal(slug)})`);
    await at(page, settings, '20:05');
    await expect(job(page)).toContainText('Put the results on the site');
    await expect(job(page)).toContainText('9 results are in');
    await job(page).click();
    await expect(page.getByRole('button', { name: /^Publish results/ })).toBeFocused();

    // On the site: everyone hears of it, while email is on.
    publish(slug);
    await at(page, settings, '20:10');
    await expect(job(page)).toContainText('Send everyone the results');
    await job(page).click();
    await expect(page.getByRole('heading', { name: /^Email/ }).first()).toBeVisible();
    await settings({ email: false });
    await page.goto('/admin/');
    await page.reload();
    await expect(band(page).locator('.lk-sky-t')).toBeVisible();
    await expect(job(page)).toHaveCount(0);
  } finally {
    dropNight(slug);
  }
});

test('@phone a staff member is never given an owner\'s job, nor what was taken', async ({ page, settings }) => {
  const u = unique(), { slug } = makeNight(u, { people: 4, here: 4, unsigned: 0 });
  try {
    addResults(slug, { run: [['Trey', 62]], pushups: [['Trey', 50]], plank: [['Trey', 90]] });
    publish(slug);
    await signIn(page, 'staff');
    await at(page, settings, '20:00');
    await expect(band(page)).toContainText('in, of 4 going');
    await expect(job(page)).toHaveCount(0);
    await expect(band(page)).not.toContainText('taken today');
  } finally {
    dropNight(slug);
  }
});

test('@phone a day with no event shows the next one\'s own sunset; with nothing planned, today\'s sky', async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/');
  await expect(band(page)).toContainText(/In \d+ days/);
  await expect(band(page)).toContainText('June Circuit');
  await expect(band(page)).toContainText('sunset 8:26 PM');
  await expect(band(page).getByRole('link')).toHaveCount(0);

  const was = sql.rows(`select slug, status from public.events where status in ('open', 'closed')`);
  sql.run(`update public.events set status = 'draft' where status in ('open', 'closed')`);
  try {
    await page.reload();
    await expect(band(page)).toContainText('Nothing planned yet');
    await expect(page.getByText('No event coming up. The next one shows here')).toBeVisible();
    await expect(page.getByRole('link', { name: 'New event' })).toBeVisible();
  } finally {
    was.forEach(([slug, status]) => sql.run(`update public.events set status = ${sql.literal(status)} where slug = ${sql.literal(slug)}`));
  }
});

test('@phone Events is a line in time: past, today, the next one with what is ready, later and drafts', async ({ page }) => {
  const u = unique(), next = makeNight(u, { people: 6, paid: 4, event_date: dayIn(3), capacity: 40 });
  try {
    await signIn(page, 'owner');
    await page.goto('/admin/#events');
    const line = page.locator('[data-bind="events"]');
    const now = line.getByRole('heading', { name: /^Today, / });
    await expect(now).toBeVisible();
    await expect(line.getByRole('heading')).toHaveText(['Past', /^Today, /, 'Later', 'Drafts · not on the site']);

    // Past: who won, how many came, the older ones folded; every link is still there.
    await expect(line.getByRole('link', { name: /October Circuit/ })).toContainText('Trey won');
    await expect(line.getByRole('link', { name: /November Circuit/ })).toContainText('3 came');
    await line.getByText('Earlier events (2)').click();
    await expect(line.getByRole('link', { name: /February Circuit/ })).toBeVisible();

    // The next one: its days, its numbers, and four things that are ready or not, each a link to where it is done.
    const card = line.locator('.ev-next');
    await expect(card).toContainText('In 3 days');
    await expect(card).toContainText('6 of 40 going');
    await expect(card).toContainText('34 spots left');
    await expect(card).toContainText('2 unpaid');
    const ready = card.getByRole('list', { name: 'What is ready' });
    await expect(ready.getByRole('link')).toHaveCount(4);
    await expect(ready.getByRole('link', { name: 'Flyer none yet' })).toHaveAttribute('href', `#event/${next.slug}/photos`);
    await expect(ready.getByRole('link', { name: 'Volunteers 0 of 17' })).toHaveAttribute('href', `#event/${next.slug}/volunteers`);
    await expect(ready.getByRole('link', { name: 'Reminder not sent' })).toHaveAttribute('href', `#event/${next.slug}?do=email`);
    if (!phone(page)) { // beside the line, not on it
      const [a, b] = [await now.boundingBox(), await card.boundingBox()];
      expect(b.x).toBeGreaterThan(a.x + 600);
    }
    // Later and drafts open as before. By address: other journeys leave drafts of their own, one of them named after June's.
    await expect(line.locator('.is-later a[href="#event/jun15"]')).toBeVisible();
    await expect(line.locator('.is-drafts a[href="#event/sep14"]')).toBeVisible();
    await card.getByRole('link', { name: /Low Tide Circuit/ }).click();
    await expect(page.getByRole('heading', { name: new RegExp(`Low Tide Circuit ${u}`), level: 1 })).toBeVisible();
  } finally {
    dropNight(next.slug);
  }
});

test('@phone Messages: on a computer the open one stands beside the list, one at a time; on a phone it opens in its row', async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/#messages/all');
  const list = page.locator('[data-bind="messages"]');
  const hal = list.locator('.msg').filter({ hasText: 'Hal Brenner' }), rosa = list.locator('.msg').filter({ hasText: 'Rosa Delgado' });
  const none = page.getByText('Choose a message to read it here');
  await expect(hal).toBeVisible();
  await expect(none).toBeVisible({ visible: !phone(page) });
  await hal.locator('summary').click();
  await expect(hal.locator('.msg-text').first()).toBeVisible();
  await expect(none).toBeHidden();
  const row = await hal.locator('summary').boundingBox(), body = await hal.locator('.msg-body').boundingBox();
  if (phone(page)) {
    expect(body.y).toBeGreaterThanOrEqual(row.y + row.height - 1);
    return;
  }
  expect(body.x).toBeGreaterThan(row.x + row.width);
  expect(body.x + body.width).toBeLessThanOrEqual(1361);
  // the next one takes its place, by the keyboard as well
  await rosa.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(rosa.locator('.msg-text').first()).toBeVisible();
  await expect(hal.locator('.msg-body')).toBeHidden();
  await rosa.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(rosa.getByRole('textbox', { name: 'Reply' })).toBeVisible();
});
