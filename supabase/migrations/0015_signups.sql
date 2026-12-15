-- 0015_signups: sign-ups (step 25). A waitlist for a full event, the team's own note on a sign-up, and the email history
-- that goes with a waitlist entry.
--
-- Additive only, in one transaction, and safe to apply while production still runs the code before step 25:
--   * one new table (waitlist) and new columns with no default that matters (registrations.team_note, team_note_by,
--     team_note_at; email_log.waitlist_id), all null for every row there is, so every insert the old code makes still
--     works;
--   * admin_registration_json keeps its name, argument and answer, gaining team_note, team_note_by (a name) and
--     team_note_at. No other function is replaced: messages, its kind check and submit_message_v2 are unchanged;
--   * one trigger on registrations (after insert) marks a waitlist entry signed up when a sign-up from the same address
--     arrives for the same event. Before step 25's code there are no entries, so it changes nothing.
--
-- Why its own table and not a message kind: an entry has a life (waiting, offered a spot, signed up), one entry per
-- address per event (a unique index), counts of people, and goes with its event. A message has none of those, and a
-- new kind would mean replacing submit_message_v2 and the messages kind check under running code.
--
--   * waitlist: one row per person waiting for a spot on a full event: who (name, email, optional phone), how many
--     (adults and youth, 1 to 8 in all), the news opt-in, the site version the form was sent from, and what the team did
--     (offered a spot: when, by whom, how many times; signed up: when, and the sign-up). Removed by the team: removed_at
--     and removed_by, and the row is deleted for good 10 minutes later (the Undo window), by waitlist_purge. Deleted
--     with its event (on delete cascade). Before a row is deleted, its address and the bodies of its emails are blanked
--     in the email history (waitlist_forget), as removing a sign-up does.
--   * registrations.team_note: the team's note on a sign-up, plain text up to 500 characters; team_note_by and
--     team_note_at say who wrote it last and when. Team only: never on the site, in an email or in a log.
--   * email_log.waitlist_id: the entry an email was about (the joined email, the team notice and an offer of a spot).
--   * Functions, all for service_role only:
--       waitlist_join(...)                         one entry from the site; the same address again answers the first
--       waitlist_email_record(...)                 records one attempt at a waitlist email, with the entry it was about
--       admin_waitlist(slug)                       an event's waitlist as the portal shows it
--       admin_waitlist_summary(slug)               its counts and the spots free, for the event screen and Today
--       admin_waitlist_offer(actor, slug, ids)     marks entries offered a spot and answers who to email
--       admin_waitlist_remove(actor, id)           removes an entry (Undo for 10 minutes)
--       admin_waitlist_restore(actor, id)          Undo
--       admin_waitlist_export(actor, slug)         owners: every entry, with an audit row first
--       admin_registration_note(actor, id, note)   writes, changes or (empty) removes a sign-up's note
--     and the helpers waitlist_purge, waitlist_entry_json, waitlist_counts, and the trigger functions
--     waitlist_signed_up and waitlist_forget.
--
-- Codes raised (P0001): invalid_waitlist (DETAIL what), event_not_found, event_not_open (DETAIL past or the status),
-- not_full (DETAIL spots free), request_conflict, waitlist_not_found, invalid_admin_call, not_on_team, owner_only,
-- registration_not_found, note_too_long.
--
-- An entry is personal information, kept like a sign-up's contact details: never in audit_log (ids and counts only),
-- never in a public answer, and gone with its event or 10 minutes after the team removes it.

begin;

-- ---------------------------------------------------------------- waitlist
create table public.waitlist (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  event_id         uuid not null references public.events (id) on delete cascade,
  request_id       uuid not null,
  name             text not null check (char_length(name) between 1 and 80),
  email            text not null check (char_length(email) between 3 and 254 and position('@' in email) > 1),
  phone            text check (phone is null or char_length(phone) between 1 and 30),
  adults           integer not null check (adults between 0 and 8),
  youth            integer not null check (youth between 0 and 8),
  news_opt_in      boolean not null default false,
  form_version     integer check (form_version is null or form_version >= 0),
  offers           integer not null default 0 check (offers >= 0),
  offered_at       timestamptz,
  offered_by       uuid references public.staff (id) on delete set null,
  signed_up_at     timestamptz,
  registration_id  uuid references public.registrations (id) on delete set null,
  removed_at       timestamptz,
  removed_by       uuid references public.staff (id) on delete set null,
  constraint waitlist_request_id_key unique (request_id),
  constraint waitlist_people_check check (adults + youth between 1 and 8),
  constraint waitlist_offered_check check ((offers = 0) = (offered_at is null))
);
comment on table public.waitlist is
  'People waiting for a spot on a full event (step 25): one entry per address per event. Personal information: never in audit_log or a public answer. Deleted with its event, and 10 minutes after the team removes it.';
