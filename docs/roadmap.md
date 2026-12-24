The plan: 0.4 to 0.8 step by step, as each closed, and the versions after it to 1.0.

0.3 closed with step 16: the site document, Editor Mode, arranging the home page, themes, forms and help.

# 0.4, done

Step 21 closes 0.4 (steps 17 to 21).

- 17, speed, first pass: done (`3950eb4`).
- 18, clean-up: done (`ba53a6c`).
- 19, one set of rules and one way to call the server: done (`a3d5a24`). The shared rules folder `public/shared/` (the rules written twice, in `lib/` and `public/`, now once,
  as ES modules both load); one pattern for every call to the server (`SCAPI.send` in the browser, `lib/http.js` on the
  server); caching `/api/results` and `/api/media` on the CDN, cleared by tag; migration 0012 dropping the old
  `register_signup` and `submit_message` (applied to production by Aqua on December 15, 2026); the link check connecting
  only to the address it checked; making CI sturdier (the local stack checks its ports before it starts, the
  screenshots wait for what each view needs instead of a quiet network, and the Editor views are laid out again once
  the fonts are in). The rules still written twice, and how each copy differs, are listed in the pull request.
- 20, speed, second pass: done (`07c8646`). The portal's page drawn by `api/page.js` and cached on the CDN, its files
  tagged with the deployment, so a returning visit asks the network for the page (a 304) and its API calls only; the
  portal's other screens loaded on demand and while idle; the particle water
  started after the page is usable and stepping down on a device that cannot keep up; the sign-ups list and the
  overview's cards drawn again only where they changed. Not made, with the numbers in [perf.md](perf.md): splitting
  `ui.js` and three changes inside it; Google's unhinted fonts, tried in `fonts/v2/`, changed every screenshot on CI
  and came out. Image formats: a report and a recommendation (WebP through Vercel Image Optimization), in
  [perf.md](perf.md); they were then to come with the redesign, and are step 38's, in 0.7 (below).
- 21, accessibility and the hero heading's contrast: done (`7929424`). Start Line's sky holds a darker colour
  (`--sky-hold`) behind the heading's last line and only then turns coral, so the heading is at 3:1 or more on the sky
  at the sizes the tests measure ("Contrast" in [themes.md](themes.md), with where it still falls short); the nine
  problems in `e2e/a11y/known.json` are fixed and the file is empty, so any serious or critical axe problem now fails
  CI ("Accessibility" in [testing.md](testing.md)).

Still to do from 0.4: nothing. Migration 0012 (`0012_drop_old_signup.sql`, step 19) is applied: Aqua applied it to
production on December 15, 2026, before the freeze (December 18 to 20, 2026). Only `register_signup_v2` and
`submit_message_v2` remain, and service_role can execute both. Not made in 0.4, from the plan written when 0.3 closed:
StartLine2 as a theme with its own layouts, the portal's redesign and pages beyond the three. They belong to the
redesign in 0.6 or 0.7.

# 0.5, done

Step 27 closes 0.5 (steps 22 to 27): more team tools and Layer 2 functions, the portal made simpler and quicker for the
team, and further clean-up. Planned on December 15, 2026, built in parallel and merged in order:

- 22: a CI that passes the first time, and clean-up: done (`7a70fa3`, pull request 23).
- 23: a simpler portal: done (`0d77403`, pull request 24). "Today" replaces the overview and opens on what needs
  someone; a bottom bar on phones with Today, Events, Messages, Editor and More; the less-used screens under More; one
  search across people, messages and events; Messages filtered in the database; "How do I…" help for the whole portal.
  Migration 0013, applied by Aqua before the merge.
- 24: event day: done (`7daa322`, pull request 25). A check-in screen for the door, walk-ups added and paid on the
  spot, a QR code on the pass that the portal scans, and faster results entry. Migration 0014, applied by Aqua before
  the merge.
- 25: sign-ups: done (`3b5df6e`, pull request 26). A waitlist when an event is full, the team's notes on a sign-up, and
  a new event made from an earlier one. Migration 0015, applied by Aqua before the merge.
