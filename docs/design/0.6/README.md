# Sunset Circuit 0.6: the design pack

**0.6 is built**, in steps 28 to 36. Step 36's first pull request closed it on December 21, 2026: the last change to
the site in it is commit `cd2c8e6`. Its second made the ASSERT lines into checks (`e2e/look/`, with unit tests for the
ones no page shows) and fixed a part of what they found, in contrast and in target size: the last changes to the site
are its commits `3a7aa9b` and `8ae72b3`. The verdicts are in `SP-06.md`'s MEASURE block, and what still fails is in
`e2e/look/known.json`, each finding with its measured value, for step 37 (`docs/testing.md`, "The ASSERT checks").
The kit's folds and the rules no view uses wait for 0.8 (`docs/roadmap.md`).

0.6 is the full redesign of both layers, the public site (Layer 1) and the team portal (Layer 2). Aqua drew it as
in-chat mockups on December 16, 2026 and chose to build them as drawn. This folder is what every 0.6 step builds from.

| File | What it is | Binding? |
|---|---|---|
| `README.md` | This page: the decisions, the rules and who builds what | Yes |
| `tokens.md` | Every colour, glass, pattern, type, shape and motion value, for the four colour sets | Yes, value for value |
| `coverage.md` | Every page, section, window and screen of both layers, and every screenshot view, with the step that outfits it | Yes: nothing is left out |
| `mockup-system.html` | The design system: the colour sets, the pattern and each component in its variants | Composition and look |
| `mockup-home.html` | The public home page, every section, phone and computer | Composition and look |
| `mockup-portal.html` | Four portal screens on phones: Today, the door, an event's sign-ups, Numbers | Composition and look |
| `SP-06.md` | The surface plan: what it cites, the ASSERT lines, the psychology floor, the folds | The ASSERTs, yes |
| `ledger.md` | 1,300 catalogue entries, 100 per home section and 100 for the portal | The "drawn" rows, yes; the rest is a menu |
| `catalogue-excerpt.md` | The catalogue records the plan cites, as the catalogues word them | Guidance |
| `applied/step-NN.md` | Written by each step: what it applied from the ledger, and what it did not, and why | |
| `folds.md` | The FOLD lines in one place: SP-06's own, and the ones the build taught, written by step 36 | |

**Opening the mockups.** From the repo root, `python3 -m http.server 5055`, then
`http://localhost:5055/docs/design/0.6/mockup-home.html` (the fonts load from `public/fonts/v1/`). Each has a colour
set switch, and the home page a phone and computer switch. A step compares its screens with the mockup at 390 and
1440 px in each set, and puts both side by side in its pull request.

**What the mockups are not.** Their words are illustrative: the site document's words win, and no public word changes
because a mockup worded it differently. Their numbers and names are made up. They draw the default layout of each
section; the other layouts follow the same parts.

## The decisions (December 16, 2026)

1. **Build the mockups as drawn**, on the current stack: plain JavaScript, ES modules, no framework, no bundler.
2. **The glass is our own CSS**: backdrop-filter, a rim light, a faint colour fringe and a specular layer, no WebGL.
   The Liquid Glass UI kit (liquidglass.onemorethink.dev) is **not** installed and none of its code is copied; it is
   React and WebGL, and its first rule is "install, never re-implement". Its design rules are adopted (below).
3. **Four colour sets replace the four themes**: Dusk (the default, Start Line carried on), Graphite (the black and grey
   neutral set), Sunrise (light) and High contrast (rebuilt on the new look). Blue Hour and Low Tide retire. The team
   chooses one in Editor Mode's Look group, as now; the three switches (motion, particle water, sound) stay.
4. **The portal gets the same four sets**, chosen by each person for themselves under More, kept on that browser
   (default Dusk). The portal never follows the site's set. No database change.
5. **The background is the "tide" pattern** on every ground of both layers (not High contrast), never a single flat
   colour.
6. **No migration in 0.6.** The site document goes to schema 6 (step 28) for the sets' ids and five word changes the
   new parts need: `header.menu`, `header.menu.close`, `hero.board.see` and `footer.top` added, `hero.board.register`
   removed. No other step adds, removes or changes a public word, or a schema.
