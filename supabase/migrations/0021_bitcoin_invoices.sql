-- 0021_bitcoin_invoices: paying a sign-up in bitcoin, by an invoice a payment service makes (step 51).
--
-- The site holds no wallet and nobody's bitcoin. The service makes the invoice and says how it stands; these tables keep
-- what the site was told. Additive, in one transaction. Safe to apply while production runs the code from before step 51:
-- the four functions replaced keep their names, their arguments and what they answer, and with no invoice in the table each
-- does what it did. Until it is applied, everything about bitcoin invoices answers 503 bitcoin_not_ready and the rest works
-- as before.
--
--   * bitcoin_invoices: one row per invoice. The sign-up and its event (set null if they are removed), a copy of the pass
--     code, the environment, the attempt, the service's id, the amount in cents and in satoshis, what is missing of a
--     payment that was too little, the network once it is known, the status, times, and a flag with its reason. Its number
--     (SC-0142 on the page) also draws the receipt's sunset. NOT kept: the invoice's text, its address, or anything about
--     the person who paid. The service has them, and the page reads them from it.
--   * bitcoin_events: one row for each change handled, so a repeat does nothing and what happened can be followed.
--
-- The rules are PayPal's (0007), under the same locks, the sign-up's row first and then the invoice's:
--   * the amount is the sign-up's own total_cents, and the satoshis are the ones the invoice was made for;
--   * one open invoice at a time for a sign-up. Open is waiting, seen or underpaid;
--   * paid only from unpaid: payment_status paid, method bitcoin, paid_by null, payment_ref the service's id;
--   * anything that does not fit is recorded and flagged for an owner:
--       amount_mismatch    the sign-up's total, or the satoshis, are not what the invoice was made for
--       already_paid       the sign-up was paid another way first, or twice
--       signup_removed     the sign-up is gone. Dealt with by an owner means that it was sent back, and writes that down
--       dev_real_signup    a payment in the dev environment for a sign-up that is not a test one. It changes nothing
--       underpaid          less came than was asked for. Dealt with by itself when the rest arrives
--   * PayPal and Bitcoin are never both open: starting one closes the other's (pay_order_created, bitcoin_invoice_made). A
--     bitcoin payment that is already on its way cannot be closed, so PayPal then waits for it (pay_start). dev goes with
--     PayPal's sandbox and live with live: nothing done on a preview touches what a real sign-up is paying with.
--   * An invoice that ran out, or was closed, can still be paid by somebody holding its code. The money came: a sign-up
--     that is still unpaid is paid by it, and any other is flagged.
-- Paid writes its entry in the payments record (0020), source bitcoin, in the same transaction; so does money for a sign-up
-- that is gone. A dev payment is never in the record. A refund is recorded by an owner, who sends it from the wallet.
--
-- Functions, for service_role only:
--   bitcoin_invoice_json(id)                      one invoice, as the server reads it
--   bitcoin_signup(token, registration, env)      a sign-up for the pay page or the door, with its invoice. Changes nothing
--   bitcoin_invoice_made(...)                     the service made an invoice for a sign-up
--   bitcoin_change(...)                           how the service says an invoice stands now
--   bitcoin_close, bitcoin_close_paypal           the two that close what else is open, for the three above and pay_order_created
--   bitcoin_entry_back(invoice, actor)            the money of a sign-up that is gone went back: its refund in the record
--   admin_bitcoin_resolve(actor, invoice)         owner: marks a flag as dealt with
-- Replaced:
--   pay_start                a bitcoin payment on its way: not payable, reason bitcoin
--   pay_order_created        closes the invoice that is waiting; an order beside a payment on its way is not offered
--   admin_set_payment        only an owner changes a sign-up the service marked paid; payment_ref stays with its own method
--   admin_numbers_payments   paid in the dev environment is a test, as paid in the sandbox is
--
-- Audit rows, with no staff member: bitcoin_started, bitcoin_seen, bitcoin_underpaid, bitcoin_paid, bitcoin_expired,
-- bitcoin_closed, bitcoin_failed, bitcoin_refunded, bitcoin_flagged; and bitcoin_flag_resolved with the owner. Ids, amounts
-- and codes only.
--
-- Errors, raised as in 0007 (SQLSTATE P0001, a short code as the message):
--   pay_not_found, registration_not_found, not_on_team, owner_only as before
--   bitcoin_not_found        no invoice with that id
--   invalid_pay_call         the arguments break a rule the API should have enforced (DETAIL says which)

