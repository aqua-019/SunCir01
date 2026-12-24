// The public pages, drawn on the server from the published site document: GET /api/page?p=home|gallery|pay.
// vercel.json rewrites / to ?p=home, /gallery and /gallery/ to ?p=gallery, and /pay and /pay/ to ?p=pay. From step 20
// also the portal's page, ?p=admin (below).
//
// The published version comes from public.public_site() (migration 0010), within 3 seconds. It is upgraded
// (lib/site/upgrade.js) and validated (lib/site/schema.js) before it is drawn. With no published version yet the
// default document (lib/site/default.js) is drawn, as normal. If the database cannot be read in time, or the
// published version does not validate, the default is drawn too and a code is logged.
//
// Caching, on Vercel's CDN (see docs/site-document.md, "The site document"):
// - an address with no query: Vercel-CDN-Cache-Control public, max-age=3600 with stale-while-revalidate (step 17) and
//   stale-if-error, tagged `site`, and Cache-Control public, max-age=0, must-revalidate for the browser. Publishing
//   deletes the tag.
// - drawn from the default because of an error: the same, with max-age=60, so the page catches up within a minute.
// - an address with a query (PayPal's return to /pay, anything else): Cache-Control no-store, not cached anywhere.
//
// Preview mode (Editor Mode, step 12): an address with ?preview=<token> (lib/site/preview.js) draws the one version the
// token opens, as it is now, never cached, with noindex and no-referrer; a shared link carries a thin banner and the
// Editor's frame carries the click-to-edit marks. An expired, altered or unknown token gets a plain page saying the
// preview has ended, with a 404. The token and the address of a preview request are never logged.
//
// Media (step 13): when the version drawn names media (its library sections' photos, videos and logos, and the share
// picture), one more query, within 3 seconds, reads those rows, ready and shown only (readMedia). If it fails the page
// is drawn without those items, site_media_unreadable <code> is logged, and the page is cached as the fallback is
// (max-age=60), so it is drawn again with them within a minute. The same happens in preview mode, never cached.
//
// Step 17: with Skew Protection on (VERCEL_SKEW_PROTECTION_ENABLED=1 and VERCEL_DEPLOYMENT_ID, both set by Vercel) the
// page's own scripts and stylesheets carry ?dpl=<deployment id>&sc-dpl=<the same>, and with SPEED_INSIGHTS_SRC set the page loads Speed
// Insights' script (render.js, tagAssets and withSpeedInsights). Without them the page is as before, byte for byte.
//
// Step 20: the portal's page too, GET /api/page?p=admin (vercel.json rewrites /admin and /admin/ to it). It is
// site/templates/admin.html as it is, with no site document and no database read: with Skew Protection on, its
// scripts and stylesheets are tagged the same way and <meta name="sc-dpl"> carries the id, so admin.js can tag the
// files it loads later (Editor Mode's, and the screens'). Cached on the CDN as a published page is, under its own tag
// `admin`, which nothing deletes: a deploy starts a new cache. It carries a strong ETag from its bytes and answers 304
// when If-None-Match names it, as the static file did, so a returning visit does not fetch it again. Never Speed
// Insights. vercel.json's /admin header rules (the CSP, X-Frame-Options, Referrer-Policy, X-Robots-Tag) apply by the
// address asked for, as before.
//
// Logs carry codes and counts only. Every dependency is injectable for the tests.

import { createHash } from 'node:crypto';
import { render, mediaIdsOf, DEPLOYMENT_ID, speedInsightsSrc, tagAssets } from './render.js';
import { publicItemOf } from '../media.js';
import { loadTemplates } from './templates.js';
import { validate } from './schema.js';
import { upgrade } from './upgrade.js';
import { defaultDocument } from './default.js';
import { PAGES } from './spec.js';
import { previewKey, verifyToken } from './preview.js';
import { codeOf, respond, plain } from '../http.js';
import { bitcoinConfig } from '../bitcoin/index.js';

export const TIMEOUT_MS = 3000;
export const CACHE_TAG = 'site';
export const ADMIN_CACHE_TAG = 'admin';
export const CDN_CACHE = {
  published: 'public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400',
  fallback: 'public, max-age=60',
};
export const BROWSER_CACHE = 'public, max-age=0, must-revalidate';

