// Photos and videos (step 9): GET media, POST media/upload, media/confirm, media/update, media/place, media/feature,
// media/delete and media/clear.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx (step 18 moved them here from
// routes.js). Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse, codeOf, PUBLIC_DATA_TAGS } from '../../http.js';
import { dbCode, dbDetail } from '../store.js';
import { blobConfig, publicUrls } from '../../blob.js';
import {
  readUpload, readUpdate as readMediaUpdate, readPlace, readFeature, readMediaId, readMediaQuery, filesOf,
  checkUploaded, mediaItemOf, mediaScreenOf, placesOf, storageOf, UPLOAD_PROBLEMS,
} from '../../media.js';
import { mediaIdsOf, mediaUsesOf } from '../../site/render.js';
import {
  NO_EVENT, DB_ERRORS, quietly, refused, step8Answer, upgradedDoc, clearPublicData, missingFunction,
} from './shared.js';

// ---------------------------------------------------------------- photos and videos (step 9)

export const MEDIA_OFF =
  'Uploading is off on this deployment: no Vercel Blob store is connected. Photos and videos already on the site stay as they are.';
export const STORE_DOWN =
  'The photo store cannot be reached right now. Nothing was changed. Try again in a minute.';

export const FLYERS_NOT_READY = "Flyers aren't ready yet.";

const MEDIA_FIELD_TEXT = {
  alt: 'Check the description (alt text).', caption: 'Check the caption.', note: 'Check the note.',
  date_label: 'Check the date.', credit: 'Check the credit.', focus: 'The focus point is two percentages, such as 50% 24%.',
  kind: 'Pick a photo or a video.', type: 'Photos go up as JPEG, videos as MP4 or MOV.', size: 'This file is empty. Pick it again.',
};

function mediaOff() {
  return errorResponse(503, 'media_off', MEDIA_OFF);
}

// The store could not be reached, or refused: a code in the log, a plain answer.
function storeDown(ctx, err, what) {
  ctx.deps.log.error(`admin: blob ${what} failed:`, err?.code || codeOf(err));
  return errorResponse(502, 'storage_unavailable', STORE_DOWN);
}

// The step 9 codes that carry a field or a number in their DETAIL; anything else as step8Answer answers it.
function mediaAnswer(ctx, err, what) {
  const code = dbCode(err);
  const detail = dbDetail(err);
  if (code === 'invalid_media') {
    const field = Object.hasOwn(MEDIA_FIELD_TEXT, detail ?? '') ? detail : null;
    return errorResponse(400, 'invalid', field ? MEDIA_FIELD_TEXT[field] : 'This request could not be read. Reload the page and try again.', field);
  }
  if (code === 'storage_full') {
    const { storageBytes } = blobConfig(ctx.deps.env);
    const storage = storageOf(Number(detail) || 0, storageBytes);
    return json(409, {
      error: {
        code: 'storage_full',
        message: `The photo store is nearly full (${storage.text}). Delete photos or videos nobody needs, or ask an owner to raise the limit, then try again.`,
        field: null,
      },
      storage,
    });
  }
  return step8Answer(ctx, err, what);
}

const meFor = (ctx) => ({ id: ctx.staff.id, role: ctx.staff.role });

// GET media?event=<slug> (owner, staff): the event's Photos part, or without it the Media tab.
export async function mediaScreen(ctx) {
  const q = readMediaQuery(ctx.url);
  if (!q.ok) return refused(q);
  let d;
  try {
    d = await ctx.deps.store.media(q.value);
  } catch (err) {
    return mediaAnswer(ctx, err, 'media');
  }
  if (!d) return errorResponse(404, 'not_found', NO_EVENT);
  const out = mediaScreenOf(d, meFor(ctx), blobConfig(ctx.deps.env));
  // Where the site document uses each item (step 13), live and in the draft, in words only. A nicety: without it the
  // tab still works, and hiding or deleting asks no second tap.
  let site = null;
  await quietly(ctx, 'media on site', async () => { site = await ctx.deps.store.site(); });
  const live = mediaUsesOf(site?.published?.doc ? upgradedDoc(site.published.doc) : null);
  const draft = mediaUsesOf(site?.draft?.doc ? upgradedDoc(site.draft.doc) : null);
  for (const item of out.items) item.on_site = { published: live[item.id] || [], draft: draft[item.id] || [] };
  return json(200, out);
}

// After a change to an item the published version uses (step 13), clear the site's pages from the CDN, as a publish
// does: the item's words or file are drawn into the page. If it cannot, the change stands and a code is logged.
async function purgeIfUsed(ctx, id) {
  let site = null;
  try {
    site = await ctx.deps.store.site();
  } catch (err) {
    ctx.deps.log.error('admin: site cache not checked:', codeOf(err));
    return;
  }
  const doc = site?.published?.doc ? upgradedDoc(site.published.doc) : null;
  if (!doc || !mediaIdsOf(doc).includes(id)) return;
  try {
    await ctx.deps.purgeSite();
  } catch (err) {
    ctx.deps.log.error('admin: site cache not cleared:', codeOf(err));
  }
}

