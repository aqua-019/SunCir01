-- 0006_email_entrants: owners email an event's entrants from the portal, the waiting pass emails go out from the
-- portal, and anyone on the team can email one sign-up its pass again. Plus the step 5 tidy-ups that touch the
-- database.
--
-- Additive only, in one transaction. It is applied to the shared database while production still runs the step 5
-- code, which writes email_log through record_email and reads registrations and entrants by named columns only, so
-- it drops and renames nothing. Two functions are replaced, each keeping its name, its arguments and its answer:
-- pass_email_details (people now in sign-up order, by seq) and admin_remove_registration (a removal now also takes
-- the sign-up's privacy note and blanks its address in the email history).
--
--   * email_log: audience, include_pass and request_id for a message to entrants; stopped_at and stopped_by; and
--     erased_at, set when a removal blanks what the row held about a sign-up. Two indexes for the history.
--   * email_log_recipients: claimed_at (taken by a batch that is sending it), attempts, attempted_at (the last try),
--     http_status (Resend's answer, so a refusal that can never work is not retried) and erased_at. A queued row is
--     waiting to be sent. A claim older than five minutes belongs to a call that died, and is taken again.
--   * email_recipient_registrations: which sign-ups each recipient of a message to entrants was emailed for. One
--     address can have several sign-ups on an event and gets one email. A removed sign-up drops out (cascade).
--   * Functions, all for service_role only:
--       email_is_reserved(email)                       the same test addresses as isTestAddress in lib/email.js
--       email_failure_is_final(code, http_status)      a failure that trying again can never fix
--       admin_email_audience(event_id, audience, ids)  one row per address: everyone, the unpaid, or the sign-ups picked
--       admin_email_queue(actor, request_id, slug, audience, ids, subject, body, include_pass, expected_count)
--                                                      owner: saves a message and its recipients as queued
--       admin_email_take(actor, id, limit)             owner: takes the next queued recipients of a message
--       admin_email_result(recipient_id, claim, status, provider_id, error_code, http_status, subject, body)
--                                                      records how one email went
--       admin_email_stop(actor, id)                    owner: everyone still queued is marked not sent (stopped)
--       admin_email_retry(actor, id)                   owner: failures that may yet work go back in the queue
--       admin_email_counts(id)                         sent, failed, not sent, queued and retryable for one email
--       admin_email_row(id)                            one email as the history lists it
--       admin_list_emails(kind, slug, before_at, before_id, limit)  history, newest first, plus unfinished messages
--       admin_email_detail(id)                         one email with its body and every recipient
--       admin_email_test(actor, request_id, slug, subject, body)    owner: a test to their own address
--       admin_pass_waiting(slug)                       waiting pass emails, real addresses and test addresses apart
--       admin_pass_take(actor, slug, after_at, after_id, limit)     owner: takes the next waiting pass emails
--       admin_pass_resend(actor, registration_id, request_id)       owner or staff: the pass again, to the address now
--       admin_event_pass_emails(slug)                  how each sign-up's latest pass email went
--       admin_emails_sent_today()                      emails sent since midnight UTC, when Resend's daily quota resets
--   * entrants_seq_seq: anon and authenticated lose what Supabase grants them on a new sequence.
--
-- Never twice: a recipient row is taken by one call at a time (row locks, then claimed_at), and its idempotency key
-- (entrants/<email id>/<recipient id>, pass/<registration id>, pass/<registration id>/<request id>,
-- test/<email id>) is the same on every try, so Resend delivers it once even if a call dies after sending and
-- another takes it up. A result never turns a sent recipient back into anything else.
--
-- Every change adds one audit_log row in the same transaction, with who did it and counts: email_queued,
-- email_batch, email_stopped, email_retried, passes_batch, pass_resent, email_test. Never an address, a subject or a
-- body.
--
-- Errors are raised with SQLSTATE P0001 and a short code as the message. /api/admin turns them into HTTP answers:
--   not_on_team             the actor is not an active member of the team (any more)
--   owner_only              the change is for owners only
--   event_not_found         no event with that slug
--   email_not_found         no message to entrants with that id
--   registration_not_found  no sign-up with that id (it may have been removed on another phone)
--   request_conflict        this request_id was already used for something else
--   selection_changed       some sign-ups picked are no longer on the event (DETAIL holds how many)
--   audience_changed        the number of emails is not the one the preview showed (DETAIL holds the new number)
--   no_recipients           nobody to email
--   too_soon                a pass went to this sign-up less than a minute ago (DETAIL holds the seconds to wait)
--   invalid_admin_call      the arguments break a rule the API should have enforced (DETAIL says which)

begin;

-- ---------------------------------------------------------------- email_log
alter table public.email_log add column audience text;
alter table public.email_log add column include_pass boolean not null default false;
alter table public.email_log add column request_id uuid;
alter table public.email_log add column stopped_at timestamptz;
alter table public.email_log add column stopped_by uuid references public.staff (id) on delete set null;
alter table public.email_log add column erased_at timestamptz;
alter table public.email_log add constraint email_log_audience_check
  check (audience is null or audience in ('all', 'unpaid', 'selected'));
alter table public.email_log add constraint email_log_request_id_key unique (request_id);
create index email_log_stopped_by_idx on public.email_log (stopped_by);
create index email_log_created_at_id_idx on public.email_log (created_at desc, id desc);
create index email_log_kind_created_at_id_idx on public.email_log (kind, created_at desc, id desc);

comment on column public.email_log.kind is
  'What the email is: pass (to the person who signed up), team_notice (a site message sent on to the team inbox), event_message (an owner''s message to an event''s entrants), test (an owner''s test of a message, to their own address).';
comment on column public.email_log.sent_by is 'Who sent it from the portal. Null when the site sent it on its own.';
comment on column public.email_log.subject is
  'For an event_message, the subject the owner wrote. Otherwise the subject as sent. Empty while a queued pass email has not been tried, and after a removal blanks it.';
comment on column public.email_log.body is
  'For an event_message, the message the owner wrote, without the pass details and footer each recipient gets. Otherwise the plain-text body as sent.';
comment on column public.email_log.audience is 'For an event_message: all, unpaid or selected.';
comment on column public.email_log.include_pass is 'For an event_message: whether each email adds the pass codes and what is owed.';
comment on column public.email_log.request_id is
  'Made by the browser once per press, for an event_message, a test and a pass sent again. A replay answers the first one.';
comment on column public.email_log.stopped_at is 'When an owner last stopped this message. Recipients still queued then were marked not sent.';
comment on column public.email_log.erased_at is
  'When a removed sign-up''s details were blanked from this row (the body of its pass email, or a team notice about its privacy note).';

-- ---------------------------------------------------------------- email_log_recipients
alter table public.email_log_recipients add column claimed_at timestamptz;
alter table public.email_log_recipients add column attempts integer not null default 0;
alter table public.email_log_recipients add column attempted_at timestamptz;
alter table public.email_log_recipients add column http_status smallint;
alter table public.email_log_recipients add column erased_at timestamptz;
alter table public.email_log_recipients add constraint email_log_recipients_attempts_check check (attempts >= 0);
create index email_log_recipients_queued_idx on public.email_log_recipients (log_id, created_at, id) where status = 'queued';
create index email_log_recipients_sent_at_idx on public.email_log_recipients ((coalesce(attempted_at, created_at))) where status = 'sent';

comment on column public.email_log_recipients.status is
  'queued (waiting to be sent, or being sent), sent (Resend accepted it), skipped (not sent on purpose: email off, a test address, stopped, the sign-up removed), failed.';
comment on column public.email_log_recipients.error_code is
  'Why it was skipped or failed, or why a queued one is still waiting: not_configured, no_team_inbox, test_address, stopped, signup_removed, address_changed, no_longer_unpaid, timeout, network_error, or the error name Resend gave (daily_quota_exceeded, validation_error, ...). already_sent on a sent row: Resend had it already.';
comment on column public.email_log_recipients.claimed_at is
  'Set while a batch is sending it. A claim older than five minutes belongs to a call that died; the next batch takes it again with the same idempotency key.';
comment on column public.email_log_recipients.attempts is 'How many times a batch has taken it.';
comment on column public.email_log_recipients.attempted_at is 'When it was last tried (or stopped). Null for rows written before step 6: their created_at is that time.';
comment on column public.email_log_recipients.http_status is 'The HTTP status of Resend''s last answer, when there was one. 422 means Resend refused this email itself.';
comment on column public.email_log_recipients.erased_at is 'When the address was blanked because the sign-up it was for was removed. Status and time stay.';

-- ---------------------------------------------------------------- email_recipient_registrations
create table public.email_recipient_registrations (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  recipient_id     uuid not null references public.email_log_recipients (id) on delete cascade,
  registration_id  uuid not null references public.registrations (id) on delete cascade,
  unique (recipient_id, registration_id)
);
comment on table public.email_recipient_registrations is
  'The sign-ups each recipient of a message to entrants was emailed for: an address with two sign-ups on the event gets one email about both. A removed sign-up''s rows go with it.';
-- recipient_id is indexed by the unique constraint.
create index email_recipient_registrations_registration_id_idx on public.email_recipient_registrations (registration_id);

-- ---------------------------------------------------------------- audit_log
comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status; from step 5 payment, checkin, checkin_undo, registration_corrected, registration_removed, export; from step 6 email_queued, email_batch, email_stopped, email_retried, email_test, passes_batch, pass_resent. Later steps add more.';

-- ---------------------------------------------------------------- email_is_reserved
create function public.email_is_reserved(p_email text)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when position('@' in coalesce(p_email, '')) = 0 then false
    else (
      select d in ('example.com', 'example.org', 'example.net', 'localhost')
          or d like '%.example.com' or d like '%.example.org' or d like '%.example.net' or d like '%.localhost'
          or split_part(d, '.', -1) in ('test', 'example', 'invalid', 'localhost')
        from (select regexp_replace(lower(btrim(substring(p_email from '@([^@]*)$'))), '\.$', '') as d) as x
    )
  end;
$$;

comment on function public.email_is_reserved(text) is
  'True for an address on a reserved test domain (RFC 2606 and 6761), the same rule as isTestAddress in lib/email.js. Such an address is never emailed.';

-- ---------------------------------------------------------------- email_failure_is_final
create function public.email_failure_is_final(p_error_code text, p_http_status integer)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  -- 422: Resend refused this email itself (the address, or a field). invalid_recipient: not an address at all.
  -- Everything else (timeouts, 5xx, a key or domain not set up yet, 403) can work once the cause is fixed.
  select coalesce(p_http_status, 0) = 422 or coalesce(p_error_code, '') = 'invalid_recipient';
$$;

comment on function public.email_failure_is_final(text, integer) is
  'True for a failure that trying again can never fix: Resend answered 422, or the address is not an address. Retry leaves these alone.';

-- ---------------------------------------------------------------- admin_email_audience
create function public.admin_email_audience(p_event_id uuid, p_audience text, p_registration_ids uuid[])
returns table (email text, registration_ids uuid[], reserved boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  -- One row per address, compared without regard to case. The address is written as on its earliest sign-up.
  select (array_agg(btrim(r.contact_email) order by r.created_at, r.id))[1],
         array_agg(r.id order by r.created_at, r.id),
         public.email_is_reserved(lower(btrim(r.contact_email)))
    from public.registrations as r
   where r.event_id = p_event_id
     and (p_audience = 'all'
          or (p_audience = 'unpaid' and r.payment_status = 'unpaid')
          or (p_audience = 'selected' and r.id = any (p_registration_ids)))
   group by lower(btrim(r.contact_email))
   order by min(r.created_at), lower(btrim(r.contact_email));
$$;

comment on function public.admin_email_audience(uuid, text, uuid[]) is
  'Who a message to entrants goes to: one row per address with its sign-ups, oldest first, and whether it is a reserved test address. The same rule as recipientsOf in lib/admin/mail.js.';

-- ---------------------------------------------------------------- admin_email_counts
create function public.admin_email_counts(p_log_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'total',     count(*)::integer,
    'sent',      count(*) filter (where x.status = 'sent')::integer,
    'failed',    count(*) filter (where x.status = 'failed')::integer,
    'not_sent',  count(*) filter (where x.status = 'skipped')::integer,
    'queued',    count(*) filter (where x.status = 'queued')::integer,
    'retryable', count(*) filter (where x.status = 'failed' and not public.email_failure_is_final(x.error_code, x.http_status))::integer,
    'quota',     (array_agg(x.error_code order by x.attempted_at desc nulls last)
                    filter (where x.status = 'queued' and x.error_code in ('daily_quota_exceeded', 'monthly_quota_exceeded')))[1]
  )
    from public.email_log_recipients as x
   where x.log_id = p_log_id;
$$;

comment on function public.admin_email_counts(uuid) is
  'How one email is going: recipients sent, failed, not sent (skipped), still queued, failures that may yet work, and a quota that is holding queued ones back.';

-- ---------------------------------------------------------------- admin_email_row
create function public.admin_email_row(p_log_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id',              l.id,
    'created_at',      l.created_at,
    'kind',            l.kind,
    'event',           case when e.id is null then null
                            else jsonb_build_object('slug', e.slug, 'name', e.name, 'event_date', e.event_date) end,
    'subject',         l.subject,
    'sent_by',         s.display_name,
    'audience',        l.audience,
    'include_pass',    l.include_pass,
    'pass_code',       r.pass_code,
    'stopped_at',      l.stopped_at,
    'stopped_by',      t.display_name,
    'erased',          l.erased_at is not null,
    'counts',          public.admin_email_counts(l.id)
  )
    from public.email_log as l
    left join public.events as e on e.id = l.event_id
    left join public.staff as s on s.id = l.sent_by
    left join public.staff as t on t.id = l.stopped_by
    left join public.registrations as r on r.id = l.registration_id
   where l.id = p_log_id;
$$;

comment on function public.admin_email_row(uuid) is 'One email as the history lists it: when, kind, event, subject, who sent it, and its counts.';

-- ---------------------------------------------------------------- admin_list_emails
create function public.admin_list_emails(
  p_kind               text,         -- null for every kind
  p_event_slug         text,         -- null for every event
  p_before_created_at  timestamptz,  -- null for the first page
  p_before_id          uuid,
  p_limit              integer
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with page as (
    select l.id, l.created_at
      from public.email_log as l
      left join public.events as e on e.id = l.event_id
     where (p_kind is null or l.kind = p_kind)
       and (p_event_slug is null or e.slug = p_event_slug)
       and (p_before_created_at is null
            or (l.created_at, l.id) < (p_before_created_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
     order by l.created_at desc, l.id desc
     limit least(greatest(coalesce(p_limit, 50), 1), 101)
  )
  select jsonb_build_object(
    'emails', coalesce((select jsonb_agg(public.admin_email_row(p.id) order by p.created_at desc, p.id desc) from page as p), '[]'::jsonb),
    -- Messages to entrants with recipients still queued, whatever the page and filters: they wait at the top.
    'unfinished', case when p_before_created_at is not null then '[]'::jsonb else coalesce((
      select jsonb_agg(public.admin_email_row(l.id) order by l.created_at desc, l.id desc)
        from public.email_log as l
       where l.kind = 'event_message'
         and exists (select 1 from public.email_log_recipients as x where x.log_id = l.id and x.status = 'queued')
    ), '[]'::jsonb) end
  );
$$;

comment on function public.admin_list_emails(text, text, timestamptz, uuid, integer) is
  'The email history newest first, at most 101 at a time, starting after (before_created_at, before_id); on the first page also every message to entrants that is not finished. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_email_detail
create function public.admin_email_detail(p_log_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.admin_email_row(l.id) || jsonb_build_object(
    'body', l.body,
    'recipients', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',          x.id,
               'email',       x.email,
               'status',      x.status,
               'reason',      x.error_code,
               'http_status', x.http_status,
               'at',          coalesce(x.attempted_at, x.created_at),
               'attempts',    x.attempts,
               'erased',      x.erased_at is not null,
               'final',       x.status = 'failed' and public.email_failure_is_final(x.error_code, x.http_status),
               'pass_codes',  coalesce((
                 select jsonb_agg(r.pass_code order by r.created_at, r.id)
                   from public.email_recipient_registrations as j
                   join public.registrations as r on r.id = j.registration_id
                  where j.recipient_id = x.id
               ), '[]'::jsonb)
             ) order by x.created_at, x.id)
        from public.email_log_recipients as x
       where x.log_id = l.id
    ), '[]'::jsonb)
  )
    from public.email_log as l
   where l.id = p_log_id;
$$;

comment on function public.admin_email_detail(uuid) is
  'One email with its body and every recipient: address, status, reason and time. Null when there is no such email. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_email_queue
create function public.admin_email_queue(
  p_actor             uuid,
  p_request_id        uuid,
  p_event_slug        text,
  p_audience          text,     -- all, unpaid or selected
  p_registration_ids  uuid[],   -- selected only: 1 to 500 sign-ups on the event
  p_subject           text,
  p_body              text,
  p_include_pass      boolean,
  p_expected_count    integer   -- the number of emails the preview showed
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_subject   text := btrim(p_subject);
  v_log       public.email_log%rowtype;
  v_event     public.events%rowtype;
  v_missing   integer;
  v_count     integer;
  v_reserved  integer;
  v_row       record;
  v_rid       uuid;
begin
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'request_id is missing';
  end if;
  if p_audience is null or p_audience not in ('all', 'unpaid', 'selected') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'audience must be all, unpaid or selected';
  end if;
  if p_audience = 'selected' and (p_registration_ids is null or cardinality(p_registration_ids) < 1
     or cardinality(p_registration_ids) > 500 or array_position(p_registration_ids, null) is not null
     or cardinality(p_registration_ids) <> (select count(distinct x) from unnest(p_registration_ids) as x)) then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'selected needs 1 to 500 different sign-ups';
  end if;
  if p_audience <> 'selected' and cardinality(p_registration_ids) > 0 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'only selected takes registration_ids';
  end if;
  if coalesce(v_subject, '') = '' or char_length(v_subject) > 120 or v_subject ~ '[[:cntrl:]]' then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'the subject must be one line of 1 to 120 characters';
  end if;
  if coalesce(btrim(p_body), '') = '' or char_length(p_body) > 5000 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'the message must be 1 to 5000 characters';
  end if;
  if p_include_pass is null or p_expected_count is null or p_expected_count < 0 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'include_pass and expected_count are required';
  end if;

  perform public.admin_actor(p_actor, true);

  -- A replay (a double tap, or a retry after a lost answer) gets the message it saved the first time.
  select * into v_log from public.email_log where request_id = p_request_id;
  if found then
    if v_log.kind <> 'event_message' then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    return jsonb_build_object('id', v_log.id, 'replayed', true, 'counts', public.admin_email_counts(v_log.id));
  end if;

  select * into v_event from public.events where slug = p_event_slug;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;

  if p_audience = 'selected' then
    select count(*) into v_missing
      from unnest(p_registration_ids) as t(id)
     where not exists (select 1 from public.registrations as r where r.id = t.id and r.event_id = v_event.id);
    if v_missing > 0 then
      raise exception using errcode = 'P0001', message = 'selection_changed', detail = v_missing::text;
    end if;
  end if;

  select count(*) filter (where not a.reserved), count(*) filter (where a.reserved)
    into v_count, v_reserved
    from public.admin_email_audience(v_event.id, p_audience, p_registration_ids) as a;

  if v_count <> p_expected_count then
    raise exception using errcode = 'P0001', message = 'audience_changed', detail = v_count::text;
  end if;
  if v_count = 0 then
    raise exception using errcode = 'P0001', message = 'no_recipients';
  end if;

  begin
    insert into public.email_log (sent_by, kind, event_id, subject, body, recipient_count, audience, include_pass, request_id)
    values (p_actor, 'event_message', v_event.id, v_subject, p_body, v_count, p_audience, p_include_pass, p_request_id)
    returning * into v_log;
  exception when unique_violation then
    -- The same request saved at the same moment: that one wins and this is a replay.
    select * into v_log from public.email_log where request_id = p_request_id;
    if not found then
      raise;
    end if;
    if v_log.kind <> 'event_message' then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    return jsonb_build_object('id', v_log.id, 'replayed', true, 'counts', public.admin_email_counts(v_log.id));
  end;

  for v_row in
    select a.email, a.registration_ids
      from public.admin_email_audience(v_event.id, p_audience, p_registration_ids) as a
     where not a.reserved
  loop
    v_rid := gen_random_uuid();
    insert into public.email_log_recipients (id, log_id, email, registration_id, status, idempotency_key)
    values (v_rid, v_log.id, v_row.email, v_row.registration_ids[1], 'queued', 'entrants/' || v_log.id || '/' || v_rid);
    insert into public.email_recipient_registrations (recipient_id, registration_id)
    select v_rid, x from unnest(v_row.registration_ids) as x;
  end loop;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'email_queued', 'email', v_log.id,
          jsonb_build_object('event_id', v_event.id, 'event', v_event.slug, 'audience', p_audience,
                             'include_pass', p_include_pass, 'recipients', v_count, 'test_addresses', v_reserved,
                             'selected', case when p_audience = 'selected' then cardinality(p_registration_ids) end));

  return jsonb_build_object('id', v_log.id, 'replayed', false, 'counts', public.admin_email_counts(v_log.id));
end;
$$;

comment on function public.admin_email_queue(uuid, uuid, text, text, uuid[], text, text, boolean, integer) is
  'Owner only: saves a message to an event''s entrants and one queued recipient per address, in one transaction, if the number of emails is still the one the preview showed. Idempotent on request_id. Sends nothing. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_email_take
create function public.admin_email_take(p_actor uuid, p_log_id uuid, p_limit integer)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_claim    timestamptz := clock_timestamp();
  v_log      public.email_log%rowtype;
  v_event    public.events%rowtype;
  v_row      record;
  v_linked   integer;
  v_same     integer;
  v_regs     uuid[];
  v_skip     text;
  v_items    jsonb := '[]'::jsonb;
  v_taken    integer := 0;
  v_skipped  integer := 0;
begin
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'limit must be 1 to 50';
  end if;

  perform public.admin_actor(p_actor, true);

  -- One batch of a message at a time. A second call waits here, then finds the rows this one claimed.
  select * into v_log from public.email_log where id = p_log_id and kind = 'event_message' for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'email_not_found';
  end if;
  select * into v_event from public.events where id = v_log.event_id;

  for v_row in
    select x.id, x.email, x.idempotency_key
      from public.email_log_recipients as x
     where x.log_id = v_log.id
       and x.status = 'queued'
       and (x.claimed_at is null or x.claimed_at < now() - interval '5 minutes')
     order by x.created_at, x.id
     limit p_limit
     for update skip locked
  loop
    -- The sign-ups this address was emailed for that are still on the event, under the same address.
    select count(*),
           count(*) filter (where lower(btrim(r.contact_email)) = lower(btrim(v_row.email))),
           array_agg(r.id order by r.created_at, r.id)
             filter (where lower(btrim(r.contact_email)) = lower(btrim(v_row.email))
                       and (v_log.audience is distinct from 'unpaid' or r.payment_status = 'unpaid'))
      into v_linked, v_same, v_regs
      from public.email_recipient_registrations as j
      join public.registrations as r on r.id = j.registration_id
     where j.recipient_id = v_row.id
       and r.event_id = v_log.event_id;

    v_skip := case when v_linked = 0 then 'signup_removed'
                   when v_same = 0 then 'address_changed'
                   when v_regs is null then 'no_longer_unpaid' end;

    if v_skip is not null then
      update public.email_log_recipients
         set status = 'skipped', error_code = v_skip, attempted_at = now(), claimed_at = null
       where id = v_row.id;
      v_skipped := v_skipped + 1;
    else
      update public.email_log_recipients
         set claimed_at = v_claim, attempts = attempts + 1
       where id = v_row.id;
      v_taken := v_taken + 1;
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'recipient_id',    v_row.id,
        'email',           v_row.email,
        'idempotency_key', v_row.idempotency_key,
        'signups', (
          select jsonb_agg(jsonb_build_object(
                   'id',             r.id,
                   'pass_code',      r.pass_code,
                   'total_cents',    r.total_cents,
                   'payment_status', r.payment_status,
                   'people', coalesce((
                     select jsonb_agg(jsonb_build_object('name', n.full_name, 'division', n.division) order by n.seq, n.id)
                       from public.entrants as n
                      where n.registration_id = r.id
                   ), '[]'::jsonb)
                 ) order by r.created_at, r.id)
            from public.registrations as r
           where r.id = any (v_regs)
        )
      ));
    end if;
  end loop;

  if v_taken + v_skipped > 0 then
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'email_batch', 'email', v_log.id,
            jsonb_build_object('event_id', v_log.event_id, 'taken', v_taken, 'not_sent', v_skipped));
  end if;

  return jsonb_build_object(
    'claim', v_claim,
    'email', jsonb_build_object(
      'id', v_log.id, 'subject', v_log.subject, 'body', v_log.body, 'include_pass', v_log.include_pass,
      'audience', v_log.audience,
      'event', jsonb_build_object('id', v_event.id, 'slug', v_event.slug, 'name', v_event.name, 'event_date', v_event.event_date)
    ),
    'items', v_items,
    'not_sent', v_skipped
  );
