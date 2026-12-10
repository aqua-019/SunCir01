-- 0007_paypal: paying online with PayPal, and the step 6 tidy-up that touches the database.
--
-- Additive only, in one transaction. It is applied to the shared database while production still runs the step 6
-- code, which reads registrations by named columns only, so it drops and renames nothing. Three functions are
-- replaced, each keeping its name, its arguments and its answer:
--   admin_set_payment    staff can no longer change a sign-up PayPal marked paid, and payment_ref follows the change
--   admin_pass_waiting   waiting no longer counts a pass Resend refused for good (it is counted apart, below)
--   admin_pass_take      does not take a pass Resend refused for good
--   (record_email is left as it is: its replacement with the HTTP status has a new name, record_email_attempt)
--
--   * registrations.pay_token: 64 random hex characters (two v4 UUIDs, 244 random bits), unique. The column default
--     fills every existing row when the column is added and every new row register_signup inserts, so
--     register_signup is not touched. It goes in links after a #, so it never reaches a server log or a referrer.
--   * registrations.payment_ref: the PayPal capture id while a sign-up is paid by that capture (set by PayPal only,
--     with payment_method paypal). Null otherwise. The column has been there, unused, since 0001.
--   * payments: one row per PayPal order. The sign-up (set null if it is removed), copies of its pass code and event,
--     the environment, the order and capture ids, status, amounts in cents, currency, PayPal's fee, the refunded
--     total, times, and a flag with its reason. Nothing about the payer: no name, email, address or PayPal account.
--   * paypal_webhook_events: one row per PayPal webhook event handled, by PayPal's event id, with its type and what
--     was done. Never the body.
--   * Functions, all for service_role only:
--       pay_info(token)                                 what the pay page shows: event, adults, youth, total, status
--       pay_info_json(registration_id)                  the same, by id
--       pay_start(token, environment)                   whether a sign-up can be paid online now, and its open order
--       pay_order_created(...)                          records an order made at PayPal (payment_started)
--       pay_order_status(order_id, status)              an open order that PayPal says is approved, voided or declined
--       pay_capture_begin(order_id, environment)        whether an order may be captured; never for a paid sign-up
--       pay_capture_record(...)                         records a capture and marks the sign-up paid, or flags it
--       pay_refund_record(...)                          a refund: in full the sign-up becomes refunded, else flagged
--       pay_flag_record(capture_id, order_id, reason, environment)  a reversal or dispute: flagged for an owner
--       pay_webhook_seen(event_id), pay_webhook_record(...)         one row per webhook event, so a retry does nothing
--       pay_tokens(registration_ids)                    the pay tokens of the sign-ups a pay link can go to
--       admin_registration_payments(slug, registration_id)          the portal's view of each sign-up's payments
--       admin_payment_flags()                           flagged payments nobody has dealt with yet, newest first
--       admin_payment_resolve(actor, payment_id)        owner: marks a flag as dealt with
--       pass_undeliverable(registration_id)             its pass was refused for good, to the address it has now
--       admin_pass_counts(slug)                         waiting passes, test addresses and undeliverable ones apart
--       record_email_attempt(...)                       record_email plus Resend's HTTP status
--
-- When PayPal marks a sign-up paid: payment_status paid, payment_method paypal, paid_at the capture time, paid_by
-- null (no staff member), payment_note null, payment_ref the capture id. Never anything else:
--   * the capture must be COMPLETED, in USD, for exactly the sign-up's total_cents (and the order's amount);
--   * the sign-up must still be unpaid. Paid another way, comp, refunded or removed: flagged for an owner to refund;
--   * with the sandbox, only a sign-up whose contact address is a reserved test address (email_is_reserved) is
--     marked paid. On any other sign-up a sandbox payment is recorded and flagged, and changes nothing.
-- Each change, the sign-up's status and its audit row happen in one transaction, holding the sign-up's row lock and
-- then the payment's (always in that order, the order a removal takes them in).
--
-- Every change adds one audit_log row in the same transaction, with no staff member: payment_started,
-- payment_captured, payment_pending, payment_declined, payment_voided, payment_refunded, payment_reversed,
-- payment_flagged; and payment_flag_resolved with the owner who dealt with it. Ids, amounts and codes only: never a
-- name, an address or anything PayPal says about the payer.
--
-- Errors are raised with SQLSTATE P0001 and a short code as the message. /api/pay and /api/admin turn them into
-- HTTP answers:
--   pay_not_found           no sign-up with that pay token
--   order_not_found         no order of ours with that id
--   registration_not_found  no sign-up with that id (it may have been removed)
--   payment_not_found       no payment with that id
--   payment_online          a staff member tried to change a sign-up PayPal marked paid
--   not_on_team, owner_only as in 0005
--   invalid_pay_call        the arguments break a rule the API should have enforced (DETAIL says which)

