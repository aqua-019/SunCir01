// Flyers for the tests (step 40): two made-up flyers for the June Circuit (e2e/support/flyers/), as photos in the photo
// store (the Blob fake) with their rows, the way an upload leaves them.
import { readFileSync } from 'node:fs';
import { expect, sql } from './fixtures.js';
import { FAKE_BLOB_ORIGIN } from '../../scripts/fakes.mjs';

export const file = (name) => readFileSync(new URL(`./flyers/${name}.jpg`, import.meta.url));

export const JUNE = [
  { id: '00000000-0000-4000-8000-0000000f1001', name: 'june-1', width: 800, height: 1000,
    alt: 'June Circuit, Saturday, June 15, 4 pm at Oceanfront Park, Jacksonville Beach. $20 adults, $10 kids.' },
  { id: '00000000-0000-4000-8000-0000000f1002', name: 'june-2', width: 800, height: 1132,
    alt: 'What to bring: shoes, water, friends. Check-in opens at 3:30 pm, the first heat runs at 4 pm. June 15, Oceanfront Park.' },
];

/** Puts `flyers` on an event, in order, on the site unless a flyer says visible: false. */
export async function addFlyers(page, slug = 'jun15', flyers = JUNE) {
  dropFlyers();
  for (const [i, f] of flyers.entries()) {
    const path = (thumb) => `media/${slug}/${f.name}${thumb ? '-thumb' : ''}.jpg`;
    const files = [file(f.name), file(`${f.name}-thumb`)];
    for (const [k, bytes] of files.entries()) {
      const r = await page.request.post(`/__fakes/blob/put?pathname=${encodeURIComponent(path(k))}`, { data: bytes, headers: { 'content-type': 'image/jpeg' } });
      expect(r.ok(), f.name).toBe(true);
    }
    sql.run(`insert into public.media (id, kind, storage, status, event_id, event_position, flyer_position, visible, first_shown_at, alt, width, height,
        file_url, file_pathname, file_type, file_bytes, thumb_url, thumb_pathname, thumb_bytes, created_at, uploaded_by)
      select ${sql.literal(f.id)}, 'photo', 'blob', 'ready', e.id, ${i + 1}, ${i + 1}, ${f.visible !== false}, '2030-01-09T17:00:00Z',
        ${f.alt ? sql.literal(f.alt) : 'null'}, ${f.width}, ${f.height},
        ${sql.literal(`${FAKE_BLOB_ORIGIN}/${path(0)}`)}, ${sql.literal(path(0))}, 'image/jpeg', ${files[0].length},
        ${sql.literal(`${FAKE_BLOB_ORIGIN}/${path(1)}`)}, ${sql.literal(path(1))}, ${files[1].length},
        '2030-01-09T17:00:00Z', (select id from public.staff where role = 'owner' limit 1)
      from public.events e where e.slug = ${sql.literal(slug)}`);
  }
}
export function dropFlyers() {
  sql.run(`delete from public.media where id in (${JUNE.map((f) => sql.literal(f.id)).join(', ')})`);
}