begin;

-- ---------------------------------------------------------------- bitcoin_invoices
create table public.bitcoin_invoices (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  number            integer generated always as identity unique,
  registration_id   uuid references public.registrations (id) on delete set null,
  event_id          uuid references public.events (id) on delete set null,
  pass_code         text not null,
  environment       text not null check (environment in ('dev', 'live')),
  attempt           integer not null check (attempt between 1 and 1000),
  service_id        text not null unique check (service_id ~ '^[A-Za-z0-9-]{8,64}$'),
  amount_cents      integer not null check (amount_cents > 0),
  amount_sats       bigint not null check (amount_sats > 0),
  missing_sats      bigint check (missing_sats > 0),
  network           text check (network in ('lightning', 'onchain')),
  status            text not null default 'waiting'
                    check (status in ('waiting', 'seen', 'underpaid', 'paid', 'expired', 'closed', 'failed', 'refunded')),
  expires_at        timestamptz not null,
  seen_at           timestamptz,
  paid_at           timestamptz,
  flag_reason       text check (flag_reason in ('amount_mismatch', 'already_paid', 'signup_removed', 'dev_real_signup', 'underpaid')),
  flagged_at        timestamptz,
  flag_resolved_at  timestamptz,
  flag_resolved_by  uuid references public.staff (id) on delete set null,
  check ((status = 'underpaid') or missing_sats is null),
  check ((flag_reason is null) = (flagged_at is null)),
  check (flag_resolved_at is null or flagged_at is not null)
);
create index bitcoin_invoices_registration_id_idx on public.bitcoin_invoices (registration_id);
create index bitcoin_invoices_event_id_idx on public.bitcoin_invoices (event_id);
create index bitcoin_invoices_flag_resolved_by_idx on public.bitcoin_invoices (flag_resolved_by);
create index bitcoin_invoices_pass_code_idx on public.bitcoin_invoices (pass_code);
create index bitcoin_invoices_open_flags_idx on public.bitcoin_invoices (flagged_at desc) where flagged_at is not null and flag_resolved_at is null;
-- One open invoice at a time for a sign-up, in each environment, whatever the code does.
create unique index bitcoin_invoices_one_open_idx on public.bitcoin_invoices (registration_id, environment)
  where status in ('waiting', 'seen', 'underpaid');

comment on table public.bitcoin_invoices is
  'One row per Bitcoin invoice a payment service made for a sign-up (step 51). Ids, amounts, status and times. Never the invoice''s text, its address or anything about the payer.';
comment on column public.bitcoin_invoices.number is 'The invoice''s number, SC-0142 on the page and the receipt. Its receipt''s sunset is drawn from it.';
comment on column public.bitcoin_invoices.pass_code is 'A copy of the sign-up''s pass code, kept if the sign-up is removed.';
comment on column public.bitcoin_invoices.service_id is 'The payment service''s id for the invoice.';
comment on column public.bitcoin_invoices.amount_sats is 'What the invoice asks for, in satoshis, at the price it was made at.';
comment on column public.bitcoin_invoices.missing_sats is 'What is still to come of a payment that was too little. Null otherwise.';
comment on column public.bitcoin_invoices.network is 'lightning or onchain, once it is known.';
comment on column public.bitcoin_invoices.status is
  'waiting; seen (on-chain, not final yet); underpaid; paid; expired (the price ran out); closed (a newer invoice or PayPal took its place, never offered again); failed; refunded.';
comment on column public.bitcoin_invoices.expires_at is 'Until when the price is held.';
comment on column public.bitcoin_invoices.flag_reason is
  'Why an owner should look: amount_mismatch, already_paid, signup_removed, dev_real_signup, underpaid.';

-- ---------------------------------------------------------------- bitcoin_events
create table public.bitcoin_events (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  invoice_id    uuid not null references public.bitcoin_invoices (id) on delete cascade,
  status        text not null check (status in ('seen', 'underpaid', 'paid', 'expired', 'failed', 'refunded')),
  missing_sats  bigint check (missing_sats > 0),
  source        text not null check (source in ('page', 'notice', 'team')),
  outcome       text not null check (outcome ~ '^[a-z][a-z0-9_]{0,63}$')
);
create index bitcoin_events_invoice_id_idx on public.bitcoin_events (invoice_id);

comment on table public.bitcoin_events is
  'One row for each change of a Bitcoin invoice that was handled: what the service said, who asked it, and what was done. A repeat adds none.';
