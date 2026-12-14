// The site document (steps 11 to 16): GET site, GET site/version, POST site/draft, site/publish, site/discard,
// site/restore and site/preview-link, GET site/media, GET site/state and POST site/check-links.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx (step 18 moved them here from
// routes.js). Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse, codeOf } from '../../http.js';
import { rateLimitedResponse } from '../../ratelimit.js';
import { blobConfig } from '../../blob.js';
import { sitePickerOf } from '../../media.js';
import { specJson } from '../../site/spec.js';
import { defaultDocument } from '../../site/default.js';
import {
  readSiteDraft, readSiteDraftRef, readSiteVersionId, readPreviewLink, checkDocument, versionOf, siteOf, changesOf,
  firstsOf, siteStateOf, publishAllowed, PUBLISH_ON_PREVIEW,
} from '../../site/versions.js';
import { readCheckLinks, countsOf as linkCountsOf } from '../../site/links.js';
import { previewKey, makeToken, previewPath } from '../../site/preview.js';
import { dbAnswer, quietly, isUuid, refused } from './shared.js';

// ---------------------------------------------------------------- the site document (step 11)

const SITE_CHANGED = 'The draft was changed on another phone at the same moment. Look at it as it is now before saving again.';

function invalidDocument(errors) {
  return json(400, {
    error: { code: 'invalid_document', message: `The document has ${errors.length === 1 ? 'a problem' : `${errors.length} problems`}. Nothing was saved.`, field: 'doc' },
    errors,
  });
}

function siteChanged(d) {
  return json(409, { error: { code: 'changed_elsewhere', message: SITE_CHANGED, field: null }, draft: versionOf(d?.draft) });
}

// GET site (owner, staff): the draft and the published version with their documents, the last 50 versions, the spec
// the editor follows and the default document, and whether publishing is allowed here.
export async function siteScreen(ctx) {
  let d;
  try {
    d = await ctx.deps.store.site();
  } catch (err) {
    return dbAnswer(ctx, err, 'site');
  }
  // The history's counts are a nicety: without them the screen still works.
  let changes = {};
  let firsts = {};
  const ids = (Array.isArray(d?.versions) ? d.versions : []).map((v) => v?.id).filter(isUuid);
  await quietly(ctx, 'site changes', async () => {
    const rows = await ctx.deps.store.siteChanges?.(ids);
    changes = changesOf(rows);
    firsts = firstsOf(rows);
  });
  return json(200, {
    ok: true, ...siteOf(d, changes, firsts), spec: specJson(), default: defaultDocument(), publish_here: publishAllowed(ctx.deps.env),
  });
}

// POST site/preview-link (owner, staff): { id, kind, page }. A preview address for one version (lib/site/preview.js):
// kind frame for the Editor's own pane (2 hours), share for "Copy a preview link" (24 hours). Recorded in the audit
// log first (the version's number and the kind, never the token); no row, no link. The token is never logged.
export async function sitePreviewLink(ctx) {
  const r = readPreviewLink(ctx.body);
  if (!r.ok) return refused(r);
  const key = previewKey(ctx.deps.env);
  if (!key) return errorResponse(503, 'preview_off', 'Preview links need the server\'s secret key, which is not set here.');
  let v;
  try {
    v = await ctx.deps.store.siteVersion(r.value.id);
  } catch (err) {
    return dbAnswer(ctx, err, 'site preview link');
  }
  if (!v || !isUuid(v.id)) return errorResponse(404, 'not_found', 'That version is not there any more.');
  const made = makeToken({ id: v.id, kind: r.value.kind, key, now: ctx.deps.now });
  try {
    await ctx.deps.store.audit(ctx.staff.id, 'site_preview_link', 'site_version', v.id,
      { version: Number.isInteger(v.number) ? v.number : null, kind: r.value.kind });
  } catch (err) {
    return dbAnswer(ctx, err, 'site preview link');
  }
  return json(200, { ok: true, url: ctx.url.origin + previewPath(r.value.page, made.token, r.value.kind), expires_at: made.expires_at });
}

// GET site/media (owner, staff): the ready photos for the share-picture picker, and what the site's photo places
// show, for Editor Mode's Photos and video group. Only what a picker needs (lib/media.js sitePickerOf).
export async function siteMedia(ctx) {
  let d;
  try {
    d = await ctx.deps.store.media(null);
  } catch (err) {
    return dbAnswer(ctx, err, 'site media');
  }
  return json(200, { ok: true, ...sitePickerOf(d, { configured: blobConfig(ctx.deps.env).configured }) });
}

// GET site/version?id= (owner, staff): one version with its document.
export async function siteVersion(ctx) {
  const id = readSiteVersionId(ctx.url.searchParams.get('id'));
  if (!id.ok) return refused(id);
  let d;
  try {
    d = await ctx.deps.store.siteVersion(id.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'site version');
  }
  return json(200, { ok: true, version: versionOf(d) });
}

