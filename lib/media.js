// Photos and videos (step 9): the portal's request readers, the confirm check, and the answer shapes of the portal's
// media routes and of the public GET /api/media. Pure: no I/O, no clock.
//
// The rules the database also holds (supabase/migrations/0009_media.sql, 0018_flyers.sql) are checked here first so the screen gets a
// plain answer: the text limits, the focus format, the file types and sizes, and the places. The database has the
// last word on everything that depends on other rows (alt_required, storage_full, list_changed, ...).

import { UUID, SLUG, isPlainObject, cleanLine, length } from './fields.js';
import { BLOB_HOST, MB, FULL_SHARE, WARN_SHARE } from './blob.js';

export const KINDS = Object.freeze(['photo', 'video']);
export const PHOTO_TYPE = 'image/jpeg';
export const VIDEO_TYPES = Object.freeze(['video/mp4', 'video/quicktime']);
// What the browser makes from a photo: JPEG, the long side at most 2048 px, and a thumbnail of at most 640 px.
// A video's poster frame is a JPEG of at most 1280 px. The byte ceilings leave room for any JPEG of those sizes.
export const PHOTO_MAX_SIDE = 2048;
export const THUMB_MAX_SIDE = 640;
export const POSTER_MAX_SIDE = 1280;
export const PHOTO_MAX_BYTES = 15 * MB;
export const THUMB_MAX_BYTES = 3 * MB;
export const TEXT_MAX = Object.freeze({ alt: 160, caption: 80, note: 120, date_label: 30, credit: 60 });
export const FOCUS = /^(100|[1-9]?[0-9])% (100|[1-9]?[0-9])%$/;
export const LISTS = Object.freeze(['event', 'gallery', 'home', 'flyers']);
export const FEATURES = Object.freeze(['reel', 'drone']);
export const HOME_SLOTS = 4;
export const GALLERY_MAX = 500;
export const FLYERS_MAX = 3;

const isUuid = (v) => typeof v === 'string' && UUID.test(v);
const isSlug = (v) => typeof v === 'string' && v.length <= 32 && SLUG.test(v);
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function fail(code, message, field = null, status = 400) {
  return { ok: false, error: { status, code, message, field } };
}

const AGAIN = 'This request could not be read. Reload the page and try again.';

// "412 MB" from bytes, whole decimal megabytes with thousands separators.
export function megabytesText(bytes) {
  return `${Math.round((Number(bytes) || 0) / MB).toLocaleString('en-US')} MB`;
}

// ---------------------------------------------------------------- POST media/upload

// { request_id, event, kind, width, height, duration, files: [{ role: 'file', type, size }, { role: 'thumb', type,
// size }] }. event is a slug or null (on no event). For a video, the thumb is its poster frame. videoMaxBytes is
// MEDIA_VIDEO_MAX_MB in bytes.
export function readUpload(body, { videoMaxBytes }) {
  if (!isPlainObject(body)) return fail('invalid', AGAIN);
  if (!isUuid(body.request_id)) return fail('invalid', AGAIN, 'request_id');
  const event = body.event == null || body.event === '' ? null : body.event;
  if (event !== null && !isSlug(event)) return fail('invalid', 'Choose an event, or none.', 'event');
  if (!KINDS.includes(body.kind)) return fail('invalid', 'Pick a photo or a video.', 'kind');
  if (!isInt(body.width, 1, 20000) || !isInt(body.height, 1, 20000)) {
    return fail('invalid', 'The size of this file could not be read. Pick it again.', 'width');
  }
  const kind = body.kind;
  let duration = null;
  if (kind === 'video' && body.duration != null) {
    if (typeof body.duration !== 'number' || !Number.isFinite(body.duration) || body.duration <= 0 || body.duration > 86400) {
      return fail('invalid', 'The length of this video could not be read. Pick it again.', 'duration');
    }
    duration = Math.max(1, Math.round(body.duration));
  }
  if (!Array.isArray(body.files) || body.files.length !== 2) return fail('invalid', AGAIN, 'files');
  const byRole = {};
  for (const f of body.files) {
    if (!isPlainObject(f) || !['file', 'thumb'].includes(f.role) || byRole[f.role]) return fail('invalid', AGAIN, 'files');
    if (!Number.isSafeInteger(f.size) || f.size < 1) return fail('invalid', 'This file is empty. Pick it again.', 'files');
    byRole[f.role] = { role: f.role, type: f.type, size: f.size };
  }
  const { file, thumb } = byRole;
  if (thumb.type !== PHOTO_TYPE || thumb.size > THUMB_MAX_BYTES) return fail('invalid', AGAIN, 'files');
  if (kind === 'photo') {
    if (file.type !== PHOTO_TYPE) return fail('invalid', 'Photos are sent as JPEG. Reload the page and try again.', 'files');
    if (file.size > PHOTO_MAX_BYTES) return fail('too_large', 'This photo is too big to send. Reload the page and try again.', 'files');
    if (body.width > PHOTO_MAX_SIDE || body.height > PHOTO_MAX_SIDE) {
      return fail('invalid', 'Photos are made smaller before they are sent. Reload the page and try again.', 'width');
    }
  } else {
    if (!VIDEO_TYPES.includes(file.type)) {
      return fail('invalid', 'Videos go up as MP4 or MOV. Export the video as an MP4 and try again.', 'files');
    }
    if (file.size > videoMaxBytes) {
      return fail('too_large', `This video is bigger than ${megabytesText(videoMaxBytes)}. Export a web version (1080p) under ${megabytesText(videoMaxBytes)} and try again.`, 'files');
    }
  }
  return {
    ok: true,
    value: {
      requestId: body.request_id, event, kind, width: body.width, height: body.height, duration,
      fileType: file.type, fileBytes: file.size, thumbBytes: thumb.size,
    },
  };
}

