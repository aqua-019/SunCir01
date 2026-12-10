-- 0008_events_results: the team runs events and results from the portal.
--
-- Additive only, in one transaction. It is applied to the shared database while production still runs the step 7
-- code, which reads events, messages and every function below by named columns and keys, so it drops and renames
-- nothing that code uses. Replaced functions keep their name and arguments, and their answers only gain keys or
-- columns:
--   list_public_events   leaves out events dated before today (New York) and gains the schedule column. Its answer is
--                        a table, so it is dropped and made again in this transaction, with its grants
--   register_signup      refuses an event dated before today: event_not_open with DETAIL 'past'
--   submit_message       takes kind 'claim'; a volunteer offer for an event dated before today is refused
--   admin_overview       each event gains updated_at, results, results_published_at and open_claims
--   admin_event          the event gains every column, updated_at and can_delete; the answer gains a results summary
--
--   * events.challenges: one to four of run, pushups, squats and plank, in the event's running order. Every existing
--     event gets all four in that order.
--   * events.schedule: 0 to 20 lines { time 'HH:MM', title (1 to 40), note (null or at most 80) }, in time order.
--   * events.updated_at: when the event's details last changed. The events_touch_updated_at trigger moves it on every
--     change to a column other than the results_published ones, from the portal, a script or the SQL editor, so the
--     portal's "changed elsewhere" check sees every change. Publishing results does not move it.
--   * events.results_published_at, results_published_by: results show on the public site only while these are set.
--   * results: one row per result. A name of null is an unclaimed result ("Unknown Athlete"). Values are whole
--     numbers: seconds 1 to 3599 for run and plank, reps 1 to 999 for pushups and squats. One named result per
--     athlete per challenge per event, compared without regard to case. request_id makes adding idempotent.
--   * records: one row per challenge. The name, value and date are its own copies; the event and result it came from
--     are kept while they exist. A record changes only when someone sets it.
--   * messages.kind also allows 'claim': a visitor claiming an unclaimed result on the public board. A claim has a
--     name (from_name) and details { result_id, challenge, value }, and no email, phone or body.
--   * Functions, all for service_role only:
--       event_schedule_ok(schedule)          the schedule's shape, for the column check and the save functions
--       short_name(full_name)                "Ben Smith" -> "Ben S.", for the name suggestions
--       admin_event_json(event_id)           one event as the portal shows it
--       admin_event_check(event, fields)     the field rules, for create and update
--       admin_event_create(actor, slug, fields)               owner: a new event, always a draft
--       admin_event_update(actor, slug, updated_at, fields)   owner: changes some fields, or says it changed elsewhere
--       admin_event_delete(actor, slug)      owner: a draft nothing points at
--       admin_results_summary(event_id)      results per challenge, published, open claims
--       admin_records_json()                 the records, in challenge order
--       admin_results(slug)                  what the Results screen shows
--       admin_result_save(...)               adds (idempotent on request_id) or changes one result
--       admin_result_remove(actor, result_id)
--       admin_results_publish(actor, slug, published)        publishing: anyone on the team; taking down: owners
--       admin_record_set(...)                from a result (anyone on the team) or by hand (owners)
--       admin_claim_assign(actor, message_id), admin_claim_dismiss(actor, message_id)
--       public_results()                     what GET /api/results answers: published results and the records
--
-- "Today" is always (now() at time zone 'America/New_York')::date.
--
-- Every change and its audit_log row happen in one transaction, under a lock on the changed row. Locks are always
-- taken in this order: the event, then the result, then the record, then the message. Audit rows carry ids, counts,
-- challenges, statuses and field names: never an athlete's or entrant's name and never a contact detail.
--
-- Errors are raised with SQLSTATE P0001 and a short code as the message. /api/admin and /api/message turn them into
-- HTTP answers:
--   invalid_event (DETAIL: the field)   a field is missing or out of range
--   fee_required                        a paid event needs a fee above 0
--   fees_not_allowed                    free and hosted events keep both guest fees at 0
--   host_only                           the host fee and host size are for hosted events only
--   slug_taken                          another event has this slug
--   event_not_found                     no event with that slug
--   date_passed                         open only on an event dated today or later
--   date_ahead                          past only on an event dated today or earlier
--   has_signups (DETAIL: status|kind)   not while the event has sign-ups
--   has_results (DETAIL: challenges)    a challenge with results on this event cannot be removed
--   in_use (DETAIL: what)               only a draft that nothing points at can be deleted
--   invalid_result (DETAIL: the field)  name, value, challenge or request_id is wrong
--   not_yet                             results are entered from the event's date on
--   challenge_not_on_event              the event does not run that challenge
--   result_not_found                    no such result (on that event), or not on a published event (claims)
--   name_taken                          that name already has a result in this challenge on this event
--   request_conflict                    the request_id was used for another event or challenge
--   claimed                             the result already has a name
--   event_draft                         a draft's results cannot be published
--   no_results                          nothing to publish
--   unclaimed, not_published, not_a_record   the record offer's refusals
--   invalid_record (DETAIL: the field)  a record set by hand is out of range
--   changed_elsewhere                   the record was set by someone else at the same moment
--   message_not_found, claim_closed     the claim is gone or already dealt with
--   not_on_team, owner_only             as in 0005

begin;

