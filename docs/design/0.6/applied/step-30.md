# Step 30: what was applied

The home page's bottom half in the 0.6 look: Events ("Next starts", the running order and the race-day note), the reel
with the sound player and the drone line, Book the Circuit, the crew sheet, the FAQ and the footer with Back to the
start line; and the eight library sections in every layout. Each part changed only inside its own blocks
([../../look.md](../../look.md), "Parts and their owners"). The kit changed in one place, as the prompt allowed: the Sun
button's sheen is scoped to `.lk-btn.lk-sun` (below). What a visitor sees, and where its data comes from:
[../../site.md](../../site.md), "Step 30: the bottom half and the library in the 0.6 look".

## The numbers

Six sections of the ledger, 600 rows, 18 of them drawn. Every drawn row is applied, in full or in part.

| Section | Rows | Drawn | Applied | In part | Kept as they were | Not applied |
|---|---|---|---|---|---|---|
| Events, schedule and sign-up | 100 | 3 | 4 | 1 | 2 | 93 |
| Reel, sound and drone | 100 | 1 | 3 | 1 | 14 | 82 |
| Book the Circuit | 100 | 5 | 5 | 5 | 3 | 87 |
| Crew sheet (volunteers) | 100 | 3 | 4 | 2 | 0 | 94 |
| FAQ | 100 | 3 | 6 | 1 | 1 | 92 |
| Footer | 100 | 3 | 5 | 2 | 3 | 90 |
| **All six** | 600 | 18 | 27 | 12 | 23 | 538 |

"Kept" is a row the site already did before step 30 and still does (the reel playing only in view, the set silent
until asked for, the skip link); "in part" says in its line what was left. Every row's line is in the tables at the end.

## For the kit

What step 30 built in its own blocks because the kit has no such component, for step 36 (or a later kit change) to
take in:

- **The media card with its caption under it.** `lk-media` puts `lk-caption` at its foot, over the picture; the reel's
  video has its own controls there. The reel (and every library video) lays the figure out as a grid: the video, the
  play pill (`lk-icon`, still, fading with `--spring-fx` when the video plays) and the caption pill at the top left all
  in the first cell, and the line under it in ink 2. A kit class (`lk-media lk-video`?) would carry it.
  **Step 44**: the reel's own: one place lays a player, its play pill and two captions in one cell, and a kit class would be that rule under another name.
- **The timeline in a well**: "{date}, minute by minute", a dot and a hairline per item, the time as a Condensed number,
  a highlighted item (the sunset) in `--hl`. Step 33's event day may want it.
  **In the kit from step 44** (`docs/look.md`, "Dates, counts, steps and notes").
- **An error under its field**: the message in `--err` with an alert icon, moved under the field (or fieldset) it is
  about. The kit has `lk-status lk-err` but no field error; step 31's windows have the same need.
  **In the kit from step 44** (`docs/look.md`, "Errors").
- **Segmented tabs that wrap.** `SCLOOK.init` slides the `lk-seg` indicator with `translateX` only, so a row that wraps
  (Who pays, on a phone; the crew's five events) breaks it. Step 30 does not initialise those two: they highlight the
  checked segment with `:has(>input:checked)`, which the kit's CSS already draws, and nothing slides.
  **In the kit from step 44** (`docs/look.md`, "Segmented rows").
- **A glass pill without its blur**: `lk-caption`, `lk-word` and `lk-icon` on `--glass-solid` with no
  `backdrop-filter`, for glass that repeats on one screen (above, "Done differently"). A modifier (`lk-flat`?) would
  save each part its own rule.
  **In the kit from step 44** (`docs/look.md`, "Glass in glass").
- **The Sun status chip's glow.** Scoping the sheen fixed the band across the page; `lk-status lk-sun` still has the Sun
  button's glow (its box shadow). Step 30 uses no Sun chip (one Sun per view, the dock's), so nothing shows it.
  **In the kit from step 44** (`docs/look.md`, "Status chips").
- **The selectable card**: a raised card on a radio, the chosen one with a 2 px `--coral` inset ring and a ✓ (the book's
  offers). `lk-raised:has(:checked)` in the kit would let step 31's sign-up and the portal use it.
  **In the kit from step 44** (`docs/look.md`, "Choices").
- **The search field with its icon**: `lk-search` with the search icon inside it, at its start. The portal's search
  (step 32) has the same.
  **In the kit from step 44** (`docs/look.md`, "Search").

## The kit's one change

`.lk-sun::after`, the sheen, drew on every `lk-sun`, and `lk-status lk-sun` is not positioned, so the sheen swept the
whole page as a band (step 29 used `lk-quiet` for its chip instead). It is now `.lk-sun:where(.lk-btn)::after`: only a
button gets it, at the same specificity as before, so nothing else in `look.css` changed order. Reduced motion and
Motion off still draw no sheen.

## The sea in Sunrise

tokens.md gives Sunrise's sea `--water-1` #8FBFCC and `--water-2` #4D8FA6, and `sunrise.css` sets them; the painted
sea is drawn from them. The particle water (`shore.js`) read its seven `--water-*` colours once, when it started. On
the local stack Sunrise's sea drew light blue on every load tried, so the navy was not reproduced here; the one way
found for the water to keep Dusk's navy is the set's stylesheet arriving after the water had read its colours (a slow
stylesheet, or the Editor's preview putting a set's stylesheet in). `shore.js` now reads the colours again once the
page has loaded, and whenever a stylesheet is put into `<head>` afterwards (when it has loaded), and draws again.
The screenshots hide the particle water, so no Sunrise baseline changed for it; the painted sea in the
`sunrise-home` views is light blue, as in mockup-home.html.

## Left out

- **The mockup's "77 of 80 left"** on an event card: there is no such word. The card says "{n} spots left", the word
  it had, beside the bar.
- **"Soon" on the drone line**: the prompt asks for a glass word badge, and the document has no such word, so the line
  has its title and its text, and no badge. With a drone video it shows the caption and Watch (Clear glass), as asked.
- **The FAQ's count of answers** in the mockup ("2 answers"): no such word.
- **The mockup's offer prices as "from $950" in the static list**: they stay as the list had them (`book.offers.*`);
  the form's offer cards say "From $950 · up to 120 people" (`book.form.offer_price`).
- **The crew's window and its toast**: step 31's, as the prompt says. Take a spot still opens the role's form in its
  row, as before; step 30 gave its fields and Confirm the kit's classes and nothing else.

## Done differently

- **Two lists of offers.** The prompt's "offers as selectable cards" are the form's: four raised cards on radios, the
  chosen one with the coral ring and a ✓. The list beside the heading (name, line, "from $") is panels you cannot
  choose, as it was a list before; making it choosable too would be a second control for one answer.
- **The event art stays** on a computer, at the card's end (the mockup has none). It was the cards' own picture, and
  the card's columns leave it room; on a phone it is left out, as the prompt's one column has no room.
- **The FAQ's open answer** fades and rises a few pixels with `--spring`; its height does not animate
  (`interpolate-size` and `::details-content` are not in every browser the site supports).
- **The sections' grounds alternate**: Events, Book and the FAQ on the alternate ground, the reel and the crew on the
  plain one, as the top half alternates.
- **Glass layers.** A screen of the bottom half keeps to three blurred glass layers: the dock and at most two controls
  (the FAQ's search and Message the team; the reel's caption pill and Play the set; a segmented row). Where glass
  repeats or sits beside another pill on a picture (the reel's play pill, every library photo's caption pill, a card's
  New badge), it keeps glass's tint, rim and highlight on the solid tint (`--glass-solid`) with no blur of its own, as
  the rule for glass in glass does. No glass control is inside another.
- **Step 31's views that show these sections.** `booking-window`, `forms-booking`, `volunteer-window`,
  `forms-volunteer`, `claim-window`, `message-window`, `forms-contact` and the sign-up steps are drawn over, or as, the
  home page's Book, crew and FAQ (the booking form is the same `renderQuote` as Book the Circuit), so their baselines
  were remade with step 30's look behind or in them; the windows themselves are unchanged and stay step 31's.
- **home-everything's photo sets show c31 where they showed a20.** In the themed home-everything views at 390 the a20
  tile came out one of two ways in about half the runs, every pixel a little off (decoding), and `main`'s CI had
  flagged it once too; with c31 in its place it is the same every run (`docs/testing.md`, "Flaky tests"). The
  library-photos views keep a20.
- **Book's sticky column** (D3471): tried and taken out. Pinning the heading and the offers beside the form slid them
  out of line with the form whenever the section was taller than the screen, in a screenshot as on a short window.

## The rows

### Events, schedule and sign-up

