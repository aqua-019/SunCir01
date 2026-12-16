# 0.6 coverage: every page, section, window and screen, and who outfits it

Every part of both layers is listed once, with the step that brings it into the 0.6 look. A step outfits **every state**
of its parts, not just the one the mockup drew: loading placeholders, empty, error, the `data.js` fallback, "Coming
soon" (no event ahead), full, disabled, hover, pressed and focus; on a phone and a computer; in all four sets; with
Motion, Particle water and Sound off; and for each layout the part has.

Step 36 ticks this list against the build and against the screenshots, and nothing is done until every row is.

## Across both layers: step 28

- The four colour sets as tokens (`tokens.md`), on the three public pages and in the portal; schema 6 (the set ids);
  the Look group's set cards and the three switches.
- The ground and the tide pattern; type; focus; motion tokens; reduced motion, Motion off and reduced transparency.
- The kit: every component of README.md's table, in every variant and size, as shared classes, and a test-only kit page
  that draws them all in each set.
- The portal's own set, chosen under More, kept on the browser.
- The CSS laid out by part, one marked block per part, so 29 to 35 do not collide.
- Retiring Blue Hour and Low Tide, and Start Line as a name.

## Layer 1, the home page

| Part | Step | What is in it |
|---|---|---|
| Announcement banner | 29 | Its three tones (gold, coral, night), on and off, with dates, on the home page and the gallery |
| Header | 29 | The floating glass dock (logo, links, Register), on a computer; on a phone the logo, Register and the menu button; the phone menu (blur curtain); links hidden with their sections; sticky behaviour and the banner's height |
| Phone Register bar | 29 | The bottom bar with Register and "{date} spots", hidden with no event ahead |
| Hero (top) | 29 | The sky, sun and sea per set; the particle water and its meter (Pause, the reduced note); the kicker, the heading with its last line in highlight; the next-event glass card (date tile, time, place, prices), the countdown in wells, See the board (glass) and spots (count chip); "Coming soon" with "–"; both layouts (left, centred); water off (painted still); High contrast's plain sky |
| Intro | 29 | Its text and the home strip's four photos as media cards with glass captions, "See every photo and video"; both layouts (split, centred) |
| Records to beat | 29 | Four record wells with big numbers, names and dates; strip, grid and carousel layouts (the carousel's arrows as glass buttons) |
| Pick your lane | 29 | Three lanes (panel, raised, raised) with their three button ranks; stacked and across |
| The board | 29 | "Event page · {name} · {date}", event tabs (underline), challenge tabs (glass segmented), the podium (raised), the standings and per-challenge tables, Unclaimed with Claim, "Claimed · staff to confirm", the event's photo cards and recap video, placeholders and the fallback |
| Events | 30 | Event cards (status chip, New, spots bar, prices, Register or "Sign-up opens soon", full), "Hosted", the schedule well "{date}, minute by minute", the race-day note; placeholders and fallback; both layouts (right, left) |
| The reel | 30 | The video as a media card, the sound player (start button, wave bars, volume) in glass, the drone line (caption and Watch, or the slot line); sound off; both layouts (beside, above) |
| Book the Circuit | 30 | Offer tiles, group size, who pays (segmented), extras (switches or ticks), the estimate well, Request a quote (Ink), the 60-minute line; both layouts |
| Crew (volunteers) | 30 | Event tabs, role rows with counts and bars, Take a spot (Ledge), Full (disabled); both layouts. The window and its toast are step 31's |
| FAQ | 30 | The glass search, groups, the accordion (panel closed, raised open), "Not answered here? Message the team"; one and two columns |
| Footer | 30 | Columns, the tagline, the address, More (Gallery, Team portal), Back to the start line; below 360 px |
| Library sections | 30 | Text (narrow, centred), Text and image (right, left), Photos (three, two, four), Video (wide, beside), Call to action (band, quiet), Sponsors (row, grid), Quote (large, with photo), Numbers (row, two); empty sections not drawn |

## Layer 1, windows and the other pages: step 31

| Part | What is in it |
|---|---|
| Sign-up (`sc-reg`) | Step 1 people (adult or youth, add a person), 2 contact, 3 waiver and signature, the guardian box, photo permission and its privacy prompt, 4 review with Change; errors on each field; the forms' questions on steps 1, 2 and 4; the confirmation with the pass, "Pay now online" |
| Waitlist (`sc-wait`) | "This event is full": the form, and "You're on the list" |
| Booking request | The form after the book section, with its questions; sent and failed |
| Volunteer | "Take a spot" for a role, with its questions; sent |
| Message the team (`sc-contact`) | The window, its questions, sent and failed |
| Claim | Claiming an unclaimed result: name, someone else, sent |
| Privacy (`sc-priv`) and photo privacy (`sc-photo`) | Their windows |
| Notes (`sc-notes`) | The design notes window |
| The viewer (`sc-light`) | Photo and video, captions, credit, next and previous, close |
| Toasts | Every public toast |
| The forms' questions | All seven kinds: short, long, choice (buttons and select), choices, tick, number, date; help, required, errors |
| The gallery (`/gallery`) | Header, banner, groups by event, tiles, the viewer, placeholders, fallback, the way home, footer |
| The pay page (`/pay`) | Payable, going to PayPal, back and paid, pending, declined, cancelled, expired, not needed (paid, comp, free, refunded), online off, not found, sandbox note |
| Preview pages | The shared preview's banner, and "This preview has ended" |

## Layer 2, the portal

| Part | Step | What is in it |
|---|---|---|
| Sign-in | 32 | The form, errors, too many tries |
| Passwords | 32 | "Choose a new password" (must change), Change password |
| The frame | 32 | The solid top bar (logo, who, search on a computer), the five places as a glass bottom bar on a phone and a row on a computer, Messages' count, "?" on every screen, "Opening…", toasts, sheets and alerts as the portal uses them |
| Today | 32 | What needs you (every row kind), the next event card with Check-in and Sign-ups, "No event coming up.", "Nothing needs you right now.", "Some things couldn't be checked." |
| Search | 32 | The box (on Today and in the header), groups (people, notes, waitlist, messages, events), "N more", nothing found |
| Events | 32 | Coming up, drafts, past (folded), New event, Bookings link |
| Bookings | 32 | Booked requests by stage |
| Messages | 32 | Filters with counts (New, Mine, Bookings, Volunteers, Claims, Messages, All), the list, a message open: answers, the thread, Reply, Hand to…, a booking's stage, a volunteer's state, the claim's link; Show older |
| More | 32 | The list for each role, and the new "Portal colours" choice |
| Help | 32 | `#help`, a topic, the search, "Take me there" |
| How the site is set up, Payments, Team | 32 | Each screen and its states; Team's add, reset and the one-time temporary password |
| An event's screen | 33 | Its header line and numbers, the parts' tabs |
| Sign-ups | 33 | Filters (`show=`), Find, rows, a sign-up open: people and check-in, payments and methods, PayPal's block and flags, answers, the waiver window, the team's note, corrections, Remove (pass code check), Email the pass again; Email entrants' entry point |
| The door | 33 | Find, Scan (camera), the offline queue, found, "Paid, check in" with methods, "Check in, still owes", Undo; Add a walk-up and its waiver hand-over |
| Results | 33 | Challenge tabs, entering, a heat, Paste a list, claims, records, publish and take down |
| Details | 33 | The form (owners), read-only (staff), the schedule lines, warnings, changed elsewhere, delete |
| Photos (an event's) | 33 | Upload queue, items and their words, show and hide, order, the photo-permission panel |
| Waitlist | 33 | People waiting, Offer a spot, Signed up, Remove with Undo, export |
| Volunteers | 33 | Offered, Confirmed, Not needed, Email the volunteers |
| New event | 33 | The form, and from an earlier one |
| Photos and video (`#media`) | 34 | The filter, the home strip 1 to 4, the gallery's order, the reel and drone slots, the storage meter, unfinished uploads, "Used on the site" warnings |
| Email | 34 | The composer (audience, subject, body, the pass, preview, test, send with slide to confirm, batches, quota, stop, retry), the history, one email's detail |
| Numbers | 34 | The charts in the set's colours (bars, the total line, past events laid over), the table, the event rows, how people paid, returning athletes, the CSV button; staff's view |
| Activity | 34 | The list, filters, paging |
| Editor Mode | 35 | The outline, every field kind, the rich text bar, the live preview pane and its widths, the bottom bar, Arrange the home page, the library picker, the banner group, the Look group, the Forms groups and the question picker, Sharing and search, Photos and video, Find any text, the publish sheet and its checklist, the conflict sheet, History, discard and restore, the help panel, "New to Editor Mode?", the line when someone else saves |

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
| 36 | Every view once more in every set (axe), the ASSERT checks on every view, and any view a step missed |

Each step takes its views at 390 and 1440 in Dusk, and the set views it lists (Graphite, Sunrise, High contrast) as
its prompt says. Axe runs every one of its views in all four sets.
