# SunCir01: Sunset Circuit, the Start Line build

The working repository for the new sunset-circuit.com.

It starts from "Start Line", the direction Sasha Hodder chose on December 8, 2026: the site's dark colours,
scoreboard type, results up front. The first commit is the pitched mockup exactly as shown
(`aqua-019/sunset2` at `eb43a1c`).

The scripts, styles and photos are plain files in `public/`. The build (`npm run build`) copies them to `dist/`, one file
in and one file out, without the comments and spaces of the scripts and stylesheets, and Vercel serves `dist/` as the site
root. From step 11 the three public pages (`/`, `/gallery` and `/pay`) are drawn on the server by `api/page.js`, from
the templates in `site/templates/` and the words in the published site document (see "The site document" in
`docs/site-document.md`), and cached on Vercel's CDN. Beside them sits the rest of the back end: server functions in
`api/`, shared server code in `lib/`, and SQL migrations in `supabase/`. See `CLAUDE.md` for the architecture and
`docs/folders.md` for the folder layout.

## Run it

The pages are drawn by a function now, so `npx serve public` no longer shows them. To see the site with the default
document and no accounts at all:

```bash
node scripts/dev-server.mjs
```

and open https://localhost:3443 (the browser warns about the certificate once: it is made fresh every run). With no
database it draws the default document from `lib/site/default.js`, logs `page: site_unreadable db_not_configured`, and
the page says sign-up is unavailable, as it would on Vercel with the database down. With the local stack below it
draws whatever is published there.

Or run the site and the functions together with `vercel dev` (see `docs/running.md`).

On Vercel, the project uses the "Other" preset; `vercel.json` gives the build command and `dist` as the output folder. It
also adds a no-index header so search engines leave the site alone until it launches (and a separate one that keeps
`/admin`, `/api` and `/pay` out of search engines for good: see "Search engines" in `docs/site.md` for which rule goes at
launch), sends every
`/api/admin/...` call to the one portal function and every `/api/pay/...` call to the one pay function, draws `/`,
`/gallery` and `/pay` with `api/page.js` (and sends `/index.html` to `/`), bundles `site/templates/` with that
function, and adds framing and referrer headers to the portal and the pay page.

### Run it on your own machine, with no accounts (Docker)

Everything runs locally against the Supabase CLI's local stack, with stand-ins for Resend, PayPal and Vercel Blob. No
Vercel login, no hosted database, no keys. You need Node 22 or later and Docker running.

```bash
npm ci
npm run dev:local
```