4 applied, 1 in part, 2 kept as they were, 93 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D0331 | Calendar date picker |  | Not applied | Not applied: the site has a handful of events; a month grid would be empty most days. Each card carries its month and date. |
| 2 | D6028 | Aqua Calendar With Has-Selector Date Cell |  | Not applied | Not applied: the site has a handful of events; a month grid would be empty most days. Each card carries its month and date. |
| 3 | D3792 | Transaction confirmation page |  | Not applied | Not applied: sign-up's confirmation is in the sign-up window, which is step 31's. |
| 4 | D5560 | Year-month archive calendar |  | Not applied | Not applied: the site has a handful of events; a month grid would be empty most days. Each card carries its month and date. |
| 5 | D3754 | Time-bucketed event calendar | drawn | Applied | The events stand under their month (June, July, …), each card with its month label, its date as a big number and the weekday. |
| 6 | D3815 | All-in price from first screen | drawn | Applied | Each card shows its prices (adults and youth, or Free, or Hosted) beside Register, before sign-up opens. |
| 7 | D6237 | View-timeline related-card reveal |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 8 | D3776 | Segmented date input |  | Not applied | Not applied: dates are shown, never entered, in the events part: the card's month label, big number and weekday. |
| 9 | D0827 | Gantt timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 10 | D0330 | Stepper input |  | Not applied | Not applied: the card has no quantity to step; sign-up counts people. |
| 11 | D4647 | Blurred-content signup gate |  | Not applied | Not applied: sign-up is step 31's window; nothing on the card is gated. |
| 12 | D3226 | Live-region copy confirmation |  | Not applied | Not applied: sign-up and its confirmation are step 31's windows. |
| 13 | D1451 | animation-timeline: scroll() |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 14 | D5510 | Checkout-motion on the art home |  | Not applied | Not applied: paying is the pay page's (step 31). |
| 15 | D2983 | Action receipts |  | Not applied | Not applied: sign-up and its confirmation are step 31's windows. |
| 16 | D5478 | Registered-Angle Conic Halo On Buttons |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 17 | D0332 | Date-range picker |  | Not applied | Not applied: dates are shown, never entered, in the events part: the card's month label, big number and weekday. |
| 18 | D1454 | Named scroll-timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 19 | D6341 | Self-attributed sign-up links |  | Not applied | Not applied: sign-up is step 31's window, opened by the card's Register. |
| 20 | D2226 | timeline-scope sharing |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 21 | D1452 | animation-timeline: view() |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 22 | D5719 | Room-availability board |  | In part | Each card has its own spots bar (8 px, sun fill) and count; there is no separate board of every event's spots. |
| 23 | D6384 | Session-keyed scan lookup with demo ticket |  | Not applied | Not applied: the pass and its QR code are the sign-up window's and the door's. |
| 24 | D5828 | Price-explanation ledger |  | Not applied | Not applied: each card shows its prices plainly; nothing more is needed to explain them. |
| 25 | D5583 | Dated remediation script layer |  | Not applied | Not applied: dates are shown, never entered, in the events part: the card's month label, big number and weekday. |
| 26 | D5329 | Page-added date stamp |  | Not applied | Not applied: dates are shown, never entered, in the events part: the card's month label, big number and weekday. |
| 27 | D4327 | Pixel face as accent register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 28 | D5734 | Date-and-category rule line | drawn | Applied | One line under the name holds the place, the city and the start, in ink 2; the date has its own column and the prices the card's foot. |
| 29 | D6027 | Dated Update-Log Panel |  | Not applied | Not applied: dates are shown, never entered, in the events part: the card's month label, big number and weekday. |
| 30 | D2677 | Registered syntax types |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 31 | D3811 | Password reset flow |  | Not applied | Not applied: the public site has no sign-in. |
| 32 | D4262 | Scrolled hairline by self-timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 33 | D5954 | View-timeline coverflow with strip fallback |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 34 | D4504 | Scroll-timeline overflow detector |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 35 | D4505 | Registered-property scroll fades |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 36 | D0308 | Async availability check |  | Kept | Kept: the spots left still come from /api/events after the page draws, and the bar and count follow them. |
| 37 | D0815 | Calendar heatmap |  | Not applied | Not applied: the site has a handful of events; a month grid would be empty most days. Each card carries its month and date. |
| 38 | D1762 | scheduler.yield() |  | Not applied | Not applied: ui.js draws the few cards in one pass; nothing to schedule or switch off. |
| 39 | D0313 | Password strength meter |  | Not applied | Not applied: the public site has no sign-in. |
| 40 | D2728 | Multiple timelines per element |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 41 | D3395 | Smallest-body docs register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 42 | D6172 | Windows-95 fund counter register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 43 | D0093 | Vertical timeline |  | Applied | "{date}, minute by minute" is a vertical timeline in a well: a dot and a line per item, the time as a Condensed number, the sunset in --hl. |
| 44 | D2075 | Scroll-timeline variable type |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 45 | D5735 | Grey-tail heading date |  | Not applied | Not applied: dates are shown, never entered, in the events part: the card's month label, big number and weekday. |
| 46 | D0475 | Timeline draw-on-scroll |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 47 | D2228 | view-timeline-inset |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 48 | D0682 | Scroll-linked timeline binding |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 49 | D2331 | Registered property interpolation |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 50 | D5888 | Percentage-Cued Presence Avatar Timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 51 | D1409 | GSAP master timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 52 | D1437 | Hover timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 53 | D1438 | Scroll-scrub timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 54 | D1455 | Named view-timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 55 | D2727 | Timeline axis selection |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 56 | D2732 | Lazy timeline construction |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 57 | D2748 | Resize-safe timelines |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 58 | D2992 | Trace span timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 59 | D5072 | Width-axis label register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 60 | D5753 | Summed-offset timeline transform |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 61 | D4347 | CSS-tokenised stagger timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 62 | D4360 | Registered mask-edge colours |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 63 | D4382 | Display register ladder |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 64 | D4945 | Research article conversion form |  | Not applied | Not applied: the events part has no form; sign-up is step 31's window. |
| 65 | D4611 | System-serif luxury register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 66 | D6440 | Named-Timeline Aperture With Driver Switch |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 67 | D5915 | One-family width-axis register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 68 | D0306 | Auto-formatting entry |  | Not applied | Not applied: the events part has no form; sign-up is step 31's window. |
| 69 | D3745 | Fill-in-the-blanks sentence form |  | Not applied | Not applied: the events part has no form; sign-up is step 31's window. |
| 70 | D0314 | Show/hide password toggle |  | Not applied | Not applied: the public site has no sign-in. |
| 71 | D0315 | Passkey authentication |  | Not applied | Not applied: the public site has no sign-in. |
| 72 | D0364 | Snap-scroll card rail |  | Not applied | Not applied: the cards stack in one column (the prompt's layout); a sideways rail would hide the later events. |
| 73 | D5030 | Relative freshness card stamp |  | Not applied | Not applied: an event card is about the future; "updated 2 days ago" would say nothing to an entrant. |
| 74 | D5729 | Exhibition visit rail |  | Not applied | Not applied: the site has a handful of events; a month grid would be empty most days. Each card carries its month and date. |
| 75 | D3793 | Pre-launch waitlist page |  | Kept | Kept: a full event's Register opens the waitlist, as since step 25. |
| 76 | D3806 | Billing and invoices screen |  | Not applied | Not applied: dates are shown, never entered, in the events part: the card's month label, big number and weekday. |
| 77 | D0889 | Read-only maintenance mode |  | Not applied | Not applied: ui.js draws the few cards in one pass; nothing to schedule or switch off. |
| 78 | D5897 | Max-Height Keyframe Disclosure With Payment Variant |  | Not applied | Not applied: paying is the pay page's (step 31). |
| 79 | D6536 | Alternative Mobile Website Register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 80 | D0094 | Horizontal timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 81 | D0342 | Optimistic form commit |  | Not applied | Not applied: the events part has no form; sign-up is step 31's window. |
| 82 | D2157 | ElementInternals form controls |  | Not applied | Not applied: the events part has no form; sign-up is step 31's window. |
| 83 | D2163 | Passkey conditional UI |  | Not applied | Not applied: the public site has no sign-in. |
| 84 | D2170 | Server Action form binding |  | Not applied | Not applied: the events part has no form; sign-up is step 31's window. |
| 85 | D2171 | No-JS progressive form |  | Not applied | Not applied: the cards are drawn by ui.js from the events (step 9); without it data.js's list is drawn, as before. |
| 86 | D2235 | Inline-axis view timelines |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 87 | D2247 | Nested scroller timelines |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 88 | D1305 | Custom registered axes |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 89 | D1369 | Registered property transitions |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 90 | D1421 | Anime.js v4 timelines |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 91 | D2718 | Timeline serialization |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 92 | D1456 | timeline-scope linking |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 93 | D2726 | Deferred timeline attachment |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 94 | D2839 | Last-writer-wins register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 95 | D2840 | Multi-value conflict register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 96 | D4267 | Dialog snap timeline dismiss |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 97 | D4317 | Monochrome dusty-rose register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 98 | D4832 | Hundred-step observer timeline |  | Not applied | Not applied: a scroll-driven or scripted timeline; the events part moves only with the page's reveal (step 29), and nothing under reduced motion. |
| 99 | D5101 | Light-cut body register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |
| 100 | D4864 | Third dark register |  | Not applied | Not applied: about a type register or registered CSS properties, not the Register button; the cards use the kit's type. |

### Reel, sound and drone

3 applied, 1 in part, 14 kept as they were, 82 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D4324 | Preload-none poster video grammar | drawn | Applied | The reel is a poster with its width and height, muted, looping and playsinline; its src comes only when it nears the screen (step 17), and it is drawn in a media card. |
| 2 | D0722 | Persistent media player |  | Not applied | Not applied: the player is a panel in the reel's section; it does not follow the visitor down the page. |
| 3 | D0413 | Scroll-scrubbed video |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 4 | D5903 | Hidden-Twin Video Sync For Blur Beds |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 5 | D4412 | Observer-played product video |  | Kept | Kept: an IntersectionObserver plays and pauses the reel (step 17). |
| 6 | D5978 | Preload-none hover-play video wall |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 7 | D3470 | Scroll-window video lifecycle |  | Kept | Kept: the reel plays once more than half of it is in view and pauses when it leaves (step 17). |
| 8 | D5022 | Deferred hover-media thumbnail |  | Not applied | Not applied: the reel and the drone line are the only media here; this is for more. |
| 9 | D6207 | First-frame poster by URL rewrite |  | Not applied | Not applied: the reel's poster is its own file, given in the markup. |
| 10 | D4973 | Media State Pseudo-classes |  | Not applied | Not applied: the reel and the drone line are the only media here; this is for more. |
| 11 | D5732 | Autoplay-suspend low-power detector |  | Not applied | Not applied: the reel plays in view and pauses out of it (step 17); this autoplay scheme adds nothing to that. |
| 12 | D6147 | Autoplaying folio deck with flip-book reel |  | Not applied | Not applied: the reel is one video in a media card, not a deck or a spinner. |
| 13 | D0412 | Hover-to-play preview |  | Not applied | Not applied: the reel plays in view, not on hover; a phone has no hover. |
| 14 | D5547 | Shared blank-video placeholder src |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 15 | D4718 | Farewell-sound mute toggle |  | Not applied | Not applied: the set is the page's only sound, silent until asked for; this adds sounds the page does not have. |
| 16 | D4538 | Observer-gated declared autoplay |  | Kept | Kept: play() is called only in view, and a refused play is caught; the poster and the play pill stay. |
| 17 | D5250 | Single-unmuted-instance sound bus |  | Kept | Kept: one sound at a time: the reel is muted, and the set is the only sound. |
| 18 | D4303 | Interaction-tagged preview videos |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 19 | D5008 | Two-stage autoplay observer |  | Not applied | Not applied: the reel plays in view and pauses out of it (step 17); this autoplay scheme adds nothing to that. |
| 20 | D3479 | Video scrubbing shipped, unused |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 21 | D6498 | Event-sourced film sound |  | Not applied | Not applied: the set is the page's only sound, silent until asked for; this adds sounds the page does not have. |
| 22 | D4286 | Size-keyed video source map |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 23 | D6192 | Turntable video product tiles |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 24 | D6005 | Hash-Routed Random Cartridge Picker |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 25 | D6168 | Vimeo progressive-redirect autoplay sources |  | Not applied | Not applied: the reel plays in view and pauses out of it (step 17); this autoplay scheme adds nothing to that. |
| 26 | D6015 | Lowercase Cooper Player Control Bar |  | Not applied | Not applied: the player is a panel with one button and the volume slider. |
| 27 | D3979 | Mobile UI-sound suppression |  | Not applied | Not applied: the set is the page's only sound, silent until asked for; this adds sounds the page does not have. |
| 28 | D5773 | Dwell-timed video source injection |  | Kept | Kept: the source is given only when the reel nears the screen, so a first visit never downloads it. |
| 29 | D5781 | Asymmetric crossfade media looper |  | Not applied | Not applied: the reel and the drone line are the only media here; this is for more. |
| 30 | D1535 | Video scrub on hover |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 31 | D4666 | Motion spec taught by video |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 32 | D4325 | Inline base64 video poster |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 33 | D5596 | Cookie-persisted label listen player |  | Not applied | Not applied: the player is a panel with one button and the volume slider. |
| 34 | D0441 | Interactive video chapters |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 35 | D6535 | Mobile Screen-Loop Card |  | Not applied | Not applied: the reel is the only loop, and pauses off screen. |
| 36 | D4396 | Engine-played autoplay window |  | Not applied | Not applied: the reel plays in view and pauses out of it (step 17); this autoplay scheme adds nothing to that. |
| 37 | D6044 | Runtime-Picked Dual Zoom Player |  | Not applied | Not applied: the player is a panel with one button and the volume slider. |
| 38 | D6256 | Pointer camera over scrubbed film |  | Not applied | Not applied: the reel plays with its own controls; nothing scrubs it. |
| 39 | D5358 | Play-Gated Globe Welcome |  | Not applied | Not applied: the reel has one glass play pill; this is another kind of play control. |
| 40 | D3601 | AudioContext lifecycle discipline |  | Kept | Kept: the AudioContext is made on the first press and suspended on Pause (step 14). |
| 41 | D3612 | Audio-driven CSS custom properties |  | Kept | Kept: the kick sets --au-b, which swells the wave bars (step 14); the bars are now in --tide. |
| 42 | D6542 | Dual-Codec Alpha Video |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 43 | D4339 | Autoplay probe for low power |  | Not applied | Not applied: the reel plays in view and pauses out of it (step 17); this autoplay scheme adds nothing to that. |
| 44 | D3967 | Paused-not-removed reduced loops |  | Kept | Kept: under reduced motion or Motion off the reel stays on the page, still, with its poster; nothing plays by itself. |
| 45 | D4340 | One-pixel alpha-video test |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 46 | D5021 | Intersection loops with mutation re-observe |  | Not applied | Not applied: the reel is the only loop, and pauses off screen. |
| 47 | D3623 | Single-buffer audio sprites |  | Not applied | Not applied: the set's audio is step 14's and unchanged; this would add to it. |
| 48 | D3616 | Ambient bed ducking |  | Not applied | Not applied: the set's audio is step 14's and unchanged; this would add to it. |
| 49 | D6524 | Silent Preview Rendition Tier |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 50 | D3620 | Volume as a server-remembered token |  | Not applied | Not applied: the volume lives on the page while it is open; there is no account to remember it in. |
| 51 | D1475 | Scroll-scrubbed video |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 52 | D3618 | Ring-buffer waveform scope |  | Not applied | Not applied: the wave bars are seven bars stepping at seven tempos, not a scope of the signal. |
| 53 | D3625 | Reduced-audio equivalence profile |  | Not applied | Not applied: the set's audio is step 14's and unchanged; this would add to it. |
| 54 | D4542 | Privacy-enhanced video embed cost |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 55 | D6362 | Nested-Ninths DOM Zoom Player |  | Not applied | Not applied: the player is a panel with one button and the volume slider. |
| 56 | D3480 | Fetch-windowed HLS films |  | Not applied | Not applied: the reel is one short file; no streaming or film page. |
| 57 | D4423 | Fragment-seeded first frame |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 58 | D5878 | Quarter-Resolution Canvas Video Blur Backdrop |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 59 | D1779 | Paused-when-offscreen loops |  | Kept | Kept: the reel pauses when it leaves the screen. |
| 60 | D5009 | Promise-guarded hover play |  | Not applied | Not applied: the reel has one glass play pill; this is another kind of play control. |
| 61 | D5690 | Distance-Ducked Ambient With Positional One-Shots |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 62 | D6257 | Source-ordered alpha codec pair |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 63 | D3621 | AudioWorklet DSP isolation |  | Not applied | Not applied: the set's audio is step 14's and unchanged; this would add to it. |
| 64 | D5069 | Film-reel jam spinner |  | Not applied | Not applied: the reel is one video in a media card, not a deck or a spinner. |
| 65 | D3602 | UI sound palette budget |  | Not applied | Not applied: the set is the page's only sound, silent until asked for; this adds sounds the page does not have. |
| 66 | D6551 | Video Share By Design Discipline |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 67 | D6146 | Diagonal word-ladder sound gate |  | Not applied | Not applied: the set is the page's only sound, silent until asked for; this adds sounds the page does not have. |
| 68 | D5342 | Dash-Draw Play Button |  | Not applied | Not applied: the play pill is the kit's glass icon, drawn still; it fades when the reel plays. |
| 69 | D6324 | Game-Soundtrack Jukebox Object |  | Not applied | Not applied: the set is the page's only sound, silent until asked for; this adds sounds the page does not have. |
| 70 | D3613 | Two-property reactive restraint |  | Not applied | Not applied: the set's audio is step 14's and unchanged; this would add to it. |
| 71 | D4377 | Two preload regimes |  | Kept | Kept: the poster with preload="metadata", and no source at all until the reel is near. |
| 72 | D4639 | Five-second transport skips |  | Not applied | Not applied: the set's audio is step 14's and unchanged; this would add to it. |
| 73 | D3451 | Video-time-driven CSS steps |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 74 | D3452 | Screen-is-video compositing |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 75 | D4874 | Apple Pay device-film page |  | Not applied | Not applied: the reel is one short file; no streaming or film page. |
| 76 | D0433 | Figure caption system |  | Applied | The reel's title is a glass caption pill on the media card, and its line sits under the card in ink 2; the library's videos the same. |
| 77 | D6523 | Motion-And-Data Preview Gate |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 78 | D2217 | Audio description track |  | Not applied | Not applied: the reel has no speech, and plays muted; its caption and line say what it shows. |
| 79 | D2323 | Sound-off by default |  | Kept | Kept: the set is silent until Play the set is pressed; the reel is muted. |
| 80 | D4720 | Reduced-motion picture source |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 81 | D6421 | Playable specimen arcade |  | Not applied | Not applied: the reel has one glass play pill; this is another kind of play control. |
| 82 | D3940 | Action-gated sound silence |  | Kept | Kept: sound starts only from the Play the set button. |
| 83 | D2216 | WebVTT caption styling |  | Not applied | Not applied: the reel has no speech, and plays muted. |
| 84 | D1422 | Lottie / dotLottie |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 85 | D3322 | Marquee with governance |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 86 | D5643 | Media-gated reveal with timeout race |  | Not applied | Not applied: the reel and the drone line are the only media here; this is for more. |
| 87 | D3300 | Procedural audio tracks |  | Kept | Kept: the set is made in the browser at 100 beats a minute (step 14). |
| 88 | D3622 | Haptic-audio co-firing |  | Not applied | Not applied: the set's audio is step 14's and unchanged; this would add to it. |
| 89 | D6369 | Grid-Assembled Console With Video Screen |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 90 | D3614 | Silent-mode parity |  | Applied | With Sound off the player is not drawn at all, and the reel and the drone line still tell the whole part (sound-off-reel). |
| 91 | D3304 | Local-first media promise |  | Not applied | Not applied: the reel and the drone line are the only media here; this is for more. |
| 92 | D3301 | Single-analyser audio graph |  | Not applied | Not applied: the set's audio is step 14's and unchanged; this would add to it. |
| 93 | D3939 | Multi-sample round-robin sound |  | Not applied | Not applied: the set is the page's only sound, silent until asked for; this adds sounds the page does not have. |
| 94 | D5258 | Autoplay ring section indicator |  | Not applied | Not applied: the reel plays in view and pauses out of it (step 17); this autoplay scheme adds nothing to that. |
| 95 | D5132 | Keyframe slideshow with title window |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |
| 96 | D0409 | Shimmer media skeleton |  | In part | While the media loads the reel is the site's grey placeholder in the card's shape; it does not shimmer, and is still under reduced motion. |
| 97 | D2206 | Media Session metadata |  | Not applied | Not applied: the reel and the drone line are the only media here; this is for more. |
| 98 | D4346 | Template-parked lazy sources |  | Kept | Kept: the address waits in data-src until the reel is within about a screen (step 17). |
| 99 | D6304 | Relic-Typed Revival Gate |  | Not applied | Not applied: the player is a panel with one button and the volume slider. |
| 100 | D0130 | Knockout video-in-text |  | Not applied | Not applied: the reel is one muted video in a media card; this is for a wall of videos, scrubbing or compositing. |

### Book the Circuit

5 applied, 5 in part, 3 kept as they were, 87 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D4889 | Configurator form-motion layer |  | Not applied | Not applied: the quote form is one card with the estimate in it; there are no steps or sheets. |
| 2 | D3471 | Sticky-column configurator | drawn | In part | The offers and the form sit side by side, the estimate inside the form beside what it sums; nothing is pinned (a pinned column slid out of line with the form in a section taller than the screen). |
| 3 | D3746 | Forgiving-format input |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 4 | D0328 | Single slider | drawn | Applied | About how many people: the kit's slider, with its number beside it in a well, and the arrow keys step it. |
| 5 | D0346 | Optional-field marking |  | Not applied | Not applied: every field is needed for a quote; none is marked optional. |
| 6 | D4597 | Numeric twin for every slider | drawn | In part | The number beside the slider is an output in a well, read with the slider; it is not a second box to type in. |
| 7 | D0628 | Field validation glyphs |  | Applied | An error sits under its field in --err, with an alert icon, and focus goes to the field. |
| 8 | D4908 | Configurator token-layer peak |  | Not applied | Not applied: the quote form is one card with the estimate in it; there are no steps or sheets. |
| 9 | D3747 | Expandable input on focus |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this input is not one the form needs. |
| 10 | D4870 | Step-one configurator sheet |  | Not applied | Not applied: the quote form is one card with the estimate in it; there are no steps or sheets. |
| 11 | D2167 | Anchored validation bubble |  | Not applied | Not applied: an error sits under its field, as the prompt asks, not in a bubble. |
| 12 | D6419 | Result-Key Radio Tally Quiz |  | Not applied | Not applied: the offers are cards on radios, and who pays segmented tabs on radios. |
| 13 | D0326 | Multi-select chip field | drawn | In part | The extras are chips with the kit's checkboxes, ticked in place; they are not tokens inside one input. |
| 14 | D3909 | Slope-intersection clamp formula |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 15 | D6268 | One-Second Attribute Transition Slider |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 16 | D5833 | Value-based pricing table |  | Not applied | Not applied: the offers are four cards with "From $" each, not a table. |
| 17 | D5839 | Style-by-licence checkbox matrix |  | Not applied | Not applied: the extras are the kit's checkboxes, each with its price. |
| 18 | D2160 | inputmode and enterkeyhint |  | Kept | Kept: the email field asks for the email keyboard, and the date field for a date. |
| 19 | D3778 | Star rating input |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this input is not one the form needs. |
| 20 | D5838 | Priced specimen 404 |  | Not applied | Not applied: the prices are each offer's "From $" and the estimate's total. |
| 21 | D0305 | Input masking |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this input is not one the form needs. |
| 22 | D0347 | Grouped fieldsets | drawn | Applied | What are you planning, Who pays and Add to the day are fieldsets, each with its legend as a label. |
| 23 | D2156 | Constraint Validation messages |  | Not applied | Not applied: the form checks on send and puts each error under its field. |
| 24 | D2169 | Schema-driven validation |  | Not applied | Not applied: the form checks on send and puts each error under its field. |
| 25 | D0829 | Live price ticker |  | Kept | Kept: the estimate changes as each choice is made (step 9); now in a well, its total big in --num. |
| 26 | D4010 | User-only slider motion |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 27 | D2560 | Colour anchoring in pricing |  | Not applied | Not applied: the prices are each offer's "From $" and the estimate's total. |
| 28 | D4702 | Duplicate-layer clip-path range tint |  | Not applied | Not applied: about animation or font ranges, not the quote form. |
| 29 | D4609 | Note-tinted selection formula |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 30 | D6565 | Label-To-Field Coupling Ratio |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 31 | D0311 | Field-level help affordance |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 32 | D0327 | Tag creation input |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this input is not one the form needs. |
| 33 | D1453 | animation-range tuning |  | Not applied | Not applied: about animation or font ranges, not the quote form. |
| 34 | D4646 | Comic slide-deck case study |  | Not applied | Not applied: the Tampa example is a short note in a well, not a case study. |
| 35 | D5976 | Depth-map pointer parallax plane |  | Not applied | Not applied: no planes or parallax in Book the Circuit. |
| 36 | D4591 | Closed-form ecosystem equilibrium |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 37 | D0139 | Pull-quote treatments |  | Not applied | Not applied: the part's "quote" is a price request; quotations are the library's Quote section. |
| 38 | D0350 | Conversational form filling |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 39 | D0421 | Before/after slider |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 40 | D1961 | Autonomy slider |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 41 | D6214 | Width-gated row slider |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 42 | D4602 | Analyser smoothing from a slider |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 43 | D5617 | Price-bearing buy deck |  | Not applied | Not applied: the prices are each offer's "From $" and the estimate's total. |
| 44 | D3796 | Third-party review badge strip |  | Not applied | Not applied: the part's "quote" is a price request; quotations are the library's Quote section. |
| 45 | D0303 | Inline-row labels |  | Not applied | Not applied: labels sit above their fields; no inline editing or hints. |
| 46 | D6407 | Wheel-Rerouted Quote Column |  | Not applied | Not applied: the part's "quote" is a price request; quotations are the library's Quote section. |
| 47 | D0582 | :focus-visible styling |  | Applied | Every control shows the kit's focus ring with the keyboard (the offer cards on their radio, the tabs, the ticks). |
| 48 | D0337 | Voice dictation input |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this input is not one the form needs. |
| 49 | D3766 | Inline hints |  | Not applied | Not applied: labels sit above their fields; no inline editing or hints. |
| 50 | D4535 | Aspect-clamped plane stretch |  | Not applied | Not applied: no planes or parallax in Book the Circuit. |
| 51 | D5424 | Year-Select Wayback Proxy Form |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 52 | D0309 | Success/error field icons |  | In part | A field in error gets the icon under it; a field filled correctly gets no tick. |
| 53 | D0321 | Conditional branching fields |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 54 | D0367 | Testimonial card |  | Not applied | Not applied: no testimonials in this part; the library's Quote section carries one. |
| 55 | D3813 | Plain-language policy summary |  | Not applied | Not applied: the estimate is the summary, in a well inside the form. |
| 56 | D6532 | CTA Category And Industry Matrix |  | Not applied | Not applied: the prices are each offer's "From $" and the estimate's total. |
| 57 | D6228 | Password-gated case study shield |  | Not applied | Not applied: the Tampa example is a short note in a well, not a case study. |
| 58 | D4686 | Cursor policy tokens |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 59 | D6218 | Four-plane silhouette chapter parallax |  | Not applied | Not applied: no planes or parallax in Book the Circuit. |
| 60 | D5279 | Viewport-token grid formula |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 61 | D0280 | Sticky mobile CTA bar |  | Not applied | Not applied: the phone's bottom bar is step 29's and carries Register only. |
| 62 | D2227 | animation-range phases |  | Not applied | Not applied: about animation or font ranges, not the quote form. |
| 63 | D3075 | Long-form article shell |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 64 | D0293 | Social-proof inline CTA |  | Not applied | Not applied: labels sit above their fields; no inline editing or hints. |
| 65 | D3761 | Promo code field |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 66 | D3795 | Security trust page |  | Not applied | Not applied: no trust page; the 60-minute line says what a booking is. |
| 67 | D0304 | Hint-only placeholders |  | Not applied | Not applied: every field has a label above it; no field relies on a placeholder. |
| 68 | D0377 | Native details/summary |  | Not applied | Not applied: the estimate is the summary, in a well inside the form. |
| 69 | D1139 | Color & perceived price |  | Not applied | Not applied: the prices are each offer's "From $" and the estimate's total. |
| 70 | D4727 | Slider-tuned sidebar choreography |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 71 | D5998 | Ant-Mound Link Field |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 72 | D5831 | Licence coverage dots |  | Not applied | Not applied: the prices are each offer's "From $" and the estimate's total. |
| 73 | D0934 | Smart compose fields |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 74 | D3062 | Focus blur depth-of-field |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 75 | D4383 | In-field labelled select |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 76 | D4867 | Cross-stack in-field select |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 77 | D0301 | Top-aligned labels |  | Applied | Every label is above its field, in the label style (Condensed capitals). |
| 78 | D2061 | Unicode-range subsetting |  | Not applied | Not applied: about animation or font ranges, not the quote form. |
| 79 | D2166 | has()-driven conditional fields |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 80 | D2229 | Scroll-triggered activation range |  | Not applied | Not applied: about animation or font ranges, not the quote form. |
| 81 | D1309 | Single-file weight range |  | Not applied | Not applied: about animation or font ranges, not the quote form. |
| 82 | D1335 | unicode-range loading |  | Not applied | Not applied: about animation or font ranges, not the quote form. |
| 83 | D2734 | Storyboard-to-range mapping |  | Not applied | Not applied: about animation or font ranges, not the quote form. |
| 84 | D3099 | Split-form legend |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 85 | D5063 | Segment-ranged Lottie burger |  | Not applied | Not applied: about animation or font ranges, not the quote form. |
| 86 | D4628 | Viewport-count locale formatting |  | Not applied | Not applied: not a pattern the quote form uses; it keeps its fields, labelled above, and the estimate. |
| 87 | D4636 | Twelve-spoke radial plan |  | Not applied | Not applied: no planes or parallax in Book the Circuit. |
| 88 | D5606 | Photographic radio swatches |  | Not applied | Not applied: the offers are cards on radios, and who pays segmented tabs on radios. |
| 89 | D3786 | Select count thresholds |  | Not applied | Not applied: the offers are cards on radios, and who pays segmented tabs on radios. |
| 90 | D3820 | Positive-phrased consent copy |  | Not applied | Not applied: the extras are the kit's checkboxes, each with its price. |
| 91 | D0598 | inputmode keyboards |  | Kept | Kept: the email field asks for the email keyboard. |
| 92 | D1226 | field-sizing: content |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 93 | D1300 | field-sizing: content |  | Not applied | Not applied: the fields are the kit's filled fields, labelled above; this is not one the form needs. |
| 94 | D4583 | Editorially curated comparators |  | Not applied | Not applied: the prices are each offer's "From $" and the estimate's total. |
| 95 | D5224 | Shy specimen toolbar |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 96 | D5829 | Headcount-banded licence selector |  | Not applied | Not applied: the prices are each offer's "From $" and the estimate's total. |
| 97 | D6529 | Download CTA With Platform Badges |  | Not applied | Not applied: the prices are each offer's "From $" and the estimate's total. |
| 98 | D0340 | Inline edit-in-place |  | Not applied | Not applied: labels sit above their fields; no inline editing or hints. |
| 99 | D6159 | ARIA-slider canvas frame scrubber |  | Not applied | Not applied: the form's one slider is the group size, the kit's slider with its number beside it. |
| 100 | D0348 | Review-before-submit |  | In part | The estimate sums the choices before the request is sent; there is no separate review step. |

### Crew sheet (volunteers)

4 applied, 2 in part, 0 kept as they were, 94 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D1697 | Optimistic delete with undo |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 2 | D4372 | Timed progress-pill dot |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 3 | D0386 | Toast / snackbar | drawn | In part | Confirm still ends in the site's toast ("you are down for Setup on Jun 15"); the toast's own look is step 31's. |
| 4 | D0613 | Optimistic UI |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 5 | D0614 | Undo snackbar | drawn | In part | The toast confirms the spot; it offers no undo, since a taken spot is sent to the team at once and the site has no way to give one back. |
| 6 | D0857 | Optimistic mutation pattern |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 7 | D0343 | Undo snackbar |  | Not applied | Not applied: a taken spot is sent to the team at once; there is nothing to undo on the page. |
| 8 | D3748 | Completeness meter | drawn | Applied | Each role shows "2 of 4 filled" with a bar in --tide, and the event's line above the roles counts every spot filled. |
| 9 | D0604 | Success morph |  | Not applied | Not applied: Confirm ends in the toast (step 31's). |
| 10 | D0631 | Strength meter fill |  | Not applied | Not applied: each role's bar is the kit's meter in --tide with "2 of 4 filled" beside it. |
| 11 | D2430 | Optimistic concurrency guards |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 12 | D5818 | Weight-numeral style roster |  | Not applied | Not applied: the roles are a list in a panel; names of who signed up are not shown. |
| 13 | D0335 | Upload previews + progress |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 14 | D2303 | Popover-based toast stack |  | Not applied | Not applied: the toast is step 31's. |
| 15 | D2321 | Checkpoint progress marks |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 16 | D0931 | Adaptive layout by role |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 17 | D0905 | Citation chips |  | Not applied | Not applied: the rows carry no chips; a full role says Full on its button. |
| 18 | D0880 | Undo grace window |  | Not applied | Not applied: a taken spot is sent to the team at once; there is nothing to undo on the page. |
| 19 | D1294 | Layout-shift prevention |  | Applied | While the counts load, each row keeps its size with grey placeholders (the bar, the count and the button). |
| 20 | D1653 | Optimistic update + rollback |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 21 | D1754 | Layout-shift prevention |  | Applied | While the counts load, each row keeps its size with grey placeholders, so nothing moves when they arrive. |
| 22 | D3011 | Button role triads |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 23 | D3018 | Named type roles, not sizes |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 24 | D3832 | Tone-indexed colour role mapping |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 25 | D4451 | Axis-complete type roles |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 26 | D4620 | Shift-form FNV config hash |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 27 | D4825 | Court-glow progress loader |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 28 | D6308 | Build-Duration Avatar Record With Print Links |  | Not applied | Not applied: no faces or avatars on the crew sheet. |
| 29 | D2236 | Scroll-driven OKLCH shift |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 30 | D0807 | Gauge and dial meters |  | Not applied | Not applied: each role's bar is the kit's meter in --tide with "2 of 4 filled" beside it. |
| 31 | D0915 | Token/cost meter |  | Not applied | Not applied: each role's bar is the kit's meter in --tide with "2 of 4 filled" beside it. |
| 32 | D5074 | Headline rotator in the nav slot |  | Not applied | Not applied: the roles are rows in one panel; no slots. |
| 33 | D6209 | Decile preloader pad meter |  | Not applied | Not applied: each role's bar is the kit's meter in --tide with "2 of 4 filled" beside it. |
| 34 | D2148 | Optimistic action rollback |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 35 | D0374 | Empty-slot ghost card |  | Not applied | Not applied: a role with no spots left shows Full, disabled, in its own row; there are no empty slots to draw. |
| 36 | D5837 | Button-role state token sheet |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 37 | D6520 | Inline Asset Chip In Kinetic Sentence |  | Not applied | Not applied: the rows carry no chips; a full role says Full on its button. |
| 38 | D1959 | Citation source chips |  | Not applied | Not applied: the rows carry no chips; a full role says Full on its button. |
| 39 | D4643 | Evidence-count chip row |  | Not applied | Not applied: the rows carry no chips; a full role says Full on its button. |
| 40 | D5587 | Followed-by avatar stack |  | Not applied | Not applied: no faces or avatars on the crew sheet. |
| 41 | D4677 | Gesture progress custom property |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 42 | D5752 | Centre-out clip progress grabber |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 43 | D5769 | Twenty-four-pixel frosted pill controls |  | Applied | The events are the kit's glass segmented tabs (pills) above the roles. |
| 44 | D6032 | Union-Box Merge Spawn With Typed Undo |  | Not applied | Not applied: a taken spot is sent to the team at once; there is nothing to undo on the page. |
| 45 | D0626 | Pull-progress indicator |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 46 | D0633 | Progress celebration tick |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 47 | D0640 | Long-press progress ring |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 48 | D0855 | Multi-stage progress narration |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 49 | D0856 | Top route progress bar |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 50 | D5489 | Eleven-Slot Section Theme With Duration Token |  | Not applied | Not applied: the roles are rows in one panel; no slots. |
| 51 | D2526 | Hue-shift shading |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 52 | D1123 | Context shifts meaning |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 53 | D2564 | Age-related perception shift |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 54 | D6060 | Framing-Rect Layout-Shift Observer |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 55 | D1536 | Hover color shift |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 56 | D1672 | Optimistic concurrency control |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 57 | D2849 | Optimistic identity reconciliation |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 58 | D2879 | Layout shift source attribution |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 59 | D3015 | Optical-size axis pinned per role |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 60 | D3142 | Prefixed type-role utilities |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 61 | D3144 | Custom-property meter |  | Not applied | Not applied: each role's bar is the kit's meter in --tide with "2 of 4 filled" beside it. |
| 62 | D3433 | Typescale utility roles |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 63 | D3751 | Labelled promoted-content slot |  | Not applied | Not applied: the roles are rows in one panel; no slots. |
| 64 | D3760 | Invite flow with roles |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 65 | D5005 | Count-slot ad disclosure |  | Not applied | Not applied: the roles are rows in one panel; no slots. |
| 66 | D5235 | Font-shorthand role tokens |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 67 | D5799 | Gutter-label role ledger |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 68 | D4495 | Optical-size table per role |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 69 | D5605 | Neighbour-slot runway shop panel |  | Not applied | Not applied: the roles are rows in one panel; no slots. |
| 70 | D6346 | Container-unit scrollbar meter |  | Not applied | Not applied: each role's bar is the kit's meter in --tide with "2 of 4 filled" beside it. |
| 71 | D5349 | Pan-Preserving Trail Canvas Shift |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 72 | D2132 | Undo-first destruction |  | Not applied | Not applied: a taken spot is sent to the team at once; there is nothing to undo on the page. |
| 73 | D3687 | Promise-morph toasts |  | Not applied | Not applied: the toast is step 31's. |
| 74 | D3709 | Beauty-as-leverage claim |  | Not applied | Not applied: not a pattern for the crew sheet. |
| 75 | D5028 | Colour-chip page minimap |  | Not applied | Not applied: the rows carry no chips; a full role says Full on its button. |
| 76 | D5302 | Dot-flanked status chip |  | Not applied | Not applied: the rows carry no chips; a full role says Full on its button. |
| 77 | D0608 | Toggle spring flip |  | Not applied | Not applied: nothing on the crew sheet toggles. |
| 78 | D2312 | Success persistence tuning |  | Not applied | Not applied: Confirm ends in the toast (step 31's). |
| 79 | D6204 | Ten-thousand-pixel canvas progress bar |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 80 | D2744 | Progressive enhancement ladder |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 81 | D2979 | Progress ledger |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 82 | D2982 | Progressive delegation |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 83 | D3170 | Alpha-swap pill hover |  | Not applied | Not applied: the events are the kit's segmented tabs; the buttons are Ledge. |
| 84 | D3684 | Stacked-toast economy |  | Not applied | Not applied: the toast is step 31's. |
| 85 | D3801 | New-items jump pill |  | Not applied | Not applied: the events are the kit's segmented tabs; the buttons are Ledge. |
| 86 | D3987 | Height-varied tray progression |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 87 | D3417 | Radius-morph pill CTA |  | Not applied | Not applied: the events are the kit's segmented tabs; the buttons are Ledge. |
| 88 | D0259 | Pill button |  | Not applied | Not applied: Take a spot is the Ledge button (40 px), as the prompt asks. |
| 89 | D0266 | Progress-fill button |  | Not applied | Not applied: each role's bar is a meter of spots filled, drawn still; no progress animation. |
| 90 | D0470 | Gradient position scroll-shift |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 91 | D0731 | Optimistic route paint |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 92 | D2371 | Optimistic route with rollback |  | Not applied | Not applied: a spot is taken only when the server says so; the counts change then. |
| 93 | D2457 | Context budget meter |  | Not applied | Not applied: each role's bar is the kit's meter in --tide with "2 of 4 filled" beside it. |
| 94 | D2568 | Night-shift palette ethics |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 95 | D1162 | Animated gradient shift |  | Not applied | Not applied: about colour or layout shifts; the rows keep their size while loading. |
| 96 | D2621 | slotted content styling |  | Not applied | Not applied: the roles are rows in one panel; no slots. |
| 97 | D1985 | Token and cost meter |  | Not applied | Not applied: each role's bar is the kit's meter in --tide with "2 of 4 filled" beside it. |
| 98 | D3143 | Serif as a distinct role, not a modifier |  | Not applied | Not applied: about type or button roles, not the crew's roles. |
| 99 | D3779 | Toggletip info tip |  | Not applied | Not applied: nothing on the crew sheet toggles. |
| 100 | D5182 | Sponsor-slot effect classes |  | Not applied | Not applied: the roles are rows in one panel; no slots. |

### FAQ

6 applied, 1 in part, 1 kept as they were, 92 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D5382 | Hash-Opens-Closed Accordion Deep Link |  | Not applied | Not applied: no link points at a single question; #faq opens the section. |
| 2 | D0375 | Accordion | drawn | Applied | The questions are native disclosures, each a panel while closed and raised while open, with + and −. |
| 3 | D4943 | Reference params as native disclosure stacks |  | Not applied | Not applied: each question is one native disclosure. |
| 4 | D5251 | Clip-path curtain search and filter |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 5 | D1225 | ::details-content |  | Not applied | Not applied: the answer's own block fades and rises; ::details-content is not in every browser the site supports. |
| 6 | D1978 | Semantic search |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 7 | D3386 | Search-and-RAG single widget |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 8 | D0376 | Nested accordion |  | Not applied | Not applied: each question opens in place as its own native disclosure; no nesting or routes. |
| 9 | D0735 | Accordion route sections |  | Not applied | Not applied: each question opens in place as its own native disclosure; no nesting or routes. |
| 10 | D5427 | Surprise-Me Lighthouse Search |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 11 | D4705 | Drag-size staged disclosure |  | Not applied | Not applied: each question is one native disclosure. |
| 12 | D0734 | Expanding inline detail | drawn | Applied | An answer opens in place under its question with --spring (a fade and a short rise), at once under reduced motion or Motion off. |
| 13 | D6213 | Growing client-side fuzzy catalogue |  | Kept | Kept: the search runs in the browser over the questions and answers (step 9); it matches the words as typed, not fuzzily. |
| 14 | D4965 | Find-in-page Match Styling | drawn | Applied | The search's matches are marked in --hl with an underline, in the questions and the answers; the browser's own find-in-page matches in the FAQ get the same (::search-text, where the browser has it). |
| 15 | D0944 | Conversation search |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 16 | D3774 | Tree view |  | Not applied | Not applied: each question opens in place as its own native disclosure; no nesting or routes. |
| 17 | D3769 | Grouped settings screen |  | In part | The questions stand in named groups, the names as labels; it is not a settings screen. |
| 18 | D2109 | Text fragment deep links |  | Not applied | Not applied: no link points at a single question. |
| 19 | D0349 | One-question-per-screen |  | Not applied | Not applied: the FAQ shows every question at once, grouped. |
| 20 | D0543 | Expanded hit areas |  | Applied | The whole question row (at least 52 px) is the tap target, not just the + icon. |
| 21 | D4521 | Prompt-carrying product deep links |  | Not applied | Not applied: no link points at a single question. |
| 22 | D5768 | Keyframed display collapse |  | Not applied | Not applied: an answer closes at once; nothing collapses with its own animation. |
| 23 | D1219 | @supports feature queries |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 24 | D0424 | Filterable FLIP gallery |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 25 | D6066 | Line-Clamp Keyframe Expander |  | Not applied | Not applied: only the answers open, in place; nothing else expands. |
| 26 | D0733 | Filter exit/enter choreography |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 27 | D2453 | Reasoning collapse panel |  | Not applied | Not applied: an answer closes at once; nothing collapses with its own animation. |
| 28 | D5648 | Dim-not-remove project filter |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 29 | D4335 | Same-theme padding collapse |  | Not applied | Not applied: an answer closes at once; nothing collapses with its own animation. |
| 30 | D4454 | Exported-spring linear() collapse |  | Not applied | Not applied: an answer closes at once; nothing collapses with its own animation. |
| 31 | D5726 | Expandable project fact sheet |  | Not applied | Not applied: only the answers open, in place; nothing else expands. |
| 32 | D5002 | Six-dropdown award facet rail |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 33 | D5086 | Glyph taxonomy filters |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 34 | D6306 | Creator Interview Review Page |  | Not applied | Not applied: the FAQ uses native disclosures for its questions; this is something else. |
| 35 | D2073 | target-text styling |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 36 | D0211 | Command palette (Cmd+K) |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 37 | D3920 | Supports-gated linear() spring token |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 38 | D3784 | Map markers with clustering and re-centre |  | Not applied | Not applied: the FAQ uses native disclosures for its questions; this is something else. |
| 39 | D3804 | Integrations catalogue |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 40 | D1486 | Expand-on-scroll media |  | Not applied | Not applied: only the answers open, in place; nothing else expands. |
| 41 | D1547 | Hover-expand nav items |  | Not applied | Not applied: only the answers open, in place; nothing else expands. |
| 42 | D2758 | Gooey filter merging |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 43 | D3396 | DOM-rebuilding faceted filter |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 44 | D3708 | Friction-as-filter doctrine |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 45 | D4923 | Expanded illustration-hue swatch set |  | Not applied | Not applied: only the answers open, in place; nothing else expands. |
| 46 | D5333 | Hue-Rotate Time Filter Mode |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 47 | D5996 | Icon-Recolour Filter Token |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 48 | D0066 | Dashboard grid |  | Not applied | Not applied: the FAQ shows every question at once, grouped. |
| 49 | D3049 | Native dialog consent layer |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 50 | D2118 | Scroll restoration control |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 51 | D3952 | Launch-from-source origin rule |  | Not applied | Not applied: each answer's source is a tag (From the live site, Team to confirm), as before. |
| 52 | D0157 | High-contrast mode support |  | Applied | In High contrast the panels, the marks and the + and − take the set's own tokens; axe finds no contrast problem in any set. |
| 53 | D0250 | Wayfinding empty-crumb guard |  | Not applied | Not applied: when nothing matches, faq.none says so in a well. |
| 54 | D2508 | System colour keywords |  | Not applied | Not applied: a CSS keyword technique the FAQ does not need. |
| 55 | D5864 | Display-P3 Terminal Palette Under Supports |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 56 | D6059 | Supports-Widened P3 Primitive Layer |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 57 | D2610 | supports selector() query |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 58 | D1258 | Intrinsic sizing keywords |  | Not applied | Not applied: a CSS keyword technique the FAQ does not need. |
| 59 | D1347 | RTL type support |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 60 | D2756 | High-contrast cursor support |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 61 | D6051 | Supports-Gated Random Float Triad |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 62 | D1977 | Inline AI actions |  | Not applied | Not applied: the FAQ shows every question at once, grouped. |
| 63 | D5965 | Starting-style dialog with focus-scroll guard |  | Not applied | Not applied: each question opens in place as its own native disclosure; no nesting or routes. |
| 64 | D1578 | Command palette (Cmd+K) |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 65 | D5712 | Query-key collection browser |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 66 | D3805 | Danger-zone settings section |  | Not applied | Not applied: the FAQ uses native disclosures for its questions; this is something else. |
| 67 | D0325 | Combobox typeahead |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 68 | D1222 | interpolate-size auto |  | Not applied | Not applied: the answer does not animate its height; interpolate-size is not in every browser the site supports. |
| 69 | D6396 | Frame-Aware Archive Nav Pills |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 70 | D3803 | Notification channel matrix |  | Not applied | Not applied: no summary table in the FAQ. |
| 71 | D6545 | Landing Section Frequency |  | Not applied | Not applied: the FAQ keeps its groups and questions; this adds nothing it needs. |
| 72 | D3775 | Visually-hidden text utility |  | Not applied | Not applied: every answer is shown in full when opened. |
| 73 | D0865 | Friendly 404 page |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 74 | D5493 | Spring Source Parameters Beside Their Linear Bake |  | Not applied | Not applied: each answer's source is a tag (From the live site, Team to confirm), as before. |
| 75 | D0950 | Human handoff path |  | Applied | "Not answered here?" ends the FAQ with Message the team in Clear glass, which opens the message window. |
| 76 | D4976 | Gamut Fallback Dual Swatch |  | Not applied | Not applied: the FAQ keeps its groups and questions; this adds nothing it needs. |
| 77 | D3739 | Clip-path reveal kit |  | Not applied | Not applied: each question is one native disclosure. |
| 78 | D4626 | Dual-basemap cadastre map |  | Not applied | Not applied: the search narrows the questions; there is no filter set or animated filtering. |
| 79 | D2310 | Background-operation feedback |  | Not applied | Not applied: the FAQ shows every question at once, grouped. |
| 80 | D0669 | Clip-path reveal |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 81 | D3960 | Blur-before-reveal choreography |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 82 | D5016 | Seventy-controller Stimulus estate |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 83 | D4869 | Accessory PDP buy flow |  | Not applied | Not applied: the FAQ uses native disclosures for its questions; this is something else. |
| 84 | D4465 | Pulse-ring marker kit |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 85 | D4906 | Microsite modern-CSS template |  | Not applied | Not applied: the FAQ shows every question at once, grouped. |
| 86 | D4533 | URL-state facet links |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 87 | D4561 | Five-tap shader unsharp mask |  | Not applied | Not applied: the FAQ uses native disclosures for its questions; this is something else. |
| 88 | D4579 | Agent-callable docs tools |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 89 | D6185 | Photo-headed institutional 404 |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 90 | D2602 | revert-layer keyword |  | Not applied | Not applied: a CSS keyword technique the FAQ does not need. |
| 91 | D2611 | supports at-rule() query |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 92 | D3750 | Vote-to-promote control |  | Not applied | Not applied: the FAQ's search is one glass field over about twenty questions, run in the browser; this is for a larger or another kind of search. |
| 93 | D5679 | Keyword-Hyperlinked Found-Text Room |  | Not applied | Not applied: a CSS keyword technique the FAQ does not need. |
| 94 | D3809 | Graceful account deletion |  | Not applied | Not applied: a feature-query technique; the FAQ uses nothing it needs to guard. |
| 95 | D0385 | Anchor-positioned tooltip |  | Not applied | Not applied: the FAQ is the help; no tooltips. |
| 96 | D0390 | Resizable split panes |  | Not applied | Not applied: only the answers open, in place; nothing else expands. |
| 97 | D0929 | Personalization transparency |  | Not applied | Not applied: each question is one native disclosure. |
| 98 | D1034 | APCA perceptual contrast |  | Not applied | Not applied: contrast is held to the WCAG ratios axe measures, as for the rest of the site. |
| 99 | D3719 | Origin-aware scaling |  | Not applied | Not applied: only the answers open, in place; nothing else expands. |
| 100 | D5803 | Chaptered case document with sticky index |  | Not applied | Not applied: only the answers open, in place; nothing else expands. |

### Footer

5 applied, 2 in part, 3 kept as they were, 90 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D0226 | Footer sitemap | drawn | Applied | The footer lists every section and page: Circuit (the five sections), More (Podcast, Sponsors, Contact, Privacy, Gallery, Team portal) and Walkthrough. |
| 2 | D5272 | Generative-AI policy footer link |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 3 | D0087 | Mega-footer grid | drawn | Applied | The logo and name, the tagline in Condensed capitals and the address beside three columns of links; the small print under them. |
| 4 | D6568 | Footer Column Cluster Ladder | drawn | Applied | The columns are grouped by space alone: the links in 40 px rows, 6 px more under a heading, 28 px between columns; no frames. |
| 5 | D6533 | Brand Social Post Taxonomy |  | Not applied | Not applied: the site has no social links in its document. |
| 6 | D0484 | Fixed footer reveal |  | Not applied | Not applied: the footer is in the page's flow, after the FAQ. |
| 7 | D6227 | Falling-letter physics footer |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 8 | D5512 | Contact-card anti-estate |  | Not applied | Not applied: Contact opens the message window; no contact card. |
| 9 | D5764 | Credits-ledger specimen catalogue |  | Not applied | Not applied: no credits in the footer. |
| 10 | D6279 | XOR-Keyed Mailto Decode Shield |  | Not applied | Not applied: no email address is printed; Contact opens the message window. |
| 11 | D5310 | Wordmark axis pulse |  | Not applied | Not applied: the footer's name is plain text beside the logo, still. |
| 12 | D4708 | Spring-lit gradient wordmark |  | Not applied | Not applied: the footer's name is plain text beside the logo, still. |
| 13 | D3044 | Dual skip links |  | Kept | Kept: the page's skip link, before the header, is unchanged. |
| 14 | D2094 | Contact-shadow modeling |  | Not applied | Not applied: Contact opens the message window; no contact card. |
| 15 | D6530 | Newsletter Ask With Member Count |  | Not applied | Not applied: the site has no newsletter. |
| 16 | D2571 | Privacy-context colour tone |  | Not applied | Not applied: Privacy is a link in More. |
| 17 | D5721 | Idle-crossfade contact sheet |  | Not applied | Not applied: Contact opens the message window; no contact card. |
| 18 | D6415 | Origin-Fragment Burrow Links |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 19 | D6018 | Newsletter Iframe Behind The Joke |  | Not applied | Not applied: the site has no newsletter. |
| 20 | D4580 | Markdown twin for every route |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 21 | D5094 | Centre-line theme sensor |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 22 | D6113 | Self-drawing logo over lingering guides |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 23 | D5151 | Weight-wave wordmark |  | Not applied | Not applied: the footer's name is plain text beside the logo, still. |
| 24 | D6225 | Wordmark folds to mark on scroll |  | Not applied | Not applied: the footer's name is plain text beside the logo, still. |
| 25 | D0228 | Skip-to-content link |  | Kept | Kept: the page's skip link is unchanged. |
| 26 | D5819 | Pre-rendered wordmark index |  | Not applied | Not applied: the footer's name is plain text beside the logo, still. |
| 27 | D3854 | Four-theme grey ladder |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 28 | D6485 | Mask-rise wordmark cut |  | Not applied | Not applied: the footer's name is plain text beside the logo, still. |
| 29 | D3073 | Attribute-addressed page variants |  | Not applied | Not applied: no page addresses to manage; the footer links to sections. |
| 30 | D4406 | Legal-superscript measurement tokens |  | Not applied | Not applied: the small print is one line of text. |
| 31 | D5467 | Logo Coloured By The Office Sign |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 32 | D2121 | Deep-link state restoration |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 33 | D3045 | Lottie animated wordmark |  | Not applied | Not applied: the footer's name is plain text beside the logo, still. |
| 34 | D6157 | Pixel-matrix canvas wordmark with retired interactions |  | Not applied | Not applied: the footer's name is plain text beside the logo, still. |
| 35 | D3905 | Tailwind v4 default theme constants |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 36 | D3981 | Theme-toggle transition kill |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 37 | D5921 | Chromatic drop-shadow logo entrance |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 38 | D4379 | Logo-headline height reservation |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 39 | D5894 | Docs Estate With Floating Assistant |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 40 | D4294 | Attribute-keyed module registry |  | Not applied | Not applied: the site has no newsletter. |
| 41 | D5733 | Access modes in the masthead |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 42 | D5761 | Screen-blend logo recolour |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 43 | D6253 | Identity-filter tweenable logo inversion |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 44 | D6389 | Theme-driving category route |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 45 | D4526 | Underline-only link hover |  | Applied | A link rests in ink 2 and goes to ink with an underline on hover and focus. |
| 46 | D5676 | Photo-Derived Theme Token Injection |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 47 | D5904 | Six-Theme Body Attribute With Console Contrast Themes |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 48 | D0282 | Inline text link system |  | Kept | Kept: links in the small print and the body keep the site's link style (step 11). |
| 49 | D3203 | Mirror-inverted theme ramps |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 50 | D3299 | Tri-linked section views |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 51 | D3375 | Theme write fan-out |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 52 | D3465 | Invisible-link plus real-button pair |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 53 | D4511 | Computed-background theme-color |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 54 | D4552 | Theme-asymmetric alpha steps |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 55 | D4576 | Transition-blackout theme flip |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 56 | D1263 | Holy-grail grid |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 57 | D0946 | Shareable chat links |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 58 | D2569 | Consent interface neutrality |  | Not applied | Not applied: no consent interface or colophon in the footer. |
| 59 | D3886 | Skip-link-topped z-index ladder |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 60 | D5556 | Award site metadata sheet |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 61 | D6562 | Law Of Uniform Connectedness |  | In part | The footer's groups are made by space (D6568), not by lines or frames around them. |
| 62 | D5134 | Deep-linked image index home |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 63 | D5805 | Archived estate under a banner subdomain |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 64 | D6354 | Hash-to-path legacy URL shim |  | Not applied | Not applied: no page addresses to manage; the footer links to sections. |
| 65 | D3217 | Slug-generated heading anchors |  | Not applied | Not applied: no page addresses to manage; the footer links to sections. |
| 66 | D3767 | Lazy registration |  | Not applied | Not applied: the site has no social links in its document. |
| 67 | D4501 | Tokenised z-index ladder |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 68 | D4551 | Hairline-plus-halo composer shadow |  | Not applied | Not applied: Contact opens the message window; no contact card. |
| 69 | D0469 | Section theme morph |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 70 | D6281 | Current-Link Clip-Wipe Sticky Rail |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 71 | D0737 | Theme-change crossfade |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 72 | D5642 | Print-forced light theme |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 73 | D1026 | Dual-theme single source |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 74 | D1027 | Runtime theme switching |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 75 | D2620 | part() external theming |  | Not applied | Not applied: the footer is in the page, not a separate component to theme from outside. |
| 76 | D2745 | Anchor-linked narrative jumps |  | Applied | Back to the start line is a Start-line cut button to #top, the hero. |
| 77 | D3159 | Locale control scoped to commerce |  | Not applied | Not applied: the site is in one language. |
| 78 | D3196 | Viewport-link prefetch |  | Not applied | Not applied: the links go to sections of this page, the gallery and the portal; nothing to prefetch. |
| 79 | D3314 | Living visited-link convention |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 80 | D3404 | Dimming ink links |  | In part | Links rest in ink 2 and brighten to ink on hover; the others do not dim. |
| 81 | D4263 | Consent-aware scroll-range disclaimer |  | Not applied | Not applied: the footer is logo, tagline, address, three link columns, the small print and Back to the start line. |
| 82 | D5046 | Equal-area logo sizing by CSS sqrt |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 83 | D5054 | Token-level theme crossfade |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 84 | D5058 | Gated gradient-sweep link |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 85 | D5581 | Before-after split logo card |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 86 | D5907 | Pointer-window inverse logo |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 87 | D6196 | Two-way ink-accent link swap |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 88 | D4398 | Per-tile theme colour-scheme |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 89 | D4860 | Locale-split face stacks |  | Not applied | Not applied: the site is in one language. |
| 90 | D4868 | Inline AR Quick Look link |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 91 | D4920 | The only skip-linked docs host |  | Not applied | Not applied: the footer's links go to sections of this page, the gallery and the portal; this link pattern is not needed. |
| 92 | D4928 | Set-piece shell theme with functional blue |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 93 | D5262 | Locale-adjusted size utilities |  | Not applied | Not applied: the site is in one language. |
| 94 | D5286 | Storefront theme as element library |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 95 | D5296 | Exhibition theme swatch pairs |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 96 | D5714 | Page-colour lens logo |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 97 | D5354 | Forty-Eight-Step Logo Sprite |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 98 | D5355 | Four-Quadrant Theme Token Matrix |  | Not applied | Not applied: the colour set is the site's (step 28); the footer follows it and adds nothing. |
| 99 | D5376 | Breakpoint-Attributed Logo Marquee |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
| 100 | D5392 | Wall-Hit Logo Colour Cycle |  | Not applied | Not applied: the footer's logo is the site's logo, still. |