- 26: messages and volunteers: done (`77a456d`, pull request 27). Reply by email from the portal with the thread on the
  message, hand a message to a teammate (Mine in Messages, and on Today), booking requests tracked from New to Booked
  with Bookings under Events, and a volunteer list per event with Email the volunteers. Migration 0016, applied by Aqua
  on December 15, 2026, before the merge.
- 27: numbers and history: done (this step). Numbers for owners and staff (sign-ups over time, each event's people,
  check-ins, walk-ups, volunteers and waitlist), with how people paid and the returning athletes for owners, and
  Activity, "who did what", for owners. Migration 0017, reads only, applied by Aqua before the merge.

Still to do from 0.5: nothing. Migrations 0013 to 0017 are applied to production. Not made in 0.5: the team's session in
Editor Mode, planned for after step 23 (below, under "Not in a version yet").

What step 22 changed: CI runs as parallel jobs, each a part of `npm run check`, in about 8 to 9 minutes from the push
instead of 34; the screenshots are made and compared inside Playwright's Docker image, on a laptop as on CI; each
commit gets one CI run; a test that passes only on its retry is named on the run's summary; the flaky tests since step
17 are fixed at their cause, but for one WebKit journey whose cause was not found ("CI", "Screenshots" and "Flaky
tests" in [testing.md](testing.md)). Clean-up: the timestamp reader and an event's field limits moved into `public/shared/rules.js`
(what is still written twice, and why, is in "Rules still written twice" in [site.md](site.md)), and code nothing
called removed.

What step 23 changed: the portal in five places, Today, Events, Messages, Editor and More, a bar at the bottom on a
phone and a row under the header on a computer; Today (`GET today`) in place of the overview, with only what is
waiting, the next event with Check-in, and the search (`GET search`, the words in a header, never in an address or a
log); Events, Payments and How the site is set up made from what the overview held, every number of it kept
("Where the overview's numbers went" in [portal.md](portal.md)); Messages filtered by kind and status in the
database; the help for every part of the portal and of Editor Mode, with a "?" on each screen. Migration 0013 adds the
two database functions; Aqua applies it before the merge.

What step 24 changed: the door screen (`#event/<slug>/door`), opened from Today's Check-in and from an event's Sign-ups
and marked under Events: find as you type by name or the last four of the pass code, check in and "Paid, check in" in
one tap, scan a pass with the camera (`BarcodeDetector`, or the `qr` package's decoder, vendored with its licence and
loaded only when Scan is pressed), and check-ins that wait in a queue of ids on the phone when the signal drops, never
a payment; Add a walk-up, signed and paid on the team member's phone, through the public sign-up's own rules and
`register_signup_v2` (migration 0014 adds `walk_up` and `admin_add_walk_up`; Aqua applies it before the merge, and
until then the button says "Walk-ups aren't ready yet."); the pass code as a QR code in the pass email, an inline PNG
made on the server; and on Results, Enter a heat and Paste a list ("Event day at the door" in [portal.md](portal.md)).
Four help topics for it under the portal's help. CI: the journeys and axe run inside Playwright's image, as the
screenshots do, so no job installs browsers or their system libraries ("CI" in [testing.md](testing.md)).

What step 25 changed: a full event's Register opens "This event is full" on the site, a short form that puts someone on
the event's waitlist (`POST /api/message`, kind `waitlist`, saved in the `waitlist` table of migration 0015, one entry
per address per event), with an email to them and a notice to the team; its words are in the site document (schema 5).
In the portal, an event's Waitlist part: the spots free and the people waiting, Offer a spot (an email with a link that
opens sign-up for the event), Signed up when they do, Remove with Undo, and for owners its own export. The team's note
on a sign-up (500 characters, who and when), marked on the list, found by the search, shown on the door screen and in
the owners' CSV, never emailed. Owners make a new event from an earlier one, copied but for its date, status and
everything it holds, saved as a draft. Today has a row when a waitlist has someone waiting and a spot is free, and the
search finds notes and waitlist entries. Three help topics ("Sign-ups: the waitlist, the team's notes and a new event
from an earlier one" in [portal.md](portal.md), and step 25 in [site.md](site.md)). The dev server keeps idle connections longer than the test client does, and the test seed's pass
codes are fixed, so no screenshot masks them ([testing.md](testing.md)). Aqua applies 0015 before the merge; until then
the form says "The waitlist isn't open yet. Try again soon." and notes "Notes aren't ready yet."

What step 26 changed: messages and volunteers ("Messages and volunteers" in [portal.md](portal.md)). Replies by email
from a message, saved with it as its thread; a message handed to a teammate, with Mine in Messages and a row on Today;
a booking request's stages, New, Talking, Booked and Not booked, with the booked ones under Events as Bookings; an
event's Volunteers, Offered, Confirmed and Not needed, with Email the volunteers. Aqua applied 0016 on December 15,
2026, before the merge.

What step 27 changed: two screens under More ("Numbers and activity" in [portal.md](portal.md)).

- **Numbers** (`#numbers`, owners and staff): the next event first, its people signed up per day in New York time as
  a bar for each day and a line for the total so far, with up to three past events laid over it by days before the
  event; the same numbers as a table; each event's people going (adults, youth), sign-ups, walk-ups (counted apart),
  checked in, no-shows (past), volunteers confirmed and the waitlist. Owners also see how people paid (counts and
  dollars) and the returning athletes, matched by email and name, and download the numbers as a CSV with no name in
  it, written to the audit log first. One request, `GET numbers`, answered from one database function per kind of
  number; the charts are plain SVG drawn by `public/admin/charts.js`.
- **Activity** (`#activity`, owners): the audit log newest first, 50 at a time, one sentence per action, filtered by
  person, event and kind. Only the team's and the events' names are joined, never an entrant's name, an email or a
  message's words.
- Migration 0017 only reads: four functions for the numbers, one for the audit log and its helper. Aqua applied it
  before the merge.
- Help topics for both, in the portal's help.

# 0.6, done

Step 36 closes 0.6 (steps 28 to 36): a full redesign of the public site and the portal (Layers 1 and 2), designed as
mock-ups first and built over 0.5's portal structure, from the design pack in [design/0.6/](design/0.6/README.md)
(`f2a8021`, pull request 30). What the look is made of, and which step changed which part of it: [look.md](look.md).

- 28, the look's foundation: done (`42264fd`, pull request 31). The four colour sets (Dusk, Graphite, Sunrise, High
  contrast) in place of the four themes (Blue Hour and Low Tide retired, Start Line carried on as Dusk), every colour,
  ground, type, focus and motion token in the new look, the tide pattern on every ground, the kit for both layers
  (`look.css`, `look.js`) with a test-only kit page, schema 6 and its five word changes, the portal's own colours under
  More, and the CSS laid out by part ([look.md](look.md),
  [design/0.6/applied/step-28.md](design/0.6/applied/step-28.md)). No section changed shape.
