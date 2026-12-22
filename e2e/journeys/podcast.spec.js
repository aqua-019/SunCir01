// Step 41: the podcast. The whole path on a phone: the winners' episode is saved in an event's Results, then found on the
// board (Listen to the winners, and the headphones beside each challenge's winner), in the Podcast section, and through
// the footer's link; and taken off again. Then the portal's refusals and the words before migration 0019, an unclaimed
// result in first place, the section with nothing to show, and the show's links in Editor Mode.
// Nothing here leaves the site: a link's address is read, never followed.
import { test, expect, unique, signIn, sql, homeReady } from '../support/fixtures.js';
import { addEpisodes, dropEpisodes } from '../support/podcast.js';
import { cancelThenDo } from '../support/portal.js';

const clear = () => { dropEpisodes(); sql.run('truncate table public.site_versions restart identity;'); };
test.beforeEach(clear);
test.afterEach(clear);

const SHOW = [
  ['Spotify', 'https://open.spotify.com/show/1WvQhyGtuEg4itUPJBORzJ'],
  ['Apple Podcasts', 'https://podcasts.apple.com/us/podcast/sunset-circuit-podcast/id1876578930'],
  ['YouTube', 'https://www.youtube.com/@sashahodder'],
];
const section = (page) => page.locator('#podcast');
const results = (page) => page.locator('[data-sc="results"]');
const box = (page) => page.getByRole('form', { name: 'The winners’ episode' });
async function to(link, url) {
  await expect(link).toHaveAttribute('href', url);
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
}

test('an episode is saved on an event, found from its winners, the section and the footer, and taken off @phone', async ({ page }) => {
  const outside = [];
  page.on('request', (r) => { if (/spotify|apple\.com|youtu|buzzsprout/.test(new URL(r.url()).host)) outside.push(r.url()); });
  const title = `The October winners ${unique()}`, url = 'https://www.youtube.com/watch?v=e2eOctober1';
  await signIn(page, 'staff');
  await page.goto('/admin/#event/oct14/results');
  await box(page).getByRole('textbox', { name: 'Episode title' }).fill(title);
  // typed in, what is only for tracking goes as it is saved, with one press; pasted, as it lands
  const link = box(page).getByRole('textbox', { name: 'Link to the episode' });
  await link.fill(`${url}&si=Ab12Cd34`);
  await box(page).getByRole('button', { name: 'Save episode' }).click();
  await expect(page.getByText('Episode saved.')).toBeVisible();
  await expect(link).toHaveValue(url);
  await expect(box(page).getByText('The tracking part of the link was taken off.')).toBeVisible();
  expect(sql.rows(`select episode_title, episode_url from public.events where slug = 'oct14'`)).toEqual([[title, url]]);

  // The board: under the results, and beside each challenge's winner.
  await page.goto('/');
  await homeReady(page);
  await page.getByRole('radiogroup', { name: 'Event' }).first().getByRole('radio', { name: 'Oct 14' }).check();
  await to(results(page).getByRole('link', { name: 'Listen to the winners' }), url);
  const table = page.getByRole('region', { name: 'Results by challenge' });
  for (const challenge of ['Squat Jumps', 'Pushups', 'Plank']) {
    await page.getByRole('tablist', { name: 'Challenge' }).getByRole('tab', { name: challenge }).click();
    const first = table.getByRole('row').filter({ has: page.getByRole('cell', { name: '1', exact: true }) }).first();
    const name = (await first.getByRole('rowheader').innerText()).trim();
    const mark = table.getByRole('link', { name: /^Listen to .+ on the podcast$/ });
    await expect(mark, `${challenge}: the winner alone`).toHaveCount(1);
    await expect(first.getByRole('link')).toHaveAccessibleName(`Listen to ${name} on the podcast`);
    await to(mark, url);
  }
  // another event has none of it
  await page.getByRole('radiogroup', { name: 'Event' }).first().getByRole('radio', { name: 'Sep 12' }).check();
  await expect(results(page).getByRole('link', { name: /^Listen/ })).toHaveCount(0);

  // The footer's link comes to the section, which has the show's links and the episode.
  await page.getByRole('contentinfo').getByRole('link', { name: 'Podcast', exact: true }).click();
  await expect(page).toHaveURL(/#podcast$/);
  await expect(section(page).getByRole('heading', { name: 'The Sunset Circuit Podcast' })).toBeInViewport();
  const on = section(page).getByRole('list', { name: 'Listen on' }).getByRole('link');
  await expect(on).toHaveCount(SHOW.length);
  for (const [i, [name, address]] of SHOW.entries()) { await expect(on.nth(i)).toHaveAccessibleName(name); await to(on.nth(i), address); }
  const episodes = section(page).getByRole('list', { name: 'The latest episodes' }).getByRole('listitem');
  await expect(episodes).toHaveCount(1);
  await expect(episodes).toContainText('October Circuit · Oct 14, 2026');
  await expect(episodes.getByRole('heading', { name: title })).toBeVisible();
  await to(episodes.getByRole('link', { name: `Listen to ${title}` }), url);
  expect(outside, 'nothing is asked of the other sites').toEqual([]);

  // Taken off, the board and the section are as they were.
  await page.goto('/admin/#event/oct14/results');
  await expect(box(page).getByRole('textbox', { name: 'Episode title' })).toHaveValue(title);
  await cancelThenDo(page, box(page).getByRole('button', { name: 'Remove', exact: true }), { title: 'Remove the winners’ episode?',
    line: 'Its link leaves the board and the Podcast section. The episode itself stays where it is.', yes: 'Remove' });
  await expect(page.getByText('Episode removed.')).toBeVisible();
  await page.goto('/');
  await homeReady(page);
  await expect(page.getByRole('link', { name: /^Listen to/ })).toHaveCount(0);
  await expect(section(page).getByRole('heading', { name: 'The latest episodes' })).toBeHidden();
});

test('the portal refuses another site\'s link and half an episode, and says when it is not ready', async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/#event/oct14/results');
  const title = box(page).getByRole('textbox', { name: 'Episode title' }), link = box(page).getByRole('textbox', { name: 'Link to the episode' });
  const save = box(page).getByRole('button', { name: 'Save episode' });
  // An Apple Podcasts episode, pasted: its episode is named after the ?, which is not kept, and the line says so.
  await link.focus();
  await page.evaluate(() => {
    const el = document.activeElement;
    el.value = 'https://podcasts.apple.com/us/podcast/x/id1876578930?i=1000';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
  });
  await expect(link).toHaveValue('https://podcasts.apple.com/us/podcast/x/id1876578930');
  await expect(box(page).getByText(/this link opens the show on Apple Podcasts, not this episode/)).toBeVisible();
  await title.fill('The October winners');
  await link.fill('https://example.com/episode/1');
  await save.click();
  await expect(box(page).getByRole('alert').first()).toContainText('YouTube, Spotify, Apple Podcasts or Buzzsprout');
  await link.fill('');
  await save.click();
  await expect(box(page).getByRole('alert').first()).toBeVisible();
  expect(sql.value(`select count(*) from public.events where episode_url is not null`)).toBe('0');

  // Before migration 0019 the server answers 503 with its own code, and the rest of Results works.
  await page.route('**/api/admin/results/episode', (route) => route.fulfill({ status: 503, json: { error: { code: 'episodes_not_ready', message: "The winners' episode isn't ready yet.", field: null } } }));
  await link.fill('https://youtu.be/e2eOctober');
  await save.click();
  await expect(box(page).getByRole('alert').filter({ hasText: "The winners' episode isn't ready yet." })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Enter a heat/ }).or(page.getByText('Live on the site', { exact: true })).first()).toBeVisible();
});

