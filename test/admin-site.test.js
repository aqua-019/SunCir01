// Step 11's portal routes for the site document, end to end with no network and no database: handleAdmin runs against
// a small in-memory Auth and an in-memory store that applies the rules of supabase/migrations/0010_site.sql (one draft,
// one published, updated_at as the guard, restore only with no draft). The database functions themselves are checked
// against Postgres in test/db/site.test.js. The cache purge is a stand-in that records its calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { defaultDocument } from '../lib/site/default.js';
import { countChanges, docBytes } from '../lib/site/schema.js';
import { SITE_BODY_BYTES, PUBLISH_ON_PREVIEW } from '../lib/site/versions.js';
import { MAX_DOC_BYTES } from '../lib/site/spec.js';

const SITE = 'https://suncirc-git-step-11-site-document.vercel.app';
const START = Date.parse('2026-12-12T17:00:00Z');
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

// ---------------------------------------------------------------- a store with the 0010 rules

function makeStore(clock) {
  const staff = [];
  const versions = [];
  const auditRows = [];
  const raise = (code, details) => { throw Object.assign(new Error(code), { code: 'P0001', message: code, details }); };
  let tick = 0;
  const stamp = () => new Date(clock.now() + ++tick).toISOString();
  const actor = (id) => staff.find((x) => x.id === id && x.active) || raise('not_on_team');
  const nameOf = (id) => staff.find((s) => s.id === id)?.display_name ?? null;
  const json = (v, withDoc) => {
    const out = {
      id: v.id, number: v.number, status: v.status, schema: v.schema, note: v.note,
      based_on: v.based_on, based_on_number: versions.find((x) => x.id === v.based_on)?.number ?? null,
      created_at: v.created_at, created_by: nameOf(v.created_by), updated_at: v.updated_at, updated_by: nameOf(v.updated_by),
      published_at: v.published_at, published_by: nameOf(v.published_by), bytes: docBytes(v.doc),
    };
    if (withDoc) out.doc = structuredClone(v.doc);
    return out;
  };
  const of = (status) => versions.find((v) => v.status === status) || null;
  const audit = (staffId, action, details) => auditRows.push({ staffId, action, details });
  const check = (doc) => {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) raise('invalid_document', 'not_object');
    if (docBytes(doc) > MAX_DOC_BYTES) raise('invalid_document', 'too_large');
  };
  const insert = (actorId, doc, basedOn, note) => {
    const at = stamp();
    const v = {
      id: uuid(), number: versions.length + 1, status: 'draft', schema: doc.schema, doc: structuredClone(doc), note,
      based_on: basedOn, created_at: at, created_by: actorId, updated_at: at, updated_by: actorId, published_at: null, published_by: null,
    };
    versions.push(v);
    return v;
  };
  const mediaRows = [];
  const mediaPlaces = { home: [], gallery: [], reel: null, drone: null };
  return {
    staff, versions, auditRows, mediaRows, mediaPlaces,
    // admin_audit, for the rows a route writes itself (site/preview-link).
    async audit(staffId, action, targetType, targetId, details) { auditRows.push({ staffId, action, targetType, targetId, details }); },
    async media() { return { items: structuredClone(mediaRows), places: structuredClone(mediaPlaces) }; },
    // media/update and media/delete, as far as step 13's purge needs them
    async mediaUpdate(staffId, id, fields) {
      const m = mediaRows.find((x) => x.id === id) || raise('media_not_found');
      Object.assign(m, fields);
      return { changed: true, fields: Object.keys(fields), media: structuredClone(m) };
    },
    async mediaDeletable() { return { pathnames: [] }; },
    async mediaDelete(staffId, id) {
      const i = mediaRows.findIndex((x) => x.id === id);
      if (i < 0) raise('media_not_found');
      mediaRows.splice(i, 1);
      return { places: structuredClone(mediaPlaces) };
    },
    addStaff(user, name, role) {
      const row = { id: uuid(), user_id: user.id, email: user.email, display_name: name, role, active: true, must_change_password: false, last_seen_at: null };
      staff.push(row);
      return row;
    },
    async staffByUserId(userId) { const s = staff.find((x) => x.user_id === userId); return s ? { ...s } : null; },
    async seen() {},
    async site() {
      const d = of('draft');
      const p = of('published');
      return { draft: d && json(d, true), published: p && json(p, true), versions: [...versions].reverse().slice(0, 50).map((v) => json(v, false)) };
    },
    async siteVersion(id) {
      const v = versions.find((x) => x.id === id) || raise('site_version_not_found');
      return json(v, true);
    },
    async siteSave(actorId, { doc, updatedAt, note }) {
      actor(actorId);
      check(doc);
      const d = of('draft');
      const p = of('published');
      if (!d) {
        if (updatedAt != null) return { saved: false, changed_elsewhere: true, draft: null };
        const v = insert(actorId, doc, p?.id ?? null, note);
        audit(actorId, 'site_draft_saved', { version: v.number, based_on: p?.number ?? null, new_draft: true, changed_keys: countChanges(p?.doc ?? null, doc) });
        return { saved: true, created: true, draft: json(v, true) };
      }
      if (updatedAt == null || Date.parse(updatedAt) !== Date.parse(d.updated_at)) return { saved: false, changed_elsewhere: true, draft: json(d, true) };
      const before = d.doc;
      Object.assign(d, { doc: structuredClone(doc), schema: doc.schema, note: note ?? d.note, updated_at: stamp(), updated_by: actorId });
      audit(actorId, 'site_draft_saved', { version: d.number, new_draft: false, changed_keys: countChanges(before, doc) });
      return { saved: true, created: false, draft: json(d, true) };
    },
    async sitePublish(actorId, { id, updatedAt }) {
      actor(actorId);
      const v = versions.find((x) => x.id === id) || raise('site_version_not_found');
      if (v.status !== 'draft' || Date.parse(updatedAt) !== Date.parse(v.updated_at)) return { published: false, changed_elsewhere: true, draft: of('draft') && json(of('draft'), true) };
      const p = of('published');
      if (p) p.status = 'archived';
      Object.assign(v, { status: 'published', published_at: stamp(), published_by: actorId });
      audit(actorId, 'site_published', { version: v.number, previous: p?.number ?? null, changed_keys: countChanges(p?.doc ?? null, v.doc) });
      return { published: true, version: json(v, false), previous: p?.number ?? null };
    },
    async siteDiscard(actorId, { id, updatedAt }) {
      actor(actorId);
      const v = versions.find((x) => x.id === id) || raise('site_version_not_found');
      if (v.status !== 'draft' || Date.parse(updatedAt) !== Date.parse(v.updated_at)) return { discarded: false, changed_elsewhere: true, draft: of('draft') && json(of('draft'), true) };
      v.status = 'archived';
      audit(actorId, 'site_discarded', { version: v.number });
      return { discarded: true, version: json(v, false) };
    },
    async siteRestore(actorId, id) {
      actor(actorId);
      const src = versions.find((x) => x.id === id) || raise('site_version_not_found');
      if (of('draft')) raise('draft_exists');
      const p = of('published');
      const v = insert(actorId, src.doc, src.id, null);
      audit(actorId, 'site_restored', { version: v.number, from: src.number, changed_keys: countChanges(p?.doc ?? null, src.doc) });
      return { restored: true, draft: json(v, true) };
    },
  };
}

