# Depth: colour and particles

## The rule

**Every colour that has a surface gets two near neighbours: a lit side and a shaded side.** The light comes from the top
left. The lit side is a little lighter and turns toward the sun; the shaded side is a little darker and turns toward the
sea. The colours the site already has do not change, and no word changes colour.

- D0151 (OKLCH palette system), D0178 (Colored shadows), P0166 (Objects are warm, backgrounds cool), P0161 (Equal steps of a
  display ramp are not equal steps for the eye): so the steps are made in `oklch()` and checked by contrast, never by eye alone.
- The turns: grounds and raised surfaces +21° and −24°; wells −27° and +18° (a well is lit from the other side); the sun
  +14° and −14°; gold +8° and −15°; the others between 18° and 21° each way.
- Graphite takes a quarter of the colour and Sunrise about half, so Graphite stays the quietest and Sunrise stays paper.
- **High contrast has none of this**: both neighbours are the colour itself.

## The values

New tokens in every set: each name below with `-lit` and `-shade` (`--surface-2-lit`, `--surface-2-shade`). They are values, not
`oklch(from …)`, so they work in every browser the site supports and a test can read them. Written as `oklch()` with the
role and the hex twin in a comment, like every colour token ([../../look.md](../../look.md), "The tokens").

### Dusk

| Token | Now | Lit side | Shaded side |
|---|---|---|---|
| `--bg` | `oklch(0.194 0.031 269.3)` #0F1423 | `oklch(0.229 0.046 290.3)` #1D1831 | `oklch(0.169 0.039 245.5)` #01101F |
| `--bg-alt` | `oklch(0.219 0.033 265.7)` #131A2A | `oklch(0.254 0.048 286.7)` #211F38 | `oklch(0.194 0.041 241.9)` #021625 |
| `--surface` | `oklch(0.237 0.03 267.3)` #181E2D | `oklch(0.272 0.045 288.3)` #26233C | `oklch(0.212 0.038 243.5)` #071A29 |
| `--surface-2` | `oklch(0.278 0.031 268.5)` #222838 | `oklch(0.313 0.046 289.5)` #302D47 | `oklch(0.253 0.039 244.7)` #112434 |
| `--well` | `oklch(0.166 0.024 268.4)` #0A0E19 | `oklch(0.18 0.037 241.8)` #021320 | `oklch(0.156 0.035 286.6)` #0B0A1A |
| `--coral` | `oklch(0.72 0.15 39.8)` #F28058 | `oklch(0.762 0.15 53.8)` #FA944C | `oklch(0.681 0.15 25.8)` #E66F67 |
| `--gold` | `oklch(0.849 0.135 84.9)` #F6C65B | `oklch(0.884 0.135 93.3)` #F7D767 | `oklch(0.814 0.135 69.5)` #FAB158 |
| `--ok` | `oklch(0.763 0.09 161.5)` #7CC4A0 | `oklch(0.798 0.09 143.3)` #9BCD98 | `oklch(0.714 0.09 181.1)` #5BB5A6 |
| `--tide` | `oklch(0.641 0.085 234.9)` #5595B9 | `oklch(0.683 0.085 213.9)` #53A7B9 | `oklch(0.592 0.085 254.5)` #5A80B0 |
| `--mauve` | `oklch(0.66 0.075 334.3)` #AF81A5 | `oklch(0.702 0.075 353.9)` #C58CA2 | `oklch(0.611 0.075 313.3)` #9476A4 |
| `--num` | `oklch(0.849 0.135 84.9)` #F6C65B | `oklch(0.884 0.135 93.3)` #F7D767 | `oklch(0.814 0.135 69.5)` #FAB158 |

### Graphite