// The files the database answered for a row: [{ role, pathname, type, size }], in that order: the main file, then the
// thumbnail or poster.
export function filesOf(files) {
  return (Array.isArray(files) ? files : [])
    .filter((f) => f && (f.role === 'file' || f.role === 'thumb') && typeof f.pathname === 'string')
    .map((f) => ({ role: f.role, pathname: f.pathname, type: String(f.type), size: Number(f.size) }));
}

// ---------------------------------------------------------------- POST media/confirm

const baseType = (t) => String(t ?? '').split(';')[0].trim().toLowerCase();

// Checks every file of a row against what the store holds. heads: the head() answers in the order of files (null when
// the file is not there). { ok: true, fileUrl, thumbUrl }, or { ok: false, role, reason } with reason missing, size,
// type or url.
export function checkUploaded(files, heads) {
  const urls = {};
  for (let i = 0; i < files.length; i += 1) {
    const f = files[i];
    const h = heads[i];
    if (!h) return { ok: false, role: f.role, reason: 'missing' };
    if (Number(h.size) !== f.size) return { ok: false, role: f.role, reason: 'size' };
    if (baseType(h.contentType) !== f.type) return { ok: false, role: f.role, reason: 'type' };
    if (typeof h.url !== 'string' || !BLOB_HOST.test(h.url) || h.url.length > 500) return { ok: false, role: f.role, reason: 'url' };
    urls[f.role] = h.url;
  }
  if (!urls.file || !urls.thumb) return { ok: false, role: urls.file ? 'thumb' : 'file', reason: 'missing' };
  return { ok: true, fileUrl: urls.file, thumbUrl: urls.thumb };
}

export const UPLOAD_PROBLEMS = Object.freeze({
  missing: 'The file did not arrive in the photo store. Try again.',
  size: 'The file in the photo store is not the size that was sent. Try again.',
  type: 'The file in the photo store is not the kind that was sent. Try again.',
  url: 'The photo store answered with an address the site does not use. Nothing was saved.',
});

// ---------------------------------------------------------------- POST media/update

const TEXT_LABELS = {
  alt: 'Describe the photo in at most 160 characters, on one line.',
  caption: 'Keep the caption to one line of at most 80 characters.',
  note: 'Keep the note to one line of at most 120 characters.',
  date_label: 'Keep the date to one line of at most 30 characters, such as Sep 12, 2026.',
  credit: 'Keep the credit to one line of at most 60 characters.',
};

