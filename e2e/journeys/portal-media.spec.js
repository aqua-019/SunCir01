// Portal journey 7: photos with the photo store on (the Blob fake): upload a JPEG from a phone, write its alt text,
// show it on the site, put it on the home strip, check the stored files carry no EXIF, and delete it. With the store
// off the portal says uploading is off.
import { readFileSync } from 'node:fs';
import { test, expect, unique, signIn, sql, routeBlob, homeReady } from '../support/fixtures.js';
import { cancelThenDo } from '../support/portal.js';

const ORIGINAL = readFileSync(new URL('../../public/media/c31.jpg', import.meta.url));
const PLANTED = 'E2E-CAMERA-GPS-TRACE';

/** c31.jpg with an EXIF block after its start: a camera make (the planted text) and an orientation. */
function jpegWithExif() {
  const text = Buffer.from(PLANTED + '\0', 'latin1');
  const tiff = Buffer.alloc(38);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(2, 8); // two entries
  tiff.writeUInt16BE(0x010f, 10); tiff.writeUInt16BE(2, 12); tiff.writeUInt32BE(text.length, 14); tiff.writeUInt32BE(38, 18); // Make
  tiff.writeUInt16BE(0x0112, 22); tiff.writeUInt16BE(3, 24); tiff.writeUInt32BE(1, 26); tiff.writeUInt16BE(1, 30); // Orientation 1
  tiff.writeUInt32BE(0, 34); // no next IFD
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff, text]);
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0xffe1, 0);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([ORIGINAL.subarray(0, 2), head, body, ORIGINAL.subarray(2)]);
}