comment on column public.bitcoin_events.source is 'page (the pay page asked), notice (the service told us) or team (the portal asked).';

comment on column public.registrations.payment_ref is
  'What marked the sign-up paid, while it is: PayPal''s capture id (payment_method paypal) or the Bitcoin service''s invoice id (payment_method bitcoin). Set by the service only. Null otherwise.';

-- ---------------------------------------------------------------- bitcoin_invoice_json
create function public.bitcoin_invoice_json(p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', b.id, 'number', b.number, 'service_id', b.service_id, 'environment', b.environment, 'attempt', b.attempt,
    'status', b.status, 'amount_cents', b.amount_cents, 'amount_sats', b.amount_sats, 'missing_sats', b.missing_sats,
    'network', b.network, 'expires_at', b.expires_at, 'paid_at', b.paid_at,
    'flag', case when b.flag_resolved_at is null then b.flag_reason end,
    'paid_this', coalesce(r.payment_status in ('paid', 'refunded') and r.payment_ref = b.service_id, false)
  )
    from public.bitcoin_invoices as b
    left join public.registrations as r on r.id = b.registration_id
   where b.id = p_id;
$$;
comment on function public.bitcoin_invoice_json(uuid) is
  'One Bitcoin invoice as the server reads it. flag: why an owner should look at it, until one has. paid_this: the sign-up is paid by it. Called by the functions of 0021.';

