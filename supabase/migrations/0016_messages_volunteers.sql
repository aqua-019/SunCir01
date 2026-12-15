-- 0016_messages_volunteers: messages and volunteers (step 26). The team answers a message by email from the portal,
-- hands a message to a teammate, moves a booking request through its stages, and keeps a volunteer list per event.
-- Owners can email an event's volunteers with the composer they use for its entrants.
--
-- Additive only, in one transaction, and safe to apply while production still runs the code before step 26:
--   * no table or column is dropped or renamed; the new columns are null until a new action sets them, so the old
--     code's inserts and reads still work, and the old code never sets them;
--   * admin_email_audience, admin_email_queue and admin_email_take are replaced, each keeping its name, its arguments
--     and its answer. For the audiences the old code sends (all, unpaid, selected) each does exactly what it did;
--     they also take the two new ones, volunteers and volunteers_confirmed;
--   * email_log_audience_check is dropped and added again, allowing the two new audiences as well;
--   * admin_search (0015's) is replaced with the same arguments and answer, finding a message by a reply's words too;
--     admin_list_messages_filtered (0013's) is left as it is, and admin_list_messages_v2 is new beside it;
--   * a trigger on messages blanks a reply's email record when its message is deleted (a removed sign-up's privacy
--     note), so admin_remove_registration is not replaced.
--
--   * message_replies: one row per reply the team sent: the message, who, when, the subject and the body as written,
--     and the email_log row its email is recorded in (the email's status is that row's recipient's). Deleted with its
--     message (cascade). request_id is unique: a second press with the same id is a replay.
--   * messages gains:
--       assigned_to, assigned_at, assigned_by   who the message is handed to, when and by whom (any kind). A staff row
--                                               that is deleted leaves null. Nobody: all three null.
--       stage                                   a booking request's stage: null (New), talking, booked or not_booked.
--                                               Bookings only.
--       booked_for                              a booked request's start, the day and start time at the venue in
--                                               America/New_York. It lasts 60 minutes: the end is worked out. Set
--                                               exactly when the stage is booked.
--       price_cents                             a booked request's price, optional, in cents. Booked only.
--       volunteer_state                         a volunteer offer's state: null (Offered), confirmed or not_needed.
--                                               Volunteer offers only. details is unchanged.
--   * email_log: kind reply (no check to change: kind has none). audience also volunteers (every volunteer offer on
--     the event) and volunteers_confirmed (the confirmed ones).
--   * Functions, all for service_role only:
--       admin_message_extras(id)                   what step 26 adds to one message: handing, stage, booking,
--                                                  volunteer state and the replies, oldest first
--       admin_messages_extras(ids)                 the same for a page of messages, keyed by id
--       admin_message_json(id)                     one message as admin_list_messages lists it, with its extras
--       admin_message_reply(actor, id, request_id, subject, body)
--                                                  owner or staff: saves a reply and claims its one email
--       admin_message_assign(actor, id, to)        owner or staff: hands a message to a teammate, or to nobody
--       admin_message_stage(actor, id, stage, day, start, price_cents)
--                                                  owner or staff: moves a booking request to another stage
--       admin_message_volunteer(actor, id, state)  owner or staff: offered, confirmed or not needed
--       admin_bookings(past_limit)                 booked requests: still to come soonest first, then past ones
--       admin_event_volunteers(slug)               every volunteer offer on an event, oldest first
--       admin_teammates()                          the active team, for Hand to
--       messages_erase_replies()                   the trigger: blanks a deleted message's replies' email records
--       admin_list_messages_v2(staff, kind, status, mine, before_at, before_id, limit)
--                                                  step 23's filtered list with Mine (handed to staff, not done) and
--                                                  its count
--       admin_messages_today(staff)                Today's counts: handed to staff, booking requests waiting for an
--                                                  answer, volunteer offers to confirm per event ahead
--       admin_search(query, limit)                 replaced: a message is found by its replies' words too
--
-- Every change adds one audit_log row in the same transaction: message_replied (the reply's id and its email's id),
-- message_assigned (the staff ids from and to), message_stage (the stage codes from and to), message_volunteer (the
-- state codes from and to); replying to a new message also marks it read (message_status). Ids and codes only: never
-- an address, a name, a subject, a body, a day, a time or a price.
--
-- Never twice: a reply's email has the idempotency key reply/<message id>/<request id>, and is claimed as it is saved,
-- as a test is.
--
-- Errors are raised with SQLSTATE P0001 and a short code as the message. /api/admin turns them into HTTP answers:
--   not_on_team          the actor is not an active member of the team (any more)
--   owner_only           the change is for owners only
--   message_not_found    no message with that id
--   message_no_reply     a claim, or a message with no address: it cannot be answered by email
--   request_conflict     this request_id was already used for something else
--   staff_not_found      the teammate is not an active member of the team
--   not_a_booking        a stage on a message that is not a booking request
--   not_a_volunteer      a volunteer state on a message that is not a volunteer offer
--   event_not_found      no event with that slug
--   invalid_admin_call   the arguments break a rule the API should have enforced (DETAIL says which)

begin;

-- ---------------------------------------------------------------- messages: handing, stages, volunteer states
alter table public.messages
  add column assigned_to uuid references public.staff (id) on delete set null,
  add column assigned_at timestamptz,
  add column assigned_by uuid references public.staff (id) on delete set null,
  add column stage text,
  add column booked_for timestamptz,
  add column price_cents integer,
  add column volunteer_state text;

alter table public.messages add constraint messages_assigned_check
  check (assigned_to is null or assigned_at is not null);
alter table public.messages add constraint messages_stage_check
  check (stage is null or (kind = 'booking' and stage in ('talking', 'booked', 'not_booked')));
alter table public.messages add constraint messages_booked_for_check
  check ((coalesce(stage, '') = 'booked') = (booked_for is not null)
         and (booked_for is null or date_trunc('minute', booked_for) = booked_for));
alter table public.messages add constraint messages_price_cents_check
  check (price_cents is null or (coalesce(stage, '') = 'booked' and price_cents between 0 and 10000000));
alter table public.messages add constraint messages_volunteer_state_check
  check (volunteer_state is null or (kind = 'volunteer' and volunteer_state in ('confirmed', 'not_needed')));

create index messages_assigned_to_idx on public.messages (assigned_to);
create index messages_assigned_by_idx on public.messages (assigned_by);
create index messages_booked_for_idx on public.messages (booked_for) where booked_for is not null;

comment on column public.messages.assigned_to is 'Who the message is handed to (step 26). Null: nobody. A deleted staff row leaves null.';
comment on column public.messages.assigned_at is 'When it was handed to assigned_to.';
comment on column public.messages.assigned_by is 'Who handed it to assigned_to (themselves for Take it).';
comment on column public.messages.stage is
  'A booking request''s stage (step 26): null is New, then talking, booked or not_booked. Bookings only.';
comment on column public.messages.booked_for is
  'A booked request''s start: the day and start time at the venue, in America/New_York, to the minute. It lasts 60 minutes. Set exactly when stage is booked.';
comment on column public.messages.price_cents is 'A booked request''s price in cents, if the team gave one. Booked only.';
comment on column public.messages.volunteer_state is
  'A volunteer offer''s state (step 26): null is Offered, then confirmed or not_needed. Volunteer offers only. The public counts still count every offer.';

-- ---------------------------------------------------------------- message_replies
create table public.message_replies (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  message_id    uuid not null references public.messages (id) on delete cascade,
  staff_id      uuid references public.staff (id) on delete set null,
  subject       text not null check (char_length(subject) between 1 and 120 and subject !~ '[[:cntrl:]]'),
  body          text not null check (char_length(body) between 1 and 5000 and btrim(body) <> ''),
  email_log_id  uuid references public.email_log (id) on delete set null,
  request_id    uuid not null unique
);
create index message_replies_message_id_idx on public.message_replies (message_id, created_at);
create index message_replies_staff_id_idx on public.message_replies (staff_id);
create index message_replies_email_log_id_idx on public.message_replies (email_log_id);
-- request_id is indexed by its unique constraint.

comment on table public.message_replies is
  'Replies the team sent to a message by email (step 26): who, when, the subject and the body as written. Personal: deleted with the message, and never in audit_log or a log line.';
comment on column public.message_replies.email_log_id is 'The email_log row its one email is recorded in; that row''s recipient holds how the email went.';
comment on column public.message_replies.request_id is 'Made by the browser once per press. A replay answers the first one.';

alter table public.message_replies enable row level security;
revoke all on table public.message_replies from anon, authenticated;
grant select, insert, update, delete on table public.message_replies to service_role;

-- ---------------------------------------------------------------- email_log: reply, and the volunteer audiences
alter table public.email_log drop constraint email_log_audience_check;
alter table public.email_log add constraint email_log_audience_check
  check (audience is null or audience in ('all', 'unpaid', 'selected', 'volunteers', 'volunteers_confirmed'));

comment on column public.email_log.kind is
  'What the email is: pass (to the person who signed up), team_notice (a site message sent on to the team inbox), event_message (an owner''s message to an event''s entrants or volunteers), test (an owner''s test of a message, to their own address), reply (from step 26: the team''s answer to one message, to its address).';
comment on column public.email_log.audience is
  'For an event_message: all, unpaid or selected (its entrants), or from step 26 volunteers or volunteers_confirmed (its volunteers).';
comment on column public.email_log.message_id is 'The message a team notice is about, or a reply answers.';
comment on column public.email_log_recipients.error_code is
  'Why it was skipped or failed, or why a queued one is still waiting: not_configured, no_team_inbox, test_address, stopped, signup_removed, address_changed, no_longer_unpaid, from step 26 volunteer_withdrawn, no_longer_confirmed and message_removed, timeout, network_error, or the error name Resend gave (daily_quota_exceeded, validation_error, ...). already_sent on a sent row: Resend had it already.';
comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status; from step 5 payment, checkin, checkin_undo, registration_corrected, registration_removed, export; from step 6 email_queued, email_batch, email_stopped, email_retried, email_test, passes_batch, pass_resent; from step 26 message_replied, message_assigned, message_stage, message_volunteer. Other steps add their own.';

-- ---------------------------------------------------------------- admin_message_extras
create function public.admin_message_extras(p_message_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'assigned', case when m.assigned_to is null then null else jsonb_build_object(
      'to', jsonb_build_object('id', t.id, 'name', t.display_name),
      'by', case when b.id is null then null else jsonb_build_object('id', b.id, 'name', b.display_name) end,
      'at', m.assigned_at) end,
    'stage', case when m.kind = 'booking' then coalesce(m.stage, 'new') end,
    'booked', case when m.booked_for is null then null else jsonb_build_object(
      'at',    m.booked_for,
      'day',   to_char(m.booked_for at time zone 'America/New_York', 'YYYY-MM-DD'),
      'start', to_char(m.booked_for at time zone 'America/New_York', 'HH24:MI'),
      'end',   to_char((m.booked_for + interval '60 minutes') at time zone 'America/New_York', 'HH24:MI'),
      'price_cents', m.price_cents) end,
    'volunteer_state', case when m.kind = 'volunteer' then coalesce(m.volunteer_state, 'offered') end,
    'replies', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', y.id, 'at', y.created_at,
               'by', case when s.id is null then null else jsonb_build_object('id', s.id, 'name', s.display_name) end,
               'subject', y.subject, 'body', y.body,
               'email', jsonb_build_object('status', x.status, 'reason', x.error_code)
             ) order by y.created_at, y.id)
        from public.message_replies as y
        left join public.staff as s on s.id = y.staff_id
        left join lateral (
          select r.status, r.error_code from public.email_log_recipients as r
           where r.log_id = y.email_log_id order by r.created_at, r.id limit 1
        ) as x on true
       where y.message_id = m.id
    ), '[]'::jsonb)
  )
    from public.messages as m
    left join public.staff as t on t.id = m.assigned_to
    left join public.staff as b on b.id = m.assigned_by
   where m.id = p_message_id;