// POST site/draft (owner, staff): { doc, updated_at, note }. The document is validated first: 400 invalid_document with
// every error, and nothing saved. updated_at is the draft's as loaded, or null when there was none. If the draft has
// changed since, nothing is saved: 409 changed_elsewhere with the draft as it is now.
export async function siteDraft(ctx) {
  const r = readSiteDraft(ctx.body);
  if (!r.ok) return refused(r);
  const doc = checkDocument(r.value.doc);
  if (!doc.ok) return invalidDocument(doc.errors);
  let d;
  try {
    d = await ctx.deps.store.siteSave(ctx.staff.id, { doc: doc.value, updatedAt: r.value.updatedAt, note: r.value.note });
  } catch (err) {
    return dbAnswer(ctx, err, 'site draft');
  }
  if (d?.changed_elsewhere === true) return siteChanged(d);
  return json(200, { ok: true, created: d?.created === true, draft: versionOf(d?.draft) });
}

// POST site/publish (owner, staff): { id, updated_at }. Refused on a preview deployment. The draft is validated again,
// published, and the pages are cleared from the CDN. If the clearing fails, the publish still stands and the answer
// says cache: 'not_cleared': the pages catch up within the hour.
export async function sitePublish(ctx) {
  if (!publishAllowed(ctx.deps.env)) return errorResponse(409, 'publish_on_live_site', PUBLISH_ON_PREVIEW);
  const r = readSiteDraftRef(ctx.body);
  if (!r.ok) return refused(r);
  let version;
  try {
    version = await ctx.deps.store.siteVersion(r.value.id);
  } catch (err) {
    return dbAnswer(ctx, err, 'site publish');
  }
  if (version?.status === 'draft') {
    const doc = checkDocument(version.doc);
    if (!doc.ok) return invalidDocument(doc.errors);
  }
  let d;
  try {
    d = await ctx.deps.store.sitePublish(ctx.staff.id, r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'site publish');
  }
  if (d?.published !== true) return siteChanged(d);
  let cache = 'cleared';
  try {
    await ctx.deps.purgeSite();
  } catch (err) {
    cache = 'not_cleared';
    ctx.deps.log.error('admin: site cache not cleared:', codeOf(err));
  }
  return json(200, { ok: true, published: versionOf(d.version), previous: Number.isInteger(d.previous) ? d.previous : null, cache });
}

// POST site/discard (owner, staff): { id, updated_at }. The draft is put away, kept as an archived version.
export async function siteDiscard(ctx) {
  const r = readSiteDraftRef(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.siteDiscard(ctx.staff.id, r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'site discard');
  }
  if (d?.discarded !== true) return siteChanged(d);
  return json(200, { ok: true, discarded: versionOf(d.version) });
}

// POST site/restore (owner, staff): { id }. A new draft with that version's document. 409 draft_exists while there is
// a draft.
export async function siteRestore(ctx) {
  const id = readSiteVersionId(ctx.body.id);
  if (!id.ok) return refused(id);
  let d;
  try {
    d = await ctx.deps.store.siteRestore(ctx.staff.id, id.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'site restore');
  }
  return json(200, { ok: true, draft: versionOf(d?.draft) });
}

// ---------------------------------------------------------------- help, the checklist and two editors (step 16)

export const LINKS_RATE_MESSAGE = 'Links were checked many times in the last few minutes. Wait a few minutes and try again.';

// GET site/state (owner, staff): where the draft and the published version stand, with names and no documents, for
// Editor Mode's check every 30 seconds (lib/site/versions.js siteStateOf).
export async function siteState(ctx) {
  let d;
  try {
    d = await ctx.deps.store.siteState();
  } catch (err) {
    return dbAnswer(ctx, err, 'site state');
  }
  return json(200, { ok: true, ...siteStateOf(d, ctx.staff.id) });
}

// POST site/check-links (owner, staff): { urls }, 1 to 40 distinct https:// addresses from the draft. Each is answered
// ok, not_found, server_error, no_such_site or could_not_check (lib/site/links.js holds the rules). 10 calls per 10
// minutes per staff member. Nothing is kept and there is no audit row; the log has counts only, never an address.
export async function siteCheckLinks(ctx) {
  const r = readCheckLinks(ctx.body);
  if (!r.ok) return refused(r);
  const limit = await ctx.deps.limitFor('site_links', `staff:${ctx.staff.id}`);
  if (!limit.ok) return rateLimitedResponse(limit.retryAfter, LINKS_RATE_MESSAGE);
  let results;
  try {
    results = await ctx.deps.checkLinks(r.value);
  } catch (err) {
    ctx.deps.log.error('admin: link check failed:', codeOf(err));
    return errorResponse(503, 'unavailable', 'Links could not be checked right now. Open them yourself to check.');
  }
  ctx.deps.log.info(`admin: links checked ${results.length}: ${linkCountsOf(results)}`);
  return json(200, {
    ok: true,
    results: results.map((x) => ({ url: x.url, state: x.state, status: Number.isInteger(x.status) ? x.status : null })),
  });
}
