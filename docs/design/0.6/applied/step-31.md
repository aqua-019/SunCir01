# Step 31: what was applied

Every window (sign-up, the waitlist, the photo question, Message the team, privacy, the design notes, the viewer, and
the forms' questions in them), the toasts, the gallery, the pay page and the two preview pages in the 0.6 look. Each
part changed only inside its own blocks ([../../look.md](../../look.md), "Parts and their owners"): the windows,
signup, toasts, viewer, claim, notes, preview and questions blocks of `public/ui.css`, the gallery's and the pay page's
own files, and step 31's block of `e2e/support/views.js`. The kit (`look.css`, `look.js`) did not change. What a
visitor sees: [../../site.md](../../site.md), "Step 31: the windows and the other pages in the 0.6 look".

## The numbers

The windows take the form, dialog, field, stepper, toast and lightbox rows of every section (ledger.md, "How a step
uses it"), and step 31 adds the gallery's and the payment's: 108 rows in seven sections, 4 of them drawn. Every drawn
row is applied, in full or in part. Rows also in step 29's or 30's sections were recorded there for those sections;
here they are recorded for the windows.

| Section | Rows | Drawn | Applied | In part | Kept as they were | Not applied |
|---|---|---|---|---|---|---|
| Records to beat and photo strip | 2 | 0 | 1 | 0 | 1 | 0 |
| Pick your lane | 35 | 0 | 2 | 1 | 2 | 30 |
| Events, schedule and sign-up | 9 | 0 | 0 | 0 | 0 | 9 |
| Book the Circuit | 38 | 2 | 2 | 4 | 8 | 24 |
| Crew sheet (volunteers) | 4 | 1 | 0 | 1 | 0 | 3 |
| FAQ | 5 | 0 | 0 | 0 | 0 | 5 |
| Layer 2 team portal | 15 | 1 | 2 | 0 | 2 | 11 |
| **All seven** | 108 | 4 | 7 | 6 | 13 | 82 |

"Kept" is a row the windows already did before step 31 and still do (the native dialog with Escape, labels above their
fields, a division's own questions); "in part" says in its line what was left. Every row's line is in the tables at the
end.

## The sheet and the scrim in each set

| Set | The scrim | The window's glass (header and footer) | The body |
|---|---|---|---|
| Dusk | its well, #0A0E19, at 80%: a dark veil | `--glass` with the large blur and the rim | `--surface-2`, raised |
| Graphite | its well, #0B0B0B, at 80% | Graphite's warm grey glass | `--surface-2`, raised |
| Sunrise | its well, #E8DED0, at 80%: a light veil, the page faint behind it | the light glass, a white rim | `--surface-2`, raised |
| High contrast | its well, black, whole (`--glass-fx` is 0) | solid #111, no blur, no shine | `--surface-2`, raised, in High contrast's own depth |

On a computer (over 640 px) a window is 600 px wide (560 for the small ones: the waitlist, the photo question, Message
the team), centred, with the kit's alert radius. On a phone it is a sheet the full height of the screen less 8 px and
the safe area at the top, square at the foot and rounded at the top, rising from the bottom with `--spring`; with
Motion off or reduced motion it is simply there. The viewer is the one exception: dark in every set (black at 92%,
as the prompt says, the only literal colour in step 31), full screen, fading in.

## For the kit

What step 31 built in its own blocks because the kit has no such component, for step 36 (or a later kit change) to
take in:

- **The window**: `dialog.sc-dlg`, a glass header and footer round an opaque raised body, the dialog on a computer and
  the full-height sheet on a phone, and the scrim keyed to the set's well (`color-mix` with `--glass-fx`, so High
  contrast is opaque). Steps 32 to 35's portal dialogs want the same; a kit class (`lk-window`?) would carry it.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **An error under its field** (step 30 asked for it too): the message in `--err` with the alert icon, placed under
  its field, fieldset or tick, the field ringed in `--err` with `aria-invalid` and `aria-describedby` (`errAt` in
  `ui.js`). The kit has `lk-status lk-err` and no field error.
  **In the kit from step 44** (`docs/look.md`, "Errors").
- **The progress rail**: a numbered circle and a bar per step, done ticked, the current one in coral, the words beside
  the numbers only where there is room, and "Step n of 4" under it.
  **In the kit from step 44** (`docs/look.md`, "Podium, bars and the rail").
- **The toast's place**: `lk-toast` is the look; where it stands (bottom centre, one at a time, above the phone's dock
  and above a window's footer, inside an open window so the top layer does not hide it) is `.sc-toast`.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **Glass in glass**: `lk-icon`, `lk-clear`, `lk-seg`, `lk-caption` and `lk-toast` inside a window keep glass's tint,
  rim and highlight on `--glass-solid` with no blur of their own. Step 30's `lk-flat?` would cover it.
  **In the kit from step 44** (`docs/look.md`, "Glass in glass").
- **The status chip with a sign**: the pay page's chip, a round sign (✓, !, a clock, i) in the state's tone at 22%,
  with the state's title where it has one. `lk-status` has no place for a sign.
  **In the kit from step 44** (`docs/look.md`, "Status chips").
- **Segmented tabs that wrap**: a question with up to six choices is an `lk-seg` that wraps on a phone; as in step 30,
  it is not initialised by `SCLOOK.init` (its indicator slides on one row only) and shows the chosen one with
  `:has(>input:checked)`.
  **In the kit from step 44** (`docs/look.md`, "Segmented rows").
- **The scrolling well**: the waiver's well scrolls on its own (focusable, as a group named by its heading), with a
  height that fits a phone.
  **Step 44**: `lk-well` and one line, `overflow:auto` with its height: the waiver's own.
- **The dock as a page's header**: the gallery's header is the dock's shape with the logo and Home, sticky, for pages
  that have no nav of their own.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").

## Left out

- **"Required"**: there is no such word, so the questions mark the optional ones with "optional", as before.
- **One-word names for the pay page's states**: there are none in the document. A state's chip has its sign, and the
  title where the state has one ("You're paid."); the message says the rest.
- **The toast's action and queue** (D0386): the prompt asks for one toast at a time, and no toast has an action.
- **Swipe in the viewer**: it never had it; back, next and the arrow keys are kept, and nothing new was added to how
  it behaves.
- **A stepper for the waitlist's counts** (D0330): they stay selects from 0 to 8.

## Done differently

- **The gallery's header** is the dock's shape with the logo and Home in Clear glass, not the home page's header: its
  nav, Register and window buttons work only on the home page.
- **The viewer's arrow keys.** Each move draws the viewer anew, which took focus out of the window, so a second arrow
  key reached the page and did nothing. Focus now stays in the window (on the button pressed, or the title). That is
  the one change to how anything behaves, and the journey checks it.
- **The toast** stands at the bottom centre, as the prompt says, not at the bottom right (D3685's place); it keeps
  D3685's 4000 ms.
- **The preview pages are not in the colour sets.** "This preview has ended" is always Dusk (it has no site document
  to take a set from); the preview's bar shows over the version's own set. `preview-banner` and `preview-ended` are
  taken in Dusk only.
- **The photo question over sign-up** is the one place a window opens over another: it gets its own scrim over
  sign-up's, and sign-up beneath it is not scaled (D4676), so the screen keeps to three glass layers.
- **The board's claim line keeps its look.** Restyling it (its gaps and type) made the board a few pixels taller,
  which moved every section below it on the home page by a fraction of a pixel and changed about forty of steps 29
  and 30's screenshots. The line is the board's (step 29); only the claim's open form, with its fields and Send, is
  step 31's here.
- **Names the portal shares.** The portal loads `ui.css`, and its walk-up and waiver use `.pp`, `.waiver`, `.qn` and
  `.claim` too. Their rules from before step 31 stay as they were for the portal; the windows' new look for them is
  scoped to `dialog.sc-dlg` (and the questions also to Book and the crew), so no portal screenshot changed.
- **Where the old classes still are.** `.fld`, `.chk`, `.seg` and the others the shared rules style stay on the
  elements, with the kit's classes beside them, and the windows' block overrides them inside `dialog.sc-dlg`; the shared
  rules belong to no single step.
- **A window is steadied before its screenshot.** A window, its glass and its rounded corners are drawn over the page,
  and the screenshot hides parts of that page as it is taken (`still.css` and `on-its-own.css`: the water, the header,
  the tide pattern). The window came out one of two ways, a few levels apart at its rounded edges (corners, fields, the
  buttons' shadows), as the window had been drawn again over the page as hidden or not: `forms-signup-step-1` at 390
  failed on CI, and at 1440 about five times in ten here. Step 31's block in `e2e/support/views.js` now hides the same
  parts first (for the screenshots only, not for axe), waits for the window's own animations to end and two frames, so
  the screenshot changes nothing. Every window view then came out the same way four times in four. Four baselines were
  taken in the other state and are remade (`high-contrast-forms-signup-step-2` at 390 and 1440,
  `high-contrast-signup-step-1` at 390, `viewer` at 1440). The window's opening spring no longer holds its last frame
  once it ends (`animation-fill-mode` `backwards`, not `both`), which looks the same.

## Speed

`npm run perf` against the local stack (`npm run dev:local`), as an iPhone 13, three runs each (medians), before
(`main` at e9a9a18) and after. "Slow" is 4× CPU and 150 ms added latency.

| Page | Before: slow FCP / LCP | After: slow FCP / LCP | Before: requests, bytes | After: requests, bytes |
|---|---|---|---|---|
| /gallery | 460 / 1168 ms | 444 / 1128 ms | 30, 958 KB | 31, 999 KB |
| /pay#token | 436 / 800 ms | 440 / 804 ms | 19, 306 KB | 20, 343 KB |

| Tap (slow) | Before | After |
|---|---|---|
| Register to sign-up's step 1 painted | 191 ms | 203 ms (199 in a second run of five) |
| First tap on Register while the page loads (tap to shown) | 62 ms | 66 ms |
| A photo to the viewer painted | 140 ms | 227 ms (183 in a second run of five) |

The times are within 10%, but for the photo tap. That tap moves by tens of milliseconds between runs, because the
particle water is drawn in software in a headless browser. Measured as a pair, the same harness with `main`'s `ui.css`
and `ui.js` and then with step 31's, seven runs each, gives 284 ms against 287 ms (median), so the viewer is not
slower. The bytes grow on the pay page by 12%: `ui.css` is 13 KB larger (the windows' blocks), and the kit's fields and
buttons use Barlow 500 and Barlow Condensed 600 or 700, one more existing font file (22 KB) on each page; no new font.

## The rows

### Records to beat and photo strip

1 applied, 1 kept as they were.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 27 | D2225 | Lazy gallery hydration |  | Kept | Kept: the gallery draws its cards from /api/media after the page loads, and the viewer is made only when a photo is opened. |
| 60 | D0416 | Lightbox viewer |  | Applied | The viewer: dark at 92% black in every set, the count and caption in a glass pill, Close, back and next as 48 px glass circles; the arrow keys and Escape work, and now keep working after the first press. |

### Pick your lane

2 applied, 1 in part, 2 kept as they were, 30 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 11 | D3829 | Material shape scale with increased steps |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 15 | D4434 | Shape-library stepped spinner |  | Not applied | Not applied: a button at work is disabled and marked busy (the pay page's says so in words: Going to PayPal…); nothing spins. |
| 17 | D4527 | Numbered step rail with edge bar |  | Applied | Sign-up's progress row: a numbered circle and a bar for each of the four steps, the steps done ticked and the current one in coral. |
| 26 | D0246 | Stepper / wizard rail |  | Applied | The same row heads every step, with "Step n of 4" under it as words, so the place in the steps is never only a picture. |
| 27 | D5720 | Custom-property column stepper |  | Not applied | Not applied: a counter for a layout's columns; no window needs one. |
| 28 | D3065 | Bounded zoom stepper |  | Not applied | Not applied: the viewer shows each photo whole, fitted to the screen; there is no zoom to step. |
| 30 | D6198 | Five-percent-step ratio observer |  | Not applied | Not applied: a scroll or hover effect on a page; a window has one motion, the rise (or fade) it opens with. |
| 40 | D6122 | Hover strobe through stepped visibility |  | Not applied | Not applied: a scroll or hover effect on a page; a window has one motion, the rise (or fade) it opens with. |
| 42 | D5908 | Character-count stepped wipe |  | Not applied | Not applied: a scroll or hover effect on a page; a window has one motion, the rise (or fade) it opens with. |
| 43 | D0086 | Scrollytelling stage + steps |  | Not applied | Not applied: a scroll or hover effect on a page; a window has one motion, the rise (or fade) it opens with. |
| 48 | D6064 | Scrolling-Gradient Selected Border |  | Not applied | Not applied: a chosen segment is the kit's ink fill; nothing moves around its border. |
| 50 | D5418 | Twelve-FPS Stepped Motion Doctrine |  | Not applied | Not applied: a timing scale; every motion in the windows is one of the two springs, and no other curve or duration is added. |
| 51 | D0319 | Multi-step wizard |  | Kept | Kept: sign-up is still four steps with Back and Continue; Change on the review goes back to its step in the same window. |
| 52 | D1023 | Lightness-stepped scale |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 53 | D3893 | Ten-step role scale |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 54 | D3898 | Twelve-step scale semantics |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 55 | D5373 | Five-Step Duration Token Ladder |  | Not applied | Not applied: a timing scale; every motion in the windows is one of the two springs, and no other curve or duration is added. |
| 74 | D4592 | Overshoot-penalised relaxation step |  | Not applied | Not applied: a timing scale; every motion in the windows is one of the two springs, and no other curve or duration is added. |
| 75 | D5216 | Brand-triad stepped loader |  | Not applied | Not applied: a button at work is disabled and marked busy (the pay page's says so in words: Going to PayPal…); nothing spins. |
| 80 | D5190 | Stepped column ladder thumbs |  | Not applied | Not applied: the gallery's cards are a plain grid, 2 across on a phone and 4 on a computer, as the prompt says. |
| 85 | D0748 | Multi-step wizard rail |  | In part | The rail shows each step's words beside its number on a computer; on a phone only the numbers, the step's words being its title. |
| 86 | D5458 | Nine-Step White Alpha Ladder |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 87 | D3863 | Sixteen-step brand and two-percent grey |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 88 | D4012 | Step-rounded fluid sizing |  | Not applied | Not applied: sizes are the kit's --fs-* tokens; the pass code and the gallery's title each fit their width with one clamp, not a stepped scale. |
| 89 | D6347 | Index-stepped case gallery with paused engine |  | Not applied | Not applied: the gallery is a grid; the viewer steps through its photos with back and next. |
| 90 | D4373 | Eight-spoke stepped spinner |  | Not applied | Not applied: a button at work is disabled and marked busy (the pay page's says so in words: Going to PayPal…); nothing spins. |
| 91 | D4554 | Line-height-stepped prompt carousel |  | Not applied | Not applied: a carousel; nothing in the windows turns by itself. |
| 92 | D5511 | One-tick steps(60) opening-hours clock |  | Not applied | Not applied: there is no clock in a window. |
| 93 | D0463 | Scrollytelling step-driver |  | Not applied | Not applied: a scroll or hover effect on a page; a window has one motion, the rise (or fade) it opens with. |
| 95 | D3001 | Single 17-step neutral spine |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 96 | D3042 | Five-step radius scale plus max |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 97 | D3161 | Alpha-step primary ramp |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 98 | D3201 | Fourteen-step hue ramps with alpha twins |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 99 | D3319 | Five-step compound elevation ramp |  | Kept | Kept: the kit's three depths are the ramp; a window is raised, its body opaque and raised, a well inset, and nothing adds a depth. |
| 100 | D3823 | Sixteen-step Material duration ladder |  | Not applied | Not applied: a timing scale; every motion in the windows is one of the two springs, and no other curve or duration is added. |

### Events, schedule and sign-up

9 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 10 | D0330 | Stepper input |  | Not applied | Not applied: the waitlist's counts stay selects from 0 to 8, as before; a plus and minus control would change how they behave. |
| 64 | D4945 | Research article conversion form |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |
| 68 | D0306 | Auto-formatting entry |  | Not applied | Not applied: no window takes a card or account number; PayPal takes the payment on its own page. |
| 69 | D3745 | Fill-in-the-blanks sentence form |  | Not applied | Not applied: every label stays above its field (D0301), the same in every window. |
| 78 | D5897 | Max-Height Keyframe Disclosure With Payment Variant |  | Not applied | Not applied: paying is the pay page's one raised card, not a section that opens under a button. |
| 81 | D0342 | Optimistic form commit |  | Not applied | Not applied: a sign-up holds a place, so the done screen shows only once the server has answered; Register is busy meanwhile. |
| 82 | D2157 | ElementInternals form controls |  | Not applied | Not applied: the windows use the browser's own inputs, selects and checkboxes, in the kit's classes. |
| 84 | D2170 | Server Action form binding |  | Not applied | Not applied: there is no framework; the windows send through window.SCAPI. |
| 85 | D2171 | No-JS progressive form |  | Not applied | Not applied: the windows are drawn by script, as before; the gallery and the pay page say so in their noscript lines, now in a panel and a well. |

### Book the Circuit

2 applied, 4 in part, 8 kept as they were, 24 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 3 | D3746 | Forgiving-format input |  | Kept | Kept: a phone number is taken as typed, and an email address with spaces round it is trimmed, as before. |
| 7 | D0628 | Field validation glyphs |  | In part | An error shows under its field with the alert icon when Continue (or Send) is pressed; nothing is checked keystroke by keystroke. |
| 9 | D3747 | Expandable input on focus |  | Not applied | Not applied: a field keeps its size when it takes focus; the focus ring is the one change, as everywhere in the kit. |
| 11 | D2167 | Anchored validation bubble |  | In part | The error is tied to its field (aria-describedby, aria-invalid) and sits under it in the flow, not in a floating bubble, so it never covers the next field. |
| 13 | D0326 | Multi-select chip field | drawn | In part | A question with many answers is the kit's check chips, ticked in place; they are not tokens inside one input. Book's extras are step 30's. |
| 14 | D3909 | Slope-intersection clamp formula |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 18 | D2160 | inputmode and enterkeyhint |  | Kept | Kept: email fields are type email, phone fields type tel, number questions numeric, so a phone shows the right keyboard. |
| 19 | D3778 | Star rating input |  | Not applied | Not applied: no question asks for a rating. |
| 21 | D0305 | Input masking |  | Not applied | Not applied: phone numbers are free text, so nothing is masked. |
| 22 | D0347 | Grouped fieldsets | drawn | Applied | Each person in sign-up is a panel of their own; a question with choices is a fieldset with its legend; the waiver's well and its ticks stand together. |
| 23 | D2156 | Constraint Validation messages |  | Not applied | Not applied: the forms are novalidate and say what is missing in the site document's own words, under the field. |
| 24 | D2169 | Schema-driven validation |  | Kept | Kept: the rules the browser and the server share are written once in public/shared/ (step 19). |
| 29 | D4609 | Note-tinted selection formula |  | Not applied | Not applied: every chosen segment is the same ink; no colour per answer. |
| 30 | D6565 | Label-To-Field Coupling Ratio |  | Applied | A label sits 6 px above its field and the next field starts 18 px below, so each label reads with its own field. |
| 31 | D0311 | Field-level help affordance |  | Kept | Kept: a question's hint is under its label, now in ink 3; "optional" stands beside the label of each optional question. |
| 32 | D0327 | Tag creation input |  | Not applied | Not applied: no field takes free tags. |
| 36 | D4591 | Closed-form ecosystem equilibrium |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |
| 38 | D0350 | Conversational form filling |  | Not applied | Not applied: sign-up keeps its four steps of fields; a chat would be slower to check and change. |
| 48 | D0337 | Voice dictation input |  | Not applied | Not applied: a phone's own keyboard offers dictation; the windows add no microphone. |
| 51 | D5424 | Year-Select Wayback Proxy Form |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |
| 52 | D0309 | Success/error field icons |  | In part | A field with an error has an --err ring and the message its alert icon; nothing marks a field as right. |
| 53 | D0321 | Conditional branching fields |  | Kept | Kept: a division's own questions appear when that division is chosen (step 15), kept when it changes back. |
| 60 | D5279 | Viewport-token grid formula |  | Not applied | Not applied: a scale of colours or sizes; the windows use the kit's tokens, which are binding (tokens.md), and add none. |
| 63 | D3075 | Long-form article shell |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |
| 65 | D3761 | Promo code field |  | Not applied | Not applied: there are no promo codes. |
| 67 | D0304 | Hint-only placeholders |  | Kept | Kept: every field has its label; no placeholder stands in for one. |
| 71 | D5998 | Ant-Mound Link Field |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |
| 73 | D0934 | Smart compose fields |  | Not applied | Not applied: the windows fill nothing in for a visitor beyond what the browser's autofill offers. |
| 74 | D3062 | Focus blur depth-of-field |  | Not applied | Not applied: the scrim dims the page in the set's own colour and does not blur it (glass is for controls). |
| 75 | D4383 | In-field labelled select |  | Not applied | Not applied: every label stays above its field (D0301), the same in every window. |
| 76 | D4867 | Cross-stack in-field select |  | Not applied | Not applied: every label stays above its field (D0301), the same in every window. |
| 77 | D0301 | Top-aligned labels |  | Kept | Kept: every label above its field, in the kit's label type, as the mockup's Fields show. |
| 79 | D2166 | has()-driven conditional fields |  | Not applied | Not applied: a division's questions are drawn by script when it changes, as since step 15. |
| 84 | D3099 | Split-form legend |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |
| 86 | D4628 | Viewport-count locale formatting |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |
| 91 | D0598 | inputmode keyboards |  | Kept | Kept: the same types and inputmode as D2160. |
| 92 | D1226 | field-sizing: content |  | Not applied | Not applied: a message box keeps its rows and scrolls; field-sizing is not in every browser the site supports. |
| 93 | D1300 | field-sizing: content |  | Not applied | Not applied: as D1226. |

### Crew sheet (volunteers)

1 in part, 3 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 3 | D0386 | Toast / snackbar | drawn | In part | One toast at the bottom centre, in glass with its icon (✓, ! or i), replaced by the next; no action button and no queue, as the prompt asks. |
| 14 | D2303 | Popover-based toast stack |  | Not applied | Not applied: one toast at a time; while a window is open it goes into the window, which is already in the top layer. |
| 73 | D3687 | Promise-morph toasts |  | Not applied | Not applied: the button at work is busy until the answer comes; the toast only says how it ended. |
| 84 | D3684 | Stacked-toast economy |  | Not applied | Not applied: one toast at a time, as the prompt asks; there is never a stack. |

### FAQ

5 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 19 | D0349 | One-question-per-screen |  | Not applied | Not applied: sign-up keeps its four steps, each with the fields that belong together. |
| 48 | D0066 | Dashboard grid |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |
| 62 | D1977 | Inline AI actions |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |
| 79 | D2310 | Background-operation feedback |  | Not applied | Not applied: nothing a window starts goes on after it closes. |
| 85 | D4906 | Microsite modern-CSS template |  | Not applied | Not applied: a pattern for another kind of site; nothing in the windows, the gallery or the pay page calls for it. |

### Layer 2 team portal

2 applied, 2 kept as they were, 11 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 4 | D4674 | Ground-keyed overlay scrim |  | Applied | The scrim is the set's own well colour at 80% (whole in High contrast): a dark veil in Dusk and Graphite, a light one in Sunrise. |
| 21 | D0883 | Consequence-explicit dialogs |  | Not applied | Not applied: no public window removes anything; the portal's dialogs are steps 32 to 35's. |
| 27 | D3783 | Action sheet |  | Not applied | Not applied: no public window is a list of actions; on a phone each window is a full-height sheet of its own form. |
| 34 | D3676 | The iOS sheet curve |  | Not applied | Not applied: the sheet rises with --spring, the kit's own curve; no other curve is added. |
| 44 | D3685 | The four-second toast | drawn | Applied | A toast shows for 4000 ms, at the bottom centre rather than the right, above the dock on a phone and above a window's footer. |
| 45 | D3686 | Toast focus hotkey |  | Not applied | Not applied: the toast is a polite live region, read out as it shows; no key is added. |
| 50 | D0380 | Modal dialog |  | Kept | Kept: every window is modal: centred on a computer (560 to 640 px), a full-height sheet on a phone. |
| 63 | D0381 | Native dialog element |  | Kept | Kept: every window is a dialog opened with showModal; Escape closes it and focus goes back to its button (the new journeys check each). |
| 64 | D5852 | Template-drifting sheet census |  | Not applied | Not applied: about a site's stylesheets ("sheet" in another sense), not a window. |
| 65 | D6011 | Animation-Delay Cue Sheet Reveal |  | Not applied | Not applied: about a site's stylesheets ("sheet" in another sense), not a window. |
| 68 | D5543 | Per-template inline sheet signature |  | Not applied | Not applied: about a site's stylesheets ("sheet" in another sense), not a window. |
| 69 | D4857 | Heaviest sheet in the estate |  | Not applied | Not applied: about a site's stylesheets ("sheet" in another sense), not a window. |
| 71 | D5604 | Section-rendered quick-add dialog |  | Not applied | Not applied: the windows are drawn by ui.js from the site document; nothing is fetched as markup. |
| 87 | D5931 | Museum-platform token sheet |  | Not applied | Not applied: about a site's stylesheets ("sheet" in another sense), not a window. |
| 92 | D4676 | Nested-dialog pow scaling |  | Not applied | Not applied: the one window opened over another (the photo question over sign-up) does not scale the one beneath; it keeps to three glass layers. |
