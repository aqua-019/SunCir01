-- 0005_entrants_checkin: the event screen in the portal. Who signed up, who has paid and how, who has arrived.
--
-- Additive only, in one transaction. It is applied to the shared database while production still runs the step 4
-- code, which reads registrations and entrants by named columns only, so it drops and renames nothing and leaves
-- every earlier function exactly as it was.
--
--   * registrations: paid_at (when it was marked paid), payment_note and paid_by (who marked it paid), and a check
--     that payment_method is null or one of the seven methods. Every row has a null method today.
--   * entrants: checked_in_by (who checked the person in), and seq, the order people were entered in on the sign-up
--     form. seq is an identity column: existing rows are numbered in the order they are stored, which is the order
--     register_signup inserted them, because nothing has updated an entrant until now. New rows are numbered as
--     register_signup inserts them, in sign-up order. (Physical order stops being sign-up order as soon as a row is
--     updated by a check-in or a correction, so the portal orders by seq.)
--   * Functions, all for service_role only:
--       admin_event(slug)                                    one event, its totals and every sign-up with its people
--       admin_event_totals(event_id)                         the totals alone, answered after every change
--       admin_registration_json(registration_id)             one sign-up as the portal shows it
--       admin_actor(actor, owner_only)                       checks the person acting is active (and an owner)
--       admin_checkin(actor, registration_id, entrant_ids, checked_in)          check in or undo, whole or chosen
--       admin_set_payment(actor, registration_id, status, method, note)          payment status by hand
--       admin_update_registration(actor, registration_id, email, phone, people)  owner: contact and names
--       admin_remove_registration(actor, registration_id, reason, expected)      owner: deletes it, frees the places
--
-- Each change locks the registration row first, so two phones acting on the same sign-up take turns, and each
-- answers the sign-up as it is after its turn. A change that changes nothing (a second press, or the second of two
-- phones doing the same thing) writes nothing and adds no audit row. Everything else adds one audit_log row in the
-- same transaction, with who did it. No audit row holds a name, an email address or a phone number.
--
-- The payment rules (the same as lib/admin/entrants.js, which checks first and gives the plain answer):
--   * a sign-up on a free or hosted event is 'free' and has no payment to change;
--   * 'paid' needs a method: cash, card, paypal, venmo, zelle, bitcoin or other. The note is optional, 200 characters
--     at most. paid_at and paid_by are set when it becomes paid and kept while it stays paid;
--   * 'unpaid' clears the method, the note, paid_at and paid_by;
--   * 'comp' (no charge) and 'refunded' are for owners, and so is any change to a sign-up that is comp or refunded;
--   * only a paid sign-up can be refunded. A refund keeps the method and paid_at of the payment it refunds;
--   * the amount is always the sign-up's own total_cents. There are no part payments.
--
-- The check-in rules:
--   * everyone on a sign-up (entrant_ids null) or chosen people; either can be undone;
--   * a person already checked in keeps their first time and who checked them in;
--   * check-in works whatever the payment status.
--
-- Errors are raised with SQLSTATE P0001 and a short code as the message. /api/admin turns them into HTTP answers:
--   not_on_team             the actor is not an active member of the team (any more)
--   owner_only              the change is for owners only
--   payment_owner_only      a staff member tried to change a sign-up that is comp or refunded
--   registration_not_found  no sign-up with that id (it may have been removed on another phone)
--   entrant_not_found       a person named is not on this sign-up (any more)
--   payment_free            the sign-up is free: there is no payment to change
--   not_paid                a refund of a sign-up that is not paid
--   payment_changed         a removal whose expected payment status no longer matches (DETAIL holds the status)
--   invalid_admin_call      the arguments break a rule the API should have enforced (DETAIL says which)

begin;

-- ---------------------------------------------------------------- registrations
alter table public.registrations add column paid_at timestamptz;
alter table public.registrations add column payment_note text;
alter table public.registrations add column paid_by uuid references public.staff (id) on delete set null;
create index registrations_paid_by_idx on public.registrations (paid_by);

alter table public.registrations add constraint registrations_payment_method_check
  check (payment_method is null or payment_method in ('cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other'));