end;
$$;

comment on function public.admin_email_take(uuid, uuid, integer) is
  'Owner only: claims the next queued recipients of a message to entrants (and ones whose claim is over five minutes old), with the sign-ups each is for. A recipient whose sign-ups were removed, changed address or (for unpaid) were paid meanwhile is marked not sent. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_email_result
create function public.admin_email_result(
  p_recipient_id  uuid,
  p_claim         timestamptz,  -- what the take answered
  p_status        text,         -- sent, failed, skipped, or queued to leave it waiting (a quota, a rate limit)
  p_provider_id   text,
  p_error_code    text,
  p_http_status   integer,
  p_subject       text,         -- for a pass or a test: what was sent, kept on the email_log row. Else null
  p_body          text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_x        public.email_log_recipients%rowtype;
  v_stopped  boolean;
begin
  if p_status is null or p_status not in ('sent', 'failed', 'skipped', 'queued') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'status must be sent, failed, skipped or queued';
  end if;
  if p_error_code !~ '^[a-z][a-z0-9_]{0,63}$' or p_http_status < 100 or p_http_status > 599 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'error_code or http_status is not one Resend gives';
  end if;

  select * into v_x from public.email_log_recipients where id = p_recipient_id for update;
  if not found then
    return jsonb_build_object('recorded', false, 'stopped', true);
  end if;

  if p_status = 'sent' then
    -- It went. That is the truth whatever happened meanwhile (a stop, a claim taken over).
    if v_x.status <> 'sent' then
      update public.email_log_recipients
         set status = 'sent', provider_id = left(p_provider_id, 200), error_code = p_error_code,
             http_status = p_http_status, attempted_at = now(), claimed_at = null
       where id = v_x.id;
    end if;
  elsif p_status = 'queued' then
    -- Still waiting: let the next batch have it, unless another call has taken it over. With no reason (a batch out
    -- of time before it got to this one) nothing was tried, so the last reason and time stay.
    if v_x.status = 'queued' and v_x.claimed_at = p_claim then
      update public.email_log_recipients
         set claimed_at = null,
             error_code = coalesce(p_error_code, error_code),
             http_status = case when p_error_code is null then http_status else p_http_status end,
             attempted_at = case when p_error_code is null then attempted_at else now() end
       where id = v_x.id;
    end if;
  elsif v_x.status = 'queued' then
    update public.email_log_recipients
       set status = p_status, error_code = p_error_code, http_status = p_http_status,
           attempted_at = now(), claimed_at = null
     where id = v_x.id;
  end if;

  if p_subject is not null then
    update public.email_log
       set subject = p_subject, body = coalesce(p_body, '')
     where id = v_x.log_id and subject = '' and erased_at is null;
  end if;

  select l.stopped_at is not null and l.stopped_at >= p_claim into v_stopped
    from public.email_log as l where l.id = v_x.log_id;

  return jsonb_build_object('recorded', true, 'stopped', coalesce(v_stopped, false));
end;
$$;

comment on function public.admin_email_result(uuid, timestamptz, text, text, text, integer, text, text) is
  'Records how one email went. Sent always wins; failed and skipped only change a queued row; queued releases the claim. Answers stopped when the message was stopped after this batch took it. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_email_stop
create function public.admin_email_stop(p_actor uuid, p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_log  public.email_log%rowtype;
  v_n    integer;
begin
  perform public.admin_actor(p_actor, true);

  select * into v_log from public.email_log where id = p_log_id and kind = 'event_message' for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'email_not_found';
  end if;

  -- Every recipient still queued, claimed by a batch or not. A batch already sending one finishes that one email
  -- and then stops (admin_email_result answers stopped).
  with s as (
    update public.email_log_recipients
       set status = 'skipped', error_code = 'stopped', attempted_at = now(), claimed_at = null
     where log_id = v_log.id and status = 'queued'
    returning 1
  )
  select count(*) into v_n from s;

  if v_n > 0 then
    update public.email_log set stopped_at = clock_timestamp(), stopped_by = p_actor where id = v_log.id;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'email_stopped', 'email', v_log.id, jsonb_build_object('event_id', v_log.event_id, 'not_sent', v_n));
  end if;

  return jsonb_build_object('changed', v_n > 0, 'stopped', v_n, 'email', public.admin_email_row(v_log.id));
end;
$$;

comment on function public.admin_email_stop(uuid, uuid) is
  'Owner only: marks every recipient of a message to entrants that is still queued as not sent, reason stopped. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_email_retry
create function public.admin_email_retry(p_actor uuid, p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_log  public.email_log%rowtype;
  v_n    integer;
begin
  perform public.admin_actor(p_actor, true);

  select * into v_log from public.email_log where id = p_log_id and kind = 'event_message' for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'email_not_found';
  end if;

  -- The reason stays until the next try, so the history can say what went wrong last time.
  with q as (
    update public.email_log_recipients
       set status = 'queued', claimed_at = null
     where log_id = v_log.id and status = 'failed' and not public.email_failure_is_final(error_code, http_status)
    returning 1
  )
  select count(*) into v_n from q;

  if v_n > 0 then
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'email_retried', 'email', v_log.id, jsonb_build_object('event_id', v_log.event_id, 'requeued', v_n));
  end if;

  return jsonb_build_object('changed', v_n > 0, 'requeued', v_n, 'email', public.admin_email_row(v_log.id));
end;
$$;

comment on function public.admin_email_retry(uuid, uuid) is
  'Owner only: puts the failed recipients of a message to entrants back in the queue, except failures that can never work (email_failure_is_final). Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_email_test
create function public.admin_email_test(p_actor uuid, p_request_id uuid, p_event_slug text, p_subject text, p_body text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_subject  text := btrim(p_subject);
  v_to       text;
  v_event    public.events%rowtype;
  v_log      public.email_log%rowtype;
  v_x        public.email_log_recipients%rowtype;
  v_lid      uuid := gen_random_uuid();
  v_rid      uuid := gen_random_uuid();
  v_claim    timestamptz := clock_timestamp();
begin
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'request_id is missing';
  end if;
  if coalesce(v_subject, '') = '' or char_length(v_subject) > 120 or v_subject ~ '[[:cntrl:]]' then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'the subject must be one line of 1 to 120 characters';
  end if;
  if coalesce(btrim(p_body), '') = '' or char_length(p_body) > 5000 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'the message must be 1 to 5000 characters';
  end if;

  perform public.admin_actor(p_actor, true);
  select email into v_to from public.staff where id = p_actor;

  select * into v_log from public.email_log where request_id = p_request_id;
  if found then
    if v_log.kind <> 'test' or v_log.sent_by is distinct from p_actor then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    select * into v_x from public.email_log_recipients where log_id = v_log.id order by created_at limit 1;
    return jsonb_build_object('replayed', true, 'to', v_to, 'status', v_x.status, 'reason', v_x.error_code);
  end if;

  select * into v_event from public.events where slug = p_event_slug;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;

  begin
    insert into public.email_log (id, sent_by, kind, event_id, subject, body, recipient_count, request_id)
    values (v_lid, p_actor, 'test', v_event.id, 'Test: ' || v_subject, p_body, 1, p_request_id);
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'request_conflict';
  end;
  insert into public.email_log_recipients (id, log_id, email, status, idempotency_key, claimed_at, attempts)
  values (v_rid, v_lid, v_to, 'queued', 'test/' || v_lid, v_claim, 1);

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'email_test', 'email', v_lid, jsonb_build_object('event_id', v_event.id));

  return jsonb_build_object(
    'replayed', false,
    'to',       v_to,
    'claim',    v_claim,
    'item',     jsonb_build_object('recipient_id', v_rid, 'email', v_to, 'idempotency_key', 'test/' || v_lid)
  );
end;
$$;

comment on function public.admin_email_test(uuid, uuid, text, text, text) is
  'Owner only: records a test of a message, to the owner''s own address from their staff row, and claims it for sending. Idempotent on request_id. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_pass_waiting
create function public.admin_pass_waiting(p_event_slug text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'waiting',        count(*) filter (where not public.email_is_reserved(r.contact_email))::integer,
    'test_addresses', count(*) filter (where public.email_is_reserved(r.contact_email))::integer
  )
    from public.registrations_without_pass_email(p_event_slug) as w
    join public.registrations as r on r.id = w.registration_id;
$$;

comment on function public.admin_pass_waiting(text) is
  'Sign-ups on listed, upcoming events with no pass email sent, as the script sees them: waiting (real addresses, which the portal sends) and test_addresses (never sent).';

-- ---------------------------------------------------------------- admin_pass_take
create function public.admin_pass_take(
  p_actor       uuid,
  p_event_slug  text,         -- null for every listed, upcoming event
  p_after_at    timestamptz,  -- the last sign-up this run took (its created_at and id), or null to start
  p_after_id    uuid,
  p_limit       integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_claim  timestamptz := clock_timestamp();
  v_row    record;
  v_lid    uuid;
  v_rid    uuid;
  v_key    text;
  v_items    jsonb := '[]'::jsonb;
  v_last_at  timestamptz;
  v_last_id  uuid;
  v_left     integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'limit must be 1 to 50';
  end if;

  perform public.admin_actor(p_actor, true);

  -- One take at a time, so two tabs never claim the same sign-up.
  perform pg_advisory_xact_lock(hashtextextended('admin_pass_take', 0));

  for v_row in
    select r.id, r.created_at, r.event_id, btrim(r.contact_email) as email
      from public.registrations_without_pass_email(p_event_slug) as w
      join public.registrations as r on r.id = w.registration_id
     where not public.email_is_reserved(r.contact_email)
       and (p_after_at is null
            or (r.created_at, r.id) > (p_after_at, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
       -- not one another call is sending right now
       and not exists (
         select 1
           from public.email_log as l
           join public.email_log_recipients as x on x.log_id = l.id
          where l.registration_id = r.id and l.kind = 'pass' and x.status = 'queued'
            and x.claimed_at > now() - interval '5 minutes'
       )
     order by r.created_at, r.id
     limit p_limit
  loop
    -- A queued pass row left by a quota stop or a call that died is taken up again, with the same key.
    select x.id, x.log_id, x.idempotency_key into v_rid, v_lid, v_key
      from public.email_log as l
      join public.email_log_recipients as x on x.log_id = l.id
     where l.registration_id = v_row.id and l.kind = 'pass' and l.request_id is null and x.status = 'queued'
     order by x.created_at, x.id
     limit 1
     for update of x;
    if found then
      update public.email_log_recipients
         set claimed_at = v_claim, attempts = attempts + 1, email = v_row.email
       where id = v_rid;
    else
      v_lid := gen_random_uuid();
      v_rid := gen_random_uuid();
      v_key := 'pass/' || v_row.id;
      insert into public.email_log (id, sent_by, kind, event_id, registration_id, subject, body, recipient_count)
      values (v_lid, p_actor, 'pass', v_row.event_id, v_row.id, '', '', 1);
      insert into public.email_log_recipients (id, log_id, email, registration_id, status, idempotency_key, claimed_at, attempts)
      values (v_rid, v_lid, v_row.email, v_row.id, 'queued', v_key, v_claim, 1);
    end if;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'recipient_id',    v_rid,
      'email',           v_row.email,
      'idempotency_key', v_key,
      'cursor',          jsonb_build_object('created_at', v_row.created_at, 'id', v_row.id),
      'details',         public.pass_email_details(v_row.id)
    ));
    v_last_at := v_row.created_at;
    v_last_id := v_row.id;
  end loop;

  -- What this run has still to do: the waiting sign-ups after the last one taken.
  if v_last_id is null then
    v_left := 0;
  else
    select count(*) into v_left
      from public.registrations_without_pass_email(p_event_slug) as w
      join public.registrations as r on r.id = w.registration_id
     where not public.email_is_reserved(r.contact_email)
       and (r.created_at, r.id) > (v_last_at, v_last_id);

    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'passes_batch', 'event', (select id from public.events where slug = p_event_slug),
            jsonb_build_object('event', p_event_slug, 'taken', jsonb_array_length(v_items)));
  end if;

  return jsonb_build_object(
    'claim', v_claim,
    'items', v_items,
    'after', case when v_last_id is null then null
                  else jsonb_build_object('created_at', v_last_at, 'id', v_last_id) end,
    'left',  v_left
  );
end;
$$;

comment on function public.admin_pass_take(uuid, text, timestamptz, uuid, integer) is
  'Owner only: claims the next waiting pass emails (registrations_without_pass_email, test addresses left out), oldest sign-up first, after the last one this run took. Adds a passes_batch audit row. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_pass_resend
create function public.admin_pass_resend(p_actor uuid, p_registration_id uuid, p_request_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reg    public.registrations%rowtype;
  v_log    public.email_log%rowtype;
  v_x      public.email_log_recipients%rowtype;
  v_wait   integer;
  v_lid    uuid := gen_random_uuid();
  v_rid    uuid := gen_random_uuid();
  v_key    text;
  v_claim  timestamptz := clock_timestamp();
  v_last   text;
begin
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'request_id is missing';
  end if;

  perform public.admin_actor(p_actor, false);

  -- Two presses on two phones take turns here.
  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'registration_not_found';
  end if;

  select * into v_log from public.email_log where request_id = p_request_id;
  if found then
    if v_log.kind <> 'pass' or v_log.registration_id is distinct from v_reg.id then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    select * into v_x from public.email_log_recipients where log_id = v_log.id order by created_at limit 1 for update;
    -- A press whose call died before it sent is taken up again, with the same key.
    if v_x.status = 'queued' and (v_x.claimed_at is null or v_x.claimed_at < now() - interval '5 minutes') then
      update public.email_log_recipients set claimed_at = v_claim, attempts = attempts + 1 where id = v_x.id;
      return jsonb_build_object(
        'replayed', true, 'claim', v_claim,
        'item', jsonb_build_object('recipient_id', v_x.id, 'email', v_x.email, 'idempotency_key', v_x.idempotency_key,
                                   'details', public.pass_email_details(v_reg.id))
      );
    end if;
    return jsonb_build_object('replayed', true, 'item', null, 'status', v_x.status, 'reason', v_x.error_code,
                              'at', coalesce(v_x.attempted_at, v_x.created_at));
  end if;

  -- Not again within a minute of one that went, or one that is on its way.
  select max(ceil(extract(epoch from (t.at + interval '1 minute' - now()))))::integer into v_wait
    from (
      select case when x.status = 'sent' then coalesce(x.attempted_at, x.created_at) else x.claimed_at end as at
        from public.email_log as l
        join public.email_log_recipients as x on x.log_id = l.id
       where l.registration_id = v_reg.id and l.kind = 'pass'
         and ((x.status = 'sent' and coalesce(x.attempted_at, x.created_at) > now() - interval '1 minute')
              or (x.status = 'queued' and x.claimed_at > now() - interval '1 minute'))
    ) as t;
  if v_wait > 0 then
    raise exception using errcode = 'P0001', message = 'too_soon', detail = v_wait::text;
  end if;

  select lower(btrim(x.email)) into v_last
    from public.email_log as l
    join public.email_log_recipients as x on x.log_id = l.id
   where l.registration_id = v_reg.id and l.kind = 'pass' and x.status = 'sent'
   order by coalesce(x.attempted_at, x.created_at) desc, x.id desc
   limit 1;

  v_key := 'pass/' || v_reg.id || '/' || p_request_id;
  begin
    insert into public.email_log (id, sent_by, kind, event_id, registration_id, subject, body, recipient_count, request_id)
    values (v_lid, p_actor, 'pass', v_reg.event_id, v_reg.id, '', '', 1, p_request_id);
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'request_conflict';
  end;
  insert into public.email_log_recipients (id, log_id, email, registration_id, status, idempotency_key, claimed_at, attempts)
  values (v_rid, v_lid, btrim(v_reg.contact_email), v_reg.id, 'queued', v_key, v_claim, 1);

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'pass_resent', 'registration', v_reg.id,
          jsonb_build_object('event_id', v_reg.event_id, 'email_id', v_lid, 'pass_code', v_reg.pass_code,
                             'new_address', v_last is not null and v_last <> lower(btrim(v_reg.contact_email))));

  return jsonb_build_object(
    'replayed', false,
    'claim',    v_claim,
    'item',     jsonb_build_object('recipient_id', v_rid, 'email', btrim(v_reg.contact_email), 'idempotency_key', v_key,
                                   'details', public.pass_email_details(v_reg.id))
  );
end;
$$;

comment on function public.admin_pass_resend(uuid, uuid, uuid) is
  'Owner or staff: records one more pass email for a sign-up, to its contact address as it is now, and claims it for sending. Idempotent on request_id; refused with too_soon within a minute of the last one sent. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_event_pass_emails
create function public.admin_event_pass_emails(p_event_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'registration_id', r.id,
           'status',          latest.status,
           'reason',          latest.error_code,
           'at',              latest.at,
           'last_sent_at',    sent.at,
           'sent_to_current', sent.email is not null and sent.email = lower(btrim(r.contact_email))
         ) order by r.created_at, r.id), '[]'::jsonb)
    from public.events as e
    join public.registrations as r on r.event_id = e.id
    left join lateral (
      select x.status, x.error_code, coalesce(x.attempted_at, x.created_at) as at
        from public.email_log as l
        join public.email_log_recipients as x on x.log_id = l.id
       where l.registration_id = r.id and l.kind = 'pass'
       order by coalesce(x.attempted_at, x.created_at) desc, x.id desc
       limit 1
    ) as latest on true
    left join lateral (
      select coalesce(x.attempted_at, x.created_at) as at, lower(btrim(x.email)) as email
        from public.email_log as l
        join public.email_log_recipients as x on x.log_id = l.id
       where l.registration_id = r.id and l.kind = 'pass' and x.status = 'sent'
       order by coalesce(x.attempted_at, x.created_at) desc, x.id desc
       limit 1
    ) as sent on true
   where e.slug = p_event_slug;
