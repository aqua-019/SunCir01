The database: the rules every table and function keeps, and every migration in order.

# Database

- Apply migrations in order. With the Supabase CLI linked to "Sunset Circuit Supabase", `supabase db push`;
  otherwise paste the file into the Supabase SQL editor.
- Migrations are additive, and are applied to production only when Aqua asks. The one exception is
  `0012_drop_old_signup.sql` (step 19), which dropped two functions nothing called any more; Aqua applied it to
  production on December 15, 2026, before the freeze. `0013_portal.sql` (step 23) is additive, and Aqua applies it to
  production before step 23 merges. `0014_walk_ups.sql` (step 24) is additive, and Aqua applies it to production before
  step 24 merges. `0015_signups.sql` (step 25) is additive, and Aqua applies it to production before step 25 merges.
- Every table has `id uuid` (default `gen_random_uuid()`), `created_at timestamptz`, an index on each foreign
  key, and RLS enabled with no policies. `anon` and `authenticated` hold no privileges on them.
- Event dates are `date` and event times are `time`, both wall-clock values at the venue in America/New_York.
  Moments in time are `timestamptz`.
- Money columns end in `_cents` and are integers.
- From step 2 an event's `status` belongs to the database: `draft` (not listed), `open` (listed, sign-up open),
  `closed` (listed, "Sign-up opens soon") or `past`. The seed script keeps the status of an event that already
  exists and adds a new one as `draft` (or `past` if its date has gone). From step 8 owners open events in the portal
  (Details, Status); by hand it is `update public.events set status = 'open' where slug = 'dec19';`.
- From step 8 an event dated before today in New York is not listed, whatever its status: `list_public_events()`
  leaves it out, `register_signup_v2` (`register_signup` before step 15) refuses it (`event_not_open`, DETAIL `past`, "This event has already taken
  place.") and `submit_message_v2` refuses a volunteer offer for it. Migration 0002 sets dec17 to draft and tampa
  to closed on rows the step 1 seed made; on a database that was never seeded, run the seed and set the statuses
  by hand.
- Sign-ups are saved only by `public.register_signup_v2(...)` (`register_signup` before step 15), one transaction that
  locks the event row. Only `service_role` may execute it and `list_public_events()`.
- Messages are saved only by `public.submit_message_v2(...)` (`submit_message` before step 15). It checks a volunteer's event is listed, and a repeated
  `request_id` returns the first message instead of saving another (`messages.request_id` is unique).
- Every email attempt is one `email_log` row and one `email_log_recipients` row, written by `public.record_email(...)`
  with its status (`sent`, `skipped`, `failed`), error code and idempotency key.
- The rate limit stores only an HMAC of the route, the client IP and the UTC date in `rate_limit_hits`, never an IP.
  `public.rate_limit_hit(...)` counts a request and removes rows older than an hour as it runs. Limits are constants
  in `lib/ratelimit.js`: 20 sign-ups and 6 messages per 10 minutes per connection, and for the portal 20 sign-in
  tries per 10 minutes per connection and 10 per 15 minutes per email address (an HMAC of the address, never the
  address), and from step 16 10 link checks per 10 minutes per staff member (an HMAC of their id). If the limiter fails, the
  request goes through and a code is logged.
- Every function is `security invoker` with `set search_path = ''`, and only `service_role` may execute it.
- From step 4 `staff` also holds `email` (lower case, unique), `active`, `must_change_password` and `last_seen_at`.
  The portal changes the team only through the `admin_*` functions, which hold the team rules under one lock and
  write the `audit_log` row in the same transaction. `audit_log` is append-only: `service_role` may only select and
  insert.
- A new sequence gets the same treatment as a new table: revoke everything from `anon` and `authenticated` and grant
  only what `service_role` needs. Supabase grants new sequences to both roles by default.
- From step 6 `email_log` also holds `audience`, `include_pass`, `request_id` (unique), `stopped_at`, `stopped_by` and
  `erased_at`; `email_log_recipients` holds `claimed_at`, `attempts`, `attempted_at`, `http_status` and `erased_at`, and
  uses the `queued` status; `email_recipient_registrations` links each recipient of a message to its sign-ups. The
  0006 functions take, send and record recipients so that none is ever delivered twice, and write their `audit_log`
  row in the same transaction.
- From step 5 `registrations` also holds `paid_at`, `payment_note` (at most 200 characters) and `paid_by`, and
  `payment_method` is null or one of cash, card, paypal, venmo, zelle, bitcoin and other. `entrants` holds
  `checked_in_by` and `seq`, an identity column that keeps people in the order they were signed up. The 0005
  functions check the rules, make the change and write its `audit_log` row in one transaction, locking the
  sign-up's row first.
- From step 8 `events` also holds `challenges` (`text[]`, 1 to 4, in running order, default all four), `schedule`
  (`jsonb`, checked by `event_schedule_ok`), `updated_at` (moved by the `events_touch_updated_at` trigger on every
  change but publishing), `results_published_at` and `results_published_by`. `results` holds one row per result
  (`name` null for unclaimed, `value` an integer checked per challenge, `request_id` unique, `entered_by`/`entered_at`,
  `changed_by`/`changed_at`), with a unique index on `(event_id, challenge, lower(name))` where the name is set.
  `records` holds one row per challenge (unique), with its own copies of name, value and date, and `event_id` and
  `result_id` set null if those go. `messages.kind` also allows `claim` (`from_name` and `details { result_id,
  challenge, value }`, no contact details). The 0008 functions lock the event, then the result, then the record, then
  the message, and write their `audit_log` row in the same transaction.
- From step 9 `media` holds one row per photo or video (see "Photos and video" in [media.md](media.md)), with `event_id` `on delete
  restrict`, `uploaded_by` and `changed_by` set null if a staff row goes, a unique `request_id` and unique places
  (deferrable, so a reorder is one statement). Its checks hold the rules too: a visible photo has alt text and a
  visible video a caption, only photos take a home place and only videos a feature. The 0009 functions take one
  transaction lock for all media (`pg_advisory_xact_lock(hashtext('public.media'))`), then the item's row, and write
  their `audit_log` row in the same transaction. `scripts/seed-media.mjs` inserts the seed's rows directly (`--sql`
  takes the same lock).