// GET /api/media changes when an item is shown or hidden, placed or moved, featured, deleted, or edited while shown:
// its CDN copy is then deleted at once (step 19). A confirmed upload is still hidden, so it changes nothing there.
const clearMedia = (ctx) => clearPublicData(ctx, PUBLIC_DATA_TAGS.media);

// Step 38: a deleted photo's optimized copies go from the CDN too. If they cannot, the photo is still deleted (no page
// names them any more) and a code is logged.
async function clearCopies(ctx, pathnames) {
  try {
    await ctx.deps.purgePhotos(publicUrls(pathnames, ctx.deps.env));
  } catch (err) {
    ctx.deps.log.error('admin: photo copies not cleared:', codeOf(err));
  }
}

// POST media/upload (owner, staff): { request_id, event, kind, width, height, duration, files }. Makes the row
// (uploading, hidden) and answers one presigned PUT URL per file. The same request_id answers the same row with fresh
// URLs; once it is ready, with none.
export async function mediaUpload(ctx) {
  const config = blobConfig(ctx.deps.env);
  if (!config.configured) return mediaOff();
  const r = readUpload(ctx.body, config);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.mediaUpload(ctx.staff.id, r.value, config.storageBytes);
  } catch (err) {
    return mediaAnswer(ctx, err, 'upload');
  }
  const media = mediaItemOf(d?.media || {}, meFor(ctx));
  if (media.status === 'ready') return json(200, { ok: true, replayed: true, media, uploads: [] });
  let uploads;
  try {
    uploads = await Promise.all(filesOf(d?.files).map(async (f) => {
      const p = await ctx.deps.blob.presignPut(f.pathname, { type: f.type, size: f.size, now: ctx.deps.now() });
      return { role: f.role, url: p.url, type: f.type, size: f.size, valid_until: p.valid_until };
    }));
  } catch (err) {
    return storeDown(ctx, err, 'presign');
  }
  return json(200, { ok: true, replayed: d?.replayed === true, media, uploads });
}

// POST media/confirm (owner, staff): { id }. Checks both files in the store (there, the size sent, the type sent),
// then the row is ready and hidden. A file that does not match changes nothing: 409 upload_incomplete.
export async function mediaConfirm(ctx) {
  const id = readMediaId(ctx.body);
  if (!id.ok) return refused(id);
  let item;
  let files;
  try {
    [item, files] = await Promise.all([ctx.deps.store.mediaItem(id.value), ctx.deps.store.mediaFiles(id.value)]);
  } catch (err) {
    return mediaAnswer(ctx, err, 'confirm');
  }
  if (!item) return errorResponse(404, 'not_found', DB_ERRORS.media_not_found[2]);
  if (item.status === 'ready') return json(200, { ok: true, changed: false, media: mediaItemOf(item, meFor(ctx)) });
  if (!blobConfig(ctx.deps.env).configured) return mediaOff();
  const expected = filesOf(files);
  let heads;
  try {
    heads = await Promise.all(expected.map((f) => ctx.deps.blob.head(f.pathname)));
  } catch (err) {
    return storeDown(ctx, err, 'head');
  }
  const check = checkUploaded(expected, heads);
  if (!check.ok) {
    ctx.deps.log.error('admin: media confirm refused:', check.role, check.reason);
    return json(409, {
      error: { code: 'upload_incomplete', message: UPLOAD_PROBLEMS[check.reason], field: null },
      problem: { role: check.role, reason: check.reason },
    });
  }
  let d;
  try {
    d = await ctx.deps.store.mediaConfirm(ctx.staff.id, id.value, check.fileUrl, check.thumbUrl);
  } catch (err) {
    return mediaAnswer(ctx, err, 'confirm');
  }
  return json(200, { ok: true, changed: d?.changed === true, media: mediaItemOf(d?.media || {}, meFor(ctx)) });
}

// POST media/update (owner, staff): { id, ...any of caption, alt, note, date_label, credit, focus, visible, event }.
export async function mediaUpdate(ctx) {
  const r = readMediaUpdate(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.mediaUpdate(ctx.staff.id, r.value.id, r.value.fields);
  } catch (err) {
    return mediaAnswer(ctx, err, 'media change');
  }
  const fields = Array.isArray(d?.fields) ? d.fields.filter((f) => typeof f === 'string') : [];
  if (d?.changed === true) {
    await purgeIfUsed(ctx, r.value.id);
    if (d?.media?.visible === true || fields.includes('visible')) await clearMedia(ctx);
  }
  return json(200, {
    ok: true,
    changed: d?.changed === true,
    fields,
    media: mediaItemOf(d?.media || {}, meFor(ctx)),
  });
}

