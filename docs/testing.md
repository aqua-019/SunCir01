The tests (step 10): the three kinds, `npm run check`, the local stack, the fakes, the screenshots and Playwright's
image, accessibility, the look's ASSERT checks, flaky tests and CI.

# Testing (step 10)

A pull request merges only when CI is green. CI (`.github/workflows/ci.yml`) runs on every pull request and every push
to main, needs no secret, and never uses the Vercel project or the hosted Supabase project: everything runs against
the Supabase CLI's local stack and the fakes below.

Every commit message and every pull request description ends with the attribution lines the session's instructions give.

## The three kinds of test

| Kind | Where | Run | Needs |
|---|---|---|---|
| Unit | `test/*.test.js` | `npm test` | Nothing: no Docker, no network, a few seconds. The database tests in `test/db/` skip |
| Database | `test/db/*.test.js` | `npm run test:db` | The local stack and the seed |
| Browser | `e2e/journeys/` (journeys), `e2e/visual/` (screenshots), `e2e/a11y/` (axe), `e2e/look/` (the look's ASSERT checks, from step 36) | `npm run test:e2e`, `npm run test:visual`, `npm run test:a11y`, `npm run test:look` | The local stack, and Docker for Playwright's image: every browser test runs inside it (the screenshots from step 22, the journeys and axe from step 24, the ASSERT checks from the start, below). Each run seeds afresh and starts the dev server with the fakes (or uses the one `npm run dev:local` started) |

## npm run check (step 22)

`npm run check` runs on this machine what CI runs, in CI's order, and stops at the first part that fails, saying which
(and which parts did not run). Docker is needed for every part but `unit`.

| Part | What it runs | CI's job |
|---|---|---|
| `unit` | `node --test` on `test/*.test.js` (the database tests skip), as `npm test` | Unit tests (Node 22 and 24) |
| `db` | The local stack (started, or found running), the seed, then the database tests, as `npm run test:db` | Database tests |
| `journeys` | Chromium at 1440, and WebKit as an iPhone for `@phone`, inside Playwright's image, as `npm run test:e2e`. The image has both, so WebKit runs on every machine with Docker (before step 24 it ran on the host, and only where WebKit was installed) | Journeys (1 of 2, 2 of 2; one job with the database tests before step 49) |
| `visual` | The screenshots, inside Playwright's image, as `npm run test:visual` | Screenshots (1 of 3 to 3 of 3; two shards before step 52) |
| `a11y` | axe on every page and window, inside Playwright's image, as `npm run test:a11y` | Accessibility (1 of 6 to 6 of 6; two shards before step 28, three before step 32, four before step 36) |
| `look` | The look's ASSERT checks on every view axe opens, inside Playwright's image, as `npm run test:look` (from step 36: "The ASSERT checks", below) | ASSERT checks (1 of 10 to 10 of 10) |

```bash
npm ci
npm run check                            # every part, in CI's order
npm run check -- db                      # one part
npm run check -- visual --shard=1/3      # one part, with arguments for Playwright (journeys, visual, a11y, look)
```

Each part starts the stack itself (`scripts/local-stack.mjs`, which also writes `.env.test`), so nothing needs to run
first. CI's jobs run these same parts (`npm run check -- <part>`), and `test/check.test.js` holds the two together: CI
runs every part once, in this order, and no suite outside them; every Playwright project belongs to one part; each part
runs what its npm script runs; and from step 24 every Playwright part runs in the image, no npm script runs Playwright on
the machine itself, and no CI job installs a browser or system libraries. A suite added in one place and not the others
fails the unit tests. Playwright can still be run on the host by hand (`npx playwright test --headed`, to watch a
journey), with browsers installed there; what counts is the run in the image.

From step 36 the ASSERT lines of the design pack ([design/0.6/SP-06.md](design/0.6/SP-06.md)) are a part too, `look`,
the last: what it reads, and how to read one of its failures, is under "The ASSERT checks", below.

`npm run dev:local` starts the stack, seeds and serves the site at https://localhost:3443 with the fakes on, to look
around by hand; the two accounts' addresses and passwords are in `.env.test`.

- **The database tests** cover: all 17 migrations applied from scratch, in order, on an empty database; the lockdown
  (with the publishable key every table answers nothing and every function is refused, and `anon` and `authenticated`
  hold no privilege on any table, sequence or function); the races (two sign-ups for the last spot, two check-ins of
  one person, two saves of one event with the same `updated_at`, three tabs taking one message's recipients); and a
  sample of refusals (`date_passed`, `has_signups`, `payment_online`, `alt_required`, `storage_full`). From step 11
  `test/db/site.test.js`: 0010 in place and locked down, one draft and one published at most, two publishes and two
  saves at once, restore, the table's checks, and audit rows with numbers only. It removes every site version before
  and after, so the browser tests start with nothing published. From step 15 `test/db/forms.test.js`: 0011 in place and
  locked down (service_role cannot update or delete a `waiver_texts` row, and the functions kept keep their argument
  lists), answers and the waiver saved by `register_signup_v2`, one shared waiver row however many sign-ups race to
  accept a new wording, the last spot with answers, the old `register_signup` and `submit_message` gone from step 19
  (0012) and their `_v2` with no answers saving what they saved, answers in the team notice and in Messages, a removal taking the answers with it, `site_form_version` with the
  version rules, and `site_changed_keys` equal to `countChanges`. From step 24 `test/db/walkups.test.js`: 0014 in
  place and locked down, a walk-up priced from the event, paid and checked in, marked `walk_up`, with the waiver word
  for word; its audit row with ids and counts only; a repeated request id answering the first walk-up and a public
  sign-up's request id refused; the price and capacity held as on the public form; one transaction (no sign-up,
  payment or check-in left when the audit row fails); and the refusals. From step 25 `test/db/waitlist.test.js`: 0015
  in place and locked down; joining once per address per event, joining again answering the first entry, and the
  refusals (a spot free, not open, a draft); offering a spot with when and by whom, and a sign-up from the same address
  marking the entry signed up; removal with Undo within 10 minutes and gone for good after; every entry going with its
  event, its emails keeping only whether each went; the owners' export; the team's note with who and when, at most 500
  characters, removed when empty, and its audit row with no words; Today's waitlists (`admin_waitlist_today`); and the
  search finding a note's words and waitlist entries. From step 26 `test/db/messages.test.js`: 0016 in place and locked
  down; a reply saved with its email under `reply/<message id>/<request id>`, to that message's address only, the
  message read, a replay answering the first reply and a request id used elsewhere refused; no reply to a claim, to a
  message with no address, or with no words; handing to a teammate, yourself and nobody, one audit row each; the
  stages, Booked's day, time and price and their checks; Bookings in its order; the volunteer states, the list and the
  two volunteer audiences; a deleted message taking its replies and blanking their email records; Mine
  (`admin_list_messages_v2`); Today's three counts (`admin_messages_today`); and the search finding a message by its
  reply's words, and only that message.
- **The journeys** run in Chromium at 1440 wide; those tagged `@phone` also in WebKit as an iPhone, both in
  Playwright's image (from step 24; WebKit had to be installed on a laptop before). Every page runs in New York time with reduced motion, which the site supports:
  the particle water renders in software on CI runners and would otherwise hold the main thread.
  `drift.spec.js` (step 45) is the exception: it is about what moves, so motion is on, and each frame draws 2,000 points.
- **June Circuit's 60 places** (step 47): every journey shares `jun15`, and its 60 places are in the pictures, so the seed
  keeps them. Whatever sign-ups a journey makes there, by the API, the page or the door, go again when it ends, with their
  payments (`resetEach` in `e2e/support/fixtures.js`; nothing to add to a journey). One that makes several has an event of
  its own: `makeEvent(u, fields)`, and `dropEvent(slug)` after it, as in `portal-hold.spec.js`.
- **The journeys are two jobs** from step 49, each with its own database ("CI", below). In one they took 18 to 25 minutes,
  one at a time, and a slow runner was cut off at its 25 on test 247 (run 51425492725, step 47).
- **The payments record** (`e2e/journeys/portal-payments.spec.js`, step 49), all but the last `@phone`: a payment by each
  way of paying, found on Payments by how, by event and after a reload; one changed, undone, taken again and refunded,
  read back as its receipt and on the sign-up; the download, whose sums are the screen's and which is in the audit log;
  staff, who have no Payments, get 403 from its routes and load none of its files; a list longer than 50, a sign-up paid
  on another phone meanwhile, and the record not ready.
- **Speed** (`e2e/journeys/speed.spec.js`, steps 17 and 20): the reel's `src` only when near; Editor Mode's files on
  demand and Try again; from step 20 the portal's other screens' files only after the first screen is drawn (Today from
  step 23, the overview before; each once, and no `GET overview` for Today),
  a deep link after a reload, a screen whose file failed ("This screen could not open…", Try again fetching only that
  file), and the sign-ups list keeping its unchanged rows as the same nodes, the focus, the search and the typed words
  across a refresh (also in WebKit). The particle water's step-down is a unit test (`test/water.test.js`), with frame
  times passed in: the journeys run with reduced motion, where the water never steps down.
- **The portal in five places** (`e2e/journeys/portal-today.spec.js`, step 23): Today's rows for an owner, each opening
  its place already filtered (the unpaid sign-ups, the new messages with the New filter and the bar's count, Check-in
  opening the door screen with its find box focused (from step 24), Mark it past), and put back afterwards; for staff, no owner's row, no New event
  and More without Email, Team and Payments; the search finding a person and opening their sign-up, also after a
  reload, with the words in the `x-search` header and never in an address; the old `#overview` opening Today; and on a
  phone (`@phone`, also in WebKit), the bar at the bottom with links 44 px tall, More marked from inside Photos and
  video, Editor Mode hiding the bar and "← Portal" going back. The other portal journeys open on Today. From step 24
  Check-in on the next event opens its door screen, with Find focused and Events marked.
- **Messages and volunteers** (`e2e/journeys/portal-messages.spec.js`, step 26): a reply to a contact message, with the
  Resend fake getting one email, to that address only, with the reply's idempotency key, and the message showing its
  thread; with email off, Reply saying so and nothing saved or sent; a message handed to the staff member, who sees
  "N messages handed to you" on Today, opens Mine from it, sees it handed to them, and marks it done (Mine's count
  going down); a booking request moved to Talking, then Booked with a day, a time and a price, and found in Bookings
  under Events; a volunteer confirmed, then Email the volunteers (Confirmed) going to the confirmed ones only (from
  step 34 with the slide to send: a tap sends nothing, a drag sends); and `@phone` (also in WebKit), Reply on a phone.
- **Numbers and activity** (`e2e/journeys/portal-numbers.spec.js`, step 27): two past events made by hand
  (`test/fixtures/numbers.mjs`, every number worked out by hand) put in and taken away again; the owner's Numbers with
  its tiles (walk-ups, volunteers confirmed and the waitlist among them), the chart's bars and lines, the table with the
  same numbers, how people paid, the returning athletes, and the CSV, with its audit row and no name in it; staff seeing
  Numbers under More and not Activity, no money and no names, and the server keeping them back (403 for the CSV and
  Activity); Activity reached from More, the owner's own change in words, filtered to one kind and one event; and
  `@phone` (also in WebKit), Numbers on a phone, the next event first, then a past one chosen, with its chart and table.
  From step 34 the download is "Download the numbers", and the chart's and the paid bar's colours are the tokens of the
  set on the page, in each of the four sets and again when the set changes with Numbers open (no reload).
- **Event day** (`e2e/journeys/portal-door.spec.js`, step 24): on a phone (`@phone`, also in WebKit), the door screen
  with Find focused, finding by name (accents and case ignored), by the last four and by the whole code, checking in,
  "Paid, check in" by cash, Undo, another event's pass and an unknown one, and Open the door screen on Sign-ups; the
  queue: a check-in made offline waits ("Waiting to send (1)") and goes once the signal is back, a check-in that gets
  no answer waits through a reload, the queue is empty in `localStorage` afterwards, and a payment made offline is
  never kept to send later; a walk-up on a paid event on a phone, through who, the waiver and paying by cash, checked
  in, marked a walk-up, and its pass email in the Resend fake with `pass-qr.png` inline (`cid:pass-qr`); a full event
  refusing a walk-up, with an owner shown where to raise the capacity; scanning (Chromium only, below), where the
  decoder's files load only once Scan is pressed; and a heat entered row by row and pasted, with a bad row kept and
  marked. From step 33, Undo in the toast after "Paid, check in", the camera's "Close the camera" gone once a pass is
  found, and on a phone (`@phone`) the offline chip: "Offline" when the signal goes, "Offline · 1 to send" once a
  check-in waits, and gone when it is sent.
- **A sign-up and the parts** (`e2e/journeys/portal-signup.spec.js`, step 33): on a phone (`@phone`, also in WebKit), a
  sign-up opened, its payment changed to paid by Venmo, its team note saved, and Remove's alert: Cancel first and
  Remove last, what was paid, Cancel keeping it and giving focus back, the wrong last four refused in the alert, and
  the right ones and a reason removing it; and the event's parts, the current tab in view (scrolled to on a phone) and
  only one current.
- **Email and Photos and video in the 0.6 look** (`e2e/journeys/portal-email.spec.js` and `portal-media.spec.js`, step
  34): Email entrants sent with Enter on the slide's knob, the progress followed to "Done" and no browser dialog; a tap
  on the knob sending nothing and a drag past 90% sending; a message paused by the daily limit going on with Continue;
  Stop's alert, Cancel first and focused, Cancel changing nothing and focus going back to Stop, then Stop marking the
  rest not sent; and the history's counts as chips. The photo store's meter in its three states (room, "Nearly full",
  "Full: uploads stop") as `{ media_storage_mb }` changes under one upload still under way; and hiding a photo the site
  uses answering the kit's alert (Keep it shown first and focused, then Hide it anyway).
- **The portal's alerts, and Numbers on a phone** (`e2e/journeys/portal-alerts.spec.js` and `portal-numbers.spec.js`,
  step 37): each question cancelled first, by Cancel or Escape (nothing is sent to the server, nothing changes, and focus
  goes back to its button), then answered, which does what the browser's box did. `cancelThenDo` in
  `e2e/support/portal.js` is that check; the journeys that meet an alert on their way (event night, a photo deleted,
  results published, a spot offered, a password reset, someone deactivated) use it there. Numbers at 390 (`@phone`, also
  in WebKit): nothing wider than the screen, the chart as wide as its panel, the tiles in level pairs, and a table's row
  as a line of words that is still a row by role.
