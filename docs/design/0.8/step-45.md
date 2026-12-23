# Step 45: colour depth and particles

What the step decided and why. The tokens, the fills and where they go are in [../../look.md](../../look.md) ("The
tokens" and "The particles (the ground)"); the switch is in [../../themes.md](../../themes.md); the weights and the cost of
a frame are in [../../perf.md](../../perf.md) ("Step 45").

## The kit in two files

`public/look.css` has what both layers draw, and `public/admin/kit.css` the parts only the portal draws, in the order they
had. No rule changed and no picture moved. The home page's stylesheets went from 15.5 to 13.0 KB as sent, and the
particles and the fills took .7 of it back.

## The sides

- **Eleven colours, not ten.** `--num`, the big numbers' colour, joined [depth.md](depth.md)'s table: a big number lies
  between its neighbours, and in Sunrise a number is not the gold. In Dusk and Graphite it is gold's own pair.
- **A part takes one token** (`--fill-raised`, `--fill-well`, `--fill-sun`, `--fill-gold`, `--fill-tide`, `--fill-num`), and
  no stylesheet writes an angle of its own but the status chip's and the slider's.
- **Contrast is held on both sides of every fill** by `test/site-themes.test.js`: every word meets 4.5:1, or 3:1 from 24
  px. The one exception is Sunrise's sun as text in a well, for words of 24 px and up, as before the step.
- **What stays flat, and why**, is a list in look.md. The largest group is what lies on something else: a menu's rows, a
  table's.
- **The drop shadow has the ground's hue**, turned 20° at lightness .1, and is never grey.

## The particles

- **`--drift` took `--pat`'s place**, a number for a colour, so a set still gives as many tokens (79).
- **The strength is depth.md's .55, and .45 in Graphite**, the board's own ratio: its ground has no hue to soften the points.
- **The .3 is kept by a quiet patch, not by a fainter field.** At .55 a heading on the bare ground lost up to 1.9 of its 15:1,
  and a word in ink 3 up to .9. A field faint enough to pass on its own could not be seen. So words on the bare ground lay
  91% of that ground under themselves, with a soft edge: the field fades out around them, and the most any word loses is .24. A heading's
  patch is as wide as its words: as wide as the page, it showed on the gallery as a strip with no points.
- **What has a fill says so** (`--quiet:transparent`). The ASSERT loop now asks every view for both faults: a bare word with
  no patch, and a patch on a fill.
- **A patch must not touch its neighbour's words.** High contrast has no particles, so its pictures should have matched
  `main`'s, and did not: a patch's soft edge lay over the podium's names and the title of the portal's colours, and stained the
  segmented rows. The loop asks for that too now, and for a number whose own colour its fill hides.
- **The alternate bands went under the field**, as an element of their own (`lk-band`), so the points run on over a band's
  edges. Before, each band cut its own window in the pattern.
- **Both fields rest**, not only the drift: the hero's water now also stops after 20 seconds with nobody moving, and behind an
  open window. depth.md's rule is about the page, and has one place in the code (`SCShore.field`).
- **The visitor's pause is kept for the visit** in `sessionStorage`. The gallery and the pay page have no Pause of their own:
  they follow the one on the home page.
- **The drift waits for what the page is for**: `shore.js` is the gallery's and the pay page's last file, and the drift starts
  when the first photo is in, or the sign-up is drawn. Started at `load` it made the first photo 280 ms later on a slow
  phone.
- **The still picture has two strengths**, not the shader's many, and leaves out the faintest points: with three it was 27 KB,
  and the limit is 20. It is 19.
- **Where a set has no strength** (High contrast) nothing is made: no canvas, no still picture.

## The switch

Particle water covers both, with no fourth switch. Its line changed, and the help's topic about the look says what it does.
The line belongs to the switch and not to the site document, so there is no new schema number. It is the public site's:
the portal's ground is each person's own set, and keeps its still picture whatever the site's switch says.
