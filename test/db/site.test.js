// The site document's versions (migration 0010) against the local stack: locked down, one draft and one published at
// most, two publishes at once, restore, the table's own checks, and audit rows with numbers only. Calls go through
// lib/admin/store.js and lib/db.js with the secret key, as api/admin.js and api/page.js do. Every site version is
// removed before and after, so the browser tests that follow start with nothing published.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip, rows, value, run, lit, actors, refusal, anonClient } from './helpers.js';
import { defaultDocument } from '../../lib/site/default.js';
import { countChanges, docBytes } from '../../lib/site/schema.js';

// The default document's own schema number: the column must agree with it.
const SCHEMA = defaultDocument().schema;

const { db } = skip ? {} : await import('../../lib/db.js');
const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');

const FUNCTIONS = ['public_site', 'admin_site', 'admin_site_version', 'admin_site_save', 'admin_site_publish', 'admin_site_discard', 'admin_site_restore'];
const clear = () => {
  if (!skip) run('delete from public.site_versions;');
};
before(clear);
after(clear);

const withHero = (title) => {
  const doc = defaultDocument();
  doc.words['hero.title'] = title;
  return doc;
};

test('0010 is in place after 0009: the table, its sequence and the functions, all locked down', { skip }, async () => {
  assert.equal(value(`select relrowsecurity from pg_class where oid = 'public.site_versions'::regclass`), 't');
  assert.equal(value(`select count(*) from pg_policies where schemaname = 'public' and tablename = 'site_versions'`), '0');
  for (const role of ['anon', 'authenticated']) {
    assert.equal(value(`select has_table_privilege('${role}', 'public.site_versions', 'select, insert, update, delete')`), 'f', role);
    assert.equal(value(`select has_sequence_privilege('${role}', 'public.site_versions_number_seq', 'usage, select, update')`), 'f', role);
  }
  const fns = rows(`select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('service_role', p.oid, 'execute'),
                           p.prosecdef, array_to_string(p.proconfig, ',')
                      from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'admin_site%' or p.proname like '%site%')
                     order by 1`);
  for (const name of FUNCTIONS) {
    const f = fns.find((r) => r[0] === name);
    assert.ok(f, `${name} exists`);
    assert.deepEqual(f.slice(1), ['f', 't', 'f', 'search_path=""'], `${name}: not anon, service_role only, security invoker, empty search_path`);
  }
  const anon = anonClient();
  const read = await anon.from('site_versions').select('*').limit(1);
  assert.equal(read.error?.code, '42501');
  const call = await anon.rpc('public_site');
  assert.equal(call.error?.code, '42501');
});

test('with nothing published public_site answers null, and the page would draw the default document', { skip }, async () => {
  const { data, error } = await db().rpc('public_site');
  assert.equal(error, null);
  assert.equal(data, null);
  const site = await supabaseStore().site();
  assert.equal(site.draft, null);
  assert.equal(site.published, null);
  assert.deepEqual(site.versions, []);
});

test('save, change, publish: public_site answers the published document; one draft and one published at most', { skip }, async () => {
  const { owner, staff } = actors();
  const store = supabaseStore();
  const a = await store.siteSave(owner, { doc: withHero('Database line one'), updatedAt: null, note: 'First try' });
  assert.equal(a.saved, true);
  assert.equal(a.created, true);
  assert.equal(a.draft.note, 'First try');
  const b = await store.siteSave(staff, { doc: withHero('Database line two'), updatedAt: a.draft.updated_at, note: null });
  assert.equal(b.saved, true);
  assert.equal(b.created, false);
  assert.equal(b.draft.id, a.draft.id);
  // A save that did not load the draft, or loaded an older one, changes nothing.
  for (const updatedAt of [null, a.draft.updated_at]) {
    const stale = await store.siteSave(owner, { doc: withHero('Lost'), updatedAt, note: null });
    assert.equal(stale.saved, false);
    assert.equal(stale.changed_elsewhere, true);
    assert.equal(stale.draft.doc.words['hero.title'], 'Database line two');
  }
  // The partial unique indexes: a second draft cannot be made, whatever writes it.
  assert.throws(() => run(`insert into public.site_versions (status, schema, doc) values ('draft', ${SCHEMA}, ${lit(JSON.stringify(defaultDocument()))}::jsonb);`),
    /site_versions_one_draft/);

  const p = await store.sitePublish(owner, { id: b.draft.id, updatedAt: b.draft.updated_at });
  assert.equal(p.published, true);
  assert.equal(p.previous, null);
  const { data } = await db().rpc('public_site');
  assert.equal(data.number, b.draft.number);
  assert.equal(data.schema, SCHEMA);
  assert.equal(data.doc.words['hero.title'], 'Database line two');
  assert.equal(data.share_image_url, null);
  assert.ok(Object.keys(data).every((k) => ['number', 'schema', 'doc', 'published_at', 'share_image_url'].includes(k)), Object.keys(data).join());
  assert.throws(() => run(`insert into public.site_versions (status, schema, doc, published_at) values ('published', ${SCHEMA}, ${lit(JSON.stringify(defaultDocument()))}::jsonb, now());`),
    /site_versions_one_published/);
  assert.equal(value(`select count(*) from public.site_versions where status = 'published'`), '1');
  assert.equal(value(`select count(*) from public.site_versions where status = 'draft'`), '0');
});

