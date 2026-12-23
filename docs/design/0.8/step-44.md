# Step 44: one kit, one scale each, and the known faults

What the step decided and why. The kit's table, the scales and the allowed exceptions are in
[../../look.md](../../look.md); the weights are in [../../perf.md](../../perf.md) ("Step 44").

## The folds

What steps 29 to 35 wrote under "For the kit" is in `public/look.css` and `SCLOOK`: 68 of the 77 lines, in twelve groups
and a last one of small things, each line ticked in its applied file with the kit's heading. Nine stay their part's own:

| Line | Why it stays |
|---|---|
| The reel's media card (30) | One place lays a player, its play pill and two captions in one cell: a kit class would be that rule under another name |
| The scrolling well (31) | `lk-well` and `overflow:auto` with the waiver's own height |
| An alert with a form in it, a grid of Ledge buttons (33) | `lk-alert` and `lk-ledge` hold them as they are |
| A stacked bar with a striped part, a chart's key (34) | Drawn as SVG by `portal-numbers.js`, in the set's tokens |
| Slide to confirm with a real screen reader (34) | A check with a phone in the hand, still to do ([../../roadmap.md](../../roadmap.md)) |
| A count that is a button, a sticky glass header inside a panel (35) | `lk-count` on a button; and no panel's head is glass any more |

- **No picture moved** in the folds but the kit page's own, which gained a section a group. Every view was also read before
  and after, element by element, with its hover, focus and press.
- **A part's old field rule was more exact than the kit's**, and hid rules below it that no longer did anything. Those that
  would have come alive went with it.
- **Ten things were kept as they were drawn** while the folds went in, faults that the kit's class would have mended, each on
  a line of its own; they are mended below: the folds and the mends are separate commits.
- **Two states changed, which no picture shows**: a person's row at the door and a row on Today take the kit's hover (4% of
  the ink, not 5) and its focus ring inside the panel's corner.
- **The repeated rules** step 43 left: by one count over every stylesheet, 118 before and 84 after. What is left is short
  (`margin:0`, `display:none`, a hint's colour) and would have to pass a rule it competes with.

## The scales

What is on them, and why, is in [../../look.md](../../look.md), "The scales". Different values in all the stylesheets, with
each size and gap taken in px and a shadow by its shape:

| | Before | After |
|---|---|---|
| Text sizes | 52 and 14 that follow the window | 17 and 14 |
| Corners | 20 | 11 |
| Shadows | 28 | 23 |
| Spacings | 56 | 44 |

- The prompt's 58, 34, 60 and 95 count what is written: `.875rem`, `14px` and `var(--fs-label)` are three of its values and
  one of these. Counted so, it was 78, 30, 60 and 109 before and is 38, 16, 56 and 105 now.
- **The kit names** twelve sizes and two that follow the window, ten corners, eight shadows and ten steps of 4 px, with six
  half steps. The stylesheets hold more: the sizes of a number shown once, and a shadow that a button, a switch or a window
  has to itself.
- **A size, a corner or a gap moved by 1 px at most**; a corner of 26 px became 24, whose curve moves by less than 1 px.
- **The moves add up down a page**, so a gap down the page moved only where it was within half a pixel of the grid, and
  the others kept their value. With every gap on the grid the foot of the home page stood 23 px higher on a phone; now it
  is 10 px lower. That is why there are 44 spacings and not 32.
- **The aim was 14, 10, 8 and 14.** What the kit names meets it for the corners and the shadows; the sizes and the spacings
  do not. Four sizes (36, 44, 46 and 64 px) are used once and are further than 1 px from a name; the spacings are above.
- What still moves down a long page is the text itself: a size on the scale has its own line height, and a paragraph may
  take a line more or less. The largest move of every picture is in the pull request.
- **An event's price chip and Register share a line** in the phone's pictures, where Register had one of its own: the chip
  is a little narrower, and Playwright's image rounds the width of each letter. A phone already showed them on one line.
- `test/look-scale.test.js` fails when a stylesheet writes more than it does now.

## The known faults

`e2e/look/known.json` had 36 entries and has none.

| Cause | What was done |
|---|---|
| A busy button's ring (ASSERT 7 and 14) | Allowed by name, `lk-turn` and linear. It is a still ring under reduced motion |
| The radio's wave bars (7) | Allowed by name, `radioWave` and in steps |
| The bottom bar's `visibility` (7) | `0s step-end`; and a change of no length has no curve |
| The Sun's hover (16) | Mixed with `--sun-1`, the lit side |
| The head of Editor Mode's help (1) | Opaque |
| 4 to 6 layers of glass behind a window (6) | Glass behind a modal window, or a sheet of Editor Mode's, is solid: the tint at 92%, no blur. The help and the link picker stand on opaque panels, so what they hold has no blur either |
| Six Suns, and one in the dock (2) | The kit page's own: it is marked, by name, as the page that shows every variant |
| 32 px buttons, clear and cut (11) | 12 px between the lines of a row that wraps |
| Link chips under an event's name (11) | 16 px between their lines |
| The dock's links (11) | 44 px tall and wide |
| A link in a centred text section (11) | Its touch lies over what follows it |
| The header under a preview's banner (11) | The banner has a height of its own, one line or two on a phone, and the header starts below it |
| 6 px under a "?" (13) | 8 px |

Mended with them, seen since:

- the text boxes on Photos and video, the team's note on a sign-up and a heat's paste box: the kit's field, with room at
  their sides and over their words;
- a heat's row that did not save, and a field with a mistake in Editor Mode: ringed in red, as they were meant to be;
- a chip in coral (a temporary password on Team, a payment that waits): it had the Sun button's glow, corners and hover;
- the two lines of a segmented row that wraps: 12 px apart (4 for the 40 px ones), where they were 2, so that each segment
  has its 44 px;
- the volunteer's checkbox: the kit's corner;
- the row of dates on the crew board, where it takes two lines (High contrast on a phone): the chosen day stood over the
  row's round corner;
- the magnifier in an event's search, on a phone: it stood 16 px too far left.

## What it weighs

The home page's stylesheets went up, 12.7 to 15.5 KB as sent, and the portal's down, 33.6 to 32.9 KB (`npm run build --
--sizes`). The kit is one file for both layers, so the home page now carries the parts only the portal shows. That is
2.8 of the 12 KB steps 44 to 51 may add to the home page together.
