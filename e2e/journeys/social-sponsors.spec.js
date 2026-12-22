// Step 39: the social links in the footer and at the foot of the phone menu, with their names, tooltips and addresses;
// Editor Mode's Social links group, where a pasted address loses its tracking part; and its Sponsors group, where a
// sponsor given an event's month shows on that event's card in the preview, and on no other month's.
// Nothing here leaves the site: a link's address is read, never followed.
import { test, expect, sql, signIn, homeReady } from '../support/fixtures.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(clear);
test.afterEach(clear);

const FOUR = [
  ["Sunset Circuit's Facebook group", 'https://www.facebook.com/share/g/1At6yXXW7L/'],
  ["Sunset Circuit's Meetup group", 'https://www.meetup.com/sunset-circuit-bitcoin-dash-meetup-group/'],
  ["All of Sunset Circuit's links, on Linktree", 'https://linktr.ee/SunsetCircuitFlorida'],
  ['Sunset Circuit on Instagram', 'https://www.instagram.com/sunsetcircuit'],
];
async function theFour(list) {
  await expect(list.getByRole('link')).toHaveCount(FOUR.length);
  for (const [i, [name, url]] of FOUR.entries()) {
    const link = list.getByRole('link').nth(i);
    await expect(link).toHaveAccessibleName(name);
    await expect(link).toHaveAttribute('href', url);
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const box = await link.boundingBox();
    expect(Math.round(box.width), name).toBe(44);
    expect(Math.round(box.height), name).toBe(44);
  }
}

test('the footer\'s social links have their names, their addresses and a tooltip on hover and on focus', async ({ page }) => {
  const outside = [];
  page.on('request', (r) => { if (!r.url().startsWith(new URL(page.url() || 'https://localhost:3443').origin) && /^https?:/.test(r.url())) outside.push(r.url()); });
  await page.goto('/');
  await homeReady(page);
  const row = page.getByRole('contentinfo').locator('.foot-soc');
  await expect(row.getByRole('heading', { name: 'Find us' })).toBeVisible();
  await theFour(row);
  const icons = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.includes('/look/social/')).map((e) => new URL(e.name).pathname));
  expect([...new Set(icons)], 'the glyphs are one file').toEqual(['/look/social/icons.svg']);
  expect(outside.filter((u) => /facebook|meetup|linktr|instagram|youtu/.test(u)), 'nothing is asked of the networks').toEqual([]);

  const meetup = row.getByRole('link', { name: "Sunset Circuit's Meetup group" });
  const tip = meetup.locator('.lk-tip');
  await expect(tip).toBeHidden();
  await meetup.hover();
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText("Sunset Circuit's Meetup group");
  await page.keyboard.press('Escape'); // put away without moving the pointer
  await expect(tip).toBeHidden();
  await page.mouse.move(0, 0);
  await row.getByRole('link', { name: "Sunset Circuit's Facebook group" }).focus();
  await page.keyboard.press('Tab');
  await expect(meetup).toBeFocused();
  await expect(tip).toBeVisible();
  const box = await tip.boundingBox();
  expect(box.x, 'on the screen').toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
});

test('@phone the menu\'s foot has the same links, 8 px apart', async ({ page }) => {
  if ((page.viewportSize()?.width ?? 0) > 900) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await homeReady(page);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  const list = menu.getByRole('list', { name: 'Find us' });
  await expect(list).toBeVisible();
  await theFour(list);
  const [a, b] = [await list.getByRole('link').nth(0).boundingBox(), await list.getByRole('link').nth(1).boundingBox()];
  expect(Math.round(b.x - (a.x + a.width))).toBe(8);
  await expect(list.getByRole('link').last()).toBeInViewport();
});

