// The public pages, drawn on the server from the published site document: GET /api/page?p=home|gallery|pay.
// vercel.json rewrites / to ?p=home, /gallery and /gallery/ to ?p=gallery, and /pay and /pay/ to ?p=pay.
//
// The published version comes from public.public_site() (migration 0010), within 3 seconds. It is upgraded
// (lib/site/upgrade.js) and validated (lib/site/schema.js) before it is drawn. With no published version yet the
// default document (lib/site/default.js) is drawn, as normal. If the database cannot be read in time, or the
// published version does not validate, the default is drawn too and a code is logged.
//
// Caching, on Vercel's CDN (see CLAUDE.md, "The site document"):
// - an address with no query: Vercel-CDN-Cache-Control public, max-age=3600 with stale-if-error, tagged `site`,
//   and Cache-Control public, max-age=0, must-revalidate for the browser. Publishing deletes the tag.
// - drawn from the default because of an error: the same, with max-age=60, so the page catches up within a minute.
// - an address with a query (PayPal's return to /pay, anything else): Cache-Control no-store, not cached anywhere.
//
// Logs carry codes and counts only. Every dependency is injectable for the tests.

import { render } from './render.js';
import { loadTemplates } from './templates.js';
import { validate } from './schema.js';
import { upgrade } from './upgrade.js';
import { defaultDocument } from './default.js';
import { PAGES } from './spec.js';
import { codeOf } from '../http.js';

export const TIMEOUT_MS = 3000;
export const CACHE_TAG = 'site';
export const CDN_CACHE = {
  published: 'public, max-age=3600, stale-if-error=86400',
  fallback: 'public, max-age=60',
};
export const BROWSER_CACHE = 'public, max-age=0, must-revalidate';

// The database call, swappable for the tests: the published version as { number, doc, share_image_url }, or null.
export async function readPublicSite() {
  const { db } = await import('../db.js');
  const { data, error } = await db().rpc('public_site').abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data ?? null;
}

function withTimeout(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => { const e = new Error('timed out'); e.code = 'timeout'; reject(e); }, ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// Which document to draw: { doc, shareImage, source }. source is 'published', 'default' (nothing published yet) or
// 'fallback' (the default, because the published version could not be read or did not validate).
export async function documentToDraw({ read = readPublicSite, log = defaultLog, timeoutMs = TIMEOUT_MS } = {}) {
  let row;
  try {
    row = await withTimeout(Promise.resolve().then(read), timeoutMs);
  } catch (err) {
    log('site_unreadable', codeOf(err));
    return { doc: defaultDocument(), shareImage: null, source: 'fallback' };
  }
  if (!row || row.doc == null) {
    log('site_none_published');
    return { doc: defaultDocument(), shareImage: null, source: 'default' };
  }
  let doc;
  try {
    doc = upgrade(row.doc);
  } catch (err) {
    log('site_upgrade_failed', codeOf(err));
    return { doc: defaultDocument(), shareImage: null, source: 'fallback' };
  }
  const check = validate(doc);
  if (!check.ok) {
    log('site_invalid', check.errors.length);
    return { doc: defaultDocument(), shareImage: null, source: 'fallback' };
  }
  const share = typeof row.share_image_url === 'string' ? row.share_image_url : null;
  return { doc, shareImage: share, source: 'published' };
}

function defaultLog(code, detail) {
  if (detail === undefined) console.error('page:', code);
  else console.error('page:', code, detail);
}

function plain(status, text, headers = {}) {
  return new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers } });
}

// The page asked for: ?p= as the rewrite sets it. Should a request arrive with the address the visitor typed
// instead of the rewritten one, its path says the page just the same.
const BY_PATH = { '/': 'home', '/gallery': 'gallery', '/gallery/': 'gallery', '/pay': 'pay', '/pay/': 'pay' };
export function pageOf(url) {
  const ps = url.searchParams.getAll('p');
  if (ps.length) return ps.length === 1 && PAGES.includes(ps[0]) ? ps[0] : null;
  return Object.prototype.hasOwnProperty.call(BY_PATH, url.pathname) ? BY_PATH[url.pathname] : null;
}

// Only p is the page's own parameter: anything else in the address means a query, and no caching.
function hasQuery(url) {
  for (const k of url.searchParams.keys()) if (k !== 'p') return true;
  return url.searchParams.getAll('p').length > 1;
}

export async function handlePage(request, deps = {}) {
  const log = deps.log || defaultLog;
  const method = request.method;
  if (method !== 'GET' && method !== 'HEAD') return plain(405, 'Method not allowed.', { allow: 'GET, HEAD' });

  const url = new URL(request.url);
  const page = pageOf(url);
  if (!page) return plain(404, 'Not found.');

  const templates = deps.templates || loadTemplates();
  const chosen = await documentToDraw({ read: deps.read, log, timeoutMs: deps.timeoutMs });
  let html;
  let source = chosen.source;
  try {
    html = render(chosen.doc, page, { templates, shareImage: chosen.shareImage });
  } catch (err) {
    // A document that validates always draws; this is a template fault. Draw the default instead.
    log('site_render_failed', codeOf(err));
    try {
      html = render(defaultDocument(), page, { templates });
      source = 'fallback';
    } catch (err2) {
      log('site_default_render_failed', codeOf(err2));
      return plain(500, 'This page cannot be shown right now.');
    }
  }

  const headers = { 'content-type': 'text/html; charset=utf-8' };
  if (hasQuery(url)) {
    headers['cache-control'] = 'no-store';
  } else {
    headers['cache-control'] = BROWSER_CACHE;
    headers['vercel-cdn-cache-control'] = source === 'fallback' ? CDN_CACHE.fallback : CDN_CACHE.published;
    headers['vercel-cache-tag'] = CACHE_TAG;
  }
  return new Response(method === 'HEAD' ? null : html, { status: 200, headers });
}