alter table public.registrations add constraint registrations_payment_note_check
  check (payment_note is null or char_length(payment_note) between 1 and 200);

comment on column public.registrations.payment_method is
  'How it was paid: cash, card, paypal, venmo, zelle, bitcoin or other. Set when it is marked paid; kept by a refund; null otherwise.';
comment on column public.registrations.paid_at is 'When it was marked paid. Kept by a refund; null otherwise.';
comment on column public.registrations.payment_note is 'Optional note from the team about the payment, at most 200 characters.';
comment on column public.registrations.paid_by is 'The staff member who marked it paid. Kept by a refund; null otherwise.';

-- ---------------------------------------------------------------- entrants
alter table public.entrants add column checked_in_by uuid references public.staff (id) on delete set null;
create index entrants_checked_in_by_idx on public.entrants (checked_in_by);
alter table public.entrants add column seq bigint generated by default as identity;

comment on column public.entrants.checked_in_by is 'The staff member who checked the person in. Null when not checked in.';
comment on column public.entrants.seq is 'Order of entry: people on one sign-up are listed by seq, which is the order they were typed in.';

-- ---------------------------------------------------------------- audit_log
comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status; from step 5 payment, checkin, checkin_undo, registration_corrected, registration_removed, export. Later steps add more.';

-- ---------------------------------------------------------------- admin_actor
create function public.admin_actor(p_actor uuid, p_owner_only boolean)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_role text;
begin
  select role into v_role from public.staff where id = p_actor and active;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_on_team';
  end if;
  if p_owner_only and v_role <> 'owner' then
    raise exception using errcode = 'P0001', message = 'owner_only';
  end if;
  return v_role;
end;
$$;

comment on function public.admin_actor(uuid, boolean) is
  'Checks that the person acting is an active member of the team, and an owner when asked. Answers their role. Used by the admin_ entrant functions.';

-- ---------------------------------------------------------------- admin_registration_json
create function public.admin_registration_json(p_registration_id uuid)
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
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id',            n.id,
               'name',          n.full_name,
               'division',      n.division,
               'checked_in_at', n.checked_in_at,
               'checked_in_by', c.display_name
             ) order by n.seq, n.id)
        from public.entrants as n
        left join public.staff as c on c.id = n.checked_in_by
       where n.registration_id = r.id
    ), '[]'::jsonb)
  )
    from public.registrations as r
    left join public.staff as p on p.id = r.paid_by
   where r.id = p_registration_id;
$$;

comment on function public.admin_registration_json(uuid) is
  'One sign-up as the portal shows it: contact, consents, waiver name, total, payment and its people in sign-up order. Null when there is no such sign-up.';

-- ---------------------------------------------------------------- admin_event_totals
create function public.admin_event_totals(p_event_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'registrations',        r.registrations,
    'unpaid_registrations', r.unpaid,
    'owed_cents',           r.owed_cents,
    'people',               n.adults + n.youth,
    'adults',               n.adults,
    'youth',                n.youth,
    'checked_in',           n.checked_in,
    'capacity',             e.capacity,
    'spots_left',           case when e.capacity is null then null else greatest(e.capacity - (n.adults + n.youth), 0) end
  )
    from public.events as e
    cross join lateral (
      select count(*)::integer                                                         as registrations,
             count(*) filter (where x.payment_status = 'unpaid')::integer              as unpaid,
             coalesce(sum(x.total_cents) filter (where x.payment_status = 'unpaid'), 0)::bigint as owed_cents
        from public.registrations as x
       where x.event_id = e.id
    ) as r
    cross join lateral (
      select count(*) filter (where y.division = 'adult')::integer              as adults,
             count(*) filter (where y.division = 'youth')::integer              as youth,
             count(*) filter (where y.checked_in_at is not null)::integer       as checked_in
        from public.entrants as y
       where y.event_id = e.id
    ) as n
   where e.id = p_event_id;
$$;

comment on function public.admin_event_totals(uuid) is
  'An event''s sign-ups, people (adult and youth), people checked in, unpaid sign-ups and the cents they owe, capacity and places left.';

