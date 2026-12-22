// Clearing the pages from Vercel's CDN after a publish (lib/site/purge.js), with a stand-in for the request context
// Vercel's runtime puts on globalThis. @vercel/functions itself is real.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearSiteCache, clearTag, clearPhotos, purgeAvailable } from '../lib/site/purge.js';
import { PUBLIC_DATA_TAGS } from '../lib/http.js';
import { defaultDeps } from '../lib/admin/router.js';
import { CACHE_TAG } from '../lib/site/page.js';

const CONTEXT = Symbol.for('@vercel/request-context');
afterEach(() => { delete globalThis[CONTEXT]; });
const withPurge = (purge) => { globalThis[CONTEXT] = { get: () => ({ purge }) }; };

test('outside a Vercel function there is no purge API, and clearing says so instead of pretending', async () => {
  assert.equal(purgeAvailable(), false);
  await assert.rejects(clearSiteCache(), { code: 'purge_unavailable' });
  globalThis[CONTEXT] = { get: () => ({}) };
  assert.equal(purgeAvailable(), false);
  await assert.rejects(clearSiteCache(), { code: 'purge_unavailable' });
});

test('in a Vercel function it deletes the site tag (not invalidate), through @vercel/functions', async () => {
  const calls = [];
  withPurge({
    dangerouslyDeleteByTag: async (tag, options) => { calls.push(['delete', tag, options]); },
    invalidateByTag: async (tag) => { calls.push(['invalidate', tag]); },
  });
  assert.equal(purgeAvailable(), true);
  await clearSiteCache();
  assert.deepEqual(calls, [['delete', CACHE_TAG, undefined]]);
  assert.equal(CACHE_TAG, 'site');
});

test('a refused purge throws a code only: rate limited for a 429, failed otherwise', async () => {
  withPurge({ dangerouslyDeleteByTag: async () => { throw new Error('Purge request failed with status 429 for tag site'); } });
  await assert.rejects(clearSiteCache(), (err) => err.code === 'purge_rate_limited' && err.message === 'purge_rate_limited');
  withPurge({ dangerouslyDeleteByTag: async () => { throw new Error('boom'); } });
  await assert.rejects(clearSiteCache(), { code: 'purge_failed' });
  withPurge({ dangerouslyDeleteByTag: async () => {} });
  await assert.rejects(clearSiteCache({ load: async () => { throw new Error('missing'); } }), { code: 'purge_failed' });
});

test('step 19: the same delete for /api/results and /api/media, by their own tags; the portal has it as purgeTag', async () => {
  const calls = [];
  withPurge({ dangerouslyDeleteByTag: async (tag) => { calls.push(tag); } });
  await clearTag(PUBLIC_DATA_TAGS.results);
  await clearTag(PUBLIC_DATA_TAGS.media);
  assert.deepEqual(calls, ['results', 'media']);
  delete globalThis[CONTEXT];
  await assert.rejects(clearTag('results'), { code: 'purge_unavailable' });
  withPurge({ dangerouslyDeleteByTag: async () => { throw new Error('429 Too Many Requests'); } });
  await assert.rejects(clearTag('media'), { code: 'purge_rate_limited' });
  const deps = defaultDeps({});
  assert.equal(deps.purgeTag, clearTag);
  assert.equal(deps.purgeSite, clearSiteCache);
});

test('step 38: a deleted photo\'s optimized copies are deleted by the photo\'s own address; the portal has it as purgePhotos', async () => {
  const urls = ['https://abc123.public.blob.vercel-storage.com/media/site/x.jpg', 'https://abc123.public.blob.vercel-storage.com/media/site/x-thumb.jpg'];
  await assert.rejects(clearPhotos(urls), { code: 'purge_unavailable' });
  const calls = [];
  withPurge({ dangerouslyDeleteBySrcImage: async (src, options) => { calls.push([src, options]); } });
  await clearPhotos(urls);
  assert.deepEqual(calls, [[urls, undefined]]);
  withPurge({ dangerouslyDeleteBySrcImage: async () => { throw new Error('boom ' + urls[0]); } });
  await assert.rejects(clearPhotos(urls), (err) => err.code === 'purge_failed' && err.message === 'purge_failed');
  assert.equal(defaultDeps({}).purgePhotos, clearPhotos);
});