function world({ env = {}, purge } = {}) {
  const clock = { t: START, now() { return this.t; } };
  const auth = makeAuth();
  const store = makeStore(clock);
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const purged = [];
  const deps = {
    auth, store, env, log: { info: say, warn: say, error: say },
    limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }), now: () => clock.now(), pick: undefined,
    purgeSite: purge || (async () => { purged.push('site'); }),
    purgeTag: async (tag) => { purged.push(tag); },
  };
  const ownerUser = auth.addUser('owner@example.com');
  const staffUser = auth.addUser('staff@example.com');
  const owner = store.addStaff(ownerUser, 'Owner Test', 'owner');
  const staffer = store.addStaff(staffUser, 'Staff Test', 'staff');
  async function raw(method, route, { body, as = 'owner', text } = {}) {
    const [name, query] = route.split('?');
    const h = new Headers();
    if (as) h.set('cookie', `${ACCESS_COOKIE}=${encodeURIComponent(as === 'owner' ? ownerUser.token : staffUser.token)}`);
    if (method === 'POST') { h.set('origin', SITE); h.set('content-type', 'application/json'); }
    const url = `${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`;
    return handleAdmin(new Request(url, { method, headers: h, body: method === 'POST' ? (text ?? JSON.stringify(body ?? {})) : undefined }), deps);
  }
  async function call(method, route, opts) {
    const res = await raw(method, route, opts);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const data = JSON.parse(await res.text());
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, field: data?.error?.field };
  }
  return { clock, store, owner, staffer, lines, purged, deps, call, raw };
}

const withHero = (title) => {
  const doc = defaultDocument();
  doc.words['hero.title'] = title;
  return doc;
};

// ---------------------------------------------------------------- the route table

test('the six site routes are for owners and staff, signed in, and only site/draft reads a large body', () => {
  const keys = ['GET site', 'GET site/version', 'POST site/draft', 'POST site/publish', 'POST site/discard', 'POST site/restore'];
  for (const k of keys) {
    assert.ok(ROUTES[k], k);
    assert.equal(ROUTES[k].access, 'signed_in', k);
    assert.deepEqual([...ROUTES[k].roles].sort(), ['owner', 'staff'], k);
    assert.ok(!ROUTES[k].duringPasswordChange, k);
  }
  assert.equal(ROUTES['POST site/draft'].maxBody, SITE_BODY_BYTES);
  assert.ok(SITE_BODY_BYTES > MAX_DOC_BYTES);
  for (const k of keys.filter((x) => x !== 'POST site/draft')) assert.equal(ROUTES[k].maxBody, undefined, k);
});

test('GET site answers the versions, the spec, the default document and whether publishing is allowed here', async () => {
  const w = world();
  const r = await w.call('GET', 'site', { as: 'staff' });
  assert.equal(r.status, 200);
  assert.equal(r.data.draft, null);
  assert.equal(r.data.published, null);
  assert.deepEqual(r.data.versions, []);
  assert.deepEqual(r.data.default, defaultDocument());
  assert.equal(r.data.spec.schema, 4);
  assert.ok(r.data.spec.words['hero.title'], 'the spec names every word');
  assert.equal(r.data.publish_here, true);
  const p = await world({ env: { VERCEL_ENV: 'preview' } }).call('GET', 'site');
  assert.equal(p.data.publish_here, false);
});