- 29, the home page, top half (banner, header, phone bar, hero, intro, records, lanes, the board): done (`8a9caec`,
  pull request 32). The header is a glass dock with a phone menu, a phone shows one Register at a time, and the hero's
  one glass card holds the countdown ([site.md](site.md)).
- 30, the home page, bottom half and the library sections: done (`e9a9a18`, pull request 33). Events, the reel, Book
  the Circuit, the crew sheet, the FAQ and the footer (with Back to the start line), and the eight library sections in
  every layout, in the kit ([site.md](site.md), [design/0.6/applied/step-30.md](design/0.6/applied/step-30.md)).
- 31, the windows, the gallery, the pay page and the previews: done (`5dc476d`, pull request 34). Every window a glass
  sheet on a phone and a 560 to 640 px dialog on a computer over a scrim in the set's colour, sign-up with its progress
  row and errors under their fields, one toast at a time, the dark viewer, the gallery and the pay page in the kit
  ([site.md](site.md), [design/0.6/applied/step-31.md](design/0.6/applied/step-31.md)).
- 32, the portal's frame and quick places, and the portal's colours: done (`5b76f35`, pull request 35). The top bar, the
  five places as a floating glass bar on a phone and glass segmented tabs on a computer, the titles and "?", and
  sign-in, passwords, Today, search, Events, Bookings, Messages, More, Portal colours, help, How the site is set up,
  Payments and Team in the kit ([portal.md](portal.md),
  [design/0.6/applied/step-32.md](design/0.6/applied/step-32.md)).
