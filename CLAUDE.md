# SunCir01: the new sunset-circuit.com

Deployed by the Vercel project "suncirc" (team "aquatic") from `main`. Every pull request gets a preview deployment.

## ARCHITECTURE (holds for every later step)

- Layer 1 is the public site. Layer 2 is the signed-in team portal at /admin (from step 4).
- The browser never talks to Supabase. Both layers call `/api/...` and nothing else; no Supabase key, URL or
  library reaches `public/`.
- Server functions in /api are the only code that talks to Supabase, Resend
  or PayPal. Secret keys never appear in browser code.
- Plain JavaScript, ES modules. No framework, no bundler, no TypeScript.
- Database: the Supabase project "Sunset Circuit Supabase". Row Level Security
  is on for every table, with no policies for anon or authenticated. All
  access goes through /api using the secret key.
- Money is integer cents. Dates and times use real date and time types,
  in America/New_York.

## The Start Line look is approved

The public site's look is "Start Line", approved on the December 8, 2026 call. Do not change how it looks or
behaves (colours, type, layout, motion, sound, copy, the sign-up flow) unless you are asked to. Back-end work
goes beside the site, not into it.

From step 2 the page reads its events list, headcounts and spots left from `GET /api/events`, and sign-up posts to
`POST /api/register`. From step 3 the volunteer counts also come from `GET /api/events`, and the booking request,
the volunteer board and the "Message the team" dialog post to `POST /api/message`. Everything else still comes from
`public/data.js`. Until `/api/events` answers, the list shows grey placeholders and no numbers. If it cannot be
reached, the page lists the events in `public/data.js` with no headcounts and says sign-up is unavailable.

Every call from the page goes through `window.SCAPI` in `public/api.js` (`getEvents`, `register`, `sendMessage`,
`newId`, `outcome`, `errorOf`). New markup should call those rather than `fetch` directly.

## Folder layout

