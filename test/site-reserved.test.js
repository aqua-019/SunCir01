// A library section's id is the page's anchor for it (#text-1), so it may never be an id the page already has. Every
// fixed id="..." in site/templates/ must be on the reserved list in lib/site/spec.js, and the validator refuses each.
// From step 20 site/templates/ also holds admin.html, the portal's page: it draws no section and no site document, so
// its ids can never meet a section's and are left out here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { RESERVED_IDS, LIBRARY_ID_RE } from '../lib/site/spec.js';
import { validate } from '../lib/site/schema.js';
import { arrangedDocument } from './fixtures/arranged.js';

function templateFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = new URL(e.name + (e.isDirectory() ? '/' : ''), dir);
    if (e.isDirectory()) out.push(...templateFiles(p)); else if (e.name.endsWith('.html') && e.name !== 'admin.html') out.push(p);
  }
  return out;
}

test('every id in site/templates/ is reserved', () => {
  const ids = new Set();
  for (const f of templateFiles(new URL('../site/templates/', import.meta.url))) {
    for (const m of readFileSync(f, 'utf8').matchAll(/\bid="([^"{]+)"/g)) ids.add(m[1]);
  }
  assert.ok(ids.size >= 10, 'the templates were read');
  const missing = [...ids].filter((id) => !RESERVED_IDS.includes(id));
  assert.deepEqual(missing, [], `ids in the templates that a library section could take: ${missing.join(', ')}`);
});

test('the ids the page\'s scripts make (sc-...) are reserved too', () => {
  const js = readFileSync(new URL('../public/ui.js', import.meta.url), 'utf8');
  const made = new Set([...js.matchAll(/dlg\('([a-z-]+)'/g)].map((m) => m[1]));
  for (const id of made) assert.ok(RESERVED_IDS.includes(id) || !LIBRARY_ID_RE.test(id), id);
});

test('a library section can take none of them', () => {
  for (const id of RESERVED_IDS) {
    const doc = arrangedDocument({ photos: [], video: null });
    doc.sections.find((s) => s.type === 'text').id = id;
    const errors = validate(doc).errors.filter((e) => e.path.startsWith('/sections/'));
    assert.ok(errors.some((e) => ['reserved_id', 'bad_id', 'duplicate_id'].includes(e.code)), id);
  }
});
