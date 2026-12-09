-- 0002_signup: sign-up becomes real.
--
--   * registrations.request_id: one id per sign-up attempt, made in the browser. A retry of the same attempt
--     finds the row it already saved and gets the same answer back, so it never saves twice.
--   * public.register_signup(...): saves one sign-up in one transaction. It locks the event row, refuses unless
--     the event is open, counts entrants against capacity, then inserts the registration, its entrants and,
--     when there is one, the privacy note as a messages row.
--   * public.list_public_events(): the events the public site lists (open or closed, never draft) with their
--     entrant count.
--   * Event statuses: dec17 was a sample and goes back to draft, tampa is listed but not open yet.
--
-- Only service_role may execute the two functions. They run as the caller (security invoker), so they reach
-- the tables through the grants and RLS bypass service_role already has, and nothing more.
--
-- Errors from register_signup are raised with SQLSTATE P0001 and a short code as the message. /api/register
-- turns them into HTTP answers:
--   event_not_found   no event with that slug, or it is a draft
--   event_not_open    the event is closed or past (DETAIL holds the status)
--   event_full        not enough places left (DETAIL holds the number of places left)
--   request_conflict  this request_id was already used for a different event
--   pass_code_taken   the pass code collided with an existing one; the caller makes a new code and retries
--   price_changed     the total does not match the event row as it is now; the caller re-reads and retries
--   invalid_signup    the arguments break a rule the API should have enforced (DETAIL says which)

begin;

-- ---------------------------------------------------------------- registrations.request_id
alter table public.registrations add column request_id uuid;
alter table public.registrations add constraint registrations_request_id_key unique (request_id);
comment on column public.registrations.request_id is
  'Made by the browser once per sign-up attempt. A retry with the same id returns the saved registration. Null for rows not made by register_signup.';

