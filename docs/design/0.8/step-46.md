# Step 46: the home page as one evening

What the step decided and why. The grounds are in [../../look.md](../../look.md) ("The evening"), what changed on the page in
[../../site.md](../../site.md) ("Step 46"), the words in [../../site-document.md](../../site-document.md) ("Schema 12"), the
numbers in [../../perf.md](../../perf.md) ("Step 46").

## The ground

- **One flat colour a section, and the change in the space between two.** The board had each section go from one stop to the
  next. Step 45's quiet patch lays 91% of one flat colour under words on the bare ground, so on a ground that changes behind
  them every patch would show as a stain. [depth.md](depth.md) says so now.
- **The stop comes from the place, not the section** (`lib/site/evening.js`): the first section after the hero is `--eve-0`, the
  footer `--eve-6`. With fewer than seven grounds they spread; with more, stops 3, 4 and 2 repeat, so the night is longer.
- **A section not every visitor has takes the ground above it**: one on phones only or computers only, or the podcast before it
  has anything to show. Whoever does not see it sees no jump.
- **The blend is eased at both ends**, in `oklab`, across the section's own top padding. A straight blend showed as two faint
  lines. `e2e/journeys/evening.spec.js` reads the page's left edge pixel by pixel, at 390 and 1440, with three sections and with
  every section moved: no row is more than 3 levels of 255 from the one above it.
- **Sunrise's lit corner**: the hues are the prompt's (84, and 82 for the well), and so is `--surface-lit`'s chroma, which went from
  .012 to .005 though the prompt said the hue only. Sunrise's `--eve-4`, depth.md's own value, still reads a touch green.

## The hero

- **The sun and the line under the dock** move under `@supports (animation-timeline: view())` only. Where there is none the sun
  stands on the horizon and the line is full, as with motion off.
- **The countdown's flaps are under the number**, which is written at once: a flap that never ends leaves the right number, and
  what screen readers get did not change.

## Records

- **A line needs three events and has to end on the record.** The published results hold two events for most challenges, and the
  run's record is from an event whose results are not published. So with the results of today no record has a line, and each
  gets one as the team publishes. An invented point, or a line that ends below its number, would be wrong.

## An event's own sunset

- **The month sets the hue and the sunset time shifts it**: winter rose and indigo, summer gold and teal. `sunset()` takes
  numbers and the set's colours and gives a drawing's parts, so a server or another page can draw it too (step 51).
- **The sun's height** falls from high, half a year off, to the water on the day itself.

## Cards

- **"A narrower section" for Podcast without an episode** was read as a shorter one: a band with the words at the left and where
  to listen at the right. Narrower than the page's column, it would stand apart from every other section.
- **The lanes slide on a phone and rest on a card.** The row's resting places took a button's lane back off the screen after the
  Tab key had reached it, so the page brings the whole lane in (`home.js`), for the keyboard only: under a finger the button
  must not move.
- **The height**: 15,703 px to 13,421 at 390. About 480 is the lanes, 400 the words and empty places that went, the crew's
  buttons beside their bars 175, and the rest is space between parts. Nothing is hidden.

## The words

- **Changed only where the document still had the default**, letter for letter. The words of parts that are gone went whoever wrote
  them, since nothing would draw them.
- **Notes to the team stayed, in Editor Mode only.** They say which numbers are assumed, and that is still true.
- **The privacy window makes no promise.** Aqua: no policy until Sasha sends one. The three points and the last line stay in the
  document, empty, as the place for it.
- **The weather answer makes none either.** FAQ q9 told visitors that the rules page and the waiver disagree about refunds. It now
  says to message the team, and stays marked "ask" in the Editor until Sasha picks a refund or a transfer.
- **The photos' own words are in the database**, not in the document: each photo that came with the site has the credit "from the
  current Sunset Circuit gallery" in the viewer, and the reel's note says it is from the current site. The seeds no longer
  say so of the reel; what production holds is changed in Photos and video, or by a statement Aqua asks for.

## The checks

- **One canary changed**: the water's meter was a glass pill with the dock's class, and is an icon button now, so its row among
  what may be glass went.
- **A word on a fill is not held to the blend**: the full-colour call to action fills its section, so nothing of the blend shows
  behind its heading (`quietGround`, `high`).
- **The small windows** have a journey of their own (`windows.spec.js`): their height, and their bars and fields in the room a
  keyboard leaves.
- **The seasons' cards and the records' line are drawn from changed answers** (`page.route`), not from the database: the seed has
  neither.
