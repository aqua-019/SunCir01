// Step 16: Editor Mode's publish checklist ("Before you publish"), its help ("Help: how do I…" and each group's "?"),
// two people at once (GET site/state every 30 seconds), and High contrast's footer at 320 px. Every site version is
// removed before and after each test, so the journeys and screenshots that follow see the default document.
//
// The link check runs on the server with the fakes on: https://ok.links.example/ answers 200, https://missing.links.
// example/... 404, and every other host fails as the fakes make it ("could not be checked").
import { test, expect, sql, signIn, adminCall, unique, homeReady, BASE } from '../support/fixtures.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(clear);
test.afterEach(clear);

async function openEditor(page, sub = '') {
  await page.goto(`/admin/#editor${sub ? `/${sub}` : ''}`);
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Find any text' })).toBeAttached();
}
const bar = (page) => page.getByRole('region', { name: 'Save and publish' });
async function saved(page) {
  await expect(bar(page).getByRole('status')).toHaveText(/^Saved \d/);
}
async function openPublish(page) {
  await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Publish' });
  await expect(sheet.getByRole('heading', { name: 'Before you publish' })).toBeVisible();
  return sheet;
}
/** Saves a draft through the API (as whoever is signed in on the page): the default document, changed by fn. */
async function draftOf(page, fn) {
  const site = await adminCall(page, 'site');
  const doc = structuredClone(site.data.draft?.doc ?? site.data.published?.doc ?? site.data.default);
  if (fn) fn(doc);
  const r = await adminCall(page, 'site/draft', { doc, updated_at: site.data.draft?.updated_at ?? null });
  expect(r.status, JSON.stringify(r.data?.error ?? r.data?.errors ?? null)).toBe(200);
  return r.data.draft;
}
async function publishDefault(page) {
  const d = await draftOf(page);
  expect((await adminCall(page, 'site/publish', { id: d.id, updated_at: d.updated_at })).status).toBe(200);
}

