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
the volunteer board and the "Message the team" dialog post to `POST /api/message`. Until `/api/events` answers, the
list shows grey placeholders and no numbers. If it cannot be reached, the page lists the events in `public/data.js`
with no headcounts and says sign-up is unavailable.

From step 8:

- **From `GET /api/events`** also each event's running order (`schedule`), for the schedule block.
- **From `GET /api/results`**: the board (tabs, both tables, the "Event page · {name} · {date}" line), the podium and
  "Records to beat". Until it answers they are grey placeholders; if it cannot be reached, or nothing is published,
  the results and records in `public/data.js` show instead, with nothing said. The board opens on the newest published
  event. Photos and the recap video on the board still come from `data.js`, by the event's slug.
- **Claims** on an unclaimed result post to `POST /api/message` with kind `claim`. Once saved, that visitor's board
  shows the name with "Claimed · staff to confirm" (in page memory only); nothing changes for anyone else, and there is
  no Undo.
- **Still from `public/data.js`**: the FAQ, offers, extras, volunteer roles, photos, the gallery and the reel, the
  prize, the copy, and the fallbacks above.

**The featured event.** The page leads with one event, worked out in the browser by `SCRULES.featured()` in
`public/rules.js` from the live list (or from `data.js` when the live list cannot be reached): the earliest `open`
event dated today or later; if there is none, the earliest `closed` one; else none. "Today" is the day in New York
(`SCRULES.venueToday()`, the same as `(now() at time zone 'America/New_York')::date` on the server), so an event leads
until midnight at the venue. The hero ("Next Circuit", start, where, countdown, entry), the three Register buttons,
the dock, "{date} spots", the volunteer board's default event and the schedule block ("{date}, minute by minute")
follow it, through `data-sc-bind` (`featdate`, `featspots`, `featsched`, `where`) and `data-sc-feat`. With no event ahead, the hero keeps
its layout and says "Coming soon", start and entry show "–", and the Register buttons, the countdown, the spots and
the dock are hidden. The schedule block is hidden when the featured event has no running order. The page also leaves
out any event dated before today itself, whatever `/api/events` answers.

Every call from the page goes through `window.SCAPI` in `public/api.js` (`getEvents`, `getResults`, `register`,
`sendMessage`, `payInfo`, `payStart`, `payCapture`, `newId`, `outcome`, `errorOf`). New markup should call those
rather than `fetch` directly.

From step 7 the page has two additions, and nothing else about it changed. When paying online is on and the sign-up
owes money, the confirmation says "You owe $30. Pay at check-in, or pay now online." with a "Pay now online" link to
`/pay#<pay token>` (a new tab). The footer's "More" column links to `/admin` as "Team portal", a plain text link like
its neighbours. The pay page itself is `public/pay/`, in the Start Line colours and type (see "Paying online").

## Folder layout

