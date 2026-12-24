-- 0020_payments_record: one record of every payment and every refund, by every way of paying (step 49).
--
-- Until now cash, card, Venmo, Zelle and Bitcoin were only a word on a sign-up: when it changed, what was there was gone.
-- payment_entries keeps what happened. A row is added and never changed or deleted: a trigger refuses both, and lets one
-- thing through, the database itself setting registration_id or event_id to null when a sign-up or an event is removed.
--
-- Additive, in one transaction. Safe to apply while production runs the code from before step 49: the five functions
-- replaced keep their names, their arguments and what they answer (admin_numbers_payments only gains rows, below). Until
-- it is applied, Payments answers 503 payments_not_ready and everything else works as before.
--
-- How the rows add up. A payment adds; a refund and a correction take away; amount_cents is always above zero.
--   * corrects is the payment a correction takes back, and also the payment a refund gives back, so what is left of a
--     payment is its amount less the rows that name it. A sign-up has at most one payment with anything left.
--   * A sign-up that is paid adds up to its total_cents, less what PayPal gave back in part. Any other adds up to 0.
--   * created_at is the clock's time after the sign-up's row was locked, so it gives the order things were written in;
--     happened_at is when the money moved.
--
-- What writes a row, in the transaction that changes the sign-up:
--   admin_set_payment    to paid: a payment. To refunded: a refund of what is left. To unpaid or comp: a correction of what
--                        is left. Paid another way: a correction and a new payment. The note alone: nothing, for no money
--                        moved. A sign-up already comp, refunded or unpaid has nothing left, so nothing goes back.
--   admin_add_walk_up    a payment, when it is paid at the door
--   pay_capture_record   a payment, when it marks the sign-up paid, or when the sign-up is gone (signup_removed). Captured
--                        and given back before we heard of it: a payment and its refund.
--   pay_refund_record    a refund for its own amount, never more than is left. A capture the sign-up did not owe
--                        (already_paid, amount_mismatch) waits for an owner and is not in the record; its full refund
--                        writes both, so the record has it once it is settled.
--   admin_remove_registration writes nothing: the entries stay, with the pass code.
-- A sandbox payment is never in the record, nor is a refund or a correction of one.
--
-- Replaced besides those four:
--   admin_numbers_payments   its rows are the sign-ups as they stand, so they could not agree with a record that keeps the
--                        money of a removed sign-up. It gains three kinds: part_refunded (what PayPal gave back in part,
--                        below zero), removed (money kept from sign-ups removed since) and test (paid in the sandbox: no
--                        money, 0 cents). at_checkin, online, part_refunded and removed add up to the record.
--
-- New functions, for service_role only:
--   payment_entries_keep()                           the trigger
--   payment_entry_in, payment_entry_back             the only two that add a row
--   payment_entry_left, payment_entry_standing       what is left of a payment, and a sign-up's payment that stands
--   payment_entry_json(entry)                        one entry as the portal shows it
--   admin_payment_entries(method, event, when, before, limit)   the list, its total and its parts by method (owners)
--   admin_payment_receipt(entry)                     every entry of that entry's sign-up, in order (owners)
--   admin_registration_entries(slug, registration)   each sign-up's entries, for the sign-up itself (owners and staff)
--   admin_unpaid_signups(limit)                      who still owes, to record a payment for (owners)
--
-- The start rows, at the end: what is already paid or refunded. The same select run again adds nothing.
--
-- Errors, raised as in 0005 (SQLSTATE P0001, a short code as the message):
--   payment_entry_fixed      someone tried to change or delete an entry

begin;

-- ---------------------------------------------------------------- payment_entries
-- The staff member, the PayPal payment and the payment taken back are kept by plain references: none of them is ever
-- deleted (the portal turns a team member off, and has no delete on payments), and a row here could not follow if one was.
create table public.payment_entries (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  happened_at      timestamptz not null,
  kind             text not null check (kind in ('payment', 'refund', 'correction')),
  method           text not null check (method in ('cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other')),
  amount_cents     integer not null check (amount_cents > 0),
  registration_id  uuid references public.registrations (id) on delete set null,
  event_id         uuid references public.events (id) on delete set null,
  pass_code        text not null,
  recorded_by      uuid references public.staff (id),
  source           text not null check (source in ('team', 'paypal', 'bitcoin', 'start')),
  payment_id       uuid references public.payments (id),
  corrects         uuid references public.payment_entries (id),
  note             text check (char_length(note) between 1 and 200),
  check ((kind = 'payment') = (corrects is null)),
  check (source not in ('paypal', 'bitcoin') or recorded_by is null)
);
create index payment_entries_registration_id_idx on public.payment_entries (registration_id);
create index payment_entries_event_id_idx on public.payment_entries (event_id);
create index payment_entries_recorded_by_idx on public.payment_entries (recorded_by);
create index payment_entries_payment_id_idx on public.payment_entries (payment_id);
create index payment_entries_corrects_idx on public.payment_entries (corrects);
create index payment_entries_happened_at_idx on public.payment_entries (happened_at desc);
create index payment_entries_method_idx on public.payment_entries (method);
create index payment_entries_pass_code_idx on public.payment_entries (pass_code);

comment on table public.payment_entries is
  'The payments record (step 49): every payment, refund and correction, by every way of paying. Rows are added and never changed or deleted. No name, email or phone: a name is read from the sign-up when the list is shown.';
comment on column public.payment_entries.created_at is 'When the row was written, by the clock: the order of the entries of one sign-up.';
comment on column public.payment_entries.happened_at is 'When the money moved: now, or PayPal''s capture time.';
comment on column public.payment_entries.kind is 'payment adds; refund and correction take away.';
comment on column public.payment_entries.amount_cents is 'Always above zero: kind says which way it goes.';
comment on column public.payment_entries.pass_code is 'A copy of the sign-up''s pass code, kept if the sign-up is removed.';
comment on column public.payment_entries.recorded_by is 'The staff member, or null when PayPal or the Bitcoin service did it.';
comment on column public.payment_entries.source is 'team, paypal, bitcoin, or start: the rows 0020 made from what was already paid.';
comment on column public.payment_entries.payment_id is 'The PayPal payment, for an entry of one.';
comment on column public.payment_entries.corrects is 'The payment a correction takes back, or a refund gives back. Null for a payment.';

