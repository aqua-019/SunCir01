-- 0018_flyers: an event's flyers (step 40). A flyer is a photo with a place on its event: up to three, in order.
--
-- Additive, in one transaction: one column with its checks, two functions, and three functions of 0009 replaced under
-- their own names and arguments. It is safe to apply while production runs the code from before step 40: that code
-- reads the three by key, and what they answer only gains keys. Until 0018 is applied, the portal's flyer actions
-- answer 503 flyers_not_ready, Today has no flyer row, and the site shows no flyers.
--
--   * media.flyer_position: 1 to 3, one item per event and place. Only a ready photo on an event has one. The rules of
--     the other places hold: a hidden flyer keeps its place and the site leaves it out, and nothing shows without alt
--     text (media_visible_check). A flyer keeps its place in its event's order too (event_position), as every ready
--     item on an event does, so it goes back there when it stops being a flyer.
--   * New functions, for service_role only:
--       admin_media_flyers(actor, slug, ids)       the event's flyers, in order; the rest stop being flyers
--       admin_events_without_flyer(from, to)       open events between two days with no flyer on the site (Today)
--   * Replaced:
--       admin_media_item_json   gains flyer_position
--       admin_media_update      an item moved to another event stops being a flyer
--       public_media            gains flyers, by event slug, each with its download address; a flyer is left out of the
--                               gallery and of its event's photos
--
-- Errors, raised as in 0009 (SQLSTATE P0001, a short code as the message):
--   photos_only                 a video cannot be a flyer
--   event_only                  a flyer is a photo on this event; one on another event, or on none, is refused
--   invalid_media, media_not_found, event_not_found, not_ready, not_on_team      as in 0009
--
-- Audit rows: media_placed, with list 'flyers'. Ids and counts only.

begin;

-- ---------------------------------------------------------------- media.flyer_position
alter table public.media
  add column flyer_position integer,
  add constraint media_flyer_position_check check (flyer_position between 1 and 3),
  add constraint media_flyer_photo_check check (flyer_position is null or kind = 'photo'),
  add constraint media_flyer_event_check check (flyer_position is null or event_id is not null),
  add constraint media_flyer_ready_check check (flyer_position is null or status = 'ready'),
  add constraint media_flyer_position_key unique (event_id, flyer_position) deferrable initially deferred;
comment on column public.media.flyer_position is
  'The photo''s place among its event''s flyers, 1 to 3; null is not a flyer. A flyer''s alt text says what the flyer says: the event, the date, the time and the price.';

-- ---------------------------------------------------------------- admin_media_item_json (replaced: flyer_position)
create or replace function public.admin_media_item_json(p_id uuid)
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
    'home_position', m.home_position, 'feature', m.feature, 'flyer_position', m.flyer_position,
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

-- ---------------------------------------------------------------- admin_media_flyers
create function public.admin_media_flyers(p_actor uuid, p_event_slug text, p_ids uuid[])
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
  if array_position(v_ids, null) is not null
     or (select count(distinct x) from unnest(v_ids) as x) <> cardinality(v_ids)
     or cardinality(v_ids) > 3 then
    raise exception using errcode = 'P0001', message = 'invalid_media', detail = 'ids';
  end if;
  select * into v_e from public.events where slug = p_event_slug;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;

  perform pg_advisory_xact_lock(hashtext('public.media'));

  if (select count(*) from public.media as m where m.id = any(v_ids)) <> cardinality(v_ids) then
    raise exception using errcode = 'P0001', message = 'media_not_found';
  end if;
  if exists (select 1 from public.media as m where m.id = any(v_ids) and m.kind <> 'photo') then
    raise exception using errcode = 'P0001', message = 'photos_only';
  end if;
  if exists (select 1 from public.media as m where m.id = any(v_ids) and m.event_id is distinct from v_e.id) then
    raise exception using errcode = 'P0001', message = 'event_only';
  end if;
  if exists (select 1 from public.media as m where m.id = any(v_ids) and m.status <> 'ready') then
    raise exception using errcode = 'P0001', message = 'not_ready';
  end if;

  select coalesce(array_agg(m.id order by m.flyer_position), '{}') into v_current
    from public.media as m where m.event_id = v_e.id and m.flyer_position is not null;
  if v_current = v_ids then
    return jsonb_build_object('changed', false, 'list', 'flyers', 'places', public.admin_media_places(),
                              'ids', to_jsonb(v_ids));
  end if;

  -- every row whose place changes, in id order
  perform 1 from public.media as m where m.id = any(v_current || v_ids) order by m.id for update;

  update public.media as m set flyer_position = null
   where m.event_id = v_e.id and m.flyer_position is not null and not (m.id = any(v_ids));
  update public.media as m set flyer_position = o.ord
    from unnest(v_ids) with ordinality as o(id, ord)
   where m.id = o.id;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'media_placed', 'event', v_e.id,
          jsonb_build_object('list', 'flyers', 'event', v_e.slug, 'count', cardinality(v_ids),
                             'was', cardinality(v_current)));

  return jsonb_build_object('changed', true, 'list', 'flyers', 'places', public.admin_media_places(),
                            'ids', to_jsonb(v_ids));
