-- 0009_media: photos and videos the team uploads from the portal, and what the public site shows.
--
-- Additive only, in one transaction. It is applied to the shared database while production still runs the step 8
-- code, which reads events and every function below by named columns and keys, so it drops and renames nothing that
-- code uses. Replaced functions keep their name and arguments, and their answers only gain keys:
--   admin_event_json     can_delete is also false while the event has media
--   admin_event          the answer gains media (how many ready items the event has)
--   admin_overview       each event gains media (the same count)
--   admin_event_delete   also refuses an event with media: in_use, DETAIL 'media'
--
--   * media: one row per photo or video. The files are in Vercel Blob (storage 'blob'), or, for the seeded items,
--     in the site's own public/media folder (storage 'site'). Each row has a main file and a small image: a photo's
--     thumbnail, or a video's poster frame. Pathnames are kept, so the URLs can be rebuilt on another store.
--     A row is 'uploading' from POST media/upload until POST media/confirm has checked its files, then 'ready'.
--     New uploads are hidden. A photo is shown only with alt text and a video only with a caption (its title).
--     Places: event_position (the order on its event's board, for every ready item on an event),
--     gallery_position (the gallery, in order; null is not in the gallery), home_position (the home strip, 1 to 4,
--     photos only) and feature ('reel' or 'drone', one video each). A hidden item keeps its places; the site shows
--     only items that are ready and visible.
--   * events.id is referenced with on delete restrict: an event with media cannot be deleted.
--   * Functions, all for service_role only:
--       admin_media_item_json(id)              one item as the portal shows it
--       admin_media_used_bytes()               bytes held in Blob, uploads under way included
--       admin_media_places()                   the home strip, the gallery, the reel and the drone, as ids
--       admin_media_permission(event_id)       the photo-permission panel of an event's Photos part
--       admin_media(slug)                      what the Media tab (slug null) or an event's Photos part shows
--       admin_media_upload(...)                a new row, 'uploading', and the pathnames its files go to
--       admin_media_confirm(actor, id, file_url, thumb_url)  after the files were checked: ready, hidden
--       admin_media_update(actor, id, fields)  caption, alt, note, date label, credit, focus, visible, event
--       admin_media_place(actor, list, slug, ids)            the order of an event, the gallery or the home strip
--       admin_media_feature(actor, id, feature)               the reel and the drone slot
--       admin_media_deletable(actor, id)       may this person delete it, and which files go
--       admin_media_delete(actor, id)          the row, once its files are gone
--       admin_media_unfinished()               uploads started more than 24 hours ago and never confirmed
--       admin_media_clear(actor, ids)          owner: removes those rows, once their files are gone
--       public_media()                         what GET /api/media answers
--
-- Every change and its audit_log row happen in one transaction. Each write function first takes one transaction
-- lock for all media (pg_advisory_xact_lock), so places and the storage total never race, then locks the item's row.
-- Audit rows carry ids, counts, kinds, lists and field names: never a caption, alt text, note, credit or file name.
--
-- Errors are raised with SQLSTATE P0001 and a short code as the message. /api/admin turns them into HTTP answers:
--   invalid_media (DETAIL: the field)   a field is missing or out of range
--   media_not_found                     no such item
--   event_not_found                     no event with that slug
--   request_conflict                    the request_id was used for a different upload
--   storage_full (DETAIL: bytes used)   the upload would take the store over 95% of its limit
--   not_ready                           the item's files have not been confirmed yet
--   alt_required                        a photo is shown only with alt text
--   caption_required                    a video is shown only with a caption
--   photos_only                         only photos go on the home strip
--   videos_only                         only videos take the reel or the drone slot
--   list_changed                        the event's items changed since the list was loaded
--   not_yours, was_shown                staff delete only their own upload, and only while it has never been shown
--   not_on_team, owner_only             as in 0005

begin;

-- ---------------------------------------------------------------- media
create table public.media (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  event_id          uuid references public.events (id) on delete restrict,
  kind              text not null check (kind in ('photo', 'video')),
  status            text not null default 'uploading' check (status in ('uploading', 'ready')),
  visible           boolean not null default false,
  storage           text not null default 'blob' check (storage in ('blob', 'site')),
  file_pathname     text not null check (file_pathname ~ '^media/[A-Za-z0-9._/-]{1,200}$' and file_pathname !~ '\.\.'),
  file_url          text check (file_url ~ '^(https://|/)[^[:space:][:cntrl:]]+$' and char_length(file_url) <= 500),
  file_type         text not null check (file_type in ('image/jpeg', 'video/mp4', 'video/quicktime')),
  file_bytes        bigint not null check (file_bytes > 0),
  thumb_pathname    text not null check (thumb_pathname ~ '^media/[A-Za-z0-9._/-]{1,200}$' and thumb_pathname !~ '\.\.'),
  thumb_url         text check (thumb_url ~ '^(https://|/)[^[:space:][:cntrl:]]+$' and char_length(thumb_url) <= 500),
  thumb_bytes       bigint not null check (thumb_bytes > 0),
  width             integer not null check (width between 1 and 20000),
  height            integer not null check (height between 1 and 20000),
  duration_seconds  integer check (duration_seconds between 1 and 86400),
  alt               text check (alt = btrim(alt) and char_length(alt) between 1 and 160 and alt !~ '[[:cntrl:]]'),
  caption           text check (caption = btrim(caption) and char_length(caption) between 1 and 80 and caption !~ '[[:cntrl:]]'),
  note              text check (note = btrim(note) and char_length(note) between 1 and 120 and note !~ '[[:cntrl:]]'),
  date_label        text check (date_label = btrim(date_label) and char_length(date_label) between 1 and 30 and date_label !~ '[[:cntrl:]]'),
  credit            text check (credit = btrim(credit) and char_length(credit) between 1 and 60 and credit !~ '[[:cntrl:]]'),
  focus             text check (focus ~ '^(100|[1-9]?[0-9])% (100|[1-9]?[0-9])%$'),
  event_position    integer check (event_position > 0),
  gallery_position  integer check (gallery_position > 0),
  home_position     integer check (home_position between 1 and 4),
  feature           text check (feature in ('reel', 'drone')),
  request_id        uuid unique,
  uploaded_by       uuid references public.staff (id) on delete set null,
  changed_by        uuid references public.staff (id) on delete set null,
  changed_at        timestamptz,
  first_shown_at    timestamptz,
  constraint media_kind_type_check check (
    case kind when 'photo' then file_type = 'image/jpeg' else file_type in ('video/mp4', 'video/quicktime') end
  ),
  constraint media_duration_video_check check (kind = 'video' or duration_seconds is null),
  constraint media_ready_check check (status = 'uploading' or (file_url is not null and thumb_url is not null)),
  constraint media_visible_check check (
    not visible
    or (status = 'ready' and first_shown_at is not null
        and case kind when 'photo' then alt is not null else caption is not null end)
  ),
  -- every ready item on an event has its place in the event's order; nothing else has one
  constraint media_event_place_check check ((event_position is not null) = (event_id is not null and status = 'ready')),
  constraint media_places_ready_check check (status = 'ready' or (gallery_position is null and home_position is null and feature is null)),
  constraint media_home_photo_check check (home_position is null or kind = 'photo'),
  constraint media_feature_video_check check (feature is null or kind = 'video'),
  constraint media_event_position_key unique (event_id, event_position) deferrable initially deferred,
  constraint media_gallery_position_key unique (gallery_position) deferrable initially deferred,
  constraint media_home_position_key unique (home_position) deferrable initially deferred,
  -- one reel and one drone video
  constraint media_feature_key unique (feature)
);
comment on table public.media is
  'One photo or video per row: its files (in Vercel Blob, or the site''s own public/media for seeded items), its words and its places on the site. The site shows only rows that are ready and visible.';
comment on column public.media.storage is
  'blob: the files are in the Vercel Blob store and are deleted from it with the row. site: seeded files in the repository''s public/media, served by the site itself.';
comment on column public.media.file_pathname is
  'Where the main file is in the store: media/<event slug or "site">/<row id>-<random>.<ext>. Kept, so the URL can be rebuilt on another store.';
comment on column public.media.thumb_pathname is
  'A photo''s thumbnail (at most 640 px), or a video''s poster frame. For a seeded photo, the main file itself.';
comment on column public.media.file_bytes is 'The size of the main file. Declared at upload, checked against the store at confirm.';
comment on column public.media.caption is 'A photo''s caption, or a video''s title. A video is shown only with one.';
comment on column public.media.alt is 'What the photo shows, for screen readers. A photo is shown only with alt text.';
comment on column public.media.date_label is 'Shown under the caption, such as "Sep 12, 2026". Starts as the event''s date.';
comment on column public.media.focus is 'CSS object-position for cropped tiles, such as "50% 24%". Null is the centre.';
comment on column public.media.first_shown_at is 'When it was first made visible. Staff may delete their own upload only while this is null.';
comment on column public.media.request_id is 'Made by the portal once per file picked. Uploading again with the same id answers the same row.';

create index media_event_id_idx on public.media (event_id);
create index media_uploaded_by_idx on public.media (uploaded_by);
create index media_changed_by_idx on public.media (changed_by);
create unique index media_file_pathname_key on public.media (file_pathname);
create index media_uploading_idx on public.media (created_at) where status = 'uploading';

alter table public.media enable row level security;
revoke all on table public.media from anon, authenticated;
grant select, insert, update, delete on table public.media to service_role;

-- ---------------------------------------------------------------- audit_log
comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status; from step 5 payment, checkin, checkin_undo, registration_corrected, registration_removed, export; step 6 and 7 add the email and payment actions; step 8 adds the event, result, record and claim actions; from step 9 media_upload_started, media_uploaded, media_updated, media_placed, media_featured, media_deleted, media_cleared.';

-- ---------------------------------------------------------------- admin_media_item_json
create function public.admin_media_item_json(p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'kind', m.kind, 'status', m.status, 'visible', m.visible, 'storage', m.storage,
    'event', e.slug, 'event_name', e.name, 'event_date', e.event_date,
    'url', m.file_url, 'thumb_url', m.thumb_url, 'file_type', m.file_type,
    'bytes', m.file_bytes + case when m.thumb_pathname = m.file_pathname then 0 else m.thumb_bytes end,
    'width', m.width, 'height', m.height, 'duration', m.duration_seconds,
    'alt', m.alt, 'caption', m.caption, 'note', m.note, 'date_label', m.date_label, 'credit', m.credit,
    'focus', m.focus,
    'event_position', m.event_position, 'gallery_position', m.gallery_position,
    'home_position', m.home_position, 'feature', m.feature,
    'uploaded_by', u.display_name, 'uploaded_by_id', m.uploaded_by, 'created_at', m.created_at,
    'changed_by', c.display_name, 'changed_at', m.changed_at,
    'shown_at', m.first_shown_at,
    'unfinished', m.status = 'uploading' and m.created_at < now() - interval '24 hours'
  )
    from public.media as m
    left join public.events as e on e.id = m.event_id
    left join public.staff as u on u.id = m.uploaded_by
    left join public.staff as c on c.id = m.changed_by
   where m.id = p_id;
$$;

comment on function public.admin_media_item_json(uuid) is
  'One item as the portal shows it: its files'' URLs and size, its words, its places, and who uploaded and last changed it. No pathnames.';

-- ---------------------------------------------------------------- admin_media_used_bytes
create function public.admin_media_used_bytes()
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(m.file_bytes + case when m.thumb_pathname = m.file_pathname then 0 else m.thumb_bytes end), 0)::bigint
    from public.media as m
   where m.storage = 'blob';
