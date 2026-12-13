// The site document's versions in the portal: the request readers for /api/admin/site/*, the document check before a
// save or a publish, and the answer shapes. Pure: the routes in lib/admin/routes.js call the database.

import { cleanLine, length, UUID } from '../fields.js';
import { validate } from './schema.js';
import { upgrade } from './upgrade.js';
import { MAX_DOC_BYTES, PAGES } from './spec.js';
import { KINDS } from './preview.js';

export const NOTE_MAX = 120;
// The largest body site/draft reads: the document at its limit, with room for the JSON around it and the note.
export const SITE_BODY_BYTES = MAX_DOC_BYTES + 16 * 1024;
export const PUBLISH_ON_PREVIEW =
  'Previews share the live database. Publish from the live site\'s portal.';

const fail = (status, code, message, field = null) => ({ ok: false, error: { status, code, message, field } });

function readId(v, field = 'id') {
  return typeof v === 'string' && UUID.test(v) ? { ok: true, value: v.toLowerCase() }
    : fail(400, 'invalid_request', 'Say which version: its id is missing or not valid.', field);
}

// updated_at as the portal loaded it: null (no draft yet) or the timestamp the server answered.
function readUpdatedAt(v, required) {
  if (v == null && !required) return { ok: true, value: null };
  if (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v))) return { ok: true, value: v };
  return fail(400, 'invalid_request', 'Reload the page: the version\'s time stamp is missing.', 'updated_at');
}

// The document, upgraded to the current schema, then validated. Every error is answered at once.
export function checkDocument(doc) {
  let up;
  try {
    up = upgrade(doc);
  } catch {
    return { ok: false, errors: [{ path: '', code: 'not_upgradable', message: 'This document cannot be brought up to date.' }] };
  }
  const v = validate(up);
  return v.ok ? { ok: true, value: up } : { ok: false, errors: v.errors };
}

// POST site/draft: { doc, updated_at, note }
export function readSiteDraft(body) {
  const at = readUpdatedAt(body.updated_at, false);
  if (!at.ok) return at;
  let note = null;
  if (body.note != null && body.note !== '') {
    if (typeof body.note !== 'string') return fail(400, 'invalid_request', 'The note must be text.', 'note');
    if (/[\r\n]/.test(body.note)) return fail(400, 'invalid_request', 'Keep the note to one line.', 'note');
    note = cleanLine(body.note) || null;
    if (note && length(note) > NOTE_MAX) return fail(400, 'invalid_request', `Keep the note to ${NOTE_MAX} characters.`, 'note');
  }
  if (!('doc' in body)) return fail(400, 'invalid_request', 'Send the document to save.', 'doc');
  return { ok: true, value: { doc: body.doc, updatedAt: at.value, note } };
}

// POST site/publish and site/discard: { id, updated_at }
export function readSiteDraftRef(body) {
  const id = readId(body.id);
  if (!id.ok) return id;
  const at = readUpdatedAt(body.updated_at, true);
  if (!at.ok) return at;
  return { ok: true, value: { id: id.value, updatedAt: at.value } };
}

// POST site/restore { id } and GET site/version?id=
export function readSiteVersionId(v) {
  return readId(v);
}

// POST site/preview-link: { id, kind, page }. kind is frame (the Editor's pane, 2 hours) or share (24 hours); page is
// home, gallery or pay, home when left out.
export function readPreviewLink(body) {
  const id = readId(body.id);
  if (!id.ok) return id;
  if (!KINDS.includes(body.kind)) return fail(400, 'invalid_request', 'Say which kind of link: frame or share.', 'kind');
  const page = body.page == null ? 'home' : body.page;
  if (!PAGES.includes(page)) return fail(400, 'invalid_request', 'Say which page: home, gallery or pay.', 'page');
  return { ok: true, value: { id: id.value, kind: body.kind, page } };
}

const str = (v) => (typeof v === 'string' ? v : null);
const int = (v) => (Number.isInteger(v) ? v : null);

// One version as the portal gets it. The document only when the database sent it.
export function versionOf(v) {
  if (!v || typeof v !== 'object') return null;
  const out = {
    id: str(v.id), number: int(v.number), status: str(v.status), schema: int(v.schema), note: str(v.note),
    based_on: str(v.based_on), based_on_number: int(v.based_on_number),
    created_at: str(v.created_at), created_by: str(v.created_by),
    updated_at: str(v.updated_at), updated_by: str(v.updated_by),
    published_at: str(v.published_at), published_by: str(v.published_by),
    bytes: int(v.bytes),
  };
  if (v.doc && typeof v.doc === 'object') out.doc = upgradedOrAsIs(v.doc);
  return out;
}