test('Before you publish: an empty section, a link to a hidden one and a broken link, each fixed from the sheet, then Publish anyway', async ({ page }) => {
  await signIn(page, 'owner');
  await draftOf(page, (doc) => {
    // a photos section with no photos: not drawn
    doc.sections.splice(3, 0, { id: 'photos-1', type: 'photos', show: 'all', layout: 'three', content: { kicker: '', heading: 'From the sand', photos: [], captions: false } });
    // the reel hidden, and the header's third link going to it
    doc.sections.find((s) => s.id === 'reel').show = 'none';
    doc.nav.links[2] = { id: 'book', label: 'Reel', target: '#reel' };
    // one link that is not found, one that is fine
    doc.words['intro.big'] += ' See [our partner](https://missing.links.example/x) and [the club](https://ok.links.example/).';
  });
  await openEditor(page);
  let sheet = await openPublish(page);
  const check = sheet.getByRole('heading', { name: 'Check (3)' });
  await expect(check).toBeVisible();
  await expect(sheet.getByText('Checking links…')).toBeHidden();
  const items = sheet.getByRole('region', { name: 'Before you publish' }).getByRole('listitem');
  const empty = items.filter({ hasText: 'none of its photos is on the site' });
  const hidden = items.filter({ hasText: 'A link goes to The reel, which is hidden' });
  const broken = items.filter({ hasText: 'Not found: https://missing.links.example/x' });
  await expect(empty).toHaveCount(1);
  await expect(hidden).toHaveCount(1);
  await expect(broken).toHaveCount(1);
  await expect(items.filter({ hasText: 'ok.links.example' })).toHaveCount(0);
  await expect(sheet.getByRole('heading', { name: /^Good to know \(\d+\)$/ })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Publish anyway' })).toBeEnabled();

  // Fix it: the sheet closes and the field opens, each time in the right place.
  await empty.getByRole('button', { name: 'Fix it' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#editor\/lib-photos-1$/);
  await expect(page.getByRole('heading', { name: 'From the sand', level: 2 })).toBeVisible();

  sheet = await openPublish(page);
  await hidden.getByRole('button', { name: 'Fix it' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#editor\/header-footer$/);
  await expect(page.locator('.ed-hit')).toBeVisible();

  sheet = await openPublish(page);
  await broken.getByRole('button', { name: 'Fix it' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#editor\/section-intro$/);
  await expect(page.getByRole('textbox', { name: 'The big line under the hero' })).toBeFocused();

  sheet = await openPublish(page);
  await expect(sheet.getByRole('heading', { name: 'Check (3)' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Publish anyway' }).click();
  await expect(page.getByText(/Version 1 is live/).first()).toBeVisible();
  const html = await (await page.request.get('/')).text();
  expect(html).toContain('https://missing.links.example/x');
});

test('Before you publish: a plain word change is All clear, and Publish now publishes it', async ({ page }) => {
  await signIn(page, 'staff');
  await publishDefault(page);
  await openEditor(page, 'section-hero');
  const line = `Tonight ${unique()}`;
  await page.getByRole('textbox', { name: 'The small line above the big line' }).fill(line);
  await bar(page).getByRole('button', { name: 'Save', exact: true }).click();
  await saved(page);
  const sheet = await openPublish(page);
  await expect(sheet.getByText('All clear')).toBeVisible();
  await expect(sheet.getByRole('heading', { name: /^Check/ })).toHaveCount(0);
  await expect(sheet.getByRole('heading', { name: /^Needs your tick/ })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Publish now' }).click();
  await expect(page.getByText(/Version 2 is live/).first()).toBeVisible();
  expect(await (await page.request.get('/')).text()).toContain(line);

  // Nothing changed since: Publish waits.
  const again = await openPublish(page);
  await expect(again.getByText('Nothing has changed since the live version.')).toBeVisible();
  await expect(again.getByRole('button', { name: 'Publish now' })).toBeDisabled();
});

test('Help: the search finds the banner, Take me there opens it, a group\'s "?" opens its topic, and Escape gives focus back', async ({ page }) => {
  await signIn(page, 'owner');
  await openEditor(page);
  const open = page.getByRole('button', { name: 'Help: how do I…' });
  await open.click();
  const help = page.getByRole('dialog', { name: 'Help: how do I…' });
  await expect(help).toBeVisible();
  await expect(help.getByRole('button', { name: 'Back to the preview' })).toBeVisible();
  const search = help.getByRole('searchbox', { name: 'Search the help' });
  await expect(search).toBeFocused();
  // The sixteen from step 16 and four for event day (step 24).
  await expect(help.getByRole('heading', { level: 3 })).toHaveCount(20);
  await search.fill('BANNÉR');
  await help.getByRole('button', { name: 'How do I show an announcement with dates?' }).click();
  await expect(help.getByRole('heading', { name: 'How do I show an announcement with dates?' })).toBeFocused();
  await help.getByRole('link', { name: 'Take me there' }).click();
  await expect(page).toHaveURL(/#editor\/banner$/);
  await expect(page.getByRole('heading', { name: 'Announcement banner', level: 2 })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();

  await page.goto('/admin/#editor/look');
  const mark = page.getByRole('button', { name: 'Help: How do I change the look?' });
  await mark.click();
  await expect(help.getByRole('heading', { name: 'How do I change the look?' })).toBeVisible();
  await expect(help.getByRole('link', { name: 'Take me there' })).toHaveAttribute('href', '#editor/look');
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(mark).toBeFocused();
});

test('@phone Help on a phone: a sheet over the screen, with Back to editing', async ({ page }) => {
  if ((page.viewportSize()?.width ?? 0) > 500) await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'staff');
  await openEditor(page);
  // The newcomer's card offers three topics until Got it.
  const card = page.getByRole('region', { name: 'New to Editor Mode?' });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'How do I see it on a phone before it goes live?' }).click();
  const help = page.getByRole('dialog', { name: 'Help: how do I…' });
  await expect(help.getByRole('heading', { name: 'How do I see it on a phone before it goes live?' })).toBeVisible();
  const back = help.getByRole('button', { name: 'Back to editing' });
  await expect(back).toBeVisible();
  await back.click();
  await expect(help).toBeHidden();
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(card).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Help: how do I…' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'New to Editor Mode?' })).toHaveCount(0);

  await page.goto('/admin/#editor/section-faq');
  await expect(page.getByRole('heading', { name: 'The FAQ', level: 2 })).toBeVisible();
  await page.getByRole('button', { name: 'Help: How do I change words on the site?' }).click();
  await expect(help.getByRole('heading', { name: 'How do I change words on the site?' })).toBeVisible();
  await help.getByRole('link', { name: 'Take me there' }).click();
  await expect(help).toBeHidden();
});

test('two people: the staff member saves and publishes, and the owner\'s Editor tells them, with and without unsaved changes', async ({ page, browser }) => {
  await signIn(page, 'owner');
  await publishDefault(page);
  const other = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true, timezoneId: 'America/New_York', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const them = await other.newPage();
  try {
    await signIn(them, 'staff');
    await page.clock.install();
    await openEditor(page, 'section-hero');
    const kicker = page.getByRole('textbox', { name: 'The small line above the big line' });
    await expect(kicker).toBeVisible();
    // From here the page's time moves only when the test moves it.
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    const line = page.getByRole('status').filter({ hasText: /the draft at|version \d+ at/ });

    // 1. Nothing unsaved here: 30 seconds on, their draft loads, and the line says so.
    const a = `Staff line ${unique()}`;
    await draftOf(them, (doc) => { doc.words['hero.kicker'] = a; });
    await page.clock.runFor(31_000);
    await expect(line).toContainText(/^Jordan Saltmarsh saved the draft at \d{1,2}:\d{2}\s?[AP]M\. Their changes are in your editor now\./);
    await expect(kicker).toHaveValue(a);
    await expect(page.getByText(/^Draft saved by Jordan Saltmarsh/)).toBeVisible();

    // 2. Unsaved changes here: the line offers what to do, and nothing is loaded.
    const mine = `Owner line ${unique()}`;
    await kicker.fill(mine);
    const b = `Staff second line ${unique()}`;
    await draftOf(them, (doc) => { doc.words['hero.kicker'] = b; });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(line).toContainText(/^Jordan Saltmarsh saved the draft at /);
    await expect(line.getByRole('button', { name: 'Load theirs' })).toBeVisible();
    await expect(line.getByRole('button', { name: 'See what they changed' })).toBeVisible();
    await line.getByRole('button', { name: 'Keep mine for now' }).click();
    await expect(kicker).toHaveValue(mine);

    // 3. They publish: the owner's changes will start a new draft, compared with that version.
    const site = await adminCall(them, 'site');
    expect((await adminCall(them, 'site/publish', { id: site.data.draft.id, updated_at: site.data.draft.updated_at })).status).toBe(200);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(line).toContainText(/^Jordan Saltmarsh published version 2 at \d{1,2}:\d{2}\s?[AP]M\. Your changes will start a new draft when you save, compared with version 2\./);
    await expect(kicker).toHaveValue(mine);
    await bar(page).getByRole('button', { name: 'Save', exact: true }).click();
    const restart = page.getByRole('dialog', { name: 'Start a new draft?' });
    await expect(restart).toContainText(mine);
    await restart.getByRole('button', { name: 'Save as a new draft' }).click();
    await saved(page);
    const after = await adminCall(page, 'site');
    expect(after.data.draft.doc.words['hero.kicker']).toBe(mine);
    expect(after.data.published.number).toBe(2);
  } finally {
    await other.close();
  }
});

test('@phone High contrast at 320 px: the footer\'s headings are not cut, and the page is no wider than the screen', async ({ page }) => {
  await signIn(page, 'owner');
  const d = await draftOf(page, (doc) => { doc.theme = { ...doc.theme, id: 'high-contrast' }; });
  expect((await adminCall(page, 'site/publish', { id: d.id, updated_at: d.updated_at })).status).toBe(200);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await homeReady(page);
  const footer = page.getByRole('contentinfo');
  await footer.scrollIntoViewIfNeeded();
  await expect(footer.getByRole('heading', { name: 'Walkthrough' })).toBeVisible();
  const cut = await page.evaluate(() => [...document.querySelectorAll('footer h3')]
    .filter((el) => el.scrollWidth > el.clientWidth + 0.5 || el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
    .map((el) => el.textContent));
  expect(cut).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