$$;

comment on function public.admin_media_used_bytes() is
  'Bytes in the Blob store: every blob row, uploads under way included (by their declared sizes). Seeded site files do not count.';

-- ---------------------------------------------------------------- admin_media_places
create function public.admin_media_places()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'home',    coalesce((select jsonb_agg(m.id order by m.home_position) from public.media as m
                          where m.home_position is not null), '[]'::jsonb),
    'gallery', coalesce((select jsonb_agg(m.id order by m.gallery_position) from public.media as m
                          where m.gallery_position is not null), '[]'::jsonb),
    'reel',    (select to_jsonb(m.id) from public.media as m where m.feature = 'reel'),
    'drone',   (select to_jsonb(m.id) from public.media as m where m.feature = 'drone')
  );
$$;

comment on function public.admin_media_places() is
  'The home strip and the gallery as ids in order, and the reel''s and the drone slot''s ids (or null). Hidden items included.';

-- ---------------------------------------------------------------- admin_media_permission
create function public.admin_media_permission(p_event_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'registrations', count(distinct r.id)::integer,
    'people', count(n.id)::integer,
    'no_permission', count(n.id) filter (where not r.photo_permission)::integer,
    'no_permission_registrations', count(distinct r.id) filter (where not r.photo_permission)::integer,
    'names', coalesce(jsonb_agg(n.full_name order by r.created_at, r.id, n.seq)
                        filter (where not r.photo_permission and n.id is not null), '[]'::jsonb),
    'privacy_notes', count(distinct r.id) filter (where nullif(btrim(r.privacy_note), '') is not null)::integer
  )
    from public.registrations as r
    left join public.entrants as n on n.registration_id = r.id
   where r.event_id = p_event_id;
