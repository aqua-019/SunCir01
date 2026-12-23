# The site's colour set and the three switches

The team changes the whole public site's look without a developer: a colour set and three switches, chosen in Editor
Mode's Look group (`#editor/look`). Ready-made sets only: no colour pickers, no free CSS, no fonts but Barlow Condensed
and Barlow. A set is never per page or per section. The sets themselves, their tokens, the kit, the particles and the
contrast test are in [look.md](look.md); this file is the site document's side of them. (Until step 28 these were
"themes": Start Line, Blue Hour, Low Tide and High contrast. The portal has its own set, chosen by each person: look.md,
"Portal colours".)

## The document (schema 6)

- `theme` is `{ id, motion, water, sound }`. The id is one of `THEMES` in `spec.js` (`dusk`, `graphite`, `sunrise`,
  `high-contrast`, from `THEME_LIST` in `lib/site/themes.js`); the switches are booleans, all `true` by default.
  `validate` refuses an unknown id (`/theme/id`, `bad_theme`), a switch that is not a boolean (`bad_switch`) and
  unknown or missing keys. The key keeps its name, `theme`, so no column or count changes.
- **The upgrade** (`lib/site/upgrade.js`): 2 to 3 (step 14) made the string an object; 5 to 6 (step 28) maps the old
  themes onto the sets: `start-line`, `blue-hour` and `low-tide` become `dusk` (Start Line's colours, carried on), and
  `high-contrast` stays, rebuilt; the switches are kept. A document of any earlier schema comes up through every step.
- No migration: it is the same jsonb column, and `site_changed_keys` (0010) and `countChanges` already count `theme` as
  one key.
- The renderer links the chosen set's file last in `<head>` on all three pages and writes its `theme-color`; Dusk has no
  file and no link ([look.md](look.md), "The colour sets").

## The switches

All on by default. Drawn on the server where possible, and the browser obeys too. Words the page no longer shows stay
in the document.

- **Motion off**: what `prefers-reduced-motion` gives, for every visitor. The server writes `data-motion="off"` on
  `<html>`; `ui.css` treats it exactly like the media query (no animation or transition); `ui.js`, `shore.js` and
  `site.js` (`SCSITE.reduced()`) treat it as reduced motion, so the reveals, the counters and the reel's autoplay never
  start. The gallery has no motion of its own beyond `ui.css`.
- **Particle water off**: the painted sky, sun and sea stay; `shore.js` is not loaded, the canvas and the particle meter
  are not drawn, and no WebGL context is ever asked for. From step 45 it covers the drift too, the particles behind all
  three pages: `data-water="off"` on `<html>` takes their still picture off the ground as well. Lighter on phones. The
  portal's ground is not the site's: it keeps the still picture, whatever this switch says.
- **Particle water on, behind the page (step 45).** Once the hero has left the screen its field stops and the drift
  starts, 240,000 fine points on a computer and 60,000 on a phone; the gallery and the pay page have the drift alone. It
  starts, watches its frames and steps down as below, with one more step at the end: it stops and the still picture shows.
  Never two fields at once, and none after 20 seconds with nobody moving, with a window open, in a hidden tab, or once the
  visitor pressed Pause in the hero, which is kept for the visit ([look.md](look.md), "The particles").
- **Particle water on, per device (step 20).** The water starts after the page is usable: the meter shows its count at
  once, and the WebGL work (the context, the shaders, the particles' buffer) waits for the first frame and then an idle
  moment. It then watches its own frames for 2 seconds. If the median frame time is over 25 ms, it steps down: first
  half the particles (750,000 to 375,000 on a phone, 3,000,000 to 1,500,000 on a computer), then, if the next 2 seconds
  are still slow, a pixel ratio of 1. At most those two steps, and it never steps back up. The meter shows the count
  actually drawn, with the document's `hero.meter.note.reduced` ("reduced for this device") once it has stepped down.
  Nothing is logged. The watch is `stepper()` in `shore.js` (`SCShore.stepper`), tested with frame times passed in
  (`test/water.test.js`). With reduced motion, or Motion off, the water is one still frame, drawn at once as before,
  and never steps down; with Particle water off nothing of it loads, as before. The step 17 safety valve (a running
  average over 50 ms halved the count) is replaced by this.
- **Sound off**: the reel's sound player is not drawn (the start button, the wave bars, the volume and its words), so
  no AudioContext is ever made. The reel's video and the drone line stay, the line under the video (`.watch-g.one` in
  `sections.css`, which is then linked).
- The Editor's reel and top groups say in one line when a switch leaves their part out.

## The hero's words on the sky

`test/site-themes.test.js` checks the hero's kicker (`--ink-2`, 4.5:1) and heading (`--ink` and `--hl`, 3:1) on every
stop of each set's sky behind them, with the rest of the pairs ([look.md](look.md), "Contrast").

The sky behind the words is read from the hero's own gradient in `home.html`, not written in the test: the test takes
the stops between where the letters sit, measured from their ink in Chromium and kept in the test's comment (the kicker
from 14.1% of the hero's height to 19.1%, the heading from 15.1% to 52.9%, the widest spans of 390 x 844 and
1440 x 900 in the four sets), and every stop from the last at or above the top to the first at or below the bottom. A
light word on a blend of two colours is weakest on one of them, so the stops are enough.