-- ---------------------------------------------------------------- event_schedule_ok
create function public.event_schedule_ok(p_schedule jsonb)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_typeof(p_schedule) = 'array', false)
     and jsonb_array_length(p_schedule) <= 20
     and not exists (
       select 1
         from jsonb_array_elements(p_schedule) as t(x)
        where jsonb_typeof(t.x) is distinct from 'object'
           or exists (select 1 from jsonb_object_keys(t.x) as k where k not in ('time', 'title', 'note'))
           or jsonb_typeof(t.x -> 'time') is distinct from 'string'
           or (t.x ->> 'time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
           or jsonb_typeof(t.x -> 'title') is distinct from 'string'
           or (t.x ->> 'title') <> btrim(t.x ->> 'title')
           or char_length(t.x ->> 'title') not between 1 and 40
           or (t.x ->> 'title') ~ '[[:cntrl:]]'
           or coalesce(jsonb_typeof(t.x -> 'note'), 'null') not in ('string', 'null')
           or (t.x ->> 'note') <> btrim(t.x ->> 'note')
           or char_length(t.x ->> 'note') not between 1 and 80
           or (t.x ->> 'note') ~ '[[:cntrl:]]'
     )
     -- in time order
     and not exists (
       select 1
         from jsonb_array_elements(p_schedule) with ordinality as a(x, n)
         join jsonb_array_elements(p_schedule) with ordinality as b(x, n) on b.n = a.n + 1
        where (b.x ->> 'time') < (a.x ->> 'time')
     );
$$;

comment on function public.event_schedule_ok(jsonb) is
  'True when a schedule is 0 to 20 lines { time HH:MM, title 1 to 40 characters, note null or at most 80 }, one line each, in time order.';

-- ---------------------------------------------------------------- events: new columns
alter table public.events
  add column challenges            text[] not null default array['run', 'pushups', 'squats', 'plank']::text[],
  add column schedule              jsonb not null default '[]'::jsonb,
  add column updated_at            timestamptz not null default now(),
  add column results_published_at  timestamptz,
  add column results_published_by  uuid references public.staff (id) on delete set null;

alter table public.events add constraint events_challenges_check check (
  cardinality(challenges) between 1 and 4
  and array_ndims(challenges) = 1
  and challenges <@ array['run', 'pushups', 'squats', 'plank']::text[]
  and cardinality(array_positions(challenges, 'run')) <= 1
  and cardinality(array_positions(challenges, 'pushups')) <= 1
  and cardinality(array_positions(challenges, 'squats')) <= 1
  and cardinality(array_positions(challenges, 'plank')) <= 1
);
alter table public.events add constraint events_schedule_check check (public.event_schedule_ok(schedule));
alter table public.events add constraint events_results_published_check
  check (results_published_by is null or results_published_at is not null);
create index events_results_published_by_idx on public.events (results_published_by);

comment on column public.events.challenges is
  'One to four of run, pushups, squats and plank, in the order the event runs them.';
comment on column public.events.schedule is
  'The running order: 0 to 20 lines { time HH:MM (venue wall clock), title, note }, in time order.';
comment on column public.events.updated_at is
  'When the event''s details last changed. Moved by the events_touch_updated_at trigger; publishing results does not move it.';
comment on column public.events.results_published_at is
  'Set while the event''s results show on the public site. Null: not published.';

-- ---------------------------------------------------------------- events_touch_updated_at
create function public.events_touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'updated_at' - 'results_published_at' - 'results_published_by')
     is distinct from (to_jsonb(old) - 'updated_at' - 'results_published_at' - 'results_published_by') then
    -- Always later than before, even for a second change in the same transaction.
    new.updated_at := greatest(now(), old.updated_at + interval '1 millisecond');
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;

comment on function public.events_touch_updated_at() is
  'Moves events.updated_at on every change to an event''s details, wherever it comes from.';

create trigger events_touch_updated_at
  before update on public.events
  for each row execute function public.events_touch_updated_at();

-- ---------------------------------------------------------------- results
create table public.results (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  event_id    uuid not null references public.events (id) on delete restrict,
  challenge   text not null check (challenge in ('run', 'pushups', 'squats', 'plank')),
  name        text check (name is null
                          or (name = btrim(name) and char_length(name) between 1 and 40 and name !~ '[[:cntrl:]]')),
  value       integer not null,
  request_id  uuid unique,
  entered_by  uuid references public.staff (id) on delete set null,
  entered_at  timestamptz not null default now(),
  changed_by  uuid references public.staff (id) on delete set null,
  changed_at  timestamptz,
  constraint results_value_check check (
    case when challenge in ('run', 'plank') then value between 1 and 3599 else value between 1 and 999 end
  )
);
comment on table public.results is
  'One result per row. name null: unclaimed, shown as "Unknown Athlete". value: seconds for run and plank, reps for pushups and squats.';
comment on column public.results.request_id is
  'Made by the portal once per "Add result". Adding again with the same id answers the saved result. Null for seeded rows.';
comment on column public.results.entered_by is 'Who entered it. Null for seeded rows.';

-- one named result per athlete per challenge per event; unclaimed rows are exempt
create unique index results_event_challenge_name_key on public.results (event_id, challenge, lower(name)) where name is not null;
create index results_event_id_idx on public.results (event_id, challenge, value);
create index results_entered_by_idx on public.results (entered_by);
create index results_changed_by_idx on public.results (changed_by);

-- ---------------------------------------------------------------- records
create table public.records (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  challenge    text not null unique check (challenge in ('run', 'pushups', 'squats', 'plank')),
  name         text not null check (name = btrim(name) and char_length(name) between 1 and 40 and name !~ '[[:cntrl:]]'),
  value        integer not null,
  record_date  date not null,
  event_id     uuid references public.events (id) on delete set null,
  result_id    uuid references public.results (id) on delete set null,
  set_by       uuid references public.staff (id) on delete set null,
  set_at       timestamptz not null default now(),
  constraint records_value_check check (
    case when challenge in ('run', 'plank') then value between 1 and 3599 else value between 1 and 999 end
  )
);
comment on table public.records is
  'One record per challenge: its own name, value and date, and the event and result it came from while they exist. Changes only when someone sets it.';
comment on column public.records.record_date is 'The day it was done, at the venue.';
comment on column public.records.set_by is 'Who set it. Null for seeded rows.';
create index records_event_id_idx on public.records (event_id);
create index records_result_id_idx on public.records (result_id);
create index records_set_by_idx on public.records (set_by);

alter table public.results enable row level security;
alter table public.records enable row level security;
revoke all on table public.results from anon, authenticated;
revoke all on table public.records from anon, authenticated;
grant select, insert, update, delete on table public.results to service_role;
grant select, insert, update, delete on table public.records to service_role;

-- ---------------------------------------------------------------- messages: claims
alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check
  check (kind in ('contact', 'privacy', 'booking', 'volunteer', 'claim'));
create index messages_claim_result_idx on public.messages ((details ->> 'result_id')) where kind = 'claim';
comment on column public.messages.details is
  'More about the message, by kind. A claim: { result_id, challenge, value }, the claimed name in from_name.';

-- ---------------------------------------------------------------- audit_log
comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status; from step 5 payment, checkin, checkin_undo, registration_corrected, registration_removed, export; step 6 and 7 add the email and payment actions; from step 8 event_created, event_updated, event_deleted, result_added, result_changed, result_removed, results_published, results_unpublished, record_set, claim_assigned, claim_dismissed.';