7. **Start Line stops being "the approved look"**: from step 28 the approved look is this one. Pixels change on
   purpose in every 0.6 step; the screenshots are remade, in Playwright's image, by the step that changes them.

### What behaves differently

0.6 is a new look, not new features. These are the only changes to how things work:

- **The Look group** offers the four colour sets in place of the four themes (step 28).
- **Portal colours** under More: each person's own set, on their browser (step 28).
- **A phone menu**: the header's links in a blur curtain behind a menu button (step 29).
- **One Register at a time on a phone**: the header's while the hero shows, the bottom bar's after it (step 29).
- **The hero card** has See the board in place of its own Register; the header and the bar carry Register (step 29).
- **Back to the start line** at the foot of the home page (step 30).
- **Slide to confirm** before one email goes to many people at once (step 34).

## The rules

These hold in every step. A step that cannot keep one stops and says so in its pull request.

### Glass

- **Glass is for controls only** (D3839, NOPAIR-42): the dock and bars, buttons of the glass rank, segmented tabs,
  chips and pills over photos and video, the search field, switch knobs, the slider thumb, slide to confirm, toasts,
  sheets, alerts and dialogs. **Panels, cards, tables, lists and text blocks are opaque**, at three depths: panel (0),
  raised (2), well (−1).
- **Give glass something to bend**: it sits over the pattern, a photo, the sky or the water, never over a flat fill.
- **At most three glass layers on screen** (D1781): the bar or dock, one sheet, one toast.
- **8 px at least between two glass controls** (they read as one under 6 px). Rows of controls are 40 or 48 px.
- **One accent-filled control per view** (D3840, NOPAIR-43, PLAW-02): the Sun button. Where the Sun is already in view,
  a section's own main action is the Ink button.
- **Dialogs**: Cancel first, the main action last and solid. A red destructive action only for a destruction the person
  did not choose (never for "Remove" they asked for). One sentence says what happens.
- **Disabled is a state, not a fade**: the `disabled` attribute, a changed label where it helps ("Full"), the colour
  desaturated; never only lower opacity.
- **High contrast** has no blur and no pattern: controls are solid with a 1 px white border.
- **Reduced transparency or no backdrop-filter**: the tint goes to 92% and the blur goes.

### Components, each in three or four variants