$$;

comment on function public.admin_message_extras(uuid) is
  'What step 26 adds to a message: who it is handed to, a booking''s stage and booked day, a volunteer''s state, and the replies with how each email went. Null when there is no such message. Called by /api/admin only.';

create function public.admin_messages_extras(p_message_ids uuid[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(m.id, public.admin_message_extras(m.id)), '{}'::jsonb)
    from public.messages as m
   where m.id = any (p_message_ids);
$$;

comment on function public.admin_messages_extras(uuid[]) is
  'admin_message_extras for each message in a page, keyed by id. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_message_json
create function public.admin_message_json(p_message_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
           'id', m.id, 'created_at', m.created_at, 'kind', m.kind, 'status', m.status, 'from_name', m.from_name,
           'from_email', m.from_email, 'from_phone', m.from_phone, 'body', m.body, 'details', m.details,
           'event_slug', e.slug, 'event_name', e.name, 'event_date', e.event_date, 'pass_code', r.pass_code,
           'answers', m.answers
         ) || public.admin_message_extras(m.id)
    from public.messages as m
    left join public.events as e on e.id = m.event_id
    left join public.registrations as r on r.id = m.registration_id
   where m.id = p_message_id;
$$;

comment on function public.admin_message_json(uuid) is
  'One message with the columns admin_list_messages answers and its step 26 extras. Null when there is no such message. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_teammates
create function public.admin_teammates()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.display_name, 'role', s.role)
                            order by s.display_name, s.id), '[]'::jsonb)
    from public.staff as s
   where s.active;
