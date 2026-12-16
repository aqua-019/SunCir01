-- 0017_numbers: the portal's Numbers and Activity screens (step 27). Reads only.
--
-- Six functions: four reads, one for each kind of number, the audit log in words, and its helper. No table, column, index,
-- trigger or row is added, changed or removed, and no earlier function is replaced, so it is safe to apply while
-- production runs the code from before step 27 (which calls none of them). Until it is applied, GET numbers and
-- GET activity answer 503 not_ready ("This isn't ready yet."). It reads what 0014 to 0016 added (registrations.walk_up,
-- the waitlist, messages.volunteer_state), so it applies after them.
--
-- Every day is a day in New York: a sign-up's day is (created_at at time zone 'America/New_York')::date, and today
-- is now() in New York. Drafts are left out of every number: they have no sign-ups and are not on the site.
--
--   admin_numbers_events()                    each event's numbers: sign-ups made ahead, people going (adults,
--                                             youth), walk-ups (step 24), checked in, no-shows (past events only),
--                                             volunteers confirmed (step 26) and the waitlist (step 25)
--   admin_numbers_signups(event, compare)     one event's sign-ups per day with the total so far (walk-ups left out:
--                                             they are counted apart), and up to three past events' to lay over it,
--                                             by days before the event
--   admin_numbers_payments()                  how people paid, per event and across all events: counts and cents
--                                             (owners only, which /api/admin checks)
--   admin_numbers_returning()                 the people checked in at more than one event, matched by email and
--                                             name (owners only, which /api/admin checks; never exported, never logged)
--   admin_activity(before_at, before_id, staff, event, actions, limit)
--                                             the audit log newest first, with the staff member's and the event's
--                                             names joined and the details cut down to numbers and codes
--   activity_details(action, details)         the part of an audit row's details Activity may show
--
-- Every function is security invoker with set search_path = '', and only service_role may execute it.

begin;

-- ---------------------------------------------------------------- admin_numbers_events
create function public.admin_numbers_events()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with today as (
    select (now() at time zone 'America/New_York')::date as d
  ), people as (
    select n.event_id,
           count(*)::integer as people,
           count(*) filter (where n.division = 'adult')::integer as adults,
           count(*) filter (where n.division = 'youth')::integer as youth,
           count(*) filter (where n.checked_in_at is not null)::integer as checked_in,
           count(*) filter (where r.walk_up)::integer as walk_ups
      from public.entrants as n
      join public.registrations as r on r.id = n.registration_id
     group by n.event_id
  ), regs as (
    select r.event_id, count(*) filter (where not r.walk_up)::integer as registrations
      from public.registrations as r
     group by r.event_id
  ), vols as (
    select m.event_id, count(*)::integer as volunteers
      from public.messages as m
     where m.kind = 'volunteer' and m.volunteer_state = 'confirmed' and m.event_id is not null
     group by m.event_id
  ), waits as (
    -- as waitlist_counts (0015) counts them: on the list (not removed) and not signed up yet, offered a spot or not
    select w.event_id,
           count(*)::integer as waitlist,
           sum(w.adults + w.youth)::integer as waitlist_people
      from public.waitlist as w
     where w.removed_at is null and w.signed_up_at is null
     group by w.event_id
  )
  select jsonb_build_object(
    'today', (select d from today),
    'events', coalesce(jsonb_agg(jsonb_build_object(
        'slug', e.slug, 'name', e.name, 'event_date', e.event_date, 'status', e.status, 'kind', e.kind,
        'capacity', e.capacity,
        'upcoming', e.event_date >= t.d,
        'registrations', coalesce(g.registrations, 0),
        'people', coalesce(p.people, 0),
        'adults', coalesce(p.adults, 0),
        'youth', coalesce(p.youth, 0),
        'walk_ups', coalesce(p.walk_ups, 0),
        'checked_in', coalesce(p.checked_in, 0),
        'no_shows', case when e.event_date < t.d then coalesce(p.people, 0) - coalesce(p.checked_in, 0) end,
        'volunteers', coalesce(v.volunteers, 0),
        'waitlist', coalesce(w.waitlist, 0),
        'waitlist_people', coalesce(w.waitlist_people, 0))
      order by (e.event_date < t.d), case when e.event_date >= t.d then e.event_date end asc,
               e.event_date desc, e.slug), '[]'::jsonb))
    from public.events as e
    cross join today as t
    left join people as p on p.event_id = e.id
    left join regs as g on g.event_id = e.id
    left join vols as v on v.event_id = e.id
    left join waits as w on w.event_id = e.id
   where e.status <> 'draft';