test('signed out is refused, and a staff member can do everything an owner can here', async () => {
  const w = world();
  const out = await w.call('GET', 'site', { as: null });
  assert.equal(out.status, 401);
  const saved = await w.call('POST', 'site/draft', { as: 'staff', body: { doc: withHero('Staff line'), updated_at: null } });
  assert.equal(saved.status, 200, saved.message);
  assert.equal(saved.data.draft.created_by, 'Staff Test');
  const pub = await w.call('POST', 'site/publish', { as: 'staff', body: { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at } });
  assert.equal(pub.status, 200, pub.message);
  assert.equal(pub.data.published.published_by, 'Staff Test');
});

// ---------------------------------------------------------------- drafts

test('site/draft saves a new draft, then changes it with the updated_at it loaded', async () => {
  const w = world();
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('First line'), updated_at: null, note: '  New hero  ' } });
  assert.equal(a.status, 200, a.message);
  assert.equal(a.data.created, true);
  assert.equal(a.data.draft.status, 'draft');
  assert.equal(a.data.draft.number, 1);
  assert.equal(a.data.draft.note, 'New hero');
  assert.equal(a.data.draft.doc.words['hero.title'], 'First line');
  const b = await w.call('POST', 'site/draft', { body: { doc: withHero('Second line'), updated_at: a.data.draft.updated_at } });
  assert.equal(b.status, 200, b.message);
  assert.equal(b.data.created, false);
  assert.equal(b.data.draft.id, a.data.draft.id);
  assert.equal(b.data.draft.doc.words['hero.title'], 'Second line');
  assert.notEqual(b.data.draft.updated_at, a.data.draft.updated_at);
  assert.deepEqual(w.store.auditRows.map((x) => x.action), ['site_draft_saved', 'site_draft_saved']);
});

test('site/draft with a stale updated_at, or none while a draft exists, is changed_elsewhere and saves nothing', async () => {
  const w = world();
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('One'), updated_at: null } });
  const b = await w.call('POST', 'site/draft', { body: { doc: withHero('Two'), updated_at: a.data.draft.updated_at } });
  const stale = await w.call('POST', 'site/draft', { as: 'staff', body: { doc: withHero('Three'), updated_at: a.data.draft.updated_at } });
  assert.equal(stale.status, 409);
  assert.equal(stale.code, 'changed_elsewhere');
  assert.equal(stale.data.draft.doc.words['hero.title'], 'Two', 'the draft as it is now');
  const none = await w.call('POST', 'site/draft', { as: 'staff', body: { doc: withHero('Four'), updated_at: null } });
  assert.equal(none.status, 409);
  assert.equal(none.code, 'changed_elsewhere');
  assert.equal(w.store.versions.length, 1);
  assert.equal(w.store.versions[0].doc.words['hero.title'], 'Two');
  assert.equal(b.status, 200);
});

test('site/draft refuses a document that does not validate, with every error, and saves nothing', async () => {
  const w = world();
  const doc = defaultDocument();
  doc.words['hero.title'] = 'x'.repeat(500);
  doc.words['not.a.key'] = 'Hello';
  delete doc.words['contact.cancel'];
  doc.nav.links[0].target = 'javascript:alert(1)';
  const r = await w.call('POST', 'site/draft', { body: { doc, updated_at: null } });
  assert.equal(r.status, 400);
  assert.equal(r.code, 'invalid_document');
  assert.equal(r.field, 'doc');
  const codes = new Set(r.data.errors.map((e) => e.code));
  assert.ok(r.data.errors.length >= 4, JSON.stringify(r.data.errors));
  for (const e of r.data.errors) {
    assert.equal(typeof e.path, 'string');
    assert.equal(typeof e.code, 'string');
    assert.equal(typeof e.message, 'string');
  }
  assert.ok(codes.has('too_long'), [...codes].join());
  assert.ok(codes.has('unknown_key'), [...codes].join());
  assert.ok(codes.has('missing_key'), [...codes].join());
  assert.ok(codes.has('bad_link'), [...codes].join());
  assert.equal(w.store.versions.length, 0);
  assert.equal(w.store.auditRows.length, 0);
});

test('site/draft: script, an attribute break and javascript: are either refused or kept as plain text', async () => {
  const w = world();
  // in a word they are text: allowed, and drawn escaped (test/site-render.test.js and test/site-page.test.js)
  const doc = withHero('<script>alert(1)</script> "onmouseover=alert(1) <b>bold</b>');
  const r = await w.call('POST', 'site/draft', { body: { doc, updated_at: null } });
  assert.equal(r.status, 200, r.message);
  assert.equal(r.data.draft.doc.words['hero.title'], '<script>alert(1)</script> "onmouseover=alert(1) <b>bold</b>');
  // as a link target it is refused
  const bad = defaultDocument();
  bad.footer.columns[0].links[0].target = 'javascript:alert(1)';
  const b = await w.call('POST', 'site/draft', { body: { doc: bad, updated_at: r.data.draft.updated_at } });
  assert.equal(b.status, 400);
  assert.equal(b.code, 'invalid_document');
  assert.ok(b.data.errors.some((e) => e.code === 'bad_link' && e.path === '/footer/columns/0/links/0/target'), JSON.stringify(b.data.errors));
});

