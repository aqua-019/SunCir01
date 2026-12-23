// Editor Mode (step 12): words changed in the portal's Editor tab, seen in the live preview while typing, saved,
// published and shown on the public page; the FAQ list; finding any text; the rich-text buttons and the link picker;
// two people on one draft; restoring a version from the history; a shared preview link; a phone; a preview
// deployment, where publishing is refused; and from step 35 the two bars on a phone and the sheets' order (Cancel
// first). Each journey ends by checking the public page, the history or the draft. Every site
// version is removed before and after each test (and the numbers start again at 1), so the journeys and screenshots
// that follow see the default document.
import { test, expect, sql, signIn, adminCall, unique, homeReady, BASE } from '../support/fixtures.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(clear);
test.afterEach(clear);

/** Version 1: the default document, published through the API, so the preview has a version to show from the start. */
async function publishDefault(page) {
  const site = await adminCall(page, 'site');
  const saved = await adminCall(page, 'site/draft', { doc: site.data.default, updated_at: null });
  expect(saved.status).toBe(200);
  const pub = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
  expect(pub.status).toBe(200);
  return { doc: site.data.default, version: saved.data.draft };
}

/** Opens Editor Mode at #editor/<sub> and waits for its bar, which every view keeps on the screen. */
async function openEditor(page, sub = '') {
  await page.goto(`/admin/#editor${sub ? `/${sub}` : ''}`);
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  // Not the outline's search box: on a phone a group shows on its own, and the outline and its search are hidden as
  // soon as the site's words are in.
  await expect(bar(page).getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
}

const bar = (page) => page.getByRole('region', { name: 'Save and publish' });
/** The live preview's frame, once the page in it says it is ready. */
function preview(page) {
  return page.getByTitle(/^Preview of the site/).contentFrame();
}
async function saved(page) {
  await expect(bar(page).getByRole('status')).toHaveText(/^Saved \d/);
}
async function publishNow(page, note) {
  await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Publish' });
  if (note) await sheet.getByRole('textbox', { name: 'What changed, for the history' }).fill(note);
  await sheet.getByRole('button', { name: 'Publish now' }).click();
  return sheet;
}
const liveVersion = async (page) => {
  const html = await (await page.request.get('/')).text();
  return Number(/<meta name="sc-version" content="(\d+)">/.exec(html)?.[1]);
};

test('the owner changes the big line, watches the preview while typing, publishes, and the site shows it', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDefault(page);
  expect(await liveVersion(page)).toBe(1);
  await openEditor(page, 'section-hero');
  const frame = preview(page);
  await expect(frame.getByRole('heading', { level: 1 })).toHaveText('Four challenges. One sunset.');

  const line = `Race the tide ${unique()}. ==Beat the sun.==`;
  const box = page.getByRole('textbox', { name: 'The big line at the top' });
  await box.fill(line);
  // Shown in the preview as it is typed, before any save.
  await expect(bar(page).getByRole('status')).toHaveText('Changes not saved yet');
  const shown = line.replace(/==/g, '');
  await expect(frame.getByRole('heading', { level: 1 })).toHaveText(shown);
  await expect(page.getByText(`${[...line].length} of 80`)).toBeVisible();
  await saved(page);

  await publishNow(page);
  await expect(page.getByText(/Version 2 is live/).first()).toBeVisible();
  await page.goto('/');
  await homeReady(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(shown);
  expect(await liveVersion(page)).toBe(2);
});

test('a staff member adds an FAQ question, moves it up and publishes it', async ({ page }) => {
  await signIn(page, 'staff');
  await openEditor(page, 'list-faq');
  await page.getByRole('button', { name: 'Before you come', exact: true }).click();
  const group = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Before you come', exact: true }) });
  await group.getByRole('button', { name: 'Add a question' }).click();
  const q = `Can I bring my dog ${unique()}?`;
  await group.getByRole('textbox', { name: 'The question' }).last().fill(q);
  await group.getByRole('textbox', { name: /^The answer/ }).last().fill('Yes, on a leash, away from the lanes.');
  await group.getByRole('button', { name: `Move ${q} up` }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Moved up.' })).toBeVisible();
  await expect(bar(page).getByRole('button', { name: /changes?$/ })).toHaveText('1 change');
  await bar(page).getByRole('button', { name: '1 change' }).click();
  await expect(page.getByRole('dialog').getByText(/FAQ: 1 question added/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  await publishNow(page, 'A question about dogs');
  await expect(page.getByText(/Version 1 is live/).first()).toBeVisible();
  await page.goto('/');
  await homeReady(page);
  const faq = page.locator('#faq');
  const before = faq.locator('section').filter({ has: page.getByRole('heading', { name: 'Before you come' }) });
  const questions = before.locator('summary');
  await expect(questions).toHaveCount(6);
  await expect(questions.nth(4)).toHaveText(q);
  await expect(questions.nth(5)).toHaveText('What should I wear and bring?');
  // The history names the version, who published it, and the note.
  await page.goto('/admin/#editor/history');
  const v1 = page.getByRole('listitem').filter({ hasText: 'Version 1' });
  await expect(v1).toContainText('Live');
  await expect(v1).toContainText('A question about dogs');
});

test('finding "pushups" lists the words; choosing one opens its field and outlines it in the preview', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDefault(page);
  await openEditor(page);
  await page.getByRole('searchbox', { name: 'Find any text' }).fill('pushups');
  await expect(page).toHaveURL(/#editor\/search\?q=pushups$/);
  const results = page.getByRole('button').filter({ hasText: 'A 400m sprint, pushups' });
  await expect(results.first()).toBeVisible();
  await expect(page.getByText(/\d+ match(es)? for "pushups"/)).toBeVisible();
  // The search survives a reload.
  await page.reload();
  await expect(page.getByRole('searchbox', { name: 'Find any text' })).toHaveValue('pushups');
  await results.first().click();
  const field = page.getByRole('textbox', { name: 'The big line under the hero' });
  await expect(field).toBeFocused();
  const marked = preview(page).locator('[data-sc-key~="intro.big"]');
  await expect(marked).toHaveAttribute('style', /outline: .*solid 3px/);
  // The public page is as it was.
  await page.goto('/');
  await homeReady(page);
  await expect(page.locator('#main, main').getByText(/A 400m sprint, pushups/).first()).toBeVisible();
});

test('bold and a link to Book the Circuit are added with the buttons; a javascript: address is refused', async ({ page }) => {
  await signIn(page, 'owner');
  await openEditor(page, 'section-intro');
  const box = page.getByRole('textbox', { name: 'The big line under the hero' });
  const text = await box.inputValue();
  // Select "a plank" and press Bold.
  const at = text.indexOf('a plank');
  await box.evaluate((el, [s, e]) => { el.focus(); el.setSelectionRange(s, e); }, [at, at + 'a plank'.length]);
  await page.getByRole('toolbar', { name: 'Marks for The big line under the hero' }).getByRole('button', { name: 'Bold' }).click();
  await expect(box).toHaveValue(text.replace('a plank', '**a plank**'));
  // Select "next month" and link it to the booking section.
  const v = await box.inputValue();
  const nm = v.indexOf('next month');
  await box.evaluate((el, [s, e]) => { el.focus(); el.setSelectionRange(s, e); }, [nm, nm + 'next month'.length]);
  const tools = page.getByRole('toolbar', { name: 'Marks for The big line under the hero' });
  await tools.getByRole('button', { name: 'Link' }).click();
  const goes = page.getByRole('combobox', { name: 'The link goes to' });
  // A javascript: address cannot be added.
  await goes.selectOption({ label: 'An address on the web (https://)' });
  await page.getByRole('textbox', { name: 'The address' }).fill('javascript:alert(1)');
  await expect(page.getByRole('alert').filter({ hasText: 'Only https:// addresses' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add the link' })).toBeDisabled();
  await goes.selectOption({ label: 'Book the Circuit: offers and the quote form' });
  await page.getByRole('button', { name: 'Add the link' }).click();
  await expect(box).toHaveValue(v.replace('next month', '[next month](#book)'));
  // Under the box, as it will look.
  const look = page.getByText('As it will look').locator('..');
  await expect(look.getByRole('link', { name: 'next month' })).toHaveAttribute('href', '#book');
  await expect(look.locator('b').filter({ hasText: 'a plank' })).toBeVisible();

  await publishNow(page);
  await expect(page.getByText(/Version 1 is live/).first()).toBeVisible();
  await page.goto('/');
  await homeReady(page);
  const intro = page.getByText(/A 400m sprint, pushups/).first();
  await expect(intro.getByRole('link', { name: 'next month' })).toHaveAttribute('href', '#book');
  await expect(intro.locator('b').filter({ hasText: 'a plank' })).toBeVisible();
});

test('two people on one draft: "changed elsewhere", Load theirs, then Keep mine after a second tap', async ({ page, browser }) => {
  await signIn(page, 'owner');
  const site = await adminCall(page, 'site');
  const first = await adminCall(page, 'site/draft', { doc: site.data.default, updated_at: null });
  expect(first.status).toBe(200);
  const other = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true, timezoneId: 'America/New_York', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const them = await other.newPage();
  try {
    await signIn(them, 'staff');
    await openEditor(page, 'section-hero');
    await openEditor(them, 'section-hero');
    const mine = page.getByRole('textbox', { name: 'The small line above the big line' });
    const theirs = them.getByRole('textbox', { name: 'The small line above the big line' });

    const a = `Owner's line ${unique()}`;
    await mine.fill(a);
    await bar(page).getByRole('button', { name: 'Save', exact: true }).click();
    await saved(page);

    const b = `Staff line ${unique()}`;
    await theirs.fill(b);
    await bar(them).getByRole('button', { name: 'Save', exact: true }).click();
    const sheet = them.getByRole('dialog', { name: 'Someone else saved the draft' });
    await expect(sheet).toContainText('Morgan Tidewell saved the draft at');
    await expect(sheet).toContainText(b);
    await sheet.getByRole('button', { name: 'Load theirs' }).click();
    await expect(theirs).toHaveValue(a);

    // Again: the owner saves, then the staff member keeps theirs, which takes a second tap.
    const a2 = `Owner's second line ${unique()}`;
    await mine.fill(a2);
    await bar(page).getByRole('button', { name: 'Save', exact: true }).click();
    await saved(page);
    const b2 = `Staff second line ${unique()}`;
    await theirs.fill(b2);
    await bar(them).getByRole('button', { name: 'Save', exact: true }).click();
    const again = them.getByRole('dialog', { name: 'Someone else saved the draft' });
    await again.getByRole('button', { name: 'Keep mine' }).click();
    expect((await adminCall(page, 'site')).data.draft.doc.words['hero.kicker']).toBe(a2);
    await again.getByRole('button', { name: /^Tap again to save over/ }).click();
    await saved(them);
    expect((await adminCall(page, 'site')).data.draft.doc.words['hero.kicker']).toBe(b2);
  } finally {
    await other.close();
  }
});

test('a bad word is published, the version before it is restored from the history and published, and the old word is back', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDefault(page);
  await openEditor(page, 'section-hero');
  const bad = `Four chalenges ${unique()}`;
  await page.getByRole('textbox', { name: 'The big line at the top' }).fill(bad);
  await publishNow(page);
  await expect(page.getByText(/Version 2 is live/).first()).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(bad);

  await openEditor(page, 'history');
  await expect(page.getByText('To undo a bad publish, restore the version before it, then publish.')).toBeVisible();
  await page.getByRole('button', { name: 'Restore version 1' }).click();
  await expect(page.getByText('Version 1 is now the draft. Publish it to put it back on the site.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Version 3' })).toContainText('Draft');
  await publishNow(page);
  await expect(page.getByText(/Version 3 is live/).first()).toBeVisible();
  await page.goto('/');
  await homeReady(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Four challenges. One sunset.');
  expect(await liveVersion(page)).toBe(3);
});

test('a shared preview link shows the draft with its banner, is never cached, and a tampered one has ended', async ({ page, browser }) => {
  await signIn(page, 'owner');
  await openEditor(page, 'section-hero');
  const line = `Shared draft ${unique()}`;
  await page.getByRole('textbox', { name: 'The big line at the top' }).fill(line);
  await bar(page).getByRole('button', { name: 'Save', exact: true }).click();
  await saved(page);
  await bar(page).getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Copy a preview link (24 hours)' }).click();
  const link = await page.getByRole('dialog', { name: 'Preview link' }).getByRole('textbox', { name: 'The link' }).inputValue();
  expect(link).toMatch(/^https:\/\/localhost:\d+\/\?preview=v1\./);

  // Someone with no account, in a fresh browser.
  const guest = await browser.newContext({ ignoreHTTPSErrors: true, timezoneId: 'America/New_York', reducedMotion: 'reduce' });
  try {
    const p = await guest.newPage();
    const res = await p.goto(link);
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h['cache-control']).toBe('no-store');
    expect(h['x-robots-tag']).toBe('noindex, nofollow');
    expect(h['referrer-policy']).toBe('no-referrer');
    expect(h['vercel-cdn-cache-control']).toBeUndefined();
    await expect(p.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    await expect(p.getByRole('note')).toHaveText(/^Preview of version 1 \(draft\), not live\. Made /);
    await expect(p.getByRole('heading', { level: 1 })).toHaveText(line);
    // The live site is unchanged.
    const live = await (await p.request.get('/')).text();
    expect(live).not.toContain(line);

    const tampered = link.slice(0, -1) + (link.endsWith('A') ? 'B' : 'A');
    const ended = await p.goto(tampered);
    expect(ended.status()).toBe(404);
    expect(ended.headers()['cache-control']).toBe('no-store');
    await expect(p.getByRole('heading', { name: 'This preview has ended' })).toBeVisible();
  } finally {
    await guest.close();
  }
});

test('@phone Editor Mode on a phone: a button\'s words changed, previewed and published', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDefault(page);
  await openEditor(page);
  await page.getByRole('navigation', { name: 'Editor outline' }).getByRole('link', { name: 'Header and footer' }).click();
  const words = `Sign me up ${unique().slice(0, 4)}`;
  const box = page.getByRole('textbox', { name: 'The Register button in the header' });
  await box.fill(words);
  // Not a word the page's scripts know: the preview shows it after the save, 3 seconds after the last change.
  await saved(page);
  // On a phone the preview opens full screen from the bar; on a computer it is beside the fields.
  const open = bar(page).getByRole('button', { name: 'Preview' });
  const phone = await open.isVisible();
  if (phone) await open.click();
  await expect(preview(page).getByRole('banner').getByRole('button', { name: words })).toBeVisible();
  if (phone) {
    await page.getByRole('button', { name: 'Back to editing' }).click();
    await expect(box).toBeVisible();
  }
  await publishNow(page);
  await expect(page.getByText(/Version 2 is live/).first()).toBeVisible();
  await page.goto('/');
  await homeReady(page);
  await expect(page.getByRole('banner').getByRole('button', { name: words })).toBeVisible();
});

test('on a preview deployment, Publish says so plainly and the draft stays', async ({ page, settings }) => {
  await settings({ preview: true });
  await signIn(page, 'staff');
  await openEditor(page, 'section-hero');
  await expect(page.getByText('This is a preview of the code. Drafts you save here are the live draft; publish from the live site\'s portal.').first()).toBeVisible();
  const line = `Preview deployment ${unique()}`;
  await page.getByRole('textbox', { name: 'The big line at the top' }).fill(line);
  const sheet = await publishNow(page);
  await expect(sheet.getByRole('alert')).toContainText('Previews share the live database. Publish from the live site\'s portal.');
  const site = (await adminCall(page, 'site')).data;
  expect(site.published).toBeNull();
  expect(site.draft.doc.words['hero.title']).toBe(line);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Four challenges. One sunset.');
});

// Step 35: Editor Mode's two bars. The top bar (solid): on a phone "← Portal" (a computer has the portal's own places
// above it), the title and the save state as a chip; the portal's bar stays hidden on a phone while Editor Mode is open,
// as before. The glass bar at the bottom: the state and the changes count, Undo and Redo, Preview (a phone; a computer
// has the preview beside the fields), Save, Publish and More, every one on the screen and none over another.
test('@phone the top bar and the bar at the bottom: "← Portal", the save state, and every control on the screen', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDefault(page);
  await openEditor(page, 'section-hero');
  const view = page.viewportSize();
  const phone = view.width < 1000;
  const portalLink = page.getByRole('link', { name: '← Portal' });
  if (phone) {
    await expect(portalLink).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Portal' })).toBeHidden();
  } else {
    await expect(portalLink).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Portal' })).toBeVisible();
  }

  const names = ['Undo', 'Redo', ...(view.width < 1024 ? ['Preview'] : []), 'Save', 'Publish', 'More'];
  const controls = [bar(page).getByRole('status'), bar(page).getByRole('button', { name: 'No changes' }),
    ...names.map((name) => bar(page).getByRole('button', { name, exact: true }))];
  const boxes = [];
  for (const c of controls) {
    await expect(c).toBeVisible();
    const b = await c.boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(view.width);
    expect(b.y + b.height).toBeLessThanOrEqual(view.height);
    for (const o of boxes) expect(b.x >= o.x + o.width || o.x >= b.x + b.width || b.y >= o.y + o.height || o.y >= b.y + b.height).toBe(true);
    boxes.push(b);
  }
  const box = await bar(page).boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(view.height);
  expect(box.y).toBeGreaterThan(view.height / 2);

  // A change: the bar says so, and so does the top bar's chip (for the eye; the bar's status is the one read out).
  await page.getByRole('textbox', { name: 'The small line above the big line' }).fill(`Jacksonville Beach · ${unique().slice(0, 4)}`);
  await expect(bar(page).getByRole('status')).toHaveText('Changes not saved yet');
  await expect(page.locator('.ed-head').getByText('Changes not saved yet')).toBeVisible();
  await expect(bar(page).getByRole('button', { name: '1 change' })).toBeVisible();
  await bar(page).getByRole('button', { name: 'Save', exact: true }).click();
  await saved(page);
  await expect(page.locator('.ed-head').getByText(/^Saved \d/)).toBeVisible();

  if (phone) await portalLink.click();
  else await page.getByRole('navigation', { name: 'Portal' }).getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Portal' })).toBeVisible();
});

// Step 35: the sheets put Cancel first and the action last: Publish (Publish now, the Sun) and Discard the draft (the
// Ledge button), each closed again with Cancel and nothing changed.
test('the publish and discard sheets: Cancel first, the action last', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDefault(page);
  await openEditor(page, 'section-hero');
  const line = `Jacksonville Beach · ${unique().slice(0, 4)}`;
  await page.getByRole('textbox', { name: 'The small line above the big line' }).fill(line);
  await bar(page).getByRole('button', { name: 'Save', exact: true }).click();
  await saved(page);
  const names = (sheet) => sheet.getByRole('button').evaluateAll((els) => els.map((el) => el.textContent.trim()));

  await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Publish' });
  await expect(publish.getByRole('region', { name: 'Before you publish' })).toBeVisible();
  await expect(publish.getByRole('button', { name: 'Publish now' })).toBeEnabled();
  expect((await names(publish)).slice(-2)).toEqual(['Cancel', 'Publish now']);
  await expect(publish.getByRole('button', { name: 'Publish now' })).toHaveClass(/\blk-sun\b/);
  await publish.getByRole('button', { name: 'Cancel' }).click();
  await expect(publish).toBeHidden();

  await bar(page).getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name: 'Discard the draft' }).click();
  const discard = page.getByRole('dialog', { name: 'Discard the draft?' });
  expect((await names(discard)).slice(-2)).toEqual(['Cancel', 'Discard the draft']);
  await expect(discard.getByRole('button', { name: 'Discard the draft' })).toHaveClass(/\blk-ledge\b/);
  await discard.getByRole('button', { name: 'Cancel' }).click();
  await expect(discard).toBeHidden();
  expect((await adminCall(page, 'site')).data.draft.doc.words['hero.kicker']).toBe(line);
  expect(await liveVersion(page)).toBe(1);
});