That starts the local database (the first time it downloads Supabase's images, which takes a few minutes), applies
the migrations, loads the test data (events in 2030, made-up people) and serves the site at https://localhost:3443.
The browser warns about the certificate once: it is made fresh and thrown away every run. The portal is at
https://localhost:3443/admin/; the test owner's and staff member's addresses and passwords are in `.env.test`, made
fresh on every run (it is git-ignored: never share or commit it). Nothing is emailed or charged: the stand-ins keep
everything. `node scripts/local-stack.mjs --stop` stops the database and throws its data away.

Editor Mode is at https://localhost:3443/admin/#editor once you are signed in: change a word, watch the preview, and
publish to see it on https://localhost:3443/ (the local site starts from the default document, as version 0).
"Arrange the home page" (https://localhost:3443/admin/#editor/arrange) reorders, hides and adds sections the same way.

## Tests

Three kinds, all in CI on every pull request (see "Testing" in `docs/testing.md`). A pull request merges only when CI is
green.

```bash
npm test                                  # unit tests: no Docker, a few seconds
node scripts/local-stack.mjs              # then, with Docker: the local database
node scripts/test-seed.mjs
npm run test:db                           # database tests: migrations, lockdown, races, rules
npm run test:e2e                          # browser journeys: Chromium, and WebKit as an iPhone (in Playwright's image)
npm run test:a11y                         # accessibility (axe, in Playwright's image)
npm run test:visual                       # screenshots: compare only on CI (see below)
```

### Screenshots

`e2e/visual/screenshots/` holds a picture of every page and window, made from the test data only. CI compares each
pull request against them, pixel for pixel. Fonts and anti-aliasing differ from one machine to another, so the
pictures are only ever made on CI's own runner:

1. Push the branch.
2. In GitHub, Actions, "Update screenshots", Run workflow, and pick the branch (or `gh api -X POST
   repos/aqua-019/SunCir01/actions/workflows/update-screenshots.yml/dispatches -f ref=<branch>`). Or add the label
   `update-screenshots` to the branch's pull request; the workflow takes it off again when it is done.
3. It makes the screenshots, commits the ones that changed to that branch, and starts CI again. It never runs on
   main.

A pull request that changes a screenshot says which one and why.

## What is in here

| File | What it holds |
|---|---|
| `site/templates/` | The three pages and the Start Line styles, as templates the server fills from the site document. Outside `public/`, so they cannot be downloaded as they are |
| `lib/site/` | The site document: what may be in it (`spec.js`), the check (`schema.js`), 0.2's words (`default.js`), the safe markup (`rich.js`, from `public/shared/`) and the drawing (`render.js`, `page.js`) |
| `public/site.js` | `window.SCSITE`: the words the page's scripts show, read from the page itself. Loaded first |
| `public/ui.css`, `public/ui.js` | Sign-up, results, booking, volunteers, contact, FAQ, sound |
| `public/api.js` | The page's calls to `/api`, in small named functions any markup can reuse |
| `public/shared/` | The rules the page, the portal and the server share, written once: "today" in New York, the featured event, reading and ranking results, the banner's days, which questions a form asks (`rules.js`), and the safe markup (`rich.js`) |
| `public/shore.js` | The particle water (WebGL, one draw call) |
| `public/data.js` | Only what shows when `/api` cannot be reached: the fallback events, running order, results, records, photos, gallery and reel. The FAQ, roles, offers, extras, prize and every word are in the site document |
| `public/media/` | Photos, logo and a 12-second reel taken from sunset-circuit.com. The media seed puts them in the database as they are; photos uploaded from the portal go to Vercel Blob instead |
| `public/gallery/` | The gallery's script and styles; the page at `/gallery` (every photo and video the team chose, grouped by event) is drawn from `site/templates/gallery.html` |
| `public/pay/` | The pay page's script and styles; the page at `/pay`, where someone who signed up can pay online with PayPal, is drawn from `site/templates/pay.html` |
| `public/admin/` | The team portal at `/admin`: sign in, overview, events, each event's entrants with payments and check-in, its results, photos and details, emailing entrants, the email history, photos and video, Editor Mode (every word on the site and the home page's arrangement, with a live preview, publishing and the history), messages and team |
| `api/`, `lib/`, `scripts/`, `supabase/`, `test/` | The back end: events, results, sign-up, messages, email, paying online, the portal, migrations and tests. See `CLAUDE.md` |
| `e2e/`, `test/db/`, `.github/workflows/` | The safety net: browser journeys, screenshots and accessibility checks (Playwright), database tests, and CI. See "Tests" above |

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

### Add an event and open it (owners)

1. On the overview, press **New event**. Give it a name, the date, and check the web address it suggests from the
   date (`jan16`): the address can never change once the event is saved. Choose free, paid (with the adult and youth
   fees in dollars) or hosted, and a capacity if there is one. Press Save the draft. It is saved as a **draft**: nobody outside
   the team sees it.
2. You land on its **Details**. Fill in the times (check-in, start, sunset), the venue, address and city, which
   challenges are run and in what order (the board shows them in that order), and the running order: up to 20 lines,
   each a time, a title and an optional note. Lines are kept in time order. Press Save changes.
3. When it is ready, set **Status** to **Open** and save. It appears on the public page at once, with its running
   order, and sign-up opens. **Closed** lists it with "Sign-up opens soon". An event can only be opened on or before
   its date.
4. The page leads with the featured event: the earliest open event still to come, or, with none open, the earliest
   closed one. After an event's day (midnight in New York) it leaves the page and sign-up to it stops by itself. Its
   card on the overview then says "Date passed: mark it past", with a button that does it.

Fees, capacity and the date can be changed after people have signed up, with a warning before saving: new fees apply
to new sign-ups only, and a new date offers "Email entrants" so you can tell them. An event that has sign-ups cannot
go back to draft or change between free, paid and hosted. A draft with nothing attached to it can be deleted.

If two people edit the same event at once, the second save changes nothing and says "Someone else saved this event
since you opened it": the screen then shows the event as it is now, and you make your change again on top of it.

Staff see every event's details but cannot change them.

### The event screen

Tap an event's card on the overview to open it. It has three parts: **Sign-ups**, **Results** and **Details**, and the
address carries both (`/admin/#event/dec19`, `/admin/#event/dec19/results`, `/admin/#event/dec19/details`), so a
reload or a bookmark stays where you were.

### Results on the night

Anyone on the team can enter results from the event's date on, on a phone, one-handed. Open the event, then
**Results**.

1. Pick the challenge's tab. "Add result" is at the top of the list.
2. Type the name. Suggestions come from the people checked in (first name and last initial, such as "Ben S.") and the
   names already entered on the other challenges. Leave it empty if nobody knows whose result it is: it shows as
   "Unknown Athlete", unclaimed, and can be claimed later.
3. Type the value. The number keyboard comes up. A time can be typed `1:18`, `118` or `78` (all 78 seconds); reps are
   a whole number. Press Save result: the boxes clear and the name box is ready for the next one.
4. The list is best first. Equal values share a place and the same points, and the next place skips (1, 1, 3). Tap a
   row to change or remove it. The same name twice in one challenge is refused, whatever its case.
5. Press **Publish results** when the night's results are in. Only then do they show on the public board, and the
   screen says "Live on the site". After that every change shows on the site at the next load. Only an owner can take
   results down again.

Several phones can enter results at once: each saves its own entries, and the list reloads every minute, when the tab
is looked at again, and with Refresh, without losing what is being typed.

**Records.** When a named result on a published event beats a record, "Make it the record" appears under it. A record
never changes by itself: the strip on the site changes only when someone presses it. Owners can also set a record by
hand from the Results screen.

**Claims.** Under an unclaimed result on the public board, a visitor can press "Assign to …" or "Claim this result"
and give a name. The claim reaches Messages as "Result claim", is emailed to the team inbox, and sits at the top of
that event's Results with **Assign** and **Dismiss**. Assign puts the name on the result and closes every other claim
on it; Dismiss closes this claim and changes nothing else. Until then nothing changes on the site for anyone else.

### Sign-ups: entrants, payments and check-in

At the top of Sign-ups: how many people are checked in out of everyone coming, how many sign-ups are unpaid and what
they owe, and how many places are left.

- **Find someone** with the one search box: part of a name, an email address, a phone number, or a pass code with or
  without dashes, in any case, whole or just its last four characters. When one sign-up matches, it opens. The
  filters show everyone, those not checked in, the unpaid, or those with no photo permission.
- **Check in** everyone on a sign-up or one person at a time, and undo either. Someone already checked in keeps their
  first time. Check-in works whatever the payment, but an unpaid sign-up opens with what it owes in a gold box and
  two ways on: "Paid, check in" with how they paid (one tap: cash, card, PayPal, Venmo, Zelle, bitcoin or other), or
  "Check in, still owes".
- **Payments** are marked by hand, for the sign-up's whole total: paid (with how, and an optional note), or back to
  unpaid. Free and hosted sign-ups have nothing to pay. Owners can also mark a sign-up comp or refunded.
- **How this was paid** is on each sign-up: every payment, refund and change, in order, with who did it and when. Nothing in
  it can be changed or deleted; a mistake is put right by a new line. **Payments** (owners) has all of it for every event:
  the total by way of paying, a receipt for each sign-up, recording a payment or a refund (hold), and a download for the
  books.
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

Email has to be on for any of this to send (see "Turn email on" in `docs/environment.md`). While it is off, the composer
still previews a message, and the screens say plainly that nothing can be sent and nothing is saved.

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
"Paying online" in `docs/paypal.md`), people can also pay before the day:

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