test('site/draft reads a body up to the document limit and refuses a larger one before reading it', async () => {
  const w = world();
  const big = await w.call('POST', 'site/draft', { text: JSON.stringify({ doc: { pad: 'x'.repeat(SITE_BODY_BYTES) }, updated_at: null }) });
  assert.equal(big.status, 413);
  assert.equal(big.code, 'too_large');
  // a body over the usual 10 KB passes the reader and reaches the validator
  const doc = defaultDocument();
  assert.ok(JSON.stringify({ doc }).length > 10 * 1024);
  const ok = await w.call('POST', 'site/draft', { body: { doc, updated_at: null } });
  assert.equal(ok.status, 200, ok.message);
  // and the other site routes keep the 10 KB limit
  const other = await w.call('POST', 'site/restore', { text: JSON.stringify({ id: uuid(), pad: 'x'.repeat(11 * 1024) }) });
  assert.equal(other.status, 413);
});

test('site/draft refuses a bad request plainly', async () => {
  const w = world();
  const noDoc = await w.call('POST', 'site/draft', { body: { updated_at: null } });
  assert.equal(noDoc.status, 400);
  assert.equal(noDoc.field, 'doc');
  const badAt = await w.call('POST', 'site/draft', { body: { doc: defaultDocument(), updated_at: 'yesterday' } });
  assert.equal(badAt.status, 400);
  assert.equal(badAt.field, 'updated_at');
  const longNote = await w.call('POST', 'site/draft', { body: { doc: defaultDocument(), updated_at: null, note: 'x'.repeat(121) } });
  assert.equal(longNote.status, 400);
  assert.equal(longNote.field, 'note');
  const twoLines = await w.call('POST', 'site/draft', { body: { doc: defaultDocument(), updated_at: null, note: 'a\nb' } });
  assert.equal(twoLines.status, 400);
  assert.equal(twoLines.field, 'note');
  assert.equal(w.store.versions.length, 0);
});

// ---------------------------------------------------------------- publish

test('site/publish publishes the draft and clears the site tag', async () => {
  const w = world();
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('Published line'), updated_at: null } });
  const p = await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  assert.equal(p.status, 200, p.message);
  assert.equal(p.data.published.status, 'published');
  assert.equal(p.data.published.number, 1);
  assert.equal(p.data.previous, null);
  assert.equal(p.data.cache, 'cleared');
  assert.deepEqual(w.purged, ['site']);
  const s = await w.call('GET', 'site');
  assert.equal(s.data.draft, null);
  assert.equal(s.data.published.doc.words['hero.title'], 'Published line');
  // a second publish of the same id changes nothing and clears nothing
  const again = await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  assert.equal(again.status, 409);
  assert.equal(again.code, 'changed_elsewhere');
  assert.deepEqual(w.purged, ['site']);
});

test('site/publish with a stale updated_at is changed_elsewhere and publishes nothing', async () => {
  const w = world();
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('One'), updated_at: null } });
  const b = await w.call('POST', 'site/draft', { as: 'staff', body: { doc: withHero('Two'), updated_at: a.data.draft.updated_at } });
  const p = await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  assert.equal(p.status, 409);
  assert.equal(p.code, 'changed_elsewhere');
  assert.equal(p.data.draft.doc.words['hero.title'], 'Two');
  assert.equal(w.store.versions.filter((v) => v.status === 'published').length, 0);
  assert.deepEqual(w.purged, []);
  assert.equal(b.status, 200);
});

test('site/publish when clearing the cache fails: the publish stands, the answer says not_cleared, a code is logged', async () => {
  const w = world({ purge: async () => { throw Object.assign(new Error('purge rate limited'), { code: 'purge_429' }); } });
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('Still live'), updated_at: null } });
  const p = await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  assert.equal(p.status, 200, p.message);
  assert.equal(p.data.cache, 'not_cleared');
  assert.equal(w.store.versions[0].status, 'published');
  assert.deepEqual(w.lines.filter((l) => !/^admin: (GET|POST) /.test(l)), ['admin: site cache not cleared: purge_429']);
  assert.ok(!w.lines.join(' ').includes('Still live'));
});

test('site/publish on a preview deployment is refused, and drafts still save there', async () => {
  const w = world({ env: { VERCEL_ENV: 'preview' } });
  const a = await w.call('POST', 'site/draft', { as: 'staff', body: { doc: withHero('Preview line'), updated_at: null } });
  assert.equal(a.status, 200, a.message);
  const p = await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  assert.equal(p.status, 409);
  assert.equal(p.code, 'publish_on_live_site');
  assert.equal(p.message, PUBLISH_ON_PREVIEW);
  assert.equal(p.message, "Previews share the live database. Publish from the live site's portal.");
  assert.equal(w.store.versions[0].status, 'draft');
  assert.deepEqual(w.purged, []);
  // production and local are allowed
  for (const env of [{ VERCEL_ENV: 'production' }, {}]) assert.equal((await world({ env }).call('GET', 'site')).data.publish_here, true);
});

