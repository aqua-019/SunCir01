// Editor Mode, the home page's layout (step 13): sections reordered and shown on one kind of screen only, a section
// hidden by a staff member (and the links to it with it), a layout changed and changed back, a library section added,
// duplicated and deleted, a call to action that opens sign-up, the announcement banner on a phone until it ends, the
// warning before hiding a photo the site uses, a version from before step 13 restored, and Arrange on a phone. Each
// journey ends on the public page or the history. Every site version is removed before and after each test.
import { readFileSync } from 'node:fs';
import { test, expect, sql, signIn, adminCall, unique, homeReady } from '../support/fixtures.js';
import { regDialog } from '../support/site.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(clear);
test.afterEach(clear);

/** Version 1: the default document (or one made from it), published through the API. */
async function publishDoc(page, change) {
  const site = await adminCall(page, 'site');
  const doc = structuredClone(site.data.default);
  if (change) change(doc, site.data);
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: null });
  expect(saved.status, JSON.stringify(saved.data?.error || {})).toBe(200);
  const pub = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
  expect(pub.status).toBe(200);
  return doc;
}
const bar = (page) => page.getByRole('region', { name: 'Save and publish' });
async function openEditor(page, sub = '') {
  await page.goto(`/admin/#editor${sub ? `/${sub}` : ''}`);
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  // On a phone a group shows on its own, without the outline and its search.
  await expect(bar(page).getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
}
const preview = (page) => page.getByTitle(/^Preview of the site/).contentFrame();
async function saved(page) {
  await expect(bar(page).getByRole('status')).toHaveText(/^Saved \d/);
}
/** Publishes from the sheet. `anyway`: step 16's checklist has a Check (a link to a hidden section), so the button
 *  says "Publish anyway". */
async function publishNow(page, { anyway = false } = {}) {
  await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Publish' });
  await expect(sheet.locator('[aria-busy="true"]')).toHaveCount(0);
  await sheet.getByRole('button', { name: anyway ? 'Publish anyway' : 'Publish now' }).click();
  await expect(page.getByText(/Version \d+ is live/).first()).toBeVisible();
}
/** A row of "Arrange the home page", by the section's name. */
const row = (page, name) => page.getByRole('list', { name: 'The home page\'s sections, top to bottom' })
  .getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true, level: 3 }) });
/** What the toast (a status) says. */
const said = (page, text) => page.getByRole('status').filter({ hasText: new RegExp(`^${text}`) });
/** The home page's sections, top to bottom, by id (the anchors the header links to). */
const sectionIds = (page) => page.locator('main section[id], main > div[id]').evaluateAll((els) => els.map((e) => e.id));
const nyDay = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(Date.now() + offset * 864e5));
const longDay = (iso, weekday) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', ...(weekday ? { weekday: 'long' } : {}) });

test('the owner moves the FAQ above Book the Circuit and shows the reel on computers only; the site follows', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'arrange');
  await expect(row(page, 'The top')).toContainText('The top always comes first: it carries the next date and Register.');
  await row(page, 'The FAQ').getByRole('button', { name: 'Move up: The FAQ' }).click();
  await expect(said(page, 'Moved below Book the Circuit')).toBeAttached();
  await row(page, 'The FAQ').getByRole('button', { name: 'Move up: The FAQ' }).click();
  await expect(said(page, 'Moved below The reel')).toBeAttached();
  await row(page, 'The reel').getByRole('combobox', { name: 'Show' }).selectOption({ label: 'Computers only' });
  await saved(page);
  // The preview follows after the save.
  await expect(preview(page).locator('#faq')).toBeAttached();
  await bar(page).getByRole('button', { name: '2 changes' }).click();
  const list = page.getByRole('dialog');
  await expect(list.getByText('Moved: The FAQ, now above Book the Circuit')).toBeVisible();
  await expect(list.getByText('Hidden on phones: The reel')).toBeVisible();
  await list.getByRole('button', { name: 'Close' }).click();
  await publishNow(page);

  await page.goto('/');
  await homeReady(page);
  expect((await sectionIds(page)).filter((id) => ['reel', 'faq', 'book', 'crew'].includes(id))).toEqual(['reel', 'faq', 'book', 'crew']);
  await expect(page.locator('#reel')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#reel')).toBeHidden();
  await expect(page.locator('#faq')).toBeVisible();
});