$$;

comment on function public.admin_media_permission(uuid) is
  'The photo-permission panel: people on the event whose sign-up did not give photo permission, with their names, and how many sign-ups sent a privacy note.';

-- ---------------------------------------------------------------- admin_media
create function public.admin_media(p_event_slug text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  if p_event_slug is not null then
    select id into v_event_id from public.events where slug = p_event_slug;
    if not found then
      return null;
    end if;
  end if;

  return jsonb_build_object(
    'event', p_event_slug,
    'items', coalesce((
      select jsonb_agg(public.admin_media_item_json(m.id)
                       order by case when v_event_id is null then null else m.event_position end nulls last,
                                m.created_at desc, m.id)
        from public.media as m
       where v_event_id is null or m.event_id = v_event_id
    ), '[]'::jsonb),
    'places', public.admin_media_places(),
    'used_bytes', public.admin_media_used_bytes(),
    'unfinished', (select count(*) from public.media
                    where status = 'uploading' and created_at < now() - interval '24 hours')::integer,
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('slug', e.slug, 'name', e.name, 'event_date', e.event_date,
                                          'status', e.status)
                       order by e.event_date desc, e.slug)
        from public.events as e
    ), '[]'::jsonb),
    'permission', case when v_event_id is null then null else public.admin_media_permission(v_event_id) end
  );
end;
$$;

comment on function public.admin_media(text) is
  'The Media tab (slug null: every item, newest first) or an event''s Photos part (its items in the event''s order, then uploads under way, with the photo-permission panel). Also the places, the bytes in the store, unfinished uploads and the events to choose from. Null when there is no such event.';

-- ---------------------------------------------------------------- admin_media_files_json (internal)
create function public.admin_media_files_json(p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_array(
    jsonb_build_object('role', 'file', 'pathname', m.file_pathname, 'type', m.file_type, 'size', m.file_bytes),
    jsonb_build_object('role', 'thumb', 'pathname', m.thumb_pathname, 'type', 'image/jpeg', 'size', m.thumb_bytes)
  )
    from public.media as m
   where m.id = p_id;
$$;

comment on function public.admin_media_files_json(uuid) is
  'An item''s two files: pathname, content type and declared size. For the presigned upload URLs and the confirm check.';

-- ---------------------------------------------------------------- admin_media_upload
create function public.admin_media_upload(
  p_actor       uuid,
  p_request_id  uuid,
  p_event_slug  text,
  p_kind        text,
  p_file_type   text,
  p_file_bytes  bigint,
  p_thumb_bytes bigint,
  p_width       integer,
  p_height      integer,
  p_duration    integer,
  p_limit_bytes bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_e     public.events%rowtype;
  v_m     public.media%rowtype;
  v_id    uuid := gen_random_uuid();
  v_base  text;
  v_used  bigint;
begin
  perform public.admin_actor(p_actor, false);
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'request_id';
  end if;
  if p_kind is null or p_kind not in ('photo', 'video') then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'kind';
  end if;
  if p_file_type is null
     or (p_kind = 'photo' and p_file_type <> 'image/jpeg')
     or (p_kind = 'video' and p_file_type not in ('video/mp4', 'video/quicktime')) then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'type';
  end if;
  if p_file_bytes is null or p_file_bytes < 1 or p_thumb_bytes is null or p_thumb_bytes < 1 then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'size';
  end if;
  if p_event_slug is not null then
    select * into v_e from public.events where slug = p_event_slug;
    if not found then
      raise exception using errcode = 'P0001', message = 'event_not_found';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('public.media'));

  -- The same request again answers the same row: the files go to the same pathnames.
  select * into v_m from public.media where request_id = p_request_id for update;
  if found then
    if v_m.kind <> p_kind or v_m.event_id is distinct from v_e.id or v_m.file_type <> p_file_type
       or v_m.file_bytes <> p_file_bytes or v_m.thumb_bytes <> p_thumb_bytes then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    return jsonb_build_object('replayed', true, 'media', public.admin_media_item_json(v_m.id),
                              'files', public.admin_media_files_json(v_m.id));
  end if;

  v_used := public.admin_media_used_bytes();
  if p_limit_bytes is not null and v_used + p_file_bytes + p_thumb_bytes > floor(p_limit_bytes * 0.95) then
    raise exception using errcode = 'P0001', message = 'storage_full', detail = v_used::text;
  end if;

  -- media/<event slug or "site">/<row id>-<12 random hex>.<ext>; the first 12 hex digits of a v4 uuid are random
  v_base := 'media/' || coalesce(v_e.slug, 'site') || '/' || v_id::text || '-'
            || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.media (id, event_id, kind, status, visible, storage,
                            file_pathname, file_type, file_bytes, thumb_pathname, thumb_bytes,
                            width, height, duration_seconds, date_label, request_id, uploaded_by)
  values (v_id, v_e.id, p_kind, 'uploading', false, 'blob',
          v_base || case p_file_type when 'image/jpeg' then '.jpg' when 'video/mp4' then '.mp4' else '.mov' end,
          p_file_type, p_file_bytes,
          v_base || case p_kind when 'photo' then '-thumb.jpg' else '-poster.jpg' end, p_thumb_bytes,
          p_width, p_height, case when p_kind = 'video' then p_duration end,
          case when v_e.id is not null then to_char(v_e.event_date, 'Mon FMDD, YYYY') end,
          p_request_id, p_actor);

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'media_upload_started', 'media', v_id,
          jsonb_build_object('kind', p_kind, 'event', v_e.slug, 'bytes', p_file_bytes + p_thumb_bytes));

  return jsonb_build_object('replayed', false, 'media', public.admin_media_item_json(v_id),
                            'files', public.admin_media_files_json(v_id));
