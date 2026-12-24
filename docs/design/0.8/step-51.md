# Step 51: Bitcoin invoices

What the step decided and why. How paying in bitcoin works, what is kept and how to turn it on is in
[../../bitcoin.md](../../bitcoin.md), the record in [../../payments.md](../../payments.md), the weights in
[../../perf.md](../../perf.md) ("Step 51"). The board is "The Bitcoin invoice" in [boards.html](boards.html). Migration 0021.

## The invoice

| Question | Answer | Why |
|---|---|---|
| Who works out the satoshis | The service, for the cents we ask. We keep both, and the rate is one over the other | The price it holds is its own. Whole numbers only: no rate is ever stored or multiplied |
| What a page is told | The state the server makes of the invoice (`stateOf`), with the seconds left | A phone whose clock is wrong still counts down right |
| The two open invoices | One: opening the link again, or the door's code, shows the one that is open | Two codes for one sign-up is how somebody pays twice |
| A price that ran out here, and the service has not said so | Run out | The page and the server count the same 15 minutes. Money that comes after still counts |
| Late money | Pays the sign-up if it still owes, and is flagged if it does not | The bitcoin came. Saying no to it would help nobody |
| The rest of a payment that was too little | To the same address, by an on-chain code for what is missing | A Lightning invoice is paid whole or not at all |
| A short payment's flag | Clears itself when the rest arrives | Nothing is left for an owner to do |
| Money for a sign-up that was removed | Recorded and flagged. "Mark as dealt with" writes its refund | There is no sign-up left to refund, and the record would count it for good |
| PayPal and bitcoin | Starting one closes the other's open order, under the sign-up's lock | A bitcoin payment on its way cannot be closed, so PayPal then waits for it |
| How long the service looks for a payment | A day, while our price is held 15 minutes | OpenNode stops looking once a charge expires, and never tells us of what comes after. Bitcoin sent at minute 16 would be gone. A day is its own default |
| A Lightning code that ends before the price | It goes, on-chain stays, and "Get a new code" makes a new invoice | OpenNode's Lightning invoices last 10 minutes, whatever the charge's time. Holding every price for 10 would be the other way: the prompt says 15 |
| What a wallet shows beside the amount | "Sunset Circuit sign-up" | Without a description OpenNode shows "N/A" |
| `refunded`, said by the service | Marks the invoice, and the sign-up if this invoice paid it | It is the one way a refund arrives without an owner |

## The page

- **The words, the files and the button are in the page only while bitcoin is on.** With no key the page is what it was, and a test
  reads it for the word.
- **The sun goes down with the price.** It stands still between answers under reduced motion, as the figures do the telling.
- **A code is a picture**, an `<img>` from a `data:` address, never markup of the page's own: the CSP allows it and nothing in it can
  run. It is dark on cream in all four sets.
- **Its text** is shown in groups of four with the first and last two groups in bold, and a Lightning invoice without its middle: the ends
  are what a person compares. Copy takes all of it.
- **A receipt's sunset is drawn from its number alone**, so it is the same whenever it is opened, and no two are alike.

## At the door

- **Two ways, not two buttons.** "Bitcoin" stays one of seven ways of paying; the question comes after it, and only while a code can be
  shown.
- **The code has the whole screen**, for the person across the table. Under it is what the team needs: how much, how long, and what has
  happened.
- **Already paid me is held**, at the door too, where every other way is one tap: a tap there is one beside "Show a code".
- **A walk-up keeps today's ways.** It has to be on the list before there is anything to pay for: Pays later, then Bitcoin.

## What differs from the prompt

- **`ttl` is a day, not 15 minutes**, and Lightning's code can end after 10: both above.
- **Reading a charge is `GET /v2/charge/{id}`**, whose amount is `price`. An id it does not know is a 400, "Invalid ID", not a 404.
- **"Seen" is the service's `processing`**, which only an on-chain payment goes through.
- **The status is asked for by `POST`**, as every pay route is: the pay token is in the body, never in an address.
- **The two ways hold for sign-ups on the list.** Adding a walk-up asks how they paid before there is a sign-up, so it has no code.

## What it left out

- **A refund sent from here.** The service has a call for it, which needs the person's address. Nothing about the payer is kept, so an owner
  sends it from the wallet and writes it down.
- **The link in an email to an invoice.** The email's link is the pay page's, which shows the invoice as it stands.
- **A part paid in bitcoin and the rest in cash.** The record has whole amounts. An owner marks the sign-up paid, and says so in the note.
- **Monero, Litecoin or a wallet of our own.**

## The checks

- **Database** (`test/db/bitcoin.test.js`): both services paid at once, the same change twice, another site's charge, `dev` on a real sign-up,
  every flag, late and short payments, and who may call what. `payments-agree.test.js` pays in bitcoin too, among its 1,000 changes.
- **Unit**: OpenNode's adapter against the answers in its documentation (`test/opennode.test.js`), the hash, every status, cents and
  satoshis in whole numbers, each code read back at 200 px, and that no key, invoice, address or id is logged.
- **Journeys**: every state on both networks, a code read from the screen with a decoder, the page closed and opened again, the sample's three
  outcomes, the door and Payments. All `@phone`.
- **Views**: ten of the pay page and four of the portal at 390 and 1440 in the four sets, whole in Dusk and the box alone in the others; in Dusk
  also the receipt for two more numbers and a test payment.
