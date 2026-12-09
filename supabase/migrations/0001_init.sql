-- 0001_init: the first Sunset Circuit tables.
--
-- Rules that hold for every table here:
--   * Row Level Security is enabled and there are no policies, so the anon and authenticated roles
--     can read and write nothing. Their table privileges are revoked as well. All access goes through
--     the server functions in /api, which use the secret key (the service_role).
--   * Money is integer cents.
--   * An event's date and its check-in, start and sunset times are wall-clock values at the venue,
--     in America/New_York. Moments in time (created_at, waiver_signed_at, checked_in_at) are timestamptz.
--   * Every foreign key has an index.

begin;

-- ---------------------------------------------------------------- events
create table public.events (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  slug             text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
  name             text not null,
  event_date       date not null,
  checkin_time     time,
  start_time       time,
  sunset_time      time,
  venue            text,
  address          text,
  city             text,
  kind             text not null check (kind in ('free', 'paid', 'hosted')),
  fee_adult_cents  integer not null default 0 check (fee_adult_cents >= 0),
  fee_youth_cents  integer not null default 0 check (fee_youth_cents >= 0),
  capacity         integer check (capacity > 0),
  host_fee_cents   integer check (host_fee_cents >= 0),
  host_up_to       integer check (host_up_to > 0),
  status           text not null default 'draft' check (status in ('draft', 'open', 'closed', 'past'))
);
comment on column public.events.event_date   is 'Local date at the venue, America/New_York.';
comment on column public.events.checkin_time is 'Local wall-clock time at the venue, America/New_York.';
comment on column public.events.start_time   is 'Local wall-clock time at the venue, America/New_York.';
comment on column public.events.sunset_time  is 'Local wall-clock time at the venue, America/New_York.';
comment on column public.events.host_fee_cents is 'Flat fee a host pays for a hosted event, in cents.';
comment on column public.events.host_up_to   is 'Number of guests the host fee covers.';

-- ---------------------------------------------------------------- registrations
create table public.registrations (
  id                  uuid primary key default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  event_id            uuid not null references public.events (id) on delete restrict,
  pass_code           text not null unique,
  contact_email       text not null check (position('@' in contact_email) > 1),
  contact_phone       text,
  news_opt_in         boolean not null default false,
  waiver_signed_name  text,
  waiver_signed_at    timestamptz,
  guardian_confirmed  boolean not null default false,
  photo_permission    boolean not null default false,
  privacy_note        text,
  payment_status      text not null default 'unpaid' check (payment_status in ('free', 'unpaid', 'paid', 'comp', 'refunded')),
  payment_method      text,
  payment_ref         text,
  total_cents         integer not null default 0 check (total_cents >= 0),
  -- a waiver is either signed (name and time) or not signed (neither)
  check ((waiver_signed_name is null) = (waiver_signed_at is null)),
  -- lets entrants point at (registration, event) so an entrant can never sit on a different event
  unique (id, event_id)
);
comment on column public.registrations.photo_permission is 'Its own acknowledgement at the waiver step. False means no permission.';
comment on column public.registrations.privacy_note is 'Optional privacy concern sent from the photo-permission pop-up.';
create index registrations_event_id_idx on public.registrations (event_id);

-- ---------------------------------------------------------------- entrants
create table public.entrants (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  registration_id  uuid not null,
  event_id         uuid not null references public.events (id) on delete restrict,
  full_name        text not null,
  division         text not null check (division in ('adult', 'youth')),
  checked_in_at    timestamptz,
  foreign key (registration_id, event_id) references public.registrations (id, event_id) on delete cascade
);
create index entrants_registration_id_idx on public.entrants (registration_id, event_id);
create index entrants_event_id_idx on public.entrants (event_id);

-- ---------------------------------------------------------------- messages
create table public.messages (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  kind             text not null check (kind in ('contact', 'privacy', 'booking', 'volunteer')),
  event_id         uuid references public.events (id) on delete set null,
  registration_id  uuid references public.registrations (id) on delete set null,
  from_name        text,
  from_email       text,
  from_phone       text,
  body             text,
  details          jsonb not null default '{}'::jsonb,
  status           text not null default 'new' check (status in ('new', 'read', 'done'))
);
create index messages_event_id_idx on public.messages (event_id);
create index messages_registration_id_idx on public.messages (registration_id);

-- ---------------------------------------------------------------- staff
create table public.staff (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  user_id       uuid not null unique references auth.users (id) on delete cascade,
  role          text not null default 'staff' check (role in ('owner', 'staff')),
  display_name  text not null
);
-- user_id is indexed by its unique constraint.

-- ---------------------------------------------------------------- email_log
create table public.email_log (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  sent_by          uuid references public.staff (id) on delete set null,
  kind             text not null,
  event_id         uuid references public.events (id) on delete set null,
  subject          text not null,
  body             text not null,
  recipient_count  integer not null default 0 check (recipient_count >= 0)
);
create index email_log_sent_by_idx on public.email_log (sent_by);
create index email_log_event_id_idx on public.email_log (event_id);

-- ---------------------------------------------------------------- email_log_recipients
create table public.email_log_recipients (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  log_id           uuid not null references public.email_log (id) on delete cascade,
  email            text not null,
  registration_id  uuid references public.registrations (id) on delete set null,
  provider_id      text,
  status           text not null default 'queued'
);
comment on column public.email_log_recipients.provider_id is 'The message id returned by the email provider (Resend).';
create index email_log_recipients_log_id_idx on public.email_log_recipients (log_id);
create index email_log_recipients_registration_id_idx on public.email_log_recipients (registration_id);

-- ---------------------------------------------------------------- access
alter table public.events               enable row level security;
alter table public.registrations        enable row level security;
alter table public.entrants             enable row level security;
alter table public.messages             enable row level security;
alter table public.staff                enable row level security;
alter table public.email_log            enable row level security;
alter table public.email_log_recipients enable row level security;

revoke all on table
  public.events, public.registrations, public.entrants, public.messages,
  public.staff, public.email_log, public.email_log_recipients
from anon, authenticated;

grant select, insert, update, delete on table
  public.events, public.registrations, public.entrants, public.messages,
  public.staff, public.email_log, public.email_log_recipients
to service_role;

commit;