end;
$$;

comment on function public.admin_media_upload(uuid, uuid, text, text, text, bigint, bigint, integer, integer, integer, bigint) is
  'Owners and staff: a new hidden row, uploading, and the two pathnames its files go to. Refuses storage_full when the store would pass 95% of p_limit_bytes (null: no limit). The same request_id answers the same row.';

-- ---------------------------------------------------------------- admin_media_confirm
create function public.admin_media_confirm(p_actor uuid, p_id uuid, p_file_url text, p_thumb_url text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_m public.media%rowtype;
begin
  perform public.admin_actor(p_actor, false);
  perform pg_advisory_xact_lock(hashtext('public.media'));
  select * into v_m from public.media where id = p_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'media_not_found';
  end if;
  if v_m.status = 'ready' then
    return jsonb_build_object('changed', false, 'media', public.admin_media_item_json(v_m.id));
  end if;
  if p_file_url is null or p_thumb_url is null then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'url';
  end if;

  update public.media
     set status = 'ready', file_url = p_file_url, thumb_url = p_thumb_url,
         event_position = case when v_m.event_id is null then null
                               else coalesce((select max(x.event_position) from public.media as x
                                               where x.event_id = v_m.event_id), 0) + 1 end
   where id = v_m.id;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'media_uploaded', 'media', v_m.id,
          jsonb_build_object('kind', v_m.kind, 'event_id', v_m.event_id,
                             'bytes', v_m.file_bytes + v_m.thumb_bytes));

  return jsonb_build_object('changed', true, 'media', public.admin_media_item_json(v_m.id));
end;
$$;

comment on function public.admin_media_confirm(uuid, uuid, text, text) is
  'Owners and staff, once /api/admin has checked both files in the store: the row is ready, still hidden, last in its event''s order. Ready already: changes nothing.';

-- ---------------------------------------------------------------- admin_media_update
create function public.admin_media_update(p_actor uuid, p_id uuid, p_fields jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_m       public.media%rowtype;
  v_new     public.media%rowtype;
  v_e       public.events%rowtype;
  v_old_e   public.events%rowtype;
  v_key     text;
  v_fields  text[] := '{}';
begin
  perform public.admin_actor(p_actor, false);
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'fields';
  end if;
  for v_key in select jsonb_object_keys(p_fields) loop
    if v_key not in ('caption', 'alt', 'note', 'date_label', 'credit', 'focus', 'visible', 'event') then
      raise exception using errcode = 'P0001', message = 'invalid_media', detail = v_key;
    end if;
  end loop;

  perform pg_advisory_xact_lock(hashtext('public.media'));
  select * into v_m from public.media where id = p_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'media_not_found';
  end if;
  v_new := v_m;

  -- Text fields: a JSON null or an empty string clears them.
  if p_fields ? 'caption'    then v_new.caption    := nullif(btrim(p_fields ->> 'caption'), ''); end if;
  if p_fields ? 'alt'        then v_new.alt        := nullif(btrim(p_fields ->> 'alt'), ''); end if;
  if p_fields ? 'note'       then v_new.note       := nullif(btrim(p_fields ->> 'note'), ''); end if;
  if p_fields ? 'date_label' then v_new.date_label := nullif(btrim(p_fields ->> 'date_label'), ''); end if;
  if p_fields ? 'credit'     then v_new.credit     := nullif(btrim(p_fields ->> 'credit'), ''); end if;
  if p_fields ? 'focus'      then v_new.focus      := nullif(btrim(p_fields ->> 'focus'), ''); end if;
  if p_fields ? 'visible' then
    if jsonb_typeof(p_fields -> 'visible') <> 'boolean' then
      raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'visible';
    end if;
    v_new.visible := (p_fields ->> 'visible')::boolean;
  end if;
  if p_fields ? 'event' then
    if jsonb_typeof(p_fields -> 'event') = 'null' then
      v_new.event_id := null;
    else
      select * into v_e from public.events where slug = p_fields ->> 'event';
      if not found then
        raise exception using errcode = 'P0001', message = 'event_not_found';
      end if;
      v_new.event_id := v_e.id;
    end if;
  end if;

  if v_new.visible and v_m.status <> 'ready' then
    raise exception using errcode = 'P0001', message = 'not_ready';
  end if;
  if v_new.visible and v_m.kind = 'photo' and v_new.alt is null then
    raise exception using errcode = 'P0001', message = 'alt_required';
  end if;
  if v_new.visible and v_m.kind = 'video' and v_new.caption is null then
    raise exception using errcode = 'P0001', message = 'caption_required';
  end if;

  if v_new.event_id is distinct from v_m.event_id then
    v_fields := v_fields || 'event'::text;
    -- last in the new event's order
    v_new.event_position := case when v_new.event_id is null or v_m.status <> 'ready' then null
                                 else coalesce((select max(x.event_position) from public.media as x
                                                 where x.event_id = v_new.event_id), 0) + 1 end;
    -- a date label that was the old event's date follows the event, unless one was given
    if not (p_fields ? 'date_label') then
      select * into v_old_e from public.events where id = v_m.event_id;
      if v_m.date_label is not distinct from
         (case when v_old_e.id is not null then to_char(v_old_e.event_date, 'Mon FMDD, YYYY') end) then
        v_new.date_label := case when v_e.id is not null then to_char(v_e.event_date, 'Mon FMDD, YYYY') end;
      end if;
    end if;
  end if;
  if v_new.caption    is distinct from v_m.caption    then v_fields := v_fields || 'caption'::text; end if;
  if v_new.alt        is distinct from v_m.alt        then v_fields := v_fields || 'alt'::text; end if;
  if v_new.note       is distinct from v_m.note       then v_fields := v_fields || 'note'::text; end if;
  if v_new.date_label is distinct from v_m.date_label then v_fields := v_fields || 'date_label'::text; end if;
  if v_new.credit     is distinct from v_m.credit     then v_fields := v_fields || 'credit'::text; end if;
  if v_new.focus      is distinct from v_m.focus      then v_fields := v_fields || 'focus'::text; end if;
  if v_new.visible    is distinct from v_m.visible    then v_fields := v_fields || 'visible'::text; end if;

  if cardinality(v_fields) = 0 then
    return jsonb_build_object('changed', false, 'fields', '[]'::jsonb, 'media', public.admin_media_item_json(v_m.id));
  end if;

  update public.media
     set caption = v_new.caption, alt = v_new.alt, note = v_new.note, date_label = v_new.date_label,
         credit = v_new.credit, focus = v_new.focus, visible = v_new.visible,
         event_id = v_new.event_id, event_position = v_new.event_position,
         first_shown_at = case when v_new.visible then coalesce(v_m.first_shown_at, now()) else v_m.first_shown_at end,
         changed_by = p_actor, changed_at = now()
   where id = v_m.id;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'media_updated', 'media', v_m.id,
          jsonb_build_object('kind', v_m.kind, 'fields', to_jsonb(v_fields), 'visible', v_new.visible,
                             'event_id', v_new.event_id));

  return jsonb_build_object('changed', true, 'fields', to_jsonb(v_fields),
                            'media', public.admin_media_item_json(v_m.id));