$$;

comment on function public.admin_teammates() is
  'The active owners and staff, by name: who a message can be handed to. Ids, names and roles only. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_message_reply
create function public.admin_message_reply(
  p_actor       uuid,
  p_message_id  uuid,
  p_request_id  uuid,
  p_subject     text,
  p_body        text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_subject  text := btrim(p_subject);
  v_msg      public.messages%rowtype;
  v_reply    public.message_replies%rowtype;
  v_to       text;
  v_lid      uuid := gen_random_uuid();
  v_rid      uuid := gen_random_uuid();
  v_yid      uuid := gen_random_uuid();
  v_key      text;
  v_claim    timestamptz := clock_timestamp();
  v_x        public.email_log_recipients%rowtype;
begin
  if p_request_id is null or p_message_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'message and request_id are required';
  end if;
  if coalesce(v_subject, '') = '' or char_length(v_subject) > 120 or v_subject ~ '[[:cntrl:]]' then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'the subject must be one line of 1 to 120 characters';
  end if;
  if coalesce(btrim(p_body), '') = '' or char_length(p_body) > 5000 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'the reply must be 1 to 5000 characters';
  end if;

  perform public.admin_actor(p_actor, false);

  -- A replay (a double tap, or a retry after a lost answer) gets the reply it saved the first time.
  select * into v_reply from public.message_replies where request_id = p_request_id;
  if found then
    if v_reply.message_id <> p_message_id or v_reply.staff_id is distinct from p_actor then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    select * into v_x from public.email_log_recipients where log_id = v_reply.email_log_id order by created_at, id limit 1;
    return jsonb_build_object('replayed', true, 'reply_id', v_reply.id, 'status', v_x.status, 'reason', v_x.error_code,
                              'message', public.admin_message_json(p_message_id));
  end if;

  select * into v_msg from public.messages where id = p_message_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'message_not_found';
  end if;
  v_to := btrim(coalesce(v_msg.from_email, ''));
  if v_msg.kind = 'claim' or v_to = '' or position('@' in v_to) < 2 then
    raise exception using errcode = 'P0001', message = 'message_no_reply';
  end if;

  v_key := 'reply/' || v_msg.id || '/' || p_request_id;
  begin
    insert into public.email_log (id, sent_by, kind, event_id, message_id, subject, body, recipient_count, request_id)
    values (v_lid, p_actor, 'reply', v_msg.event_id, v_msg.id, v_subject, p_body, 1, p_request_id);
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'request_conflict';
  end;
  insert into public.email_log_recipients (id, log_id, email, status, idempotency_key, claimed_at, attempts)
  values (v_rid, v_lid, v_to, 'queued', v_key, v_claim, 1);

  insert into public.message_replies (id, message_id, staff_id, subject, body, email_log_id, request_id)
  values (v_yid, v_msg.id, p_actor, v_subject, p_body, v_lid, p_request_id);

  -- Replying is reading it.
  if v_msg.status = 'new' then
    update public.messages set status = 'read' where id = v_msg.id;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'message_status', 'message', v_msg.id, jsonb_build_object('from', 'new', 'to', 'read'));
  end if;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'message_replied', 'message', v_msg.id, jsonb_build_object('reply_id', v_yid, 'email_id', v_lid));

  return jsonb_build_object(
    'replayed', false,
    'reply_id', v_yid,
    'claim',    v_claim,
    'item',     jsonb_build_object('recipient_id', v_rid, 'email', v_to, 'idempotency_key', v_key),
    'message',  public.admin_message_json(v_msg.id)
  );