test('a staff member hides Volunteer: the section and every link to it leave the page, and sign-up still works', async ({ page }) => {
  await signIn(page, 'staff');
  await publishDoc(page);
  await openEditor(page, 'arrange');
  await row(page, 'Volunteer').getByRole('combobox', { name: 'Show' }).selectOption({ label: 'Hidden' });
  await expect(said(page, 'Volunteer: Hidden')).toBeAttached();
  await saved(page);
  // The header's link to it says why it will not show.
  await openEditor(page, 'header-footer');
  await page.getByRole('button', { name: 'Volunteer', exact: true }).first().click();
  await expect(page.getByText(/^Hidden with Volunteer: /).first()).toBeVisible();
  // Before you publish says so too, as a Check: publishing is still allowed.
  await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Publish' });
  await expect(sheet.getByRole('region', { name: 'Before you publish' }).getByRole('listitem')
    .filter({ hasText: 'A link goes to Volunteer, which is hidden, so the link is not shown.' }).first()).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await publishNow(page, { anyway: true });

  await page.goto('/');
  await homeReady(page);
  await expect(page.locator('#crew')).toHaveCount(0);
  await expect(page.getByRole('banner').getByRole('link', { name: 'Volunteer', exact: true })).toHaveCount(0);
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Volunteer', exact: true })).toHaveCount(0);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.getByRole('banner').getByRole('button', { name: 'Register' }).first().click();
  await expect(regDialog(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('Records to beat goes to a grid in the preview, then back; nothing is left to publish', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'arrange');
  const layout = row(page, 'Records to beat').getByRole('combobox', { name: 'Layout' });
  await expect(layout).toHaveValue('strip');
  await layout.selectOption({ label: 'Photos in a grid, two by two' });
  await saved(page);
  const records = (p) => p.locator('section').filter({ has: p.locator('#marks') });
  await expect(records(preview(page))).toHaveClass(/(^| )l-grid( |$)/);
  await bar(page).getByRole('button', { name: '1 change' }).click();
  await expect(page.getByRole('dialog').getByText('Layout: Records to beat, now Grid')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  await layout.selectOption({ label: 'Photos in a strip' });
  await saved(page);
  await expect(bar(page)).toContainText('No changes');
  await expect(records(preview(page))).not.toHaveAttribute('class', /l-/);
  await page.goto('/');
  await expect(records(page)).not.toHaveAttribute('class', /l-/);
});

test('the owner adds a Text and image section, duplicates it, deletes the copy (with Undo) and publishes', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'arrange');
  await page.getByRole('button', { name: 'Add a section here, below Pick your lane' }).click();
  const picker = page.getByRole('dialog', { name: 'Add a section' });
  await expect(picker.getByText('It goes below Pick your lane. You can move it afterwards.')).toBeVisible();
  await picker.getByRole('button', { name: /^Text and image/ }).click();
  await expect(page).toHaveURL(/#editor\/lib-text-image-1$/);
  const story = `Our story ${unique()}`;
  await page.getByRole('textbox', { name: 'The heading', exact: true }).fill(story);
  await page.getByRole('textbox', { name: /^The text/ }).fill('Four challenges, one beach, every month since the first sunset.');
  await page.getByRole('link', { name: 'Arrange the home page' }).first().click();
  await row(page, story).getByRole('button', { name: `Duplicate: ${story}` }).click();
  await expect(row(page, story)).toHaveCount(2);
  await row(page, story).nth(1).getByRole('button', { name: `Delete: ${story}` }).click();
  await expect(row(page, story)).toHaveCount(1);
  await said(page, `Deleted ${story}.`).getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, story)).toHaveCount(2);
  await row(page, story).nth(1).getByRole('button', { name: `Delete: ${story}` }).click();
  await expect(row(page, story)).toHaveCount(1);
  await saved(page);
  await bar(page).getByRole('button', { name: /^\d+ changes?$/ }).click();
  await expect(page.getByRole('dialog').getByText(`Added: Text and image, ${story}`)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await publishNow(page);

  await page.goto('/');
  await homeReady(page);
  await expect(page.getByRole('heading', { name: story, level: 2 })).toHaveCount(1);
  const ids = await sectionIds(page);
  expect(ids.indexOf('text-image-1')).toBe(ids.indexOf('lanes') + 1);
  expect(ids).not.toContain('text-image-2');
});

test('a call to action\'s Register button opens sign-up for the next event', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'arrange');
  await page.getByRole('button', { name: 'Add a section here, below The line under the top' }).click();
  await page.getByRole('dialog', { name: 'Add a section' }).getByRole('button', { name: /^Call to action/ }).click();
  const heading = `Race the next sunset ${unique()}`;
  await page.getByRole('textbox', { name: 'The heading', exact: true }).fill(heading);
  await expect(page.getByRole('combobox', { name: 'Where the button goes' })).toHaveValue('window:signup');
  await publishNow(page);

  await page.goto('/');
  await homeReady(page);
  const cta = page.locator('section').filter({ has: page.getByRole('heading', { name: heading }) });
  await cta.getByRole('button', { name: 'Register' }).click();
  await expect(regDialog(page)).toBeVisible();
});