$$;
comment on function public.admin_numbers_events() is
  'Numbers (step 27): every event but drafts, upcoming first (soonest first), then past (latest first), with sign-ups made ahead, people going (adults, youth), walk-ups, checked in, no-shows (past events only: going and not checked in), volunteers confirmed and the waitlist (entries and people not signed up yet), and today in New York. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_numbers_signups
-- p_event: the chosen event's slug, or null for the next event (the first not dated before today; with none, the
-- latest). p_compare: slugs of past events to lay over it; only events dated before today, not drafts and not the
-- chosen one count, in the order given, at most three. Each event answers:
--   { slug, name, event_date, past, opened_on, first_day, last_day, people, days: [{ day, days_before, people, total }] }
--   * days: only the days with a sign-up, in order; people is how many people were signed up that day (removed
--     sign-ups are gone), total the people signed up up to and including that day;
--   * opened_on: the day sign-up opened: the first day the portal opened the event (an event_updated audit row that
--     set it open) or the day of its first sign-up, whichever came first; null with neither;
--   * first_day and last_day: what a chart covers, from opened_on (or the event's day) to the event's day, or to the
--     last sign-up's day when that is later.
create function public.admin_numbers_signups(p_event text, p_compare text[])
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_today  date := (now() at time zone 'America/New_York')::date;
  v_chosen public.events%rowtype;
  v_out    jsonb;
begin
  if p_event is not null then
    select * into v_chosen from public.events where slug = p_event and status <> 'draft';
  else
    select * into v_chosen from public.events
     where status <> 'draft'
     order by (event_date < v_today), case when event_date >= v_today then event_date end asc, event_date desc, slug
     limit 1;
  end if;
  if not found then
    return jsonb_build_object('today', v_today, 'chosen', null, 'compare', '[]'::jsonb);
  end if;

  with picked as (
    select v_chosen.id as id, 0 as ord
    union all
    select c.id, c.ord
      from (select e.id, min(x.ord) as ord
              from unnest(coalesce(p_compare, '{}'::text[])) with ordinality as x(slug, ord)
              join public.events as e on e.slug = x.slug
             where e.status <> 'draft' and e.event_date < v_today and e.id <> v_chosen.id
             group by e.id
             order by min(x.ord)
             limit 3) as c
  ), per_day as (
    select r.event_id, (r.created_at at time zone 'America/New_York')::date as day, count(n.id)::integer as people
      from public.registrations as r
      join public.entrants as n on n.registration_id = r.id
     where r.event_id in (select id from picked) and not r.walk_up
     group by r.event_id, 2
  ), running as (
    select d.event_id, d.day, d.people,
           sum(d.people) over (partition by d.event_id order by d.day)::integer as total
      from per_day as d
  ), opened as (
    select a.target_id as event_id,
           min((a.created_at at time zone 'America/New_York')::date) as day
      from public.audit_log as a
     where a.action = 'event_updated' and a.target_type = 'event' and a.details ->> 'status_to' = 'open'
       and a.target_id in (select id from picked)
     group by a.target_id
  ), shaped as (
    select p.ord, e.id, e.slug, e.name, e.event_date,
           (select min(x.day) from running as x where x.event_id = e.id) as first_signup,
           (select max(x.day) from running as x where x.event_id = e.id) as last_signup,
           (select o.day from opened as o where o.event_id = e.id) as opened_portal,
           coalesce((select max(x.total) from running as x where x.event_id = e.id), 0) as people,
           coalesce((select jsonb_agg(jsonb_build_object('day', x.day, 'days_before', e.event_date - x.day,
                                                         'people', x.people, 'total', x.total) order by x.day)
                       from running as x where x.event_id = e.id), '[]'::jsonb) as days
      from picked as p
      join public.events as e on e.id = p.id
  ), out as (
    select s.ord, jsonb_build_object(
             'slug', s.slug, 'name', s.name, 'event_date', s.event_date, 'past', s.event_date < v_today,
             'opened_on', least(s.first_signup, s.opened_portal),
             'first_day', least(coalesce(least(s.first_signup, s.opened_portal), s.event_date), s.event_date),
             'last_day', greatest(s.event_date, coalesce(s.last_signup, s.event_date)),
             'people', s.people,
             'days', s.days) as j
      from shaped as s
  )
  select jsonb_build_object(
           'today', v_today,
           'chosen', (select j from out where ord = 0),
           'compare', coalesce((select jsonb_agg(j order by ord) from out where ord > 0), '[]'::jsonb))
    into v_out;
  return v_out;
end;
$$;
comment on function public.admin_numbers_signups(text, text[]) is
  'Numbers (step 27): one event''s people signed up per New York day with the total so far (walk-ups left out), from the day sign-up opened, and up to three past events'' to lay over it by days before the event. The next event when p_event is null. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_numbers_payments
-- How people paid, as the sign-ups stand now: each sign-up once, by its payment status, its whole total in cents.
--   paid with a PayPal capture on it (payment_ref)   online
--   paid otherwise, by its method                    at_checkin (cash, card, paypal by hand, venmo, zelle, bitcoin,
--                                                    other; none for a method never recorded)
--   comp, free, refunded, unpaid                     as they are
-- Answers { events: [{ slug, name, event_date, rows }], all: rows }, each row { kind, method, count, cents }, the
-- kinds in that order and the methods in the order above. Drafts are left out. Owners only: /api/admin checks.
create function public.admin_numbers_payments()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with signups as (
    select r.event_id,
           case when r.payment_status = 'paid' and r.payment_ref is not null then 'online'
                when r.payment_status = 'paid' then 'at_checkin'
                else r.payment_status end as kind,
           case when r.payment_status = 'paid' and r.payment_ref is null then coalesce(r.payment_method, 'none') end as method,
           r.total_cents
      from public.registrations as r
      join public.events as e on e.id = r.event_id
     where e.status <> 'draft'
  ), grouped as (
    select s.event_id, s.kind, s.method, grouping(s.event_id) as whole,
           count(*)::integer as count, sum(s.total_cents)::bigint as cents
      from signups as s
     group by grouping sets ((s.event_id, s.kind, s.method), (s.kind, s.method))
  ), ranked as (
    select g.*,
           array_position(array['at_checkin', 'online', 'comp', 'free', 'refunded', 'unpaid'], g.kind) as k_ord,
           coalesce(array_position(array['cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other', 'none'], g.method), 0) as m_ord
      from grouped as g
  )
  select jsonb_build_object(
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('slug', e.slug, 'name', e.name, 'event_date', e.event_date,
                                          'rows', (select jsonb_agg(jsonb_build_object('kind', x.kind, 'method', x.method,
                                                                                       'count', x.count, 'cents', x.cents)
                                                                    order by x.k_ord, x.m_ord)
                                                     from ranked as x where x.whole = 0 and x.event_id = e.id))
                       order by e.event_date desc, e.slug)
        from public.events as e
       where e.status <> 'draft' and exists (select 1 from ranked as x where x.whole = 0 and x.event_id = e.id)), '[]'::jsonb),
    'all', coalesce((
      select jsonb_agg(jsonb_build_object('kind', x.kind, 'method', x.method, 'count', x.count, 'cents', x.cents)
                       order by x.k_ord, x.m_ord)
        from ranked as x where x.whole = 1), '[]'::jsonb));