-- ---------------------------------------------------------------- short_name
create function public.short_name(p_full_name text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
           when w is null then null
           when cardinality(w) = 1 then left(w[1], 40)
           else left(w[1], 37) || ' ' || upper(left(w[cardinality(w)], 1)) || '.'
         end
    from (select case when btrim(coalesce(p_full_name, '')) = '' then null
                      else regexp_split_to_array(btrim(p_full_name), '\s+') end as w) as t;
$$;

comment on function public.short_name(text) is
  'First name and last initial: "Ben Smith" -> "Ben S.", "Ben" -> "Ben". For the Results screen''s name suggestions, so full names never leave the database there.';

-- ---------------------------------------------------------------- register_signup (replaced: no sign-ups after the date)
create or replace function public.register_signup(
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
    -- 3. Only an open event dated today or later takes sign-ups. From step 8 the date counts, whatever the status.
    if v_event.event_date < (now() at time zone 'America/New_York')::date then
      raise exception using errcode = 'P0001', message = 'event_not_open', detail = 'past';
    end if;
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
  'Saves one sign-up in one transaction. Called by /api/register only. From 0008 an event dated before today (New York) is refused: event_not_open, DETAIL past.';

-- ---------------------------------------------------------------- list_public_events (replaced: date filter, schedule)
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
  schedule         jsonb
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
         e.schedule
    from public.events as e
   where e.status in ('open', 'closed')
     and e.event_date >= (now() at time zone 'America/New_York')::date
   order by e.event_date, e.start_time nulls last, e.slug;
$$;

comment on function public.list_public_events() is
  'The events the public site lists: open or closed, dated today or later in New York, soonest first, with how many entrants are going and the schedule. Called by /api/events only.';

-- ---------------------------------------------------------------- submit_message (replaced: claims, volunteer date)
create or replace function public.submit_message(
  p_request_id  uuid,
  p_kind        text,    -- contact, booking, volunteer or claim. Privacy notes come in through register_signup.
  p_event_slug  text,    -- volunteer only; null otherwise
  p_from_name   text,
  p_from_email  text,    -- null for a claim
  p_from_phone  text,    -- null when not given; always null for a claim
  p_body        text,    -- null when not given; always null for a claim
  p_details     jsonb    -- {} when there is nothing more; a claim: { result_id }
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_msg       public.messages%rowtype;
  v_event_id  uuid;
  v_status    text;
  v_date      date;
  v_details   jsonb := p_details;
  v_replayed  boolean := false;
  v_result    record;
begin
  -- The API validates everything first. These checks keep the rows sound even if it did not.
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'request_id is missing';
  end if;
  if p_kind is null or p_kind not in ('contact', 'booking', 'volunteer', 'claim') then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'kind must be contact, booking, volunteer or claim';
  end if;
  if jsonb_typeof(p_details) is distinct from 'object' or length(p_details::text) > 4000 then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'details must be an object of at most 4000 characters';
  end if;
  if p_kind = 'claim' then
    -- A claim is a name and a result, nothing more. The name follows the results' rules.
    if p_from_name is null or p_from_name <> btrim(p_from_name) or char_length(p_from_name) not between 1 and 40
       or p_from_name ~ '[[:cntrl:]]' then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a claimed name must be 1 to 40 characters on one line';
    end if;
    if coalesce(btrim(p_from_email), '') <> '' or coalesce(btrim(p_from_phone), '') <> '' or coalesce(btrim(p_body), '') <> ''
       or coalesce(btrim(p_event_slug), '') <> '' then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a claim carries a name and a result only';
    end if;
    if coalesce(p_details ->> 'result_id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a claim needs a result_id';
    end if;
  else
    if coalesce(btrim(p_from_name), '') = '' or char_length(p_from_name) > 80 then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'name must be 1 to 80 characters';
    end if;
    if coalesce(btrim(p_from_email), '') = '' or position('@' in p_from_email) < 2 or char_length(p_from_email) > 254 then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'email is missing or too long';
    end if;
    if char_length(p_from_phone) > 30 or char_length(p_body) > 2000 then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'phone or message is too long';
    end if;
    if p_kind in ('contact', 'booking') and coalesce(btrim(p_body), '') = '' then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a message is required';
    end if;
    if p_kind = 'volunteer' and (coalesce(btrim(p_event_slug), '') = '' or coalesce(btrim(p_details ->> 'role'), '') = '') then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a volunteer needs an event and a role';
    end if;
  end if;

  -- 1. A retry of a request that was already saved gets the saved message back.
  select * into v_msg from public.messages where request_id = p_request_id;
  if found then
    if v_msg.kind <> p_kind then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    v_replayed := true;
  else
    -- 2. A volunteer signs up for a listed event: open or closed and dated today or later, never draft or past.
    if p_kind = 'volunteer' then
      select id, status, event_date into v_event_id, v_status, v_date from public.events where slug = p_event_slug;
      if not found or v_status not in ('open', 'closed') or v_date < (now() at time zone 'America/New_York')::date then
        raise exception using errcode = 'P0001', message = 'event_not_found', detail = coalesce(v_status, 'missing');
      end if;
    end if;

    -- 2b. A claim is for an unclaimed result on a published event, by a name with no result in that challenge there.
    --     The result's row is held (for share) so it cannot be named or removed while the claim is checked.
    if p_kind = 'claim' then
      select r.id, r.event_id, r.challenge, r.name, r.value, e.status, e.results_published_at
        into v_result
        from public.results as r
        join public.events as e on e.id = r.event_id
       where r.id = (p_details ->> 'result_id')::uuid
         for share of r;
      if not found or v_result.status = 'draft' or v_result.results_published_at is null then
        raise exception using errcode = 'P0001', message = 'result_not_found';
      end if;
      if v_result.name is not null then
        raise exception using errcode = 'P0001', message = 'claimed';
      end if;
      if exists (select 1 from public.results as x
                  where x.event_id = v_result.event_id and x.challenge = v_result.challenge
                    and lower(x.name) = lower(p_from_name)) then
        raise exception using errcode = 'P0001', message = 'name_taken';
      end if;
      v_event_id := v_result.event_id;
      -- what the result was when it was claimed, from the database and not from the browser
      v_details := jsonb_build_object('result_id', v_result.id, 'challenge', v_result.challenge, 'value', v_result.value);
    end if;

    -- 3. Save it. If the same request_id was saved at the same moment, that row wins and this is a replay.
    begin
      insert into public.messages (request_id, kind, event_id, from_name, from_email, from_phone, body, details)
      values (p_request_id, p_kind, v_event_id, btrim(p_from_name), nullif(btrim(p_from_email), ''),
              nullif(btrim(p_from_phone), ''), nullif(btrim(p_body), ''), v_details)
      returning * into v_msg;
    exception when unique_violation then
      select * into v_msg from public.messages where request_id = p_request_id;
      if not found then
        raise;
      end if;
      if v_msg.kind <> p_kind then
        raise exception using errcode = 'P0001', message = 'request_conflict';
      end if;
      v_replayed := true;
    end;
  end if;

  return jsonb_build_object(
    'message_id', v_msg.id,
    'kind',       v_msg.kind,
    'replayed',   v_replayed,
    'notice',     public.message_for_notice(v_msg.id)
  );
end;
$$;

comment on function public.submit_message(uuid, text, text, text, text, text, text, jsonb) is
  'Saves one contact, booking, volunteer or claim message, idempotent on request_id. Called by /api/message only. See 0003_email_forms.sql and 0008_events_results.sql for the error codes.';

-- ---------------------------------------------------------------- admin_results_summary
create function public.admin_results_summary(p_event_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'count',        (select count(*) from public.results as r where r.event_id = e.id)::integer,
    'by_challenge', coalesce((select jsonb_object_agg(c.challenge, c.n)
                                from (select r.challenge, count(*)::integer as n
                                        from public.results as r where r.event_id = e.id
                                       group by r.challenge) as c), '{}'::jsonb),
    'published_at', e.results_published_at,
    'published_by', s.display_name,
    'open_claims',  (select count(*) from public.messages as m
                      where m.event_id = e.id and m.kind = 'claim' and m.status <> 'done')::integer
  )
    from public.events as e
    left join public.staff as s on s.id = e.results_published_by
   where e.id = p_event_id;
$$;

comment on function public.admin_results_summary(uuid) is
  'An event''s results in short: how many, per challenge, when they were published and by whom, and open claims.';

-- ---------------------------------------------------------------- admin_event_json
create function public.admin_event_json(p_event_id uuid)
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
  )
    from public.events as e
   where e.id = p_event_id;
$$;

comment on function public.admin_event_json(uuid) is
  'One event as the portal shows it: every column, updated_at for the changed-elsewhere check, and whether it can be deleted.';

-- ---------------------------------------------------------------- admin_event (replaced: every field, results summary)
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
  'One event (any status, drafts and past ones included) with every field, its totals, a results summary and every sign-up with its people, oldest sign-up first. Null when there is no such event. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_overview (replaced: results per event)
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
               'open_claims',          m.open_claims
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
    ), '[]'::jsonb),
    'new_messages',        (select count(*) from public.messages where status = 'new'),
    'pass_emails_waiting', (select count(*) from public.registrations_without_pass_email(null::text))
  );
