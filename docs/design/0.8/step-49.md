# Step 49: the payments record

What the step decided and why. The record, its screen and its routes are in [../../payments.md](../../payments.md), the migration in
[../../database.md](../../database.md) (0020), the weights in [../../perf.md](../../perf.md) ("Step 49"). The board is "The team
portal" in [boards.html](boards.html), its Payments tab.

## The record

| Question | Answer | Why |
|---|---|---|
| What a sum is | Payments, less refunds, less corrections | One rule for the record, the receipt, Numbers and the file |
| A refund names its payment too | `corrects` is set on a refund as it is on a correction | The list marks a payment "Refunded" or "$40.00 refunded", so a refund has to say which one it is of |
| Paid another way | A correction of the first payment and a new one, both now | The first was never true. Changing what it says is what the record is there to stop |
| Paid, then comp | A correction of what is left of it | The money was not theirs to owe; comp itself writes nothing, as asked |
| Refunded, then unpaid or comp | Nothing | The money went back already |
| Refunded, then paid | A new payment | They paid again |
| PayPal money nobody owed | Outside the record until an owner deals with it | It is in no sign-up's status, so a total holding it would agree with nothing else. The flag says "It is not in the total below." |
| A part refunded in PayPal, then more by hand | Only what is left goes back | An entry never takes back more than its payment |
| A sign-up already refunded when 0020 ran | A payment and its refund, two `start` rows and not one | One row would say money came in and never left, or the reverse |
| A sign-up removed | Its entries stay, with its pass code | The money was taken. A refund by hand after that has no sign-up to be on: refund first, then remove |

## The screen

- **The board's tab** has a total, a bar, a list and two buttons. The filters are beside the list from 1,100 px and above it below that.
- **"This event"** is the event today, or the next one, and is the same as choosing it in Event. So it is one address, not two.
- **The parts stay whole when one is chosen.** The bar and the other ways' amounts do not change, so choosing one never hides what the
  rest came to. The total is of what is chosen.
- **Words**: "Taken at the door by Dana, 3:38 PM" when somebody on the team recorded it on the event's own day; otherwise "Recorded by
  Dana, Dec 3, 3:38 PM". The portal writes its times in capitals everywhere, so this does too.
- **Undoing, or another way of paying, stays on the sign-up.** The receipt links to it and offers what is about money: the refund, and
  taking a payment that is owed.
- **A sign-up paid on another phone meanwhile** is asked about again just before a payment is recorded: `POST payment` on one that is
  already paid would change how it was paid, and nobody meant that.
- **The file** has In and Out as columns of their own. One column with a minus in it would lose the sum: a cell that starts with `-` gets
  an apostrophe, so that no spreadsheet runs it, and is words from then on.
- **Colours**: each way of paying has one, from the set's own tokens, and the bar's order keeps apart the ones a colour-blind eye mixes
  up. Nothing depends on them: every part is also a button with its name and amount.

## What it left out

- **Part payments**: a payment is always the sign-up's whole amount, as the prompt says.
- **Refunding in PayPal from here**: step 50. Until then the receipt says to do it in PayPal, and its refund arrives by itself.
- **A search by name in the list.** The portal's own search finds a person and opens their sign-up, where "How this was paid" is.

## The checks

- **The numbers agree**: `test/db/payments-agree.test.js` keeps its own sum beside the database's and draws another thousand changes on
  every run. A failure prints its number, and `SC_AGREE_SEED=<number>` draws it again.
- **CI**: the database tests are a job of their own and the journeys two ([../../testing.md](../../testing.md), "CI").
- **Views**: Payments with a list, with one way of paying, with a receipt open, empty and not ready, and a sign-up's "How this was paid",
  each at 390 and 1440 in the four sets; the window that records a payment at 390.
