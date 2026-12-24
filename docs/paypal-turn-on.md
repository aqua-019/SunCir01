Turning PayPal on, on one page: what Sasha does in PayPal, what goes into Vercel, what to press, and a first real payment.

# Turning PayPal on

For the call with Sasha. About half an hour, with two people: Sasha signed in to PayPal, and somebody signed in to
Vercel (the project **suncirc**) and to the portal as an owner. Nothing here needs a developer.

**A key goes from PayPal's page straight into Vercel's.** Never into a chat, an email, a document or the portal, which
has no field for one. If one gets out, make a new Secret in PayPal and put that in Vercel.

## 1. In PayPal (Sasha)

1. The account is a **Business** account, with its email confirmed and a bank account linked.
2. On paypal.com: Account Settings, Website payments, Website preferences. Turn **PayPal account optional** on. This is
   what lets somebody without a PayPal account pay by card. The site asks for it too, but PayPal decides.
3. On **developer.paypal.com**, signed in with the same account: Apps & Credentials, switch to **Live**, Create App.
   Call it "Sunset Circuit website", type Merchant. Its page has the **Client ID** and the **Secret**.
4. On the same page, Live Webhooks, Add Webhook. The address is the one the portal shows: Payments, "Is PayPal ready?",
   beside `PAYPAL_WEBHOOK_ID`. It ends in `/api/pay/webhook`. Tick these thirteen events, save, and keep the page open for
   the **Webhook ID**:
   - Checkout: `CHECKOUT.ORDER.APPROVED`, `CHECKOUT.ORDER.COMPLETED`, `CHECKOUT.PAYMENT-APPROVAL.REVERSED`
   - Payments: `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.PENDING`, `PAYMENT.CAPTURE.DENIED`,
     `PAYMENT.CAPTURE.DECLINED`, `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.CAPTURE.REVERSED`, `PAYMENT.REFUND.PENDING`,
     `PAYMENT.REFUND.FAILED`
   - Disputes: `CUSTOMER.DISPUTE.CREATED`, `CUSTOMER.DISPUTE.UPDATED`

## 2. In Vercel

Project suncirc, Settings, Environment Variables. Four values, each for **Production only**:

| Name | Value |
|---|---|
| `PAYPAL_CLIENT_ID` | The live app's Client ID |
| `PAYPAL_CLIENT_SECRET` | The live app's Secret |
| `PAYPAL_ENV` | `live` |
| `PAYPAL_WEBHOOK_ID` | The live webhook's ID |

Then Deployments, the newest one for Production, Redeploy. The values work from that deployment on.

## 3. In the portal

Payments, "Is PayPal ready?", **Check now**. It should say:

| Line | Should say | If not |
|---|---|---|
| Checkout, receipts and refunds | Ready | |
| Client ID and secret | Ready: PayPal takes them | Copy both again, from the **Live** app |
| Sandbox or live | Ready: live, on the live site | `PAYPAL_ENV` is not `live` |
| Notifications from PayPal | Ready: every event is there | It names the missing events, or the address PayPal should have |
| Links in emails | Not yet, until email is on and `SITE_URL` is set | It can wait: people pay from the page they sign up on |

"PayPal did not answer" is not a mistake: wait a minute and check again.

## 4. The first real payment

1. Sign one person up on the live site for the cheapest event, with your own name and email address.
2. Press "Pay now online" and pay, with another PayPal account than the one that gets the money. If you can, use a
   private window and look whether PayPal offers to pay by card without an account.
3. The page says "You're paid." In the portal the sign-up is marked paid by itself, and Payments has the receipt.
4. On the receipt press **Refund through PayPal**, all of it, and hold. The sign-up says refunded, and the money goes
   back to the account that paid. PayPal may keep its fee, so the test can cost about a dollar.
5. Remove the sign-up.

**To turn it off again**: take `PAYPAL_ENV` out of Production and redeploy. The pay links go away and everybody pays at
check-in. What was paid stays in the record; a refund then has to be made in PayPal.

**When the site's address changes**: change the webhook's address in PayPal and `SITE_URL` in Vercel. Check now says so
until it is done.

More, and the sandbox for trying it on a preview: [paypal.md](paypal.md).