$$;

comment on function public.admin_overview() is
  'Every event, drafts and past ones included, with registrations, people going (adult and youth), unpaid registrations and what they owe in cents, volunteers, new messages, results and open claims. Also new messages overall and pass emails waiting. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_event_check
create function public.admin_event_check(p_e public.events, p_fields text[])
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_bad text;
  f text;
begin
  foreach f in array p_fields loop
    if f = 'name' then
      if p_e.name is null or p_e.name <> btrim(p_e.name) or char_length(p_e.name) not between 1 and 60 or p_e.name ~ '[[:cntrl:]]' then v_bad := f; end if;
    elsif f = 'event_date' then
      if p_e.event_date is null or p_e.event_date not between date '2020-01-01' and date '2100-12-31' then v_bad := f; end if;
    elsif f in ('venue', 'address', 'city') then
      if (case f when 'venue' then p_e.venue when 'address' then p_e.address else p_e.city end) is not null
         and (case f when 'venue' then p_e.venue when 'address' then p_e.address else p_e.city end)
             !~ '^[^[:space:][:cntrl:]]([^[:cntrl:]]{0,78}[^[:space:][:cntrl:]])?$' then
        v_bad := f;
      end if;
    elsif f = 'kind' then
      if p_e.kind is null or p_e.kind not in ('free', 'paid', 'hosted') then v_bad := f; end if;
    elsif f = 'fee_adult_cents' then
      if p_e.fee_adult_cents is null or p_e.fee_adult_cents not between 0 and 100000 then v_bad := f; end if;
    elsif f = 'fee_youth_cents' then
      if p_e.fee_youth_cents is null or p_e.fee_youth_cents not between 0 and 100000 then v_bad := f; end if;
    elsif f = 'capacity' then
      if p_e.capacity is not null and p_e.capacity not between 1 and 2000 then v_bad := f; end if;
    elsif f = 'host_fee_cents' then
      if p_e.host_fee_cents is not null and p_e.host_fee_cents not between 0 and 1000000 then v_bad := f; end if;
    elsif f = 'host_up_to' then
      if p_e.host_up_to is not null and p_e.host_up_to not between 1 and 2000 then v_bad := f; end if;
    elsif f = 'status' then
      if p_e.status is null or p_e.status not in ('draft', 'open', 'closed', 'past') then v_bad := f; end if;
    elsif f = 'challenges' then
      if p_e.challenges is null or cardinality(p_e.challenges) not between 1 and 4
         or array_ndims(p_e.challenges) <> 1
         or not (p_e.challenges <@ array['run', 'pushups', 'squats', 'plank']::text[])
         or (select count(distinct c) from unnest(p_e.challenges) as c) <> cardinality(p_e.challenges) then
        v_bad := f;
      end if;
    elsif f = 'schedule' then
      if not public.event_schedule_ok(p_e.schedule) then v_bad := f; end if;
    end if;
    exit when v_bad is not null;
  end loop;
  if v_bad is not null then
    raise exception using errcode = 'P0001', message = 'invalid_event', detail = v_bad;
  end if;

  -- The fee rules of lib/fees.js, checked whenever the kind or a fee is part of the change.
  if p_fields && array['kind', 'fee_adult_cents', 'fee_youth_cents'] then
    if p_e.kind = 'paid' and p_e.fee_adult_cents = 0 and p_e.fee_youth_cents = 0 then
      raise exception using errcode = 'P0001', message = 'fee_required';
    end if;
    if p_e.kind <> 'paid' and (p_e.fee_adult_cents > 0 or p_e.fee_youth_cents > 0) then
      raise exception using errcode = 'P0001', message = 'fees_not_allowed';
    end if;
  end if;
  if p_fields && array['kind', 'host_fee_cents', 'host_up_to'] and p_e.kind <> 'hosted'
     and (p_e.host_fee_cents is not null or p_e.host_up_to is not null) then
    raise exception using errcode = 'P0001', message = 'host_only';
  end if;
end;
$$;

comment on function public.admin_event_check(public.events, text[]) is
  'Checks the named fields of an event as it would be saved, and the fee and host rules when they are involved. Raises invalid_event (DETAIL the field), fee_required, fees_not_allowed or host_only.';

-- the fields the portal may set; slug only at creation, status only by an update
create function public.admin_event_fields()
returns text[]
language sql
immutable
security invoker
set search_path = ''
as $$
  select array['name', 'event_date', 'checkin_time', 'start_time', 'sunset_time', 'venue', 'address', 'city',
               'kind', 'fee_adult_cents', 'fee_youth_cents', 'capacity', 'host_fee_cents', 'host_up_to',
               'status', 'challenges', 'schedule']::text[];
$$;

comment on function public.admin_event_fields() is 'The event fields the portal may set.';

-- ---------------------------------------------------------------- admin_event_create
create function public.admin_event_create(p_actor uuid, p_slug text, p_fields jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_keys   text[];
  v_e      public.events%rowtype;
  v_missing text;
begin
  perform public.admin_actor(p_actor, true);

  if p_slug is null or p_slug !~ '^[a-z0-9][a-z0-9-]{1,31}$' then
    raise exception using errcode = 'P0001', message = 'invalid_event', detail = 'slug';
  end if;
  if jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_event', detail = 'fields';
  end if;
  v_keys := array(select k from jsonb_object_keys(p_fields) as k order by k);
  if not (v_keys <@ array_remove(public.admin_event_fields(), 'status')) then
    raise exception using errcode = 'P0001', message = 'invalid_event', detail = 'fields';
  end if;
  select k into v_missing from unnest(array['name', 'event_date', 'kind']) as k where not (k = any(v_keys)) limit 1;
  if v_missing is not null then
    raise exception using errcode = 'P0001', message = 'invalid_event', detail = v_missing;
  end if;

  v_e := jsonb_populate_record(null::public.events, p_fields);
  v_e.slug            := p_slug;
  v_e.status          := 'draft';   -- a new event is always a draft
  v_e.fee_adult_cents := coalesce(v_e.fee_adult_cents, 0);
  v_e.fee_youth_cents := coalesce(v_e.fee_youth_cents, 0);
  v_e.challenges      := coalesce(v_e.challenges, array['run', 'pushups', 'squats', 'plank']::text[]);
  v_e.schedule        := coalesce(v_e.schedule, '[]'::jsonb);
  if jsonb_typeof(v_e.schedule) = 'array' then
    -- kept in time order; lines at the same time keep the order they were given in
    v_e.schedule := coalesce((select jsonb_agg(t.x order by t.x ->> 'time', t.n)
                                from jsonb_array_elements(v_e.schedule) with ordinality as t(x, n)), '[]'::jsonb);
  end if;
  perform public.admin_event_check(v_e, array_remove(public.admin_event_fields(), 'status'));

  begin
    insert into public.events (slug, name, event_date, checkin_time, start_time, sunset_time, venue, address, city,
                               kind, fee_adult_cents, fee_youth_cents, capacity, host_fee_cents, host_up_to, status,
                               challenges, schedule)
    values (v_e.slug, v_e.name, v_e.event_date, v_e.checkin_time, v_e.start_time, v_e.sunset_time, v_e.venue,
            v_e.address, v_e.city, v_e.kind, v_e.fee_adult_cents, v_e.fee_youth_cents, v_e.capacity, v_e.host_fee_cents,
            v_e.host_up_to, 'draft', v_e.challenges, v_e.schedule)
    returning * into v_e;
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'slug_taken';
  end;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'event_created', 'event', v_e.id,
          jsonb_build_object('event', v_e.slug, 'fields', to_jsonb(v_keys), 'challenges', to_jsonb(v_e.challenges),
                             'schedule_lines', jsonb_array_length(v_e.schedule)));

  return jsonb_build_object('event', public.admin_event_json(v_e.id));
