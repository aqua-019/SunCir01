# Step 48: the portal follows the sun

What the step decided and why. The screens are in [../../portal.md](../../portal.md) (Today, Events, "A computer's width"), the
parts in [../../look.md](../../look.md), the weights in [../../perf.md](../../perf.md) ("Step 48"), the fakes' clock in
[../../testing.md](../../testing.md).

## The sunset

- **Worked out with NOAA's published formula** (`public/shared/sun.js`), for Jacksonville Beach and Tampa, whichever an event's city
  names; any other city gets Jacksonville Beach's, and the offer says so.
- **The published table was not checked.** Neither the Naval Observatory's site nor NOAA's could be reached from where this was
  built. The ten dates in the tests come from PyEphem, which works another way, and 2,192 days of both places agree with it to
  the minute. Aqua then checked two years of dates for both places against another program: every one is within a minute.
- **It is offered, never filled in**, and an event's own `sunset_time` always comes first.

## Today

| Question | Answer | Why |
|---|---|---|
| Where the band stands | Under the search, over What needs you | On a phone the search stays where it was |
| "A prize place" | One of a challenge's first three places (Aqua's word too) | The site's one prize is for the points of the whole night, and names none for a challenge; a challenge's podium is what a tie changes. A tie for ninth needs nobody |
| A tie that is a true one | "Put the results on the site" is there as a quiet link | The job would never end otherwise |
| Some challenges with results | The same quiet link beside "Enter results" | A challenge may not have been run |
| How long a job lasts | The door's two on the day; the results' for seven days | Results are often entered the next morning |
| When "Send everyone the results" ends | Once any email to everyone went after the results were published | The portal cannot tell what an email is about |
| Check-in under Next event | A Ledge; it was the Sun | One Sun on a screen, and it is the day's job |
| Two events in one day | The sky is the earlier one's; the job is the latest that has one, by name | |
| Clock | The server's, moved on by the browser's own minutes | A phone with the wrong time still shows the right sky |

The words on the sky are paper on its upper part: `test/sun.test.js` holds 4.5:1 there at every minute of the day. In High contrast the
sky is flat.

## Events

- **Order**: down the line is forward in time. Before, coming up was first and the past was folded at the end; now the latest three
  past events stand above today. On a computer the next event's card is beside the line, at the top.
- **Who won** is the most points over the challenges, by name, as the site's standings count them. It reads the results whether or not
  they are on the site, as an event's Results does.
- **How many came** is who was checked in. The events from before the door list have nobody checked in: they say how many people
  their results name.
- **The reminder** counts as sent when an email to everyone went in the event's last seven days. It opens Email entrants, for owners.
- **Volunteers** are ready when as many are confirmed as the crew roles need, which is rare: it says "3 of 17", so the mark is not
  read as a fault.
- `GET timeline` is read beside `GET overview`, not in it: the overview is read by six other places, and stays as fast as it was.

## A computer's width

- **An open message** stays in its row in the page and is only drawn beside the list, so nothing changes for a keyboard, a screen
  reader or a phone. Opening one closes the other, on a computer only.
- **The event's screen** goes from 1536 to 1280 px at most, as the prompt asks of all four. Its table fits.
- From 1000 to 1099 px everything is as it was, the places' bar at the top included.
- **Editor Mode** keeps its panes and its lines. Only the top bar over it is wider, as it is over every place, so that it does not move
  from one to the next.

## Seen in the audit

- **One Sun** holds on an event, the door and a message after step 47; Today was the one with a second reason for a Sun.
- **Numbers**: by how many and not by percent, for one person more than one is not news. An event still to come is not compared by who
  came.
- **Empty places** each have a sentence on what will be there and one link; where a button for it stands right there (Upload a flyer,
  Add a result), the sentence alone.