end;
$$;

comment on function public.admin_media_update(uuid, uuid, jsonb) is
  'Owners and staff: changes any of caption, alt, note, date_label, credit, focus, visible and event (a slug, or null for none). A photo is shown only with alt text, a video only with a caption. Moving to another event puts it last there.';

-- ---------------------------------------------------------------- admin_media_place
create function public.admin_media_place(p_actor uuid, p_list text, p_event_slug text, p_ids uuid[])
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_e        public.events%rowtype;
  v_current  uuid[];
  v_ids      uuid[] := coalesce(p_ids, '{}');
begin
  perform public.admin_actor(p_actor, false);
  if p_list is null or p_list not in ('event', 'gallery', 'home') then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'list';
  end if;
  if array_position(v_ids, null) is not null
     or (select count(distinct x) from unnest(v_ids) as x) <> cardinality(v_ids)
     or (p_list = 'home' and cardinality(v_ids) > 4)
     or cardinality(v_ids) > 500 then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'ids';
  end if;
  if p_list = 'event' then
    select * into v_e from public.events where slug = p_event_slug;
    if not found then
      raise exception using errcode = 'P0001', message = 'event_not_found';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('public.media'));

  if p_list = 'event' then
    select coalesce(array_agg(m.id order by m.event_position, m.id), '{}') into v_current
      from public.media as m where m.event_id = v_e.id and m.status = 'ready';
    -- the order of every ready item on the event, no more and no fewer
    if (select coalesce(array_agg(x order by x), '{}') from unnest(v_ids) as x)
       <> (select coalesce(array_agg(x order by x), '{}') from unnest(v_current) as x) then
      raise exception using errcode = 'P0001', message = 'list_changed';
    end if;
  else
    if exists (select 1 from unnest(v_ids) as x where not exists (select 1 from public.media as m where m.id = x)) then
      raise exception using errcode = 'P0001', message = 'media_not_found';
    end if;
    if exists (select 1 from public.media as m where m.id = any(v_ids) and m.status <> 'ready') then
      raise exception using errcode = 'P0001', message = 'not_ready';
    end if;
    if p_list = 'home' and exists (select 1 from public.media as m where m.id = any(v_ids) and m.kind <> 'photo') then
      raise exception using errcode = 'P0001', message = 'photos_only';
    end if;
    if p_list = 'gallery' then
      select coalesce(array_agg(m.id order by m.gallery_position), '{}') into v_current
        from public.media as m where m.gallery_position is not null;
    else
      select coalesce(array_agg(m.id order by m.home_position), '{}') into v_current
        from public.media as m where m.home_position is not null;
    end if;
  end if;

  if v_current = v_ids then
    return jsonb_build_object('changed', false, 'list', p_list, 'places', public.admin_media_places(),
                              'ids', to_jsonb(v_ids));
  end if;

  -- every row whose place changes, in id order
  perform 1 from public.media as m where m.id = any(v_current || v_ids) order by m.id for update;

  if p_list = 'event' then
    update public.media as m set event_position = o.ord
      from unnest(v_ids) with ordinality as o(id, ord)
     where m.id = o.id;
  elsif p_list = 'gallery' then
    update public.media set gallery_position = null where gallery_position is not null and not (id = any(v_ids));
    update public.media as m set gallery_position = o.ord
      from unnest(v_ids) with ordinality as o(id, ord)
     where m.id = o.id;
  else
    update public.media set home_position = null where home_position is not null and not (id = any(v_ids));
    update public.media as m set home_position = o.ord
      from unnest(v_ids) with ordinality as o(id, ord)
     where m.id = o.id;
  end if;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'media_placed', case when p_list = 'event' then 'event' end, v_e.id,
          jsonb_build_object('list', p_list, 'event', v_e.slug, 'count', cardinality(v_ids),
                             'was', cardinality(v_current)));

  return jsonb_build_object('changed', true, 'list', p_list, 'places', public.admin_media_places(),
                            'ids', to_jsonb(v_ids));