begin;

-- ---------------------------------------------------------------- registrations
alter table public.registrations
  add column pay_token text not null
  default (replace(pg_catalog.gen_random_uuid()::text, '-', '') || replace(pg_catalog.gen_random_uuid()::text, '-', ''));
alter table public.registrations add constraint registrations_pay_token_key unique (pay_token);
alter table public.registrations add constraint registrations_pay_token_check check (pay_token ~ '^[0-9a-f]{64}$');

comment on column public.registrations.pay_token is
  'Random, unguessable, made with the row. Opens the pay page (/pay#<token>) for this sign-up only. Never logged.';
comment on column public.registrations.payment_ref is
  'The PayPal capture id while the sign-up is paid by that capture (payment_method paypal, set by PayPal only). Null otherwise.';

-- ---------------------------------------------------------------- payments
create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  registration_id   uuid references public.registrations (id) on delete set null,
  event_id          uuid references public.events (id) on delete set null,
  pass_code         text not null,
  environment       text not null check (environment in ('sandbox', 'live')),
  attempt           integer not null check (attempt between 1 and 1000),
  order_id          text not null unique check (order_id ~ '^[A-Z0-9]{1,36}$'),
  status            text not null default 'created'
                    check (status in ('created', 'approved', 'completed', 'pending', 'declined', 'voided',
                                      'refunded', 'partially_refunded', 'reversed')),
  amount_cents      integer not null check (amount_cents > 0),
  currency          text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  capture_id        text unique check (capture_id ~ '^[A-Z0-9]{1,36}$'),
  captured_cents    integer check (captured_cents >= 0),
  captured_currency text check (captured_currency ~ '^[A-Z]{3}$'),
  fee_cents         integer check (fee_cents >= 0),
  refunded_cents    integer not null default 0 check (refunded_cents >= 0),
  captured_at       timestamptz,
  refunded_at       timestamptz,
  flag_reason       text check (flag_reason in ('amount_mismatch', 'already_paid', 'signup_removed',
                                                'sandbox_real_signup', 'partial_refund', 'reversed', 'dispute')),
  flagged_at        timestamptz,
  flag_resolved_at  timestamptz,
  flag_resolved_by  uuid references public.staff (id) on delete set null,
  check ((flag_reason is null) = (flagged_at is null)),
  check (flag_resolved_at is null or flagged_at is not null)
);
create index payments_registration_id_idx on public.payments (registration_id);
create index payments_event_id_idx on public.payments (event_id);
create index payments_flag_resolved_by_idx on public.payments (flag_resolved_by);
create index payments_open_flags_idx on public.payments (flagged_at desc) where flagged_at is not null and flag_resolved_at is null;

comment on table public.payments is
  'One row per PayPal order made from the pay page. The money trail only: ids, statuses, amounts, fee and times. Nothing about the payer.';
comment on column public.payments.pass_code is 'A copy of the sign-up''s pass code, kept if the sign-up is removed.';
comment on column public.payments.attempt is 'The how-many-th order for this sign-up in this environment. Part of the PayPal-Request-Id.';
comment on column public.payments.status is
  'created (waiting for the person at PayPal), approved, completed (captured), pending (captured, PayPal still clearing it), declined, voided (expired or never used), refunded, partially_refunded, reversed.';
comment on column public.payments.amount_cents is 'What the order asked for: the sign-up''s total_cents when it was made.';
comment on column public.payments.captured_cents is 'What PayPal says it captured.';
comment on column public.payments.fee_cents is 'PayPal''s fee on the capture, when PayPal gave it.';
comment on column public.payments.refunded_cents is 'The total refunded from this capture so far, as PayPal reported it.';
comment on column public.payments.flag_reason is
  'Why an owner should look: amount_mismatch, already_paid (paid another way first, or paid twice), signup_removed, sandbox_real_signup, partial_refund, reversed, dispute.';