const bar = (page) => page.getByRole('region', { name: 'Save and publish' });
const preview = (page) => page.getByTitle(/^Preview of the site/).contentFrame();
async function openEditor(page, sub) {
  await page.goto(`/admin/#editor/${sub}`);
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(bar(page).getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
}

test('Editor Mode: a link is added, its pasted address loses its tracking part, and the preview\'s footer shows it', async ({ page }) => {
  await signIn(page, 'staff');
  await openEditor(page, 'list-social');
  await page.getByRole('button', { name: 'Add a link' }).click();
  const row = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Its address (https://)' }) });
  await row.getByRole('combobox', { name: 'The network' }).selectOption({ label: 'YouTube' });
  await row.getByRole('textbox', { name: /^Its label/ }).fill('Sunset Circuit on YouTube');
  const address = row.getByRole('textbox', { name: 'Its address (https://)' });
  // pasted, as from a phone's share sheet
  await address.focus();
  await page.evaluate(() => {
    const el = document.activeElement;
    el.value = 'https://www.youtube.com/@sunsetcircuit?si=Ab12Cd34';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
  });
  await expect(address).toHaveValue('https://www.youtube.com/@sunsetcircuit');
  await expect(row.getByText(/The end of the address was taken off \(\?si=Ab12Cd34\)/)).toBeVisible();
  await expect(row.getByRole('link', { name: /^Open it to check/ })).toHaveAttribute('href', 'https://www.youtube.com/@sunsetcircuit');
  // on the wrong network it says so, and chosen right again it is fine
  await row.getByRole('combobox', { name: 'The network' }).selectOption('facebook');
  await expect(row.getByText(/That address is on YouTube\. Choose YouTube as the network/)).toBeVisible();
  await row.getByRole('combobox', { name: 'The network' }).selectOption('youtube');
  await expect(row.getByText(/That address is on YouTube/)).toHaveCount(0);

  await expect(bar(page).getByRole('status')).toHaveText(/^Saved \d/);
  const links = preview(page).getByRole('contentinfo').locator('.foot-soc').getByRole('link');
  await expect(links).toHaveCount(5);
  await expect(links.last()).toHaveAccessibleName('Sunset Circuit on YouTube');
  // moved up and taken out again, with the keyboard's buttons
  await page.getByRole('button', { name: 'Move Sunset Circuit on YouTube up' }).click();
  await expect(links.nth(3)).toHaveAccessibleName('Sunset Circuit on YouTube');
  await page.getByRole('button', { name: 'Remove Sunset Circuit on YouTube' }).click();
  await expect(links).toHaveCount(4);
});

test('Editor Mode: a sponsor with an event\'s month shows on its card in the preview, and not on another month\'s', async ({ page }) => {
  // two events ahead: one in this month at the venue (or the next, when the month is about to end), one two months on
  const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); };
  const events = [{ slug: 'j39-near', name: 'Near Circuit', date: day(2) }, { slug: 'j39-far', name: 'Far Circuit', date: day(70) }];
  sql.run(events.map((e) => `insert into public.events (slug, name, event_date, start_time, status, kind, capacity) values (${sql.literal(e.slug)}, ${sql.literal(e.name)}, '${e.date}', '18:00', 'open', 'free', 50);`).join('\n'));
  const month = events[0].date.slice(0, 7);
  try {
    await signIn(page, 'staff');
    await openEditor(page, 'list-sponsors');
    await page.getByRole('button', { name: 'Add a sponsor', exact: true }).click();
    const row = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: /^Their site/ }) });
    await row.getByRole('textbox', { name: /^The sponsor's name/ }).fill('Dune Physio');
    await row.getByRole('textbox', { name: /^Their site/ }).fill('https://example.com/dune?utm_source=chat&page=2');
    await row.getByRole('textbox', { name: /^Their site/ }).blur();
    await expect(row.getByRole('textbox', { name: /^Their site/ })).toHaveValue('https://example.com/dune?page=2');
    await row.getByRole('combobox', { name: 'Their tier' }).selectOption({ label: 'Gold' });
    await expect(row.getByText(/^No months: in the Sponsors section/)).toBeVisible();
    // one month chosen fills in the other, and the line names the event
    await row.getByRole('combobox', { name: 'First month' }).selectOption(month);
    await expect(row.getByRole('combobox', { name: 'Last month' })).toHaveValue(month);
    await expect(row.getByText(/^Shows on .*Near Circuit/)).toBeVisible();
    await expect(row.getByText(/^Shows on .*Far Circuit/)).toHaveCount(0);

    await expect(bar(page).getByRole('status')).toHaveText(/^Saved \d/);
    const card = (name) => preview(page).getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const near = card('Near Circuit');
    await expect(near.getByText('With thanks to')).toBeVisible();
    await expect(near.getByRole('link', { name: 'Dune Physio' })).toHaveAttribute('href', 'https://example.com/dune?page=2');
    await expect(card('Far Circuit')).toBeVisible();
    await expect(card('Far Circuit').getByText('With thanks to')).toHaveCount(0);
    // the last month before the first says so; "No month" clears both, and the sponsor is on no event
    await row.getByRole('combobox', { name: 'Last month' }).selectOption(`${+month.slice(0, 4) - 1}-01`);
    await expect(row.getByText('The last month cannot be before the first.')).toBeVisible();
    await row.getByRole('combobox', { name: 'Last month' }).selectOption('');
    await expect(row.getByRole('combobox', { name: 'First month' })).toHaveValue('');
    await expect(near.getByText('With thanks to')).toHaveCount(0);
  } finally {
    sql.run(`delete from public.events where slug in ('j39-near', 'j39-far');`);
  }
});