-- ---------------------------------------------------------------- admin_event
create function public.admin_event(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'today', (now() at time zone 'America/New_York')::date,
    'event', jsonb_build_object(
      'id', e.id, 'slug', e.slug, 'name', e.name, 'status', e.status, 'kind', e.kind,
      'event_date', e.event_date, 'checkin_time', e.checkin_time, 'start_time', e.start_time,
      'venue', e.venue, 'city', e.city, 'capacity', e.capacity,
      'fee_adult_cents', e.fee_adult_cents, 'fee_youth_cents', e.fee_youth_cents
    ),
    'totals', public.admin_event_totals(e.id),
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
  'One event (any status, drafts and past ones included), its totals and every sign-up with its people, oldest sign-up first. Null when there is no such event. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_checkin
create function public.admin_checkin(p_actor uuid, p_registration_id uuid, p_entrant_ids uuid[], p_checked_in boolean)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reg      public.registrations%rowtype;
  v_changed  uuid[];
begin
  if p_checked_in is null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'checked_in must be true or false';
  end if;
  if p_entrant_ids is not null and (cardinality(p_entrant_ids) < 1 or cardinality(p_entrant_ids) > 8
     or array_position(p_entrant_ids, null) is not null
     or cardinality(p_entrant_ids) <> (select count(distinct x) from unnest(p_entrant_ids) as x)) then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'entrant_ids must hold 1 to 8 different people';
  end if;

  perform public.admin_actor(p_actor, false);

  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'registration_not_found';
  end if;

  if p_entrant_ids is not null and exists (
    select 1 from unnest(p_entrant_ids) as t(id)
     where not exists (select 1 from public.entrants as n where n.id = t.id and n.registration_id = v_reg.id)
  ) then
    raise exception using errcode = 'P0001', message = 'entrant_not_found';
  end if;

  if p_checked_in then
    -- Only people not yet checked in: anyone already in keeps their first time and who checked them in.
    with changed as (
      update public.entrants
         set checked_in_at = now(), checked_in_by = p_actor
       where registration_id = v_reg.id
         and checked_in_at is null
         and (p_entrant_ids is null or id = any (p_entrant_ids))
      returning id
    )
    select coalesce(array_agg(id), '{}'::uuid[]) into v_changed from changed;
  else
    with changed as (
      update public.entrants
         set checked_in_at = null, checked_in_by = null
       where registration_id = v_reg.id
         and checked_in_at is not null
         and (p_entrant_ids is null or id = any (p_entrant_ids))
      returning id
    )
    select coalesce(array_agg(id), '{}'::uuid[]) into v_changed from changed;
  end if;

  if cardinality(v_changed) > 0 then
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, case when p_checked_in then 'checkin' else 'checkin_undo' end, 'registration', v_reg.id,
            jsonb_build_object('event_id', v_reg.event_id, 'people', cardinality(v_changed),
                               'entrant_ids', to_jsonb(v_changed), 'whole_signup', p_entrant_ids is null));
  end if;

  return jsonb_build_object(
    'changed',      cardinality(v_changed),
    'registration', public.admin_registration_json(v_reg.id),
    'totals',       public.admin_event_totals(v_reg.event_id)
  );
end;
$$;

comment on function public.admin_checkin(uuid, uuid, uuid[], boolean) is
  'Checks in (or undoes the check-in of) everyone on a sign-up, or the people named. A person already in keeps their first time. Adds an audit row when anything changed. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_set_payment
