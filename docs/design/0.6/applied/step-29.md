# Step 29: what was applied

The home page's top half in the 0.6 look: the announcement banner, the header (a glass dock, and on a phone a menu
button), the phone menu, the phone's bottom bar, the hero, the intro, Records to beat, Pick your lane and the results
board. Each part changed only inside its own blocks ([../../look.md](../../look.md), "Parts and their owners"); the kit
(`public/look.css`, `public/look.js`) is unchanged. What a visitor sees, and where its data comes from:
[../../site.md](../../site.md), "Step 29: the top half in the 0.6 look".

## The numbers

Six sections of the ledger, 600 rows, 46 of them drawn. Every drawn row is applied, in full or in part.

| Section | Rows | Drawn | Applied | In part | Kept as they were | Not applied |
|---|---|---|---|---|---|---|
| Header, nav and banner | 100 | 8 | 15 | 5 | 5 | 75 |
| Hero and next event | 100 | 13 | 17 | 4 | 4 | 75 |
| Intro and promise | 100 | 7 | 21 | 1 | 0 | 78 |
| Records to beat and photo strip | 100 | 6 | 11 | 0 | 8 | 81 |
| Pick your lane | 100 | 6 | 8 | 2 | 2 | 88 |
| Results board | 100 | 6 | 9 | 0 | 6 | 85 |
| **All six** | 600 | 46 | 81 | 12 | 25 | 482 |

"Kept" is a row the site already did before step 29 and still does (smooth anchor scrolling, the skip link, snapping
in the carousel); "in part" says in its line what was left. Every row's line is in the tables at the end.

## For the kit

What step 29 built in its own blocks because the kit has no such component, for step 36 (or a later kit change) to
take in:

- **The glass card on a stronger tint** (the hero card, and the particle meter's pill). The kit's glass is for
  controls; the card the mockup draws on the sky is glass too, with words on it. On `--glass` its `--ink-2` labels fell
  to 3.69:1 over the sun in Dusk and 3.44:1 in Graphite, so the card is `--glass-solid` at 80% with the kit's blur,
  depth and shine, and its labels are `--ink`. A glass control inside it (See the board, the meter's Pause) takes tint,
  rim and highlight but no second `backdrop-filter`. A kit class (`lk-glass-card`?) would carry the recipe.
  **In the kit from step 44** (`docs/look.md`, "Glass in glass").
- **The Sun button's sheen on a status chip.** `.lk-sun::after` (the sweep) also draws on `lk-status lk-sun`, which is
  not positioned, so the sheen sweeps the whole page as a full-height band. Step 29 uses `lk-status lk-quiet` for
  Unclaimed instead; the kit should scope the sheen to `.lk-btn.lk-sun`.
  **In the kit from step 44** (`docs/look.md`, "Status chips").
- **Glass in glass.** The kit's `lk-icon` keeps its own `backdrop-filter` inside an `lk-dock`, so the header's menu
  button was a fourth glass layer on a phone's first screen. Step 29 turns it off in its own block (the dock, the card
  and the meter are the three); the kit could do it for every control inside `lk-dock`.
  **In the kit from step 44** (`docs/look.md`, "Glass in glass").
- **The menu curtain**: a modal `<dialog>` filling the screen, its `::backdrop` the scrim with an 18 px blur (none in
  High contrast), its links large in 56 px rows, rising with `--spring`. The portal's phone menu (step 32) may want the
  same.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **The bottom bar**: `lk-dock` used as a fixed bar at the bottom of a phone's screen, hidden until a condition, rising
  with `--spring`. A variant (`lk-dock lk-bottom`) would save each page its own copy.
  **In the kit from step 44** (`docs/look.md`, "Windows and bars").
- **The podium**: three steps of a raised surface, the winner's coral with `--on-coral`, in the order 2, 1, 3. Step 33's
  event results may reuse it.
  **In the kit from step 44** (`docs/look.md`, "Podium, bars and the rail").
- **The score bar**: an 8 px track of `--neutral` at 35%, filled in coral to the score's share of the best. The kit has
  `lk-table` but no bar beside a number.
  **In the kit from step 44** (`docs/look.md`, "Podium, bars and the rail").

## Left out

- **The countdown's units** (days, hrs, min, sec under each well, in the mockup). The site document has no such words
  and step 29 adds none; the four wells are hidden from screen readers, and the card's Countdown term reads the days
  left in words, as before.
- **The board's kicker "Event page · October Circuit · Oct 14"** in the mockup: no such words; the board keeps its own
  kicker.
- **The mockup's challenge results as a list with bars.** The challenges stay tables (each named after its challenge,
  with a bar beside each score), so the roles, the journeys and the claim flow stay as they were.
- **The mockup's event chooser as a glass segmented row.** The prompt asked for underline event tabs; the glass
  segmented row is the challenges'.

## Done differently

- **The lanes' buttons and surfaces follow the prompt**, not the mockup: the first lane is a panel with Clear glass,
  the second and third raised with Cut and Ledge (the mockup has the first raised with a Sun-like button).
- **The lanes stay stacked by default.** The mockup draws them three across; the site's default layout for Pick your
  lane is the stacked one, which is the document's choice, so it stays. The "across" layout (Editor Mode, Arrange)
  gives the mockup's three columns, in the kit's look (the `layout-lanes-across` screenshots).
- **The results tables on a phone**: a name may wrap, with its status chip under it, and the bar is shorter, so rank,
  name, bar and score fit at 320 and 390 without scrolling sideways, with Unclaimed or Claimed under the name. The
  overall standings, with a column for each challenge, still scroll sideways on a phone, as before.
- **The card's tint** is stronger than plain glass (above, "For the kit").
- **The board is on the plain ground**, not the alternate one; Pick your lane is on the alternate ground, so the two
  sections still alternate.
- **Records to beat's kicker** is shown and hidden from screen readers; the section keeps its name (`aria-label`), so
  the name is read once.
- **The sky's stops** are tokens.md's (0, 30, 55, 74, 82%) with no hold behind the heading; the hero is at least 820 px
  tall on a computer so a short window does not push the heading down the sky ([../../themes.md](../../themes.md)).

## The rows

### Header, nav and banner