| Path | What it holds |
|---|---|
| `public/` | Layer 1, the public site. Vercel serves this folder as the site root, so nothing outside it can be downloaded. No build step. |
| `public/index.html` | The page and the Start Line styles |
| `public/ui.js`, `public/ui.css` | Sign-up, results, booking, volunteers, contact, FAQ, sound. The team's tools are in the portal, not here |
| `public/api.js` | `window.SCAPI`: every call the page makes to `/api`, in small named functions. Load it before `ui.js` |
| `public/shore.js` | The particle water (WebGL) |
| `public/data.js` | Results, FAQ, roles, offers and sample prices. For events it is only the fallback, with no headcounts |
| `public/records.js` | The design-catalogue records applied on the page |
| `public/media/` | Photos, logo and the reel |
| `public/admin/` | Layer 2, the team portal at `/admin`: `index.html`, `admin.js` (the screens, the email composer and the Email tab), `admin.css`, `api.js` (`window.SCADMIN`, one small function per `/api/admin` route) and `entrants.js` (`window.SCENTRANTS`: the event screen's search, filters and sorting, pure functions). Classic scripts, no keys |
| `api/` | Vercel Functions. The only code that holds secrets or talks to Supabase, Resend or PayPal |
| `api/health.js` | `GET /api/health`: `{ ok: true, events: <count>, email: { configured, team_inbox: <count> } }`, or a 500 with a plain message |
| `api/events.js` | `GET /api/events`: the open and closed events with fees, capacity, `going`, `spots_left` and `volunteers` (`{ <role id>: <count> }`, or `null` if the counts could not be read). Never drafts |
| `api/register.js` | `POST /api/register`: validates a sign-up, prices it from the event row, saves it through `register_signup`, then sends the pass email. The answer's `registration.email` is `sent`, `skipped` or `failed` |
| `api/message.js` | `POST /api/message`: a contact message, booking request or volunteer offer. Saves it through `submit_message`, then emails the team inbox |
| `api/admin.js` | Every `/api/admin/<route>`: one function for the whole portal. It only calls `handleAdmin` in `lib/admin/router.js` |
| `lib/` | Server-only modules shared by `api/` and `scripts/`. Never imported from `public/` |
| `lib/db.js` | The one Supabase client, built from the environment with the secret key |
| `lib/fields.js` | Shared field rules: request ids, names, email, phone, CR/LF stripping and the honeypot check |
| `lib/signup.js` | Sign-up validation: pure functions, one error `{ code, message, field }` at a time, in step order |
| `lib/messages.js` | `/api/message` validation per kind, the same way |
| `lib/email.js` | `sendEmail()`: one email through Resend with plain `fetch`. Never throws, records every attempt, logs codes only |
| `lib/email-templates.js` | The pass email, the team notice and the message to entrants as pure functions returning `{ subject, text, html }` |
| `lib/notify.js` | Sends the pass email and the team notices from database rows, with their idempotency keys |
| `lib/ratelimit.js` | The Postgres-backed rate limit for the public POST routes |
| `lib/fees.js` | Fee maths in integer cents, from the event row only |
| `lib/passcode.js` | Pass codes: `SC-XXXX-XXXX-XXXX` from 17 characters that are hard to mishear or misread |
| `lib/events.js` | Turns event rows into the public `/api/events` shape |
| `lib/http.js` | JSON answers, error answers and a request body reader capped at 10 KB |
| `lib/admin/router.js` | The portal's dispatcher: route name, POST checks, session, staff row, role, then the handler. Every dependency is injectable |
| `lib/admin/routes.js` | The route table and one handler per route |
| `lib/admin/session.js` | Who is asking: checks the access token with Supabase Auth, refreshes once when it has expired |
| `lib/admin/auth.js` | Supabase Auth calls. Sign-in, refresh and token checks on a new short-lived client with the publishable key; `auth.admin.*` on the secret-key client. Never throws |
| `lib/admin/store.js` | The portal's database reads and the `admin_*` functions of migrations 0004 to 0006 |
| `lib/admin/cookies.js` | The two session cookies: reading, writing, clearing |
| `lib/admin/origin.js` | The same-origin and JSON checks every portal POST passes first |
| `lib/admin/passwords.js` | Password rules and the temporary password maker |
| `lib/admin/team.js` | The team rules (no changing yourself, one active owner) and the shapes the portal answers with |
| `lib/admin/entrants.js` | Entrants, payments and check-in: the request readers, the payment and check-in rules (mirrors of 0005, for the tests), the answer shapes and the CSV writer. Pure |
| `lib/admin/mail.js` | Emailing from the portal: the request readers, who gets a message (one email per address), the batch sender with its pacing and quota stop, which failures are final, and the answer shapes. Pure: the sender is passed in |
| `test/` | `node:test` tests for the `lib/` modules and for `public/admin/entrants.js`. Run `npm test` |
| `scripts/` | One-off Node scripts run from a terminal |
| `scripts/seed-events.mjs` | Upserts the events in `public/data.js` into the `events` table by slug. Keeps each event's status |
| `scripts/send-pending-passes.mjs` | Emails the pass to every registration that has none recorded as sent. Prints counts only |
| `supabase/migrations/` | SQL migrations, numbered in order |
| `vercel.json` | Adds `X-Robots-Tag: noindex, nofollow` to every response until launch. Rewrites `/api/admin/:path*` to `/api/admin?route=:path*`, adds the framing, referrer and content-security headers for `/admin` and `/api/admin`, and gives `api/admin.js` a `maxDuration` of 60 seconds |

Code under `public/` is browser code: classic scripts, no imports from `lib/` or `api/`, no keys. Browser code
reaches the back end only by calling `/api/...`.

There are five functions: `health`, `events`, `register`, `message` and `admin`. The Hobby plan allows 12, so new
portal routes go in `lib/admin/routes.js`, never in a new file under `api/`.

## Environment

Variables live in the Vercel project. Pull them into `.env.local` (git-ignored) and never print or commit a value.

| Variable | Used by |
|---|---|
| `SUPABASE_URL` | `lib/db.js`: the Supabase project URL |
| `SUPABASE_SECRET_KEY` | `lib/db.js`: the secret key. Server only; it bypasses RLS. `lib/ratelimit.js` also derives its hashing key from it |
| `RESEND_API_KEY` | `lib/email.js`: the Resend API key. Server only. Email is off without it |
| `EMAIL_FROM` | `lib/email.js`: the sender, such as `Sunset Circuit <passes@sunset-circuit.com>`, on a domain verified in Resend. Email is off without it |
| `EMAIL_REPLY_TO` | Optional. Where replies to the pass email go. Unset: no reply-to, and the email does not invite replies |
| `EMAIL_DAILY_LIMIT` | Optional. How many emails a day the Resend plan sends, for the composer's warning that a message will not all go today. Unset: 100 (the Free plan). `0`: no daily limit. It never stops a send; Resend's own quota answer does |
| `TEAM_INBOX` | Optional. One or more addresses, comma-separated, that get a notice for every saved message. Unset or empty: notices are recorded as skipped |
| `SUPABASE_PUBLISHABLE_KEY` | `lib/admin/auth.js`: the key for signing in, refreshing and checking a person's token. `SUPABASE_ANON_KEY` works in its place. Without either, the portal answers 503 `not_configured` and names the variable |

The two Supabase variables are set for Production and Preview by the Supabase integration, which also adds other
variables (`POSTGRES_*`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_*`
and more). The code uses only the eight above (and `SUPABASE_ANON_KEY` when the publishable key is missing). The Supabase ones are not set for Development, so `vercel env pull`
brings down neither: check database work on a preview deployment, or pull the preview values with
`vercel env pull .env.local --environment=preview`.

### Turn email on

Everything works with no email settings: sign-ups and messages are saved, and each email is recorded in
`email_log` as `skipped` with the reason `not_configured`. In the portal the composer still previews, but sending, the
test, the waiting passes and "Email the pass again" answer 409 `email_off`, say so in plain words, and save nothing.
To turn email on, with no code change:

1. In Resend, verify the sending domain and create an API key that can send.
2. In the Vercel project, add `RESEND_API_KEY` and `EMAIL_FROM` (and `EMAIL_REPLY_TO`, `TEAM_INBOX` if wanted) for
   Production and Preview.
3. Redeploy. `GET /api/health` then shows `email.configured: true` and how many team addresses there are.
4. To email the passes of sign-ups made while email was off, press "Send the waiting pass emails" on the portal's
   overview, or run the script below once.

Every email has an idempotency key (`pass/<registration id>`, `msg/<message id>/<address>`, and from the portal
`entrants/<email id>/<recipient id>`, `pass/<registration id>/<request id>` and `test/<email id>`), kept by Resend for
24 hours, so a retry or a replayed request is never delivered twice. Reserved test addresses (`example.com`,
`example.org`, `example.net`, `localhost`, `*.test`, `*.example`, `*.invalid`) are never emailed. The Free plan
stops at 100 emails a day: a sign-up still succeeds, and its email is recorded as `failed` with
`daily_quota_exceeded`.

Logs carry codes and counts only. Never log a key, an email address, a name or a message body, a password, a
temporary password, a token or a cookie value.

## The team portal (Layer 2)

`/admin` is a signed-in portal for the Sunset Circuit team, built phone first. It is plain markup in `public/admin/`
in the Start Line colours and type; the Layer 2 redesign happens elsewhere and is not this code. Every call it makes
goes through `window.SCADMIN` in `public/admin/api.js`. There is no public sign-up of any kind: the first owner is
made by hand (see `README.md`) and everyone after is added from the Team screen.

### Routes

All under `/api/admin/`, JSON in and out, errors in the public routes' shape `{ error: { code, message, field } }`,
and every answer `Cache-Control: no-store`.

| Route | Who | What |
|---|---|---|
| `POST login` | anyone | `{ email, password }`. Sets the cookies. Answers `{ me }` with name, email, role and `must_change_password` |
| `POST logout` | signed in | Ends this session at Supabase and clears both cookies |
| `GET me` | signed in | `{ me }` |
| `POST password` | signed in | `{ current, new }`. Clears `must_change_password` and signs every other session out |
| `GET overview` | owner, staff | Every event (drafts and past included) with status, date, capacity, sign-ups, people going (adults, youth), unpaid sign-ups and what they owe in cents, volunteers and new messages; also whether email is on and `pass_emails: { waiting, test_addresses }` |
| `GET messages` | owner, staff | Newest first, 50 at a time: `{ messages, next }`. Pass `next` back as `?before=` for the following 50 |
| `POST messages/status` | owner, staff | `{ id, status }` with `new`, `read` or `done` |
| `GET staff` | owner | The team: name, email, role, active, `must_change_password`, last seen |
| `POST staff` | owner | `{ name, email, role }`. Answers a temporary password once. An address that already has an account (someone deactivated, or an Auth user with no staff row) is re-activated or reused with a new temporary password instead of failing |
| `POST staff/reset` | owner | `{ id }`. A new temporary password, answered once. Not for yourself: use `POST password` |
| `POST staff/update` | owner | `{ id, name, role, active }`. Deactivating ends their sessions at once; re-activating answers a temporary password once |
| `GET event?slug=` | owner, staff | One event, drafts and past ones included: `{ today, event, totals, registrations, email: { configured } }`, every sign-up with its people and `pass_email`, how its latest pass email went |
| `POST checkin` | owner, staff | `{ registration_id, entrant_ids, checked_in }`. Leave `entrant_ids` out for everyone on the sign-up. `checked_in: false` undoes |
| `POST payment` | owner, staff | `{ registration_id, status, method, note }`. `comp` and `refunded`, and any change to a comp or refunded sign-up, are owner only |
| `POST registration/update` | owner | `{ registration_id, contact_email, contact_phone, people: [{ id, name }] }` |
| `POST registration/remove` | owner | `{ registration_id, reason, payment_status }`. Deletes the sign-up and its people; its places are free at once |
| `GET export?event=` | owner | The event's entrants as a CSV download, one row per person |
| `GET emails` | owner | The email history, newest first, 50 at a time: `{ emails, next, unfinished, email }`. Optional `?event=`, `?kind=` (`event_message`, `pass`, `team_notice`, `test`) and `?before=` |
| `GET email?id=` | owner | One email with its subject, body and every recipient's address, status, reason and time |
| `POST email/preview` | owner | `{ event, audience, registration_ids, subject, body, include_pass }`. Saves nothing. Answers how many emails and sign-ups, the test addresses left out, the text as the first recipient gets it, the daily count and whether email is on |
| `POST email/test` | owner | The same, plus `request_id`. One email to the signed-in owner's own address, with "Test:" before the subject |
| `POST email/send` | owner | The same, plus `request_id` and `expected_count`. Saves the message and queues one recipient per address: `{ id, replayed, counts }` |
| `POST email/continue` | owner | `{ id }`. Sends the next batch: `{ batch, email, left, busy_elsewhere }` |
| `POST email/stop` | owner | `{ id }`. Everyone still queued is marked not sent, `stopped`. Works with email off |
| `POST email/retry` | owner | `{ id }`. Puts the failures that may yet work back in the queue; Continue sends them |
| `POST passes/send` | owner | `{ event, after }`, both optional. Sends the next batch of waiting pass emails: `{ batch, after, left, pass_emails }` |
| `POST pass/resend` | owner, staff | `{ registration_id, request_id }`. One sign-up's pass, to its address now |

The dispatcher checks, in this order: the route (404, or 405 with `Allow`); for a POST, that it comes from this
site and is JSON (403 `cross_origin`, 415 `not_json`) before anything is read; the session (401 `signed_out`, or 503
when Auth cannot be reached); the staff row (missing or inactive is 401 `signed_out`); `must_change_password` (403
`password_change_required` on everything but `me`, `password` and `logout`); the role (403 `forbidden`). A POST must
carry an `Origin` that matches the site, or `Sec-Fetch-Site: same-origin` when Origin is missing.

Roles: `staff` do the day-of work and see everything: they check people in and mark sign-ups paid or unpaid. Team
changes, corrections, removals, comp and refunded, exports, emailing entrants, the waiting passes and the email
history are for `owner` only; anyone on the team may email one sign-up its pass again. An owner cannot demote,
deactivate or reset themself, at least one active owner always remains, and nobody is ever deleted.

### Entrants, payments and check-in

The event screen is `/admin/#event/<slug>`, reached from an event's card on the overview, so a reload stays on it.

- `GET event` answers, per sign-up: `id`, `pass_code`, `signed_up_at`, `contact_email`, `contact_phone`, `news_opt_in`,
  `photo_permission`, `privacy_note`, `waiver_name`, `total_cents`, `payment_status`, `payment_method`,
  `payment_note`, `paid_at`, `paid_by` (a name) and `people` in sign-up order, each with `id`, `name`, `division`,
  `checked_in_at` and `checked_in_by` (a name). `totals`: registrations, people, adults, youth, checked_in,
  unpaid_registrations, owed_cents, capacity, spots_left.
- Every change answers `{ changed, registration, totals }`: the sign-up as saved and the event's numbers. For a
  check-in `changed` is how many people changed; otherwise true or false. A change that changes nothing adds no
  audit row.
- Payments are marked by hand for the sign-up's whole total; there are no part payments. Free and hosted sign-ups
  are `free` and refuse every payment change (409 `payment_free`). `paid` needs a method: cash, card, paypal, venmo,
  zelle, bitcoin or other (400 `method_required`), takes an optional note of at most 200 characters, and records
  when and who; changing a paid sign-up's method keeps the first time. Only `paid` takes a method and `unpaid` takes
  no note. Back to `unpaid` clears the method, the note, the time and who. `comp` and `refunded` are owner only (403
  `forbidden`), and so is any change to a sign-up that is already comp or refunded. Refunded comes only from paid
  (409 `not_paid`) and keeps the method and the time.
- Check-in: `entrant_ids` left out means everyone on the sign-up; otherwise 1 to 8 of its people (409
  `people_changed` for anyone not on it). Checking in sets the time and who only for people not already in, so the
  first time stays; undoing clears both. It works whatever the payment status; the screen shows an unpaid sign-up's
  debt in a gold box with "Paid, check in" (one tap per method) beside "Check in, still owes".
- Corrections (owner): the contact email, the phone (empty removes it) and any of the people's names. Adult or youth,
  and adding or removing people, change the fee: a `division` key is refused (400 `people_fixed`) and the screen
  says to remove the sign-up and sign up again.
- Removal (owner): the reason is 1 to 200 characters. `payment_status` is the status the owner saw; if it has
  changed meanwhile nothing is removed (409 `payment_changed`). The sign-up and its people go in one transaction.
  The screen first asks for the last four characters of the pass code and, for a paid sign-up, says what was paid.
  The removal also deletes the sign-up's privacy-note message, if it sent one, and blanks its address in the email
  history (each email's status and time are kept). The audit row keeps the pass code, adult and youth counts, people
  checked in, total, payment status and method, the reason and how many messages and email addresses went: never
  names or contact details.
- Export (owner): `text/csv; charset=utf-8`, `Content-Disposition: attachment` named
  `sunset-circuit-<slug>-entrants-<New York date>.csv`, `Cache-Control: no-store`. UTF-8 with a byte-order mark,
  CRLF lines, one row per person: event, pass code, name, adult or youth, contact email, phone, payment status,
  method, sign-up total in dollars (on the sign-up's first row only, so the column adds up to the event's total),
  checked-in time in New York, photo permission, news opt-in, signed-up time in New
  York. A value starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe. The export is
  written to `audit_log` first; if that fails, no file leaves.
- A sign-up that is gone answers 404 `not_found`. Every change locks the sign-up's row, so of two phones at once the
  second waits, sees the first's result, changes nothing more, and both end with the same state.
- The screen never shows a change before the server confirms it. While one is on its way the sign-up is busy and no
  reload runs. A failure says so in plain words, the row shows what was last saved, and pressing again is safe.
  "Paid, check in" is two calls, payment first. The list reloads with Refresh, every 60 seconds and when the tab is
  looked at again (not while saving, nor while typing in a box in the list), keeping the search, the open sign-up,
  typed text, focus and the scroll position. Times show in America/New_York.

### Emailing entrants

The composer opens with "Email entrants" on an event's screen (owners). The Email tab holds the history.

- Who: everyone on the event, the unpaid, or sign-ups picked by hand (1 to 500, all on that event), on any event,
  past ones included. Addresses come only from the database; no route takes an address to send to, except that the
  test goes to the signed-in owner's own address from their staff row. One email per address, compared without regard
  to case, each sent on its own: never a shared To, Cc or Bcc. Reserved test addresses are left out and listed in the
  preview. Event messages only: `news_opt_in` is not used and there is no unsubscribe link, and the composer says so.
- The message: a subject of 1 to 120 characters on one line, and a plain-text body of 1 to 5,000 characters.
  Everything is escaped; only text starting with `https://` becomes a link. `include_pass` adds each sign-up's
  people, pass code and what is owed or paid. Every email ends "You are getting this because you signed up for
  {event} on {date}.", the team name and the site. From and Reply-To are the pass email's.
- Send: the preview's count goes back as `expected_count`; if the audience has changed since, nothing is saved (409
  `audience_changed` with the new number, or `selection_changed`). Otherwise one `email_log` row and one queued
  recipient per address are saved in one transaction. The same `request_id` answers the first message again.
- Batches: the page calls `email/continue` again and again. Each call takes at most 10 queued recipients (row locks
  with `skip locked`, then `claimed_at`), sends them through `sendEmail()` one at a time, 250 ms apart, for at most
  about 20 seconds, and releases what it did not get to. Two tabs never take the same recipient; a claim older than
  five minutes belongs to a call that died and is taken again. The idempotency key is the same on every try, so
  Resend delivers it once. At take time a recipient whose sign-ups were removed, whose address changed or who is no
  longer unpaid (for the unpaid) is marked not sent with that reason. A sent recipient never becomes anything else.
- Quota: on `daily_quota_exceeded` or `monthly_quota_exceeded` sending stops, the rest stay queued, and the screen
  says when it can go on (Resend's daily quota resets at midnight UTC, shown in New York time; the monthly one has no
  fixed time). `rate_limit_exceeded` and `concurrent_idempotent_requests` put the recipient back and the page waits
  1.5 seconds. `invalid_idempotent_request` means Resend already took that key: it is recorded as sent.
- Stop marks everyone still queued as not sent, `stopped`. Retry puts failures back in the queue, except those that
  can never work: an HTTP 422 from Resend (a refused address or message) and `invalid_recipient`. Every other failure
  (403, 5xx, a timeout, a network error) can be retried. The test and "pass again" are sent at once and are never
  held: a quota there is a failure.
- Waiting passes (owner): the same sign-ups as `scripts/send-pending-passes.mjs` (events open or closed and still to
  come, no pass recorded as sent), in batches from the overview, with a count that follows. Test addresses are
  counted apart. The script stays as it is.
- Pass again (owner and staff): the open sign-up says how its pass email went and offers "Email the pass again" (or
  "Send the pass to the new address" after an address correction). Each press carries a new `request_id`; a second
  pass to the same sign-up within a minute is refused (409 `too_soon`, with `retry_after` in seconds).
- History: newest first, with when, kind, event, subject, who sent it or "Automatic" (passes at sign-up and team
  notices), and counts. Unfinished messages sit at the top with Continue and Stop. The detail lists each recipient's
  address, status, reason in plain words and time, with "Try the N that failed again" when some can be retried.
- Leaving the screen loses nothing: a saved message waits in the history to be continued. Typed text survives a
  redraw and a reload of the list; nothing is kept in browser storage.
- Vercel: `api/admin.js` has `maxDuration` 60 (Hobby with Fluid compute allows up to 300). A batch stays well under
  it, and the page allows each call 58 seconds.

### Sessions

- Two cookies, `__Host-sc-access` (the Supabase access token, as long as it lives) and `__Host-sc-refresh` (the
  refresh token, 30 days, written again every time it is used). Both `HttpOnly`, `Secure`, `SameSite=Lax`,
  `Path=/`, no `Domain`. Page scripts cannot read them. Only sign-in, a refresh, a password change and sign-out
  write them; a refused session never clears them, so a late answer cannot wipe cookies another request has just
  renewed.
- Every request checks the access token with the Auth server (`getUser`), which notices a revoked session at once.
  An expired token is refreshed once and the new cookies go on the answer. Two requests that refresh together both
  succeed: Auth answers a reused refresh token within its reuse interval (10 seconds by default), and `api.js`
  checks `me` once more before treating a 401 as signed out.
- Sign-in, refresh and token checks run on a new supabase-js client per call, with the publishable key and no
  stored session or auto refresh. The secret-key client in `lib/db.js` is used for the database and `auth.admin.*`
  only. Never sign a person in on it.
- Old sessions stop at once after a password change (Auth deletes every session of a user whose password changes;
  the portal then signs in afresh and calls `signOut('others')`), a reset (the same, then `signOut('global')`) and a
  deactivation (the portal refuses an inactive staff row on every request, and Auth gets an unknowable password and
  a ban).
- Passwords are 12 to 72 characters (and at most 72 bytes, the bcrypt limit), not the current one and not the
  person's email, with no composition rules. Temporary passwords look like `7K4M-XR9W-H3AY-M2FW`: 16 characters
  from the pass-code alphabet, made on the server, answered once, never stored or logged.
- Sign-in is rate limited with the existing limiter: 20 tries per connection in 10 minutes and 10 per address in 15
  minutes, counted right or wrong (`login` and `login_email` in `lib/ratelimit.js`). A password change counts too.
- Every sign-in, sign-out, team change, password change, password reset and message status change is one row in
  `audit_log`, and so is every payment change, check-in or undo, correction, removal and export, and every message to entrants
  saved, batch sent, stopped or retried, test, batch of waiting passes and pass sent again, with who did it and counts.
  Never an address, a subject or a body.

### Supabase Auth settings

In the Supabase dashboard for "Sunset Circuit Supabase", Authentication:

- Turn off "Allow new users to sign up". People are only ever created by the portal.
- Leave the password requirements at none (or at most a minimum length of 16), or Auth refuses the temporary
  passwords and the portal says so.
- Keep refresh token rotation on and the reuse interval at its default of 10 seconds.

## Run it locally

```bash
npm install
vercel link --yes --project suncirc --scope aquatic-17b9f112
vercel env pull .env.local
vercel dev
```

Then open http://localhost:3000 for the site and http://localhost:3000/admin/ for the portal. The portal's
`__Host-` cookies are `Secure`: Chrome and Firefox keep them on `http://localhost`, Safari does not. http://localhost:3000/api/health answers 500 here until
`SUPABASE_URL` and `SUPABASE_SECRET_KEY` are set for Development; until then check it on the preview deployment.
To look at the static site alone, `npx serve public` works too.

Run the tests (no database needed):

```bash
npm test
```

Seed or re-seed the events from `public/data.js` (overwrites those events' columns, except status):

```bash
node scripts/seed-events.mjs --dry-run
node scripts/seed-events.mjs
```

Email the pass to sign-ups that have none recorded as sent (after turning email on). It needs the Supabase and email
variables, for example from `vercel env pull .env.local --environment=production`, prints counts only, sends at most
four a second and stops at the first `daily_quota_exceeded`:

```bash
node scripts/send-pending-passes.mjs --dry-run
node scripts/send-pending-passes.mjs --event dec19
node scripts/send-pending-passes.mjs
```

## Database

- Apply migrations in order. With the Supabase CLI linked to "Sunset Circuit Supabase", `supabase db push`;
  otherwise paste the file into the Supabase SQL editor.
- Every table has `id uuid` (default `gen_random_uuid()`), `created_at timestamptz`, an index on each foreign
  key, and RLS enabled with no policies. `anon` and `authenticated` hold no privileges on them.
- Event dates are `date` and event times are `time`, both wall-clock values at the venue in America/New_York.
  Moments in time are `timestamptz`.
- Money columns end in `_cents` and are integers.
- From step 2 an event's `status` belongs to the database: `draft` (not listed), `open` (listed, sign-up open),
  `closed` (listed, "Sign-up opens soon") or `past`. The seed script keeps the status of an event that already
  exists and adds a new one as `draft` (or `past` if its date has gone). Open an event on purpose, for example
  `update public.events set status = 'open' where slug = 'dec19';`. Migration 0002 sets dec17 to draft and tampa
  to closed on rows the step 1 seed made; on a database that was never seeded, run the seed and set the statuses
  by hand.
- Sign-ups are saved only by `public.register_signup(...)`, one transaction that locks the event row. Only
  `service_role` may execute it and `list_public_events()`.
- Messages are saved only by `public.submit_message(...)`. It checks a volunteer's event is listed, and a repeated
  `request_id` returns the first message instead of saving another (`messages.request_id` is unique).
- Every email attempt is one `email_log` row and one `email_log_recipients` row, written by `public.record_email(...)`
  with its status (`sent`, `skipped`, `failed`), error code and idempotency key.
- The rate limit stores only an HMAC of the route, the client IP and the UTC date in `rate_limit_hits`, never an IP.
  `public.rate_limit_hit(...)` counts a request and removes rows older than an hour as it runs. Limits are constants
  in `lib/ratelimit.js`: 20 sign-ups and 6 messages per 10 minutes per connection, and for the portal 20 sign-in
  tries per 10 minutes per connection and 10 per 15 minutes per email address (an HMAC of the address, never the
  address). If the limiter fails, the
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

Migrations, in order:

| File | What it does |
|---|---|
| `0001_init.sql` | The tables: events, registrations, entrants, messages, staff, email_log and email_log_recipients |
| `0002_signup.sql` | `registrations.request_id`, `register_signup`, `list_public_events` and the event statuses |
| `0003_email_forms.sql` | Additive: links email_log to registrations and messages, recipient error codes and idempotency keys, `messages.request_id`, the `rate_limit_hits` table and the functions `record_email`, `submit_message`, `message_for_notice`, `pass_email_details`, `registrations_without_pass_email`, `list_volunteer_counts` and `rate_limit_hit` |
| `0004_team_portal.sql` | Additive, one transaction: the new `staff` columns (email backfilled from `auth.users`), an index for the messages list, the `audit_log` table and the functions `admin_overview`, `admin_list_messages`, `admin_set_message_status`, `admin_add_staff`, `admin_update_staff`, `admin_reset_staff_password`, `admin_password_changed`, `admin_seen`, `admin_audit`, `admin_lock_team` and `admin_staff_json` |
| `0005_entrants_checkin.sql` | Additive, one transaction: `registrations.paid_at`, `payment_note`, `paid_by` and a check on `payment_method`; `entrants.checked_in_by` and `seq`; and the functions `admin_event`, `admin_checkin`, `admin_set_payment`, `admin_update_registration`, `admin_remove_registration`, `admin_actor`, `admin_registration_json` and `admin_event_totals` |
| `0006_email_entrants.sql` | Additive, one transaction: the new `email_log` and `email_log_recipients` columns, the `email_recipient_registrations` table, the functions `email_is_reserved`, `email_failure_is_final`, `admin_email_audience`, `admin_email_queue`, `admin_email_take`, `admin_email_result`, `admin_email_stop`, `admin_email_retry`, `admin_email_counts`, `admin_email_row`, `admin_list_emails`, `admin_email_detail`, `admin_email_test`, `admin_pass_waiting`, `admin_pass_take`, `admin_pass_resend`, `admin_event_pass_emails` and `admin_emails_sent_today`; `pass_email_details` and `admin_remove_registration` replaced with the same name, arguments and answer; `entrants_seq_seq` revoked from anon and authenticated |
