// Public journeys 1, 7 and 9: the home page's live numbers, the results board, and the page with /api unreachable.
import { test, expect, homeReady } from '../support/fixtures.js';
import { eventCard } from '../support/site.js';

test('home loads the live events, spots left and volunteer counts', { tag: '@phone' }, async ({ page, request }) => {
  const live = (await (await request.get('/api/events')).json()).events;
  const jun15 = live.find((e) => e.slug === 'jun15');
  await page.goto('/');
  await homeReady(page);

  // The featured event is the first open one, from the database (data.js has no 2030 events).
  const hero = page.getByRole('main');
  await expect(hero.getByRole('definition').first()).toHaveText('Sat, Jun 15');
  await expect(page.getByText('Next Circuit', { exact: true })).toBeVisible();

  // Each card's spots left, of how many, are the numbers /api/events answers.
  const jul20 = live.find((e) => e.slug === 'jul20');
  await expect(eventCard(page, 'June Circuit')).toContainText(`${jun15.spots_left} of 60 left`);
  await expect(eventCard(page, 'July Circuit')).toContainText(`${jul20.spots_left} of ${jul20.capacity} left`);
  await expect(eventCard(page, 'Harbor Works Day')).toContainText('Hosted · guests register free');
  await expect(eventCard(page, 'October Night Circuit')).toContainText('Sign-up opens soon');
  // Neither the draft nor the event whose date has gone is listed.
  await expect(eventCard(page, 'September Circuit')).toHaveCount(0);
  await expect(eventCard(page, 'Spring Circuit')).toHaveCount(0);
  await expect(page.getByRole('definition').filter({ hasText: /of 60 spots left$/ })).toHaveText(`${jun15.spots_left} of 60 spots left`);

  // The volunteer board counts the offers saved for the featured event.
  const filled = (role) => (jun15.volunteers[role] || 0);
  const timers = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Timers' }) });
  await expect(timers).toContainText(`${Math.min(filled('timers'), 4)} of 4 filled`);
  const reps = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Rep counters' }) });
  await expect(reps).toContainText(`${Math.min(filled('reps'), 6)} of 6 filled`);
});

test('the board opens on the newest published event, and its tabs switch events', async ({ page, request }) => {
  const { events } = await (await request.get('/api/results')).json();
  const [newest, older] = events;
  const label = (iso) => { const [y, m, d] = iso.split('-'); return `${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m - 1]} ${+d}`; };
  await page.goto('/');
  await homeReady(page);

  const board = page.getByRole('radiogroup', { name: 'Event' }).first();
  await expect(board.getByRole('radio', { name: label(newest.date) })).toBeChecked();
  await expect(page.getByText(`Event page · ${newest.name} · ${label(newest.date)}, ${newest.date.slice(0, 4)}`)).toBeVisible();
  const first = newest.challenges[0].results.find((r) => r.name);
  await expect(page.getByRole('region', { name: 'Overall standings' })).toContainText(first.name);

  await board.getByRole('radio', { name: label(older.date) }).check();
  await expect(page.getByText(`Event page · ${older.name} · ${label(older.date)}, ${older.date.slice(0, 4)}`)).toBeVisible();
  const tabs = page.getByRole('tablist', { name: 'Challenge' });
  await expect(tabs.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
  const second = tabs.getByRole('tab').nth(1);
  await second.click();
  await expect(second).toHaveAttribute('aria-selected', 'true');
});

test('with /api unreachable the page lists data.js events with no headcounts and says sign-up is unavailable', async ({ page }) => {
  // data.js holds Dec 19, 2026 and Apr 10, 2027: the page's clock is set before both, so neither has gone by.
  await page.clock.setFixedTime(new Date('2026-12-01T12:00:00-05:00'));
  await page.route('**/api/**', (route) => route.abort('connectionrefused'));
  await page.goto('/');
  await page.waitForFunction(() => !document.querySelector('.ld'));

  await expect(page.getByText('Sign-up is unavailable right now. Please try again later.').first()).toBeVisible();
  const cards = page.getByRole('article');
  await expect(cards.first()).toBeVisible();
  await expect(eventCard(page, 'June Circuit')).toHaveCount(0);
  await expect(page.getByText(/\d+ (of \d+|spots) left/)).toHaveCount(0);
  // The fallback results still show, with nothing said.
  await expect(page.getByRole('region', { name: 'Overall standings' })).toBeVisible();
  // Pressing Register says so too (the header's: from step 29 the hero's card has none).
  await page.getByRole('banner').getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sign-up is unavailable right now.' }).last()).toBeVisible();
});