test('@phone the announcement banner, set on a phone, shows above the header until its last day, then not at all', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'banner');
  await expect(page.getByRole('status').filter({ hasText: 'Off: the banner is not shown.' })).toBeVisible();
  await page.getByRole('switch', { name: 'Show the banner' }).check();
  const words = `January sign-up is open ${unique().slice(0, 4)}.`;
  await page.getByRole('textbox', { name: 'The words' }).fill(`**${words}** [See the dates](#events)`);
  // From step 35 the three tones are radio cards (they were a list): Coral is chosen the same way a person would.
  await page.getByRole('radiogroup', { name: 'Its colour' }).getByRole('radio', { name: 'Coral' }).check();
  const today = nyDay(0);
  await page.getByLabel('Ends after (optional)', { exact: true }).fill(today);
  await expect(page.getByRole('status').filter({ hasText: `Showing now, until the end of ${longDay(today, true)}` })).toBeVisible();
  await publishNow(page);

  await page.goto('/');
  await homeReady(page);
  const banner = page.getByRole('note');
  await expect(banner).toHaveText(`${words} See the dates`);
  await expect(banner.getByRole('link', { name: 'See the dates' })).toHaveAttribute('href', '#events');
  // Above the header's own row, and covering nothing: the big line starts below it.
  const b = await banner.boundingBox();
  const h1 = await page.getByRole('heading', { level: 1 }).boundingBox();
  expect(b.y).toBeLessThan(10);
  expect(b.y + b.height).toBeLessThanOrEqual(h1.y);

  await openEditor(page, 'banner');
  const yesterday = nyDay(-1);
  await page.getByLabel('Ends after (optional)', { exact: true }).fill(yesterday);
  await expect(page.getByRole('status').filter({ hasText: `Ended on ${longDay(yesterday)}` })).toBeVisible();
  await publishNow(page);
  await page.goto('/');
  await homeReady(page);
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('hiding a photo the site uses asks again, saying where it shows', async ({ page }) => {
  await signIn(page, 'owner');
  const media = (await adminCall(page, 'site/media')).data;
  const home = new Set(media.showing.home.map((x) => x?.id).filter(Boolean));
  const photo = media.photos.filter((p) => !home.has(p.id) && p.caption).at(-1);
  const story = `Our story ${unique()}`;
  await publishDoc(page, (doc) => {
    const at = doc.sections.findIndex((s) => s.type === 'lanes') + 1;
    doc.sections.splice(at, 0, { id: 'text-image-1', type: 'text_image', show: 'all', layout: 'right',
      content: { kicker: '', heading: story, body: 'Every month since the first sunset.', photo: photo.id, caption: '' } });
  });
  try {
    await page.goto('/admin/#media');
    const cards = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Alt text' }) });
    await expect(cards.first()).toBeVisible();
    const captions = await cards.getByRole('textbox', { name: 'Caption' }).evaluateAll((els) => els.map((e) => e.value));
    const card = cards.nth(captions.indexOf(photo.caption));
    // From step 33, Show on the site is a switch: turning it off first says where the photo is used, and it stays on.
    // From step 34 the warning is the kit's alert, Keep it shown (Cancel) first and focused.
    const shown = card.getByRole('switch', { name: 'Show on the site' });
    await shown.click();
    const warning = page.getByRole('alertdialog');
    await expect(warning).toContainText(`Used on the site: the Text and image section “${story}”. Hiding it takes it off the page.`);
    await expect(warning.getByRole('button')).toHaveText(['Keep it shown', 'Hide it anyway']);
    await expect(warning.getByRole('button', { name: 'Keep it shown' })).toBeFocused();
    await expect(shown).toBeChecked();
    await warning.getByRole('button', { name: 'Keep it shown' }).click();
    await expect(warning).toHaveCount(0);
    await expect(shown).toBeChecked();
    await expect(shown).toBeFocused();
    await shown.click();
    await warning.getByRole('button', { name: 'Hide it anyway' }).click();
    await expect(shown).not.toBeChecked();

    // The section stays, without its photo.
    await page.goto('/');
    await homeReady(page);
    const section = page.locator('#text-image-1');
    await expect(section.getByRole('heading', { name: story })).toBeVisible();
    await expect(section.locator('img')).toHaveCount(0);
  } finally {
    // The photo goes back on the site for the journeys after this one.
    expect((await adminCall(page, 'media/update', { id: photo.id, visible: true })).status).toBe(200);
  }
});

