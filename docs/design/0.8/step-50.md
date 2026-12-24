# Step 50: PayPal, ready for its keys

What the step decided and why. How paying, refunds and the card work is in [../../paypal.md](../../paypal.md), turning it on in
[../../paypal-turn-on.md](../../paypal-turn-on.md), the weights in [../../perf.md](../../perf.md) ("Step 50"). No migration.

## Refunds

| Question | Answer | Why |
|---|---|---|
| What makes the request id | The environment, the capture, and how much had gone back before | Two presses, two phones and a try after no answer are the same refund. The next part, asked once the first has gone, is another |
| After PayPal said no | The id counts one more | PayPal answers an id it has seen with the same answer again, so what failed could never be tried again |
| After no answer | The id stays | It may have gone. Asked again, PayPal gives the first answer, and nothing is sent twice |
| What the browser sends | How much had gone back when the owner looked | If that moved on, somebody else has refunded meanwhile, and the owner should see it first |
| The whole of it | Goes without an amount | PayPal sends what it has left, even if a part went back in its own screens a moment ago |
| Where "on its way" is kept | In the audit log | `payments` has no column for it, and a step without a migration is one less thing to do before the keys |
| When it stops being on its way | Once its own row says failed or arrived, by the refund's id | Another refund, made in PayPal meanwhile, moves the total, and says nothing about this one |
| What has gone back, once a late one arrives | This refund added to what is written, unless that grew by as much meanwhile; then PayPal's total | Its specification does not say whether the total has a refund in it before it arrives. Both ways are tested |
| A part an owner asked for here | Is dealt with, also when the webhook finishes it | The flag is there to say that something happened in PayPal. This happened here |
| A part of a payment to check | Not until it is marked as dealt with. All of it can go | A payment has one flag, and a part's would take the place of "paid twice" or a dispute |
| PayPal cannot say how an earlier press's refund stands | It is still on its way | There is a refund with an id, so it was not refused. Counting that as a no would send it again |
| A code this list does not have | "Look at the payment in PayPal before you try again" | It is not known whether anything went |
| Paid online, status changed by hand to refunded | No button | The site then says that the money is back. If it is not, that has to be looked at in PayPal |

**The alert and the hold.** Everywhere else a hold has an alert only for a screen reader's click. A refund cannot be undone and
leaves the building, so it has both.

## Is PayPal ready?

- **"Links in emails" does not hold the card back.** Email is off on the live site, and people pay from the page they sign up on. The
  line says what is missing; the card can still be Ready.
- **Three marks, not two.** "Not known" is for what only PayPal can answer and has not yet: a tick there would be a guess.
- **The names of the two keys come from the server's answer.** `test/public-pay.test.js` refuses them in browser files, and that
  stays so.
- **On the live site one deployment's own address is not ours.** It would work today, and go on answering with today's code after the next
  deployment.
- **The check always asks for a new token**, so a key that has just been changed is not hidden by the one still in memory.
- **Previews' checks are counted apart from the live site's**, since they share the database.

## The pay page

- **A receipt for everyone who has paid**, by any way. Somebody who paid at check-in and opens the link sees "Paid", with the same
  sunset. The canvas is made only then, so the page has none before.
- **`landing_page: GUEST_CHECKOUT`** is the field on the order for paying by card. It asks; the account's setting and PayPal decide.
  So our page says nothing about cards, which could turn out to be untrue for somebody.
- **The names are words of the site document** (schema 13), so the team can change them.

## What could not be checked without an account

- `developer.paypal.com` and `docs.paypal.ai` cannot be reached from where this was built. The endpoints, the fields, the statuses
  and the events are from PayPal's published specification (`paypal/paypal-rest-api-specifications`).
- **Refund codes**: `INVALID_REQUEST`, `NOT_AUTHORIZED`, `RESOURCE_NOT_FOUND`, `INVALID_RESOURCE_ID`, `REFUND_AMOUNT_EXCEEDED`,
  `TRANSACTION_DISPUTED` and `PREVIOUS_REQUEST_IN_PROGRESS` are in it. `CAPTURE_FULLY_REFUNDED` is in PayPal's own samples. The others
  in `lib/pay/refunds.js` are from its error list as remembered, and are marked so there: one that is spelled differently
  is answered as an unknown code, which sends nobody the wrong way.
- Whether paying by card is offered with no account, which depends on the country, the browser and PayPal's own judgement.
- A real refund's fee, and how long one stays `PENDING`.

## What it left out

- **A refund of more than one payment at a time**, and refunds for a whole event.
- **Making the webhook from the portal.** PayPal has an endpoint for it, but the ID would then have to go from the portal to Vercel by
  hand all the same.
- **The payer's name on the receipt**: the site never keeps it.

## The checks

- **Journeys**: refunded whole, in part and then the rest, pressed twice, the webhook before the answer, on its way, failed, staff; the
  card with nothing set, half set, all set and a refused key; the receipt after paying.
- **No key in an answer or a log**: `test/paypal-ready.test.js` runs the check with made-up keys and looks for them, and for
  PayPal's own words, in both.
- **Views**: the card's four states and the refund's alert at 390 and 1440 in the four sets; every state of the pay page at both widths in
  the four sets, whole in Dusk and the box alone in the other three (`pay-payable` shows each set's ground).