$$;
comment on function public.admin_numbers_payments() is
  'Numbers (step 27), owners: how the sign-ups paid, per event and across every event but drafts: paid at check-in by method, paid online with PayPal, comp, free, refunded and unpaid, as counts and cents. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_numbers_returning
-- People checked in at more than one event. A person is their sign-up's contact email in lower case with their name
-- with case, accents and spaces ignored ("José  Núñez" and "jose nunez" are one person on the same email); the same
-- name on two emails is two people. Each person answers the name as typed on their latest sign-up and the events they
-- were checked in at, latest first. Answers { people, list: [{ name, count, events: [{ slug, name, event_date }] }] },
-- the most events first. Owners only: /api/admin checks. Never exported, never written to a log.
create function public.admin_numbers_returning()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with came as (
    select lower(btrim(r.contact_email)) as email,
           btrim(regexp_replace(regexp_replace(normalize(lower(n.full_name), nfd), '[̀-ͯ]', '', 'g'), '\s+', ' ', 'g')) as who,
           n.full_name, r.created_at, e.id as event_id, e.slug, e.name, e.event_date
      from public.entrants as n
      join public.registrations as r on r.id = n.registration_id
      join public.events as e on e.id = n.event_id
     where n.checked_in_at is not null and e.status <> 'draft'
  ), people as (
    select c.email, c.who, count(distinct c.event_id)::integer as count,
           (array_agg(c.full_name order by c.created_at desc, c.full_name))[1] as name
      from came as c
     group by c.email, c.who
    having count(distinct c.event_id) > 1
  ), listed as (
    select p.name, p.count,
           (select jsonb_agg(jsonb_build_object('slug', x.slug, 'name', x.name, 'event_date', x.event_date)
                             order by x.event_date desc, x.slug)
              from (select distinct c.slug, c.name, c.event_date from came as c where c.email = p.email and c.who = p.who) as x) as events
      from people as p
  )
  select jsonb_build_object(
    'people', (select count(*)::integer from listed),
    'list', coalesce((select jsonb_agg(jsonb_build_object('name', l.name, 'count', l.count, 'events', l.events)
                                       order by l.count desc, lower(l.name), l.name) from listed as l), '[]'::jsonb));