end;
$$;

comment on function public.admin_media_place(uuid, text, text, uuid[]) is
  'Owners and staff. event: the new order of every ready item on the event (list_changed if the set differs). gallery: the gallery''s items in order (up to 500); the rest leave it. home: up to four photos in order; the rest leave it.';

-- ---------------------------------------------------------------- admin_media_feature
create function public.admin_media_feature(p_actor uuid, p_id uuid, p_feature text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_m     public.media%rowtype;
  v_prev  uuid;
begin
  perform public.admin_actor(p_actor, false);
  if p_feature is not null and p_feature not in ('reel', 'drone') then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'feature';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.media'));
  select * into v_m from public.media where id = p_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'media_not_found';
  end if;
  if v_m.kind <> 'video' then
    raise exception using errcode = 'P0001', message = 'videos_only';
  end if;
  if v_m.status <> 'ready' then
    raise exception using errcode = 'P0001', message = 'not_ready';
  end if;
  if v_m.feature is not distinct from p_feature then
    return jsonb_build_object('changed', false, 'media', public.admin_media_item_json(v_m.id),
                              'places', public.admin_media_places());
  end if;

  -- the video that had the slot gives it up
  if p_feature is not null then
    select id into v_prev from public.media where feature = p_feature for update;
    if found then
      update public.media set feature = null, changed_by = p_actor, changed_at = now() where id = v_prev;
    end if;
  end if;
  update public.media set feature = p_feature, changed_by = p_actor, changed_at = now() where id = v_m.id;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'media_featured', 'media', v_m.id,
          jsonb_build_object('feature', coalesce(p_feature, v_m.feature), 'set', p_feature is not null,
                             'previous', v_prev));

  return jsonb_build_object('changed', true, 'media', public.admin_media_item_json(v_m.id),
                            'places', public.admin_media_places());
end;
$$;

comment on function public.admin_media_feature(uuid, uuid, text) is
  'Owners and staff: makes a ready video the reel or the drone video (the video that had that slot gives it up), or, with null, takes its slot away.';

-- ---------------------------------------------------------------- admin_media_deletable
create function public.admin_media_deletable(p_actor uuid, p_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_role  text;
  v_m     public.media%rowtype;
begin
  v_role := public.admin_actor(p_actor, false);
  select * into v_m from public.media where id = p_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'media_not_found';
  end if;
  if v_role <> 'owner' then
    if v_m.uploaded_by is distinct from p_actor then
      raise exception using errcode = 'P0001', message = 'not_yours';
    end if;
    if v_m.visible or v_m.first_shown_at is not null then
      raise exception using errcode = 'P0001', message = 'was_shown';
    end if;
  end if;
  return jsonb_build_object(
    'id', v_m.id, 'storage', v_m.storage,
    'pathnames', case when v_m.storage = 'blob' then to_jsonb(array[v_m.file_pathname, v_m.thumb_pathname])
                      else '[]'::jsonb end
  );
end;
$$;

comment on function public.admin_media_deletable(uuid, uuid) is
  'Whether this person may delete the item (owners: anything; staff: their own upload while it has never been shown), and the pathnames to delete from the store first. Changes nothing.';

-- ---------------------------------------------------------------- admin_media_delete
create function public.admin_media_delete(p_actor uuid, p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_role  text;
  v_m     public.media%rowtype;
begin
  v_role := public.admin_actor(p_actor, false);
  perform pg_advisory_xact_lock(hashtext('public.media'));
  select * into v_m from public.media where id = p_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'media_not_found';
  end if;
  -- The files are already gone, so the row goes too: whether it was shown was checked before they went.
  if v_role <> 'owner' and v_m.uploaded_by is distinct from p_actor then
    raise exception using errcode = 'P0001', message = 'not_yours';
  end if;

  delete from public.media where id = v_m.id;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'media_deleted', 'media', v_m.id,
          jsonb_build_object('kind', v_m.kind, 'event_id', v_m.event_id, 'storage', v_m.storage,
                             'status', v_m.status, 'was_shown', v_m.first_shown_at is not null,
                             'feature', v_m.feature));

  return jsonb_build_object('deleted', v_m.id, 'places', public.admin_media_places());
end;
$$;

comment on function public.admin_media_delete(uuid, uuid) is
  'Deletes the row once /api/admin has deleted its files from the store. Call admin_media_deletable first.';

-- ---------------------------------------------------------------- admin_media_unfinished
create function public.admin_media_unfinished()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'storage', m.storage,
           'pathnames', to_jsonb(array[m.file_pathname, m.thumb_pathname])
         ) order by m.created_at, m.id), '[]'::jsonb)
    from public.media as m
   where m.status = 'uploading' and m.created_at < now() - interval '24 hours';
$$;

comment on function public.admin_media_unfinished() is
  'Uploads started more than 24 hours ago and never confirmed, with the pathnames to delete from the store.';

-- ---------------------------------------------------------------- admin_media_clear
create function public.admin_media_clear(p_actor uuid, p_ids uuid[])
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_n integer;
begin
  perform public.admin_actor(p_actor, true);
  perform pg_advisory_xact_lock(hashtext('public.media'));
  with gone as (
    delete from public.media
     where id = any(coalesce(p_ids, '{}'))
       and status = 'uploading' and created_at < now() - interval '24 hours'
    returning 1
  )
  select count(*) into v_n from gone;

  if v_n > 0 then
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'media_cleared', null, null, jsonb_build_object('count', v_n));
  end if;
  return jsonb_build_object('cleared', v_n);
