// GET /api/media
// 200 { home, gallery, events, reel, drone }   Cache-Control: no-store
//     home:    up to four photos, in the home strip's order
//     gallery: the gallery's items in order; each also names its event ({ slug, name, date }) or null
//     events:  { <event slug>: [items in the event's order] }, for listed events
//     reel, drone: the recap video and the drone video, or null
//     Each item: { id, kind, url, thumb_url, width, height, alt, caption, note, date_label, credit, focus } (and
//     duration for a video). thumb_url is a photo's thumbnail or a video's poster frame.
// 500 { error: { code: 'unavailable', message, field: null } } when the database cannot be read.
// Only items that are ready and visible: nothing hidden, nothing still uploading, nothing about who uploaded or changed
// an item, no pathnames. public.public_media() answers only these columns, and lib/media.js keeps only these keys.
// The files themselves are served by Vercel Blob's CDN (or, for the seeded ones, by the site), never through here.

import { publicMediaOf } from '../lib/media.js';
import { json, errorResponse, codeOf } from '../lib/http.js';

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
    return json(200, publicMediaOf(await read()));
  } catch (err) {
    console.error('media: could not read media:', codeOf(err));
    return errorResponse(500, 'unavailable', 'Photos cannot be loaded right now.');
  }
}

export default {
  fetch: (request) => handleMedia(request),
};
