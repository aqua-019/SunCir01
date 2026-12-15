-- 0013_portal: a much simpler portal (step 23). Search on Today, and Messages filtered in the database.
--
-- Additive only, in one transaction, and safe to apply while production still runs step 22's code: two new functions,
-- nothing replaced, dropped or renamed, no table or column touched. admin_list_messages stays exactly as it is for the
-- code running before this step.
--
--   admin_search(p_query, p_limit)
--     What the portal's search box finds, at most p_limit (1 to 50, default 10) of each kind, with how many there are
--     in all, so the screen can say "N more":
--       people    a person (one row per entrant) whose name holds every word of the query, or whose sign-up's contact
--                 email holds the query, whose phone holds its digits (3 or more, when the query looks like a phone
--                 number) or whose pass code ends with its letters and digits (4 or more: a whole code with or without
--                 its dashes, or its last characters). Newest event first.
--       messages  a message whose sender's name or the words in it hold every word of the query, or whose sender's
--                 email holds it. Newest first. Its first line only, never the whole text.
--       events    an event whose name holds every word of the query, or whose slug holds it. Newest first.
--     Names and words are compared in lower case with accents taken away (NFD, then the combining marks removed), as
--     the portal's "Find" boxes and Editor Mode's "Find any text" do in the browser: "jose" finds "José". A query is 2
--     to 80 characters once trimmed (/api/admin checks it first; here anything else finds nothing).
--     Answers { people: { total, items }, messages: { total, items }, events: { total, items } }.
--
--   admin_list_messages_filtered(p_kind, p_status, p_before_created_at, p_before_id, p_limit)
--     Messages newest first, one page at a time, as admin_list_messages answers them, filtered by kind (contact,
--     privacy, booking, volunteer, claim) and by status (new, read, done), either or both or neither, in the database,
--     so each page is full and the cursor stays right. With every filter's count: how many messages there are of each
--     kind, in all and new. Answers { messages: [...], counts: { all: { total, new }, <kind>: { total, new } } }. An
--     unknown kind or status is invalid_admin_call.
--
-- Neither writes anything, and neither keeps the query: no audit row, no log. Both security invoker with an empty
-- search_path, executable by service_role alone, like every other function.

begin;

-- ---------------------------------------------------------------- admin_search
create function public.admin_search(p_query text, p_limit integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select btrim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g')) as raw,
           least(greatest(coalesce(p_limit, 10), 1), 50) as lim
  ),
  qq as (
    select q.raw,
           q.lim,
           lower(q.raw) as low,
           -- lower case, accents taken away, as the browser's fold() does
           regexp_replace(normalize(lower(q.raw), nfd), '[̀-ͯ]', '', 'g') as folded,
           regexp_replace(q.raw, '\D', '', 'g') as digits,
           regexp_replace(upper(q.raw), '[^0-9A-Z]', '', 'g') as code,
           q.raw ~ '^[0-9\s()+.\-]+$' as phone_like,
           char_length(q.raw) between 2 and 80 as ok
      from q
  ),
  w as (
    select coalesce(array_agg(x) filter (where x <> ''), '{}'::text[]) as words
      from qq, unnest(string_to_array(qq.folded, ' ')) as x
  ),
  people as (
    select y.id as entrant_id, y.full_name, y.checked_in_at, y.seq as person_at,
           r.id as registration_id, r.pass_code, r.payment_status, r.created_at as signup_at,
           e.slug, e.name as event_name, e.event_date
      from public.entrants as y
      join public.registrations as r on r.id = y.registration_id
      join public.events as e on e.id = y.event_id
      cross join qq
      cross join w
     where qq.ok
       and (
         (cardinality(w.words) > 0 and not exists (
            select 1 from unnest(w.words) as x
             where position(x in regexp_replace(normalize(lower(y.full_name), nfd), '[̀-ͯ]', '', 'g')) = 0))
         or position(qq.low in lower(r.contact_email)) > 0
         or (qq.phone_like and char_length(qq.digits) >= 3
             and position(qq.digits in regexp_replace(coalesce(r.contact_phone, ''), '\D', '', 'g')) > 0)
         or (char_length(qq.code) >= 4 and right(regexp_replace(upper(r.pass_code), '[^0-9A-Z]', '', 'g'), char_length(qq.code)) = qq.code)
       )
  ),
  msgs as (
    select m.id, m.kind, m.status, m.created_at, m.from_name, m.body, e.name as event_name
      from public.messages as m
      left join public.events as e on e.id = m.event_id
      cross join qq
      cross join w
     where qq.ok
       and (
         (cardinality(w.words) > 0 and not exists (
            select 1 from unnest(w.words) as x
             where position(x in regexp_replace(normalize(lower(coalesce(m.from_name, '') || ' ' || coalesce(m.body, '')), nfd), '[̀-ͯ]', '', 'g')) = 0))
         or position(qq.low in lower(coalesce(m.from_email, ''))) > 0
       )
  ),
  evs as (
    select e.slug, e.name, e.event_date, e.status
      from public.events as e
      cross join qq
      cross join w
     where qq.ok
       and (
         (cardinality(w.words) > 0 and not exists (
            select 1 from unnest(w.words) as x
             where position(x in regexp_replace(normalize(lower(e.name), nfd), '[̀-ͯ]', '', 'g')) = 0))
         or position(qq.low in e.slug) > 0
       )
  )
  select jsonb_build_object(
    'people', jsonb_build_object(
      'total', (select count(*) from people),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'entrant_id',      p.entrant_id,
                 'registration_id', p.registration_id,
                 'name',            p.full_name,
                 'pass_code',       p.pass_code,
                 'payment_status',  p.payment_status,
                 'checked_in',      p.checked_in_at is not null,
                 'event',           jsonb_build_object('slug', p.slug, 'name', p.event_name, 'event_date', p.event_date)
               ) order by p.event_date desc, p.slug, p.signup_at desc, p.registration_id, p.person_at, p.entrant_id)
          from (select * from people
                 order by event_date desc, slug, signup_at desc, registration_id, person_at, entrant_id
                 limit (select lim from qq)) as p
      ), '[]'::jsonb)),
    'messages', jsonb_build_object(
      'total', (select count(*) from msgs),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id',          m.id,
                 'kind',        m.kind,
                 'status',      m.status,
                 'received_at', m.created_at,
                 'name',        m.from_name,
                 -- the first line of the text, at most 120 characters: never the whole message
                 'line',        nullif(left(btrim(split_part(coalesce(m.body, ''), E'\n', 1)), 120), ''),
                 'event_name',  m.event_name
               ) order by m.created_at desc, m.id desc)
          from (select * from msgs order by created_at desc, id desc limit (select lim from qq)) as m
      ), '[]'::jsonb)),
    'events', jsonb_build_object(
      'total', (select count(*) from evs),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'slug',       v.slug,
                 'name',       v.name,
                 'event_date', v.event_date,
                 'status',     v.status
               ) order by v.event_date desc, v.slug)
          from (select * from evs order by event_date desc, slug limit (select lim from qq)) as v
      ), '[]'::jsonb))
  );