end;
$$;

comment on function public.admin_media_clear(uuid, uuid[]) is
  'Owner only: removes the given rows that are still unfinished (uploading for more than 24 hours), once /api/admin has deleted their files.';

-- ---------------------------------------------------------------- public_media
create function public.public_media()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with v as (
    select m.id, m.event_position, m.gallery_position, m.home_position, m.feature,
           e.slug, e.name, e.event_date, (e.id is not null and e.status <> 'draft') as listed,
           jsonb_build_object(
             'id', m.id, 'kind', m.kind, 'url', m.file_url, 'thumb_url', m.thumb_url,
             'width', m.width, 'height', m.height, 'duration', m.duration_seconds,
             'alt', m.alt, 'caption', m.caption, 'note', m.note, 'date_label', m.date_label,
             'credit', m.credit, 'focus', m.focus
           ) as j
      from public.media as m
      left join public.events as e on e.id = m.event_id
     where m.status = 'ready' and m.visible
  )
  select jsonb_build_object(
    'home',    coalesce((select jsonb_agg(v.j order by v.home_position) from v
                          where v.home_position is not null), '[]'::jsonb),
    -- a gallery item names its event, unless the event is a draft
    'gallery', coalesce((select jsonb_agg(v.j || jsonb_build_object('event',
                                  case when v.listed then jsonb_build_object('slug', v.slug, 'name', v.name,
                                                                             'date', v.event_date) end)
                                  order by v.gallery_position)
                           from v where v.gallery_position is not null), '[]'::jsonb),
    'events',  coalesce((select jsonb_object_agg(x.slug, x.items)
                           from (select v.slug, jsonb_agg(v.j order by v.event_position, v.id) as items
                                   from v where v.listed group by v.slug) as x), '{}'::jsonb),
    'reel',    (select v.j from v where v.feature = 'reel'),
    'drone',   (select v.j from v where v.feature = 'drone')
  );
$$;

comment on function public.public_media() is
  'What GET /api/media answers: the home strip, the gallery, each listed event''s items in its order, the reel and the drone video. Only ready, visible items; nothing about who uploaded or changed them, no pathnames. Called by /api/media only.';

-- ---------------------------------------------------------------- admin_event_json (replaced: media blocks delete)
create or replace function public.admin_event_json(p_event_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id, 'slug', e.slug, 'name', e.name, 'status', e.status, 'kind', e.kind,
    'event_date', e.event_date, 'checkin_time', e.checkin_time, 'start_time', e.start_time, 'sunset_time', e.sunset_time,
    'venue', e.venue, 'address', e.address, 'city', e.city, 'capacity', e.capacity,
    'fee_adult_cents', e.fee_adult_cents, 'fee_youth_cents', e.fee_youth_cents,
    'host_fee_cents', e.host_fee_cents, 'host_up_to', e.host_up_to,
    'challenges', to_jsonb(e.challenges), 'schedule', e.schedule,
    'created_at', e.created_at, 'updated_at', e.updated_at,
    'results_published_at', e.results_published_at,
    -- a draft that nothing points at
    'can_delete', e.status = 'draft'
                  and not exists (select 1 from public.registrations as x where x.event_id = e.id)
                  and not exists (select 1 from public.messages as x where x.event_id = e.id)
                  and not exists (select 1 from public.email_log as x where x.event_id = e.id)
                  and not exists (select 1 from public.results as x where x.event_id = e.id)
                  and not exists (select 1 from public.payments as x where x.event_id = e.id)
                  and not exists (select 1 from public.media as x where x.event_id = e.id)
  )
    from public.events as e
   where e.id = p_event_id;
$$;

-- ---------------------------------------------------------------- admin_event (replaced: media count)
create or replace function public.admin_event(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'today', (now() at time zone 'America/New_York')::date,
    'event', public.admin_event_json(e.id),
    'totals', public.admin_event_totals(e.id),
    'results', public.admin_results_summary(e.id),
    'media', (select count(*) from public.media as x where x.event_id = e.id and x.status = 'ready')::integer,
    'registrations', coalesce((
      select jsonb_agg(public.admin_registration_json(r.id) order by r.created_at, r.id)
        from public.registrations as r
       where r.event_id = e.id
    ), '[]'::jsonb)
  )
    from public.events as e
   where e.slug = p_slug;
$$;

comment on function public.admin_event(text) is
  'One event (any status, drafts and past ones included) with every field, its totals, a results summary, how many photos and videos it has, and every sign-up with its people, oldest sign-up first. Null when there is no such event. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_overview (replaced: media per event)