end;
$$;

comment on function public.admin_message_reply(uuid, uuid, uuid, text, text) is
  'Owner or staff: saves a reply to a message (never a claim) and its one email to the message''s address, claimed for sending, and marks a new message read. Idempotent on request_id. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_message_assign
create function public.admin_message_assign(p_actor uuid, p_message_id uuid, p_to uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_before  uuid;
begin
  perform public.admin_actor(p_actor, false);

  select assigned_to into v_before from public.messages where id = p_message_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'message_not_found';
  end if;
  if p_to is not null and not exists (select 1 from public.staff where id = p_to and active) then
    raise exception using errcode = 'P0001', message = 'staff_not_found';
  end if;

  if v_before is distinct from p_to then
    update public.messages
       set assigned_to = p_to,
           assigned_at = case when p_to is null then null else now() end,
           assigned_by = case when p_to is null then null else p_actor end
     where id = p_message_id;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'message_assigned', 'message', p_message_id, jsonb_build_object('from', v_before, 'to', p_to));
  end if;

  return jsonb_build_object('changed', v_before is distinct from p_to, 'message', public.admin_message_json(p_message_id));
end;
$$;

comment on function public.admin_message_assign(uuid, uuid, uuid) is
  'Owner or staff: hands a message to an active teammate (themselves for Take it), or to nobody (null). No change, no audit row. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_message_stage
