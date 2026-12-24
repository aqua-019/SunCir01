# The look

0.6 brought both layers into one new look, designed first as mock-ups ([design/0.6/](design/0.6/README.md)) and built
in steps 28 to 36 ([roadmap.md](roadmap.md)). It is built: step 36 closed 0.6 on December 21, 2026. This file says what
the look is made of, where its code is and which step changed what. The values themselves are in
[design/0.6/tokens.md](design/0.6/tokens.md), which is binding: this file names them and says where they live.

Step 28 laid the foundation: the four colour sets, a pattern on every ground (from step 45 the particles), and the kit (`public/look.css` and
`public/look.js`), one set of components for both layers. It applied the new colours, ground, pattern, type and motion
tokens everywhere, and changed no section's shape: steps 29 to 35 restyled the parts with the kit, and step 36 walked
the coverage map, closed what the walk found ("Parts and their owners", below) and made the design pack's ASSERT lines
into checks that measure the look on every view ([testing.md](testing.md), "The ASSERT checks"). The names step 28
kept from Start Line as aliases are gone, and each colour token carries its role and its twin in a comment ("The
tokens", below). The kit's folds (what each step wrote under "For the kit" in its applied file) wait for 0.8
([roadmap.md](roadmap.md)).

## The colour sets

Four sets, the same on the public site and the portal. The site's set is the team's choice, published with the site
document (`theme.id`, Editor Mode's Look group); the portal's is each person's own, on their browser (below).

| Set | id | Line | File |
|---|---|---|---|
| Dusk (the default) | `dusk` | Night navy and sand, with the sunset accent: the Start Line colours, carried on. | none: it is the pages' own `:root` |
| Graphite | `graphite` | Black and warm grey, with the sunset accent: the quietest. | `public/themes/graphite.css` |
| Sunrise | `sunrise` | Light sand and clay, with the sunset accent: for daytime and bright screens. | `public/themes/sunrise.css` |
| High contrast | `high-contrast` | Black, white and gold, larger type and solid controls: the most readable. | `public/themes/high-contrast.css` |

- **Dusk is the base.** The same `:root` block, in `oklch()` with each colour's role and twin in a comment, opens
  `site/templates/home.html`'s style, `public/gallery/gallery.css`, `public/pay/pay.css` and `public/admin/admin.css`
  (there as `:where(:root)`, so a set linked before it still wins). `test/site-themes.test.js` keeps the four equal.
- **A set's file** is one `:root` rule that sets every token Dusk sets, and nothing else: no other selector, no `var()`,
  `url()` or `!important`; colours as `oklch()` with the role and the twin in a comment; the fonts as Dusk's. The
  renderer links it last in `<head>` on the three public pages (a same-origin stylesheet: the pay page's CSP has no
  `'unsafe-inline'`) and writes the set's `theme-color` (its ground). Dusk has no file and no link.
- `lib/site/themes.js` holds each set's id, name, line, five swatches (ground, raised, ink, sun, and gold or, in Sunrise,
  sun as text), theme-color and stylesheet; `public/admin/set.js` holds the same list for the portal, and a test keeps
  the two equal.
- **High contrast** keeps 0.3's promises: 112.5% type (`--text-size`), every link underlined (`--link-deco`), a 4 px
  focus ring (`--focus-w`), the footer in one column and the segmented rows wrapping below 360 px. No particles
  (`--drift` is 0), no blur, no fringe, no shine (`--glass-fx: 0`): controls are solid `#111111` with a 1 px
  white border (`--glass-edge`). No shadow: `--shadow` is transparent, so every drop built from it draws nothing, and a
  drop in another colour (the Sun button's coral glow, the white knobs' drops) is drawn at `--glass-fx`, so it is nothing
  here and as before in the other sets. `test/look.test.js` allows no other blurred drop.
- Blue Hour and Low Tide retired with schema 6 (a document that chose either comes up as Dusk). Start Line's colours
  are Dusk's: a document that chose Start Line comes up as Dusk.

## The tokens

Each set sets the colour roles of [tokens.md](design/0.6/tokens.md) under its site token names: the grounds (`--bg`,
`--bg-alt`, `--surface`, `--surface-2`, `--well`, `--field`), lines (`--line`, `--neutral`, `--line-strong`), ink
(`--ink`, `--ink-2`, `--ink-3`), the accent and its partners (`--coral`, `--on-coral`, `--coral-text`, `--gold`,
`--on-gold`, `--hl`, `--num`), the other hues (`--tide`, `--mauve`, `--ok`, `--err`, `--focus`), the paper of the
printed pass (`--paper`, `--on-paper`), glass (`--glass`, `--glass-p`, `--glass-solid`, `--glass-rim`,
`--glass-hi`, `--glass-fx`, `--glass-edge`, `--shadow`), the particles' strength (`--drift`, a number), the sky and the water (`--sky-1` to
`--sky-5`, `--sun-1`, `--water-1`,
`--water-2` and the particle water's seven `--water-*`, which stay hex: `shore.js` and the event art in `ui.js` read
them; from step 30 `shore.js` reads them again once the page has loaded and when a stylesheet is added), and type
and layout (`--font-d`, `--font-b`, `--text-size`, `--focus-w`, `--link-deco`,
`--foot-narrow`, `--scheme`, the page's `color-scheme`).

`--gold` is a fill (a badge, a border, a bar), never the colour of words: in Sunrise it is too light to read on the
light grounds. Gold words take `--hl` and big numbers `--num`, which are Sunrise's darker accent and the gold in the other
sets. The pay page's total is `--num` from step 28, as axe found it in gold on Sunrise's card.

`--coral`, the sun, is for fills with their own words on them (the Sun button, a coral banner), never the only sign of
a state. A line, mark or icon that is the only sign of a state (the chosen tab's line, a current place, an "on" mark)
uses `--coral-text`: in Sunrise `--coral` is about 2.1 to 2.5:1 on the light grounds and `--coral-text` 4.7 to 5.7:1;
in the other three sets they are the same colour. The underline tabs' chosen line is `--coral-text` from step 28: beside
it, the chosen tab's ink against the others' `--ink-3` is 2.79:1 in Sunrise, so the line is what shows the state.
`test/site-themes.test.js` holds `--coral-text` at 3:1 on every ground in every set, and `test/look.test.js` allows no
`--coral` line, border, outline or icon on a chosen state.

**The lit side and the shaded side** (step 45). A colour that has a surface has two near neighbours: `-lit`, a little
lighter and turned toward the sun, and `-shade`, a little darker and turned toward the sea. The light comes from the top
left. Eleven colours have them: the grounds and surfaces (`--bg`, `--bg-alt`, `--surface`, `--surface-2`, `--well`), the
sun and gold (`--coral`, `--gold`), `--ok`, `--tide` and `--mauve`, and the big numbers' `--num`, which in Sunrise is not
the gold. The values are [design/0.8/depth.md](design/0.8/depth.md)'s, written out in every set, so any browser draws them
and a test reads them. In High contrast both are the colour itself, so everything drawn from them is flat there with no
rule of its own. `test/site-themes.test.js` holds every word's colour at 4.5:1 on both sides of every ground, the words on
the sun and on gold on both sides of each, and the numbers and the focus ring at 3:1. Two things it knows by name:

- Sunrise's sun as text in a well (4.45:1 on the flat well, 4.49:1 on its shaded side) is for words of 24 px and up.
- A control's border on a raised card's lit corner is 2.70:1 in Dusk and 2.77:1 in Graphite. There the border shows the
  control against its own fill (`--field`, 3:1 or more).

**Where they go** (step 45): once each, in `look.css`'s `:root`, and a part takes the token. A fill ends in the colour
itself, so it is one value for `background`, and High contrast shows that colour alone.

| Fill | Angle, from → to | On |
|---|---|---|
| `--fill-raised` | 152°, lit → the colour at 42% → shade | `lk-raised`; the raised body of a window, a menu, a tooltip, an open row; the Ledge button; a filter chip |
| `--fill-well` | 160°, shade → lit | `lk-well`, and every part drawn as a well |
| `--fill-sun` | 168°, lit → the colour at 46% → shade | The Sun button, the score bar and every meter in the sun, the winner's step, the form's rail, the Coral banner |
| `--fill-gold`, `--fill-tide` | The same, in gold and in the tide | Count chips, tags, the Gold banner; a bar or meter in the tide |
| `--fill-num` | 170°, `--num` between its sides | A big number (`lk-num`, `lk-stat`, `lk-figure`), clipped to its digits |

A status chip takes 22% of its colour's two sides; a slider's fill goes from the shaded side to the lit one. The edges are
in `--depth-raised` (gold at 34% on top, mauve at 21% at the left, tide at 24% at the foot) and `--depth-well` (an inner
shadow, tide at 33% at the foot), 1 px each, and none in High contrast (`--lit-edge`), where a well keeps its hairline. The
Sun has a cream line on top and a 5 px lip in its shaded side's colour, darker by .2; in the 40 px size the lip is 3 px,
inside the fill. The Ledge has a 3 px lip, the well's shaded side darkened by 18%. A press goes down onto them ("The press"). A big number is clipped only where the browser clips a fill to text, on a screen, with no forced
colours; its `color` stays `--num`, which is what shows everywhere else. A number that takes another colour (checked in is
green, Today's numbers are ink) also takes `background:none;-webkit-text-fill-color:currentColor`, or the fill hides it.

**What stays flat, and why**: a panel (it is the ground the raised parts stand on), and what is drawn as one (a note, a
tip, Editor Mode's items); a menu's rows (they lie on
the menu's own fill); a table and its open rows; a photo, a video and the place one is loading into; the printed pass
and the emails; a field, a checkbox, a radio and a switch (small controls whose colour changes on the spring, which a
gradient cannot do); a chosen segment (ink is a word's colour and has no sides); an error's red, which
has none either; a rule, a dot or a dash under 5 px; the numbers screen's charts (SVG, whose bars are read against each
other).

`public/look.css` adds what is the same in every set, in its `:root`:

- **Motion**: `--spring` (what moves or scales, 226 ms) and `--spring-fx` (colour and opacity, 231 ms), as `linear()`
  curves, with `--spring-t` and `--spring-fx-t` for their lengths; under `@supports not` `linear()` both fall back to
  one plain curve. Start Line's `--ease` and `--dur-sheet` are gone: every transition uses a spring.
- **Shape, depth, type and spacing**: one scale each ("The scales", below).
- **Glass**: `--glass-blur`, `--glass-blur-lg`, `--glass-depth`, `--glass-shine`, built from the set's glass tokens.

### The scales

One scale each, from step 44. A new rule takes a token; a new token needs a reason here and its number in
`test/look-scale.test.js`, which counts what every stylesheet writes and fails when a count grows.

**Text.** Twelve sizes in rem, so High contrast's larger type grows them, and two that follow the window, `--fs-hero`
and `--fs-h2`. A page's own plain text is 1 rem, the browser's 16 px, and so is the door's search field: under 16 px an
iPhone zooms the page in on what is being typed, and that field is typed into all evening.

| Token | px | For |
|---|---|---|
| `--fs-micro` | 11 | the words in a small chip, a count, the bottom bar's places |
| `--fs-kicker` | 12 | a kicker, a table's head |
| `--fs-small` | 13 | a hint, what a list says under a name |
| `--fs-label` | 14 | a label, a segment |
| `--fs-body` | 15 | a button's words, a field's, a paragraph in a panel |
| `--fs-lead` | 18 | a paragraph that opens a section, an alert's heading |
| `--fs-name` | 20 | a name in a row: an event, a person, a screen in the bar |
| `--fs-part` | 23 | a part's heading inside a panel or a window |
| `--fs-head` | 27 | a window's heading, a panel's |
| `--fs-num` | 30 | a number in a well |
| `--fs-figure` | 33 | a result, an amount to pay |
| `--fs-title` | 40 | a screen's title |

**Corners.** Ten: `--r-tick` 3 (a short line, a chart's key), `--r-small` 7 (a checkbox, a thumbnail), `--r-ledge`
10, `--r-field` 12, `--r-box` 15 (a box inside a panel: its corner follows the panel's), `--r-well` and `--r-media` 18,
`--r-panel`, `--r-raised` and `--r-toast` 20, `--r-sun` 22, `--r-alert` 24 and `--r-pill`.

**Depth.** Eleven: `--depth-panel`, `--depth-raised`, `--depth-well`, `--glass-depth`; `--depth-sun` and `--depth-ledge`,
the two buttons' own, tokens from step 45 so that a hover adds its light (`--light`) to them and changes nothing else; and
five that are a shape and take their colour after them: `--hair` (a 1 px line inside the edge), `--ring` (2 px: chosen,
or wrong), `--edge` (a 4 px rule at the start, a note's), `--lift` (what a chosen segment stands on) and `--soft` (the edge of the quiet patch under words, step 45). A switch's
knob and a window each have a shadow of their own, written once in the kit. A drop is `--shadow`: the ground's
hue turned 20° at lightness .1 (step 45), never grey, and transparent in High contrast.

**Spacing.** Tokens on a 4 px grid: `--s-1` 4, `--s-2` 8, `--s-3` 12, `--s-4` 16, `--s-5` 20, `--s-6` 24, `--s-7` 28,
`--s-8` 32, `--s-10` 40 and `--s-12` 48. A gap in rem (`1rem`) is one that grows with High contrast's larger type, and
stays in rem. Between the steps the half steps 2, 6, 10, 14, 18 and 22 px stay, written as they are, inside a control
or between a label and what it names. A gap down the page that was more than half a pixel from
the grid when step 44 came keeps its value (`.8rem`, `9px`), because such moves add up on a long page. A new gap takes a
token. Three more are the parts' own: `--s-part` 26 (over a part of a screen), `--s-foot` 56 (under the last thing on a
page) and `--s-icon` 44 (an icon's room inside a field).

**What is not on them**: a number shown once at 36, 44, 46 or 64 px (the podium, the countdown, a total); a heading that
follows the window with a `clamp()` of its own; the chart's words, in px in its SVG; and a photo's corner in the viewer,
its own plus the room around it.

**A role and a twin beside each colour.** After each colour token's value comes a comment, `/* <role> · <twin> */`.
The role is the token's role name, the same in every set: the Role column of [tokens.md](design/0.6/tokens.md), or,
for a token that table does not list, the plain name of what it colours. The twin is the same colour written the
other way: the hex of a colour written as `oklch()`, and the `oklch()` of one that is not. A comment after a custom
property's value is no part of the value, so no value changed and the scripts that read a token still get the colour
alone. This is how ASSERT 3 of the design pack (every colour token as `oklch()` with a role name) is met, by Aqua's
ruling of December 22, 2026 ([design/0.6/folds.md](design/0.6/folds.md)). `test/look-tokens.test.js` holds the
comments.

What every Start Line token became is in [design/0.6/applied/step-28.md](design/0.6/applied/step-28.md). The 22 names
it kept as aliases in `look.css`'s `:root` went in step 36. Ten were read (`--navy`, `--on-navy`, `--tag-bg`,
`--tag-ink`, `--ink-hi`, `--deep`, `--sea`, `--cream`, `--scrim` and `--photo-fade`), and each use is now the alias's
own definition, written out (`--navy` is `var(--gold)`; `--sea` is the tide mixed into the surface, 34%). Twelve had
no reader. Nine set tokens went with them: seven nothing read (`--on-paper-2`, `--sky-hold`, `--sky-hold-from`,
`--sky-hold-to`, `--sun-2`, `--sun-3`, `--sun-glow`), and `--r` and `--r-btn`, 0 in every set, whose uses are now a
literal 0. No rule was added, removed or reordered, and no pixel changed. `test/site-themes.test.js` keeps the 31
names out of every stylesheet, browser script and template.

## The particles (the ground)

From step 45 the ground of every page is fine points that follow the tide's lines, in place of step 28's tile of
strokes, which nobody could see. The design is [design/0.8/depth.md](design/0.8/depth.md), "The particles". There are two
drawings of it, from the same numbers (`DRIFT` in `public/shore.js`):

| | The drift | The still picture |
|---|---|---|
| What | A fourth scene of the hero's field: 240,000 points on a computer, 60,000 on a phone, each placed from its index by the shader | `public/look/drift.webp`, a 512 px tile of 19 KB used as a mask, made by `node scripts/drift-tile.mjs` |
| Where | One fixed canvas, `#drift`, behind the home page, the gallery and the pay page, made by `shore.js` when its turn first comes and the page is idle: on the gallery after the first photo, on the pay page after the sign-up | `body::before` on every page, and a layer of its own in each `lk-ground` pane |
| When | Motion on | Until the drift's first frame, and wherever it does not run: reduced motion, Motion off, no WebGL, `prefers-reduced-data` or the browser's own data saver, a phone that cannot keep up, and the whole portal |
| Colour | Each point between `--water-coral` and `--tide`, read again when a set's stylesheet comes in | The same two, as a gradient under the mask |

```css
body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;opacity:var(--drift);
 background:linear-gradient(142deg,var(--water-coral),var(--tide));
 mask:url(/look/drift.webp) 0 0/512px 512px repeat}
```

- **How strong**: `--drift`, a number each set gives: .55 in Dusk and Sunrise, .45 in Graphite, whose ground has no hue to
  soften the points, and 0 in High contrast, where nothing is drawn, moving or still.
- **One field at a time.** `SCShore.field()` is the one rule for the hero's field and the drift: the hero's while the hero
  is on the screen, the drift after it, and none while the visitor paused them, the tab is hidden, a window is open or the
  page has been still for 20 seconds. Moving, touching or typing starts it again, and a field that rests leaves its last
  frame on the screen. Pause (the glass button on the hero) stops both and is kept for the visit (`sessionStorage`, `sc-water`).
- **It steps down** as the hero's does (half the points, then a pixel ratio of 1) and then has a third step: it stops for
  good, its canvas goes, and the still picture is back.
- **A ripple** from a touch on bare ground, one a touch. A control, a photo or anything with a fill of its own never
  makes one.
- **Nothing bright passes behind words.** Words on the bare ground lay a patch of that ground under themselves, 91%
  strong with a soft edge (`--quiet`, `--soft`), so the field fades out around them. It is one rule with no weight in
  `look.css` ("ground"), over the headings, paragraphs, labels, tables and the kit's bare rows. **A part with a fill of its
  own sets `--quiet:transparent;--quiet-w:auto`** beside its fill, or the patch would lie on it as a stain: the kit's parts do in
  `look.css` and `admin/kit.css`, the rest in their own stylesheets. depth.md allows a word to lose .3 of its contrast to
  the field; `e2e/look/field.spec.js` measures it on the drawn pages (the most any word loses is about .2), and the ASSERT
  loop finds a bare word with no patch, and a patch on a fill, on every view. A pane that is the ground on a phone and a
  panel on a computer (`lk-ground`: the preview, the help, the email composer) turns the patch off where it is a panel.
  A heading's patch is as wide as its words (`--quiet-w`): as wide as its column it was a strip with no points in it. A
  part with a rule or a fill as wide as its column keeps its width. **A patch's edge reaches 12 px**: in running text it lies
  under every word, but an item of a grid or a row is painted whole, after the item before it. Where two stand closer,
  the second cuts its edge off at the top (`clip-path:inset(0 -12px -12px)`: the podium's points, the portal colours' note).
- **A section with a ground of its own lies under the field** (step 46). It carries `lk-eve` and two stops of the evening:
  `--eve`, its own, and `--eve-up`, the one above it. Its first child, `<i class="lk-band" aria-hidden="true"></i>`, one layer
  below the field, is that ground: flat behind the words, and blended from the stop above across the section's top padding
  (`--sec-t`). `--ground` is the colour under a word, wherever it stands (the page's, a pane's or a section's), and
  `--quiet` follows it, so no patch shows. The ASSERT loop checks on every view that a patch is its ground's colour and that
  no word stands on a blend. (A pseudo-element of the section would do the same and take the contrast reading from axe,
  which gives up on one that is positioned, and on a gradient.) The home page's sections and footer are such parts: "The
  evening", below. A pane that covers the page (Editor Mode's panes, a portal sheet) carries `lk-ground`, and has the still
  picture as its own layer, clipped to it.
- It takes no pointer event, is `aria-hidden`, is not printed, and is never inside a photo, a video, a table or a window
  (those are opaque, above it).
- **Particle water off** (Editor Mode, Look): `shore.js` is on no page and `data-water="off"` on `<html>` takes the still
  picture away too. The switch is the public site's; the portal keeps its still ground.

## The evening

The home page's ground goes from the afterglow under the hero, through the night, to first light at the foot (step 46):
seven stops, `--eve-0` to `--eve-6`, in every set, with [design/0.8/depth.md](design/0.8/depth.md)'s values; in High contrast
all seven are the ground. The renderer gives each section its stop from its place in the team's own order
(`lib/site/evening.js`), so a section moved, hidden or added leaves no seam. Fewer than seven grounds spread over the stops;
with more, the middle ones repeat, so the night is longer. A section that some visitors do not have (on phones only, on
computers only, the podcast before it has an episode) takes the ground of the section above it. The coral horizon stays in
the hero: no word meets a bright band. The fade behind the dock follows the section under it (`home.js`), the page's
`theme-color` is the first stop, and past the page's two ends the browser shows the first stop and the last.

## Glass

The material for controls only (README, "The rules"). One recipe: the set's tint (`--glass`), a 3 px blur with
saturation, a top rim, a warm and a cool fringe, a soft drop and a specular layer in `::after`. Sheets, alerts and
dialogs blur 14 px. In the portal the tint is 4 points stronger: `admin.css` sets `--glass: var(--glass-p)` on its
body. With no `backdrop-filter`, or under `prefers-reduced-transparency`, the tint goes to 92% (`--glass-solid`) and the
blur goes. High contrast sets `--glass-fx: 0`, which takes the blur, the fringe and the shine away, and its `--glass` is
solid.

Every rule that blurs what is behind it has its answer for those two cases in its own stylesheet, after the rule and
naming each of the rule's selectors: under `@supports not ((backdrop-filter:blur(1px)) or
(-webkit-backdrop-filter:blur(1px)))` the tint goes in, and under `@media (prefers-reduced-transparency:reduce)` the
tint goes in and the blur comes off, in both spellings. An answer that comes before its rule, or names a less exact
selector, loses to it, and the blur stays: that is how six rules still blurred until step 36 (its row in "Parts and
their owners", below). A curtain that blurs, the phone menu's `::backdrop`, is not glass: its answer is 92% of the
set's well. `test/reduced-transparency.test.js` holds all of this in every stylesheet under `public/` (the packages in
`vendor/` apart) and in every page template: a rule that blurs with no answer after it, selector for selector, fails
there. One journey (`look.spec.js`) asks Chromium for reduced transparency through its DevTools protocol, for
Playwright's `emulateMedia` has no setting for it, and checks that nothing blurs on the home page with its menu open,
nor in the portal.

No class puts glass on a panel, a card, a table, a list or a block of text, and none is to be added (`test/look.test.js`
checks which classes carry it).

**What may be glass** is the list `GLASS` in `e2e/look/verdicts.js`: the kit's glass classes, and the same things under
a part's own class (the map's buttons and a photo's caption among them), each row with what it is and why. On every view
ASSERT 1 reports any other element that blurs what is behind it, and a panel, a card, a table or a list that does,
whatever the list says. A new glass control needs a row there with its reason, or ASSERT 1 reports it. The row also
says which layer the control belongs to for ASSERT 6, which counts layers and not elements: a bar or dock is one, a
window or sheet is one with all it holds, a toast is one, and the page's own glass controls, all together, are one.
Three at most are drawn at once. The water's Pause on the home page, an icon button, belongs to the page's own glass.

**Behind a window, glass is solid** (step 44). While a modal window is open, or one of Editor Mode's sheets, the glass
behind it takes the 92% tint and no blur: it lies under the scrim, where a blur says nothing. So the window, a toast
and what the page holds are never more than three layers. One rule in `look.css` (the windows part) names the
controls; what is inside the window keeps its own recipe. The head of Editor Mode's help is opaque: it is a panel's
head, not a control.

## Motion

One voice: the two springs, and nothing else. The Sun button's sheen crosses it every 5 s (a button's only: from step 30
it is `.lk-sun:where(.lk-btn)::after`, so a Sun status chip has none). Toasts and alerts arrive, sheets rise. What the
drawings ask for: [design/0.8/motion.md](design/0.8/motion.md).

### The press (step 47)

| Control | Pressed |
|---|---|
| Sun, Ledge | Goes down onto its lip, 5 px and 3 px |
| Clear glass | Scales to .96 |
| Every other control: an icon button, a segment, a tab, a chip, a checkbox, a radio, a row, a link | Scales to .96, or its fill or its line answers |
| The three ranks | Light spreads from the point touched (`--x`, `--y`); none in High contrast |
| A segmented row | Its chip stretches over both places, .86 as tall, and settles in the new one |
| A switch | Its knob is the small sun: down at the left when off, up and lit at the right when on |
| A number that changes | Its digits roll, each only if it changed (`SCLOOK.roll`) |

One listener for each page, in `look.js`, puts the class `lk-down` on the control under a finger, a pointer or the key
(Enter, Space) while it is down; the CSS does the rest, so a new control needs no script. It is a class and not `:active`,
because `:active` stays on while a finger scrolls the page. A press that turns into a scroll, or leaves the control, comes
back up and does nothing. A control that is disabled or busy (`disabled`, `aria-disabled`, `aria-busy`) does not go down. A
short tap is shown for 90 ms. ASSERT 17 presses every control of every view and reports one that shows nothing, one that
is off and goes down, and one that stays down.

### The hold (step 47)

What moves money by hand is held, not tapped: `lk-hold` with `SCLOOK.hold`. The fill crosses the button in 0.9 seconds;
let go early, slide off or scroll, and it goes back and nothing happens. A finger, a mouse, a pen, Enter and Space all hold
the same way. A screen reader's click has no length, so it opens the kit's alert with the same words, Cancel first. Under
reduced motion and with Motion off the fill goes in four steps. In the portal it is `SCDOM.hold(button, words, done)`, and
the question's words come from one place, so the alert and the button say the same. "Paid, check in" at the door is the one
exception: a tap for each method, with Undo beside it, because a queue is waiting there.

### Page changes (step 47)

`SCLOOK.change(kind, update)` draws a change of place with the browser's own view transitions. `update` changes the page,
the focus included, before the picture moves.

| Change | Drawn | In |
|---|---|---|
| Between the portal's five places | A chevron edge crosses, in the direction of the bar, .46 s | `admin/admin.css`, "part: change" |
| Between the parts of an event, its door among them | The content fades through, .12 s | the same |

Never two at once: a second change or any press ends the one under way, and the press lands on what is under the picture.
Nothing is drawn under reduced motion, with Motion off, in a browser without view transitions, or for a swipe back that the
browser has drawn itself. **The 150 ms rule**: the first frame comes within 150 ms of the press on the slow profile, or the
change is a cut. An event's card growing into its sheet and the sun's disc between the public pages did not pass and are not
in the site ([design/0.8/step-47.md](design/0.8/step-47.md) has the numbers).

### Still

Under `prefers-reduced-motion` or the site's Motion off switch (`data-motion="off"` on `<html>`), `ui.css` stops every
animation and transition, and `look.css` does not draw the sheen at all, so the Sun button has no animation
(`getAnimations()` is empty: a journey checks it). The first frame is what ships.

ASSERT 7 reads every transition and animation a view computes, and allows the two springs and three exceptions, each by
name and only as it is written (`e2e/look/verdicts.js`):

| Allowed | Where | Why |
|---|---|---|
| `lk-sheen`, linear (`SHEEN`) | The light that crosses the Sun button | It is a glint, not a move |
| `lk-turn`, linear (`TURN`, step 44) | A busy button's ring | A constant turn is how "working" looks. It stops when the answer comes, and is a still ring under reduced motion and with Motion off |
| `radioWave`, in steps (`WAVES`, step 44) | The radio's wave bars | They are drawn while a set plays, and stop with it |

A change of no length has no curve (step 44): the bottom bar's `visibility` waits for the spring and then changes at
once, `0s step-end`. ASSERT 14, that nothing runs for ever, allows the same three. ASSERT 8 finds no animation and no sheen under reduced
motion or Motion off, and the water drawing its still frame and no frame after it.

## The kit

Every component of README's table, in `public/look.css` (linked after the fonts and before `ui.css` on `/`, `/gallery`,
`/pay` and `/admin`), `public/admin/kit.css` (the portal alone, straight after `look.css`: "The kit's two files",
below) and `public/look.js` (deferred, before the page's own script). Every class starts `lk-`, so the kit
touches nothing until a step puts a class on it. Sizes: `lk-32`, `lk-40`, `lk-48` (buttons; 44 px is the public default)
and `lk-40` (segmented rows; 32 is the default). A switch is 28 px. Step 43 took out what only the kit page showed: the
64 px button, the 28 px row, the 22 and 36 px switches, a toast's title and four classes for text.
Anything under 44 px still takes a 44 px touch: a pseudo-element on the control, never a bigger box. A tab
narrower than 44 px takes its touch from the gap at each side (step 36).
A row of 32 px buttons that may wrap keeps 12 px between its lines, so each has its 44 px (step 44), and so do the
lines of a segmented row that wraps; a dock's own links are 44 px tall and wide.

| Component | Class, one example |
|---|---|
| Sun button (the one accent fill) | `<button class="lk-btn lk-sun">Register</button>` |
| Clear glass button (over the sky, a photo or the particles; the lesser of two, as Cancel beside a Ledge) | `<button class="lk-btn lk-clear lk-40">Filter</button>` |
| Ledge button (everything else; at 48 px a section's main action where the Sun is in view) | `<button class="lk-btn lk-ledge lk-48">Export</button>` |
| A link with its arrow, for what only goes somewhere (step 47) | `<a class="lk-link" href="/gallery">Every photo and video</a>`; `lk-back` for the way back, `lk-up` for the top of the page |
| Press and hold, for money marked by hand (step 47) | `<button class="lk-btn lk-ledge lk-hold" data-lk-words="Cash">Cash</button>` with `SCLOOK.hold` ("The hold", above) |
| The stamp, on a person who is in (step 47) | `<span class="lk-stamp">In</span>`; it comes down once, .34 s, when the page adds `lk-hit` after the server's yes |
| Icon button | `<button class="lk-icon" aria-label="Menu">…</button>` |
| Icon links and their tooltip (step 39) | `<ul class="lk-iconlinks" role="list"><li><a class="lk-icon lk-iconlink" href="https://…" rel="noopener noreferrer" aria-label="Our Facebook group"><svg aria-hidden="true" viewBox="0 0 24 24"><use href="/look/social/icons.svg#facebook"/></svg><span class="lk-tip" aria-hidden="true">Our Facebook group</span></a></li>…</ul>`. A 44 px icon button that goes to another site, 8 px from the next, with that site's own glyph at 29 px: white on the dark sets, black on Sunrise, never tinted. The label is its name and its tooltip: an opaque `lk-tip`, shown on hover (where there is a pointer that hovers) and on keyboard focus |
| An icon link with its word (step 41) | `<li><a class="lk-icon lk-iconlink lk-worded" href="https://…" rel="noopener noreferrer"><svg aria-hidden="true" viewBox="0 0 24 24"><use href="/look/social/icons.svg#spotify"/></svg><span>Spotify</span></a></li>`, in the same `lk-iconlinks` list. The same 44 px control and the same glyph, wide enough for its word: the word is its name, so it takes no `aria-label` and no tooltip. The podcast's Listen on links |
| Panel, raised, well (opaque, depth 0, 2, −1) | `<div class="lk-panel">…</div>`, `lk-raised`, `lk-well` |
| Media and its caption | `<figure class="lk-media"><img …><figcaption class="lk-caption">Heat 2</figcaption></figure>` |
| Filled field, glass search, underline field | `<input class="lk-field">`, `<input type="search" class="lk-search">`, `<input class="lk-line">` |
| Select, text area | `<span class="lk-select"><select class="lk-field">…</select></span>`, `<textarea class="lk-field">` |
| Checkbox, radio | `<input type="checkbox" class="lk-check">`, `<input type="radio" class="lk-radio">` |
| Glass word, status chip, count chip, outline tag | `<span class="lk-word">Live</span>`, `<span class="lk-status lk-ok">Paid</span>` (`lk-err`, `lk-sun`, `lk-quiet`), `<span class="lk-count">12</span>`, `<span class="lk-tag">Adults</span>` |
| Segmented (glass) | `<div class="lk-seg" role="tablist"><button role="tab" aria-selected="true">All</button>…</div>` |
| Underline tabs | `<nav class="lk-tabs"><a aria-current="page" href="#">Sign-ups</a>…</nav>` |
| Filter chips with counts | `<div class="lk-filters"><button aria-pressed="true">New <b>4</b></button>…</div>` |
| Switch | `<input type="checkbox" role="switch" class="lk-switch">` |
| Slider and its value | `<input type="range" class="lk-slider"><output>50</output>` |
| Slide to confirm | `<div class="lk-confirm" data-lk-done-words="Sent"><span class="lk-confirm-fill"></span><button class="lk-confirm-knob" aria-label="Send to 214 people">›</button><span class="lk-confirm-label">Slide to send</span><span data-lk-say class="sr-only" aria-live="polite"></span></div>` |
| Floating dock, bottom tab bar, top bar | `<nav class="lk-dock">`, `<nav class="lk-tabbar">`, `<header class="lk-topbar">`. From step 37 the link with `aria-current` in a dock or a tab bar has a short sun line (22 × 2 px, `--coral-text`) under its word, so it is told without colour; a page that fills its chosen link instead takes the line off (the portal's places on a computer) |
| Toast | `<div class="lk-toast" role="status"><span class="lk-toast-i">✓</span><span class="lk-toast-l">Saved</span></div>` |
| Alert | `<div class="lk-alert" role="alertdialog">…<div class="lk-alert-acts"><button class="lk-btn lk-clear">Cancel</button><button class="lk-btn lk-sun">Delete</button></div></div>`. In the portal every question is drawn by `SCDOM.ask` (`dom.js`, step 37), its action a Ledge: a screen may have its own Sun behind it |
| Sheet | `<div class="lk-sheet"><div class="lk-sheet-body">…</div></div>` |
| Table | `<table class="lk-table">…<td class="lk-n">$25.00</td>…</table>` |
| Bars and meters | `<meter class="lk-meter" value=".6">`, `<progress class="lk-meter lk-tide">` in a `lk-meter-row` with the number in words |
| Kicker with the sun dash, display headings | `<p class="lk-kicker">Round 4</p>`, `<h1 class="lk-display">Run the shore</h1>`, `lk-h2`, `lk-label` |
| Search with its icon, and with a clear button (step 44) | `<span class="lk-find"><svg…/><input type="search" class="lk-search"><button class="lk-find-x" aria-label="Clear the search">✕</button></span>` |
| Status chip in gold or tide, with a sign in place of its dot, small, or on two lines (step 44) | `<span class="lk-status lk-gold">Owes</span>`, `lk-tide`, `<span class="lk-status lk-ok"><span class="lk-sign" aria-hidden="true">✓</span>Paid</span>`, `lk-24`, `lk-22`, `lk-wraps` |
| Segmented links; wrapped, with long words, filling its row, or scrolling sideways (step 44) | `<nav class="lk-seg"><a aria-current="page" href="#">All</a>…</nav>`, with `lk-wrap`, `lk-long`, `lk-fill` or `lk-scroll`; `<div class="lk-fade"><nav class="lk-seg lk-40">…</nav></div>` scrolls on a phone and fades where there is more (`SCLOOK` keeps `lk-more-start` and `lk-more-end`; `SCLOOK.inView` brings the chosen one into view) |
| Filter chips that are links or radios, a chosen chip nobody can press, and a row that slides on a phone (step 44) | `<nav class="lk-filters"><a aria-current="page" href="#">All</a>…</nav>`, `<label><input class="sr" type="radio">Paid</label>`, `<span class="lk-on">`, `lk-filters lk-scroll` |
| A table whose rows are lines of words on a phone (step 44, from 37) | `<table class="lk-table lk-lines"><tr><th scope="row">Dec 19</th><td data-w="going">48</td></tr></table>`; `lk-off-phone` for what a phone leaves out |
| A stat in a well, and a number alone in one (step 44) | `<div class="lk-well lk-stat"><b>48</b><span>Going</span></div>` (`lk-owes` rings it in gold), `<span class="lk-well lk-figure">24</span>` |
| The sky at an hour, a job as a button, a dot a person (step 48, `public/admin/kit.css`) | `<div class="lk-sky">` with the picture `portal-sky.js` draws and words on it in `<div class="lk-sky-w">` (the time `lk-sky-t`); `lk-sky-edge`, today's sky as a strip beside another day's picture; `<a class="lk-btn lk-sun lk-job"><svg>…</svg><span><b>Check people in</b><small>19 still to come</small></span></a>`; `<span class="lk-dots" aria-hidden="true"><i class="lk-on"></i><i></i></span>` with the number beside it |
| Things in time down a line, and an empty place that says what will be there (step 48, `public/admin/kit.css`) | `<div class="lk-along"><ul class="lk-along-r is-past"><li><a class="lk-row" href="#">…</a></li></ul><h2 class="lk-along-now">Today, Tue, Nov 24</h2><div class="lk-raised">…</div><ul class="lk-along-r is-later">…</ul></div>` (`is-fold` as `is-past`, `is-drafts` dashed; `lk-along-now` holds the sun); `<div class="lk-empty lk-dash"><p>No sign-ups yet. Each one shows here.</p><p><a class="lk-link" href="#">Check its Details</a></p></div>` |
| An error under its field, and at the top of a form (step 44) | `<input class="lk-field" aria-invalid="true"><p class="lk-error"><svg…/>Check the email address.</p>` (`lk-bad` on what holds a row of fields), `<p class="lk-form-error">…</p>`, `lk-form-error lk-wait` for too many tries |
| A choice as a raised card, and a photo to pick (step 44) | `<label class="lk-raised lk-choice"><input type="radio" class="lk-radio">…</label>`, `<div class="lk-picks"><label class="lk-pick"><input type="radio"><span class="lk-media">…</span><span class="lk-pick-ck">✓</span>…</label></div>` |
| The one card that is glass, and a glass pill with no blur of its own (step 44) | `<div class="lk-glass">…</div>` on the hero's sky; `<span class="lk-caption lk-flat">`. Glass inside a dock, a window, a toast, an alert, a sheet or that card never blurs again |
| Rows on a panel, a row with a chevron, a row alone, a folded group, one line in a list's place (step 44) | `<ul class="lk-rows"><li><a class="lk-row lk-go" href="#">…</a></li></ul>`, `<button class="lk-row lk-alone lk-go">`, `<details class="lk-fold"><summary>Earlier events (4)</summary>…</details>`, `<p class="lk-said">` |
| Window, opaque window with a glass header, and the scrim behind them (step 44) | `<dialog class="lk-window"><header class="lk-window-h">…</header><div class="lk-window-b">…</div><footer class="lk-window-f">…</footer></dialog>`; `lk-window lk-solid` with `lk-head`; `lk-scrim` under a sheet that is no dialog |
| Viewer, dark in every set, and the phone menu's curtain (step 44) | `<div class="lk-viewer">` or `<dialog class="lk-window lk-viewer">` with `lk-viewer-l`; `<dialog class="lk-curtain"><div class="lk-curtain-in"><nav>…</nav></div></dialog>` |
| What floats at a screen's foot, an app's places, a menu above its button, a sheet in its page, a panel that fills a phone (step 44) | `lk-dock lk-bottom` or `lk-toast lk-bottom` (`--side`, `--foot`), `<nav class="lk-tabbar lk-places"><div class="lk-places-in">…</div></nav>`, `lk-menu`, `lk-page-sheet`, `lk-full` |
| Podium, a bar beside its number, a form's rail, a meter with its state (step 44) | `<ol class="lk-podium"><li><b>Avery</b><span>398</span><span class="lk-step">1</span></li>…</ol>` (first, second, third; `lk-raised` on the second's step and the third's), `<span class="lk-bar"><i></i></span>` (`lk-tide`), `<ol class="lk-rail"><li class="done">…<li class="now">…</ol><p class="lk-rail-n">`, `<meter class="lk-meter lk-gold">` (`lk-err`) |
| Date tile, count pills, an evening's times, numbered steps (step 44) | `<div class="lk-date"><span>Dec</span><b>19</b></div>` (`lk-small`), `<span class="lk-tally lk-coral">3</span>`, `<span class="lk-count lk-20">`, `<ol class="lk-well lk-timeline"><li><time>…</time><b>…</b><span>…</span></li></ol>` (`lk-now`), `<ol class="lk-steps">` (`lk-bare`) |
| A note with a rule at its start, and a line with its icon (step 44) | `<p class="lk-note">…</p>` (`lk-err`, `lk-tide`), `lk-note-i` for its sign, `<p class="lk-tip-line"><svg…/>…</p>` |
| A password with Show inside, a media card with its words under it and its number, an empty place (step 44) | `<div class="lk-reveal"><input type="password" class="lk-field"><button class="lk-btn lk-clear lk-40 lk-reveal-b" aria-pressed="false">Show</button></div>`, `<div class="lk-raised lk-card"><div class="lk-media">…<span class="lk-tag lk-card-n">1</span></div>…</div>`, `lk-dash` |
| Tabular numbers | `<b class="lk-num">1:04.2</b>` |

**Shape by rank.** Each rank of button has its shape, and ASSERT 12 holds it on every view (`shapeByRank` in
`e2e/look/verdicts.js`): a Sun button 20 to 22 px at the corners, a squircle where the browser can draw one; a
Ledge 10 px; Clear glass a pill; an icon button round. A button of no rank, the old look's `.btn` included, or of two
ranks, is a finding. There were five ranks until step 47: Ink and the start-line cut went into these three, and
`test/look.test.js` holds that their names do not come back.

**States.** Hover (each rank has its own); pressed ("The press", above); focus (a 3 px
`--focus` ring 3 px out; 4 px in High contrast); disabled (the `disabled` attribute or `aria-disabled="true"`:
desaturated, the words toward the ground, no press, a changed label where it helps); busy (`aria-busy="true"`: a
turning ring); selected and current (`aria-selected`, `aria-pressed`, `aria-current`, a checked radio inside a
segment); checked (the tide fill).

**Fallbacks.** No `backdrop-filter`, or reduced transparency: the 92% tint, no blur, in an answer that comes after the
rule it answers ("Glass", above). `corner-shape: squircle` on the Sun button where supported, round corners elsewhere.
`linear()` springs where supported, one plain curve elsewhere.

## SCLOOK (`public/look.js`)

`window.SCLOOK` finds the kit's parts once the page is parsed, and again when a page calls `SCLOOK.init(root)` on markup
it has drawn.

- `init(root)`: wires every `.lk-seg`, `.lk-slider` and `.lk-confirm` under `root` (the document by default), once each.
- `place(row)`: moves a segmented row's chip to its chosen segment now (after the page changes the choice in code).
- `hold(button, done, asked)`, `change(kind, update)` and `roll(el, text, name)` (step 47): "The hold", "Page changes" and "The
  press", above. `name` is the number's own, so that a screen drawn afresh still knows what it was.
- A segmented row gets one chip (`.lk-seg-i`) that slides to the chosen segment; without `look.js` the chosen segment
  carries its own chip, so nothing is lost. A row that may take a second line (`lk-wrap`, `lk-long`) keeps that chip.
- A slider keeps its tide fill (`--lk-v`) with its value.
- Slide to confirm: a drag of the knob past 90% of the track confirms; Enter or Space on the knob confirms; a click
  only nudges the knob, to show that it slides. Confirming fires `lk-confirm` on the track and says the track's
  `data-lk-done-words` (or "Confirmed") in its live region (`[data-lk-say]`).
- A tooltip (`.lk-tip`, step 39) is moved to stay on the screen, 8 px in, when its control is pointed at or focused
  (`--lk-tip-x`); Escape puts it away until the pointer or the focus leaves. Without `look.js` it is centred.
- `SCLOOK.pure`: `indicator(rowBox, chosenBox)`, `progress(dx, travel)`, `confirms(p)`, `share(value, min, max)`,
  `tipShift(left, width, view)`, `digits(was, is)`, `heldFor(ms, steps)`, `HOLD_MS` and `CONFIRM_AT`, numbers in and numbers out, run by `test/look.test.js`.

Nothing in `look.js` animates by itself: the springs are CSS, so reduced motion and Motion off stop them there.

## The kit's two files

From step 45 the home page does not carry the parts only the portal draws. A part is in `public/admin/kit.css` when no
public page writes its class, in a template (`site/templates/`) or in a script (`public/`, `public/admin/` apart); every
other part, and everything both layers share, is in `public/look.css`. What the pages write decides, never the name.

| Part | In `look.css` | In `admin/kit.css` |
|---|---|---|
| The tokens, the scales, the springs, the glass recipe, the scrim, the press, focus and disabled | All of it | |
| The ground | The page's, `lk-eve` with `lk-band` | `lk-ground` |
| Buttons, kickers, display type, segmented rows, media and captions, toasts, panels, the podium, steps | All of it | |
| Wells and stats | `lk-well`, `lk-stat`, `lk-figure` | `lk-owes` |
| The sky (step 48) | | `lk-sky`, `lk-sky-w`, `lk-sky-t`, `lk-sky-edge`, `lk-job`, `lk-dots` |
| Fields and errors | `lk-field`, `lk-line`, `lk-search`, `lk-find`, `lk-select`, `lk-check`, `lk-error` | `lk-radio`, `lk-find-x`, `lk-reveal`, `lk-form-error` |
| Choices | `lk-choice` | `lk-picks`, `lk-pick`, `lk-card`, `lk-dash` |
| Chips and counts | `lk-word`, `lk-status`, `lk-count`, `lk-tag` | `lk-gold`, `lk-22`, `lk-24`, `lk-20`, `lk-tally`, `lk-filters` |
| Segments that fill or fade, underline tabs | `lk-scroll`, `lk-wrap`, `lk-long`, `lk-tabs` | `lk-fill`, `lk-fade` |
| Switch, slide to confirm, hold, stamp | | `lk-switch`, `lk-confirm`, `lk-hold`, `lk-stamp` |
| Bars | `lk-dock` | `lk-tabbar`, `lk-places`, `lk-topbar` |
| Windows | `lk-window`, `lk-viewer`, `lk-curtain` | `lk-solid` and `lk-head`, `lk-menu`, `lk-page-sheet`, `lk-full`, `lk-alert`, `lk-sheet` |
| Rows, dates, notes | `lk-date`, `lk-timeline` | `lk-rows`, `lk-row`, `lk-fold`, `lk-said`, `lk-small`, `lk-note`, `lk-tip-line`, `lk-along`, `lk-along-r`, `lk-along-now`, `lk-empty` |
| Tables and meters | `lk-table`, `lk-meter`, `lk-bar` | `lk-n`, `lk-lines`, `lk-off-phone`, `lk-meter-row` |

A list of selectors that shares one recipe (the glass, its two fallbacks, the press) stays whole in `look.css`, so a
portal control named there costs its name and no second copy. The order of the rules is what it was: `kit.css` follows
`look.css` directly, and a rule there that `look.css` could answer later (a disabled chip) says so itself.

`test/look.test.js` holds both ways: a public page that writes a class only `kit.css` styles fails, by name (move the
part's rules to `look.css`), and so does a part of `look.css` that no public page writes. The kit page loads both.

## Rules the kit cannot hold

The comment at the top of `look.css` lists them, and every step keeps them by hand:

- Glass is for controls only; panels, cards, tables, lists and text are opaque.
- Give glass something to bend: the particles, a photo, the sky or the water, never a flat fill.
- At most three glass layers on screen at once: the bar or dock, one sheet, one toast.
- 8 px at least between two glass controls; rows of controls are 40 or 48 px.
- One accent-filled control per view, the Sun button; where it is in view, a section's own main action is a Ledge at 48 px.
- Dialogs: Cancel first, the main action last and solid, one sentence that says what happens; red only for a
  destruction the person did not choose.
- Disabled is a state, not a fade.
- No state by colour alone: every dot, chip, bar and chart series has a word, an icon or a shape too.
- Slide to confirm only before one email goes to many people at once.
- Honest scarcity: a count or a countdown is a live value, never made up.

From step 36 the ASSERT checks measure five of them on every view: glass on controls only (ASSERT 1), three glass
layers at once (ASSERT 6, counted by layer: "Glass", above), 8 px between two glass controls (13), one accent-filled
control (2) and no state by colour alone (4). The rest are still kept by hand.

## Portal colours

Each person chooses the portal's colours for themselves, under More ("Portal colours", owners and staff): the four sets
as one radio group, each with its swatches and line, and "This changes how the portal looks on this browser only. The
site keeps its own colours." The choice is kept in the browser (`localStorage`, `sc-portal-set`); nothing goes to the
server. A browser that refuses storage, or holds an unknown id, gets Dusk.

- `public/admin/set.js` (`window.SCSET`) is a classic, synchronous, same-origin script in the portal's `<head>`, before
  its stylesheets. It reads the choice and, for any set but Dusk, writes the set's own stylesheet (`/themes/<id>.css`,
  with the deployment's tag) with `document.write`, and the set's `theme-color`, so the first paint is already in the
  chosen set: there is no Dusk flash. `admin.css`'s Dusk block is `:where(:root)`, so the set wins whatever the order.
- Choosing swaps the link at once, with no reload.
- The portal never follows the site's set; Editor Mode's preview frame shows the site in the site's set.
- Step 32 styles the row; step 28 made it work.

## Contrast

`test/site-themes.test.js` reads every set from its CSS (Dusk from the pages' `:root`, the others from their files),
converts `oklch()` to sRGB, resolves each `var()` and mix, and checks every pair of tokens.md in every set: 4.5:1
for text, 3:1 for large text, control borders and the focus ring. `SC_CONTRAST=1` prints every ratio. Step 28 changed
four values, each the least that passes, in the CSS and in tokens.md: the neutral (control borders) in Dusk, Graphite
and Sunrise, which fell short on the raised surface, and Sunrise's highlight text, which fell short on its sky
(tokens.md, "Measured contrast").

The hero's words on the sky (step 21's test) pass in every set. Step 29 redrew the hero with tokens.md's stops (0, 30,
55, 74 and 82%) and no hold: the heading ends above 55%, so it sits on `--sky-1` to `--sky-3` ([themes.md](themes.md),
which also says where the banner moves it). Each set's `--sky-hold` (step 28) was drawn nowhere after that, and is gone.

Step 29 added the top half's pairs: ink on the hero card's tint (`--glass-solid` at 80%) over each stop of the sky, the
sun and the water; ink and `--ink-2` on the dock's glass over `--sky-1`; `--hl` on `--well` (the night banner's links);
and ink on the intro's highlight band (`--coral` at 55% over the ground, large). On the card the labels are ink, not
`--ink-2`: `--ink-2` over the sun was 3.69:1 in Dusk and 3.44:1 in Graphite.

Step 36 changed one recipe and no token's value. The portal's form error line (`.pt-form .msg-err` and sign-in's
`.si .msg-err`, in `admin.css`) sets its words on a 14% tint of `--err`. With the words in `--err` itself, axe found
the line short in Sunrise on the view step 36 added for it, `portal-sign-in-error` (390): 4.26:1 on a raised card
(`--surface-2`), which is what sign-in's card is. The words now lean toward the ink,
`color-mix(in oklab,var(--err) 85%,var(--ink))`, on the same tint: 4.99:1 there, 5.4:1 on Sunrise's ground, 5.9:1 on
a panel and 4.7:1 in a well. In Dusk, Graphite and High contrast the line was above 5.6:1 on every ground, and rises a
little. The ratios are arithmetic from the tokens: axe's own figure was not kept. The rule for the next line like it:
words in a state's colour, on that colour's own tint, lean toward the ink, and the token stays as it is. Step 36's
second pull request applied that rule to the portal's other error lines (`.msg-err` in `admin.css`), which fell short
in Sunrise too: the comment above the rule gives its ratios.

## Adding a set

1. Copy a set's file in `public/themes/` and change the values: every token, each colour as `oklch()` with its role and
   its twin in a comment ("The tokens", above).
2. Add a row to `THEME_LIST` in `lib/site/themes.js` (id, name, line, five swatches, theme-color, stylesheet) and the
   same to `LIST` in `public/admin/set.js` (a test keeps the two equal). `THEMES` in `lib/site/spec.js`, which the
   validator reads, follows `THEME_LIST`.
3. Run `SC_CONTRAST=1 node --test test/site-themes.test.js` until every pair passes.
4. Add its id to `THEMES_14` in `e2e/support/views.js` and a kit view for it, then make the baselines in Playwright's
   image.

## The kit page

With the fakes on (`SC_FAKES=1`, as in `npm run dev:local` and the tests), the local server answers
`/__test/kit?set=<id>`: every component, variant, size and state on one page, in the chosen set
(`scripts/kit-page.mjs`). It is never deployed. The screenshots `kit-dusk`, `kit-graphite`, `kit-sunrise` and
`kit-high-contrast` (390 and 1440) and axe run on it, and so do the ASSERT checks' presses and canaries. It
shows every variant side by side, so ASSERT 2 (one Sun) and ASSERT 6 (three glass layers) are not asked of it, by name
(`EVERY_VARIANT` in `e2e/look/verdicts.js`, step 44); all the others are.

## Parts and their owners

Every rule of the site's stylesheets sits in one marked block, named after a part in
[design/0.6/coverage.md](design/0.6/coverage.md):

```css
/* ── part: hero (step 29) ── */
…
/* ── end: hero ── */
```

The step in the marker is the step of 0.6 that brought the part into the new look. Steps 29 to 35 each changed the
rules inside their own blocks and nowhere else, so they never edited the same lines; step 36, which owns no part,
changed a few rules inside other steps' blocks (the last row of the owners' table, below). A later change to a part
goes inside that part's block. Two blocks are nobody's to restyle:

- `tokens` (step 28): the colour set's tokens, and only those.
- `shared`: rules every part leans on (the reset, type, buttons, fields, tags, the segmented control). No later step
  edits them; a part that needs something different overrides it inside its own block.

A rule that serves one part but was written beside another stays in the block of the part it serves. A part's rules
keep their order inside its block, and the blocks of one file are in the order of each part's first rule, so laying
the files out moved no rule past another that could set the same property on the same element with equal specificity:
step 28 checked every pair of moved rules, and compared every element's computed style on every screenshot view, old
stylesheets against new.

| File | Its blocks, in order |
|---|---|
| `site/templates/home.html` (the home page's own style) | tokens, shared, columns (30), header (29), hero (29), intro (29), records (29), lanes (29), board (29), events (30), reel (30), book (30), footer (30), phone-bar (29), signup (31) |
| `public/ui.css` (both pages' controls and windows) | shared, windows (31), signup (31), toasts (31), events (30), board (29), book (30), crew (30), reel (30), viewer (31), claim (31), faq (30), notes (31), preview (31), questions (31) |
| `public/sections.css` (the home page's sections and layouts) | tokens, shared, banner (29), hero (29), intro (29), records (29), lanes (29), columns (30), reel (30), faq (30), library (30) |
| `public/admin/admin.css` (the portal) | tokens, shared, frame (32), sign-in (32), passwords (32), messages (32), team (32), event (33), sign-ups (33), email (34), payments (32), details (33), results (33), photos (33), media (34), search (32), today (32), portal-events (32), more (32), setup (32), help (32), door (33), portal-waitlist (33), bookings (32), volunteers (33), numbers (34), activity (34) |
| `public/admin/editor.css` (Editor Mode) | editor (35) |
| `public/admin/payments.css` (Payments, loaded with its screen) | payments (49) |
| `public/pay/bitcoin.css` (the invoice, in the pay page while bitcoin is on) and `public/admin/bitcoin.css` (the door's code) | bitcoin (51) |

The parts and their owners, from coverage.md:

| Step | Parts |
|---|---|
| 28 | tokens |
| 29 | banner, header, phone-bar, hero, intro, records, lanes, board |
| 30 | events, reel, book, crew, faq, footer, library, columns (the 0.2 sections' left and right layouts) |
| 31 | windows (`dialog.sc-dlg` and its parts), signup, claim, notes, viewer, toasts, questions (the forms' questions), the gallery's and the pay page's own files, preview |
| 32 | sign-in, passwords, frame (the bar, the five places, "?", the status line, the portal's sheets and toasts), today, search, portal-events (Events), bookings, messages, more, help, setup, payments, team |
| 33 | event (an event's screen and its parts' tabs), sign-ups, door, results, details, photos (an event's Photos part, and the photo list the media screen shares), portal-waitlist, volunteers, new-event |
| 34 | media (`#media`'s own parts), email, numbers, activity |
| 35 | editor |
| 36 | No part of its own: it changed a few rules inside other steps' blocks. In `public/admin/admin.css`: the form error line's words (sign-in, "Contrast" above); and the frame's answer for reduced transparency and for no `backdrop-filter`, which now comes after the rules it answers and names the small header buttons too. Before, it lost to the status line and the Undo toast (`.status`, `.pt-toast`) and to a window's header (`.adm-dlg-h`), which came after it, and to a screen's small header buttons (`.h-acts>.btn.alt.sm`), whose rule is more exact. In `public/admin/editor.css`: an answer for Editor Mode's help bar (`.ed-hp-top`), which had none. In `site/templates/home.html`: answers for the hero's card (`.board`) and the phone menu's curtain (`.sc-menu::backdrop`), which had none, both in the hero's block, after the two rules. In `public/gallery/gallery.css`: the `@supports` answer the caption (`.gal .ph-c`) lacked. And where the aliases went ("The tokens", above), each use of one was written out where it stood, in `public/ui.css`, `public/admin/admin.css`, the home page's style and the event art in `public/ui.js`, and nine tokens left Dusk's four blocks and the three set files |
| 37 | press, in `public/look.css` (the pressed look of the controls that are no button). It also changed a few rules inside other steps' blocks: the chosen place's line (bars, in the kit), 44 px for the footer's links and buttons, the board's challenge tabs, the header's search field and Editor Mode's page list, and Refresh is the kit's Clear glass button, so the frame's small header button rules are gone |
| 41 | podcast (the home page's section, in `public/ui.css`). The icon links gain `lk-worded`, the board the winners' headphones and Listen to the winners, and results the winners' episode, each in its own part's block |
| 47 | hold and stamp in `public/admin/kit.css`, change in `public/look.css` and `public/admin/admin.css`; the press grew in the part step 37 made. The Ink and start-line cut rules went, and in `ui.css`, `sections.css` and the home page's style the kicker's own distances (one rule in the kit's type part) |
| 49 | payments, a file of its own, `public/admin/payments.css`: the total's bar, the list and a receipt. Each way of paying has one colour, named there only (`--way`): cash `--ok`, bitcoin `--gold`, PayPal `--tide`, Venmo `--coral`, card `--mauve`, Zelle `--ink-2`, other `--neutral`. The bar keeps that order, in which any two that touch are told apart in every set, by a colour-blind eye too, and its parts are also buttons with their name and amount. A receipt's lines (`.pe`) are in `public/admin/admin.css`, for a sign-up shows them too |
| 50 | No part of its own: the card "Is PayPal ready?" (`.pr`) and the refund's buttons are the kit's fold, status chips and Ledge, placed in `public/admin/payments.css`; the receipt's sunset (`.pay-sun`) is in `public/pay/pay.css` |
| 51 | bitcoin, two files of its own. `public/pay/bitcoin.css`: the invoice's sky, in which the sun goes down as the price runs out, the amount, the code, the text under it and the stages. `public/admin/bitcoin.css`: the two ways as a window, and the code on the whole screen. **A code keeps its own two colours in every set** (dark on cream, `lib/bitcoin/code.js`), for a camera reads dark on light |
| 44 | No part of its own. In `public/look.css` (some of them in `public/admin/kit.css` since step 45): the kit's new classes, each in the block of the kind it belongs to and marked "step 44". In every other file: the parts' own copies of them went, and with them the rules that only answered those copies |

A part with no rules of its own yet (new-event leans on shared rules; sign-in got its block in step 32) gets its block when its step first
needs one, in the file where its rules go.

The screenshot views are grouped the same way: at the end of `e2e/support/views.js` one marked block per step names the
views that step owns (coverage.md, "The screenshot views and their owners"), and a step adds its new views inside its
own block. A view's set views go with it. Every view is owned exactly once, or the run stops. Step 36's block holds the
12 views its walk of the coverage map added, and the set views earlier steps had left out of axe
([testing.md](testing.md), "Accessibility").
