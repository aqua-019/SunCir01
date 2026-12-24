# 0.8: lighter, deeper, and ready to take money

What 0.8 is, the ten steps, the rules every step keeps, and where the values are. Approved by Aqua on December 22, 2026,
from five working boards: [boards.html](boards.html) (download it and open it in a browser; it is not part of the site).

| File | What it holds |
|---|---|
| [boards.html](boards.html) | The five boards: the page as one evening, colour depth, presses and page changes, the portal, the Bitcoin invoice |
| [audit.md](audit.md) | What was measured on `main` at `18bb88f`, before 0.8 |
| [depth.md](depth.md) | The colour rule, every token's lit and shaded side in the three sets, the evening's ground, the particles |
| [motion.md](motion.md) | Presses, holds, page changes, what may move and what may not |

Where a board and these files differ, these files win. Where they and the 0.6 rules differ, "What changes from 0.6"
below says so; everything else in [../0.6/README.md](../0.6/README.md) holds.

## The steps

| Step | What |
|---|---|
| 43 | Lighter files: a build step that only strips and shortens, the design notes gone, dead rules and dead code out |
| 44 | One kit: the folds from steps 29 to 35, one scale each for type, corners, shadows and space, and the 36 known faults |
| 45 | Colour depth and particles, on both layers |
| 46 | The home page as one evening |
| 47 | Presses and page changes |
| 48 | The portal: Today follows the sun, Events is a timeline |
| 49 | The payments record: one list for every way of paying (migration 0020) |
| 50 | PayPal, ready for its keys: refunds, "Is PayPal ready?", the pay page |
| 51 | Bitcoin invoices (migration 0021) |
| 52 | The checks that close 0.8 |

Not in 0.8, by Aqua's decision: the merch shop and the team's comments. Both are 0.9's, with PayPal's live keys.

## What changes from 0.6

- **Three ranks of button, not five.** Sun (the one main action), Glass (over the sky, a photo or the particles) and Ledge
  (everything else). Ink and the start-line cut are folded into them in step 47; the chevron lives on in the page change.
- **A surface has a lit side and a shaded side.** A flat fill is no longer the look of a raised part or a well
  ([depth.md](depth.md)). High contrast stays flat.
- **The tide pattern moves.** The pattern nobody could see becomes the current the particles follow. A still picture of
  it is what a visitor sees with motion off, and what the portal has; with Particle water off there is neither (step 45).
- **Two more things may move**: a page change, and what is tied to the scroll ([motion.md](motion.md)).
- **The spinner and the radio's bars are allowed**, by name: a constant turn is how "working" looks, and the bars are
  drawn from the sound.

## Ground rules for every step

- **Words can be read.** Every word meets 4.5:1 on both sides of what it sits on, and 3:1 from 24 px. The values in
  [depth.md](depth.md) were checked before they were written down; a value a step adds is checked the same way, in a
  test. Nothing bright passes behind words.
- **Glass on controls only, one Sun per view, three glass layers at most, 8 px between glass controls**, 44 px to the
  touch: as in 0.6.
- **The kit first.** A part the kit lacks goes into the kit, with its row in [../../look.md](../../look.md) and its place
  on the kit page.
- **Every view is checked**: a view a step adds or changes is in `e2e/support/views.js`, in all four sets, at 390 and
  1440. `e2e/look/known.json` and `e2e/a11y/known.json` never grow.
- **Off means off.** With Motion off or reduced motion: no press travel beyond the state itself, no page change, no
  drifting. With Particle water off: no particles anywhere. The page is whole without either.
- **Weight is a budget.** After step 43 each step says what it added to `/` and `/admin`, compressed. Steps 44 to 51
  together add at most 12 KB to the home page and 20 KB to the portal. `npm run perf` before and after, in the pull request.
  From step 49 the portal's 20 KB are for what every screen loads (steps 44 to 48 used 17.1 of them, which left 2.9), and
  Payments, whose needs nobody knew when that was set, has files of its own, loaded the first time it opens: up to 15 KB for
  steps 49 to 51 together. `npm run build -- --sizes` weighs them apart ("Payments, its own files").
- **No new library in the browser**, and no new font. A tool that runs when the site is built is fine (step 43).
- **The team does it themselves**, from the portal or Editor Mode, on a phone and a computer, with a help topic.
- **`CLAUDE.md`'s rules hold**: nine functions, no Supabase in the browser, logs with codes and counts only.
- **Money**: integer cents, and whole satoshis for bitcoin. Nothing the browser sends ever sets a price.

Each step keeps its notes in `docs/design/0.8/step-NN.md`: the decisions, what it left out and why, and the numbers.