- **Flyers** (`e2e/journeys/flyers.spec.js`, step 40): on a phone (`@phone`, also in WebKit), one uploaded on an event, its
  words written, shown, seen on the event's card, opened, Download's address, and Share copying the link; then the
  portal's order, limit and refusals (a PDF, and 503 `flyers_not_ready`), Today's "No flyer yet", and the share sheet with
  the picture and without. `navigator.share` is the test's own, since neither browser has one here. An iPhone's real sheet
  and where it saves a download can only be seen on an iPhone.
- **The podcast** (`e2e/journeys/podcast.spec.js`, step 41): on a phone (`@phone`, also in WebKit), an episode saved in an
  event's Results with one press, Listen to the winners and each challenge's headphones with their names on the board, the
  footer's Podcast link to the section, the episode there, and Remove; then the portal's refusals and 503
  `episodes_not_ready`, an unclaimed first place with no headphones, and the show's links in Editor Mode, down to none. No
  link is followed: they go to other sites.
- **The team's new tasks, on a phone** (`e2e/journeys/staff-tasks.spec.js`, step 42): signed in as staff, `@phone` (also in
  WebKit), each task starts from More, How do I…, a few words typed in its search, and the topic that says how: a flyer
  put up and what it says written, the winners' episode saved, a sponsor given months and a social link changed (both
  as a draft, with the live site as it was), and every question the portal asks staff, each answered both ways: Undo
  all, Mark unpaid, Offer a spot, Publish and Remove a result, Remove the episode, Delete a photo, and Hide or Delete
  one the site uses. The questions only an owner is asked stay with the owner's journeys (step 37's, above).
- **Editor Mode in the 0.6 look** (`e2e/journeys/portal-editor.spec.js` and `portal-look.spec.js`, step 35): `@phone`
  (also in WebKit), "← Portal" on a phone and the portal's places on a computer, every control of the bottom bar on
  the screen without overlapping, the save state in both bars ("Changes not saved yet", then "Saved …"), and "← Portal"
  back to Today; the Publish and Discard sheets, Cancel first and the action last (Publish now the Sun, Discard a Ledge),
  Cancel changing nothing; and Graphite chosen in Look with the portal in Sunrise: the frame loads Graphite's file and
  draws its ground, while Editor Mode keeps Sunrise and loads no other set. Look's published set is "Dusk Live" (it was
  "Dusk Now on the site") and the banner's colour a radio in "Its colour" (it was a select): `portal-look.spec.js` and
  `portal-layout.spec.js` find them so.
- **Reduced transparency** (`e2e/journeys/look.spec.js`, step 36): Playwright's `emulateMedia` has no setting for
  `prefers-reduced-transparency`, so the journey asks Chromium through its DevTools protocol
  (`Emulation.setEmulatedMedia`, with reduced motion sent again beside it). On the home page as a phone shows it, with
  the menu open, the hero's card and the menu's curtain blur while nothing is asked, and nothing blurs once reduced
  transparency is: the card is at Dusk's 92% tint and the curtain at 92% of the well. In the portal, on Today, the same
  holds for the status line and a screen's small header button, and for a window's header, the Undo toast, the door's
  toast and Editor Mode's two bars, each stood in for by an element of its class, since they are only there now and
  then. The stylesheets themselves are held by a unit test, `test/reduced-transparency.test.js` ("Accessibility",
  below).
- **The camera fake** (`e2e/support/camera.js`, step 24). Chromium plays a Y4M file as the camera
  (`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream --use-file-for-fake-video-capture=<file>`):
  `passCamera(code, file)` draws the pass code's QR code with `lib/qr.js` (the modules the pass email's PNG is made of)
  black on white in the middle of each frame, writes the file and answers those flags, and the scanning journey
  launches its own Chromium with them. Headless Chromium on Linux has no `BarcodeDetector`, so the journey exercises
  the vendored decoder, the path an iPhone takes. WebKit has no such fake camera, so scanning runs in Chromium only.
- **The unit tests import the shared rules directly** (step 19): `public/shared/rules.js` and `rich.js` are imported
  as the modules they are, and the window the browser files run in (`pageWindow()` in `test/site-window.js`) has their
  globals set, as a page has. The tests that kept the browser's and the server's copies equal are gone with the second
  copies; every assertion they made about behaviour runs against the one copy. `test/shared.test.js` holds every file in
  `public/shared/` pure and stand-alone, and `test/request.test.js` holds `SCAPI.send` to its retry rules. From step
  24 `public/admin/vendor/` is the one exception to the browser files' rules: it holds the QR decoder as the `qr`
  package published it (ES modules, with its `LICENSE` and `LICENSE-MIT`), and `test/shared.test.js` checks that it
  holds those files and nothing else, and that only `portal-door.js` names it.
- **Find things by role and visible text.** No test ids are added to the site. The only ids tests use are the
  honeypot fields (hidden by design) and, to frame a screenshot or an axe scan, the public page's section ids.
- **Test data** (`test/fixtures/seed.json`): events in 2030, made-up names, `@example.com` addresses. A journey makes
  its own sign-ups with a unique suffix, so it can run again on the same data. Deliverable test addresses use the
  `.local` domain `e2e.sunset-circuit.local`: it is not on the reserved list, so its email reaches the Resend fake,
  and it can never receive real mail. The seed empties the local database first and refuses one that is not on this
  machine; so do the database tests.