// What goes wrong only with flyers (step 40): 0018 not applied yet, and a video among them. Anything else as media
// answers it (event_only has its words in shared.js).
function flyersAnswer(ctx, err) {
  if (missingFunction(err)) return errorResponse(503, 'flyers_not_ready', FLYERS_NOT_READY);
  if (dbCode(err) === 'photos_only') return errorResponse(409, 'photos_only', 'Only a photo can be a flyer.');
  return mediaAnswer(ctx, err, 'flyers');
}

// POST media/place (owner, staff): { list: 'event' | 'gallery' | 'home' | 'flyers', event, ids }. flyers (step 40): the
// event's flyers in order, up to three; the rest stop being flyers and stay photos on the event.
export async function mediaPlace(ctx) {
  const r = readPlace(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  const flyers = r.value.list === 'flyers';
  try {
    d = await (flyers ? ctx.deps.store.mediaFlyers(ctx.staff.id, r.value) : ctx.deps.store.mediaPlace(ctx.staff.id, r.value));
  } catch (err) {
    return flyers ? flyersAnswer(ctx, err) : mediaAnswer(ctx, err, 'media order');
  }
  if (d?.changed === true) await clearMedia(ctx);
  return json(200, {
    ok: true, changed: d?.changed === true, list: r.value.list, event: r.value.event,
    ids: Array.isArray(d?.ids) ? d.ids : r.value.ids, places: placesOf(d?.places),
  });
}

// POST media/feature (owner, staff): { id, feature: 'reel' | 'drone' | null }.
export async function mediaFeature(ctx) {
  const r = readFeature(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.mediaFeature(ctx.staff.id, r.value.id, r.value.feature);
  } catch (err) {
    return mediaAnswer(ctx, err, 'media feature');
  }
  if (d?.changed === true) await clearMedia(ctx);
  return json(200, { ok: true, changed: d?.changed === true, media: mediaItemOf(d?.media || {}, meFor(ctx)), places: placesOf(d?.places) });
}

// POST media/delete: { id }. Owners delete anything; staff only their own upload while it has never been shown. The
// files go from the store first, then the row. If the store refuses, the row stays and the answer says try again.
export async function mediaDelete(ctx) {
  const id = readMediaId(ctx.body);
  if (!id.ok) return refused(id);
  let what;
  try {
    what = await ctx.deps.store.mediaDeletable(ctx.staff.id, id.value);
  } catch (err) {
    if (dbCode(err) === 'media_not_found') return json(200, { ok: true, deleted: id.value, already: true });
    return mediaAnswer(ctx, err, 'media delete');
  }
  const pathnames = Array.isArray(what?.pathnames) ? what.pathnames.filter((p) => typeof p === 'string') : [];
  if (pathnames.length) {
    if (!blobConfig(ctx.deps.env).configured) return mediaOff();
    try {
      await ctx.deps.blob.del(pathnames);
    } catch (err) {
      return storeDown(ctx, err, 'delete');
    }
  }
  let d;
  try {
    d = await ctx.deps.store.mediaDelete(ctx.staff.id, id.value);
  } catch (err) {
    if (dbCode(err) === 'media_not_found') return json(200, { ok: true, deleted: id.value, already: true });
    return mediaAnswer(ctx, err, 'media delete');
  }
  await purgeIfUsed(ctx, id.value);
  await clearMedia(ctx);
  if (pathnames.length) await clearCopies(ctx, pathnames);
  return json(200, { ok: true, deleted: id.value, places: placesOf(d?.places) });
}

// POST media/clear (owners): deletes every upload started more than 24 hours ago and never finished, files first.
export async function mediaClear(ctx) {
  let rows;
  try {
    rows = await ctx.deps.store.mediaUnfinished();
  } catch (err) {
    return mediaAnswer(ctx, err, 'unfinished uploads');
  }
  rows = (Array.isArray(rows) ? rows : []).filter((x) => x && typeof x.id === 'string');
  if (!rows.length) return json(200, { ok: true, cleared: 0 });
  const pathnames = rows.filter((x) => x.storage === 'blob')
    .flatMap((x) => (Array.isArray(x.pathnames) ? x.pathnames : [])).filter((p) => typeof p === 'string');
  if (pathnames.length) {
    if (!blobConfig(ctx.deps.env).configured) return mediaOff();
    try {
      // the store takes at most 1,000 at a time
      for (let i = 0; i < pathnames.length; i += 1000) await ctx.deps.blob.del(pathnames.slice(i, i + 1000));
    } catch (err) {
      return storeDown(ctx, err, 'clear');
    }
  }
  let d;
  try {
    d = await ctx.deps.store.mediaClear(ctx.staff.id, rows.map((x) => x.id));
  } catch (err) {
    return mediaAnswer(ctx, err, 'unfinished uploads');
  }
  return json(200, { ok: true, cleared: Number(d?.cleared) || 0 });
}
