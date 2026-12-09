-- 0003_email_forms: email through Resend, the public forms, and a rate limit.
--
-- Additive only. It is applied to the shared database while production still runs the step 2 code, so it drops
-- and renames nothing, and leaves register_signup and list_public_events exactly as 0002 made them.
--
--   * email_log, email_log_recipients: every email the site tries to send is one email_log row with one recipient
--     row. New columns tie a row to the registration or message it is about, and keep the idempotency key and the
--     error code. Step 5 keeps using these tables for email the team sends from the portal.
--   * messages.request_id: one id per form attempt, made in the browser, so a retry never saves twice.
--   * rate_limit_hits: one row per counted request, keyed by a hash. No IP address is stored.
--   * Functions, all for service_role only:
--       record_email(...)                       records one attempt to send one email
--       message_for_notice(message_id)          what a team notice needs, and who already got one
--       submit_message(...)                     saves a contact, booking or volunteer message, idempotent on request_id
--       pass_email_details(registration_id)     what a pass email needs, and whether one was already sent
--       registrations_without_pass_email(slug)  registrations on listed, upcoming events with no pass email sent
--       list_volunteer_counts()                 distinct volunteer addresses per listed event and role
--       rate_limit_hit(key, limit, window)      counts one request, or says how long to wait
--
-- Errors from submit_message are raised with SQLSTATE P0001 and a short code as the message. /api/message turns
-- them into HTTP answers:
--   event_not_found   a volunteer named an event that is not listed (missing, draft or past; DETAIL says which)
--   request_conflict  this request_id was already used for a message of another kind
--   invalid_message   the arguments break a rule the API should have enforced (DETAIL says which)

begin;

-- ---------------------------------------------------------------- email_log
alter table public.email_log add column registration_id uuid references public.registrations (id) on delete set null;
alter table public.email_log add column message_id      uuid references public.messages (id) on delete set null;
create index email_log_registration_id_idx on public.email_log (registration_id);
create index email_log_message_id_idx      on public.email_log (message_id);
comment on column public.email_log.kind is
  'What the email is: pass (to the person who signed up), team_notice (a site message sent on to the team inbox). Step 5 adds the kinds the team sends.';
comment on column public.email_log.body is 'The plain-text body as sent (or as it would have been sent, for a skipped email).';
comment on column public.email_log.registration_id is 'The registration a pass email is for.';
comment on column public.email_log.message_id is 'The message a team notice is about.';

-- ---------------------------------------------------------------- email_log_recipients
alter table public.email_log_recipients add column error_code text;
alter table public.email_log_recipients add column idempotency_key text;
alter table public.email_log_recipients add constraint email_log_recipients_status_check
  check (status in ('queued', 'sent', 'skipped', 'failed'));
comment on column public.email_log_recipients.status is
  'queued (not tried yet), sent (Resend accepted it), skipped (email is off, or a reserved test address), failed.';
comment on column public.email_log_recipients.error_code is
  'Why it was skipped or failed: not_configured, no_team_inbox, test_address, timeout, network_error, or the error name Resend gave (daily_quota_exceeded, validation_error, ...).';
comment on column public.email_log_recipients.idempotency_key is
  'The Idempotency-Key sent to Resend. Stable for one logical email, so a retry within 24 hours is never delivered twice.';
-- The "already sent?" checks below look up sent rows by log_id, which is already indexed.

-- ---------------------------------------------------------------- messages.request_id
alter table public.messages add column request_id uuid;
alter table public.messages add constraint messages_request_id_key unique (request_id);
comment on column public.messages.request_id is
  'Made by the browser once per form attempt. A retry with the same id returns the saved message. Null for privacy notes, which come in with a sign-up.';

-- ---------------------------------------------------------------- rate_limit_hits
create table public.rate_limit_hits (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  key         text not null check (key ~ '^[0-9a-f]{64}$')
);
comment on table public.rate_limit_hits is
  'One row per counted request to a public POST route. key is an HMAC of the route, the client IP and the UTC date: no IP address is stored. Rows older than an hour are removed by rate_limit_hit as it runs.';
create index rate_limit_hits_key_created_at_idx on public.rate_limit_hits (key, created_at);
create index rate_limit_hits_created_at_idx on public.rate_limit_hits (created_at);

