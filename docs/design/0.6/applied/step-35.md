# Step 35: what was applied

Editor Mode in the 0.6 look: the top bar, the three panes, the bottom bar, the outline, the fields and rich text, the
pickers, the lists, Arrange and the library, the announcement banner, Look, the forms, Sharing and search, Photos and
video, Find any text, every sheet (Publish with its checklist, the changes, Discard, Restore, the conflict, Start a new
draft), History, the help and the line that says someone else saved. Editor Mode is in the person's own portal colours;
its preview is the site in the site's colour set. Each part changed only inside step 35's blocks
([../../look.md](../../look.md), "Parts and their owners"): the `editor (step 35)` block of `public/admin/editor.css`,
the markup of `public/admin/editor*.js`, and step 35's block of `e2e/support/views.js`. The kit (`look.css`,
`look.js`) did not change. What the team sees: [../../editor.md](../../editor.md), "Step 35: Editor Mode in the 0.6
look".

Side by side with the mockup. `mockup-portal.html` draws no Editor Mode screen, so each Editor screen is set beside
`mockup-system.html`'s kit (from Fields to the toast: fields, badges and tabs, switches, the three bars, the toast and
the alert), which the mockup draws in Dusk, Graphite and Sunrise; it draws no High contrast:

- On a phone (390 px), the outline, a group (the top), Look, Publish and More beside the kit:
  [Dusk](step-35/editor-vs-mockup-dusk-390.jpg), [Graphite](step-35/editor-vs-mockup-graphite-390.jpg),
  [Sunrise](step-35/editor-vs-mockup-sunrise-390.jpg); in [High contrast](step-35/editor-high-contrast-390.jpg) the
  outline, a group, Arrange, Look, Publish and the help; and in Dusk, [Arrange, the help and History with More
  open](step-35/editor-dusk-more-390.jpg).
- On a computer (1440 px), a group beside the kit: [Dusk](step-35/editor-vs-mockup-dusk-1440.jpg),
  [Graphite](step-35/editor-vs-mockup-graphite-1440.jpg), [Sunrise](step-35/editor-vs-mockup-sunrise-1440.jpg); and in
  each set a group, Publish, Look and the help: Dusk ([group](step-35/editor-group-dusk-1440.jpg),
  [Publish](step-35/editor-publish-dusk-1440.jpg), [Look](step-35/editor-look-dusk-1440.jpg),
  [help](step-35/editor-help-dusk-1440.jpg)), Graphite ([group](step-35/editor-group-graphite-1440.jpg),
  [Publish](step-35/editor-publish-graphite-1440.jpg), [Look](step-35/editor-look-graphite-1440.jpg),
  [help](step-35/editor-help-graphite-1440.jpg)), Sunrise ([group](step-35/editor-group-sunrise-1440.jpg),
  [Publish](step-35/editor-publish-sunrise-1440.jpg), [Look](step-35/editor-look-sunrise-1440.jpg),
  [help](step-35/editor-help-sunrise-1440.jpg)) and High contrast
  ([group](step-35/editor-group-high-contrast-1440.jpg), [Publish](step-35/editor-publish-high-contrast-1440.jpg),
  [Look](step-35/editor-look-high-contrast-1440.jpg), [help](step-35/editor-help-high-contrast-1440.jpg)). In every
  one the preview shows the site in Dusk, the site's published set, whatever the portal's colours.

## The numbers

The portal's section is shared by steps 32 to 35, each for its own screens (ledger.md). Step 35 takes the rows whose
subject falls on Editor Mode: its sheets and dialogs (the action sheet, the scrim, modal and native dialogs, nested
dialogs, the iOS curve, and the rows that name a "sheet" but mean a stylesheet), saving and its state (sync glyphs and
status, the offline rows, conflict and merging, two tabs), undo and redo, keyboard shortcuts and keyboard moves,
destructive actions and their confirms (Discard, Restore, Delete, the second tap), the publish checklist, the toast,
the outline as a sidebar or a table of contents, and the glass, motion and target rows as they fall on these screens:
55 rows, 5 drawn. Of the drawn rows, D0012 (glass) and D3685 (the toast) are applied; D0872 (sync glyphs) and D0870
(the offline badge) in part, as the save state's chip in both bars; D0871 (the offline queue) is the door screen's,
step 33's, and Editor Mode's saves are not queued. Some rows were also steps 32 to 34's, for their own screens; they are
recorded again here for Editor Mode's.

