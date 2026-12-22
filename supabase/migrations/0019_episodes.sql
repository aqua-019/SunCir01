-- 0019_episodes: the winners' episode (step 41). Every month the podcast talks with the winners; the team adds that
-- episode's title and link to its event. The site reads no feed.
--
-- Additive, in one transaction: two columns with their checks, one function, one trigger function and two functions of
-- 0008 replaced under their own names and arguments, and list_public_events dropped and made again, with its grants,
-- because its answer is a table that gains a column. It is safe to apply while production runs the code from before
-- step 41: that code reads all of them by key, and what they answer only gains keys. Until 0019 is applied, the portal's
-- episode action answers 503 episodes_not_ready, and the site shows no episodes.
--
--   * events.episode_title: 1 to 120 characters on one line. events.episode_url: https, at most 300 characters. An
--     event has both or neither. Which hosts a link may be on, and that no tracking part is kept, is the API's rule
--     (public/shared/podcast.js).
--   * events.updated_at does not move with the episode, as it does not with publishing results: the episode is not one
--     of the event's details, so a phone with Details open is not told that they changed elsewhere.
--   * New function, for service_role only:
--       admin_event_episode(actor, slug, title, url)     owners and staff: sets the episode, or clears it (both null)
--   * Replaced:
--       events_touch_updated_at   leaves the episode out, as above
--       admin_results             the event gains episode: { title, url }, or null
--       public_results            an event with an episode gains episode: { title, url }
--       list_public_events        gains the column episode: { title, url }, or null
--
-- Errors, raised as in 0008 (SQLSTATE P0001, a short code as the message):
--   invalid_episode               DETAIL names the field: title or url (one of them alone, or out of its check)
--   event_not_found, not_on_team  as in 0008
--
-- Audit rows: episode_set and episode_removed, on the event, with its slug and which of the two changed. Codes only:
-- never the title and never the link.

begin;

-- ---------------------------------------------------------------- events.episode_title, events.episode_url
alter table public.events
  add column episode_title text,
  add column episode_url   text,
  add constraint events_episode_title_check check (
    episode_title is null or (episode_title = btrim(episode_title) and char_length(episode_title) between 1 and 120
                              and episode_title !~ '[[:cntrl:]]')),
  add constraint events_episode_url_check check (
    episode_url is null or (char_length(episode_url) <= 300 and episode_url ~ '^https://[^[:space:][:cntrl:]]+$')),
  add constraint events_episode_both_check check ((episode_title is null) = (episode_url is null));
comment on column public.events.episode_title is
  'The winners'' episode''s title, 1 to 120 characters; null when there is none. Set with episode_url, or neither.';
comment on column public.events.episode_url is
  'The winners'' episode''s link, https; null when there is none. The API allows YouTube, Spotify, Apple Podcasts and Buzzsprout only.';

-- ---------------------------------------------------------------- events_touch_updated_at (replaced: the episode)
create or replace function public.events_touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_apart text[] := array['updated_at', 'results_published_at', 'results_published_by', 'episode_title', 'episode_url'];
begin
  if (to_jsonb(new) - v_apart) is distinct from (to_jsonb(old) - v_apart) then
    -- Always later than before, even for a second change in the same transaction.
    new.updated_at := greatest(now(), old.updated_at + interval '1 millisecond');
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;

comment on column public.events.updated_at is
  'When the event''s details last changed. Moved by the events_touch_updated_at trigger; publishing results and the winners'' episode do not move it.';

-- ---------------------------------------------------------------- admin_results (replaced: the episode)
create or replace function public.admin_results(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'today', (now() at time zone 'America/New_York')::date,
    'event', jsonb_build_object(
      'id', e.id, 'slug', e.slug, 'name', e.name, 'status', e.status, 'event_date', e.event_date,
      'challenges', to_jsonb(e.challenges), 'results_published_at', e.results_published_at,
      'results_published_by', p.display_name,
      'episode', case when e.episode_url is not null
                      then jsonb_build_object('title', e.episode_title, 'url', e.episode_url) end
    ),
    'results', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'challenge', r.challenge, 'name', r.name, 'value', r.value,
               'entered_at', r.entered_at, 'entered_by', a.display_name,
               'changed_at', r.changed_at, 'changed_by', b.display_name
             ) order by r.challenge, r.value, r.entered_at, r.id)
        from public.results as r
        left join public.staff as a on a.id = r.entered_by
        left join public.staff as b on b.id = r.changed_by
       where r.event_id = e.id
    ), '[]'::jsonb),
    -- claims nobody has dealt with yet, oldest first
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'created_at', m.created_at, 'status', m.status, 'name', m.from_name,
               'result_id', m.details ->> 'result_id', 'challenge', m.details ->> 'challenge',
               'value', m.details -> 'value'
             ) order by m.created_at, m.id)
        from public.messages as m
       where m.event_id = e.id and m.kind = 'claim' and m.status <> 'done'
    ), '[]'::jsonb),
    'records', public.admin_records_json(),
    -- names to offer: checked-in entrants as first name and last initial, and the names already on this event's
    -- results. Never a full name.
    'suggestions', coalesce((
      select jsonb_agg(z.s order by lower(z.s), z.s)
        from (
          select distinct on (lower(q.s)) q.s
            from (
              select public.short_name(n.full_name) as s
                from public.entrants as n
               where n.event_id = e.id and n.checked_in_at is not null
              union all
              select r.name from public.results as r where r.event_id = e.id and r.name is not null
            ) as q
           where q.s is not null
           order by lower(q.s), q.s
        ) as z
    ), '[]'::jsonb)
  )
    from public.events as e
    left join public.staff as p on p.id = e.results_published_by
   where e.slug = p_slug;
$$;