-- ---------------------------------------------------------------- record_email
create function public.record_email(
  p_kind             text,
  p_subject          text,
  p_body             text,
  p_event_id         uuid,
  p_registration_id  uuid,
  p_message_id       uuid,
  p_email            text,    -- the recipient; empty when there was none to send to (no team inbox set)
  p_status           text,    -- sent, skipped or failed
  p_provider_id      text,    -- Resend's id when sent
  p_error_code       text,
  p_idempotency_key  text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_log uuid;
begin
  insert into public.email_log (kind, event_id, registration_id, message_id, subject, body, recipient_count)
  values (p_kind, p_event_id, p_registration_id, p_message_id, coalesce(p_subject, ''), coalesce(p_body, ''),
          case when coalesce(p_email, '') = '' then 0 else 1 end)
  returning id into v_log;

  insert into public.email_log_recipients (log_id, email, registration_id, provider_id, status, error_code, idempotency_key)
  values (v_log, coalesce(p_email, ''), p_registration_id, p_provider_id, p_status, p_error_code, p_idempotency_key);

  return v_log;
end;
$$;

comment on function public.record_email(text, text, text, uuid, uuid, uuid, text, text, text, text, text) is
  'Records one attempt to send one email: an email_log row and its recipient row. Called by lib/email.js only.';

-- ---------------------------------------------------------------- message_for_notice
create function public.message_for_notice(p_message_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id',          m.id,
    'kind',        m.kind,
    'created_at',  m.created_at,
    'from_name',   m.from_name,
    'from_email',  m.from_email,
    'from_phone',  m.from_phone,
    'body',        m.body,
    'details',     m.details,
    'event',       case when e.id is null then null
                        else jsonb_build_object('id', e.id, 'slug', e.slug, 'name', e.name, 'event_date', e.event_date) end,
    'pass_code',   r.pass_code,
    -- team addresses that already have this notice, lower case
    'notice_sent_to', coalesce((
      select jsonb_agg(distinct lower(x.email))
        from public.email_log as l
        join public.email_log_recipients as x on x.log_id = l.id
       where l.message_id = m.id and l.kind = 'team_notice' and x.status = 'sent'
    ), '[]'::jsonb)
  )
    from public.messages as m
    left join public.events as e on e.id = m.event_id
    left join public.registrations as r on r.id = m.registration_id
   where m.id = p_message_id;
$$;

comment on function public.message_for_notice(uuid) is
  'One message with what a team notice needs, and the team addresses that already have it. Null when there is no such message.';

-- ---------------------------------------------------------------- submit_message
create function public.submit_message(
  p_request_id  uuid,
  p_kind        text,    -- contact, booking or volunteer. Privacy notes come in through register_signup.
  p_event_slug  text,    -- volunteer only; null otherwise
  p_from_name   text,
  p_from_email  text,
  p_from_phone  text,    -- null when not given
  p_body        text,    -- null when not given
  p_details     jsonb    -- {} when there is nothing more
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
  v_replayed  boolean := false;
begin
  -- The API validates everything first. These checks keep the rows sound even if it did not.
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'request_id is missing';
  end if;
  if p_kind is null or p_kind not in ('contact', 'booking', 'volunteer') then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'kind must be contact, booking or volunteer';
  end if;
  if coalesce(btrim(p_from_name), '') = '' or char_length(p_from_name) > 80 then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'name must be 1 to 80 characters';
  end if;
  if coalesce(btrim(p_from_email), '') = '' or position('@' in p_from_email) < 2 or char_length(p_from_email) > 254 then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'email is missing or too long';
  end if;
  if char_length(p_from_phone) > 30 or char_length(p_body) > 2000 then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'phone or message is too long';
  end if;
  if jsonb_typeof(p_details) is distinct from 'object' or length(p_details::text) > 4000 then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'details must be an object of at most 4000 characters';
  end if;
  if p_kind in ('contact', 'booking') and coalesce(btrim(p_body), '') = '' then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a message is required';
  end if;
  if p_kind = 'volunteer' and (coalesce(btrim(p_event_slug), '') = '' or coalesce(btrim(p_details ->> 'role'), '') = '') then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a volunteer needs an event and a role';
  end if;

  -- 1. A retry of a request that was already saved gets the saved message back.
  select * into v_msg from public.messages where request_id = p_request_id;
  if found then
    if v_msg.kind <> p_kind then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    v_replayed := true;
  else
    -- 2. A volunteer signs up for a listed event: open or closed, never draft or past.
    if p_kind = 'volunteer' then
      select id, status into v_event_id, v_status from public.events where slug = p_event_slug;
      if not found or v_status not in ('open', 'closed') then
        raise exception using errcode = 'P0001', message = 'event_not_found', detail = coalesce(v_status, 'missing');
      end if;
    end if;

    -- 3. Save it. If the same request_id was saved at the same moment, that row wins and this is a replay.
    begin
      insert into public.messages (request_id, kind, event_id, from_name, from_email, from_phone, body, details)
      values (p_request_id, p_kind, v_event_id, btrim(p_from_name), btrim(p_from_email),
              nullif(btrim(p_from_phone), ''), nullif(btrim(p_body), ''), p_details)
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
  'Saves one contact, booking or volunteer message, idempotent on request_id. Called by /api/message only. See 0003_email_forms.sql for the error codes.';

-- ---------------------------------------------------------------- pass_email_details
create function public.pass_email_details(p_registration_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'registration_id', r.id,
    'pass_code',       r.pass_code,
    'contact_email',   r.contact_email,
    'total_cents',     r.total_cents,
    'payment_status',  r.payment_status,
    'event', jsonb_build_object(
      'id', e.id, 'slug', e.slug, 'name', e.name, 'event_date', e.event_date,
      'checkin_time', e.checkin_time, 'start_time', e.start_time,
      'venue', e.venue, 'address', e.address, 'city', e.city, 'kind', e.kind, 'status', e.status
    ),
    -- Entrants have no position column. They are inserted in sign-up order by one statement, so they are read
    -- back in physical order, which is that order for a registration nobody has edited.
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('name', n.full_name, 'division', n.division) order by n.created_at, n.ctid)
        from public.entrants as n
       where n.registration_id = r.id
    ), '[]'::jsonb),
    'pass_email_sent', exists (
      select 1
        from public.email_log as l
        join public.email_log_recipients as x on x.log_id = l.id
       where l.registration_id = r.id and l.kind = 'pass' and x.status = 'sent'
    ),
    'privacy_message', (
      select public.message_for_notice(m.id)
        from public.messages as m
       where m.registration_id = r.id and m.kind = 'privacy'
       order by m.created_at
       limit 1
    )
  )
    from public.registrations as r
    join public.events as e on e.id = r.event_id
   where r.id = p_registration_id;