| Path | What it holds |
|---|---|
| `public/` | Layer 1, the public site. Vercel serves this folder as the site root, so nothing outside it can be downloaded. No build step. |
| `public/index.html` | The page and the Start Line styles |
| `public/ui.js`, `public/ui.css` | Sign-up, results, booking, volunteers, contact, FAQ, sound. The team's tools are in the portal, not here |
| `public/api.js` | `window.SCAPI`: every call the page and the pay page make to `/api`, in small named functions. Load it before `ui.js` |
| `public/rules.js` | `window.SCRULES`: the rules the page and the portal share, pure: `venueToday`, `listed`, `featured`, `parseValue`, `formatValue`, `points`, `rank`. Load it before `ui.js` and `admin.js`. `test/rules.test.js` checks it agrees with `lib/challenges.js` |
| `public/shore.js` | The particle water (WebGL) |
| `public/data.js` | FAQ, roles, offers, photos and sample prices. For events, results and records it is only the fallback (no headcounts). `SC.schedule` is Dec 19's running order (`SC.scheduleEvent`), for the seed and the fallback |
| `public/records.js` | The design-catalogue records applied on the page |
| `public/media/` | Photos, logo and the reel |
| `public/pay/` | The pay page at `/pay`: `index.html`, `pay.css` and `pay.js` (`window.SCPAY` holds its pure parts, for the tests). It loads `/ui.css`, `/api.js` and itself: no PayPal script, no keys |
| `public/admin/` | Layer 2, the team portal at `/admin`: `index.html`, `admin.js` (the screens: the overview, the new event, an event's Sign-ups, Results and Details, the email composer, the Email tab, messages and team), `admin.css`, `api.js` (`window.SCADMIN`, one small function per `/api/admin` route) and `entrants.js` (`window.SCENTRANTS`: the event screen's search, filters and sorting, pure functions). It also loads `/rules.js`. Classic scripts, no keys |
| `api/` | Vercel Functions. The only code that holds secrets or talks to Supabase, Resend or PayPal |
| `api/health.js` | `GET /api/health`: `{ ok: true, events: <count>, email: { configured, team_inbox: <count> }, paypal: { configured, env } }`, or a 500 with a plain message |
| `api/events.js` | `GET /api/events`: the open and closed events dated today or later in New York, with fees, capacity, `going`, `spots_left`, `volunteers` (`{ <role id>: <count> }`, or `null` if the counts could not be read) and, from step 8, `schedule` (`[{ time, title, note }]`). Never drafts |
| `api/results.js` | `GET /api/results`: `{ events, records }`, the published results of every listed event newest first and the four records. Nothing unpublished, no claims, nothing from sign-ups. `Cache-Control: no-store` |
| `api/register.js` | `POST /api/register`: validates a sign-up, prices it from the event row, saves it through `register_signup`, then sends the pass email. The answer's `registration.email` is `sent`, `skipped` or `failed`, and `registration.pay_token` is there only when paying online is on and the sign-up owes money |
| `api/message.js` | `POST /api/message`: a contact message, booking request, volunteer offer or (step 8) a claim on an unclaimed result. Saves it through `submit_message`, then emails the team inbox |
| `api/admin.js` | Every `/api/admin/<route>`: one function for the whole portal. It only calls `handleAdmin` in `lib/admin/router.js` |
| `api/pay.js` | Every `/api/pay/<route>`: the pay page's `info`, `start` and `capture`, and PayPal's `webhook`. It only calls `handlePay` in `lib/pay/router.js` |
| `lib/` | Server-only modules shared by `api/` and `scripts/`. Never imported from `public/` |
| `lib/db.js` | The one Supabase client, built from the environment with the secret key |
| `lib/fields.js` | Shared field rules: request ids, names, email, phone, CR/LF stripping and the honeypot check |
| `lib/signup.js` | Sign-up validation: pure functions, one error `{ code, message, field }` at a time, in step order |
| `lib/messages.js` | `/api/message` validation per kind, the same way |
| `lib/challenges.js` | The four challenges (`run`, `pushups`, `squats`, `plank`) with name, unit and which way is best; reading a typed value, showing it, ranking with shared places, points, result names and the record offer. Pure |
| `lib/results.js` | The results requests' readers and the answer shapes: the portal's Results screen, the records and the public `/api/results`. Pure |
| `lib/seed.js` | The two seed scripts' rows from `public/data.js`, what a run would change, and the SQL `--sql` prints. Pure apart from reading `data.js` |
| `lib/email.js` | `sendEmail()`: one email through Resend with plain `fetch`. Never throws, records every attempt, logs codes only |
| `lib/email-templates.js` | The pass email, the team notice (a claim's too) and the message to entrants as pure functions returning `{ subject, text, html }` |
| `lib/notify.js` | Sends the pass email and the team notices from database rows, with their idempotency keys |
| `lib/ratelimit.js` | The Postgres-backed rate limit for the public POST routes |
| `lib/fees.js` | Fee maths in integer cents, from the event row only |
| `lib/passcode.js` | Pass codes: `SC-XXXX-XXXX-XXXX` from 17 characters that are hard to mishear or misread |
| `lib/events.js` | Turns event rows into the public `/api/events` shape, running order included |
| `lib/paypal.js` | PayPal's REST API with plain `fetch`: the settings, the access token, orders, capture, webhook verification, and readers that keep only ids, statuses, amounts, the fee and times from PayPal's answers. Never logs a body, a token or a link |
| `lib/pay/router.js` | The pay dispatcher: the route, then for the page's routes the same-origin and JSON checks, the rate limit and the body. The webhook reads its own raw body. Every dependency is injectable |
| `lib/pay/routes.js` | The pay routes: start, the capture shared by the page and the webhook, and the webhook events |
| `lib/pay/store.js` | The `pay_*` functions of migration 0007 |
| `lib/http.js` | JSON answers, error answers and a request body reader capped at 10 KB |
| `lib/admin/router.js` | The portal's dispatcher: route name, POST checks, session, staff row, role, then the handler. Every dependency is injectable |
| `lib/admin/routes.js` | The route table and one handler per route |
| `lib/admin/session.js` | Who is asking: checks the access token with Supabase Auth, refreshes once when it has expired |
| `lib/admin/auth.js` | Supabase Auth calls. Sign-in, refresh and token checks on a new short-lived client with the publishable key; `auth.admin.*` on the secret-key client. Never throws |
| `lib/admin/store.js` | The portal's database reads and the `admin_*` functions of migrations 0004 to 0008 |
| `lib/admin/events.js` | Events in the portal: the create and update readers, the rules (mirrors of 0008, for the tests), the warnings and the answer shapes. Pure |
| `lib/admin/cookies.js` | The two session cookies: reading, writing, clearing |
| `lib/admin/origin.js` | The same-origin and JSON checks every portal POST passes first |
| `lib/admin/passwords.js` | Password rules and the temporary password maker |
| `lib/admin/team.js` | The team rules (no changing yourself, one active owner) and the shapes the portal answers with |
| `lib/admin/entrants.js` | Entrants, payments and check-in: the request readers, the payment and check-in rules (mirrors of 0005, for the tests), the answer shapes and the CSV writer. Pure |
| `lib/admin/payments.js` | The portal's PayPal shapes: a sign-up's payments and open flags, the overview's flag list, and `{ id }` for `payments/resolve`. Pure |
| `lib/admin/mail.js` | Emailing from the portal: the request readers, who gets a message (one email per address), the batch sender with its pacing and quota stop, which failures are final, and the answer shapes. Pure: the sender is passed in |
| `test/` | `node:test` tests for the `lib/` modules, `public/admin/entrants.js`, `public/rules.js`, the seeds and the pure parts of `public/pay/pay.js`, with stand-ins for Supabase, Resend and PayPal. Run `npm test` |
| `scripts/` | One-off Node scripts run from a terminal |
| `scripts/seed-events.mjs` | Adds the events in `public/data.js` that the table does not have, and fills an existing event's empty running order. `--overwrite` also writes the existing events' `data.js` columns again (never status or running order). `--dry-run`, `--sql` |
| `scripts/seed-results.mjs` | Adds the past events in `public/data.js`, their results (published, "Unknown Athlete" unclaimed) and the four records, skipping an event that has results and a record that exists. `--dry-run`, `--sql` |
| `scripts/send-pending-passes.mjs` | Emails the pass to every registration that has none recorded as sent. Prints counts only |
| `supabase/migrations/` | SQL migrations, numbered in order |
| `vercel.json` | The `X-Robots-Tag: noindex, nofollow` rules (see "Search engines"). Rewrites `/api/admin/:path*` to `/api/admin?route=:path*`, `/api/pay/:path*` to `/api/pay?route=:path*` and `/pay` to `/pay/index.html`, adds the framing, referrer and content-security headers for `/admin`, `/api/admin`, `/pay` and `/api/pay`, and gives `api/admin.js` and `api/pay.js` a `maxDuration` of 60 seconds |

Code under `public/` is browser code: classic scripts, no imports from `lib/` or `api/`, no keys. Browser code
reaches the back end only by calling `/api/...`.

There are seven functions: `health`, `events`, `results`, `register`, `message`, `admin` and `pay`. The Hobby plan
allows 12, so new portal routes go in `lib/admin/routes.js` and new pay routes in `lib/pay/routes.js`, never in a new
file under `api/`.

## Search engines

`vercel.json` has two kinds of `X-Robots-Tag: noindex, nofollow` rule, kept apart on purpose:

- The first header rule, `"source": "/(.*)"`, covers the whole site until launch. **Remove that one rule at launch**,
  and nothing else.
- The rules after it, one per line, for `/admin`, `/admin/(.*)`, `/api/(.*)`, `/pay` and `/pay/(.*)`, **stay after
  launch**: the portal, the API and the pay page are never to be listed.

The portal and the pay page also carry `<meta name="robots" content="noindex, nofollow">`. There is no `robots.txt`
entry for `/admin` (a `robots.txt` would only advertise where the portal is), and none is to be added.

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
| `PAYPAL_CLIENT_ID` | `lib/paypal.js`: the PayPal REST app's client id. Server only. Paying online is off without it |
| `PAYPAL_CLIENT_SECRET` | `lib/paypal.js`: the app's secret. Server only. Paying online is off without it |
| `PAYPAL_ENV` | `sandbox` or `live`, matching the app the two values above come from. Anything else, or unset, is off |
| `PAYPAL_WEBHOOK_ID` | The id PayPal gives the webhook made for this site. Unset: every webhook event is refused (503) and changes nothing; paying still works through the return to the pay page |
| `SITE_URL` | Optional. The site's own address, such as `https://sunset-circuit.com`, for the "Pay now online" link in emails. Unset (or not `https`): emails carry no pay link. The pay page itself never needs it |

The two Supabase variables are set for Production and Preview by the Supabase integration, which also adds other
variables (`POSTGRES_*`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_*`
and more). The code uses only the thirteen above (and `SUPABASE_ANON_KEY` when the publishable key is missing). The Supabase ones are not set for Development, so `vercel env pull`
brings down neither: check database work on a preview deployment, or pull the preview values with
`vercel env pull .env.local --environment=preview`.

### Turn email on

Everything works with no email settings: sign-ups and messages are saved, and each email is recorded in
`email_log` as `skipped` with the reason `not_configured`. In the portal the composer still previews, but sending, the
test, the waiting passes and "Email the pass again" answer 409 `email_off`, say so in plain words, and save nothing.
To turn email on, with no code change:

1. In Resend, verify the sending domain and create an API key that can send.
2. In the Vercel project, add `RESEND_API_KEY` and `EMAIL_FROM` (and `EMAIL_REPLY_TO`, `TEAM_INBOX` if wanted) for
   **Production only**. Previews share the live database, so a preview with email on would email real entrants
   from a branch nobody has approved. Previews stay at `email.configured: false`, and record every email as
   skipped.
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

## Paying online (step 7)

Paying at check-in is unchanged and stays the default. Paying online is an extra: a "Pay now online" link that leads
to PayPal's own checkout. The browser never runs PayPal code: the server makes the order, the browser goes to PayPal's
page to approve it, PayPal sends the person back to `/pay`, and the server captures. There is no PayPal JavaScript SDK
on any page and no PayPal key in `public/`.

### Turn paying online on

Everything works with no PayPal settings, as it did before step 7: no pay link shows anywhere (the sign-up
confirmation, the pass email, a message with the pass), `POST /api/register` answers no `pay_token`, `start` and
`capture` answer 503 `paypal_off`, `/pay` says "Online payment is not available. Pay at check-in.", and the portal's
overview says paying online is off. `GET /api/health` shows `paypal: { configured: false, env: null }`.

**Sandbox in Preview, live in Production, never the other way round.** Previews share the live database. With
sandbox settings a preview can only ever mark a test sign-up paid (the sandbox rule below); live settings on a preview
would take real money from a branch nobody has approved. With no code change:

1. **Sandbox app.** At developer.paypal.com, signed in as the business account, open Apps & Credentials, switch to
   Sandbox and create an app (type Merchant). Copy its client id and secret.
2. **Sandbox webhook.** In that app, add a webhook with the URL `https://<preview address>/api/pay/webhook` (a
   branch's own address, such as `suncirc-git-<branch>-<team>.vercel.app`, stays the same across its pushes) and the
   events listed under "Webhook events" below. Copy the webhook id PayPal shows.
3. **Preview settings.** In the Vercel project, for **Preview only**: `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`
   (the sandbox ones), `PAYPAL_ENV=sandbox` and `PAYPAL_WEBHOOK_ID`. Leave `SITE_URL` out of Preview: email is off
   there anyway. Redeploy the preview; `GET /api/health` shows `paypal: { configured: true, env: "sandbox" }`.
4. **Try it.** Sign up on the preview with a test address (`@example.com`), press "Pay now online", and pay with a
   sandbox personal account (Sandbox accounts in the developer dashboard has one, with its password). The sign-up
   shows "Paid online with PayPal" in the portal. A sandbox payment on a sign-up with a real address is recorded as
   a test, flagged, and changes nothing.
5. **Live app and webhook.** Switch Apps & Credentials to Live, create the app, and add a webhook with the URL
   `https://<production address>/api/pay/webhook` and the same events.
6. **Production settings.** For **Production only**: the live `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`,
   `PAYPAL_ENV=live`, the live `PAYPAL_WEBHOOK_ID`, and `SITE_URL` (the production address, `https://...`) so the pass
   email carries the pay link. Redeploy production.

If Vercel's Deployment Protection covers previews, PayPal cannot reach a preview's webhook (it gets Vercel's sign-in
page) and its events are retried by PayPal and then given up. Paying still works: the return to `/pay` captures and
marks the sign-up paid on its own. To test webhooks on a protected preview, use Vercel's "Protection Bypass for
Automation" secret in the webhook URL PayPal holds; never put that secret in the repository.

### How a payment goes

1. The person opens `/pay#<pay token>`. The token is after the `#`, so it is never sent to a server in an address or
   a Referer; the page posts it to `POST /api/pay/info` and shows the event, the date, how many adults and youth, and
   the total. No names, email or phone.
2. "Pay $30 with PayPal" posts the token to `POST /api/pay/start`. The server reads the sign-up's own `total_cents`,
   makes a PayPal order for that amount in USD (or reuses the open one) and answers PayPal's approval link. The page
   keeps the token in `sessionStorage` for the round trip, then goes to PayPal.
3. PayPal sends the person back to `/pay?paypal=return&token=<order id>` (or `?paypal=cancel`). The page puts the
   address back to `/pay#<pay token>`, clears `sessionStorage`, and posts the order id to `POST /api/pay/capture`. The
   server captures and, if every check passes, marks the sign-up paid: status `paid`, method `paypal`, `paid_at` the
   capture time, `paid_by` null (nobody on the team), and the capture id in `payment_ref`. The page says "You're
   paid. See you on Saturday, December 19."
4. The webhook is the backstop. If the person closes the tab after approving, `CHECKOUT.ORDER.APPROVED` captures the
   order; `PAYMENT.CAPTURE.COMPLETED` records a capture the return did not. Whichever arrives second changes nothing.

Cancelled at PayPal, declined, or expired: the page says so and offers to try again (a new order is made). Paid,
comp, free or refunded: it says so, with no button. A capture PayPal is still clearing says so and shows paid once
PayPal finishes.

### Routes

All under `/api/pay/`, JSON, errors in the public shape `{ error: { code, message, field } }`, `Cache-Control:
no-store`. `info`, `start` and `capture` pass the portal's same-origin and JSON checks (403 `cross_origin`, 415
`not_json`), a 10 KB body, and the rate limiter per connection: `info` 60, `start` 20 and `capture` 30 per 10 minutes.
The webhook takes neither: PayPal calls it, and it is verified with PayPal instead.

| Route | What |
|---|---|
| `POST info` | `{ token }`. `{ online, sandbox, signup }`, where `signup` is the event's name, date, check-in and start times, `adults`, `youth`, `total_cents`, `status`, `paid_online`, `pending` and `event_over`. Answers with PayPal off too (`online: false`). 400 `invalid_token`, 404 `not_found` |
| `POST start` | `{ token }`. Unpaid sign-ups on an event still to come only (409 `not_payable` with `reason` and `signup` otherwise). `{ approve_url }`, always an `https` address on `paypal.com`; or, if the open order was already approved, the capture's answer |
| `POST capture` | `{ order_id }`. `{ outcome, flag, signup }`: `paid`, `pending`, `declined`, `test`, `flagged`, `already`, `not_needed`, `expired` or `not_approved`. 404 `not_found` for an order this site did not make, 409 `signup_removed` |
| `POST webhook` | PayPal's events, verified first (see below) |

PayPal unreachable answers 502 `paypal_unavailable` with "Nothing was charged" (or, for a capture, "you will never be
charged twice"); pressing again is always safe.

### The rules

- **The amount comes from the database**: the sign-up's own `total_cents`, in USD. Nothing the browser sends sets a
  price. No part payments, no fees added. Free and hosted sign-ups owe nothing and are never sent to PayPal.
- **Never charged twice.** `PayPal-Request-Id` on create is derived from the environment, the sign-up and the attempt
  number, and on capture from the order id, as a sha256 in UUID form, so a second press, a second return and the
  webhook reach PayPal with the same id. A second press reuses the open order. Every `pay_*` function locks the
  sign-up's row first, then the payment's.
- **Never marked paid wrongly.** A capture is checked under that lock. It is recorded and flagged, and the sign-up does
  not change, when: the sign-up was removed (`signup_removed`); the amount or currency differs from the sign-up's total
  or the order's (`amount_mismatch`); the sign-up is already paid, comp or refunded another way (`already_paid`, for an
  owner to refund in PayPal); or it is a sandbox payment on a real sign-up (`sandbox_real_signup`). A sign-up that is
  not unpaid is never sent to PayPal: `start` refuses it and an open order of it is not captured.
- **The sandbox rule.** With `PAYPAL_ENV=sandbox`, a completed payment marks paid only a sign-up whose contact address
  is a reserved test address (the same list as `isTestAddress` and `email_is_reserved`). On any other sign-up it is
  recorded as a test (`outcome: "test"`, flag `sandbox_real_signup`) and changes nothing. Every payment row records its
  environment, and a sandbox event can only touch a sandbox payment.
- **The pay token** is `registrations.pay_token`: 64 hex characters from two random UUIDs (244 random bits), made with
  the row by the column's default, so every existing sign-up got one when 0007 ran. It opens the pay page for that
  sign-up only and does nothing else: it is not the pass code and does not show names or contact details. It goes
  only after `#` in links and in POST bodies, never in a query string, and is never logged. `pay_tokens()` hands it
  out only for a sign-up that is unpaid, owes money and is on a listed event still to come.
- **What is kept.** PayPal's answers include the payer's name, email and address. Only the money trail is stored, in
  `payments`: the order id, the capture id, the status, the amount asked and the amount captured, the currency,
  PayPal's fee when given, the refunded total, the times, the environment and any flag. Nothing about the payer, and
  never a PayPal body. `paypal_webhook_events` keeps each verified event's id, type, environment and what was done.
- **Logs** carry the route, statuses and PayPal's error codes. Never a PayPal body, an access token, the client secret,
  a pay token, an order id or a pay link.
- **Everything is recorded** in `audit_log`, with ids and counts only: `payment_started` (an order made),
  `payment_captured`, `payment_pending`, `payment_declined`, `payment_voided` (an order closed unpaid),
  `payment_refunded`, `payment_reversed`, `payment_flagged`, and an owner's `payment_flag_resolved`. Rows PayPal causes
  have no staff member.

### Webhook events

The webhook address is `<site>/api/pay/webhook`. Every event is verified first, with PayPal's
`/v1/notifications/verify-webhook-signature`, the five `PAYPAL-*` transmission headers, `PAYPAL_WEBHOOK_ID` and the
body exactly as it arrived. An event that is not verified answers 400 `unverified` and changes nothing; without
`PAYPAL_WEBHOOK_ID` every event answers 503. A verified event is handled once: its id goes into
`paypal_webhook_events`, and the same event again answers `no_change`. If PayPal cannot be reached while handling one,
the answer is 502 and PayPal sends it again later.

Subscribe the webhook to:

| Event | What it does |
|---|---|
| `CHECKOUT.ORDER.APPROVED`, `CHECKOUT.ORDER.COMPLETED` | Captures the order, as the return to `/pay` does |
| `PAYMENT.CAPTURE.COMPLETED` | Records the capture and marks the sign-up paid, as the return does. Whichever comes second changes nothing |
| `PAYMENT.CAPTURE.PENDING`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.DECLINED` | A capture still clearing, or one that failed. Nothing is marked paid |
| `PAYMENT.CAPTURE.REFUNDED` | A full refund makes the sign-up `refunded` (the method and the time stay). A partial refund is flagged and the status stays |
| `PAYMENT.CAPTURE.REVERSED` | Flagged (`reversed`); the status stays |
| `CUSTOMER.DISPUTE.CREATED`, `CUSTOMER.DISPUTE.UPDATED` | The disputed capture is flagged (`dispute`); the status stays |
| `CHECKOUT.PAYMENT-APPROVAL.REVERSED` | The order is closed; nothing was charged |

Any other event (`CUSTOMER.DISPUTE.RESOLVED` included) is verified, recorded and otherwise ignored. Refunds are made
in PayPal only: the portal has no refund button.

### In the portal

- The overview says whether paying online is on, and sandbox or live, and notes a missing webhook or missing email
  links. Owners also see "PayPal payments to check": every flagged payment nobody has dealt with, in plain words,
  with "Mark as dealt with" once it has been refunded or checked in PayPal (`POST payments/resolve`). A full refund
  clears a flag that asked for one by itself; a reversal or a dispute stays until an owner marks it.
- On the event screen a sign-up paid online shows "Paid online with PayPal", the amount, the time and the capture id
  (and "sandbox" for a test). A flag shows on its sign-up in plain words.
- Staff cannot change the payment of a sign-up PayPal marked paid (403 `payment_online`). An owner can, after a warning
  that the money stays in PayPal and any refund is made there.
- Removing a sign-up paid online first says to refund it in PayPal. A capture that arrives for a removed sign-up is
  recorded and flagged `signup_removed`.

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
| `GET overview` | owner, staff | Every event (drafts and past included) with status, date, capacity, sign-ups, people going (adults, youth), unpaid sign-ups and what they owe in cents, volunteers and new messages, and from step 8 `updated_at`, `results` (how many), `results_published_at`, `open_claims` and `date_passed` (open or closed after its date); also whether email is on, `pass_emails: { waiting, test_addresses, undeliverable }`, `paypal: { configured, env, webhook, links_in_email }` and, for owners only, `payment_flags` (the flagged PayPal payments nobody has dealt with, or null if they could not be read) |
| `GET messages` | owner, staff | Newest first, 50 at a time: `{ messages, next }`. Pass `next` back as `?before=` for the following 50. A claim carries `claim: { result_id, challenge, challenge_name, value, shown }` |
| `POST messages/status` | owner, staff | `{ id, status }` with `new`, `read` or `done` |
| `GET staff` | owner | The team: name, email, role, active, `must_change_password`, last seen |
| `POST staff` | owner | `{ name, email, role }`. Answers a temporary password once. An address that already has an account (someone deactivated, or an Auth user with no staff row) is re-activated or reused with a new temporary password instead of failing |
| `POST staff/reset` | owner | `{ id }`. A new temporary password, answered once. Not for yourself: use `POST password` |
| `POST staff/update` | owner | `{ id, name, role, active }`. Deactivating ends their sessions at once; re-activating answers a temporary password once |
| `GET event?slug=` | owner, staff | One event, drafts and past ones included: `{ today, event, totals, registrations, email: { configured }, paypal: { configured, env } }`, every sign-up with its people, `pass_email` (how its latest pass email went) and `paypal` (null, or `{ paid_online, payments, flags }`). From step 8 `event` holds every field, `updated_at` and `can_delete`, and the answer a short `results` summary |
| `POST event/create` | owner | `{ slug, name, event_date, ... }`: any of the event's fields. Always a draft. Answers `{ event }`. 409 `slug_taken` |
| `POST event/update` | owner | `{ slug, updated_at, ...changed }`: only the fields that changed, with the `updated_at` it loaded. Answers `{ event, warnings }`, or 409 `changed_elsewhere` with `event` as it is now and nothing saved |
| `POST event/delete` | owner | `{ slug }`. Only a draft with no sign-ups, messages, emails or results (409 `in_use`) |
| `GET results?event=` | owner, staff | The Results screen: the event's challenges in its order, each with its results best first (place, points, the shown value, who entered or changed it and when), its record and the record offer; open claims; the four records; and name suggestions (checked-in entrants as first name and last initial, and names on the event's other challenges, never a full name) |
| `POST results/save` | owner, staff | `{ event, challenge, id, name, value, request_id }`. No `id` adds (idempotent on `request_id`); an `id` changes that result. From the event's date on (409 `not_yet`) |
| `POST results/remove` | owner, staff | `{ id }`. Its open claims are closed; a record made from it stays |
| `POST results/publish` | owner, staff | `{ event, published }`. Publishing: anyone on the team. Taking down (`published: false`): owners only (403) |
| `POST record/set` | owner, staff | `{ result_id }`: make a result the record (anyone on the team). `{ challenge, name, value, date }`: by hand (owners only, 403) |
| `POST claims/assign` | owner, staff | `{ id }` of a claim: names the result, marks the claim done and every other open claim on that result done |
| `POST claims/dismiss` | owner, staff | `{ id }`: marks the claim done and changes nothing else |
| `POST checkin` | owner, staff | `{ registration_id, entrant_ids, checked_in }`. Leave `entrant_ids` out for everyone on the sign-up. `checked_in: false` undoes |
| `POST payment` | owner, staff | `{ registration_id, status, method, note }`. `comp` and `refunded`, and any change to a comp or refunded sign-up, are owner only, and so is any change to a sign-up PayPal marked paid (403 `payment_online`) |
| `POST payments/resolve` | owner | `{ id }` of a flagged PayPal payment: it has been dealt with in PayPal. Answers `{ changed, payment_flags }` |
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

Roles: `staff` do the day-of work and see everything: they check people in, mark sign-ups paid or unpaid, enter,
change, remove and publish results, make a result the record and deal with claims. Team changes, adding, editing and
deleting events, corrections, removals, comp and refunded, exports, emailing entrants, the waiting passes, the email
history, taking results down and setting a record by hand are for `owner` only; anyone on the team may email one
sign-up its pass again. An owner cannot demote,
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
- From step 7 a sign-up can also be paid online, and PayPal marks it: `paid`, method `paypal`, `paid_at` the capture
  time, `paid_by` null, the capture id in `payment_ref`. Only an owner can change such a sign-up's payment (403
  `payment_online` for staff), after the screen warns that the money stays in PayPal. Marking `paypal` by hand, for a
  payment taken outside the site, stays open to staff. See "Paying online".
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
  people, pass code and what is owed or paid, and, when paying online is on and `SITE_URL` is set, "Pay now online:
  <link>" under each unpaid sign-up (its own link only). Every email ends "You are getting this because you signed up for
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
  counted apart, and so (from step 7) are passes Resend refused for good (an HTTP 422, or not an address), shown as
  "N could not be delivered": sending those again cannot work, so they are neither counted as waiting nor taken. The
  script stays as it is. The pass, from here and from "pass again", carries the pay link as at sign-up.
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

### Events, results, records and claims (step 8)

The event screen has three parts, each with its own address: `#event/<slug>` (Sign-ups), `#event/<slug>/results` and
`#event/<slug>/details`. A new event is `#new-event` (owners). Details is editable by owners and read-only for staff.

**Events** (`lib/admin/events.js`, `admin_event_*` in 0008):

- Fields: `slug` (set at creation, never changed, `^[a-z0-9][a-z0-9-]{1,31}$`, unique: 409 `slug_taken`; the screen
  suggests one from the date, `jan16`), `name` (1 to 60, one line), `event_date`, `checkin_time`, `start_time`,
  `sunset_time` (optional, `HH:MM`), `venue`, `address`, `city` (optional, at most 80), `kind` (free, paid or hosted, by
  the `lib/fees.js` rules: paid needs a fee above 0, free and hosted keep both guest fees at 0, the host fields are for
  hosted only), `fee_adult_cents`, `fee_youth_cents` (dollars in the form, cents over the wire, at most $1,000),
  `capacity` (optional, 1 to 2000), `host_fee_cents`, `host_up_to`, `status`, `challenges` (1 to 4 of run, pushups,
  squats and plank, each once, in the order they are run: the board's tab order; a new event gets all four) and
  `schedule` (0 to 20 lines `{ time, title, note }`, title 1 to 40, note at most 80, kept in time order).
- A new event is always a draft. `open` only if its date is today or later (409 `date_passed`); `past` only if it is
  today or earlier (409 `date_ahead`). These two are checked only when the status or the date changes. Back to draft,
  or a new `kind`, while it has sign-ups: 409 `has_signups`. Taking off a challenge that has results: 409
  `has_results`. Delete: only a draft with no sign-ups, messages, emails or results (409 `in_use`).
- Allowed with a warning, before saving and in the answer's `warnings`: capacity below the people going
  (`capacity_below_going`), a new date on an event with sign-ups (`date_moved`, with "Email entrants"), new fees on an
  event with sign-ups (`fees_new_signups_only`: they apply to new sign-ups only).
- **Two phones.** An update carries the `updated_at` it loaded. If the row has changed since, nothing is saved: 409
  `changed_elsewhere` with the event as it is now, which the screen shows. `events.updated_at` is moved by a trigger on
  every change to the event's details, from anywhere (the portal, a script, the SQL editor), but not by publishing.
- The overview's card shows the results state (none yet, "N results, not published", "Results live"), claims to
  check, and for an open or closed event after its date "Date passed: mark it past" with a button (owners).

**Results** (`lib/challenges.js`, `lib/results.js`):

- One row per result: event, challenge, athlete name, value, and who entered and last changed it and when. Values are
  whole numbers: a time (run, plank) is 1 to 3599 seconds, typed and shown as `m:ss` (`1:18`, `118` and `78` are all
  78); reps (pushups, squats) 1 to 999. The four challenges, their unit and which way is best are constants in
  `lib/challenges.js`, `public/data.js` and `public/rules.js`, and a test keeps them equal.
- Names are 1 to 40 characters on one line, shown as typed. Empty is unclaimed: shown as "Unknown Athlete" with an
  Unclaimed tag. One result per name per challenge per event, compared without regard to case (409 `name_taken`);
  unclaimed results are exempt.
- Ranking: best first. Equal values share a place and the same points, and the next place skips (1, 1, 3). Points are
  the sample rule: 10 for first, one fewer for each place after, never below 1. The overall standings add each
  athlete's points across the challenges (names compared without regard to case; each unclaimed result is its own
  row).
- Entering, changing and removing results: owners and staff, from the event's date on (409 `not_yet`). Adding is
  idempotent on `request_id`.
- Publishing: results show on the public site only once published (`results_published_at`). Owners and staff publish
  (not a draft, not before the date, not with no results); only owners take results down. After publishing, every
  saved change shows at the next load.

**Records:** one per challenge (`records`): name, value, date, and the event and result it came from while they
exist. A saved, named result on a published event that strictly beats its record gets "Make it the record" (owners and
staff). Owners can also set one by hand (a date from 2000 to today). A record never changes by itself: not when its
result is changed or removed, and not when a better result is entered.

**Claims:** `POST /api/message` with `{ request_id, kind: 'claim', name, details: { result_id }, website }`. The name
follows the results' rules; no email or phone. The rate limit (6 per 10 minutes) and the honeypot apply.
`submit_message` checks the result exists, is on a published event and is unclaimed (409 `claimed`, 404
`result_not_found`), and that the name has no result in that challenge (409 `name_taken`). The team inbox gets a notice
with the event, challenge, value and claimed name. In the portal, Messages shows "Result claim" with a link to the
event's Results, where open claims sit at the top. **Assign** names the result, marks the claim done and every other
open claim on that result done; **Dismiss** marks it done and changes nothing else. Owners and staff do both. Removing
a result closes its claims.

**The public board** (`GET /api/results`, `public_results()`): `{ events: [{ slug, name, date, challenges: [{
challenge, results: [{ id, name, value, shown }] }] }], records: [{ challenge, name, value, shown, date }] }`, events
newest first, results best first, an unclaimed result's name `null`. Only non-draft events with published results.
Never anything unpublished, a claim, an entered-by, or anything from sign-ups.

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
  saved, batch sent, stopped or retried, test, batch of waiting passes and pass sent again, with who did it and counts,
  and every flagged PayPal payment an owner marks as dealt with. From step 8 also every event created, changed or
  deleted (with the field names), result saved or removed, publish and take-down, record set and claim assigned or
  dismissed, with ids, counts, challenges and field names. Never an address, a subject or a body, and never an
  athlete's or entrant's name.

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

Seed the events and the past results from `public/data.js`. Both add only what is missing (an event, an empty running
order, an event's results, a record), so a second run changes nothing. `--dry-run` says what would change; `--sql`
prints the same change as one transaction to paste into the Supabase SQL editor, and needs no variables:

```bash
node scripts/seed-events.mjs --dry-run
node scripts/seed-events.mjs
node scripts/seed-results.mjs --dry-run
node scripts/seed-results.mjs
node scripts/seed-results.mjs --sql > seed-results.sql
```

`node scripts/seed-events.mjs --overwrite` writes the existing events' `data.js` columns again, as the script did up to
step 7, but never their status or running order.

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
  exists and adds a new one as `draft` (or `past` if its date has gone). From step 8 owners open events in the portal
  (Details, Status); by hand it is `update public.events set status = 'open' where slug = 'dec19';`.
- From step 8 an event dated before today in New York is not listed, whatever its status: `list_public_events()`
  leaves it out, `register_signup` refuses it (`event_not_open`, DETAIL `past`, "This event has already taken
  place.") and `submit_message` refuses a volunteer offer for it. Migration 0002 sets dec17 to draft and tampa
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
- From step 8 `events` also holds `challenges` (`text[]`, 1 to 4, in running order, default all four), `schedule`
  (`jsonb`, checked by `event_schedule_ok`), `updated_at` (moved by the `events_touch_updated_at` trigger on every
  change but publishing), `results_published_at` and `results_published_by`. `results` holds one row per result
  (`name` null for unclaimed, `value` an integer checked per challenge, `request_id` unique, `entered_by`/`entered_at`,
  `changed_by`/`changed_at`), with a unique index on `(event_id, challenge, lower(name))` where the name is set.
  `records` holds one row per challenge (unique), with its own copies of name, value and date, and `event_id` and
  `result_id` set null if those go. `messages.kind` also allows `claim` (`from_name` and `details { result_id,
  challenge, value }`, no contact details). The 0008 functions lock the event, then the result, then the record, then
  the message, and write their `audit_log` row in the same transaction.
- From step 7 `registrations` also holds `pay_token` (64 hex characters, unique, made by the column's default, so
  `register_signup` is unchanged), and `payment_ref` holds the PayPal capture id while a sign-up is paid by it. The
  `payments` table has one row per PayPal order: the sign-up (set null if it is removed), copies of its pass code and
  event, the environment, the order and capture ids, status, amounts, currency, fee, refunded total, times and a flag.
  `paypal_webhook_events` has one row per verified webhook event, by PayPal's event id. Nothing about a payer is stored
  anywhere. The `pay_*` functions lock the sign-up's row, then the payment's, and write their `audit_log` row with
  no staff member in the same transaction.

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