comment on column public.waitlist.created_at is 'When the person joined the waitlist.';
comment on column public.waitlist.form_version is 'The site version the waitlist form was sent from (0 for the default document).';
comment on column public.waitlist.offers is 'How many times the team offered this entry a spot. An offer holds no place: first come, first served.';
comment on column public.waitlist.signed_up_at is 'When a sign-up from the same address arrived for the same event (the trigger on registrations sets it).';
comment on column public.waitlist.removed_at is 'When the team removed it. The row is deleted for good 10 minutes later (waitlist_purge); until then Undo brings it back.';

-- One entry per address per event, removed ones included (joining again deletes a removed one first).
create unique index waitlist_event_email_key on public.waitlist (event_id, lower(email));
create index waitlist_event_id_idx on public.waitlist (event_id);
create index waitlist_offered_by_idx on public.waitlist (offered_by);
create index waitlist_registration_id_idx on public.waitlist (registration_id);
create index waitlist_removed_by_idx on public.waitlist (removed_by);

alter table public.waitlist enable row level security;
revoke all on table public.waitlist from anon, authenticated;
grant select, insert, update, delete on table public.waitlist to service_role;

-- ---------------------------------------------------------------- registrations: the team's note
alter table public.registrations add column team_note text;
alter table public.registrations add column team_note_by uuid references public.staff (id) on delete set null;
alter table public.registrations add column team_note_at timestamptz;
alter table public.registrations add constraint registrations_team_note_check
  check (team_note is null or char_length(team_note) between 1 and 500);
alter table public.registrations add constraint registrations_team_note_at_check
  check ((team_note is null) = (team_note_at is null));
create index registrations_team_note_by_idx on public.registrations (team_note_by);
comment on column public.registrations.team_note is
  'The team''s note on this sign-up (step 25): plain text, up to 500 characters. Team only: never on the site, in an email, in a log or in audit_log.';
comment on column public.registrations.team_note_by is 'Who wrote the note last.';
comment on column public.registrations.team_note_at is 'When the note was written last.';

-- ---------------------------------------------------------------- email_log: the waitlist entry an email was about
alter table public.email_log add column waitlist_id uuid references public.waitlist (id) on delete set null;
create index email_log_waitlist_id_idx on public.email_log (waitlist_id);
comment on column public.email_log.waitlist_id is
  'The waitlist entry this email was about (step 25): kind waitlist (joined), waitlist_offer (a spot opened) or team_notice.';

-- ---------------------------------------------------------------- audit_log
comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status; from step 5 payment, checkin, checkin_undo, registration_corrected, registration_removed, export; step 6 and 7 add the email and payment actions; from step 8 event_created, event_updated, event_deleted, result_added, result_changed, result_removed, results_published, results_unpublished, record_set, claim_assigned, claim_dismissed; from step 25 registration_note, waitlist_offered, waitlist_removed, waitlist_restored, waitlist_export. Later steps add more.';

-- ---------------------------------------------------------------- waitlist_forget (trigger)
-- Before an entry is deleted (10 minutes after the team removed it, or with its event): its address in the email
-- history and the bodies of its emails are blanked, and the subject of its team notices (which carries the name).
-- Status and time stay. The team's own addresses on a notice stay.
create function public.waitlist_forget()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.email_log_recipients as x
     set email = '', erased_at = now()
   where x.erased_at is null
     and lower(x.email) = lower(old.email)
     and x.log_id in (select l.id from public.email_log as l where l.waitlist_id = old.id);
  update public.email_log as l
     set body = '', subject = case when l.kind = 'team_notice' then '' else l.subject end, erased_at = now()
   where l.waitlist_id = old.id and l.erased_at is null;
  return old;
