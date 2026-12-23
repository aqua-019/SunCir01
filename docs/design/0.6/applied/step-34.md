# Step 34: what was applied

More's working screens in the 0.6 look: Photos and video (`#media`: the storage meter, uploads that never finished, the
filter, the home page's strip, the gallery's order, the reel's and the drone's slots, and the alerts for what the site
uses), Email (the composer, slide to confirm, sending, the history and one message), Numbers (the chart, the tiles, each
event, how people paid, the returning athletes and the download) and Activity. Each part changed only inside its own
blocks ([../../look.md](../../look.md), "Parts and their owners"): the email, media, numbers and activity blocks of
`public/admin/admin.css`, and step 34's block of `e2e/support/views.js`. The kit (`look.css`, `look.js`) did not
change. What the team sees: [../../portal.md](../../portal.md), "Step 34: Photos and video, Email, Numbers and Activity
in the 0.6 look".

Side by side with the mockup (`mockup-portal.html` draws Numbers and the slide to send on a phone in Dusk, Graphite and
Sunrise; it draws no computer, no High contrast, and none of Photos and video, the Email screen or Activity):

- Numbers: [Dusk](step-34/numbers-vs-mockup-dusk-390.jpg), [Graphite](step-34/numbers-vs-mockup-graphite-390.jpg),
  [Sunrise](step-34/numbers-vs-mockup-sunrise-390.jpg).
- The slide to send (the mockup draws it under an event's sign-ups; here it is the composer's, under the preview):
  [Dusk](step-34/slide-vs-mockup-dusk-390.jpg), [Graphite](step-34/slide-vs-mockup-graphite-390.jpg),
  [Sunrise](step-34/slide-vs-mockup-sunrise-390.jpg).
- On a phone in Dusk: [Photos and video, Email, Sending and Activity](step-34/phone-dusk-390.jpg).
- In [High contrast](step-34/high-contrast-390.jpg): Numbers, the composer, Email and Photos and video.
- On a computer, in Dusk and Sunrise: Numbers ([Dusk](step-34/numbers-dusk-1440.jpg),
  [Sunrise](step-34/numbers-sunrise-1440.jpg)), the composer ([Dusk](step-34/composer-dusk-1440.jpg),
  [Sunrise](step-34/composer-sunrise-1440.jpg)), Email ([Dusk](step-34/email-dusk-1440.jpg),
  [Sunrise](step-34/email-sunrise-1440.jpg)), Photos and video ([Dusk](step-34/media-dusk-1440.jpg),
  [Sunrise](step-34/media-sunrise-1440.jpg)) and Activity ([Dusk](step-34/activity-dusk-1440.jpg),
  [Sunrise](step-34/activity-sunrise-1440.jpg)).

## The numbers