test('a version saved before step 13 is restored, arranged and published', async ({ page }) => {
  await signIn(page, 'owner');
  const v1 = JSON.parse(readFileSync(new URL('../../test/fixtures/site-v1.json', import.meta.url), 'utf8'));
  expect(v1.schema).toBe(1);
  const line = `The step 12 line ${unique()}`;
  v1.words['hero.title'] = line;
  sql.run(`insert into public.site_versions (status, doc, schema, note, published_at)
    values ('archived', ${sql.literal(JSON.stringify(v1))}::jsonb, 1, 'From step 12', now() - interval '1 day');`);
  await openEditor(page, 'history');
  await page.getByRole('button', { name: 'Restore version 1' }).click();
  await expect(page.getByText('Version 1 is now the draft. Publish it to put it back on the site.')).toBeVisible();
  const draft = (await adminCall(page, 'site')).data.draft;
  // Brought up to the current schema (from step 46 that is 12), in Dusk with every switch on, and no questions.
  expect(draft.doc.schema).toBe(12);
  expect(draft.doc.theme).toEqual({ id: 'dusk', motion: true, water: true, sound: true });
  expect(Object.values(draft.doc.forms).map((f) => f.questions)).toEqual([[], [], [], []]);
  expect(draft.doc.sections.map((s) => s.show)).toEqual(Array(11).fill('all'));

  await openEditor(page, 'arrange');
  await expect(row(page, 'The reel').getByRole('combobox', { name: 'Show' })).toHaveValue('all');
  await row(page, 'The reel').getByRole('button', { name: 'Move down: The reel' }).click();
  await saved(page);
  await publishNow(page);
  await page.goto('/');
  await homeReady(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(line);
  const ids = await sectionIds(page);
  expect(ids.indexOf('reel')).toBe(ids.indexOf('book') + 1);
});

test('@phone Arrange on a phone: only Show, and the FAQ is kept for computers', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'arrange');
  await expect(page.getByText('Reorder, layouts and new sections are on a tablet or computer.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Move / })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Add a section here/ })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Layout' })).toHaveCount(0);
  await row(page, 'The FAQ').getByRole('combobox', { name: 'Show' }).selectOption({ label: 'Computers only' });
  await saved(page);
  await publishNow(page);

  await page.goto('/');
  await homeReady(page);
  await expect(page.locator('#faq')).toBeHidden();
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'FAQ', exact: true })).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('#faq')).toBeVisible();
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'FAQ', exact: true })).toBeVisible();
});
