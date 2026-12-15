Themes (step 14): the document, the tokens, the four themes, the three switches, contrast and the Look group.

# Themes (step 14)

The team changes the whole public site's look without a developer: a theme and three switches, chosen in Editor Mode's
Look group (`#editor/look`). Ready-made themes only: no colour pickers, no free CSS, no fonts but Barlow Condensed and
Barlow. The portal is not themed, and a theme is never per page or per section.

## The document (schema 3)

- `theme` is `{ id, motion, water, sound }`. The id is one of `THEMES` in `spec.js` (`start-line`, `blue-hour`,
  `low-tide`, `high-contrast`); the switches are booleans, all `true` by default. `validate` refuses an unknown id
  (`/theme/id`, `bad_theme`), a switch that is not a boolean (`bad_switch`) and unknown or missing keys.
- **The upgrade** (`lib/site/upgrade.js`, 2 to 3): the string becomes `{ id: <that string>, motion: true, water: true,
  sound: true }`. A schema 1 document comes up through both steps. Production's version 1 and every step 13 version
  draw exactly as before (`test/site-look.test.js` holds them byte for byte).
- No migration: it is the same jsonb column, `site_changed_keys` (0010) and `countChanges` already count `theme` as one
  key (0011 is step 15's).

## The tokens

Every colour a visitor can see (photos and the logo apart) is a custom property, set once in the same `:root` block in
`site/templates/home.html`, `public/gallery/gallery.css` and `public/pay/pay.css` (a test keeps the three equal), and
used by those files, `public/ui.css` and `public/sections.css`; `public/shore.js` reads the water's colours from them
and `public/ui.js` the canvas art's. The groups: surfaces and ink (`--bg`, `--surface`, `--surface-2`, `--field`,
`--ink`, `--ink-2`, `--line`, `--line-strong`), accents (`--coral`, `--on-coral`, `--gold`, `--navy`, `--on-navy`,
`--deep`, `--sea`, `--coral-hi`, `--coral-lo`), states (`--focus`, `--err`, `--bar`, `--tag-bg`, `--tag-ink`), paper
(`--ink-hi`, `--paper`, `--on-paper`, `--on-paper-2`, `--cream`), the sky and sea behind the hero (`--sky-1` to
`--sky-5`, `--sea-1`, `--sea-2`, and from step 21 the hold behind the heading's last line, `--sky-hold`,
`--sky-hold-from`, `--sky-hold-to`), the sun (`--sun-1` to `--sun-3`, `--sun-glow`), the particle water (`--water-*`), the
overlays (`--top-bg`, `--dock-bg`, `--band-card`, `--meter-bg`, `--meter-line`, `--shade`, `--scrim`, `--photo-fade`,
`--toast-bg`, `--toast-line`), and type and shape (`--font-d`, `--font-b`, `--text-size`, `--r`, `--r-btn`, `--focus-w`,
`--link-deco`, `--ease`, `--dur-sheet`, and from step 16 three for screens below 360 px: `--foot-narrow`, the footer's
columns, `1fr 1fr` in Start Line, Blue Hour and Low Tide, which is how the footer already was, and `1fr` in High
contrast; `--seg-narrow-flow` and `--seg-narrow-cols`, a row of choices (`.seg` in `ui.css`), `column` and `none` (one
row, as before) except in High contrast, `row` and `repeat(auto-fit,minmax(4.5rem,1fr))`, so it wraps). `ui.css` gives
the last two fallbacks equal to Start Line's, so the portal, which does not set them, is unchanged. Start Line's values are the approved look's, unchanged. `public/admin/admin.css`
sets the ones `ui.css` needs at Start Line's values, so the portal never changes. The Editor frame's own highlight and
the "preview has ended" page keep their literal colours: neither is part of the site's look.

## The themes

| Theme | Line | File |
|---|---|---|
| Start Line | The approved look: night navy, coral and gold, with the sun going down over the water. | none |
| Blue Hour | After sunset: deep indigo and violet, with pink-coral and amber accents. | `public/themes/blue-hour.css` |
| Low Tide | The ocean: deep teal and sea green, with sand accents. | `public/themes/low-tide.css` |
| High contrast | Near-black, white and gold, with larger type: the most readable, in bright sun or for low vision. | `public/themes/high-contrast.css` |

- A theme's file is one `:root` rule that sets every token Start Line defines, and nothing else: no other selector, no
  `var()`, `url()` or `!important`, the fonts, `--ease` and `--dur-sheet` as Start Line's (`test/site-themes.test.js`).
- The renderer links it last in `<head>` on all three pages, a same-origin stylesheet (the pay page's CSP has no
  `'unsafe-inline'`), and writes the theme's `theme-color` meta. Start Line has no file and no link.
- High contrast also underlines every link (`--link-deco`), keeps the hero's words on a plain, near-black sky, has
  4 px focus rings (`--focus-w`) and 112.5% type (`--text-size`); its layout is checked at 390 px.
- `lib/site/themes.js` holds each theme's name, line, five swatches and theme-color (its `--bg`).