- From step 7 `registrations` also holds `pay_token` (64 hex characters, unique, made by the column's default, so
  `register_signup` is unchanged), and `payment_ref` holds the PayPal capture id while a sign-up is paid by it. The
  `payments` table has one row per PayPal order: the sign-up (set null if it is removed), copies of its pass code and
  event, the environment, the order and capture ids, status, amounts, currency, fee, refunded total, times and a flag.
  `paypal_webhook_events` has one row per verified webhook event, by PayPal's event id. Nothing about a payer is stored
  anywhere. The `pay_*` functions lock the sign-up's row, then the payment's, and write their `audit_log` row with
  no staff member in the same transaction.
- From step 11 `site_versions` holds one row per version of the site document: `number` (an identity, counting up),
  `status` (`draft`, `published` or `archived`), `doc` (`jsonb`, an object of at most 256 KB as `octet_length(doc::text)`),
  `schema` (equal to `doc->'schema'`), `note`, `based_on`, who made, changed and published it and when. Partial unique
  indexes allow one draft and one published row. The `admin_site_*` functions take one transaction lock for the
  document (`pg_advisory_xact_lock(hashtext('public.site_versions'))`), check `updated_at`, and write their
  `audit_log` row in the same transaction. `public_site()` answers the published version (and its share image's URL)
  or null. `site_versions_number_seq` is revoked from anon and authenticated.
- From step 15 `registrations` also holds `answers` (`jsonb`, an array, default `[]`, at most 32 KB as text),
  `form_version` (the site version the sign-up was sent from, 0 for the default document), `waiver_id` (to
  `waiver_texts`, `on delete restrict`) and `waiver_version`; `entrants` holds `answers`; `messages` holds `answers` and
  `form_version`. All are null (or `[]`) before step 15. `waiver_texts` holds one row per waiver wording ever accepted:
  `sha256` (unique), `title`, `text`, `full_text`, `created_at` (when a sign-up first accepted it); service_role may
  only select and insert. Sign-ups are saved by `register_signup_v2` (the 13 arguments, then `answers` and each
  person's `answers` inside the people, `form_version` and the waiver), messages by `submit_message_v2` (the 8, then
  `answers` and `form_version`). Until step 19 `register_signup` and `submit_message` kept their names, arguments and answers as
  thin calls to the `_v2` with no answers and no waiver, so code from before step 15 saved exactly what it saved;
  `0012_drop_old_signup.sql` dropped them, since nothing called them any more (applied to production on December 15,
  2026): only the `_v2` remain, and service_role may execute both. `site_form_version(p_number)` answers which questions a
  form sent from that version is checked against (see "Forms and the waiver (step 15)" in [forms.md](forms.md)). Answers never go into
  `audit_log` and leave with their sign-up or message.

Migrations, in order:

| File | What it does |
|---|---|
| `0001_init.sql` | The tables: events, registrations, entrants, messages, staff, email_log and email_log_recipients |
| `0002_signup.sql` | `registrations.request_id`, `register_signup`, `list_public_events` and the event statuses |
| `0003_email_forms.sql` | Additive: links email_log to registrations and messages, recipient error codes and idempotency keys, `messages.request_id`, the `rate_limit_hits` table and the functions `record_email`, `submit_message`, `message_for_notice`, `pass_email_details`, `registrations_without_pass_email`, `list_volunteer_counts` and `rate_limit_hit` |
| `0004_team_portal.sql` | Additive, one transaction: the new `staff` columns (email backfilled from `auth.users`), an index for the messages list, the `audit_log` table and the functions `admin_overview`, `admin_list_messages`, `admin_set_message_status`, `admin_add_staff`, `admin_update_staff`, `admin_reset_staff_password`, `admin_password_changed`, `admin_seen`, `admin_audit`, `admin_lock_team` and `admin_staff_json` |
| `0005_entrants_checkin.sql` | Additive, one transaction: `registrations.paid_at`, `payment_note`, `paid_by` and a check on `payment_method`; `entrants.checked_in_by` and `seq`; and the functions `admin_event`, `admin_checkin`, `admin_set_payment`, `admin_update_registration`, `admin_remove_registration`, `admin_actor`, `admin_registration_json` and `admin_event_totals` |
| `0006_email_entrants.sql` | Additive, one transaction: the new `email_log` and `email_log_recipients` columns, the `email_recipient_registrations` table, the functions `email_is_reserved`, `email_failure_is_final`, `admin_email_audience`, `admin_email_queue`, `admin_email_take`, `admin_email_result`, `admin_email_stop`, `admin_email_retry`, `admin_email_counts`, `admin_email_row`, `admin_list_emails`, `admin_email_detail`, `admin_email_test`, `admin_pass_waiting`, `admin_pass_take`, `admin_pass_resend`, `admin_event_pass_emails` and `admin_emails_sent_today`; `pass_email_details` and `admin_remove_registration` replaced with the same name, arguments and answer; `entrants_seq_seq` revoked from anon and authenticated |
| `0007_paypal.sql` | Additive, one transaction, safe to apply while production runs the step 6 code: `registrations.pay_token` (backfilled), the `payments` and `paypal_webhook_events` tables, the functions `pay_info`, `pay_info_json`, `pay_start`, `pay_order_created`, `pay_order_status`, `pay_capture_begin`, `pay_capture_record`, `pay_refund_record`, `pay_flag_record`, `pay_webhook_seen`, `pay_webhook_record`, `pay_tokens`, `admin_registration_payments`, `admin_payment_flags`, `admin_payment_resolve`, `record_email_attempt` (`record_email` with Resend's HTTP status), `pass_undeliverable` and `admin_pass_counts`; `admin_set_payment`, `admin_pass_waiting` and `admin_pass_take` replaced with the same name, arguments and answer |
| `0008_events_results.sql` | Additive, one transaction, safe to apply while production runs the step 7 code: the `events` columns `challenges`, `schedule`, `updated_at`, `results_published_at` and `results_published_by` with the `events_touch_updated_at` trigger; the `results` and `records` tables; `claim` in `messages.kind`; the functions `event_schedule_ok`, `short_name`, `admin_event_json`, `admin_event_fields`, `admin_event_check`, `admin_event_create`, `admin_event_update`, `admin_event_delete`, `admin_results_summary`, `admin_records_json`, `admin_results`, `admin_result_save`, `admin_result_remove`, `admin_results_publish`, `admin_record_set`, `admin_claim_assign`, `admin_claim_dismiss` and `public_results`; `list_public_events` (the date filter and `schedule`), `register_signup`, `submit_message`, `admin_overview` and `admin_event` replaced with the same name and arguments, their answers only gaining columns or keys |
| `0009_media.sql` | Additive, one transaction, safe to apply while production runs the step 8 code: the `media` table and its checks; the functions `admin_media_item_json`, `admin_media_used_bytes`, `admin_media_places`, `admin_media_permission`, `admin_media`, `admin_media_files_json`, `admin_media_upload`, `admin_media_confirm`, `admin_media_update`, `admin_media_place`, `admin_media_feature`, `admin_media_deletable`, `admin_media_delete`, `admin_media_unfinished`, `admin_media_clear` and `public_media`; `admin_event_json` (`can_delete` false with media), `admin_event_delete` (409 `in_use` with media), `admin_event` and `admin_overview` (a `media` count) replaced with the same name and arguments |
| `0010_site.sql` | Additive, one transaction, safe to apply while production runs the step 10 code: the `site_versions` table with its checks, partial unique indexes and sequence (revoked from anon and authenticated); the functions `site_changed_keys`, `site_doc_check`, `admin_site_version_json`, `public_site`, `admin_site`, `admin_site_version`, `admin_site_save`, `admin_site_publish`, `admin_site_discard` and `admin_site_restore`; the comment on `audit_log.action` lists the four new actions. No function is replaced |
| `0011_forms.sql` | Additive, one transaction, safe to apply while production runs the step 14 code: the `waiver_texts` table (select and insert only, for service_role); `registrations.answers`, `form_version`, `waiver_id` and `waiver_version`, `entrants.answers`, `messages.answers` and `form_version`, all with defaults; the functions `register_signup_v2`, `submit_message_v2`, `site_form_version` and `admin_waiver`; `register_signup` and `submit_message` replaced with the same name, arguments and answer, as thin calls to their `_v2`; `admin_registration_json`, `message_for_notice` and `site_changed_keys` (which counts `forms`) replaced with the same name and arguments; `admin_list_messages` dropped and made again in the same transaction with the same name and arguments, its answer gaining `answers` (a table function's columns cannot change in place). No table or column is dropped or renamed |
| `0012_drop_old_signup.sql` | Step 19, one transaction, **not additive**: drops `public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text)` and `public.submit_message(uuid, text, text, text, text, text, text, jsonb)`, named by their exact argument lists, and nothing else. Nothing in `api/`, `lib/`, `scripts/` or `public/` calls them: from step 15 the site calls `register_signup_v2` and `submit_message_v2`, and in step 19 the test seed, their last caller, moved to the `_v2` too. Applied: Aqua applied it to production on December 15, 2026, before the freeze, with the step 19 code deployed; only `register_signup_v2` and `submit_message_v2` remain, and service_role can execute both. `test/db/forms.test.js` checks they are gone and that the `_v2` with no answers save what they saved |
| `0013_portal.sql` | Step 23, additive, one transaction, safe to apply while production runs the step 22 code: two new functions and nothing else, no function replaced, dropped or renamed and no table or column touched. `admin_search(p_query, p_limit)` answers the portal's search, at most `p_limit` (1 to 50, default 10) of each kind with how many there are in all: people (one row per entrant: name words without accents, the sign-up's email, phone digits from 3, the end of the pass code from 4, with or without dashes), messages (sender's name, email or words; the first line only) and events (name words or slug), newest first, `{ people, messages, events }`, each `{ total, items }`. `admin_list_messages_filtered(p_kind, p_status, p_before_created_at, p_before_id, p_limit)` answers what `admin_list_messages` answers, filtered by kind and status in the database (`invalid_admin_call` for another value), with `counts: { all: { total, new }, <kind>: { total, new } }`. Neither writes anything or keeps the query. `admin_list_messages` stays as it is, for the code before step 23. **Aqua applies it to production before the merge**; until then `GET search` answers 503 `search_not_ready` and `GET messages` the whole list as before (503 `filters_not_ready` for a filter). `test/db/portal.test.js` checks both, and that they are locked down |
| `0014_walk_ups.sql` | Step 24, additive, one transaction, safe to apply while production runs the step 23 code. `registrations.walk_up` (boolean, not null, default false: every sign-up before it, and every one from the public form, is false). `admin_registration_json` keeps its name, argument and answer and gains `walk_up` (the code before step 24 reads the keys it knows). New: `admin_add_walk_up(p_actor, ...register_signup_v2's arguments but the privacy note..., p_paid_method, p_check_in)`, for Add a walk-up on the door screen. The actor must be an active owner or staff member. The sign-up is `register_signup_v2`'s, unchanged: the event row locked, a draft not found, a past or not-open event refused (`event_not_open`), the price the event row's (`price_changed`), capacity held (`event_full`, DETAIL the places left). Then, in the same transaction: the payment taken at the door (`p_paid_method`, one of the portal's methods, or null for pays later; always null for a free sign-up, `invalid_admin_call` otherwise), recorded as the portal's Paid records it (`paid_at` now, `paid_by` the actor); everyone checked in by the actor when `p_check_in`; the sign-up marked `walk_up`; and one `audit_log` row, `walk_up_added`, with the actor and ids and counts only (`event_id`, `people`, `adults`, `youth`, `total_cents`, `paid_cents`, `checked_in`), never a name, an address, a phone number or an answer. A repeated `p_request_id` answers the first walk-up and saves nothing again; a request id a public sign-up already holds is refused (`request_conflict`). `security invoker`, `search_path = ''`, executable by service_role alone. **Aqua applies it to production before the merge**; until then `GET walkup` answers `ready: false`, `POST walkup` 503 `walkups_not_ready`, and the door screen says "Walk-ups aren't ready yet." while everything else on it works. `test/db/walkups.test.js` checks a walk-up end to end, the audit row, the repeated and conflicting request ids, the price, capacity, the one transaction, the refusals and the lockdown |
| `0015_signups.sql` | Step 25, additive, one transaction, safe to apply while production runs the step 24 code. **The waitlist**, a table of its own, `waitlist`: one row per person waiting for a spot on a full event (name, email, optional phone, adults and youth, 1 to 8 in all, the news opt-in, the site version the form came from), and what the team did (`offers`, `offered_at`, `offered_by`; `signed_up_at`, `registration_id`; `removed_at`, `removed_by`). One entry per address per event (a unique index on the event and the lower-cased address), `request_id` unique, deleted with its event (`on delete cascade`), and deleted for good 10 minutes after the team removes it (the Undo window, `waitlist_purge`); before a row goes, its address and its emails' words are blanked in the email history (`waitlist_forget`), as removing a sign-up does. A trigger on `registrations` (after insert, `waitlist_signed_up`) marks an entry signed up when a sign-up from the same address arrives for the same event. Why a table and not a message kind: an entry has a life, one per address per event, counts of people and goes with its event; a message kind would mean replacing `submit_message_v2` and the messages' kind check under running code. **The team's note**: `registrations.team_note` (up to 500 characters), `team_note_by` and `team_note_at`, all null for every row there is. `email_log.waitlist_id` (the entry an email was about). New functions: `waitlist_join` (from `/api/message`; the same address again answers the first entry; refuses `not_full` while a spot is free, `event_not_open`, `event_not_found`), `waitlist_email_record`, `admin_waitlist`, `admin_waitlist_summary`, `admin_waitlist_offer`, `admin_waitlist_remove`, `admin_waitlist_restore`, `admin_waitlist_export` (owners, an audit row first), `admin_registration_note`, `admin_waitlist_today` (Today's row: open events from today on with a capacity, people waiting and a spot free; counts only), and the helpers `waitlist_counts` and `waitlist_entry_json`. Replaced, each keeping its name, argument and answer: `admin_registration_json` (0014's, `walk_up` kept, gaining `team_note`, `team_note_by` as a name and `team_note_at`) and `admin_search` (0013's, finding a person by every word of their sign-up's note too, with `has_note` and never the words, and gaining a fourth group, `waitlist`, which step 23's code leaves). Audit rows hold ids and counts only (`waitlist_offered`, `waitlist_removed`, `waitlist_restored`, `waitlist_export`, `registration_note` with only the event). RLS on `waitlist` with no policies; every function `security invoker`, `search_path = ''`, executable by service_role alone. **Aqua applies it to production before the merge**; until then the site's waitlist form answers 503 `waitlist_not_ready` ("The waitlist isn't open yet. Try again soon."), the Waitlist part 503 `waitlist_not_ready`, a note 503 `notes_not_ready` ("Notes aren't ready yet."), Today shows no waitlist row and the search no Waitlist group, and everything else works. `test/db/waitlist.test.js` checks joining and joining again, offering, the sign-up trigger, removal with Undo and for good, the cascade and the blanking, the export, the note, Today's function, the search and the lockdown |
