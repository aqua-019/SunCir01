-- 0011_forms: the forms' questions and the waiver (step 15). The team adds questions to sign-up, the booking request,
-- the volunteer form and Message the team in the site document (forms, schema 4: lib/site/spec.js); the answers are
-- saved with the sign-up, each person and the message, with the number of the site version that asked them. Each
-- sign-up also records the waiver it accepted, word for word, as that version worded it.
--
-- Additive only, in one transaction, and safe to apply while production still runs the step 14 code:
--   * no table or column is dropped or renamed; the new columns have defaults, so step 14's inserts still work;
--   * register_signup and submit_message keep their names, arguments and answers: each is now a thin call to its _v2
--     with no answers and no waiver, which saves exactly what it saved before. A later migration may drop them once
--     no deployed code calls them;
--   * admin_registration_json, admin_list_messages and message_for_notice answer what they answered, each gaining
--     answers (and the sign-up its form version and waiver); site_changed_keys counts forms as one key, as
--     countChanges in lib/site/schema.js does.
--
--   * waiver_texts: one row per waiver wording ever accepted: its sha256 (64 hex characters, unique, over [title, text,
--     full] as JSON in UTF-8, worked out by /api/register), the heading with the event's name filled in, the short
--     text and the full text. Rows are only ever added: service_role may select and insert, never update or delete.
--   * registrations: answers (the sign-up's own), form_version (the site version the sign-up was sent from; 0 for
--     the default document), waiver_id and waiver_version (the version whose words the waiver was). entrants: answers
--     (that person's). messages: answers and form_version. Each answers is a JSON array of at most 32 KB as text,
--     every question asked, in the form's order: { id, label, type, value, shown }.
--   * Functions, all for service_role only:
--       register_signup_v2(...the 13 arguments, answers, form_version, waiver)   one sign-up, with its answers and waiver
--       submit_message_v2(...the 8 arguments, answers, form_version)             one message, with its answers
--       site_form_version(number)        a version's questions may still be answered: see below
--       admin_waiver(id)                 one waiver's words and when it was first accepted
--
-- Answers are personal information, kept like contact details: they go with their sign-up or message when it is
-- removed (admin_remove_registration deletes the rows that hold them), never into audit_log, and never into a public
-- function's answer.
--
-- site_form_version(p_number): which questions a form sent from version p_number is checked against.
--   * a version that was ever published: { number, doc, published_at, live_until }, live_until being when the next
--     version was published (null while it is the live one). /api/register and /api/message accept it while it is
--     live and for 24 hours after live_until;
--   * 0, the default document: { number: 0, doc: null, live_until }, live_until being the first publish (null while
--     nothing has been published);
--   * null: the version live now, as above (0 when nothing is published);
--   * any other number (a draft, a version never published, or no version at all): null.

begin;

-- ---------------------------------------------------------------- waiver_texts
create table public.waiver_texts (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  sha256      text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  title       text not null check (char_length(title) <= 400),
  text        text not null check (char_length(text) <= 4000),
  full_text   text not null check (char_length(full_text) <= 16000)
);
comment on table public.waiver_texts is
  'Every waiver wording a sign-up accepted, word for word: the heading (with the event''s name), the short text and the full text. Rows are only ever added.';
comment on column public.waiver_texts.sha256 is
  'sha256 over [title, text, full] as JSON in UTF-8 (lib/forms.js waiverSha), as 64 lower-case hex characters. One row per wording.';
comment on column public.waiver_texts.created_at is 'When a sign-up first accepted this wording.';

alter table public.waiver_texts enable row level security;
revoke all on table public.waiver_texts from anon, authenticated, service_role;
grant select, insert on table public.waiver_texts to service_role;

-- ---------------------------------------------------------------- the answers columns
alter table public.registrations
  add column answers jsonb not null default '[]'::jsonb
    constraint registrations_answers_check check (jsonb_typeof(answers) = 'array' and octet_length(answers::text) <= 32768),
  add column form_version integer check (form_version >= 0),
  add column waiver_id uuid references public.waiver_texts (id) on delete restrict,
  add column waiver_version integer check (waiver_version >= 0);
comment on column public.registrations.answers is
  'The sign-up''s answers to the questions asked once per sign-up, as asked: [{ id, label, type, value, shown }]. Personal information.';
comment on column public.registrations.form_version is 'The site version the sign-up was sent from (0: the default document). Null before step 15.';
comment on column public.registrations.waiver_id is 'The waiver wording the sign-up accepted. Null before step 15.';
comment on column public.registrations.waiver_version is 'The site version whose words that waiver was. Null before step 15.';
create index registrations_waiver_id_idx on public.registrations (waiver_id);

alter table public.entrants
  add column answers jsonb not null default '[]'::jsonb
    constraint entrants_answers_check check (jsonb_typeof(answers) = 'array' and octet_length(answers::text) <= 32768);
comment on column public.entrants.answers is
  'This person''s answers to the questions asked for each person, as asked: [{ id, label, type, value, shown }]. Personal information.';

alter table public.messages
  add column answers jsonb not null default '[]'::jsonb
    constraint messages_answers_check check (jsonb_typeof(answers) = 'array' and octet_length(answers::text) <= 32768),
  add column form_version integer check (form_version >= 0);
comment on column public.messages.answers is
  'The answers to the form''s questions, as asked: [{ id, label, type, value, shown }]. Personal information.';
comment on column public.messages.form_version is 'The site version the message was sent from (0: the default document). Null before step 15 and for claims.';

-- ---------------------------------------------------------------- register_signup_v2
-- register_signup as 0008 left it, with three more arguments: the sign-up's answers, the version it was sent from,
-- and the waiver it accepted ({ sha256, title, text, full }, or null). An entrant in p_entrants may carry answers.
-- A replayed request answers the saved sign-up and saves nothing again.
create function public.register_signup_v2(
  p_request_id          uuid,
  p_event_slug          text,
  p_entrants            jsonb,    -- [{ "full_name": "Ana Ruiz", "division": "adult", "answers": [...] }, ...], in sign-up order
  p_contact_email       text,
  p_contact_phone       text,     -- null when not given
  p_news_opt_in         boolean,
  p_waiver_signed_name  text,
  p_guardian_confirmed  boolean,
  p_photo_permission    boolean,
  p_privacy_note        text,     -- null when not given
  p_pass_code           text,     -- made by the API
  p_total_cents         integer,  -- worked out by the API from the event row; checked again here
  p_payment_status      text,     -- 'free' or 'unpaid'
  p_answers             jsonb,    -- the sign-up's own answers: [] for none
  p_form_version        integer,  -- the site version it was sent from; null before step 15
  p_waiver              jsonb     -- { sha256, title, text, full }, or null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event       public.events%rowtype;
  v_reg         public.registrations%rowtype;
  v_people      integer;
  v_adults      integer;
  v_youth       integer;
  v_going       integer;
  v_expected    bigint;
  v_replayed    boolean := false;
  v_constraint  text;
  v_answers     jsonb := coalesce(p_answers, '[]'::jsonb);
  v_waiver_id   uuid;
begin
  -- The API validates everything first. These checks keep the rows sound even if it did not.
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'request_id is missing';
  end if;
  if jsonb_typeof(p_entrants) is distinct from 'array' then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'entrants is not an array';
  end if;
  v_people := jsonb_array_length(p_entrants);
  if v_people < 1 or v_people > 8 then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'entrants must hold 1 to 8 people';
  end if;
  select count(*) filter (where e ->> 'division' = 'adult'),
         count(*) filter (where e ->> 'division' = 'youth')
    into v_adults, v_youth
    from jsonb_array_elements(p_entrants) as e;
  if v_adults + v_youth <> v_people then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'every division must be adult or youth';
  end if;
  if exists (select 1 from jsonb_array_elements(p_entrants) as e
              where jsonb_typeof(e -> 'full_name') is distinct from 'string'
                 or btrim(e ->> 'full_name') = ''
                 or char_length(e ->> 'full_name') > 80) then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'every entrant needs a name of 1 to 80 characters';
  end if;
  if exists (select 1 from jsonb_array_elements(p_entrants) as e
              where e ? 'answers' and (jsonb_typeof(e -> 'answers') is distinct from 'array'
                                       or octet_length((e -> 'answers')::text) > 32768)) then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'an entrant''s answers must be a list of at most 32 KB';
  end if;
  if jsonb_typeof(v_answers) <> 'array' or octet_length(v_answers::text) > 32768 then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'answers must be a list of at most 32 KB';
  end if;
  if p_form_version < 0 then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'form version must be 0 or more';
  end if;
  if p_waiver is not null and (
       jsonb_typeof(p_waiver) <> 'object'
       or coalesce(p_waiver ->> 'sha256', '') !~ '^[0-9a-f]{64}$'
       or jsonb_typeof(p_waiver -> 'title') is distinct from 'string'
       or jsonb_typeof(p_waiver -> 'text') is distinct from 'string'
       or jsonb_typeof(p_waiver -> 'full') is distinct from 'string') then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'the waiver needs sha256, title, text and full';
  end if;
  if coalesce(btrim(p_contact_email), '') = '' or coalesce(btrim(p_waiver_signed_name), '') = '' then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'email and signed name are required';
  end if;
  if v_youth > 0 and p_guardian_confirmed is not true then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'a guardian must confirm for youth entrants';
  end if;
  if p_photo_permission is null or p_news_opt_in is null or p_guardian_confirmed is null then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'photo permission, news opt-in and guardian must be true or false';
  end if;
  if char_length(p_privacy_note) > 600 then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'privacy note is over 600 characters';
  end if;
  if coalesce(btrim(p_pass_code), '') = '' then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'pass code is missing';
  end if;
  if p_payment_status is null or p_payment_status not in ('free', 'unpaid') or p_total_cents is null or p_total_cents < 0
     or (p_total_cents = 0) <> (p_payment_status = 'free') then
    raise exception using errcode = 'P0001', message = 'invalid_signup', detail = 'total and payment status do not agree';
  end if;

  -- 1. Lock the event row. Every sign-up for this event waits here, so the count below cannot go stale.
  select * into v_event from public.events where slug = p_event_slug for update;
  if not found or v_event.status = 'draft' then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;

  -- 2. A retry of a request that was already saved gets the saved registration back, whatever has changed since.
  select * into v_reg from public.registrations where request_id = p_request_id;
  if found then
    if v_reg.event_id <> v_event.id then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    v_replayed := true;
    select count(*) filter (where division = 'adult'), count(*) filter (where division = 'youth')
      into v_adults, v_youth
      from public.entrants where registration_id = v_reg.id;
    v_people := v_adults + v_youth;
  else
    -- 3. Only an open event dated today or later takes sign-ups. From step 8 the date counts, whatever the status.
    if v_event.event_date < (now() at time zone 'America/New_York')::date then
      raise exception using errcode = 'P0001', message = 'event_not_open', detail = 'past';
    end if;
    if v_event.status <> 'open' then
      raise exception using errcode = 'P0001', message = 'event_not_open', detail = v_event.status;
    end if;

    -- 4. The API priced this sign-up from the event row it read. Refuse if the row now prices it differently.
    --    Same rule as lib/fees.js: a paid event charges each entrant their division's fee; free and hosted
    --    events charge nothing. No answer ever changes a price.
    v_expected := case when v_event.kind = 'paid'
                       then v_adults::bigint * v_event.fee_adult_cents + v_youth::bigint * v_event.fee_youth_cents
                       else 0 end;
    if v_expected <> p_total_cents then
      raise exception using errcode = 'P0001', message = 'price_changed';
    end if;

    -- 5. Count entrants against capacity. No capacity means no limit.
    select count(*) into v_going from public.entrants where event_id = v_event.id;
    if v_event.capacity is not null and v_going + v_people > v_event.capacity then
      raise exception using errcode = 'P0001', message = 'event_full',
        detail = greatest(v_event.capacity - v_going, 0)::text;
    end if;

    -- 6. The waiver's words: one row per wording, shared by every sign-up that accepted it. Two sign-ups that bring a
    --    new wording at once both end with the one row.
    if p_waiver is not null then
      insert into public.waiver_texts (sha256, title, text, full_text)
      values (p_waiver ->> 'sha256', p_waiver ->> 'title', p_waiver ->> 'text', p_waiver ->> 'full')
      on conflict (sha256) do nothing;
      select id into v_waiver_id from public.waiver_texts where sha256 = p_waiver ->> 'sha256';
    end if;

    -- 7. Save the registration, its entrants in sign-up order, and the privacy note.
    begin
      insert into public.registrations (
        event_id, request_id, pass_code, contact_email, contact_phone, news_opt_in,
        waiver_signed_name, waiver_signed_at, guardian_confirmed, photo_permission, privacy_note,
        payment_status, total_cents, answers, form_version, waiver_id, waiver_version
      ) values (
        v_event.id, p_request_id, p_pass_code, btrim(p_contact_email), nullif(btrim(p_contact_phone), ''), p_news_opt_in,
        btrim(p_waiver_signed_name), now(), p_guardian_confirmed, p_photo_permission, nullif(btrim(p_privacy_note), ''),
        p_payment_status, p_total_cents, v_answers, p_form_version, v_waiver_id,
        case when v_waiver_id is null then null else p_form_version end
      )
      returning * into v_reg;
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'registrations_pass_code_key' then
        raise exception using errcode = 'P0001', message = 'pass_code_taken';
      elsif v_constraint = 'registrations_request_id_key' then
        -- the same request_id was saved for another event at the same moment
        raise exception using errcode = 'P0001', message = 'request_conflict';
      end if;
      raise;
    end;

    insert into public.entrants (registration_id, event_id, full_name, division, answers)
    select v_reg.id, v_event.id, btrim(t.e ->> 'full_name'), t.e ->> 'division', coalesce(t.e -> 'answers', '[]'::jsonb)
      from jsonb_array_elements(p_entrants) with ordinality as t(e, n)
     order by t.n;

    if v_reg.privacy_note is not null then
      insert into public.messages (kind, event_id, registration_id, from_name, from_email, from_phone, body, details)
      values ('privacy', v_event.id, v_reg.id, v_reg.waiver_signed_name, v_reg.contact_email, v_reg.contact_phone,
              v_reg.privacy_note,
              jsonb_build_object('source', 'signup', 'photo_permission', v_reg.photo_permission));
    end if;
  end if;

  select count(*) into v_going from public.entrants where event_id = v_event.id;

  return jsonb_build_object(
    'registration_id', v_reg.id,
    'replayed',        v_replayed,
    'pass_code',       v_reg.pass_code,
    'event_slug',      v_event.slug,
    'people',          v_people,
    'adults',          v_adults,
    'youth',           v_youth,
    'total_cents',     v_reg.total_cents,
    'payment_status',  v_reg.payment_status,
    'going',           v_going,
    'capacity',        v_event.capacity,
    'spots_left',      case when v_event.capacity is null then null else greatest(v_event.capacity - v_going, 0) end
  );
end;
$$;
comment on function public.register_signup_v2(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text, jsonb, integer, jsonb) is
  'Saves one sign-up in one transaction, with its answers, the site version it was sent from and the waiver it accepted. Called by /api/register only. The error codes are register_signup''s (0002, 0008).';

-- ---------------------------------------------------------------- register_signup (replaced: a thin call to _v2)
-- The same name, arguments and answer. It saves exactly what it saved before: no answers, no version, no waiver.
create or replace function public.register_signup(
  p_request_id          uuid,
  p_event_slug          text,
  p_entrants            jsonb,
  p_contact_email       text,
  p_contact_phone       text,
  p_news_opt_in         boolean,
  p_waiver_signed_name  text,
  p_guardian_confirmed  boolean,
  p_photo_permission    boolean,
  p_privacy_note        text,
  p_pass_code           text,
  p_total_cents         integer,
  p_payment_status      text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select public.register_signup_v2(
    p_request_id, p_event_slug,
    -- step 14's entrants never carry answers; any that did are left out, as before
    case when jsonb_typeof(p_entrants) = 'array'
         then coalesce((select jsonb_agg(e - 'answers' order by n) from jsonb_array_elements(p_entrants) with ordinality as t(e, n)), '[]'::jsonb)
         else p_entrants end,
    p_contact_email, p_contact_phone, p_news_opt_in, p_waiver_signed_name, p_guardian_confirmed,
    p_photo_permission, p_privacy_note, p_pass_code, p_total_cents, p_payment_status,
    '[]'::jsonb, null, null);
$$;
comment on function public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text) is
  'Step 14''s sign-up call, kept for the deployment that runs while 0011 is applied: register_signup_v2 with no answers and no waiver. A later migration may drop it.';

-- ---------------------------------------------------------------- submit_message_v2
-- submit_message as 0008 left it, with the message's answers and the site version it was sent from. A claim takes
-- neither. A replayed request answers the saved message and saves nothing again.
create function public.submit_message_v2(
  p_request_id    uuid,
  p_kind          text,    -- contact, booking, volunteer or claim. Privacy notes come in through register_signup_v2.
  p_event_slug    text,    -- volunteer only; null otherwise
  p_from_name     text,
  p_from_email    text,    -- null for a claim
  p_from_phone    text,    -- null when not given; always null for a claim
  p_body          text,    -- null when not given; always null for a claim
  p_details       jsonb,   -- {} when there is nothing more; a claim: { result_id }
  p_answers       jsonb,   -- [] for none, and always for a claim
  p_form_version  integer  -- the site version it was sent from; null for a claim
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
  v_date      date;
  v_details   jsonb := p_details;
  v_replayed  boolean := false;
  v_result    record;
  v_answers   jsonb := coalesce(p_answers, '[]'::jsonb);
begin
  -- The API validates everything first. These checks keep the rows sound even if it did not.
  if p_request_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'request_id is missing';
  end if;
  if p_kind is null or p_kind not in ('contact', 'booking', 'volunteer', 'claim') then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'kind must be contact, booking, volunteer or claim';
  end if;
  if jsonb_typeof(p_details) is distinct from 'object' or length(p_details::text) > 4000 then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'details must be an object of at most 4000 characters';
  end if;
  if jsonb_typeof(v_answers) <> 'array' or octet_length(v_answers::text) > 32768 then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'answers must be a list of at most 32 KB';
  end if;
  if p_form_version < 0 then
    raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'form version must be 0 or more';
  end if;
  if p_kind = 'claim' then
    -- A claim is a name and a result, nothing more. The name follows the results' rules.
    if p_from_name is null or p_from_name <> btrim(p_from_name) or char_length(p_from_name) not between 1 and 40
       or p_from_name ~ '[[:cntrl:]]' then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a claimed name must be 1 to 40 characters on one line';
    end if;
    if coalesce(btrim(p_from_email), '') <> '' or coalesce(btrim(p_from_phone), '') <> '' or coalesce(btrim(p_body), '') <> ''
       or coalesce(btrim(p_event_slug), '') <> '' or jsonb_array_length(v_answers) > 0 or p_form_version is not null then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a claim carries a name and a result only';
    end if;
    if coalesce(p_details ->> 'result_id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a claim needs a result_id';
    end if;
  else
    if coalesce(btrim(p_from_name), '') = '' or char_length(p_from_name) > 80 then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'name must be 1 to 80 characters';
    end if;
    if coalesce(btrim(p_from_email), '') = '' or position('@' in p_from_email) < 2 or char_length(p_from_email) > 254 then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'email is missing or too long';
    end if;
    if char_length(p_from_phone) > 30 or char_length(p_body) > 2000 then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'phone or message is too long';
    end if;
    if p_kind in ('contact', 'booking') and coalesce(btrim(p_body), '') = '' then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a message is required';
    end if;
    if p_kind = 'volunteer' and (coalesce(btrim(p_event_slug), '') = '' or coalesce(btrim(p_details ->> 'role'), '') = '') then
      raise exception using errcode = 'P0001', message = 'invalid_message', detail = 'a volunteer needs an event and a role';
    end if;
  end if;

  -- 1. A retry of a request that was already saved gets the saved message back.
  select * into v_msg from public.messages where request_id = p_request_id;
  if found then
    if v_msg.kind <> p_kind then
      raise exception using errcode = 'P0001', message = 'request_conflict';
    end if;
    v_replayed := true;
  else
    -- 2. A volunteer signs up for a listed event: open or closed and dated today or later, never draft or past.
    if p_kind = 'volunteer' then
      select id, status, event_date into v_event_id, v_status, v_date from public.events where slug = p_event_slug;
      if not found or v_status not in ('open', 'closed') or v_date < (now() at time zone 'America/New_York')::date then
        raise exception using errcode = 'P0001', message = 'event_not_found', detail = coalesce(v_status, 'missing');
      end if;
    end if;

    -- 2b. A claim is for an unclaimed result on a published event, by a name with no result in that challenge there.
    --     The result's row is held (for share) so it cannot be named or removed while the claim is checked.
    if p_kind = 'claim' then
      select r.id, r.event_id, r.challenge, r.name, r.value, e.status, e.results_published_at
        into v_result
        from public.results as r
        join public.events as e on e.id = r.event_id
       where r.id = (p_details ->> 'result_id')::uuid
         for share of r;
      if not found or v_result.status = 'draft' or v_result.results_published_at is null then
        raise exception using errcode = 'P0001', message = 'result_not_found';
      end if;
      if v_result.name is not null then
        raise exception using errcode = 'P0001', message = 'claimed';
      end if;
      if exists (select 1 from public.results as x
                  where x.event_id = v_result.event_id and x.challenge = v_result.challenge
                    and lower(x.name) = lower(p_from_name)) then
        raise exception using errcode = 'P0001', message = 'name_taken';
      end if;
      v_event_id := v_result.event_id;
      -- what the result was when it was claimed, from the database and not from the browser
      v_details := jsonb_build_object('result_id', v_result.id, 'challenge', v_result.challenge, 'value', v_result.value);
    end if;

    -- 3. Save it. If the same request_id was saved at the same moment, that row wins and this is a replay.
    begin
      insert into public.messages (request_id, kind, event_id, from_name, from_email, from_phone, body, details, answers, form_version)
      values (p_request_id, p_kind, v_event_id, btrim(p_from_name), nullif(btrim(p_from_email), ''),
              nullif(btrim(p_from_phone), ''), nullif(btrim(p_body), ''), v_details, v_answers, p_form_version)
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
comment on function public.submit_message_v2(uuid, text, text, text, text, text, text, jsonb, jsonb, integer) is
  'Saves one contact, booking, volunteer or claim message with its answers, idempotent on request_id. Called by /api/message only. The error codes are submit_message''s (0003, 0008).';

-- ---------------------------------------------------------------- submit_message (replaced: a thin call to _v2)
create or replace function public.submit_message(
  p_request_id  uuid,
  p_kind        text,
  p_event_slug  text,
  p_from_name   text,
  p_from_email  text,
  p_from_phone  text,
  p_body        text,
  p_details     jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select public.submit_message_v2(p_request_id, p_kind, p_event_slug, p_from_name, p_from_email, p_from_phone, p_body,
                                  p_details, '[]'::jsonb, null);
$$;
comment on function public.submit_message(uuid, text, text, text, text, text, text, jsonb) is
  'Step 14''s message call, kept for the deployment that runs while 0011 is applied: submit_message_v2 with no answers. A later migration may drop it.';

-- ---------------------------------------------------------------- site_form_version
create function public.site_form_version(p_number integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with live as (
    select v.number from public.site_versions as v where v.status = 'published'
  ), asked as (
    select case when p_number is null then coalesce((select number from live), 0) else p_number end as number
  ), first_publish as (
    select min(v.published_at) as at from public.site_versions as v where v.published_at is not null
  )
  select case
    when a.number = 0 then
      jsonb_build_object('number', 0, 'doc', null, 'published_at', null, 'live_until', (select f.at from first_publish as f))
    else (
      select jsonb_build_object(
               'number', v.number, 'doc', v.doc, 'published_at', v.published_at,
               'live_until', (select min(x.published_at) from public.site_versions as x where x.published_at > v.published_at))
        from public.site_versions as v
       where v.number = a.number and v.published_at is not null)
  end
    from asked as a;
$$;
comment on function public.site_form_version(integer) is
  'Which questions a form sent from version p_number is checked against: an ever-published version with when it stopped being live (null while live), 0 (the default document) with the first publish, null for the version live now; null for a version never published or no version. Called by /api/register and /api/message only.';

-- ---------------------------------------------------------------- admin_waiver
create function public.admin_waiver(p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object('id', w.id, 'sha256', w.sha256, 'title', w.title, 'text', w.text, 'full', w.full_text,
                            'first_used_at', w.created_at)
    from public.waiver_texts as w
   where w.id = p_id;
$$;
comment on function public.admin_waiver(uuid) is
  'One waiver wording: its heading, short and full text and when a sign-up first accepted it. Null when there is none. Called by /api/admin only.';

-- ---------------------------------------------------------------- admin_registration_json (replaced: answers, waiver)
-- The same name, argument and answer, gaining answers, form_version, waiver ({ id, version } or null) and each
-- person's answers.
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
  'One sign-up as the portal shows it: contact, consents, waiver name, total, payment, its answers and waiver (step 15) and its people in sign-up order with their answers. Null when there is no such sign-up.';

-- ---------------------------------------------------------------- message_for_notice (replaced: answers)
create or replace function public.message_for_notice(p_message_id uuid)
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
    'answers',     m.answers,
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

-- ---------------------------------------------------------------- admin_list_messages (replaced: answers)
-- Its answer is a table that gains a column, which create or replace cannot do: dropped and made again here, in the
-- same transaction, so no caller ever finds it missing.
drop function public.admin_list_messages(timestamptz, uuid, integer);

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
  pass_code   text,
  answers     jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.id, m.created_at, m.kind, m.status, m.from_name, m.from_email, m.from_phone, m.body, m.details,
         e.slug, e.name, e.event_date, r.pass_code, m.answers
    from public.messages as m
    left join public.events as e on e.id = m.event_id
    left join public.registrations as r on r.id = m.registration_id
   where p_before_created_at is null
      or (m.created_at, m.id) < (p_before_created_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
   order by m.created_at desc, m.id desc
   limit least(greatest(coalesce(p_limit, 50), 1), 101);
$$;
comment on function public.admin_list_messages(timestamptz, uuid, integer) is
  'Messages newest first, at most 101 at a time, starting after (before_created_at, before_id), each with its answers (step 15). Called by /api/admin only.';

-- ---------------------------------------------------------------- site_changed_keys (replaced: forms counts one key)
create or replace function public.site_changed_keys(p_a jsonb, p_b jsonb)
returns integer
language sql
immutable
security invoker
set search_path = ''
as $$
  with d as (
    select case when jsonb_typeof(p_a) = 'object' then p_a else '{}'::jsonb end as a,
           case when jsonb_typeof(p_b) = 'object' then p_b else '{}'::jsonb end as b
  ), parts as (
    select case when jsonb_typeof(d.a -> 'words') = 'object' then d.a -> 'words' else '{}'::jsonb end as wa,
           case when jsonb_typeof(d.b -> 'words') = 'object' then d.b -> 'words' else '{}'::jsonb end as wb,
           case when jsonb_typeof(d.a -> 'lists') = 'object' then d.a -> 'lists' else '{}'::jsonb end as la,
           case when jsonb_typeof(d.b -> 'lists') = 'object' then d.b -> 'lists' else '{}'::jsonb end as lb,
           case when jsonb_typeof(d.a -> 'meta') = 'object' then d.a -> 'meta' else '{}'::jsonb end as ma,
           case when jsonb_typeof(d.b -> 'meta') = 'object' then d.b -> 'meta' else '{}'::jsonb end as mb,
           d.a, d.b
      from d
  ), pages as (
    select case when jsonb_typeof(p.ma -> 'pages') = 'object' then p.ma -> 'pages' else '{}'::jsonb end as pa,
           case when jsonb_typeof(p.mb -> 'pages') = 'object' then p.mb -> 'pages' else '{}'::jsonb end as pb
      from parts as p
  )
  select (
    (select count(*) from (select jsonb_object_keys(p.wa) as k from parts as p
                           union select jsonb_object_keys(p.wb) from parts as p) as ks, parts as p
      where coalesce(p.wa -> ks.k, 'null') is distinct from coalesce(p.wb -> ks.k, 'null'))
    + (select count(*) from (select jsonb_object_keys(p.la) as k from parts as p
                             union select jsonb_object_keys(p.lb) from parts as p) as ks, parts as p
        where coalesce(p.la -> ks.k, 'null') is distinct from coalesce(p.lb -> ks.k, 'null'))
    + (select count(*)
         from (select jsonb_object_keys(g.pa) as pg from pages as g union select jsonb_object_keys(g.pb) from pages as g) as ps,
              pages as g,
              lateral (select case when jsonb_typeof(g.pa -> ps.pg) = 'object' then g.pa -> ps.pg else '{}'::jsonb end as x,
                              case when jsonb_typeof(g.pb -> ps.pg) = 'object' then g.pb -> ps.pg else '{}'::jsonb end as y) as xy,
              lateral (select jsonb_object_keys(xy.x) as k union select jsonb_object_keys(xy.y)) as ks
        where coalesce(xy.x -> ks.k, 'null') is distinct from coalesce(xy.y -> ks.k, 'null'))
    + (select count(*) from parts as p, unnest(array['share_image', 'robots']) as k
        where coalesce(p.ma -> k, 'null') is distinct from coalesce(p.mb -> k, 'null'))
    + (select count(*) from parts as p, unnest(array['theme', 'schema', 'nav', 'footer', 'sections', 'forms']) as k
        where coalesce(p.a -> k, 'null') is distinct from coalesce(p.b -> k, 'null'))
  )::integer;
$$;
comment on function public.site_changed_keys(jsonb, jsonb) is
  'How many keys differ between two site documents (words, lists, page details; the theme, header, footer, sections and forms count one each). For audit rows, which never hold the words.';

-- ---------------------------------------------------------------- grants
-- New and remade functions are executable by PUBLIC, and Supabase also grants anon and authenticated by default.
-- Take all of that away and give execute to service_role alone. (A replaced function keeps its grants; they are
-- set again here all the same.)
revoke all on function public.register_signup_v2(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text, jsonb, integer, jsonb) from public, anon, authenticated;
revoke all on function public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text) from public, anon, authenticated;
revoke all on function public.submit_message_v2(uuid, text, text, text, text, text, text, jsonb, jsonb, integer) from public, anon, authenticated;
revoke all on function public.submit_message(uuid, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.site_form_version(integer) from public, anon, authenticated;
revoke all on function public.admin_waiver(uuid) from public, anon, authenticated;
revoke all on function public.admin_registration_json(uuid) from public, anon, authenticated;
revoke all on function public.message_for_notice(uuid) from public, anon, authenticated;
revoke all on function public.admin_list_messages(timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.site_changed_keys(jsonb, jsonb) from public, anon, authenticated;

grant execute on function public.register_signup_v2(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text, jsonb, integer, jsonb) to service_role;
grant execute on function public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text) to service_role;
grant execute on function public.submit_message_v2(uuid, text, text, text, text, text, text, jsonb, jsonb, integer) to service_role;
grant execute on function public.submit_message(uuid, text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.site_form_version(integer) to service_role;
grant execute on function public.admin_waiver(uuid) to service_role;
grant execute on function public.admin_registration_json(uuid) to service_role;
grant execute on function public.message_for_notice(uuid) to service_role;
grant execute on function public.admin_list_messages(timestamptz, uuid, integer) to service_role;
grant execute on function public.site_changed_keys(jsonb, jsonb) to service_role;

commit;