- 33, an event and event day: done (`f17a967`, pull request 36). An event's header and its parts as glass segmented
  tabs (scrolling on a phone, the current one in view), Sign-ups with status chips and an open sign-up as a raised
  panel, Remove as an alert with Cancel first, the door screen with its offline chip, its stats in wells, the methods
  as Ledge buttons and a toast with Undo, Scan dark and full screen, the walk-up as a sheet, and Results, Details,
  Photos, the waitlist, Volunteers and New event in the kit ([portal.md](portal.md),
  [design/0.6/applied/step-33.md](design/0.6/applied/step-33.md)).
- 34, More's working screens: done (`c3480b9`, pull request 37). Photos and video with the storage meter in words
  (Nearly full, Full: uploads stop), filter chips, numbered slots and the site's warnings as alerts; Email with the
  composer full screen on a phone, slide to confirm wherever one email goes to many, the batches' bar with Stop and
  Continue, and the history's chips and table; Numbers with its chart's colours read from the tokens, wells and How
  people paid in words; Activity's rows in panels ([portal.md](portal.md),
  [design/0.6/applied/step-34.md](design/0.6/applied/step-34.md)).
- 35, Editor Mode: done (`6528adb`, pull request 38). Editor Mode in the person's portal colours with the preview in
  the site's set; a solid top bar with "← Portal" on a phone and the save state as a chip; the panes as panels and the
  preview a raised frame with glass width tabs; a glass bottom bar (Save Ledge, Publish the Sun); outline rows with the
  current one in coral; the kit's fields, pickers as media cards, the banner's tones and the colour sets as radio cards
  ("Live" on the published set); and every sheet the kit's, Cancel first ([editor.md](editor.md),
  [design/0.6/applied/step-35.md](design/0.6/applied/step-35.md)).
