// Numbers and Activity (step 27). Two past events made by hand (test/fixtures/numbers.mjs), whose every number is
// known: the owner sees them as a chart and as a table and downloads them without a name in the file; staff see the
// same counts with no money and no names; Activity shows an owner's own change in words, filtered to one kind.
// Step 34: the chart and the payments bar in each portal colour set, their colours the set's tokens, drawn again when
// the set changes with Numbers open; past events laid over as filter chips. Step 37: Numbers on a phone.
import { test, expect, unique, signIn, sql, adminCall } from '../support/fixtures.js';
import { numbersSql, numbersGoneSql, slugs, FALL, SPRING, EXPECTED } from '../../test/fixtures/numbers.mjs';

/** The two events, under a prefix of their own, and removed again after the test. */
function withEvents() {
  const prefix = `e2e-num-${unique()}-`;
  sql.run(numbersSql(prefix));
  return { prefix, ...slugs(prefix), gone: () => sql.run(numbersGoneSql(prefix)) };
}

const picker = (page) => page.getByRole('region', { name: 'Numbers', exact: true }).getByRole('combobox', { name: 'Event', exact: true });
const filter = (page, name) => page.getByRole('region', { name: 'Activity', exact: true }).getByRole('combobox', { name, exact: true });
const tile = (page, label) => page.locator('.nb-tiles .lk-stat').filter({ has: page.getByText(label, { exact: true }) }).locator('b');