create function public.admin_set_payment(p_actor uuid, p_registration_id uuid, p_status text, p_method text, p_note text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_note     text := nullif(btrim(p_note), '');
  v_role     text;
  v_reg      public.registrations%rowtype;
  v_method   text;
  v_paid_at  timestamptz;
  v_paid_by  uuid;
  v_new_note text;
  v_changed  boolean;
begin
  if p_status is null or p_status not in ('unpaid', 'paid', 'comp', 'refunded') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'status must be unpaid, paid, comp or refunded';
  end if;
  if p_status = 'paid' and (p_method is null or p_method not in ('cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other')) then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'paid needs a method';
  end if;
  if p_status <> 'paid' and p_method is not null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'only paid takes a method';
  end if;
  if p_status = 'unpaid' and v_note is not null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'unpaid takes no note';
  end if;
  if char_length(v_note) > 200 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'the note is over 200 characters';
  end if;

  v_role := public.admin_actor(p_actor, false);

  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'registration_not_found';
  end if;

  if v_reg.payment_status = 'free' then
    raise exception using errcode = 'P0001', message = 'payment_free';
  end if;
  if v_role <> 'owner' and p_status in ('comp', 'refunded') then
    raise exception using errcode = 'P0001', message = 'owner_only';
  end if;
  if v_role <> 'owner' and v_reg.payment_status in ('comp', 'refunded') then
    raise exception using errcode = 'P0001', message = 'payment_owner_only';
  end if;
  if p_status = 'refunded' and v_reg.payment_status not in ('paid', 'refunded') then
    raise exception using errcode = 'P0001', message = 'not_paid';
  end if;

  if p_status = 'paid' then
    v_method := p_method;
    v_new_note := v_note;
    if v_reg.payment_status = 'paid' then
      v_paid_at := v_reg.paid_at;
      v_paid_by := v_reg.paid_by;
    else
      v_paid_at := now();
      v_paid_by := p_actor;
    end if;
  elsif p_status = 'refunded' then
    v_method := v_reg.payment_method;
    v_paid_at := v_reg.paid_at;
    v_paid_by := v_reg.paid_by;
    v_new_note := coalesce(v_note, v_reg.payment_note);
  elsif p_status = 'comp' then
    v_new_note := v_note;
  end if;
  -- unpaid: method, note, paid_at and paid_by all stay null

  v_changed := (v_reg.payment_status, v_reg.payment_method, v_reg.payment_note, v_reg.paid_at, v_reg.paid_by)
               is distinct from (p_status, v_method, v_new_note, v_paid_at, v_paid_by);

  if v_changed then
    update public.registrations
       set payment_status = p_status, payment_method = v_method, payment_note = v_new_note,
           paid_at = v_paid_at, paid_by = v_paid_by
     where id = v_reg.id;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'payment', 'registration', v_reg.id,
            jsonb_build_object('event_id', v_reg.event_id, 'from', v_reg.payment_status, 'to', p_status,
                               'method', v_method, 'previous_method', v_reg.payment_method,
                               'note_changed', v_reg.payment_note is distinct from v_new_note,
                               'total_cents', v_reg.total_cents));
  end if;

  return jsonb_build_object(
    'changed',      v_changed,
    'registration', public.admin_registration_json(v_reg.id),
    'totals',       public.admin_event_totals(v_reg.event_id)
  );
end;
$$;

comment on function public.admin_set_payment(uuid, uuid, text, text, text) is
  'Sets a sign-up''s payment status by hand under the payment rules in 0005_entrants_checkin.sql. Adds an audit row when anything changed. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_update_registration
