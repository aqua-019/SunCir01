# Paying in bitcoin

What step 51 built: an invoice to pay on the pay page, a code to show at the door, a receipt, and its place in the payments
record. What it decided and why is in [design/0.8/step-51.md](design/0.8/step-51.md), the record itself in
[payments.md](payments.md), PayPal in [paypal.md](paypal.md).

**It is off.** It stays off until a payment service's key is set (["Turning it on"](#turning-it-on)), and while it is off no page
mentions it but the sample, which is for the team.

## How it works

The site never holds a wallet, a private key or anyone's bitcoin. A payment service, OpenNode, makes each invoice, takes the
payment and says how it stands. The site keeps the ids, the amounts and the times.

1. Somebody opens their pay link and presses **Pay with Bitcoin**, or the team presses **Bitcoin**, **Show a code** at the door.
2. The server asks the service for an invoice of the sign-up's own total, its price held for **15 minutes**. The service gets the
   amount, our invoice's id, how long, and where to send its notifications. Never a name, an email address or a pass code.
3. The page shows a code for **Lightning** and one for **On-chain**. Both pay the same invoice.
4. The person's wallet pays. The service notifies `/api/pay/bitcoin/webhook`, and the page asks by itself, every 3 seconds and every
   10 after two minutes, not at all while it is hidden. Whichever comes first, the server **reads the invoice from the service** and
   believes only that.
5. The sign-up is marked paid, with its entry in the payments record, in one transaction.

| What the service says | What the page shows | What happens to the sign-up |
|---|---|---|
| `unpaid` | Waiting, the code and the time left | Nothing |
| `processing` | Seen: it is final after one confirmation, about 10 minutes. The page can be closed | Nothing yet. PayPal cannot be started beside it |
| `paid` | The receipt | Paid, by Bitcoin |
| `underpaid` | What came, what is missing, and the code for the rest; or "Show this to the team at check-in" | Nothing. An owner sees it under Payments to check, until the rest comes |
| `expired` | The code blurs. "The price ran out. Nothing was taken." One press gets a new one | Nothing |
| `failed` | "The payment did not go through. Nothing was taken." | Nothing |
| `refunded` | The pay page as the sign-up is | Refunded, with its entry in the record, when this invoice is what paid it |

**A notification is a nudge.** Its `hashed_order` proves the charge's id and nothing else, not the status. It is compared in
constant time, and then the charge is read.

## The rules

They are 0021's ([database.md](database.md)), under the same locks as PayPal's:

- **The amount is the sign-up's own.** Nothing the browser sends sets it.
- **One open invoice at a time** for a sign-up. Opening the link again, or the code at the door, shows the same one.
- **PayPal and Bitcoin cannot both be open.** Starting one closes the other's open order.
- **Paid only from `unpaid`.** What does not fit is recorded and flagged for an owner: paid twice, another amount, the sign-up gone,
  a test payment for a real sign-up.
- **Late money still counts.** An invoice that ran out and is paid after all pays the sign-up, if it still owes.
- **`dev` in Preview, `live` in Production, never the other way round.** The other way round, bitcoin is off. A `dev` payment marks only
  a test sign-up paid (an address no email can reach, such as `@example.com`).

## At the door

With bitcoin on, **Bitcoin** on a sign-up that owes, at the door and in Sign-ups, asks which of two ways:

- **Show a code**: the invoice on the whole screen, for the person to scan. It marks them paid by itself, and then offers Check in.
- **Already paid me**: press and hold, as every payment by hand. Nothing is asked of the service.

A walk-up is added with Pays later first, and then shows here like anybody else.

## On Payments

- **Is Bitcoin ready?** The key, the mode, whether the bitcoin is kept or turned into dollars, and whether the service answers. Check
  now asks it (six times an hour for the team), and reads every open invoice again: a payment whose notification was lost is
  caught up there.
- **See a sample invoice** opens `/pay?sample=bitcoin`: made-up numbers, marked Sample, with each outcome to press. It makes no record
  and calls no service. Its code holds "SAMPLE ONLY. NOT A PAYMENT ADDRESS" and nothing else.
- **A receipt** of a bitcoin payment says the satoshis, the rate, the network and the invoice's number.
- **A refund is recorded, not sent.** Send it from the wallet first, then hold to write it down.
- **Payments to check** has the bitcoin payments that did not fit, beside PayPal's.

## What is kept

`bitcoin_invoices` and `bitcoin_events`: the sign-up and event, a copy of the pass code, the mode, the attempt, the service's id, the
cents and the satoshis, what is missing, the network, the status, the times, and a flag with its reason.

**Not kept, and never logged**: the invoice's text, the address, and anything about who paid. The text and the address go from the
service to the page that shows them, and nowhere else.

## Turning it on

Not possible yet: see ["What is left"](#what-is-left). Once it is, an owner does this, first for Preview and then for Production:

1. Open an account with the service. Its `dev` environment is an account of its own, with keys of its own and test bitcoin.
2. Make an API key there that can create invoices and read them.
3. In the Vercel project, add `OPENNODE_API_KEY` and `OPENNODE_ENV`: the `dev` key and `dev` for **Preview only**, the live key and
   `live` for **Production only**. Leave `BITCOIN_SETTLE` out until the choice below is made.
4. Redeploy, open Payments and press **Check now** on "Is Bitcoin ready?". Every line should say Ready.
5. On a preview, sign up with an address that ends in `@example.com`, open its pay link and pay the code from a test wallet. The page
   shows it paid. On the live site, pay a small sign-up of your own, and send it back.

The service is told where to send its notifications with each invoice, so nothing is set up there by hand. A preview behind Vercel's
sign-in cannot be reached by them: the page's own questions show the payment there.

## The settings

| Variable | What it is | Without it |
|---|---|---|
| `OPENNODE_API_KEY` | The service's key. Only in Vercel, never in the code | Bitcoin is off |
| `OPENNODE_ENV` | `dev` in Preview, `live` in Production | Bitcoin is off |
| `BITCOIN_SETTLE` | `bitcoin` keeps it as bitcoin; `dollars` has the service turn it into dollars, which needs a bank account set up with it | `bitcoin` |

## The choice still open

**Whether the bitcoin is kept or turned into dollars is Sasha's**, and has not been made. Until it is, `BITCOIN_SETTLE` stays unset and
the bitcoin is kept. It can be changed at any time; it holds for the invoices made after.

## What is left

**The part that talks to OpenNode is not written** (`ADAPTER` in `lib/bitcoin/index.js`). Its documentation could not be read from where
step 51 was built, and a client for money is not written from memory. Until it is there bitcoin stays off, whatever the settings say,
and the card on Payments says so on its Service line. Everything else works against the stand-in in `scripts/fakes.mjs`, which does what
the interface asks: make an invoice, read one, check a notification, say whether it is set up.