test('site/publish validates the draft again: one saved before a rule tightened is refused', async () => {
  const w = world();
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('Fine'), updated_at: null } });
  w.store.versions[0].doc.words['hero.title'] = 'line one\n\n\nline two'.repeat(80); // as if written another way
  const p = await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  assert.equal(p.status, 400);
  assert.equal(p.code, 'invalid_document');
  assert.ok(p.data.errors.some((e) => e.path === '/words/hero.title'), JSON.stringify(p.data.errors));
  assert.equal(w.store.versions[0].status, 'draft');
  assert.deepEqual(w.purged, []);
});

test('site/publish and site/discard of a version that is not there answer 404', async () => {
  const w = world();
  const at = new Date(START).toISOString();
  for (const route of ['site/publish', 'site/discard']) {
    const r = await w.call('POST', route, { body: { id: uuid(), updated_at: at } });
    assert.equal(r.status, 404, route);
    assert.equal(r.code, 'not_found', route);
  }
  const v = await w.call('GET', `site/version?id=${uuid()}`);
  assert.equal(v.status, 404);
  const bad = await w.call('GET', 'site/version?id=nope');
  assert.equal(bad.status, 400);
  const noAt = await w.call('POST', 'site/publish', { body: { id: uuid() } });
  assert.equal(noAt.status, 400);
  assert.equal(noAt.field, 'updated_at');
});

// ---------------------------------------------------------------- discard and restore

test('site/discard puts the draft away and keeps it as a version', async () => {
  const w = world();
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('Gone'), updated_at: null } });
  const d = await w.call('POST', 'site/discard', { as: 'staff', body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  assert.equal(d.status, 200, d.message);
  assert.equal(d.data.discarded.status, 'archived');
  const s = await w.call('GET', 'site');
  assert.equal(s.data.draft, null);
  assert.equal(s.data.versions.length, 1);
  assert.equal(s.data.versions[0].doc, undefined, 'the list carries no documents');
  const v = await w.call('GET', `site/version?id=${a.data.draft.id}`);
  assert.equal(v.data.version.doc.words['hero.title'], 'Gone');
});

test('site/restore makes a new draft from an old version, refused while a draft exists', async () => {
  const w = world();
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('Version one'), updated_at: null } });
  await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  const b = await w.call('POST', 'site/draft', { body: { doc: withHero('Version two'), updated_at: null } });
  await w.call('POST', 'site/publish', { body: { id: b.data.draft.id, updated_at: b.data.draft.updated_at } });
  const c = await w.call('POST', 'site/draft', { body: { doc: withHero('Unfinished'), updated_at: null } });

  const refused = await w.call('POST', 'site/restore', { as: 'staff', body: { id: a.data.draft.id } });
  assert.equal(refused.status, 409);
  assert.equal(refused.code, 'draft_exists');

  await w.call('POST', 'site/discard', { body: { id: c.data.draft.id, updated_at: c.data.draft.updated_at } });
  const r = await w.call('POST', 'site/restore', { as: 'staff', body: { id: a.data.draft.id } });
  assert.equal(r.status, 200, r.message);
  assert.equal(r.data.draft.status, 'draft');
  assert.equal(r.data.draft.number, 4);
  assert.equal(r.data.draft.based_on, a.data.draft.id);
  assert.equal(r.data.draft.based_on_number, 1);
  assert.equal(r.data.draft.doc.words['hero.title'], 'Version one');
  const p = await w.call('POST', 'site/publish', { body: { id: r.data.draft.id, updated_at: r.data.draft.updated_at } });
  assert.equal(p.status, 200);
  assert.equal(p.data.previous, 2);
  const s = await w.call('GET', 'site');
  assert.equal(s.data.published.doc.words['hero.title'], 'Version one');
  assert.deepEqual(s.data.versions.map((v) => [v.number, v.status]), [[4, 'published'], [3, 'archived'], [2, 'archived'], [1, 'archived']]);
});

test('audit rows and logs carry version numbers and counts, never words', async () => {
  const w = world();
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('Secret words here'), updated_at: null, note: 'A private note' } });
  await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  const text = JSON.stringify(w.store.auditRows) + w.lines.join('\n');
  assert.ok(!text.includes('Secret'), text);
  assert.ok(!text.includes('private'), text);
  for (const row of w.store.auditRows) {
    for (const v of Object.values(row.details)) assert.ok(v === null || typeof v === 'number' || typeof v === 'boolean', `${row.action}: ${v}`);
  }
  assert.deepEqual(w.store.auditRows.map((x) => x.action), ['site_draft_saved', 'site_published']);
});

