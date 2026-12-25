Paying online with PayPal (steps 7 and 50): turning it on, how a payment goes, refunds, the routes, the rules, the webhook, "Is PayPal ready?" and the portal.

# Paying online

Paying at check-in is unchanged and stays the default. Paying online is an extra: a "Pay now online" link that leads
to PayPal's own checkout. The browser never runs PayPal code: the server makes the order, the browser goes to PayPal's
page to approve it, PayPal sends the person back to `/pay`, and the server captures. There is no PayPal JavaScript SDK
on any page and no PayPal key in `public/`.

## Turn paying online on

On the call with Sasha, follow [paypal-turn-on.md](paypal-turn-on.md): one page, live keys only. The portal shows the same page (step 52): Payments, "Is PayPal ready?",
**The guide**. This section has the sandbox too.

Everything works with no PayPal settings, as it did before step 7: no pay link shows anywhere (the sign-up
confirmation, the pass email, a message with the pass), `POST /api/register` answers no `pay_token`, `start` and
`capture` answer 503 `paypal_off`, `/pay` says "Online payment is not available. Pay at check-in.", and the portal's
card on Payments says "PayPal is built. It waits for keys." `GET /api/health` shows `paypal: { configured: false, env: null }`.

**Sandbox in Preview, live in Production, never the other way round.** Previews share the live database. With
sandbox settings a preview can only ever mark a test sign-up paid (the sandbox rule below); live settings on a preview
would take real money from a branch nobody has approved. With no code change:

1. **Sandbox app.** At developer.paypal.com, signed in as the business account, open Apps & Credentials, switch to
   Sandbox and create an app (type Merchant). Copy its client id and secret.
2. **Sandbox webhook.** In that app, add a webhook with the URL `https://<preview address>/api/pay/webhook` (a
   branch's own address, such as `suncirc-git-<branch>-<team>.vercel.app`, stays the same across its pushes, and the
   card on Payments shows it) and the events listed under "Webhook events" below. Copy the webhook id PayPal shows.
3. **Preview settings.** In the Vercel project, for **Preview only**: `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`
   (the sandbox ones), `PAYPAL_ENV=sandbox` and `PAYPAL_WEBHOOK_ID`. Leave `SITE_URL` out of Preview: email is off
   there anyway. Redeploy the preview; `GET /api/health` shows `paypal: { configured: true, env: "sandbox" }`.
4. **Try it.** Sign up on the preview with a test address (`@example.com`), press "Pay now online", and pay with a
   sandbox personal account (Sandbox accounts in the developer dashboard has one, with its password). The sign-up
   shows "Paid online with PayPal" in the portal, with "Refund $30 through PayPal" for an owner. A sandbox payment on a sign-up with a real address is recorded as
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
   PayPal is asked to open on paying by card (`landing_page: GUEST_CHECKOUT`, step 50), for people without a PayPal
   account. Whether it lets them pay without one is the account's own setting ("PayPal account optional",
   [paypal-turn-on.md](paypal-turn-on.md)), and PayPal can still ask somebody to sign in, so the page promises no cards.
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

From step 50 every state has its name on its chip, and its line under it (`view()` in `pay.js`; the words are `pay.*` in the
site document):

| State | Chip | Button |
|---|---|---|
| To pay | none: the button says it | Pay $30 with PayPal |
| Back from PayPal, being confirmed | One moment | |
| Paid | You're paid. | |
| Declined | Declined | Try again |
| Cancelled at PayPal | Not paid yet | Try again |
| Expired, or not finished there | Not finished | Try again |
| PayPal still clearing it | Clearing | |
| Refunded | Refunded | |
| The event is over | It has taken place | |
| Paying online off | Pay at check-in | |
| No such link, or no such sign-up | Not found | |
| Taken, and not matching the sign-up | Being checked | |
| Sandbox, on a real sign-up | A test payment | |
| Nothing owed (comp, free) | Nothing to pay | |
| No answer | That did not work | Try again |

