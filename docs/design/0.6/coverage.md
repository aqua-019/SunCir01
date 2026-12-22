# 0.6 coverage: every page, section, window and screen, and who outfits it

Every part of both layers is listed once, with the step that brings it into the 0.6 look. A step outfits **every state**
of its parts, not just the one the mockup drew: loading placeholders, empty, error, the `data.js` fallback, "Coming
soon" (no event ahead), full, disabled, hover, pressed and focus; on a phone and a computer; in all four sets; with
Motion, Particle water and Sound off; and for each layout the part has.

Step 36 ticked this list against the build and against the screenshots. A ✓ in a table's last column means the row
was walked state by state: the views named there show it (`e2e/support/views.js`; each is taken at 390 and 1440 unless
it is marked with the one width it has), and each state of it that no view shows is in one of the two lists under the
table: tested in a journey, in words, with no picture and no axe scan; or in no view and no journey, with the reason.

## Across both layers: step 28

- ✓ The four colour sets as tokens (`tokens.md`), on the three public pages and in the portal; schema 6 (the set ids);
  the Look group's set cards and the three switches. Shown by `home`, `gallery` and `pay-payable`, photographed in each
  set, and `portal-today`, photographed in each at 390; every view is scanned by axe in each set (the three exceptions
  are at the foot of this page). The Look group: `editor-look`. Schema 6 is unit-tested (`test/site-look.test.js`) and
  published in a journey (`portal-look.spec.js`).
- ✓ The ground and the tide pattern; type; focus; motion tokens; reduced motion, Motion off and reduced transparency.
  Shown by every picture of a whole page (a window on its own leaves the pattern out), and by `high-contrast-home`,
  `high-contrast-gallery` and `high-contrast-pay-payable` for no pattern in High contrast. Every test runs under
  reduced motion, so every picture is its look, and Motion off is in a journey (`look.spec.js`,
  `portal-look.spec.js`). The focus ring is in the pictures that leave the focus on a control (`home-menu`,
  `signup-error` and `portal-sign-in-error`, each at 390). Reduced transparency is in no picture, for Playwright's
  `emulateMedia` has no setting for it. A journey asks Chromium for it through its DevTools protocol and finds
  nothing that blurs, on the home page with the phone menu open and in the portal (`look.spec.js`), and a unit test
  holds every rule that blurs to an answer that comes after it and names its selector
  (`test/reduced-transparency.test.js`). Walking this line, step 36 found six rules with no answer, or with one that
  lost to the rule it answered, and answered them: the hero's card (`.board`), the phone menu's curtain
  (`.sc-menu::backdrop`), Editor Mode's help bar (`.ed-hp-top`) and, in the portal, the status line and the Undo
  toast (`.status`, `.pt-toast`), a window's header (`.adm-dlg-h`) and a screen's small header buttons
  (`.h-acts>.btn.alt.sm`).
- ✓ The kit: every component of README.md's table, in every variant and size, as shared classes, and a test-only kit page
  that draws them all in each set. Shown by `kit-dusk`, `kit-graphite`, `kit-sunrise` and `kit-high-contrast`. Hover
  and pressed are not pictured: the ASSERT checks, which come with step 36's second pull request, measure a press on
  each kind of control (ASSERT 9).
- ✓ The portal's own set, chosen under More, kept on the browser. Shown by `portal-colours` (390) and `portal-more`;
  kept on the browser: a journey (`look.spec.js`).
- ✓ The CSS laid out by part, one marked block per part, so 29 to 35 do not collide. Not a thing a view shows:
  `docs/look.md`, "Parts and their owners".
- ✓ Retiring Blue Hour and Low Tide, and Start Line as a name. No view and no baseline carries one of the names.

## Layer 1, the home page

