# Step 28: what was applied

The look's foundation: the four colour sets, the ground and the tide pattern, the kit, schema 6, portal colours, and the
CSS laid out by part ([../../look.md](../../look.md)). Step 28 owns no section of the ledger: its rows are the ones every
part leans on, mostly in the hero's and the header's sections. The kit makes them available; the step that owns a
section records its own use of them when it puts the kit's classes on that section.

## Drawn rows used

| Record | Name | How step 28 applies it |
|---|---|---|
| D3997 | Three-input LCH theme engine | Applied in spirit: each set is drawn from a ground, the one accent and a contrast level, in OKLCH (tokens.md). The sets are written out value by value, not computed in the browser: no script may run before the first paint on the public pages, and the pay page's CSP has no `'unsafe-inline'`. |
| D0151 | OKLCH palette system | Applied: every colour of every set is `oklch()`, with its hex in a comment; the contrast test converts them to sRGB. |
| D3009 | Three-layer colour indirection | Applied: the set's values (raw), the roles under the site's token names (tokens.md), and the kit's component tokens and aliases (`look.css`, `:root`). |
| D3010 | Class-scoped theme inversion | Not exactly: a set is one stylesheet that sets the whole role layer, linked last in `<head>` (the public pages) or written before the portal's stylesheets (`public/admin/set.js`), not a class on `<html>`. A class would need every set's values in every page's CSS on every load; a file loads only the chosen one. The portal still marks `<html data-portal-set>`. |
| D3373 | Mode-invariant brand accent | Applied: `--coral` (#F28058) and `--on-coral` are the same in every set. |
| D0013 | Liquid Glass | Applied in the kit: one recipe (tint, blur, rim, fringe, drop, specular) on the controls' classes. No lensing (no SVG displacement): it costs a filter per control and Safari does not draw it. |
| D3839 | Liquid Glass functional-layer law | Applied: glass only on controls and navigation; no class puts it on a panel, a card, a table, a list or text (`test/look.test.js`). |
| D0174 | Backdrop blur frosting | Applied: `backdrop-filter` blur and saturation, 3 px on controls, 14 px on sheets and alerts; 92% tint and no blur without support or under reduced transparency. |
| D0012 | Glassmorphism | Applied: the portal's controls take the same recipe with a tint 4 points stronger (`--glass-p`). Its screens are styled in 32 to 35. |
| D3453 | Reduced-motion as a hard gate | Applied: under reduced motion or Motion off the Sun button's sheen is not built at all (no pseudo-element), and every animation and transition stops (`ui.css`). |
| D0182 | Specular highlight sweep | Applied in the kit: one sheen across the Sun button every 5 s. Step 29 puts it on Register. |
| D0175 | Refraction & lensing highlights | Applied as the rim light and the specular layer; no lensing (as D0013). |
| D0768 | Chromatic dispersion | Applied as the 1 px warm and cool fringe; off in High contrast. |
| D2128, D2176, D1218 | corner-shape CTA geometry, corner-shape surfaces, squircle | Applied where supported: the Sun button is a squircle under `@supports (corner-shape: squircle)`, round elsewhere. Surfaces keep plain radii until their steps. |
| D4991 | Shape-coded emphasis hierarchy | Applied: Sun (squircle, filled), Ink and Ledge (10 px, a ledge), Clear (pill, glass), Cut (chevron end). |
| D3432 | Relative-color state layers | Applied: hover and press tints are `color-mix()` of each rank's own colour. |
| D0141, D0140 | All-caps eyebrow kickers, small caps and tracking labels | Applied in the kit: `lk-kicker` (with the sun dash), `lk-label`. |
| D1314, D0142 | Tabular figures, tabular numerals | Applied: `lk-num`, `lk-table`, the filter chips' counts, the slider's value. |
| D4426, D0244 | Floating segmented jump bar, Tabs | Applied in the kit: the glass segmented row with SCLOOK's sliding chip, and the underline tabs. |
| D0328 | Single slider | Applied in the kit: `lk-slider` with its value beside it. |
| D0386 | Toast / snackbar | Applied in the kit: `lk-toast`. The site's and the portal's toasts move to it in 31 and 32. |
| D3756 | Zebra row striping | Applied in the kit: `lk-table`, rows at ink 4%. |

## Not done exactly, and why

- **The hero's sky.** It takes each set's colours, but its stops stay where Start Line put them (with step 21's hold
  behind the heading's last line), not tokens.md's 0, 30, 55, 74 and 82%: the hero's shape is step 29's. Each set's
  hold is in [../../look.md](../../look.md), "Contrast".
- **Four token values changed** for contrast, each the least that passes: the neutral in Dusk, Graphite and Sunrise,
  and Sunrise's highlight text (tokens.md, "Measured contrast").
- **High contrast's `--shadow`** is `transparent` where tokens.md says "none": the token is a colour inside shadows.
  The drops in another colour (the Sun button's coral glow, the white knobs' drops) are drawn at `--glass-fx`, which is
  0 there, so High contrast has no shadow at all (from the review of the pull request).
- **The underline tabs' chosen line** is `--coral-text`, not the mockup's `--coral`: the line is the only sign of the
  chosen tab, and the sun is about 2.3:1 on Sunrise's ground; in the other sets the two are the same colour
  (docs/look.md: `--coral` is for fills with their own words on them).
- **The phone menu's blur curtain** (D3473) is the header's, step 29.
- **The Editor frame's highlight and the "preview has ended" page** keep their literal colours until 31 and 35.
- **Particle water colours** stay hex (`--water-*`): `shore.js` and the event art read them with `getComputedStyle`,
  which gives a custom property's text as written, and they read hex.

## Every Start Line token, and what it became

| Start Line token | Now |
|---|---|
| `--bg`, `--surface`, `--surface-2`, `--field`, `--ink`, `--ink-2`, `--line`, `--coral`, `--on-coral`, `--gold`, `--focus`, `--err` | Kept: the set's role of the same name |
| `--line-strong` | Kept, equal to the set's `--neutral` |
| `--paper`, `--on-paper`, `--on-paper-2` | Kept: the set's paper (the pass, sponsors' logos) |
| `--sky-1` to `--sky-5`, `--sky-hold`, `--sky-hold-from`, `--sky-hold-to`, `--sun-1` to `--sun-3`, `--sun-glow` | Kept: the set's sky and sun |
| `--water-deep`, `--water-sea`, `--water-coral`, `--water-gold`, `--water-foam`, `--water-sand`, `--water-wet` | Kept: the set's particle water (hex) |
| `--font-d`, `--font-b`, `--text-size`, `--r`, `--r-btn`, `--focus-w`, `--link-deco`, `--foot-narrow`, `--seg-narrow-flow`, `--seg-narrow-cols` | Kept: the same in every set but High contrast |
| `--coral-hi` | Alias of `--coral-text` until step 36 |
| `--coral-lo` | Removed: nothing used it |
| `--navy`, `--on-navy` | Aliases of `--gold` and `--on-gold` until step 36 (Start Line's navy was its gold) |
| `--tag-bg`, `--tag-ink` | Aliases of `--gold` and `--on-gold` until step 36 |
| `--ink-hi` | Alias of `--ink` until step 36 |
| `--deep` | Alias of `--well` until step 36 |
| `--sea` | Alias: the tide at 34% over the surface, until step 36 |
| `--cream` | Alias of `--water-foam` until step 36 |
| `--sea-1`, `--sea-2` | Aliases of `--water-1`, `--water-2` until step 36 |
| `--bar` | Alias: the sun at 42%, until step 36 |
| `--top-bg`, `--dock-bg`, `--band-card` | Aliases: the ground at 94%, 96% and 55%, until step 36 |
| `--meter-bg`, `--meter-line` | Aliases: the well at 82%, the ink at 55%, until step 36 |
| `--shade` | Alias of `--shadow` until step 36 |
| `--scrim`, `--photo-fade` | Aliases: the well at 72% and 88%, until step 36 |
| `--toast-bg`, `--toast-line` | Aliases: the raised surface, and the ink at 16%, until step 36 |
| `--ease` | Removed: every transition uses `--spring` or `--spring-fx` |
| `--dur-sheet` | Removed: the springs' lengths are `--spring-t` and `--spring-fx-t` |

## The kit page beside the mockup

`mockup-system.html` on the left, the kit page (`/__test/kit?set=<id>`, with the fakes) on the right, at 390 and 1440
(the 1440 pictures at half size). The mockup draws three sets; High contrast is drawn from tokens.md alone.

| Set | 390 | 1440 |
|---|---|---|
| Dusk | [phone](step-28/kit-vs-mockup-dusk-390.jpg) | [computer](step-28/kit-vs-mockup-dusk-1440.jpg) |
| Graphite | [phone](step-28/kit-vs-mockup-graphite-390.jpg) | [computer](step-28/kit-vs-mockup-graphite-1440.jpg) |
| Sunrise | [phone](step-28/kit-vs-mockup-sunrise-390.jpg) | [computer](step-28/kit-vs-mockup-sunrise-1440.jpg) |
| High contrast | [phone](step-28/kit-vs-mockup-high-contrast-390.jpg) | [computer](step-28/kit-vs-mockup-high-contrast-1440.jpg) |

Where they differ, on purpose:

- The mockup draws one button of each rank; the kit page draws each rank at its five heights (32 to 64) and in its
  states (Full, Saving), and the round icon buttons.
- The mockup's photo card is a gradient standing in for a photo; the kit page's is a seed photo, so the glass label is
  seen over a real picture. The toast and the dialog sit over a photo for the same reason.
- The mockup draws the slide to confirm part way across; the kit page draws it at rest (the journeys and
  `test/look.test.js` cover the slide).
- The kit page adds what the mockup does not draw: the select, the text area, the disabled field, checkboxes and
  radios, the badge states, the filter chips, the meters, the table and the sheet.
- The words are the mockup's own in places and the site's in others: the mockup's words are illustrative (README).
- The kit page's heading is the set's name (Dusk, Graphite, Sunrise, High contrast), in the highlight colour, the one
  place the page shows it in display type. Start Line is retired as a name.