| Section | Rows | Drawn | Applied | In part | Kept as they were | Not applied | Another step's |
|---|---|---|---|---|---|---|---|
| Layer 2 team portal | 55 | 5 | 19 | 8 | 11 | 16 | 1 (step 33) |

The other 45 rows of the section are steps 32 to 34's (the frame, an event and the door, More's screens) or name
nothing Editor Mode draws (dashboards, maps, charts, permissions, other sites' tables).

## What changed, part by part

| Part | 0.6 look |
|---|---|
| Colours | Editor Mode in the person's portal colours (More › Portal colours, on their browser); the preview frame loads only the set chosen in Look (`/themes/<set>.css`), never the portal's, so with the portal in Sunrise and Graphite chosen the frame is Graphite and the rest stays Sunrise |
| The top bar | solid (`lk-topbar`), the hairline under it: on a phone (under 1000 px) "← Portal" as Clear glass 40, then "Editor Mode" in the display face and the save state as a status chip at its right end (a copy of the bottom bar's for the eye, `aria-hidden`; the bottom one is the status screen readers hear) |
| The save state | a status chip with its dot: nothing yet quiet ("No changes yet"), Saved in `--ok`, Saving… in the tide, "Changes not saved yet" in gold, "Not saved: …" in `--err` (it wraps rather than being cut) |
| The panes | the outline and the fields as panels (`--surface`, `--depth-panel`); from 1024 px three panes, sticky, the preview a raised frame on `--surface-2` with Page as a filled select (40 px) and the widths (Phone, Tablet, Computer) as glass segmented tabs, 32 px; the frame itself a well |
| The bottom bar | glass, 8 px from the sides and the screen's end, 24 px round on a phone and a centred pill from 700 px: the save state, the changes count (a gold count chip that opens the changes list; an outline tag at "No changes"), Undo and Redo as Clear 32 with their icons (their words shown from 1024 px, their names always), Preview (under 1024 px) and More as Clear 40, Save as Ledge 40, Publish as the Sun 40. On a phone two rows: the state, the count, Undo and Redo; then Preview, Save, Publish and More, a quarter each |
| More | a raised menu above the bar: History and Copy a preview link (24 hours) as Ledge 40, Discard the draft as a cut |
| The outline | "Help: how do I…" and Find any text (the kit's search field with its icon) at the top; the parts' headings in condensed caps; rows 44 px with a chevron, a hover tint, the current one in ink 8% with a coral rule 3 px wide and `aria-current="page"`; a group's changes a gold count chip, its problems an `--err` chip |
| Fields | the kit's fields, filled, 48 px, round, in a grid with a line between fields; the label in condensed caps, where it shows in ink 3; the count under the field (gold when near the limit), the variables as tags, an error with its dot, a word that changes the site at once a gold note with its rule; selects in `lk-select`; switches the kit's |
| Rich text | the marks (Bold, Gold highlight, Link) as a glass segmented toolbar; "As it will look" in a well; the link picker the kit's sheet, inline under the toolbar, its glass frame round an opaque body, with "Add the link" as Ink 40 |
| Pickers | the share picture and a photo: media cards in a grid, the chosen one ringed in coral 3 px with a coral tick in a circle; "None" a well; Upload a new one Clear 32 |
| Lists | each item a row on `--surface-2` with a chevron that turns; Up and Down Clear 32, Remove a cut; Add Clear |
| Arrange | each section a panel row (on: a tide ring; hidden: the surface with a line ring), Show and Layout as filled selects, Move up, Move down, Edit, Duplicate as Clear 32, Delete and Its words as cuts; "Add a section here" a dashed row; a delete that takes links asks in a gold panel, Keep it first; the library picker the kit's sheet with each type a raised card, its drawing in a well |
| The banner | its colour as three raised radio cards (Gold, Coral, Night), each drawing its tone, the chosen one ringed in tide; its status line a chip: showing in `--ok`, waiting in gold, off or ended quiet; the days as fields with No day Clear 32 |
| Look | the four sets (Dusk, Graphite, Sunrise, High contrast) as raised radio cards with their five swatches in a well, the chosen one ringed in tide, the published one with the glass word "Live"; the three switches the kit's |
| Forms | each question a row with its kind and rules in ink 3; the privacy line a panel with its lock; the waiver's note a gold panel; the question picker the kit's sheet of raised cards |
| Sharing and search | the share picture's picker; the search result as it may look and the shared card as it may look, each in a panel |
| Photos and video | the four places (the home strip, the reel, the drone, the gallery) as media cards with Change Clear 32; "Photos change the site as soon as you place them" a panel with its sign |
| Find any text | the count, then each match a row with a chevron, its label in bold and where it is in ink 3 |
| The sheets | the kit's sheet: its title on the glass chrome, the rest on an opaque body that scrolls; from the bottom on a phone, a centred dialog from 700 px, over the set's well at 80% (whole without glass); the actions at the end, Cancel first (Clear 40), the action last: Publish now the Sun, Discard the draft, Restore and Save as a new draft Ink |
| Before you publish | each kind a heading with its chip and count (Needs your tick in the Sun's tone, Check in gold, Good to know quiet); each item a panel, a tick's with a coral rule and a check's with a gold one; Fix it a small cut; a tick's box the kit's checkbox; "All clear" an ok chip; What goes live in wells |
| The conflict | "Someone else saved the draft": who and when, your changes that are not saved in a well, Load theirs and Keep mine as Ink 40 (Keep mine asks for a second tap) |
| History | each version a panel row: Live a tide chip, Draft a gold chip, Earlier an outline tag; the chosen one ringed in tide; its actions Clear 32 |
| The help | a raised panel over the preview on a computer, a sheet over the screen on a phone; its top glass and sticky with Back to editing; topics as rows with chevrons, the steps numbered |
| Someone else | step 16's line as a panel with a tide rule and its sign, Close Clear 32 |
| The toast | the kit's toast with its sign (a tick, or Undo's arrow), above the bar; 4 seconds, 9 with Undo |
| Loading | the outline's and the fields' places as quiet wells until the words come |

With Motion off or reduced motion nothing rises, slides or fades; without backdrop-filter, or with reduced transparency,
the glass is `--glass-solid`; High contrast has no pattern and no blur. At most three glass layers over one another:
the bars (the bottom bar, and on a computer the portal's places), a sheet's chrome or the help's top, and the toast; a
glass control inside them (the bar's buttons, a sheet's Cancel,
the toast's Undo) has the tint and rim with no second blur. One Sun per view: Publish, or in the Publish sheet Publish
now (the bar's Publish is under the sheet's scrim).

## For the kit

What step 35 built in its own block because the kit has no such component, for step 36 (or a later kit change) to take
in:

- **A gold status chip and a tide one** (steps 33 and 34 listed the gold): `ed-st-gold` and `ed-st-tide` set `--tone`.
  The save state and the banner's state use them, and the checklist's Check.
  **In the kit from step 44** (`docs/look.md`, "Status chips").
- **A status chip that wraps**: "Not saved: 2 things need fixing first" is longer than a chip's one line on a phone;
  `.ed-state` lets it wrap at its height.
  **In the kit from step 44** (`docs/look.md`, "Status chips").
- **A count that is a button**: the changes count opens the changes list; a gold count chip with changes, an outline
  tag at none.
  **Step 44**: `lk-count` on a button, with the editor's own 44 px to the touch.
- **A floating action bar**: the kit has the tab bar; the editor's bar is glass with the state, the count and six
  buttons, two rows on a phone, a centred pill from 700 px.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **Radio cards**: the banner's tones and Look's sets, raised cards ringed in tide when chosen
  (`lk-raised:has(:checked)`, as steps 30 and 32 listed).
  **In the kit from step 44** (`docs/look.md`, "Choices").
- **A media card that is picked**: the coral ring and the tick in a circle.
  **In the kit from step 44** (`docs/look.md`, "Choices").
- **A dashed "add here" row**: Arrange's "Add a section here".
  **In the kit from step 44** (`docs/look.md`, "The small ones").
- **A note with its sign**: a panel with an icon at its start (Photos and video's note, Arrange on a phone, the forms'
  privacy line).
  **In the kit from step 44** (`docs/look.md`, "Dates, counts, steps and notes").
- **A panel with a rule at its start**: Someone else (tide), a checklist item (coral, gold), the outline's current row
  (coral).
  **In the kit from step 44** (`docs/look.md`, "Dates, counts, steps and notes").
- **An inline sheet**: the link picker, the kit's sheet without the scrim, under its toolbar.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **A menu above its button**: More, a raised list of actions over the bar.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **A sticky glass header inside a panel**: the help's top.
  **Step 44**: the help's head is opaque from this step (section 3): no glass header is left inside a panel.
- **The kit's field inside `.fld`**: ui.css's shared `.fld input`, `.fld select` (32's shared block) square off
  `lk-field`; the editor block sets them back for Editor Mode's fields, as `ui.css` does for the dialogs. The kit
  should win over `.fld` by itself.
  **In the kit from step 44** (`docs/look.md`, "Search").
- **A search field with its icon** (steps 29, 30 and 32 listed it): Find any text.
  **In the kit from step 44** (`docs/look.md`, "Search").

## Left out

- **An Editor Mode screen from the mockup**: `mockup-portal.html` draws none, so Editor Mode follows the prompt's outfit
  in the kit's components and `mockup-system.html`'s fields, chips, tabs, bars and toast.
- **Saving while offline** (D0871): a save that fails says "Not saved: The portal cannot be reached. Check your
  connection." in the state chip and the changes stay on the page until a save goes through; nothing is queued in the
  browser. The door screen's queue (step 33) is for check-ins, which must not be lost; a draft is saved again by the
  next change, Save or leaving.
- **Per-field sync glyphs** (D0872 in part): one state for the whole draft, in both bars, and each group's changes and
  problems in the outline.

## Done differently

- **The banner's colour is radio cards** (it was a select, "Its colour"): each card draws its tone. The radios keep the
  names (Gold, Coral, Night) in a radio group named "Its colour"; `portal-layout.spec.js` checks the radio.
- **Look's published set says "Live"** (it said "Now on the site", a portal word, not the site's): a radio's name is
  now "Dusk Live". `portal-look.spec.js` and `views.js` find it so, and [../../themes.md](../../themes.md) says it.
- **The save state is in both bars**: the top bar's chip is a copy for the eye (`aria-hidden`), so screen readers hear
  one status, the bottom bar's, as before.
- **"← Portal" is in the top bar** (it was a link above it) as a Clear glass button; it is still a link to `#today`,
  shown under 1000 px.
- **Undo and Redo show icons below 1024 px**, their words visually hidden, so the phone's bar fits; their names and
  shortcuts are as before.
- **Delete's question in Arrange has Keep it first** (it had Delete first), as every sheet has Cancel first.
- **The conflict sheet has no Cancel**: its two answers are the choice (Load theirs, Keep mine), as before; both are
  Ink, and Keep mine asks for a second tap.
- **The link picker stays inline** under the toolbar rather than rising over the screen, so the words being linked stay
  in view; it is the kit's sheet without the scrim.
- **The checklist's kinds keep their names** ("Needs your tick (1)", "Check (1)", "Good to know (3)"), now drawn as a
  chip and a count chip.
- **The sheets' actions are at the end of the body**, not pinned, so a long checklist scrolls with them under it.

## Speed

Editor Mode's first open and a save's round trip, on the local stack on December 21, 2026: `main` at `c3480b9`
(before) served from a worktree on its own port and this step (after), measured in turns against the same database, in
Chromium with no slowdown, as an iPhone 13 and as a computer at 1440 px. First open is from `#editor/section-hero` asked
for on Today (Editor Mode's files not yet loaded, as on a first visit) until the outline, the group's fields and the
bar's state are drawn and two frames have passed. A save is from Save pressed with one word changed until the bar says
"Saved" and two frames have passed; the first save makes the draft, the second is the usual case. Four rounds of five
runs each, the median of the rounds' medians; then, for the phone's first open, a second run of six rounds of seven.

| Measure | Before | After |
|---|---|---|
| First open, iPhone 13 (4 rounds of 5) | 88.9 ms | 103.6 ms |
| First open, iPhone 13 (6 rounds of 7, open only) | 95.9 ms | 96.1 ms |
| First open, 1440 | 111.9 ms | 111.3 ms |
| A save, iPhone 13 | 80.4 ms | 85.9 ms |
| A save, 1440 | 1,583 ms | 1,635 ms |
| The first save (makes the draft), iPhone 13 | 228 ms | 176 ms |
| The first save, 1440 | 1,611 ms | 1,610 ms |

Within 10%: a save is 6.8% slower on a phone (5 ms) and 3.3% on a computer; the computer's first open is the same.
The phone's first open came out 16% slower in the first run (89 → 104 ms) and 0.2% in the second, longer one (95.9 →
96.1 ms), so the first run's difference was the machine: between rounds of the same code it moved by 10 ms. To be sure
it was not the step, the phone's first open was also taken with the glass's blur turned off (95.2 ms against 96.3) and
at a pixel ratio of 1 (97.3 ms): neither moved it. What the step adds is 10 KB of `editor.css` (25 → 35 KB, 5.7 → 8.2
KB gzipped) and about 9 KB of the editor's scripts (2.5 KB gzipped), loaded once with Editor Mode as before, and 11 more
elements on the first screen (1,044 → 1,055: the icons and the top bar's chip). The first save is two kinds of run,
about 90 ms or about 230 ms, on both sides; its medians follow how many of each a round had. A save at 1440 takes 1.6
seconds before and after: the preview's page, drawn in the frame on the same headless main thread, holds the answer's
drawing back (it is 80 to 90 ms on a phone, with no frame on screen); nothing in it is the step's. Nothing is fetched
that was not before.

## The rows

19 applied, 8 in part, 11 kept as they were, 16 not applied, 1 another step's.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D0012 | Glassmorphism | drawn | Applied | Glass on controls only: the bottom bar, "← Portal", the width tabs, the marks' toolbar, the sheets' chrome, the help's top, Clear buttons, the "Live" word and the toast. The panes, fields, panels, wells and the preview's frame stay opaque. |
| 2 | D1781 | Backdrop-filter cost control |  | Applied | At most three glass layers on screen (the bar, a sheet's chrome or the help's top, the toast); a glass control inside glass has no second blur. |
| 3 | D0194 | Translucency tier system |  | Kept | Kept: the kit's steps (`--glass`, `--glass-solid`, the scrim from the set's well) are the only translucencies; nothing new. |
| 4 | D4674 | Ground-keyed overlay scrim |  | Applied | The sheets and the library and question pickers sit over the set's well at 80%, whole when there is no glass (High contrast, reduced transparency). |
| 5 | D0655 | Critically damped spring |  | Applied | Sheets rise and dialogs arrive with the kit's keyframes on `--spring`; a list item's chevron turns and a row's tint changes on `--spring` and `--spring-fx`; no new curve. |
| 6 | D0677 | Interruptible springs |  | Kept | Kept: CSS transitions retarget from where they are; nothing new. |
| 7 | D0654 | Spring physics model |  | Kept | Kept: the kit's two springs are the model. |
| 8 | D0871 | Offline action queue | drawn | Step 33 | The door screen's queue (step 33). Editor Mode's saves are not queued: a failed save says so in the state chip and the changes stay until a save goes through (Left out). |
| 10 | D0872 | Sync status glyphs | drawn | Applied in part | The save state as a chip with its tone and dot in both bars (no changes, saving, saved, not saved yet, not saved); each group's changes and problems as chips in the outline; no glyph per field. |
| 11 | D0873 | Conflict resolution dialog |  | Applied | "Someone else saved the draft" says who and when, lists your unsaved changes in a well, and offers Load theirs or Keep mine. |
| 12 | D1670 | Offline write queue |  | Not applied | Not applied: saves go to the server or say they did not (row 8). |
| 13 | D2850 | Sync engine conflict surfacing |  | Applied | Nothing is merged silently: someone else's save is told in the line under the title (a panel with a tide rule), and the conflict sheet asks. |
| 14 | D0870 | Offline detection badge | drawn | Applied in part | A save that cannot reach the portal leaves "Not saved: The portal cannot be reached…" in the state chip, in `--err`, in both bars until the next save; there is no badge for the connection itself. |
| 16 | D1577 | Keyboard shortcut system |  | Kept | Kept: Ctrl or ⌘ with Z, Shift Z or Y, and S, named on Undo and Redo (`aria-keyshortcuts`); no remapping or cheat sheet. |
| 19 | D1700 | Sync status iconography |  | Applied in part | As row 10. |
| 20 | D0249 | Keyboard shortcut layer |  | Kept | Kept: as row 16; the help says how to undo. |
| 21 | D0883 | Consequence-explicit dialogs |  | Applied | Discard says "These changes will be lost" with the changes listed and which version the site keeps; Restore says the draft is discarded; Publish lists what goes live. |
| 22 | D2143 | Two-key destructive confirm |  | Applied in part | Discard, Restore over a draft and Keep mine take a second tap ("Tap again to discard"), not a modifier key. |
| 23 | D2290 | Shortcut conflict detection |  | Kept | Kept: the shortcuts are the usual undo, redo and save, taken only in Editor Mode and not inside a sheet or Find; none is custom. |
| 26 | D4517 | Platform-aware shortcut chip |  | Not applied | Not applied: no key chips are drawn; the names carry the shortcuts for assistive tech. |
| 27 | D3783 | Action sheet |  | Applied | More is a list of actions above the bar, Discard a cut; on a phone every sheet rises from the bottom. |
| 32 | D3682 | Visual-viewport keyboard reflow |  | Not applied | Not applied: a sheet's body scrolls and its height is 92% of the dynamic viewport; nothing listens to the visual viewport. |
| 33 | D2427 | Bulkhead failure isolation |  | Kept | Kept: a preview that does not load, a failed link check or a failed save says so in its place; the rest of Editor Mode works. |
| 34 | D3676 | The iOS sheet curve |  | Not applied | Not applied: sheets rise on `--spring`, the kit's curve. |
| 37 | D3837 | Platform control-size table |  | Applied | Every target is 44 px or more: Clear 32 and the 32 px tabs with the kit's 44 px hit area, the bar's buttons 40 with theirs, the outline's rows 44, the count chip with a 44 px hit area. |
| 41 | D1675 | Undo/redo history stack |  | Applied | Undo and Redo for the visit, in the bar with their icons, and with the keys; a removal or a delete says Undo in the toast. |
| 42 | D1682 | Conflict UI surfacing |  | Applied | As row 11. |
| 44 | D3685 | The four-second toast | drawn | Applied | The kit's toast with its sign, 4 seconds (9 with Undo), centred above the bar rather than at the bottom right. |
| 45 | D3686 | Toast focus hotkey |  | Not applied | Not applied: the toast is a polite live region, read as it shows; Undo is also Ctrl or ⌘ Z. |
| 46 | D4641 | Self-scoring reference checklist |  | Applied in part | Before you publish counts each kind in a chip, and a tick's box turns Publish now on; there is no score or Reset. |
| 47 | D0882 | Type-to-confirm destruction |  | Not applied | Not applied: Discard takes a second tap, and every published version can be restored from History. |
| 50 | D0380 | Modal dialog |  | Applied | The sheets are modal: focus moves in, stays in, Escape closes, and focus goes back to the button that opened them. |
| 51 | D0615 | Copy-confirm morph |  | Applied in part | Copy a preview link says "Copied." under the link; the button is not swapped for a tick. |
| 54 | D4011 | Four-authority target table |  | Applied | As row 37. |
| 60 | D0268 | Hold-to-confirm |  | Not applied | Not applied: a second tap, as row 22. |
| 61 | D0587 | Global shortcut system |  | Kept | Kept: as row 16; no single-key verbs. |
| 62 | D1664 | CRDT conflict resolution |  | Not applied | Not applied: one draft; a conflict is chosen, not merged. |
| 63 | D0381 | Native dialog element |  | Applied in part | The library and question pickers are `<dialog>` with `showModal`; the other sheets are `role="dialog"` with `aria-modal`, focus kept in by the editor, as before. |
| 64 | D5852 | Template-drifting sheet census |  | Not applied | Not applied: about stylesheets on other sites, not a sheet on screen. |
| 65 | D6011 | Animation-Delay Cue Sheet Reveal |  | Not applied | Not applied: a staged reveal by delays; nothing in Editor Mode is staged. |
| 66 | D0215 | Collapsible sidebar |  | Not applied | Not applied: the outline is a pane from 1024 px and the first screen on a phone; it does not fold to icons. |
| 67 | D3705 | Never-animate keyboard actions |  | Applied | Undo, redo and save from the keys change the fields at once; moving through the outline shows focus at once. |
| 68 | D5543 | Per-template inline sheet signature |  | Not applied | Not applied: about another site's stylesheets. |
| 69 | D4857 | Heaviest sheet in the estate |  | Not applied | Not applied: about another site's stylesheets; `editor.css` loads only with Editor Mode (step 17). |
| 75 | D0599 | Gesture-conflict resolution |  | Kept | Kept: a list item is dragged only by its grip on a fine pointer; on touch nothing drags, so scrolling stays scrolling. |
| 76 | D2435 | BroadcastChannel tab sync |  | Kept | Kept: another tab's or person's save is found by `GET site/state` when the tab is shown and every so often (step 16), not a channel. |
| 85 | D5723 | Floating project table of contents |  | Not applied | Not applied: the outline is a sticky pane at the left, not a corner list. |
| 87 | D5931 | Museum-platform token sheet |  | Not applied | Not applied: about another site's tokens. |
| 88 | D1600 | Gesture conflict resolution |  | Kept | Kept: as row 75. |
| 92 | D4676 | Nested-dialog pow scaling |  | Not applied | Not applied: no sheet opens over another (the link picker is inline). |
| 94 | D2129 | Anchored action menu |  | Applied in part | More's menu sits above its button in the bar; it does not flip, since the bar is always at the bottom. |
| 95 | D3791 | Interruption page |  | Applied | Publish stops at "Before you publish" with what to tick and check, and Publish now waits for the ticks. |
| 96 | D2269 | Hover-only content audit |  | Applied | Nothing is behind hover: a row's tint only echoes its link; counts, chips and every action are always shown. |
| 97 | D2278 | Keyboard drag-and-drop parity |  | Applied | Lists, questions and Arrange move with Up and Down (Move up, Move down) buttons; dragging is only an extra on a computer. |
| 98 | D2342 | Vestibular trigger audit |  | Applied | No parallax, spin or zoom; sheets rise and the toast arrives, and with reduced motion or Motion off nothing moves. |
