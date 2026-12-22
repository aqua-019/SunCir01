# Step 36: the coordinator's rulings (read after prompt-36.md)

## The owner's instructions of December 21, late (they override anything below that differs)

1. The screenshot flake is settled: the screenshots are taken with Chromium's partial raster off and the baselines
   that changes are remade (commit "Step 36: screenshots with partial raster off"). No more repeat runs on it: CI is
   the proof.
2. Axe runs in six shards; the ASSERT checks in enough shards to stay under 15 minutes a job.
3. ASSERT 6 counts layers, not elements (see ASSERT 6 below).
4. The harness gets ONE review, which breaks each check on purpose once, to show that it can fail.
5. Once the harness runs and the baselines are remade, the branch is pushed and the pull request opened as a draft.
   CI does the full passes over every view. LOCALLY, RUN ONLY THE VIEWS YOU CHANGE: no whole-suite run of the
   screenshots, axe, the journeys or the ASSERT checks on this machine. (For this step that replaces running all of
   `npm run check` before the first push.)
6. Then: fix what fails, and finish the rest of the prompt.

Keep moving. A side issue you meet is reported in a line, not chased.

These settle the scouts' "decisions needed". Where a ruling and a scout report differ, the ruling holds.
Where a ruling and the user's prompt (prompt-36.md) differ, the prompt holds: tell the coordinator.

## The principle

The user's prompt words how each ASSERT is measured. A check measures it **as the prompt words it**. It is never
loosened to pass. When something fails: fix it in the part that fails it, as little as it takes. What cannot be
fixed without changing the design goes on a known list with its reason, is listed for Aqua in the pull request with a
picture, and the MEASURE line says FAILED with the measured value. A failure names the view, the set, the width, the
element and the measured value.

## The harness

- Part and project are both named `look`, last in `npm run check` and in CI. Files: `e2e/look/asserts.spec.js` (the
  loop and the tests that stand beside it), `e2e/look/in-page.js` (what runs in the page), `e2e/look/verdicts.js`
  (pure functions from a reading to findings, unit-tested in `test/`), `e2e/look/known.json` (held by a unit test the
  way `test/a11y.test.js` holds `e2e/a11y/known.json`).
- The list is axe's: `VIEWS.filter((v) => v.only !== 'screens')`, each at `WIDTHS[view.kind]`, viewport as axe sets it
  (844 high under 800 wide, else 900), title `${view.name} at ${width}`. No width is forced on a view that
  `views.js` does not take at that width.
- One test per view-width; a soft expectation per ASSERT, so one test reports everything it finds. Message shape:
  `ASSERT <n> · <view> · <set> · <width> · <element> · <measured>` (set = `view.theme || view.portalSet || 'dusk'`).
- Every test attaches `look.json`: the raw reading and the findings, whether it passes or not. With `SC_LOOK_RECORD=1`
  it also writes `test-results/look-found/<view>-<width>.json` (the readings, the findings and the maxima each ASSERT
  measured), so MEASURE and the fixes can be written from one run.
