// GET /api/media
// 200 { home, gallery, events, flyers, reel, drone }   cached by Vercel's CDN (step 19): see below
//     home:    up to four photos, in the home strip's order
//     gallery: the gallery's items in order; each also names its event ({ slug, name, date }) or null
//     events:  { <event slug>: [items in the event's order] }, for listed events
//     flyers:  { <event slug>: [up to three flyers, in order] }, for listed events (step 40). Each also has
//              download_url, the address that makes the browser save the file (Vercel Blob's ?download=1). A flyer is
//              in neither the gallery nor its event's items. {} until 0018 is applied.
//     reel, drone: the recap video and the drone video, or null
//     Each item: { id, kind, url, thumb_url, width, height, alt, caption, note, date_label, credit, focus } (and
//     duration for a video). thumb_url is a photo's thumbnail or a video's poster frame.
// 500 { error: { code: 'unavailable', message, field: null } } when the database cannot be read (never stored).
// Caching (lib/http.js, publicData): Cache-Control: public, max-age=0, must-revalidate for browsers;
// Vercel-CDN-Cache-Control: public, max-age=60, stale-while-revalidate=300, stale-if-error=86400; Vercel-Cache-Tag: media.
// The portal deletes the tag at once after a change visitors would see here. Any query string: no-store.
// Only items that are ready and visible: nothing hidden, nothing still uploading, nothing about who uploaded or changed
// an item, no pathnames. public.public_media() answers only these columns, and lib/media.js keeps only these keys.
// The files themselves are served by Vercel Blob's CDN (or, for the seeded ones, by the site), never through here.

import { publicMediaOf } from '../lib/media.js';
import { publicData, errorResponse, codeOf, PUBLIC_DATA_TAGS } from '../lib/http.js';

const TIMEOUT_MS = 5000;

// The database call, swappable for the tests.
export async function readPublicMedia() {
  const { db } = await import('../lib/db.js');
  const { data, error } = await db().rpc('public_media').abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data;
}

export async function handleMedia(request, read = readPublicMedia) {
  if (request.method !== 'GET') {
    return errorResponse(405, 'method_not_allowed', 'Use GET.', null, { allow: 'GET' });
  }
  try {
    return publicData(request, PUBLIC_DATA_TAGS.media, publicMediaOf(await read()));
  } catch (err) {
    console.error('media: could not read media:', codeOf(err));
    return errorResponse(500, 'unavailable', 'Photos cannot be loaded right now.');
  }
}

export default {
  fetch: (request) => handleMedia(request),
};