The portal's section is shared by steps 32 to 35, each for its own screens (ledger.md). Step 34 takes the rows whose
subject falls on its screens: activity, chart, dashboard and density (Numbers and Activity), status (a message's
progress and each recipient's state), confirm, dialog, undo and interruption (slide to confirm, Stop, the alerts for what
the site uses), keyboard reordering (the gallery's order and the strip), the upload slot (Photos and video), bulkhead
failure (each part's own error), and the glass, motion and target rows as they fall on these screens: 30 rows, 2 drawn.
The two drawn rows left to it (D0012 glass, D3685 the toast) are applied, D3685 in part. Some rows were also step 32's
or 33's, for their own screens; they are recorded again here for step 34's.

| Section | Rows | Drawn | Applied | In part | Kept as they were | Not applied |
|---|---|---|---|---|---|---|
| Layer 2 team portal | 30 | 2 | 16 | 3 | 3 | 8 |

The other 70 rows of the section are steps 32, 33 and 35's (the frame, an event and the door, Editor Mode) or name
nothing step 34 draws (maps, shortcut systems, sync engines, other sites' stylesheets).

## What changed, part by part

| Part | 0.6 look |
|---|---|
| The photo store's meter | a panel: "Photo store", the kit's bar (`lk-meter`) in `--tide` with "412 MB of 1,000 MB" beside it; from 80% the bar and a status chip "Nearly full" in gold; from 95% the bar in `--err` and a chip with its sign, "! Full: uploads stop"; the meter is named by its heading and described by its words. Both photo screens show it (Photos and video, and an event's Photos part) |
| Unfinished uploads | a panel, "Unfinished uploads", with how many and that they are not on the site; Clear unfinished uploads a Start-line cut (owners), "An owner can clear them." for staff |
| The filter | filter chips with their counts: Everything, Hidden, Not on an event, and each event with photos or videos ("June Circuit · Jun 15"), the chosen one pressed |
| The home page's strip | four numbered slots (1 to 4), each a media card with its words and Up and Down, an empty slot a well |
| The gallery's order | a panel of rows, each a thumbnail, its words and Up and Down as small Clear glass |
| The reel's and the drone's slots | media cards, the caption in the card's corner, the words in a panel under it; an empty slot a well with what goes there |
| What the site uses | hiding or deleting a photo or video the site uses (live or in the draft) opens the kit's alert, Cancel first: "On the site", "Hide “Sunset over the pier”?", where it is used and what hiding (or deleting) does, "Keep it shown" (or "Keep it", Clear 48) and "Hide it anyway" (or "Delete it anyway", Ink 48); focus goes back to the switch or button |
| The composer | full screen on a phone, over the ground, with its own solid top bar ("Email entrants", Close) and focus kept inside; on a computer a panel of two columns, the form beside the email as it will look (sticky). Who gets it as glass segmented tabs with their counts (Everyone 5, Unpaid 3, Picked 0); the picks as rows with the kit's checkboxes in a raised list; Subject and Message filled; "Include each sign-up’s pass" the kit's switch; Preview a Ledge button |
| The preview | a raised panel: the count in bold ("5 emails, one to each address, for 5 sign-ups."), the left-out test addresses and the day's limit in ink 3, a limit that will not fit as a panel with a gold rule, the email as it will look in a well, Send a test to me Clear glass, and the slide |
| Slide to confirm | the kit's `lk-confirm`, 48 px: "Slide to send 5 emails" on the track, the knob a button named "Send 5 emails". A tap nudges it; a drag past 90% sends; Enter or Space on the knob sends. Once confirmed the track says "Sending" and the knob is disabled. It sends the preview's count as `expected_count` |
| Sending | "Sending: 2 of 5 emails sent." in bold; the kit's bar in `--tide` with "2 of 5" beside it (the bar named "Emails tried so far"); failed and not sent in ink 3; Stop a Start-line cut that asks in the kit's alert (Cancel first, Stop last); Continue the Sun; a limit reached as a panel with a gold rule and when it can go on |
| The history | the kinds as filter chips (All, To entrants, Passes, Team notices, Tests, Replies); "Not finished" first, each a panel with a gold rule, its bar, "Last paused because the daily email limit is reached.", Continue (the Sun) and Stop (a cut); then one panel of rows: the subject, the kind as an outline tag, the event and who sent it, the counts as status chips with their words (2 sent, 1 failed, 3 still queued) and the time in ink 3; Show older emails Clear glass |
| One message | its facts as a list, the email in a well, "Try the one that failed again" as Ledge 48, and "Who it went to (5)" as the kit's table: the address, its state as a status chip (Sent `--ok`, Failed `--err`, Not sent quiet, Queued), the time and why in words |
| Numbers | Event a filled select; "Compare with past events (3)" as filter chips, the chosen event first as a pressed chip of its own and each past one "vs Oct 14", three at most (the rest disabled, with why under them); the chart in a panel; the tiles as wells, 2 across on a phone and 4 on a computer, the numbers in the display face; Show as a table Clear glass; the tables the kit's (`lk-table`, numbers to the right); each event a panel of rows |
| The chart | bars in `--coral` with a 1 px `--coral-text` edge (on Sunrise's cream the coral alone is faint), the total so far in `--ink`, 3 px, with its dots; the past events in `--ink-3` (solid), `--mauve` (long dashes) and `--tide` (short dashes), 2 px; the grid in `--line`, the words in `--ink-2`; the key draws each line with its own dash. `charts.js` reads every colour from the tokens (`palette()`) and the chart is drawn again when the portal's colours change |
| How people paid (owners) | a panel: for the chosen event and for every event, a bar of the ways people paid, each in its colour (online `--tide`, at check-in `--mauve`, comp `--gold`, free `--ink-3`, refunded `--ink-2`), the still unpaid striped in `--coral`, and beside it the kit's table: each way with its swatch, sign-ups, share in words ("67%", worked out on the server, adding up to 100) and dollars |
| The returning athletes and the download (owners) | the number in a well with its words; Show who as before; Download the numbers Clear glass with what the file holds and that it has no name in it |
| Activity (owners) | Person, Event and Kind as filled selects; each day's heading in condensed caps, ink 3; the day's rows as a panel, each the sentence over who did it and when (who in ink 2, the time in ink 3); Show older Clear glass, full width |

With Motion off or reduced motion nothing slides, rises or fades (the slide's knob goes back without moving, the tabs'
chip jumps); without backdrop-filter, or with reduced transparency, the glass is `--glass-solid`; High contrast has no
pattern and no blur. Every screen keeps to one Sun at a time: Photos and video has Choose photos or videos, the
composer none (Preview is Ledge and the slide is its own control), sending and a paused message Continue, Numbers and
Activity none.

## Slide to confirm, and where it is used

Wherever the portal sends one email to many people it now asks with the kit's slide instead of the browser's "Send N
emails now?" confirm:

- **The composer for an event's entrants** (Email entrants, owners): "Slide to send N emails", N the preview's count.
- **Email the volunteers** (an event's Volunteers part, step 26): the same composer with the volunteers' audiences, so
  the same slide ("Slide to send 2 emails").

It is never shown before a preview, nor after a change to the message or who gets it (the preview says to preview it
again). One email stays a button: Send a test to me, Email the pass again, a reply to a message. Today's waiting passes
(step 32's row) stay a button too: each is one sign-up's own pass, taken in batches, with nothing to read before it goes.

## For the kit

What step 34 built in its own blocks because the kit has no such component, for step 36 (or a later kit change) to take in:

- **A meter with its state**: `lk-meter` is the bar; the words beside it ("412 MB of 1,000 MB") and the chips for its
  states ("Nearly full" in gold, "! Full: uploads stop" in `--err` with a sign) are the media block's. The bar's colour
  follows the state through `currentColor`.
  **In the kit from step 44** (`docs/look.md`, "Podium, bars and the rail").
- **A gold status chip** (step 33 listed it): "Nearly full" sets `--tone:var(--gold)`.
  **In the kit from step 44** (`docs/look.md`, "Status chips").
- **A status chip with a sign instead of its dot** (step 33 listed it): "Full: uploads stop" draws "!" in a ring.
  **In the kit from step 44** (`docs/look.md`, "Status chips").
- **Filter chips that are radios**: the Email kinds are a form (radios in labels, so the choice works without
  script); `lk-filters` styles `aria-pressed` and `aria-selected`, so the checked label is drawn with `:has(:checked)`.
  **In the kit from step 44** (`docs/look.md`, "Filters and a table of lines").
- **A pressed chip that is not a button**: Numbers' chosen event leads the comparison chips as a chip that only says
  which event is chosen.
  **In the kit from step 44** (`docs/look.md`, "Filters and a table of lines").
- **A full-screen panel on a phone**: the composer, fixed over the screen with its own solid top bar and focus kept
  inside, and a panel of two columns on a computer.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **A stacked bar with a striped part**: How people paid, drawn as SVG with a pattern for the stripes, its parts in
  token colours, round at the ends; the kit has no bar of parts.
  **Step 44**: drawn as SVG by `portal-numbers.js`, in the set's tokens.
- **A chart's key**: a line drawn with its colour and dash beside each name.
  **Step 44**: drawn with its chart.
- **A number in a well** (steps 32 and 33 listed it): the tiles and the returning athletes.
  **In the kit from step 44** (`docs/look.md`, "Stats in wells").
- **A numbered slot**: the home page's strip, four media cards each with its number.
  **In the kit from step 44** (`docs/look.md`, "The small ones").
- **Slide to confirm and screen readers**: the kit sends on a click with no pointer (`detail` 0, Enter or Space). A
  screen reader's double tap on a phone may arrive as a pointer click, which only nudges: the knob's name says what it
  sends, and the kit should be checked with VoiceOver and TalkBack in step 36 (Playwright's keyboard path is tested).
  **Step 44**: a check with a phone in the hand, which this session cannot make: still open.

## Left out

- **The mockup's card around the slide** ("Email entrants", "Parking moves to 2nd Street", "With each sign-up's pass ·
  3 emails"): the slide ends the preview, which already shows the subject, the count and the pass, so nothing is said
  twice.
- **The mockup's four wells on Numbers** ("3 going · Dec 19", "2 on the waitlist", "4 no-shows · Oct 14", "6 came back
  twice"): the tiles are the chosen event's (people going, made ahead, walk-ups, checked in, no-shows, volunteers, the
  waitlist), as step 27 made them, and a past event's no-shows are on its own Numbers and in Each event; how many came
  back is its own panel (owners), with Show who.
- **"3 today" at the line's end and the axis words "−21 days" and "event"**: the chart keeps step 27's end label (the
  total) and its dates under the bars; a day's numbers are read out by tapping it.
- **One line for the chosen event, without bars**: the bars (sign-ups each day) and the total line stay, as step 27
  made them; the colours are the prompt's.
- **Card, Cash and PayPal as the ways people paid, with a legend of dots**: the ways are the database's (at check-in by
  method, online, comp, free, refunded, still unpaid), and the legend is the table beside the bar, with the counts,
  shares and dollars in words.
- **Hold-to-confirm with a radial** (D0268): slide to confirm is the kit's way.
- **The browser's confirms on Delete (a photo the site does not use) and Clear unfinished uploads**: they stay the
  browser's, as step 32 left the payment changes'; only what the site uses gets the alert.

## Done differently

- **"Selected" is "Picked"** in who gets it, as the prompt names the tab; the value sent is `selected`, as before.
- **The pass is a switch, "Include each sign-up’s pass"**, with "Each email adds the people on the sign-up, their pass
  code and what they owe." under it (it was a checkbox, "Add each person’s pass code and what they owe"). It sends
  `include_pass` as before.
- **Stop asks in the kit's alert** (it was the browser's confirm), Cancel first, with the same words; a journey presses
  Cancel, then Stop.
- **What the site uses asks in an alert** (it was a warning drawn under the photo): the same words and the same two
  answers, now a modal dialog with Cancel first. On an event's Photos part (step 33's view) the list is the same code,
  so it asks the same way; step 33's journey that hides a used photo now answers the alert (`portal-layout.spec.js`).
- **"Download as CSV" is "Download the numbers"**, as the prompt names it; the same file. `portal-numbers.spec.js`
  finds the new name.
- **The shares are worked out on the server** (`sharesOf` in `lib/admin/numbers.js`: whole percents by the largest
  remainder, adding up to 100), so the page writes them as words and works out no number.
- **Coral is the same in the four sets**: Numbers' bars are `--coral` in each, so the journey that checks the chart in
  each set compares its inks and past lines, which differ, and the bars against the set's own `--coral`.
- **Activity puts who did it under the sentence** (in ink 2) with the time (in ink 3), so the sentence reads first;
  payments with no one shown say "PayPal".
- **Words that axe found too faint, now ink 2**: "Not finished" in an unfinished upload's place in the list (it was
  step 33's ink 3 on the well, and faded with a hidden item; the media block sets it to ink 2 and fades only a picture),
  and a recipient's codes and time on a striped row in Sunrise (the email block).
- **The recipients' table scrolls on its own and takes focus**: a region named by its heading ("Who it went to (5)"),
  with the focus ring, so a keyboard can scroll it (axe's scrollable-region-focusable).

## Speed

Numbers and Photos and video as an iPhone 13 (Chromium, no slowdown) on the local stack, on December 21, 2026: `main` at
`f17a967` (before) served from a worktree on its own port and this step (after), measured in turns against the same
database, four rounds of 10 each, the median of each round. Open is from asking for the place (its files cached, as on
a phone that has been there) to the screen drawn and laid out; draw is the part of that spent drawing the screen from
its answer, layout included.

| Measure (median of the rounds' medians) | Before | After |
|---|---|---|
| Numbers opens | 47.9 ms | 48.2 ms |
| Numbers draws | 26.4 ms | 28.4 ms |
| Photos and video opens | 37.9 ms | 43.7 ms |
| Photos and video draws | 8.8 ms | 14 ms |

Numbers is within 10% (opening 0.7% and drawing 7.6% slower: the chart reads its colours from the tokens once a draw,
and How people paid is a drawn bar). Photos and video opens 15% slower, about 6 ms: the screen now draws the meter, the
filter's chips with their counts, the reel's and the drone's slots and the strip's four numbered cards, and every
photo's row has the kit's buttons, so there are more layers to lay out (the same number of elements, 1,031 before and
1,046 after; the time is in the layout the page forces after each draw to keep the reader's place, as before). Taking
the glass off those buttons made no difference the rounds could tell. At 44 ms it is under three frames; on a phone
four to six times slower it stays the quarter of a second it was, give or take 30 ms. Nothing is fetched that was not
before.

## The rows

16 applied, 3 in part, 3 kept as they were, 8 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D0012 | Glassmorphism | drawn | Applied | Glass on controls only: the filter chips, the segmented tabs, the slide's track, Clear buttons and the composer's Close. The meter, the preview, the chart, the tables, the wells and the alerts stay opaque. |
| 44 | D3685 | The four-second toast | drawn | Applied in part | What an action did ("1 unfinished upload cleared.", "Stopped. 3 emails were not sent.") is the portal's toast (step 32), for as long as it stayed before; no four-second timer. |
| 2 | D1781 | Backdrop-filter cost control |  | Applied | At most three glass layers: the places' bar, a row of chips or tabs, and a toast; the slide's knob is opaque, and Clear buttons inside a panel have no second blur over glass. |
| 5 | D0655 | Critically damped spring |  | Applied | The slide's knob going back, the tabs' chip and a chip pressed use `--spring`; colours `--spring-fx`; no new curve. |
| 9 | D2985 | Immutable activity log |  | Kept | Kept: Activity reads the audit log, which is only ever added to; nothing on the screen changes it. It has no export of its own (Numbers' download is the one). |
| 15 | D0898 | Health-check dashboard |  | Not applied | Not applied: How the site is set up (step 32) says what is connected; Numbers counts sign-ups, not the site's health. |
| 17 | D3330 | Sticky sidebar map dashboard |  | Not applied | Not applied: no map and no sidebar; Numbers is one column on a phone and panels on a computer. |
| 21 | D0883 | Consequence-explicit dialogs |  | Applied | The alerts say where the photo or video is used and what hiding or deleting it does; Stop says everyone not yet emailed is marked not sent and that it cannot be undone. |
| 24 | D0841 | Crossfilter dashboards |  | Not applied | Not applied: one chart; choosing an event or a comparison draws everything on the screen again from one answer. |
| 30 | D0834 | Synced crosshair tooltips |  | Not applied | Not applied: one chart with one time axis; tapping a day reads its numbers out under it, as before. |
| 31 | D5713 | Search-by-image upload slot |  | Not applied | Not applied: Choose photos or videos is a button over the file picker (the Sun), as before; there is no search by image. |
| 33 | D2427 | Bulkhead failure isolation |  | Kept | Kept: a part that fails (Numbers' answer, the history, one message, a batch) says so in its own place with what to do; the rest of the screen works. |
| 37 | D3837 | Platform control-size table |  | Applied | Every tap target is 44 px or more (the chips 36 with a 44 px hit area); the slide, Stop, Continue and Try again are 48. |
| 41 | D1675 | Undo/redo history stack |  | Not applied | Not applied: a sent email cannot be taken back, and Stop and Clear cannot be undone; they ask first instead. |
| 47 | D0882 | Type-to-confirm destruction |  | Not applied | Not applied: a message that must stop should stop at once; Stop asks Cancel or Stop, and sending is a slide. |
| 50 | D0380 | Modal dialog |  | Applied | The alerts for what the site uses and Stop's are modal: focus inside on Cancel, Escape closes, focus goes back to the control that opened them. |
| 54 | D4011 | Four-authority target table |  | Applied | As row 37. |
| 60 | D0268 | Hold-to-confirm |  | Applied in part | Sending to many takes a deliberate gesture, the kit's slide past 90% (a tap only nudges), with Enter or Space as the keyboard's way; not a hold with a radial. |
| 63 | D0381 | Native dialog element |  | Applied | Both alerts are `<dialog>` with `showModal` and `role="alertdialog"`, as step 33's are. |
| 67 | D3705 | Never-animate keyboard actions |  | Applied | Enter or Space on the knob sends at once with nothing sliding; moving through the chips and tabs with the keyboard shows focus at once. |
| 70 | D4488 | Chart palettes as design-system tokens |  | Applied | The chart's colours are the portal's tokens, read by `SCCHARTS.palette()`; `charts.js` writes no colour (a test reads it for any), and the chart follows the portal's colour set when it changes. |
| 74 | D2194 | Container-driven card density |  | Not applied | Not applied: the tiles go from 2 across to 4 at 700 px by the page's width, as the portal's other screens do; the kit has no container queries. |
| 77 | D2538 | Palette density budget |  | Applied | The chart uses five colours (coral, ink, ink 3, mauve, tide) and How people paid six, each with its name in words beside it. |
| 78 | D1277 | Density modes |  | Kept | Kept: one spacing; Show as a table is the compact view of the chart, as before. |
| 89 | D3758 | Activity stream |  | Applied | Activity groups the team's actions by day, newest first, each a sentence with who did it and when, Show older for more. |
| 90 | D3787 | Delivery status tracker |  | Applied | A message's progress says where it stands in words and a bar, and one message lists each recipient's state, time and why, in order. |
| 95 | D3791 | Interruption page |  | Applied | Hiding or deleting what the site uses stops in an alert that says where it is used, before anything changes. |
| 96 | D2269 | Hover-only content audit |  | Applied | Nothing is behind hover: the counts, the shares, the meter's words and every action are always shown; a day's numbers come with a tap or a key, and the table has them all. |
| 97 | D2278 | Keyboard drag-and-drop parity |  | Applied in part | The strip's slots and the gallery's order move with Up and Down buttons; nothing is dragged. The slide is the one drag, and Enter or Space does the same. |
| 98 | D2342 | Vestibular trigger audit |  | Applied | No parallax, spin or zoom; the slide moves only under the finger; with reduced motion or Motion off nothing moves on its own. |
