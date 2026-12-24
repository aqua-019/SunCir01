Paying online with PayPal (step 7): turning it on, how a payment goes, the routes, the rules, the webhook and the portal.

# Paying online (step 7)

Paying at check-in is unchanged and stays the default. Paying online is an extra: a "Pay now online" link that leads
to PayPal's own checkout. The browser never runs PayPal code: the server makes the order, the browser goes to PayPal's
page to approve it, PayPal sends the person back to `/pay`, and the server captures. There is no PayPal JavaScript SDK
on any page and no PayPal key in `public/`.

## Turn paying online on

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

## How a payment goes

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

From step 31 the page is the 0.6 look (`site/templates/pay.html`, `public/pay/pay.css`): one raised card with the total
in a well, the PayPal button a 48 px Sun, and each state's message with a status chip (✓ paid, ! declined or not found,
a clock while PayPal clears, i for the rest); in sandbox mode the test line is an outline tag. What it says is unchanged.

## Routes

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

## The rules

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

## Webhook events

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
| `PAYMENT.REFUND.PENDING`, `PAYMENT.REFUND.FAILED` | A refund PayPal has taken and not sent yet, or could not send. The portal shows it as on its way, or stops showing it; nothing else changes |
| `PAYMENT.CAPTURE.REVERSED` | Flagged (`reversed`); the status stays |
| `CUSTOMER.DISPUTE.CREATED`, `CUSTOMER.DISPUTE.UPDATED` | The disputed capture is flagged (`dispute`); the status stays |
| `CHECKOUT.PAYMENT-APPROVAL.REVERSED` | The order is closed; nothing was charged |

Any other event (`CUSTOMER.DISPUTE.RESOLVED` included) is verified, recorded and otherwise ignored. Refunds are made
in PayPal only: the portal has no refund button.

## In the portal

- The overview says whether paying online is on, and sandbox or live, and notes a missing webhook or missing email
  links. Owners also see "PayPal payments to check": every flagged payment nobody has dealt with, in plain words,
  with "Mark as dealt with" (on Payments, from step 23) once it has been refunded or checked in PayPal (`POST payments/resolve`). A full refund
  clears a flag that asked for one by itself; a reversal or a dispute stays until an owner marks it.
- From step 49 every live payment through PayPal, and every refund of one, a part of it too, is also an entry in the
  payments record, written in the same transaction, at PayPal's own time: [payments.md](payments.md). Money a sign-up did
  not owe waits outside the record until it is refunded; sandbox payments are never in it.
- On the event screen a sign-up paid online shows "Paid online with PayPal", the amount, the time and the capture id
  (and "sandbox" for a test). A flag shows on its sign-up in plain words.
- Staff cannot change the payment of a sign-up PayPal marked paid (403 `payment_online`). An owner can, after a warning
  that the money stays in PayPal and any refund is made there.
- Removing a sign-up paid online first says to refund it in PayPal. A capture that arrives for a removed sign-up is
  recorded and flagged `signup_removed`.
