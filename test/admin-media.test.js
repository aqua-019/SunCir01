// Step 9's portal routes end to end, with no network and no database: handleAdmin runs against a small in-memory Auth,
// an in-memory store that applies the rules of supabase/migrations/0009_media.sql, and a stand-in Vercel Blob that
// records every presign, head and delete. The database functions themselves were checked against Postgres separately
// (see the PR), and so was the portal in Chromium.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { vercelBlob, PUT_TTL_MS } from '../lib/blob.js';
import { mediaItemOf } from '../lib/media.js';

const SITE = 'https://suncirc-git-step-9-media.vercel.app';
const START = Date.parse('2026-12-10T17:00:00Z');
const HOUR = 3600 * 1000;
const STORE_HOST = 'https://abc123.public.blob.vercel-storage.com/';
const ENV_ON = { BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_abc123_SecretPart0123', MEDIA_STORAGE_MB: '1000' };
let ids = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function makeAuth() {
  const users = new Map();
  return {
    addUser(email) {
      const u = { id: uuid(), email };
      users.set(u.id, u);
      return { ...u, token: `h.${b64({ sub: u.id, sid: 's', exp: Math.floor(START / 1000) + 30 * 86400 })}.sig` };
    },
    async getUser(token) {
      const c = readClaims(token);
      const u = c && users.get(c.sub);
      return u ? { ok: true, user: { id: u.id, email: u.email } } : { ok: false, error: { kind: 'rejected', code: 'bad_jwt', status: 403 } };
    },
    async refresh() { return { ok: false, error: { kind: 'rejected', code: 'refresh_token_not_found', status: 400 } }; },
    async signOut() { return { ok: true }; },
  };
}

// ---------------------------------------------------------------- a store with the 0009 rules
function makeStore(clock) {
  const staff = [];
  const events = [];
  const rows = [];
  const auditRows = [];
  const raise = (code, details) => { throw Object.assign(new Error(code), { code: 'P0001', message: code, details }); };
  const iso = (t = clock.now()) => new Date(t).toISOString();
  const actor = (id, ownerOnly) => {
    const s = staff.find((x) => x.id === id && x.active) || raise('not_on_team');
    if (ownerOnly && s.role !== 'owner') raise('owner_only');
    return s;
  };
  const audit = (staffId, action, targetType, targetId, details) => auditRows.push({ staffId, action, targetType, targetId, details });
  const ev = (id) => events.find((e) => e.id === id) || null;
  const label = (e) => (e ? new Date(e.event_date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : null);
  const nameOf = (id) => staff.find((s) => s.id === id)?.display_name ?? null;
  const unfinished = (m) => m.status === 'uploading' && clock.now() - Date.parse(m.created_at) > 24 * HOUR;
  const itemJson = (m) => ({
    id: m.id, kind: m.kind, status: m.status, visible: m.visible, storage: m.storage,
    event: ev(m.event_id)?.slug ?? null, event_name: ev(m.event_id)?.name ?? null, event_date: ev(m.event_id)?.event_date ?? null,
    url: m.file_url, thumb_url: m.thumb_url, file_type: m.file_type, bytes: m.file_bytes + m.thumb_bytes,
    width: m.width, height: m.height, duration: m.duration_seconds,
    alt: m.alt, caption: m.caption, note: m.note, date_label: m.date_label, credit: m.credit, focus: m.focus,
    event_position: m.event_position, gallery_position: m.gallery_position, home_position: m.home_position, feature: m.feature,
    flyer_position: m.flyer_position ?? null,
    uploaded_by: nameOf(m.uploaded_by), uploaded_by_id: m.uploaded_by, created_at: m.created_at,
    changed_by: nameOf(m.changed_by), changed_at: m.changed_at, shown_at: m.first_shown_at, unfinished: unfinished(m),
  });
  const filesJson = (m) => [
    { role: 'file', pathname: m.file_pathname, type: m.file_type, size: m.file_bytes },
    { role: 'thumb', pathname: m.thumb_pathname, type: 'image/jpeg', size: m.thumb_bytes },
  ];
  const places = () => {
    const by = (k) => rows.filter((m) => m[k] != null).sort((a, b) => a[k] - b[k]).map((m) => m.id);
    return { home: by('home_position'), gallery: by('gallery_position'), reel: rows.find((m) => m.feature === 'reel')?.id ?? null, drone: rows.find((m) => m.feature === 'drone')?.id ?? null };
  };
  const used = () => rows.filter((m) => m.storage === 'blob').reduce((n, m) => n + m.file_bytes + m.thumb_bytes, 0);
  const find = (id) => rows.find((m) => m.id === id) || raise('media_not_found');
  const lastOn = (eventId) => Math.max(0, ...rows.filter((x) => x.event_id === eventId && x.event_position != null).map((x) => x.event_position)) + 1;
  let rnd = 0;

  return {
    staff, events, rows, auditRows,
    addStaff(user, name, role) {
      const row = { id: uuid(), user_id: user.id, email: user.email, display_name: name, role, active: true, must_change_password: false, last_seen_at: null, created_at: iso() };
      staff.push(row);
      return row;
    },
    addEvent(slug, over = {}) {
      const e = { id: uuid(), slug, name: 'September Circuit', event_date: '2026-09-12', status: 'past', ...over };
      events.push(e);
      return e;
    },
    // a seeded item: in public/media, ready and shown
    addSite(over = {}) {
      const m = {
        id: uuid(), created_at: iso(), event_id: null, kind: 'photo', status: 'ready', visible: true, storage: 'site',
        file_pathname: 'media/x.jpg', file_url: '/media/x.jpg', file_type: 'image/jpeg', file_bytes: 1000,
        thumb_pathname: 'media/x.jpg', thumb_url: '/media/x.jpg', thumb_bytes: 1000, width: 10, height: 10, duration_seconds: null,
        alt: 'A photo', caption: 'Caption', note: null, date_label: null, credit: null, focus: null,
        event_position: null, gallery_position: null, home_position: null, feature: null, request_id: null,
        uploaded_by: null, changed_by: null, changed_at: null, first_shown_at: iso(), ...over,
      };
      rows.push(m);
      return m;
    },
    async staffByUserId(userId) { const s = staff.find((x) => x.user_id === userId); return s ? { ...s } : null; },
    async seen() {},

    async media(slug) {
      const e = slug == null ? null : events.find((x) => x.slug === slug);
      if (slug != null && !e) return null;
      const items = e ? rows.filter((m) => m.event_id === e.id).sort((a, b) => (a.event_position ?? 1e9) - (b.event_position ?? 1e9)) : [...rows].reverse();
      return {
        event: e?.slug ?? null, items: items.map(itemJson), places: places(), used_bytes: used(),
        unfinished: rows.filter(unfinished).length,
        events: events.map((x) => ({ slug: x.slug, name: x.name, event_date: x.event_date, status: x.status })),
        permission: e ? { registrations: 2, people: 3, no_permission: 1, no_permission_registrations: 1, names: ['Pat Example'], privacy_notes: 0 } : null,
      };
    },
    async mediaItem(id) { const m = rows.find((x) => x.id === id); return m ? itemJson(m) : null; },
    async mediaFiles(id) { const m = rows.find((x) => x.id === id); return m ? filesJson(m) : null; },
    async mediaUpload(actorId, u, limitBytes) {
      actor(actorId, false);
      const e = u.event == null ? null : events.find((x) => x.slug === u.event) || raise('event_not_found');
      const again = rows.find((m) => m.request_id === u.requestId);
      if (again) {
        if (again.kind !== u.kind || again.event_id !== (e?.id ?? null) || again.file_bytes !== u.fileBytes) raise('request_conflict');
        return { replayed: true, media: itemJson(again), files: filesJson(again) };
      }
      if (limitBytes != null && used() + u.fileBytes + u.thumbBytes > Math.floor(limitBytes * 0.95)) raise('storage_full', String(used()));
      const id = uuid();
      const base = `media/${e?.slug ?? 'site'}/${id}-${String(++rnd).padStart(12, 'a')}`;
      const m = {
        id, created_at: iso(), event_id: e?.id ?? null, kind: u.kind, status: 'uploading', visible: false, storage: 'blob',
        file_pathname: base + (u.fileType === 'image/jpeg' ? '.jpg' : u.fileType === 'video/mp4' ? '.mp4' : '.mov'),
        file_url: null, file_type: u.fileType, file_bytes: u.fileBytes,
        thumb_pathname: base + (u.kind === 'photo' ? '-thumb.jpg' : '-poster.jpg'), thumb_url: null, thumb_bytes: u.thumbBytes,
        width: u.width, height: u.height, duration_seconds: u.kind === 'video' ? u.duration : null,
        alt: null, caption: null, note: null, date_label: label(e), credit: null, focus: null,
        event_position: null, gallery_position: null, home_position: null, feature: null, request_id: u.requestId,
        uploaded_by: actorId, changed_by: null, changed_at: null, first_shown_at: null,
      };
      rows.push(m);
      audit(actorId, 'media_upload_started', 'media', id, { kind: u.kind, event: e?.slug ?? null, bytes: u.fileBytes + u.thumbBytes });
      return { replayed: false, media: itemJson(m), files: filesJson(m) };
    },
    async mediaConfirm(actorId, id, fileUrl, thumbUrl) {
      actor(actorId, false);
      const m = find(id);
      if (m.status === 'ready') return { changed: false, media: itemJson(m) };
      Object.assign(m, { status: 'ready', file_url: fileUrl, thumb_url: thumbUrl, event_position: m.event_id ? lastOn(m.event_id) : null });
      audit(actorId, 'media_uploaded', 'media', id, { kind: m.kind, event_id: m.event_id, bytes: m.file_bytes + m.thumb_bytes });
      return { changed: true, media: itemJson(m) };
    },
    async mediaUpdate(actorId, id, fields) {
      actor(actorId, false);
      const m = find(id);
      const n = { ...m };
      for (const k of ['caption', 'alt', 'note', 'date_label', 'credit', 'focus']) if (k in fields) n[k] = fields[k] === '' ? null : fields[k];
      if ('visible' in fields) n.visible = fields.visible;
      if ('event' in fields) n.event_id = fields.event == null ? null : (events.find((x) => x.slug === fields.event) || raise('event_not_found')).id;
      if (n.visible && m.status !== 'ready') raise('not_ready');
      if (n.visible && m.kind === 'photo' && n.alt == null) raise('alt_required');
      if (n.visible && m.kind === 'video' && n.caption == null) raise('caption_required');
      const changed = [];
      if (n.event_id !== m.event_id) { changed.push('event'); n.event_position = n.event_id && m.status === 'ready' ? lastOn(n.event_id) : null; }
      for (const k of ['caption', 'alt', 'note', 'date_label', 'credit', 'focus', 'visible']) if (n[k] !== m[k]) changed.push(k);
      if (!changed.length) return { changed: false, fields: [], media: itemJson(m) };
      Object.assign(m, n, { first_shown_at: n.visible ? m.first_shown_at ?? iso() : m.first_shown_at, changed_by: actorId, changed_at: iso() });
      audit(actorId, 'media_updated', 'media', id, { kind: m.kind, fields: changed, visible: m.visible, event_id: m.event_id });
      return { changed: true, fields: changed, media: itemJson(m) };
    },
    async mediaPlace(actorId, { list, event, ids: order }) {
      actor(actorId, false);
      let current;
      if (list === 'event') {
        const e = events.find((x) => x.slug === event) || raise('event_not_found');
        current = rows.filter((m) => m.event_id === e.id && m.status === 'ready').sort((a, b) => a.event_position - b.event_position).map((m) => m.id);
        if ([...order].sort().join() !== [...current].sort().join()) raise('list_changed');
        order.forEach((id, i) => { find(id).event_position = i + 1; });
      } else {
        for (const id of order) { const m = find(id); if (m.status !== 'ready') raise('not_ready'); if (list === 'home' && m.kind !== 'photo') raise('photos_only'); }
        const key = list === 'home' ? 'home_position' : 'gallery_position';
        current = places()[list];
        if (current.join() === order.join()) return { changed: false, list, places: places(), ids: order };
        for (const m of rows) m[key] = null;
        order.forEach((id, i) => { find(id)[key] = i + 1; });
      }
      audit(actorId, 'media_placed', list === 'event' ? 'event' : null, null, { list, event, count: order.length, was: current.length });
      return { changed: true, list, places: places(), ids: order };
    },
    // 0018 (step 40)
    async mediaFlyers(actorId, { event, ids: order }) {
      actor(actorId, false);
      const e = events.find((x) => x.slug === event) || raise('event_not_found');
      const picked = order.map(find);
      if (picked.some((m) => m.kind !== 'photo')) raise('photos_only');
      if (picked.some((m) => m.event_id !== e.id)) raise('event_only');
      if (picked.some((m) => m.status !== 'ready')) raise('not_ready');
      const current = rows.filter((m) => m.event_id === e.id && m.flyer_position != null).sort((a, b) => a.flyer_position - b.flyer_position).map((m) => m.id);
      if (current.join() === order.join()) return { changed: false, list: 'flyers', places: places(), ids: order };
      for (const id of current) find(id).flyer_position = null;
      order.forEach((id, i) => { find(id).flyer_position = i + 1; });
      audit(actorId, 'media_placed', 'event', e.id, { list: 'flyers', event, count: order.length, was: current.length });
      return { changed: true, list: 'flyers', places: places(), ids: order };
    },
    async mediaFeature(actorId, id, feature) {
      actor(actorId, false);
      const m = find(id);
      if (m.kind !== 'video') raise('videos_only');
      if (m.status !== 'ready') raise('not_ready');
      if (m.feature === feature) return { changed: false, media: itemJson(m), places: places() };
      const prev = feature ? rows.find((x) => x.feature === feature) : null;
      if (prev) prev.feature = null;
      m.feature = feature;
      audit(actorId, 'media_featured', 'media', id, { feature: feature ?? null, set: feature != null, previous: prev?.id ?? null });
      return { changed: true, media: itemJson(m), places: places() };
    },
    async mediaDeletable(actorId, id) {
      const who = actor(actorId, false);
      const m = find(id);
      if (who.role !== 'owner') {
        if (m.uploaded_by !== actorId) raise('not_yours');
        if (m.visible || m.first_shown_at) raise('was_shown');
      }
      return { id, storage: m.storage, pathnames: m.storage === 'blob' ? [m.file_pathname, m.thumb_pathname] : [] };
    },
    async mediaDelete(actorId, id) {
      const who = actor(actorId, false);
      const m = find(id);
      if (who.role !== 'owner' && m.uploaded_by !== actorId) raise('not_yours');
      rows.splice(rows.indexOf(m), 1);
      audit(actorId, 'media_deleted', 'media', id, { kind: m.kind, event_id: m.event_id, storage: m.storage, status: m.status, was_shown: !!m.first_shown_at, feature: m.feature });
      return { deleted: id, places: places() };
    },
    async mediaUnfinished() {
      return rows.filter(unfinished).map((m) => ({ id: m.id, storage: m.storage, pathnames: [m.file_pathname, m.thumb_pathname] }));
    },
    async mediaClear(actorId, list) {
      actor(actorId, true);
      const gone = rows.filter((m) => list.includes(m.id) && unfinished(m));
      for (const m of gone) rows.splice(rows.indexOf(m), 1);
      if (gone.length) audit(actorId, 'media_cleared', null, null, { count: gone.length });
      return { cleared: gone.length };
    },
  };
}

// A stand-in for @vercel/blob, loaded through lib/blob.js's own loader, so the wrapper's calls are the ones tested.
function makeBlob() {
  const files = new Map();
  const calls = { token: [], presign: [], head: [], del: [] };
  class BlobNotFoundError extends Error {}
  class BlobServiceNotAvailable extends Error {}
  const sdk = {
    refuse: false,
    async issueSignedToken(o) { calls.token.push(o); return { delegationToken: 'd', validUntil: o.validUntil }; },
    async presignUrl(signed, o) {
      calls.presign.push(o);
      return { presignedUrl: `https://vercel.com/api/blob/?pathname=${encodeURIComponent(o.pathname)}&vercel-blob-signature=s` };
    },
    async head(p) {
      calls.head.push(p);
      if (sdk.refuse) throw new BlobServiceNotAvailable('down');
      const f = files.get(p);
      if (!f) throw new BlobNotFoundError('missing');
      return { url: f.url ?? STORE_HOST + p, pathname: p, size: f.size, contentType: f.type };
    },
    async del(list) {
      calls.del.push([...list]);
      if (sdk.refuse) throw new BlobServiceNotAvailable('down');
      for (const p of list) files.delete(p);
    },
  };
  return { sdk, files, calls, put: (p, size, type) => files.set(p, { size, type }) };
}

function world({ env = ENV_ON } = {}) {
  const clock = { t: START, now() { return this.t; } };
  const auth = makeAuth();
  const store = makeStore(clock);
  const blob = makeBlob();
  const cleared = [];
  const copies = [];
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const deps = {
    auth, store, env, blob: vercelBlob(env, async () => blob.sdk), log: { info: say, warn: say, error: say },
    limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }), now: () => clock.now(), pick: undefined,
    purgeTag: async (tag) => { cleared.push(tag); },
    purgePhotos: async (urls) => { copies.push(urls); },
  };
  const ownerUser = auth.addUser('owner@example.com');
  const staffUser = auth.addUser('staff@example.com');
  const owner = store.addStaff(ownerUser, 'Owner Test', 'owner');
  const staffer = store.addStaff(staffUser, 'Staff Test', 'staff');
  const sep12 = store.addEvent('sep12');
  async function call(method, route, { body, as = 'owner' } = {}) {
    const [name, query] = route.split('?');
    const h = new Headers();
    if (as) h.set('cookie', `${ACCESS_COOKIE}=${encodeURIComponent(as === 'owner' ? ownerUser.token : staffUser.token)}`);
    if (method === 'POST') { h.set('origin', SITE); h.set('content-type', 'application/json'); }
    const url = `${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`;
    const res = await handleAdmin(new Request(url, { method, headers: h, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const data = JSON.parse(await res.text());
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, field: data?.error?.field };
  }
  let n = 0;
  const rid = () => `11111111-1111-4111-8111-${String(++n).padStart(12, '0')}`;
  const photoBody = (over = {}) => ({
    request_id: rid(), event: 'sep12', kind: 'photo', width: 2048, height: 1365,
    files: [{ role: 'file', type: 'image/jpeg', size: 400000 }, { role: 'thumb', type: 'image/jpeg', size: 40000 }], ...over,
  });
  const videoBody = (over = {}) => ({
    request_id: rid(), event: 'sep12', kind: 'video', width: 1920, height: 1080, duration: 12.6,
    files: [{ role: 'file', type: 'video/mp4', size: 30000000 }, { role: 'thumb', type: 'image/jpeg', size: 90000 }], ...over,
  });
  // upload, PUT both files to the stand-in store, confirm: the whole flow the portal runs
  async function upload(body, as = 'owner') {
    const r = await call('POST', 'media/upload', { as, body });
    assert.equal(r.status, 200, r.message);
    for (const u of r.data.uploads) blob.put(new URL(u.url).searchParams.get('pathname'), u.size, u.type);
    const c = await call('POST', 'media/confirm', { as, body: { id: r.data.media.id } });
    assert.equal(c.status, 200, c.message);
    return c.data.media;
  }
  return { clock, store, blob, deps, lines, cleared, copies, call, rid, owner, staffer, sep12, photoBody, videoBody, upload };
}

// ---------------------------------------------------------------- roles

test('the media routes: owners and staff, except clearing unfinished uploads (owners)', () => {
  const want = {
    'GET media': ['owner', 'staff'], 'POST media/upload': ['owner', 'staff'], 'POST media/confirm': ['owner', 'staff'],
    'POST media/update': ['owner', 'staff'], 'POST media/place': ['owner', 'staff'], 'POST media/feature': ['owner', 'staff'],
    'POST media/delete': ['owner', 'staff'], 'POST media/clear': ['owner'],
  };
  for (const [route, roles] of Object.entries(want)) {
    assert.equal(ROUTES[route].access, 'signed_in', route);
    assert.deepEqual([...ROUTES[route].roles].sort(), roles, route);
  }
});

test('signed out: every media route answers 401 and nothing reaches the store or Blob', async () => {
  const w = world();
  for (const route of ['media/upload', 'media/confirm', 'media/update', 'media/place', 'media/feature', 'media/delete', 'media/clear']) {
    const r = await w.call('POST', route, { as: null, body: {} });
    assert.equal(r.status, 401, route);
  }
  assert.equal((await w.call('GET', 'media', { as: null })).status, 401);
  assert.equal(w.store.rows.length, 0);
  assert.deepEqual(w.blob.calls.presign, []);
});

test('staff cannot clear unfinished uploads', async () => {
  const w = world();
  const r = await w.call('POST', 'media/clear', { as: 'staff', body: {} });
  assert.equal(r.status, 403);
  assert.equal(r.code, 'forbidden');
});

// ---------------------------------------------------------------- uploading

test('upload: a hidden row and one presigned PUT per file, only for its own pathnames, types and sizes', async () => {
  const w = world();
  const r = await w.call('POST', 'media/upload', { body: w.photoBody() });
  assert.equal(r.status, 200);
  const m = w.store.rows[0];
  assert.equal(m.status, 'uploading');
  assert.equal(m.visible, false);
  assert.match(m.file_pathname, new RegExp(`^media/sep12/${m.id}-[a-z0-9]{12}\\.jpg$`));
  assert.equal(m.thumb_pathname, m.file_pathname.replace(/\.jpg$/, '-thumb.jpg'));
  assert.equal(r.data.uploads.length, 2);
  assert.deepEqual(r.data.uploads.map((u) => [u.role, u.type, u.size]), [['file', 'image/jpeg', 400000], ['thumb', 'image/jpeg', 40000]]);
  // the SDK was asked for exactly these: one pathname, its one content type, at most its size, PUT only, public
  assert.deepEqual(w.blob.calls.token.map((o) => [o.pathname, o.operations, o.allowedContentTypes, o.maximumSizeInBytes, o.validUntil]), [
    [m.file_pathname, ['put'], ['image/jpeg'], 400000, START + PUT_TTL_MS],
    [m.thumb_pathname, ['put'], ['image/jpeg'], 40000, START + PUT_TTL_MS],
  ]);
  for (const o of w.blob.calls.presign) {
    assert.equal(o.operation, 'put');
    assert.equal(o.access, 'public');
    assert.equal(o.addRandomSuffix, false);
    assert.ok([m.file_pathname, m.thumb_pathname].includes(o.pathname));
  }
  for (const o of w.blob.calls.token) assert.equal(o.token, ENV_ON.BLOB_READ_WRITE_TOKEN, 'the token stays on the server');
  // the token never reaches the answer
  assert.ok(!JSON.stringify(r.data).includes('SecretPart'), 'no token in the answer');
  assert.ok(r.data.uploads.every((u) => u.url.startsWith('https://vercel.com/api/blob/')));
});

test('upload: not on an event goes under media/site/; a video keeps its type; a poster for its thumbnail', async () => {
  const w = world();
  const r = await w.call('POST', 'media/upload', { body: w.videoBody({ event: null, files: [{ role: 'file', type: 'video/quicktime', size: 5000000 }, { role: 'thumb', type: 'image/jpeg', size: 9000 }] }) });
  assert.equal(r.status, 200);
  const m = w.store.rows[0];
  assert.match(m.file_pathname, /^media\/site\/[0-9a-f-]{36}-[a-z0-9]{12}\.mov$/);
  assert.match(m.thumb_pathname, /-poster\.jpg$/);
  assert.equal(m.duration_seconds, 13);
  assert.equal(r.data.uploads[0].type, 'video/quicktime');
});

test('upload: the same request_id answers the same row again with fresh URLs, and none once it is ready', async () => {
  const w = world();
  const body = w.photoBody();
  const a = await w.call('POST', 'media/upload', { body });
  const b = await w.call('POST', 'media/upload', { body });
  assert.equal(w.store.rows.length, 1);
  assert.equal(b.data.replayed, true);
  assert.equal(b.data.media.id, a.data.media.id);
  assert.equal(b.data.uploads.length, 2);
  for (const u of a.data.uploads) w.blob.put(new URL(u.url).searchParams.get('pathname'), u.size, u.type);
  await w.call('POST', 'media/confirm', { body: { id: a.data.media.id } });
  const c = await w.call('POST', 'media/upload', { body });
  assert.equal(c.status, 200);
  assert.deepEqual(c.data.uploads, []);
  assert.equal(c.data.media.status, 'ready');
});

test('upload refusals: storage off, too big, not a JPEG, a video over the limit, the store nearly full', async () => {
  const off = world({ env: {} });
  const r0 = await off.call('POST', 'media/upload', { body: off.photoBody() });
  assert.equal(r0.status, 503);
  assert.equal(r0.code, 'media_off');
  assert.match(r0.message, /photo store|Blob/i);
  assert.equal(off.store.rows.length, 0);

  const w = world();
  const big = await w.call('POST', 'media/upload', { body: w.photoBody({ width: 4000, height: 3000 }) });
  assert.equal(big.status, 400);
  const png = await w.call('POST', 'media/upload', { body: w.photoBody({ files: [{ role: 'file', type: 'image/png', size: 10 }, { role: 'thumb', type: 'image/jpeg', size: 10 }] }) });
  assert.equal(png.status, 400);
  const vid = await w.call('POST', 'media/upload', { body: w.videoBody({ files: [{ role: 'file', type: 'video/mp4', size: 100_000_001 }, { role: 'thumb', type: 'image/jpeg', size: 10 }] }) });
  assert.deepEqual([vid.status, vid.code], [400, 'too_large']);
  assert.match(vid.message, /bigger than 100 MB/);
  const webm = await w.call('POST', 'media/upload', { body: w.videoBody({ files: [{ role: 'file', type: 'video/webm', size: 10 }, { role: 'thumb', type: 'image/jpeg', size: 10 }] }) });
  assert.equal(webm.status, 400);
  assert.equal(w.store.rows.length, 0);

  // MEDIA_VIDEO_MAX_MB raises the video limit
  const roomy = world({ env: { ...ENV_ON, MEDIA_VIDEO_MAX_MB: '200' } });
  assert.equal((await roomy.call('POST', 'media/upload', { body: roomy.videoBody({ files: [{ role: 'file', type: 'video/mp4', size: 150_000_000 }, { role: 'thumb', type: 'image/jpeg', size: 10 }] }) })).status, 200);

  // 95% of MEDIA_STORAGE_MB
  const tight = world({ env: { ...ENV_ON, MEDIA_STORAGE_MB: '1' } });
  await tight.upload(tight.photoBody({ files: [{ role: 'file', type: 'image/jpeg', size: 800000 }, { role: 'thumb', type: 'image/jpeg', size: 100000 }] }));
  const full = await tight.call('POST', 'media/upload', { body: tight.photoBody({ files: [{ role: 'file', type: 'image/jpeg', size: 40000 }, { role: 'thumb', type: 'image/jpeg', size: 20000 }] }) });
  assert.equal(full.status, 409);
  assert.equal(full.code, 'storage_full');
  assert.equal(full.data.storage.text, '1 MB of 1 MB');
  assert.equal(tight.store.rows.length, 1);
  // no limit: MEDIA_STORAGE_MB=0
  const open = world({ env: { ...ENV_ON, MEDIA_STORAGE_MB: '0' } });
  await open.upload(open.photoBody());
  assert.equal((await open.call('GET', 'media')).data.storage.limit_bytes, null);
});

// ---------------------------------------------------------------- the confirm check

test('confirm: each file must be in the store, at the size and type sent; otherwise nothing changes', async () => {
  const w = world();
  const r = await w.call('POST', 'media/upload', { body: w.photoBody() });
  const id = r.data.media.id;
  const [file, thumb] = r.data.uploads.map((u) => new URL(u.url).searchParams.get('pathname'));
  const tryIt = async () => w.call('POST', 'media/confirm', { body: { id } });

  let c = await tryIt();
  assert.equal(c.status, 409);
  assert.equal(c.code, 'upload_incomplete');
  assert.deepEqual(c.data.problem, { role: 'file', reason: 'missing' });

  w.blob.put(file, 400000, 'image/jpeg');
  c = await tryIt();
  assert.deepEqual(c.data.problem, { role: 'thumb', reason: 'missing' });

  w.blob.put(thumb, 39999, 'image/jpeg');
  c = await tryIt();
  assert.deepEqual(c.data.problem, { role: 'thumb', reason: 'size' });
  assert.match(c.message, /not the size/);

  w.blob.put(thumb, 40000, 'image/png');
  c = await tryIt();
  assert.deepEqual(c.data.problem, { role: 'thumb', reason: 'type' });

  w.blob.files.set(thumb, { size: 40000, type: 'image/jpeg', url: 'https://evil.example.com/x.jpg' });
  c = await tryIt();
  assert.deepEqual(c.data.problem, { role: 'thumb', reason: 'url' });
  assert.equal(w.store.rows[0].status, 'uploading', 'nothing changed');

  w.blob.put(thumb, 40000, 'image/jpeg; charset=binary');
  c = await tryIt();
  assert.equal(c.status, 200);
  assert.equal(c.data.media.status, 'ready');
  assert.equal(c.data.media.visible, false, 'ready and still hidden');
  assert.equal(c.data.media.url, STORE_HOST + file);
  assert.equal(c.data.media.event_position, 1);
  // again: no change, the store is not asked again
  const heads = w.blob.calls.head.length;
  c = await tryIt();
  assert.equal(c.data.changed, false);
  assert.equal(w.blob.calls.head.length, heads);
});

test('confirm: the store unreachable answers 502 and changes nothing', async () => {
  const w = world();
  const r = await w.call('POST', 'media/upload', { body: w.photoBody() });
  w.blob.sdk.refuse = true;
  const c = await w.call('POST', 'media/confirm', { body: { id: r.data.media.id } });
  assert.equal(c.status, 502);
  assert.equal(c.code, 'storage_unavailable');
  assert.equal(w.store.rows[0].status, 'uploading');
});

// ---------------------------------------------------------------- words, showing and places

test('update: a photo shows only with alt text, a video only with a caption; drafts go with Show', async () => {
  const w = world();
  const p = await w.upload(w.photoBody());
  const v = await w.upload(w.videoBody());
  let r = await w.call('POST', 'media/update', { body: { id: p.id, visible: true } });
  assert.equal(r.status, 409);
  assert.equal(r.code, 'alt_required');
  assert.equal(r.field, 'alt');
  r = await w.call('POST', 'media/update', { body: { id: v.id, visible: true } });
  assert.equal(r.code, 'caption_required');
  r = await w.call('POST', 'media/update', { as: 'staff', body: { id: p.id, alt: 'Runners at the line', caption: 'Start', visible: true } });
  assert.equal(r.status, 200);
  assert.equal(r.data.media.visible, true);
  assert.deepEqual(r.data.fields.sort(), ['alt', 'caption', 'visible']);
  // clearing the alt text of a shown photo is refused too
  r = await w.call('POST', 'media/update', { body: { id: p.id, alt: '' } });
  assert.equal(r.code, 'alt_required');
  // hiding keeps everything
  r = await w.call('POST', 'media/update', { body: { id: p.id, visible: false } });
  assert.equal(r.data.media.alt, 'Runners at the line');
});

test('update: limits and shapes are checked before the store is asked', async () => {
  const w = world();
  const p = await w.upload(w.photoBody());
  const bad = [
    { alt: 'x'.repeat(161) }, { caption: 'x'.repeat(81) }, { note: 'x'.repeat(121) }, { date_label: 'x'.repeat(31) },
    { credit: 'x'.repeat(61) }, { focus: '50%' }, { focus: '101% 2%' }, { visible: 'yes' }, { event: 'Not A Slug' },
    { uploaded_by: 'x' }, {},
  ];
  for (const b of bad) assert.equal((await w.call('POST', 'media/update', { body: { id: p.id, ...b } })).status, 400, JSON.stringify(b));
  const ok = await w.call('POST', 'media/update', { body: { id: p.id, alt: 'x'.repeat(160), caption: 'Line\r\nbreak', focus: '50% 24%' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.media.caption, 'Line break', 'one line');
});

test('update: an uploading item cannot be shown; a deleted one answers 404', async () => {
  const w = world();
  const r = await w.call('POST', 'media/upload', { body: w.photoBody() });
  let u = await w.call('POST', 'media/update', { body: { id: r.data.media.id, alt: 'A', visible: true } });
  assert.equal(u.code, 'not_ready');
  u = await w.call('POST', 'media/update', { body: { id: uuid(), alt: 'A' } });
  assert.equal(u.status, 404);
});

test('/api/media is cleared from the CDN when an item is shown, hidden, placed, moved, featured, deleted or edited while shown', async () => {
  const w = world();
  const p = await w.upload(w.photoBody());
  const q = await w.upload(w.photoBody());
  const v = await w.upload(w.videoBody());
  assert.deepEqual(w.cleared, [], 'uploaded and confirmed: still hidden, nothing on the site changes');
  await w.call('POST', 'media/update', { body: { id: p.id, caption: 'Start' } });
  assert.deepEqual(w.cleared, [], 'edited while hidden');
  await w.call('POST', 'media/update', { body: { id: p.id, alt: 'Runners at the line', visible: true } });
  assert.equal(w.cleared.length, 1, 'shown');
  await w.call('POST', 'media/update', { body: { id: p.id, caption: 'The start' } });
  assert.equal(w.cleared.length, 2, 'edited while shown');
  await w.call('POST', 'media/update', { body: { id: p.id, caption: 'The start' } });
  assert.equal(w.cleared.length, 2, 'no change: nothing to clear');
  await w.call('POST', 'media/place', { body: { list: 'event', event: 'sep12', ids: [v.id, q.id, p.id] } });
  assert.equal(w.cleared.length, 3, 'moved');
  await w.call('POST', 'media/place', { body: { list: 'home', ids: [p.id] } });
  assert.equal(w.cleared.length, 4, 'placed');
  await w.call('POST', 'media/feature', { body: { id: v.id, feature: 'reel' } });
  assert.equal(w.cleared.length, 5, 'featured');
  await w.call('POST', 'media/update', { body: { id: p.id, visible: false } });
  assert.equal(w.cleared.length, 6, 'hidden');
  await w.call('POST', 'media/delete', { body: { id: q.id } });
  assert.equal(w.cleared.length, 7, 'deleted');
  assert.ok(w.cleared.every((t) => t === 'media'));
});

test('place: an event takes its exact set in a new order; home takes up to four photos; the gallery any ready items', async () => {
  const w = world();
  const a = await w.upload(w.photoBody());
  const b = await w.upload(w.photoBody());
  const v = await w.upload(w.videoBody());
  // the recap video: first on the event
  let r = await w.call('POST', 'media/place', { as: 'staff', body: { list: 'event', event: 'sep12', ids: [v.id, a.id, b.id] } });
  assert.equal(r.status, 200);
  assert.deepEqual(w.store.rows.sort((x, y) => x.event_position - y.event_position).map((m) => m.id), [v.id, a.id, b.id]);
  r = await w.call('POST', 'media/place', { body: { list: 'event', event: 'sep12', ids: [a.id, b.id] } });
  assert.equal(r.code, 'list_changed');
  r = await w.call('POST', 'media/place', { body: { list: 'home', ids: [a.id, v.id] } });
  assert.equal(r.code, 'photos_only');
  r = await w.call('POST', 'media/place', { body: { list: 'home', ids: [a.id, b.id, uuid(), uuid(), uuid()] } });
  assert.equal(r.status, 400);
  r = await w.call('POST', 'media/place', { body: { list: 'home', ids: [b.id, a.id] } });
  assert.deepEqual(r.data.places.home, [b.id, a.id]);
  r = await w.call('POST', 'media/place', { body: { list: 'gallery', ids: [v.id, a.id] } });
  assert.deepEqual(r.data.places.gallery, [v.id, a.id]);
  // hidden items keep their places
  await w.call('POST', 'media/update', { body: { id: a.id, visible: false } });
  const s = (await w.call('GET', 'media')).data;
  assert.deepEqual(s.places.home, [b.id, a.id]);
  assert.deepEqual(s.places.gallery, [v.id, a.id]);
});

test('place (step 40): an event\'s flyers, for owners and staff; what is refused says why; the site hears of it at once', async () => {
  const w = world();
  const a = await w.upload(w.photoBody());
  const b = await w.upload(w.photoBody());
  const v = await w.upload(w.videoBody());
  const loose = await w.upload(w.photoBody({ event: null }));
  const set = (list, as = 'staff') => w.call('POST', 'media/place', { as, body: { list: 'flyers', event: 'sep12', ids: list } });
  let r = await set([b.id, a.id]);
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.changed, r.data.list, r.data.event, r.data.ids], [true, 'flyers', 'sep12', [b.id, a.id]]);
  assert.deepEqual(w.cleared, ['media']);
  const flyers = async () => (await w.call('GET', 'media')).data.items.filter((i) => i.flyer_position).sort((x, y) => x.flyer_position - y.flyer_position).map((i) => i.id);
  assert.deepEqual(await flyers(), [b.id, a.id]);
  assert.equal((await set([b.id, a.id])).data.changed, false);
  assert.equal(w.cleared.length, 1, 'nothing changed: nothing cleared');
  r = await set([v.id]);
  assert.deepEqual([r.status, r.code, r.message], [409, 'photos_only', 'Only a photo can be a flyer.']);
  r = await set([loose.id]);
  assert.deepEqual([r.status, r.code], [409, 'event_only']);
  assert.match(r.message, /A flyer is a photo on this event/);
  assert.equal((await set([uuid()])).status, 404);
  assert.equal((await set([a.id, b.id, uuid(), uuid()])).status, 400);
  assert.deepEqual(await flyers(), [b.id, a.id]);
  assert.equal((await set([], 'owner')).data.changed, true);
  assert.deepEqual(await flyers(), []);
});

test('until 0018 is applied, the flyer actions answer 503 flyers_not_ready and the rest works as before', async () => {
  const w = world();
  const a = await w.upload(w.photoBody());
  for (const code of ['PGRST202', '42883']) {
    w.store.mediaFlyers = async () => { throw Object.assign(new Error('Could not find the function'), { code }); };
    const r = await w.call('POST', 'media/place', { body: { list: 'flyers', event: 'sep12', ids: [a.id] } });
    assert.deepEqual([r.status, r.code, r.message], [503, 'flyers_not_ready', "Flyers aren't ready yet."]);
  }
  assert.deepEqual(w.cleared, []);
  assert.equal((await w.call('POST', 'media/place', { body: { list: 'event', event: 'sep12', ids: [a.id] } })).status, 200);
  // the old answer has no place in it: null, which is no flyer
  const old = mediaItemOf({ id: a.id, kind: 'photo', status: 'ready' }, null);
  assert.equal(old.flyer_position, null);
});

test('feature: only a ready video; one reel and one drone video, the next one takes the slot', async () => {
  const w = world();
  const p = await w.upload(w.photoBody());
  const v1 = await w.upload(w.videoBody());
  const v2 = await w.upload(w.videoBody({ event: null }));
  let r = await w.call('POST', 'media/feature', { body: { id: p.id, feature: 'reel' } });
  assert.equal(r.code, 'videos_only');
  r = await w.call('POST', 'media/feature', { body: { id: v1.id, feature: 'reel' } });
  assert.equal(r.data.places.reel, v1.id);
  r = await w.call('POST', 'media/feature', { as: 'staff', body: { id: v2.id, feature: 'reel' } });
  assert.equal(r.data.places.reel, v2.id);
  assert.equal(w.store.rows.filter((m) => m.feature === 'reel').length, 1);
  r = await w.call('POST', 'media/feature', { body: { id: v1.id, feature: 'drone' } });
  assert.deepEqual([r.data.places.reel, r.data.places.drone], [v2.id, v1.id]);
  r = await w.call('POST', 'media/feature', { body: { id: v1.id, feature: null } });
  assert.equal(r.data.places.drone, null);
  assert.equal((await w.call('POST', 'media/feature', { body: { id: v1.id, feature: 'hero' } })).status, 400);
});

// ---------------------------------------------------------------- deleting

test('delete: owners anything; staff only their own upload while it has never been shown; files first, then the row', async () => {
  const w = world();
  const mine = await w.upload(w.photoBody(), 'staff');
  const ownerS = await w.upload(w.photoBody());
  const site = w.store.addSite({ home_position: 1 });

  let r = await w.call('POST', 'media/delete', { as: 'staff', body: { id: ownerS.id } });
  assert.equal(r.status, 403);
  assert.match(r.message, /only their own uploads/);
  r = await w.call('POST', 'media/delete', { as: 'staff', body: { id: site.id } });
  assert.equal(r.status, 403);

  // shown once: staff can no longer delete it, even hidden again
  await w.call('POST', 'media/update', { as: 'staff', body: { id: mine.id, alt: 'A', visible: true } });
  await w.call('POST', 'media/update', { as: 'staff', body: { id: mine.id, visible: false } });
  r = await w.call('POST', 'media/delete', { as: 'staff', body: { id: mine.id } });
  assert.equal(r.status, 403);
  assert.match(r.message, /been on the site/);
  assert.deepEqual(w.blob.calls.del, [], 'nothing deleted from the store');

  // staff, own and never shown
  const fresh = await w.upload(w.photoBody(), 'staff');
  const row = w.store.rows.find((m) => m.id === fresh.id);
  r = await w.call('POST', 'media/delete', { as: 'staff', body: { id: fresh.id } });
  assert.equal(r.status, 200);
  assert.deepEqual(w.blob.calls.del.at(-1), [row.file_pathname, row.thumb_pathname]);
  // step 38: its optimized copies go too, by the addresses the pages gave the optimizer
  assert.deepEqual(w.copies, [[row.file_pathname, row.thumb_pathname].map((p) => 'https://abc123.public.blob.vercel-storage.com/' + p)]);
  assert.ok(!w.store.rows.some((m) => m.id === fresh.id));
  // again: already gone, still fine
  r = await w.call('POST', 'media/delete', { as: 'staff', body: { id: fresh.id } });
  assert.deepEqual([r.status, r.data.already], [200, true]);

  // owner: a seeded item has no files in the store; its home place comes free
  const dels = w.blob.calls.del.length;
  r = await w.call('POST', 'media/delete', { body: { id: site.id } });
  assert.equal(r.status, 200);
  assert.equal(w.blob.calls.del.length, dels);
  assert.equal(w.copies.length, 1, 'and no copies of a file in the store');
  assert.deepEqual(r.data.places.home, []);
  // if the copies cannot be cleared, the photo is still deleted, and the log has a code only
  w.deps.purgePhotos = async () => { throw Object.assign(new Error('for ' + mine.id), { code: 'purge_failed' }); };
  r = await w.call('POST', 'media/delete', { body: { id: mine.id } });
  assert.equal(r.status, 200);
  assert.equal(w.lines.filter((l) => l === 'admin: photo copies not cleared: purge_failed').length, 1);
});

test('delete: if the store refuses, the row stays and the answer says try again', async () => {
  const w = world();
  const p = await w.upload(w.photoBody());
  w.blob.sdk.refuse = true;
  const r = await w.call('POST', 'media/delete', { body: { id: p.id } });
  assert.equal(r.status, 502);
  assert.equal(r.code, 'storage_unavailable');
  assert.match(r.message, /try again/i);
  assert.ok(w.store.rows.some((m) => m.id === p.id));
  // with storage off, an item with files in the store cannot be deleted, a seeded one can
  const off = world({ env: {} });
  const site = off.store.addSite();
  const stored = off.store.addSite({ storage: 'blob', file_pathname: 'media/site/a.jpg', thumb_pathname: 'media/site/a-thumb.jpg' });
  const refused = await off.call('POST', 'media/delete', { body: { id: stored.id } });
  assert.deepEqual([refused.status, refused.code], [503, 'media_off']);
  assert.ok(off.store.rows.some((m) => m.id === stored.id), 'the row stays while its files cannot be deleted');
  assert.deepEqual(off.blob.calls.del, []);
  assert.equal((await off.call('POST', 'media/delete', { body: { id: site.id } })).status, 200);
});

test('clear: only uploads unfinished for more than 24 hours, files first', async () => {
  const w = world();
  const old = await w.call('POST', 'media/upload', { body: w.photoBody() });
  w.clock.t += 25 * HOUR;
  const recent = await w.call('POST', 'media/upload', { body: w.photoBody() });
  const done = await w.upload(w.photoBody());
  let s = (await w.call('GET', 'media')).data;
  assert.equal(s.unfinished, 1);
  const r = await w.call('POST', 'media/clear', { body: {} });
  assert.deepEqual([r.status, r.data.cleared], [200, 1]);
  const ids2 = w.store.rows.map((m) => m.id);
  assert.ok(!ids2.includes(old.data.media.id));
  assert.ok(ids2.includes(recent.data.media.id) && ids2.includes(done.id));
  assert.equal(w.blob.calls.del.length, 1);
  s = (await w.call('GET', 'media')).data;
  assert.equal(s.unfinished, 0);
  assert.deepEqual((await w.call('POST', 'media/clear', { body: {} })).data, { ok: true, cleared: 0 });
});

// ---------------------------------------------------------------- the screens

test('GET media: the Media tab and an event\'s Photos part, can_delete per person, the meter and the limits', async () => {
  const w = world();
  await w.upload(w.photoBody(), 'staff');
  await w.upload(w.photoBody({ event: null }));
  const all = (await w.call('GET', 'media', { as: 'staff' })).data;
  assert.equal(all.event, null);
  assert.equal(all.items.length, 2);
  assert.deepEqual(all.items.map((m) => [m.uploaded_by, m.can_delete]).sort(), [['Owner Test', false], ['Staff Test', true]]);
  assert.equal(all.permission, null);
  assert.equal(all.media.configured, true);
  assert.equal(all.limits.video_max_text, '100 MB');
  assert.equal(all.storage.text, '1 MB of 1,000 MB');
  assert.ok(!JSON.stringify(all).includes('SecretPart'));
  const ev = (await w.call('GET', 'media?event=sep12')).data;
  assert.equal(ev.event, 'sep12');
  assert.equal(ev.items.length, 1);
  assert.deepEqual(ev.permission.names, ['Pat Example']);
  assert.equal((await w.call('GET', 'media?event=nope')).status, 404);
  const off = world({ env: {} });
  assert.equal((await off.call('GET', 'media')).data.media.configured, false);
});

// ---------------------------------------------------------------- what is written down

test('no caption, alt text, file name, pathname or URL in a log line or an audit row', async () => {
  const w = world();
  const words = { caption: 'Sunset sprint finish', alt: 'Runners crossing the line at dusk', note: 'Secret note', credit: 'Photo by Pat Example', date_label: 'Sep 12, 2026' };
  const p = await w.upload(w.photoBody());
  const v = await w.upload(w.videoBody());
  await w.call('POST', 'media/update', { body: { id: p.id, ...words, visible: true } });
  await w.call('POST', 'media/update', { body: { id: v.id, caption: words.caption, visible: true } });
  await w.call('POST', 'media/place', { body: { list: 'home', ids: [p.id] } });
  await w.call('POST', 'media/feature', { body: { id: v.id, feature: 'drone' } });
  // a refused confirm logs its reason, never the file
  const bad = await w.call('POST', 'media/upload', { body: w.photoBody() });
  await w.call('POST', 'media/confirm', { body: { id: bad.data.media.id } });
  w.blob.sdk.refuse = true;
  await w.call('POST', 'media/delete', { body: { id: p.id } });
  const pathnames = w.store.rows.flatMap((m) => [m.file_pathname, m.thumb_pathname]);
  const banned = [...Object.values(words), ...pathnames, 'blob.vercel-storage.com', 'vercel.com/api/blob', 'SecretPart', 'example.com'];
  assert.ok(w.lines.some((l) => /media confirm refused: file missing/.test(l)), 'the refusal is logged by code');
  assert.ok(w.lines.some((l) => /blob delete failed: blob_unavailable/.test(l)));
  for (const line of w.lines) for (const b of banned) assert.ok(!line.includes(b), `log line holds ${b}: ${line}`);
  for (const row of w.store.auditRows) for (const b of banned) assert.ok(!JSON.stringify(row.details).includes(b), `audit ${row.action} holds ${b}`);
});
