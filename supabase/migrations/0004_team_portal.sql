-- 0004_team_portal: the signed-in team portal at /admin.
--
-- Additive only. It is applied to the shared database while production still runs the step 3 code, which never
-- reads staff or audit_log, so it drops and renames nothing and leaves every earlier function exactly as it was.
--
--   * staff: email (lower case, unique), active, must_change_password and last_seen_at. Nobody is deleted: a person
--     who leaves is made inactive, so whatever points at them stays whole.
--   * messages: an index for the portal's newest-first list.
--   * audit_log: who did what to what, and when. Never a password or a token. Rows are only ever added.
--   * Functions, all for service_role only:
--       admin_overview()                                 every event with its numbers, for the overview screen
--       admin_list_messages(before_at, before_id, limit) messages newest first, one page at a time
--       admin_set_message_status(actor, id, status)      new, read or done, with an audit row
--       admin_add_staff(actor, user_id, email, name, role)  adds a person, or re-activates one who left
--       admin_update_staff(actor, id, name, role, active)   name, role and active, under the team rules below
--       admin_reset_staff_password(actor, id)            marks a reset: must_change_password, with an audit row
--       admin_password_changed(staff_id)                 clears must_change_password, with an audit row
--       admin_seen(staff_id, force)                      updates last_seen_at, at most every five minutes
--       admin_audit(staff_id, action, target_type, target_id, details)  one audit row
--
-- The team rules, held here under one lock so two owners acting at once cannot break them:
--   * only an active owner may change the team;
--   * an owner cannot demote or deactivate themself;
--   * at least one active owner always remains.
--
-- Errors are raised with SQLSTATE P0001 and a short code as the message. /api/admin turns them into HTTP answers:
--   forbidden           the actor is not an active owner (any more)
--   staff_not_found     no staff row with that id
--   already_on_team     the address belongs to an active member of the team
--   cannot_change_self  an owner tried to demote, deactivate or reset themself
--   last_owner          the change would leave no active owner
--   inactive            a password reset for someone who is not active
--   message_not_found   no message with that id
--   invalid_admin_call  the arguments break a rule the API should have enforced (DETAIL says which)

begin;

-- ---------------------------------------------------------------- staff
alter table public.staff add column email text;
alter table public.staff add column active boolean not null default true;
alter table public.staff add column must_change_password boolean not null default false;
alter table public.staff add column last_seen_at timestamptz;

-- The table is empty on the shared database. If a row was ever added by hand, it takes its address from Auth.
update public.staff as s
   set email = lower(btrim(u.email))
  from auth.users as u
 where u.id = s.user_id and s.email is null;

alter table public.staff alter column email set not null;
alter table public.staff add constraint staff_email_lower_check check (email = lower(btrim(email)) and position('@' in email) > 1);
alter table public.staff add constraint staff_email_key unique (email);

comment on column public.staff.email is 'The sign-in address, lower case. The same address as the Auth user.';
comment on column public.staff.active is 'False once the person has left. An inactive person cannot sign in and every portal request refuses them.';
comment on column public.staff.must_change_password is 'True after a temporary password is set. Until it is changed, the portal answers password_change_required.';
comment on column public.staff.last_seen_at is 'The last signed-in portal request, to within five minutes.';

-- ---------------------------------------------------------------- messages
create index messages_created_at_id_idx on public.messages (created_at desc, id desc);

-- ---------------------------------------------------------------- audit_log
create table public.audit_log (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  staff_id     uuid references public.staff (id) on delete set null,
  action       text not null check (action ~ '^[a-z][a-z0-9_]{0,63}$'),
  target_type  text check (target_type ~ '^[a-z][a-z0-9_]{0,63}$'),
  target_id    uuid,
  details      jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object')
);
comment on table public.audit_log is
  'One row per action taken in the team portal. staff_id is who did it, target_type and target_id what it was done to. Never a password, a token or a cookie. Later steps add their own actions.';
comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status. Later steps add more.';
create index audit_log_staff_id_idx on public.audit_log (staff_id);
create index audit_log_target_idx on public.audit_log (target_type, target_id);
create index audit_log_created_at_idx on public.audit_log (created_at);

-- ---------------------------------------------------------------- admin_audit
create function public.admin_audit(
  p_staff_id     uuid,
  p_action       text,
  p_target_type  text,
  p_target_id    uuid,
  p_details      jsonb
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_staff_id, p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb))
  returning id;
$$;

comment on function public.admin_audit(uuid, text, text, uuid, jsonb) is
  'Adds one audit_log row. Called by /api/admin for sign-in and sign-out; the other admin_ functions write their own.';

-- ---------------------------------------------------------------- admin_seen
create function public.admin_seen(p_staff_id uuid, p_force boolean default false)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.staff
     set last_seen_at = now()
   where id = p_staff_id
     and (p_force or last_seen_at is null or last_seen_at < now() - interval '5 minutes');
$$;

comment on function public.admin_seen(uuid, boolean) is
  'Sets last_seen_at to now, at most once every five minutes unless forced (at sign-in).';

-- ---------------------------------------------------------------- admin_overview
create function public.admin_overview()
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
               'new_messages',         m.new_messages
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
                 count(*) filter (where z.status = 'new')::integer                           as new_messages
            from public.messages as z
           where z.event_id = ev.id
        ) as m
    ), '[]'::jsonb),
    'new_messages',        (select count(*) from public.messages where status = 'new'),
    'pass_emails_waiting', (select count(*) from public.registrations_without_pass_email(null::text))
  );
$$;

comment on function public.admin_overview() is
  'Every event, drafts and past ones included, with registrations, people going (adult and youth), unpaid registrations and what they owe in cents, volunteers and new messages. Also new messages overall and pass emails waiting. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_list_messages
create function public.admin_list_messages(
  p_before_created_at  timestamptz,  -- null for the first page
  p_before_id          uuid,         -- with p_before_created_at: the last message of the page before
  p_limit              integer
)
returns table (
  id          uuid,
  created_at  timestamptz,
  kind        text,
  status      text,
  from_name   text,
  from_email  text,
  from_phone  text,
  body        text,
  details     jsonb,
  event_slug  text,
  event_name  text,
  event_date  date,
  pass_code   text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.id, m.created_at, m.kind, m.status, m.from_name, m.from_email, m.from_phone, m.body, m.details,
         e.slug, e.name, e.event_date, r.pass_code
    from public.messages as m
    left join public.events as e on e.id = m.event_id
    left join public.registrations as r on r.id = m.registration_id
   where p_before_created_at is null
      or (m.created_at, m.id) < (p_before_created_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
   order by m.created_at desc, m.id desc
   limit least(greatest(coalesce(p_limit, 50), 1), 101);
$$;

comment on function public.admin_list_messages(timestamptz, uuid, integer) is
  'Messages newest first, at most 101 at a time, starting after (before_created_at, before_id). Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_set_message_status
create function public.admin_set_message_status(p_actor uuid, p_message_id uuid, p_status text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_before text;
begin
  if p_status is null or p_status not in ('new', 'read', 'done') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'status must be new, read or done';
  end if;

  select status into v_before from public.messages where id = p_message_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'message_not_found';
  end if;

  if v_before <> p_status then
    update public.messages set status = p_status where id = p_message_id;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'message_status', 'message', p_message_id, jsonb_build_object('from', v_before, 'to', p_status));
  end if;

  return jsonb_build_object('id', p_message_id, 'status', p_status, 'previous', v_before);
end;
$$;

comment on function public.admin_set_message_status(uuid, uuid, text) is
  'Sets a message to new, read or done and records the change in audit_log. Called by /api/admin only.';

-- ---------------------------------------------------------------- team changes
-- One lock for every change to the team, so the rules are checked against the team as it is, not as it was.
create function public.admin_lock_team(p_actor uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('sunset-circuit/staff', 0));
  if not exists (select 1 from public.staff where id = p_actor and role = 'owner' and active) then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;
end;
$$;

comment on function public.admin_lock_team(uuid) is
  'Takes the team lock for this transaction and checks that the actor is an active owner. Used by the admin_ team functions.';

create function public.admin_staff_json(s public.staff)
returns jsonb
language sql
immutable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.display_name, 'email', s.email, 'role', s.role, 'active', s.active,
    'must_change_password', s.must_change_password, 'last_seen_at', s.last_seen_at, 'created_at', s.created_at
  );
$$;

comment on function public.admin_staff_json(public.staff) is 'One staff row as the portal shows it.';

create function public.admin_add_staff(p_actor uuid, p_user_id uuid, p_email text, p_name text, p_role text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_email  text := lower(btrim(p_email));
  v_name   text := btrim(p_name);
  v_row    public.staff%rowtype;
  v_found  boolean;
begin
  if p_user_id is null or coalesce(v_email, '') = '' or position('@' in v_email) < 2
     or coalesce(v_name, '') = '' or char_length(v_name) > 80 or p_role is null or p_role not in ('owner', 'staff') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'user, email, a name of 1 to 80 characters and a role are required';
  end if;

  perform public.admin_lock_team(p_actor);

  select * into v_row from public.staff where user_id = p_user_id or email = v_email limit 1;
  v_found := found;

  if v_found and v_row.active then
    raise exception using errcode = 'P0001', message = 'already_on_team';
  end if;

  if v_found then
    update public.staff
       set user_id = p_user_id, email = v_email, display_name = v_name, role = p_role,
           active = true, must_change_password = true
     where id = v_row.id
    returning * into v_row;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'staff_reactivated', 'staff', v_row.id, jsonb_build_object('role', p_role, 'via', 'add'));
  else
    insert into public.staff (user_id, email, display_name, role, active, must_change_password)
    values (p_user_id, v_email, v_name, p_role, true, true)
    returning * into v_row;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'staff_added', 'staff', v_row.id, jsonb_build_object('role', p_role));
  end if;

  return jsonb_build_object('staff', public.admin_staff_json(v_row), 'reactivated', v_found);
