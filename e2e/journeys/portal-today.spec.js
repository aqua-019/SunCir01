// Step 23: the portal in five places. Today lists what needs you, and each row opens its place already filtered; staff
// see no owner's row; the search finds a person and opens their sign-up, also after a reload, and the words never reach
// the address; the old #overview opens Today; on a phone the five places are a bar at the bottom, and Editor Mode hides
// it, with "Portal" back to Today.
import { test, expect, signIn, sql } from '../support/fixtures.js';

const FIND = 'Find a person, pass code or message';
/** The search box that shows: in the header on a computer, at the top of Today on a phone. */
const finder = (page) => page.getByRole('searchbox', { name: FIND }).filter({ visible: true });
const places = (page) => page.getByRole('navigation', { name: 'Portal' });
const needs = (page) => page.getByRole('list', { name: 'What needs you' });
const found = (page) => page.locator('[data-bind="found"]');

async function openToday(page, hash = '') {
  await page.goto(`/admin/${hash}`);
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  await expect(needs(page).getByRole('listitem').first()).toBeVisible();
}

test('Today: the owner\'s rows, and each one opens its place already filtered', async ({ page }) => {
  // Sprint Heat (two unpaid sign-ups) is moved to five days from now, so its unpaid row shows. Put back afterwards,
  // with Spring Circuit, which this test marks past.
  const heat = sql.value(`select event_date::text from public.events where slug = 'jun29'`);
  sql.run(`update public.events set event_date = (now() at time zone 'America/New_York')::date + 5 where slug = 'jun29'`);
  try {
    await signIn(page, 'owner');
    await openToday(page);
    await expect(places(page).getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');

    // New messages: Messages, showing the new ones only.
    const fresh = Number(sql.value(`select count(*) from public.messages where status = 'new'`));
    expect(fresh).toBeGreaterThan(0);
    await needs(page).getByRole('link', { name: new RegExp(`^${fresh} new messages?`) }).click();
    await expect(page).toHaveURL(/#messages\/new$/);
    await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Show messages' }).getByRole('link', { name: new RegExp(`^New ${fresh}$`) }))
      .toHaveAttribute('aria-current', 'true');
    await expect(page.locator('[data-bind="messages"] > li')).toHaveCount(fresh);
    await expect(places(page).getByRole('link', { name: `Messages, ${fresh} new` })).toHaveAttribute('aria-current', 'page');

    // Unpaid sign-ups: the event, showing the unpaid ones only.
    await places(page).getByRole('link', { name: 'Today' }).click();
    await needs(page).getByRole('link', { name: /^2 unpaid sign-ups · \$[\d.]+ owed/ }).click();
    await expect(page).toHaveURL(/#event\/jun29\?show=unpaid$/);
    await expect(page.getByRole('heading', { name: 'Sprint Heat', level: 1 })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Unpaid' })).toBeChecked();
    await expect(places(page).getByRole('link', { name: 'Events' })).toHaveAttribute('aria-current', 'page');

    // The next event is Sprint Heat now: Check-in opens its door screen (step 24), ready to find someone, in Events.
    await places(page).getByRole('link', { name: 'Today' }).click();
    const next = page.locator('[data-bind="next"]');
    await expect(next.getByRole('heading', { name: 'Sprint Heat' })).toBeVisible();
    await expect(next.getByText('In 5 days')).toBeVisible();
    // Step 37: its place after its time, and its crew: confirmed volunteers of the 17 spots the site's roles offer.
    await expect(next.getByText(/ · 5:00 PM · Oceanfront Park · In 5 days$/)).toBeVisible();
    const confirmed = sql.value(`select count(*) from public.messages as m join public.events as e on e.id = m.event_id where e.slug = 'jun29' and m.volunteer_state = 'confirmed'`);
    await expect(next.locator('dd').last()).toHaveText(`${confirmed}of 17`);
    await next.getByRole('link', { name: 'Check-in' }).click();
    await expect(page).toHaveURL(/#event\/jun29\/door$/);
    await expect(page.getByRole('heading', { name: 'Sprint Heat', level: 1 })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Find someone' })).toBeFocused();
    await expect(places(page).getByRole('link', { name: 'Events' })).toHaveAttribute('aria-current', 'page');

    // An open event whose day has gone: marked past from its row, and the row goes.
    await places(page).getByRole('link', { name: 'Today' }).click();
    await needs(page).getByRole('button', { name: 'Mark it past: Spring Circuit' }).click();
    await expect(page.getByRole('status')).toHaveText('Spring Circuit is now past.');
    await expect(needs(page).getByRole('button', { name: 'Mark it past: Spring Circuit' })).toHaveCount(0);
    expect(sql.value(`select status from public.events where slug = 'may25'`)).toBe('past');
  } finally {
    sql.run(`update public.events set event_date = ${sql.literal(heat)} where slug = 'jun29';
      update public.events set status = 'open' where slug = 'may25';`);
  }
});

test('Today for staff: no owner\'s row, no New event, and More without the owners\' places', async ({ page }) => {
  await signIn(page, 'staff');
  await openToday(page);
  await expect(needs(page).getByRole('link', { name: /new messages?/ })).toBeVisible();
  await expect(needs(page).getByRole('button', { name: /^Mark it past/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'New event' })).toHaveCount(0);
  await expect(places(page).getByRole('link')).toHaveText(['Today', 'Events', /^Messages/, 'Editor', 'More']);

  await places(page).getByRole('link', { name: 'More' }).click();
  await expect(page.getByRole('heading', { name: 'More', level: 1 })).toBeVisible();
  const more = page.locator('[data-screen="more"]');
  await expect(more.getByRole('link', { name: /^Photos and video/ })).toBeVisible();
  await expect(more.getByRole('link', { name: /^How the site is set up/ })).toBeVisible();
  for (const owners of ['Email', 'Team', 'Payments']) await expect(more.getByRole('link', { name: new RegExp(`^${owners}`) })).toHaveCount(0);
  await expect(more.getByRole('button', { name: /^Sign out/ })).toBeVisible();

  // An owner's address opens nothing of theirs.
  await page.goto('/admin/#payments');
  await expect(page.getByRole('heading', { name: 'Payments', level: 1 })).toBeHidden();
});

test('the search finds a person and opens their sign-up, also after a reload; the words stay out of the address', async ({ page }) => {
  await signIn(page, 'staff');
  const asked = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/admin/search') asked.push(r); });
  await openToday(page);
  await finder(page).fill('lucia');
  const person = found(page).getByRole('link', { name: /^Lucia Delgado/ });
  await expect(person).toBeVisible();
  await expect(found(page).getByRole('heading', { name: 'People' })).toBeVisible();

  // The words went in the request, never in its address or the page's.
  expect(asked.length).toBeGreaterThan(0);
  for (const r of asked) {
    expect(new URL(r.url()).search).toBe('');
    expect(decodeURIComponent((await r.allHeaders())['x-search'] || '')).toMatch(/^lu/);
  }
  expect(page.url()).not.toContain('lucia');

  await person.click();
  await expect(page).toHaveURL(/#event\/jun15\/signup\/[0-9a-f-]{36}$/);
  const signup = page.getByRole('button', { name: /^Rosa Delgado/ });
  await expect(signup).toHaveAttribute('aria-expanded', 'true');
  await expect(signup).toBeFocused();
  await expect(page.getByRole('heading', { name: 'June Circuit', level: 1 })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'June Circuit', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Rosa Delgado/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: /^Rosa Delgado/ })).toBeFocused();
  expect(page.url()).not.toContain('lucia');

  // Nothing found says so.
  await places(page).getByRole('link', { name: 'Today' }).click();
  await finder(page).fill('zzqx nobody');
  await expect(found(page)).toContainText('Nothing found.');
});

test('the old #overview opens Today', async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/#overview');
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/#today$/);
  await expect(places(page).getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
});

test('on a phone: the five places at the bottom, Messages with its count, and Editor Mode hides them', { tag: '@phone' }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'owner');
  await openToday(page);
  const fresh = Number(sql.value(`select count(*) from public.messages where status = 'new'`));
  const bar = places(page);
  await expect(bar.getByRole('link')).toHaveText(['Today', 'Events', /^Messages/, 'Editor', 'More']);
  await expect(bar.getByRole('link', { name: `Messages, ${fresh} new` })).toBeVisible();
  // Step 32: the bar floats 14 px above the screen's end (portal-frame.spec.js measures the rest).
  const box = await bar.boundingBox();
  expect(box.y + box.height).toBeGreaterThan(844 - 14 - 2);
  expect(box.y + box.height).toBeLessThan(844 - 14 + 2);
  expect(box.y).toBeGreaterThan(844 / 2);
  for (const link of await bar.getByRole('link').all()) expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  // On a phone the search is at the top of Today, not in the header.
  await expect(finder(page)).toHaveAttribute('id', 'find-today');

  // A place inside More (Photos and video) keeps More current.
  await bar.getByRole('link', { name: 'More' }).click();
  await page.locator('[data-screen="more"]').getByRole('link', { name: /^Photos and video/ }).click();
  await expect(page.getByRole('heading', { name: 'Photos and video', level: 1 })).toBeVisible();
  await expect(bar.getByRole('link', { name: 'More' })).toHaveAttribute('aria-current', 'page');

  await bar.getByRole('link', { name: 'Editor' }).click();
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(bar).toBeHidden();
  await page.getByRole('link', { name: '← Portal' }).click();
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  await expect(bar).toBeVisible();
});