end;
$$;

comment on function public.admin_media_flyers(uuid, text, uuid[]) is
  'Owners and staff: the event''s flyers in order, up to three ready photos on that event. The rest stop being flyers and stay photos on the event.';

-- ---------------------------------------------------------------- admin_media_update (replaced: a moved item is no flyer)
create or replace function public.admin_media_update(p_actor uuid, p_id uuid, p_fields jsonb)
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
    -- a flyer belongs to its event: moved, it stops being one
    v_new.flyer_position := null;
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
         event_id = v_new.event_id, event_position = v_new.event_position, flyer_position = v_new.flyer_position,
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
  'Owners and staff: changes any of caption, alt, note, date_label, credit, focus, visible and event (a slug, or null for none). A photo is shown only with alt text, a video only with a caption. Moving to another event puts it last there, and a flyer stops being one.';

-- ---------------------------------------------------------------- admin_events_without_flyer
create function public.admin_events_without_flyer(p_from date, p_to date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', e.slug, 'name', e.name, 'event_date', e.event_date)
                            order by e.event_date, e.slug), '[]'::jsonb)
    from public.events as e
   where e.status = 'open' and e.event_date between p_from and p_to
     and not exists (select 1 from public.media as m
                      where m.event_id = e.id and m.flyer_position is not null and m.visible);
$$;

comment on function public.admin_events_without_flyer(date, date) is
  'Today''s "No flyer yet": the open events between two days, both included, with no flyer on the site (none, or hidden ones only).';

-- ---------------------------------------------------------------- public_media (replaced: flyers)
create or replace function public.public_media()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with v as (
    select m.id, m.event_position, m.gallery_position, m.home_position, m.feature, m.flyer_position,
           m.storage, m.file_url,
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
    -- a gallery item names its event, unless the event is a draft; a flyer is left out of the gallery and of its event's
    -- photos, and keeps its places there for when it stops being one
    'gallery', coalesce((select jsonb_agg(v.j || jsonb_build_object('event',
                                  case when v.listed then jsonb_build_object('slug', v.slug, 'name', v.name,
                                                                             'date', v.event_date) end)
                                  order by v.gallery_position)
                           from v where v.gallery_position is not null and v.flyer_position is null), '[]'::jsonb),
    'events',  coalesce((select jsonb_object_agg(x.slug, x.items)
                           from (select v.slug, jsonb_agg(v.j order by v.event_position, v.id) as items
                                   from v where v.listed and v.flyer_position is null group by v.slug) as x), '{}'::jsonb),
    -- a flyer's download address is Vercel Blob's own: the file's address with ?download=1, which makes the browser
    -- save it. A seeded file is the site's own, and its link carries the download attribute instead.
    'flyers',  coalesce((select jsonb_object_agg(x.slug, x.items)
                           from (select v.slug,
                                        jsonb_agg(v.j || jsonb_build_object('download_url',
                                                    v.file_url || case v.storage when 'blob' then '?download=1' else '' end)
                                                  order by v.flyer_position) as items
                                   from v where v.listed and v.flyer_position is not null group by v.slug) as x), '{}'::jsonb),
    'reel',    (select v.j from v where v.feature = 'reel'),
    'drone',   (select v.j from v where v.feature = 'drone')
  );
$$;

comment on function public.public_media() is
  'What GET /api/media answers: the home strip, the gallery, each listed event''s items in its order, each listed event''s flyers, the reel and the drone video. Only ready, visible items; nothing about who uploaded or changed them, no pathnames. Called by /api/media only.';

-- ---------------------------------------------------------------- who may run them
revoke all on function public.admin_media_item_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_media_flyers(uuid, text, uuid[]) from public, anon, authenticated;
revoke all on function public.admin_media_update(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_events_without_flyer(date, date) from public, anon, authenticated;
revoke all on function public.public_media() from public, anon, authenticated;

grant execute on function public.admin_media_item_json(uuid) to service_role;
grant execute on function public.admin_media_flyers(uuid, text, uuid[]) to service_role;
grant execute on function public.admin_media_update(uuid, uuid, jsonb) to service_role;
grant execute on function public.admin_events_without_flyer(date, date) to service_role;
grant execute on function public.public_media() to service_role;

commit;