// What the environment adds to every page drawn (step 17): { deployment, speedInsights }, each null when off. The
// deployment's id only while Skew Protection is on, since a ?dpl= Vercel does not act on would pin nothing.
export function pageOptions(env = {}) {
  const id = env.VERCEL_DEPLOYMENT_ID;
  const skew = env.VERCEL_SKEW_PROTECTION_ENABLED === '1' && typeof id === 'string' && DEPLOYMENT_ID.test(id);
  return { deployment: skew ? id : null, speedInsights: speedInsightsSrc(env.SPEED_INSIGHTS_SRC) };
}

// The database call, swappable for the tests: the published version as { number, doc, share_image_url }, or null.
export async function readPublicSite() {
  const { db } = await import('../db.js');
  const { data, error } = await db().rpc('public_site').abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data ?? null;
}

// One version for a preview: { id, number, status, updated_at, doc, share_image_url }, or null when there is none.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export async function readSiteVersion(id) {
  const { db } = await import('../db.js');
  const { data, error } = await db().from('site_versions').select('id, number, status, updated_at, doc')
    .eq('id', id).abortSignal(AbortSignal.timeout(TIMEOUT_MS)).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  let share = null;
  const media = data.doc && data.doc.meta && data.doc.meta.share_image;
  if (typeof media === 'string' && UUID.test(media)) {
    // As public_site() does it: the share image's file while it is a ready, visible photo.
    const r = await db().from('media').select('file_url').eq('id', media).eq('kind', 'photo').eq('status', 'ready')
      .eq('visible', true).abortSignal(AbortSignal.timeout(TIMEOUT_MS)).maybeSingle();
    if (r.error) throw r.error;
    share = r.data ? r.data.file_url : null;
  }
  return { ...data, share_image_url: share };
}

// The media rows a document names, ready and shown only, as { <id>: item } in lib/media.js's public shape.
const MEDIA_COLUMNS = 'id, kind, file_url, thumb_url, width, height, alt, caption, note, date_label, credit, focus, duration:duration_seconds';
export async function readMedia(ids) {
  const { db } = await import('../db.js');
  const { data, error } = await db().from('media').select(MEDIA_COLUMNS).in('id', ids).eq('status', 'ready').eq('visible', true)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data || [];
}

// { media, share, ok }: the items by id, the share picture's address (from the media read, or else what the version's
// own read said) and whether the read went well. No read at all when the document names no media.
async function mediaFor(doc, shareImage, deps, log) {
  const ids = mediaIdsOf(doc).filter((id) => UUID.test(id));
  if (!ids.length) return { media: {}, share: shareImage, ok: true };
  try {
    const rows = await withTimeout(Promise.resolve().then(() => (deps.readMedia || readMedia)(ids)), deps.timeoutMs ?? TIMEOUT_MS);
    const media = {};
    for (const r of Array.isArray(rows) ? rows : []) {
      const item = publicItemOf({ ...r, url: r.url || r.file_url });
      if (item && ids.includes(item.id)) media[item.id] = item;
    }
    const sid = doc.meta && doc.meta.share_image;
    const share = sid && media[sid] && media[sid].kind === 'photo' ? media[sid].url : (sid ? null : shareImage);
    return { media, share, ok: true };
  } catch (err) {
    log('site_media_unreadable', codeOf(err));
    return { media: {}, share: shareImage, ok: false };
  }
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
    return { doc: defaultDocument(), shareImage: null, source: 'default', number: 0 };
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
  return { doc, shareImage: share, source: 'published', number: Number.isInteger(row.number) ? row.number : 0 };
}

// Codes that say how things went rather than that something failed: info, not error.
const INFO = new Set(['site_none_published', 'preview_ended']);
// (site_media_unreadable is an error: the page was drawn without some of its photos.)
function defaultLog(code, detail) {
  const out = INFO.has(code) ? console.info : console.error;
  if (detail === undefined) out('page:', code);
  else out('page:', code, detail);
}


// ---------------------------------------------------------------- preview mode
export const PREVIEW_HEADERS = Object.freeze({
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'SAMEORIGIN',
});

const NY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
});