Step 21 (the heading at 3:1). Before it, Start Line's heading at 1440 ran down past 46% onto the coral `--sky-4`, 2.88:1
white and 1.83:1 gold. Step 21 held the sky at `--sky-hold` behind the heading's last line, and step 28 gave each set its
own hold. Step 29 redrew the hero with the design pack's stops (0, 30, 55, 74 and 82%, tokens.md) and no hold: the
heading ends above 55%, `--sky-3`'s place, so it sits on `--sky-1` to `--sky-3` only, which every set passes. The hero
is at least 820 px tall on a computer (92% of the screen's height, up to 900 px) and 690 px on a phone, so a short
window no longer pushes the words down the sky: measured at 901 x 700, 1024 x 768, 1280 x 720, 1440 x 900 and
1920 x 1080, the heading's last line ends between 43.7% and 53% in Dusk and High contrast; at 600 x 900, 53.3%.
Nothing drew the `--sky-hold` tokens after that, and step 36 took them out of the sets.

Where it still falls short: the test measures with no banner. The banner (36 px on a phone, 40 px on a computer) moves
the words down by its height, to about 58% at 1440 x 900 and 600 x 900, just onto the blend from `--sky-3` toward
`--sky-4`. Measured there, at 60%: Dusk's highlight is 3.06:1 and its heading 4.08:1, Sunrise's highlight 3.19:1,
Graphite and High contrast far more; so 3:1 holds, but the test does not check it.

The particle water, on, first reaches about 56% of the hero's height, below the heading's last letter, so it does not
change what is behind the words. `SC_CONTRAST=1` prints every ratio. Axe checks the pages themselves (see
"Accessibility" in [testing.md](testing.md)).

## In Editor Mode (the Look group)

- After "Header and footer" in the outline, on phones too. Four set cards in one radio group ("Colours"): name, line,
  five swatches and the glass word "Live" on the published one (from step 35; it said "Now on the site"); choosing one
  is announced in the toast. Three switches (`role="switch"`), each with its line: Motion "Off: nothing moves or fades
  in, for everyone.", Particle water "Off: the top shows a still painted sunset, and no particles are
  behind the pages. Lighter on phones.", Sound "Off: the sound player is not shown, and no sound can start."
- A change is structural, as in step 13: it saves one second after the last change, and the preview reloads in the
  chosen set. Undo and redo cover it.
- The changes list reads "Colours: Dusk → Graphite" and "Particle water: on → off" (`lookChanges` in
  `editor-core.js`).