end;
$$;

comment on function public.admin_event_create(uuid, text, jsonb) is
  'Owner only: a new event, always a draft. Fields as admin_event_fields() names them, without status; name, event_date and kind are required. Raises slug_taken for a slug in use.';

-- ---------------------------------------------------------------- admin_event_update
create function public.admin_event_update(p_actor uuid, p_slug text, p_updated_at timestamptz, p_fields jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_keys     text[];
  v_changed  text[];
  v_old      public.events%rowtype;
  v_new      public.events%rowtype;
  v_today    date := (now() at time zone 'America/New_York')::date;
  v_regs     integer;
  v_going    integer;
  v_gone     text;
  v_warn     jsonb := '[]'::jsonb;
  v_details  jsonb;
begin
  perform public.admin_actor(p_actor, true);

  if jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_event', detail = 'fields';
  end if;
  v_keys := array(select k from jsonb_object_keys(p_fields) as k order by k);
  if 'slug' = any(v_keys) then
    raise exception using errcode = 'P0001', message = 'invalid_event', detail = 'slug';
  end if;
  if not (v_keys <@ public.admin_event_fields()) then
    raise exception using errcode = 'P0001', message = 'invalid_event', detail = 'fields';
  end if;

  select * into v_old from public.events where slug = p_slug for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;

  -- Someone saved since this person loaded the event: nothing is saved, and they get the event as it is now.
  if p_updated_at is null or v_old.updated_at <> p_updated_at then
    return jsonb_build_object('changed', false, 'changed_elsewhere', true, 'event', public.admin_event_json(v_old.id),
                              'warnings', '[]'::jsonb);
  end if;

  v_new := jsonb_populate_record(v_old, p_fields);
  if p_fields ? 'schedule' and jsonb_typeof(v_new.schedule) = 'array' then
    v_new.schedule := coalesce((select jsonb_agg(t.x order by t.x ->> 'time', t.n)
                                  from jsonb_array_elements(v_new.schedule) with ordinality as t(x, n)), '[]'::jsonb);
  end if;
  v_changed := array(select k from unnest(v_keys) as k
                      where (to_jsonb(v_new) -> k) is distinct from (to_jsonb(v_old) -> k)
                      order by k);
  if cardinality(v_changed) = 0 then
    return jsonb_build_object('changed', false, 'event', public.admin_event_json(v_old.id), 'warnings', '[]'::jsonb);
  end if;

  perform public.admin_event_check(v_new, v_changed);

  select count(*) into v_regs from public.registrations where event_id = v_old.id;
  select count(*) into v_going from public.entrants where event_id = v_old.id;

  -- The calendar: open only from today on, past only up to today. Checked when the status or the date changes,
  -- so an open event whose day has gone can still have its other details corrected.
  if v_changed && array['status', 'event_date'] then
    if v_new.status = 'open' and v_new.event_date < v_today then
      raise exception using errcode = 'P0001', message = 'date_passed';
    end if;
    if v_new.status = 'past' and v_new.event_date > v_today then
      raise exception using errcode = 'P0001', message = 'date_ahead';
    end if;
  end if;
  if 'status' = any(v_changed) and v_new.status = 'draft' and v_regs > 0 then
    raise exception using errcode = 'P0001', message = 'has_signups', detail = 'status';
  end if;
  if 'kind' = any(v_changed) and v_regs > 0 then
    raise exception using errcode = 'P0001', message = 'has_signups', detail = 'kind';
  end if;
  if 'challenges' = any(v_changed) then
    select string_agg(distinct r.challenge, ',' order by r.challenge) into v_gone
      from public.results as r
     where r.event_id = v_old.id and not (r.challenge = any(v_new.challenges));
    if v_gone is not null then
      raise exception using errcode = 'P0001', message = 'has_results', detail = v_gone;
    end if;
  end if;

  update public.events
     set name = v_new.name, event_date = v_new.event_date, checkin_time = v_new.checkin_time,
         start_time = v_new.start_time, sunset_time = v_new.sunset_time, venue = v_new.venue,
         address = v_new.address, city = v_new.city, kind = v_new.kind,
         fee_adult_cents = v_new.fee_adult_cents, fee_youth_cents = v_new.fee_youth_cents,
         capacity = v_new.capacity, host_fee_cents = v_new.host_fee_cents, host_up_to = v_new.host_up_to,
         status = v_new.status, challenges = v_new.challenges, schedule = v_new.schedule
   where id = v_old.id
  returning * into v_new;

  -- Allowed, with a word for the screen.
  if 'capacity' = any(v_changed) and v_new.capacity is not null and v_going > v_new.capacity then
    v_warn := v_warn || jsonb_build_object('code', 'capacity_below_going', 'going', v_going, 'capacity', v_new.capacity);
  end if;
  if 'event_date' = any(v_changed) and v_regs > 0 then
    v_warn := v_warn || jsonb_build_object('code', 'date_moved', 'registrations', v_regs);
  end if;
  if v_changed && array['fee_adult_cents', 'fee_youth_cents'] and v_regs > 0 then
    v_warn := v_warn || jsonb_build_object('code', 'fees_new_signups_only', 'registrations', v_regs);
  end if;

  v_details := jsonb_build_object('event', v_new.slug, 'fields', to_jsonb(v_changed));
  if 'status' = any(v_changed) then
    v_details := v_details || jsonb_build_object('status_from', v_old.status, 'status_to', v_new.status);
  end if;
  if 'challenges' = any(v_changed) then
    v_details := v_details || jsonb_build_object('challenges', to_jsonb(v_new.challenges));
  end if;
  if v_regs > 0 then
    v_details := v_details || jsonb_build_object('registrations', v_regs);
  end if;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'event_updated', 'event', v_new.id, v_details);

  return jsonb_build_object('changed', true, 'fields', to_jsonb(v_changed), 'event', public.admin_event_json(v_new.id),
                            'warnings', v_warn);