test('a database error is a plain 500 with only its code logged', async () => {
  const w = world();
  w.store.site = async () => { throw Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' }); };
  const r = await w.call('GET', 'site');
  assert.equal(r.status, 500);
  assert.equal(r.code, 'unavailable');
  assert.deepEqual(w.lines.filter((l) => !/^admin: (GET|POST) /.test(l)), ['admin: database error during site: ECONNREFUSED']);
});

// ---------------------------------------------------------------- step 12: preview links and the photo picker

const SECRET_ENV = { SUPABASE_SECRET_KEY: 'sb_secret_for_the_tests_only' };

test('site/preview-link and site/media are for owners and staff, signed in', () => {
  for (const k of ['POST site/preview-link', 'GET site/media']) {
    assert.ok(ROUTES[k], k);
    assert.equal(ROUTES[k].access, 'signed_in', k);
    assert.deepEqual([...ROUTES[k].roles].sort(), ['owner', 'staff'], k);
    assert.equal(ROUTES[k].maxBody, undefined, k);
  }
});

test('site/preview-link answers a link to that version on this site, for 2 hours (frame) or 24 (share)', async () => {
  const w = world({ env: SECRET_ENV });
  const d = await w.call('POST', 'site/draft', { as: 'staff', body: { doc: withHero('Linked line'), updated_at: null } });
  for (const [kind, page, path, hours] of [['share', undefined, '/?preview=', 24], ['frame', 'home', '/?preview=', 2],
    ['share', 'gallery', '/gallery?preview=', 24], ['share', 'pay', '/pay?preview=', 24], ['frame', 'pay', '/api/page?p=pay&preview=', 2]]) {
    const r = await w.call('POST', 'site/preview-link', { as: 'staff', body: { id: d.data.draft.id, kind, page } });
    assert.equal(r.status, 200, r.message);
    assert.ok(r.data.url.startsWith(SITE + path), r.data.url);
    const token = new URL(r.data.url).searchParams.get('preview');
    assert.match(token, new RegExp(`^v1\\.${d.data.draft.id}\\.\\d+\\.[A-Za-z0-9_-]{43}$`));
    assert.equal(Date.parse(r.data.expires_at) - START, hours * 3600 * 1000);
  }
});

test('site/preview-link writes one audit row with the version number and the kind, never the token or the address', async () => {
  const w = world({ env: SECRET_ENV });
  const d = await w.call('POST', 'site/draft', { body: { doc: withHero('Audited line'), updated_at: null } });
  const before = w.store.auditRows.length;
  const r = await w.call('POST', 'site/preview-link', { as: 'staff', body: { id: d.data.draft.id, kind: 'share' } });
  assert.equal(r.status, 200, r.message);
  const rows = w.store.auditRows.slice(before);
  assert.deepEqual(rows, [{ staffId: w.staffer.id, action: 'site_preview_link', targetType: 'site_version', targetId: d.data.draft.id, details: { version: 1, kind: 'share' } }]);
  const token = new URL(r.data.url).searchParams.get('preview');
  const text = JSON.stringify(w.store.auditRows) + w.lines.join('\n');
  assert.ok(!text.includes(token), 'no token');
  assert.ok(!text.includes(token.split('.')[3]), 'no signature');
  assert.ok(!text.includes('preview='), 'no address');
});

test('site/preview-link refuses a bad request, a version that is not there, and answers 503 with no secret key', async () => {
  const w = world({ env: SECRET_ENV });
  const d = await w.call('POST', 'site/draft', { body: { doc: withHero('A line'), updated_at: null } });
  const bad = [
    [{ id: 'nope', kind: 'share' }, 'id'],
    [{ id: d.data.draft.id, kind: 'forever' }, 'kind'],
    [{ id: d.data.draft.id }, 'kind'],
    [{ id: d.data.draft.id, kind: 'share', page: 'admin' }, 'page'],
  ];
  for (const [body, field] of bad) {
    const r = await w.call('POST', 'site/preview-link', { body });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.field, field, JSON.stringify(body));
  }
  const gone = await w.call('POST', 'site/preview-link', { body: { id: '00000000-0000-4000-8000-999999999999', kind: 'share' } });
  assert.equal(gone.status, 404);
  const off = world();
  const d2 = await off.call('POST', 'site/draft', { body: { doc: withHero('A line'), updated_at: null } });
  const r = await off.call('POST', 'site/preview-link', { body: { id: d2.data.draft.id, kind: 'share' } });
  assert.equal(r.status, 503);
  assert.equal(r.code, 'preview_off');
  assert.equal(off.store.auditRows.filter((x) => x.action === 'site_preview_link').length, 0, 'nothing recorded for a link not made');
  const out = await w.call('POST', 'site/preview-link', { as: null, body: { id: d.data.draft.id, kind: 'share' } });
  assert.equal(out.status, 401);
});

