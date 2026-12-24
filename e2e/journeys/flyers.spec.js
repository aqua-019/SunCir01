// Step 40: flyers. The whole path on a phone: upload one on an event, write what it says, show it, see it on the event's
// card, open the viewer, Download's address, and Share copying the link where the browser cannot share. Then the
// portal's other ways (a photo made a flyer, the order, three at most, a PDF, the words before migration 0018), Today's
// "No flyer yet", and Share where the browser can.
import { test, expect, unique, signIn, sql, routeBlob, homeReady } from '../support/fixtures.js';
import { addFlyers, file, JUNE } from '../support/flyers.js';
import { cancelThenDo } from '../support/portal.js';

const ON_JUNE = `event_id = (select id from public.events where slug = 'jun15')`; // the seed puts no photo on it
test.afterEach(() => {
  sql.run(`delete from public.media where ${ON_JUNE};
           update public.events set event_date = '2030-06-15' where slug = 'jun15';`);
});

const flyers = (page) => page.getByRole('region', { name: 'Flyers (up to 3)' });
const order = () => sql.rows(`select flyer_position, alt from public.media where ${ON_JUNE} and flyer_position is not null order by flyer_position`).map((r) => r[1]);
/** The browser cannot share, and what is copied is kept in window.__copied. */
const cannotShare = (page) => page.addInitScript(() => {
  Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } } });
});
/** The browser can share, files too unless `files` is false; what it was handed is kept in window.__shared. */
const canShare = (page, { files = true, closed = false } = {}) => page.addInitScript(([withFiles, isClosed]) => {
  const define = (name, value) => Object.defineProperty(Navigator.prototype, name, { configurable: true, value });
  window.__shared = [];
  define('canShare', (d) => withFiles || !(d && d.files));
  define('share', (d) => {
    window.__shared.push({ title: d.title, url: d.url, files: (d.files || []).map((f) => [f.name, f.type, f.size]) });
    return isClosed ? Promise.reject(new DOMException('closed', 'AbortError')) : Promise.resolve();
  });
}, [files, closed]);
async function openFlyers(page) {
  await page.goto('/');
  await homeReady(page);
  await page.getByRole('button', { name: 'See the flyer' }).click();
  const viewer = page.getByRole('dialog', { name: 'Media viewer' });
  await expect(viewer).toBeVisible();
  return viewer;
}

test('a flyer goes up from a phone, says what it says, shows on the event\'s card, and is saved and shared @phone', async ({ page, fakes }) => {
  const says = `June Circuit ${unique()}, Saturday, June 15, 4 pm at Oceanfront Park. $20 adults, $10 kids.`;
  await routeBlob(page);
  await cannotShare(page);
  await signIn(page, 'staff');
  await page.goto('/admin/#event/jun15/photos');
  const box = flyers(page);
  await expect(box.getByText('No flyer yet.')).toBeVisible();
  await box.getByLabel('Upload a flyer').setInputFiles({ name: 'june.jpg', mimeType: 'image/jpeg', buffer: file('june-1') });
  await expect(page.getByText(/^june\.jpg is uploaded\. .*Write what it says, then show it on the site\./)).toBeVisible({ timeout: 30_000 });
  const card = box.getByRole('listitem').filter({ hasText: 'Flyer 1' });
  await expect(card.getByText('Hidden', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Alt text' }), 'it is not among the event\'s photos too').toHaveCount(0);

  // Hidden, the site has nothing of it.
  const { flyers: before } = await (await page.request.get('/api/media')).json();
  expect(before).toEqual({});

  // It needs its words before it can show.
  await card.getByRole('switch', { name: 'Show on the site' }).click();
  await expect(card.getByRole('alert')).toHaveText('Not shown. Write what the flyer says first, for people who cannot see it.');
  // The strip under the event's name counts it at once (step 52).
  await expect(page.getByRole('link', { name: '1 photo or video' })).toBeVisible();
  await card.getByRole('textbox', { name: 'What the flyer says' }).fill(says);
  await card.getByRole('switch', { name: 'Show on the site' }).click();
  await expect(card.getByText('On the site', { exact: true })).toBeVisible();
  expect(order()).toEqual([says]);

  // On the site: the thumbnail on the event's card, and nowhere in the gallery.
  await page.goto('/');
  await homeReady(page);
  const event = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'June Circuit', exact: true }) });
  const thumb = event.getByRole('img', { name: says });
  await thumb.scrollIntoViewIfNeeded();
  await expect.poll(() => thumb.evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  expect(await thumb.evaluate((i) => new URL(i.currentSrc).pathname)).toBe('/_vercel/image');
  await expect(page.getByRole('button', { name: 'See the flyer' })).toHaveCount(1);
  await event.getByRole('button', { name: 'See the flyer' }).click();
  const viewer = page.getByRole('dialog', { name: 'Media viewer' });
  await expect(viewer.getByText('Flyer 1 of 1')).toBeVisible();
  await expect(viewer.getByRole('heading', { name: 'June Circuit' })).toBeVisible();
  await expect(viewer.getByRole('img', { name: says })).toBeVisible();
  await expect(viewer.getByRole('button', { name: 'Next' }), 'one flyer: nothing to step to').toHaveCount(0);

  // Download: the file's own address in the photo store, which answers as a file to save.
  const [path, url] = sql.rows(`select file_pathname, file_url from public.media where ${ON_JUNE}`)[0];
  await expect(viewer.getByRole('link', { name: 'Download' })).toHaveAttribute('href', `${url}?download=1`);
  expect(await fakes.blobFile(path)).not.toBeNull();

  // Share: this browser cannot, so the event's link is copied, and the toast says so.
  await viewer.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible();
  const link = await page.evaluate(() => window.__copied);
  expect(link).toBe(new URL('/#signup/jun15', page.url()).href);
  await viewer.getByRole('button', { name: 'Close viewer' }).click();
  await expect(event.getByRole('button', { name: 'See the flyer' })).toBeFocused();

  // The link opens the event's sign-up.
  await page.goto('/gallery');
  await expect(page.getByRole('img', { name: says })).toHaveCount(0);
  await page.goto(link);
  await expect(page.getByRole('dialog', { name: 'Register' })).toContainText('June Circuit');

  // Taken off the flyers it is a photo on the event, and the site's card is as it was.
  await page.goto('/admin/#event/jun15/photos');
  await flyers(page).getByRole('button', { name: 'Not a flyer: take flyer 1 off the flyers' }).click();
  await expect(flyers(page).getByText('No flyer yet.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Alt text' })).toHaveValue(says);
  expect((await (await page.request.get('/api/media')).json()).flyers).toEqual({});
});