-- ---------------------------------------------------------------- bitcoin_signup
-- By the pay token (the pay page) or by its id (the door), one of the two. invoice: the one the sign-up is paid by, or the
-- open one, or else the latest.
create function public.bitcoin_signup(p_token text, p_registration_id uuid, p_environment text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_reg      public.registrations%rowtype;
  v_info     jsonb;
  v_reason   text;
  v_invoice  uuid;
begin
  if p_environment is null or p_environment not in ('dev', 'live') then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'environment must be dev or live';
  end if;
  if (p_token is null) = (p_registration_id is null) then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'a token or a sign-up, one of the two';
  end if;
  select * into v_reg from public.registrations
   where (p_token is not null and pay_token = p_token) or (p_registration_id is not null and id = p_registration_id);
  if not found then
    raise exception using errcode = 'P0001', message = 'pay_not_found';
  end if;
  v_info := public.pay_info_json(v_reg.id);

  -- The same words as pay_start.
  v_reason := case
    when v_reg.payment_status <> 'unpaid' then 'not_unpaid'
    when v_reg.total_cents <= 0 then 'nothing_owed'
    when (v_info ->> 'event_over')::boolean then 'event_over'
    when (v_info ->> 'pending')::boolean then 'pending'
  end;

  select b.id into v_invoice
    from public.bitcoin_invoices as b
   where b.registration_id = v_reg.id and b.environment = p_environment
   order by (v_reg.payment_ref is not null and b.service_id = v_reg.payment_ref) desc,
            (b.status in ('waiting', 'seen', 'underpaid')) desc, b.attempt desc
   limit 1;

  return jsonb_build_object(
    'registration_id', v_reg.id,
    'payable',         v_reason is null,
    'reason',          v_reason,
    'info',            v_info,
    'amount_cents',    v_reg.total_cents,
    'pass_code',       v_reg.pass_code,
    'invoice',         public.bitcoin_invoice_json(v_invoice),
    'next_attempt',    (select coalesce(max(b.attempt), 0) + 1 from public.bitcoin_invoices as b
                         where b.registration_id = v_reg.id and b.environment = p_environment)
  );
end;
$$;
comment on function public.bitcoin_signup(text, uuid, text) is
  'Whether a sign-up can be paid in bitcoin now, with its invoice (the one that paid it, the open one, or the latest) and the number of the next attempt. Changes nothing. Called by /api/pay and /api/admin.';

-- ---------------------------------------------------------------- bitcoin_invoice_made
create function public.bitcoin_invoice_made(
  p_id               uuid,     -- ours, sent to the service as its order_id
  p_registration_id  uuid,
  p_environment      text,
  p_attempt          integer,
  p_service_id       text,
  p_amount_cents     integer,
  p_amount_sats      bigint,
  p_expires_at       timestamptz
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reg      public.registrations%rowtype;
  v_payable  boolean;
begin
  if p_environment is null or p_environment not in ('dev', 'live') then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'environment must be dev or live';
  end if;
  if p_id is null or p_expires_at is null or coalesce(p_amount_cents, 0) <= 0 or coalesce(p_amount_sats, 0) <= 0 or coalesce(p_attempt, 0) < 1 then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'an id, a time, amounts and an attempt are needed';
  end if;

  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'registration_not_found';
  end if;

  -- Still the sign-up the invoice was made for, with no payment on its way by either service. If anything changed while the
  -- invoice was being made, it is recorded as closed and never offered: nobody is asked to pay it.
  v_payable := v_reg.payment_status = 'unpaid' and v_reg.total_cents = p_amount_cents
    and not coalesce((public.pay_info_json(v_reg.id) ->> 'pending')::boolean, false)
    and not exists (select 1 from public.bitcoin_invoices as b
                     where b.registration_id = v_reg.id and b.environment = p_environment and b.status in ('seen', 'underpaid'));

  if v_payable then
    -- One open at a time: an invoice still waiting gives way to this one, and so does PayPal's open order.
    perform public.bitcoin_close(v_reg.id, p_environment);
    perform public.bitcoin_close_paypal(v_reg.id, p_environment);
  end if;

  insert into public.bitcoin_invoices (id, registration_id, event_id, pass_code, environment, attempt, service_id, amount_cents,
                                       amount_sats, status, expires_at)
  values (p_id, v_reg.id, v_reg.event_id, v_reg.pass_code, p_environment, p_attempt, p_service_id, p_amount_cents,
          p_amount_sats, case when v_payable then 'waiting' else 'closed' end, p_expires_at);
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (null, 'bitcoin_started', 'bitcoin_invoice', p_id,
          jsonb_build_object('registration_id', v_reg.id, 'event_id', v_reg.event_id, 'environment', p_environment,
                             'attempt', p_attempt, 'amount_cents', p_amount_cents, 'amount_sats', p_amount_sats,
                             'offered', v_payable));

  return jsonb_build_object('payable', v_payable, 'info', public.pay_info_json(v_reg.id), 'invoice', public.bitcoin_invoice_json(p_id));
end;
$$;

comment on function public.bitcoin_invoice_made(uuid, uuid, text, integer, text, integer, bigint, timestamptz) is
  'Records an invoice the service made for a sign-up, under its row lock, and closes what else was open for it: an older invoice still waiting, and PayPal''s order. An invoice for a sign-up that no longer owes that amount, or has a payment on its way, is recorded as closed and not offered.';

-- ---------------------------------------------------------------- bitcoin_close, bitcoin_close_paypal
-- Both are called with the sign-up's row locked.
create function public.bitcoin_close(p_registration_id uuid, p_environment text)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  with gone as (
    update public.bitcoin_invoices set status = 'closed', updated_at = now()
     where registration_id = p_registration_id and environment = p_environment and status = 'waiting'
    returning id, registration_id, event_id, environment
  )
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  select null, 'bitcoin_closed', 'bitcoin_invoice', g.id,
         jsonb_build_object('registration_id', g.registration_id, 'event_id', g.event_id, 'environment', g.environment)
    from gone as g;
$$;
comment on function public.bitcoin_close(uuid, text) is
  'Closes a sign-up''s waiting invoice, because another way to pay takes its place. Called with the sign-up''s row locked.';

create function public.bitcoin_close_paypal(p_registration_id uuid, p_environment text)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  with gone as (
    update public.payments set status = 'voided', updated_at = now()
     where registration_id = p_registration_id and status in ('created', 'approved')
       and environment = case p_environment when 'dev' then 'sandbox' else 'live' end
    returning id, registration_id, event_id, pass_code, order_id, environment
  )
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  select null, 'payment_voided', 'payment', g.id,
         jsonb_build_object('registration_id', g.registration_id, 'event_id', g.event_id, 'pass_code', g.pass_code,
                            'order_id', g.order_id, 'environment', g.environment, 'reason', 'bitcoin')
    from gone as g;
$$;
comment on function public.bitcoin_close_paypal(uuid, text) is
  'Closes a sign-up''s open PayPal orders, which are then never captured, because a Bitcoin invoice takes their place. dev goes with the sandbox. Called with the sign-up''s row locked.';

-- ---------------------------------------------------------------- bitcoin_entry_back
-- The money of a sign-up that is gone, sent back: the entry the invoice wrote has its time, its pass code and its amount, and
-- no sign-up any more. Once it is back there is nothing left of it, so a second time does nothing.
create function public.bitcoin_entry_back(p_invoice_id uuid, p_actor uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select public.payment_entry_back('refund', x.id, x.left_cents, now(), p_actor, case when p_actor is null then 'bitcoin' else 'team' end, null)
    from (select e.id, public.payment_entry_left(e.id) as left_cents
            from public.bitcoin_invoices as b
            join public.payment_entries as e
              on e.kind = 'payment' and e.source = 'bitcoin' and e.registration_id is null
             and e.happened_at = b.paid_at and e.amount_cents = b.amount_cents and e.pass_code is not distinct from b.pass_code
           where b.id = p_invoice_id and b.environment = 'live' and b.registration_id is null
           order by e.created_at desc
           limit 1) as x
   where x.left_cents > 0;
$$;
comment on function public.bitcoin_entry_back(uuid, uuid) is
  'Writes down that a Bitcoin payment for a sign-up that was removed went back, by an owner (p_actor) or by the service (null). Called by bitcoin_change and admin_bitcoin_resolve with the invoice''s row locked.';

-- ---------------------------------------------------------------- bitcoin_change
-- What the service says of an invoice now, as the server read it from the service. What cannot follow from where the
-- invoice stands changes nothing: a paid one can only be refunded, and one that is on its way does not run out.
create function public.bitcoin_change(
  p_service_id    text,
  p_invoice_id    uuid,          -- ours, as the service gives it back, or null when it gives none
  p_environment   text,
  p_status        text,          -- waiting, seen, underpaid, paid, expired, failed or refunded
  p_amount_sats   bigint,        -- what the service says it asked for
  p_missing_sats  bigint,        -- underpaid only
  p_network       text,          -- lightning, onchain or null
  p_paid_at       timestamptz,   -- when it was paid, or null for now
  p_source        text           -- page, notice or team
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rid      uuid;
  v_reg      public.registrations%rowtype;
  v_inv      public.bitcoin_invoices%rowtype;
  v_at       timestamptz := coalesce(p_paid_at, now());
  v_flag     text;
  v_outcome  text := p_status;
  v_test     boolean;            -- a dev payment for a sign-up that is not a test one
  v_other    boolean := false;   -- another invoice of the sign-up has its own payment on its way
  v_entry    record;
begin
  if p_source is null or p_source not in ('page', 'notice', 'team') then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'source must be page, notice or team';
  end if;
  if p_status is null or p_status not in ('waiting', 'seen', 'underpaid', 'paid', 'expired', 'failed', 'refunded') then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'unknown status';
  end if;
  if p_status = 'underpaid' and coalesce(p_missing_sats, 0) <= 0 then
    raise exception using errcode = 'P0001', message = 'invalid_pay_call', detail = 'underpaid needs what is missing';
  end if;

  -- Another site's charge under the same key, or this site's in the other environment, is not ours to touch.
  select registration_id into v_rid from public.bitcoin_invoices
   where service_id = p_service_id and environment = p_environment and (p_invoice_id is null or id = p_invoice_id);
  if not found then
    return jsonb_build_object('changed', false, 'outcome', 'not_ours');
  end if;
  -- The sign-up's row first, then the invoice's: the order a removal takes them in.
  if v_rid is not null then
    select * into v_reg from public.registrations where id = v_rid for update;
  end if;
  select * into v_inv from public.bitcoin_invoices where service_id = p_service_id for update;
  if v_inv.registration_id is null then
    v_reg := null; -- removed meanwhile
  end if;

  if not (case p_status
       when 'seen'      then v_inv.status not in ('seen', 'paid', 'refunded')
       when 'underpaid' then v_inv.status not in ('paid', 'refunded')
                         and (v_inv.status <> 'underpaid' or v_inv.missing_sats is distinct from p_missing_sats)
                         -- one an owner has dealt with stays dealt with
                         and (v_inv.flag_reason is distinct from 'underpaid' or v_inv.flag_resolved_at is null)
       when 'paid'      then v_inv.status not in ('paid', 'refunded')
       when 'expired'   then v_inv.status = 'waiting'
       when 'failed'    then v_inv.status in ('waiting', 'seen')
       when 'refunded'  then v_inv.status in ('underpaid', 'paid')
       else false end) then
    return jsonb_build_object('changed', false, 'outcome', 'no_change', 'invoice', public.bitcoin_invoice_json(v_inv.id),
                              'info', public.pay_info_json(v_reg.id));
  end if;

  v_test := p_environment = 'dev' and not coalesce(public.email_is_reserved(v_reg.contact_email), false);
  if v_reg.id is not null and p_status in ('seen', 'underpaid') and v_inv.status not in ('waiting', 'seen', 'underpaid') then
    -- Money for an invoice that had run out or was closed. It is open again, and what took its place is not.
    v_other := exists (select 1 from public.bitcoin_invoices as b
                        where b.registration_id = v_reg.id and b.environment = p_environment and b.status in ('seen', 'underpaid'));
    if v_other and (p_status = 'seen' or v_inv.flag_reason = 'underpaid') then
      return jsonb_build_object('changed', false, 'outcome', 'no_change', 'invoice', public.bitcoin_invoice_json(v_inv.id),
                                'info', public.pay_info_json(v_reg.id));
    end if;
    perform public.bitcoin_close(v_reg.id, p_environment);
    perform public.bitcoin_close_paypal(v_reg.id, p_environment);
  end if;

  if p_status = 'paid' then
    v_flag := case
      when v_reg.id is null then 'signup_removed'
      when v_test then 'dev_real_signup'
      -- the satoshis, the total, or a part an owner has already dealt with
      when p_amount_sats is distinct from v_inv.amount_sats or v_inv.amount_cents <> v_reg.total_cents
           or (v_inv.flag_reason = 'underpaid' and v_inv.flag_resolved_by is not null) then 'amount_mismatch'
      when v_reg.payment_status <> 'unpaid' then 'already_paid'
    end;
  elsif p_status = 'underpaid' then
    v_flag := case when v_test then 'dev_real_signup' else 'underpaid' end;
  end if;

  update public.bitcoin_invoices
     set status = case when v_other then status else p_status end, updated_at = now(),
         missing_sats = case when p_status = 'underpaid' and not v_other then p_missing_sats end,
         network = coalesce(p_network, network),
         seen_at = case when p_status in ('seen', 'underpaid', 'paid') then coalesce(seen_at, now()) else seen_at end,
         paid_at = case when p_status = 'paid' then v_at else paid_at end
   where id = v_inv.id;

  if v_flag is not null then
    update public.bitcoin_invoices
       set flag_reason = v_flag, flagged_at = now(), flag_resolved_at = null, flag_resolved_by = null
     where id = v_inv.id;
    v_outcome := case v_flag when 'underpaid' then 'underpaid' when 'dev_real_signup' then 'test' else 'flagged' end;
  elsif p_status in ('paid', 'refunded') then
    -- The rest came, or the money went back: what was flagged for that is dealt with.
    update public.bitcoin_invoices set flag_resolved_at = now(), flag_resolved_by = null
     where id = v_inv.id and flagged_at is not null and flag_resolved_at is null;
  end if;

  if p_status = 'paid' and v_flag is null then
    update public.registrations
       set payment_status = 'paid', payment_method = 'bitcoin', paid_at = v_at, paid_by = null, payment_note = null,
           payment_ref = v_inv.service_id
     where id = v_reg.id;
    perform public.bitcoin_close(v_reg.id, p_environment);
  end if;

  -- The record (0020), and never a dev payment. Money a sign-up does not owe waits for an owner, as PayPal's does.
  if p_environment = 'live' and p_status = 'paid' and (v_flag is null or v_flag = 'signup_removed') then
    perform public.payment_entry_in('bitcoin', v_inv.amount_cents, v_reg.id, v_inv.event_id, v_inv.pass_code, v_at, null, 'bitcoin', null, null);
  end if;

  -- The service gave a payment back: the sign-up it paid is refunded, as an owner's refund makes it. Where the sign-up is gone,
  -- the record alone.
  if p_status = 'refunded' and v_reg.id is null then
    perform public.bitcoin_entry_back(v_inv.id, null);
  elsif p_status = 'refunded' and v_reg.payment_status = 'paid' and v_reg.payment_ref = v_inv.service_id then
    update public.registrations set payment_status = 'refunded' where id = v_reg.id;
    select * into v_entry from public.payment_entry_standing(v_reg.id);
    if v_entry.id is not null and v_entry.method = 'bitcoin' then
      perform public.payment_entry_back('refund', v_entry.id, v_entry.left_cents, now(), null, 'bitcoin', null);
    end if;
  end if;

  insert into public.bitcoin_events (invoice_id, status, missing_sats, source, outcome)
  values (v_inv.id, p_status, case when p_status = 'underpaid' then p_missing_sats end, p_source, v_outcome);
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (null, case when v_flag is not null and v_flag <> 'underpaid' then 'bitcoin_flagged' else 'bitcoin_' || p_status end,
          'bitcoin_invoice', v_inv.id,
          jsonb_build_object('registration_id', v_inv.registration_id, 'event_id', v_inv.event_id, 'pass_code', v_inv.pass_code,
                             'environment', p_environment, 'amount_cents', v_inv.amount_cents, 'amount_sats', v_inv.amount_sats,
                             'missing_sats', case when p_status = 'underpaid' then p_missing_sats end,
                             'network', coalesce(p_network, v_inv.network), 'was', v_inv.status, 'source', p_source,
                             'marked_paid', p_status = 'paid' and v_flag is null, 'reason', v_flag));

  return jsonb_build_object('changed', true, 'outcome', v_outcome, 'flag', v_flag, 'invoice', public.bitcoin_invoice_json(v_inv.id),
                            'info', public.pay_info_json(v_reg.id));
end;
$$;
comment on function public.bitcoin_change(text, uuid, text, text, bigint, bigint, text, timestamptz, text) is
  'What the payment service says of one of our invoices now. Paid for exactly what it was made for marks an unpaid sign-up paid and writes the payments record; anything that does not fit is flagged. The same again changes nothing; a charge that is not ours, or is in the other environment, is not_ours.';

-- ---------------------------------------------------------------- admin_bitcoin_resolve
create function public.admin_bitcoin_resolve(p_actor uuid, p_invoice_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rid  uuid;
  v_inv  public.bitcoin_invoices%rowtype;
begin
  perform public.admin_actor(p_actor, true);
  select registration_id into v_rid from public.bitcoin_invoices where id = p_invoice_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'bitcoin_not_found';
  end if;
  if v_rid is not null then
    perform 1 from public.registrations where id = v_rid for update;
  end if;
  select * into v_inv from public.bitcoin_invoices where id = p_invoice_id for update;
  if v_inv.flagged_at is null or v_inv.flag_resolved_at is not null then
    return jsonb_build_object('changed', false);
  end if;
  -- A payment that stayed too little, once an owner has dealt with it, is no longer open: the sign-up can be paid again.
  update public.bitcoin_invoices
     set flag_resolved_at = now(), flag_resolved_by = p_actor, updated_at = now(),
         status = case when status = 'underpaid' then 'closed' else status end,
         missing_sats = null
   where id = v_inv.id;
  -- Money for a sign-up that is gone is in the record since it came, and nothing but this can take it out again.
  if v_inv.flag_reason = 'signup_removed' then
    perform public.bitcoin_entry_back(v_inv.id, p_actor);
  end if;
  insert into public.audit_log (staff_id, action, target_type, target_id, details)
  values (p_actor, 'bitcoin_flag_resolved', 'bitcoin_invoice', v_inv.id,
          jsonb_build_object('registration_id', v_inv.registration_id, 'event_id', v_inv.event_id, 'pass_code', v_inv.pass_code,
                             'reason', v_inv.flag_reason, 'environment', v_inv.environment));
  return jsonb_build_object('changed', true);
end;
$$;
comment on function public.admin_bitcoin_resolve(uuid, uuid) is
  'Owner only: marks a flagged Bitcoin payment as dealt with (sent back from the wallet, or settled with the person). One for a sign-up that was removed is written down as sent back. Called by /api/admin only.';

-- ---------------------------------------------------------------- the four replaced
-- Each as it was, with the lines marked 0021 added or changed.
create or replace function public.pay_start(p_token text, p_environment text)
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
    -- 0021: a bitcoin payment on its way cannot be closed, so nothing is started beside it
    when exists (select 1 from public.bitcoin_invoices as b where b.registration_id = v_reg.id and b.status in ('seen', 'underpaid')
                    and b.environment = case p_environment when 'sandbox' then 'dev' else 'live' end) then 'bitcoin'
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

create or replace function public.pay_order_created(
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
  v_payable := v_reg.payment_status = 'unpaid' and v_reg.total_cents = p_amount_cents and coalesce(p_currency, '') = 'USD'
    -- 0021: nor beside a bitcoin payment that is on its way
    and not exists (select 1 from public.bitcoin_invoices as b where b.registration_id = v_reg.id and b.status in ('seen', 'underpaid')
                       and b.environment = case p_environment when 'sandbox' then 'dev' else 'live' end);
  v_status := case when not v_payable then 'voided'
                   when upper(coalesce(p_order_status, '')) = 'APPROVED' then 'approved'
                   else 'created' end;

  insert into public.payments (registration_id, event_id, pass_code, environment, attempt, order_id, status, amount_cents, currency)
  values (v_reg.id, v_reg.event_id, v_reg.pass_code, p_environment, p_attempt, p_order_id, v_status, p_amount_cents,
          coalesce(p_currency, 'USD'))
  on conflict (order_id) do nothing
  returning * into v_pay;

  if v_pay.id is not null then
    -- 0021: PayPal takes the place of the invoice that was waiting
    if v_payable then
      perform public.bitcoin_close(v_reg.id, case p_environment when 'sandbox' then 'dev' else 'live' end);
    end if;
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
  if v_role <> 'owner' and v_reg.payment_ref is not null and v_reg.payment_method in ('paypal', 'bitcoin') then  -- 0021: or the Bitcoin service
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
    -- 0021: it stays while the method does, whichever service set it
    v_ref := case when v_reg.payment_status = 'paid' and p_method = v_reg.payment_method then v_reg.payment_ref end;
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
                -- 0021: and in the Bitcoin service's dev environment
                when exists (select 1 from public.bitcoin_invoices as b where b.service_id = r.payment_ref and b.environment = 'dev') then 'test'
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
  'Numbers (step 27), owners: how the sign-ups paid, per event and across every event but drafts: paid at check-in by method, paid online with PayPal or by a Bitcoin invoice, comp, free, refunded and unpaid, as counts and cents; from step 49 also what PayPal gave back in part, the money of sign-ups removed since, and tests (PayPal''s sandbox, the Bitcoin service''s dev environment), so the first four add up to the payments record. Called by /api/admin only.';

-- ---------------------------------------------------------------- grants
-- As in 0007 and 0010: a new table, a new sequence and a new function are open to anon and authenticated by default in
-- Supabase. Take all of it away.
alter table public.bitcoin_invoices enable row level security;
alter table public.bitcoin_events enable row level security;
revoke all on table public.bitcoin_invoices from anon, authenticated, service_role;
revoke all on table public.bitcoin_events from anon, authenticated, service_role;
revoke all on sequence public.bitcoin_invoices_number_seq from anon, authenticated;
grant select, insert, update on table public.bitcoin_invoices to service_role;
grant select, insert on table public.bitcoin_events to service_role;
grant usage, select on sequence public.bitcoin_invoices_number_seq to service_role;

revoke all on function public.bitcoin_invoice_json(uuid) from public, anon, authenticated;
revoke all on function public.bitcoin_signup(text, uuid, text) from public, anon, authenticated;
revoke all on function public.bitcoin_invoice_made(uuid, uuid, text, integer, text, integer, bigint, timestamptz) from public, anon, authenticated;
revoke all on function public.bitcoin_close(uuid, text) from public, anon, authenticated;
revoke all on function public.bitcoin_close_paypal(uuid, text) from public, anon, authenticated;
revoke all on function public.bitcoin_entry_back(uuid, uuid) from public, anon, authenticated;
revoke all on function public.bitcoin_change(text, uuid, text, text, bigint, bigint, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.admin_bitcoin_resolve(uuid, uuid) from public, anon, authenticated;
revoke all on function public.pay_start(text, text) from public, anon, authenticated;
revoke all on function public.pay_order_created(uuid, text, integer, text, text, integer, text) from public, anon, authenticated;
revoke all on function public.admin_set_payment(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_numbers_payments() from public, anon, authenticated;

grant execute on function public.bitcoin_invoice_json(uuid) to service_role;
grant execute on function public.bitcoin_signup(text, uuid, text) to service_role;
grant execute on function public.bitcoin_invoice_made(uuid, uuid, text, integer, text, integer, bigint, timestamptz) to service_role;
grant execute on function public.bitcoin_close(uuid, text) to service_role;
grant execute on function public.bitcoin_close_paypal(uuid, text) to service_role;
grant execute on function public.bitcoin_entry_back(uuid, uuid) to service_role;
grant execute on function public.bitcoin_change(text, uuid, text, text, bigint, bigint, text, timestamptz, text) to service_role;
grant execute on function public.admin_bitcoin_resolve(uuid, uuid) to service_role;
grant execute on function public.pay_start(text, text) to service_role;
grant execute on function public.pay_order_created(uuid, text, integer, text, text, integer, text) to service_role;
grant execute on function public.admin_set_payment(uuid, uuid, text, text, text) to service_role;
grant execute on function public.admin_numbers_payments() to service_role;

commit;