-- ---------------------------------------------------------------- payment_entries_keep
create function public.payment_entries_keep()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- The database's own "on delete set null" is a statement inside another trigger, so its depth is above 1. An update
  -- anybody writes is at 1, whatever it sets.
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1
     and (new.registration_id is null or new.registration_id = old.registration_id)
     and (new.event_id is null or new.event_id = old.event_id)
     and to_jsonb(new) - 'registration_id' - 'event_id' = to_jsonb(old) - 'registration_id' - 'event_id' then
    return new;
  end if;
  raise exception using errcode = 'P0001', message = 'payment_entry_fixed',
    detail = 'the payments record is only added to';
end;
$$;
comment on function public.payment_entries_keep() is
  'Refuses every change and every delete in payment_entries, but the database setting registration_id or event_id to null when a sign-up or an event is removed.';
create trigger payment_entries_keep before update or delete on public.payment_entries
  for each row execute function public.payment_entries_keep();

-- ---------------------------------------------------------------- payment_entry_in, payment_entry_back
create function public.payment_entry_in(
  p_method           text,
  p_amount_cents     integer,
  p_registration_id  uuid,         -- null when the sign-up is gone
  p_event_id         uuid,
  p_pass_code        text,
  p_happened_at      timestamptz,
  p_recorded_by      uuid,         -- null for PayPal
  p_source           text,
  p_payment_id       uuid,         -- PayPal's payment, or null
  p_note             text
)
returns uuid
language sql
volatile
security invoker
set search_path = ''
as $$
  insert into public.payment_entries (created_at, happened_at, kind, method, amount_cents, registration_id, event_id,
                                      pass_code, recorded_by, source, payment_id, note)
  values (clock_timestamp(), p_happened_at, 'payment', p_method, p_amount_cents, p_registration_id, p_event_id,
          p_pass_code, p_recorded_by, p_source, p_payment_id, p_note)
  returning id;
$$;
comment on function public.payment_entry_in(text, integer, uuid, uuid, text, timestamptz, uuid, text, uuid, text) is
  'Adds a payment to the record. Called by the functions that change a sign-up''s payment, with its row locked.';

create function public.payment_entry_back(
  p_kind          text,         -- refund or correction
  p_entry         uuid,         -- the payment it takes from
  p_amount_cents  integer,
  p_happened_at   timestamptz,
  p_recorded_by   uuid,
  p_source        text,
  p_note          text
)
returns uuid
language sql
volatile
security invoker
set search_path = ''
as $$
  insert into public.payment_entries (created_at, happened_at, kind, method, amount_cents, registration_id, event_id,
                                      pass_code, recorded_by, source, payment_id, corrects, note)
  select clock_timestamp(), p_happened_at, p_kind, e.method, p_amount_cents, e.registration_id, e.event_id,
         e.pass_code, p_recorded_by, p_source, e.payment_id, e.id, p_note
    from public.payment_entries as e
   where e.id = p_entry and e.kind = 'payment'
  returning id;
$$;
comment on function public.payment_entry_back(text, uuid, integer, timestamptz, uuid, text, text) is
  'Adds a refund or a correction of one payment to the record, with that payment''s method, sign-up and event.';

-- ---------------------------------------------------------------- payment_entry_left, payment_entry_standing
create function public.payment_entry_left(p_entry uuid)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select (e.amount_cents - coalesce((select sum(b.amount_cents) from public.payment_entries as b where b.corrects = e.id), 0))::integer
    from public.payment_entries as e
   where e.id = p_entry;
$$;
comment on function public.payment_entry_left(uuid) is 'What is left of a payment: its amount less what was refunded or taken back.';