test('the owner\'s Numbers: the chart, the same numbers as a table, and a download with no names', async ({ page }) => {
  const ev = withEvents();
  try {
    await signIn(page, 'owner');
    await page.goto(`/admin/#numbers/${ev.fall}?compare=${ev.spring}`);
    await expect(page.getByRole('heading', { name: 'Numbers', level: 1 })).toBeVisible();
    await expect(picker(page)).toHaveValue(ev.fall);

    // The event's own numbers.
    await expect(tile(page, 'people going')).toHaveText(String(EXPECTED.fall.people));
    await expect(page.locator('.nb-tiles')).toContainText(`${EXPECTED.fall.adults} adults · ${EXPECTED.fall.youth} youth`);
    await expect(tile(page, 'sign-ups')).toHaveText(String(EXPECTED.fall.registrations));
    await expect(tile(page, 'walk-up')).toHaveText(String(EXPECTED.fall.walk_ups));
    await expect(tile(page, 'checked in')).toHaveText(String(EXPECTED.fall.checked_in));
    await expect(tile(page, 'no-shows')).toHaveText(String(EXPECTED.fall.no_shows));
    await expect(tile(page, 'volunteer confirmed')).toHaveText(String(EXPECTED.fall.volunteers));
    await expect(tile(page, 'on the waitlist')).toHaveText(String(EXPECTED.fall.waitlist));
    await expect(page.locator('.nb-tiles')).toContainText(`${EXPECTED.fall.waitlist_people} people`);

    // The chart: a bar for each day anyone signed up, the total's line, the spring run's laid over it, and a key.
    const chart = page.locator('.nb-plot svg');
    await expect(chart).toBeVisible();
    await expect(chart.locator('.nb-bar')).toHaveCount(EXPECTED.fall.days.length);
    await expect(chart.locator('path.nb-line')).toHaveCount(2);
    await expect(page.locator('.nb-legend')).toContainText(FALL.name);
    await expect(page.locator('.nb-legend')).toContainText(SPRING.name);

    // The table under it holds the same numbers, for screen readers until it is shown.
    const fallTable = page.getByRole('table', { name: `${FALL.name}: sign-ups per day` });
    await expect(fallTable).toBeAttached();
    await page.getByRole('button', { name: 'Show as a table' }).click();
    await expect(fallTable).toBeVisible();
    const rows = fallTable.locator('tbody tr');
    await expect(rows).toHaveCount(EXPECTED.fall.days.length);
    const cells = await rows.evaluateAll((trs) => trs.map((tr) => [...tr.children].slice(1).map((c) => Number(c.textContent))));
    expect(cells).toEqual(EXPECTED.fall.days.map((d) => [d.days_before, d.people, d.total]));
    await expect(page.getByRole('table', { name: `${SPRING.name}: sign-ups per day` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hide the table' })).toBeVisible();

    // Owners: how people paid, and who came back (by email and name).
    await expect(page.getByRole('heading', { name: 'How people paid' })).toBeVisible();
    const paid = page.getByRole('table', { name: FALL.name, exact: true });
    await expect(paid.getByRole('row', { name: /^Paid online with PayPal/ })).toContainText('$20.00');
    await expect(paid.getByRole('row', { name: /^Comp/ })).toContainText('$40.00');
    await expect(page.getByRole('heading', { name: 'Returning athletes' })).toBeVisible();
    await expect(page.getByText('matched by email and name')).toBeVisible();
    await page.getByText('Show who').click();
    for (const r of EXPECTED.returning) await expect(page.locator('.nb-who')).toContainText(r.name);
    for (const name of EXPECTED.notReturning) await expect(page.locator('.nb-who')).not.toContainText(name);

    // The download: written to the audit log first, the numbers on the screen, and nobody's name.
    const audits = Number(sql.value(`select count(*) from public.audit_log where action = 'numbers_export'`));
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the numbers' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^sunset-circuit-numbers-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = Buffer.concat(await (await download.createReadStream()).toArray()).toString('utf8');
    expect(text).toContain(FALL.name);
    expect(text).toContain('Sign-ups per day');
    expect(text).toContain('2025-10-19,20,1,4');
    expect(text).toContain('How people paid');
    expect(text).toContain('Walk-ups');
    expect(text).toContain('On the waitlist');
    for (const name of [...EXPECTED.returning.map((r) => r.name), ...EXPECTED.notReturning, 'Jose', 'jose nunez', 'Eve Hart', 'Rob Walk',
      'Ana Wait', 'Ben Wait']) {
      expect(text.toLowerCase()).not.toContain(name.toLowerCase());
    }
    expect(text).not.toContain('@example.com');
    expect(Number(sql.value(`select count(*) from public.audit_log where action = 'numbers_export'`))).toBe(audits + 1);
    expect(sql.value(`select details ->> 'event' from public.audit_log where action = 'numbers_export' order by created_at desc limit 1`)).toBe(ev.fall);
  } finally {
    ev.gone();
  }
});

// Step 37: on a phone Numbers is as calm as the design's: one column with nothing wider than the screen, the chart the
// panel's width, the tiles two to a row, and each table's rows lines of words, which are still a table's rows by role.
test('Numbers on a phone: one column, two tiles to a row, and the tables as lines of words', { tag: '@phone' }, async ({ page }) => {
  const ev = withEvents();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, 'owner');
    await page.goto(`/admin/#numbers/${ev.fall}?compare=${ev.spring}`);
    await expect(page.locator('.nb-plot svg')).toBeVisible();
    const box = (sel) => page.locator(sel).evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const [panel] = await box('.nb-chart');
    const [chart] = await box('.nb-plot svg');
    expect(panel.w - chart.w).toBeLessThanOrEqual(26); // its two sides of 12 px and its hairline
    // The one that leads has a row, and says what changed since the last event (step 48). The rest two to a row, each pair
    // level; a last one on its own has the row.
    const [lead, ...tiles] = await box('.nb-tiles .lk-stat');
    expect(lead.w).toBe(panel.w);
    await expect(page.locator('.nb-tiles .nb-lead')).toHaveCount(1);
    await expect(page.locator('.nb-lead .nb-small')).toHaveText(/^(\d+ (more|fewer) than|The same as) at /);
    for (let i = 0; i + 1 < tiles.length; i += 2) {
      expect([tiles[i].y, tiles[i].h]).toEqual([tiles[i + 1].y, tiles[i + 1].h]);
      expect(tiles[i + 1].x).toBeGreaterThan(tiles[i].x);
    }
    if (tiles.length % 2) expect(tiles.at(-1).w).toBe(panel.w);
    // The past events' chips are one line, which scrolls sideways.
    const chips = await box('.nb-vs > *');
    expect(new Set(chips.map((c) => c.y)).size).toBe(1);

    // A table's row: its name over its numbers, each number followed by its words; a row and its cells by role.
    const cash = page.getByRole('table', { name: FALL.name, exact: true }).getByRole('row', { name: /^Paid at check-in: cash/ });
    await expect(cash.getByRole('cell')).toHaveCount(3);
    const said = await cash.getByRole('cell').evaluateAll((tds) => tds.map((td) => {
      const word = getComputedStyle(td, '::after').content;
      return td.textContent + (word.match(/"[^"]*"/g) || []).map((w) => w.slice(1, -1)).join(''); // WebKit lists each part
    }));
    expect(said[0]).toMatch(/^\d+ sign-ups?$/);
    expect(said[2]).toMatch(/^\$\d+\.\d\d$/);
    const [name] = await cash.getByRole('rowheader').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().bottom));
    for (const y of await cash.getByRole('cell').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().y))) expect(y).toBeGreaterThanOrEqual(name - 4);

    // Each event's line leaves its zeros out; the days as a table say theirs in words too.
    const spring = page.locator('.nb-ev').filter({ hasText: SPRING.name });
    await expect(spring.locator('.nb-0')).not.toHaveCount(0);
    for (const zero of await spring.locator('.nb-0').all()) await expect(zero).toBeHidden();
    await page.getByRole('button', { name: 'Show as a table' }).click();
    const days = page.getByRole('table', { name: `${FALL.name}: sign-ups per day` });
    await expect(days).toBeVisible();
    await expect(days.getByRole('row')).toHaveCount(EXPECTED.fall.days.length + 1); // the headings, for a screen reader
    await expect(days.locator('tbody tr').first().getByRole('cell').last()).toHaveAttribute('data-w', 'so far');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally {
    ev.gone();
  }
});