$$;

comment on function public.admin_event_pass_emails(text) is
  'For each sign-up on an event: how its latest pass email went (status, reason, time), when one was last sent and whether that was to the address it has now. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_emails_sent_today
create function public.admin_emails_sent_today()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
    from public.email_log_recipients
   where status = 'sent'
     and coalesce(attempted_at, created_at) >= (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC');
$$;

comment on function public.admin_emails_sent_today() is
  'Emails recorded as sent since midnight UTC, when Resend''s daily quota starts again. Used by the composer''s preview.';

-- ---------------------------------------------------------------- pass_email_details (replaced)
-- The same name, arguments and answer as 0003. People are now in the order they were typed in (entrants.seq),
-- which stays true after a check-in or a correction updates a row.
create or replace function public.pass_email_details(p_registration_id uuid)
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
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('name', n.full_name, 'division', n.division) order by n.seq, n.id)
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

-- ---------------------------------------------------------------- admin_remove_registration (replaced)
-- The same name, arguments and answer as 0005. A removal now also deletes the sign-up's privacy note, blanks the
-- team notices that quoted it, blanks the sign-up's address in the email history (status and time stay) and the
-- body of its pass emails, and marks anything still queued for it alone as not sent. The audit row counts them.
create or replace function public.admin_remove_registration(
  p_actor            uuid,
  p_registration_id  uuid,
  p_reason           text,
  p_expected_status  text    -- the payment status the owner saw when they confirmed, or null not to check
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reason      text := btrim(p_reason);
  v_reg         public.registrations%rowtype;
  v_slug        text;
  v_adults      integer;
  v_youth       integer;
  v_checked_in  integer;
  v_notices     integer;
  v_notes       integer;
  v_blanked     integer;
begin
  if coalesce(v_reason, '') = '' or char_length(v_reason) > 200 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'a reason of 1 to 200 characters is required';
  end if;

  perform public.admin_actor(p_actor, true);

  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'registration_not_found';
  end if;
  if p_expected_status is not null and p_expected_status <> v_reg.payment_status then
    raise exception using errcode = 'P0001', message = 'payment_changed', detail = v_reg.payment_status;
  end if;

  select slug into v_slug from public.events where id = v_reg.event_id;
  select count(*) filter (where division = 'adult'), count(*) filter (where division = 'youth'),
         count(*) filter (where checked_in_at is not null)
    into v_adults, v_youth, v_checked_in
    from public.entrants where registration_id = v_reg.id;

  -- Team notices about its privacy note quote the note, the name and the address: blank them, keep the rows.
  with n as (
    update public.email_log as l
       set subject = '', body = '', erased_at = now()
     where l.kind = 'team_notice'
       and l.erased_at is null
       and l.message_id in (select m.id from public.messages as m where m.registration_id = v_reg.id and m.kind = 'privacy')
    returning 1
  )
  select count(*) into v_notices from n;

  -- Its privacy note goes with it.
  with d as (
    delete from public.messages where registration_id = v_reg.id and kind = 'privacy' returning 1
  )
  select count(*) into v_notes from d;

  -- Its address in the email history: its pass emails, and messages to entrants that reached that address for this
  -- sign-up alone (an address that also has another sign-up on the event keeps it). Status and time stay. Anything
  -- still queued for it is marked not sent.
  with x as (
    update public.email_log_recipients as x
       set email = '',
           erased_at = now(),
           error_code = case when x.status = 'queued' then 'signup_removed' else x.error_code end,
           status = case when x.status = 'queued' then 'skipped' else x.status end,
           claimed_at = null
     where x.erased_at is null
       and (
         (x.registration_id = v_reg.id
          and exists (select 1 from public.email_log as l where l.id = x.log_id and l.kind = 'pass'))
         or (exists (select 1 from public.email_recipient_registrations as j
                      where j.recipient_id = x.id and j.registration_id = v_reg.id)
             and not exists (select 1 from public.email_recipient_registrations as j
                              where j.recipient_id = x.id and j.registration_id <> v_reg.id))
       )
    returning 1
  )
  select count(*) into v_blanked from x;

  -- Its pass emails' bodies hold its names and pass code.
  update public.email_log
     set body = '', erased_at = now()
   where registration_id = v_reg.id and kind = 'pass' and erased_at is null;

  -- Its people go with it (entrants cascade), and so do its links to messages to entrants. Email records that
  -- pointed at it keep their rows and lose the link (on delete set null).
  delete from public.registrations where id = v_reg.id;

  -- The pass code, the counts, the money and the reason. No names and no contact details.
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'registration_removed', 'registration', v_reg.id,
          jsonb_build_object('event_id', v_reg.event_id, 'event', v_slug, 'pass_code', v_reg.pass_code,
                             'adults', v_adults, 'youth', v_youth, 'checked_in', v_checked_in,
                             'total_cents', v_reg.total_cents, 'payment_status', v_reg.payment_status,
                             'payment_method', v_reg.payment_method, 'reason', v_reason,
                             'privacy_notes_deleted', v_notes, 'team_notices_blanked', v_notices,
                             'email_addresses_blanked', v_blanked));

  return jsonb_build_object(
    'removed', jsonb_build_object('id', v_reg.id, 'pass_code', v_reg.pass_code),
    'totals',  public.admin_event_totals(v_reg.event_id)
  );