// Every document the portal is answered is brought to the current schema first (step 13), so the Editor only ever
// works on the current one. A document the upgrade cannot read goes as it is; saving it is refused by the check.
function upgradedOrAsIs(doc) {
  try {
    return upgrade(doc);
  } catch {
    return doc;
  }
}

// changes: { <version id>: <changed keys> } from the audit log (see changesOf), for the history's "N changes".
// firsts: { <version id>: true or false } (see firstsOf): there was no live version to compare it with, so its count
// is every key and the history says "The first version" instead. Without an audit row, a version based on nothing.
export function siteOf(d, changes = {}, firsts = {}) {
  const withChanges = (v) => (v ? {
    ...v,
    changed_keys: Number.isInteger(changes[v.id]) ? changes[v.id] : null,
    first_version: typeof firsts[v.id] === 'boolean' ? firsts[v.id] : v.based_on == null,
  } : v);
  return {
    draft: versionOf(d?.draft),
    published: versionOf(d?.published),
    versions: Array.isArray(d?.versions) ? d.versions.map(versionOf).filter(Boolean).map(withChanges) : [],
  };
}

// How many keys each version changed, from its audit rows (oldest first): the count when it was published, against
// the version live before it; otherwise its last save or restore, against the version live then. Numbers only.
export function changesOf(rows) {
  const out = {};
  const published = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    const n = r?.details?.changed_keys;
    if (typeof r?.target_id !== 'string' || !Number.isInteger(n)) continue;
    if (r.action === 'site_published') { out[r.target_id] = n; published.add(r.target_id); }
    else if ((r.action === 'site_draft_saved' || r.action === 'site_restored') && !published.has(r.target_id)) out[r.target_id] = n;
  }
  return out;
}

// Which versions had no live version to compare with (step 13), from the same audit rows: published with no previous
// version, or (for one never published) made as a new draft when nothing was live. No SQL change: 0010 already writes
// previous and based_on into those rows.
export function firstsOf(rows) {
  const out = {};
  const published = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    const d = r?.details;
    if (typeof r?.target_id !== 'string' || !d || typeof d !== 'object') continue;
    if (r.action === 'site_published' && 'previous' in d) { out[r.target_id] = d.previous == null; published.add(r.target_id); }
    else if (r.action === 'site_draft_saved' && d.new_draft === true && !published.has(r.target_id)) out[r.target_id] = d.based_on == null;
  }
  return out;
}

// Publishing is refused on a preview deployment: previews share the live database, so a publish there would change
// the live site from a branch nobody has approved. Locally and in CI VERCEL_ENV is not 'preview'.
export function publishAllowed(env) {
  return (env?.VERCEL_ENV || '') !== 'preview';
}

// GET site/state (step 16): { draft, published, discarded }, from the rows lib/admin/store.js siteState reads, for the
// person asking (meId, their staff id). Names, never documents. *_by_you says the person asking did it (in another tab,
// as Editor Mode puts it). discarded is the last draft put away, so the Editor can say who discarded the draft it had.
export function siteStateOf(d, meId) {
  const rows = Array.isArray(d?.versions) ? d.versions : [];
  const names = new Map((Array.isArray(d?.staff) ? d.staff : []).map((s) => [s?.id, str(s?.display_name)]));
  const nameOf = (id) => (typeof id === 'string' ? names.get(id) ?? null : null);
  const draft = rows.find((r) => r?.status === 'draft');
  const published = rows.find((r) => r?.status === 'published');
  const discarded = rows.find((r) => r?.status === 'archived' && r?.published_at == null);
  return {
    draft: draft && str(draft.id) ? {
      id: draft.id, number: int(draft.number), updated_at: str(draft.updated_at),
      updated_by: nameOf(draft.updated_by), updated_by_you: draft.updated_by != null && draft.updated_by === meId,
    } : null,
    published: published && str(published.id) ? {
      id: published.id, number: int(published.number), published_at: str(published.published_at),
      published_by: nameOf(published.published_by), published_by_you: published.published_by != null && published.published_by === meId,
    } : null,
    discarded: discarded && str(discarded.id) ? {
      id: discarded.id, number: int(discarded.number), discarded_at: str(discarded.updated_at),
      discarded_by: nameOf(discarded.updated_by), discarded_by_you: discarded.updated_by != null && discarded.updated_by === meId,
    } : null,
  };
}