test('two publishes of one draft at once: exactly one goes through, with one audit row', { skip }, async () => {
  clear();
  const { owner, staff } = actors();
  const store = supabaseStore();
  const d = await store.siteSave(owner, { doc: withHero('Raced'), updatedAt: null, note: null });
  const answers = await Promise.all([owner, staff].map((who) => store.sitePublish(who, { id: d.draft.id, updatedAt: d.draft.updated_at })));
  assert.deepEqual(answers.map((a) => a.published === true).sort(), [false, true]);
  assert.equal(answers.find((a) => !a.published).changed_elsewhere, true);
  assert.equal(value(`select count(*) from public.site_versions where status = 'published'`), '1');
  assert.equal(value(`select count(*) from public.audit_log where action = 'site_published' and target_id = ${lit(d.draft.id)}`), '1');
});

test('site state (step 16): the draft, the published version and the last discarded draft, with names, no documents', { skip }, async () => {
  clear();
  const { siteStateOf } = await import('../../lib/site/versions.js');
  const { owner, staff } = actors();
  const store = supabaseStore();
  assert.deepEqual(siteStateOf(await store.siteState(), owner), { draft: null, published: null, discarded: null });
  const one = await store.siteSave(owner, { doc: withHero('State one'), updatedAt: null, note: null });
  const p = await store.sitePublish(staff, { id: one.draft.id, updatedAt: one.draft.updated_at });
  const two = await store.siteSave(owner, { doc: withHero('State two'), updatedAt: null, note: null });
  await store.siteDiscard(staff, { id: two.draft.id, updatedAt: two.draft.updated_at });
  const three = await store.siteSave(owner, { doc: withHero('State three'), updatedAt: null, note: null });
  const raw = await store.siteState();
  assert.ok(raw.versions.every((v) => !('doc' in v)), 'no documents');
  const names = Object.fromEntries(rows(`select id, display_name from public.staff where id in (${lit(owner)}, ${lit(staff)})`));
  const s = siteStateOf(raw, owner);
  assert.deepEqual(s.draft, { id: three.draft.id, number: three.draft.number, updated_at: three.draft.updated_at, updated_by: names[owner], updated_by_you: true });
  assert.equal(s.published.id, one.draft.id);
  assert.equal(s.published.number, p.version.number);
  assert.equal(s.published.published_by, names[staff]);
  assert.equal(s.published.published_by_you, false);
  assert.equal(s.discarded.id, two.draft.id);
  assert.equal(s.discarded.discarded_by, names[staff]);
  assert.equal(Date.parse(s.discarded.discarded_at) >= Date.parse(two.draft.updated_at), true);
});

test('two saves of one draft with the same updated_at: exactly one goes through', { skip }, async () => {
  clear();
  const { owner, staff } = actors();
  const store = supabaseStore();
  const d = await store.siteSave(owner, { doc: withHero('Start'), updatedAt: null, note: null });
  const titles = ['Saved by tab one', 'Saved by tab two'];
  const answers = await Promise.all([owner, staff].map((who, i) => store.siteSave(who, { doc: withHero(titles[i]), updatedAt: d.draft.updated_at, note: null })));
  const won = answers.filter((a) => a.saved === true);
  assert.equal(won.length, 1);
  assert.equal(answers.filter((a) => a.changed_elsewhere === true).length, 1);
  assert.equal(value(`select doc->'words'->>'hero.title' from public.site_versions where status = 'draft'`), won[0].draft.doc.words['hero.title']);
});

