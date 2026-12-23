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

/** The live events as /api/events answers them, changed on the way to the page. */
const withEvents = (page, change) => page.route('**/api/events', async (route) => {
  const response = await route.fetch(), json = await response.json();
  json.events.forEach(change);
  await route.fulfill({ response, json });
});

test('with no event open for sign-up, Register says so and goes to the event\'s card (step 47)', { tag: '@phone' }, async ({ page }) => {
  await withEvents(page, (e) => { e.status = 'closed'; });
  await page.goto('/');
  await homeReady(page);
  await page.getByRole('button', { name: 'Register', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Sign-up opens soon.' })).toBeVisible();
  const card = eventCard(page, 'June Circuit');
  await expect(card).toBeInViewport({ ratio: 0.9 });
  await expect(card).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a hosted event has no number of spots: none is drawn, and the bar at the foot says only its date (step 47)', { tag: '@phone' }, async ({ page }) => {
  await withEvents(page, (e) => { e.kind = 'hosted'; });
  await page.goto('/');
  await homeReady(page);
  await expect(page.getByText('Jun 15 spots')).toBeHidden();
  await expect(page.getByRole('definition').filter({ hasText: '$100' }).first(), 'the prize beside it stays').toBeVisible();
  await expect(page.locator('.dock')).toHaveText(/^Jun 15\s*Hosted · guests register free\s*Register$/);
});

test('the overall standings show rank, athlete and points without sliding, with three challenges and with four (step 47)', async ({ page }) => {
  await page.route('**/api/results', async (route) => {
    const response = await route.fetch(), json = await response.json(), first = json.events[0].challenges;
    const missing = ['run', 'pushups', 'squats', 'plank'].find((k) => !first.some((c) => c.challenge === k));
    if (missing) first.push({ ...first[0], challenge: missing });
    // A result with no name of this journey's own: the seed's one has an owner once public-claims.spec.js has run.
    first[0].results = first[0].results.map((r, i) => (i ? r : { ...r, name: null }));
    await route.fulfill({ response, json });
  });
  await page.goto('/');
  await homeReady(page);
  const board = page.getByRole('region', { name: 'Overall standings' }), points = board.getByRole('columnheader', { name: 'Points' });
  const slides = () => board.evaluate((el) => el.scrollWidth - el.clientWidth);
  const pick = page.getByRole('radiogroup', { name: 'Event' }).first().getByRole('radio');
  for (const event of [0, 1]) {
    await pick.nth(event).check();
    for (const width of [360, 390, 768, 1100, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await slides(), `event ${event} at ${width}`).toBe(0);
      const [box, head] = [await board.boundingBox(), await points.boundingBox()];
      expect(head.x + head.width, `the points at ${width}`).toBeLessThanOrEqual(box.x + box.width + 0.5);
    }
  }
  // On a phone a name's chip goes under the name, no wider than its words.
  await page.setViewportSize({ width: 390, height: 844 });
  const chips = [];
  for (const event of [0, 1]) {
    await pick.nth(event).check();
    chips.push(...await board.locator('tbody th .lk-status').evaluateAll((all) => all.map((el) => {
      const words = el.cloneNode(true);
      words.style.cssText = 'position:absolute;width:max-content';
      el.after(words);
      const over = el.offsetWidth - words.offsetWidth;
      words.remove();
      return over;
    })));
  }
  expect(chips.length, 'a chip to measure').toBeGreaterThan(0);
  for (const over of chips) expect(over).toBeLessThanOrEqual(1);
});