15 applied, 5 in part, 5 kept as they were, 75 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D0013 | Liquid Glass | drawn | Applied | The dock, the menu button, Register, the bottom bar, the meter pill and the hero card take the kit's glass; no lensing (as step 28). |
| 2 | D3839 | Liquid Glass functional-layer law | drawn | Applied | Glass is on the dock, the controls, the bar and the one card the mockup draws; the sections' panels are opaque. |
| 3 | D0396 | Frosted nav card | drawn | Applied | The header is the kit's `lk-dock`: logo, five links, Register and the menu button, floating 12 px in. |
| 4 | D3473 | Blur-curtain nav scrim |  | Applied | The phone menu's backdrop is the scrim with an 18 px blur (the mockup's 20 px, rounded to the kit's sheet blur); none in High contrast. |
| 5 | D3935 | Extended-backdrop blur mask |  | Not applied | Not applied: it needs a second, taller backdrop layer under the dock, and the first screen keeps to three glass layers. |
| 6 | D3936 | Glass-edge second blur layer |  | Not applied | Not applied: a second blur layer on the dock's edge would be a fourth glass layer on the first screen. |
| 7 | D0174 | Backdrop blur frosting | drawn | Applied | The dock, the bar and the card frost with the kit's `--glass-blur`; 92% tint and no blur without support. |
| 8 | D6528 | Announcement Bar Above The Navbar | drawn | Applied | The banner sits above the dock in its three tones (gold, coral, night). Not dismissible: it was not before, and behaviour stays. |
| 9 | D3010 | Class-scoped theme inversion | drawn | In part | As step 28: a set is one stylesheet, not a class on html. |
| 10 | D3204 | Single alpha-base token |  | Not applied | Not applied: the veils are `color-mix()` of each role (step 28's tokens); one alpha base would change every set. |
| 11 | D0201 | Sticky header |  | Kept | Kept: the header stays fixed at the top, as before. |
| 12 | D2111 | focusgroup arrow navigation |  | Not applied | Not applied: the dock's links are in tab order; arrow keys would be a second, hidden way through five links. |
| 13 | D2108 | Sticky nav scroll-state |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 14 | D0229 | Search-first navigation |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 15 | D4986 | TL;DR Navigation Digest |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 16 | D0237 | Bottom-sheet navigation |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 17 | D2103 | Navigation API interception |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 18 | D2104 | Navigation preload |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 19 | D2117 | bfcache-safe navigation |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 20 | D2112 | Spatial arrow navigation |  | Not applied | Not applied: the dock's links are in tab order; arrow keys would be a second, hidden way through five links. |
| 21 | D5081 | Counter-as-navigation slide deck |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 22 | D2119 | Offline-aware navigation |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 23 | D0207 | Hamburger drawer |  | In part | The phone menu is a full-screen curtain, not a side drawer (the mockup's). |
| 24 | D0213 | Floating pill nav | drawn | Applied | The dock is a floating pill. |
| 25 | D6219 | Sticky project header handoff |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 26 | D6531 | Navbar Type Taxonomy |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 27 | D3167 | Group-dim navigation | drawn | Applied | While one dock link is hovered the others dim to `--ink-3`. |
| 28 | D5893 | Console-Generation Sub-Nav Rail |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 29 | D5555 | Logo right-click asset menu |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 30 | D6534 | Brand X Header Banner |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 31 | D0585 | Arrow-key grid navigation |  | Not applied | Not applied: the dock's links are in tab order; arrow keys would be a second, hidden way through five links. |
| 32 | D1582 | Spatial focus navigation |  | Not applied | Not applied: the dock's links are in tab order; arrow keys would be a second, hidden way through five links. |
| 33 | D3790 | Step-by-step journey navigation |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 34 | D0221 | Sticky in-page subnav |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 35 | D0212 | Bottom tab bar |  | Not applied | Not applied: the bottom bar carries Register only; the section links are in the menu. |
| 36 | D0248 | Persistent dock / player |  | Applied | The phone's bottom bar: price and Register, once the hero has gone by. |
| 37 | D5823 | Filter-inverted sticky header |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 38 | D0708 | Hierarchical zoom navigation |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 39 | D0741 | Interruptible navigation |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 40 | D2357 | Soft-navigation measurement |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 41 | D2358 | Navigation API transitions |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 42 | D1580 | Arrow-key grid navigation |  | Not applied | Not applied: the dock's links are in tab order; arrow keys would be a second, hidden way through five links. |
| 43 | D2799 | Fullscreen with navigation UI |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 44 | D2880 | Soft navigation vitals |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 45 | D3037 | Container-query navigation switch |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 46 | D5412 | Planet-Orbit GIF Table Navigation |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 47 | D5727 | Exclusion-blend project header |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 48 | D2122 | Progressive disclosure nav |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 49 | D0203 | Shrinking header |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 50 | D0204 | Transparent-to-solid header |  | In part | The header gains a fading ground behind the dock once the page scrolls (`.stuck`); the dock itself is glass throughout. |
| 51 | D6156 | Four-corner fixed wordmark header |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 52 | D5268 | Ticket-bar pill header |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 53 | D5900 | Interruptible Animated Scroll-Spy Rail |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 54 | D5879 | Counter-Scaled Docking Filter Pill |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 55 | D0932 | Intent-based navigation |  | Not applied | Not applied: the home page is one document with anchor links; there is no navigation between pages to intercept, measure or switch. |
| 56 | D5737 | Menu-word collapse with persistent till |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 57 | D2124 | Wayfinding scent labels |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 58 | D0205 | Mega menu |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 59 | D6201 | Flip-card wordmark nav |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 60 | D3043 | Hide-on-scroll header |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 61 | D4472 | Detached floating header bar |  | Applied | The dock floats 12 px from the edges, detached from the top. |
| 62 | D5597 | Two-pixel hidden-header lip |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 63 | D3176 | Blurred scrim under open nav |  | Applied | The same scrim and blur as D3473, under the open menu. |
| 64 | D5282 | Self-hiding header after four seconds |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 65 | D5298 | Ticket pill as sole header colour |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 66 | D5319 | Wordmark-scale SVG menu |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 67 | D5019 | Three-delay hover-intent mega menu |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 68 | D5130 | Menu-as-homepage with logo descent |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 69 | D4962 | Product-switcher docs mega-menu |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 70 | D5889 | Named-Timeline Nav Recolour On Hero Exit |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 71 | D0208 | Fullscreen overlay nav |  | Applied | The phone menu: a modal dialog over the whole screen, large links, a close button. |
| 72 | D5794 | Section-aware dock with scoped search |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 73 | D5284 | Announcement-bar strip |  | Applied | Same as D6528: the strip above the dock. |
| 74 | D0219 | Scrollspy highlight |  | Applied | The dock marks the section on screen (`aria-current="location"`, from an IntersectionObserver). |
| 75 | D2113 | Multiple skip links |  | Not applied | Not applied: one page with one main; one skip link is enough. |
| 76 | D5546 | Offset-latched attribution header |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 77 | D0245 | Segmented control |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 78 | D5473 | Section-Colour Navbar Repaint |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 79 | D5859 | Sticky pill scrollspy |  | In part | The dock is a sticky pill with a scroll spy (D0219); no sliding highlight. |
| 80 | D5592 | Sticky glass card in shoppable media |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 81 | D0583 | Skip links |  | Kept | Kept: the page's one skip link to the main content. |
| 82 | D5595 | Five-column mobile dock |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 83 | D0382 | Side drawer / sheet |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 84 | D0239 | Roving-tabindex menus |  | Not applied | Not applied: the menu is a list of links in tab order, not an ARIA menu. |
| 85 | D0216 | Breadcrumbs |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 86 | D0597 | Live-region announcements |  | Kept | Kept: the toasts' live region, unchanged. |
| 87 | D4427 | Logo-anchored estate switcher |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 88 | D0744 | Focus handoff on navigate |  | Applied | Opening the menu puts focus on Close; closing it gives focus back to the menu button. |
| 89 | D4445 | Focus-within smooth scroll |  | Not applied | Not applied: smooth scrolling is the page's own (D0220). |
| 90 | D4528 | Measured header height as root token |  | In part | The banner's height is a token (`--sc-bh`) that the hero and the menu offset by; set in CSS, not measured. |
| 91 | D3785 | Kebab overflow menu |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 92 | D0220 | Smooth anchor scrolling |  | Kept | Kept: smooth anchor scrolling, off under reduced motion and Motion off (ui.css). |
| 93 | D0233 | Magnetic nav items |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 94 | D0387 | Inline banner alert |  | Kept | The banner is the inline alert; its words and links are as before. |
| 95 | D0074 | Sticky section stacking |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 96 | D5775 | Blur-and-tint sticky hero dissolve |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 97 | D6121 | Filter-inverted header over dark sections |  | Not applied | Not applied: the mockup's header is a dock, a curtain and a banner; this pattern is none of them. |
| 98 | D5615 | Three-storey sticky collapse |  | Not applied | Not applied: the dock stays put and the same size, so Register is always one tap away; the mockup does not hide, shrink or restack it. |
| 99 | D0088 | Mega-nav panel layout |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |
| 100 | D0236 | Drill-in mobile menu |  | Not applied | Not applied: five links to sections of one page need no structure beyond a list (and, on a phone, the curtain). |

### Hero and next event

17 applied, 4 in part, 4 kept as they were, 75 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D5265 | Glass product pill on campaign hero | drawn | Applied | The next event is one glass card on the sky: date tile, facts, countdown, See the board and the spots chip. |
| 2 | D0354 | Glass card | drawn | Applied | The card is glass on a stronger tint (`--glass-solid` at 80%) so its words keep 4.5:1 over the sun in every set; see "For the kit". |
| 3 | D0182 | Specular highlight sweep | drawn | Applied | The kit's Sun button sheen on the header's Register and the bar's; none under reduced motion or Motion off. |
| 4 | D0175 | Refraction & lensing highlights | drawn | Applied | The kit's rim and specular on the card and the meter (the card's `::after` shine). |
| 5 | D0768 | Chromatic dispersion | drawn | Applied | The kit's 1 px fringe on the glass controls; off in High contrast. |
| 6 | D0151 | OKLCH palette system | drawn | Applied | Every colour on the hero is a set token (OKLCH, step 28). |
| 7 | D3997 | Three-input LCH theme engine | drawn | In part | As step 28: the sets are written out, not computed in the browser. |
| 8 | D3009 | Three-layer colour indirection | drawn | Applied | Swatch, role and component: the hero uses roles and the kit's component tokens only. |
| 9 | D3373 | Mode-invariant brand accent | drawn | Applied | The sun, the coral tile and Register are the same coral in every set. |
| 10 | D3453 | Reduced-motion as a hard gate | drawn | Applied | Under reduced motion or Motion off: no sheen, no countdown dip, the menu does not rise, the water is still. |
| 11 | D0060 | Full-bleed hero | drawn | Applied | The hero is full-bleed: sky, sea, sun and reflection to the edges. |
| 12 | D0114 | Oversized hero type | drawn | Applied | The heading is `--fs-hero`, the kit's largest step. |
| 13 | D1345 | Oversized display headlines | drawn | Applied | Same as D0114. |
| 14 | D4937 | Academy home serif tri-CTA hero |  | Not applied | Not applied: Register keeps its word and its Sun button; the card's one control is See the board. |
| 15 | D0017 | Aurora gradient mesh |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 16 | D3413 | Webm-first ambient heroes |  | Not applied | Not applied: the hero's moving layer is the particle water; a video would be a second set-piece (one PERF=H per page). |
| 17 | D5260 | Wordmark-over-campaign hero |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 18 | D5464 | Scrub-Tuned Hero Parallax And Footer Scale-In |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 19 | D4392 | Preview hero register |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 20 | D4326 | Masked hero video with motion-reduce hide |  | Not applied | Not applied: the hero's moving layer is the particle water; a video would be a second set-piece (one PERF=H per page). |
| 21 | D5084 | Watch-first hero link delay |  | Not applied | Not applied: the hero's moving layer is the particle water; a video would be a second set-piece (one PERF=H per page). |
| 22 | D4881 | three.js particle marketing hero |  | Kept | The particle water stays the page's one set-piece (shore.js), unchanged. |
| 23 | D3963 | Progressive six-layer hero stack |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 24 | D6149 | Scroll-mapped hero blur-out |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 25 | D0410 | Hero background video |  | Not applied | Not applied: the hero's moving layer is the particle water; a video would be a second set-piece (one PERF=H per page). |
| 26 | D0467 | Headline scrub typography |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 27 | D6114 | Frame-stepped hero reveal grammar |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 28 | D4548 | Docs hero as code sample with language tabs |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 29 | D0169 | Mesh gradient fields |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 30 | D4482 | Illustration hues as hero grounds |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 31 | D6425 | Aspect-ratio container rack hero |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 32 | D5383 | Drifting Piano-Roll Hero Bed |  | Not applied | Not applied: the particle water is the page's one set-piece; a second canvas or shader would cost the frame budget. |
| 33 | D0079 | Rule-of-thirds hero |  | Applied | The sun sits at 67% across on a computer and 76% on a phone, off the words. |
| 34 | D5149 | Parting-figures scroll hero |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 35 | D5551 | Tiered PRO profile hero layouts |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 36 | D5783 | Wordmark plate as tile and hero |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 37 | D6447 | Trigonometric unit-strip hero aspect |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 38 | D5090 | Awards-as-hero overlay |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 39 | D5185 | Wall-of-specimens hero |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 40 | D5459 | Mux HLS Hero Behind Static Wordmark |  | Not applied | Not applied: the hero's moving layer is the particle water; a video would be a second set-piece (one PERF=H per page). |
| 41 | D5485 | Two-Speed Hero Slide With Content Lead |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 42 | D4929 | Model page as hero-plus-changelog |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 43 | D0255 | Gradient CTA |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 44 | D3993 | Countdown-border notification |  | Not applied | Not applied: the countdown is the card's four wells, ticking once a second; no other countdown face. |
| 45 | D4570 | Seven-segment countdown face |  | In part | The countdown is four wells of tabular figures; no seven-segment face, which would be a new font. |
| 46 | D0116 | Kinetic headline loops |  | Not applied | Not applied: the heading is still words on the sky; moving or recoloured type would cost its measured contrast. |
| 47 | D5784 | Brand-plate hero with house-grey body |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 48 | D6340 | Tick-ruler hero progress |  | Not applied | Not applied: the countdown is the card's four wells, ticking once a second; no other countdown face. |
| 49 | D4550 | Composer as marketing hero |  | Not applied | Not applied: the particle water is the page's one set-piece; a second canvas or shader would cost the frame budget. |
| 50 | D5304 | Corner-split typographic hero |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 51 | D6062 | Joy-Con Aspect Grid Hero |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 52 | D5476 | Stepped Watercolour Sprite-Mask Reveal |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 53 | D4475 | Slug-hashed hero art direction |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 54 | D4608 | Lazy stage behind a static hero |  | Kept | Kept: the water starts after the hero is drawn; the hero's words do not wait for it. |
| 55 | D0097 | Deconstructed hero |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 56 | D5164 | Voronoi pulse network hero |  | Not applied | Not applied: the particle water is the page's one set-piece; a second canvas or shader would cost the frame budget. |
| 57 | D2320 | Cooldown countdown feedback |  | Not applied | Not applied: the countdown is the card's four wells, ticking once a second; no other countdown face. |
| 58 | D4544 | Centred research hero stack |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 59 | D6158 | Pointer-driven variable-font headline instrument |  | Not applied | Not applied: the heading is still words on the sky; moving or recoloured type would cost its measured contrast. |
| 60 | D1174 | Time-of-day gradient |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 61 | D6513 | Payoff-Word Accent Headline |  | Not applied | Not applied: the heading is still words on the sky; moving or recoloured type would cost its measured contrast. |
| 62 | D5443 | Scroll-Shrinking Hero Logo Formula |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 63 | D1290 | Fluid hero scaling |  | Applied | The heading's size is the kit's fluid `--fs-hero`. |
| 64 | D3178 | Card-fan hero with per-slot geometry |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 65 | D3182 | Scroll-retract hero stage |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 66 | D3862 | Base-hero type ramp |  | Applied | Kicker, heading and card follow the kit's type ramp. |
| 67 | D6162 | Pre-rendered ASCII pre hero |  | Not applied | Not applied: the particle water is the page's one set-piece; a second canvas or shader would cost the frame budget. |
| 68 | D4354 | Paused-until-played hero intro |  | Not applied | Not applied: the hero shows its words at once; no intro to play or gate. |
| 69 | D4878 | Pinned-hero React feed |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 70 | D4422 | Small-viewport-first hero heights |  | Applied | The hero is at least 690 px tall on a phone, 820 to 900 px (and 92svh) on a computer. |
| 71 | D5208 | CMS-generated hero weight keyframe |  | Not applied | Not applied: the heading is still words on the sky; moving or recoloured type would cost its measured contrast. |
| 72 | D5446 | Live Hello-World As Engine Hero |  | Not applied | Not applied: the particle water is the page's one set-piece; a second canvas or shader would cost the frame budget. |
| 73 | D3701 | Hidden-tab timer pause |  | Not applied | Not applied: the countdown reads the clock at each tick, so a paused timer in a hidden tab is right when it comes back. |
| 74 | D4682 | Hero tokens with variation axes |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 75 | D4320 | Forty-seven-image hero cycle |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 76 | D5131 | Pinned hero with logo retreat |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 77 | D5148 | Breakpoint-gated hero intro |  | Not applied | Not applied: the hero shows its words at once; no intro to play or gate. |
| 78 | D0629 | Character countdown |  | Not applied | Not applied: the countdown is the card's four wells, ticking once a second; no other countdown face. |
| 79 | D1159 | CSS mesh gradient |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 80 | D1197 | Mesh gradient tooling |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 81 | D4292 | WebGL-mirrored serif hero |  | Not applied | Not applied: the particle water is the page's one set-piece; a second canvas or shader would cost the frame budget. |
| 82 | D5814 | Five-degree hero tilt |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 83 | D6173 | Universal transition reset with masked hero |  | Not applied | Not applied: a hero of another kind; the mockup draws the sky, the words and one card. |
| 84 | D6254 | Scroll-dissolved scatter hero |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 85 | D1164 | Gradient text |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 86 | D3274 | GPU-tiered progressive hero |  | Kept | Kept: the particle water already steps its count down on a phone and hides its meter when it cannot run. |
| 87 | D5524 | Five live WebGL2 canvases as hero |  | Not applied | Not applied: the particle water is the page's one set-piece; a second canvas or shader would cost the frame budget. |
| 88 | D5530 | Live-canvas engine-vendor hero |  | Not applied | Not applied: the particle water is the page's one set-piece; a second canvas or shader would cost the frame budget. |
| 89 | D4835 | Date-aware brand widget |  | Applied | The card shows the featured event's month and day in the tile, from the events the page already has. |
| 90 | D5092 | Off-the-shelf shader hero |  | Not applied | Not applied: the particle water is the page's one set-piece; a second canvas or shader would cost the frame budget. |
| 91 | D4567 | Bezier-sampled colour-mix scrim |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 92 | D0297 | Section-end CTA rhythm |  | Kept | The lanes end the top half with a button each, as before. |
| 93 | D1152 | Radial gradient |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 94 | D1189 | Image scrim gradient |  | In part | The sea mask fades the lines under the sun; no photo scrim (there is no photo). |
| 95 | D2592 | Gradient contrast safety zone |  | In part | The sky's stops (0, 30, 55, 74, 82%) keep the kicker and heading on the sky's top two and three stops, measured by the themes test; no extra scrim. |
| 96 | D0457 | Parallax depth layers |  | Not applied | Not applied: nothing on the hero moves with the scroll; motion is the two springs, and the water. |
| 97 | D5943 | Hour-by-day sky matrix |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 98 | D1161 | Aurora / blob field |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 99 | D6290 | Hover-Rerolled Blob CTA |  | Not applied | Not applied: the sky is the set's five stops and the sun; another gradient would fight the water and the measured contrast. |
| 100 | D4522 | Product-keyed CTA verb |  | Not applied | Not applied: Register keeps its word and its Sun button; the card's one control is See the board. |

### Intro and promise

21 applied, 1 in part, 0 kept as they were, 78 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D0141 | All-caps eyebrow kickers | drawn | Applied | Each section's kicker is the kit's `lk-kicker` with the sun dash. |
| 2 | D0144 | text-wrap balance & pretty | drawn | Applied | Headings balance (ui.css); the lede wraps pretty. |
| 3 | D0101 | Fluid type scale |  | Applied | The promise is fluid (`clamp()`), between 1.875 and 2.75 rem. |
| 4 | D1228 | text-wrap: balance | drawn | Applied | Same as D0144: the big promise balances. |
| 5 | D1323 | Fluid type with clamp |  | Applied | Same as D0101. |
| 6 | D1327 | text-wrap: balance |  | Applied | Same as D1228. |
| 7 | D4431 | Pretty-over-balance wrap budget |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 8 | D1270 | Reading-measure constraints | drawn | Applied | The lede is at most 38ch. |
| 9 | D1253 | Fluid type scale |  | Applied | Same as D0101. |
| 10 | D1229 | text-wrap: pretty |  | Applied | The lede is `text-wrap: pretty`. |
| 11 | D1328 | text-wrap: pretty |  | Applied | Same as D1229. |
| 12 | D0106 | Display + body pairing | drawn | Applied | Barlow Condensed for display, Barlow for body (the fonts the site had). |
| 13 | D4565 | Per-body intro schedule |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 14 | D5739 | Highlighter-band page title | drawn | Applied | The promise's bold words carry a coral band at 55% behind them; ink on it is 4.5:1 or more in every set (tested). |
| 15 | D2072 | Custom Highlight API |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 16 | D4331 | Additive leading constants |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 17 | D5180 | Squarespace fluid type formula |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 18 | D4440 | Single-leading body ladder |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 19 | D3023 | Pretty body wrapping |  | Applied | Same as D1229. |
| 20 | D3959 | Cookie-gated one-time intro |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 21 | D5742 | Holdings count as lede |  | Not applied | Not applied: the intro is a promise and a lede; this pattern has nothing to work on there. |
| 22 | D0140 | Small caps + tracking labels | drawn | Applied | Kickers and the dock's links are small caps with tracking. |
| 23 | D1325 | Modular type scale |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 24 | D3831 | Fifteen-role Material type scale |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 25 | D5059 | CSS intro watchdog |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 26 | D0107 | Serif revival editorial |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |
| 27 | D4419 | Two-regime breakpoint type scale |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 28 | D6160 | Two-regime fluid type formula |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 29 | D1349 | Reading-mode typography |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 30 | D0028 | Editorial / magazine |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |
| 31 | D3096 | Sticky scroll-intro globe |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 32 | D5052 | Storage-flagged one-time intro |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 33 | D6110 | Intro-then-loop video pair |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 34 | D4892 | Color-picker intro-then-wipe pair |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 35 | D6443 | Handoff-Delayed Word Intro |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 36 | D0076 | Centered narrow measure |  | In part | The lede has a narrow measure; the promise beside it takes the other column on a computer. |
| 37 | D2026 | reading-flow ordering |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 38 | D3016 | Serif body, sans headings |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |
| 39 | D5641 | Section-tracking document title |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 40 | D0145 | Justified + hyphenated editorial |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |
| 41 | D6505 | Tracking-In Contraction With Line Reflow |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 42 | D1324 | Optical-linked fluid type |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 43 | D0055 | Bento grid |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 44 | D0680 | Choreography hierarchy |  | Not applied | Not applied: the promise and the lede are the two levels the intro needs; nothing moves with the scroll. |
| 45 | D1048 | Grayscale-first hierarchy |  | Not applied | Not applied: the promise and the lede are the two levels the intro needs; nothing moves with the scroll. |
| 46 | D2551 | Isolation effect emphasis |  | Not applied | Not applied: the promise and the lede are the two levels the intro needs; nothing moves with the scroll. |
| 47 | D3022 | Balanced headline wrapping |  | Applied | Same as D1228. |
| 48 | D3458 | Optical tracking table |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 49 | D3219 | Server-rendered syntax highlighting |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 50 | D3381 | Dual-theme inline-variable highlighting |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 51 | D6095 | Paragraph outranking the heading |  | Not applied | Not applied: the promise and the lede are the two levels the intro needs; nothing moves with the scroll. |
| 52 | D3821 | Disclosure at body contrast |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 53 | D2666 | Fluid tracking |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 54 | D4251 | Scroll-locking intro loader |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 55 | D5175 | Three-door intro chooser |  | Not applied | Not applied: the page shows its words at once; no intro to schedule, gate or skip. |
| 56 | D3032 | Hard measure cap |  | Applied | Same as D1270. |
| 57 | D3836 | SF Pro tracking curve |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 58 | D6569 | Shared Left Edge For Headings And Text |  | Applied | Kicker, promise and lede share the container's left edge. |
| 59 | D0112 | Code-native editorial |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |
| 60 | D2076 | Edge-lit rim highlight |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 61 | D6431 | Timed deep-link highlighter wash |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 62 | D0366 | Comparison highlight card |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 63 | D0623 | Dropzone highlight |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 64 | D1474 | Scroll-linked nav highlight |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 65 | D5328 | Rising highlighter link |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 66 | D3100 | Highlight-marker text spans |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 67 | D4722 | Instant-in highlight fade |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 68 | D5186 | Fourteen-request portfolio |  | Not applied | Not applied: the intro is a promise and a lede; this pattern has nothing to work on there. |
| 69 | D4955 | First-party Ads reference highlighter |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 70 | D4357 | Band-sliced clamp widths |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 71 | D0149 | Dynamic line-length guard |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 72 | D0434 | Full-bleed editorial breaks |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |
| 73 | D3794 | Competitor compare page |  | Not applied | Not applied: the promise has one highlight, the band (D5739); no other text is marked. |
| 74 | D3887 | Primer role colours and leading ratios |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 75 | D6386 | Masked twin reading line |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 76 | D5293 | Signage-cut heading face |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 77 | D2027 | reading-order override |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 78 | D3454 | Dark mode as a measured pixel |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 79 | D4539 | Errata line in the article body |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 80 | D3890 | Two-step responsive type scale |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 81 | D0400 | Surface token hierarchy |  | Applied | Panel, raised and well: the kit's three surface depths (the lanes and the board). |
| 82 | D3896 | Stepped heading tracking |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 83 | D4014 | Measure axiom in ch |  | Applied | Same as D1270: the measure is in ch. |
| 84 | D0008 | Swiss / International Style |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |
| 85 | D2646 | Text-wrap stability in inputs |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 86 | D1332 | line-clamp truncation |  | Not applied | Not applied: the intro's words are short and set in the document; none is cut off. |
| 87 | D0063 | Single-column long-form |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 88 | D0081 | Fluid intrinsic sizing |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 89 | D3193 | Fluid headings, fixed body |  | Applied | Headings are fluid; body text keeps the site's size. |
| 90 | D3764 | Express-pay checkout with pinned summary |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 91 | D2141 | Scroll-driven CTA emphasis |  | Not applied | Not applied: the promise and the lede are the two levels the intro needs; nothing moves with the scroll. |
| 92 | D4852 | Two-framework editorial split |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |
| 93 | D1326 | Vertical rhythm system |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 94 | D0029 | Dark editorial |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |
| 95 | D0217 | Reading progress indicator |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 96 | D2179 | scroll-state snapped emphasis |  | Not applied | Not applied: the promise and the lede are the two levels the intro needs; nothing moves with the scroll. |
| 97 | D0456 | Reading progress bar |  | Not applied | Not applied: the intro is two short paragraphs; the measure and wraps are set once (D1270, D1229). |
| 98 | D0513 | 3D tilt tracking |  | Not applied | Not applied: the kit's type ramp and tracking (step 28) are the one scale. |
| 99 | D2336 | Lead-and-follow hierarchy |  | Applied | The promise leads, the lede and the registered line follow in `--ink-2`. |
| 100 | D1092 | Editorial two-color print |  | Not applied | Not applied: the site keeps its two Barlow faces; no new font or editorial grid. |

### Records to beat and photo strip

11 applied, 0 in part, 8 kept as they were, 81 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D2305 | Tabular-figure number roll |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 2 | D0830 | Count-up KPI cards |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 3 | D5639 | State-attribute dialog lightbox |  | Not applied | Not applied here: the viewer is step 31's. |
| 4 | D0369 | KPI stat card | drawn | Applied | Each record is a well with its figure large and its label small. |
| 5 | D1431 | Number / odometer tween |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 6 | D6069 | Engine Showcase As Static Thumbnail Index |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 7 | D0474 | Odometer number rolls |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 8 | D0405 | Blur-up LQIP |  | Not applied | Not applied: the thumbnails are small and sized in advance; the waiting state is the kit's placeholder tile. |
| 9 | D0610 | Animated counter |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 10 | D6537 | Open-State Navbar Screenshot Pair |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 11 | D1314 | Tabular figures | drawn | Applied | The records' figures, the countdown and the board's points are tabular (`--num`). |
| 12 | D4946 | Tabular figures in the docs pricing register |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 13 | D5071 | Horizontal-infinite lazy strip |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 14 | D1487 | Scroll-triggered counters |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 15 | D6137 | Odometer loader with collapsing hundreds |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 16 | D1468 | Snap-aligned carousel | drawn | Kept | The carousel layout snaps, as before (sections.css); the arrows are now the kit's icon buttons. |
| 17 | D0142 | Tabular numerals | drawn | Applied | Same as D1314. |
| 18 | D0844 | Chart skeleton states |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 19 | D3757 | Leaderboard with movers view |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 20 | D5363 | Collective Odometer Length Meter |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 21 | D6549 | Full-Page Scroll Recording Preview |  | Not applied | Not applied: nothing in the section changes with the scroll. |
| 22 | D4660 | Rotation governor state machine |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 23 | D4337 | Enhanced-or-base state machine |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 24 | D5715 | Linked-metadata artwork record |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 25 | D3462 | Template-of-record OS family |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 26 | D5203 | Foundry presence counter |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 27 | D2225 | Lazy gallery hydration |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 28 | D6123 | ASCII throbber in a counter pseudo-element |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 29 | D6050 | Static-Dynamic Split Track Canvases |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 30 | D2050 | Scroll-state layout adaptation |  | Not applied | Not applied: nothing in the section changes with the scroll. |
| 31 | D1465 | Scroll-snap mandatory | drawn | Kept | Kept: the carousel is `scroll-snap-type: x mandatory`. |
| 32 | D6179 | Ink-tint ratio placeholder |  | Not applied | Not applied: the thumbnails are small and sized in advance; the waiting state is the kit's placeholder tile. |
| 33 | D2219 | Native scroll-marker carousel |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 34 | D1494 | Container scroll-state queries |  | Not applied | Not applied: nothing in the section changes with the scroll. |
| 35 | D5013 | Thumbnail ratio tokens | drawn | Applied | The strip's tiles are 4:5; the board's media cards keep the media ratio. |
| 36 | D6332 | Sprite-strip cursor mask with intersect composite |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 37 | D6333 | Pointer-lerped pinned thumbnail dock |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 38 | D5269 | Carousel-axis parallax |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 39 | D3448 | Probe-div viewport metrics |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 40 | D0370 | Sparkline stat card |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 41 | D0473 | Scroll-triggered counters |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 42 | D6194 | Filter-state document title |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 43 | D5361 | Timeframe-Switched Rate Counters |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 44 | D5557 | Recording-or-screenshot media toggle |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 45 | D5378 | Sampled-Stroke Doodle Recorder |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 46 | D3447 | Lazy-load as a keyframe |  | Kept | Kept: the strip's images are lazy, below the first screen. |
| 47 | D6334 | Aspect-ratio-timed hover specimen marquee |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 48 | D6364 | Snapshot-Slide Track Conveyor |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 49 | D5544 | Counter label as listing h1 |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 50 | D0422 | Filmstrip thumbnail rail |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 51 | D0601 | Button state quartet |  | Applied | The claim buttons are the kit's Clear glass with its hover, press, focus and disabled states. |
| 52 | D0603 | Loading-state button |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 53 | D0634 | Empty-state nudge |  | Kept | Kept: the board's waiting state and "no results yet" words, in the new shape. |
| 54 | D2306 | status versus alert roles |  | Kept | Kept: the claim's answer is a status (toast), not an alert. |
| 55 | D2245 | Scroll-state scrollable affordance |  | Not applied | Not applied: nothing in the section changes with the scroll. |
| 56 | D1209 | Container scroll-state queries |  | Not applied | Not applied: nothing in the section changes with the scroll. |
| 57 | D4703 | Held-slider magnification state |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 58 | D4578 | Brighten-plus-state-layer docs hover |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 59 | D5275 | Holding-state storefront |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 60 | D0416 | Lightbox viewer |  | Kept | Kept: a tile opens the viewer, as before (its look is step 31's). |
| 61 | D6525 | Aspect-Fit Dialog Video Player |  | Not applied | Not applied here: the viewer is step 31's. |
| 62 | D1371 | Numeric property counters |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 63 | D3984 | Counter-scaled nested reveal |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 64 | D5480 | Icon-Thumbnail Pagination With Pause |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 65 | D6073 | Inline-Turbulence CRT Static Layer |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 66 | D5843 | Cursor-anchored canvas filmstrip |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 67 | D5191 | Counter-zoom card hover |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 68 | D5665 | Skew-Counterskew Remote Control Grid |  | Not applied | Not applied: the records are fixed figures; animating them would add a motion and no information. |
| 69 | D5984 | Static-Array Client-Side Webring |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 70 | D0197 | Status color system |  | Applied | Unclaimed, Claim and Claimed are the kit's status chips (quiet, glass button, ok). |
| 71 | D0341 | Autosave status indicator |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 72 | D2249 | Static reduced-motion narrative |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 73 | D0746 | URL-synced UI state |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 74 | D0860 | First-use empty state |  | Kept | Same as D0634. |
| 75 | D0918 | Tool-use status line |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 76 | D1044 | Semantic status set |  | Applied | Same as D0197. |
| 77 | D1128 | Status palette semantics |  | Applied | Same as D0197. |
| 78 | D1953 | Tool-use status surface |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 79 | D3074 | Disclosure ARIA as the state source |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 80 | D3224 | Cross-fading icon state machine |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 81 | D3230 | Strike-through unsupported state |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 82 | D3441 | State-layer constant |  | Applied | The kit's state layers (`color-mix()` of the base) on every button. |
| 83 | D3780 | Status dot with text twin |  | Applied | Each status chip has its word, never colour alone. |
| 84 | D3828 | State-layer opacity quartet |  | Applied | Same as D3441. |
| 85 | D5798 | Pinned-state sentinel at threshold one |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 86 | D4480 | Nestable tri-state mode attribute |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 87 | D4507 | Stuck-state hairline by scroll-state query |  | Not applied | Not applied: nothing in the section changes with the scroll. |
| 88 | D4625 | Per-source status ledger |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 89 | D0406 | BlurHash / ThumbHash placeholders |  | Not applied | Not applied: the thumbnails are small and sized in advance; the waiting state is the kit's placeholder tile. |
| 90 | D3975 | Blur-placeholder video frame |  | Not applied | Not applied: the thumbnails are small and sized in advance; the waiting state is the kit's placeholder tile. |
| 91 | D0408 | Aspect-ratio reservation |  | Kept | Kept: every image has its width and height, and each tile its ratio. |
| 92 | D2201 | sizes=auto lazy images |  | Not applied | Not applied: the images already carry `loading="lazy"` and fixed thumbnails; `sizes=auto` needs srcset, which the thumbnails do not have. |
| 93 | D6417 | Inert Off-Screen Carousel Slides |  | Not applied | Not applied: the carousel's off-screen tiles are still photos a person may scroll to; making them inert would hide them from the keyboard. |
| 94 | D0645 | Stateful icon morphs |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 95 | D2325 | Interruptible feedback states |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 96 | D2418 | Statistical control chart |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 97 | D5863 | Triple-Cloned Momentum Carousel |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 98 | D3026 | Tuned underline metrics |  | Not applied | Not applied: the records are four fixed figures and a strip of photos; this pattern has no state or data to show there. |
| 99 | D6126 | Footnote-and-thumbnail cross hover |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |
| 100 | D5254 | Live tide and weather strip |  | Not applied | Not applied: the strip is a grid, or a native snapping row (D1465); no extra carousel machinery. |

### Pick your lane

8 applied, 2 in part, 2 kept as they were, 88 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D2128 | corner-shape CTA geometry | drawn | Applied | The lanes' buttons by rank: Clear glass, Cut and Ledge (the prompt's order). |
| 2 | D2176 | corner-shape surfaces | drawn | In part | The lanes take the kit's panel radii; squircle corners only on the Sun button (step 28). |
| 3 | D4991 | Shape-coded emphasis hierarchy | drawn | Applied | First lane primary (Clear glass on a panel), second and third quieter (Cut, Ledge, on raised). |
| 4 | D3432 | Relative-color state layers | drawn | Applied | Hover and press tints from each button's own colour (the kit). |
| 5 | D1218 | corner-shape squircle | drawn | Applied | The Sun buttons (Register) are squircles where `corner-shape` is supported. |
| 6 | D4975 | Bevel-diamond Shape Primitive |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 7 | D0365 | Pricing tier cards |  | Not applied | Not applied: the lanes are three ways in, not prices or tiers to compare. |
| 8 | D3781 | Selectable tile cards |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 9 | D0358 | Hover-lift card |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 10 | D3798 | Onboarding checklist card |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 11 | D3829 | Material shape scale with increased steps |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 12 | D0394 | Squircle radius system |  | In part | Same as D1218: squircle on the Sun button only. |
| 13 | D5575 | Hover-yielding corner ribbon |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 14 | D0431 | Shaped image masks |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 15 | D4434 | Shape-library stepped spinner |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 16 | D3311 | Shape-morph hover |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 17 | D4527 | Numbered step rail with edge bar |  | Not applied | Not applied: the lanes are three choices side by side, not steps in order. |
| 18 | D6071 | Shadow-Lift Example Card Wall |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 19 | D5517 | State-in-path map with gated data plane |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 20 | D3755 | Favourites save list |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 21 | D0359 | 3D tilt card |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 22 | D3822 | Unbundled consent choices |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 23 | D6283 | Hue-Swapped Five-Layer Tier Gradients |  | Not applied | Not applied: the lanes are three ways in, not prices or tiers to compare. |
| 24 | D4489 | Sixty-millisecond hover tier |  | Not applied | Not applied: the lanes are three ways in, not prices or tiers to compare. |
| 25 | D5870 | Catalog Card Grammar With Stacked-Shadow Groups |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 26 | D0246 | Stepper / wizard rail |  | Not applied | Not applied: the lanes are three choices side by side, not steps in order. |
| 27 | D5720 | Custom-property column stepper |  | Not applied | Not applied: the lanes are three choices side by side, not steps in order. |
| 28 | D3065 | Bounded zoom stepper |  | Not applied | Not applied: the lanes are three choices side by side, not steps in order. |
| 29 | D6435 | Engine-Tokened Card Clip Progress |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 30 | D6198 | Five-percent-step ratio observer |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 31 | D0372 | Hover-reveal meta card |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 32 | D0373 | Skeleton card |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 33 | D5232 | Serial-numbered story cards |  | Applied | Each lane carries its number large (01, 02, 03) in `--num`. |
| 34 | D2145 | Escalating confirmation tiers |  | Not applied | Not applied: the lanes are three ways in, not prices or tiers to compare. |
| 35 | D5621 | Three-tier strike price |  | Not applied | Not applied: the lanes are three ways in, not prices or tiers to compare. |
| 36 | D0392 | Sticky summary card |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 37 | D0352 | Elevation shadow card | drawn | Applied | The second and third lanes and the podium's winner step are `lk-raised`. |
| 38 | D2187 | content-visibility cards |  | Not applied | Not applied: the board is short; content-visibility would move its height while scrolling, and the screenshots with it. |
| 39 | D1137 | Brand personality via hue |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 40 | D6122 | Hover strobe through stepped visibility |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 41 | D6262 | Latest-or-shuffle featured toggle |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 42 | D5908 | Character-count stepped wipe |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 43 | D0086 | Scrollytelling stage + steps |  | Not applied | Not applied: the lanes are three choices side by side, not steps in order. |
| 44 | D2149 | Segmented primary action |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 45 | D6026 | Fixed-Corner Pagedoll Sprite |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 46 | D3818 | Permanent dismissal option |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 47 | D6205 | Card-over-texture split PDP |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 48 | D6064 | Scrolling-Gradient Selected Border |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 49 | D5951 | Padding-indent list hover |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 50 | D5418 | Twelve-FPS Stepped Motion Doctrine |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 51 | D0319 | Multi-step wizard |  | Not applied | Not applied: the lanes are three choices side by side, not steps in order. |
| 52 | D1023 | Lightness-stepped scale |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 53 | D3893 | Ten-step role scale |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 54 | D3898 | Twelve-step scale semantics |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 55 | D5373 | Five-Step Duration Token Ladder |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 56 | D5876 | Hover-Played Rive Marketplace Card |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 57 | D0476 | SVG path draw progress |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 58 | D1513 | Hover spotlight on cards |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 59 | D1515 | 3D tilt card |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 60 | D5472 | Buffered Tilt Card With Shine And Flip |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 61 | D3946 | Stretchy-arrow path hover |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 62 | D5366 | Hands-Grab Card Choreography |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 63 | D6049 | Bevel-As-Four-Border-Colours OS Tokens |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 64 | D6401 | Drifting Note Cards Paused On Hover |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 65 | D0368 | Profile card |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 66 | D6488 | Spring-driven shape morph |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 67 | D0351 | Standard content card |  | Applied | The lanes are content cards: number, heading, words, one button. |
| 68 | D2180 | View-transition card morph |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 69 | D2188 | Link-overlay block card |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 70 | D2193 | Aspect-locked media card |  | Applied | The board's media cards keep their ratio (D5013). |
| 71 | D1531 | Hover lift + shadow |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 72 | D3753 | Grid-list view switcher |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 73 | D5559 | Tier-coloured fifth score row |  | Not applied | Not applied: the lanes are three ways in, not prices or tiers to compare. |
| 74 | D4592 | Overshoot-penalised relaxation step |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 75 | D5216 | Brand-triad stepped loader |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 76 | D5825 | Corner-bracket specimen frame |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 77 | D4640 | Geometric poster concept card |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 78 | D5558 | Palette-dot card facets |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 79 | D2195 | Optical corner alignment |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 80 | D5190 | Stepped column ladder thumbs |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 81 | D4531 | Tinted-band catalogue card |  | Not applied | Not applied: the lanes are three kit cards with one button each; the mockup draws no other card treatment. |
| 82 | D0920 | Agent plan timeline |  | Not applied | Not applied: the lanes are three choices side by side, not steps in order. |
| 83 | D1952 | Agent plan timeline |  | Not applied | Not applied: the lanes are three choices side by side, not steps in order. |
| 84 | D5780 | Card-wide focus via has-focus-visible |  | Not applied | Not applied: each lane's button is its own focus stop; a card-wide ring would cover the words. |
| 85 | D0748 | Multi-step wizard rail |  | Not applied | Not applied: the lanes are three choices side by side, not steps in order. |
| 86 | D5458 | Nine-Step White Alpha Ladder |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 87 | D3863 | Sixteen-step brand and two-percent grey |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 88 | D4012 | Step-rounded fluid sizing |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 89 | D6347 | Index-stepped case gallery with paused engine |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 90 | D4373 | Eight-spoke stepped spinner |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 91 | D4554 | Line-height-stepped prompt carousel |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 92 | D5511 | One-tick steps(60) opening-hours clock |  | Not applied | Not applied: nothing in the lanes loads, counts or moves. |
| 93 | D0463 | Scrollytelling step-driver |  | Not applied | Not applied: the kit gives each button one motion; the lanes themselves do not move. |
| 94 | D2980 | Risk-tiered approval routing |  | Not applied | Not applied: the lanes are three ways in, not prices or tiers to compare. |
| 95 | D3001 | Single 17-step neutral spine |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 96 | D3042 | Five-step radius scale plus max |  | Kept | The kit's radius steps (step 28). |
| 97 | D3161 | Alpha-step primary ramp |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 98 | D3201 | Fourteen-step hue ramps with alpha twins |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |
| 99 | D3319 | Five-step compound elevation ramp |  | Kept | The kit's three depths (step 28). |
| 100 | D3823 | Sixteen-step Material duration ladder |  | Not applied | Not applied: colours, radii and durations come from the tokens and the kit (step 28); the lanes add none. |

### Results board

9 applied, 0 in part, 6 kept as they were, 85 not applied.

| # | Record | Name | Drawn | Done | Why |
|---|---|---|---|---|---|
| 1 | D0847 | Accessible chart tables |  | Kept | The bars are drawn beside real tables, as before; the bar itself is hidden from screen readers. |
| 2 | D4855 | Vue comparison table |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 3 | D0838 | Table + inline bars hybrid | drawn | Applied | Each table carries a bar beside the points, filled in coral by share of the top score. |
| 4 | D4426 | Floating segmented jump bar | drawn | Applied | The challenges are the kit's glass segmented row; the chip slides to the chosen one. |
| 5 | D3996 | Eight-percent lerp live chart |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 6 | D3756 | Zebra row striping | drawn | Applied | The tables are `lk-table`: zebra rows. |
| 7 | D6370 | Row-Phased Skeleton Button Shimmer |  | Not applied | Not applied: the board's waiting state is the kit's quiet placeholders, with no shimmer (one motion per component). |
| 8 | D6366 | Hash-Targeted Astro Datatable Row |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 9 | D0244 | Tabs | drawn | Applied | The events are underline tabs (`lk-tabs`), still radios. |
| 10 | D3788 | Bulk-selection action bar |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 11 | D6357 | Centre-line touch hover for media tables |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 12 | D5010 | Score-bar interval fill | drawn | Applied | Same as D0838: the bar is the score's share of the best. |
| 13 | D4009 | Hidden-tab live-region mute |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 14 | D0378 | Tabs-in-card | drawn | Applied | The challenge row sits inside its card, over the table. |
| 15 | D0556 | Swipeable page tabs |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 16 | D2461 | Per-claim grounding score |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 17 | D0806 | Sparklines |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 18 | D6371 | Order-Sorted Tile With Glass Platform Tag |  | Not applied | Not applied: each challenge is in its own order, by the rules; nothing to sort or filter. |
| 19 | D1571 | Swipe-between-tabs |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 20 | D0803 | Bar/column families |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 21 | D6383 | Rear-camera-ranked QR ticket scanner |  | Not applied | Not applied: each challenge is in its own order, by the rules; nothing to sort or filter. |
| 22 | D5572 | Postcode-classed directory rows |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 23 | D0861 | Zero-results state |  | Kept | Kept: "no results yet" in the new shape. |
| 24 | D5618 | Tabbed season lookbook |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 25 | D5626 | Sub-collection tab storey |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 26 | D0084 | Density toggle |  | Not applied | Not applied: one density; the tables are already compact on a phone. |
| 27 | D0854 | Determinate progress bars |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 28 | D5425 | Eighty-Eight-By-Thirty-One Badge Embed |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 29 | D0801 | Line chart system |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 30 | D0805 | Orderbook depth chart |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 31 | D5826 | Block-tabbed canvas glyph map |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 32 | D6336 | Div-stacked survey bars |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 33 | D5589 | View-transition grid density toggle |  | Not applied | Not applied: one density; the tables are already compact on a phone. |
| 34 | D3278 | Reversed-ramp chart dark mode |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 35 | D0825 | Waterfall chart |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 36 | D0862 | Filter-too-narrow state |  | Not applied | Not applied: each challenge is in its own order, by the rules; nothing to sort or filter. |
| 37 | D0090 | Tabbed workspaces |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 38 | D0845 | Empty-data fallbacks |  | Kept | Same as D0861. |
| 39 | D0802 | Area chart fills |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 40 | D0843 | Canvas/WebGL chart rendering |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 41 | D1694 | Realtime chart streaming |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 42 | D5218 | Alt-label reversible sort |  | Not applied | Not applied: each challenge is in its own order, by the rules; nothing to sort or filter. |
| 43 | D6265 | Device-Tabbed Example Parameter Panel |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 44 | D3619 | Tab-visibility audio policy |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 45 | D3989 | Fly-not-teleport tab direction |  | Applied | The challenge chip slides from the last choice to the new one with `--spring`. |
| 46 | D4593 | Seven-day delta sparkline |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 47 | D2010 | Data brutalism |  | Not applied | Not applied: the board reads /api/results once, as before; no live data. |
| 48 | D3232 | Label-column section rows |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 49 | D5962 | Page-builder element skeleton |  | Not applied | Not applied: the board's waiting state is the kit's quiet placeholders, with no shimmer (one motion per component). |
| 50 | D5465 | Platform-Icon Row Under Game Card |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 51 | D4323 | Jury score shape |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 52 | D5983 | Rive-and-chart tooling home |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 53 | D5484 | Platform-Chip Tile Grid With Segmented Toggle |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 54 | D6490 | Offline-rendered procedural score |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 55 | D0612 | Skeleton-to-content crossfade |  | Not applied | Not applied: the board's waiting state is the kit's quiet placeholders, with no shimmer (one motion per component). |
| 56 | D0851 | Structure-aware skeletons |  | Not applied | Not applied: the board's waiting state is the kit's quiet placeholders, with no shimmer (one motion per component). |
| 57 | D3231 | Metric-toggled comparison bars |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 58 | D5834 | Self-reverting facet filter |  | Not applied | Not applied: each challenge is in its own order, by the rules; nothing to sort or filter. |
| 59 | D6199 | Bar-rect theme observer |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 60 | D5935 | Console-register AI landing |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 61 | D5862 | Bounce-Eased Benchmark Bars |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 62 | D2115 | Fuzzy command ranking |  | Not applied | Not applied: each challenge is in its own order, by the rules; nothing to sort or filter. |
| 63 | D2409 | Icicle partition chart |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 64 | D2412 | Isotype unit chart |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 65 | D2413 | Waffle square chart |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 66 | D5940 | Bare-number bezier tokens |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 67 | D3773 | Treegrid |  | Not applied | Not applied: the tables are flat rows; a treegrid has nothing to nest. |
| 68 | D0317 | Segmented OTP input |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 69 | D5311 | Data-fed vector logo |  | Not applied | Not applied: the board reads /api/results once, as before; no live data. |
| 70 | D4497 | Density-indexed control tokens |  | Not applied | Not applied: one density; the tables are already compact on a phone. |
| 71 | D0464 | Chart build-on-scroll |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 72 | D0728 | Skeleton handoff routing |  | Not applied | Not applied: the board's waiting state is the kit's quiet placeholders, with no shimmer (one motion per component). |
| 73 | D0817 | Hexbin density map |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 74 | D1534 | Crosshair on charts |  | Not applied | Not applied: the board's one graphic is the bar beside each score (D0838); no chart. |
| 75 | D1573 | Sortable list reorder |  | Not applied | Not applied: each challenge is in its own order, by the rules; nothing to sort or filter. |
| 76 | D4926 | URL-round-tripping Webflow sort |  | Not applied | Not applied: each challenge is in its own order, by the rules; nothing to sort or filter. |
| 77 | D4614 | Zero-padded best score |  | Not applied | Not applied: points read as numbers; zero-padding would read as codes. |
| 78 | D5495 | Nested Token Layer Order |  | Not applied | Not applied: the board reads /api/results once, as before; no live data. |
| 79 | D5209 | Global type-it field |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 80 | D4812 | Texture-as-data channel |  | Not applied | Not applied: the board reads /api/results once, as before; no live data. |
| 81 | D0842 | Progressive data loading |  | Not applied | Not applied: the board reads /api/results once, as before; no live data. |
| 82 | D6263 | Referral-tagged outbound links |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 83 | D5779 | Column-arithmetic reveal stagger |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 84 | D5841 | Ledger-row profile index |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
| 85 | D0230 | Faceted filter rail |  | Not applied | Not applied: each challenge is in its own order, by the rules; nothing to sort or filter. |
| 86 | D0580 | Complete tab order |  | Kept | Kept: the tables' scrollers and the challenge tabs take the keyboard (step 21). |
| 87 | D1579 | Focus trap & roving tabindex |  | Kept | Kept: the challenge tabs' roving tabindex. |
| 88 | D3092 | Tree-shaken viz primitives, no chart library |  | Applied | The bars are two spans; no chart library. |
| 89 | D3384 | Bold-width tab reservation |  | Not applied | Not applied: the chosen tab changes colour and underline, not weight, so nothing shifts. |
| 90 | D6035 | Radius-Set-By-First-Point Circle Scorer |  | Not applied | Not applied: the bar is one coral span on a neutral track (D0838); no other bar or score shape. |
| 91 | D1695 | Cross-tab state sync |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 92 | D4690 | Pill-tab spec shell |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 93 | D4696 | Exclusion-blend tab pill |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 94 | D2836 | Live SQL query subscriptions |  | Not applied | Not applied: the board reads /api/results once, as before; no live data. |
| 95 | D6230 | Grid density stored on the cart |  | Not applied | Not applied: one density; the tables are already compact on a phone. |
| 96 | D0051 | 12-column responsive grid |  | Kept | The site's grid, as before. |
| 97 | D6561 | Law Of Common Region |  | Applied | Podium, tables and media each in their own card. |
| 98 | D4376 | Live editorial shelves |  | Not applied | Not applied: the board reads /api/results once, as before; no live data. |
| 99 | D5211 | Root-attribute catalogue database |  | Not applied | Not applied: the board has two rows of tabs, events and challenges, each a kit component; no other tab behaviour. |
| 100 | D0077 | Edge-to-edge media rows |  | Not applied | Not applied: the board is the kit's tabs, tables, bars and media cards; the mockup draws nothing of this kind. |