test('restore: refused while a draft exists; then a new draft with the old document, which publishes', { skip }, async () => {
  clear();
  const { owner, staff } = actors();
  const store = supabaseStore();
  const one = await store.siteSave(owner, { doc: withHero('Version one'), updatedAt: null, note: null });
  await store.sitePublish(owner, { id: one.draft.id, updatedAt: one.draft.updated_at });
  const two = await store.siteSave(owner, { doc: withHero('Version two'), updatedAt: null, note: null });
  await store.sitePublish(owner, { id: two.draft.id, updatedAt: two.draft.updated_at });
  const open = await store.siteSave(staff, { doc: withHero('Unfinished'), updatedAt: null, note: null });

  assert.equal(await refusal(store.siteRestore(staff, one.draft.id)), 'draft_exists');
  const gone = await store.siteDiscard(owner, { id: open.draft.id, updatedAt: open.draft.updated_at });
  assert.equal(gone.discarded, true);
  assert.equal(value(`select status from public.site_versions where id = ${lit(open.draft.id)}`), 'archived', 'a discarded draft is kept');

  const r = await store.siteRestore(staff, one.draft.id);
  assert.equal(r.restored, true);
  assert.equal(r.draft.based_on, one.draft.id);
  assert.equal(r.draft.based_on_number, one.draft.number);
  assert.equal(r.draft.doc.words['hero.title'], 'Version one');
  assert.ok(r.draft.number > open.draft.number);
  const p = await store.sitePublish(staff, { id: r.draft.id, updatedAt: r.draft.updated_at });
  assert.equal(p.published, true);
  assert.equal(p.previous, two.draft.number);
  const { data } = await db().rpc('public_site');
  assert.equal(data.doc.words['hero.title'], 'Version one');
  const site = await store.site();
  assert.equal(site.versions.length, 4);
  assert.ok(site.versions.every((v) => v.doc === undefined), 'the list carries no documents');
  assert.equal((await store.siteVersion(two.draft.id)).doc.words['hero.title'], 'Version two');
});

test('the table and the functions refuse what the validator would: too large, not an object, a schema that disagrees', { skip }, async () => {
  clear();
  const { owner } = actors();
  const store = supabaseStore();
  const big = defaultDocument();
  big.words['hero.title'] = 'x'.repeat(256 * 1024);
  assert.ok(docBytes(big) > 256 * 1024);
  assert.equal(await refusal(store.siteSave(owner, { doc: big, updatedAt: null, note: null })), 'invalid_document');
  assert.equal(await refusal(store.siteSave(owner, { doc: [1, 2], updatedAt: null, note: null })), 'invalid_document');
  const wrong = defaultDocument();
  wrong.schema = 'one';
  assert.equal(await refusal(store.siteSave(owner, { doc: wrong, updatedAt: null, note: null })), 'invalid_document');
  assert.throws(() => run(`insert into public.site_versions (status, schema, doc) values ('draft', ${SCHEMA + 1}, ${lit(JSON.stringify(defaultDocument()))}::jsonb);`),
    /site_versions_doc_schema_check/);
  // The size the database measures is the size docBytes measures.
  const d = await store.siteSave(owner, { doc: defaultDocument(), updatedAt: null, note: null });
  assert.equal(Number(value(`select octet_length(doc::text) from public.site_versions where id = ${lit(d.draft.id)}`)), docBytes(defaultDocument()));
  assert.equal(d.draft.bytes, docBytes(defaultDocument()));
  assert.equal(await refusal(store.siteSave('00000000-0000-4000-8000-000000000000', { doc: defaultDocument(), updatedAt: d.draft.updated_at, note: null })), 'not_on_team');
  assert.equal(await refusal(store.siteVersion('00000000-0000-4000-8000-000000000000')), 'site_version_not_found');
  assert.equal(value(`select count(*) from public.site_versions`), '1');
});

test('audit rows hold version numbers, counts and flags, never words, and agree with countChanges', { skip }, async () => {
  clear();
  const { owner } = actors();
  const store = supabaseStore();
  const doc = withHero('Secret hero words');
  const d = await store.siteSave(owner, { doc, updatedAt: null, note: 'A private note' });
  await store.sitePublish(owner, { id: d.draft.id, updatedAt: d.draft.updated_at });
  // The rows about this version only: a screenshot run leaves rows of its own behind, dated 2030, after any "since".
  const audit = rows(`select action, details::text from public.audit_log where target_type = 'site_version' and target_id = ${lit(d.draft.id)} order by created_at`);
  assert.deepEqual(audit.map((r) => r[0]), ['site_draft_saved', 'site_published']);
  for (const [action, details] of audit) {
    assert.ok(!/Secret|private|hero/i.test(details), `${action}: ${details}`);
    for (const v of Object.values(JSON.parse(details))) assert.ok(v === null || typeof v === 'number' || typeof v === 'boolean', `${action}: ${details}`);
  }
  assert.equal(JSON.parse(audit[0][1]).changed_keys, countChanges(null, doc));
  assert.equal(JSON.parse(audit[1][1]).changed_keys, countChanges(null, doc));
  assert.equal(Number(value(`select public.site_changed_keys(${lit(JSON.stringify(defaultDocument()))}::jsonb, ${lit(JSON.stringify(doc))}::jsonb)`)),
    countChanges(defaultDocument(), doc));
});