- 36, the checks that close 0.6, in two pull requests.
  - The first: done (`842186f`, pull request 39). The coverage map walked row by row
    ([design/0.6/coverage.md](design/0.6/coverage.md)): every row of its three tables ticked and 12 views added, each
    scanned by axe in all four sets, with 27 set views that earlier steps had left out of axe (637 views, 349
    screenshot tests and 1,046 axe checks, where there were 562, 336 and 940). The screenshots are taken with
    Chromium's partial raster off, so a picture no longer depends on timing, and axe runs as six CI shards, since the
    first of four was cut off twice at its job's 20 minutes with nothing failing ("Flaky tests" and "CI" in
    [testing.md](testing.md)). Two fixes came out of the walk. The portal's form error line, which came to 4.26:1 on
    the sign-in card in Sunrise, is at 4.99:1 ("Contrast" in [look.md](look.md)). And six rules that blurred with no
    answer that won are answered for reduced transparency and for a browser with no `backdrop-filter`, and a unit test
    holds every rule that blurs to an answer that comes after it ("Glass" in [look.md](look.md)).
  - The second: done (this pull request, 40). The ASSERT lines of [design/0.6/SP-06.md](design/0.6/SP-06.md) as
    checks: `e2e/look/` reads every view axe opens, in each colour set and at each width, as the part `look`, the last
    of `npm run check`, with a CI job of its own in ten shards; unit tests hold ASSERT 3, 5, 15 and 16 and the
    stylesheets' half of 7 and 9; and each ASSERT a browser reads has a canary, which makes the fault on purpose and
    expects the check to find it ("The ASSERT checks" in [testing.md](testing.md)). Their verdicts are in SP-06's
    MEASURE block. ASSERT 3 is met in comments: each colour token has its role and its `oklch()` twin beside it, and
    no value changed. The 22 names step 28 kept from Start Line as aliases are gone, and nine set tokens with them:
    seven nothing read, and `--r` and `--r-btn`, 0 in every set, whose uses are now a literal 0. No pixel moved ("The
    tokens" in [look.md](look.md)). The pull request fixes a part of what the checks' first full run found, in
    contrast and in target size, and nothing else (that run found nothing under reduced motion): the portal's other
    error lines in Sunrise, and the touch of the kit's cut button and narrow tabs, of the public nav's and the
    banner's links, and of the portal's and Editor Mode's small links and its logo.

Still to do from 0.6: the speed table. The findings of the first full run that step 36 left, most of them target sizes,
went on the known list, `e2e/look/known.json`; step 37 fixed seven common causes and made the list again, and what is
still on it stays there ("The ASSERT checks" in [testing.md](testing.md)). The speed table, 0.6 against "Before 0.6", was not made in step 36: [perf.md](perf.md) has none for 0.6 yet.

Two things planned for step 36 were not begun in it, and were done in 0.8 (below): the kit's folds (step 44), and the
removal of the rules no view uses (step 43).

Not made in 0.6: what each step's notes list under "Left out" (the applied files, from
[step-29.md](design/0.6/applied/step-29.md) to [step-35.md](design/0.6/applied/step-35.md)). Most were left out on
purpose, because the site document has no word for them or because the prompt asked for something else; three were
left to another step of 0.6, and their lines say what that step made. Step 37 makes five of them, and their lines say
so. The rest are in no version yet. One line each, with its step:

- 29, the countdown's units (days, hrs, min, sec under the wells): the site document has no such words. **Made in step 37.**
- 29, the board's kicker as the mockup words it ("Event page · October Circuit · Oct 14"): no such words.
- 29, the challenge results as a list with bars: they stay tables, with a bar beside each score.
- 29, the event chooser as a glass segmented row: the prompt asked for underline tabs.
- 30, "77 of 80 left" on an event card: no such word; the card says "{n} spots left". **Made in step 37.**
- 30, "Soon" as a glass word badge on the drone line: no such word, so no badge. **Made in step 37.**
- 30, the FAQ's count of answers ("2 answers"): no such word.
- 30, the offers' prices as "from $950" in the static list: the list keeps its own words (`book.offers.*`).
- 30, the crew's window and its toast: step 31's, which made the toast; Take a spot still opens the form in its row.
- 31, "Required" on a question: no such word; the optional ones say "optional".
- 31, one-word names for the pay page's states: there are none in the site document. **Made in step 50.**
- 31, a toast's action and a queue of toasts (D0386): one toast at a time, and none has an action.
- 31, swipe in the viewer: it never had it; back, next and the arrow keys are kept.
- 31, a stepper for the waitlist's counts (D0330): they stay selects from 0 to 8.
- 32, the place and the crew in Today's next event ("Oceanfront Park", "3/17 crew"): `GET today` has neither. **Made in
  step 37**, both.
- 32, Today's rows worded as the mockup draws them: they keep their own words.
- 32, a status chip in the portal's top bar ("Synced"): the door screen's, which step 33 made as its offline chip.
- 32, the mockup's words in the search box: the box keeps its name.
- 33, "Slide to send 3 emails" on the event: the composer's, which step 34 made.
- 33, a note's words on a sign-up's row: the row shows the Note tag, and the note is on the open sign-up.
- 33, a family's name shortened ("Rosa, Lucia and Mateo Delgado"): each person is named in full.
- 33, "Owes $40" without cents: the portal's amounts keep their cents.
- 33, "Synced" in Today's top bar: the chip is the door's only.
- 33, Up and Down on the running order: the schedule is saved in time order.
- 34, the mockup's card around the slide to send: the preview above the slide already says it.
- 34, the mockup's four wells on Numbers: the tiles stay the chosen event's, as step 27 made them.
- 34, "3 today" at the line's end and the axis words "−21 days" and "event": the chart keeps step 27's labels.
- 34, one line for the chosen event, without bars: the bars and the total line stay.
- 34, Card, Cash and PayPal as the ways people paid, with a legend of dots: the ways are the database's.
- 34, hold to confirm with a radial (D0268): slide to confirm is the kit's way.
- 34, the kit's alert on Delete (an unused photo) and on Clear unfinished uploads: the browser's confirms stay.
  **Made in step 37**, with every other box of the browser's in the portal.