create function public.admin_message_stage(
  p_actor        uuid,
  p_message_id   uuid,
  p_stage        text,     -- new, talking, booked or not_booked
  p_day          date,     -- booked only: the day at the venue
  p_start        time,     -- booked only: the start time at the venue, to the minute; it lasts 60 minutes
  p_price_cents  integer   -- booked only, optional
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_msg      public.messages%rowtype;
  v_stage    text;
  v_for      timestamptz;
  v_price    integer;
  v_from     text;
begin
  if p_stage is null or p_stage not in ('new', 'talking', 'booked', 'not_booked') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'stage must be new, talking, booked or not_booked';
  end if;
  if p_stage = 'booked' then
    if p_day is null or p_start is null or p_day < date '2000-01-01' or p_day > date '2100-12-31'
       or extract(second from p_start) <> 0 then
      raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'booked needs a day and a start time to the minute';
    end if;
    if p_price_cents is not null and (p_price_cents < 0 or p_price_cents > 10000000) then
      raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'the price must be 0 to 10000000 cents';
    end if;
  elsif p_day is not null or p_start is not null or p_price_cents is not null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'only booked takes a day, a time and a price';
  end if;

  perform public.admin_actor(p_actor, false);

  select * into v_msg from public.messages where id = p_message_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'message_not_found';
  end if;
  if v_msg.kind <> 'booking' then
    raise exception using errcode = 'P0001', message = 'not_a_booking';
  end if;

  v_stage := nullif(p_stage, 'new');
  v_for := case when p_stage = 'booked' then (p_day + p_start) at time zone 'America/New_York' end;
  v_price := case when p_stage = 'booked' then p_price_cents end;
  v_from := coalesce(v_msg.stage, 'new');

  if v_msg.stage is distinct from v_stage or v_msg.booked_for is distinct from v_for or v_msg.price_cents is distinct from v_price then
    update public.messages set stage = v_stage, booked_for = v_for, price_cents = v_price where id = v_msg.id;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'message_stage', 'message', v_msg.id, jsonb_build_object('from', v_from, 'to', p_stage));
    return jsonb_build_object('changed', true, 'message', public.admin_message_json(v_msg.id));
  end if;

  return jsonb_build_object('changed', false, 'message', public.admin_message_json(v_msg.id));
end;
$$;

comment on function public.admin_message_stage(uuid, uuid, text, date, time, integer) is
  'Owner or staff: moves a booking request to new, talking, booked (with its day, start time and an optional price) or not_booked. One audit row per change, with the stage codes only. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_message_volunteer
create function public.admin_message_volunteer(p_actor uuid, p_message_id uuid, p_state text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_msg    public.messages%rowtype;
  v_state  text;
  v_from   text;
begin
  if p_state is null or p_state not in ('offered', 'confirmed', 'not_needed') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'state must be offered, confirmed or not_needed';
  end if;

  perform public.admin_actor(p_actor, false);

  select * into v_msg from public.messages where id = p_message_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'message_not_found';
  end if;
  if v_msg.kind <> 'volunteer' then
    raise exception using errcode = 'P0001', message = 'not_a_volunteer';
  end if;

  v_state := nullif(p_state, 'offered');
  v_from := coalesce(v_msg.volunteer_state, 'offered');
  if v_msg.volunteer_state is distinct from v_state then
    update public.messages set volunteer_state = v_state where id = v_msg.id;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'message_volunteer', 'message', v_msg.id, jsonb_build_object('from', v_from, 'to', p_state));
  end if;

  return jsonb_build_object('changed', v_from <> p_state, 'message', public.admin_message_json(v_msg.id));
end;
$$;

comment on function public.admin_message_volunteer(uuid, uuid, text) is
  'Owner or staff: marks a volunteer offer offered, confirmed or not_needed. One audit row per change, with the state codes only. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_bookings
create function public.admin_bookings(p_past_limit integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    -- Still to come (or under way): the soonest first.
    'upcoming', coalesce((
      select jsonb_agg(public.admin_message_json(m.id) order by m.booked_for, m.id)
        from public.messages as m
       where m.kind = 'booking' and m.stage = 'booked' and m.booked_for + interval '60 minutes' > now()
    ), '[]'::jsonb),
    -- Over: the latest first, at most p_past_limit.
    'past', coalesce((
      select jsonb_agg(public.admin_message_json(p.id) order by p.booked_for desc, p.id desc)
        from (select m.id, m.booked_for from public.messages as m
               where m.kind = 'booking' and m.stage = 'booked' and m.booked_for + interval '60 minutes' <= now()
               order by m.booked_for desc, m.id desc
               limit least(greatest(coalesce(p_past_limit, 50), 0), 200)) as p
    ), '[]'::jsonb),
    'past_count', (select count(*) from public.messages as m
                    where m.kind = 'booking' and m.stage = 'booked' and m.booked_for + interval '60 minutes' <= now())
  );
$$;

