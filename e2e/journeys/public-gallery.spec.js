// Public journey 8: the gallery groups items by event, newest first, then the items on no event; the viewer opens a
// photo and a video.
import { test, expect, sql } from '../support/fixtures.js';

test('the gallery groups by event newest first, and the viewer opens a photo and a video', { tag: '@phone' }, async ({ page, request }) => {
  // The seed's reel video, put in the gallery too (last), so the gallery has a video to open.
  sql.run(`update public.media set gallery_position = (select coalesce(max(gallery_position), 0) + 1 from public.media)
            where kind = 'video' and gallery_position is null;`);
  const { gallery } = await (await request.get('/api/media')).json();
  const events = [...new Map(gallery.filter((m) => m.event).map((m) => [m.event.slug, m.event])).values()]
    .sort((a, b) => b.date.localeCompare(a.date));
  expect(events.length).toBeGreaterThan(1);

  await page.goto('/gallery');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 2 }).first()).toHaveText(events[0].name);
  await expect(main.getByRole('heading', { level: 2 })).toHaveText([...events.map((e) => e.name), 'More from Sunset Circuit']);

  // A photo: the full file in the viewer, with its caption and date.
  const photo = gallery.find((m) => m.kind === 'photo');
  await main.getByRole('button', { name: new RegExp(`^${photo.alt}`) }).click();
  const viewer = page.getByRole('dialog', { name: 'Media viewer' });
  await expect(viewer.getByRole('heading', { name: photo.caption })).toBeVisible();
  await expect(viewer.getByRole('img', { name: photo.alt })).toHaveAttribute('src', photo.url);
  await viewer.getByRole('button', { name: 'Close viewer' }).click();
  await expect(viewer).toBeHidden();

  // The video: it plays in the viewer, loading only its details until then.
  const video = gallery.find((m) => m.kind === 'video');
  await main.getByRole('button', { name: new RegExp(video.caption) }).click();
  await expect(viewer.getByRole('heading', { name: video.caption })).toBeVisible();
  const player = viewer.getByLabel(video.caption);
  await expect(player).toHaveAttribute('src', video.url);
  await expect(player).toHaveAttribute('preload', 'metadata');
});