$$;
comment on function public.admin_numbers_returning() is
  'Numbers (step 27), owners: the people checked in at more than one event, matched by contact email (lower case) and name (case, accents and spaces ignored), with the events. Never exported or logged. Called by /api/admin only.';

-- ---------------------------------------------------------------- activity_details
-- What Activity may show of an audit row's details: numbers, yes or no, and codes (a status, a method, a challenge,
-- field names, a version number). Never a pass code, an order or capture id, an entrant's id, or words: a removal's
-- reason is the owner's own words and is left out, and a team change's old and new names become name_changed.
create function public.activity_details(p_action text, p_details jsonb)
returns jsonb
language sql
immutable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
         || case when p_action in ('staff_updated', 'staff_deactivated', 'staff_reactivated') and p_details ? 'name'
                 then jsonb_build_object('name_changed', true) else '{}'::jsonb end
    from jsonb_each(coalesce(p_details, '{}'::jsonb)) as d(k, v)
   where k = any (array[
           'active', 'adults', 'amount_cents', 'attempt', 'audience', 'based_on', 'by_hand', 'bytes', 'challenge',
           'challenges', 'changed_keys', 'checked_in', 'claims_closed', 'compare', 'count', 'email_changed', 'entries', 'events',
           'feature', 'fields', 'from', 'full', 'include_pass', 'kind', 'list', 'marked_paid', 'method', 'named',
           'names_changed', 'new_address', 'new_draft', 'not_sent', 'note_changed', 'paid_online', 'payment_method',
           'payment_status', 'people', 'phone_changed', 'previous', 'previous_method', 'reason', 'recipients',
           'refund_cents', 'refunded_cents', 'registrations', 'requeued', 'results', 'role', 'rows', 'schedule_lines',
           'selected', 'set', 'signup_refunded', 'source', 'status', 'status_from', 'status_to', 'taken',
           'test_addresses', 'to', 'total_cents', 'version', 'via', 'visible', 'was', 'was_paid_online', 'was_shown',
           'whole_signup', 'youth'])
     and not (k = 'reason' and p_action = 'registration_removed')
     and jsonb_typeof(v) in ('number', 'boolean', 'string', 'array', 'null')
     and (jsonb_typeof(v) <> 'string' or (v #>> '{}') ~ '^[a-z0-9_]{1,40}$')
     and (jsonb_typeof(v) <> 'array' or not exists (
           select 1 from jsonb_array_elements(v) as x(i)
            where jsonb_typeof(i) not in ('number', 'boolean', 'string', 'null')
               or (jsonb_typeof(i) = 'string' and (i #>> '{}') !~ '^[a-z0-9_]{1,40}$')));
$$;
comment on function public.activity_details(text, jsonb) is
  'Activity (step 27): the details of an audit row cut down to numbers, yes or no and short codes. Never words, names, addresses, pass codes or ids.';

-- ---------------------------------------------------------------- admin_activity
-- The audit log, newest first: p_limit rows (1 to 101) before (p_before_at, p_before_id), optionally only one staff
-- member's, one event's (by slug) or one kind's (p_actions, the actions the kind holds: /api/admin knows them). Each
-- row: { id, at, action, staff_id, who, event_slug, event_name, target_name, details }. who is the staff member's
-- name (null for PayPal and the site); the event is the one the row names by id, by being about it, or by slug;
-- target_name is the team member a team change was about, or a message was handed to. Nothing else is joined. Also the filters' choices: every
-- staff member { id, name, active } and every event { slug, name, event_date }, drafts included.
create function public.admin_activity(p_before_at timestamptz, p_before_id uuid, p_staff uuid, p_event text,
                                      p_actions text[], p_limit integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with filter_event as (
    select e.id from public.events as e where e.slug = p_event
  ), logged as (
    select a.id, a.created_at, a.action, a.staff_id, a.target_type, a.target_id, a.details,
           coalesce(
             case when (a.details ->> 'event_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  then (a.details ->> 'event_id')::uuid end,
             case when a.target_type = 'event' then a.target_id end,
             (select e.id from public.events as e where e.slug = a.details ->> 'event')) as event_id
      from public.audit_log as a
     where (p_before_at is null or (a.created_at, a.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
       and (p_staff is null or a.staff_id = p_staff)
       and (p_actions is null or a.action = any (p_actions))
  ), picked as (
    select r.* from logged as r
     where p_event is null or r.event_id = (select id from filter_event)
     order by r.created_at desc, r.id desc
     limit greatest(1, least(coalesce(p_limit, 50), 101))
  )
  select jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'at', p.created_at, 'action', p.action, 'staff_id', p.staff_id, 'who', s.display_name,
               'event_slug', coalesce(e.slug, case when (p.details ->> 'event') ~ '^[a-z0-9][a-z0-9-]{0,63}$' then p.details ->> 'event' end),
               'event_name', e.name,
               'target_name', case when p.target_type = 'staff' and p.target_id is distinct from p.staff_id then t.display_name
                                   when p.action = 'message_assigned' then h.display_name end,
               'details', public.activity_details(p.action, p.details))
             order by p.created_at desc, p.id desc)
        from picked as p
        left join public.staff as s on s.id = p.staff_id
        left join public.events as e on e.id = p.event_id
        left join public.staff as t on p.target_type = 'staff' and t.id = p.target_id
        left join public.staff as h
               on h.id = case when p.action = 'message_assigned'
                               and (p.details ->> 'to') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                              then (p.details ->> 'to')::uuid end), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.display_name, 'active', s.active)
                                        order by s.active desc, lower(s.display_name), s.id)
                         from public.staff as s), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('slug', e.slug, 'name', e.name, 'event_date', e.event_date)
                                         order by e.event_date desc, e.slug)
                          from public.events as e), '[]'::jsonb));
