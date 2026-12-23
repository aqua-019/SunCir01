# Step 33: what was applied

An event and event day in the 0.6 look: an event's screen (its header and its parts' tabs), Sign-ups and a sign-up
open, Remove, the door screen (Find, Scan, the offline chip, the found sign-up, "Paid, check in", Undo, the walk-up),
Results, Details, Photos (and the photo list the media screen shares), the waitlist, Volunteers and New event. Each part
changed only inside its own blocks ([../../look.md](../../look.md), "Parts and their owners"): the event, sign-ups,
details, results, photos, door, portal-waitlist and volunteers blocks of `public/admin/admin.css`, and step 33's block
of `e2e/support/views.js`. The kit (`look.css`, `look.js`) did not change. What the team sees:
[../../portal.md](../../portal.md), "Step 33: an event and event day in the 0.6 look".

Side by side with the mockup (`mockup-portal.html` draws the door and an event's sign-ups on a phone in Dusk, Graphite
and Sunrise; it draws no computer and no High contrast):

- The door: [Dusk](step-33/door-vs-mockup-dusk-390.jpg), [Graphite](step-33/door-vs-mockup-graphite-390.jpg),
  [Sunrise](step-33/door-vs-mockup-sunrise-390.jpg).
- Sign-ups: [Dusk](step-33/signups-vs-mockup-dusk-390.jpg), [Graphite](step-33/signups-vs-mockup-graphite-390.jpg),
  [Sunrise](step-33/signups-vs-mockup-sunrise-390.jpg).
- Both in [High contrast](step-33/door-signups-high-contrast-390.jpg).
- On a computer, in Dusk and Sunrise: the door ([Dusk](step-33/door-dusk-1440.jpg),
  [Sunrise](step-33/door-sunrise-1440.jpg)), Sign-ups ([Dusk](step-33/signups-dusk-1440.jpg),
  [Sunrise](step-33/signups-sunrise-1440.jpg)), Results ([Dusk](step-33/results-dusk-1440.jpg),
  [Sunrise](step-33/results-sunrise-1440.jpg)) and Details ([Dusk](step-33/details-dusk-1440.jpg),
  [Sunrise](step-33/details-sunrise-1440.jpg)).

## The numbers