comment on function public.admin_bookings(integer) is
  'Booked requests: those still to come soonest first, then past ones latest first (at most past_limit, up to 200), each as admin_message_json answers it. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_event_volunteers
create function public.admin_event_volunteers(p_event_slug text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_event  public.events%rowtype;
begin
  select * into v_event from public.events where slug = p_event_slug;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;
  return jsonb_build_object(
    'event', jsonb_build_object('id', v_event.id, 'slug', v_event.slug, 'name', v_event.name,
                                'event_date', v_event.event_date, 'status', v_event.status),
    'offers', coalesce((
      select jsonb_agg(public.admin_message_json(m.id) order by m.created_at, m.id)
        from public.messages as m
       where m.event_id = v_event.id and m.kind = 'volunteer'
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.admin_event_volunteers(text) is
  'Every volunteer offer on an event, oldest first, each as admin_message_json answers it. Called by /api/admin only.';

-- ---------------------------------------------------------------- messages_erase_replies
create function public.messages_erase_replies()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- The replies themselves go with the message (cascade). Their email records keep their rows, status and time, and
  -- lose the address, the subject and the body; anything still queued is marked not sent.
  update public.email_log_recipients as x
     set email = '',
         erased_at = now(),
         error_code = case when x.status = 'queued' then 'message_removed' else x.error_code end,
         status = case when x.status = 'queued' then 'skipped' else x.status end,
         claimed_at = null
   where x.erased_at is null
     and x.log_id in (select l.id from public.email_log as l where l.message_id = old.id and l.kind = 'reply');
  update public.email_log
     set subject = '', body = '', erased_at = now()
   where message_id = old.id and kind = 'reply' and erased_at is null;
  return old;
end;
$$;

comment on function public.messages_erase_replies() is
  'Before a message is deleted (a removed sign-up''s privacy note): blanks the address, subject and body of its replies'' email records. Step 26.';

create trigger messages_erase_replies
  before delete on public.messages
  for each row execute function public.messages_erase_replies();

-- ---------------------------------------------------------------- admin_email_audience (replaced: volunteers)
create or replace function public.admin_email_audience(p_event_id uuid, p_audience text, p_registration_ids uuid[])
returns table (email text, registration_ids uuid[], reserved boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  -- One row per address, compared without regard to case. The address is written as on its earliest sign-up or offer.
  select a.email, a.registration_ids, a.reserved
    from (
      select (array_agg(btrim(r.contact_email) order by r.created_at, r.id))[1] as email,
             array_agg(r.id order by r.created_at, r.id) as registration_ids,
             public.email_is_reserved(lower(btrim(r.contact_email))) as reserved,
             min(r.created_at) as first_at,
             lower(btrim(r.contact_email)) as k
        from public.registrations as r
       where r.event_id = p_event_id
         and (p_audience = 'all'
              or (p_audience = 'unpaid' and r.payment_status = 'unpaid')
              or (p_audience = 'selected' and r.id = any (p_registration_ids)))
       group by lower(btrim(r.contact_email))
      union all
      -- Step 26: the event's volunteers, every offer or the confirmed ones. No sign-ups.
      select (array_agg(btrim(m.from_email) order by m.created_at, m.id))[1],
             '{}'::uuid[],
             public.email_is_reserved(lower(btrim(m.from_email))),
             min(m.created_at),
             lower(btrim(m.from_email))
        from public.messages as m
       where m.event_id = p_event_id
         and m.kind = 'volunteer'
         and coalesce(btrim(m.from_email), '') <> ''
         and (p_audience = 'volunteers' or (p_audience = 'volunteers_confirmed' and m.volunteer_state = 'confirmed'))
       group by lower(btrim(m.from_email))
    ) as a
   order by a.first_at, a.k;
$$;

comment on function public.admin_email_audience(uuid, text, uuid[]) is
  'Who a message to entrants or volunteers goes to: one row per address, oldest first, with its sign-ups (none for volunteers) and whether it is a reserved test address. The same rule as recipientsOf and volunteerRecipientsOf in lib/admin/mail.js.';

-- ---------------------------------------------------------------- admin_email_queue (replaced: volunteers)
create or replace function public.admin_email_queue(
  p_actor             uuid,
  p_request_id        uuid,
  p_event_slug        text,
  p_audience          text,     -- all, unpaid or selected; from step 26 volunteers or volunteers_confirmed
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
  if p_audience is null or p_audience not in ('all', 'unpaid', 'selected', 'volunteers', 'volunteers_confirmed') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'audience must be all, unpaid, selected, volunteers or volunteers_confirmed';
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
  if p_include_pass and p_audience in ('volunteers', 'volunteers_confirmed') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'volunteers have no pass';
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
  'Owner only: saves a message to an event''s entrants or (step 26) volunteers and one queued recipient per address, in one transaction, if the number of emails is still the one the preview showed. Idempotent on request_id. Sends nothing. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_email_take (replaced: volunteers)
create or replace function public.admin_email_take(p_actor uuid, p_log_id uuid, p_limit integer)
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
  v_vol      boolean;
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
  v_vol := v_log.audience in ('volunteers', 'volunteers_confirmed');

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
    if v_vol then
      -- Step 26: the address still has an offer on the event (and, for the confirmed, a confirmed one).
      select count(*), count(*) filter (where m.volunteer_state = 'confirmed')
        into v_linked, v_same
        from public.messages as m
       where m.event_id = v_log.event_id
         and m.kind = 'volunteer'
         and lower(btrim(m.from_email)) = lower(btrim(v_row.email));
      v_regs := '{}'::uuid[];
      v_skip := case when v_linked = 0 then 'volunteer_withdrawn'
                     when v_log.audience = 'volunteers_confirmed' and v_same = 0 then 'no_longer_confirmed' end;
    else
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
    end if;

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
        'signups', coalesce((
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
        ), case when v_vol then '[]'::jsonb end)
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
  'Owner only: claims the next queued recipients of a message to entrants or volunteers (and ones whose claim is over five minutes old), with the sign-ups each is for. A recipient whose sign-ups were removed, changed address or (for unpaid) were paid meanwhile, or (step 26) whose offer is gone or no longer confirmed, is marked not sent. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_list_messages_v2 (Mine)
-- Step 23's admin_list_messages_filtered, unchanged beside it, with Mine: the messages handed to the one asking that
-- are not done. The same messages, page and counts, and counts.mine for p_staff.
create function public.admin_list_messages_v2(
  p_staff              uuid,         -- who asks: their Mine
  p_kind               text,         -- null for every kind
  p_status             text,         -- null for every status
  p_mine               boolean,      -- true: only the messages handed to p_staff and not done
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
  v_mine     boolean := coalesce(p_mine, false);
  v_messages jsonb;
  v_counts   jsonb;
begin
  if p_kind is not null and p_kind not in ('contact', 'privacy', 'booking', 'volunteer', 'claim') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'kind';
  end if;
  if p_status is not null and p_status not in ('new', 'read', 'done') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'status';
  end if;
  if p_staff is null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'staff';
  end if;

  -- the same columns admin_list_messages_filtered answers, in the same order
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
         and (not v_mine or (m.assigned_to = p_staff and m.status <> 'done'))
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
           'claim',     jsonb_build_object('total', count(*) filter (where kind = 'claim'),     'new', count(*) filter (where kind = 'claim' and status = 'new')),
           'mine',      jsonb_build_object('total', count(*) filter (where assigned_to = p_staff and status <> 'done'),
                                           'new',   count(*) filter (where assigned_to = p_staff and status = 'new'))
         )
    into v_counts
    from public.messages;

  return jsonb_build_object('messages', v_messages, 'counts', v_counts);
end;
$$;

comment on function public.admin_list_messages_v2(uuid, text, text, boolean, timestamptz, uuid, integer) is
  'Messages newest first, one page at a time, filtered by kind, status and (step 26) Mine: the ones handed to p_staff and not done, with every filter''s count. admin_list_messages_filtered is unchanged beside it.';

-- ---------------------------------------------------------------- admin_messages_today
-- Today's three rows from step 26 (lib/admin/today.js): the messages handed to p_staff and not done; the booking
-- requests waiting for an answer (still New, not done and with no reply); and, per event from today on in New York,
-- the volunteer offers still to confirm (Offered). Counts and slugs only.
create function public.admin_messages_today(p_staff uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'mine', (select count(*) from public.messages as m where m.assigned_to = p_staff and m.status <> 'done'),
    'bookings', (select count(*) from public.messages as m
                  where m.kind = 'booking' and m.stage is null and m.status <> 'done'
                    and not exists (select 1 from public.message_replies as y where y.message_id = m.id)),
    'volunteers', coalesce((
      select jsonb_agg(jsonb_build_object('slug', e.slug, 'event_date', e.event_date, 'to_confirm', x.n) order by e.event_date, e.slug)
        from (select m.event_id, count(*) as n
                from public.messages as m
               where m.kind = 'volunteer' and m.volunteer_state is null and m.event_id is not null
               group by m.event_id) as x
        join public.events as e on e.id = x.event_id
       where e.event_date >= (now() at time zone 'America/New_York')::date
    ), '[]'::jsonb)
  );
$$;

comment on function public.admin_messages_today(uuid) is
  'Today''s step 26 counts: messages handed to p_staff and not done, booking requests waiting for an answer, and the volunteer offers to confirm per event ahead.';

-- ---------------------------------------------------------------- admin_search (replaced: a reply's words)
-- 0015's admin_search, the same arguments and answer, finding a message by the words of a reply the team sent too.
create or replace function public.admin_search(p_query text, p_limit integer)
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
           r.id as registration_id, r.pass_code, r.payment_status, r.created_at as signup_at, r.team_note is not null as has_note,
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
         -- step 25: every word in the team's note
         or (cardinality(w.words) > 0 and r.team_note is not null and not exists (
            select 1 from unnest(w.words) as x
             where position(x in regexp_replace(normalize(lower(r.team_note), nfd), '[̀-ͯ]', '', 'g')) = 0))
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
         -- step 26: every word in one of the team's replies to it
         or (cardinality(w.words) > 0 and exists (
            select 1 from public.message_replies as y
             where y.message_id = m.id
               and not exists (
               select 1 from unnest(w.words) as x
                where position(x in regexp_replace(normalize(lower(y.subject || ' ' || y.body), nfd), '[̀-ͯ]', '', 'g')) = 0)))
       )
  ),
  -- step 25: waitlist entries by name or address (removed ones not)
  wl as (
    select x.id, x.name, x.created_at, x.offered_at, x.signed_up_at, e.slug, e.name as event_name, e.event_date
      from public.waitlist as x
      join public.events as e on e.id = x.event_id
      cross join qq
      cross join w
     where qq.ok
       and x.removed_at is null
       and (
         (cardinality(w.words) > 0 and not exists (
            select 1 from unnest(w.words) as y
             where position(y in regexp_replace(normalize(lower(x.name), nfd), '[̀-ͯ]', '', 'g')) = 0))
         or position(qq.low in lower(x.email)) > 0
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
                 'has_note',        p.has_note,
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
    'waitlist', jsonb_build_object(
      'total', (select count(*) from wl),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id',        x.id,
                 'name',      x.name,
                 'state',     case when x.signed_up_at is not null then 'signed_up' when x.offered_at is not null then 'offered' else 'waiting' end,
                 'joined_at', x.created_at,
                 'event',     jsonb_build_object('slug', x.slug, 'name', x.event_name, 'event_date', x.event_date)
               ) order by x.event_date desc, x.slug, x.created_at, x.id)
          from (select * from wl order by event_date desc, slug, created_at, id limit (select lim from qq)) as x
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
  'The portal''s search (step 23): people by name, address, phone or pass code (from step 25 also by the words of their sign-up''s team note), messages by name, words or address (from step 26 also by the words of a reply the team sent), events by name or address, and from step 25 waitlist entries by name or address; at most p_limit of each, with totals.';

-- ---------------------------------------------------------------- access
-- New functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default. Take all of
-- that away and give execute to service_role alone. (create or replace keeps the grants of the three replaced ones.)
revoke all on function public.admin_message_extras(uuid) from public, anon, authenticated;
revoke all on function public.admin_messages_extras(uuid[]) from public, anon, authenticated;
revoke all on function public.admin_message_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_teammates() from public, anon, authenticated;
revoke all on function public.admin_message_reply(uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_message_assign(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_message_stage(uuid, uuid, text, date, time, integer) from public, anon, authenticated;
revoke all on function public.admin_message_volunteer(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_bookings(integer) from public, anon, authenticated;
revoke all on function public.admin_event_volunteers(text) from public, anon, authenticated;
revoke all on function public.messages_erase_replies() from public, anon, authenticated;
revoke all on function public.admin_list_messages_v2(uuid, text, text, boolean, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_messages_today(uuid) from public, anon, authenticated;
revoke all on function public.admin_search(text, integer) from public, anon, authenticated;

grant execute on function public.admin_message_extras(uuid) to service_role;
grant execute on function public.admin_messages_extras(uuid[]) to service_role;
grant execute on function public.admin_message_json(uuid) to service_role;
grant execute on function public.admin_teammates() to service_role;
grant execute on function public.admin_message_reply(uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.admin_message_assign(uuid, uuid, uuid) to service_role;
grant execute on function public.admin_message_stage(uuid, uuid, text, date, time, integer) to service_role;
grant execute on function public.admin_message_volunteer(uuid, uuid, text) to service_role;
grant execute on function public.admin_bookings(integer) to service_role;
grant execute on function public.admin_event_volunteers(text) to service_role;
grant execute on function public.messages_erase_replies() to service_role;
grant execute on function public.admin_list_messages_v2(uuid, text, text, boolean, timestamptz, uuid, integer) to service_role;
grant execute on function public.admin_messages_today(uuid) to service_role;
grant execute on function public.admin_search(text, integer) to service_role;

commit;