create function public.admin_update_registration(
  p_actor            uuid,
  p_registration_id  uuid,
  p_contact_email    text,
  p_contact_phone    text,   -- null or empty for none
  p_people           jsonb   -- [{ "id": "<entrant id>", "name": "Ana Ruiz" }, ...]: names only, for people already on it
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_email          text := btrim(p_contact_email);
  v_phone          text := nullif(btrim(p_contact_phone), '');
  v_reg            public.registrations%rowtype;
  v_names_changed  integer := 0;
  v_email_changed  boolean;
  v_phone_changed  boolean;
begin
  if coalesce(v_email, '') = '' or position('@' in v_email) < 2 or char_length(v_email) > 254 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'an email address is required';
  end if;
  if char_length(v_phone) > 30 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'the phone is over 30 characters';
  end if;
  if jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people) > 8 then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'people must be an array of at most 8';
  end if;
  if exists (select 1 from jsonb_array_elements(p_people) as e
              where jsonb_typeof(e -> 'id') is distinct from 'string'
                 or (e ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                 or jsonb_typeof(e -> 'name') is distinct from 'string'
                 or btrim(e ->> 'name') = ''
                 or char_length(btrim(e ->> 'name')) > 80
                 or e ? 'division') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'every person needs an id and a name of 1 to 80 characters, and nothing else';
  end if;
  if (select count(*) from jsonb_array_elements(p_people)) <> (select count(distinct lower(e ->> 'id')) from jsonb_array_elements(p_people) as e) then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'a person is named twice';
  end if;

  perform public.admin_actor(p_actor, true);

  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'registration_not_found';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_people) as e
     where not exists (select 1 from public.entrants as n where n.id = (e ->> 'id')::uuid and n.registration_id = v_reg.id)
  ) then
    raise exception using errcode = 'P0001', message = 'entrant_not_found';
  end if;

  v_email_changed := v_reg.contact_email is distinct from v_email;
  v_phone_changed := v_reg.contact_phone is distinct from v_phone;
  if v_email_changed or v_phone_changed then
    update public.registrations set contact_email = v_email, contact_phone = v_phone where id = v_reg.id;
  end if;

  with changed as (
    update public.entrants as n
       set full_name = btrim(e ->> 'name')
      from jsonb_array_elements(p_people) as e
     where n.id = (e ->> 'id')::uuid
       and n.registration_id = v_reg.id
       and n.full_name is distinct from btrim(e ->> 'name')
    returning n.id
  )
  select count(*) into v_names_changed from changed;

  if v_email_changed or v_phone_changed or v_names_changed > 0 then
    -- What changed, never the old or new values: the audit log keeps no names or contact details.
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'registration_corrected', 'registration', v_reg.id,
            jsonb_build_object('event_id', v_reg.event_id, 'email_changed', v_email_changed,
                               'phone_changed', v_phone_changed, 'names_changed', v_names_changed));
  end if;

  return jsonb_build_object(
    'changed',      v_email_changed or v_phone_changed or v_names_changed > 0,
    'registration', public.admin_registration_json(v_reg.id),
    'totals',       public.admin_event_totals(v_reg.event_id)
  );
end;
$$;

comment on function public.admin_update_registration(uuid, uuid, text, text, jsonb) is
  'Owner only: corrects a sign-up''s contact email and phone and its people''s names. Never adult or youth, and never adds or removes people, since those change the fee. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_remove_registration
create function public.admin_remove_registration(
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

  -- Its people go with it (entrants cascade). Messages and email records that pointed at it keep their rows and
  -- lose the link (on delete set null).
  delete from public.registrations where id = v_reg.id;

  -- The pass code, the counts, the money and the reason. No names and no contact details.
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'registration_removed', 'registration', v_reg.id,
          jsonb_build_object('event_id', v_reg.event_id, 'event', v_slug, 'pass_code', v_reg.pass_code,
                             'adults', v_adults, 'youth', v_youth, 'checked_in', v_checked_in,
                             'total_cents', v_reg.total_cents, 'payment_status', v_reg.payment_status,
                             'payment_method', v_reg.payment_method, 'reason', v_reason));

  return jsonb_build_object(
    'removed', jsonb_build_object('id', v_reg.id, 'pass_code', v_reg.pass_code),
    'totals',  public.admin_event_totals(v_reg.event_id)
  );
end;
$$;

comment on function public.admin_remove_registration(uuid, uuid, text, text) is
  'Owner only: deletes a sign-up and its people, which frees their places, and keeps an audit row with the pass code, counts, total, payment status and reason. Called by /api/admin only.';

-- ---------------------------------------------------------------- access
-- New functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default. Take all of
-- that away and give execute to service_role alone.
revoke all on function public.admin_actor(uuid, boolean) from public, anon, authenticated;
revoke all on function public.admin_registration_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_event_totals(uuid) from public, anon, authenticated;
revoke all on function public.admin_event(text) from public, anon, authenticated;
revoke all on function public.admin_checkin(uuid, uuid, uuid[], boolean) from public, anon, authenticated;
revoke all on function public.admin_set_payment(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_update_registration(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.admin_remove_registration(uuid, uuid, text, text) from public, anon, authenticated;

grant execute on function public.admin_actor(uuid, boolean) to service_role;
grant execute on function public.admin_registration_json(uuid) to service_role;
grant execute on function public.admin_event_totals(uuid) to service_role;
grant execute on function public.admin_event(text) to service_role;
grant execute on function public.admin_checkin(uuid, uuid, uuid[], boolean) to service_role;
grant execute on function public.admin_set_payment(uuid, uuid, text, text, text) to service_role;
grant execute on function public.admin_update_registration(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.admin_remove_registration(uuid, uuid, text, text) to service_role;

commit;