// The banner's words, by the version's status now. {date} is when the version was last saved, in New York.
export function bannerText(row) {
  if (row.status === 'published') return `Version ${row.number}, now live.`;
  const when = row.updated_at ? NY.format(new Date(row.updated_at)) : '';
  const what = row.status === 'draft' ? 'draft' : 'earlier version';
  return `Preview of version ${row.number} (${what}), not live.` + (when ? ` Made ${when}.` : '');
}

function previewDoc(status, title, lines) {
  const body = lines.map((l) => '<p>' + l + '</p>').join('\n');
  return respond(status, '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + '<meta name="robots" content="noindex, nofollow">\n<meta name="referrer" content="no-referrer">\n'
    + '<title>' + title + '</title>\n<link rel="stylesheet" href="/fonts/v1/fonts.css">\n<link rel="stylesheet" href="/look.css">\n'
    + '<link rel="stylesheet" href="/ui.css">\n<link rel="stylesheet" href="/pay/pay.css">\n<script src="/look.js" defer></script>\n</head>\n'
    + '<body class="sc-preview-end">\n<main class="lk-raised">\n<h1>' + title + '</h1>\n' + body + '\n</main>\n</body>\n</html>\n',
  { 'content-type': 'text/html; charset=utf-8', ...PREVIEW_HEADERS });
}

export function previewEnded() {
  return previewDoc(404, 'This preview has ended', [
    'Preview links last 2 hours in Editor Mode and 24 hours when shared. Ask the team for a new one.',
    '<a class="lk-link" href="/">Go to Sunset Circuit</a>',
  ]);
}

function previewUnavailable() {
  return previewDoc(503, 'This preview cannot be shown right now', ['Try again in a minute.']);
}

async function previewPage(url, page, method, deps, log) {
  const tokens = url.searchParams.getAll('preview');
  const env = deps.env || process.env;
  const key = deps.previewKey !== undefined ? deps.previewKey : previewKey(env);
  const check = tokens.length === 1 ? verifyToken(tokens[0], { key, now: deps.now }) : { ok: false, reason: 'malformed' };
  if (!check.ok) { log('preview_ended', check.reason); return previewEnded(); }

  const read = deps.readVersion || readSiteVersion;
  let row;
  try {
    row = await withTimeout(Promise.resolve().then(() => read(check.id)), deps.timeoutMs ?? TIMEOUT_MS);
  } catch (err) {
    log('preview_unreadable', codeOf(err));
    return previewUnavailable();
  }
  if (!row || row.doc == null) { log('preview_ended', 'not_found'); return previewEnded(); }

  let doc;
  try {
    doc = upgrade(row.doc);
  } catch (err) {
    log('preview_upgrade_failed', codeOf(err));
    return previewUnavailable();
  }
  const valid = validate(doc);
  if (!valid.ok) { log('preview_invalid', valid.errors.length); return previewUnavailable(); }

  const frame = check.kind === 'frame';
  const { deployment } = pageOptions(env);
  const got = await mediaFor(doc, typeof row.share_image_url === 'string' ? row.share_image_url : null, deps, log);
  let html;
  try {
    html = render(doc, page, {
      templates: deps.templates || loadTemplates(),
      shareImage: got.share,
      media: got.media,
      version: row.number,
      preview: frame ? { frame: true } : { banner: bannerText(row) },
      deployment,
    });
  } catch (err) {
    log('preview_render_failed', codeOf(err));
    return previewUnavailable();
  }
  return respond(200, method === 'HEAD' ? null : html, { 'content-type': 'text/html; charset=utf-8', ...PREVIEW_HEADERS });
}

// The page asked for: ?p= as the rewrite sets it. Should a request arrive with the address the visitor typed
// instead of the rewritten one, its path says the page just the same.
const BY_PATH = { '/': 'home', '/gallery': 'gallery', '/gallery/': 'gallery', '/pay': 'pay', '/pay/': 'pay', '/admin': 'admin', '/admin/': 'admin' };
export const ADMIN = 'admin';
export function pageOf(url) {
  const ps = url.searchParams.getAll('p');
  if (ps.length) return ps.length === 1 && (PAGES.includes(ps[0]) || ps[0] === ADMIN) ? ps[0] : null;
  return Object.prototype.hasOwnProperty.call(BY_PATH, url.pathname) ? BY_PATH[url.pathname] : null;
}