end;
$$;

-- ---------------------------------------------------------------- access
alter table public.email_recipient_registrations enable row level security;
revoke all on table public.email_recipient_registrations from anon, authenticated;
grant select, insert, update, delete on table public.email_recipient_registrations to service_role;

-- Supabase grants anon and authenticated every privilege on a new sequence, as on a new table. The identity column
-- entrants.seq (0005) made one. A new sequence gets the same treatment as a new table.
revoke all on sequence public.entrants_seq_seq from anon, authenticated;
grant usage, select on sequence public.entrants_seq_seq to service_role;

-- New functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default. Take all of
-- that away and give execute to service_role alone. (create or replace keeps the grants of the two replaced ones.)
revoke all on function public.email_is_reserved(text) from public, anon, authenticated;
revoke all on function public.email_failure_is_final(text, integer) from public, anon, authenticated;
revoke all on function public.admin_email_audience(uuid, text, uuid[]) from public, anon, authenticated;
revoke all on function public.admin_email_counts(uuid) from public, anon, authenticated;
revoke all on function public.admin_email_row(uuid) from public, anon, authenticated;
revoke all on function public.admin_list_emails(text, text, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_email_detail(uuid) from public, anon, authenticated;
revoke all on function public.admin_email_queue(uuid, uuid, text, text, uuid[], text, text, boolean, integer) from public, anon, authenticated;
revoke all on function public.admin_email_take(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_email_result(uuid, timestamptz, text, text, text, integer, text, text) from public, anon, authenticated;
revoke all on function public.admin_email_stop(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_email_retry(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_email_test(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_pass_waiting(text) from public, anon, authenticated;
revoke all on function public.admin_pass_take(uuid, text, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_pass_resend(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_event_pass_emails(text) from public, anon, authenticated;
revoke all on function public.admin_emails_sent_today() from public, anon, authenticated;

grant execute on function public.email_is_reserved(text) to service_role;
grant execute on function public.email_failure_is_final(text, integer) to service_role;
grant execute on function public.admin_email_audience(uuid, text, uuid[]) to service_role;
grant execute on function public.admin_email_counts(uuid) to service_role;
grant execute on function public.admin_email_row(uuid) to service_role;
grant execute on function public.admin_list_emails(text, text, timestamptz, uuid, integer) to service_role;
grant execute on function public.admin_email_detail(uuid) to service_role;
grant execute on function public.admin_email_queue(uuid, uuid, text, text, uuid[], text, text, boolean, integer) to service_role;
grant execute on function public.admin_email_take(uuid, uuid, integer) to service_role;
grant execute on function public.admin_email_result(uuid, timestamptz, text, text, text, integer, text, text) to service_role;
grant execute on function public.admin_email_stop(uuid, uuid) to service_role;
grant execute on function public.admin_email_retry(uuid, uuid) to service_role;
grant execute on function public.admin_email_test(uuid, uuid, text, text, text) to service_role;
grant execute on function public.admin_pass_waiting(text) to service_role;
grant execute on function public.admin_pass_take(uuid, text, timestamptz, uuid, integer) to service_role;
grant execute on function public.admin_pass_resend(uuid, uuid, uuid) to service_role;
grant execute on function public.admin_event_pass_emails(text) to service_role;
grant execute on function public.admin_emails_sent_today() to service_role;

commit;
