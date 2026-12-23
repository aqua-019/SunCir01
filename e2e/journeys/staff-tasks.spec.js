// Step 42: the team can do 0.7's new tasks themselves. Each one signed in as staff, on a phone (an iPhone in WebKit, and
// Chromium at 390), and each starting where somebody who does not know would: More, How do I…, a few words typed in
// Search the help, the topic, and Take me there. Then the task, by what the topic says: a flyer and what it says; the
// winners' episode; a sponsor's months and a social link, both left as a draft; and the portal's alerts, every one staff
// can meet, answered both ways. What each task shows on the site is in its own step's journeys (flyers, podcast,
// social-sponsors); the owners' alerts are in portal-alerts and portal-team.
import { test, expect, unique, signIn, registerByApi, adminCall, sql, routeBlob, homeReady, account } from '../support/fixtures.js';
import { openSignUp, cancelThenDo } from '../support/portal.js';
import { file } from '../support/flyers.js';
import { dropEpisodes } from '../support/podcast.js';
import { FAKE_DOMAIN } from '../../scripts/fakes.mjs';

const lit = sql.literal;
const clearSite = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(async ({ page }) => {
  clearSite();
  if ((page.viewportSize()?.width ?? 0) > 900) await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'staff');
});
test.afterEach(clearSite);

/** The help, from the portal's own bar: `typed` finds `title` first, the topic says `says`, and Take me there is pressed. */
async function askHelp(page, typed, title, says) {
  if (!page.url().includes('/admin/')) await page.goto('/admin/');
  await page.getByRole('navigation', { name: 'Portal' }).getByRole('link', { name: 'More' }).click();
  await page.locator('[data-screen="more"]').getByRole('link', { name: /^How do I/ }).click();
  await page.getByRole('searchbox', { name: 'Search the help' }).fill(typed);
  const found = page.locator('[data-screen="help"]').getByRole('listitem').getByRole('link');
  await expect(found.first(), `"${typed}"`).toHaveText(title);
  await found.first().click();
  const topic = page.getByRole('article', { name: title });
  await expect(topic).toBeVisible();
  for (const s of [].concat(says)) await expect(topic).toContainText(s);
  await topic.getByRole('link', { name: 'Take me there' }).click();
}
/** From Events, the event (a past one is in the fold at the end) and one of its parts, tapped. */
async function openEvent(page, name, part, { past = false } = {}) {
  await expect(page).toHaveURL(/#events$/);
  const link = page.locator('[data-screen="events"]').getByRole('link', { name: new RegExp(name) }).first();
  if (past) {
    // The fold stays as it was left, so it is looked at once the screen is drawn.
    const fold = page.locator('details', { has: page.getByText(/^Past events \(\d+\)$/) });
    await expect(fold).toBeVisible();
    if (!(await fold.evaluate((el) => el.open))) await fold.getByText(/^Past events/).click();
  }
  await link.click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  if (part) await page.getByRole('navigation', { name: 'This event' }).getByRole('link', { name: part }).click();
}
const said = (page, text) => page.getByRole('status').filter({ hasText: text });
/** Editor Mode's bar says the draft is saved. */
const saved = (page) => expect(page.getByRole('region', { name: 'Save and publish' }).getByRole('status')).toHaveText(/^Saved \d/);
const draft = async (page) => { const { data } = await adminCall(page, 'site'); expect(data.published, 'nothing was published').toBeNull(); return data.draft.doc; };

test('@phone staff add a flyer and write what it says', async ({ page }) => {
  const says = `June Circuit ${unique()}, Saturday, June 15, 4 pm at Oceanfront Park. $20 adults, $10 kids.`;
  const onJune = `event_id = (select id from public.events where slug = 'jun15')`; // the seed puts no photo on it
  await routeBlob(page);
  try {
    await askHelp(page, 'add a flyer', 'How do I put a flyer on an event?', ['press Upload a flyer', 'Write what the flyer says', 'turn on Show on the site']);
    await openEvent(page, 'June Circuit', 'Photos');
    const box = page.getByRole('region', { name: 'Flyers (up to 3)' });
    await box.getByLabel('Upload a flyer').setInputFiles({ name: 'june.jpg', mimeType: 'image/jpeg', buffer: file('june-1') });
    const card = box.getByRole('listitem').filter({ hasText: 'Flyer 1' });
    await card.getByRole('textbox', { name: 'What the flyer says' }).fill(says, { timeout: 30_000 });
    await card.getByRole('switch', { name: 'Show on the site' }).click();
    await expect(card.getByText('On the site', { exact: true })).toBeVisible();
    expect(sql.rows(`select flyer_position, visible::text, alt from public.media where ${onJune}`)).toEqual([['1', 'true', says]]);
  } finally {
    sql.run(`delete from public.media where ${onJune}`);
  }
});

test('@phone staff add the winners’ episode', async ({ page }) => {
  const title = `The October winners ${unique()}`, url = 'https://open.spotify.com/episode/e2eStaff42';
  dropEpisodes();
  try {
    await askHelp(page, "add the winners' episode", 'How do I add the winners’ podcast episode?', ['a past one is under Past events', 'Press Save episode']);
    await openEvent(page, 'October Circuit', 'Results', { past: true });
    const box = page.getByRole('form', { name: 'The winners’ episode' });
    await box.getByRole('textbox', { name: 'Episode title' }).fill(title);
    await box.getByRole('textbox', { name: 'Link to the episode' }).fill(`${url}?si=Ab12Cd34`);
    await box.getByRole('button', { name: 'Save episode' }).click();
    await expect(page.getByText('Episode saved.')).toBeVisible();
    expect(sql.rows(`select episode_title, episode_url from public.events where slug = 'oct14'`)).toEqual([[title, url]]);
  } finally {
    dropEpisodes();
  }
});

test('@phone staff give a sponsor months, as a draft', async ({ page }) => {
  await askHelp(page, 'give a sponsor months', 'How do I add a sponsor, or show one on an event?', ['choose the first and the last month', 'saves by itself as a draft']);
  await expect(page).toHaveURL(/#editor\/list-sponsors$/);
  await page.getByRole('button', { name: 'Add a sponsor', exact: true }).click();
  const row = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: /^Their site/ }) });
  await row.getByRole('textbox', { name: /^The sponsor's name/ }).fill('Dune Physio');
  const [first, last] = ['First month', 'Last month'].map((name) => row.getByRole('combobox', { name }));
  // this year's December, chosen as the first, fills in the last; the last is then moved a month on
  const values = await first.getByRole('option').evaluateAll((els) => els.map((o) => o.value).filter(Boolean));
  const from = values.find((v) => v.endsWith('-12')), to = values[values.indexOf(from) + 1];
  await first.selectOption(from);
  await expect(last).toHaveValue(from);
  await last.selectOption(to);
  await saved(page);
  expect((await draft(page)).lists.sponsors).toEqual([expect.objectContaining({ name: 'Dune Physio', from, to })]);
});