create function public.payment_entry_standing(p_registration_id uuid)
returns table (id uuid, method text, left_cents integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select x.id, x.method, x.left_cents
    from (select e.id, e.method, e.created_at, public.payment_entry_left(e.id) as left_cents
            from public.payment_entries as e
           where e.registration_id = p_registration_id and e.kind = 'payment') as x
   where x.left_cents > 0
   order by x.created_at desc
   limit 1;
$$;
comment on function public.payment_entry_standing(uuid) is
  'The sign-up''s payment that still stands, with what is left of it. None when it is unpaid, comp or refunded, or was paid in the sandbox.';

-- ---------------------------------------------------------------- the four that write into the record
-- Each as it was, with the lines marked 0020 added. What they answer is built after those lines from the same rows as
-- before, so it is the same.
create or replace function public.admin_set_payment(p_actor uuid, p_registration_id uuid, p_status text, p_method text, p_note text)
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
  v_ref      text;
  v_changed  boolean;
  v_entry    record;  -- 0020: the payment that stands in the record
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
  if v_role <> 'owner' and v_reg.payment_ref is not null and v_reg.payment_method = 'paypal' then
    raise exception using errcode = 'P0001', message = 'payment_online';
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
    v_ref := case when v_reg.payment_status = 'paid' and p_method = 'paypal' then v_reg.payment_ref end;
  elsif p_status = 'refunded' then
    v_method := v_reg.payment_method;
    v_paid_at := v_reg.paid_at;
    v_paid_by := v_reg.paid_by;
    v_new_note := coalesce(v_note, v_reg.payment_note);
    v_ref := v_reg.payment_ref;
  elsif p_status = 'comp' then
    v_new_note := v_note;
  end if;
  -- unpaid: method, note, paid_at, paid_by and payment_ref all stay null

  v_changed := (v_reg.payment_status, v_reg.payment_method, v_reg.payment_note, v_reg.paid_at, v_reg.paid_by, v_reg.payment_ref)
               is distinct from (p_status, v_method, v_new_note, v_paid_at, v_paid_by, v_ref);

  if v_changed then
    update public.registrations
       set payment_status = p_status, payment_method = v_method, payment_note = v_new_note,
           paid_at = v_paid_at, paid_by = v_paid_by, payment_ref = v_ref
     where id = v_reg.id;
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (p_actor, 'payment', 'registration', v_reg.id,
            jsonb_build_object('event_id', v_reg.event_id, 'from', v_reg.payment_status, 'to', p_status,
                               'method', v_method, 'previous_method', v_reg.payment_method,
                               'note_changed', v_reg.payment_note is distinct from v_new_note,
                               'total_cents', v_reg.total_cents,
                               'was_paid_online', v_reg.payment_ref is not null, 'paid_online', v_ref is not null));

    -- 0020: the record. What stands goes back when it is refunded, undone, made comp, or paid another way; and paid, or
    -- paid another way, is a new entry. A change of the note alone moves no money.
    select * into v_entry from public.payment_entry_standing(v_reg.id);
    if v_entry.id is not null and (p_status <> 'paid' or v_entry.method <> p_method) then
      perform public.payment_entry_back(case when p_status = 'refunded' then 'refund' else 'correction' end,
                                        v_entry.id, v_entry.left_cents, now(), p_actor, 'team', v_note);
    end if;
    if p_status = 'paid' and (v_reg.payment_status <> 'paid' or v_reg.payment_method is distinct from p_method) then
      perform public.payment_entry_in(p_method, v_reg.total_cents, v_reg.id, v_reg.event_id, v_reg.pass_code, now(),
                                      p_actor, 'team', null, v_note);
    end if;
  end if;

  return jsonb_build_object(
    'changed',      v_changed,
    'registration', public.admin_registration_json(v_reg.id),
    'totals',       public.admin_event_totals(v_reg.event_id)
  );
end;
$$;

create or replace function public.admin_add_walk_up(
  p_actor               uuid,
  p_request_id          uuid,
  p_event_slug          text,
  p_entrants            jsonb,    -- as register_signup_v2: [{ "full_name", "division", "answers" }, ...]
  p_contact_email       text,
  p_contact_phone       text,     -- null when not given
  p_news_opt_in         boolean,
  p_waiver_signed_name  text,
  p_guardian_confirmed  boolean,
  p_photo_permission    boolean,
  p_pass_code           text,     -- made by the API
  p_total_cents         integer,  -- worked out by the API from the event row; checked again by register_signup_v2
  p_payment_status      text,     -- 'free' or 'unpaid', as register_signup_v2
  p_answers             jsonb,
  p_form_version        integer,
  p_waiver              jsonb,    -- { sha256, title, text, full }
  p_paid_method         text,     -- how it was paid at the door, or null (pays later, or free)
  p_check_in            boolean   -- check every person in now
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_signup    jsonb;
  v_reg       public.registrations%rowtype;
  v_in        integer := 0;
  v_people    integer;
  v_adults    integer;
  v_youth     integer;
begin
  if p_check_in is null then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'check_in must be true or false';
  end if;
  if p_paid_method is not null and p_paid_method not in ('cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other') then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'method must be cash, card, paypal, venmo, zelle, bitcoin or other';
  end if;
  if p_paid_method is not null and p_payment_status is distinct from 'unpaid' then
    raise exception using errcode = 'P0001', message = 'invalid_admin_call', detail = 'only a sign-up with something to pay takes a method';
  end if;

  perform public.admin_actor(p_actor, false);

  -- The sign-up, as the public form saves it: the event row is locked until this transaction ends.
  v_signup := public.register_signup_v2(
    p_request_id, p_event_slug, p_entrants, p_contact_email, p_contact_phone, p_news_opt_in,
    p_waiver_signed_name, p_guardian_confirmed, p_photo_permission, null, p_pass_code,
    p_total_cents, p_payment_status, p_answers, p_form_version, p_waiver);

  select * into v_reg from public.registrations where id = (v_signup ->> 'registration_id')::uuid for update;

  if (v_signup ->> 'replayed')::boolean then
    -- The same request again: the first walk-up's answer. A request_id the public form used is not a walk-up's.
    if not v_reg.walk_up then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    return jsonb_build_object(
      'registration_id', v_reg.id,
      'replayed',        true,
      'pass_code',       v_reg.pass_code,
      'registration',    public.admin_registration_json(v_reg.id),
      'totals',          public.admin_event_totals(v_reg.event_id)
    );
  end if;

  update public.registrations
     set walk_up = true,
         payment_status = case when p_paid_method is null then payment_status else 'paid' end,
         payment_method = p_paid_method,
         paid_at        = case when p_paid_method is null then null else now() end,
         paid_by        = case when p_paid_method is null then null else p_actor end
   where id = v_reg.id;
  if p_paid_method is not null then
    -- 0020: the record
    perform public.payment_entry_in(p_paid_method, v_reg.total_cents, v_reg.id, v_reg.event_id, v_reg.pass_code, now(),
                                    p_actor, 'team', null, null);
  end if;

  if p_check_in then
    update public.entrants
       set checked_in_at = now(), checked_in_by = p_actor
     where registration_id = v_reg.id and checked_in_at is null;
    get diagnostics v_in = row_count;
  end if;

  v_people := (v_signup ->> 'people')::integer;
  v_adults := (v_signup ->> 'adults')::integer;
  v_youth  := (v_signup ->> 'youth')::integer;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'walk_up_added', 'registration', v_reg.id,
          jsonb_build_object('event_id', v_reg.event_id, 'people', v_people, 'adults', v_adults, 'youth', v_youth,
                             'total_cents', v_reg.total_cents,
                             'paid_cents', case when p_paid_method is null then 0 else v_reg.total_cents end,
                             'checked_in', v_in));

  return jsonb_build_object(
    'registration_id', v_reg.id,
    'replayed',        false,
    'pass_code',       v_reg.pass_code,
    'registration',    public.admin_registration_json(v_reg.id),
    'totals',          public.admin_event_totals(v_reg.event_id)
  );
end;
$$;

create or replace function public.pay_capture_record(
  p_order_id        text,
  p_capture_id      text,
  p_capture_status  text,         -- PayPal's capture status: COMPLETED, PENDING, DECLINED, FAILED, REFUNDED, ...
  p_amount_cents    integer,      -- what PayPal says it captured
  p_currency        text,
  p_fee_cents       integer,      -- PayPal's fee, or null
  p_captured_at     timestamptz,  -- PayPal's create_time for the capture, or null for now
  p_environment     text,
  p_source          text          -- return (the pay page), webhook, or start (an order found approved)
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rid      uuid;
  v_reg      public.registrations%rowtype;
  v_pay      public.payments%rowtype;
  v_status   text := upper(coalesce(p_capture_status, ''));
  v_at       timestamptz := coalesce(p_captured_at, now());
  v_flag     text;
  v_outcome  text;
  v_action   text;
  v_in       boolean := false;  -- 0020: whether this capture goes into the record
  v_entry    uuid;
begin
  if p_capture_id is null or p_capture_id !~ '^[A-Z0-9]{1,36}$' then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'not a capture id';
  end if;
  if p_source is null or p_source not in ('return', 'webhook', 'start') then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'source must be return, webhook or start';
  end if;

  -- The sign-up's row first, then the payment's: the order a removal takes them in.
  select registration_id into v_rid from public.payments where order_id = p_order_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'order_not_found';
  end if;
  if v_rid is not null then
    select * into v_reg from public.registrations where id = v_rid for update;
  end if;
  select * into v_pay from public.payments where order_id = p_order_id for update;
  if v_pay.registration_id is null then
    v_reg := null; -- removed meanwhile
  end if;
  if v_pay.environment <> p_environment then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'wrong environment';
  end if;

  -- One capture per order. The same capture again (the pay page and the webhook both report it) changes nothing,
  -- except a pending capture that has now completed.
  if v_pay.capture_id is not null and v_pay.capture_id <> p_capture_id then
    return jsonb_build_object('changed', false, 'outcome', 'other_capture', 'payment_id', v_pay.id,
                              'info', case when v_reg.id is null then null else public.pay_info_json(v_reg.id) end);
  end if;
  if v_pay.capture_id = p_capture_id and not (v_pay.status = 'pending' and v_status in ('COMPLETED', 'DECLINED', 'FAILED')) then
    v_outcome := case
      when v_pay.flag_reason in ('sandbox_real_signup') then 'test'
      when v_pay.flag_reason is not null and v_pay.flag_reason in ('amount_mismatch', 'already_paid', 'signup_removed') then 'flagged'
      when v_pay.status = 'pending' then 'pending'
      when v_pay.status = 'declined' then 'declined'
      else 'paid' end;
    return jsonb_build_object('changed', false, 'outcome', v_outcome, 'flag', v_pay.flag_reason, 'payment_id', v_pay.id,
                              'info', case when v_reg.id is null then null else public.pay_info_json(v_reg.id) end);
  end if;

  if v_status = 'COMPLETED' then
    update public.payments
       set capture_id = p_capture_id, status = 'completed', captured_cents = p_amount_cents,
           captured_currency = p_currency, fee_cents = p_fee_cents, captured_at = v_at, updated_at = now()
     where id = v_pay.id;

    v_flag := case
      when v_reg.id is null then 'signup_removed'
      when p_environment = 'sandbox' and not public.email_is_reserved(v_reg.contact_email) then 'sandbox_real_signup'
      when coalesce(p_currency, '') <> 'USD' or p_amount_cents is distinct from v_reg.total_cents
           or p_amount_cents is distinct from v_pay.amount_cents then 'amount_mismatch'
      when v_reg.payment_status = 'paid' and v_reg.payment_ref = p_capture_id then null
      when v_reg.payment_status <> 'unpaid' then 'already_paid'
    end;

    if v_flag is null then
      if not (v_reg.payment_status = 'paid' and v_reg.payment_ref = p_capture_id) then
        update public.registrations
           set payment_status = 'paid', payment_method = 'paypal', paid_at = v_at, paid_by = null,
               payment_note = null, payment_ref = p_capture_id
         where id = v_reg.id;
        v_in := true;
      end if;
      v_outcome := 'paid';
      v_action := 'payment_captured';
    else
      update public.payments set flag_reason = v_flag, flagged_at = now(), flag_resolved_at = null, flag_resolved_by = null
       where id = v_pay.id;
      v_outcome := case when v_flag = 'sandbox_real_signup' then 'test' else 'flagged' end;
      v_action := 'payment_flagged';
      -- 0020: money for a sign-up that is gone is in the record; money a sign-up does not owe waits for an owner.
      v_in := v_flag = 'signup_removed';
    end if;

  elsif v_status = 'PENDING' then
    update public.payments
       set capture_id = p_capture_id, status = 'pending', captured_cents = p_amount_cents,
           captured_currency = p_currency, fee_cents = p_fee_cents, captured_at = v_at, updated_at = now()
     where id = v_pay.id;
    v_outcome := 'pending';
    v_action := 'payment_pending';

  elsif v_status in ('DECLINED', 'FAILED') then
    update public.payments
       set capture_id = p_capture_id, status = 'declined', updated_at = now()
     where id = v_pay.id;
    v_outcome := 'declined';
    v_action := 'payment_declined';

  elsif v_status in ('REFUNDED', 'PARTIALLY_REFUNDED') then
    -- Captured and refunded before we heard of it (a late webhook). The money went back: record it, mark nothing.
    update public.payments
       set capture_id = p_capture_id, status = lower(v_status), captured_cents = p_amount_cents,
           captured_currency = p_currency, fee_cents = p_fee_cents, captured_at = v_at, updated_at = now(),
           refunded_at = now(),
           refunded_cents = case when v_status = 'REFUNDED' then coalesce(p_amount_cents, 0) else refunded_cents end,
           flag_reason = case when v_status = 'PARTIALLY_REFUNDED' then 'partial_refund' else flag_reason end,
           flagged_at = case when v_status = 'PARTIALLY_REFUNDED' then now() else flagged_at end
     where id = v_pay.id;
    v_outcome := case when v_status = 'REFUNDED' then 'refunded' else 'flagged' end;
    v_flag := case when v_status = 'PARTIALLY_REFUNDED' then 'partial_refund' end;
    v_action := case when v_status = 'REFUNDED' then 'payment_refunded' else 'payment_flagged' end;
    v_in := v_status = 'REFUNDED' or v_reg.id is null;

  else
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'unknown capture status';
  end if;

  -- 0020: the record, in dollars only, and never a sandbox payment. Captured and given back before we heard of it: both.
  if v_in and p_environment = 'live' and p_currency = 'USD' and p_amount_cents > 0 then
    v_entry := public.payment_entry_in('paypal', p_amount_cents, v_reg.id, v_pay.event_id, v_pay.pass_code, v_at,
                                       null, 'paypal', v_pay.id, null);
    if v_status = 'REFUNDED' then
      perform public.payment_entry_back('refund', v_entry, p_amount_cents, now(), null, 'paypal', null);
    end if;
  end if;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (null, v_action, 'payment', v_pay.id,
          jsonb_build_object('registration_id', v_pay.registration_id, 'event_id', v_pay.event_id,
                             'pass_code', v_pay.pass_code, 'order_id', v_pay.order_id, 'capture_id', p_capture_id,
                             'environment', p_environment, 'status', lower(v_status), 'amount_cents', p_amount_cents,
                             'currency', p_currency, 'fee_cents', p_fee_cents, 'source', p_source,
                             'marked_paid', v_outcome = 'paid', 'reason', v_flag));

  return jsonb_build_object('changed', true, 'outcome', v_outcome, 'flag', v_flag, 'payment_id', v_pay.id,
                            'info', case when v_reg.id is null then null else public.pay_info_json(v_reg.id) end);
end;
$$;

create or replace function public.pay_refund_record(
  p_capture_id             text,
  p_refund_cents           integer,  -- this refund
  p_total_refunded_cents   integer,  -- refunded from the capture so far, as PayPal reports it, or null if not given
  p_currency               text,
  p_environment            text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rid    uuid;
  v_reg    public.registrations%rowtype;
  v_pay    public.payments%rowtype;
  v_total  integer;
  v_full   boolean;
  v_signup boolean := false;
  v_flag   text;
  v_entry  uuid;     -- 0020: this capture's payment in the record, and what is left of it
  v_left   integer;
begin
  select registration_id into v_rid from public.payments where capture_id = p_capture_id and environment = p_environment;
  if not found then
    return jsonb_build_object('changed', false, 'outcome', 'not_ours');
  end if;
  if v_rid is not null then
    select * into v_reg from public.registrations where id = v_rid for update;
  end if;
  select * into v_pay from public.payments where capture_id = p_capture_id for update;
  if v_pay.registration_id is null then
    v_reg := null;
  end if;

  v_total := coalesce(p_total_refunded_cents, v_pay.refunded_cents + coalesce(p_refund_cents, 0));
  if v_total <= v_pay.refunded_cents then
    return jsonb_build_object('changed', false, 'outcome', 'no_change', 'payment_id', v_pay.id);
  end if;
  v_full := v_total >= coalesce(v_pay.captured_cents, v_pay.amount_cents);

  update public.payments
     set refunded_cents = v_total, refunded_at = now(), updated_at = now(),
         status = case when v_full then 'refunded' else 'partially_refunded' end
   where id = v_pay.id;

  if v_full then
    -- The sign-up this capture paid becomes refunded (the method and the time it was paid stay, as in 0005).
    if v_reg.id is not null and v_reg.payment_status = 'paid' and v_reg.payment_ref = p_capture_id then
      update public.registrations set payment_status = 'refunded' where id = v_reg.id;
      v_signup := true;
    end if;
    -- The money is back: a flag that asked for a refund is dealt with. A reversal or a dispute stays for an owner.
    if v_pay.flagged_at is not null and v_pay.flag_resolved_at is null
       and v_pay.flag_reason not in ('reversed', 'dispute') then
      update public.payments set flag_resolved_at = now(), flag_resolved_by = null where id = v_pay.id;
    end if;
  else
    v_flag := 'partial_refund';
    update public.payments
       set flag_reason = v_flag, flagged_at = now(), flag_resolved_at = null, flag_resolved_by = null
     where id = v_pay.id;
  end if;

  -- 0020: the record. This refund's own amount, and never more than is left of the payment: what the team already took
  -- back by hand is not taken back twice. A capture that waited for an owner is not in the record, so its full refund
  -- writes both, the payment at its own time and the refund now.
  if p_environment = 'live' then
    select e.id into v_entry
      from public.payment_entries as e
     where e.payment_id = v_pay.id and e.kind = 'payment'
     order by e.created_at desc
     limit 1;
    if v_entry is not null then
      v_left := least(v_total - v_pay.refunded_cents, public.payment_entry_left(v_entry));
    elsif v_full and v_pay.captured_currency = 'USD' and v_pay.captured_cents > 0 then
      v_left := v_pay.captured_cents;
      v_entry := public.payment_entry_in('paypal', v_left, v_reg.id, v_pay.event_id, v_pay.pass_code,
                                         coalesce(v_pay.captured_at, now()), null, 'paypal', v_pay.id, null);
    end if;
    if v_left > 0 then
      perform public.payment_entry_back('refund', v_entry, v_left, now(), null, 'paypal', null);
    end if;
  end if;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (null, case when v_full then 'payment_refunded' else 'payment_flagged' end, 'payment', v_pay.id,
          jsonb_build_object('registration_id', v_pay.registration_id, 'event_id', v_pay.event_id,
                             'pass_code', v_pay.pass_code, 'capture_id', p_capture_id, 'environment', p_environment,
                             'refund_cents', p_refund_cents, 'refunded_cents', v_total, 'currency', p_currency,
                             'full', v_full, 'signup_refunded', v_signup, 'reason', v_flag));

  return jsonb_build_object('changed', true, 'outcome', case when v_full then 'refunded' else 'flagged' end,
                            'full', v_full, 'signup_refunded', v_signup, 'payment_id', v_pay.id);
end;
$$;

-- ---------------------------------------------------------------- payment_entry_json
-- { id, kind, method, amount_cents, happened_at, source, by, note, corrects, pass_code, registration_id, refunded_cents,
--   corrected_cents, name, people, event: { slug, name } }
-- by: the staff member's name, null for PayPal. refunded_cents and corrected_cents: what went back of a payment. name and
-- people: the sign-up's first person and how many are on it, read now; null when the sign-up was removed.
create function public.payment_entry_json(p_entry uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id',              e.id,
    'kind',            e.kind,
    'method',          e.method,
    'amount_cents',    e.amount_cents,
    'happened_at',     e.happened_at,
    'source',          e.source,
    'by',              s.display_name,
    'note',            e.note,
    'corrects',        e.corrects,
    'of_cents',        (select b.amount_cents from public.payment_entries as b where b.id = e.corrects),
    'pass_code',       e.pass_code,
    'registration_id', e.registration_id,
    'paypal',          e.payment_id is not null,
    'refunded_cents',  coalesce((select sum(b.amount_cents) from public.payment_entries as b where b.corrects = e.id and b.kind = 'refund'), 0),
    'corrected_cents', coalesce((select sum(b.amount_cents) from public.payment_entries as b where b.corrects = e.id and b.kind = 'correction'), 0),
    'name',            (select n.full_name from public.entrants as n where n.registration_id = e.registration_id order by n.seq, n.id limit 1),
    'people',          (select count(*)::integer from public.entrants as n where n.registration_id = e.registration_id),
    'event',           case when v.id is null then null else jsonb_build_object('slug', v.slug, 'name', v.name, 'event_date', v.event_date) end
  )
    from public.payment_entries as e
    left join public.staff as s on s.id = e.recorded_by
    left join public.events as v on v.id = e.event_id
   where e.id = p_entry;
$$;
comment on function public.payment_entry_json(uuid) is
  'One entry of the payments record as the portal shows it, with the staff member''s name and, read now, the sign-up''s first person.';

-- ---------------------------------------------------------------- admin_payment_entries
-- The list, newest first: p_limit entries (null: every one, for the CSV) after the entry p_before, or from the top. The
-- total and the count are of everything the filters leave, not of the page; the parts are by method for the same event and
-- time, whatever the method chosen, so each way of paying keeps its amount beside its name.
-- Answers { this_event, events, total_cents, count, parts: [{ method, cents, count }], entries }. this_event is the event
-- today, or the next one, or the latest when none is coming; events are the ones with an entry, latest first.
create function public.admin_payment_entries(
  p_method  text,     -- one of the seven, or null for every way
  p_event   text,     -- an event's slug, or null for every event
  p_when    text,     -- month or year (in New York), or null for all of it
  p_before  uuid,     -- the last entry already shown, or null
  p_limit   integer
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with ny as (
    select now() at time zone 'America/New_York' as t
  ), since as (
    select case p_when when 'month' then date_trunc('month', ny.t) at time zone 'America/New_York'
                       when 'year'  then date_trunc('year', ny.t) at time zone 'America/New_York' end as at
      from ny
  ), scope as (
    select e.id, e.method, e.happened_at, e.created_at,
           case e.kind when 'payment' then e.amount_cents else -e.amount_cents end as cents,
           -- one moment (the start rows): a correction, then the payment, then its refund
           case e.kind when 'correction' then 0 when 'payment' then 1 else 2 end as place
      from public.payment_entries as e
      left join public.events as v on v.id = e.event_id
     cross join since
     where (p_event is null or v.slug = p_event)
       and (since.at is null or e.happened_at >= since.at)
  ), shown as (
    select * from scope where p_method is null or scope.method = p_method
  ), page as (
    select s.*
      from shown as s
     where p_before is null
        or (s.happened_at, s.created_at, s.place, s.id) < (
             select b.happened_at, b.created_at, case b.kind when 'correction' then 0 when 'payment' then 1 else 2 end, b.id
               from public.payment_entries as b where b.id = p_before)
     order by s.happened_at desc, s.created_at desc, s.place desc, s.id desc
     limit p_limit
  ), parts as (
    select s.method, sum(s.cents)::bigint as cents, count(*)::integer as count,
           array_position(array['cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other'], s.method) as place
      from scope as s
     group by s.method
  )
  select jsonb_build_object(
    'this_event', (select jsonb_build_object('slug', x.slug, 'name', x.name, 'event_date', x.event_date)
                     from public.events as x cross join ny
                    where x.status <> 'draft'
                    order by (x.event_date >= ny.t::date) desc,
                             case when x.event_date >= ny.t::date then x.event_date end asc,
                             x.event_date desc, x.slug
                    limit 1),
    'events', coalesce((select jsonb_agg(jsonb_build_object('slug', x.slug, 'name', x.name, 'event_date', x.event_date)
                                         order by x.event_date desc, x.slug)
                          from public.events as x
                         where exists (select 1 from public.payment_entries as e where e.event_id = x.id)), '[]'::jsonb),
    'total_cents', (select coalesce(sum(cents), 0)::bigint from shown),
    'count', (select count(*)::integer from shown),
    'parts', coalesce((select jsonb_agg(jsonb_build_object('method', p.method, 'cents', p.cents, 'count', p.count) order by p.place)
                         from parts as p), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(public.payment_entry_json(p.id)
                                          order by p.happened_at desc, p.created_at desc, p.place desc, p.id desc)
                           from page as p), '[]'::jsonb));
$$;
comment on function public.admin_payment_entries(text, text, text, uuid, integer) is
  'Payments (step 49), owners: the record newest first by method, event and time, with the total of what is shown less refunds and corrections, and its parts by method. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_payment_receipt
-- { pass_code, event, registration, entries }: every entry of the sign-up that entry belongs to, in order, found by the
-- pass code, so a removed sign-up keeps its receipt. registration is the sign-up as it is now, or null when it is gone.
create function public.admin_payment_receipt(p_entry uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'pass_code', e.pass_code,
    'event', (select jsonb_build_object('slug', v.slug, 'name', v.name, 'event_date', v.event_date) from public.events as v where v.id = e.event_id),
    'registration', (select jsonb_build_object(
                              'id', r.id, 'payment_status', r.payment_status, 'payment_method', r.payment_method,
                              'total_cents', r.total_cents, 'online', r.payment_ref is not null,
                              'names', coalesce((select jsonb_agg(n.full_name order by n.seq, n.id)
                                                   from public.entrants as n where n.registration_id = r.id), '[]'::jsonb))
                       from public.registrations as r where r.id = e.registration_id),
    'entries', (select jsonb_agg(public.payment_entry_json(x.id)
                                 order by x.happened_at, x.created_at, case x.kind when 'correction' then 0 when 'payment' then 1 else 2 end, x.id)
                  from public.payment_entries as x where x.pass_code = e.pass_code))
    from public.payment_entries as e
   where e.id = p_entry;
$$;
comment on function public.admin_payment_receipt(uuid) is
  'Payments (step 49), owners: every entry of one sign-up, in order, by any one of them, and the sign-up as it is now. Null when there is no such entry. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_registration_entries
create function public.admin_registration_entries(p_event_slug text, p_registration_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('registration_id', g.registration_id, 'entries', g.entries)), '[]'::jsonb)
    from (select e.registration_id,
                 jsonb_agg(public.payment_entry_json(e.id)
                           order by e.happened_at, e.created_at, case e.kind when 'correction' then 0 when 'payment' then 1 else 2 end, e.id) as entries
            from public.payment_entries as e
           where (p_registration_id is not null and e.registration_id = p_registration_id)
              or (p_registration_id is null and e.registration_id is not null
                  and e.event_id = (select v.id from public.events as v where v.slug = p_event_slug))
           group by e.registration_id) as g;
$$;
comment on function public.admin_registration_entries(text, uuid) is
  'How each sign-up of an event was paid, or one sign-up''s: its entries in the payments record, in order. For owners and staff, on the sign-up. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_unpaid_signups
-- Who still owes: the event today or next first, then the rest from the latest back. { registration_id, pass_code,
-- total_cents, names, event }. Names only: no address and no phone.
create function public.admin_unpaid_signups(p_limit integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with owing as (
    select r.id, r.pass_code, r.total_cents, r.created_at, e.slug, e.name, e.event_date,
           e.event_date >= (now() at time zone 'America/New_York')::date as ahead
      from public.registrations as r
      join public.events as e on e.id = r.event_id
     where r.payment_status = 'unpaid'
     order by ahead desc, case when e.event_date >= (now() at time zone 'America/New_York')::date then e.event_date end asc,
              e.event_date desc, e.slug, r.created_at, r.id
     limit least(greatest(coalesce(p_limit, 100), 1), 1000)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'registration_id', o.id, 'pass_code', o.pass_code, 'total_cents', o.total_cents,
           'names', (select coalesce(jsonb_agg(n.full_name order by n.seq, n.id), '[]'::jsonb) from public.entrants as n where n.registration_id = o.id),
           'event', jsonb_build_object('slug', o.slug, 'name', o.name, 'event_date', o.event_date))
         order by o.ahead desc, case when o.ahead then o.event_date end asc, o.event_date desc, o.slug, o.created_at, o.id), '[]'::jsonb)
    from owing as o;
$$;
comment on function public.admin_unpaid_signups(integer) is
  'Payments (step 49), owners: the sign-ups that still owe, the event today or next first, to record a payment for. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_numbers_payments (replaced: it agrees with the record)
create or replace function public.admin_numbers_payments()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with moved as (
    -- what each sign-up's entries add up to, and the event they are on
    select e.registration_id, e.event_id, e.pass_code,
           sum(case e.kind when 'payment' then e.amount_cents else -e.amount_cents end)::integer as cents
      from public.payment_entries as e
     group by e.registration_id, e.event_id, e.pass_code
  ), signups as (
    select r.event_id,
           case when r.payment_status <> 'paid' then r.payment_status
                when r.payment_ref is null then 'at_checkin'
                when exists (select 1 from public.payments as p where p.capture_id = r.payment_ref and p.environment = 'sandbox') then 'test'
                else 'online' end as kind,
           case when r.payment_status = 'paid' and r.payment_ref is null then coalesce(r.payment_method, 'none') end as method,
           r.total_cents, r.id, r.payment_status
      from public.registrations as r
      join public.events as e on e.id = r.event_id
     where e.status <> 'draft'
  ), counted as (
    select s.event_id, s.kind, s.method, case when s.kind = 'test' then 0 else s.total_cents end as cents
      from signups as s
    union all
    -- 0020: paid, and PayPal gave a part of it back
    select s.event_id, 'part_refunded', null, m.cents - s.total_cents
      from signups as s
      join moved as m on m.registration_id = s.id
     where s.payment_status = 'paid' and m.cents < s.total_cents
    union all
    -- 0020: money kept from a sign-up that was removed
    select m.event_id, 'removed', null, m.cents
      from moved as m
     where m.registration_id is null and m.cents <> 0
       and not exists (select 1 from public.events as e where e.id = m.event_id and e.status = 'draft')
  ), grouped as (
    select s.event_id, s.kind, s.method, grouping(s.event_id) as whole,
           count(*)::integer as count, sum(s.cents)::bigint as cents
      from counted as s
     group by grouping sets ((s.event_id, s.kind, s.method), (s.kind, s.method))
  ), ranked as (
    select g.*,
           array_position(array['at_checkin', 'online', 'part_refunded', 'removed', 'comp', 'free', 'refunded', 'unpaid', 'test'], g.kind) as k_ord,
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
  'Numbers (step 27), owners: how the sign-ups paid, per event and across every event but drafts: paid at check-in by method, paid online with PayPal, comp, free, refunded and unpaid, as counts and cents; from step 49 also what PayPal gave back in part, the money of sign-ups removed since, and sandbox tests, so the first four add up to the payments record. Called by /api/admin only.';

-- ---------------------------------------------------------------- grants
-- As in 0005: a new table and a new function are open to anon and authenticated by default in Supabase. Take all of it
-- away. service_role reads and adds, and holds no update, no delete and no truncate.
alter table public.payment_entries enable row level security;
revoke all on table public.payment_entries from anon, authenticated, service_role;
grant select, insert on table public.payment_entries to service_role;

revoke all on function public.payment_entries_keep() from public, anon, authenticated;
revoke all on function public.payment_entry_in(text, integer, uuid, uuid, text, timestamptz, uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.payment_entry_back(text, uuid, integer, timestamptz, uuid, text, text) from public, anon, authenticated;
revoke all on function public.payment_entry_left(uuid) from public, anon, authenticated;
revoke all on function public.payment_entry_standing(uuid) from public, anon, authenticated;
revoke all on function public.payment_entry_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_payment_entries(text, text, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_payment_receipt(uuid) from public, anon, authenticated;
revoke all on function public.admin_registration_entries(text, uuid) from public, anon, authenticated;
revoke all on function public.admin_unpaid_signups(integer) from public, anon, authenticated;
revoke all on function public.admin_numbers_payments() from public, anon, authenticated;
revoke all on function public.admin_set_payment(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_add_walk_up(uuid, uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, integer, text, jsonb, integer, jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.pay_capture_record(text, text, text, integer, text, integer, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.pay_refund_record(text, integer, integer, text, text) from public, anon, authenticated;

grant execute on function public.payment_entries_keep() to service_role;
grant execute on function public.payment_entry_in(text, integer, uuid, uuid, text, timestamptz, uuid, text, uuid, text) to service_role;
grant execute on function public.payment_entry_back(text, uuid, integer, timestamptz, uuid, text, text) to service_role;
grant execute on function public.payment_entry_left(uuid) to service_role;
grant execute on function public.payment_entry_standing(uuid) to service_role;
grant execute on function public.payment_entry_json(uuid) to service_role;
grant execute on function public.admin_payment_entries(text, text, text, uuid, integer) to service_role;
grant execute on function public.admin_payment_receipt(uuid) to service_role;
grant execute on function public.admin_registration_entries(text, uuid) to service_role;
grant execute on function public.admin_unpaid_signups(integer) to service_role;
grant execute on function public.admin_numbers_payments() to service_role;
grant execute on function public.admin_set_payment(uuid, uuid, text, text, text) to service_role;
grant execute on function public.admin_add_walk_up(uuid, uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, integer, text, jsonb, integer, jsonb, text, boolean) to service_role;
grant execute on function public.pay_capture_record(text, text, text, integer, text, integer, timestamptz, text, text) to service_role;
grant execute on function public.pay_refund_record(text, integer, integer, text, text) to service_role;

-- ---------------------------------------------------------------- the start rows
-- What is already there, with its own time and person: a payment for each sign-up that is paid or refunded now, and for each
-- live PayPal payment whose sign-up was removed; and a refund beside it for what went back (all of it, or PayPal's part),
-- so each adds up to its status from the first day. The refund's time and person are the audit log's when the team marked
-- it. Sandbox payments are left out. Creating the table above took the lock that stops a sign-up or a payment from
-- changing until this commits. Run again, it adds nothing: a sign-up or a payment with an entry is skipped.
-- start rows: begin
with money as materialized (
  select gen_random_uuid() as entry_id, r.id as registration_id, r.event_id, r.pass_code, r.payment_method as method,
         r.total_cents as amount_cents, coalesce(r.paid_at, r.created_at) as paid_at, r.paid_by, p.id as payment_id,
         r.payment_note as note,
         case when r.payment_status = 'refunded' then r.total_cents else least(coalesce(p.refunded_cents, 0), r.total_cents) end as back_cents,
         case when r.payment_status = 'refunded' then coalesce(a.created_at, p.refunded_at, now()) else p.refunded_at end as back_at,
         case when r.payment_status = 'refunded' then a.staff_id end as back_by
    from public.registrations as r
    left join public.payments as p on p.capture_id = r.payment_ref
    left join lateral (
      select l.created_at, l.staff_id
        from public.audit_log as l
       where l.action = 'payment' and l.target_type = 'registration' and l.target_id = r.id
         and l.details ->> 'to' = 'refunded' and l.details ->> 'from' = 'paid'
       order by l.created_at desc
       limit 1
    ) as a on r.payment_status = 'refunded'
   where r.payment_status in ('paid', 'refunded') and r.payment_method is not null and r.total_cents > 0
     and coalesce(p.environment, 'live') = 'live'
     and not exists (select 1 from public.payment_entries as e where e.registration_id = r.id)
  union all
  select gen_random_uuid(), null, p.event_id, p.pass_code, 'paypal', p.captured_cents, coalesce(p.captured_at, p.created_at),
         null, p.id, null, least(p.refunded_cents, p.captured_cents), coalesce(p.refunded_at, now()), null
    from public.payments as p
   where p.registration_id is null and p.environment = 'live' and p.captured_currency = 'USD' and p.captured_cents > 0
     and p.status in ('completed', 'refunded', 'partially_refunded')
     and not exists (select 1 from public.payment_entries as e where e.payment_id = p.id)
), paid as (
  insert into public.payment_entries (id, happened_at, kind, method, amount_cents, registration_id, event_id, pass_code, recorded_by, source, payment_id, note)
  select m.entry_id, m.paid_at, 'payment', m.method, m.amount_cents, m.registration_id, m.event_id, m.pass_code, m.paid_by, 'start', m.payment_id, m.note
    from money as m
)
insert into public.payment_entries (happened_at, kind, method, amount_cents, registration_id, event_id, pass_code, recorded_by, source, payment_id, corrects)
select greatest(m.back_at, m.paid_at), 'refund', m.method, m.back_cents, m.registration_id, m.event_id, m.pass_code, m.back_by, 'start', m.payment_id, m.entry_id
  from money as m
 where m.back_cents > 0;
-- start rows: end

commit;
