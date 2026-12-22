# Step 37: finishing 0.6

What 0.6 could not do without new words or data, the browser's own boxes, and seven common causes from step 36's list
of what the ASSERT checks found. What the team sees: [../../portal.md](../../portal.md), "Step 37"; what a visitor
sees: [../../site.md](../../site.md), "Step 37".

## Seven causes from step 36's list

Each is fixed once, in the shared rule or the kit. The list was made again from this step's own CI run
(50969134712): 102 entries before, 36 after, 11 of them the unit tests' own. Nothing new is on it, and nothing else on it
was worked on.

1. **The checks' wrong readings**, all three (`e2e/look/in-page.js`, a canary each). A cut button whose touch ends past
   its box read "NaN px": the check now reads the edge where the touch ends, and the small cut buttons do take their
   44 px. A control partly under a fixed or sticky bar read shorter than its box: it is brought to the middle of the
   screen first. And the size of a touch area that draws nothing counted as a mark of a chosen link: only a `::before` or
   `::after` that draws something counts.
2. **The footer's links and buttons** are 44 px.
3. **The board's challenge tabs** take a 44 px touch: the row that scrolls them cut it, and has the room now.
4. **The portal's search field and Editor Mode's page list** are 44 px.
5. **Refresh**, on the portal's twelve screens, is the kit's Clear glass button (`lk-btn lk-clear lk-40`).
6. **The chosen place** in the portal's phone bar and the chosen link in the public header have the underline tabs'
   coral line, 22 px wide, under their word. On a computer the portal's chosen place is a filled tab, which already
   shows without colour, so it has no line.
7. **The eight kit controls with no pressed look** press to .96 at once and come back on `--spring`, as the buttons do.

## The words (schema 7)

- The countdown's units ("days", "hrs", "min", "sec") are `hero.board.days`, `hero.board.hours`, `hero.board.minutes` and
  `hero.board.seconds`, and "Soon" is `reel.drone.soon`.
- **"{n} of {total} left" is `events.card.spots_left` with a new default**, not a key of its own. A card says what is left
  only where the event has a capacity, so a second key would have been a word in Editor Mode that nothing ever draws,
  which is what `events.card.new` was. A document whose words are 0.6's default gets the new default; words of the team's
  own are kept, and `{total}` is there for them to use.
- `events.card.new` is gone, with the code that drew it.

## Today's next event

The data holds both of the crew's numbers: the spots each role offers are in the site document (`lists.roles`, `need`),
and an event's confirmed volunteers are messages with `volunteer_state` `confirmed` (step 26). So the line's stat is
"Crew 3 of 17". With no role that offers a spot it is Volunteers, as it was. The venue shows in the line, and the city
in its place where an event has no venue.
Both come from one read of the events ahead, made beside the overview: read after it, they made Today open 30% later.

## The browser's own boxes

- One helper, `SCDOM.ask` in `public/admin/dom.js`, draws every question. The three alerts steps 33 and 34 had built for
  themselves (Stop, Delete a draft, a photo in use) go through it too; Remove keeps its own, since it has fields.
- **Every action is Ink.** Remove's button, which the prompt asks for where something is lost, is Ink, and so is the
  action of the portal's other alerts, so there is one answer for both, and never a second Sun.
- The question was cut from the line after it at its own question mark; the words are the same.
- A payment made online asks two questions, one after the other, as the two boxes did.

## Numbers on a phone, and an event's count tiles

- Under 700 px only, in the numbers block of `admin.css`. The tables stay tables, with their roles written out; a
  number's words come from its cell (`data-w`), so a computer's table and the CSV have none of them.
- An event's line leaves its zeros out on a phone ("8 going (5 adults, 3 youth) · 5 sign-ups · 1 checked in"): most of the
  screen was "0 no-shows", "0 volunteers confirmed". The event's own screen has them.
- "Sign-ups unpaid" stood lower because its tile's class, `owes`, is also a sign-up's Owes box, whose margin it took. It is
  taken off, and the tiles are level on a computer too.

## For the kit

- The pressed look of eight controls ("press" in `look.css`).
- The chosen place's line in `lk-dock` and `lk-tabbar` ("bars").

Both have their row or line in [../../look.md](../../look.md) and are on the kit page, whose dock and tab bar show a
chosen place. Used by the portal and not in the kit: a row of filter chips that scrolls sideways on a phone (Numbers), and
a table whose rows are lines of words.

## Left out

- Everything still on the checks' list after these seven, as the prompt asks.
- The mockup's own wells on Numbers ("going · Dec 19", "came back twice"), its axis words and its one line: the numbers,
  the tiles and the chart stay step 27's, laid out as the mockup lays them out.
- Views for the alerts that differ from another only in their words (Undo all, comp, Make staff, Re-activate): the
  journeys press them.
- The two footer links to the old site: listed for 1.0 in [../../roadmap.md](../../roadmap.md); steps 39 and 41 give them
  their homes.