test('staff see the same counts, but no money, no names and no download', async ({ page }) => {
  const ev = withEvents();
  try {
    await signIn(page, 'staff');
    // Numbers is under More for staff too; Activity is not.
    await page.goto('/admin/#more');
    const more = page.getByRole('region', { name: 'More', exact: true });
    await expect(more.getByRole('link', { name: /^Numbers/ })).toBeVisible();
    await expect(more.getByRole('link', { name: /^Activity/ })).toHaveCount(0);
    await page.goto(`/admin/#numbers/${ev.fall}`);
    await expect(tile(page, 'people going')).toHaveText(String(EXPECTED.fall.people));
    await expect(tile(page, 'checked in')).toHaveText(String(EXPECTED.fall.checked_in));
    await expect(page.locator('.nb svg .nb-bar')).toHaveCount(EXPECTED.fall.days.length);

    await expect(page.getByRole('heading', { name: 'How people paid' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Returning athletes' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download the numbers' })).toHaveCount(0);
    const words = await page.getByRole('main').innerText();
    expect(words).not.toMatch(/\$\d/);
    for (const name of [...EXPECTED.returning.map((r) => r.name), ...EXPECTED.notReturning]) expect(words).not.toContain(name);

    // The server keeps them back too, not only the screen.
    const { status, data } = await adminCall(page, `numbers?event=${ev.fall}`);
    expect(status).toBe(200);
    expect(data.owner).toBe(false);
    expect(data).not.toHaveProperty('payments');
    expect(data).not.toHaveProperty('returning');
    expect((await adminCall(page, `numbers/export?event=${ev.fall}`)).status).toBe(403);
    expect((await adminCall(page, 'activity')).status).toBe(403);
  } finally {
    ev.gone();
  }
});

