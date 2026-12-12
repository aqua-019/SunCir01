-- 0010_site: the site document. Every word a visitor reads on the public pages, the lists behind them and the page
-- details, as versions the team saves, publishes and restores through the portal API (/api/admin/site/*). The pages
-- are drawn on the server from the published version (api/page.js); with none published they are drawn from the
-- default document in lib/site/default.js.
--
-- Additive only, in one transaction. It is applied to the shared database while production still runs the step 10
-- code, which touches nothing here: a new table and new functions, nothing replaced.
--
--   * site_versions: one row per version of the document. status is 'draft' (at most one: the one being edited),
--     'published' (at most one: the one the site shows) or 'archived' (published before, or a draft that was
--     discarded; published_at tells them apart). Every version is kept, so any can be restored. doc is the whole
--     document as JSON, an object of at most 256 KB as its text (the same measure lib/site/schema.js uses); schema is
--     the document's schema number, so an older version can be upgraded before it is drawn. based_on is the version a
--     draft started from. number counts versions, 1, 2, 3, for people to talk about.
--   * Functions, all for service_role only:
--       public_site()                                    the published version, for GET /api/page
--       site_changed_keys(a, b)                          how many words, lists and page details differ: for audit rows
--       admin_site_version_json(id, with_doc)            one version as the portal shows it
--       admin_site()                                     the draft, the published version and the last 50 versions
--       admin_site_version(id)                           one version with its document
--       admin_site_save(actor, doc, expected, note)      saves the draft (made from the published version if none)
--       admin_site_publish(actor, draft_id, expected)    the draft becomes the published version
--       admin_site_discard(actor, draft_id, expected)    the draft is put away
--       admin_site_restore(actor, version_id)            a new draft from an older version
--
-- The document is validated by lib/site/schema.js before it is saved and again before it is published: the database
-- checks only its shape (an object, the size, a schema number). Every change and its audit_log row happen in one
-- transaction under one transaction lock for the whole document (pg_advisory_xact_lock), so of two saves or two
-- publishes at the same moment the second waits and then sees the first. A save, a publish or a discard carries the
-- updated_at the person loaded; if the draft has changed since, nothing changes and the answer says changed_elsewhere
-- with the draft as it is now. Audit rows carry version numbers and how many keys changed: never a word.
--
-- Errors are raised with SQLSTATE P0001 and a short code as the message. /api/admin turns them into HTTP answers:
--   invalid_document (DETAIL: what)    the document is not an object, too large, or has no schema number
--   site_version_not_found             no such version
--   draft_exists                       restore needs the draft to be published or discarded first
--   not_on_team                        as in 0005

begin;

-- ---------------------------------------------------------------- site_versions
create table public.site_versions (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  number        integer generated always as identity unique,
  status        text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  doc           jsonb not null check (jsonb_typeof(doc) = 'object' and octet_length(doc::text) <= 262144),
  schema        integer not null check (schema between 1 and 1000),
  note          text check (note = btrim(note) and char_length(note) between 1 and 120 and note !~ '[[:cntrl:]]'),
  based_on      uuid references public.site_versions (id) on delete set null,
  created_by    uuid references public.staff (id) on delete set null,
  updated_by    uuid references public.staff (id) on delete set null,
  published_by  uuid references public.staff (id) on delete set null,
  updated_at    timestamptz not null default now(),
  published_at  timestamptz,
  constraint site_versions_published_check check (
    case status when 'draft' then published_at is null when 'published' then published_at is not null else true end
  ),
  constraint site_versions_doc_schema_check check ((doc -> 'schema') = to_jsonb(schema))
);
comment on table public.site_versions is
  'The site document: every word on the public pages, the lists behind them and the page details, one version per row. At most one draft and one published version; every other version is archived and kept.';
comment on column public.site_versions.doc is
  'The whole document as JSON (lib/site/spec.js describes it). Validated by lib/site/schema.js before it is saved; the database checks only that it is an object of at most 256 KB as text.';
comment on column public.site_versions.schema is 'The document''s schema number, also doc.schema. lib/site/upgrade.js brings an older one up to date.';
comment on column public.site_versions.note is 'A short note from the person who saved it, such as "New hero line". One line, at most 120 characters.';
comment on column public.site_versions.based_on is 'The version this one started from: the published version when a draft was made, or the version restored.';
comment on column public.site_versions.published_at is 'When it was published. An archived version with none is a draft that was discarded.';

create unique index site_versions_one_draft on public.site_versions ((true)) where status = 'draft';
create unique index site_versions_one_published on public.site_versions ((true)) where status = 'published';
create index site_versions_based_on_idx on public.site_versions (based_on);
create index site_versions_created_by_idx on public.site_versions (created_by);
create index site_versions_updated_by_idx on public.site_versions (updated_by);
create index site_versions_published_by_idx on public.site_versions (published_by);

alter table public.site_versions enable row level security;
revoke all on table public.site_versions from anon, authenticated;
grant select, insert, update on table public.site_versions to service_role;

-- Supabase grants anon and authenticated every privilege on a new sequence, as on a new table. The identity column
-- site_versions.number made one.
revoke all on sequence public.site_versions_number_seq from anon, authenticated;
grant usage, select on sequence public.site_versions_number_seq to service_role;

-- ---------------------------------------------------------------- audit_log
comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status; from step 5 payment, checkin, checkin_undo, registration_corrected, registration_removed, export; step 6 and 7 add the email and payment actions; step 8 adds the event, result, record and claim actions; step 9 media_upload_started, media_uploaded, media_updated, media_placed, media_featured, media_deleted, media_cleared; from step 11 site_draft_saved, site_published, site_discarded, site_restored.';

-- ---------------------------------------------------------------- site_changed_keys
-- How many keys differ between two documents: each word, each list, each page's title and description, the share
-- image, the robots line, and the theme, schema, header, footer and sections as one each. The same count as
-- countChanges in lib/site/schema.js. For audit rows: a number, never the words.
create function public.site_changed_keys(p_a jsonb, p_b jsonb)
returns integer
language sql
immutable
security invoker
set search_path = ''
as $$
  with d as (
    select case when jsonb_typeof(p_a) = 'object' then p_a else '{}'::jsonb end as a,
           case when jsonb_typeof(p_b) = 'object' then p_b else '{}'::jsonb end as b
  ), parts as (
    select case when jsonb_typeof(d.a -> 'words') = 'object' then d.a -> 'words' else '{}'::jsonb end as wa,
           case when jsonb_typeof(d.b -> 'words') = 'object' then d.b -> 'words' else '{}'::jsonb end as wb,
           case when jsonb_typeof(d.a -> 'lists') = 'object' then d.a -> 'lists' else '{}'::jsonb end as la,
           case when jsonb_typeof(d.b -> 'lists') = 'object' then d.b -> 'lists' else '{}'::jsonb end as lb,
           case when jsonb_typeof(d.a -> 'meta') = 'object' then d.a -> 'meta' else '{}'::jsonb end as ma,
           case when jsonb_typeof(d.b -> 'meta') = 'object' then d.b -> 'meta' else '{}'::jsonb end as mb,
           d.a, d.b
      from d
  ), pages as (
    select case when jsonb_typeof(p.ma -> 'pages') = 'object' then p.ma -> 'pages' else '{}'::jsonb end as pa,
           case when jsonb_typeof(p.mb -> 'pages') = 'object' then p.mb -> 'pages' else '{}'::jsonb end as pb
      from parts as p
  )
  select (
    (select count(*) from (select jsonb_object_keys(p.wa) as k from parts as p
                           union select jsonb_object_keys(p.wb) from parts as p) as ks, parts as p
      where coalesce(p.wa -> ks.k, 'null') is distinct from coalesce(p.wb -> ks.k, 'null'))
    + (select count(*) from (select jsonb_object_keys(p.la) as k from parts as p
                             union select jsonb_object_keys(p.lb) from parts as p) as ks, parts as p
        where coalesce(p.la -> ks.k, 'null') is distinct from coalesce(p.lb -> ks.k, 'null'))
    + (select count(*)
         from (select jsonb_object_keys(g.pa) as pg from pages as g union select jsonb_object_keys(g.pb) from pages as g) as ps,
              pages as g,
              lateral (select case when jsonb_typeof(g.pa -> ps.pg) = 'object' then g.pa -> ps.pg else '{}'::jsonb end as x,
                              case when jsonb_typeof(g.pb -> ps.pg) = 'object' then g.pb -> ps.pg else '{}'::jsonb end as y) as xy,
              lateral (select jsonb_object_keys(xy.x) as k union select jsonb_object_keys(xy.y)) as ks
        where coalesce(xy.x -> ks.k, 'null') is distinct from coalesce(xy.y -> ks.k, 'null'))
    + (select count(*) from parts as p, unnest(array['share_image', 'robots']) as k
        where coalesce(p.ma -> k, 'null') is distinct from coalesce(p.mb -> k, 'null'))
    + (select count(*) from parts as p, unnest(array['theme', 'schema', 'nav', 'footer', 'sections']) as k
        where coalesce(p.a -> k, 'null') is distinct from coalesce(p.b -> k, 'null'))
  )::integer;
$$;

comment on function public.site_changed_keys(jsonb, jsonb) is
  'How many keys differ between two site documents (words, lists, page details; the theme, header, footer and sections count one each). For audit rows, which never hold the words.';

-- ---------------------------------------------------------------- admin_site_version_json
create function public.admin_site_version_json(p_id uuid, p_with_doc boolean)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
           'id', v.id, 'number', v.number, 'status', v.status, 'schema', v.schema, 'note', v.note,
           'based_on', v.based_on, 'based_on_number', b.number,
           'created_at', v.created_at, 'created_by', cs.display_name,
           'updated_at', v.updated_at, 'updated_by', us.display_name,
           'published_at', v.published_at, 'published_by', ps.display_name,
           'bytes', octet_length(v.doc::text)
         ) || case when p_with_doc then jsonb_build_object('doc', v.doc) else '{}'::jsonb end
    from public.site_versions as v
    left join public.site_versions as b on b.id = v.based_on
    left join public.staff as cs on cs.id = v.created_by
    left join public.staff as us on us.id = v.updated_by
    left join public.staff as ps on ps.id = v.published_by
   where v.id = p_id;
$$;

comment on function public.admin_site_version_json(uuid, boolean) is
  'One version as the portal shows it: its number, status, note, who made, last changed and published it and when, and its size; with its document when asked.';

-- ---------------------------------------------------------------- public_site
create function public.public_site()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
           'number', v.number, 'schema', v.schema, 'doc', v.doc, 'published_at', v.published_at,
           -- the share image is a media id: its file, while it is a ready, visible photo
           'share_image_url', (select m.file_url from public.media as m
                                where v.doc -> 'meta' ->> 'share_image' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                  and m.id = (v.doc -> 'meta' ->> 'share_image')::uuid
                                  and m.kind = 'photo' and m.status = 'ready' and m.visible)
         )
    from public.site_versions as v
   where v.status = 'published';
$$;

comment on function public.public_site() is
  'The published version of the site document, with its share image''s address, for GET /api/page; null when nothing has been published. Nothing about who saved it. Called by /api/page only.';

-- ---------------------------------------------------------------- admin_site
create function public.admin_site()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'draft', (select public.admin_site_version_json(v.id, true) from public.site_versions as v where v.status = 'draft'),
    'published', (select public.admin_site_version_json(v.id, true) from public.site_versions as v where v.status = 'published'),
    'versions', coalesce((select jsonb_agg(public.admin_site_version_json(x.id, false) order by x.number desc)
                            from (select v.id, v.number from public.site_versions as v
                                   order by v.number desc limit 50) as x), '[]'::jsonb)
  );
$$;

comment on function public.admin_site() is
  'What GET /api/admin/site answers from the database: the draft and the published version with their documents, and the last 50 versions without.';

-- ---------------------------------------------------------------- admin_site_version
create function public.admin_site_version(p_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_j jsonb;
begin
  v_j := public.admin_site_version_json(p_id, true);
  if v_j is null then
    raise exception using errcode = 'P0001', message = 'site_version_not_found';
  end if;
  return v_j;
end;
$$;

comment on function public.admin_site_version(uuid) is 'One version with its document. site_version_not_found when there is none.';

-- ---------------------------------------------------------------- the document's shape
create function public.site_doc_check(p_doc jsonb)
returns integer
language plpgsql
immutable
security invoker
set search_path = ''
as $$
begin
  if p_doc is null or jsonb_typeof(p_doc) <> 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_document', detail = 'not_object';
  end if;
  if octet_length(p_doc::text) > 262144 then
    raise exception using errcode = 'P0001', message = 'invalid_document', detail = 'too_large';
  end if;
  if jsonb_typeof(p_doc -> 'schema') <> 'number' or (p_doc ->> 'schema') !~ '^[1-9][0-9]{0,3}$' then
    raise exception using errcode = 'P0001', message = 'invalid_document', detail = 'schema';
  end if;
  return (p_doc ->> 'schema')::integer;
end;
$$;

comment on function public.site_doc_check(jsonb) is
  'The document''s shape as the table holds it: an object of at most 256 KB as text with a schema number. Answers the schema number. The words themselves are checked by lib/site/schema.js.';

-- ---------------------------------------------------------------- admin_site_save
-- Saves the draft. With no draft, a new one is made, based on the published version, if p_expected is null. With a
-- draft, it is replaced if its updated_at is still p_expected. Otherwise nothing changes: changed_elsewhere, with the
-- draft as it is now (or null).
create function public.admin_site_save(p_actor uuid, p_doc jsonb, p_expected timestamptz, p_note text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_schema integer;
  v_draft public.site_versions%rowtype;
  v_pub public.site_versions%rowtype;
  v_id uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_changed integer;
begin
  perform public.admin_actor(p_actor, false);
  v_schema := public.site_doc_check(p_doc);
  if v_note is not null and (char_length(v_note) > 120 or v_note ~ '[[:cntrl:]]') then
    raise exception using errcode = 'P0001', message = 'invalid_document', detail = 'note';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.site_versions'));

  select * into v_draft from public.site_versions where status = 'draft' for update;
  if not found then
    if p_expected is not null then
      -- the draft this person was editing was published or discarded meanwhile
      return jsonb_build_object('saved', false, 'changed_elsewhere', true, 'draft', null);
    end if;
    select * into v_pub from public.site_versions where status = 'published';
    insert into public.site_versions (status, doc, schema, note, based_on, created_by, updated_by, updated_at)
    values ('draft', p_doc, v_schema, v_note, v_pub.id, p_actor, p_actor, clock_timestamp())
    returning id into v_id;
    v_changed := public.site_changed_keys(coalesce(v_pub.doc, '{}'::jsonb), p_doc);
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'site_draft_saved', 'site_version', v_id,
            jsonb_build_object('version', (select number from public.site_versions where id = v_id),
                               'based_on', v_pub.number, 'new_draft', true, 'changed_keys', v_changed));
    return jsonb_build_object('saved', true, 'created', true, 'draft', public.admin_site_version_json(v_id, true));
  end if;

  if p_expected is null or v_draft.updated_at <> p_expected then
    return jsonb_build_object('saved', false, 'changed_elsewhere', true, 'draft', public.admin_site_version_json(v_draft.id, true));
  end if;

  v_changed := public.site_changed_keys(v_draft.doc, p_doc);
  update public.site_versions
     set doc = p_doc, schema = v_schema, note = v_note, updated_by = p_actor,
         updated_at = greatest(clock_timestamp(), v_draft.updated_at + interval '1 microsecond')
   where id = v_draft.id;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'site_draft_saved', 'site_version', v_draft.id,
          jsonb_build_object('version', v_draft.number, 'new_draft', false, 'changed_keys', v_changed));
  return jsonb_build_object('saved', true, 'created', false, 'draft', public.admin_site_version_json(v_draft.id, true));
end;
$$;

comment on function public.admin_site_save(uuid, jsonb, timestamptz, text) is
  'Owners and staff, once /api/admin has validated the document: saves the draft, or makes one based on the published version. If the draft changed since p_expected, nothing is saved: changed_elsewhere with the draft as it is.';

-- ---------------------------------------------------------------- admin_site_publish
-- The draft becomes the published version and the one before is archived, in one transaction. Of two publishes at
-- once, the second waits for the lock, then finds no such draft: changed_elsewhere.
create function public.admin_site_publish(p_actor uuid, p_draft_id uuid, p_expected timestamptz)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft public.site_versions%rowtype;
  v_pub public.site_versions%rowtype;
  v_changed integer;
begin
  perform public.admin_actor(p_actor, false);
  perform pg_advisory_xact_lock(hashtext('public.site_versions'));

  select * into v_draft from public.site_versions where id = p_draft_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'site_version_not_found';
  end if;
  if v_draft.status <> 'draft' or p_expected is null or v_draft.updated_at <> p_expected then
    return jsonb_build_object('published', false, 'changed_elsewhere', true,
      'draft', (select public.admin_site_version_json(v.id, true) from public.site_versions as v where v.status = 'draft'));
  end if;

  select * into v_pub from public.site_versions where status = 'published' for update;
  v_changed := public.site_changed_keys(coalesce(v_pub.doc, '{}'::jsonb), v_draft.doc);
  update public.site_versions set status = 'archived' where status = 'published';
  update public.site_versions
     set status = 'published', published_at = clock_timestamp(), published_by = p_actor
   where id = v_draft.id;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'site_published', 'site_version', v_draft.id,
          jsonb_build_object('version', v_draft.number, 'previous', v_pub.number, 'changed_keys', v_changed));
  return jsonb_build_object('published', true, 'version', public.admin_site_version_json(v_draft.id, false),
                            'previous', v_pub.number);
end;
$$;

comment on function public.admin_site_publish(uuid, uuid, timestamptz) is
  'Owners and staff, once /api/admin has validated the draft again: it becomes the published version and the one before is archived. If it is no longer the draft, or changed since p_expected, nothing changes: changed_elsewhere.';

-- ---------------------------------------------------------------- admin_site_discard
create function public.admin_site_discard(p_actor uuid, p_draft_id uuid, p_expected timestamptz)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft public.site_versions%rowtype;
begin
  perform public.admin_actor(p_actor, false);
  perform pg_advisory_xact_lock(hashtext('public.site_versions'));

  select * into v_draft from public.site_versions where id = p_draft_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'site_version_not_found';
  end if;
  if v_draft.status <> 'draft' or p_expected is null or v_draft.updated_at <> p_expected then
    return jsonb_build_object('discarded', false, 'changed_elsewhere', true,
      'draft', (select public.admin_site_version_json(v.id, true) from public.site_versions as v where v.status = 'draft'));
  end if;

  update public.site_versions
     set status = 'archived', updated_by = p_actor,
         updated_at = greatest(clock_timestamp(), v_draft.updated_at + interval '1 microsecond')
   where id = v_draft.id;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'site_discarded', 'site_version', v_draft.id, jsonb_build_object('version', v_draft.number));
  return jsonb_build_object('discarded', true, 'version', public.admin_site_version_json(v_draft.id, false));
end;
$$;

comment on function public.admin_site_discard(uuid, uuid, timestamptz) is
  'Owners and staff: the draft is archived (kept, never published). If it is no longer the draft, or changed since p_expected, nothing changes: changed_elsewhere.';

-- ---------------------------------------------------------------- admin_site_restore
create function public.admin_site_restore(p_actor uuid, p_version_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_from public.site_versions%rowtype;
  v_pub public.site_versions%rowtype;
  v_id uuid;
begin
  perform public.admin_actor(p_actor, false);
  perform pg_advisory_xact_lock(hashtext('public.site_versions'));

  select * into v_from from public.site_versions where id = p_version_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'site_version_not_found';
  end if;
  if exists (select 1 from public.site_versions where status = 'draft') then
    raise exception using errcode = 'P0001', message = 'draft_exists';
  end if;

  select * into v_pub from public.site_versions where status = 'published';
  insert into public.site_versions (status, doc, schema, based_on, created_by, updated_by, updated_at)
  values ('draft', v_from.doc, v_from.schema, v_from.id, p_actor, p_actor, clock_timestamp())
  returning id into v_id;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'site_restored', 'site_version', v_id,
          jsonb_build_object('version', (select number from public.site_versions where id = v_id), 'from', v_from.number,
                             'changed_keys', public.site_changed_keys(coalesce(v_pub.doc, '{}'::jsonb), v_from.doc)));
  return jsonb_build_object('restored', true, 'draft', public.admin_site_version_json(v_id, true));
end;
$$;

comment on function public.admin_site_restore(uuid, uuid) is
  'Owners and staff: a new draft with an older version''s document, to look at and publish. draft_exists while there is a draft.';

-- ---------------------------------------------------------------- grants
revoke all on function public.site_changed_keys(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.admin_site_version_json(uuid, boolean) from public, anon, authenticated;
revoke all on function public.public_site() from public, anon, authenticated;
revoke all on function public.admin_site() from public, anon, authenticated;
revoke all on function public.admin_site_version(uuid) from public, anon, authenticated;
revoke all on function public.site_doc_check(jsonb) from public, anon, authenticated;
revoke all on function public.admin_site_save(uuid, jsonb, timestamptz, text) from public, anon, authenticated;
revoke all on function public.admin_site_publish(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_site_discard(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_site_restore(uuid, uuid) from public, anon, authenticated;

grant execute on function public.site_changed_keys(jsonb, jsonb) to service_role;
grant execute on function public.admin_site_version_json(uuid, boolean) to service_role;
grant execute on function public.public_site() to service_role;
grant execute on function public.admin_site() to service_role;
grant execute on function public.admin_site_version(uuid) to service_role;
grant execute on function public.site_doc_check(jsonb) to service_role;
grant execute on function public.admin_site_save(uuid, jsonb, timestamptz, text) to service_role;
grant execute on function public.admin_site_publish(uuid, uuid, timestamptz) to service_role;
grant execute on function public.admin_site_discard(uuid, uuid, timestamptz) to service_role;
grant execute on function public.admin_site_restore(uuid, uuid) to service_role;

commit;