// { id, caption, alt, note, date_label, credit, focus, visible, event }: any of them, at least one. Text fields take
// a string ('' clears) or null; focus "50% 24%" or null; visible true or false; event a slug or null.
export function readUpdate(body) {
  if (!isPlainObject(body)) return fail('invalid', AGAIN);
  if (!isUuid(body.id)) return fail('invalid', 'This photo or video is no longer there. Reload the list.', 'id');
  const fields = {};
  for (const key of Object.keys(body)) {
    if (key === 'id') continue;
    if (Object.hasOwn(TEXT_MAX, key)) {
      const v = body[key];
      if (v === null) { fields[key] = null; continue; }
      const s = cleanLine(v);
      if (s === null || length(s) > TEXT_MAX[key]) return fail('invalid', TEXT_LABELS[key], key);
      fields[key] = s === '' ? null : s;
    } else if (key === 'focus') {
      const v = body.focus;
      if (v === null || v === '') { fields.focus = null; continue; }
      if (typeof v !== 'string' || !FOCUS.test(v.trim())) {
        return fail('invalid', 'The focus point is two percentages, such as 50% 24%.', 'focus');
      }
      fields.focus = v.trim();
    } else if (key === 'visible') {
      if (typeof body.visible !== 'boolean') return fail('invalid', AGAIN, 'visible');
      fields.visible = body.visible;
    } else if (key === 'event') {
      const v = body.event;
      if (v === null || v === '') { fields.event = null; continue; }
      if (!isSlug(v)) return fail('invalid', 'Choose an event, or none.', 'event');
      fields.event = v;
    } else {
      return fail('invalid', AGAIN, key);
    }
  }
  if (Object.keys(fields).length === 0) return fail('invalid', 'Nothing to change.');
  return { ok: true, value: { id: body.id, fields } };
}

// ---------------------------------------------------------------- POST media/place, media/feature, delete

// { list: 'event' | 'gallery' | 'home' | 'flyers', event, ids }. event (a slug) is for the lists an event has: its
// photos ('event') and its flyers. ids in their new order.
const PLACE_MAX = { home: HOME_SLOTS, flyers: FLYERS_MAX };
const PLACE_FULL = { home: 'The home strip holds four photos at most.', flyers: 'An event has three flyers at most.' };
export function readPlace(body) {
  if (!isPlainObject(body)) return fail('invalid', AGAIN);
  if (!LISTS.includes(body.list)) return fail('invalid', AGAIN, 'list');
  let event = null;
  if (body.list === 'event' || body.list === 'flyers') {
    if (!isSlug(body.event)) return fail('invalid', 'Choose an event from the overview.', 'event');
    event = body.event;
  }
  const ids = body.ids;
  const max = PLACE_MAX[body.list] ?? GALLERY_MAX;
  if (!Array.isArray(ids) || ids.length > max || !ids.every(isUuid)) {
    return fail('invalid', PLACE_FULL[body.list] ?? AGAIN, 'ids');
  }
  if (new Set(ids.map((x) => x.toLowerCase())).size !== ids.length) return fail('invalid', AGAIN, 'ids');
  return { ok: true, value: { list: body.list, event, ids } };
}

// { id, feature: 'reel' | 'drone' | null }
export function readFeature(body) {
  if (!isPlainObject(body)) return fail('invalid', AGAIN);
  if (!isUuid(body.id)) return fail('invalid', 'This video is no longer there. Reload the list.', 'id');
  if (body.feature !== null && !FEATURES.includes(body.feature)) return fail('invalid', AGAIN, 'feature');
  return { ok: true, value: { id: body.id, feature: body.feature } };
}

// { id }
export function readMediaId(body) {
  if (!isPlainObject(body) || !isUuid(body.id)) return fail('invalid', 'This photo or video is no longer there. Reload the list.', 'id');
  return { ok: true, value: body.id };
}

// GET media?event=<slug>: the event's Photos part; without it, the Media tab.
export function readMediaQuery(url) {
  const event = url.searchParams.get('event');
  if (event == null || event === '') return { ok: true, value: null };
  if (!isSlug(event)) return fail('invalid', 'Choose an event from the overview.', 'event');
  return { ok: true, value: event };
}

// ---------------------------------------------------------------- the portal's answers

// The storage meter: "412 MB of 1,000 MB". limitBytes null: no limit set.
export function storageOf(usedBytes, limitBytes) {
  const used = Math.max(0, Number(usedBytes) || 0);
  const limit = limitBytes == null ? null : Number(limitBytes);
  const share = limit ? used / limit : null;
  return {
    used_bytes: used,
    limit_bytes: limit,
    text: limit ? `${megabytesText(used)} of ${megabytesText(limit)}` : `${megabytesText(used)} (no limit set)`,
    share: share == null ? null : Math.round(share * 1000) / 1000,
    warn: share != null && share >= WARN_SHARE,
    full: share != null && share >= FULL_SHARE,
  };
}