| Token | Now | Lit side | Shaded side |
|---|---|---|---|
| `--bg` | `oklch(0.187 0 0)` #131313 | `oklch(0.213 0.009 71)` #1C1815 | `oklch(0.167 0.008 26.2)` #120D0D |
| `--bg-alt` | `oklch(0.206 0.002 17.3)` #181717 | `oklch(0.232 0.011 71)` #211D18 | `oklch(0.186 0.01 26.2)` #171111 |
| `--surface` | `oklch(0.223 0.002 17.3)` #1C1B1B | `oklch(0.249 0.011 71)` #25211C | `oklch(0.203 0.01 26.2)` #1B1514 |
| `--surface-2` | `oklch(0.27 0.003 48.6)` #282625 | `oklch(0.296 0.012 69.6)` #312C26 | `oklch(0.25 0.011 24.8)` #27201F |
| `--well` | `oklch(0.15 0 0)` #0B0B0B | `oklch(0.162 0.003 238.4)` #0D0E0F | `oklch(0.14 0.003 283.2)` #09090A |
| `--coral` | `oklch(0.72 0.15 39.8)` #F28058 | `oklch(0.762 0.15 53.8)` #FA944C | `oklch(0.681 0.15 25.8)` #E66F67 |
| `--gold` | `oklch(0.849 0.135 84.9)` #F6C65B | `oklch(0.884 0.135 93.3)` #F7D767 | `oklch(0.814 0.135 69.5)` #FAB158 |
| `--ok` | `oklch(0.757 0.072 162.8)` #86BFA3 | `oklch(0.792 0.072 144.6)` #9FC89F | `oklch(0.708 0.072 182.4)` #6BB0A4 |
| `--tide` | `oklch(0.66 0.055 230.3)` #6F99AE | `oklch(0.702 0.055 209.3)` #76A9B2 | `oklch(0.611 0.055 249.9)` #6A86A4 |
| `--mauve` | `oklch(0.639 0.036 333.9)` #9A8495 | `oklch(0.681 0.036 353.5)` #AB909A | `oklch(0.59 0.036 312.9)` #85778D |
| `--num` | `oklch(0.849 0.135 84.9)` #F6C65B | `oklch(0.884 0.135 93.3)` #F7D767 | `oklch(0.814 0.135 69.5)` #FAB158 |

### Sunrise

| Token | Now | Lit side | Shaded side |
|---|---|---|---|
| `--bg` | `oklch(0.955 0.012 75.4)` #F5EFE7 | `oklch(0.975 0.02 84)` #FDF6E8 | `oklch(0.949 0.017 51.6)` #F8EBE4 |
| `--bg-alt` | `oklch(0.931 0.017 76.1)` #EFE7DC | `oklch(0.951 0.025 84)` #F7EEDC | `oklch(0.925 0.022 52.3)` #F3E3D9 |
| `--surface` | `oklch(0.986 0.007 80.7)` #FDFAF5 | `oklch(0.995 0.005 84)` #FFFDFA | `oklch(0.98 0.012 56.9)` #FFF7F1 |
| `--surface-2` | `oklch(0.925 0.018 78.2)` #EDE5D9 | `oklch(0.945 0.026 84)` #F5ECDA | `oklch(0.919 0.023 54.4)` #F1E1D6 |
| `--well` | `oklch(0.905 0.022 76.5)` #E8DED0 | `oklch(0.919 0.029 49.9)` #F5DFD4 | `oklch(0.907 0.028 82)` #EADFCC |
| `--coral` | `oklch(0.72 0.15 39.8)` #F28058 | `oklch(0.762 0.15 53.8)` #FA944C | `oklch(0.681 0.15 25.8)` #E66F67 |
| `--gold` | `oklch(0.801 0.14 80)` #EDB345 | `oklch(0.836 0.14 88.4)` #EFC450 | `oklch(0.766 0.14 64.6)` #F09E47 |
| `--ok` | `oklch(0.48 0.09 160.1)` #256D4C | `oklch(0.515 0.09 141.9)` #487443 | `oklch(0.431 0.079 179.7)` #005E51 |
| `--tide` | `oklch(0.501 0.09 231.9)` #1E6C8E | `oklch(0.543 0.09 210.9)` #137D8D | `oklch(0.452 0.09 251.5)` #2C5886 |
| `--mauve` | `oklch(0.55 0.089 335.4)` #925D86 | `oklch(0.592 0.089 355)` #A86780 | `oklch(0.501 0.089 314.4)` #765387 |
| `--num` | `oklch(0.52 0.155 38.2)` #AF3F17 | `oklch(0.555 0.154 46.6)` #B84F01 | `oklch(0.485 0.155 22.8)` #A52E33 |

Sunrise's lit grounds first turned 21° to 24° toward the sun, as the others do, and on a screen its lit corner read
slightly green. Step 46 gave `--surface-2-lit`, `--surface-lit`, `--bg-lit` and `--bg-alt-lit` the hue 84 and `--well-shade`
82, the numbers above.

`--num` joined the table in step 45: a big number lies between its neighbours ("Where each goes"), and in Sunrise a
number is not the gold. It turns as gold does; in Dusk and Graphite it is gold's own pair.

Checked on December 22, 2026: ink, ink 2, ink 3, the sun as text, gold as text, success and error meet 4.5:1 on both
sides of all five grounds in the three sets, with one exception that is there today: Sunrise's sun as text in a well reads
4.45:1 now and 4.49:1 with this, so in a Sunrise well it stays for words of 24 px and up. And
the words on the sun and on gold meet 4.5:1 on both sides of each. Step 45 turns this check into a test.