create or replace function public.admin_overview()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with today as (
    select (now() at time zone 'America/New_York')::date as d
  ),
  ev as (
    select e.*, e.event_date >= (select d from today) as upcoming
      from public.events as e
  )
  select jsonb_build_object(
    'today', (select d from today),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',                   ev.id,
               'slug',                 ev.slug,
               'name',                 ev.name,
               'status',               ev.status,
               'kind',                 ev.kind,
               'event_date',           ev.event_date,
               'start_time',           ev.start_time,
               'city',                 ev.city,
               'capacity',             ev.capacity,
               'upcoming',             ev.upcoming,
               'registrations',        r.registrations,
               'going',                n.adults + n.youth,
               'adults',               n.adults,
               'youth',                n.youth,
               'unpaid_registrations', r.unpaid,
               'owed_cents',           r.owed_cents,
               'volunteers',           m.volunteers,
               'new_messages',         m.new_messages,
               'updated_at',           ev.updated_at,
               'results',              s.results,
               'results_published_at', ev.results_published_at,
               'open_claims',          m.open_claims,
               'media',                p.media
             )
             -- upcoming events first, soonest first; then past events, latest first
             order by ev.upcoming desc,
                      case when ev.upcoming then ev.event_date end asc,
                      ev.event_date desc,
                      ev.start_time nulls last,
                      ev.slug)
        from ev
        cross join lateral (
          select count(*)::integer                                                   as registrations,
                 count(*) filter (where x.payment_status = 'unpaid')::integer        as unpaid,
                 coalesce(sum(x.total_cents) filter (where x.payment_status = 'unpaid'), 0)::bigint as owed_cents
            from public.registrations as x
           where x.event_id = ev.id
        ) as r
        cross join lateral (
          select count(*) filter (where y.division = 'adult')::integer as adults,
                 count(*) filter (where y.division = 'youth')::integer as youth
            from public.entrants as y
           where y.event_id = ev.id
        ) as n
        cross join lateral (
          select count(distinct lower(btrim(z.from_email)))
                   filter (where z.kind = 'volunteer' and z.from_email is not null)::integer as volunteers,
                 count(*) filter (where z.status = 'new')::integer                           as new_messages,
                 count(*) filter (where z.kind = 'claim' and z.status <> 'done')::integer    as open_claims
            from public.messages as z
           where z.event_id = ev.id
        ) as m
        cross join lateral (
          select count(*)::integer as results from public.results as w where w.event_id = ev.id
        ) as s
        cross join lateral (
          select count(*)::integer as media from public.media as q where q.event_id = ev.id and q.status = 'ready'
        ) as p
    ), '[]'::jsonb),
    'new_messages',        (select count(*) from public.messages where status = 'new'),
    'pass_emails_waiting', (select count(*) from public.registrations_without_pass_email(null::text))
  );
$$;

comment on function public.admin_overview() is
  'Every event, drafts and past ones included, with registrations, people going (adult and youth), unpaid registrations and what they owe in cents, volunteers, new messages, results, open claims and photos and videos. Also new messages overall and pass emails waiting. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_event_delete (replaced: media)
create or replace function public.admin_event_delete(p_actor uuid, p_slug text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_e public.events%rowtype;
  v_what text;
begin
  perform public.admin_actor(p_actor, true);
  select * into v_e from public.events where slug = p_slug for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;
  v_what := case
    when v_e.status <> 'draft' then 'status'
    when exists (select 1 from public.registrations where event_id = v_e.id) then 'registrations'
    when exists (select 1 from public.messages where event_id = v_e.id) then 'messages'
    when exists (select 1 from public.email_log where event_id = v_e.id) then 'emails'
    when exists (select 1 from public.results where event_id = v_e.id) then 'results'
    when exists (select 1 from public.payments where event_id = v_e.id) then 'payments'
    when exists (select 1 from public.media where event_id = v_e.id) then 'media'
  end;
  if v_what is not null then
    raise exception using errcode = 'P0001', message = 'in_use', detail = v_what;
  end if;

  delete from public.events where id = v_e.id;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'event_deleted', 'event', v_e.id, jsonb_build_object('event', v_e.slug));

  return jsonb_build_object('deleted', jsonb_build_object('id', v_e.id, 'slug', v_e.slug));
end;
$$;

comment on function public.admin_event_delete(uuid, text) is
  'Owner only: deletes a draft with no sign-ups, messages, emails, results, payments or media. Raises in_use (DETAIL what) otherwise.';

-- ---------------------------------------------------------------- access
-- New and remade functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default.
-- Take all of that away and give execute to service_role alone. (A replaced function keeps its grants; they are
-- set again here all the same.) The media table has no sequence: its id is a uuid.
revoke all on function public.admin_media_item_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_media_used_bytes() from public, anon, authenticated;
revoke all on function public.admin_media_places() from public, anon, authenticated;
revoke all on function public.admin_media_permission(uuid) from public, anon, authenticated;
revoke all on function public.admin_media(text) from public, anon, authenticated;
revoke all on function public.admin_media_files_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_media_upload(uuid, uuid, text, text, text, bigint, bigint, integer, integer, integer, bigint) from public, anon, authenticated;
revoke all on function public.admin_media_confirm(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_media_update(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_media_place(uuid, text, text, uuid[]) from public, anon, authenticated;
revoke all on function public.admin_media_feature(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_media_deletable(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_media_delete(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_media_unfinished() from public, anon, authenticated;
revoke all on function public.admin_media_clear(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.public_media() from public, anon, authenticated;
revoke all on function public.admin_event_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_event(text) from public, anon, authenticated;
revoke all on function public.admin_overview() from public, anon, authenticated;
revoke all on function public.admin_event_delete(uuid, text) from public, anon, authenticated;

grant execute on function public.admin_media_item_json(uuid) to service_role;
grant execute on function public.admin_media_used_bytes() to service_role;
grant execute on function public.admin_media_places() to service_role;
grant execute on function public.admin_media_permission(uuid) to service_role;
grant execute on function public.admin_media(text) to service_role;
grant execute on function public.admin_media_files_json(uuid) to service_role;
grant execute on function public.admin_media_upload(uuid, uuid, text, text, text, bigint, bigint, integer, integer, integer, bigint) to service_role;
grant execute on function public.admin_media_confirm(uuid, uuid, text, text) to service_role;
grant execute on function public.admin_media_update(uuid, uuid, jsonb) to service_role;
grant execute on function public.admin_media_place(uuid, text, text, uuid[]) to service_role;
grant execute on function public.admin_media_feature(uuid, uuid, text) to service_role;
grant execute on function public.admin_media_deletable(uuid, uuid) to service_role;
grant execute on function public.admin_media_delete(uuid, uuid) to service_role;
grant execute on function public.admin_media_unfinished() to service_role;
grant execute on function public.admin_media_clear(uuid, uuid[]) to service_role;
grant execute on function public.public_media() to service_role;
grant execute on function public.admin_event_json(uuid) to service_role;
grant execute on function public.admin_event(text) to service_role;
grant execute on function public.admin_overview() to service_role;
grant execute on function public.admin_event_delete(uuid, text) to service_role;

commit;