end;
$$;

comment on function public.admin_event_update(uuid, text, timestamptz, jsonb) is
  'Owner only: changes some of an event''s fields under a lock on its row, if its updated_at is still p_updated_at; otherwise answers changed_elsewhere with the event as it is. Answers the fields changed and any warnings.';

-- ---------------------------------------------------------------- admin_event_delete
create function public.admin_event_delete(p_actor uuid, p_slug text)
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
  'Owner only: deletes a draft with no sign-ups, messages, emails, results or payments. Raises in_use (DETAIL what) otherwise.';

-- ---------------------------------------------------------------- admin_records_json
create function public.admin_records_json()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'challenge', c.challenge, 'name', c.name, 'value', c.value, 'record_date', c.record_date,
           'event', e.slug, 'event_name', e.name, 'result_id', c.result_id,
           'set_at', c.set_at, 'set_by', s.display_name
         ) order by array_position(array['run', 'pushups', 'squats', 'plank']::text[], c.challenge)), '[]'::jsonb)
    from public.records as c
    left join public.events as e on e.id = c.event_id
    left join public.staff as s on s.id = c.set_by;
$$;

comment on function public.admin_records_json() is 'The records, in challenge order, with where they came from and who set them.';

-- ---------------------------------------------------------------- admin_results
create function public.admin_results(p_slug text)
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
      'results_published_by', p.display_name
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
  'What the Results screen shows: the event, its results, open claims, the records and name suggestions (never full names). Null when there is no such event. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_result_save
create function public.admin_result_save(
  p_actor       uuid,
  p_event_slug  text,
  p_challenge   text,
  p_result_id   uuid,     -- null to add
  p_name        text,     -- null or empty: unclaimed
  p_value       integer,  -- seconds for run and plank, reps for pushups and squats
  p_request_id  uuid      -- required to add; idempotent on it
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_e          public.events%rowtype;
  v_r          public.results%rowtype;
  v_old        public.results%rowtype;
  v_name       text := nullif(btrim(p_name), '');
  v_changed    text[] := '{}';
  v_replayed   boolean := false;
  v_constraint text;
begin
  perform public.admin_actor(p_actor, false);

  if v_name is not null and (char_length(v_name) > 40 or v_name ~ '[[:cntrl:]]') then
    raise exception using errcode = 'P0001', message = 'invalid_result', detail = 'name';
  end if;
  if p_challenge is null or p_challenge not in ('run', 'pushups', 'squats', 'plank') then
    raise exception using errcode = 'P0001', message = 'invalid_result', detail = 'challenge';
  end if;
  if p_value is null or not (case when p_challenge in ('run', 'plank') then p_value between 1 and 3599
                                  else p_value between 1 and 999 end) then
    raise exception using errcode = 'P0001', message = 'invalid_result', detail = 'value';
  end if;

  -- The event first (shared, so two phones entering at once do not wait for each other), then the result.
  select * into v_e from public.events where slug = p_event_slug for share;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;
  if v_e.event_date > (now() at time zone 'America/New_York')::date then
    raise exception using errcode = 'P0001', message = 'not_yet';
  end if;
  if not (p_challenge = any(v_e.challenges)) then
    raise exception using errcode = 'P0001', message = 'challenge_not_on_event';
  end if;

  if p_result_id is null then
    if p_request_id is null then
      raise exception using errcode = 'P0001', message = 'invalid_result', detail = 'request_id';
    end if;
    select * into v_r from public.results where request_id = p_request_id;
    if found then
      if v_r.event_id <> v_e.id or v_r.challenge <> p_challenge then
        raise exception using errcode = 'P0001', message = 'request_conflict';
      end if;
      v_replayed := true;
    else
      begin
        insert into public.results (event_id, challenge, name, value, request_id, entered_by)
        values (v_e.id, p_challenge, v_name, p_value, p_request_id, p_actor)
        returning * into v_r;
      exception when unique_violation then
        get stacked diagnostics v_constraint = constraint_name;
        if v_constraint = 'results_event_challenge_name_key' then
          raise exception using errcode = 'P0001', message = 'name_taken';
        end if;
        -- the same request_id was saved at the same moment
        select * into v_r from public.results where request_id = p_request_id;
        if not found then
          raise;
        end if;
        if v_r.event_id <> v_e.id or v_r.challenge <> p_challenge then
          raise exception using errcode = 'P0001', message = 'request_conflict';
        end if;
        v_replayed := true;
      end;
      if not v_replayed then
        v_changed := array['name', 'value'];
        insert into public.audit_log (staff_id, action, target_type, target_id, details)
        values (p_actor, 'result_added', 'result', v_r.id,
                jsonb_build_object('event', v_e.slug, 'event_id', v_e.id, 'challenge', p_challenge,
                                   'named', v_name is not null));
      end if;
    end if;
  else
    select * into v_old from public.results where id = p_result_id for update;
    if not found or v_old.event_id <> v_e.id or v_old.challenge <> p_challenge then
      raise exception using errcode = 'P0001', message = 'result_not_found';
    end if;
    if v_old.name is distinct from v_name then v_changed := v_changed || 'name'::text; end if;
    if v_old.value <> p_value then v_changed := v_changed || 'value'::text; end if;
    v_r := v_old;
    if cardinality(v_changed) > 0 then
      begin
        update public.results
           set name = v_name, value = p_value, changed_by = p_actor, changed_at = now()
         where id = v_old.id
        returning * into v_r;
      exception when unique_violation then
        raise exception using errcode = 'P0001', message = 'name_taken';
      end;
      insert into public.audit_log (staff_id, action, target_type, target_id, details)
      values (p_actor, 'result_changed', 'result', v_r.id,
              jsonb_build_object('event', v_e.slug, 'event_id', v_e.id, 'challenge', v_r.challenge,
                                 'fields', to_jsonb(v_changed), 'named', v_name is not null));
    end if;
  end if;

  return jsonb_build_object('changed', cardinality(v_changed) > 0, 'replayed', v_replayed, 'result_id', v_r.id,
                            'results', public.admin_results(v_e.slug));
end;
$$;

comment on function public.admin_result_save(uuid, text, text, uuid, text, integer, uuid) is
  'Adds a result (idempotent on request_id) or changes one, from the event''s date on. Anyone on the team. Answers the Results screen as it is now.';

-- ---------------------------------------------------------------- admin_result_remove
create function public.admin_result_remove(p_actor uuid, p_result_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_e        public.events%rowtype;
  v_r        public.results%rowtype;
  v_closed   integer;
begin
  perform public.admin_actor(p_actor, false);
  select event_id into v_event_id from public.results where id = p_result_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'result_not_found';
  end if;
  select * into v_e from public.events where id = v_event_id for share;
  select * into v_r from public.results where id = p_result_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'result_not_found';
  end if;

  -- Claims on it can no longer be assigned: they are done.
  with closed as (
    update public.messages set status = 'done'
     where kind = 'claim' and status <> 'done' and details ->> 'result_id' = v_r.id::text
    returning 1
  )
  select count(*) into v_closed from closed;

  delete from public.results where id = v_r.id;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'result_removed', 'result', v_r.id,
          jsonb_build_object('event', v_e.slug, 'event_id', v_e.id, 'challenge', v_r.challenge,
                             'named', v_r.name is not null, 'claims_closed', v_closed));

  return jsonb_build_object('removed', v_r.id, 'claims_closed', v_closed, 'results', public.admin_results(v_e.slug));
end;
$$;

comment on function public.admin_result_remove(uuid, uuid) is
  'Removes one result, and closes the claims on it. A record that came from it keeps its name, value and date. Anyone on the team.';

-- ---------------------------------------------------------------- admin_results_publish
create function public.admin_results_publish(p_actor uuid, p_event_slug text, p_published boolean)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_role  text;
  v_e     public.events%rowtype;
  v_count integer;
begin
  v_role := public.admin_actor(p_actor, false);
  if p_published is null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'published must be true or false';
  end if;
  if not p_published and v_role <> 'owner' then
    raise exception using errcode = 'P0001', message = 'owner_only';
  end if;

  select * into v_e from public.events where slug = p_event_slug for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;
  select count(*) into v_count from public.results where event_id = v_e.id;

  if p_published then
    if v_e.results_published_at is not null then
      return jsonb_build_object('changed', false, 'results', public.admin_results(v_e.slug));
    end if;
    if v_e.status = 'draft' then
      raise exception using errcode = 'P0001', message = 'event_draft';
    end if;
    if v_e.event_date > (now() at time zone 'America/New_York')::date then
      raise exception using errcode = 'P0001', message = 'not_yet';
    end if;
    if v_count = 0 then
      raise exception using errcode = 'P0001', message = 'no_results';
    end if;
    update public.events set results_published_at = now(), results_published_by = p_actor where id = v_e.id;
  else
    if v_e.results_published_at is null then
      return jsonb_build_object('changed', false, 'results', public.admin_results(v_e.slug));
    end if;
    update public.events set results_published_at = null, results_published_by = null where id = v_e.id;
  end if;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, case when p_published then 'results_published' else 'results_unpublished' end, 'event', v_e.id,
          jsonb_build_object('event', v_e.slug, 'results', v_count));

  return jsonb_build_object('changed', true, 'results', public.admin_results(v_e.slug));