end;
$$;

comment on function public.admin_add_staff(uuid, uuid, text, text, text) is
  'Adds a person to the team with must_change_password set, or re-activates the inactive row for that address. Called by /api/admin only, after Auth has the user and the temporary password.';

create function public.admin_update_staff(p_actor uuid, p_staff_id uuid, p_name text, p_role text, p_active boolean)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name     text := btrim(p_name);
  v_before   public.staff%rowtype;
  v_after    public.staff%rowtype;
  v_changes  jsonb := '{}'::jsonb;
  v_action   text;
begin
  if coalesce(v_name, '') = '' or char_length(v_name) > 80 or p_role is null or p_role not in ('owner', 'staff') or p_active is null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'a name of 1 to 80 characters, a role and active are required';
  end if;

  perform public.admin_lock_team(p_actor);

  select * into v_before from public.staff where id = p_staff_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'staff_not_found';
  end if;

  if p_staff_id = p_actor and (p_role <> 'owner' or not p_active) then
    raise exception using errcode = 'P0001', message = 'cannot_change_self';
  end if;

  update public.staff
     set display_name = v_name,
         role = p_role,
         active = p_active,
         -- someone coming back gets a temporary password from the API, so they must change it
         must_change_password = case when p_active and not v_before.active then true else must_change_password end
   where id = p_staff_id
  returning * into v_after;

  if not exists (select 1 from public.staff where role = 'owner' and active) then
    raise exception using errcode = 'P0001', message = 'last_owner';
  end if;

  if v_before.display_name is distinct from v_after.display_name then
    v_changes := v_changes || jsonb_build_object('name', jsonb_build_array(v_before.display_name, v_after.display_name));
  end if;
  if v_before.role is distinct from v_after.role then
    v_changes := v_changes || jsonb_build_object('role', jsonb_build_array(v_before.role, v_after.role));
  end if;
  if v_before.active is distinct from v_after.active then
    v_changes := v_changes || jsonb_build_object('active', jsonb_build_array(v_before.active, v_after.active));
  end if;

  if v_changes <> '{}'::jsonb then
    v_action := case when v_before.active and not v_after.active then 'staff_deactivated'
                     when not v_before.active and v_after.active then 'staff_reactivated'
                     else 'staff_updated' end;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, v_action, 'staff', p_staff_id, v_changes);
  end if;

  return jsonb_build_object(
    'staff',       public.admin_staff_json(v_after),
    'deactivated', v_before.active and not v_after.active,
    'reactivated', not v_before.active and v_after.active,
    'changed',     v_changes <> '{}'::jsonb
  );