test('three episodes come newest first, and an unclaimed first place has no headphones', async ({ page }) => {
  addEpisodes();
  // The seed's unclaimed result is second at Squat Jumps in October: over the winner's, for this test.
  const was = sql.value(`select value::text from public.results where name is null and event_id = (select id from public.events where slug = 'oct14') and challenge = 'squats'`);
  const set = (v) => sql.run(`update public.results set value = ${v} where name is null and event_id = (select id from public.events where slug = 'oct14') and challenge = 'squats'`);
  set(999);
  try {
    await page.goto('/');
    await homeReady(page);
    await expect(section(page).getByRole('list', { name: 'The latest episodes' }).getByRole('listitem').locator('p'))
      .toHaveText(['October Circuit · Oct 14, 2026', 'September Circuit · Sep 12, 2026', 'April Circuit · Apr 5, 2026']);
    await page.getByRole('tablist', { name: 'Challenge' }).getByRole('tab', { name: 'Squat Jumps' }).click();
    const table = page.getByRole('region', { name: 'Results by challenge' });
    await expect(table.getByRole('row').nth(1)).toContainText('Unknown Athlete');
    await expect(table.getByRole('link', { name: /on the podcast$/ })).toHaveCount(0);
    await expect(results(page).getByRole('link', { name: 'Listen to the winners' })).toBeVisible();
  } finally { set(was); }
});

const bar = (page) => page.getByRole('region', { name: 'Save and publish' });
const preview = (page) => page.getByTitle(/^Preview of the site/).contentFrame();

test('Editor Mode: the show\'s links are added, checked, moved and removed, and with none the section is not drawn', async ({ page }) => {
  await signIn(page, 'staff');
  await page.goto('/admin/#editor/list-podcast');
  await expect(bar(page).getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  const on = preview(page).locator('#podcast').getByRole('list', { name: 'Listen on' }).getByRole('link');
  await expect(on).toHaveText(['Spotify', 'Apple Podcasts', 'YouTube']);
  await page.getByRole('button', { name: 'Add a link' }).click();
  const row = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: /^The show's address there/ }) });
  await row.getByRole('combobox').selectOption({ label: 'Buzzsprout' });
  await row.getByRole('textbox', { name: /word/i }).fill('Buzzsprout');
  const address = row.getByRole('textbox', { name: /^The show's address there/ });
  await address.fill('https://open.spotify.com/show/1WvQhyGtuEg4itUPJBORzJ');
  await expect(row.getByText(/That link is on Spotify\./)).toBeVisible();
  await address.fill('https://www.buzzsprout.com/2500000');
  await expect(row.getByText(/That link is on Spotify\./)).toHaveCount(0);
  await expect(on).toHaveText(['Spotify', 'Apple Podcasts', 'YouTube', 'Buzzsprout']);
  await page.getByRole('button', { name: /^Move Buzzsprout up/ }).click();
  await expect(on).toHaveText(['Spotify', 'Apple Podcasts', 'Buzzsprout', 'YouTube']);
  for (const name of ['Buzzsprout', 'YouTube', 'Apple Podcasts', 'Spotify']) await page.getByRole('button', { name: new RegExp(`^Remove ${name}`) }).click();
  await expect(bar(page).getByRole('status')).toHaveText(/^Saved \d/);
  await expect(preview(page).locator('#podcast')).toBeHidden();
  await expect(preview(page).getByRole('contentinfo').getByRole('link', { name: 'Podcast', exact: true })).toBeHidden();
});