| Component | Variants (opacity · depth · shape) |
|---|---|
| Buttons, by rank | **Sun** (fill 100% · depth 3 · squircle 20–22 px, the sheen) · **Ink** (ink fill 100% · 3 px ledge · 10 px) · **Clear glass** (tint 46% · rim and fringe · pill) · **Start-line cut** (ink 7% · 1 px hairline at 26% · chevron end) · **Ledge** (opaque raised · 3 px ledge that sinks on press · 10 px). Sizes 32, 40, 48, 64 px; 44 on the public pages. A 40 px button's hit area reaches 44 px. |
| Surfaces | **Panel** (surface · hairline · 20 px) · **Raised** (surface 2 · two-layer shadow · 20 px) · **Media** (photo or video full bleed · 18 px · a glass caption pill) · **Well** (well colour · inset shadow · 18 px, for numbers) |
| Fields | **Glass** (pill, for search) · **Filled** (surface 2 · 12 px · hairline) · **Underline** (2 px neutral line). Selects, text areas, checkboxes and radios follow the filled field |
| Badges | **Glass word** (64 × 22, one word: New, Live) · **Status chip** (the state's colour at 22% with a dot, and its word) · **Count chip** (gold, on-gold text: "12 left") · **Outline tag** (1 px neutral: Youth) |
| Tabs | **Glass segmented** (28, 32 or 40 px; the chosen segment ink at 92% with ground text) · **Underline** (a 2 px sun line under the current one) · **Filter chips** (with counts) |
| Switches | 22, 28 and 36 px; track neutral at 45%, tide when on; a white knob that grows 1.55× while pressed |
| Slider | 6 px track, tide fill, a 36 × 24 glass thumb, its value written beside it |
| Slide to confirm | 56 px glass track, a 48 px white knob, a sun fill; confirms past 90%; a button does the same from the keyboard. Only for sending to many people at once |
| Navigation | **Floating glass dock** (the public header) · **Glass bottom bar** (the portal on a phone, the public Register bar) · **Solid top bar** (the portal's header, Editor Mode) |
| Messages | **Toast** (glass, 20 px, an icon in a circle, a title, a line, Undo) · **Alert** (glass, 14 px blur, 24 px) · **Sheet** (glass chrome over opaque content) |
| Tables | Labels in condensed capitals in ink 3; rows striped at ink 4%; numbers tabular |
| Bars and meters | 8 px track, neutral at 35%, sun or tide fill, the number beside it in words |

Each component has **one motion** (the kit's "one verb"): buttons press, segmented tabs slide, switches flip, toasts
arrive, sheets rise, accordions open. Every motion uses `--spring` or `--spring-fx`; nothing else (tokens.md).

### Words

- **No public word is added, removed or changed** in 29 to 35 (step 28 makes the five above). Every word on the public pages still comes from the site document.
  A design element with no word for it in the document is drawn without words, or left out; the step lists it.
- Portal words are portal code, as now: plain, short, buttons saying what they do.

### Accessibility and colour

- Text 4.5:1, large text, control borders and the focus ring 3:1, in **every** set; axe finds no `color-contrast`
  problem in any set and no other serious or critical one.
- **No state by colour alone** (LAW-23, PLAW-32): every dot, chip, bar and chart series has a word, an icon or a shape
  too, and a greyscale screenshot still tells them apart.
- Targets 44 × 44 px at least. Focus is always visible (`--focus`, 3 px, 4 px in High contrast).
- No claim that a colour does something (PLAW-28): the sets are chosen for contrast and feeling, nothing more.
- **Honest scarcity** (P0074): "12 spots left" and the countdown are live values from `/api/events` and the event's real
  start; never a made-up timer or count.

### Motion and speed

- **One set-piece per page**: the particle water on the home page's top. Nothing else on any page costs as much
  (PERF=H).
- **Reduced motion and Motion off build no sheen, tick, water or spring**: the still first frame is what ships.
- Each step measures the pages it changed with `npm run perf` before and after, and keeps them within 10% of before,
  or says why not.

## Who builds what

| Step | What it outfits | Runs |
|---|---|---|
| **28** | The foundation: the four sets, the tokens, the pattern, the kit (every component above), type, motion, the Look group's sets and schema 6, the portal's own set choice, a kit page for the tests, the CSS laid out by part | Alone, first |
| **29** | The home page's top half: banner, header and dock, the phone menu, hero, intro, records, lanes, the board | With 30–35 |
| **30** | The home page's bottom half: events, reel, book, crew, FAQ, footer, and the eight library sections in every layout | With 29, 31–35 |
| **31** | Every window (sign-up, waitlist, booking, volunteer, contact, claim, privacy, notes, the viewer, the forms' questions, toasts), the gallery, the pay page, the preview pages | With 29–30, 32–35 |
| **32** | The portal's frame and quick places: sign-in, passwords, the header and the five places, search, Today, Events, Bookings, Messages, More, help, How the site is set up, Payments, Team, the set choice | With 29–31, 33–35 |
| **33** | An event and event day: every part of an event's screen, the door, walk-ups, Results, Details, Photos, Waitlist, Volunteers, New event | With 29–32, 34–35 |
| **34** | More's working screens: Photos and video, Email (composer, history, detail), Numbers, Activity | With 29–33, 35 |
| **35** | Editor Mode, all of it | With 29–34 |
| **36** | Checking it all: every ASSERT as a browser check in every set, the coverage map ticked, contrast, speed, what is left of Start Line removed, the docs | Last |

Steps 29 to 35 start once 28 has merged, are built side by side in separate sessions, and merge in order. Each one
waits for Aqua's word that the step before it has merged before it pushes, then rebases and remakes its screenshots.
Merging them on one day keeps suncirc.vercel.app from showing a half-old, half-new site for long.

Nothing merges to `main` from December 18 to December 20, 2026.
