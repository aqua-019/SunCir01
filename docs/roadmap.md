The plan: 0.4 and 0.5 step by step, as each closed, and the versions after 0.5 to 1.0.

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
  [perf.md](perf.md); they now come with the redesign (below).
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

# 0.6, under way

0.6 is the redesign of both layers, built from the design pack in [design/0.6/](design/0.6/README.md) in nine steps.
Who changes which part of the look: "Parts and their owners" in [look.md](look.md).

- 28, the look's foundation: the four colour sets (Dusk, Graphite, Sunrise, High contrast) in place of the four themes
  (Blue Hour and Low Tide retired, Start Line carried on as Dusk), every colour, ground, type, focus and motion token
  in the new look, the tide pattern on every ground, the kit for both layers (`look.css`, `look.js`) with a test-only
  kit page, schema 6 and its five word changes, the portal's own colours under More, and the CSS laid out by part
  ([look.md](look.md), [design/0.6/applied/step-28.md](design/0.6/applied/step-28.md)). No section changed shape.
- 29, the home page, top half (banner, header, phone bar, hero, intro, records, lanes, the board): done (pull
  request "Step 29: the home page's top half in the 0.6 look"). The header is a glass dock with a phone menu, a phone
  shows one Register at a time, and the hero's one glass card holds the countdown ([site.md](site.md)).
- 30, the home page, bottom half and the library sections: done (pull request "Step 30: the home page's bottom half
  and the library in the 0.6 look"). Events, the reel, Book the Circuit, the crew sheet, the FAQ and the footer (with
  Back to the start line), and the eight library sections in every layout, in the kit ([site.md](site.md),
  [design/0.6/applied/step-30.md](design/0.6/applied/step-30.md)).
- 31, the windows, the gallery, the pay page and the previews: done (pull request "Step 31: windows, the gallery and
  the pay page in the 0.6 look"). Every window a glass sheet on a phone and a 560 to 640 px dialog on a computer over
  a scrim in the set's colour, sign-up with its progress row and errors under their fields, one toast at a time, the
  dark viewer, the gallery and the pay page in the kit ([site.md](site.md),
  [design/0.6/applied/step-31.md](design/0.6/applied/step-31.md)).
- 32, the portal's frame and quick places, and the portal's colours: done (pull request "Step 32: the portal's frame and
  quick places in the 0.6 look"). The top bar, the five places as a floating glass bar on a phone and glass segmented
  tabs on a computer, the titles and "?", and sign-in, passwords, Today, search, Events, Bookings, Messages, More,
  Portal colours, help, How the site is set up, Payments and Team in the kit ([portal.md](portal.md),
  [design/0.6/applied/step-32.md](design/0.6/applied/step-32.md)).
- 33, an event and event day: done (pull request "Step 33: an event and event day in the 0.6 look"). An event's header
  and its parts as glass segmented tabs (scrolling on a phone, the current one in view), Sign-ups with status chips and
  an open sign-up as a raised panel, Remove as an alert with Cancel first, the door screen with its offline chip, its
  stats in wells, the methods as Ledge buttons and a toast with Undo, Scan dark and full screen, the walk-up as a sheet,
  and Results, Details, Photos, the waitlist, Volunteers and New event in the kit ([portal.md](portal.md),
  [design/0.6/applied/step-33.md](design/0.6/applied/step-33.md)).
- 34, More's working screens: done (pull request "Step 34: Photos and video, Email, Numbers and Activity in the 0.6
  look"). Photos and video with the storage meter in words (Nearly full, Full: uploads stop), filter chips, numbered
  slots and the site's warnings as alerts; Email with the composer full screen on a phone, slide to confirm wherever
  one email goes to many, the batches' bar with Stop and Continue, and the history's chips and table; Numbers with its
  chart's colours read from the tokens, wells and How people paid in words; Activity's rows in panels
  ([portal.md](portal.md), [design/0.6/applied/step-34.md](design/0.6/applied/step-34.md)).
- 35, Editor Mode: done (pull request "Step 35: Editor Mode in the 0.6 look"). Editor Mode in the person's portal
  colours with the preview in the site's set; a solid top bar with "← Portal" on a phone and the save state as a chip;
  the panes as panels and the preview a raised frame with glass width tabs; a glass bottom bar (Save Ledge, Publish the
  Sun); outline rows with the current one in coral; the kit's fields, pickers as media cards, the banner's tones and the
  colour sets as radio cards ("Live" on the published set); and every sheet the kit's, Cancel first
  ([editor.md](editor.md), [design/0.6/applied/step-35.md](design/0.6/applied/step-35.md)).
- 36, the checks that close 0.6: to come.

# After 0.5

- **0.6 or 0.7**: a full redesign of the public site and the portal (Layers 1 and 2), designed as mock-ups first and
  built over 0.5's portal structure (the five places, Today, Events, Messages, Editor and More, and the screens under
  them). The four themes are replaced by four colour sets (step 28). Image formats come with it: WebP through Vercel Image Optimization (step
  20's report in [perf.md](perf.md)), or earlier if the photos grow.
- **0.8**: further clean-up and tightening, and the team's comments. Then payments:
  - PayPal's live credentials;
  - Bitcoin invoicing;
  - one record of payments by Bitcoin, PayPal and card;
  - a merch shop through Printful.
- **1.0**: the handover to Sasha's own accounts.
- **Not in a version yet**: the team's session in Editor Mode, on the newest live version, with the metrics kept for it.