### Photos and video

From the portal, on a phone, the team uploads photos and videos, writes what they show, and chooses what the site
shows and where. Nothing uploaded shows on the site until someone presses "Show on the site".

- **On an event's screen, Photos** (owners and staff): upload one or several photos and videos; each one's caption,
  description for screen readers (alt text), note, date and credit; "Show on the site" and "Hide"; up and down for the
  order on that event's board; and "Use as the recap video". The panel at the top lists who on the event did not give
  photo permission, by name, and how many sent a privacy note, with a link to read them in Sign-ups. Check it before
  showing a photo with people in it.
- **The Media tab** (owners and staff): everything, with a filter; the home strip (four photos, left to right); the
  gallery and its order; the reel and the drone recap; how full the photo store is; and uploads that never finished.
- A photo shows only with a description, a video only with a caption. A hidden item keeps its places and comes back
  to them when shown again.
- Photos are made smaller on the phone before they go up (at most 2048 px, and a 640 px thumbnail), and **their
  location and camera data are removed there**: it never reaches the site. Videos go up as they are, so **export a web
  version first** (MP4, 1080p, under 100 MB): on an iPhone, share the video and pick a smaller size, or export from
  the editing app. A video's own location data is not removed in this step.
- Staff can delete their own uploads that have never been on the site. Owners can delete anything.
- "Hidden" means not on the site, not secret: the photo store is public, and a hidden photo's file can be opened by
  anyone who has its address. Addresses are long and random and appear only in the portal, but do not upload
  something that must stay private.