- 35, an Editor Mode screen from the mockup: `mockup-portal.html` draws none.
- 35, saving while offline (D0871): nothing is queued in the browser.
- 35, a sync glyph on each field (D0872 in part): one state for the whole draft.

Also not made in 0.6, from the earlier plans: image formats (WebP through Vercel Image Optimization), which were to
come with the redesign and are step 38's, in 0.7; and, of 0.4's list above, StartLine2 as a theme
with its own layouts and pages beyond the three. The portal's redesign, the third on that list, is steps 32 to 35.

# 0.7, done

Step 42 closes 0.7 (steps 37 to 42): 0.6 followed through, the photos made lighter, and the social links, sponsors, flyers
and podcast the team keeps itself.

What 0.7 is, and the rules every step of it keeps: [design/0.7/README.md](design/0.7/README.md). Each step keeps its
notes in `docs/design/0.7/step-NN.md`.

- 37, 0.6's follow-through: the words 0.6 left out, Today's venue, the kit's alerts, Numbers on a phone, and seven
  causes from step 36's list ([design/0.7/step-37.md](design/0.7/step-37.md)).
- 38, the photos in WebP and AVIF through Vercel Image Optimization, at the widths they are drawn at, with the JPEGs
  kept as the originals and the fallback ([design/0.7/step-38.md](design/0.7/step-38.md)).
- 39, the social links (Facebook, Meetup, Linktree, Instagram) in the footer and the phone menu, and sponsors by month
  in the old site's tiers, in the Sponsors section, on the events' cards and on the board; both lists are kept in Editor
  Mode ([design/0.7/step-39.md](design/0.7/step-39.md)).
- 40, flyers: up to three on each event, put up from the event's Photos part, shown on its card, and opened in the viewer
  with Download and Share. Migration 0018, additive, applied by Aqua before the merge
  ([design/0.7/step-40.md](design/0.7/step-40.md)).
- 41, the podcast: the winners' episode on each event, linked from the board and the winners' names, and a Podcast section
  with the show's links. Migration 0019, additive, applied by Aqua before the merge
  ([design/0.7/step-41.md](design/0.7/step-41.md)).
- 42, the checks that close 0.7: the sixteen ASSERT lines read on every view 0.7 added, each of the team's new tasks done
  by staff on a phone from the help's own words, every link to another site checked by a unit test, and the speed against
  "Before 0.6" ("What the checks measured" in [design/0.7/README.md](design/0.7/README.md), "Step 42" in
  [testing.md](testing.md) and in [perf.md](perf.md)).

Still to do from 0.7: nothing. Migrations 0018 and 0019 are applied to production. What each step left out is below, under
the version it belongs to or under "Not in a version yet".

# 0.8

Lighter, deeper, and ready to take money. Planned on December 22, 2026, and complete on December 24, 2026: what it is and the rules every step keeps are in
[design/0.8/README.md](design/0.8/README.md). Each step keeps its notes in `docs/design/0.8/step-NN.md`.

- 43, lighter files: a build step that only strips and shortens, the design notes gone (schema 11), dead rules and dead
  code out, a shorter `CLAUDE.md` ([design/0.8/step-43.md](design/0.8/step-43.md)). No migration.