end;
$$;

comment on function public.waitlist_forget() is
  'Trigger: before a waitlist entry is deleted, blanks its address and its emails'' bodies in the email history.';

create trigger waitlist_forget
  before delete on public.waitlist
  for each row execute function public.waitlist_forget();

-- ---------------------------------------------------------------- waitlist_signed_up (trigger)
-- A sign-up from the same address for the same event marks the entry signed up, whoever saved it (the site, or the
-- team at the door). The sign-up has locked its event row already, as joining does, so the two never cross.
create function public.waitlist_signed_up()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.waitlist
     set signed_up_at = new.created_at, registration_id = new.id
   where event_id = new.event_id
     and lower(email) = lower(btrim(new.contact_email))
     and signed_up_at is null
     and removed_at is null;
  return null;
end;
$$;

comment on function public.waitlist_signed_up() is
  'Trigger: a new sign-up marks a waitlist entry with the same address on the same event signed up.';

create trigger waitlist_signed_up
  after insert on public.registrations
  for each row execute function public.waitlist_signed_up();

-- ---------------------------------------------------------------- waitlist_purge
-- Deletes for good every entry the team removed more than 10 minutes ago (waitlist_forget blanks its emails first).
-- Called at the start of every waitlist change and list. Answers how many went.
create function public.waitlist_purge()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_n integer;
begin
  with d as (
    delete from public.waitlist where removed_at is not null and removed_at < now() - interval '10 minutes' returning 1
  )
  select count(*) into v_n from d;
  return v_n;
end;
$$;

comment on function public.waitlist_purge() is
  'Deletes the waitlist entries removed more than 10 minutes ago (past the Undo window). Answers how many.';

-- ---------------------------------------------------------------- waitlist_entry_json
create function public.waitlist_entry_json(p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id',            w.id,
    'created_at',    w.created_at,
    'name',          w.name,
    'email',         w.email,
    'phone',         w.phone,
    'adults',        w.adults,
    'youth',         w.youth,
    'people',        w.adults + w.youth,
    'news_opt_in',   w.news_opt_in,
    'state',         case when w.signed_up_at is not null then 'signed_up' when w.offered_at is not null then 'offered' else 'waiting' end,
    'offers',        w.offers,
    'offered_at',    w.offered_at,
    'offered_by',    s.display_name,
    'signed_up_at',  w.signed_up_at,
    'pass_code',     r.pass_code,
    -- how the latest offer email went, or null when none was tried
    'offer_email',   (
      select jsonb_build_object('status', x.status, 'reason', x.error_code, 'at', coalesce(x.attempted_at, x.created_at))
        from public.email_log as l
        join public.email_log_recipients as x on x.log_id = l.id
       where l.waitlist_id = w.id and l.kind = 'waitlist_offer'
       order by l.created_at desc, l.id desc
       limit 1
    )
  )
    from public.waitlist as w
    left join public.staff as s on s.id = w.offered_by
    left join public.registrations as r on r.id = w.registration_id
   where w.id = p_id;
$$;

comment on function public.waitlist_entry_json(uuid) is
  'One waitlist entry as the portal shows it: who, how many, contact, when joined, its state (waiting, offered, signed_up) and how its latest offer email went.';

-- ---------------------------------------------------------------- waitlist_counts
-- waiting: not offered and not signed up. offered: offered, not signed up yet. people_waiting: the people on the
-- entries not signed up yet. spots_free: capacity less the people going, null with no capacity.
create function public.waitlist_counts(p_event_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'entries',        count(w.id),
    'waiting',        count(w.id) filter (where w.signed_up_at is null and w.offered_at is null),
    'offered',        count(w.id) filter (where w.signed_up_at is null and w.offered_at is not null),
    'signed_up',      count(w.id) filter (where w.signed_up_at is not null),
    'people_waiting', coalesce(sum(w.adults + w.youth) filter (where w.signed_up_at is null), 0),
    'capacity',       e.capacity,
    'going',          (select count(*) from public.entrants as n where n.event_id = e.id),
    'spots_free',     case when e.capacity is null then null
                           else greatest(e.capacity - (select count(*) from public.entrants as n where n.event_id = e.id), 0) end
  )
    from public.events as e
    left join public.waitlist as w on w.event_id = e.id and w.removed_at is null
   where e.id = p_event_id
   group by e.id, e.capacity;