test('@phone staff change a social link, as a draft', async ({ page }) => {
  const url = 'https://www.facebook.com/groups/e2estaff42';
  await askHelp(page, 'change a social link', 'How do I add or change the links to our groups?', ['Paste the address', 'saves by itself as a draft']);
  await expect(page).toHaveURL(/#editor\/list-social$/);
  await page.getByRole('button', { name: /Facebook group/ }).first().click();
  await page.getByRole('textbox', { name: 'Its address (https://)' }).first().fill(url);
  await saved(page);
  expect((await draft(page)).lists.social[0].url).toBe(url);
  // the site's own link is as it was
  await page.goto('/');
  await homeReady(page);
  await expect(page.getByRole('contentinfo').getByRole('link', { name: "Sunset Circuit's Facebook group" })).toHaveAttribute('href', /\/share\/g\//);
});

test('@phone staff answer the alerts of a sign-up and of the waitlist', async ({ page, request }) => {
  const u = unique(), name = `Merle Holm ${u}`, wait = `Ellis Holm ${u}`;
  const reg = await registerByApi(request, { event: 'jun15', email: `merle.${u}@example.com`, people: [{ name, division: 'adult' }, { name: `Robin Holm ${u}`, division: 'youth' }] });
  const code = lit(reg.pass_code);
  const row = () => sql.rows(`select g.payment_status, count(e.checked_in_at)::text from public.registrations g join public.entrants e on e.registration_id = g.id
    where g.pass_code = ${code} group by 1`)[0];
  sql.run(`update public.registrations set payment_status = 'paid', payment_method = 'cash', paid_at = now() where pass_code = ${code};
    update public.entrants set checked_in_at = now(), checked_in_by = (select id from public.staff where email = ${lit(account('staff').email)})
      where registration_id = (select id from public.registrations where pass_code = ${code});
    insert into public.waitlist (event_id, request_id, name, email, adults, youth)
      select id, gen_random_uuid(), ${lit(wait)}, ${lit(`ellis.${u}@${FAKE_DOMAIN}`)}, 1, 0 from public.events where slug = 'jun29';`);
  try {
    await askHelp(page, 'undo check in', 'How do I check someone in?', 'Undo takes the check-in off again.');
    await openEvent(page, 'June Circuit');
    await openSignUp(page, name);
    await cancelThenDo(page, page.getByRole('button', { name: 'Undo all' }), { title: 'Undo check-in for everyone on this sign-up?',
      line: 'Their check-in times are cleared.', yes: 'Undo all' });
    await expect.poll(row).toEqual(['paid', '0']);

    await askHelp(page, 'marked paid by mistake', 'How do I mark a sign-up paid?', 'Change payment, choose Unpaid and press Save payment');
    await openEvent(page, 'June Circuit');
    await openSignUp(page, name);
    await page.getByText('Change payment', { exact: true }).click();
    await page.getByRole('group', { name: 'Status' }).getByRole('radio', { name: 'Unpaid', exact: true }).check();
    await cancelThenDo(page, page.getByRole('button', { name: 'Save payment' }), { title: 'Mark this sign-up unpaid?',
      line: 'How it was paid, the note and the time are cleared.', yes: 'Mark unpaid', by: 'Escape' });
    await expect.poll(row).toEqual(['unpaid', '0']);

    await askHelp(page, 'offer a spot', 'How do I offer a spot to someone on the waitlist?', 'press Offer a spot');
    await openEvent(page, 'Sprint Heat', 'Waitlist');
    await page.getByRole('checkbox', { name: `Pick ${wait} to offer a spot` }).check();
    await cancelThenDo(page, page.getByRole('button', { name: 'Offer a spot to 1 person' }), { title: /^Email 1 person a link to sign up for Sprint Heat.*\?$/, yes: 'Offer a spot' });
    await expect(page.getByRole('listitem').filter({ hasText: wait })).toContainText('Spot offered');
  } finally {
    sql.run(`delete from public.waitlist where name = ${lit(wait)}; delete from public.registrations where pass_code = ${code};`);
  }
});

test('@phone staff answer the alerts of an event’s results', async ({ page }) => {
  const u = unique(), name = `Wyn Reed ${u}`;
  const live = () => sql.value(`select (results_published_at is not null)::text from public.events where slug = 'nov08'`);
  const mine = () => sql.value(`select count(*) from public.results where name = ${lit(name)}`);
  const episode = () => sql.value(`select coalesce(episode_url, 'none') from public.events where slug = 'nov08'`);
  const [at, by] = sql.rows(`select coalesce(results_published_at::text, ''), coalesce(results_published_by::text, '') from public.events where slug = 'nov08'`)[0];
  sql.run(`update public.events set results_published_at = null, results_published_by = null, episode_title = 'The November winners', episode_url = 'https://youtu.be/e2eStaff42' where slug = 'nov08'`);
  try {
    expect((await adminCall(page, 'results/save', { event: 'nov08', challenge: 'pushups', name, value: 3, request_id: crypto.randomUUID() })).status).toBe(200);
    await askHelp(page, 'publish results', 'How do I enter results and publish them?', ['Press Publish results', 'Remove takes it out']);
    await openEvent(page, 'November Circuit', 'Results', { past: true });
    await cancelThenDo(page, page.getByRole('button', { name: /^Publish results \(\d+\)$/ }), { title: /^Put \d+ results? of November Circuit on the site\?$/, yes: 'Publish' });
    await expect.poll(live).toBe('true');

    await askHelp(page, 'delete a wrong result', 'How do I enter results and publish them?', 'closes any claim on it');
    await openEvent(page, 'November Circuit', 'Results', { past: true });
    await page.getByRole('group', { name: 'Challenge' }).getByRole('radio', { name: /^Pushups/ }).check();
    await page.getByRole('button', { name: new RegExp(`^\\d+ ${name} `) }).click();
    await cancelThenDo(page, page.locator('.res-row.open').getByRole('button', { name: 'Remove', exact: true }), { title: `Remove ${name} · 3 from Pushups?`,
      line: 'The result is deleted, and any claim on it is closed.', yes: 'Remove' });
    await expect.poll(mine).toBe('0');

    await askHelp(page, 'remove the winners’ episode', 'How do I add the winners’ podcast episode?', 'Remove takes it off the site');
    await openEvent(page, 'November Circuit', 'Results', { past: true });
    await cancelThenDo(page, page.getByRole('form', { name: 'The winners’ episode' }).getByRole('button', { name: 'Remove', exact: true }), { title: 'Remove the winners’ episode?',
      line: 'Its link leaves the board and the Podcast section. The episode itself stays where it is.', yes: 'Remove' });
    await expect.poll(episode).toBe('none');
  } finally {
    sql.run(`delete from public.results where name = ${lit(name)};
      update public.events set results_published_at = ${at ? lit(at) : 'null'}, results_published_by = ${by ? lit(by) : 'null'}, episode_title = null, episode_url = null where slug = 'nov08';`);
  }
});

test('@phone staff answer the alerts of a photo', async ({ page }) => {
  // Two uploads of their own, never on the site, with no file in the store; the draft uses the first.
  const [used, spare] = ['used', 'spare'].map((what) => ({ id: crypto.randomUUID(), what, alt: `E2E staff photo ${unique()}` }));
  const gone = () => sql.run(`delete from public.media where id in (${lit(used.id)}, ${lit(spare.id)})`);
  for (const p of [used, spare]) sql.run(`insert into public.media (id, kind, storage, status, alt, width, height, file_url, file_pathname, file_type, file_bytes, thumb_url, thumb_pathname, thumb_bytes, uploaded_by)
    select ${lit(p.id)}, 'photo', storage, 'ready', ${lit(p.alt)}, width, height, file_url, 'media/e2e/staff-${p.what}.jpg', file_type, file_bytes, thumb_url, 'media/e2e/staff-${p.what}-thumb.jpg', thumb_bytes,
        (select id from public.staff where email = ${lit(account('staff').email)})
      from public.media where kind = 'photo' and storage = 'site' order by file_url limit 1`);
  const is = (p) => sql.rows(`select visible::text from public.media where id = ${lit(p.id)}`).flat();
  try {
    const doc = structuredClone((await adminCall(page, 'site')).data.default);
    doc.sections.splice(3, 0, { id: 'text-image-1', type: 'text_image', show: 'all', layout: 'right',
      content: { kicker: '', heading: 'Our story', body: 'Every month since the first sunset.', photo: used.id, caption: '' } });
    expect((await adminCall(page, 'site/draft', { doc, updated_at: null })).status).toBe(200);
    await askHelp(page, 'delete a photo', 'How do I add or replace a photo or a video?', ['Show on the site, turned off, hides one', 'your own upload until it has been on the site']);
    await expect(page.getByRole('heading', { name: 'Photos and video', level: 1 })).toBeVisible();
    const cards = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Alt text' }) });
    await expect(cards.first()).toBeVisible();
    const cardOf = async (p) => {
      const at = (await cards.getByRole('textbox', { name: 'Alt text' }).evaluateAll((els) => els.map((e) => e.value))).indexOf(p.alt);
      expect(at, `the ${p.what} photo is on the screen`).toBeGreaterThanOrEqual(0);
      return cards.nth(at);
    };
    // Used nowhere: Delete asks once.
    await cancelThenDo(page, (await cardOf(spare)).getByRole('button', { name: 'Delete' }), { title: 'Delete this photo?', yes: 'Delete' });
    await expect.poll(() => is(spare)).toEqual([]);

    // In use: the question says where, with the way out first; kept, nothing changes.
    const card = await cardOf(used), alert = page.getByRole('alertdialog');
    const inUse = async (open, keep, go) => {
      await open.click();
      await expect(alert).toContainText('In the draft: The Text and image section “Our story”');
      await expect(alert.getByRole('button')).toHaveText([keep, go]);
      await expect(alert.getByRole('button', { name: keep, exact: true })).toBeFocused();
    };
    await inUse(card.getByRole('button', { name: 'Delete' }), 'Keep it', 'Delete it anyway');
    await alert.getByRole('button', { name: 'Keep it', exact: true }).click();
    await expect(alert).toBeHidden();
    const shown = card.getByRole('switch', { name: 'Show on the site' });
    await shown.click();
    await expect.poll(() => is(used)).toEqual(['true']);
    await expect(card.getByRole('button', { name: 'Delete' }), 'been on the site: an owner\'s to delete').toHaveCount(0);
    await inUse(shown, 'Keep it shown', 'Hide it anyway');
    await alert.getByRole('button', { name: 'Keep it shown' }).click();
    await expect(shown).toBeChecked();
    await inUse(shown, 'Keep it shown', 'Hide it anyway');
    await alert.getByRole('button', { name: 'Hide it anyway' }).click();
    await expect.poll(() => is(used)).toEqual(['false']);
  } finally {
    gone();
  }
});
