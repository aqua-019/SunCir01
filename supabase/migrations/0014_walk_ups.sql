-- 0014_walk_ups: walk-ups at the door (step 24). On event day a team member adds a sign-up for someone who walks up:
-- the same sign-up the public form makes, through register_signup_v2 with its rules and its lock unchanged, then, in
-- the same transaction, the payment taken at the door and the check-in.
--
-- Additive only, in one transaction, and safe to apply while production still runs the code before step 24:
--   * registrations gains walk_up (boolean, not null, default false). Every insert before this step leaves it false;
--     nothing is dropped or renamed;
--   * admin_registration_json keeps its name, argument and answer, and gains walk_up. The code before step 24 reads
--     the keys it knows and leaves the rest;
--   * admin_add_walk_up is new. Until it is there, /api/admin answers Add a walk-up with 503 walkups_not_ready and
--     everything else works.
--
-- admin_add_walk_up(p_actor, ...register_signup_v2's arguments but the privacy note..., p_paid_method, p_check_in)
--   * the actor must be an active owner or staff member (admin_actor);
--   * the sign-up is register_signup_v2's, with no privacy note: the event row is locked, a draft is not found, a past
--     or not-open event is refused (event_not_open), the price must be the event row's (price_changed), and capacity
--     holds (event_full, detail: the places left), exactly as on the public form;
--   * p_paid_method: cash, card, paypal, venmo, zelle, bitcoin or other when it was paid at the door; null when the
--     person pays later, and always null for a free sign-up (invalid_admin_call otherwise). It is recorded as the
--     portal's Paid records it: paid_at now, paid_by the actor;
--   * p_check_in: true checks in every person on the sign-up now, by the actor;
--   * the sign-up is marked walk_up, and one audit_log row, walk_up_added, records who added it (staff_id) with ids
--     and counts only: never a name, an email address, a phone number or an answer;
--   * a repeated p_request_id answers the first walk-up and saves nothing again; a request_id that a sign-up from the
--     public form already holds is refused (request_conflict).
--   Answers { registration_id, replayed, pass_code, registration (admin_registration_json), totals (admin_event_totals) }.
--
-- Errors are raised with SQLSTATE P0001 and a short code as the message, as in 0005 and 0011.

begin;

-- ---------------------------------------------------------------- registrations.walk_up
alter table public.registrations add column walk_up boolean not null default false;
comment on column public.registrations.walk_up is
  'True when a team member added the sign-up at the door (admin_add_walk_up, step 24). Who added it is the walk_up_added audit row''s staff_id.';

comment on column public.audit_log.action is
  'sign_in, sign_out, password_changed, staff_added, staff_reactivated, staff_updated, staff_deactivated, staff_password_reset, message_status; from step 5 payment, checkin, checkin_undo, registration_corrected, registration_removed, export; step 6 and 7 add the email and payment actions; step 8 adds the event, result, record and claim actions; step 9 media_upload_started, media_uploaded, media_updated, media_placed, media_featured, media_deleted, media_cleared; from step 11 site_draft_saved, site_published, site_discarded, site_restored; step 24 walk_up_added.';

-- ---------------------------------------------------------------- admin_registration_json (replaced: walk_up)
-- 0011's, with walk_up added. Same name, argument and answer otherwise.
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
    'walk_up',            r.walk_up,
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
   where r.id = p_registration_id;
$$;
comment on function public.admin_registration_json(uuid) is
  'One sign-up as the portal shows it: contact, consents, waiver name, total, payment, its answers and waiver (step 15), whether it was a walk-up (step 24) and its people in sign-up order with their answers. Null when there is no such sign-up.';

-- ---------------------------------------------------------------- admin_add_walk_up
create function public.admin_add_walk_up(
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
comment on function public.admin_add_walk_up(uuid, uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, integer, text, jsonb, integer, jsonb, text, boolean) is
  'Owners and staff: one walk-up at the door. The sign-up through register_signup_v2 (its rules and lock), then the payment taken at the door and the check-in, in one transaction, with one walk_up_added audit row (ids and counts only). A repeated request_id answers the first walk-up. Called by /api/admin only.';

-- ---------------------------------------------------------------- grants
-- New and remade functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default.
-- Take all of that away and give execute to service_role alone. (A replaced function keeps its grants; they are
-- set again here all the same.)
revoke all on function public.admin_registration_json(uuid) from public, anon, authenticated;
revoke all on function public.admin_add_walk_up(uuid, uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, integer, text, jsonb, integer, jsonb, text, boolean) from public, anon, authenticated;

grant execute on function public.admin_registration_json(uuid) to service_role;
grant execute on function public.admin_add_walk_up(uuid, uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, integer, text, jsonb, integer, jsonb, text, boolean) to service_role;

commit;
