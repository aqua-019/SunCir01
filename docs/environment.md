The environment variables, what each turns on, and how to turn email on.

# Environment

Variables live in the Vercel project. Pull them into `.env.local` (git-ignored) and never print or commit a value.

| Variable | Used by |
|---|---|
| `SUPABASE_URL` | `lib/db.js`: the Supabase project URL |
| `SUPABASE_SECRET_KEY` | `lib/db.js`: the secret key. Server only; it bypasses RLS. `lib/ratelimit.js` also derives its hashing key from it |
| `RESEND_API_KEY` | `lib/email.js`: the Resend API key. Server only. Email is off without it |
| `EMAIL_FROM` | `lib/email.js`: the sender, such as `Sunset Circuit <passes@sunset-circuit.com>`, on a domain verified in Resend. Email is off without it |
| `EMAIL_REPLY_TO` | Optional. Where replies to the pass email go. Unset: no reply-to, and the email does not invite replies |
| `EMAIL_DAILY_LIMIT` | Optional. How many emails a day the Resend plan sends, for the composer's warning that a message will not all go today. Unset: 100 (the Free plan). `0`: no daily limit. It never stops a send; Resend's own quota answer does |
| `TEAM_INBOX` | Optional. One or more addresses, comma-separated, that get a notice for every saved message. Unset or empty: notices are recorded as skipped, `no_team_inbox` |
| `SUPABASE_PUBLISHABLE_KEY` | `lib/admin/auth.js`: the key for signing in, refreshing and checking a person's token. `SUPABASE_ANON_KEY` works in its place. Without either, the portal answers 503 `not_configured` and names the variable |
| `PAYPAL_CLIENT_ID` | `lib/paypal.js`: the PayPal REST app's client id. Server only. Paying online is off without it. The four are waited for, and Payments says which are missing and whether PayPal takes them (step 50, never a value): [paypal-turn-on.md](paypal-turn-on.md) |
| `PAYPAL_CLIENT_SECRET` | `lib/paypal.js`: the app's secret. Server only. Paying online is off without it |
| `PAYPAL_ENV` | `sandbox` or `live`, matching the app the two values above come from. Anything else, or unset, is off. **`sandbox` in Preview, `live` in Production**: the other way round, "Is PayPal ready?" says so |
| `PAYPAL_WEBHOOK_ID` | The id PayPal gives the webhook made for this site. Unset: every webhook event is refused (503) and changes nothing; paying still works through the return to the pay page. A refund PayPal does not send at once then needs "Ask PayPal again" |
| `OPENNODE_API_KEY` | `lib/bitcoin/`: the Bitcoin payment service's key (step 51). Server only. Paying in bitcoin is off without it, and no public page mentions it. A `dev` key and a `live` one are different keys. [bitcoin.md](bitcoin.md), "Turning it on" |
| `OPENNODE_ENV` | `dev` or `live`, matching the key. Anything else, or unset, is off. **`dev` in Preview, `live` in Production, never the other way round**: the other way round bitcoin is off, and "Is Bitcoin ready?" says so |
| `BITCOIN_SETTLE` | Optional. `bitcoin`: what is paid stays bitcoin, with the service. `dollars`: the service turns it into dollars, which needs a bank account set up with it. Unset: `bitcoin`. The choice is Sasha's |
| `BLOB_READ_WRITE_TOKEN` | `lib/blob.js`: the Vercel Blob store's read-write token. Server only. Uploading is off without it (or `BLOB_STORE_ID`) |
| `BLOB_STORE_ID` | Set by a store connection that uses OIDC, Vercel's default. `lib/blob.js` then uses the function's OIDC token instead of a static one. With both set, the token is used |
| `MEDIA_STORAGE_MB` | Optional. The store's size in MB, for the meter and the 95% stop. Unset or not a whole number: 1000. `0`: no limit |
| `MEDIA_VIDEO_MAX_MB` | Optional. The largest video, in MB. Unset (or `0`): 100 |
| `VERCEL_ENV` | Set by Vercel (`production`, `preview` or `development`). On `preview`, publishing the site document is refused (409 `publish_on_live_site`). Never set it by hand |
| `SPEED_INSIGHTS_SRC` | Optional, Production only (step 17). The path on this site of Vercel's Speed Insights script; the three public pages add `<script defer src>` before `</body>` (`docs/monitoring.md`). Unset or not a plain path: nothing is added |
| `VERCEL_SKEW_PROTECTION_ENABLED`, `VERCEL_DEPLOYMENT_ID` | Set by Vercel while Skew Protection is on (it is, for this project). With both, the three pages add `?dpl=<id>&sc-dpl=<id>` to their own scripts and stylesheets (`docs/caching.md`). Never set them by hand |
| `SITE_URL` | Optional. The site's own address, such as `https://sunset-circuit.com`, for the "Pay now online" link in emails. Unset (or not `https`): emails carry no pay link. The pay page itself never needs it |

The two Supabase variables are set for Production and Preview by the Supabase integration, which also adds other
variables (`POSTGRES_*`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_*`
and more). The code uses only the variables above (and `SUPABASE_ANON_KEY` when the publishable key is missing). The Supabase ones are not set for Development, so `vercel env pull`
brings down neither: check database work on a preview deployment, or pull the preview values with
`vercel env pull .env.local --environment=preview`.

## Turn email on

Everything works with no email settings: sign-ups and messages are saved, and each email is recorded in
`email_log` as `skipped`: a pass email with the reason `not_configured`, a team notice with `no_team_inbox` while
`TEAM_INBOX` is unset (with `TEAM_INBOX` set and email off, `not_configured`). In the portal the composer still previews, but sending, the
test, the waiting passes and "Email the pass again" answer 409 `email_off`, say so in plain words, and save nothing.
To turn email on, with no code change:

1. In Resend, verify the sending domain and create an API key that can send.
2. In the Vercel project, add `RESEND_API_KEY` and `EMAIL_FROM` (and `EMAIL_REPLY_TO`, `TEAM_INBOX` if wanted) for
   **Production only**. Previews share the live database, so a preview with email on would email real entrants
   from a branch nobody has approved. Previews stay at `email.configured: false`, and record every email as
   skipped.
3. Redeploy. `GET /api/health` then shows `email.configured: true` and how many team addresses there are.
4. To email the passes of sign-ups made while email was off, press "Send the waiting pass emails" on the portal's
   overview, or run the script in [running.md](running.md) once.

Every email has an idempotency key (`pass/<registration id>`, `msg/<message id>/<address>`, and from the portal
`entrants/<email id>/<recipient id>`, `pass/<registration id>/<request id>`, `test/<email id>`, and from step 26 a
reply's `reply/<message id>/<request id>`), kept by Resend for
24 hours, so a retry or a replayed request is never delivered twice. Reserved test addresses (`example.com`,
`example.org`, `example.net`, `localhost`, `*.test`, `*.example`, `*.invalid`) are never emailed. The Free plan
stops at 100 emails a day: a sign-up still succeeds, and its email is recorded as `failed` with
`daily_quota_exceeded`.

Logs carry codes and counts only. Never log a key, an email address, a name or a message body, a password, a
temporary password, a token or a cookie value.
