# Step 32: what was applied

The portal's frame (the top bar, the five places, the titles and "?", "Opening…", the status line, the portal's windows)
and its quick places (sign-in and passwords, Today, search, Events, Bookings, Messages, More with Portal colours, How
do I…, How the site is set up, Payments and Team) in the 0.6 look. Each part changed only inside its own blocks
([../../look.md](../../look.md), "Parts and their owners"): the frame, sign-in (a new block: it had leant on the shared
rules), passwords, today, search, portal-events, bookings, messages, more, setup, help, payments and team blocks of
`public/admin/admin.css`, and step 32's block of `e2e/support/views.js`. The kit (`look.css`, `look.js`) did not
change. What the team sees: [../../portal.md](../../portal.md), "Step 32: the frame and the quick places in the 0.6
look".

Side by side with the mockup (`mockup-portal.html` draws Today on a phone in Dusk, Graphite and Sunrise; it draws no
computer and no High contrast): [Dusk](step-32/portal-vs-mockup-dusk-390.jpg),
[Graphite](step-32/portal-vs-mockup-graphite-390.jpg), [Sunrise](step-32/portal-vs-mockup-sunrise-390.jpg), and the
portal alone in [High contrast](step-32/portal-high-contrast-390.jpg), [sign-in](step-32/portal-signin-dusk-390.jpg),
and on a computer in [Dusk](step-32/portal-dusk-1440.jpg) and [Sunrise](step-32/portal-sunrise-1440.jpg).

## The numbers

The portal's section is shared by steps 32 to 35, each for its own screens (ledger.md). Step 32 takes the rows whose
"Applies to" names its parts (glass and its cost, the translucency steps, the scrim, the springs, the dialogs and
alerts, sheets, toasts, control and target sizes, keyboard movement, hover and motion audits) and every drawn row that
falls on them: 28 rows, 5 drawn. The two drawn rows of step 32's parts (D0012 glassmorphism, D3685 the four-second
toast) are applied, the toast in part; the three others (offline, sync glyphs, the offline badge) are the door screen's,
step 33's, and are listed here so each drawn row has a line.

| Section | Rows | Drawn | Applied | In part | Kept as they were | Not applied | Another step's |
|---|---|---|---|---|---|---|---|
| Layer 2 team portal | 28 | 5 | 9 | 2 | 7 | 7 | 3 (step 33) |

The other 72 rows of the section are steps 33 to 35's (the door, an event, Numbers, Activity, Editor Mode) or name
nothing step 32 draws (dashboards, maps, charts, keyboard shortcut systems, sync engines, other sites' stylesheets).

## The frame

| | On a phone (under 1000 px) | On a computer (1000 px and over) |
|---|---|---|
| The top bar | solid `--surface`, a hairline under it: "SUNSET TEAM" (TEAM in coral) and "Name · Owner" in ink 3 | the same, with the search as a 40 px glass pill at its right |
| The five places | a glass bar 64 px tall, 12 px from the sides, 14 px above the screen's end (and the safe area), 30 px round; each place an icon over its word (Condensed 700, 10.5 px, .1em, caps, ink 3); the current one in `--ink` with its icon in coral and `aria-current="page"`; Messages' count a gold chip on its icon, read as "Messages, 3 new" | glass segmented tabs, 40 px, under the top bar, centred; the chosen one ink at 92% with the ground's words |
| The content | its last line kept clear of the bar (the page ends 64 + 14 px + 2rem below it) | at most 1152 px wide |
| A screen's title | Condensed 800, 40 px, its date or line beside it in ink 3; "?" a 32 px Clear glass circle with a 44 px hit area; Refresh Clear glass | the same |
| "Opening…" | a well with its word | the same |
| The status line | a glass toast with its "i" sign, above the bar | at the bottom centre |
| A window (the waiver) | a sheet rising from the bottom on `--spring` | a centred dialog, the scrim the set's well |

Editor Mode hides the bar, as before. With Motion off or reduced motion nothing rises or slides; without
backdrop-filter, or with reduced transparency, the glass is `--glass-solid`; High contrast has no pattern and no blur.

## For the kit

What step 32 built in its own blocks because the kit has no such component, for step 36 (or a later kit change) to
take in:

- **The floating bottom bar for an app**: `lk-tabbar` is the glass; its place (64 px, 12 px from the sides, 14 px above
  the safe area, 30 px round), the icon over the word, the current one in ink with its icon in coral, and a count chip
  on an icon are `.ad-tabs` in the frame block. `lk-tabbar` sets `display:grid`, which beats `[hidden]`: the frame
  adds `.ad-tabs[hidden]{display:none}`.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **Places as segmented tabs**: the computer's five are links with `aria-current="page"`, an `lk-seg` look that the kit
  draws only for `aria-selected`, `aria-pressed` and a checked radio.
  **In the kit from step 44** (`docs/look.md`, "Segmented rows").
- **Filter chips that are links**: `lk-filters` draws the chosen chip for `aria-pressed` and `aria-selected`; Messages'
  filters are links with `aria-current`, drawn the same way in the messages block.
  **In the kit from step 44** (`docs/look.md`, "Filters and a table of lines").
- **A search field with its icon**: the magnifier inside `lk-search` (steps 29 and 30 asked for it too).
  **In the kit from step 44** (`docs/look.md`, "Search").
- **A count pill**: the outlined, coral and gold pills at the start of Today's rows (a number, or a sign for a row with
  no number). `lk-count` is gold only.
  **In the kit from step 44** (`docs/look.md`, "Dates, counts, steps and notes").