**Adding a theme**: its file in `public/themes/` (copy one and change the values); a row in `THEME_LIST` in
`lib/site/themes.js` (id, name, line, five swatches from its file, theme-color, stylesheet); then run
`SC_CONTRAST=1 node --test test/site-themes.test.js` until every pair passes; add its id to `THEMES_14` in
`e2e/support/views.js` for the screenshots and axe, and make the baselines with the "Update screenshots" label.

## The switches

All on by default. Drawn on the server where possible, and the browser obeys too. Words the page no longer shows stay
in the document.

- **Motion off**: what `prefers-reduced-motion` gives, for every visitor. The server writes `data-motion="off"` on
  `<html>`; `ui.css` treats it exactly like the media query (no animation or transition); `ui.js`, `shore.js` and
  `site.js` (`SCSITE.reduced()`) treat it as reduced motion, so the reveals, the counters and the reel's autoplay never
  start. The gallery has no motion of its own beyond `ui.css`.
- **Particle water off**: the painted sky, sun and sea stay; `shore.js` is not loaded, the canvas and the particle meter
  are not drawn, and no WebGL context is ever asked for. Lighter on phones.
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

## Contrast

`test/site-themes.test.js` computes WCAG contrast for every theme from its stylesheet (Start Line from its `:root`
block): 4.5:1 for text, 3:1 for large text, control borders and the focus ring. The pairs: `--ink` and `--ink-2` on
`--bg`, `--surface`, `--surface-2` (and on `--sea` and `--deep`, the band); `--gold` on the surfaces and `--coral` on
`--bg`; `--on-coral` on `--coral`, `--on-navy` on `--gold` and `--navy`, `--tag-ink` on `--tag-bg`; the three banner
tones; `--err` on `--bg` and `--surface`; `--on-paper` and `--on-paper-2` on `--paper`; `--line-strong` and `--focus`
on the surfaces; and the hero's kicker (`--gold`, 4.5:1) and heading (`--ink-hi` and `--gold`, 3:1) on every stop of
the sky behind them. Every theme passes every pair, Start Line included: there is no exception.

The sky behind the words is read from the hero's own gradient in `home.html`, not written in the test: the test takes
the stops between where the letters sit, measured from their ink in Chromium and kept in the test's comment (the kicker
from 13.4% of the hero's height at 390 wide to 19.7% at 1440, the heading from 17.3% at 390 to 52.4% at 1440, where the
gold line ends), and every stop from the last at or above the top to the first at or below the bottom. A light word on
a blend of two colours is weakest on one of them, so the stops are enough.

Step 21 (the heading at 3:1). Before it, Start Line's heading at 1440 ran down past 46% onto the coral `--sky-4`, 2.88:1
white and 1.83:1 gold. The sky now holds `--sky-hold` (`#A5605E`, the lightest colour on the line from `--sky-3` to
`--sky-4` with gold at 3:1: gold 3.00, white 4.73) from `--sky-hold-from` (48%) to `--sky-hold-to` (52.5%), behind the
heading's last line, and only then turns coral, at 53.6%, so the horizon's glow is still there below the words. Of the
fixes tried, it changed the fewest pixels (about 19,500 at 390 and 53,900 at 1440, all in a band some 60 px tall at the
heading's last line): holding `--sky-3` instead changed about 15% more, and darkening `--sky-4` or a shade round the
letters changed half as much again or more. The other themes set `--sky-hold` to their own `--sky-3` and both stops to
46%, so their sky is the same as before, pixel for pixel; their pairs read as they did.

Where it still falls short: the heading is placed in px, and the sky's stops are in % of the hero's height. The tests
measure 390 x 844 and 1440 x 900 with no banner. With the banner on at 1440 x 900, or in a window less than about 790 px
tall at 1440 wide (1440 x 789 or 1280 x 720, say), the gold line sits lower, on the coral of `--sky-4` and `--sky-5`, at
about 1.4:1. Fixing that is a larger change to the look than this step's (the sky tied to the words, or a darker
horizon), and it belongs to the redesign in 0.6 or 0.7 (see [roadmap.md](roadmap.md)).

The particle water, on, first reaches about 56% of the hero's height, below the heading's last letter, so it does not
change what is behind the words. `SC_CONTRAST=1` prints every ratio. Axe checks the pages themselves (see
"Accessibility" in [testing.md](testing.md)).

## In Editor Mode (the Look group)

- After "Header and footer" in the outline, on phones too. Four theme cards in one radio group ("Theme"): name, line,
  five swatches and "Now on the site" on the published one; choosing one is announced in the toast. Three switches
  (`role="switch"`), each with its line: Motion "Off: nothing moves or fades in, for everyone.", Particle water "Off:
  the top shows a still painted sunset. Lighter on phones.", Sound "Off: the sound player is not shown, and no sound
  can start."
- A change is structural, as in step 13: it saves one second after the last change, and the preview reloads in the
  chosen theme. Undo and redo cover it.
- The changes list reads "Theme: Start Line → Blue Hour" and "Particle water: on → off" (`lookChanges` in
  `editor-core.js`).