| Part | Step | What is in it | Shown by |
|---|---|---|---|
| Announcement banner | 29 | Its three tones (gold, coral, night), on and off, with dates, on the home page and the gallery | ✓ `banner-gold`, `banner-coral`, `banner-night`, `home-everything` (the banner on, with every section), `gallery-banner` (390; the banner on the gallery) |
| Header | 29 | The floating glass dock (logo, links, Register), on a computer; on a phone the logo, Register and the menu button; the phone menu (blur curtain); links hidden with their sections; sticky behaviour and the banner's height | ✓ `home` (the dock at 1440; the logo, Register and the menu button at 390), `home-menu` (390), `home-scrolled` (the header once the page has scrolled, and its current link), `banner-gold` (the dock under the banner) |
| Phone Register bar | 29 | The bottom bar with Register and "{date} spots", hidden with no event ahead | ✓ `home-scrolled` (at 390: the bar, with a toast above it) |
| Hero (top) | 29 | The sky, sun and sea per set; the particle water and its meter (Pause, the reduced note); the kicker, the heading with its last line in highlight; the next-event glass card (date tile, time, place, prices), the countdown in wells, See the board (glass) and spots (count chip); "Coming soon" with "–"; both layouts (left, centred); water off (painted still); High contrast's plain sky | ✓ `home` (photographed in each set: the sky, sun and sea of each, and High contrast's plain sky), `home-coming-soon`, `layout-hero-centred`, `water-off-top` |
| Intro | 29 | Its text and the home strip's four photos as media cards with glass captions, "See every photo and video"; both layouts (split, centred) | ✓ `home`, `layout-intro-centred` |
| Records to beat | 29 | Four record wells with big numbers, names and dates; strip, grid and carousel layouts (the carousel's arrows as glass buttons) | ✓ `home` (the strip), `layout-records-grid`, `layout-records-carousel` |
| Pick your lane | 29 | Three lanes (panel, raised, raised) with their three button ranks; stacked and across | ✓ `home` (stacked), `layout-lanes-across` |
| The board | 29 | "Event page · {name} · {date}", event tabs (underline), challenge tabs (glass segmented), the podium (raised), the standings and per-challenge tables, Unclaimed with Claim, "Claimed · staff to confirm", the event's photo cards and recap video, placeholders and the fallback | ✓ `home`, `fallback`, `board-claimed`, `claim-window`, `board-photos` (390; an event's photo cards and its recap video) |
| Events | 30 | Event cards (status chip, New, spots bar, prices, Register or "Sign-up opens soon", full), "Hosted", the schedule well "{date}, minute by minute", the race-day note; placeholders and fallback; both layouts (right, left) | ✓ `home`, `fallback`, `layout-events-left` |
| The reel | 30 | The video as a media card, the sound player (start button, wave bars, volume) in glass, the drone line (caption and Watch, or the slot line); sound off; both layouts (beside, above) | ✓ `home`, `sound-off-reel`, `layout-reel-above` |
| Book the Circuit | 30 | Offer tiles, group size, who pays (segmented), extras (switches or ticks), the estimate well, Request a quote (Ink), the 60-minute line; both layouts | ✓ `home`, `book-estimate`, `layout-book-left` |
| Crew (volunteers) | 30 | Event tabs, role rows with counts and bars, Take a spot (Ledge), Full (disabled); both layouts. The window and its toast are step 31's | ✓ `home`, `layout-crew-left`, `volunteer-window` (a role's form open in its row), `crew-full` (390; a role that is full) |
| FAQ | 30 | The glass search, groups, the accordion (panel closed, raised open), "Not answered here? Message the team"; one and two columns | ✓ `home`, `faq-open`, `layout-faq-one` |
| Footer | 30 | Columns, the tagline, the address, More (Gallery, Team portal), Back to the start line; below 360 px | ✓ `home`, `gallery` |
| Library sections | 30 | Text (narrow, centred), Text and image (right, left), Photos (three, two, four), Video (wide, beside), Call to action (band, quiet), Sponsors (row, grid), Quote (large, with photo), Numbers (row, two); empty sections not drawn | ✓ every `library-…` view (17), `home-everything` (all of them on one page) |

Tested in a journey (`e2e/journeys/`), with no picture and no axe scan:

- **Announcement banner.** With dates: shown until its last day, then not at all (`portal-layout.spec.js:190`; hidden until its first day is a unit test, `test/site-layout.test.js:275`).
- **Header.** Links hidden with their sections (`public-top.spec.js:56`, `portal-layout.spec.js:84`).
- **Phone Register bar.** One Register at a time (`public-top.spec.js:78`); no bar with no event ahead (`public-top.spec.js:107`).
- **The board.** The tabs changing the event (`public-home.spec.js:34`).
- **The reel.** The sound playing and paused (`public-bottom.spec.js:40`).
- **FAQ.** A search that matches nothing (`public-bottom.spec.js:8`).
- **Footer.** Below 360 px (`portal-help.spec.js:229`, at 320 px in High contrast): no view is narrower than 390.
- **Library sections.** Empty sections not drawn: a unit test (`test/site-layout.test.js:207`), and the publish checklist names one (`portal-help.spec.js:42`).

In no view and no journey:

- **Hero (top).** The particle water moving, Pause and the "reduced for this device" note: every test runs under reduced motion, where the water is one still frame and the meter says Play, and every picture leaves the canvas out (`e2e/visual/still.css:4`). The countdown ticking: the clock is fixed.
- **The board.** The loading placeholders: a view waits for them to go.
- **Events.** "New": nothing sets `isNew` (`public/ui.js:229`), so the tag is never drawn; its word (`events.card.new`) belongs to the site document and stays. The loading placeholders.
- **The reel.** The drone caption and Watch: the test seed has no drone video, so the slot line shows.

## Layer 1, windows and the other pages: step 31