comment on function public.admin_results(text) is
  'What the Results screen shows: the event with its winners'' episode, its results, open claims, the records and name suggestions (never full names). Null when there is no such event. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_event_episode
create function public.admin_event_episode(p_actor uuid, p_event_slug text, p_title text, p_url text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_e       public.events%rowtype;
  v_fields  text[] := '{}';
begin
  perform public.admin_actor(p_actor, false);
  -- The API validates both first. These checks keep the answer a short code even if it did not.
  if p_url is null and p_title is not null or char_length(p_url) > 300 or p_url !~ '^https://[^[:space:][:cntrl:]]+$' then
    raise exception using errcode = 'P0001', message = 'invalid_episode', detail = 'url';
  end if;
  if p_title is null and p_url is not null or p_title <> btrim(p_title) or char_length(p_title) not between 1 and 120
     or p_title ~ '[[:cntrl:]]' then
    raise exception using errcode = 'P0001', message = 'invalid_episode', detail = 'title';
  end if;

  select * into v_e from public.events where slug = p_event_slug for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;
  if v_e.episode_title is distinct from p_title then v_fields := v_fields || 'title'::text; end if;
  if v_e.episode_url   is distinct from p_url   then v_fields := v_fields || 'url'::text; end if;
  if cardinality(v_fields) = 0 then
    return jsonb_build_object('changed', false, 'results', public.admin_results(v_e.slug));
  end if;

  update public.events set episode_title = p_title, episode_url = p_url where id = v_e.id;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, case when p_url is null then 'episode_removed' else 'episode_set' end, 'event', v_e.id,
          jsonb_build_object('event', v_e.slug, 'fields', to_jsonb(v_fields)));

  return jsonb_build_object('changed', true, 'results', public.admin_results(v_e.slug));
end;
$$;

comment on function public.admin_event_episode(uuid, text, text, text) is
  'Owners and staff: sets the event''s winners'' episode, a title and an https link, or clears it with both null.';

-- ---------------------------------------------------------------- public_results (replaced: the episode)
create or replace function public.public_results()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    -- every listed event with published results, newest first; unclaimed results have a null name, and an event with a
    -- winners' episode carries it
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'slug', e.slug, 'name', e.name, 'event_date', e.event_date, 'challenges', to_jsonb(e.challenges),
               'results', (select jsonb_agg(jsonb_build_object('id', r.id, 'challenge', r.challenge, 'name', r.name,
                                                               'value', r.value)
                                            order by r.challenge, r.value, r.id)
                             from public.results as r
                            where r.event_id = e.id and r.challenge = any(e.challenges))
             ) || case when e.episode_url is not null
                       then jsonb_build_object('episode', jsonb_build_object('title', e.episode_title, 'url', e.episode_url))
                       else '{}'::jsonb end
             order by e.event_date desc, e.slug)
        from public.events as e
       where e.status <> 'draft'
         and e.results_published_at is not null
         and exists (select 1 from public.results as r where r.event_id = e.id and r.challenge = any(e.challenges))
    ), '[]'::jsonb),
    'records', coalesce((
      select jsonb_agg(jsonb_build_object('challenge', c.challenge, 'name', c.name, 'value', c.value,
                                          'record_date', c.record_date)
             order by array_position(array['run', 'pushups', 'squats', 'plank']::text[], c.challenge))
        from public.records as c
    ), '[]'::jsonb)
  );
$$;

comment on function public.public_results() is
  'What GET /api/results answers: published results of listed events, newest first, each with its winners'' episode when it has one, and the records. Nothing unpublished, no claims, nothing from sign-ups. Called by /api/results only.';

-- ---------------------------------------------------------------- list_public_events (replaced: the episode)
-- Its answer is a table that gains a column, which create or replace cannot do: dropped and made again here, in the
-- same transaction, so no caller ever finds it missing.
drop function public.list_public_events();

create function public.list_public_events()
returns table (
  slug             text,
  name             text,
  event_date       date,
  checkin_time     time,
  start_time       time,
  sunset_time      time,
  venue            text,
  address          text,
  city             text,
  kind             text,
  status           text,
  fee_adult_cents  integer,
  fee_youth_cents  integer,
  capacity         integer,
  going            integer,
  schedule         jsonb,
  episode          jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.slug, e.name, e.event_date, e.checkin_time, e.start_time, e.sunset_time,
         e.venue, e.address, e.city, e.kind, e.status,
         e.fee_adult_cents, e.fee_youth_cents, e.capacity,
         (select count(*) from public.entrants as n where n.event_id = e.id)::integer as going,
         e.schedule,
         case when e.episode_url is not null
              then jsonb_build_object('title', e.episode_title, 'url', e.episode_url) end as episode
    from public.events as e
   where e.status in ('open', 'closed')
     and e.event_date >= (now() at time zone 'America/New_York')::date
   order by e.event_date, e.start_time nulls last, e.slug;
$$;

comment on function public.list_public_events() is
  'The events the public site lists: open or closed, dated today or later in New York, soonest first, with how many entrants are going, the schedule and the winners'' episode. Called by /api/events only.';

-- ---------------------------------------------------------------- who may run them
revoke all on function public.events_touch_updated_at() from public, anon, authenticated;
revoke all on function public.admin_results(text) from public, anon, authenticated;
revoke all on function public.admin_event_episode(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.public_results() from public, anon, authenticated;
revoke all on function public.list_public_events() from public, anon, authenticated;

grant execute on function public.events_touch_updated_at() to service_role;
grant execute on function public.admin_results(text) to service_role;
grant execute on function public.admin_event_episode(uuid, text, text, text) to service_role;
grant execute on function public.public_results() to service_role;
grant execute on function public.list_public_events() to service_role;

commit;