**Once it is paid the box is its receipt**, however it was paid: "Your receipt", the amount as "Paid with PayPal" or "Paid",
and over them the event's own sunset, the one its card has on the home page (`public/shared/sunset.js`, from the event's
address, its date and its sunset time). `info` and `capture` send the address and the time once the sign-up is paid, and
the receipt is drawn without them if they cannot be read.

From step 31 the page is the 0.6 look (`site/templates/pay.html`, `public/pay/pay.css`): one raised card with the total
in a well, the PayPal button a 48 px Sun, and each state's message with a status chip (✓ paid, ! declined or not found,
a clock while PayPal clears, i for the rest); in sandbox mode the test line is an outline tag. What it says is unchanged.

## Refunds

An owner sends money back from the portal (step 50): "Refund $40 through PayPal" on the sign-up, on its receipt in the
payments record, and on a payment to check. An alert says how much, who it goes back to and that it cannot be undone, with
all of it or a part to choose; then a hold sends it. `lib/admin/handlers/paypal.js` is the path, `lib/pay/refunds.js` its rules.

1. The browser posts the payment's id, how much had gone back when the owner looked, and the amount **only for a part**
   (`POST payments/refund`). If more has gone back since, nothing is sent (409 `refund_changed`).
2. The server reads the payment. It must be a completed one, in USD, of the environment the site is set up for, with
   something left. A part can be no more than what is left. A payment to check (paid twice, a dispute) goes back whole or
   not at all until it is marked as dealt with, for a part would put its own flag over that one.
3. An audit row, `payment_refund_asked`, is written first. If it cannot be, nothing is sent.
4. `POST /v2/payments/captures/{capture_id}/refund`. The `PayPal-Request-Id` is made from the environment, the capture and
   **how much has been refunded before**, so a second press, two phones and a try after no answer are all the same refund.
   After PayPal has said no it counts one more, or PayPal would answer the same no for ever. The body has the amount only
   for a part: no note to the payer, nothing about the person.
5. PayPal's answer:

| It says | What happens |
|---|---|
| `COMPLETED` | Recorded at once by `pay_refund_record`: all of it makes the sign-up `refunded`; a part does not, and shows "$10 of $40 sent back" |
| `PENDING` | "On its way: $10", with "Ask PayPal again", which sends nothing. The webhook finishes it |
| `FAILED`, `CANCELLED` | Nothing changes, and the alert says why. It can be tried again |
| An error | Its reason in plain words (`REFUND_NO` in `lib/pay/refunds.js`), or, when it is not known whether it went, that holding again never sends it twice |

The webhook for the same refund may come first, second or twice: `pay_refund_record` writes what is not written yet, so
there is one entry in the record. A part an owner asked for here is dealt with, whichever of the two finishes it; one made in
PayPal's own screens is flagged, as before. **A sandbox refund never touches the record.** A refund made in PayPal itself still arrives by its webhook.

What is on its way, failed or arrived is in the audit log (`payment_refund_pending`, `payment_refund_failed`,
`payment_refund_arrived`), for `payments` has no column for it: ids, cents and PayPal's code, never who was paid. A refund is
on its way until its own failed or arrived row is there, whatever else has gone back meanwhile, and nothing more can be sent until then.

## Is PayPal ready?

A card on Payments, for owners (step 50), with one line for each part, each with a mark in words: Ready, Not yet, or Not
known. `lib/pay/ready.js` answers codes and the names of what is missing; `public/admin/paypal.js` has the words.

| Line | Ready when |
|---|---|
| Checkout, receipts and refunds | always: they are built |
| Client ID and secret | both are set, and PayPal gives a token for them |
| Sandbox or live | `live` on the live site, `sandbox` anywhere else |
| Notifications from PayPal | `GET /v1/notifications/webhooks/{id}` answers this site's address, with every event of "Webhook events" below. On the live site that is `SITE_URL` or the project's production address, never one deployment's own. On a preview it is Ready with a word about Vercel's sign-in when the address does not carry the way past it |
| Links in emails | `SITE_URL` is set and email is on. The card can be Ready without it: people pay from the page they sign up on |