- **The date tile**: the month in coral text over the day, on a field-toned tile, at two sizes (Today's next event, Events' rows).
  **In the kit from step 44** (`docs/look.md`, "Dates, counts, steps and notes").
- **A stat in a well**: a number over its label (Today's going, spots left and volunteers).
  **In the kit from step 44** (`docs/look.md`, "Stats in wells").
- **A row with a chevron**: a link row of a panel (48 px at least, a hover tint, the chevron in ink 3), used by Today,
  the search, Events, Messages, More and the help.
  **In the kit from step 44** (`docs/look.md`, "Rows").
- **A folded group**: "Past events (N)" and "Past bookings (N)" as an accordion row with a chevron that turns.
  **In the kit from step 44** (`docs/look.md`, "Rows").
- **A raised radio card**: Portal colours' four sets, the chosen one ringed in tide with "On this browser"
  (`lk-raised:has(:checked)`, as step 30 listed for a selectable card).
  **In the kit from step 44** (`docs/look.md`, "Choices").
- **An error at the top of a form**: `--err` at 14% with the "!" sign; too many tries as an alert line with a clock.
  **In the kit from step 44** (`docs/look.md`, "Errors").
- **A password field with Show inside it**: a 40 px Clear glass button at the field's right end.
  **In the kit from step 44** (`docs/look.md`, "The small ones").
- **Numbered steps in wells**: a topic's steps, each a well with its number in a circle.
  **In the kit from step 44** (`docs/look.md`, "Dates, counts, steps and notes").

## Left out

- **The place and the crew in Today's next event** ("Oceanfront Park", "3/17 crew"): `GET today` has no venue and no
  number of volunteers needed, and nothing behaves differently in this step. The line is the day, the date, the time
  and how far away; the third stat is Volunteers, as before.
- **"Result claims to check", "Unpaid for Dec 19 · $60", "Waiting on the waitlist" as drawn**: Today's rows keep their
  own words (the mockup's are illustrative); the count pill is coral for new messages, gold for claims and outlined for
  the rest.
- **A status chip in the top bar** (the mockup's "Synced"): that is the door screen's (step 33).
- **The mockup's search words** ("People, pass codes, messages"): the box keeps its name, "Find a person, pass code or
  message".

## Done differently

- **The alerts stay the browser's own confirm.** Every alert in the portal (Mark as dealt with, the team's changes, the
  pass emails, and steps 33 and 34's) is `window.confirm`, which cannot be drawn in the kit and puts Cancel where the
  browser puts it. A kit alert (`lk-alert`, Cancel first) means making each of them wait for an answer, across every
  step's screens: left for a later step, so nothing behaves differently here. The journeys accept them as before.
- **The toast keeps its timing** (D3685 in part): a note fades after 6 seconds and Undo stays 10, as the team uses them.
- **The "Active" chip on Team** is a new word in the portal (not on the site): the row shows whether someone can sign in
  as a status chip (Active, Deactivated) beside the role, as the prompt asks.
- **Messages' filters lost their `chip` class**: the journey that found Mine by it now finds it by its role and name
  (the navigation "Show messages", the link "Mine"). Nothing else in a journey changed but the phone bar's place (14 px
  above the screen's end).
- **Shared rules stay.** `.card`, `.fld`, `.seg`, `.tag` and the others in the shared block still style steps 33 to 35's
  screens; step 32's screens set the kit's classes and its own blocks override the shared rules for them. The plain
  tags an event's Volunteers (step 33) uses (`.tag.vs-*`, `.msg.vol`) keep their rules in the messages and bookings
  blocks.
- **Reply and the thread are also an event's Volunteers'**: `replyPanel` and `threadOf` are Messages' and step 33's
  Volunteers calls them, so its reply form and thread are in the new look too (its screenshots are remade here).
- **The date tile sits on `--field`, not `--well`.** The mockup draws the month in coral on the well; in Sunrise
  `--coral-text` on `--well` is 4.46:1, under the 4.5:1 its 10 px words need, and on `--field` (the same tone a shade
  lighter there) it is 4.74:1. In the dark sets the two are close. A past event's tile shows its month in `--ink-3`
  instead of fading the tile (fading took it under 4.5:1 too).
- **An open message's time is `--ink-2`**: on the raised row, under the pointer, `--ink-3` fell under 4.5:1 in Sunrise.
- **The frame changes every portal screenshot.** The top bar, the titles, "?", Refresh and the 1152 px content are the
  frame's, so steps 33 to 35's views are remade too (listed in the pull request), with their own parts as they were.

## Speed

`node scripts/perf.mjs https://localhost:3443 --portal --runs 5` on the local stack, as an iPhone 13 with no slowdown,
on December 20, 2026, medians of five: `main` at `5dc476d` (before) and this step (after), the code swapped and the
server restarted between them, measured one right after the other against the same database (as step 23 in
[perf.md](../../../perf.md)).

| Step | Before | After |
|---|---|---|
| Today, first: first paint | 72 ms | 76 ms |
| Today, first: largest paint | 212 ms | 220 ms |
| Today, first: usable | 188 ms | 183 ms |
| Today, first: main thread busy | 215 ms | 215 ms |
| Today, first: requests, KB | 46, 946 KB | 46, 978 KB |
| Refresh: usable | 49 ms | 53 ms |
| Refresh: main thread busy | 18 ms | 22 ms |
| Today, returning: first paint | 164 ms | 176 ms |
| Today, returning: usable | 195 ms | 200 ms |
| Sign-in page, first: first paint | 72 ms | 76 ms |
| Sign-in page, first: largest paint | 132 ms | 148 ms |

Today's first paint and Refresh are within 10% (+4 ms each). What the step adds is 24 KB of `admin.css` (64 → 88 KB,
about 4 KB more gzipped on Vercel), and on the sign-in page one font file more (Barlow's 500 and 600 weights in
place of its 700, the weights the kit's fields and hints use; 22 KB more, and both are the ones the signed-in portal
loads anyway, so they are cached for it) and 4 KB more page. The sign-in page's largest paint (+16 ms, 12%) is its
words waiting for those weights; the page is usable 8 ms later (132 → 140
ms). An earlier pair of runs the same afternoon gave Today's first load as usable 151 → 173 ms: between runs of the same
code it moved from 151 to 188 ms, so the difference there is the machine, as the busy times of 20 to 30 ms that move
between runs (perf.md, step 23).

## The rows

9 applied, 2 in part, 7 kept as they were, 7 not applied, 3 another step's.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D0012 | Glassmorphism | drawn | Applied | Glass on the controls only: the phone's bottom bar and the computer's segmented places, the search fields, "?", Refresh, Sign-ups, Bookings, Take me there, the filters' chosen chip aside, the stage tabs, the toasts and the dialogs' header. The top bar, the panels and the cards stay opaque. |
| 2 | D1781 | Backdrop-filter cost control |  | Applied | At most three glass layers on any screen: the bar, a field or button over the ground, and a toast or a dialog's header. Glass inside glass (a button in a toast or a dialog) keeps the tint, rim and highlight with no second blur. |
| 3 | D0194 | Translucency tier system |  | Kept | Kept: the kit's steps (`--glass`, `--glass-solid`, the scrim from the set's well) are the only translucencies; no new alpha is added. |
| 4 | D4674 | Ground-keyed overlay scrim |  | Applied | The portal's dialogs use the set's well at 80% (whole in High contrast), as the public windows do. |
| 5 | D0655 | Critically damped spring |  | Applied | Every move in the frame (the bar's current place, the folds' chevrons, the sheets rising) uses `--spring`; colours and shadows use `--spring-fx`. |
| 6 | D0677 | Interruptible springs |  | Kept | Kept: CSS transitions retarget from where they are when the state changes again mid-way; nothing new is added. |
| 7 | D0654 | Spring physics model |  | Kept | Kept: the kit's two springs (step 28) are the model; no curve is added. |
| 21 | D0883 | Consequence-explicit dialogs |  | Kept | Kept: every alert on step 32's screens says what changes (Mark as dealt with: "Nothing changes in PayPal or on the sign-up"; Deactivate: "signed out everywhere at once"). |
| 22 | D2143 | Two-key destructive confirm |  | Not applied | Not applied: a confirm with Cancel is enough for a team of a few people; no modifier key is added. |
| 27 | D3783 | Action sheet |  | Not applied | Not applied: no screen of step 32's is a list of actions; a message's actions stay in the open message. |
| 28 | D3876 | Monochrome admin brand fill |  | Applied in part | The chosen place, the chosen filter and Send reply are ink at 92% on the ground's words; Check-in, New event, Reply, Sign in and Add to the team stay the Sun (one per view, as the rules say). |
| 34 | D3676 | The iOS sheet curve |  | Not applied | Not applied: a sheet rises with `--spring`, the kit's own curve; no other curve is added. |
| 37 | D3837 | Platform control-size table |  | Applied | Every tap target is 44 px or more: the bar's places 64, the "?" 32 px drawn with a 44 px hit area, the 40 px buttons with theirs. |
| 44 | D3685 | The four-second toast | drawn | Applied in part | The status line is a glass toast, above the bar on a phone, bottom centre; its timing stays as it was (a note 6 s, Undo 10 s): the journeys and the team rely on Undo's ten seconds. |
| 45 | D3686 | Toast focus hotkey |  | Not applied | Not applied: the status line is a polite live region, read out as it shows; no key is added. |
| 47 | D0882 | Type-to-confirm destruction |  | Not applied | Not applied: nothing on step 32's screens deletes anything for good; Deactivate can be undone with Re-activate. |
| 49 | D0894 | Permission-denied clarity |  | Kept | Kept: an owner's place opened by staff shows nothing of theirs and Today opens; the help says who can do what. |
| 50 | D0380 | Modal dialog |  | Kept | Kept: the portal's dialogs are modal, centred on a computer and a sheet from the bottom on a phone. |
| 51 | D0615 | Copy-confirm morph |  | Not applied | Not applied: Copy (the temporary password) says "Copied." under the well, as before; the button is not swapped for a tick. |
| 54 | D4011 | Four-authority target table |  | Applied | As row 37: 44 px at least everywhere on step 32's screens, the bar's places 64. |
| 60 | D0268 | Hold-to-confirm |  | Not applied | Not applied: a press and a confirm, as before. |
| 63 | D0381 | Native dialog element |  | Kept | Kept: the portal's windows are dialogs opened with showModal; the alerts stay the browser's own confirm (Done differently). |
| 67 | D3705 | Never-animate keyboard actions |  | Applied | Moving through the places with the keyboard shows focus at once; the only movement is the chosen place's colour, on `--spring-fx`. |
| 96 | D2269 | Hover-only content audit |  | Applied | Nothing is behind hover: a row's hover tint and underline only echo its link; the chevrons, counts and words are always shown. |
| 98 | D2342 | Vestibular trigger audit |  | Applied | No parallax, spin or zoom; sheets rise and toasts arrive, and with reduced motion or Motion off nothing moves. |
| 8 | D0871 | Offline action queue | drawn | Step 33 | The door screen's (step 33): Today and the quick places have no queue of their own. |
| 10 | D0872 | Sync status glyphs | drawn | Step 33 | The door screen's list (step 33). |
| 14 | D0870 | Offline detection badge | drawn | Step 33 | The door screen's (step 33). |