| Part | What is in it | Shown by |
|---|---|---|
| Sign-up (`sc-reg`) | Step 1 people (adult or youth, add a person), 2 contact, 3 waiver and signature, the guardian box, photo permission and its privacy prompt, 4 review with Change; errors on each field; the forms' questions on steps 1, 2 and 4; the confirmation with the pass, "Pay now online" | ✓ `signup-step-1`, `signup-step-2`, `signup-step-3`, `signup-step-4`, `photo-privacy-window`, `signup-error` (390; an error under its field), `forms-signup-step-1`, `forms-signup-step-2`, `forms-signup-step-4`, `signup-done` |
| Waitlist (`sc-wait`) | "This event is full": the form, and "You're on the list" | ✓ `waitlist-form`, `waitlist-done` |
| Booking request | The form after the book section, with its questions; sent and failed | ✓ `booking-window`, `book-estimate`, `forms-booking` |
| Volunteer | "Take a spot" for a role, with its questions; sent | ✓ `volunteer-window`, `forms-volunteer` |
| Message the team (`sc-contact`) | The window, its questions, sent and failed | ✓ `message-window`, `forms-contact` |
| Claim | Claiming an unclaimed result: name, someone else, sent | ✓ `claim-window`, `board-claimed` (sent: "Claimed · staff to confirm" on the row) |
| Privacy (`sc-priv`) and photo privacy (`sc-photo`) | Their windows | ✓ `privacy-window`, `photo-privacy-window` |
| Notes (`sc-notes`) | The design notes window | ✓ `notes-window` |
| The viewer (`sc-light`) | Photo and video, captions, credit, next and previous, close | ✓ `viewer` |
| Toasts | Every public toast | ✓ `home-scrolled` (a toast over the page, above the phone's bar), `kit-dusk` (the toast itself, as the kit page draws it in each set) |
| The forms' questions | All seven kinds: short, long, choice (buttons and select), choices, tick, number, date; help, required, errors | ✓ `forms-signup-step-1`, `forms-signup-step-2`, `forms-signup-step-4`, `forms-booking`, `forms-volunteer`, `forms-contact` |
| The gallery (`/gallery`) | Header, banner, groups by event, tiles, the viewer, placeholders, fallback, the way home, footer | ✓ `gallery`, `gallery-banner` (390; the banner over the page) |
| The pay page (`/pay`) | Payable, going to PayPal, back and paid, pending, declined, cancelled, expired, not needed (paid, comp, free, refunded), online off, not found, sandbox note | ✓ `pay-payable` (with the sandbox note), `pay-paid`, `pay-online-off`, `pay-pending`, `pay-declined`, `pay-not-found` |
| Preview pages | The shared preview's banner, and "This preview has ended" | ✓ `preview-banner`, `preview-ended` |

Tested in a journey (`e2e/journeys/`), with no picture and no axe scan:

- **Sign-up (`sc-reg`).** Change, from the review (`windows.spec.js:13`).
- **Waitlist (`sc-wait`).** The error under its field (`windows.spec.js:77`).
- **Booking request.** Sent (`public-bottom.spec.js:63`, `public-forms.spec.js:7`).
- **Volunteer.** Sent, with its toast (`public-forms.spec.js:7`, `public-bottom.spec.js:109`).
- **Message the team (`sc-contact`).** Sent (`public-forms.spec.js:7`) and failed (`public-forms.spec.js:72`).
- **The viewer (`sc-light`).** A video in the viewer (`public-gallery.spec.js:5`); the arrow keys (`windows.spec.js:137`).
- **Toasts.** The words of the claim's, the volunteer's and the fallback's toasts (`public-claims.spec.js:13`, `public-forms.spec.js:7`, `public-home.spec.js:56`).
- **The forms' questions.** A date, a choice as a select, and a question's error (`forms-questions.spec.js:303`): the views' questions are short, long, a choice as buttons, choices, tick and number.
- **The gallery (`/gallery`).** The viewer opened from the gallery, on a video (`public-gallery.spec.js:5`).
- **The pay page (`/pay`).** Going to PayPal, back and paid (`public-pay.spec.js:7`, `windows.spec.js:158`).

In no view and no journey:

- **Booking request.** Failed: no test reads the booking form's own error.
- **The gallery (`/gallery`).** Nothing to show, and the fallback: one line of words each (`public/gallery/gallery.js:57`, `:59`). The loading placeholders.
- **The pay page (`/pay`).** Cancelled, expired, and not needed as comp, free and refunded: unit tests only (`test/public-pay.test.js:55`, `:94`); each is one chip and one line in the card the six views show.

## Layer 2, the portal

| Part | Step | What is in it | Shown by |
|---|---|---|---|
| Sign-in | 32 | The form, errors, too many tries | ✓ `portal-sign-in`, `portal-sign-in-error` (390; nothing filled in), `portal-sign-in-wait` (390; too many tries) |
| Passwords | 32 | "Choose a new password" (must change), Change password | ✓ `portal-password` (390) |
| The frame | 32 | The solid top bar (logo, who, search on a computer), the five places as a glass bottom bar on a phone and a row on a computer, Messages' count, "?" on every screen, "Opening…", toasts, sheets and alerts as the portal uses them | ✓ `portal-computer-today` (1440; the top bar and the places as a row), `portal-today` (the places as a bar, on a phone), `portal-door-walkup` (a sheet), `portal-remove` (390; an alert), `kit-dusk` (the toast itself) |
| Today | 32 | What needs you (every row kind), the next event card with Check-in and Sign-ups, "No event coming up.", "Nothing needs you right now.", "Some things couldn't be checked." | ✓ `portal-today`, `portal-today-staff`, `portal-today-empty`, `portal-computer-today` (1440), `portal-overview` (the old address, which is Today now), `portal-today-rows` (390; every row kind but the waitlist's, and "Some things couldn't be checked."), `portal-today-no-event` (390; "Nothing needs you right now." and "No event coming up.") |
| Search | 32 | The box (on Today and in the header), groups (people, notes, waitlist, messages, events), "N more", nothing found | ✓ `portal-search` (people and messages found) |
| Events | 32 | Coming up, drafts, past (folded), New event, Bookings link | ✓ `portal-events` |
| Bookings | 32 | Booked requests by stage | ✓ `portal-bookings` |
| Messages | 32 | Filters with counts (New, Mine, Bookings, Volunteers, Claims, Messages, All), the list, a message open: answers, the thread, Reply, Hand to…, a booking's stage, a volunteer's state, the claim's link; Show older | ✓ `portal-messages`, `portal-messages-volunteers`, `portal-messages-answers`, `portal-message-thread`, `portal-reply`, `portal-booking-booked`, `portal-message-claim` (390; a claim open, with its link) |
| More | 32 | The list for each role, and the new "Portal colours" choice | ✓ `portal-more`, `portal-colours` (390) |
| Help | 32 | `#help`, a topic, the search, "Take me there" | ✓ `portal-help`, `portal-help-topic` (390) |
| How the site is set up, Payments, Team | 32 | Each screen and its states; Team's add, reset and the one-time temporary password | ✓ `portal-setup`, `portal-payments`, `portal-payments-flag` (390; a payment to check), `portal-team` |
| An event's screen | 33 | Its header line and numbers, the parts' tabs | ✓ `portal-event-signups` |
| Sign-ups | 33 | Filters (`show=`), Find, rows, a sign-up open: people and check-in, payments and methods, PayPal's block and flags, answers, the waiver window, the team's note, corrections, Remove (pass code check), Email the pass again; Email entrants' entry point | ✓ `portal-event-signups`, `portal-signup-open` (390), `portal-signup-answers` (390), `portal-waiver-window` (390), `portal-signup-note`, `portal-remove` (390), `portal-signup-flag` (390; PayPal's flag on a sign-up) |
| The door | 33 | Find, Scan (camera), the offline queue, found, "Paid, check in" with methods, "Check in, still owes", Undo; Add a walk-up and its waiver hand-over | ✓ `portal-door`, `portal-door-found`, `portal-door-offline` (390), `portal-door-walkup`, `portal-door-waiver` |
| Results | 33 | Challenge tabs, entering, a heat, Paste a list, claims, records, publish and take down | ✓ `portal-event-results`, `portal-results-heat` (a heat, a pasted list and a line's error), `portal-results-claims` (390) |
| Details | 33 | The form (owners), read-only (staff), the schedule lines, warnings, changed elsewhere, delete | ✓ `portal-event-details` |
| Photos (an event's) | 33 | Upload queue, items and their words, show and hide, order, the photo-permission panel | ✓ `portal-event-photos` |
| Waitlist | 33 | People waiting, Offer a spot, Signed up, Remove with Undo, export | ✓ `portal-waitlist` |
| Volunteers | 33 | Offered, Confirmed, Not needed, Email the volunteers | ✓ `portal-volunteers` (Offered, Confirmed and Not needed) |
| New event | 33 | The form, and from an earlier one | ✓ `portal-new-event` (390), `portal-new-event-from` |
| Photos and video (`#media`) | 34 | The filter, the home strip 1 to 4, the gallery's order, the reel and drone slots, the storage meter, unfinished uploads, "Used on the site" warnings | ✓ `portal-media`, `portal-media-unfinished` (390; the Unfinished uploads box) |
| Email | 34 | The composer (audience, subject, body, the pass, preview, test, send with slide to confirm, batches, quota, stop, retry), the history, one email's detail | ✓ `portal-email-composer`, `portal-email-sending` (390), `portal-email-history` (390), `portal-email-detail` (390) |
| Numbers | 34 | The charts in the set's colours (bars, the total line, past events laid over), the table, the event rows, how people paid, returning athletes, the CSV button; staff's view | ✓ `portal-numbers`, `portal-numbers-table`, `portal-numbers-staff` |
| Activity | 34 | The list, filters, paging | ✓ `portal-activity` |
| Editor Mode | 35 | The outline, every field kind, the rich text bar, the live preview pane and its widths, the bottom bar, Arrange the home page, the library picker, the banner group, the Look group, the Forms groups and the question picker, Sharing and search, Photos and video, Find any text, the publish sheet and its checklist, the conflict sheet, History, discard and restore, the help panel, "New to Editor Mode?", the line when someone else saves | ✓ every `editor-…` view (22; `editor-banner` at 390, `editor-elsewhere` at 1440, `editor-help-topic` at 390, `editor-panes` at 1440, `editor-picker` at 1440, `editor-question` at 1440, `editor-question-picker` at 1440 only) |

Tested in a journey (`e2e/journeys/`), with no picture and no axe scan:

- **Passwords.** "Choose a new password" at a first sign-in (`portal-team.spec.js:14`, a file that takes no pictures: its other test has a temporary password on the screen).
- **The frame.** The bar floating over a long screen (`portal-frame.spec.js:14`): a phone's picture draws it once, at the page's end (`e2e/visual/portal-still.css`). "Opening…" (`speed.spec.js:148`, `:176`, `:194`). A toast with Undo (`signups.spec.js:204`, `portal-door.spec.js:33`).
- **Today.** Each row opening its place: unpaid and a day that has passed (`portal-today.spec.js:20`), mine (`portal-messages.spec.js:100`), and the waitlist's row, the one kind `portal-today-rows` leaves out (`signups.spec.js:130`).
- **Search.** Notes found (`signups.spec.js:244`); nothing found (`portal-today.spec.js:93`).
- **Messages.** Hand to… (`portal-messages.spec.js:100`).
- **More.** Staff's list (`portal-today.spec.js:72`, `portal-staff.spec.js:8`).
- **How the site is set up, Payments, Team.** Team's add, reset and the one-time temporary password (`portal-team.spec.js:44`): no picture, so that a password is never in one.
- **An event's screen.** The parts' tabs scrolling on a phone (`portal-signup.spec.js:67`).
- **Sign-ups.** `show=unpaid` (`portal-today.spec.js:20`); corrections and a payment changed (`portal-signup.spec.js:16`); Email the pass again (`signups.spec.js:244`); a sign-up paid online (`public-pay.spec.js:7`).
- **The door.** Scan, with a camera (`portal-door.spec.js:250`, Chromium only); Undo and its toast (`portal-door.spec.js:33`).
- **Results.** Records, publish and take down (`portal-results.spec.js:14`).
- **Details.** Changed elsewhere (`portal-events.spec.js:6`).
- **Photos (an event's).** The upload queue (`portal-media.spec.js:52`).
- **Waitlist.** Signed up (`signups.spec.js:130`); Remove with Undo, and the export (`signups.spec.js:204`).
- **Volunteers.** Email the volunteers (`portal-messages.spec.js:177`).
- **Photos and video (`#media`).** The meter nearly full and full (`portal-media.spec.js:133`); "Used on the site" (`portal-layout.spec.js:227`).
- **Email.** A test to me (`portal-email.spec.js:43`); Stop's alert (`portal-email.spec.js:99`); email off (`portal-email.spec.js:168`).
- **Numbers.** The download (`portal-numbers.spec.js:20`); a past event chosen on a phone (`portal-numbers.spec.js:164`); the chart drawn again when the set changes (`portal-numbers.spec.js:210`).
- **Activity.** The filters (`portal-numbers.spec.js:127`).
- **Editor Mode.** Discard and restore (`portal-editor.spec.js:378`, `:219`); the Undo toast after a delete (`portal-layout.spec.js:137`).

In no view and no journey:

- **Search.** The waitlist and events groups, and "N more": a unit test only (`test/admin-today.test.js:251`).
- **Messages.** Show older: it needs more than a page of messages.
- **Help.** The search with words in it.
- **Sign-ups.** A payment still clearing.
- **Details.** Read-only for staff, the warnings, and Delete this draft.
- **Email.** The quota's pause.
- **Activity.** Paging: it needs more than a page of rows.

## Not pages, unchanged in 0.6

The emails (the pass, team notices, messages to entrants, replies), the pass's QR code, and the CSV exports keep their
look. Changing them is a later version's job.

## The screenshot views and their owners

Every view in `e2e/support/views.js` today, and who remakes it. Views of the retired themes are replaced by the same
views in the new sets (`graphite-…`, `sunrise-…`; `high-contrast-…` stays). A view shared by two steps (the full home
page) is remade by each, after rebasing on the one that merged before it.

| Step | Views |
|---|---|
| 28 | New: `kit-dusk`, `kit-graphite`, `kit-sunrise`, `kit-high-contrast`. The renames of every theme view to its set view. `editor-look` (its cards). Every other view changes colour in 28 and is remade there |
| 29 | `banner-gold`, `banner-coral`, `banner-night` (and their set views), `water-off-top`, `layout-hero-centred`, `layout-intro-centred`, `layout-records-grid`, `layout-records-carousel`, `layout-lanes-across`; shared with 30: `home`, `home-coming-soon`, `fallback` and their set views. New: `home-menu` (the phone menu open), `board-claimed` |
| 30 | `sound-off-reel`, `layout-events-left`, `layout-reel-above`, `layout-book-left`, `layout-crew-left`, `layout-faq-one`, every `library-…` view, `home-everything` and its set views; shared with 29: `home`, `home-coming-soon`, `fallback`. New: `faq-open` (a search and an answer open), `book-estimate` (an offer chosen and the estimate filled) |
| 31 | `signup-step-1`, `signup-step-2`, `signup-step-3`, `signup-step-4`, `message-window`, `booking-window`, `volunteer-window`, `claim-window`, `viewer`, `gallery`, `pay-payable`, `pay-paid`, `pay-online-off`, `waitlist-form`, `waitlist-done`, `forms-signup-step-1`, `forms-signup-step-2`, `forms-signup-step-4`, `forms-booking`, `forms-volunteer`, `forms-contact`, `high-contrast-forms-signup-step-2`, and their set views. New: `signup-done`, `privacy-window`, `photo-privacy-window`, `notes-window`, `pay-pending`, `pay-declined`, `pay-not-found`, `preview-banner`, `preview-ended` |
| 32 | `portal-sign-in`, `portal-overview`, `portal-today`, `portal-today-staff`, `portal-today-empty`, `portal-events`, `portal-bookings`, `portal-booking-booked`, `portal-messages`, `portal-messages-volunteers`, `portal-messages-answers`, `portal-message-thread`, `portal-reply`, `portal-more`, `portal-setup`, `portal-payments`, `portal-search`, `portal-help`, `portal-team`. New: `portal-password`, `portal-colours`, `portal-help-topic`, `portal-computer-today` (1440) |
| 33 | `portal-event-signups`, `portal-event-results`, `portal-event-details`, `portal-event-photos`, `portal-signup-answers`, `portal-waiver-window`, `portal-signup-note`, `portal-door`, `portal-door-found`, `portal-door-walkup`, `portal-door-waiver`, `portal-results-heat`, `portal-waitlist`, `portal-volunteers`, `portal-new-event-from`. New: `portal-signup-open`, `portal-remove`, `portal-door-offline`, `portal-results-claims`, `portal-new-event` |
| 34 | `portal-media`, `portal-email-composer`, `portal-numbers`, `portal-numbers-table`, `portal-numbers-staff`, `portal-activity`. New: `portal-email-history`, `portal-email-detail`, `portal-email-sending`, `portal-media-unfinished` |
| 35 | Every `editor-…` view: `editor-outline`, `editor-fields`, `editor-rich`, `editor-publish`, `editor-history`, `editor-arrange`, `editor-picker`, `editor-look`, `editor-banner`, `editor-panes`, `editor-forms`, `editor-question`, `editor-question-picker`, `editor-publish-waiver`, `editor-help`, `editor-help-topic`, `editor-checklist`, `editor-elsewhere`. New: `editor-sharing`, `editor-media`, `editor-conflict`, `editor-find` |
| 36 | Every view once more in every set (axe): `water-off-top`, `forms-signup-step-1`, `forms-signup-step-2`, `forms-signup-step-4`, `forms-booking`, `forms-volunteer`, `forms-contact` and `preview-banner` in the sets they were not scanned in, and `layout-records-carousel` in all four. The ASSERT checks on every view. The views a step missed, new, each with its set views: `home-scrolled` (Book the Circuit with the page scrolled: the header stuck and its current link, a toast, and on a phone the Register bar), and at 390 `signup-error`, `crew-full`, `board-photos`, `gallery-banner`, `portal-sign-in-error`, `portal-sign-in-wait`, `portal-today-rows`, `portal-today-no-event`, `portal-payments-flag`, `portal-signup-flag` and `portal-message-claim`. Changed: `portal-media-unfinished` (step 34's) photographs its box, and `portal-volunteers` (step 33's) holds an offer in each state |

Each step takes its views in Dusk at 390 and 1440, or at the one width the tables above mark, and the set views it
lists (Graphite, Sunrise, High contrast) as its prompt says. Axe runs every view in all four sets, with three
exceptions: a section photographed on its own (a `layout-…` or `library-…` view) is scanned as part of
`home-everything`, which draws each of them and is scanned in every set (the records as a carousel, which it does not
draw, are scanned on their own); `preview-ended` has no set but Dusk, for its page has no document; and each `kit-…`
view is one set's own.
