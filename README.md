# SunCir01: Sunset Circuit, the Start Line build

The working repository for the new sunset-circuit.com.

It starts from "Start Line", the direction Sasha Hodder chose on December 8, 2026: the site's dark colours,
scoreboard type, results up front. The first commit is the pitched mockup exactly as shown
(`aqua-019/sunset2` at `eb43a1c`).

The site is still plain static files with no build step. They live in `public/`, which Vercel serves as the
site root. Beside it sits the back end: server functions in `api/`, shared server code in `lib/`, and SQL
migrations in `supabase/`. See `CLAUDE.md` for the architecture and the folder layout.

## Run it

Serve the site alone:

```
npx serve public
```

Or run the site and the functions together with `vercel dev` (see `CLAUDE.md`).

On Vercel, the project uses the "Other" preset and no build command. `vercel.json` adds a no-index header so
search engines leave the site alone until it launches (and a separate one that keeps `/admin`, `/api` and `/pay` out
of search engines for good: see "Search engines" in `CLAUDE.md` for which rule goes at launch), sends every
`/api/admin/...` call to the one portal function and every `/api/pay/...` call to the one pay function, and adds
framing and referrer headers to the portal and the pay page.

## What is in here

| File | What it holds |
|---|---|
| `public/index.html` | The page and the Start Line styles |
| `public/ui.css`, `public/ui.js` | Sign-up, results, booking, volunteers, contact, FAQ, sound |
| `public/api.js` | The page's calls to `/api`, in small named functions any markup can reuse |
| `public/shore.js` | The particle water (WebGL, one draw call) |
| `public/data.js` | Results, FAQ, roles, offers and sample prices. The fallback events list. The prize and the Circuit length are set at the top |
| `public/records.js` | The design-catalogue records applied on this page |
| `public/media/` | Photos, logo and a 12-second reel taken from sunset-circuit.com |
| `public/pay/` | The pay page at `/pay`, where someone who signed up can pay online with PayPal |
| `public/admin/` | The team portal at `/admin`: sign in, overview, each event's entrants with payments and check-in, emailing entrants, the email history, messages and team |
| `api/`, `lib/`, `scripts/`, `supabase/`, `test/` | The back end: events, sign-up, messages, email, paying online, the portal, migrations and tests. See `CLAUDE.md` |

## The team portal

`/admin` is for the Sunset Circuit team. Nobody can sign up for it: the first owner is made by hand, once, and
everyone after that is added by an owner from the Team screen, with a temporary password that is shown once.

### Make the first owner

Do this once, after migration `0004_team_portal.sql` is applied.

1. In the Supabase dashboard for "Sunset Circuit Supabase", open Authentication, then Users. Choose Add user, then
   Create new user. Enter the owner's email address and a password of 12 characters or more, and tick
   "Auto Confirm User" so the address counts as confirmed. No email is sent.
2. In the SQL editor, run this with the same address and the owner's name:

   ```sql
   insert into public.staff (user_id, email, display_name, role)
   select id, lower(btrim(email)), 'Sasha Hodder', 'owner'
   from auth.users
   where lower(email) = lower('owner@example.com');
   ```

   It should say one row was inserted. Zero rows means the address does not match the user made in step 1.
   Check with `select display_name, email, role, active from public.staff;`.
3. In Authentication, open the sign-in settings (Sign In / Providers) and turn off "Allow new users to sign up".

Then sign in at `/admin` with that address and password. To add the rest of the team, open Team, fill in "Add a
person", and pass the temporary password on in person or by message. They choose their own when they first sign in.

### Supabase Auth settings the portal relies on

- "Allow new users to sign up" off (step 3 above).
- Password requirements at none, or a minimum length of 16 or less. Temporary passwords are 16 characters of
  capital letters and digits, and Auth would refuse them under stricter rules. The portal says so if it happens.
- Refresh token rotation on, with the reuse interval at its default of 10 seconds.

### Event day: entrants, payments and check-in

Tap an event's card on the overview to open it. The address carries the event (`/admin/#event/dec19`), so a reload
or a bookmark stays on it. At the top: how many people are checked in out of everyone coming, how many sign-ups are
unpaid and what they owe, and how many places are left.

- **Find someone** with the one search box: part of a name, an email address, a phone number, or a pass code with or
  without dashes, in any case, whole or just its last four characters. When one sign-up matches, it opens. The
  filters show everyone, those not checked in, the unpaid, or those with no photo permission.