-- ---------------------------------------------------------------- paypal_webhook_events
create table public.paypal_webhook_events (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  event_id     text not null unique check (event_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  event_type   text not null check (event_type ~ '^[A-Z0-9._-]{1,100}$'),
  environment  text not null check (environment in ('sandbox', 'live')),
  outcome      text not null check (outcome ~ '^[a-z][a-z0-9_]{0,63}$'),
  payment_id   uuid references public.payments (id) on delete set null
);
create index paypal_webhook_events_payment_id_idx on public.paypal_webhook_events (payment_id);

comment on table public.paypal_webhook_events is
  'PayPal webhook events that were verified and handled, by PayPal''s event id, so a retried event changes nothing. Never the body.';
comment on column public.paypal_webhook_events.outcome is 'What was done: paid, pending, declined, refunded, flagged, no_change, not_ours, ignored, ...';

-- ---------------------------------------------------------------- audit_log
comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status; from step 5 payment, checkin, checkin_undo, registration_corrected, registration_removed, export; from step 6 email_queued, email_batch, email_stopped, email_retried, email_test, passes_batch, pass_resent; from step 7 payment_started, payment_captured, payment_pending, payment_declined, payment_voided, payment_refunded, payment_reversed, payment_flagged (no staff member: PayPal caused them) and payment_flag_resolved. Later steps add more.';

-- ---------------------------------------------------------------- pay_info_json
create function public.pay_info_json(p_registration_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'event', jsonb_build_object(
      'name', e.name, 'event_date', e.event_date, 'checkin_time', e.checkin_time, 'start_time', e.start_time
    ),
    'adults',      (select count(*) from public.entrants as n where n.registration_id = r.id and n.division = 'adult')::integer,
    'youth',       (select count(*) from public.entrants as n where n.registration_id = r.id and n.division = 'youth')::integer,
    'total_cents', r.total_cents,
    'status',      r.payment_status,
    'paid_online', r.payment_status in ('paid', 'refunded') and r.payment_method = 'paypal' and r.payment_ref is not null,
    'pending',     r.payment_status = 'unpaid' and exists (
                     select 1 from public.payments as p where p.registration_id = r.id and p.status = 'pending'),
    'event_over',  e.status not in ('open', 'closed') or e.event_date < (now() at time zone 'America/New_York')::date
  )
    from public.registrations as r
    join public.events as e on e.id = r.event_id
   where r.id = p_registration_id;
$$;

comment on function public.pay_info_json(uuid) is
  'What the pay page shows for one sign-up: the event''s name, date and times, how many adults and youth, the total and the payment status. No names, no contact details, no pass code.';

-- ---------------------------------------------------------------- pay_info
create function public.pay_info(p_token text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.pay_info_json(r.id) from public.registrations as r where r.pay_token = p_token;
$$;

comment on function public.pay_info(text) is 'pay_info_json for the sign-up with this pay token, or null. Called by /api/pay only.';

-- ---------------------------------------------------------------- pay_start
create function public.pay_start(p_token text, p_environment text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_reg    public.registrations%rowtype;
  v_event  public.events%rowtype;
  v_open   public.payments%rowtype;
  v_info   jsonb;
  v_reason text;
  v_next   integer;
begin
  if p_environment is null or p_environment not in ('sandbox', 'live') then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'environment must be sandbox or live';
  end if;

  select * into v_reg from public.registrations where pay_token = p_token;
  if not found then
    raise exception using errcode = 'P0001', message = 'pay_not_found';
  end if;
  select * into v_event from public.events where id = v_reg.event_id;
  v_info := public.pay_info_json(v_reg.id);

  v_reason := case
    when v_reg.payment_status <> 'unpaid' then 'not_unpaid'
    when v_reg.total_cents <= 0 then 'nothing_owed'
    when (v_info ->> 'event_over')::boolean then 'event_over'
    when (v_info ->> 'pending')::boolean then 'pending'
  end;

  -- The latest order still open in this environment, if any. Only that one is ever offered again.
  select * into v_open
    from public.payments
   where registration_id = v_reg.id and environment = p_environment and status in ('created', 'approved')
   order by attempt desc
   limit 1;

  select coalesce(max(attempt), 0) + 1 into v_next
    from public.payments
   where registration_id = v_reg.id and environment = p_environment;

  return jsonb_build_object(
    'registration_id', v_reg.id,
    'payable',         v_reason is null,
    'reason',          v_reason,
    'info',            v_info,
    'amount_cents',    v_reg.total_cents,
    'pass_code',       v_reg.pass_code,
    'event_name',      v_event.name,
    'event_date',      v_event.event_date,
    'open',            case when v_open.id is null then null
                            else jsonb_build_object('order_id', v_open.order_id, 'status', v_open.status,
                                                    'amount_cents', v_open.amount_cents, 'attempt', v_open.attempt) end,
    'next_attempt',    v_next
  );
end;
$$;

comment on function public.pay_start(text, text) is
  'Whether the sign-up with this pay token can be paid online now (unpaid, owes something, event still to come, no payment clearing), its latest open order and the number of the next one. Changes nothing. Called by /api/pay only.';

-- ---------------------------------------------------------------- pay_order_created
create function public.pay_order_created(
  p_registration_id  uuid,
  p_environment      text,
  p_attempt          integer,
  p_order_id         text,
  p_order_status     text,     -- PayPal's order status: CREATED, PAYER_ACTION_REQUIRED, APPROVED, ...
  p_amount_cents     integer,
  p_currency         text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reg      public.registrations%rowtype;
  v_pay      public.payments%rowtype;
  v_payable  boolean;
  v_status   text;
begin
  if p_environment is null or p_environment not in ('sandbox', 'live') then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'environment must be sandbox or live';
  end if;
  if p_order_id is null or p_order_id !~ '^[A-Z0-9]{1,36}$' then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'not an order id';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 or p_attempt is null or p_attempt < 1 then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'amount and attempt must be positive';
  end if;

  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'registration_not_found';
  end if;

  -- Still the same sign-up the order was made for: unpaid, the same total, in dollars. If anything changed while
  -- the order was being made, the order is recorded but never offered: nobody is sent to pay for it.
  v_payable := v_reg.payment_status = 'unpaid' and v_reg.total_cents = p_amount_cents and coalesce(p_currency, '') = 'USD';
  v_status := case when not v_payable then 'voided'
                   when upper(coalesce(p_order_status, '')) = 'APPROVED' then 'approved'
                   else 'created' end;

  insert into public.payments (registration_id, event_id, pass_code, environment, attempt, order_id, status, amount_cents, currency)
  values (v_reg.id, v_reg.event_id, v_reg.pass_code, p_environment, p_attempt, p_order_id, v_status, p_amount_cents,
          coalesce(p_currency, 'USD'))
  on conflict (order_id) do nothing
  returning * into v_pay;

  if v_pay.id is not null then
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (null, 'payment_started', 'payment', v_pay.id,
            jsonb_build_object('registration_id', v_reg.id, 'event_id', v_reg.event_id, 'order_id', p_order_id,
                               'environment', p_environment, 'attempt', p_attempt, 'amount_cents', p_amount_cents,
                               'offered', v_payable));
  else
    -- The same order again (PayPal answered a repeated PayPal-Request-Id with it): nothing new to record.
    select * into v_pay from public.payments where order_id = p_order_id;
    if v_pay.registration_id is distinct from v_reg.id then
      raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'that order belongs to another sign-up';
    end if;
    v_payable := v_payable and v_pay.status in ('created', 'approved');
  end if;

  return jsonb_build_object('payment_id', v_pay.id, 'payable', v_payable, 'status', v_pay.status,
                            'info', public.pay_info_json(v_reg.id));
end;
$$;

comment on function public.pay_order_created(uuid, text, integer, text, text, integer, text) is
  'Records an order made at PayPal for a sign-up, under its row lock, and adds a payment_started audit row. An order for a sign-up that is no longer unpaid for that amount is recorded as voided and not offered. Called by /api/pay only.';

-- ---------------------------------------------------------------- pay_order_status
create function public.pay_order_status(p_order_id text, p_status text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rid  uuid;
  v_pay  public.payments%rowtype;
begin
  if p_status is null or p_status not in ('approved', 'voided', 'declined') then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'status must be approved, voided or declined';
  end if;

  select registration_id into v_rid from public.payments where order_id = p_order_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'order_not_found';
  end if;
  if v_rid is not null then
    perform 1 from public.registrations where id = v_rid for update;
  end if;
  select * into v_pay from public.payments where order_id = p_order_id for update;

  -- Only an order nobody has paid yet moves, and approved never moves back.
  if v_pay.status not in ('created', 'approved') or v_pay.status = p_status
     or (v_pay.status = 'approved' and p_status = 'approved') then
    return jsonb_build_object('changed', false, 'status', v_pay.status);
  end if;

  update public.payments set status = p_status, updated_at = now() where id = v_pay.id;
  if p_status <> 'approved' then
    insert into public.audit_log (staff_id, action, target_type, target_id, details)
    values (null, 'payment_' || p_status, 'payment', v_pay.id,
            jsonb_build_object('registration_id', v_pay.registration_id, 'event_id', v_pay.event_id,
                               'order_id', v_pay.order_id, 'environment', v_pay.environment));
  end if;
  return jsonb_build_object('changed', true, 'status', p_status);
end;
$$;

comment on function public.pay_order_status(text, text) is
  'An order nobody has paid yet that PayPal says is approved, voided (expired, or gone) or declined (the payer''s funding failed). Adds payment_voided or payment_declined to the audit log. Called by /api/pay only.';

-- ---------------------------------------------------------------- pay_capture_begin
create function public.pay_capture_begin(p_order_id text, p_environment text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_pay    public.payments%rowtype;
  v_reg    public.registrations%rowtype;
  v_reason text;
begin
  select * into v_pay from public.payments where order_id = p_order_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'order_not_found';
  end if;
  if v_pay.registration_id is not null then
    select * into v_reg from public.registrations where id = v_pay.registration_id;
  end if;

  -- Never send PayPal a capture for a sign-up that is paid, comp, refunded or gone, nor capture twice.
  v_reason := case
    when v_pay.environment <> p_environment then 'wrong_environment'
    when v_pay.status in ('completed', 'refunded', 'partially_refunded', 'reversed') then 'already_captured'
    when v_pay.status = 'pending' then 'pending'
    when v_pay.status in ('voided', 'declined') then 'not_open'
    when v_reg.id is null then 'signup_removed'
    when v_reg.payment_status <> 'unpaid' then 'not_unpaid'
  end;

  return jsonb_build_object(
    'go',              v_reason is null,
    'reason',          v_reason,
    'payment_id',      v_pay.id,
    'registration_id', v_pay.registration_id,
    'status',          v_pay.status,
    'attempt',         v_pay.attempt,
    'amount_cents',    v_pay.amount_cents,
    'info',            case when v_reg.id is null then null else public.pay_info_json(v_reg.id) end
  );
end;
$$;

comment on function public.pay_capture_begin(text, text) is
  'Whether an order of ours may be captured now: still open, in this environment, for a sign-up that is still there and unpaid. Changes nothing. Called by /api/pay only.';

-- ---------------------------------------------------------------- pay_capture_record
create function public.pay_capture_record(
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
      end if;
      v_outcome := 'paid';
      v_action := 'payment_captured';
    else
      update public.payments set flag_reason = v_flag, flagged_at = now(), flag_resolved_at = null, flag_resolved_by = null
       where id = v_pay.id;
      v_outcome := case when v_flag = 'sandbox_real_signup' then 'test' else 'flagged' end;
      v_action := 'payment_flagged';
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

  else
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'unknown capture status';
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

comment on function public.pay_capture_record(text, text, text, integer, text, integer, timestamptz, text, text) is
  'Records a PayPal capture of one of our orders. A COMPLETED capture in USD for exactly the sign-up''s total marks an unpaid sign-up paid (method paypal, by nobody); otherwise it is flagged: amount_mismatch, already_paid, signup_removed, or sandbox_real_signup for a sandbox payment on a sign-up whose address is not a test address. The same capture twice changes nothing. Called by /api/pay only.';

-- ---------------------------------------------------------------- pay_refund_record
create function public.pay_refund_record(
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

comment on function public.pay_refund_record(text, integer, integer, text, text) is
  'Records a PayPal refund of one of our captures. Refunded in full: the sign-up it paid becomes refunded, and a flag that asked for a refund is dealt with. In part: flagged partial_refund, the sign-up''s status stays. A refund already recorded changes nothing. Called by /api/pay only.';

-- ---------------------------------------------------------------- pay_flag_record
create function public.pay_flag_record(p_capture_id text, p_order_id text, p_reason text, p_environment text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rid  uuid;
  v_pay  public.payments%rowtype;
begin
  if p_reason is null or p_reason not in ('reversed', 'dispute') then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'reason must be reversed or dispute';
  end if;

  select registration_id into v_rid
    from public.payments
   where environment = p_environment
     and ((p_capture_id is not null and capture_id = p_capture_id) or (p_order_id is not null and order_id = p_order_id))
   limit 1;
  if not found then
    return jsonb_build_object('changed', false, 'outcome', 'not_ours');
  end if;
  if v_rid is not null then
    perform 1 from public.registrations where id = v_rid for update;
  end if;
  select * into v_pay
    from public.payments
   where environment = p_environment
     and ((p_capture_id is not null and capture_id = p_capture_id) or (p_order_id is not null and order_id = p_order_id))
   limit 1
   for update;

  -- The same open flag again (a dispute is updated many times) adds nothing.
  if v_pay.flag_reason = p_reason and v_pay.flag_resolved_at is null then
    return jsonb_build_object('changed', false, 'outcome', 'no_change', 'payment_id', v_pay.id);
  end if;

  update public.payments
     set flag_reason = p_reason, flagged_at = now(), flag_resolved_at = null, flag_resolved_by = null, updated_at = now(),
         status = case when p_reason = 'reversed' and status in ('completed', 'partially_refunded') then 'reversed' else status end
   where id = v_pay.id;

  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (null, case when p_reason = 'reversed' then 'payment_reversed' else 'payment_flagged' end, 'payment', v_pay.id,
          jsonb_build_object('registration_id', v_pay.registration_id, 'event_id', v_pay.event_id,
                             'pass_code', v_pay.pass_code, 'capture_id', v_pay.capture_id, 'order_id', v_pay.order_id,
                             'environment', p_environment, 'reason', p_reason));

  return jsonb_build_object('changed', true, 'outcome', 'flagged', 'payment_id', v_pay.id);
end;
$$;

comment on function public.pay_flag_record(text, text, text, text) is
  'A reversal or dispute on one of our payments: flagged for an owner, the sign-up''s status stays. The same open flag again changes nothing. Called by /api/pay only.';

-- ---------------------------------------------------------------- pay_webhook_seen, pay_webhook_record
create function public.pay_webhook_seen(p_event_id text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.paypal_webhook_events where event_id = p_event_id);
$$;

comment on function public.pay_webhook_seen(text) is 'True when this PayPal webhook event was already handled. Called by /api/pay only.';

create function public.pay_webhook_record(p_event_id text, p_event_type text, p_environment text, p_outcome text, p_payment_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.paypal_webhook_events (event_id, event_type, environment, outcome, payment_id)
  values (p_event_id, p_event_type, p_environment, p_outcome, p_payment_id)
  on conflict (event_id) do nothing
  returning id into v_id;
  return v_id is not null;
end;
$$;

comment on function public.pay_webhook_record(text, text, text, text, uuid) is
  'Records that a PayPal webhook event was handled and what was done. False if it already was. Called by /api/pay only.';

-- ---------------------------------------------------------------- pay_tokens
create function public.pay_tokens(p_registration_ids uuid[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(r.id::text, r.pay_token), '{}'::jsonb)
    from public.registrations as r
    join public.events as e on e.id = r.event_id
   where r.id = any (p_registration_ids)
     and r.payment_status = 'unpaid'
     and r.total_cents > 0
     and e.status in ('open', 'closed')
     and e.event_date >= (now() at time zone 'America/New_York')::date;
$$;

comment on function public.pay_tokens(uuid[]) is
  'The pay tokens of the sign-ups among these that a "Pay now online" link can go to: unpaid, owing something, on a listed event still to come. Called by the API to build pay links; never logged.';

-- ---------------------------------------------------------------- admin_registration_payments
create function public.admin_registration_payments(p_event_slug text, p_registration_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'registration_id', r.id,
           'payments', (
             select jsonb_agg(jsonb_build_object(
                      'id',              p.id,
                      'environment',     p.environment,
                      'status',          p.status,
                      'order_id',        p.order_id,
                      'capture_id',      p.capture_id,
                      'amount_cents',    p.amount_cents,
                      'captured_cents',  p.captured_cents,
                      'fee_cents',       p.fee_cents,
                      'refunded_cents',  p.refunded_cents,
                      'captured_at',     p.captured_at,
                      'flag_reason',     p.flag_reason,
                      'flagged_at',      p.flagged_at,
                      'flag_resolved_at', p.flag_resolved_at,
                      'paid_this',       r.payment_ref is not null and r.payment_ref = p.capture_id
                    ) order by p.created_at, p.id)
               from public.payments as p
              where p.registration_id = r.id and p.status not in ('created', 'approved', 'voided')
           )
         ) order by r.created_at, r.id), '[]'::jsonb)
    from public.registrations as r
    join public.events as e on e.id = r.event_id
   where (p_event_slug is null or e.slug = p_event_slug)
     and (p_registration_id is null or r.id = p_registration_id)
     and (p_event_slug is not null or p_registration_id is not null)
     and exists (select 1 from public.payments as p
                  where p.registration_id = r.id and p.status not in ('created', 'approved', 'voided'));
$$;

comment on function public.admin_registration_payments(text, uuid) is
  'For each sign-up on an event (or one sign-up) that has a PayPal payment taken, declined or clearing: each such payment with its ids, amounts, fee, refunds, time and flag, and whether it is the capture the sign-up is paid by now. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_payment_flags
create function public.admin_payment_flags()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id',              p.id,
           'reason',          p.flag_reason,
           'flagged_at',      p.flagged_at,
           'pass_code',       p.pass_code,
           'registration_id', p.registration_id,
           'event', case when e.id is null then null
                         else jsonb_build_object('slug', e.slug, 'name', e.name, 'event_date', e.event_date) end,
           'environment',     p.environment,
           'status',          p.status,
           'order_id',        p.order_id,
           'capture_id',      p.capture_id,
           'amount_cents',    p.amount_cents,
           'captured_cents',  p.captured_cents,
           'refunded_cents',  p.refunded_cents,
           'captured_at',     p.captured_at
         ) order by p.flagged_at desc, p.id), '[]'::jsonb)
    from public.payments as p
    left join public.events as e on e.id = p.event_id
   where p.flagged_at is not null and p.flag_resolved_at is null;
$$;

comment on function public.admin_payment_flags() is
  'Flagged PayPal payments nobody has dealt with yet, newest first, with the pass code and event they were for. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_payment_resolve
create function public.admin_payment_resolve(p_actor uuid, p_payment_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rid  uuid;
  v_pay  public.payments%rowtype;
begin
  perform public.admin_actor(p_actor, true);

  select registration_id into v_rid from public.payments where id = p_payment_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'payment_not_found';
  end if;
  if v_rid is not null then
    perform 1 from public.registrations where id = v_rid for update;
  end if;
  select * into v_pay from public.payments where id = p_payment_id for update;

  if v_pay.flagged_at is null or v_pay.flag_resolved_at is not null then
    return jsonb_build_object('changed', false);
  end if;

  update public.payments set flag_resolved_at = now(), flag_resolved_by = p_actor, updated_at = now() where id = v_pay.id;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'payment_flag_resolved', 'payment', v_pay.id,
          jsonb_build_object('registration_id', v_pay.registration_id, 'event_id', v_pay.event_id,
                             'pass_code', v_pay.pass_code, 'capture_id', v_pay.capture_id, 'reason', v_pay.flag_reason,
                             'environment', v_pay.environment));
  return jsonb_build_object('changed', true);
end;
$$;

comment on function public.admin_payment_resolve(uuid, uuid) is
  'Owner only: marks a flagged payment as dealt with (refunded or checked in PayPal). Adds a payment_flag_resolved audit row. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_set_payment (replaced)
-- The same name, arguments and answer as 0005. Two changes:
--   * a sign-up PayPal marked paid (payment_method paypal with a capture id in payment_ref) is changed by owners
--     only (payment_online); the portal warns them first that the money stays in PayPal;
--   * payment_ref is kept while the sign-up stays paid with PayPal or is refunded, and cleared by any other change.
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
  end if;

  return jsonb_build_object(
    'changed',      v_changed,
    'registration', public.admin_registration_json(v_reg.id),
    'totals',       public.admin_event_totals(v_reg.event_id)
  );
end;
$$;

-- ---------------------------------------------------------------- record_email_attempt
-- record_email (0003) plus Resend's HTTP status, so a pass Resend refused for good at sign-up (a 422) is known to be
-- final. record_email stays as it is for the code that still calls it.
create function public.record_email_attempt(
  p_kind             text,
  p_subject          text,
  p_body             text,
  p_event_id         uuid,
  p_registration_id  uuid,
  p_message_id       uuid,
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
  v_log uuid;
begin
  insert into public.email_log (kind, event_id, registration_id, message_id, subject, body, recipient_count)
  values (p_kind, p_event_id, p_registration_id, p_message_id, coalesce(p_subject, ''), coalesce(p_body, ''),
          case when coalesce(p_email, '') = '' then 0 else 1 end)
  returning id into v_log;

  insert into public.email_log_recipients (log_id, email, registration_id, provider_id, status, error_code, idempotency_key, http_status)
  values (v_log, coalesce(p_email, ''), p_registration_id, p_provider_id, p_status, p_error_code, p_idempotency_key,
          case when p_http_status between 100 and 599 then p_http_status end);

  return v_log;
end;
$$;

comment on function public.record_email_attempt(text, text, text, uuid, uuid, uuid, text, text, text, text, text, integer) is
  'Records one attempt to send one email, as record_email does, with Resend''s HTTP status. Called by lib/email.js only.';

-- ---------------------------------------------------------------- pass_undeliverable
create function public.pass_undeliverable(p_registration_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  -- Its latest pass attempt to the address it has now was refused for good (email_failure_is_final). A corrected
  -- address makes it waiting again.
  select coalesce((
    select x.status = 'failed' and public.email_failure_is_final(x.error_code, x.http_status)
      from public.registrations as r
      join public.email_log as l on l.registration_id = r.id and l.kind = 'pass'
      join public.email_log_recipients as x on x.log_id = l.id
     where r.id = p_registration_id
       and x.status in ('sent', 'failed')
       and lower(btrim(x.email)) = lower(btrim(r.contact_email))
     order by coalesce(x.attempted_at, x.created_at) desc, x.id desc
     limit 1
  ), false);
$$;

comment on function public.pass_undeliverable(uuid) is
  'True when the sign-up''s latest pass email to the address it has now was refused for good (Resend answered 422, or not an address). Such a pass is not waiting: sending it again cannot work.';

-- ---------------------------------------------------------------- admin_pass_counts
create function public.admin_pass_counts(p_event_slug text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'waiting',        count(*) filter (where not x.reserved and not x.undeliverable)::integer,
    'test_addresses', count(*) filter (where x.reserved)::integer,
    'undeliverable',  count(*) filter (where not x.reserved and x.undeliverable)::integer
  )
    from public.registrations_without_pass_email(p_event_slug) as w
    join public.registrations as r on r.id = w.registration_id
    cross join lateral (
      select public.email_is_reserved(r.contact_email) as reserved,
             public.pass_undeliverable(r.id) as undeliverable
    ) as x;
$$;

comment on function public.admin_pass_counts(text) is
  'Sign-ups on listed, upcoming events with no pass email sent: waiting (the portal sends these), test_addresses (never sent) and undeliverable (Resend refused the address for good). Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_pass_waiting (replaced)
-- The same name, argument and answer as 0006. waiting no longer counts a pass that can never be delivered.
create or replace function public.admin_pass_waiting(p_event_slug text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.admin_pass_counts(p_event_slug) - 'undeliverable';
$$;

-- ---------------------------------------------------------------- admin_pass_take (replaced)
-- The same name, arguments and answer as 0006. A pass Resend refused for good, to the address the sign-up still
-- has, is not taken again, and is not counted in what is left.
create or replace function public.admin_pass_take(
  p_actor       uuid,
  p_event_slug  text,
  p_after_at    timestamptz,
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

  perform pg_advisory_xact_lock(hashtextextended('admin_pass_take', 0));

  for v_row in
    select r.id, r.created_at, r.event_id, btrim(r.contact_email) as email
      from public.registrations_without_pass_email(p_event_slug) as w
      join public.registrations as r on r.id = w.registration_id
     where not public.email_is_reserved(r.contact_email)
       and not public.pass_undeliverable(r.id)
       and (p_after_at is null
            or (r.created_at, r.id) > (p_after_at, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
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

  if v_last_id is null then
    v_left := 0;
  else
    select count(*) into v_left
      from public.registrations_without_pass_email(p_event_slug) as w
      join public.registrations as r on r.id = w.registration_id
     where not public.email_is_reserved(r.contact_email)
       and not public.pass_undeliverable(r.id)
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

-- ---------------------------------------------------------------- access
alter table public.payments enable row level security;
alter table public.paypal_webhook_events enable row level security;
revoke all on table public.payments from anon, authenticated, service_role;
revoke all on table public.paypal_webhook_events from anon, authenticated, service_role;
-- The money trail is never deleted: rows are inserted and updated by the functions above only.
grant select, insert, update on table public.payments to service_role;
grant select, insert on table public.paypal_webhook_events to service_role;

-- New functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default. Take all of
-- that away and give execute to service_role alone. (create or replace keeps the grants of the replaced ones.)
revoke all on function public.pay_info_json(uuid) from public, anon, authenticated;
revoke all on function public.pay_info(text) from public, anon, authenticated;
revoke all on function public.pay_start(text, text) from public, anon, authenticated;
revoke all on function public.pay_order_created(uuid, text, integer, text, text, integer, text) from public, anon, authenticated;
revoke all on function public.pay_order_status(text, text) from public, anon, authenticated;
revoke all on function public.pay_capture_begin(text, text) from public, anon, authenticated;
revoke all on function public.pay_capture_record(text, text, text, integer, text, integer, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.pay_refund_record(text, integer, integer, text, text) from public, anon, authenticated;
revoke all on function public.pay_flag_record(text, text, text, text) from public, anon, authenticated;
revoke all on function public.pay_webhook_seen(text) from public, anon, authenticated;
revoke all on function public.pay_webhook_record(text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.pay_tokens(uuid[]) from public, anon, authenticated;
revoke all on function public.admin_registration_payments(text, uuid) from public, anon, authenticated;
revoke all on function public.admin_payment_flags() from public, anon, authenticated;
revoke all on function public.admin_payment_resolve(uuid, uuid) from public, anon, authenticated;
revoke all on function public.record_email_attempt(text, text, text, uuid, uuid, uuid, text, text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.pass_undeliverable(uuid) from public, anon, authenticated;
revoke all on function public.admin_pass_counts(text) from public, anon, authenticated;

grant execute on function public.pay_info_json(uuid) to service_role;
grant execute on function public.pay_info(text) to service_role;
grant execute on function public.pay_start(text, text) to service_role;
grant execute on function public.pay_order_created(uuid, text, integer, text, text, integer, text) to service_role;
grant execute on function public.pay_order_status(text, text) to service_role;
grant execute on function public.pay_capture_begin(text, text) to service_role;
grant execute on function public.pay_capture_record(text, text, text, integer, text, integer, timestamptz, text, text) to service_role;
grant execute on function public.pay_refund_record(text, integer, integer, text, text) to service_role;
grant execute on function public.pay_flag_record(text, text, text, text) to service_role;
grant execute on function public.pay_webhook_seen(text) to service_role;
grant execute on function public.pay_webhook_record(text, text, text, text, uuid) to service_role;
grant execute on function public.pay_tokens(uuid[]) to service_role;
grant execute on function public.admin_registration_payments(text, uuid) to service_role;
grant execute on function public.admin_payment_flags() to service_role;
grant execute on function public.admin_payment_resolve(uuid, uuid) to service_role;
grant execute on function public.record_email_attempt(text, text, text, uuid, uuid, uuid, text, text, text, text, text, integer) to service_role;
grant execute on function public.pass_undeliverable(uuid) to service_role;
grant execute on function public.admin_pass_counts(text) to service_role;

commit;