test('Activity: the owner\'s own change, in words, with the list filtered to one kind and one event', async ({ page }) => {
  const ev = withEvents();
  try {
    await signIn(page, 'owner');
    const first = (await adminCall(page, 'me')).data.me.name.trim().split(/\s+/)[0];
    const eve = sql.value(`select id from public.registrations where contact_email = 'eve@example.com'
      and event_id = (select id from public.events where slug = ${sql.literal(ev.fall)})`);
    const r = await adminCall(page, 'payment', { registration_id: eve, status: 'paid', method: 'cash' });
    expect(r.status).toBe(200);

    // Reached from More.
    await page.goto('/admin/#more');
    await page.getByRole('region', { name: 'More', exact: true }).getByRole('link', { name: /^Activity/ }).click();
    await expect(page).toHaveURL(/#activity$/);
    await expect(page.getByRole('heading', { name: 'Activity', level: 1 })).toBeVisible();
    const said = `${first} marked a sign-up paid (cash) for the ${FALL.name}`;
    await expect(page.locator('.ac-row').first()).toContainText(said);

    // Only check-in: the payment is not in it.
    await filter(page, 'Kind').selectOption({ label: 'Check-in' });
    await expect(filter(page, 'Kind')).toHaveValue('checkin');
    await expect(page.getByRole('region', { name: 'Activity', exact: true })).not.toContainText(said);

    // Sign-ups and payments, at the fall run only: the payment, without the event's name repeated.
    await filter(page, 'Kind').selectOption({ label: 'Sign-ups and payments' });
    await filter(page, 'Event').selectOption(ev.fall);
    const row = page.locator('.ac-row').first();
    await expect(row).toContainText(`${first} marked a sign-up paid (cash)`);
    await expect(row).not.toContainText(FALL.name);
    // Never an entrant's name or email.
    await expect(page.getByRole('main')).not.toContainText('Eve Hart');
    await expect(page.getByRole('main')).not.toContainText('@example.com');
  } finally {
    ev.gone();
  }
});

test('@phone Numbers on a phone: the next event first, then a past one chosen, its chart and its table', async ({ page }) => {
  const ev = withEvents();
  try {
    await signIn(page, 'owner');
    await page.goto('/admin/#numbers');
    await expect(page.getByRole('heading', { name: 'Numbers', level: 1 })).toBeVisible();
    // The next event first: one coming up, not a past one.
    const next = sql.value(`select slug from public.events where status <> 'draft' and event_date >= (now() at time zone 'America/New_York')::date
      order by event_date, slug limit 1`);
    if (next) await expect(picker(page)).toHaveValue(next);

    await picker(page).selectOption(ev.fall);
    await expect(page).toHaveURL(new RegExp(`#numbers/${ev.fall}$`));
    await expect(tile(page, 'people going')).toHaveText(String(EXPECTED.fall.people));
    const chart = page.locator('.nb-plot svg');
    await expect(chart).toBeVisible();
    const box = await chart.boundingBox();
    expect(box.width).toBeLessThanOrEqual(page.viewportSize().width);
    await page.getByRole('button', { name: 'Show as a table' }).click();
    await expect(page.getByRole('table', { name: `${FALL.name}: sign-ups per day` }).locator('tbody tr')).toHaveCount(EXPECTED.fall.days.length);
  } finally {
    ev.gone();
  }
});

// Step 34: every colour on the chart is a token of the set on the page: the bars --coral, the total --ink, the first past
// event --ink-3, the bar of how people paid --tide for PayPal. In each of the four sets, and again on a change of set
// while Numbers is open, with no reload.
const SETS = ['dusk', 'graphite', 'sunrise', 'high-contrast'];
async function chartColours(page) {
  return page.locator('.nb-plot').evaluate((plot) => {
    const cs = getComputedStyle(plot);
    const token = (n) => cs.getPropertyValue(n).trim();
    const svg = plot.querySelector('svg');
    const pay = document.querySelector('.nb-pay-bar');
    return {
      tokens: { coral: token('--coral'), ink: token('--ink'), ink3: token('--ink-3'), tide: token('--tide') },
      bar: svg.querySelector('.nb-bar').getAttribute('fill'),
      total: svg.querySelector('path.nb-line.nb-s0').getAttribute('stroke'),
      past: svg.querySelector('path.nb-line.nb-s1').getAttribute('stroke'),
      key: document.querySelector('.nb-legend li:last-child line').getAttribute('stroke'),
      pay: pay ? [...pay.querySelectorAll('g rect')].map((r) => r.getAttribute('fill')) : [],
    };
  });
}

test('Numbers in each portal colour set: the chart and the bars in the set\'s own colours, drawn again on a change', async ({ page }) => {
  const ev = withEvents();
  try {
    await signIn(page, 'owner');
    await page.goto('/admin/#more');
    const seen = {};
    for (const set of SETS) {
      await page.evaluate((s) => localStorage.setItem('sc-portal-set', s), set);
      await page.goto(`/admin/#numbers/${ev.fall}?compare=${ev.spring}`);
      await page.reload(); // a new hash alone keeps the page: the set is read as the page loads
      await expect(page.locator('html')).toHaveAttribute('data-portal-set', set);
      await expect(page.locator('.nb svg .nb-bar').first()).toBeVisible();
      const c = await chartColours(page);
      expect(c.tokens.coral, set).not.toBe('');
      expect([c.bar, c.total, c.past, c.key], set).toEqual([c.tokens.coral, c.tokens.ink, c.tokens.ink3, c.tokens.ink3]);
      expect(c.pay, set).toContain(c.tokens.tide);
      seen[set] = c;
    }
    // Each set its own colours (the coral is the same in all four; the inks, the past lines and the tide are not).
    expect(new Set(SETS.map((s) => seen[s].total)).size).toBe(4);
    expect(new Set(SETS.map((s) => seen[s].past)).size).toBe(4);

    // A change of set with Numbers open (it is in High contrast now): once the set's file has loaded, the chart and the
    // bars are in its colours, with no reload.
    await page.evaluate(() => window.SCSET.choose('sunrise'));
    await expect(page.locator('html')).toHaveAttribute('data-portal-set', 'sunrise');
    await expect.poll(async () => (await chartColours(page)).total).toBe(seen.sunrise.tokens.ink);
    const now = await chartColours(page);
    expect([now.bar, now.past]).toEqual([seen.sunrise.tokens.coral, seen.sunrise.tokens.ink3]);
    expect(now.pay).toContain(seen.sunrise.tokens.tide);

    // Past events as filter chips: pressed for the one laid over, and a press takes it off the chart.
    const chips = page.getByRole('group', { name: /^Compare with past events/ });
    const spring = chips.getByRole('button', { name: new RegExp(SPRING.name) });
    await expect(spring).toHaveAttribute('aria-pressed', 'true');
    await spring.click();
    await expect(page).toHaveURL(new RegExp(`#numbers/${ev.fall}$`));
    await expect(page.locator('.nb svg path.nb-line')).toHaveCount(1);
    await expect(chips.getByRole('button', { name: new RegExp(SPRING.name) })).toHaveAttribute('aria-pressed', 'false');
    await expect(chips.getByRole('button', { name: new RegExp(SPRING.name) })).toBeFocused();
  } finally {
    await page.evaluate(() => localStorage.removeItem('sc-portal-set')).catch(() => {});
    ev.gone();
  }
});