$$;
comment on function public.admin_activity(timestamptz, uuid, uuid, text, text[], integer) is
  'Activity (step 27), owners: the audit log newest first with only the staff member''s and the event''s names joined and the details cut down by activity_details; and the team and the events for its filters. Called by /api/admin only.';

-- ---------------------------------------------------------------- grants
-- New functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default. Take all of
-- that away and give execute to service_role alone.
revoke all on function public.admin_numbers_events() from public, anon, authenticated;
revoke all on function public.admin_numbers_signups(text, text[]) from public, anon, authenticated;
revoke all on function public.admin_numbers_payments() from public, anon, authenticated;
revoke all on function public.admin_numbers_returning() from public, anon, authenticated;
revoke all on function public.activity_details(text, jsonb) from public, anon, authenticated;
revoke all on function public.admin_activity(timestamptz, uuid, uuid, text, text[], integer) from public, anon, authenticated;

grant execute on function public.admin_numbers_events() to service_role;
grant execute on function public.admin_numbers_signups(text, text[]) to service_role;
grant execute on function public.admin_numbers_payments() to service_role;
grant execute on function public.admin_numbers_returning() to service_role;
grant execute on function public.activity_details(text, jsonb) to service_role;
grant execute on function public.admin_activity(timestamptz, uuid, uuid, text, text[], integer) to service_role;

commit;