$$;

comment on function public.admin_search(text, integer) is
  'The portal''s search (step 23): people, messages and events matching a query of 2 to 80 characters, at most p_limit of each, with totals. Keeps nothing.';

-- ---------------------------------------------------------------- admin_list_messages_filtered
create function public.admin_list_messages_filtered(
  p_kind               text,         -- null for every kind
  p_status             text,         -- null for every status
  p_before_created_at  timestamptz,  -- null for the first page
  p_before_id          uuid,         -- with p_before_created_at: the last message of the page before
  p_limit              integer
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_messages jsonb;
  v_counts   jsonb;
begin
  if p_kind is not null and p_kind not in ('contact', 'privacy', 'booking', 'volunteer', 'claim') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'kind';
  end if;
  if p_status is not null and p_status not in ('new', 'read', 'done') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'status';
  end if;

  -- the same columns admin_list_messages answers, in the same order
  select coalesce(jsonb_agg(jsonb_build_object(
           'id',         x.id,
           'created_at', x.created_at,
           'kind',       x.kind,
           'status',     x.status,
           'from_name',  x.from_name,
           'from_email', x.from_email,
           'from_phone', x.from_phone,
           'body',       x.body,
           'details',    x.details,
           'event_slug', x.event_slug,
           'event_name', x.event_name,
           'event_date', x.event_date,
           'pass_code',  x.pass_code,
           'answers',    x.answers
         ) order by x.created_at desc, x.id desc), '[]'::jsonb)
    into v_messages
    from (
      select m.id, m.created_at, m.kind, m.status, m.from_name, m.from_email, m.from_phone, m.body, m.details,
             e.slug as event_slug, e.name as event_name, e.event_date, r.pass_code, m.answers
        from public.messages as m
        left join public.events as e on e.id = m.event_id
        left join public.registrations as r on r.id = m.registration_id
       where (p_kind is null or m.kind = p_kind)
         and (p_status is null or m.status = p_status)
         and (p_before_created_at is null
              or (m.created_at, m.id) < (p_before_created_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
       order by m.created_at desc, m.id desc
       limit least(greatest(coalesce(p_limit, 50), 1), 101)
    ) as x;

  select jsonb_build_object(
           'all',       jsonb_build_object('total', count(*), 'new', count(*) filter (where status = 'new')),
           'contact',   jsonb_build_object('total', count(*) filter (where kind = 'contact'),   'new', count(*) filter (where kind = 'contact' and status = 'new')),
           'privacy',   jsonb_build_object('total', count(*) filter (where kind = 'privacy'),   'new', count(*) filter (where kind = 'privacy' and status = 'new')),
           'booking',   jsonb_build_object('total', count(*) filter (where kind = 'booking'),   'new', count(*) filter (where kind = 'booking' and status = 'new')),
           'volunteer', jsonb_build_object('total', count(*) filter (where kind = 'volunteer'), 'new', count(*) filter (where kind = 'volunteer' and status = 'new')),
           'claim',     jsonb_build_object('total', count(*) filter (where kind = 'claim'),     'new', count(*) filter (where kind = 'claim' and status = 'new'))
         )
    into v_counts
    from public.messages;

  return jsonb_build_object('messages', v_messages, 'counts', v_counts);
end;
$$;

comment on function public.admin_list_messages_filtered(text, text, timestamptz, uuid, integer) is
  'Messages newest first, one page at a time, filtered by kind and status in the database (step 23), with every filter''s count. admin_list_messages is unchanged beside it.';

-- ---------------------------------------------------------------- grants
-- New functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default. Take all of that
-- away and give execute to service_role alone.
revoke all on function public.admin_search(text, integer) from public, anon, authenticated;
revoke all on function public.admin_list_messages_filtered(text, text, timestamptz, uuid, integer) from public, anon, authenticated;

grant execute on function public.admin_search(text, integer) to service_role;
grant execute on function public.admin_list_messages_filtered(text, text, timestamptz, uuid, integer) to service_role;

commit;