const str = (v) => (typeof v === 'string' ? v : null);
const num = (v) => (Number.isFinite(Number(v)) && v !== null ? Number(v) : null);

// One item as the portal shows it. can_delete follows the delete rule for the person asking: owners anything; staff
// their own upload while it has never been shown.
export function mediaItemOf(m, me) {
  const owner = me?.role === 'owner';
  const mine = me?.id != null && String(m.uploaded_by_id ?? '') === String(me.id);
  const neverShown = m.shown_at == null && m.visible !== true;
  return {
    id: m.id,
    kind: m.kind === 'video' ? 'video' : 'photo',
    status: m.status === 'ready' ? 'ready' : 'uploading',
    visible: m.visible === true,
    storage: m.storage === 'site' ? 'site' : 'blob',
    event: str(m.event),
    event_name: str(m.event_name),
    event_date: str(m.event_date),
    url: str(m.url),
    thumb_url: str(m.thumb_url),
    file_type: str(m.file_type),
    bytes: num(m.bytes) ?? 0,
    width: num(m.width),
    height: num(m.height),
    duration: num(m.duration),
    alt: str(m.alt),
    caption: str(m.caption),
    note: str(m.note),
    date_label: str(m.date_label),
    credit: str(m.credit),
    focus: str(m.focus),
    event_position: num(m.event_position),
    gallery_position: num(m.gallery_position),
    home_position: num(m.home_position),
    flyer_position: num(m.flyer_position), // step 40; null before 0018
    feature: FEATURES.includes(m.feature) ? m.feature : null,
    uploaded_by: str(m.uploaded_by),
    uploaded_at: str(m.created_at),
    changed_by: str(m.changed_by),
    changed_at: str(m.changed_at),
    shown_at: str(m.shown_at),
    unfinished: m.unfinished === true,
    can_delete: owner || (mine && neverShown),
  };
}

export function placesOf(p) {
  const ids = (v) => (Array.isArray(v) ? v.filter(isUuid) : []);
  return {
    home: ids(p?.home),
    gallery: ids(p?.gallery),
    reel: isUuid(p?.reel) ? p.reel : null,
    drone: isUuid(p?.drone) ? p.drone : null,
  };
}

export function permissionOf(p) {
  if (!isPlainObject(p)) return null;
  const n = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  return {
    registrations: n(p.registrations),
    people: n(p.people),
    no_permission: n(p.no_permission),
    no_permission_registrations: n(p.no_permission_registrations),
    names: (Array.isArray(p.names) ? p.names : []).filter((x) => typeof x === 'string'),
    privacy_notes: n(p.privacy_notes),
  };
}

// GET media: { event, items, places, storage, unfinished, events, permission, media: { configured }, limits }
export function mediaScreenOf(d, me, { configured, storageBytes, videoMaxBytes }) {
  return {
    event: str(d?.event),
    items: (Array.isArray(d?.items) ? d.items : []).filter((m) => m && isUuid(m.id)).map((m) => mediaItemOf(m, me)),
    places: placesOf(d?.places),
    storage: storageOf(d?.used_bytes, storageBytes),
    unfinished: Number.isInteger(d?.unfinished) ? d.unfinished : 0,
    events: (Array.isArray(d?.events) ? d.events : [])
      .filter((e) => e && isSlug(e.slug))
      .map((e) => ({ slug: e.slug, name: str(e.name), event_date: str(e.event_date), status: str(e.status) })),
    permission: permissionOf(d?.permission),
    media: { configured: configured === true },
    limits: { video_max_bytes: videoMaxBytes, video_max_text: megabytesText(videoMaxBytes) },
  };
}

// ---------------------------------------------------------------- GET /api/admin/site/media (step 12)
// What Editor Mode's share-picture picker and its Photos and video group need, and nothing else: the ready, visible
// photos (the share picture shows only while its photo is on the site), and what the site shows in the home strip,
// the reel and drone slots, and how many items are in the gallery. Nothing about who uploaded or changed an item.
function pickItemOf(m) {
  const i = mediaItemOf(m, null);
  return {
    id: i.id, kind: i.kind, visible: i.visible, thumb_url: i.thumb_url, url: i.kind === 'photo' ? i.url : null,
    caption: i.caption, alt: i.alt, event_name: i.event_name, event_date: i.event_date,
  };
}