- **Check in** everyone on a sign-up or one person at a time, and undo either. Someone already checked in keeps their
  first time. Check-in works whatever the payment, but an unpaid sign-up opens with what it owes in a gold box and
  two ways on: "Paid, check in" with how they paid (one tap: cash, card, PayPal, Venmo, Zelle, bitcoin or other), or
  "Check in, still owes".
- **Payments** are marked by hand, for the sign-up's whole total: paid (with how, and an optional note), or back to
  unpaid. Free and hosted sign-ups have nothing to pay. Owners can also mark a sign-up comp or refunded.
- **Paid online**: a sign-up paid through the pay page shows "Paid online with PayPal" with the amount, the time and
  PayPal's capture id. Nobody needs to mark it. Only an owner can change it, and the screen first warns that the
  money is still in PayPal: a refund is made in PayPal, not here.
- **Owners** can also correct the contact email, the phone and each person's name; remove a sign-up (they type the
  last four characters of its pass code, and are told first if it is marked paid, or to refund it in PayPal first if
  it was paid online), which frees its places at once;
  and download the entrants as a CSV that opens in Excel or Google Sheets.

On a bad signal nothing on the screen changes until the server has saved it. A sign-up shows "Saving…" while a change
is on its way; if it fails, it says so in plain words and shows what was last saved, and pressing again is always
safe. Two phones working on the same sign-up get the same result. The list reloads every minute, when the tab is
looked at again, and with Refresh, without losing the search, the open sign-up or the place on the screen.

### Emailing entrants

Email has to be on for any of this to send (see "Turn email on" in `CLAUDE.md`). While it is off, the composer still
previews a message, and the screens say plainly that nothing can be sent and nothing is saved.

- **A message to an event's entrants** (owners): open the event and press "Email entrants". Choose who gets it:
  everyone, the unpaid, or sign-ups you tick in the list (the ticks survive search, filters, sorting and refresh).
  Write a subject and a plain-text message, and tick "Add each person's pass code and what they owe" if it helps.
  Preview shows how many emails go, which test addresses are left out, and the message as the first person gets it.
  "Send a test to me" sends it to your own address only. "Send 41 emails" then sends one email to each address, a
  few at a time, with the progress on screen. These are messages about the event only: there is no unsubscribe link,
  and the news box on the sign-up form is not used.
- **If you close the tab** or the daily limit is reached, nothing is lost: the message waits at the top of the Email
  tab with Continue and Stop, and says when sending can go on. Continue from two tabs or two phones and each person
  still gets one email. Stop marks everyone not reached yet as not sent.
- **The Email tab** (owners) lists every email the site and the portal sent: passes, messages to entrants, team
  notices and tests, newest first, with who sent each or "Automatic". Open one to see who it went to and how it went,
  and "Try the 2 that failed again" when a failure might work on a second try.
- **Waiting passes** (owners): the overview shows how many pass emails are waiting (for example sign-ups made while
  email was off) and "Send the waiting pass emails", with a count that follows as they go. Passes Resend refused for
  good (a mistyped address, for example) are not counted as waiting: the overview says "N could not be delivered".
  Correct the address on the sign-up and use "Send the pass to the new address".
- **Email the pass again** (everyone on the team): open a sign-up to see how its pass email went, and press "Email the
  pass again" if someone cannot find it. After an address correction it offers "Send the pass to the new address". A
  second press within a minute is refused, so a double tap sends one.

On the Resend Free plan the team can send 100 emails a day and 3,000 a month. Set `EMAIL_DAILY_LIMIT` in Vercel to the
plan's daily number if it changes, so the composer warns when a message will not all go today.

### Paying online

Paying at check-in stays the normal way, and nothing about it changed. When PayPal's settings are in Vercel (see
"Paying online" in `CLAUDE.md`), people can also pay before the day:

- After signing up, the confirmation says what they owe and offers "Pay now online". The pass email says the same,
  with the link under "What you owe", and so does a message to entrants with each person's pass. The link is the
  sign-up's own and shows only the event, the date, how many adults and youth, and the total.
- The pay page sends them to PayPal's own checkout and back. When it comes back paid, the page says "You're paid. See
  you on Saturday, December 19." and the sign-up shows "Paid online with PayPal" in the portal, with no tap from the
  team. How they pay at PayPal (their account, or a card where PayPal offers it) is up to PayPal.