## Where each goes

| Part | Fill | Edge |
|---|---|---|
| Raised card | 152°, lit → the colour at 42% → shade | 1 px of gold at 34% on top, mauve at 21% at the left, tide at 24% at the foot |
| Well | 160°, shade → lit | An inner shadow, 1 px of tide at 33% at the foot |
| Sun button | 168°, lit → the colour at 46% → shade | A cream line on top, the lip in the sun's shade, darker by .2 |
| Big number | 170°, `--num` between its neighbours, clipped to the text | The plain `--num` where text clipping is not supported, and in forced colours |
| Drop shadow | The ground's hue, turned 20°, at lightness .1 | Never grey or black |

A panel keeps its flat fill: it is the ground the raised parts stand on. Tables, photos and video are never tinted.

## The evening's ground (the home page, step 46)

Seven stops down the page. **Each section has one flat ground, its own stop, and the change from one stop to the next
happens in the space between sections**, where there are no words. (This file first said that a section starts on one stop
and ends on the next. Step 45's quiet patch changed that: words on the bare ground lay 91% of one flat colour under
themselves, and on a ground that changes behind them every patch would show as a stain.) So there is no seam, and the
alternate band (`--bg-alt`) is no longer needed on the home page. The colours are part of the page, not of the screen: they
scroll with it. Which section stands on which stop: `lib/site/evening.js`, and [step-46.md](step-46.md).

| Token | Where | Dusk | Graphite | Sunrise |
|---|---|---|---|---|
| `--eve-0` | Under the hero: the afterglow | `oklch(.3 .062 330)` | `oklch(.262 .014 40)` | `oklch(.936 .032 48)` |
| `--eve-1` | The first section after it | `oklch(.27 .058 308)` | `oklch(.24 .011 48)` | `oklch(.944 .024 66)` |
| `--eve-2` | Dusk going | `oklch(.232 .048 287)` | `oklch(.212 .006 60)` | `oklch(.955 .012 75.4)` |
| `--eve-3` | Night, the set's own ground | `oklch(.194 .031 269.3)` | `oklch(.187 0 0)` | `oklch(.968 .012 96)` |
| `--eve-4` | The deepest | `oklch(.172 .036 248)` | `oklch(.166 .004 250)` | `oklch(.958 .014 110)` |
| `--eve-5` | Before dawn | `oklch(.215 .046 265)` | `oklch(.205 .006 60)` | `oklch(.95 .02 82)` |
| `--eve-6` | The foot: first light | `oklch(.3 .06 345)` | `oklch(.262 .015 46)` | `oklch(.936 .036 54)` |

High contrast: all seven are `--bg`.

Every colour a word may have meets 4.5:1 on all seven, in every set, and a control's border and the focus ring 3:1, but for
the plain border on Dusk's two ends (2.87:1), where a field is known by its own fill (`test/site-themes.test.js`).

**This is where the site differs from the board.** The board draws one bright coral horizon that stays on the screen, and
headings pass over it. On the site no word may meet that band, so the bright sky stays in the hero, and what follows is
its afterglow.

## The particles

The hero's own field (`public/shore.js`) gets a fourth scene, **drift**: fine points that follow the tide pattern's lines
behind the whole page. V0236 (Two-pixel dust field), D1865 (Particle systems), D3077 (Shader-hash deterministic seeding),
LAW-53 (natural-looking density is shaped by an exponent).

- **How many**: 240,000 on a computer, 60,000 on a phone, through the stepper the hero already uses. Sizes are 1 to 3.3 px
  by a power of 2.6, so nearly all are the smallest.
- **How strong**: alpha .10 to .72 by size, times .22 to 1.17 by how near a point is to a tide line, times .55 (`--drift`;
  step 45: .45 in Graphite). Under words the field may lower a word's contrast by no more than .3 (measured on the drawn
  page, not on the tokens): at that strength it would take up to 1.9 from a heading, so step 45 lays a quiet patch of the
  ground under the words, and the most any word loses is about .2.
- **Colour**: between `--water-coral` and `--tide`, each point turned a little either way.
- **Slow**: a point crosses the screen in two minutes or more. A touch on bare ground sends one ripple through the field.
- **One field at a time.** The drift starts when the hero has left the screen, and the hero's field stops then. With the tab
  hidden, a window open or the page still for 20 seconds, nothing is drawn.
- **A still picture of it**, `public/look/drift.webp` (a tile of 512 px, at most 20 KB, used as a mask like step 28's `tide.svg`, which it replaced), is
  what shows with reduced motion, Motion off, no WebGL, on a phone that saves data, and everywhere in the portal. Particle
  water off: neither.
