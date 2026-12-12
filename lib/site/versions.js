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
  if (v.doc && typeof v.doc === 'object') out.doc = v.doc;
  return out;
}

// changes: { <version id>: <changed keys> } from the audit log (see changesOf), for the history's "N changes".
export function siteOf(d, changes = {}) {
  const withChanges = (v) => (v ? { ...v, changed_keys: Number.isInteger(changes[v.id]) ? changes[v.id] : null } : v);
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

// Publishing is refused on a preview deployment: previews share the live database, so a publish there would change
// the live site from a branch nobody has approved. Locally and in CI VERCEL_ENV is not 'preview'.
export function publishAllowed(env) {
  return (env?.VERCEL_ENV || '') !== 'preview';
}