### Set up the photo store (Vercel Blob)

Until a store is connected, uploading is off and the portal says so; the site shows what the database holds (after
the media seed, the photos and the reel it shows today). To turn uploading on:

1. In the Vercel dashboard, open Storage, create a **Blob** store and choose **public** access.
2. Connect it to the project "suncirc" for **Production and Preview**. Production and previews share one database,
   so they share this one store. The connection adds the store's
   credentials (`BLOB_STORE_ID`, or `BLOB_READ_WRITE_TOKEN` if you add a read-write token); the code takes either and
   only ever uses them on the server.
3. If the plan's storage is not 1 GB, set `MEDIA_STORAGE_MB` to its size in MB (`0` for no limit). `MEDIA_VIDEO_MAX_MB`
   sets the largest video (100 when unset; keep it at 100 or below).
4. Redeploy, and check `/api/health` shows `media: { configured: true }`.

**On the Hobby plan** (Vercel's Blob pricing as read on December 10, 2026) the store holds 1 GB, serves 10 GB a month
and allows 2,000 advanced operations a month; every item uploaded takes at least two. When any of those runs out,
Blob stops for 30 days: the photos on the site stop loading and uploads fail. The Media tab's meter ("412 MB of
1,000 MB") warns from 80% and stops new uploads at 95%; delete what nobody needs (deleting is free). Ten 50 MB videos
fill half the store, so keep videos short and exported for the web.

### Moving to Sasha's own Vercel project (1.0)

The store belongs to this Vercel project and does not move with the code. At the handover: make a new public Blob
store in the new project, copy every file across under the same pathname (the database keeps each one's pathname),
then rewrite each uploaded item's two addresses to the new store's host. The seeded photos live in the repository and
need nothing. Until then, nothing here needs to change.

### The past results and records: the two seeds

Run once, after migration `0008`. Both scripts read `public/data.js`, change only what is missing, and a second run
changes nothing. Each takes `--dry-run` (say what it would change) and `--sql` (print the same change as one SQL
transaction and write nothing).

- `scripts/seed-events.mjs` adds the events in `data.js` that the table does not have (as drafts) and fills an
  existing event's empty running order: on the live database it gives Dec 19 the running order the page showed
  until now, and changes nothing else. `--overwrite` writes every `data.js` column of the existing events again (the
  old behaviour), but never their status or running order.
- `scripts/seed-results.mjs` adds the four past events (Oct 14, Sep 12, Apr 5, Feb 22) as past, free events in
  Jacksonville Beach, their results, published, with "Unknown Athlete" saved as unclaimed, and the four records. It
  skips an event that already has results and a record that already exists.

With the variables pulled (`vercel env pull .env.local --environment=production`):

```bash
node scripts/seed-events.mjs --dry-run
node scripts/seed-events.mjs
node scripts/seed-results.mjs --dry-run
node scripts/seed-results.mjs
```

Or, without the variables, print the SQL and paste it into the Supabase SQL editor for "Sunset Circuit Supabase":

```bash
node scripts/seed-events.mjs --sql > seed-events.sql
node scripts/seed-results.mjs --sql > seed-results.sql
```

Until the results are seeded, `/api/results` has nothing published and the public board shows the results in
`data.js`, as before.

### The photos and the reel: the media seed

Run once, after migration `0009` and after `seed-results` (the photos go on its past events). It adds the 15 photos
and the reel in `public/data.js` to the media table, shown, with the credit "from the current Sunset Circuit
gallery". Their files stay in `public/media/` and the site serves them as before; nothing goes to Blob. The home
strip is c31, sep12-plank, c34 and s7-winners; the gallery is in `data.js`'s order; Feb 22's four photos and Sep 12's
plank photo go on those events, and the reel on Sep 12 as its recap and in the reel slot. No drone video. It adds
only items whose file the table does not have, and takes a place only where it is free, so a second run changes
nothing.

```bash
node scripts/seed-media.mjs --dry-run
node scripts/seed-media.mjs
```

Or print the SQL and paste it into the Supabase SQL editor:

```bash
node scripts/seed-media.mjs --sql > seed-media.sql
```

Until it runs, `/api/media` is empty and the page shows the photos and the reel in `data.js`, as before.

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

- Events, headcounts, volunteer counts and each event's running order come from `/api/events`. Until it answers, the
  list shows grey placeholders and no numbers; if it cannot be reached, the page lists the events in `public/data.js`
  with no headcounts and says sign-up is unavailable.
- The page follows the calendar: it leads with the next event, and an event leaves the page and closes to sign-up
  after its day in New York. With no event ahead the hero says the next date is coming soon.
- The board, the podium and "Records to beat" come from `/api/results`: the published results, newest event first.
  Until it answers they are grey placeholders; if it cannot be reached, the results in `public/data.js` show instead.
  A claim on an unclaimed result goes to the team, who assign or dismiss it.
- Sign-ups are saved by `/api/register`. The booking request, the volunteer board and the "Message the team"
  dialog are saved by `/api/message`. The photo privacy note is saved with the sign-up.
- Email goes through Resend once its settings are in Vercel (see "Turn email on" in `docs/environment.md`). Each sign-up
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
- Owners add and edit events in the portal; the team enters, publishes and corrects results on the night, keeps the
  records and deals with claims. See "Add an event and open it" and "Results on the night" above.
- The photos, the board's photos, the reel and the drone recap come from `/api/media`: what the team chose in the
  portal, uploaded from a phone to Vercel Blob. The gallery at `/gallery` has everything chosen for it, by event.
  See "Photos and video" above.
- Every word on the three public pages is in the site document. The portal's API saves drafts, publishes them and
  restores old versions (owners and staff); a publish clears the pages from Vercel's CDN, so the next visit shows it.
  With nothing published, or the database unreachable, the pages show the default document, 0.2's words.
- Migrations `0001` to `0017` have to be applied, in order, before any of this works on a deployment.

## Not built yet

- Refunds from the portal: refunds are made in PayPal. There are no saved cards, part payments or discounts, and
  bookings and volunteers are not paid online.
- The portal cannot take part payments, change who is adult or youth, or cancel an event with refunds. There are no
  newsletters, scheduled sends or attachments, and an answer to one of the team's emails goes to `EMAIL_REPLY_TO`,
  not into the portal.
- Videos are not converted on the server: export a web version before uploading. A video's location data is not
  removed. There are no embeds (YouTube and the like), no tagging or blurring of people, and no comments or likes.
- The board has no divisions, times have no tenths, and there are four challenges only.
- The waiver, the photography advisory, the message to parents and the privacy policy are bracketed
  placeholders. Sunset Circuit supplies the wording.
- For 0.8, under way (see `docs/design/0.8/README.md`): lighter files, one kit, colour depth and motion, the portal's Today
  and Events, one record of payments, PayPal but for its keys, and Bitcoin invoices.
- For 0.9: the merch shop, the team's comments, and PayPal's live keys.
- For 1.0: the handover to Sasha's own accounts.
- In no version yet: the team's session in Editor Mode.

## Read this before sharing

- Results, records, photos, logo and the venue address are real, from the current site. From step 8 the results and
  records live in the database (seeded from `public/data.js`), and `data.js` keeps them only as the fallback. Prices, start times,
  how many volunteers each role needs and booking prices are samples. Editor Mode says so beside each; the site itself does not (step 46).
- The photos, logo and video belong to Sunset Circuit and show real people. Keep this repository and its
  deployment to the review group until the site launches.
- Photos uploaded from the portal are in a public Blob store: hidden ones are off the site but not secret.