end;
$$;

comment on function public.admin_update_staff(uuid, uuid, text, text, boolean) is
  'Changes a person''s name, role and active flag under the team rules. Called by /api/admin only.';

create function public.admin_reset_staff_password(p_actor uuid, p_staff_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.staff%rowtype;
begin
  perform public.admin_lock_team(p_actor);

  select * into v_row from public.staff where id = p_staff_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'staff_not_found';
  end if;
  if p_staff_id = p_actor then
    raise exception using errcode = 'P0001', message = 'cannot_change_self';
  end if;
  if not v_row.active then
    raise exception using errcode = 'P0001', message = 'inactive';
  end if;

  update public.staff set must_change_password = true where id = p_staff_id returning * into v_row;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'staff_password_reset', 'staff', p_staff_id, '{}'::jsonb);

  return jsonb_build_object('staff', public.admin_staff_json(v_row));
end;
$$;

comment on function public.admin_reset_staff_password(uuid, uuid) is
  'Records that an owner gave someone a temporary password: sets must_change_password and adds an audit row. Called by /api/admin only.';

create function public.admin_password_changed(p_staff_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.staff set must_change_password = false where id = p_staff_id;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_staff_id, 'password_changed', 'staff', p_staff_id, '{}'::jsonb);
$$;

comment on function public.admin_password_changed(uuid) is
  'Clears must_change_password after a person changes their own password, with an audit row. Called by /api/admin only.';

-- ---------------------------------------------------------------- access
alter table public.audit_log enable row level security;
-- Rows are only ever added. Supabase's default privileges give service_role everything on a new table, so take it
-- all away first and give back reading and adding.
revoke all on table public.audit_log from anon, authenticated, service_role;
grant select, insert on table public.audit_log to service_role;

-- New functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default. Take all of
-- that away and give execute to service_role alone.
revoke all on function public.admin_audit(uuid, text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_seen(uuid, boolean) from public, anon, authenticated;
revoke all on function public.admin_overview() from public, anon, authenticated;
revoke all on function public.admin_list_messages(timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_set_message_status(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_lock_team(uuid) from public, anon, authenticated;
revoke all on function public.admin_staff_json(public.staff) from public, anon, authenticated;
revoke all on function public.admin_add_staff(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_update_staff(uuid, uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function public.admin_reset_staff_password(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_password_changed(uuid) from public, anon, authenticated;

grant execute on function public.admin_audit(uuid, text, text, uuid, jsonb) to service_role;
grant execute on function public.admin_seen(uuid, boolean) to service_role;
grant execute on function public.admin_overview() to service_role;
grant execute on function public.admin_list_messages(timestamptz, uuid, integer) to service_role;
grant execute on function public.admin_set_message_status(uuid, uuid, text) to service_role;
grant execute on function public.admin_lock_team(uuid) to service_role;
grant execute on function public.admin_staff_json(public.staff) to service_role;
grant execute on function public.admin_add_staff(uuid, uuid, text, text, text) to service_role;
grant execute on function public.admin_update_staff(uuid, uuid, text, text, boolean) to service_role;
grant execute on function public.admin_reset_staff_password(uuid, uuid) to service_role;
grant execute on function public.admin_password_changed(uuid) to service_role;

commit;