- With `SC_LOOK_COVERAGE=1` the same visit records Chromium's CSS coverage (`page.coverage.startCSSCoverage({
  resetOnNavigation: false })` before `view.open`, stopped after the readings) to
  `test-results/look-coverage/<view>-<width>.json`: per stylesheet (and per inline `<style>`, keyed by the page's
  path and the sheet's index) the text's length, a hash of the text and the used ranges. A small Node script merges a
  folder of these with the files on disk and lists the rules no view used. (Section 4 of the prompt needs this list.)
- Order inside one visit: open the view as configured (reduced motion); read everything that is about size, glass,
  colour and what is built (ASSERTs 1, 2, 4, 6, 8, 10, 11, 12, 13) first; only then
  `page.emulateMedia({ reducedMotion: 'no-preference' })` and read ASSERT 7 and ASSERT 14's CSS half; put the media
  back. (An open window replays its way in after the switch, so sizes read after it are wrong.)
- Element-level ASSERTs (1, 4, 7, 10, 11, 12, 13) keep to the view's `scope` and `exclude`, as axe does. ASSERTs 2, 6
  and 14 are about the viewport and read the whole main frame. Editor Mode's preview frame is not read (it is the
  public page, which has its own views).
- Never `toHaveScreenshot` in `e2e/look/`. Never the screenshots' `still.css`, `on-its-own.css` or `portal-still.css`.
- The known list: `{ about, known: [{ assert, view, sets?, widths?, element?, most?, reason }] }`. `view` is a view's
  name or a pattern with `*`. A finding is excused only by an entry that matches its ASSERT, view, set, width and
  element, and (for a count) is not above `most`. The test still records and attaches the finding and marks the test
  with an annotation `known: ASSERT n: <reason>`. The unit test: every entry names at least one real view, has a
  reason of a sentence or more, an ASSERT from 1 to 16, no two entries for the same thing. In the first (survey) run
  the list is empty.
- Canaries: for each ASSERT, one small test that makes the fault on purpose (on the kit page, through the DOM and
  CSSOM, never an inline style attribute) and expects the check to find it. A check that cannot fail is not a check.
- CI: a job `look` after `a11y`, shown as `ASSERT checks (N of M)`. THE OWNER RULED (December 21): axe moves from
  four shards to six (its first shard was cut off at 20 minutes on main at c3480b9 and 6528adb, nothing failing), and
  the ASSERT checks get enough shards for each job to stay under 15 minutes, start to finish (a job spends 70 to 100 s
  before its first test; shards are equal counts in file order, not balanced by time, so size them by the slowest
  slice, not the mean). `test/check.test.js` is edited to hold all of it together; it is never loosened beyond what
  the new part needs.
- This stage changes nothing under `public/`, `site/`, `lib/`, `api/` or `supabase/`.

## The ASSERTs, one by one

1. **Glass only on controls.** Glass = computed `backdrop-filter` (either spelling) that is not `none`, on an element
   or on its `::before`, `::after` or `::backdrop`. (High contrast computes `blur(0px) saturate(1)`: that is glass
   here.) Allowed: the kit's control classes; the hero's next-event card (PAIR-965); a window's or sheet's chrome
   (the window, its header bar, its scrim). The allow-list is data, each entry with its kind (control, hero card,
   window) and why. A panel, card, table or list with glass fails whatever the list says. If one of the eleven
   non-kit selectors the glass scout found is not plainly a control, the hero card or a window's chrome, do not add
   it: report it.
2. **One accent-filled control.** A control whose computed `background-color` is the set's `--coral` (read from a
   probe element, not from a literal). Counted among controls that can be hit at their centre (so what lies under an
   open window's scrim is not counted), in the viewport, at each scroll position of the walk; and inside each open
   window on its own. At most one. A disabled control that is still coral counts.
   The walk: where the view is the whole page, top to bottom in whole-viewport steps, then back to where the view
   left it; where the view has a target, the position that shows the target.
3. **Tokens in OKLCH with role names.** A unit test. It lands with its fix (a later stage): do not add it now. Keep
   the test ready in the scratchpad.
4. **Greyscale.** The DOM check in the loop (a status dot, chip, bar or chart series has a word, an icon or a dash
   beside its colour; the tokens scout's R1 to R4). A separate test, only when `SC_LOOK_GREY=1`, writes greyscale
   pictures of four views in the four sets to `test-results/look-grey/` (sign-ups at 1440, the door at 390, Numbers
   at 1440, the board at 390). Confirm in the image which way of greying shows in `page.screenshot()` and use that.
5. **Text contrast.** No second axe run. A unit test holds axe's gate (no `color-contrast` in any view or set, and an
   empty `e2e/a11y/known.json`).
6. **At most three glass layers.** THE OWNER RULED (December 21): the prompt's wording was wrong; count LAYERS, not
   elements. The bar or dock is one layer. A window or sheet is one layer. A toast is one layer. The page's own glass
   controls, all together, are one layer. Three layers at most at once. Record each view's element count as well, but
   never fail on it.
   In detail: glass = a `backdrop-filter` of the element's own whose blur is above 0, on an element that is drawn
   (not `display:none`, not `visibility:hidden`, opacity above 0 up the tree, a box with size) and intersects the
   viewport, at each position of the walk. (High contrast's `blur(0px)` blurs nothing: it is no layer.) Each bar or
   dock that is glass counts one; each open window or sheet that is glass counts one (its header, its scrim and the
   glass controls inside it belong to it); each toast counts one (its button belongs to it); every other glass
   element (a glass button, search field, segmented row, chip, caption, icon button, the hero's next-event card) is
   the page's own, and all of them together count one, when there is at least one. The sum is three at most. The
   reading records every glass element (selector, box, blur, which layer it belongs to), the layer count and the
   element count; the element count goes to MEASURE and never fails a test.
7. **One easing voice.** After the media switch, every `transition-timing-function` item with a duration or delay
   above 0 and every named animation's `animation-timing-function`, on elements and their `::before` and `::after`,
   equals what a probe element computes for `var(--spring)` or `var(--spring-fx)`. The Sun button's sheen is the one
   listed exception. Anything else is a finding (the busy ring included: the coordinator decides its place after the
   first run).
8. **Reduced motion builds nothing.** In the loop, as configured (reduced motion): `document.getAnimations()` is
   empty and no sheen is built. Beside the loop: the water draws its still frame and no frame after, under reduced
   motion; and the same readings with Motion off (the site's switch), on the pages that have it.
9. **Press within 150 ms.** On the kit page, with motion on: from `pointerdown` to the pressed look, each control
   kind, under 150 ms. Say in the test what "the pressed look has appeared" means. A kind with no pressed look is a
   finding.
10. **Navigation neutral.** Links in the dock, the phone menu and the portal's places (the bar on a phone, the tabs
    on a computer): the OKLCH chroma of the link's own background colour is .05 or less; a background image fails.
11. **Targets 44 px.** Every interactive element's hit area is 44 × 44 px or more, measured by a true hit test (the
    box, plus what its own hit-extending pseudo-element adds, less what a clip-path or a neighbour takes). Links
    inside running text are apart (WCAG 2.5.8's inline exception). At both widths.
12. **Shape by rank.** Each button rank has its radius or clip-path, as `docs/design/0.6/tokens.md` gives it. A
    button that is of no rank is a finding.
13. **8 px between glass controls.** Two separate glass controls side by side are 8 px apart or more. The segments
    of one segmented row are one control.
14. **One set-piece.** In the loop, after the media switch: no animation with endless iterations but the sheen.
    Beside the loop, with motion on from the start: on the home page the top's canvas animates and no other canvas
    does; on the gallery, the pay page, the portal and the kit page no canvas animates.
15. **Sets differ.** A unit test: no two sets share both ground and accent. It passes today: add it now.
16. **Derived states.** A unit test over `public/look.css`. It fails today on one word (`white`, line 131) and lands
    with its fix: keep it ready in the scratchpad, do not add it now.

## Later stages (for orientation; not this stage's work)

- ASSERT 3 will be fixed by writing each colour token's value as `oklch()` with its role in a comment (the
  see-through tints as `oklch(L C H / a)`, the water's seven with `shore.js` learning to read them), if the
  screenshots hold; otherwise the comment-only way, with the rest listed for Aqua.
- ASSERT 16: `white` becomes a token if the hover colour moves by an amount no one can see; else it is listed.
- ASSERT 9: each kind without a pressed look gets one by the kit's own recipe (a `color-mix()` of base tokens).
- ASSERT 11: hit areas are extended without moving a pixel where that can be done; the rest is listed for Aqua.
- The kit's specimen pages (`kit-<set>`) show every component at once: what they fail for that reason alone is known,
  with that reason.

## Rules for every agent in this step

- The working copy is `/home/user/SunCir01`, branch `step-36-check`. Never push. Never open a pull request. Never
  `git add -A` or `git add .`: stage by path. An untracked `.claude/` folder there belongs to other agents: leave it.
- The browser stack is one, and shared: take the lock exactly as prompt-36.md says, inside one Bash call, and keep
  each hold under ten minutes (a Bash call cannot run longer in the foreground). Run browser tests only inside
  Playwright's image (`node scripts/in-image.mjs --project=<name> ...`), with `SC_RUN=<a name of your own>` so two
  runs never share a results folder.
- Never print or commit `.env.test` or any value in it. Logs carry codes and counts only.
- No commit message, code comment or file may name a model. Commit messages end with exactly these two lines:

  ```
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01FEoGjZYednBHGYHSR9RXHX
  ```

  (Those two lines are the one place a model's name appears.) No commit message holds a skip-CI marker, even quoted.
- Comments in code say what the code does or why, in the repository's plain style. No comment tells the story of how
  the code came to be.
- Report honestly: what was run and its real result, what was not run, what is not known.