-- ---------------------------------------------------------------- register_signup
create function public.register_signup(
  p_request_id          uuid,
  p_event_slug          text,
  p_entrants            jsonb,    -- [{ "full_name": "Ana Ruiz", "division": "adult" }, ...], in sign-up order
  p_contact_email       text,
  p_contact_phone       text,     -- null when not given
  p_news_opt_in         boolean,
  p_waiver_signed_name  text,
  p_guardian_confirmed  boolean,
  p_photo_permission    boolean,
  p_privacy_note        text,     -- null when not given
  p_pass_code           text,     -- made by the API
  p_total_cents         integer,  -- worked out by the API from the event row; checked again here
  p_payment_status      text      -- 'free' or 'unpaid'
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event       public.events%rowtype;
  v_reg         public.registrations%rowtype;
  v_people      integer;
  v_adults      integer;
  v_youth       integer;
  v_going       integer;
  v_expected    bigint;
  v_replayed    boolean := false;
  v_constraint  text;
begin
  -- The API validates everything first. These checks keep the rows sound even if it did not.
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'request_id is missing';
  end if;
  if jsonb_typeof(p_entrants) is distinct from 'array' then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'entrants is not an array';
  end if;
  v_people := jsonb_array_length(p_entrants);
  if v_people < 1 or v_people > 8 then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'entrants must hold 1 to 8 people';
  end if;
  select count(*) filter (where e ->> 'division' = 'adult'),
         count(*) filter (where e ->> 'division' = 'youth')
    into v_adults, v_youth
    from jsonb_array_elements(p_entrants) as e;
  if v_adults + v_youth <> v_people then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'every division must be adult or youth';
  end if;
  if exists (select 1 from jsonb_array_elements(p_entrants) as e
              where jsonb_typeof(e -> 'full_name') is distinct from 'string'
                 or btrim(e ->> 'full_name') = ''
                 or char_length(e ->> 'full_name') > 80) then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'every entrant needs a name of 1 to 80 characters';
  end if;
  if coalesce(btrim(p_contact_email), '') = '' or coalesce(btrim(p_waiver_signed_name), '') = '' then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'email and signed name are required';
  end if;
  if v_youth > 0 and p_guardian_confirmed is not true then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'a guardian must confirm for youth entrants';
  end if;
  if p_photo_permission is null or p_news_opt_in is null or p_guardian_confirmed is null then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'photo permission, news opt-in and guardian must be true or false';
  end if;
  if char_length(p_privacy_note) > 600 then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'privacy note is over 600 characters';
  end if;
  if coalesce(btrim(p_pass_code), '') = '' then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'pass code is missing';
  end if;
  if p_payment_status is null or p_payment_status not in ('free', 'unpaid') or p_total_cents is null or p_total_cents < 0
     or (p_total_cents = 0) <> (p_payment_status = 'free') then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'total and payment status do not agree';
  end if;

  -- 1. Lock the event row. Every sign-up for this event waits here, so the count below cannot go stale.
  select * into v_event from public.events where slug = p_event_slug for update;
  if not found or v_event.status = 'draft' then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;

  -- 2. A retry of a request that was already saved gets the saved registration back, whatever has changed since.
  select * into v_reg from public.registrations where request_id = p_request_id;
  if found then
    if v_reg.event_id <> v_event.id then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    v_replayed := true;
    select count(*) filter (where division = 'adult'), count(*) filter (where division = 'youth')
      into v_adults, v_youth
      from public.entrants where registration_id = v_reg.id;
    v_people := v_adults + v_youth;
  else
    -- 3. Only an open event takes sign-ups.
    if v_event.status <> 'open' then
      raise exception using errcode = 'P0001', message = 'event_not_open', detail = v_event.status;
    end if;

    -- 4. The API priced this sign-up from the event row it read. Refuse if the row now prices it differently.
    --    Same rule as lib/fees.js: a paid event charges each entrant their division's fee; free and hosted
    --    events charge nothing.
    v_expected := case when v_event.kind = 'paid'
                       then v_adults::bigint * v_event.fee_adult_cents + v_youth::bigint * v_event.fee_youth_cents
                       else 0 end;
    if v_expected <> p_total_cents then
      raise exception using errcode = 'P0001', message = 'price_changed';
    end if;

    -- 5. Count entrants against capacity. No capacity means no limit.
    select count(*) into v_going from public.entrants where event_id = v_event.id;
    if v_event.capacity is not null and v_going + v_people > v_event.capacity then
      raise exception using errcode = 'P0001', message = 'event_full',
        detail = greatest(v_event.capacity - v_going, 0)::text;
    end if;

    -- 6. Save the registration, its entrants in sign-up order, and the privacy note.
    begin
      insert into public.registrations (
        event_id, request_id, pass_code, contact_email, contact_phone, news_opt_in,
        waiver_signed_name, waiver_signed_at, guardian_confirmed, photo_permission, privacy_note,
        payment_status, total_cents
      ) values (
        v_event.id, p_request_id, p_pass_code, btrim(p_contact_email), nullif(btrim(p_contact_phone), ''), p_news_opt_in,
        btrim(p_waiver_signed_name), now(), p_guardian_confirmed, p_photo_permission, nullif(btrim(p_privacy_note), ''),
        p_payment_status, p_total_cents
      )
      returning * into v_reg;
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'registrations_pass_code_key' then
        raise exception using errcode = 'P0001', message = 'pass_code_taken';
      elsif v_constraint = 'registrations_request_id_key' then
        -- the same request_id was saved for another event at the same moment
        raise exception using errcode = 'P0001', message = 'request_conflict';
      end if;
      raise;
    end;

    insert into public.entrants (registration_id, event_id, full_name, division)
    select v_reg.id, v_event.id, btrim(t.e ->> 'full_name'), t.e ->> 'division'
      from jsonb_array_elements(p_entrants) with ordinality as t(e, n)
     order by t.n;

    if v_reg.privacy_note is not null then
      insert into public.messages (kind, event_id, registration_id, from_name, from_email, from_phone, body, details)
      values ('privacy', v_event.id, v_reg.id, v_reg.waiver_signed_name, v_reg.contact_email, v_reg.contact_phone,
              v_reg.privacy_note,
              jsonb_build_object('source', 'signup', 'photo_permission', v_reg.photo_permission));
    end if;
  end if;

  select count(*) into v_going from public.entrants where event_id = v_event.id;

  return jsonb_build_object(
    'registration_id', v_reg.id,
    'replayed',        v_replayed,
    'pass_code',       v_reg.pass_code,
    'event_slug',      v_event.slug,
    'people',          v_people,
    'adults',          v_adults,
    'youth',           v_youth,
    'total_cents',     v_reg.total_cents,
    'payment_status',  v_reg.payment_status,
    'going',           v_going,
    'capacity',        v_event.capacity,
    'spots_left',      case when v_event.capacity is null then null else greatest(v_event.capacity - v_going, 0) end
  );
end;
$$;

comment on function public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text) is
  'Saves one sign-up in one transaction. Called by /api/register only. See 0002_signup.sql for the error codes.';

-- ---------------------------------------------------------------- list_public_events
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
  going            integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.slug, e.name, e.event_date, e.checkin_time, e.start_time, e.sunset_time,
         e.venue, e.address, e.city, e.kind, e.status,
         e.fee_adult_cents, e.fee_youth_cents, e.capacity,
         (select count(*) from public.entrants as n where n.event_id = e.id)::integer as going
    from public.events as e
   where e.status in ('open', 'closed')
   order by e.event_date, e.start_time nulls last, e.slug;
$$;

comment on function public.list_public_events() is
  'Events the public site lists: open or closed, never draft or past, with their entrant count. Called by /api/events only.';

-- ---------------------------------------------------------------- access
-- New functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default. Take all of
-- that away and give execute to service_role alone.
revoke all on function public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text)
  from public, anon, authenticated;
revoke all on function public.list_public_events() from public, anon, authenticated;
grant execute on function public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text)
  to service_role;
grant execute on function public.list_public_events() to service_role;

-- ---------------------------------------------------------------- event statuses
-- dec17 was a sample event: back to draft, so it is neither listed nor open. tampa is listed, sign-up not open yet.
-- dec19 stays open. These rows were seeded in step 1; scripts/seed-events.mjs no longer overwrites status.
update public.events set status = 'draft'  where slug = 'dec17';
update public.events set status = 'closed' where slug = 'tampa';

commit;