- 44, one kit: what steps 29 to 35 each built for themselves is in the kit, one scale each for type, corners, shadows and
  space, and the checks' known list is empty ([design/0.8/step-44.md](design/0.8/step-44.md)). No migration.
- 45, colour depth and particles, on both layers: a lit and a shaded side on every raised part and well, fine points that
  drift behind the three public pages and stand still in the portal, and the kit in two files, so the home page no longer
  loads the portal's parts ([design/0.8/step-45.md](design/0.8/step-45.md)). No migration, and no new schema number.
- 46, the home page as one evening: a ground for each section from the afterglow to first light, the hero's sun tied to the
  scroll, a sunset of its own for each event, the lanes and Podcast using their room, and the last words from the build off
  the page (schema 12; [design/0.8/step-46.md](design/0.8/step-46.md)). No migration.
- 47, presses and page changes: three ranks of button in place of five, every press felt with a finger, a hold for money marked by
  hand, the In stamp, and the portal's changes of place; the public pages' two changes were measured and left out
  ([design/0.8/step-47.md](design/0.8/step-47.md)). No migration, and no new schema number.
- 48, the portal follows the sun: the sunset worked out for a date and a place, Today's sky with the next job through an event's
  day, Events as a line in time, and a computer's whole width
  ([design/0.8/step-48.md](design/0.8/step-48.md)). No migration, and no new schema number.
- 49, the payments record: every payment and refund, by every way of paying, in one list nobody can quietly change; Payments,
  the screen, with a receipt for each sign-up, and the file for the books; the journeys in two CI jobs
  ([payments.md](payments.md), [design/0.8/step-49.md](design/0.8/step-49.md)). Migration 0020, applied before it merged.
- 50, PayPal, ready for its keys: refunds from the portal, "Is PayPal ready?", turning it on on one page, and the pay page's
  states with their names and its receipt ([paypal.md](paypal.md), [paypal-turn-on.md](paypal-turn-on.md),
  [design/0.8/step-50.md](design/0.8/step-50.md)). No migration.
- 51, Bitcoin invoices: a page to pay on by Lightning or on-chain, a code to show at the door, a receipt with a sunset of its own
  number, a sample to show people, and its place in the payments record ([bitcoin.md](bitcoin.md),
  [design/0.8/step-51.md](design/0.8/step-51.md)). Migration 0021, applied before it merged. Off until its key is set.
- 52, the checks that close 0.8: every rule of 0.8 held by a check, the team's nine tasks walked, the speed beside the site before
  0.8, the money read as somebody trying to cheat it, the two guides inside the portal, and [demo.md](demo.md), for showing it
  ([design/0.8/step-52.md](design/0.8/step-52.md)). No migration, and no new schema number.

**0.8 is done.** What was built that differs from its plan is in [design/0.8/README.md](design/0.8/README.md).

What the earlier versions left, and nobody has done yet, for it needs a phone or a computer of the team's:

- slide to confirm with a real screen reader, VoiceOver and TalkBack (step 34's last item, a check and not a class: it
  needs a phone in the hand), and step 47's hold with it: still to do;
- the largest paint and the bytes with the photos' WebP and AVIF copies, measured on the live site from a computer of
  the team's (step 38: Vercel's firewall turns the container away; "The largest paint and the total bytes" in
  [perf.md](perf.md)): still to do, with 0.8's numbers in "Step 52" there.

# After 0.8