- **`.env.test`** (git-ignored, mode 0600) holds the local stack's values under the names the code reads
  (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`), `SC_TEST_DB_URL`, and the owner's and staff
  member's passwords, made fresh on every seed. Never print or commit it.

### The links to other sites (step 42)

`test/outside-links.test.js`, a unit test, reads every address on another site in the default document, the three
templates, `public/` (but `vendor/`) and the seeds. Each is `https`, on a host that `public/shared/social.js` or
`podcast.js` names, and keeps no tracking part. The one link still going to the old site is named in the test (`OLD_SITE`)
and has its line in the roadmap's 1.0 list; another one, or this one gone from the site, fails it. What the team writes is
checked as it is saved, by the same functions.

## The local stack

`supabase/config.toml` is for the local stack only, with public sign-up off in Auth. The CLI version is pinned in
`package.json` (`config.supabase_cli`, 3.6.0) and CI installs that one. The CLI takes each migration's number as its
version: `0001_init.sql` to `0015_signups.sql` apply as they are, as versions 0001 to 0015, and are not renamed.
`scripts/local-stack.mjs` writes `.env.test` from `supabase status -o env --override-name ...`.

**Its ports (step 19).** The stack needs 54321 (the REST API and Auth) and 54322 (the database), from
`supabase/config.toml`. Before it starts, `scripts/local-stack.mjs` checks each is free and, if not, says which is
taken and by what: one of this project's own containers (fine: the stack is up), another container, a program
listening on it, or the local end of a passing connection (then it waits 15 seconds once). If `supabase start` still
fails, it checks the ports again, says what it found, and tries once more. On December 13, 2026, CI on `main` (run
49053661169, the "Start the local Supabase stack" step) failed with `failed to bind host port for
0.0.0.0:54322 ... address already in use` straight after pulling the images, and passed on a re-run: 54322 is inside
Linux's range for the local ends of outgoing connections (32768 to 60999), so a passing connection can hold it for a
moment. `test/local-stack.test.js` covers the check.

## The fakes

No test reaches Resend, PayPal or Vercel Blob. Server side, `scripts/dev-server.mjs` with `SC_FAKES=1` (never in a
deployment) wraps the process's `fetch`: requests to `api.resend.com`, `api-m.sandbox.paypal.com` and Blob's API are
answered by `scripts/fakes.mjs`, Supabase and loopback go through, and every other host fails as a network error
would.

- **Resend** keeps every email (from, to, subject, text, HTML, idempotency key, and from step 24 its attachments:
  file name, content id and the base64 content) and answers the same key with the first id.
- **PayPal** makes orders and captures; an order waits for approval, which says how its capture goes: approved,
  pending or declined. The same `PayPal-Request-Id` answers the first result, so nothing is captured twice.
  From step 50 it takes refunds, whole or in part, and `POST /__fakes/paypal/refunds` says how the next ones go: sent at once,
  on their way, failed, refused with one of PayPal's codes, or answered late. `POST /__fakes/paypal/webhook` changes what it
  says of the webhook: another address, events missing, or none with that ID.
- **The Bitcoin service** (step 51) is a stand-in for the four things `lib/bitcoin/` asks of one, at $100,000 a bitcoin. `POST
  /__fakes/bitcoin` does to an invoice what a person or time would: pay it, pay too little of it, pay late, be seen on its way,
  run out, fail, go back, or have its Lightning code end before its price does; `{ down: true }` takes the service away. It answers with the notifications to send on, none, one or
  two, so that a journey (`wallet()` in `e2e/support/bitcoin.js`) can have one come first, last or twice.
- **Blob** signs uploads, keeps the bytes sent to the presigned URL and answers `head()` truthfully.
- **The clock** (step 48): `POST /__test/settings {"clock":"15:30"}` makes that hour of today the time `GET today` works with, and
  `{"clock":null}` gives it back (`settings({ clock })` in a journey, given back after each). Only that route takes it: the event
  has to be dated today, which `makeNight` in `e2e/support/night.js` sees to.
- **The optimizer** (step 38): `/_vercel/image` on the dev server, with or without the fakes, answers an address that
  `vercel.json`'s `images` allows with the original file, so the screenshots show the same photos, and 400 to any other. A photo on Blob's
  host comes from the Blob fake. `e2e/journeys/photos.spec.js` makes it refuse (402) to see the fallback.
- **The link check** (step 16): `https://ok.links.example/…` answers 200 and `https://missing.links.example/…` 404;
  no name is looked up, and every other address is "could not be checked" (the default document's footer links to
  `sunset-circuit.com` are always "Good to know" in the tests).
- **In the browser** Playwright's `page.route` stands in for the presigned `PUT` to `vercel.com/api/blob`, Blob's
  public host and PayPal's approval page (which sends the browser back to `/pay?paypal=return&token=<order id>`).
- **On or off per test.** `/__test/settings` turns email, PayPal and Blob on or off by setting or removing the same
  environment variables the code reads (fake values). Each is tested both ways; after every test all three are on.
  From step 50 `paypal` can also be `'half'` (no webhook ID, no `SITE_URL`), `'refused'` (keys PayPal does not take) or
  `'live'` (`PAYPAL_ENV=live` against the same stand-in, so that payments are in the record).
  From step 51 `bitcoin` can be `true` (`dev`) or `'live'`. It is off before and after every test, so nothing else sees it.
  From step 12 `{ preview: true }` sets `VERCEL_ENV=preview`, so publishing is refused as on a preview deployment;
  after every test it is off again.
  `{ database: false }` makes every request from the server to Supabase fail as with the database stopped (the stack
  keeps running); after every test it is reachable again.
  From step 34 `{ media_storage_mb: 2 }` sets `MEDIA_STORAGE_MB`, the photo store's size for the meter and the 95% stop;
  after every test it is the size the server started with again.

## Screenshots

`e2e/visual/screens.spec.js` photographs every page and window in `e2e/support/views.js`: the public ones at 390 and
1440, the portal at 390. Pages are taken full length; a window (the sign-up steps, the message, booking, volunteer and
claim forms, the viewer) on its own. The browser clock is fixed at January 10, 2030, before every test event;
motion is reduced, animations and the caret are off, the particle water (`e2e/visual/still.css`) and the videos' own
controls are hidden, so are the fixed header and the phone's bottom bar in a window taken on its own
(`e2e/visual/on-its-own.css`), the ground's still picture, a layer fixed to the screen, lies over the whole of a page taken
full length (`e2e/visual/whole-page.css`, step 45), "Last seen" times are masked, and each waits for the fonts (from `/fonts/v1/` from step 17), every
image and the API placeholders. `toHaveScreenshot` takes stylesheets only as files (`stylePath`).
No pixel may differ beyond rounding (`maxDiffPixels: 0`, `threshold: 0.01`; Playwright's default 0.2 would let a new
shade of a colour pass), in every view: step 19's one-pixel allowance for `editor-publish` at 390 is gone from step 22
(below). The seed pins every time the portal shows, and the media rows' order.

From step 12 Editor Mode's views (`editor-outline`, `editor-fields`, `editor-rich`, `editor-publish` and
`editor-history` at 390 and 1440, `editor-panes` at 1440) are taken as the screen shows them (`screen: true`): its
panes and bar are sized to the screen. The preview's page is left blank in them (the frame is photographed whole in
`editor-panes`), axe leaves the frame out (`exclude`; its pages are checked as themselves), and the versions' times
are pinned to the fixed clock. The portal's views from before step 12 hide the Editor tab through the element's own
style (the portal's CSP refuses the inline styles that `still.css` arrives as), so their screenshots are unchanged.

From step 13 the screenshots also take, from a published version made through the portal's own routes (`siteDoc` in
`views.js`, removed after each view): each 0.2 section's layouts other than its first (`layout-<type>-<layout>`, 10
views), every library type in every layout (`library-<type>-<layout>`, 17), the banner in each colour
(`banner-gold`, `banner-coral`, `banner-night`, the top of the screen), each at 390 and 1440; and the Editor's
`editor-arrange` (390 and 1440), `editor-picker` (1440) and `editor-banner` (390). A view's `only` keeps it to the
screenshots (`'screens'`) or to axe (`'a11y'`). The 42 baselines of the public pages and the portal from before stay
as they were: with the default document the pages are the same pixels. Step 12's Editor views change only where the
Editor gained something ("Arrange the home page", the banner's group, "The first version").

From step 14 the screenshots also take, at 390 and 1440, each new theme's `<theme>-home`, `<theme>-gallery` and
`<theme>-pay-payable` (full length), `<theme>-signup-step-1` and `<theme>-home-everything`; with Start Line,
`water-off-top` (the top of the home page with the particle water off) and `sound-off-reel` (the reel with the sound
off); and the Editor's `editor-look`. A view's `theme` draws it in that theme: `views.js` publishes a version in it
first (`themed()`, and `LOOK` for the views that publish their own). The public baselines from before stay as they
were.

From step 15 the screenshots also take, from a published version that asks questions on all four forms (`Q15` in
`views.js`): `forms-signup-step-1`, `forms-signup-step-2`, `forms-signup-step-4`, `forms-booking`, `forms-volunteer`
and `forms-contact` at 390 and 1440, and `high-contrast-forms-signup-step-2`; in the portal at 390,
`portal-signup-answers` (a sign-up with its answers and the waiver line), `portal-waiver-window` and
`portal-messages-answers`, from a sign-up and a message made through the public routes with their moments and pass code
pinned; and the Editor's `editor-forms` (390 and 1440), `editor-question` and `editor-question-picker` (1440) and
`editor-publish-waiver` (390 and 1440, the sheet waiting for "I have read the new waiver"). Every baseline from before
stays as it was: with no questions the forms add no markup.

From step 16 the screenshots also take the Editor's `editor-help` (390 and 1440: the panel open, with "New to Editor
Mode?" in the outline), `editor-help-topic` (390), `editor-checklist` (390 and 1440: a Check and Good to know) and
`editor-elsewhere` (1440: the staff member's save, pinned to 12:04, told to the owner). Editor Mode's other views leave
the "New to Editor Mode?" card out (as after "Got it"), and the Publish sheet views wait for the checklist to fill in
(`aria-busy`). What changed from before: every Editor view (the outline's "Help: how do I…" and each group's "?"), the
Publish sheet views (`editor-publish`, `editor-publish-waiver`: "Before you publish") and `library-sponsors-row` and
`library-sponsors-grid` (the tiles), and `blue-hour-`, `low-tide-` and `high-contrast-home-everything` (their Sponsors
sections). Every other public baseline is unchanged.

From step 17 a tile drawn from a seed photo loads its 640 px thumbnail (`public/media/thumbs/`), so 50 baselines changed:
`home`, `home-coming-soon`, `viewer`, `gallery`, `fallback`, `layout-records-grid`, `layout-records-carousel`,
`library-text-image-right` and `-left`, `library-photos-three`, `-two` and `-four`, `library-sponsors-row` and `-grid`
and `library-quote-photo` at 390 and 1440, `portal-event-photos` and `portal-media` at 390, and each new theme's
`-home`, `-gallery` and `-home-everything` at both. The fonts come from `/fonts/v1/`, Google's own files: every view
without a photo is unchanged.

Step 20 tried Google's unhinted fonts (in a `/fonts/v2/` folder) against these baselines, with no baseline made again
for them: CI showed 182 of the 182 views compared with a baseline changed, so the pages stayed on `/fonts/v1/` (the
views and pixels are in `perf.md`). The portal's screens that load on demand show
"Opening…" (marked `aria-busy`) until their files have run, so the portal views' wait for no `aria-busy` covers them.

From step 19 a view no longer waits for the network to go quiet (`networkidle`, which Playwright advises against and
which a page that keeps a connection open never reaches): `settle()` in `views.js` waits for what the view needs. The
fonts; every image in the page and in each frame, the lazy ones too once the page has been scrolled through, the
videos' posters and the CSS background images; then every request the page started, for its document, styles,
scripts, images, fonts and API calls, to have answered (`answered()` in `e2e/support/fixtures.js`, which names any
still waiting after 15 seconds). Editor Mode's views are then laid out once more before the picture (`relayPanes` in
`screens.spec.js`, every scroll place put back). At 1440 the panes are `position: sticky` at a fractional top, and
the boxes inside them (the "Help: how do I…" label, the search box's border, the Phone/Tablet/Computer switch, the
frame's top border) came out one pixel apart depending on whether the fonts arrived before or after the Editor first
laid the panes out: on CI, a race between the fonts and `GET /api/admin/site`. Laid out afresh once everything is in,
they are drawn the same way whichever came first.

From step 23 the screenshots also take the portal in its five places (`portal-places` in `views.js`, at 390 with the bar
at the bottom and at 1440 with it under the header, the Editor's tab shown): `portal-today` (owner), `portal-today-staff`,
`portal-today-empty` ("Nothing needs you right now.": the new messages read and Spring Circuit past, both put back
afterwards), `portal-events`, `portal-messages-volunteers`, `portal-more`, `portal-setup`, `portal-payments`,
`portal-search` ("delgado", in the header's box at 1440 and Today's at 390) and `portal-help`. The seed's pass codes
were new on every run, so `portal-search` masked them; from step 25 they are fixed (each sign-up's `pass_code` in
`test/fixtures/seed.json`) and shown. How far off the next event is ("In 156 days") is counted by the
server from its own day, which the browser's fixed clock does not reach: every portal view pins `GET today`'s
`next.days` to the fixed clock's day in New York (`pinDaysAway` in `views.js`), so the date line is photographed whole; from step 48
its `now` (noon) and `today` too, and `GET overview`'s `today`, for the sky and for Events' line.
At phone width the five places are a bar fixed to the screen's bottom, which in a full-length picture would sit at
844 px over the page: `e2e/visual/portal-still.css` draws it once at the end of the page instead, in the room `main`
keeps for it, in every portal picture at 390 (the real screen keeps it fixed). The portal's CSP (`style-src 'self'`)
refuses the `<style>` element `stylePath` makes, so `screens.spec.js` adopts that file as a constructable stylesheet,
which the CSP does not cover. Every
portal view from before changed (the header, and the five places in place of the tabs; `portal-overview` opens Today,
from `#overview`), and so did every Editor view (the five places at 1440; at 390 the bar is hidden and "← Portal" is at
the top). The portal's views from before step 12 still hide the Editor's tab. No public view changed.

From step 24 the screenshots also take event day, as staff, with the five places as step 23's views have them (Events
marked): `portal-door` (the door screen, at 390 and 1440), `portal-door-found` (the Delgado family found by name, owing
$40, with the line that holds the pass code's last four masked until step 25 fixed the seed's codes),
`portal-door-walkup` and `portal-door-waiver` (Add a walk-up's first two steps, filled in: who, and the waiver to read
and sign) and `portal-results-heat` (a heat of three pasted lines put in the rows, one marked, nothing saved, with the
status line saying so). What changed from before: `portal-event-signups`, `portal-email-composer` (the event screen
above it) and `portal-signup-answers` (the card a fraction of a pixel lower), from "Open the door screen" under an
event's numbers; `portal-event-results` (Enter a heat under the add form); and `portal-help` at 390 and 1440 (the four
event-day topics). Every other baseline is unchanged.

From step 25 the screenshots also take sign-ups: `waitlist-form` (a full event's Register, "This event is full", filled
in) and `waitlist-done` ("You're on the list"), at 390 and 1440; and, as the owner at 390, `portal-waitlist` (Sprint
Heat's Waitlist part: one spot offered and two waiting, with five parts, each as wide as its word), `portal-signup-note`
(a sign-up with its team note saved, "Written … by Jordan Saltmarsh.") and `portal-new-event-from` (New event filled
from June Circuit, with a new date put in and the web address following it). The waitlist's entries, the sign-up and its
note are put in with fixed moments and a fixed pass code, and taken away again afterwards; the waitlist's two views on
the site are also taken in each new theme for axe. What changed from before: `portal-event-details` (the box "A new
event like this one" at the end of Details), `portal-signup-answers` (the Team note box in an opened sign-up) and
`portal-waiver-window` (its last row of pixels, the page behind the window, which the Team note box made taller), at
390; `portal-search` and `portal-door-found` (the pass codes shown, no longer masked: the seed's codes are fixed),
`portal-search` at 390 and 1440 and `portal-door-found` at 390; and `portal-help` at 390 and 1440 (the three sign-up
topics). Every other baseline, the public pages' included, is unchanged.

From step 26 the screenshots also take messages and volunteers, as the owner: `portal-message-thread` (a message
read and replied to, with its thread), `portal-reply` (the reply form filled in), `portal-booking-booked` (a booking
request at Booked with its day, time and price, handed to Jordan Saltmarsh), `portal-bookings` (Bookings: two to come
and one past, folded) at 390, and `portal-volunteers` (June Circuit's Volunteers: by role, two confirmed and one
offered) at 390 and 1440. Their messages and replies are put in with fixed moments and taken away again afterwards.
`portal-today-empty` confirms the seed's two volunteer offers while it is taken, and puts them back. What changed from
before: Today's new row, "2 volunteers to confirm" for June Circuit (the seed's two offers), in `portal-today`,
`portal-today-staff` and `portal-search` at 390 and 1440 and `portal-overview` at 390 (the old address, opening Today);
the Mine filter in `portal-messages` at 390 and `portal-messages-volunteers` at 390 and 1440, where each offer also
shows its state (Offered) and role; Reply, Take it and Hand to… on an opened message in `portal-messages-answers`;
Bookings under New event in `portal-events` at 390 and 1440; the four new topics in `portal-help` at 390 and 1440; and
the event's parts with Volunteers in `portal-event-signups`, `portal-event-results`, `portal-event-details`,
`portal-event-photos`, `portal-email-composer`, `portal-signup-note` and `portal-waitlist` at 390. With five parts on a
phone each is as wide as its word, in type a little smaller than before (15 px at 390), and with six (the Waitlist
showing, class `six`, step 25's `five`) smaller still (13 px), so every word stays on one line. Every other baseline,
the public pages' included, is unchanged.

From step 27 the screenshots also take Numbers and Activity, with the five places as step 23's views have them (More
marked): `portal-numbers` (the owner's Numbers for the fall run of `test/fixtures/numbers.mjs` with the spring run laid
over it, how people paid and the returning athletes) and `portal-numbers-table` (the same, with Show as a table) at 390
and 1440, `portal-numbers-staff` (staff's, with no money and no names) at 390 (from step 34 at 1440 too), and
`portal-activity` (ten audit rows pinned to January 9 and 10, 2030, in the seed's two team members' names, with every
other row taken out first) at 390 and 1440. The two events are put in and taken away again; their numbers never move
and the chart does not depend on today. What changed from before: `portal-more` at 390 and 1440 (Numbers, and for
owners Activity, under Payments) and `portal-help` at 390 and 1440 (the two new topics). Every other baseline, the
public pages' included, is unchanged.

From step 28 (0.6's first step) every view belongs to the step of 0.6 that brings it into the new look: the blocks at
the end of `views.js` (`owns(<step>, …)`, from `docs/design/0.6/coverage.md`), in whose order the views run. A step of
0.6 adds its views inside its own block; a view's set views (`graphite-…`, `sunrise-…`, `high-contrast-…`) go with it.
Step 28's first commit laid the CSS out by part and changed no style: on every view at both widths every element's
computed style was compared, old stylesheets against new (no difference in any), and every screenshot passed unchanged
on it. Run in the steps' order, a staff member signs in before `portal-team` is taken, so that view first puts the staff
member back to "Has not signed in yet", as the seed left them. Then the colour sets, the ground and its pattern, the
type, focus and motion tokens came in for both layers, so every baseline was made again (in the image). The views of
Blue Hour and Low Tide are replaced by the same views in Graphite and Sunrise (`graphite-…`, `sunrise-…`); High
contrast's keep their names. The kit page (`/__test/kit?set=<id>`, served with the fakes only) is taken in each set
(`kit-dusk`, `kit-graphite`, `kit-sunrise`, `kit-high-contrast`) at 390 and 1440: every component of the kit, every
variant, size and state. The pattern's layer is fixed to the screen, so a page taken full length showed it where the
screen first stood (from step 45 the still picture lies over the whole page there, `e2e/visual/whole-page.css`). A window or section taken on its own leaves it out (`e2e/visual/on-its-own.css`), as it leaves out
the fixed header and bottom bar: taller than the screen, it moved with each scroll Playwright made, and two pictures in
a row could differ (`volunteer-window` at 390 did, in the first whole run). Counts: 208 baselines changed (every one but
Blue Hour's and Low Tide's), 28 added (the five views of `graphite-…` and the five of `sunrise-…` at both widths, 20,
and the kit's 8) and 20 removed (`blue-hour-…`, `low-tide-…`): 236 in all, 228 before.

From step 36 the screenshots also take the twelve views its walk of the coverage map added
([design/0.6/coverage.md](design/0.6/coverage.md)), each a state no view showed before, in a block of step 36's
own at the end of `views.js`: `home-scrolled` at 390 and 1440 (Book the Circuit with the page scrolled: the header
stuck with its current link, a toast held on the screen, and on a phone the Register bar with the toast above it), and
at 390 `signup-error` (sign-up's first step with the name left out, the error under its field), `crew-full` (a role
that needs no one else, its button Full and off), `board-photos` (the board on an event with a recap video and a
photo), `gallery-banner` (the gallery with the banner on), `portal-sign-in-error` (sign-in sent with both fields
empty), `portal-sign-in-wait` (too many tries), `portal-today-rows` (Today with a row of every kind but the
waitlist's, and "Some things couldn't be checked."), `portal-today-no-event` (nothing needs you and no event is coming
up), `portal-payments-flag` (Payments with a PayPal payment to check), `portal-signup-flag` (that payment's flag on its
sign-up) and `portal-message-claim` (a claim open in Messages, with its link to the results). Two views of earlier
steps changed: `portal-media-unfinished` (390) now photographs the Unfinished uploads box alone, and
`portal-volunteers` (390 and 1440) holds an offer in each state. Counts: 13 baselines added and 3 remade for the walk,
32 remade when Chromium's partial raster went off ("Flaky tests", below), and `portal-sign-in-error` remade for the
error line's words ([look.md](look.md), "Contrast"): 343 baselines in all, 330 before. With the six tests of
`marks.spec.js` the `visual` project runs 349 tests, where it ran 336. No screenshot shows reduced transparency: the
answers for it (step 36, [look.md](look.md), "Glass") changed no baseline.

Step 36's second pull request changed 89 baselines of 54 views (42 at 390, 47 at 1440), added none and removed none:
343 still. Its 44 px touches moved them ([look.md](look.md), "The kit"), between 42 and 1,959 pixels a picture, and no
layout. A cut button under 44 px has its top edge and its left edge a shade apart from before, and a few pixels of its
point, since its path no longer cuts the box's own top: the kit's pages, the footer's "Back to the start line", and the
small cut buttons of the windows, the pay page, the gallery, the portal and Editor Mode. And in Editor Mode's Publish
sheet a link that took a touch area is drawn with greyscale smoothing, like the words around it, where it had LCD
smoothing (1,600 to 1,960 pixels, in each set at both widths). They were remade on CI by the "Update screenshots"
workflow (run 50954451309, at `217b585`), and each is, pixel for pixel, the picture a whole pass in the image on
another machine had drawn before it.

From step 40 the screenshots also take `event-card-flyer` (an event's card with its first flyer) and `flyer-viewer` (the
viewer on two flyers) at 390 and 1440, both in Sunrise at 390, and `portal-flyers` (an event's Flyers) and
`portal-today-flyer` ("No flyer yet") at 390: 8 baselines added, and 4 changed, `portal-event-photos` (the Flyers above the
photos) and `portal-help` (one more topic), each at 390 and 1440. axe and the ASSERT checks see the four at both widths in
all four sets, with nothing added to either known list. The flyers are made up (`e2e/support/flyers.js`), and each view takes
them out again. The browser's clock in a view is fixed and the server's is not, so `portal-today-flyer` gives Today its answer.

From step 41 the screenshots also take `home-podcast` (the Podcast section with three episodes), `home-podcast-none` (the
show's links alone) and `board-episode` (the board with Listen to the winners and a winner's headphones) at 390 and 1440, the
first two in Sunrise at 390, and `portal-results-episode` (an event's winners' episode) at 390: 9 baselines added, and 120
changed. The home page is about 450 px longer, so everything below the board, and the glass over it, stands on another part of
the ground. axe and the ASSERT checks see the four at both widths in all four sets, with nothing added to either known list.
The episodes are made up (`e2e/support/podcast.js`), and each view takes them out again.

0.7's views, in one place: step 37's `portal-alert-*` (14 of the kit's alerts, three with a picture), step 39's
`home-sponsors`, `event-card-sponsors`, `board-sponsors`, `editor-social` and `editor-sponsors`, step 40's four and step
41's four: 27, and 33 baselines with the phone menu's in the other three sets (step 39). Each is read by axe and by the
ASSERT checks in all four sets at both widths; what they measured is in
[design/0.7/README.md](design/0.7/README.md). Step 42 added no view, and no baseline changed or was added: 376.

From step 49 the screenshots, axe and the ASSERT checks also take Payments with a list, with one way of paying, with a receipt open,
empty and not ready (`portal-payments-list`, `-one`, `-receipt`, `-empty`, `-not-ready`) and a sign-up's "How this was paid"
(`portal-signup-paid`), each at 390 and 1440 in the four sets, and the window that records a payment (`portal-payments-record`) at
390, photographed in Dusk and checked in all four. Their events, sign-ups and moments are made for each view and taken away again
(`e2e/support/books.js`). An entry cannot be deleted, not even with its event, so what takes test data away takes its entries too, with
the table's trigger off for that one statement, on the local stack only (`entriesGoneSql` in `scripts/sql.mjs`).

### Playwright's image (step 22, and from step 24 every browser test)

The screenshots are made and compared inside Playwright's own Docker image, `mcr.microsoft.com/playwright:v<version>-noble`,
where `<version>` is the installed `@playwright/test`'s (1.63.0), read from `node_modules/@playwright/test/package.json`
so that an upgrade moves the image with it. `scripts/in-image.mjs` runs them, the same on a laptop as on CI. From step
24 the journeys (`npm run test:e2e`, Chromium and WebKit) and axe (`npm run test:a11y`) run there too: the image
already has Chromium, WebKit and their system libraries, so no CI job installs them. Before, the journeys' job installed
WebKit's and Chromium's libraries from Ubuntu's mirror on every run, and on step 23's first run that took 17 of the
job's 24 minutes. A side effect: WebKit's `@phone` journeys run on any laptop with Docker, with nothing installed.
From step 36 the look's ASSERT checks (`npm run test:look`) run there as well.

- `npm run test:visual` compares; `npm run test:visual:update` makes or updates baselines (`--update-snapshots=changed`).
  Both pass any further arguments to Playwright (`npm run test:visual -- --grep editor`).
- The first run pulls the image (about 1 GB) and adds two things to it (`e2e/image/Dockerfile`): psql, since inside the
  image there is no `docker` for `scripts/sql.mjs` to reach the database through (it uses `psql` with `SC_TEST_DB_URL`
  instead), and DejaVu, the font Ubuntu draws a character with when the page's own fonts lack it (→, ← and ✓): GitHub's
  runner has it and Playwright's image does not, and without it those characters, and the words after them, came out
  differently in 19 views. The image is tagged `suncir01-playwright:<version>-<hash of the Dockerfile>`, so a change to
  either makes a new one. If Playwright publishes no image for the version, it says so plainly and stops.
- **How it reaches the stack and `.env.test`.** The Supabase stack stays on the host. The container shares the host's
  network (`--network host`), so the dev server Playwright starts inside it (https://localhost:3443) and the stack
  (ports 54321 and 54322) meet on `localhost` as they do outside it. The repository is mounted at its own path, so
  `.env.test`, `node_modules`, the baselines and the reports are the same files inside and out. It runs as the user who
  started it (`--user`, with `HOME=/tmp`), so what it writes belongs to them, not root. Only CI's variables, the tests'
  own (`SC_...`), Playwright's (`PW_...`) and the step summary's path go in, by name; nothing else from the host.
- **A laptop and the runner.** The pixels are the same: the browser, its libraries and the fonts all come from the
  image. What differs is around it: on a Mac or Windows, Docker Desktop must have host networking turned on (Settings,
  Resources, Network), and on Apple Silicon the image runs emulated as `linux/amd64` (slower, the same pixels). The
  node_modules installed on the host are used inside (no package needs building). From step 43 it runs `npm run build`
  first and the browsers get `dist/` (`SC_BUILT=1`), so what is tested is what ships. From step 24 the journeys and axe
  run in the image as well; only the database tests and the unit tests run on the host.
- **Baselines are made in the image, on a laptop or on CI, never outside it.** On a laptop: `npm run test:visual:update`,
  then commit what changed. Or run the "Update screenshots" workflow on the branch (Actions tab, or
  `gh api -X POST repos/aqua-019/SunCir01/actions/workflows/update-screenshots.yml/dispatches -f ref=<branch>`), or add
  the label `update-screenshots` to the branch's pull request (it takes the label off when done); it runs the same
  command in the same image, commits them to that branch with `[skip ci]` and starts CI on the branch once (see "One
  run per commit"). It refuses to run on main. GitHub offers Run workflow only for a workflow that is on main; the
  label works before that too.
- **A pull request that changes a screenshot says which one and why.** They show only test data.

Step 22 made every baseline again once, in the image, and compared each with the one before: the summary is in the
pull request. With DejaVu in the image, 178 of the 182 files came out byte for byte the same as the runner's. Four
changed, each only at the edge of a letter or a shape. `editor-publish` at 390 and `editor-publish-waiver` at 1440
had old baselines holding fringe pixels left behind by an earlier paint (below). The sign-up window's step 1 at 1440
in Blue Hour and Low Tide differs by 1 or 2 levels of 255 on the anti-aliased inner corners of the name fields: within
the comparison's threshold, so either picture passes, and most likely the CPU (Skia chooses its drawing code by the
processor's features), though that is not established.

**The Publish sheet's pixel (step 22).** From step 19 `editor-publish` at 390 could differ by one pixel, thought to
depend on the machine a CI job landed on. Run eight times on one machine, it came out one way twice and the other six
times, so it was a race, not the machine. The sheet opens at once and "Before you publish" fills in as the photos, the
events and the link check arrive, which moves "What goes live" 9 pixels down. When Chromium painted a frame before
that, the edge pixel of the "W"'s colour fringe, one pixel outside the letter, stayed where the letter had been (x 20,
y 304), and the new one was not drawn (y 313). The old baseline was one of those frames. `relayPanes` in
`screens.spec.js` now lays an open sheet out afresh too, as it does the panes, so it is drawn whole once everything is
in: eight runs out of eight came out the same, and the allowance (`runnerPixels`) is gone.

**An event's glass (step 33).** An event's header buttons and its parts' tabs, Scan a pass and the walk-up sheet's corner
became glass in step 33, and some runs drew their letters a pixel apart (5 to 865 pixels; the layout itself was the
same every time). `relayScreen33` in step 33's block of `e2e/support/views.js` now lays the screen out afresh once
everything is in, keeping the focus and the parts' row where they were, and leaves the page at its top. Step 34's
`portal-email-composer` opens over an event's screen and scrolls itself into view. It now settles and is laid out
afresh too. What it opens and checks is unchanged. Each of step 33's views came out the same four runs out of four,
and the composer five separate runs out of five.
The walk-up sheet was a different case. Under load (CI's runner, or six workers here) its round top corners came out a
few pixels different in each attempt (5 to 130). The cause was the kit's inset highlight (`--depth-raised` starts with
one) on a sheet 750 pixels tall; the sheet now has the raised shadow and its glass edge without it. Under the same load
that is 12 runs out of 12, and `portal-door-walkup` and `portal-door-waiver` came out the same 24 out of 24 with one
worker, as CI runs them.

**Email's views (step 34).** The Email screen's views make their messages through the API, the way the composer does,
then pin their times. A message's recipients are listed by when each was made, then by a random id, and a batch takes
them in a random order, so the order and the address the fakes failed changed from run to run. Step 34's block now makes
each recipient a second after the one before in the order of their addresses (the screen shows the minute) and moves
the one failure to the second address; `portal-email-detail` came out the same three runs out of three. A message's
sending view stretches the wait between batches (`page.route` on `email/continue`) so the picture is taken mid-way.

## Accessibility

`e2e/a11y/axe.spec.js` runs axe on the same pages and windows at the same widths. The gate: no serious or critical
problem that `e2e/a11y/known.json` does not list (one entry per rule and place, with what it is). A problem passes only
when its rule has an entry at that place and covers no more elements than the entry says.

From step 21 `known.json`'s `problems` is empty: step 21 fixed the nine there since step 10 (the results tables'
scrollers, the hero board's and the sign-up review's lists, and two portal buttons whose names did not start with their
words). So a serious or critical problem now fails CI wherever it appears, in every view and theme. The spec still reads
the file (`test/a11y.test.js` checks both): an entry may be added only as a decision to live with a problem for now,
with the step that removes it. `e2e/journeys/public-a11y.spec.js` checks the public fixes in the browser (the scrollers
take focus with the page's focus ring and scroll by key, each `dl` holds only its pairs, and the review's Change
buttons still work), and the portal names in the Details form.

From step 13 `home-everything` (axe only, 390 and 1440) is the home page with every library type, layouts other than
the first, sections shown on one device and the banner on. It is held to the home page's own entries (`known:
'home'`), so nothing was added to `known.json` for it.

From step 14 every public view axe checks is checked again in each new theme (`<theme>-<view>`, 20 views each, at 390
and 1440), held to that view's own entries, with one rule more: no `color-contrast` problem at all, whatever its
impact, known or not. Nothing was added to `known.json` for them.

From step 15 axe checks the same step 15 views, each held to its form's own entries (`known`: `signup-step-1`,
`booking-window` and the rest), and High contrast's sign-up step 2 with the theme rule. They were not repeated in
every theme until step 36 (below). Nothing was added to `known.json` for them.

From step 16 axe checks the help panel (`editor-help`, `editor-help-topic`), the checklist (`editor-checklist`) and the
line (`editor-elsewhere`). The help's search has a label, each topic is a heading, and the checklist's kinds are headings
with their counts. Nothing was added to `known.json` for them.

From step 23 axe checks the ten views of the portal in five places at 390 and 1440. Messages' link is named "Messages, 3
new" with the number shown beside the word, and Mark it past is named "Mark it past: <event>", so each name starts
with its visible words. Nothing was added to `known.json` for them.

From step 24 axe checks the door screen (`portal-door` at 390 and 1440), a sign-up found on it (`portal-door-found`), the
walk-up form's first two steps (`portal-door-walkup`, `portal-door-waiver`) and a pasted heat of results
(`portal-results-heat`), in Playwright's image like every other axe run. The door's buttons are named by their words
("Paid, check in, paid by Cash", "Undo check-in for <name>"), its status line is a `status` region, and each walk-up
step's heading takes the focus. Nothing was added to `known.json` for them.

From step 25 axe checks the waitlist window and its done window (`waitlist-form`, `waitlist-done` at 390 and 1440), the
Waitlist part (`portal-waitlist`), a sign-up's team note (`portal-signup-note`) and New event made from an earlier one
(`portal-new-event-from`). The window's people counts are labelled selects described by their hint, each entry's
checkbox is named "Pick <name> to offer a spot", and the toast with Undo is a `status` region. Nothing was added to
`known.json` for them.

From step 26 axe checks a message with its thread (`portal-message-thread`), the reply form (`portal-reply`), a booking
at Booked (`portal-booking-booked`), Bookings (`portal-bookings`) and an event's Volunteers (`portal-volunteers`, at
390 and 1440). The thread is a list named "The thread", the reply form is a form named "Reply to <name>", each stage
and each volunteer state is a radio in a named group, and Hand to… is a labelled select. Nothing was added to
`known.json` for them.

From step 27 axe checks Numbers for the owner (`portal-numbers`, and `portal-numbers-table` with the table shown, at 390
and 1440), Numbers for staff (`portal-numbers-staff` at 390, and from step 34 at 1440) and Activity
(`portal-activity` at 390 and 1440). The chart is hidden from screen readers, which read the same numbers in the
tables under it, named "<event>: sign-ups per day" (always there, shown by Show as a table); the tiles are a named
group, and Activity's filters labelled selects. Nothing was added to `known.json` for them.

From step 28 axe checks every view in each of the four colour sets: the public views in the site's set, as step 14's
themes were (`graphite-…`, `sunrise-…`, `high-contrast-…`, a published version in that set), and every view of the
portal and of Editor Mode in the portal's own set, chosen on the browser before the page opens (`sc-portal-set`, the
same names; Editor Mode's preview frame is left out, as before). The set views that are not screenshots are axe only.
No `color-contrast` problem is allowed in any view or set, Dusk's included, whatever its impact. The kit page is
checked in each set. Nothing was added to `known.json`. That is 538 checks (286 before), about 30 minutes on one
worker in the image, and three shards on CI. The first run found one problem: the pay page's total, in `--gold` on
Sunrise's card (Sunrise's gold is for fills only), which now takes `--num`, as tokens.md gives big numbers.

From step 35 the screenshots also take Editor Mode's `editor-sharing` (the share picture chosen, the search result and
the shared card), `editor-media` (Photos and video), `editor-conflict` (the staff member's save, pinned to 12:04, met by
the owner's: the sheet on its own) and `editor-find` ("sunset" found), each at 390 and 1440, and `editor-outline` and
`editor-publish` in Graphite, Sunrise and High contrast at 390 and 1440 (`shotInSet`: the portal's own set; the frame
is blank in them). `editor-panes` checks that the frame loads no set's file, so it shows the site in Dusk whatever the
portal's colours. Every editor view is remade (the 0.6 look), and axe checks the four new views in each portal set.

From step 36 axe checks the twelve views its walk of the coverage map added ("Screenshots", above), each in all four
sets, and 27 set views the earlier steps had left out, for axe only: the hero with the water off (`water-off-top`),
the forms' questions (`forms-signup-step-1`, `-2` and `-4`, `forms-booking`, `forms-volunteer` and `forms-contact`)
and the shared preview's bar (`preview-banner`) in Graphite, Sunrise and High contrast (High contrast's sign-up step 2
was there already), and Records to beat as a carousel (`layout-records-carousel`) in all four. That is 1,046 checks
(940 before), 52 more for the new views and 54 for the set views; `views.js` holds 637 views (562 before). The first
run of the new checks found one problem: `color-contrast` on sign-in's error line in Sunrise
(`sunrise-portal-sign-in-error` at 390), whose words now lean toward the ink ([look.md](look.md), "Contrast"). Nothing
was added to `known.json`.

**Reduced transparency (step 36).** axe does not see it, and no screenshot shows it: Playwright's `emulateMedia` has no
setting for `prefers-reduced-transparency`. A unit test holds it in the stylesheets themselves,
`test/reduced-transparency.test.js`: in every stylesheet under `public/` (the packages in `vendor/` apart) and every
template, each rule that blurs what is behind it must be answered after it, selector for selector, under
`@media (prefers-reduced-transparency:reduce)` and under `@supports not` for `backdrop-filter`, with the 92% tint and,
under the first, no blur in either spelling. It fails on an answer that comes before its rule or names a less exact
selector, which is how six rules still blurred until step 36 ([look.md](look.md), "Glass"). One journey shows it in
Chromium ("Reduced transparency" in the list of journeys, above).

## The ASSERT checks (step 36)

The design pack's contract for the look is sixteen ASSERT lines ([design/0.6/SP-06.md](design/0.6/SP-06.md)); step 47
added a seventeenth, and step 52 four more, which hold what 0.8 promised ([design/0.8/step-52.md](design/0.8/step-52.md)). From
step 36 each is a check. Most are read in a browser on every view, by the part `look`. The rest are held by unit
tests: ASSERT 3, 15 and 16 from the stylesheets' own text, which no page shows, and ASSERT 5, contrast, by holding
axe's gate in place. The verdicts are in SP-06's MEASURE block.

```bash
npm run test:look                            # every check, inside Playwright's image
npm run check -- look --shard=3/10           # the third of CI's ten shards
npm run check -- look --grep "gallery at"    # the tests whose name holds these words
```

`look` is a Playwright project (`e2e/look/`), the last part of `npm run check` and the last of CI's jobs ("ASSERT
checks", ten shards today). `e2e/look/asserts.spec.js` holds one test a view and width, named `<view> at <width>`,
over the views axe opens (every view of `e2e/support/views.js` but the ones that are screenshots only), so each page,
window and state is read in each of the four colour sets.

**What one test does.** It opens the view as every browser test opens it, under reduced motion, and reads the page
once for the ASSERTs about size, glass, colour and what is built (1, 2, 4, 6, 8, 10, 11, 12 and 13). Then it puts
motion back for the stylesheets and reads again, for the curves (7) and for what never ends (14). A view that is a
whole page is walked from top to bottom; a window, a part of the page or a place it was scrolled to is read where it
stands. No screenshot is compared and nothing stills the page: the checks read it as a visitor's browser draws it.
Before each reading (as the page opened, at each stop of the walk, and back where it began) the page is given two frames,
for a scroll's own listeners and observers to run, then half a second at most for the transitions running there to end
(step 39). Read sooner, the phone's Register bar was once counted as a fifth layer behind `photo-privacy-window`, and
the header still had its scrolled look. Only what ASSERT 8 asks, whether anything runs where nothing may, is read first.
`in-page.js` is what runs in the page, and it only reads and measures. `verdicts.js` turns a reading into findings,
one pure function an ASSERT, so `test/look-asserts.test.js` holds every verdict with made-up readings and no browser.

**Which ASSERT is read where.** "The loop" is the test of each view and width.

| ASSERT | What it holds | Read by |
|---|---|---|
| 1 | Glass on controls only: panels, cards, tables and lists stay opaque | The loop: everything that blurs what is behind it is on the list `GLASS` in `verdicts.js` ([look.md](look.md), "Glass") |
| 2 | One accent-filled control | The loop: among the controls a pointer can reach on the screen at each place, and in each open window on its own |
| 3 | Every colour token as `oklch()` with a role name | A unit test, `test/look-tokens.test.js`: the role and the twin in a comment beside each colour token ([look.md](look.md), "The tokens") |
| 4 | No state by colour alone | The loop: a chip has a word or a sign, a bar has words, a chart's lines differ by more than colour, a chosen item by more than the colour of its words. For a person's eye, the greyscale pictures (`SC_LOOK_GREY`, below) |
| 5 | Body, label and caption text at 4.5:1 or more | axe measures it, on these same views ("Accessibility", above); a unit test in `test/look-asserts.test.js` holds axe's gate on `color-contrast` in place |
| 6 | Three glass layers at once, at most | The loop, by layer (below) |
| 7 | The two springs are the only curves | The loop, as each view computes its transitions and animations, with three exceptions by name: the sheen, a busy button's ring and the radio's wave bars ([look.md](look.md), "Motion"); and `test/look-motion.test.js`, in the stylesheets' own text |
| 8 | Nothing moves under reduced motion | The loop: no animation runs and no sheen is built. Beside it: under reduced motion the water draws its still frame and no frame after it, at 390 and 1440; and with Motion off, the site's own switch, nothing runs and no sheen is built on the home page, the gallery, the pay page and the kit, and the water stands still. From step 45 neither makes a canvas for the drift: the ground is its still picture |
| 9 | A press shows within 150 ms | Beside the loop: a press on each kind of control the kit has, on the kit page, with motion on; and `test/look-motion.test.js`: each kind that presses has its `lk-down` rule (`:active` until step 47) |
| 10 | No saturated fill on a navigation link | The loop |
| 11 | Every target takes a touch of 44 by 44 px | The loop, by a true hit test (below) |
| 12 | Shape by rank | The loop ([look.md](look.md), "The kit") |
| 13 | Two separate glass controls 8 px apart or more | The loop |
| 14 | One set-piece, the particle water | The loop: nothing runs for ever but the sheen, a busy button's ring and the radio's wave bars. Beside it, the canvases, with motion on: the water draws on and no other canvas does on the home page, the drift alone does on the gallery and the pay page (step 45), and none does on Today and the kit |
| 15 | No two sets share both ground and accent | A unit test in `test/look-asserts.test.js`, from the sets' own stylesheets |
| 16 | Hover and pressed tints mixed from the base with `color-mix()` | A unit test, `test/look-motion.test.js` |
| 17 | Every control changes something visible while it is pressed (step 47) | The loop: each control of the view is pressed and lost again, as a scroll would take it, and what it draws is read before, during and after ([look.md](look.md), "The press"). One that is disabled or busy may not go down |
| 18 | Every colour a word has is held on both sides of every ground, in every set (step 52) | A unit test, `test/site-themes.test.js`: it reads each `color:` of each stylesheet, and each has its pairs (a fill's lighter top and its foot, the glass over the lightest thing behind it) or a line in `NO_PAIR` saying why it needs none |
| 19 | One particle field draws at a time, and none when it should be still (step 52) | Beside the loop, with motion on: the hero's field, then the drift, and neither in a hidden tab, in High contrast (the hero's too) or with Particle water off, whose ground has no still picture either. An open window, Pause and twenty seconds of stillness are `e2e/journeys/drift.spec.js`'s; Motion off and reduced motion are ASSERT 8's |
| 20 | One page change at a time, and none with motion off (step 52) | A unit test, `test/look-motion.test.js`: one function starts them, it ends the one under way first and asks whether anything may move, and none is over 460 ms. That it happens so is `e2e/journeys/portal-places.spec.js`'s |
| 21 | Nothing behind a word is brighter than it can be read on (step 52) | `e2e/look/field.spec.js`, on the drawn page: with the field and the evening's grounds behind it, every word on the bare ground has 4.5:1, or 3:1 from 24 px, and loses no more than .3 to the field |

**The words over the particles** (step 45) are checked twice. The loop asks of every view, in the page
(`e2e/look/words-over-field.js`), that a word on the bare ground has a quiet patch under it, that no part with a fill has
one or keeps its edge, that no patch's edge is painted over the words before it, and that a big number clipped to its digits
has the fill and no colour of its own under it; a canary makes each fault on the home page. `e2e/look/field.spec.js` reads the drawn page: the home page,
the gallery and the pay page in Dusk, Graphite and Sunrise, once with the ground's picture and once without, and fails where a
word loses more than .3 of its contrast or has too little left (ASSERT 21). The still picture is read at 390 and 1440, the moving field at 390 only: in software
a window of 1440 draws too slowly to read.

**Reading a failure.** A test holds one soft expectation an ASSERT, so one failure names every ASSERT that found
something on that view, and each finding is one line of the test's error:

```
ASSERT <n> · <view> · <set> · <width> · <element> · <measured>
```

The view is its name in `e2e/support/views.js`, the set its colour set, the width 390 or 1440. The element is given by
its tag, its id and its classes (less the ones that only say how the page stands at that moment, such as the header's
`stuck`: `PASSING` in `verdicts.js`), and `<measured>` is what the check read there, in words, with its numbers.

A test of the loop also prints two kinds of line to standard output, so that a job's log can be read with grep alone,
without its artifacts:

```
look-reading <view> at <width> {…}
look-known ASSERT <n> · <view> · <set> · <width> · <element> · <measured>
```

`look-reading` comes once as each test ends, passed or failed: what each ASSERT measured on that visit, as compact
JSON, counts and extremes only (ASSERT 6's layers and its glass elements, the most accent-filled controls at once, the
targets and the smallest of them). `look-known` comes once for each finding the known list covers, and reads as its
failure would. Every test also attaches `look.json` to its report: the whole reading, the findings, what the known
list covered and what each ASSERT measured at most.

CI runs a failed test once more, to tell a slip from a fault. From step 39 the retry opens the view and reads it again
(before, it gave the first attempt's findings back): a fault fails both attempts, and a slip passes the second and is
named as flaky.

**The known list.** `e2e/look/known.json` holds the findings the checks still make, each with its measured value and
its reason. It is the look's own list: axe's (`e2e/a11y/known.json`, "Accessibility", above) stays empty. An entry is
`{ assert, view | file, sets?, widths?, element?, most?, measured, reason }`:

- `assert`: the ASSERT's number;
- `view`: a view by its name, or a pattern with `*`. A view of another colour set answers to its name without the set
  too (`graphite-home` is `home`). In its place, `file`: a path from the repository's root, for a finding of a unit
  test that reads the stylesheets (ASSERT 3, 7, 9 and 16). The browser checks pass over an entry with a file;
- `sets` and `widths`: the colour sets and the widths the entry holds for, all of them when left out;
- `element`: a part of the element as the failure prints it, or a pattern with `*`;
- `most`: for an ASSERT that counts, the most the entry may cover on one view at one width;
- `measured`: the value the check read when the entry was written, in words (`"40 px high (44 needed)"`);
- `reason`: a sentence or more.

A finding the list covers is not skipped. It is still read, recorded in `look.json`, said in an annotation on the test
and printed as its `look-known` line; only a finding the list does not cover fails. `test/look-asserts.test.js` holds
the list's shape, so an entry that names no view, or has no measured value or no reason, fails the unit tests.

**It is empty from step 44**, and stays empty: a finding is mended, or the check is taught what is allowed, by name and
with its reason in [look.md](look.md). What each of its last 36 entries became is in
[design/0.8/step-44.md](design/0.8/step-44.md), "The known faults".

How it was made: step 36 made the list from its first full runs on CI. Step 37 fixed seven common causes of what was on it
([design/0.7/step-37.md](design/0.7/step-37.md)) and made it again from its own CI run; what was left stayed there until step 44.
It had one entry for each ASSERT and item (the element a finding names, without
its words), with a view of `*`, the worst value read, how many findings the run had of it, and one reason for all.
`scripts/look-known.mjs` writes them from the ten jobs' logs (and takes a later run's logs beside the first's, to leave
out what is fixed since: its header says how). The entries with a `file` are the unit tests' own, each with its reason.
A view a later step adds passes with nothing added to the list, and no check is changed to make a view pass.

**How three of them measure**, where the number may surprise:

- **ASSERT 6 counts layers, not elements** (Aqua's rulings of December 21 and 22, 2026:
  [design/0.6/folds.md](design/0.6/folds.md)). A bar or dock is one layer, with what it holds. A window or sheet is
  one, with its header, its scrim and the glass inside it. A toast is one, with its button. And the page's own glass
  controls, all together, are one. Three at most may be drawn at once, at each place the page is scrolled to. The
  water's Pause on the home page (`#meter`) is an icon button of the page's own glass. The count of glass elements is recorded with each reading, and never fails.
- **ASSERT 11 is a true hit test.** The check does not read a control's box. From a point the control answers at, it
  asks the browser how far left, right, up and down a pointer still lands on the control, up to 44 px each way; what
  the control's `::before` and `::after` add, and its label, count as the control. So a small icon with a 44 px touch
  around it passes, and a 44 px box that something else covers in part does not. A `clip-path` cuts the touch with the
  paint. Half a pixel is allowed where the touch ends anywhere but the control's own edge or its label's, since the
  browser snaps a clip, and a rounded shape, to whole pixels. Step 37 corrected two of its readings. A control with a
  `clip-path` whose touch ended anywhere but at its own edge read as `NaN` px high (every cut button under 44 px): it
  now reads the edge where the touch ends, and those buttons take their 44 px. And a control that stood partly under a
  bar that stays put (fixed or sticky) read shorter than its own box: a control with such a bar inside the touch's
  reach is now brought to the middle of the screen first, as one near the screen's edge always was. A canary holds each.
- **ASSERT 4 and what draws nothing.** Among what can tell a chosen link from its neighbour is a `::before` or an
  `::after`, and from step 37 only one that draws something: words, a fill, a picture, a border or a shadow. Before, the
  size of a touch area counted, so a chosen link passed where its neighbour was of another width. A canary holds it.
- **ASSERT 14's home page** is opened by its address, at 390, with the page's own clock, and not as its view. The view
  fixes the clock, and under a fixed clock a page is given a frame every 16 ms whether or not its last one was drawn:
  the image's software WebGL cannot keep up with the water at that pace. The check counts what each canvas draws: the
  water's count goes on rising, and no other canvas's does.

**Three switches**, each an environment variable set to `1` (`scripts/in-image.mjs` passes them into the image):

| Switch | What it adds | Written to |
|---|---|---|
| `SC_LOOK_RECORD` | Each test's `look.json`, as a file too | `test-results/look-found/<view>-<width>.json` |
| `SC_LOOK_COVERAGE` | Which CSS rules of every stylesheet the visit used (Chromium's CSS coverage). `node scripts/look-coverage.mjs [folder] [--json]` merges a folder of these with the stylesheets on disk and lists each rule no view used, by file and line. The list says where to look, not what to delete: a rule for a hover, a focus, a press or a state no view shows is listed though it is alive | `test-results/look-coverage/<view>-<width>.json` |
| `SC_LOOK_GREY` | The greyscale pictures, for a person to judge ASSERT 4 by eye: an event's sign-ups, the door, Numbers and the results board, each in the four sets, drawn without colour. ASSERT 4's verdict stays the loop's: these fail only when a picture cannot be taken or is not grey | `test-results/look-grey/` |

CI's job sets `SC_LOOK_RECORD` and `SC_LOOK_COVERAGE`, so the artifact of a shard that failed holds each view's
reading and recording by the view's name. It sets `SC_LOOK_GREY` too, and the greyscale pictures go up as an artifact
of their own on every run, passed or failed.

**The canaries.** A check that cannot fail shows nothing, so each ASSERT a browser reads has a canary
(`e2e/look/canaries.js`), run with the rest. On the kit page it marks the elements it will change, reads them, makes
the fault on purpose through the DOM (glass on a panel, a second accent-filled control, a fourth glass layer, a curve
that is no spring, a touch cut back to its 40 px box, and so on) and reads again: the finding has to be new, and has
to name the marked element. A new check needs a canary of its own, and a new verdict its made-up readings in
`test/look-asserts.test.js`.

## Flaky tests (step 22)

A test that fails and then passes on its retry (CI retries once, `retries: 1`) leaves the run green, so it is named:
`e2e/support/flaky-reporter.js`, beside Playwright's own reporters, writes a table to the job's summary page
(`$GITHUB_STEP_SUMMARY`) with each such test's project, file and line, and title, prints a GitHub warning for each, which
shows on the pull request, and says it on the console locally too. It also writes `flaky.json` in the run's results
folder, and CI then uploads that job's reports, scrubbed, even though the job passed: the failed first attempt's
screenshot and diff are in them, and, for WebKit, its trace (the `webkit` project keeps a failed first attempt's trace
on CI, `retain-on-first-failure`: 14 tests, so it costs little). Nothing is written when no test was flaky. A flaky
test is fixed at its cause, not with a longer timeout or a looser comparison.

The flaky tests from step 17 to step 21 (every first attempt and re-run read) and the two step 36 found, and what
became of each:

| Test | How often | Cause | Fix |
|---|---|---|---|
| `editor-publish` at 390 (visual) | Four runs from step 17: passed on its retry once (step 17's first run); failed both attempts, then passed on a re-run, three times (`main` at 3950eb4, steps 18 and 19). Step 16 had it once too | A paint race in the Publish sheet (above), not the machine | The sheet laid out afresh before the picture, a new baseline, the allowance gone (step 22) |
| `editor-outline` at 1440 (visual) | Once, passed on its retry (step 18) | `networkidle` timing out in `settle()` | Step 19 (`settle()` waits for what the view needs); none since |
| `editor-elsewhere` at 1440 (visual) | Failed both attempts in step 19's runs | Not flaky: step 19's `relayPanes` changed it by 4,856 pixels, and its new baseline came with the bot's commit | Its new baseline; none since |
| `portal-layout.spec.js:190` (WebKit) | Once, passed on its retry (step 20) | Not found. `page.goto('/')` fails with "WebKit encountered an internal error". In Playwright's image it failed in 2 of the first 10 runs, then in none of 103 more: with traces on, under CPU load, and with a preview-frame navigation, a frame reload and a fetch forced to overlap the `goto` | Not fixed. The flaky table names it, and the reports go up with the failed attempt's WebKit trace, to start from next time |
| `graphite-`, `sunrise-` and `high-contrast-home-everything` at 390 (visual) | Passed only on its retry on `main` at 8a9caec (high contrast); in step 30's runs, about half the time (graphite and sunrise) | One tile, the photo sets' a20 thumbnail, came out one of two ways, every pixel a little off (decoding, a mean of 0.4 in 255); no other tile did. Laying the page out again, `decode()` on every image, a second pass through the page and synchronous decoding did not change it | Step 30: home-everything's photo sets show c31 where they showed a20; the same in ten runs out of ten, then 24 out of 24 |
| Whole-page pictures with rounded corners (visual): `high-contrast-home-everything` at 390, `high-contrast-home` and `portal-event-photos` at 1440 (each failed both attempts), `portal-numbers`, `portal-signup-note` and `volunteer-window` at 1440 (each passed on its retry), `portal-team` at 390 | The Screenshots job failed on `main` at f17a967 and c3480b9, on code that had passed on its pull request. In the image on unchanged `main` at 6528adb, 1 of 336 (`portal-team` at 390, 7 pixels on two boxes' left corners); with four busy processes beside it, that view failed 4 times in 30 | Chromium's partial raster. While it takes a full-page picture Chromium lays the page out at another size and back, then paints the words again; with partial raster it redraws only the box around them in each tile, unless a frame was painted in between (a busy machine), when it redraws the tile whole. A rounded corner cut by that box's edge comes out a few levels apart from one drawn whole, so a picture depended on timing, and a baseline could hold either | Step 36: the `visual` project starts Chromium with `--disable-partial-raster` (`playwright.config.js`), so a tile is always drawn whole, and the 32 baselines that then differed were remade in the image. With it off, the same view under the same load passed 30 times in 30. One picture, `portal-events` at 1440, differed once (558 pixels) in the one whole pass made with it off; that was not looked into. And `volunteer-window` at 1440 needed its retry again at `5bd0994` (128 pixels on its first attempt, as at `f17a967`), with partial raster already off: partial raster was not the whole of its cause. It is noted and not chased, by Aqua's word |
| `portal-editor.spec.js:329`, "@phone the top bar and the bar at the bottom" (WebKit) | Failed its first attempt and passed its retry in four runs in a row: `00abee4`, `6528adb`, `5bd0994` and `6f8a7a1` | The test's wait, not Editor Mode. `openEditor` waited for the outline's search box, and below 1024 px `editor.css` hides the outline as soon as a group is drawn, which is when the site's words arrive: the box could be found only in the 0.1 to 0.25 s between the two. Unchanged, the test passed 6 times in 6 in the image; with the look made 400 ms later, or Editor Mode's files 300 to 750 ms late, the box was missed 9 times in 10, with Editor Mode open and the group's fields drawn each time. CI's own trace could not be read | Step 36: `openEditor` waits for the bar's Publish button, which every view keeps on the screen, as the layout, look and forms journeys do. No timeout and no product code changed |
| `editor-social` at 390 (visual) | Passed only on its retry, 22,844 pixels, on `main` at steps 38, 39, 40 and 41 and in #44's and #46's runs | Two causes. The font: #44 found it and centred the picture's line by what is drawn, and it went on. The bar: a change says "Unsaved changes" at once and counts itself a quarter of a second later (`drawBarSoon`), and with "1 change" the bar is drawn anew over the picture. A first try taken in between had no count | Step 42: the view waits for the bar's "1 change", with Undo on, before its picture (`counted`), and so does `editor-conflict`, the only other view that changes something by hand. Nothing in the Editor changed |
| `volunteer-window` at 390 (79 pixels) and `forms-volunteer` at 1440 (128 pixels) (visual) | Passed only on their retry: `volunteer-window` in #44's, step 39's and #46's runs, `forms-volunteer` in #44's | The picture, not the page, and not the font. A sheet taller than the screen is photographed with the window made taller, and Chromium, on a busy machine, moves the row of dates (it has a `backdrop-filter`) without painting it again: the chosen tab comes out 1 pixel off. With the processor slowed four times, both came out wrong in every run (4 of 4 and 3 of 3), by exactly CI's 79 and 128 pixels; the row on the screen was right each time, and with its `backdrop-filter` off it never happened. With the fonts 0.3 to 3 seconds late, or `/api/events` 1.5 seconds late, the row was the same to the pixel, so a visitor on a slow connection never sees it | Step 42: when the window is resized for the picture of a sheet, every row of tabs is laid out again (`relaySegs`, `e2e/visual/screens.spec.js`). Slowed as before, 4 of 4 and 3 of 3 matched the baselines, which did not change. The site needed nothing |
| `sunrise-portal-payments-receipt` at 1440 (810 pixels) (visual) | Passed only on its retry in step 51's first run (51635834254). Here, 1 try in 50, and 6 in 30 with every processor kept busy, by the same 810 pixels | The picture, not the page: what step 42 found in the row of dates. A full-page picture makes the window taller, and Chromium, on a busy machine, moves the glass buttons (Refresh, Download and the "?" have a `backdrop-filter`) without painting them again, so they come out a pixel narrower | Step 51: Payments' views lay their glass buttons out again when the window is resized (`relayGlass51`, called by `relay49`, `e2e/support/views.js`). As busy as before, 30 of 30 matched the baseline, which did not change. The site needed nothing |
| `photo-privacy-window` at 390 (10,696 pixels) and at 1440 (20,532) (visual) | Step 49's run 51490265555: failed both attempts at 390, passed on its retry at 1440 | The picture, not the page, and older than step 49: on main it failed 6 of 12 times at 1440. The sign-up behind shows through this window's glass, and Playwright, scrolling to the photo box to untick it, left it at one of two places (273 px down, or 23). The view now scrolls it to its end before the picture: 24 of 24. The 1440 baseline was made again, 9 levels of 255 apart at most |

**Keep-alive (step 25).** Step 24's local run saw a request from a journey reset: `scripts/dev-server.mjs` closed an idle
connection after Node's default 5 seconds, the same time Node's own client (`https.globalAgent`, which Playwright's
`request` fixture uses) keeps one idle for reuse, so a request could go out on a connection just as the server closed
it. The server now keeps an idle connection 65 seconds (`KEEP_ALIVE_MS`, with `headersTimeout` a second above it) and
says so in its `Keep-Alive` header, so the client always lets go first. `test/dev-server.test.js` holds it: the
settings, the header, and a connection left idle past 5 seconds and used again.

## CI

From step 22 the suites run side by side, each job on its own runner, with its own local stack and seed, and each job
runs one part of `npm run check`, the command a laptop runs:

| Job | Runs | Run 49571008065 | Run 49573215357 |
|---|---|---|---|
| Unit tests (Node 22, Node 24) | `npm run check -- unit` | 16 s, 18 s | 19 s, 24 s |
| Database tests and journeys | `check -- db`, then `check -- journeys` (Chromium and WebKit) | 6 min 56 s | 8 min 38 s |
| Screenshots (1 of 2, 2 of 2) | `check -- visual --shard=N/2`, in Playwright's image | 5 min 21 s, 6 min 53 s | 7 min 11 s, 6 min 19 s |
| Accessibility (1 of 2, 2 of 2) | `check -- a11y --shard=N/2` | 7 min 39 s, 7 min 52 s | 7 min 1 s, 9 min 3 s |
| The whole run | | 7 min 57 s | 9 min 6 s (9 min 12 s from the push) |

Before step 22, one `stack` job ran the database tests, the journeys, the screenshots and axe one after the other: run
49455512412 took 33 min 48 s. Step 22's two runs above were each the first of their kind to save Playwright's image
and axe's Chromium (see the cache note below), which costs a job 40 to 90 seconds; the rest of the spread is the
runners' speed (the same 93 journeys took 4.6 minutes in one and 6.8 in the other).

From step 28 axe runs as three shards (Accessibility (1 of 3) to (3 of 3), `check -- a11y --shard=N/3`): it checks
every view in each of the four colour sets, 538 checks where there were 286, which in two shards would come close to
the job's 20 minutes. The screenshots stay in two until step 52. From step 32 it runs as four (`--shard=N/4`): 816 checks, since step
32's portal views are checked at 1440 as well as 390 in each set, and the first of three shards, which had taken 19
minutes of its 20 on main, ran out of time at 260 of its 272 checks, none failing. From step 36 it runs as six
(Accessibility (1 of 6) to (6 of 6), `--shard=N/6`), and the job's limit is 25 minutes where it was 20, for a slow
runner. On main the first of four shards, the home page's views, was cut off at its 20 minutes twice, with nothing
failing: at `c3480b9` (run 50848085766) its 227 checks had all passed, in 18.8 minutes, and the job was cancelled as
the part ended; at `6528adb` (run 50881697758) it held 235 checks, the first began 2 min 13 s into the job, and it was
cut off after 204 of them, about 5.3 s each. Step 36's walk of the coverage map brings axe to 1,046 checks, so a shard
of six holds 174 or 175: the first, at 5.3 s a check, is 15 to 16 minutes of checks, and 17 to 18 with its start-up.

From step 36 the ASSERT checks are a job of their own, the last in the file: ASSERT checks (1 of 10) to (10 of 10),
`check -- look --shard=N/10`, with a limit of 20 minutes. Ten shards are there to keep each under 15 minutes. A shard
is an equal count of tests in the file's order, and the first holds the home page's views, the slowest to open. The
tests beside the loop (the water, Motion off, the presses, the canvases and the canaries) are declared half-way down
the list, among the views that are quickest to open ("The ASSERT checks", above).

From step 49 the database tests are a job of their own, and the journeys two: Journeys (1 of 2, 2 of 2),
`check -- journeys --shard=N/2`, each with its own stack and seed. A shard is whole files in order: the first holds most of
Chromium's, the second the rest and every `@phone` journey in WebKit, which take longer each. So the first is given 63 tests
of a hundred (`PWTEST_SHARD_WEIGHTS`, set in `ci.yml`, a variable of Playwright's own that its docs leave out; without it the
shards are equal in tests, not in minutes, and nothing else changes). At 55 of a hundred, run 51490265555 took 11 min 37 s and
14 min 35 s; the same times split 63 to 37 come to about 13 minutes each. The database tests take 2 minutes, and the whole run
19 where main's last was 24. The longest job is now Accessibility (1 of 6), at 19.

From step 52 the screenshots are three shards: Screenshots (1 of 3) to (3 of 3), `check -- visual --shard=N/3`. There are 760 pictures now, and the
first of two shards, which had taken up to 19.8 minutes, was cut off at the job's 20 (run 51682806672) with 379 of its 380 passed and none
failing. A shard of three holds 253 or 254.

- Every job keeps one worker (`workers: 1`): one database and one server. The screenshots, axe and ASSERT projects
  are `fullyParallel`, so `--shard` can split each one's file by test; with one worker they still run one at a time.
- npm and Playwright's image are cached; from step 24 no browser is installed or cached on a runner. The image is kept
  with `docker save` under its tag, restored with `docker load` by every job that runs browsers (the journeys, the three
  screenshot shards, the six axe shards and the ten of the ASSERT checks: about 10 seconds to restore and 30 to 45 to
  load), and saved as soon as it is
  built, whatever the tests then do, by the first screenshot shard only (on a miss each of those jobs builds it, and a
  second save would find the key taken). Building it on a miss installs only psql and DejaVu (`e2e/image/Dockerfile`). A pull request's runs read only what its own earlier runs and main's saved, not what a run
  started by hand on its branch saved: a new key (a new Playwright, a changed `e2e/image/Dockerfile`) is built in a
  pull request's first run, and in every pull request's first run until main has run with it.
- A failed job, or one where a test passed only on its retry, uploads its reports, traces (of a test's retry, and in
  WebKit of a failed first attempt) and screenshot diffs, scrubbed first, under a name that says which job and shard
  it came from: `journeys-shard1of2-run<id>-attempt<n>`, `visual-shard1of3-…`, `a11y-shard2of6-…`, `look-shard3of10-…`.
- A job whose part fails stops there; the others run to their end.

**One run per commit.** A pull request's commits run through `pull_request`, and main's through `push` (no other
branch runs on push, so a pull request's commit is not run twice). The "Update screenshots" workflow's commit says
`[skip ci]`, so pushing it starts nothing by itself: before step 22 GitHub held a `pull_request` run for it waiting for
a person to approve, and a second run came on top of the one the workflow started. The workflow then starts CI on the
branch once (`workflow_dispatch`); that run is on the same commit, so its result shows on the pull request like any
other. Runs on one branch share a concurrency group (`ci-<branch>`), so a newer commit's run replaces an older one's
still running; on main they queue. Merge with a merge commit, as every step has: a squash would carry `[skip ci]` into
main's commit and skip its run.

No other commit message may hold those words, not even to quote them. GitHub reads `[skip ci]`, `[ci skip]`,
`[no ci]`, `[skip actions]` and `[actions skip]` anywhere in a pull request's head commit message, or in a pushed commit's,
and then starts no `pull_request` or `push` run at all. Step 22's first commit quoted the bot's message and got no run.
If that happens, start CI once on the branch by hand, as the workflow does: "Run workflow" on CI's page in the Actions
tab, or `gh api -X POST repos/aqua-019/SunCir01/actions/workflows/ci.yml/dispatches -f ref=<branch>`. The run is on
the same commit, so it shows on the pull request.

- **No password or key goes up with them.** A trace keeps what a test typed and the bodies of the requests it sent,
  so before the upload `scripts/scrub-artifacts.mjs` replaces with asterisks every `.env.test` value named
  `*PASSWORD*`, `*KEY*` or `*SECRET*`, every password a journey made (listed in `.e2e-secrets` by `secret()` in
  `e2e/support/fixtures.js`, so wrap any new one in it) and anything shaped like a temporary password, in plain files,
  zipped traces and the HTML report's own zip. If it fails, nothing is uploaded. The Team journeys, which show a
  temporary password on screen, keep no screenshots or screencast.