$$;

comment on function public.pass_email_details(uuid) is
  'What the pass email for one registration needs, whether one was already sent, and its privacy note if any. Null when there is no such registration.';

-- ---------------------------------------------------------------- registrations_without_pass_email
create function public.registrations_without_pass_email(p_event_slug text default null)
returns table (registration_id uuid, event_slug text)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, e.slug
    from public.registrations as r
    join public.events as e on e.id = r.event_id
   where (p_event_slug is null or e.slug = p_event_slug)
     and e.status in ('open', 'closed')
     and e.event_date >= (now() at time zone 'America/New_York')::date
     and not exists (
       select 1
         from public.email_log as l
         join public.email_log_recipients as x on x.log_id = l.id
        where l.registration_id = r.id and l.kind = 'pass' and x.status = 'sent'
     )
   order by r.created_at;
$$;

comment on function public.registrations_without_pass_email(text) is
  'Registrations on listed events that have not taken place yet and have no pass email recorded as sent. Used by scripts/send-pending-passes.mjs.';

-- ---------------------------------------------------------------- list_volunteer_counts
create function public.list_volunteer_counts()
returns table (slug text, role text, volunteers integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.slug, m.details ->> 'role', count(distinct lower(btrim(m.from_email)))::integer
    from public.messages as m
    join public.events as e on e.id = m.event_id
   where m.kind = 'volunteer'
     and e.status in ('open', 'closed')
     and coalesce(m.details ->> 'role', '') <> ''
     and m.from_email is not null
   group by e.slug, m.details ->> 'role'
   order by 1, 2;
$$;

comment on function public.list_volunteer_counts() is
  'Volunteers per listed event and role, counted as distinct sender addresses. Called by /api/events only.';

-- ---------------------------------------------------------------- rate_limit_hit
create function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_window  interval;
  v_count   integer;
  v_oldest  timestamptz;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception using errcode = 'P0001', message = 'invalid_rate_limit';
  end if;
  v_window := make_interval(secs => p_window_seconds);

  -- One caller per key at a time, so two requests at once cannot both take the last place.
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));

  -- Old rows go as it runs. No window is longer than an hour, so nothing older is ever counted.
  delete from public.rate_limit_hits where created_at < now() - interval '1 hour';

  select count(*), min(created_at) into v_count, v_oldest
    from public.rate_limit_hits
   where key = p_key and created_at > now() - v_window;

  if v_count >= p_limit then
    -- A refused request is not counted, so waiting out retry_after always frees a place.
    return jsonb_build_object(
      'allowed', false,
      'retry_after', greatest(1, ceil(extract(epoch from (v_oldest + v_window - now()))))::integer
    );
  end if;

  insert into public.rate_limit_hits (key) values (p_key);
  return jsonb_build_object('allowed', true, 'remaining', p_limit - v_count - 1);
end;
$$;

comment on function public.rate_limit_hit(text, integer, integer) is
  'Counts one request against a sliding window, or refuses it with retry_after in seconds. Called by lib/ratelimit.js only.';

-- ---------------------------------------------------------------- access
alter table public.rate_limit_hits enable row level security;
revoke all on table public.rate_limit_hits from anon, authenticated;
grant select, insert, update, delete on table public.rate_limit_hits to service_role;

-- New functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default. Take all of
-- that away and give execute to service_role alone.
revoke all on function public.record_email(text, text, text, uuid, uuid, uuid, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.message_for_notice(uuid) from public, anon, authenticated;
revoke all on function public.submit_message(uuid, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.pass_email_details(uuid) from public, anon, authenticated;
revoke all on function public.registrations_without_pass_email(text) from public, anon, authenticated;
revoke all on function public.list_volunteer_counts() from public, anon, authenticated;
revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;

grant execute on function public.record_email(text, text, text, uuid, uuid, uuid, text, text, text, text, text) to service_role;
grant execute on function public.message_for_notice(uuid) to service_role;
grant execute on function public.submit_message(uuid, text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.pass_email_details(uuid) to service_role;
grant execute on function public.registrations_without_pass_email(text) to service_role;
grant execute on function public.list_volunteer_counts() to service_role;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

commit;