/** The markers of a JPEG's segments before its image data. */
function segments(buf) {
  expect(buf[0] === 0xff && buf[1] === 0xd8, 'starts as a JPEG').toBe(true);
  const out = [];
  for (let i = 2; i + 4 <= buf.length && buf[i] === 0xff && buf[i + 1] !== 0xda;) {
    out.push(buf[i + 1]);
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return out;
}

let homeBefore = [];
test.beforeEach(() => {
  homeBefore = sql.rows('select id, home_position from public.media where home_position is not null order by home_position');
});
test.afterEach(() => {
  // Put the home strip back as it was, whatever the test got to.
  sql.run(`delete from public.media where alt like 'E2E upload %'`);
  if (!homeBefore.length) return;
  const cases = homeBefore.map(([id, pos]) => `when ${sql.literal(id)}::uuid then ${Number(pos)}`).join(' ');
  sql.run(`update public.media set home_position = case id ${cases} else null end
            where home_position is not null or id in (${homeBefore.map(([id]) => `${sql.literal(id)}::uuid`).join(', ')})`);
});

test('a phone uploads a photo, it goes on the site and the home strip without EXIF, and is deleted @phone', async ({ page, fakes }) => {
  const u = unique();
  const name = `beach-${u}.jpg`;
  const alt = `E2E upload ${u}: three runners at the start line`;
  const caption = `Start line ${u}`;
  const exif = jpegWithExif();
  expect(segments(exif)).toContain(0xe1);

  await routeBlob(page);
  await signIn(page, 'owner');
  await page.goto('/admin/#media');
  await expect(page.getByRole('heading', { name: 'Photos and video', exact: true })).toBeVisible();
  await page.getByLabel('Choose photos or videos').setInputFiles({ name, mimeType: 'image/jpeg', buffer: exif });
  await expect(page.getByText(new RegExp(`^${name.replace(/\./g, '\\.')} is uploaded\\. .*It stays hidden until you show it on the site\\.`))).toBeVisible({ timeout: 30_000 });

  // The stored photo and its thumbnail: JPEGs with no EXIF (APP1) or other application segment past APP0, and
  // nothing of the planted text.
  const [id, filePath, thumbPath] = sql.rows(`select id, file_pathname, thumb_pathname from public.media
                                              where storage = 'blob' and status = 'ready' order by created_at desc limit 1`)[0];
  for (const path of [filePath, thumbPath]) {
    const stored = await fakes.blobFile(path);
    expect(stored, path).not.toBeNull();
    expect(segments(stored).filter((m) => m >= 0xe1 && m <= 0xef), path).toEqual([]);
    expect(stored.includes(Buffer.from('Exif')), path).toBe(false);
    expect(stored.includes(Buffer.from(PLANTED)), path).toBe(false);
  }

  // Newest first: the upload is the first card, hidden, untitled.
  const card = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Alt text' }) }).first();
  await expect(card.getByText('Hidden', { exact: true })).toBeVisible();
  // Its picture shows at once: the thumbnail's optimized copy, made from the file just stored (step 38).
  const picture = card.locator('img.md-thumb');
  await picture.scrollIntoViewIfNeeded();
  await expect.poll(() => picture.evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  expect(await picture.evaluate((i) => new URL(i.currentSrc).searchParams.get('url'))).toMatch(/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/media\/site\/.*-thumb\.jpg$/);
  // Alt text is needed before it can show.
  await card.getByRole('textbox', { name: 'Caption' }).fill(caption);
  await card.getByRole('textbox', { name: 'Alt text' }).fill(alt);
  await card.getByRole('switch', { name: 'Show on the site' }).click();
  await expect(card.getByText('On the site', { exact: true })).toBeVisible();
  await expect(card.getByRole('switch', { name: 'Show on the site' })).toBeChecked();
  expect(sql.rows(`select visible, alt, caption from public.media where id = ${sql.literal(id)}`)).toEqual([['t', alt, caption]]);

  // The home strip holds four: take the last off, then put the upload on.
  const strip = page.getByRole('heading', { name: 'Home strip', exact: true }).locator('xpath=..');
  if ((await strip.getByRole('button', { name: /^Take off: / }).count()) >= 4) {
    await strip.getByRole('button', { name: /^Take off: / }).last().click();
    await expect(strip.getByRole('button', { name: /^Take off: / })).toHaveCount(3);
  }
  const mine = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Alt text' }) }).filter({ hasText: 'On the site' }).first();
  await mine.getByRole('button', { name: 'Put on the home strip' }).click();
  await expect(strip.getByRole('button', { name: `Take off: ${caption}`, exact: true })).toBeVisible();

  // The public page's strip shows it, by its alt text, from the photo store's thumbnail.
  await page.goto('/');
  await homeReady(page);
  const tile = page.getByRole('img', { name: alt });
  await tile.scrollIntoViewIfNeeded();
  await expect(tile).toBeVisible();
  expect(await tile.getAttribute('src')).toMatch(/^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/media\/site\/.*-thumb\.jpg$/);

  // Delete: the row and both files go.
  await page.goto('/admin/#media');
  const again = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Alt text' }) }).first();
  await expect(again.getByRole('textbox', { name: 'Alt text' })).toHaveValue(alt);
  const del = again.getByRole('button', { name: 'Delete' });
  await cancelThenDo(page, del, { title: 'Delete this photo?', line: 'Its files are deleted from the photo store for good.', yes: 'Delete' });
  await expect(page.getByText('Deleted.', { exact: true }).first()).toBeVisible();
  expect(sql.value(`select count(*) from public.media where id = ${sql.literal(id)}`)).toBe('0');
  expect(await fakes.blobFile(filePath)).toBeNull();
  expect(await fakes.blobFile(thumbPath)).toBeNull();
});

test('with the photo store off, the portal says uploading is off', async ({ page, settings }) => {
  await settings({ blob: false });
  await signIn(page, 'staff');
  for (const where of ['/admin/#media', '/admin/#event/oct14/photos']) {
    await page.goto(where);
    await expect(page.getByText(/^Uploading is off on this deployment: no photo store \(Vercel Blob\) is connected\./).first()).toBeVisible();
    await expect(page.getByLabel('Choose photos or videos')).toBeDisabled();
  }
});

// Step 34: the storage meter's three states, as the store's size (MEDIA_STORAGE_MB, a fakes setting) changes under one
// upload of 850 MB still under way: the bar in the tide colour with its words; gold "Nearly full" from 80%; the error
// colour with its sign and "Full: uploads stop" from 95%.
test('the storage meter: room, nearly full and full, each with its words', async ({ page, settings }) => {
  const MB = 1000 * 1000; // the meter counts in decimal megabytes (lib/blob.js)
  const path = `media/e2e-storage-${unique()}.jpg`;
  sql.run(`insert into public.media (kind, status, storage, file_pathname, file_type, file_bytes, thumb_pathname, thumb_bytes, width, height, alt)
           values ('photo', 'uploading', 'blob', ${sql.literal(path)}, 'image/jpeg', ${850 * MB}, ${sql.literal(path)}, 1, 1600, 1200, 'E2E upload storage')`);
  await signIn(page, 'owner');
  const meter = page.getByRole('region', { name: 'Photo store' });
  // Every Blob row counts (an earlier test's may still be there): the sizes are chosen from what the store holds now.
  const used = Number(sql.value('select public.admin_media_used_bytes()')) / MB;
  const state = (mb, chip) => [mb, `${Math.round(used).toLocaleString('en-US')} MB of ${mb.toLocaleString('en-US')} MB`,
    String(Math.round((used / mb) * 1000) / 1000), chip];
  const states = [
    state(Math.ceil(used * 10), null),
    state(Math.ceil(used / 0.85), 'Nearly full'),
    state(Math.floor(used / 0.97), 'Full: uploads stop'),
  ];
  for (const [mb, words, share, chip] of states) {
    await settings({ media_storage_mb: mb });
    if (page.url().endsWith('#media')) await page.reload();
    else await page.goto('/admin/#media');
    await expect(meter.getByRole('meter', { name: 'Photo store' })).toHaveAttribute('value', share);
    await expect(meter.getByRole('meter', { name: 'Photo store' })).toHaveAccessibleDescription(words);
    await expect(meter).toContainText(words);
    if (chip) await expect(meter.locator('.md-meter-w')).toContainText(chip);
    else await expect(meter.locator('.md-meter-w')).toHaveCount(0);
  }
  await expect(meter.getByText('New uploads are refused until there is room. Delete photos or videos nobody needs first.')).toBeVisible();
  await expect(meter.getByText('Nearly full', { exact: true })).toHaveCount(0);
  // Not by colour alone: the full state has its sign beside its words.
  await expect(meter.locator('.md-sign')).toBeVisible();
});
