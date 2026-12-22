# The audit before 0.8

Measured on `main` at `18bb88f` on December 22, 2026, on both layers, in the four sets, at 390 and 1440. Sizes marked
"sent" are Brotli, as Vercel sends them.

## What visitors download

| | Today | With comments and spaces out | |
|---|---|---|---|
| The home page itself, sent | 26.1 KB | 16.3 KB | −38% |
| The home page's stylesheets, sent | 24.6 KB | 15.2 KB | −38% |
| The home page's scripts, sent | 59.4 KB | 41.4 KB | −30% |
| **The home page together, sent** | **110 KB** | **73 KB** | **−34%** |
| The portal's stylesheets, sent | 51.8 KB | 34.9 KB | −33% |
| The portal's scripts (all of them), sent | 251.6 KB | 183.8 KB | −27% |

- **Half of what is won on the home page itself is the design notes.** The page carries 50 KB of site data, and 23 KB of
  it is the notes window: the catalogue records applied, the list of fixes, the build's numbers. No visitor needs them.
- The first paint on a slow phone went from 572 to 688 ms with 0.6 ([../../perf.md](../../perf.md)). The browser's own
  work on the stylesheets is most of it.

## The stylesheets

12 of them, the home page's own included: 331 KB as written, 22% comments. 2,817 rules, of which 336 have the same
declarations as another. 58 font sizes (the kit has 7), 34 corner radii, 60 shadows, 95 spacing values.

Motion: 49 hover rules, 13 press rules, 65 transitions, 11 keyframe sets, no page transition, nothing tied to the scroll.

## The public site, looked at

- The hero is a real sunset. Nine flat navy sections follow it, and the tide pattern can hardly be seen.
- Every section is built the same way: a small line, a headline, a row of cards.
- The event cards' pictures differ only in where the sun is. Their colours are the same, whatever the month.
- The podium is three flat blocks. The records and the countdown do not move.
- On a computer the lane cards and the Podcast section are half empty.
- Words from the build are still on the page: "3,000,000 particles", "fixed", the Design notes link in the footer, the
  page's title "Sunset Circuit Start Line", and "No photos uploaded yet".
- The phone's home page is 15,703 px tall.

## The portal, looked at

- A narrow column in the middle of a computer's screen, with the sides empty.
- Four shapes of button side by side at the door and on a message.
- Events' rows look alike, whether the event is past, next or a draft.
- Payments is one box that says there are no PayPal payments to check. Cash, card, Venmo, Zelle and Bitcoin are a word on
  a sign-up, not a payment anyone can look up.
- Going from one place to another is a cut.
