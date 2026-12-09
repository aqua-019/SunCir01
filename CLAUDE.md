# SunCir01: the new sunset-circuit.com

Deployed by the Vercel project "suncirc" (team "aquatic") from `main`. Every pull request gets a preview deployment.

## ARCHITECTURE (holds for every later step)

- Layer 1 is the public site. Layer 2 will be a signed-in team portal at /admin.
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
| `public/ui.js`, `public/ui.css` | Sign-up, check-in, results, booking, volunteers, contact, team tools, FAQ, sound |
| `public/api.js` | `window.SCAPI`: every call the page makes to `/api`, in small named functions. Load it before `ui.js` |
| `public/shore.js` | The particle water (WebGL) |
| `public/data.js` | Results, FAQ, roles, offers and sample prices. For events it is only the fallback, with no headcounts |
| `public/records.js` | The design-catalogue records applied on the page |
| `public/media/` | Photos, logo and the reel |
| `api/` | Vercel Functions. The only code that holds secrets or talks to Supabase, Resend or PayPal |
| `api/health.js` | `GET /api/health`: `{ ok: true, events: <count>, email: { configured, team_inbox: <count> } }`, or a 500 with a plain message |
| `api/events.js` | `GET /api/events`: the open and closed events with fees, capacity, `going`, `spots_left` and `volunteers` (`{ <role id>: <count> }`, or `null` if the counts could not be read). Never drafts |
| `api/register.js` | `POST /api/register`: validates a sign-up, prices it from the event row, saves it through `register_signup`, then sends the pass email. The answer's `registration.email` is `sent`, `skipped` or `failed` |
| `api/message.js` | `POST /api/message`: a contact message, booking request or volunteer offer. Saves it through `submit_message`, then emails the team inbox |
| `lib/` | Server-only modules shared by `api/` and `scripts/`. Never imported from `public/` |
| `lib/db.js` | The one Supabase client, built from the environment with the secret key |
| `lib/fields.js` | Shared field rules: request ids, names, email, phone, CR/LF stripping and the honeypot check |
| `lib/signup.js` | Sign-up validation: pure functions, one error `{ code, message, field }` at a time, in step order |
| `lib/messages.js` | `/api/message` validation per kind, the same way |
| `lib/email.js` | `sendEmail()`: one email through Resend with plain `fetch`. Never throws, records every attempt, logs codes only |
| `lib/email-templates.js` | The pass email and the team notice as pure functions returning `{ subject, text, html }` |
| `lib/notify.js` | Sends the pass email and the team notices from database rows, with their idempotency keys |
| `lib/ratelimit.js` | The Postgres-backed rate limit for the public POST routes |
| `lib/fees.js` | Fee maths in integer cents, from the event row only |
| `lib/passcode.js` | Pass codes: `SC-XXXX-XXXX-XXXX` from 17 characters that are hard to mishear or misread |
| `lib/events.js` | Turns event rows into the public `/api/events` shape |
| `lib/http.js` | JSON answers, error answers and a request body reader capped at 10 KB |
| `test/` | `node:test` tests for the `lib/` modules. Run `npm test` |
| `scripts/` | One-off Node scripts run from a terminal |
| `scripts/seed-events.mjs` | Upserts the events in `public/data.js` into the `events` table by slug. Keeps each event's status |
| `scripts/send-pending-passes.mjs` | Emails the pass to every registration that has none recorded as sent. Prints counts only |
| `supabase/migrations/` | SQL migrations, numbered in order |
| `vercel.json` | Adds the `X-Robots-Tag: noindex, nofollow` header to every response until launch |

Code under `public/` is browser code: classic scripts, no imports from `lib/` or `api/`, no keys. Browser code
reaches the back end only by calling `/api/...`.

## Environment

Variables live in the Vercel project. Pull them into `.env.local` (git-ignored) and never print or commit a value.

| Variable | Used by |
|---|---|
| `SUPABASE_URL` | `lib/db.js`: the Supabase project URL |
| `SUPABASE_SECRET_KEY` | `lib/db.js`: the secret key. Server only; it bypasses RLS. `lib/ratelimit.js` also derives its hashing key from it |
| `RESEND_API_KEY` | `lib/email.js`: the Resend API key. Server only. Email is off without it |
| `EMAIL_FROM` | `lib/email.js`: the sender, such as `Sunset Circuit <passes@sunset-circuit.com>`, on a domain verified in Resend. Email is off without it |
| `EMAIL_REPLY_TO` | Optional. Where replies to the pass email go. Unset: no reply-to, and the email does not invite replies |
| `TEAM_INBOX` | Optional. One or more addresses, comma-separated, that get a notice for every saved message. Unset or empty: notices are recorded as skipped |

The two Supabase variables are set for Production and Preview by the Supabase integration, which also adds other
variables (`POSTGRES_*`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_*`
and more). The code uses only the six above. The Supabase ones are not set for Development, so `vercel env pull`
brings down neither: check database work on a preview deployment, or pull the preview values with
`vercel env pull .env.local --environment=preview`.

### Turn email on

Everything works with no email settings: sign-ups and messages are saved, and each email is recorded in
`email_log` as `skipped` with the reason `not_configured`. To turn email on, with no code change:

1. In Resend, verify the sending domain and create an API key that can send.
2. In the Vercel project, add `RESEND_API_KEY` and `EMAIL_FROM` (and `EMAIL_REPLY_TO`, `TEAM_INBOX` if wanted) for
   Production and Preview.
3. Redeploy. `GET /api/health` then shows `email.configured: true` and how many team addresses there are.
4. To email the passes of sign-ups made while email was off, run the script below once.

Every email has an idempotency key (`pass/<registration id>`, `msg/<message id>/<address>`), kept by Resend for
24 hours, so a retry or a replayed request is never delivered twice. Reserved test addresses (`example.com`,
`example.org`, `example.net`, `localhost`, `*.test`, `*.example`, `*.invalid`) are never emailed. The Free plan
stops at 100 emails a day: a sign-up still succeeds, and its email is recorded as `failed` with
`daily_quota_exceeded`.

Logs carry codes and counts only. Never log a key, an email address, a name or a message body.

## Run it locally

```bash
npm install
vercel link --yes --project suncirc --scope aquatic-17b9f112
vercel env pull .env.local
vercel dev
```

Then open http://localhost:3000 for the site. http://localhost:3000/api/health answers 500 here until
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
  in `lib/ratelimit.js`: 20 sign-ups and 6 messages per 10 minutes per connection. If the limiter fails, the
  request goes through and a code is logged.
- Every function is `security invoker` with `set search_path = ''`, and only `service_role` may execute it.

Migrations, in order:

| File | What it does |
|---|---|
| `0001_init.sql` | The tables: events, registrations, entrants, messages, staff, email_log and email_log_recipients |
| `0002_signup.sql` | `registrations.request_id`, `register_signup`, `list_public_events` and the event statuses |
| `0003_email_forms.sql` | Additive: links email_log to registrations and messages, recipient error codes and idempotency keys, `messages.request_id`, the `rate_limit_hits` table and the functions `record_email`, `submit_message`, `message_for_notice`, `pass_email_details`, `registrations_without_pass_email`, `list_volunteer_counts` and `rate_limit_hit` |