export function sitePickerOf(d, { configured } = {}) {
  const items = (Array.isArray(d?.items) ? d.items : []).filter((m) => m && isUuid(m.id) && m.status === 'ready');
  const byId = new Map(items.map((m) => [m.id, m]));
  const places = placesOf(d?.places);
  const one = (id) => (id && byId.has(id) ? pickItemOf(byId.get(id)) : null);
  return {
    photos: items.filter((m) => m.kind === 'photo' && m.visible === true).map(pickItemOf),
    // step 13: the ready, shown videos, for the library's Video section
    videos: items.filter((m) => m.kind === 'video' && m.visible === true).map(pickItemOf),
    showing: {
      home: [0, 1, 2, 3].map((i) => one(places.home[i])),
      reel: one(places.reel),
      drone: one(places.drone),
      gallery: places.gallery.filter((id) => byId.has(id) && byId.get(id).visible === true && byId.get(id).flyer_position == null).length,
    },
    media: { configured: configured === true },
  };
}

// ---------------------------------------------------------------- GET /api/media

const SITE_URL = /^\/media\/[A-Za-z0-9._/-]{1,200}$/;
// A file the public page may load: a public Blob file, or a seeded file the site serves itself.
export const isMediaUrl = (u) => typeof u === 'string' && u.length <= 500 && !u.includes('..') && (BLOB_HOST.test(u) || SITE_URL.test(u));

// One item as the public page gets it. Nothing about who uploaded or changed it, no pathname, no status.
export function publicItemOf(m) {
  if (!m || !isUuid(m.id) || !KINDS.includes(m.kind) || !isMediaUrl(m.url) || !isMediaUrl(m.thumb_url)) return null;
  const item = {
    id: m.id,
    kind: m.kind,
    url: m.url,
    thumb_url: m.thumb_url,
    width: Number.isInteger(m.width) ? m.width : null,
    height: Number.isInteger(m.height) ? m.height : null,
    alt: str(m.alt),
    caption: str(m.caption),
    note: str(m.note),
    date_label: str(m.date_label),
    credit: str(m.credit),
    focus: typeof m.focus === 'string' && FOCUS.test(m.focus) ? m.focus : null,
  };
  if (m.kind === 'video') item.duration = Number.isInteger(m.duration) ? m.duration : null;
  return item;
}

const itemsOf = (list) => (Array.isArray(list) ? list : []).map(publicItemOf).filter(Boolean);

// A flyer (step 40): an item with download_url, the address that makes the browser save it. For a file in Blob it is
// Blob's own, the file's address with ?download=1 (getDownloadUrl in @vercel/blob makes the same); for a seeded file the
// file itself. Any other address, and the flyer is left out, as an item with an address the site does not use is.
export const DOWNLOAD = '?download=1';
function publicFlyerOf(m) {
  const item = publicItemOf(m);
  if (!item || item.kind !== 'photo') return null;
  const own = SITE_URL.test(item.url) ? item.url : item.url + DOWNLOAD;
  return m.download_url === own ? { ...item, download_url: own } : null;
}

const bySlug = (lists, read) => Object.fromEntries((isPlainObject(lists) ? Object.entries(lists) : [])
  .filter(([slug]) => isSlug(slug)).map(([slug, list]) => [slug, read(list)]));

// { home, gallery, events, flyers, reel, drone } from public_media(). events: { <slug>: [items in the event's order] };
// flyers (step 40): { <slug>: [up to three flyers, in order] }, none before 0018. A gallery item also names its event
// ({ slug, name, date }), or null.
export function publicMediaOf(d) {
  const gallery = (Array.isArray(d?.gallery) ? d.gallery : []).map((m) => {
    const item = publicItemOf(m);
    if (!item) return null;
    const e = m.event;
    item.event = isPlainObject(e) && isSlug(e.slug) ? { slug: e.slug, name: str(e.name), date: str(e.date) } : null;
    return item;
  }).filter(Boolean);
  const one = (m) => {
    const item = publicItemOf(m);
    return item && item.kind === 'video' ? item : null;
  };
  return {
    home: itemsOf(d?.home).filter((m) => m.kind === 'photo').slice(0, HOME_SLOTS),
    gallery,
    events: bySlug(d?.events, itemsOf),
    flyers: bySlug(d?.flyers, (list) => (Array.isArray(list) ? list : []).map(publicFlyerOf).filter(Boolean).slice(0, FLYERS_MAX)),
    reel: one(d?.reel),
    drone: one(d?.drone),
  };
}