- **Check now** asks PayPal (`POST payments/check`), at most 6 times an hour for the team. Before that the two lines only
  PayPal can answer are "Not known". The answer is yes, no or a code: never a key, a part of one, or PayPal's own words.
- With nothing set it says "PayPal is built. It waits for keys." and lists the values in the order they are found, where
  each comes from in PayPal and where it goes in Vercel, with the address for the webhook. **No field anywhere takes a key.**
- It is open while something is missing, until it is closed on that device.
- How the site is set up says the same in one line, for staff too, without the parts.

## Routes

All under `/api/pay/`, JSON, errors in the public shape `{ error: { code, message, field } }`, `Cache-Control:
no-store`. `info`, `start` and `capture` pass the portal's same-origin and JSON checks (403 `cross_origin`, 415
`not_json`), a 10 KB body, and the rate limiter per connection: `info` 60, `start` 20 and `capture` 30 per 10 minutes.
The webhook takes neither: PayPal calls it, and it is verified with PayPal instead.

| Route | What |
|---|---|
| `POST info` | `{ token }`. `{ online, sandbox, signup }`, where `signup` is the event's name, date, check-in and start times, `adults`, `youth`, `total_cents`, `status`, `paid_online`, `pending` and `event_over`; once it is paid the event has its `slug` and `sunset_time` too, for the receipt (step 50). Answers with PayPal off too (`online: false`). 400 `invalid_token`, 404 `not_found` |
| `POST start` | `{ token }`. Unpaid sign-ups on an event still to come only (409 `not_payable` with `reason` and `signup` otherwise). `{ approve_url }`, always an `https` address on `paypal.com`; or, if the open order was already approved, the capture's answer |
| `POST capture` | `{ order_id }`. `{ outcome, flag, signup }`: `paid`, `pending`, `declined`, `test`, `flagged`, `already`, `not_needed`, `expired` or `not_approved`. 404 `not_found` for an order this site did not make, 409 `signup_removed` |
| `POST webhook` | PayPal's events, verified first (see below) |

The portal's two, `POST payments/refund` and `POST payments/check`, are under `/api/admin`, owners only: [portal.md](portal.md).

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
  owner to refund); or it is a sandbox payment on a real sign-up (`sandbox_real_signup`). A sign-up that is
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
  `payment_refunded`, `payment_reversed`, `payment_flagged`, an owner's `payment_flag_resolved`, and from step 50 an
  owner's `payment_refund_asked`, and `payment_refund_pending`, `payment_refund_failed` and `payment_refund_arrived`. Rows PayPal causes have no staff
  member.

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

Any other event (`CUSTOMER.DISPUTE.RESOLVED` included) is verified, recorded and otherwise ignored. The list is
`WEBHOOK_EVENTS` in `lib/pay/ready.js`, which "Is PayPal ready?" compares with PayPal's.

## In the portal

- Payments and How the site is set up say whether PayPal is ready ("Is PayPal ready?", above). Owners also see "Payments to check": every flagged payment nobody has dealt with, in plain words,
  with "Refund $30 through PayPal" (step 50) and "Mark as dealt with" (on Payments, from step 23) once it has been checked (`POST payments/resolve`). A full refund
  clears a flag that asked for one by itself; a reversal or a dispute stays until an owner marks it.
- From step 49 every live payment through PayPal, and every refund of one, a part of it too, is also an entry in the
  payments record, written in the same transaction, at PayPal's own time: [payments.md](payments.md). Money a sign-up did
  not owe waits outside the record until it is refunded; sandbox payments are never in it.
- On the event screen a sign-up paid online shows "Paid online with PayPal", the amount, the time and the capture id
  (and "sandbox" for a test). A flag shows on its sign-up in plain words.
- Staff cannot change the payment of a sign-up PayPal marked paid (403 `payment_online`). An owner can, after a warning
  that changing it here moves no money: to send it back, there is the refund.
- Removing a sign-up paid online first says to refund it. A capture that arrives for a removed sign-up is
  recorded and flagged `signup_removed`.