test('in the portal: a photo made a flyer, the order, three at most, a PDF refused, and Delete', async ({ page }) => {
  await routeBlob(page);
  await addFlyers(page);
  const [one, two] = JUNE.map((f) => f.alt);
  // A third and a fourth photo on the event, not flyers.
  const third = 'E2E photo: the start line', fourth = 'E2E photo: the finish';
  sql.run([[third, 3], [fourth, 4]].map(([alt, n]) => `insert into public.media (kind, storage, status, event_id, event_position, visible, alt, width, height, file_url, file_pathname, file_type, file_bytes, thumb_url, thumb_pathname, thumb_bytes)
    select 'photo', storage, 'ready', (select id from public.events where slug = 'jun15'), ${n}, false, ${sql.literal(alt)}, width, height, file_url, 'media/e2e/' || ${n} || '.jpg', file_type, file_bytes, thumb_url, 'media/e2e/' || ${n} || '-thumb.jpg', thumb_bytes
      from public.media where kind = 'photo' and storage = 'site' order by file_url limit 1`).join(';'));
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15/photos');
  const box = flyers(page);
  const says = box.getByRole('textbox', { name: 'What the flyer says' });
  await expect(says).toHaveCount(2);

  await box.getByRole('button', { name: 'Move flyer 2 up' }).click();
  await expect(says.first()).toHaveValue(two);
  expect(order()).toEqual([two, one]);

  const photo = (alt) => page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Alt text' }) }).nth(alt === third ? 0 : 1);
  await expect(photo(third).getByRole('textbox', { name: 'Alt text' })).toHaveValue(third);
  // A move among the photos leaves the flyers where they are.
  await photo(third).getByRole('button', { name: 'Down' }).click();
  await expect(photo(third).getByRole('textbox', { name: 'Alt text' })).toHaveValue(fourth);
  expect(order()).toEqual([two, one]);
  await photo(fourth).getByRole('button', { name: 'Use as a flyer' }).click();
  await expect(says).toHaveCount(3);
  await expect(says.nth(2)).toHaveValue(third);
  expect(order()).toEqual([two, one, third]);

  // Three: no more can be added, and it says so.
  await expect(page.getByRole('button', { name: 'Three flyers already' })).toBeDisabled();
  await expect(box.getByLabel('Upload a flyer')).toBeDisabled();
  await expect(box.getByText('That is all three. Take one off the flyers, or delete it, to add another.')).toBeVisible();

  const last = box.getByRole('listitem').filter({ hasText: 'Flyer 1' }).getByRole('button', { name: 'Delete' });
  await cancelThenDo(page, last, { title: 'Delete this flyer?', line: 'Its files are deleted from the photo store for good.', yes: 'Delete' });
  await expect(says).toHaveCount(2);
  expect(order()).toEqual([one, third]);

  await box.getByLabel('Upload a flyer').setInputFiles({ name: 'june.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(box.getByText(/^This is a PDF, not a photo or a video\. Save it as a picture/)).toBeVisible();

  // Before migration 0018 the server says the flyers are not ready, and nothing changes.
  await page.route('**/api/admin/media/place', (route) => route.fulfill({ status: 503, json: { error: { code: 'flyers_not_ready', message: "Flyers aren't ready yet.", field: null } } }));
  await box.getByRole('button', { name: 'Move flyer 2 up' }).click();
  await expect(box.getByRole('alert').filter({ hasText: "Flyers aren't ready yet." })).toBeVisible();
  await expect(says.first()).toHaveValue(one);
});

test('Today: an open event soon with no flyer on the site has a row, which opens its Photos part', async ({ page }) => {
  sql.run(`update public.events set event_date = current_date + 10 where slug = 'jun15'`);
  await addFlyers(page, 'jun15', [{ ...JUNE[0], visible: false }]);
  await signIn(page, 'staff');
  await page.goto('/admin/#today');
  const row = page.getByRole('list', { name: 'What needs you' }).getByRole('link', { name: /^No flyer yet/ });
  await expect(row, 'a hidden flyer is not on the site').toContainText('June Circuit');
  await row.click();
  const box = flyers(page);
  await box.getByRole('switch', { name: 'Show on the site' }).click();
  await expect(box.getByText('On the site', { exact: true })).toBeVisible();
  await page.goto('/admin/#today');
  await expect(page.getByRole('list', { name: 'What needs you' })).toBeVisible();
  await page.getByRole('button', { name: 'Refresh' }).first().click();
  await expect(row).toHaveCount(0);
});

test('Share: the share sheet gets the event\'s link and the flyer on screen, as a picture', async ({ page }) => {
  await routeBlob(page);
  await addFlyers(page);
  await canShare(page);
  const viewer = await openFlyers(page);
  await expect(viewer.getByText('Flyer 1 of 2')).toBeVisible();
  const share = viewer.getByRole('button', { name: 'Share' });
  const shared = () => page.evaluate(() => window.__shared);
  const link = new URL('/#signup/jun15', page.url()).href;
  await expect.poll(async () => { await share.click(); return (await shared()).at(-1).files.length; }, 'the file is fetched as the flyer shows').toBe(1);
  expect((await shared()).at(-1)).toEqual({ title: 'June Circuit', url: link, files: [['jun15-flyer.jpg', 'image/jpeg', file('june-1').length]] });
  // The second flyer, by the arrow key; the first follows the last.
  await page.keyboard.press('ArrowRight');
  await expect(viewer.getByText('Flyer 2 of 2')).toBeVisible();
  await expect(viewer.getByRole('link', { name: 'Download' })).toHaveAttribute('href', /\/june-2\.jpg\?download=1$/);
  await expect.poll(async () => { await share.click(); return (await shared()).at(-1).files[0]?.[2]; }).toBe(file('june-2').length);
  await viewer.getByRole('button', { name: 'Next' }).click();
  await expect(viewer.getByText('Flyer 1 of 2')).toBeVisible();
  await expect(page.getByText('Link copied')).toHaveCount(0);
});

test('Share: only a link where files cannot be shared; a share sheet closed is an answer, and nothing is copied', async ({ page }) => {
  await routeBlob(page);
  await addFlyers(page, 'jun15', JUNE.slice(0, 1));
  await canShare(page, { files: false, closed: true });
  const asked = [];
  page.on('request', (r) => { if (r.resourceType() === 'fetch' && r.url().includes('/_vercel/image')) asked.push(r.url()); });
  const viewer = await openFlyers(page);
  await viewer.getByRole('button', { name: 'Share' }).click();
  await expect.poll(() => page.evaluate(() => window.__shared.length)).toBe(1);
  expect(await page.evaluate(() => window.__shared[0])).toEqual({ title: 'June Circuit', url: new URL('/#signup/jun15', page.url()).href, files: [] });
  await page.waitForTimeout(300);
  await expect(page.getByText('Link copied')).toHaveCount(0);
  expect(asked, 'no file is fetched for a browser that cannot share one').toEqual([]);
});