test('site/media answers the ready, shown photos and what the site\'s places show: only what a picker needs', async () => {
  const w = world();
  const id = (n) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
  const row = (n, over) => ({
    id: id(n), kind: 'photo', status: 'ready', visible: true, storage: 'blob', event: 'dec19', event_name: 'December Circuit', event_date: '2026-12-19',
    url: `https://abc.public.blob.vercel-storage.com/media/dec19/${n}.jpg`, thumb_url: `https://abc.public.blob.vercel-storage.com/media/dec19/${n}-thumb.jpg`,
    file_type: 'image/jpeg', bytes: 123456, width: 2048, height: 1365, alt: `Alt ${n}`, caption: `Caption ${n}`, note: 'A private note',
    credit: 'Photographer Name', uploaded_by: 'Uploader Name', uploaded_by_id: w.staffer.id, changed_by: 'Changer Name', created_at: '2026-12-01T00:00:00Z',
    file_pathname: `media/dec19/${n}.jpg`, ...over,
  });
  w.store.mediaRows.push(row(1), row(2, { visible: false }), row(3, { status: 'uploading' }),
    row(4, { kind: 'video', url: 'https://abc.public.blob.vercel-storage.com/media/dec19/4.mp4', caption: 'The reel' }), row(5));
  Object.assign(w.store.mediaPlaces, { home: [id(1), id(5), id(3)], gallery: [id(1), id(2), id(5)], reel: id(4), drone: null });
  const r = await w.call('GET', 'site/media', { as: 'staff' });
  assert.equal(r.status, 200, r.message);
  assert.deepEqual(r.data.photos.map((p) => p.id), [id(1), id(5)], 'ready and shown photos only');
  assert.deepEqual(Object.keys(r.data.photos[0]).sort(), ['alt', 'caption', 'event_date', 'event_name', 'id', 'kind', 'thumb_url', 'url', 'visible']);
  assert.deepEqual(r.data.showing.home.map((p) => p && p.id), [id(1), id(5), null, null], 'an unfinished upload is not shown');
  assert.equal(r.data.showing.reel.id, id(4));
  assert.equal(r.data.showing.reel.url, null, 'a video\'s own file is not needed');
  assert.equal(r.data.showing.drone, null);
  assert.equal(r.data.showing.gallery, 2, 'hidden items are not counted');
  assert.deepEqual(r.data.media, { configured: false });
  const text = JSON.stringify(r.data);
  for (const word of ['Uploader', 'Changer', 'Photographer', 'private', 'pathname', 'bytes', 'uploaded', 'can_delete', 'status']) assert.ok(!text.includes(word), word);
  const on = world({ env: { BLOB_STORE_ID: 'store_abc123' } });
  assert.deepEqual((await on.call('GET', 'site/media')).data.media, { configured: true });
  assert.equal((await w.call('GET', 'site/media', { as: null })).status, 401);
});

// ---------------------------------------------------------------- step 13

const V1_DOC = () => {
  const doc = defaultDocument();
  doc.schema = 1;
  doc.sections = doc.sections.map((x) => ({ id: x.id, type: x.type, visible: x.type !== 'reel' }));
  delete doc.nav.banner;
  return doc;
};
const PHOTO = '11111111-1111-4111-8111-000000000077';
const photoRow = (over = {}) => ({
  id: PHOTO, kind: 'photo', status: 'ready', visible: true, storage: 'blob', event: null, event_name: null, event_date: null,
  url: 'https://abc.public.blob.vercel-storage.com/media/site/77.jpg', thumb_url: 'https://abc.public.blob.vercel-storage.com/media/site/77-thumb.jpg',
  file_type: 'image/jpeg', bytes: 1000, width: 800, height: 600, alt: 'Alt', caption: 'Caption', created_at: '2026-12-01T00:00:00Z', ...over,
});
const withStory = (photo = PHOTO) => {
  const doc = defaultDocument();
  doc.sections.splice(2, 0, { id: 'text-image-1', type: 'text_image', show: 'all', layout: 'right', content: { kicker: '', heading: 'Our story', body: 'Words.', photo, caption: '' } });
  return doc;
};

test('GET site and GET site/version answer every document upgraded to schema 4; restoring a schema 1 version does too', async () => {
  const w = world();
  const saved = await w.call('POST', 'site/draft', { body: { doc: withHero('Before'), updated_at: null } });
  assert.equal(saved.status, 200, saved.message);
  // a version saved before step 13, as production's version 1 is
  w.store.versions[0].doc = V1_DOC();
  w.store.versions[0].schema = 1;
  const g = await w.call('GET', 'site');
  assert.equal(g.data.draft.doc.schema, 4);
  assert.deepEqual(g.data.draft.doc.theme, { id: 'start-line', motion: true, water: true, sound: true });
  assert.equal(g.data.draft.schema, 1, 'the row says how it is stored');
  assert.equal(g.data.draft.doc.sections.find((x) => x.type === 'reel').show, 'none');
  assert.deepEqual(g.data.draft.doc.nav.banner, { on: false, words: '', tone: 'gold', starts: null, ends: null });
  const one = await w.call('GET', `site/version?id=${w.store.versions[0].id}`);
  assert.equal(one.data.version.doc.schema, 4);
  const pub = await w.call('POST', 'site/publish', { body: { id: g.data.draft.id, updated_at: g.data.draft.updated_at } });
  assert.equal(pub.status, 200, pub.message);
  const restored = await w.call('POST', 'site/restore', { body: { id: w.store.versions[0].id } });
  assert.equal(restored.status, 200, restored.message);
  assert.equal(restored.data.draft.doc.schema, 4);
  assert.equal(restored.data.draft.doc.sections.length, 10);
});