- Nobody is charged twice: pressing again, coming back twice, or PayPal's own notice arriving as well all end in one
  payment.
- The overview says whether paying online is on, and whether it is the sandbox (test money) or live. Owners also see
  "PayPal payments to check" when something needs a person: a payment for a sign-up that was already paid another
  way, a sign-up removed after paying, an amount that did not match, a partial refund, a reversal or a dispute.
  Each says what to do in plain words. Refund in PayPal, then press "Mark as dealt with".
- Refunds happen in PayPal only. Once PayPal's webhook is set up, a full refund there marks the sign-up refunded here
  by itself; without it, mark it refunded in the portal.
- The site keeps the money trail only: PayPal's order and capture ids, the amount, PayPal's fee and the times. It
  keeps nothing about who paid (no PayPal name, email or address).

While PayPal's settings are not in Vercel, nothing about paying online shows anywhere, and everything works as before.

### If someone forgets their password

There is no "forgot password" email. An owner opens Team and presses Reset password for them. Their old password
and every session they had stop working at once, and they get a temporary password to change on first sign-in. An
owner who forgets theirs asks another owner. If the only owner is locked out, make a second owner with steps 1 and 2
above (a new address), sign in as them, and reset the first owner from the Team screen.

## Decided on the December 8 call

- Tampa is Saturday, April 10, 2027.
- The prize is a flat $100. There is no prize pool.
- Every booked Circuit is 60 minutes, for every audience.
- Photo permission is its own acknowledgement at the waiver step. Unticked means no permission, and a pop-up
  offers to send a privacy concern to Sasha.

## What works

- Events, headcounts and volunteer counts come from `/api/events`. Until it answers, the list shows grey
  placeholders and no numbers; if it cannot be reached, the page lists the events in `public/data.js` with no
  headcounts and says sign-up is unavailable.
- Sign-ups are saved by `/api/register`. The booking request, the volunteer board and the "Message the team"
  dialog are saved by `/api/message`. The photo privacy note is saved with the sign-up.
- Email goes through Resend once its settings are in Vercel (see "Turn email on" in `CLAUDE.md`). Each sign-up
  gets its pass by email, and each saved message, booking, volunteer offer or privacy note is emailed to the team
  inbox. With no settings everything still saves, and each email is recorded as skipped.
- Both public POST routes are rate limited per connection.
- The team portal at `/admin` (linked as "Team portal" in the footer's "More" column): email and password sign-in, an overview of
  every event with its numbers, each event's entrants with payments marked by hand and check-in, the messages from
  the site with read and done, and for owners corrections, removals, the CSV export and the team: add a person,
  reset a password, change a role, deactivate and re-activate. See "The team portal" below.
- From the portal, owners email an event's entrants, send the waiting pass emails and read the email history, and
  anyone on the team can email one sign-up its pass again. See "Emailing entrants" above.
- Paying online with PayPal, from the confirmation, the pass email and messages with the pass, once its settings
  are in Vercel. A payment marks the sign-up paid by itself; refunds, reversals and disputes come back from PayPal.
  See "Paying online" above.
- Migrations `0001` to `0007` have to be applied, in order, before any of this works on a deployment.

## Not built yet

- Refunds from the portal: refunds are made in PayPal. There are no saved cards, part payments or discounts, and
  bookings and volunteers are not paid online.
- The portal cannot scan a QR code, add a walk-up, take part payments, change who is adult or youth, edit events and
  results, or email volunteers. There are no newsletters, scheduled sends or attachments, and replies go to
  `EMAIL_REPLY_TO`, not the portal.
- Editing events, results and media from the portal (step 8). The empty photo cards on the public page say "Photos go
  up here after the event." until then.
- The pass on screen and in the email has a decorative code drawing, not a real QR code.
- The waiver, the photography advisory, the message to parents and the privacy policy are bracketed
  placeholders. Sunset Circuit supplies the wording.

## Read this before sharing

- Results, records, photos, logo and the venue address are real, from the current site. Prices, start times,
  how many volunteers each role needs and booking prices are samples and are labelled "Sample" on the page.
- The photos, logo and video belong to Sunset Circuit and show real people. Keep this repository and its
  deployment to the review group until the site launches.