- **0.9**:
  - the merch shop, through Printful;
  - the team's comments, on what they were shown ([demo.md](demo.md));
  - **PayPal's live keys**, four values in Vercel on the call with Sasha ([paypal-turn-on.md](paypal-turn-on.md), in the portal under
    Payments, "Is PayPal ready?"), then a first real payment and its refund;
  - **Bitcoin** ([bitcoin.md](bitcoin.md)): Sasha's choice of keeping the bitcoin or turning it into dollars, the `dev` key on a preview, then
    the live key, and a first real payment and its refund;
  - before the first of those payments, Aqua empties the payments record, once ([payments.md](payments.md), "Emptying it, once,
    before launch").

  **With the first OpenNode `dev` key, look at** (its documentation does not say; [bitcoin.md](bitcoin.md), "What was read, and what
  was not"): how it answers a wrong key; whether it sends a notification again when the site did not answer; whether an amount with cents
  may be a number; how a payment that was too much is said when a charge is read; and **what it calls an on-chain payment that was
  seen and then dropped**. Unless it calls that `failed`, the sign-up says "on its way" for good, and neither PayPal nor a new code can be
  started beside it. Until that is known, an owner frees it in one of two ways: the person pays another way and is **marked paid by
  hand**, which bitcoin never stops; or, to pay online after all, they **sign up again and the owner removes the first sign-up**. Should the
  dropped payment come after that, it is under Payments to check, and nobody is charged twice without it showing.
- **1.0**: the handover to Sasha's own accounts, and the domain moves to this site. The old site's pages go with it, so
  every link of ours to one has to lead somewhere else by then. One is left (`test/outside-links.test.js` fails on any
  other, and on this one once it is gone from the site and not from here):
  - `https://sunset-circuit.com/sponsors`: the footer's "Sponsors" (`footer.columns`, More, link `sponsors`, in
    `lib/site/default.js`). It stays until the home page has a Sponsors section for it to go to: add one in Editor Mode,
    then point the link at it.

  The footer's "Podcast" goes to the page's own Podcast section from step 41. Before launch, read Spotify's and Apple's own
  rules for their marks (step 41 did not), and look once more at the four social sites' rules, which step 39 took from
  summaries.

  When the photo store moves to Sasha ([media.md](media.md), "Moving the store"), allow only her store's host in
  `vercel.json`'s `images.remotePatterns`. Until then it takes any Vercel Blob store.

  The seeds (`scripts/seed-*.mjs`, `public/data.js`, the test seed) have no link to the old site. A document the team
  has published holds its own copy of the footer's links: they are changed in Editor Mode, or by the step's schema.
  `https://sunset-circuit.com` alone, which the emails end with (`SITE_URL` in `lib/email-templates.js`), is the
  domain's front page and stays right.
- **Not in a version yet**:
  - the team's session in Editor Mode, on the newest live version, with the metrics kept for it;
  - from 0.7, what each step left out on purpose, to be asked for again if it is wanted:
    - Numbers (37): the mockup's own wells ("going · Dec 19", "came back twice"), its axis words and its one line; and
      views for the alerts that differ from another only in their words, which the journeys press;
    - photos (38): a lighter copy of the logo, the share image in WebP or AVIF, an upload's preview in the queue, and
      loading the first photos ahead of `/api/media`'s answer;
    - social links and sponsors (39): the live groups' names or counts, a tier's heading on an event's card, and a
      sponsors page of its own;
    - flyers (40): a flyer on a past event or on the featured board, a PDF, a flyer in the page's share image, and one for
      the site rather than an event;
    - the podcast (41): a player, a feed, and an episode with no event.
  - from 0.8, the same:
    - the home page (46): the photos' own credits, which still say "from the current Sunset Circuit gallery" in the viewer: they
      are in the database, and changed in Photos and video;
    - page changes (47): the sun's disc between pages, and an event's card growing into its sheet;
    - the portal and the sun (48): a sunset for any place but Jacksonville Beach and Tampa;
    - the payments record (49): part payments, and a search by name in its list;
    - PayPal (50): refunding more than one payment at a time or a whole event, making the webhook from the portal, and the
      payer's name on a receipt, which the site never keeps;
    - Bitcoin (51): a refund sent from the site, a payment part in bitcoin and part in cash, and Monero, Litecoin or a wallet of our own;
    - the checks (52): "Last month" on Payments, which needs a migration (the choice is made in the database); a phone's Preview in
      Editor Mode, which opens at the top of the page and at a computer's width; Bitcoin's own line in "How the site is set up"; and the last event's
      line, which stays over "There is no event with that name".