The portal's section is shared by steps 32 to 35, each for its own screens (ledger.md). Step 33 takes the rows whose
subject falls on an event's screens and the door: offline and sync (the door's queue), status glyphs, conflict (Details'
"changed elsewhere"), undo, destructive actions and their dialogs (Remove, Delete a draft), permission (the camera,
owners' parts), reordering without a pointer (Photos), and the glass, motion and target rows as they fall on these
screens: 30 rows, 3 drawn. The three drawn rows step 32 gave to step 33 (D0871 offline action queue, D0872 sync status
glyphs, D0870 offline detection badge) are applied, D0872 in part. Some rows were also step 32's, for its own screens;
they are recorded again here for step 33's.

| Section | Rows | Drawn | Applied | In part | Kept as they were | Not applied |
|---|---|---|---|---|---|---|
| Layer 2 team portal | 30 | 3 | 14 | 3 | 6 | 7 |

The other 70 rows of the section are steps 32, 34 and 35's (the frame, Numbers, Activity, Editor Mode) or name nothing
step 33 draws (dashboards, maps, charts, shortcut systems, other sites' stylesheets).

## What changed, part by part

| Part | 0.6 look |
|---|---|
| An event's header | "‹ Events" small Clear glass (32); the name in Condensed 800 at 34 px; "Sat, Jun 15, 2030 · 5 sign-ups · $90.00 to collect" in ink 2; the status and the card's links (the public page, Sign-ups, claims to check) as outline tags; the totals as wells, Owes ringed in gold; Open the door screen a full-width Ledge 48 |
| The parts | glass segmented tabs (40) with the chosen one's sliding chip; on a phone the row scrolls sideways, its edges fading (D2190) on the side that has more, and the current tab is scrolled into view on every change |
| Sign-ups | Email entrants as a panel row; Find as a sticky glass field with its icon; the filters as chips with their counts; the rows in one panel, each with its name, "2 people · Card" in ink 2, a status chip with sign and word (✓ In in `--ok`, ◐ Owes in gold, ○ Paid outlined, ↺ Refunded in `--err`) and a Note outline tag |
| A sign-up open | a raised panel: people with Check in as Ledge and Undo as Clear; Owes $X as the gold count chip with the methods as a grid of Ledge buttons and "Check in, still owes" as a Start-line cut; the payment's chip, its changes in a fold with the status and methods as glass segmented tabs and the note as a filled field; PayPal's block with the capture id in ink 3 and flags as `--err` chips with words; the answers; "Accepted the waiver of version N" with Read it (a Start-line cut) opening the waiver as a sheet; the team note (filled, Save note as Ledge); corrections in a fold (owners); Email the pass again Clear glass |
| Remove (owners) | a Start-line cut, "Remove this sign-up", opens an alert (a sheet on a phone, a dialog on a computer): the pass and its people, what is lost, what was paid (a gold-ruled warning), the last four of the pass code and the reason as filled fields, Cancel first (Clear 48) and Remove last (Ink 48); focus goes back to the button |
| The door | "‹ Sign-ups" small Clear glass and the offline chip ("Offline · 2 to send", the kit's dot in gold) in one row; the title and "Sat, Jun 15 · door"; three stats in wells; Find as a glass field with its icon and a clear button; Scan a pass (Clear 48) and ＋ Add a walk-up (Ledge 48), 8 px apart; the found sign-up as a raised card with the names, "Pass …A4H8 · 3 people", Owes as the gold count chip and "not paid yet"; "Paid, check in: how did they pay?" over the methods as a grid of Ledge 48 buttons, 3 across; "Check in, still owes" a Start-line cut 48; a glass toast with ✓, the words and Undo |
| Scan | full screen and dark in every set (black at 92%), the camera in a glass frame, Close the camera as a Clear glass circle at the top; Escape closes it and focus stays in it |
| The walk-up | an opaque sheet rising from the bottom (its grabber, its top corners round, the kit's raised shadow and a 1 px glass edge, without the inset highlight on its top edge): filled fields, Adult or youth as glass segmented tabs, "Email, for the pass", "Next: hand them the phone" as the Sun, the waiver, then paying with the methods as Ledge buttons and "Add the walk-up" as the Sun |
| Results | a claim to check at the top, as a panel with Assign (Ledge) and Dismiss (cut); the challenges as glass segmented tabs; entering in filled fields with Save as Ledge 48; place numbers and points; Enter a heat with its rows in wells (✓ saved, ! to fix); Paste a list as a filled textarea and its rows; Make it the record as small Clear glass; the publish panel with "Live on the site" as an `--ok` chip, Publish as the Sun and Take down (owners) a cut |
| Details | the form in panels by group, filled fields; the running order's lines with Remove line as a small cut; warnings as panels with a gold rule, "!" and words; "Someone else saved this event since you began" as an alert; Save changes the Sun; Delete (a draft) a cut that opens an alert, Cancel first, Delete last as Ink |
| Photos | the photo-permission panel; Choose photos or videos the Sun; the queue's rows with a bar in `--tide` and their words, Try again Ledge, Remove a cut; each photo or video a media card with its words in a panel under it; Show on the site as the kit's switch; Up and Down small Clear glass |
| Waitlist | each person's state as a chip (Waiting quiet, Offered gold, Signed up `--ok`); Offer a spot Ledge; Remove a small cut, with Undo in the toast; the owners' export Clear glass |
| Volunteers | each offer's state as a chip and as glass segmented tabs (Offered, Confirmed, Not needed); Reply Clear glass; Email the volunteers opens the composer |
| New event | the form in a panel as Details', the kind as glass segmented tabs, Save the draft the Sun; "Or start from an earlier event": the eight newest as a list of rows to choose from (name, day and status), filling the form as "Make a new event from this one" does |

With Motion off or reduced motion nothing slides, rises or fades (the tabs' chip and the sheets included); without
backdrop-filter, or with reduced transparency, the glass is `--glass-solid`; High contrast has no pattern and no blur.
Every screen keeps to one Sun at a time: Sign-ups and the door have none (the methods are Ledge), Results has Publish,
Details Save changes, Photos Choose, New event Save the draft, and the walk-up the step's own next button.

## For the kit

What step 33 built in its own blocks because the kit has no such component, for step 36 (or a later kit change) to take in:

- **Segmented tabs that scroll**: `lk-seg` is one row that does not scroll, and `look.js` measures the sliding chip with
  `getBoundingClientRect`, which leaves out a row's own `scrollLeft`. The parts' tabs sit in a box that scrolls
  (`.ev-parts-box`), with the fading edges as a mask on the side that has more, and the current tab kept in view.
  **In the kit from step 44** (`docs/look.md`, "Segmented rows").
- **Segmented tabs that are links**: as step 32 found for the places, `lk-seg` draws the chosen one for
  `aria-current`; the parts are links with `aria-current="page"`.
  **In the kit from step 44** (`docs/look.md`, "Segmented rows").
- **A status chip with a sign of its own**: `lk-status` always draws its dot; the sign-ups' chips (✓ In, ◐ Owes, ○ Paid,
  ↺ Refunded) put the sign in the words and take the dot away (`::before{content:none}`), and Owes is gold
  (`--tone:var(--gold)`), which the kit has no variant for.
  **In the kit from step 44** (`docs/look.md`, "Status chips").
- **A gold status chip** (Owes, Offered): `lk-status` has ok, err, sun and quiet; gold is set with `--tone`.
  **In the kit from step 44** (`docs/look.md`, "Status chips").
- **A search field with a clear button**: the door's Find has its icon and ✕ inside `lk-search`.
  **In the kit from step 44** (`docs/look.md`, "Search").
- **An alert with a form in it**: Remove's alert holds two filled fields and an error line between its words and its
  buttons; `lk-alert` is words and buttons only.
  **Step 44**: `lk-alert` holds it as it is, with `lk-field` and `lk-error` (group 6): Remove's own spacing is all that is left.
- **A sheet that is part of the page**: the walk-up is a bottom sheet drawn in place (not a dialog), opaque, with the
  grabber and the rise.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **A dark full-screen viewer for a camera**: as step 31's photo viewer, black at 92% in every set, with a glass frame
  and a Clear glass close circle.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **A grid of Ledge buttons**: the payment methods, 3 across at the door, and in an open sign-up 3 across on a phone and 6 on a computer.
  **Step 44**: a grid of `lk-ledge`: how many across is each screen's own.
- **A stat in a well** (step 32 listed it): the door's three, and an event's totals, with Owes ringed in gold.
  **In the kit from step 44** (`docs/look.md`, "Stats in wells").
- **A panel row**: Email entrants, a row of a panel that opens something (its words and its hint).
  **In the kit from step 44** (`docs/look.md`, "Rows").
- **A warning panel**: a panel with a gold rule at its start, "!" and words (Details, Remove's "marked paid").
  **In the kit from step 44** (`docs/look.md`, "Dates, counts, steps and notes").
- **A media card with a switch**: the photo list's cards, with the words in a panel under the media and Show on the
  site as `lk-switch`.
  **In the kit from step 44** (`docs/look.md`, "The small ones").
- **A progress bar**: the upload queue's, in `--tide`; the kit has none.
  **In the kit from step 44** (`docs/look.md`, "Podium, bars and the rail").
- **A choosable list row**: New event's earlier events, a row that is a button with two lines and a chevron.
  **In the kit from step 44** (`docs/look.md`, "Rows").

## Left out

- **"Slide to send 3 emails"** (the mockup's Email entrants): the composer and how it sends are step 34's; Email
  entrants on the event is a panel row that opens it, as before.
- **A note's words on a sign-up's row** ("note: bringing a stroller"): the row shows the Note tag; the note is on the
  open sign-up, as before, so the list stays short.
- **"Rosa, Lucia and Mateo Delgado"**: the found card names each person in full, as before (the mockup shortens a
  family's name; the journeys and screen readers use the full names).
- **"Owes $40" without cents**: the portal's amounts keep their cents ("Owes $40.00"), as everywhere in the portal.
- **"Synced" in Today's top bar**: the chip is the door's only; nothing else in the portal queues.
- **Up and down on the running order** (Details): the schedule is saved in time order, so a line's place comes from its
  time; nothing to move. Photos keep their Up and Down.

## Done differently

- **The offline chip's icon is the kit's dot**, in gold as the mockup draws it, with the words that say which
  ("Offline", "Offline · 2 to send", "2 to send" after a dead spot, "Sending 2"). The portal draws its icons as text and the dot reads the
  same in every set. It is not a live region: the status line under Find says what happened, as before.
- **The door's status line is a toast with Undo** after a check-in or "Paid, check in": Undo takes back the people that
  action checked in (the card keeps its own Undo per person). It stays until the next action, as the status line did.
- **The walk-up is a sheet drawn in the page, not a modal dialog**: the person signs the waiver on the phone, and the
  sheet keeps the door's place under it, as before; it is opaque, as a sheet is.
- **The walk-up sheet has no inset highlight on its top edge.** `--depth-raised` starts with a 1 px inset highlight. On a sheet this large Chromium drew its round top corners one of several ways when the machine was busy (CI's screenshots failed on them), and without it the same way every time. Its outer shadow and the 1 px glass edge stay.
- **Remove and Delete are the kit's alert** (step 32 left the portal's alerts as the browser's confirm): both ask
  for more than yes or no (Remove the pass code's last four and a reason, as before), so they were already forms.
  The payment changes' confirms stay the browser's, as step 32 says.
- **Show on the site is a switch**: turning it off on a photo the site uses shows the warning under it, with Keep it
  shown and Hide it anyway (Ink); the switch stays on until Hide it anyway. Two journeys now find it as the switch
  "Show on the site" (they found a checkbox) and press Hide it anyway.
- **Scan's Stop is "Close the camera"**, a Clear glass circle with ✕; the journey that checks the camera stops now
  looks for that name.
- **A claim to check comes first on Results**, above the publish panel, as the mockup's open claims at the top.
- **New event's rules are in the details block**: `admin.css` has no new-event block, and New event shares Details'
  form.
- **Email entrants is a panel row around a button**: the composer (step 34) writes its own words on the button it
  opens from, so the row's hint is beside it, not in it.

## Speed

The door screen as an iPhone 13 (Chromium, no slowdown) on the local stack, on December 21, 2026: `main` at `5b76f35`
(before) served from a worktree on its own port and this step (after), measured in turns against the same database,
20 runs each (two of 5 and one of 10, pooled). The open time is from asking for `#event/jun15/door` (its files cached,
as on a phone that has been there) to Find focused with the numbers drawn; find is the time each of the seven keys of
"delgado" takes to draw its list or card, style and layout included.

| Measure | Before | After |
|---|---|---|
| The door screen opens (median) | 87 ms | 82.5 ms |
| Find as you type, per key (median) | 1.78 ms | 2.10 ms |
| Find as you type, per key (90th percentile) | 2.14 ms | 3.04 ms |

Opening is within 10% (a little quicker). Find as you type is 0.3 ms a key slower (18%): the found card now draws the
kit's buttons (each Ledge or cut has its own layers), the gold chip and the methods' grid, and each key draws the card
again, as before. At 2 ms a key it is a small part of one frame (16.7 ms); on a phone four to six times slower it stays
inside one. The matching is as before; only what the card draws is new.

## The rows

14 applied, 3 in part, 6 kept as they were, 7 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 8 | D0871 | Offline action queue | drawn | Applied | A check-in made with no signal waits on the phone (through a reload) and goes by itself when the signal is back; the chip says how many wait, the list under Find says which, with Send now. A payment never waits. |
| 10 | D0872 | Sync status glyphs | drawn | Applied in part | Each waiting check-in says "Waiting to send" on its card and in the list under Find, and the chip counts them ("Sending 2" while they go); the states are words with the kit's dot, not a set of icons. |
| 14 | D0870 | Offline detection badge | drawn | Applied | The door's chip: "Offline" as soon as the browser loses its signal, beside "‹ Sign-ups", never in the way; it goes once the signal is back and nothing waits. |
| 12 | D1670 | Offline write queue |  | Kept | Kept: the queue (step 24) replays check-ins in the order they were made, once each. |
| 18 | D2437 | Background Sync queueing |  | Not applied | Not applied: the portal has no service worker; the queue goes when the signal is back or the door screen opens. |
| 19 | D1700 | Sync status iconography |  | Applied in part | As row 10. |
| 11 | D0873 | Conflict resolution dialog |  | Not applied | Not applied: Details says "Someone else saved this event since you began" as an alert, and to discard the changes to see it as it is now; there is no merge, as before. |
| 13 | D2850 | Sync engine conflict surfacing |  | Kept | Kept: nothing on step 33's screens merges by itself; a change made elsewhere is said, never folded in silently. |
| 42 | D1682 | Conflict UI surfacing |  | Not applied | As row 11. |
| 41 | D1675 | Undo/redo history stack |  | Not applied | Not applied: one Undo for the last action (the door's toast, the waitlist's Remove), as before; no history. |
| 95 | D3791 | Interruption page |  | Applied | Remove and Delete stop in an alert that says what is lost before anything goes. |
| 21 | D0883 | Consequence-explicit dialogs |  | Applied | Remove's alert says the people and places it frees, that it cannot be undone, and what was paid (and, paid online, that the money stays in PayPal); Delete's says the draft goes for good. |
| 47 | D0882 | Type-to-confirm destruction |  | Kept | Kept: Remove asks for the last four characters of the pass code, as before, now in the alert. |
| 22 | D2143 | Two-key destructive confirm |  | Not applied | Not applied: the alert and its typed check are enough; no modifier key. |
| 60 | D0268 | Hold-to-confirm |  | Not applied | Not applied: Remove is pressed, not held. |
| 50 | D0380 | Modal dialog |  | Applied | Remove's and Delete's alerts are modal (focus inside, Escape closes, focus goes back to the button that opened them); a sheet on a phone. |
| 63 | D0381 | Native dialog element |  | Applied | Both alerts are `<dialog>` with `showModal` and `role="alertdialog"`, as the waiver window is. |
| 49 | D0894 | Permission-denied clarity |  | Kept | Kept: staff see why they cannot change a comp, refunded or online payment, and Details read-only; Remove, corrections and Take down show to owners only. |
| 35 | D3797 | Permission primer screen |  | Not applied | Not applied: Scan a pass says what it does, and the browser asks for the camera; if it is refused, the door's status line says so and to type the name or the last four instead. |
| 97 | D2278 | Keyboard drag-and-drop parity |  | Kept | Kept: photos and videos are ordered with Up and Down buttons, nothing to drag. |
| 1 | D0012 | Glassmorphism |  | Applied | Glass on controls only: the tabs, Find, Scan, the chip, Back, the toast, Clear buttons and the scan's frame. Panels, cards, wells and the walk-up sheet stay opaque. |
| 2 | D1781 | Backdrop-filter cost control |  | Applied | At most three glass layers: the places' bar, the sticky Find (or the tabs), and a toast; glass inside glass (Undo in the toast, Clear in an alert's header) has no second blur. |
| 5 | D0655 | Critically damped spring |  | Applied | The tabs' chip, the sheets rising and the toast arriving use `--spring`; colours use `--spring-fx`. |
| 37 | D3837 | Platform control-size table |  | Applied | Every tap target is 44 px or more; the door's buttons and methods are 48. |
| 54 | D4011 | Four-authority target table |  | Applied | As row 37. |
| 44 | D3685 | The four-second toast |  | Applied in part | The door's status line is a glass toast with Undo, under Find; it stays until the next action, as the status line did (at the door a team member looks away and back). |
| 67 | D3705 | Never-animate keyboard actions |  | Applied | Moving through the tabs or the methods with the keyboard shows focus at once; nothing moves for a key. |
| 96 | D2269 | Hover-only content audit |  | Applied | Nothing is behind hover: the chips, signs, counts and actions are always shown. |
| 98 | D2342 | Vestibular trigger audit |  | Applied | No parallax, spin or zoom; the camera opens without zooming; with reduced motion or Motion off nothing moves. |
| 33 | D2427 | Bulkhead failure isolation |  | Kept | Kept: a part that fails to load (Results, Photos, the waitlist) says so with Try again in its own place; the header, the tabs and the other parts still work. |