end;
$$;

comment on function public.admin_results_publish(uuid, text, boolean) is
  'Publishes an event''s results (anyone on the team, from its date on, not for a draft) or takes them down (owners).';

-- ---------------------------------------------------------------- admin_record_set
create function public.admin_record_set(
  p_actor      uuid,
  p_result_id  uuid,     -- from a result: the rest are null
  p_challenge  text,     -- by hand (owners): challenge, name, value and date
  p_name       text,
  p_value      integer,
  p_date       date
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_role       text;
  v_event_id   uuid;
  v_e          public.events%rowtype;
  v_r          public.results%rowtype;
  v_rec        public.records%rowtype;
  v_challenge  text;
  v_name       text;
  v_value      integer;
  v_date       date;
  v_result_id  uuid;
  v_from_event uuid;
  v_by_hand    boolean := p_result_id is null;
begin
  v_role := public.admin_actor(p_actor, false);

  if not v_by_hand then
    select event_id into v_event_id from public.results where id = p_result_id;
    if not found then
      raise exception using errcode = 'P0001', message = 'result_not_found';
    end if;
    select * into v_e from public.events where id = v_event_id for share;
    select * into v_r from public.results where id = p_result_id for share;
    if not found then
      raise exception using errcode = 'P0001', message = 'result_not_found';
    end if;
    if v_r.name is null then
      raise exception using errcode = 'P0001', message = 'unclaimed';
    end if;
    if v_e.results_published_at is null or v_e.status = 'draft' then
      raise exception using errcode = 'P0001', message = 'not_published';
    end if;
    v_challenge := v_r.challenge; v_name := v_r.name; v_value := v_r.value; v_date := v_e.event_date;
    v_result_id := v_r.id; v_from_event := v_e.id;
  else
    if v_role <> 'owner' then
      raise exception using errcode = 'P0001', message = 'owner_only';
    end if;
    v_name := btrim(p_name);
    if p_challenge is null or p_challenge not in ('run', 'pushups', 'squats', 'plank') then
      raise exception using errcode = 'P0001', message = 'invalid_record', detail = 'challenge';
    end if;
    if v_name is null or char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]' then
      raise exception using errcode = 'P0001', message = 'invalid_record', detail = 'name';
    end if;
    if p_value is null or not (case when p_challenge in ('run', 'plank') then p_value between 1 and 3599
                                    else p_value between 1 and 999 end) then
      raise exception using errcode = 'P0001', message = 'invalid_record', detail = 'value';
    end if;
    if p_date is null or p_date > (now() at time zone 'America/New_York')::date or p_date < date '2000-01-01' then
      raise exception using errcode = 'P0001', message = 'invalid_record', detail = 'date';
    end if;
    v_challenge := p_challenge; v_value := p_value; v_date := p_date;
  end if;

  select * into v_rec from public.records where challenge = v_challenge for update;
  if found then
    if not v_by_hand then
      if v_rec.result_id = v_result_id and v_rec.value = v_value and v_rec.name = v_name then
        return jsonb_build_object('changed', false, 'records', public.admin_records_json());
      end if;
      -- A record falls only to a better result: lower for the run, higher for the rest.
      if not (case when v_challenge = 'run' then v_value < v_rec.value else v_value > v_rec.value end) then
        raise exception using errcode = 'P0001', message = 'not_a_record';
      end if;
    end if;
    update public.records
       set name = v_name, value = v_value, record_date = v_date, event_id = v_from_event, result_id = v_result_id,
           set_by = p_actor, set_at = now()
     where id = v_rec.id
    returning * into v_rec;
  else
    begin
      insert into public.records (challenge, name, value, record_date, event_id, result_id, set_by)
      values (v_challenge, v_name, v_value, v_date, v_from_event, v_result_id, p_actor)
      returning * into v_rec;
    exception when unique_violation then
      raise exception using errcode = 'P0001', message = 'changed_elsewhere';
    end;
  end if;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'record_set', 'record', v_rec.id,
          jsonb_build_object('challenge', v_challenge, 'by_hand', v_by_hand, 'result_id', v_result_id,
                             'event_id', v_from_event));

  return jsonb_build_object('changed', true, 'records', public.admin_records_json());
end;
$$;

comment on function public.admin_record_set(uuid, uuid, text, text, integer, date) is
  'Sets a challenge''s record from a named result on a published event that beats it (anyone on the team), or by hand (owners).';