$$;

comment on function public.waitlist_counts(uuid) is
  'An event''s waitlist in numbers: entries, waiting, offered, signed up, people waiting, and the spots free (null with no capacity).';

-- ---------------------------------------------------------------- waitlist_join
-- One entry from the site's waitlist form. The same request_id, or the same address on the same event, answers the
-- first entry unchanged (replayed). Only an open event dated today or later, and only when it has no spot free.
-- Answers what /api/message needs to send the joined email and the team notice, and whether they went already.
create function public.waitlist_join(
  p_request_id    uuid,
  p_event_slug    text,
  p_name          text,
  p_email         text,
  p_phone         text,
  p_adults        integer,
  p_youth         integer,
  p_news_opt_in   boolean,
  p_form_version  integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event     public.events%rowtype;
  v_entry     public.waitlist%rowtype;
  v_going     integer;
  v_replayed  boolean := false;
  v_constraint text;
begin
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_waitlist', detail = 'request id is missing';
  end if;
  if coalesce(btrim(p_name), '') = '' or char_length(btrim(p_name)) > 80 then
    raise exception using errcode = 'P0001', message = 'invalid_waitlist', detail = 'name must be 1 to 80 characters';
  end if;
  if coalesce(btrim(p_email), '') = '' or char_length(btrim(p_email)) > 254 or position('@' in btrim(p_email)) < 2 then
    raise exception using errcode = 'P0001', message = 'invalid_waitlist', detail = 'email is not an address';
  end if;
  if p_phone is not null and char_length(btrim(p_phone)) > 30 then
    raise exception using errcode = 'P0001', message = 'invalid_waitlist', detail = 'phone is over 30 characters';
  end if;
  if p_adults is null or p_youth is null or p_adults < 0 or p_youth < 0 or p_adults + p_youth not between 1 and 8 then
    raise exception using errcode = 'P0001', message = 'invalid_waitlist', detail = 'people must be 1 to 8 in all';
  end if;
  if p_news_opt_in is null then
    raise exception using errcode = 'P0001', message = 'invalid_waitlist', detail = 'news opt-in must be true or false';
  end if;
  if p_form_version is not null and p_form_version < 0 then
    raise exception using errcode = 'P0001', message = 'invalid_waitlist', detail = 'form version is negative';
  end if;

  perform public.waitlist_purge();

  -- 1. Lock the event row, as a sign-up does: a sign-up and a join on the same event take turns.
  select * into v_event from public.events where slug = p_event_slug for update;
  if not found or v_event.status = 'draft' then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;

  -- 2. A retry of a request that was already saved, or the same address again: the first entry, unchanged.
  select * into v_entry from public.waitlist where request_id = p_request_id;
  if found then
    if v_entry.event_id <> v_event.id then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    v_replayed := true;
  else
    select * into v_entry from public.waitlist
     where event_id = v_event.id and lower(email) = lower(btrim(p_email)) and removed_at is null;
    v_replayed := found;
  end if;

  if not v_replayed then
    -- 3. Only an open event dated today or later, and only while it has no spot free.
    if v_event.event_date < (now() at time zone 'America/New_York')::date then
      raise exception using errcode = 'P0001', message = 'event_not_open', detail = 'past';
    end if;
    if v_event.status <> 'open' then
      raise exception using errcode = 'P0001', message = 'event_not_open', detail = v_event.status;
    end if;
    select count(*) into v_going from public.entrants where event_id = v_event.id;
    if v_event.capacity is null or v_going < v_event.capacity then
      raise exception using errcode = 'P0001', message = 'not_full',
        detail = case when v_event.capacity is null then '' else (v_event.capacity - v_going)::text end;
    end if;

    -- 4. An entry the team removed from this address goes for good first: the person has joined again.
    delete from public.waitlist
     where event_id = v_event.id and lower(email) = lower(btrim(p_email)) and removed_at is not null;

    begin
      insert into public.waitlist (event_id, request_id, name, email, phone, adults, youth, news_opt_in, form_version)
      values (v_event.id, p_request_id, btrim(p_name), btrim(p_email), nullif(btrim(p_phone), ''), p_adults, p_youth,
              p_news_opt_in, p_form_version)
      returning * into v_entry;
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'waitlist_request_id_key' then
        raise exception using errcode = 'P0001', message = 'request_conflict';
      end if;
      raise;
    end;
  end if;

  return jsonb_build_object(
    'id',           v_entry.id,
    'replayed',     v_replayed,
    'created_at',   v_entry.created_at,
    'name',         v_entry.name,
    'email',        v_entry.email,
    'phone',        v_entry.phone,
    'adults',       v_entry.adults,
    'youth',        v_entry.youth,
    'news_opt_in',  v_entry.news_opt_in,
    'event',        jsonb_build_object('id', v_event.id, 'slug', v_event.slug, 'name', v_event.name,
                      'event_date', v_event.event_date, 'checkin_time', v_event.checkin_time,
                      'start_time', v_event.start_time, 'venue', v_event.venue, 'address', v_event.address,
                      'city', v_event.city),
    -- whether the joined email was tried already, and which team addresses have the notice
    'email_tried',  exists (select 1 from public.email_log as l where l.waitlist_id = v_entry.id and l.kind = 'waitlist'),
    'notice_sent_to', coalesce((
      select jsonb_agg(distinct lower(x.email))
        from public.email_log as l
        join public.email_log_recipients as x on x.log_id = l.id
       where l.waitlist_id = v_entry.id and l.kind = 'team_notice' and x.status = 'sent'
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.waitlist_join(uuid, text, text, text, text, integer, integer, boolean, integer) is
  'One waitlist entry from the site. The same request or address on the same event answers the first entry unchanged. Refuses an event that is not open, past, or has a spot free (not_full). Called by /api/message only.';

-- ---------------------------------------------------------------- waitlist_email_record
-- One attempt at an email about a waitlist entry, as record_email_attempt (0007) records one, with the entry and, for
-- an offer, who sent it. If the entry has gone meanwhile, the attempt is recorded already blanked.
create function public.waitlist_email_record(
  p_waitlist_id      uuid,
  p_sent_by          uuid,
  p_kind             text,
  p_subject          text,
  p_body             text,
  p_email            text,
  p_status           text,
  p_provider_id      text,
  p_error_code       text,
  p_idempotency_key  text,
  p_http_status      integer
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_entry  public.waitlist%rowtype;
  v_log    uuid;
  v_gone   boolean;
begin
  if p_kind is null or p_kind not in ('waitlist', 'waitlist_offer', 'team_notice') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'kind must be waitlist, waitlist_offer or team_notice';
  end if;
  select * into v_entry from public.waitlist where id = p_waitlist_id;
  v_gone := not found;

  insert into public.email_log (kind, event_id, waitlist_id, sent_by, subject, body, recipient_count, erased_at)
  values (p_kind, v_entry.event_id, case when v_gone then null else v_entry.id end, p_sent_by,
          case when v_gone and p_kind = 'team_notice' then '' else coalesce(p_subject, '') end,
          case when v_gone then '' else coalesce(p_body, '') end,
          case when coalesce(p_email, '') = '' then 0 else 1 end,
          case when v_gone then now() end)
  returning id into v_log;

  insert into public.email_log_recipients (log_id, email, provider_id, status, error_code, idempotency_key, http_status, erased_at)
  values (v_log,
          case when v_gone and p_kind <> 'team_notice' then '' else coalesce(p_email, '') end,
          p_provider_id, p_status, p_error_code, p_idempotency_key,
          case when p_http_status between 100 and 599 then p_http_status end,
          case when v_gone and p_kind <> 'team_notice' then now() end);

  return v_log;
end;
$$;

comment on function public.waitlist_email_record(uuid, uuid, text, text, text, text, text, text, text, text, integer) is
  'Records one attempt at an email about a waitlist entry (joined, a spot opened, or the team notice). Called by /api/message and /api/admin only.';

-- ---------------------------------------------------------------- admin_waitlist
create function public.admin_waitlist(p_slug text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
begin
  perform public.waitlist_purge();
  select * into v_event from public.events where slug = p_slug;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'today',   (now() at time zone 'America/New_York')::date,
    'event',   jsonb_build_object('id', v_event.id, 'slug', v_event.slug, 'name', v_event.name, 'event_date', v_event.event_date,
                 'status', v_event.status, 'capacity', v_event.capacity),
    'counts',  public.waitlist_counts(v_event.id),
    'entries', coalesce((
      select jsonb_agg(public.waitlist_entry_json(w.id) order by w.created_at, w.id)
        from public.waitlist as w
       where w.event_id = v_event.id and w.removed_at is null
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.admin_waitlist(text) is
  'An event''s waitlist, first joined first, with its counts and the spots free. Null when there is no such event. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_waitlist_summary
create function public.admin_waitlist_summary(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.waitlist_counts(e.id) from public.events as e where e.slug = p_slug;
$$;

comment on function public.admin_waitlist_summary(text) is
  'An event''s waitlist in numbers (waitlist_counts), for the event screen. Null when there is no such event. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_waitlist_offer
-- Marks entries offered a spot (owners and staff) and answers who to email. An entry signed up already is left as it
-- is (skipped). An offer holds no place, so it is never refused for want of a spot: the page asks first.
create function public.admin_waitlist_offer(p_actor uuid, p_slug text, p_ids uuid[])
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event    public.events%rowtype;
  v_offered  uuid[];
  v_skipped  integer;
begin
  if p_ids is null or cardinality(p_ids) < 1 or cardinality(p_ids) > 20 or array_position(p_ids, null) is not null
     or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) as x) then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'ids must hold 1 to 20 different entries';
  end if;

  perform public.admin_actor(p_actor, false);
  perform public.waitlist_purge();

  select * into v_event from public.events where slug = p_slug for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;

  if exists (
    select 1 from unnest(p_ids) as t(id)
     where not exists (select 1 from public.waitlist as w where w.id = t.id and w.event_id = v_event.id and w.removed_at is null)
  ) then
    raise exception using errcode = 'P0001', message = 'waitlist_not_found';
  end if;

  with o as (
    update public.waitlist
       set offered_at = now(), offered_by = p_actor, offers = offers + 1
     where id = any (p_ids) and signed_up_at is null
    returning id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_offered from o;
  v_skipped := cardinality(p_ids) - cardinality(v_offered);

  if cardinality(v_offered) > 0 then
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'waitlist_offered', 'event', v_event.id,
            jsonb_build_object('event_id', v_event.id, 'entries', cardinality(v_offered), 'waitlist_ids', to_jsonb(v_offered)));
  end if;

  return jsonb_build_object(
    'offered', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'email', w.email, 'offers', w.offers,
                                          'adults', w.adults, 'youth', w.youth) order by w.created_at, w.id)
        from public.waitlist as w where w.id = any (v_offered)
    ), '[]'::jsonb),
    'skipped', v_skipped,
    'event',   jsonb_build_object('id', v_event.id, 'slug', v_event.slug, 'name', v_event.name,
                 'event_date', v_event.event_date, 'checkin_time', v_event.checkin_time,
                 'start_time', v_event.start_time, 'venue', v_event.venue, 'address', v_event.address,
                 'city', v_event.city)
  );
end;
$$;

comment on function public.admin_waitlist_offer(uuid, text, uuid[]) is
  'Owners and staff: marks 1 to 20 entries offered a spot (an entry signed up already is skipped) and answers who to email. One audit row, ids and counts only. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_waitlist_remove
create function public.admin_waitlist_remove(p_actor uuid, p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_entry public.waitlist%rowtype;
  v_event public.events%rowtype;
begin
  perform public.admin_actor(p_actor, false);
  perform public.waitlist_purge();

  select e.* into v_event from public.events as e join public.waitlist as w on w.event_id = e.id where w.id = p_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'waitlist_not_found';
  end if;
  perform 1 from public.events where id = v_event.id for update;

  update public.waitlist set removed_at = now(), removed_by = p_actor
   where id = p_id and removed_at is null
  returning * into v_entry;
  if not found then
    raise exception using errcode = 'P0001', message = 'waitlist_not_found';
  end if;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'waitlist_removed', 'waitlist', v_entry.id, jsonb_build_object('event_id', v_entry.event_id));

  return jsonb_build_object('removed', jsonb_build_object('id', v_entry.id), 'counts', public.waitlist_counts(v_entry.event_id));
end;
$$;

comment on function public.admin_waitlist_remove(uuid, uuid) is
  'Owners and staff: removes a waitlist entry. It can be brought back (admin_waitlist_restore) for 10 minutes, then it is deleted for good. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_waitlist_restore
create function public.admin_waitlist_restore(p_actor uuid, p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_entry public.waitlist%rowtype;
begin
  perform public.admin_actor(p_actor, false);
  perform public.waitlist_purge();

  perform 1 from public.events as e join public.waitlist as w on w.event_id = e.id where w.id = p_id for update of e;

  update public.waitlist set removed_at = null, removed_by = null
   where id = p_id and removed_at is not null
  returning * into v_entry;
  if not found then
    raise exception using errcode = 'P0001', message = 'waitlist_not_found';
  end if;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'waitlist_restored', 'waitlist', v_entry.id, jsonb_build_object('event_id', v_entry.event_id));

  return jsonb_build_object('entry', public.waitlist_entry_json(v_entry.id), 'counts', public.waitlist_counts(v_entry.event_id));
end;
$$;

comment on function public.admin_waitlist_restore(uuid, uuid) is
  'Owners and staff: brings back an entry removed less than 10 minutes ago (Undo). Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_waitlist_export
-- Owners: every entry on an event's waitlist, for the CSV. The audit row is written first, in the same transaction:
-- if it cannot be written, nothing is answered.
create function public.admin_waitlist_export(p_actor uuid, p_slug text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_n     integer;
begin
  perform public.admin_actor(p_actor, true);
  perform public.waitlist_purge();
  select * into v_event from public.events where slug = p_slug;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;
  select count(*) into v_n from public.waitlist where event_id = v_event.id and removed_at is null;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'waitlist_export', 'event', v_event.id, jsonb_build_object('event_id', v_event.id, 'entries', v_n));

  return jsonb_build_object(
    'event',   jsonb_build_object('id', v_event.id, 'slug', v_event.slug, 'name', v_event.name, 'event_date', v_event.event_date),
    'entries', coalesce((
      select jsonb_agg(public.waitlist_entry_json(w.id) order by w.created_at, w.id)
        from public.waitlist as w
       where w.event_id = v_event.id and w.removed_at is null
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.admin_waitlist_export(uuid, text) is
  'Owners: every entry on an event''s waitlist, first joined first, after an audit row (counts only). Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_registration_note
-- Writes, changes or (with an empty note) removes the team's note on a sign-up (owners and staff). The same note again
-- changes nothing and adds no audit row. The audit row says only that the note changed: never its words.
create function public.admin_registration_note(p_actor uuid, p_registration_id uuid, p_note text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
  v_reg   public.registrations%rowtype;
begin
  if v_note is not null and char_length(v_note) > 500 then
    raise exception using errcode = 'P0001', message = 'note_too_long';
  end if;

  perform public.admin_actor(p_actor, false);

  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'registration_not_found';
  end if;

  if v_reg.team_note is not distinct from v_note then
    return jsonb_build_object(
      'changed',      0,
      'registration', public.admin_registration_json(v_reg.id),
      'totals',       public.admin_event_totals(v_reg.event_id)
    );
  end if;

  update public.registrations
     set team_note = v_note,
         team_note_by = case when v_note is null then null else p_actor end,
         team_note_at = case when v_note is null then null else now() end
   where id = v_reg.id;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'registration_note', 'registration', v_reg.id, jsonb_build_object('event_id', v_reg.event_id));

  return jsonb_build_object(
    'changed',      1,
    'registration', public.admin_registration_json(v_reg.id),
    'totals',       public.admin_event_totals(v_reg.event_id)
  );
end;
$$;

comment on function public.admin_registration_note(uuid, uuid, text) is
  'Owners and staff: writes, changes or (empty) removes the team''s note on a sign-up, up to 500 characters. An audit row with ids only when it changed. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_registration_json (replaced: the team's note)
-- The same name, argument and answer as 0011, gaining team_note, team_note_by (a name) and team_note_at.
create or replace function public.admin_registration_json(p_registration_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id',                 r.id,
    'event_id',           r.event_id,
    'pass_code',          r.pass_code,
    'created_at',         r.created_at,
    'contact_email',      r.contact_email,
    'contact_phone',      r.contact_phone,
    'news_opt_in',        r.news_opt_in,
    'photo_permission',   r.photo_permission,
    'privacy_note',       r.privacy_note,
    'waiver_signed_name', r.waiver_signed_name,
    'waiver_signed_at',   r.waiver_signed_at,
    'total_cents',        r.total_cents,
    'payment_status',     r.payment_status,
    'payment_method',     r.payment_method,
    'payment_note',       r.payment_note,
    'paid_at',            r.paid_at,
    'paid_by',            p.display_name,
    'answers',            r.answers,
    'form_version',       r.form_version,
    'waiver',             case when r.waiver_id is null then null
                               else jsonb_build_object('id', r.waiver_id, 'version', r.waiver_version) end,
    'team_note',          r.team_note,
    'team_note_by',       t.display_name,
    'team_note_at',       r.team_note_at,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',            n.id,
               'name',          n.full_name,
               'division',      n.division,
               'checked_in_at', n.checked_in_at,
               'checked_in_by', c.display_name,
               'answers',       n.answers
             ) order by n.seq, n.id)
        from public.entrants as n
        left join public.staff as c on c.id = n.checked_in_by
       where n.registration_id = r.id
    ), '[]'::jsonb)
  )
    from public.registrations as r
    left join public.staff as p on p.id = r.paid_by
    left join public.staff as t on t.id = r.team_note_by
   where r.id = p_registration_id;
$$;
comment on function public.admin_registration_json(uuid) is
  'One sign-up as the portal shows it: contact, consents, waiver name, total, payment, its answers and waiver (step 15), the team''s note and who wrote it (step 25), and its people in sign-up order with their answers. Null when there is no such sign-up.';

-- ---------------------------------------------------------------- grants
-- New and remade functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default.
-- Take all of that away and give execute to service_role alone. (A replaced function keeps its grants; they are
-- set again here all the same.)
revoke all on function public.waitlist_forget() from public, anon, authenticated;
revoke all on function public.waitlist_signed_up() from public, anon, authenticated;
revoke all on function public.waitlist_purge() from public, anon, authenticated;
revoke all on function public.waitlist_entry_json(uuid) from public, anon, authenticated;
revoke all on function public.waitlist_counts(uuid) from public, anon, authenticated;
revoke all on function public.waitlist_join(uuid, text, text, text, text, integer, integer, boolean, integer) from public, anon, authenticated;
revoke all on function public.waitlist_email_record(uuid, uuid, text, text, text, text, text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.admin_waitlist(text) from public, anon, authenticated;
revoke all on function public.admin_waitlist_summary(text) from public, anon, authenticated;
revoke all on function public.admin_waitlist_offer(uuid, text, uuid[]) from public, anon, authenticated;
revoke all on function public.admin_waitlist_remove(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_waitlist_restore(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_waitlist_export(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_registration_note(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_registration_json(uuid) from public, anon, authenticated;

grant execute on function public.waitlist_forget() to service_role;
grant execute on function public.waitlist_signed_up() to service_role;
grant execute on function public.waitlist_purge() to service_role;
grant execute on function public.waitlist_entry_json(uuid) to service_role;
grant execute on function public.waitlist_counts(uuid) to service_role;
grant execute on function public.waitlist_join(uuid, text, text, text, text, integer, integer, boolean, integer) to service_role;
grant execute on function public.waitlist_email_record(uuid, uuid, text, text, text, text, text, text, text, text, integer) to service_role;
grant execute on function public.admin_waitlist(text) to service_role;
grant execute on function public.admin_waitlist_summary(text) to service_role;
grant execute on function public.admin_waitlist_offer(uuid, text, uuid[]) to service_role;
grant execute on function public.admin_waitlist_remove(uuid, uuid) to service_role;
grant execute on function public.admin_waitlist_restore(uuid, uuid) to service_role;
grant execute on function public.admin_waitlist_export(uuid, text) to service_role;
grant execute on function public.admin_registration_note(uuid, uuid, text) to service_role;
grant execute on function public.admin_registration_json(uuid) to service_role;

commit;
