# Motion in 0.8

The house voice stays: the two springs in `public/look.css` (`--spring`, `--spring-fx`). This file adds what they are
used for. Records are cited by their exact catalogue name.

## Presses

| Rank | At rest | Pressed |
|---|---|---|
| Sun | A lip: 5 px of the sun's own shade under it, and a warm shadow | Goes down 5 px onto its lip; light spreads from the point touched |
| Glass | A rim and a soft drop | Scales to .965; a cool light spreads from the point touched |
| Ledge | A lip of 4 px in the well's colour | Goes down 4 px; a thin inner shadow |

- D5491 (Lip-Shadow Pressable Button), D0574 (Touch ripple origin), P0045 (Feedback for every action). The press shows at
  once, on `pointerdown`, never after the answer from the server.
- The light is one pseudo-element at `--x`, `--y`, set by one listener in `public/look.js` for the whole page. From the
  keyboard it starts in the middle.
- A segmented row's chip stretches to the new place and settles (one spring), and squashes to .86 of its height on the way.
- A switch on both layers is a small sun: down and pale when off, up and lit when on. It keeps its word beside it.
- A number that changes rolls its digits: D2305 (Tabular-figure number roll). The value is read once, as text.
- `navigator.vibrate(8)` where the browser has it, on the Sun and on a hold that completes. Never on scroll or load.

## Holds

D2145 (Escalating confirmation tiers): what can be undone in one tap takes one tap. What moves money by hand (mark paid,
record a refund) takes a hold of 0.9 s, the fill crossing the button. Sending to many people stays slide to confirm. What
cannot be undone stays an alert with Cancel first.

- Enter or Space held does the same. A screen reader's click, which cannot hold, opens the kit's alert with the same words.
- Let go early and nothing happens; the fill goes back.

## Page changes

| Where | What | Record |
|---|---|---|
| An event's card opens its sheet | The card's picture grows into the sheet's | D0703 (Shared-element morph) |
| `/` to and from `/gallery`, `/pay` | The sun's disc opens onto the next page | D5953 (Circle-cover page transition) |
| One place of the portal to another | A chevron edge crosses, in the direction of the tab bar | V0420 (Chevron ground wipe with crumbling edge) |
| A part of an event to another | The content fades through, 120 ms | |

- Step 47 kept the portal's two and left out the first two, whose first frame came later than 150 ms after the press on a slow
  phone ([step-47.md](step-47.md) has the numbers).
- Built with the browser's own view transitions. Where it has none, the change is the cut it is today, and nothing else
  is different.
- **Never two at once** (NOPAIR-427): no circle cover while a card is growing.
- **Long pages** (NOPAIR-283): only what is on the screen is captured. If the first frame of the change comes later than
  150 ms after the press on a slow phone, that page's change is left out and the pull request says so.
- At most 460 ms, and it never holds up the next press.
- Reduced motion and Motion off: none (D4529, Reduced-motion kills view transitions).

## Tied to the scroll

Only the home page, only `transform` and `opacity`, and only through CSS scroll timelines under `@supports`: the hero's sun
goes down as the hero leaves, the podium's steps rise as the board arrives, the thin line under the dock fills. No scroll
listener that writes styles. Without support everything is in its last place from the start.

## Still

- Nothing loops beside words that have to be read, except the particles, which stay behind the 0.6 rule's limits
  ([depth.md](depth.md)) and stop with the hero's own Pause.
- The countdown's seconds change; only the minute, the hour and the day flip (D5292, Split-flap ticker button).
- Count-ups run once, when first seen, and end on the real number (D0830, Count-up KPI cards).