-- ---------------------------------------------------------------- admin_claim_assign
create function public.admin_claim_assign(p_actor uuid, p_message_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_m        public.messages%rowtype;
  v_e        public.events%rowtype;
  v_r        public.results%rowtype;
  v_rid      uuid;
  v_eid      uuid;
  v_others   integer;
begin
  perform public.admin_actor(p_actor, false);

  select * into v_m from public.messages where id = p_message_id;
  if not found or v_m.kind <> 'claim' then
    raise exception using errcode = 'P0001', message = 'message_not_found';
  end if;
  v_rid := (v_m.details ->> 'result_id')::uuid;
  select event_id into v_eid from public.results where id = v_rid;
  if not found then
    raise exception using errcode = 'P0001', message = 'result_not_found';
  end if;

  -- event, result, message: the same order as everywhere else
  select * into v_e from public.events where id = v_eid for share;
  select * into v_r from public.results where id = v_rid for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'result_not_found';
  end if;
  select * into v_m from public.messages where id = p_message_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'message_not_found';
  end if;
  if v_m.status = 'done' then
    raise exception using errcode = 'P0001', message = 'claim_closed';
  end if;
  if v_r.name is not null then
    raise exception using errcode = 'P0001', message = 'claimed';
  end if;

  begin
    update public.results set name = v_m.from_name, changed_by = p_actor, changed_at = now() where id = v_r.id;
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'name_taken';
  end;
  update public.messages set status = 'done' where id = v_m.id;
  with closed as (
    update public.messages set status = 'done'
     where kind = 'claim' and status <> 'done' and details ->> 'result_id' = v_r.id::text and id <> v_m.id
    returning 1
  )
  select count(*) into v_others from closed;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'claim_assigned', 'message', v_m.id,
          jsonb_build_object('event', v_e.slug, 'event_id', v_e.id, 'challenge', v_r.challenge, 'result_id', v_r.id,
                             'other_claims_closed', v_others));

  return jsonb_build_object('changed', true, 'event', v_e.slug, 'result_id', v_r.id, 'other_claims_closed', v_others,
                            'results', public.admin_results(v_e.slug));
end;
$$;

comment on function public.admin_claim_assign(uuid, uuid) is
  'Gives an unclaimed result the name on a claim, marks the claim done and closes the other open claims on that result. Anyone on the team.';

-- ---------------------------------------------------------------- admin_claim_dismiss
create function public.admin_claim_dismiss(p_actor uuid, p_message_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_m   public.messages%rowtype;
  v_slug text;
begin
  perform public.admin_actor(p_actor, false);
  select * into v_m from public.messages where id = p_message_id for update;
  if not found or v_m.kind <> 'claim' then
    raise exception using errcode = 'P0001', message = 'message_not_found';
  end if;
  select slug into v_slug from public.events where id = v_m.event_id;
  if v_m.status = 'done' then
    return jsonb_build_object('changed', false, 'event', v_slug);
  end if;
  update public.messages set status = 'done' where id = v_m.id;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'claim_dismissed', 'message', v_m.id,
          jsonb_build_object('event', v_slug, 'event_id', v_m.event_id, 'challenge', v_m.details ->> 'challenge',
                             'result_id', v_m.details ->> 'result_id'));
  return jsonb_build_object('changed', true, 'event', v_slug);
end;
$$;

comment on function public.admin_claim_dismiss(uuid, uuid) is
  'Marks a claim done and changes nothing else. Anyone on the team.';

-- ---------------------------------------------------------------- public_results
create function public.public_results()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    -- every listed event with published results, newest first; unclaimed results have a null name
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'slug', e.slug, 'name', e.name, 'event_date', e.event_date, 'challenges', to_jsonb(e.challenges),
               'results', (select jsonb_agg(jsonb_build_object('id', r.id, 'challenge', r.challenge, 'name', r.name,
                                                               'value', r.value)
                                            order by r.challenge, r.value, r.id)
                             from public.results as r
                            where r.event_id = e.id and r.challenge = any(e.challenges))
             ) order by e.event_date desc, e.slug)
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
  'What GET /api/results answers: published results of listed events, newest first, and the records. Nothing unpublished, no claims, nothing from sign-ups. Called by /api/results only.';

-- ---------------------------------------------------------------- access
-- New and remade functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default.
-- Take all of that away and give execute to service_role alone. (A replaced function keeps its grants; they are
-- set again here all the same.)
revoke all on function public.event_schedule_ok(jsonb) from public, anon, authenticated;
revoke all on function public.events_touch_updated_at() from public, anon, authenticated;
revoke all on function public.short_name(text) from public, anon, authenticated;
revoke all on function public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text) from public, anon, authenticated;
revoke all on function public.list_public_events() from public, anon, authenticated;
revoke all on function public.submit_message(uuid, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.admin_results_summary(uuid) from public, anon, authenticated;
revoke all on function public.admin_event_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_event(text) from public, anon, authenticated;
revoke all on function public.admin_overview() from public, anon, authenticated;
revoke all on function public.admin_event_check(public.events, text[]) from public, anon, authenticated;
revoke all on function public.admin_event_fields() from public, anon, authenticated;
revoke all on function public.admin_event_create(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.admin_event_update(uuid, text, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.admin_event_delete(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_records_json() from public, anon, authenticated;
revoke all on function public.admin_results(text) from public, anon, authenticated;
revoke all on function public.admin_result_save(uuid, text, text, uuid, text, integer, uuid) from public, anon, authenticated;
revoke all on function public.admin_result_remove(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_results_publish(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.admin_record_set(uuid, uuid, text, text, integer, date) from public, anon, authenticated;
revoke all on function public.admin_claim_assign(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_claim_dismiss(uuid, uuid) from public, anon, authenticated;
revoke all on function public.public_results() from public, anon, authenticated;

grant execute on function public.event_schedule_ok(jsonb) to service_role;
grant execute on function public.events_touch_updated_at() to service_role;
grant execute on function public.short_name(text) to service_role;
grant execute on function public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text) to service_role;
grant execute on function public.list_public_events() to service_role;
grant execute on function public.submit_message(uuid, text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.admin_results_summary(uuid) to service_role;
grant execute on function public.admin_event_json(uuid) to service_role;
grant execute on function public.admin_event(text) to service_role;
grant execute on function public.admin_overview() to service_role;
grant execute on function public.admin_event_check(public.events, text[]) to service_role;
grant execute on function public.admin_event_fields() to service_role;
grant execute on function public.admin_event_create(uuid, text, jsonb) to service_role;
grant execute on function public.admin_event_update(uuid, text, timestamptz, jsonb) to service_role;
grant execute on function public.admin_event_delete(uuid, text) to service_role;
grant execute on function public.admin_records_json() to service_role;
grant execute on function public.admin_results(text) to service_role;
grant execute on function public.admin_result_save(uuid, text, text, uuid, text, integer, uuid) to service_role;
grant execute on function public.admin_result_remove(uuid, uuid) to service_role;
grant execute on function public.admin_results_publish(uuid, text, boolean) to service_role;
grant execute on function public.admin_record_set(uuid, uuid, text, text, integer, date) to service_role;
grant execute on function public.admin_claim_assign(uuid, uuid) to service_role;
grant execute on function public.admin_claim_dismiss(uuid, uuid) to service_role;
grant execute on function public.public_results() to service_role;

commit;