test('the history says which version had no live version to compare with ("The first version")', async () => {
  const w = world();
  const a = await w.call('POST', 'site/draft', { body: { doc: withHero('One'), updated_at: null } });
  await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  const b = await w.call('POST', 'site/draft', { body: { doc: withHero('Two'), updated_at: null } });
  await w.call('POST', 'site/publish', { body: { id: b.data.draft.id, updated_at: b.data.draft.updated_at } });
  const g = await w.call('GET', 'site');
  const by = Object.fromEntries(g.data.versions.map((v) => [v.number, v.first_version]));
  assert.deepEqual(by, { 1: true, 2: false });
  // with the audit rows: published with no previous version, or a new draft when nothing was live
  const { firstsOf, siteOf } = await import('../lib/site/versions.js');
  const rows = [
    { target_id: 'a', action: 'site_draft_saved', details: { version: 1, based_on: null, new_draft: true, changed_keys: 496 } },
    { target_id: 'a', action: 'site_published', details: { version: 1, previous: null, changed_keys: 496 } },
    { target_id: 'b', action: 'site_draft_saved', details: { version: 2, based_on: 1, new_draft: true, changed_keys: 3 } },
    { target_id: 'b', action: 'site_published', details: { version: 2, previous: 1, changed_keys: 3 } },
    { target_id: 'c', action: 'site_draft_saved', details: { version: 3, based_on: 2, new_draft: true, changed_keys: 1 } },
  ];
  assert.deepEqual(firstsOf(rows), { a: true, b: false, c: false });
  const site = siteOf({ versions: [{ id: 'a', number: 1, based_on: null }, { id: 'd', number: 4, based_on: null }] }, {}, firstsOf(rows));
  assert.deepEqual(site.versions.map((v) => v.first_version), [true, true]);
});

test('GET media says where the live version and the draft use each item, in words only', async () => {
  const w = world();
  w.store.mediaRows.push(photoRow(), photoRow({ id: '11111111-1111-4111-8111-000000000078' }));
  const a = await w.call('POST', 'site/draft', { body: { doc: withStory(), updated_at: null } });
  assert.equal(a.status, 200, a.message);
  await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  const draft = withStory();
  draft.meta.share_image = PHOTO;
  await w.call('POST', 'site/draft', { body: { doc: draft, updated_at: null } });
  const r = await w.call('GET', 'media', { as: 'staff' });
  assert.equal(r.status, 200, r.message);
  const item = r.data.items.find((x) => x.id === PHOTO);
  assert.deepEqual(item.on_site, { published: ['the Text and image section “Our story”'], draft: ['the share picture', 'the Text and image section “Our story”'] });
  assert.deepEqual(r.data.items.find((x) => x.id !== PHOTO).on_site, { published: [], draft: [] });
});

test('changing or deleting an item the published version uses clears the site\'s pages; any other item does not', async () => {
  const w = world();
  const other = '11111111-1111-4111-8111-000000000079';
  w.store.mediaRows.push(photoRow(), photoRow({ id: other }));
  const a = await w.call('POST', 'site/draft', { body: { doc: withStory(), updated_at: null } });
  await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  w.purged.length = 0;
  const off = await w.call('POST', 'media/update', { body: { id: other, visible: false } });
  assert.equal(off.status, 200, off.message);
  assert.deepEqual(w.purged, ['media'], 'not on the site: only /api/media is cleared (step 19)');
  const hide = await w.call('POST', 'media/update', { body: { id: PHOTO, visible: false } });
  assert.equal(hide.status, 200, hide.message);
  assert.deepEqual(w.purged, ['media', 'site', 'media']);
  const del = await w.call('POST', 'media/delete', { body: { id: PHOTO } });
  assert.equal(del.status, 200, del.message);
  assert.deepEqual(w.purged, ['media', 'site', 'media', 'site', 'media']);
});

test('when the purge after a media change fails, the change stands and only a code is logged', async () => {
  const w = world({ purge: async () => { throw Object.assign(new Error('Too many requests 429'), { code: 'purge_rate_limited' }); } });
  w.store.mediaRows.push(photoRow());
  const a = await w.call('POST', 'site/draft', { body: { doc: withStory(), updated_at: null } });
  await w.call('POST', 'site/publish', { body: { id: a.data.draft.id, updated_at: a.data.draft.updated_at } });
  w.lines.length = 0;
  const r = await w.call('POST', 'media/update', { body: { id: PHOTO, caption: 'New words' } });
  assert.equal(r.status, 200, r.message);
  assert.equal(r.data.changed, true);
  assert.equal(w.store.mediaRows[0].caption, 'New words');
  assert.deepEqual(w.lines.filter((l) => !/^admin: POST /.test(l)), ['admin: site cache not cleared: purge_rate_limited']);
});

test('site/media also answers the ready, shown videos', async () => {
  const w = world();
  const vid = '11111111-1111-4111-8111-000000000080';
  w.store.mediaRows.push(photoRow(), photoRow({ id: vid, kind: 'video', url: 'https://abc.public.blob.vercel-storage.com/media/site/80.mp4', caption: 'The reel' }),
    photoRow({ id: '11111111-1111-4111-8111-000000000081', kind: 'video', visible: false }));
  const r = await w.call('GET', 'site/media');
  assert.deepEqual(r.data.videos.map((v) => v.id), [vid]);
  assert.equal(r.data.videos[0].url, null);
  assert.deepEqual(r.data.photos.map((v) => v.id), [PHOTO]);
});
