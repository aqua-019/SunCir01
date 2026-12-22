// Clearing the public pages, and since step 19 the answers of /api/results and /api/media, from Vercel's CDN. Server
// only.
//
// Tags: `site` (the three pages, lib/site/page.js) after a publish; `results` and `media` (lib/http.js, publicData)
// after a change the team makes that visitors would see in those answers (lib/admin/handlers/results.js, media.js).
//
// The pages are cached with the tag `site` (lib/site/page.js). Publishing deletes that tag with
// dangerouslyDeleteByTag from @vercel/functions, not invalidateByTag: invalidating marks the pages stale, and the next
// visitor would still be served the old page while a fresh one is drawn in the background. Deleting makes the next
// request draw the page again before it answers, so the first visit after a publish already shows the new version.
// Vercel warns that deleting can send many requests to the origin at once; here one tag covers three addresses, drawn
// in well under a second, so that is acceptable.
//
// @vercel/functions does nothing, and says nothing, when it runs outside a Vercel function (locally, in CI): it finds
// no purge API in the request context. That is checked first, so a purge that cannot happen is reported as not
// cleared instead of cleared.

import { CACHE_TAG } from './page.js';

const CONTEXT = Symbol.for('@vercel/request-context');

export function purgeAvailable() {
  try {
    return Boolean(globalThis[CONTEXT]?.get?.()?.purge);
  } catch {
    return false;
  }
}

const failure = (code) => Object.assign(new Error(code), { code });

// Throws when the tag could not be deleted, with a code only: purge_unavailable (no purge API here),
// purge_rate_limited (Vercel answered 429: its error message names the status) or purge_failed. For `site` the caller
// answers cache: 'not_cleared', and the pages catch up within the hour; for `results` and `media` the change stands, a
// code is logged, and the answer catches up within a minute.
export function clearTag(tag, options) {
  return purge('dangerouslyDeleteByTag', tag, options);
}

// Step 38: the optimized copies of photos deleted from the photo store, by the addresses the optimizer was given
// (public/shared/photos.js). Without this they would answer for as long as the CDN keeps them, a month or more.
export function clearPhotos(urls, options) {
  return purge('dangerouslyDeleteBySrcImage', urls, options);
}

async function purge(call, what, { load = () => import('@vercel/functions') } = {}) {
  if (!purgeAvailable()) throw failure('purge_unavailable');
  try {
    await (await load())[call](what);
  } catch (err) {
    throw failure(/\b429\b/.test(String(err?.message)) ? 'purge_rate_limited' : 'purge_failed');
  }
}

export function clearSiteCache(options) {
  return clearTag(CACHE_TAG, options);
}
