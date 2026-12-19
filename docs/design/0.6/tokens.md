# 0.6 tokens: four colour sets, glass, pattern, type, shape and motion

Every value here is binding. Colours are given as OKLCH with a role name (the plan's ASSERT 3, PASSERT-45), and as hex
for anything that needs hex (`theme-color`, tests). Contrast ratios are WCAG 2, measured from these values.

The four sets:

| Set | What it is | Based on |
|---|---|---|
| **Dusk** (the default) | Start Line, carried on: night navy, sand ink, the sunset accent; a common mid-grey neutral; softer extremes (ink on ground 15.4:1, not 17.3:1) | PAL Sunset Warmth |
| **Graphite** | The black and grey neutral set: warm-tinted greys (hue 60–80, chroma ≤ .006), a lifted ground (L .185), the sunset accent carrying the feeling (P0175: grey alone reads sad and weak) | PAL Ledger Ember |
| **Sunrise** | Light: sand ground, clay ink, the same accent, a darker accent for text | PAL Kiln stoneware |
| **High contrast** | Black, white and gold, larger type, solid controls (no blur), no pattern. Replaces 0.3's High contrast theme; not drawn in the mockups | 0.3's High contrast |

The sunset accent (`--coral`, oklch(.72 .15 40), #F28058) is the same in every set (D3373, mode-invariant brand
accent). Focus blue sits outside the palette (PALRULE-03).

## Colour roles

Role names are the design's; "Site token" is the custom property the site uses for it. Existing Start Line names are
kept where the meaning is the same, so less code moves; new roles get new names.

| Role | Site token | Dusk | Graphite | Sunrise | High contrast |
|---|---|---|---|---|---|
| ground | `--bg` | oklch(.195 .032 268) #0F1423 | oklch(.185 0 0) #131313 | oklch(.955 .013 80) #F5EFE7 | #000000 |
| ground, alternate sections | `--bg-alt` | #131A2A | #181717 | #EFE7DC | #0A0A0A |
| surface (panel, depth 0) | `--surface` | oklch(.235 .032 268) #181E2D | oklch(.225 .002 60) #1C1B1B | oklch(.985 .007 80) #FDFAF5 | #111111 |
| raised (depth 2) | `--surface-2` | oklch(.28 .03 268) #222838 | oklch(.27 .003 60) #282625 | oklch(.925 .018 75) #EDE5D9 | #1C1C1C |
| well (depth −1) | `--well` | #0A0E19 | #0B0B0B | #E8DED0 | #000000 |
| field (filled input) | `--field` | = raised | = raised | = raised | #1C1C1C |
| line (hairlines, row rules) | `--line` | oklch(.33 .026 268) #303543 | oklch(.32 .003 60) #343231 | oklch(.865 .02 75) #DBD1C5 | #5C5C5C |
| neutral (the common mid: control borders, inactive, tracks) | `--neutral`, and `--line-strong` | oklch(.549 .021 258) #6A727E | oklch(.544 .007 60) #736F6C | oklch(.596 .022 70) #887D71 | #8A8A8A |
| ink | `--ink` | oklch(.94 .014 80) #F0EAE1 | oklch(.935 .005 80) #EBE9E6 | oklch(.235 .016 55) #241C17 | #FFFFFF |
| ink 2 (sand, stone, clay) | `--ink-2` | oklch(.81 .034 75) #CEBEA9 | oklch(.79 .006 75) #BDBAB6 | oklch(.42 .022 55) #574A42 | #E6E6E6 |
| ink 3 (labels, captions) | `--ink-3` | oklch(.70 .024 262) #969FAE | oklch(.67 .006 70) #989591 | oklch(.50 .022 60) #6D6157 | #CCCCCC |
| sun (the accent, fills) | `--coral` | oklch(.72 .15 40) #F28058 | same | same | same |
| on sun (text on the accent) | `--on-coral` | #22110B | same | same | same |
| sun as text | `--coral-text` | = sun | = sun | oklch(.52 .155 38) #AF3F17 | = sun |
| gold (highlight) | `--gold` | oklch(.85 .135 85) #F6C65B | same | oklch(.80 .14 80) #EDB345 (fills only) | #FFD400 |
| text on gold | `--on-gold` | #2A1E05 | #2A1E05 | #2A1E05 | #000000 |
| highlight text (the gold words, kicker numbers) | `--hl` | #F6C65B | #F6C65B | oklch(.505 .155 38) #AA3A10 | #FFD400 |
| big numbers | `--num` | #F6C65B | #F6C65B | #AF3F17 | #FFD400 |
| tide (on switches, progress, info) | `--tide` | oklch(.64 .085 235) #5595B9 | oklch(.66 .055 230) #6F99AE | oklch(.50 .09 232) #1E6C8E | #7FC8F0 |
| dusk (a quiet third hue, charts only) | `--mauve` | oklch(.66 .075 335) #AF81A5 | oklch(.64 .035 335) #9A8495 | oklch(.55 .09 335) #925D86 | #E0B0D8 |
| success | `--ok` | #7CC4A0 | #86BFA3 | oklch(.48 .09 160) #256D4C | #83E7A8 |
| error | `--err` | oklch(.80 .10 15) #F7A3A9 | #F7A3A9 | oklch(.50 .17 22) #AF2934 | #FFA6AD |
| focus ring | `--focus` | oklch(.80 .10 255) #92C1FD | #92C1FD | oklch(.55 .17 255) #1570D1 | #FFFFFF |

`theme-color` is each set's ground hex.

### Measured contrast (text 4.5:1, large text and control borders 3:1)

Measured from the hex values; the step that builds the tokens measures them again from the CSS.

| Pair | Dusk | Graphite | Sunrise | High contrast |
|---|---|---|---|---|
| ink on ground | 15.34 | 15.33 | 14.67 | 21.00 |
| ink 3 on ground | 6.87 | 6.23 | 5.26 | 13.08 |
| ink 3 on surface | 6.23 | 5.76 | 5.77 | 11.76 |
| ink 3 on raised | 5.51 | 5.05 | 4.81 | 10.61 |
| on sun on sun | 6.94 | 6.94 | 6.94 | 6.94 |
| sun as text on raised | 5.60 | 5.74 | 4.74 | 6.50 |
| tide on surface | 5.06 | 5.60 | 5.62 | 10.27 |
| success on raised | 7.18 | 7.17 | 4.99 | 11.33 |
| error on raised | 7.54 | 7.72 | 5.27 | 9.18 |
| neutral on ground (borders, 3:1) | 3.78 | 3.73 | 3.52 | 6.08 |
| neutral on raised (borders, 3:1) | 3.02 | 3.03 | 3.22 | 4.94 |
| neutral on well (borders, 3:1) | 3.97 | 3.95 | 3.03 | 6.08 |
| text on gold | 10.22 | 10.22 | 8.66 | 14.67 |

The Sunrise sun-as-text is darker than in the first mockup draft (#AF3F17, not #BC461E, which was 4.17:1 on raised).
The mockups in this folder use the corrected value.

Step 28 measured every pair again from the CSS (`test/site-themes.test.js`) and changed four values, each the least
that passes:

- `--neutral` (and `--line-strong`) in Dusk, Graphite and Sunrise: a control's border sits on every ground and surface,
  not only on the ground, and the drawn values fell short on raised (Dusk #5C6470 2.46:1, Graphite #6C6865 2.73:1,
  Sunrise #8F8478 2.93:1, and 2.75:1 on its well) and on the alternate ground. Lightened (darkened in Sunrise) along the
  same hue until the weakest of the grounds and the well reaches 3:1: Dusk #6A727E, Graphite #736F6C, Sunrise #887D71.
- `--hl` in Sunrise: the hero's kicker is highlight text on the light sky, and #AF3F17 was 4.22:1 on `--sky-2`
  (#F7D3BA). #AA3A10 is 4.51:1 there. `--num` and `--coral-text` stay #AF3F17.
- `--shadow` in High contrast is "none" above; in the CSS it is `transparent`, so the shadows that use it draw nothing.


## Glass (the material)

Glass is a material for controls only (README, "The rules"). One recipe, set by four tokens per set:

| Token | Dusk | Graphite | Sunrise | High contrast |
|---|---|---|---|---|
| `--glass` (tint) | rgba(30,38,58,.46) | rgba(40,38,37,.48) | rgba(253,250,245,.58) | #111111 (solid) |
| `--glass-rim` (top rim light) | rgba(255,255,255,.30) | rgba(255,255,255,.24) | rgba(255,255,255,.95) | rgba(255,255,255,.60) |
| `--glass-hi` (specular strength) | .34 | .30 | .70 | 0 |
| `--shadow` | rgba(0,0,0,.55) | rgba(0,0,0,.60) | rgba(90,60,40,.22) | none |

- **Controls**: `backdrop-filter: blur(3px) saturate(1.8)`; the tint; an inset top rim (`inset 0 1px 0 var(--glass-rim)`);
  a faint colour fringe, warm on the left and cool on the right (`inset 1px 0 0 rgba(255,138,108,.16)`,
  `inset -1px 0 0 rgba(120,170,255,.16)`); a soft drop (`0 10px 26px -12px var(--shadow)`); and a specular layer
  (`radial-gradient(110% 70% at 28% -18%, rgb(255 255 255 / var(--glass-hi)), transparent 58%)`) in a pseudo-element.
- **Sheets, alerts and dialogs**: the same with `blur(14px) saturate(1.8)`.
- **The phone menu**: a blur curtain over the page (`blur(18px)` with the set's scrim) before its links (D3473).
- **The portal**: the tint is 4 points stronger (.50, .52, .62), because portal screens sit over denser content.
- **High contrast**: no blur, no fringe, no specular: solid `#111111` with a 1 px `#FFFFFF` border.
- **No support, or reduced transparency**: under `@supports not (backdrop-filter: blur(1px))` and
  `@media (prefers-reduced-transparency: reduce)`, the tint goes to 92% and the blur goes; nothing else changes.
- At most **three** glass layers on screen at once (D1781): the bar or dock, one sheet, one toast.

## The pattern ("tide")

A 168 × 168 px tile on every ground: two wave lines at the top, one at the bottom, a half sun on a horizon with five
rays, two start-line chevrons, two dashed lane marks and six grains of sand. The path data is in
`mockup-system.html` (`<pattern id="tide">`).

| Token | Dusk | Graphite | Sunrise | High contrast |
|---|---|---|---|---|
| `--pat` (stroke and dots) | rgba(240,234,225,.075) | rgba(235,233,230,.065) | rgba(36,28,23,.075) | transparent (off) |

Stroke 1.2 px, round caps, the second wave at 60%. It sits behind everything, never moves, takes no pointer events and is
never inside a photo, a video or a table.

## The sky and the water (the hero)

| Token | Dusk | Graphite | Sunrise | High contrast |
|---|---|---|---|---|
| `--sky-1` … `--sky-5` (top to the sun's band) | #0E1A3A, #1C3F68, #7A5A78, #E77A57, #F6B35C | #0D0D0D, #1C1B1A, #33302E, #7E4634, #E9774F | #F3E4D3, #F7D3BA, #F2B08F, #EA9070, #F6C88A | #000000 to #0A1A33, flat |
| stops at | 0, 30%, 55%, 74%, 82% | same | same | — |
| `--water-1`, `--water-2` (near, far) | #123257, #0B1E3D | #1F1D1C, #0E0E0E | #8FBFCC, #4D8FA6 | #0A1A33, #000000 |
| the sun | #FFF3C4 → `--sky-5` | same | same | `--gold` disc |

The particle water's seven colours (`--water-deep`, `--water-sea`, `--water-coral`, `--water-gold`, `--water-foam`,
`--water-sand`, `--water-wet`) per set: Dusk #0B1E3D, #123257, #F28058, #F6C65B, #F0EAE1, #CEBEA9, #969FAE; Graphite
#0E0E0E, #1F1D1C, #F28058, #F6C65B, #EBE9E6, #BDBAB6, #989591; Sunrise #4D8FA6, #8FBFCC, #F28058, #EDB345, #FFFFFF,
#E8DED0, #8F8478; High contrast #000000, #0A1A33, #F28058, #FFD400, #FFFFFF, #CCCCCC, #8A8A8A.

The hero's heading and kicker must still meet step 21's test against every sky stop behind them (3:1 large, 4.5:1 the
kicker); in Sunrise the heading is ink on a light sky.

## Type

Barlow Condensed (600, 700, 800) and Barlow (400, 500, 600, 700) from `public/fonts/v1/`, as now. No new font.

| Use | Face | Size (phone / computer) | Other |
|---|---|---|---|
| Hero heading | Condensed 800, upper case | 60 / 132 px | line-height .9, letter-spacing .01em; its last line in `--hl` |
| Section heading (h2) | Condensed 800, upper case | 42 / 68 px | line-height .9 |
| Portal screen title | Condensed 800, upper case | 40 px | |
| Kicker | Condensed 700, upper case | 12 px | letter-spacing .16em, `--ink-3`, a 22 × 3 px `--coral` dash before it |
| Label, button, chip, tab | Condensed 700, upper case | 13–15 px | letter-spacing .08–.14em |
| Body | Barlow 400 | 15 px | line-height 1.55, `--ink-2` |
| Small | Barlow 400–500 | 13 px | |
| Numbers | Condensed 800 | by place | `font-variant-numeric: tabular-nums`, `--num` |

High contrast keeps `--text-size: 112.5%`.

## Shape and depth

| Part | Radius | Depth |
|---|---|---|
| Panel | 20 px | 0: a 1 px inset `--line` |
| Raised | 20 px | 2: `inset 0 1px 0` ink at 10%, `0 18px 34px -18px var(--shadow)`, `0 2px 6px -2px var(--shadow)` |
| Well | 18 px (16 in the portal) | −1: `inset 0 2px 6px rgba(0,0,0,.3)`, a 1 px inset `--line` |
| Media card | 18 px | 0, the photo or video full bleed, a glass pill for its caption |
| Sun button | 20–22 px, `corner-shape: squircle` where supported | 3 |
| Ledge and ink buttons | 10 px | a 3 px ledge |
| Glass buttons, chips, segmented tabs, glass fields | pill (999 px) | glass |
| Filled field | 12 px | inset 1 px `--line` |
| Toast | 20 px | glass |
| Alert or dialog | 24 px | glass, 14 px blur |

The section padding is 56 px 18 px on a phone and 96 px 64 px from 800 px wide; content is at most 1152 px wide.

## Motion (one voice: MK-04, springs and tokens)

| Token | Value | Use |
|---|---|---|
| `--spring` | `linear(0,.0267,.0922,.1793,.2757,.3733,.4668,.5531,.6304,.6982,.7565,.8058,.847,.8809,.9085,.9307,.9483,.9621,.9728,.981,.9872,.9918,.9951,.9975,.9991,1)` over **226 ms** | anything that moves or scales (damping 0.9, stiffness 700) |
| `--spring-fx` | `linear(0,.0576,.1805,.3211,.4555,.5733,.6714,.7504,.8125,.8604,.8968,.9242,.9446,.9597,.9708,.979,.9849,.9892,.9922,.9945,.9961,.9972,.998,.9986,1)` over **231 ms** | colour and opacity (damping 1.0, stiffness 1600) |

- No other curve anywhere (LAW-16). `--ease` and `--dur-sheet` become these.
- **Press**: scale .96 on `:active`, shown within 150 ms (LAW-17); the ledge button sinks 3 px instead.
- **The Sun button's sheen**: a light band crosses it every 5 s after a 1.2 s wait, transform only. Never under reduced
  motion or Motion off.
- **Reduced motion and Motion off** build no sheen, no countdown tick, no particle water and no springs (D3453): the
  first frame is the still.
- No flashing: nothing changes brightness more than three times a second (CAP-383).
