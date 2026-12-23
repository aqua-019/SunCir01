# Step 47: presses and page changes

What the step decided and why. The ranks, the press, the hold and the page changes are in [../../look.md](../../look.md)
("Motion" and "The kit"), the portal's screens in [../../portal.md](../../portal.md), ASSERT 17 in
[../../testing.md](../../testing.md), the weights in [../../perf.md](../../perf.md) ("Step 47"). What the drawings ask for is in
[motion.md](motion.md).

## Three ranks of button

Ink and the start-line cut are gone. Where the choice was not obvious:

| Place | Now | Why |
|---|---|---|
| Pick your lane's three buttons | Ledge, all three | The lanes are equals; one Sun is in the bar already |
| A section's main action (the call to action's band, and its quiet layout) | Ledge at 48 px | It stands on a fill, not on the sky or a photo |
| "Every photo and video", the footer's and the pay page's ways back, an ended preview | A link with its arrow | It only goes somewhere |
| "Its words" in Editor Mode's row of actions | Ledge | It goes somewhere, but its neighbours in the row are Ledges |
| "Read it", which opens the waiver | Ledge at 32 px | It opens a window, it does not go anywhere |
| The door's Scan and Add a walk-up | Ledge, both | They are equals |
| Check in on a sign-up that owes | Ledge, as every Check in | The gold chip and the words say that they owe |
| Assign, and Dismiss beside it (a results claim) | Ledge, and Glass | The same pair as in Messages |
| Team, media and Editor rows of small actions | Ledge at 32 px, all of a row | One rank, one shape |
| An alert's action beside its Cancel | Ledge beside Glass | The two are not of the same importance |

## The press

- **`lk-down`, not `:active`.** `:active` stays on while a finger scrolls, and a label's control does not get it. One
  listener for the page knows when a press is lost.
- **High contrast has no light.** It has no soft fills at all; there the button goes down onto its lip and nothing spreads.
- **The Ledge's lip** is the well's shaded side, darkened by 18%: undarkened, it did not show in Sunrise.

## The hold

- **Where**: paid and refunded by hand on a sign-up, the methods on a sign-up that owes, a walk-up's method, and Mark paid at
  the door for a sign-up whose people are all in. Unpaid and comp are pressed, and ask as before: they mark no money.
- **"Paid, check in" on an event's Sign-ups is a hold**: the prompt gives the door alone the tap.
- **A sign-up paid online** still asks about PayPal after the hold. The hold replaces the question "are you sure", not that
  one.
- **A screen reader's click** is told from a finger's by what comes before it: VoiceOver sends a press of no size, TalkBack one
  with no pressure. Neither starts a hold. The click opens the alert with the words of the button's own question, Cancel
  first. The short click that a finger's early let-go leaves behind opens nothing.
- **The list is not redrawn under a finger**: the quiet reload waits while a button is held.

## The stamp

"In" stays on the row, turned by 4 degrees, for as long as the person is in. It comes down once, when the server's yes changes
them from out to in; a redraw in the middle of it goes on from where it was.

## Page changes

Measured from the press to the first frame, on the slow profile (iPhone 13, CPU 4 times slower), medians, in this step's
container, which draws without a graphics card:

| Change | As a cut | With the change | Kept |
|---|---|---|---|
| Today to Events, Messages, More; Messages to Today | 119, 56, 66, 73 ms | 112, 122, 91, 92 ms | Yes |
| An event's parts: Sign-ups to Results, Details to Sign-ups | 110, 149 ms | 133, 148 ms | Yes |
| An event's card into its sheet | 285 ms (171 with the sky's particles off) | 302 ms (228) | **No** |
| The sun's disc, home to gallery (each request 150 ms) | 1,073 ms | 1,361 ms | **No** |
| The sun's disc, gallery to home | 579 ms | 730 ms | **No** |

- **The card and its sheet** are over 150 ms as a cut already, and the change adds up to 57 ms. The sheet's own rise on the
  spring stays.
- **The disc** adds 151 to 288 ms to a navigation, which is itself over 150 ms. The browser also drew it only some of the time
  when the rule asking for it was in a linked stylesheet: it has to be in the page's own head, which `/pay`'s content rules
  do not allow.
- **A press during a change**: the browser gives it to the picture and not to what is under it. `look.js` ends the change and
  passes the press on, so a second tap on the bar is never lost.
- **From an event to its door** counts as a part of the event, and fades.

## Five things step 46's page showed

- **The standings** measure their card, not the screen: where the columns do not fit (under 555 px, under 680 with four
  challenges) the challenges are a second line under the name. So the points are in view at 360, and also at 1,100 px, where
  the two cards stand side by side and they were cut as well. A long name wraps, so it never pushes the points out.
  A name's chip ("Unclaimed") is as wide as its words, on its own line under the name on a phone.
- **"Apr 10 spots"** is drawn only with a number. The bar at a phone's foot says the date alone for every event: what stands under
  it is the price, never a number of spots.
- **The kicker** is 12 px (`--s-3`) above its heading everywhere, the library's own distance until now.
- **A window's only button** is as wide as its footer, on a computer too.
- **Register with nothing open** says "Sign-up opens soon." and goes to the event's card, which takes the focus.

## The checks

- **ASSERT 17** presses every control on every view. A press lost to a scroll has to leave nothing behind.
- **The kit page** has a part with each rank pressed, a hold at half, the stamp and the switch on and off; `pressed-<set>` is its
  picture in each set. `portal-signup-held` is a hold at half on a real sign-up.