// Only p is the page's own parameter: anything else in the address means a query, and no caching.
function hasQuery(url) {
  for (const k of url.searchParams.keys()) if (k !== 'p') return true;
  return url.searchParams.getAll('p').length > 1;
}

// Step 51: what of paying in bitcoin the pay page has. With no key nothing in it says the word; /pay?sample=bitcoin is the
// sample the team opens from Payments, whether bitcoin is on or not. The key is the deployment's, so a page kept on the
// CDN can never be from before it was set.
function bitcoinPart(url, page, env) {
  if (page !== 'pay') return null;
  if (url.searchParams.get('sample') === 'bitcoin') return 'sample';
  return bitcoinConfig(env).configured ? 'on' : null;
}

// ---------------------------------------------------------------- the portal's page (step 20)
// The template with its files tagged and the id in a meta tag, when the deployment's id is given; otherwise the
// template byte for byte.
export function adminPage(template, deployment) {
  if (typeof deployment !== 'string' || !DEPLOYMENT_ID.test(deployment)) return template;
  return tagAssets(template, deployment).replace('<title>', '<meta name="sc-dpl" content="' + deployment + '">\n<title>');
}

// The page's own strong ETag, from its bytes, so a browser that revalidates gets a 304, as from the static file it was.
export function adminTag(html) {
  return '"' + createHash('sha256').update(html).digest('base64url').slice(0, 27) + '"';
}

// Whether an If-None-Match header names the tag (a weak form of it counts, as HTTP's comparison for a GET allows).
export function namesTag(header, tag) {
  if (!header) return false;
  if (header.trim() === '*') return true;
  return header.split(',').some((t) => t.trim().replace(/^W\//, '') === tag);
}

function adminResponse(request, url, method, deps) {
  const templates = deps.templates || loadTemplates();
  const { deployment } = pageOptions(deps.env || process.env);
  const html = adminPage(templates.admin, deployment);
  const headers = { 'content-type': 'text/html; charset=utf-8' };
  if (hasQuery(url)) {
    headers['cache-control'] = 'no-store';
    return respond(200, method === 'HEAD' ? null : html, headers);
  }
  headers['cache-control'] = BROWSER_CACHE;
  headers['vercel-cdn-cache-control'] = CDN_CACHE.published;
  headers['vercel-cache-tag'] = ADMIN_CACHE_TAG;
  headers.etag = adminTag(html);
  if (namesTag(request.headers.get('if-none-match'), headers.etag)) return respond(304, null, headers);
  return respond(200, method === 'HEAD' ? null : html, headers);
}

export async function handlePage(request, deps = {}) {
  const log = deps.log || defaultLog;
  const method = request.method;
  if (method !== 'GET' && method !== 'HEAD') return plain(405, 'Method not allowed.', { allow: 'GET, HEAD' });

  const url = new URL(request.url);
  const page = pageOf(url);
  if (!page) return plain(404, 'Not found.');

  if (page === ADMIN) return adminResponse(request, url, method, deps);
  if (url.searchParams.has('preview')) return previewPage(url, page, method, deps, log);

  const templates = deps.templates || loadTemplates();
  const extra = { ...pageOptions(deps.env || process.env), bitcoin: bitcoinPart(url, page, deps.env || process.env) };
  const chosen = await documentToDraw({ read: deps.read, log, timeoutMs: deps.timeoutMs });
  const got = chosen.source === 'published' ? await mediaFor(chosen.doc, chosen.shareImage, deps, log) : { media: {}, share: chosen.shareImage, ok: true };
  let html;
  let source = chosen.source;
  try {
    html = render(chosen.doc, page, { templates, shareImage: got.share, media: got.media, version: chosen.number || 0, ...extra });
  } catch (err) {
    // A document that validates always draws; this is a template fault. Draw the default instead.
    log('site_render_failed', codeOf(err));
    try {
      html = render(defaultDocument(), page, { templates, ...extra });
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
    headers['vercel-cdn-cache-control'] = source === 'fallback' || !got.ok ? CDN_CACHE.fallback : CDN_CACHE.published;
    headers['vercel-cache-tag'] = CACHE_TAG;
  }
  return respond(200, method === 'HEAD' ? null : html, headers);
}
