# Step 40: flyers on each event

Every month's event has a flyer. The team puts it up on the event from a phone; a visitor sees it on the event's card, opens
it, saves it and shares it. A flyer is a photo with a place on its event, so uploads, alt text, hidden and shown, Blob and
the AVIF and WebP copies are the photos' own. Migration 0018: [../../database.md](../../database.md). The place:
[../../media.md](../../media.md), "Flyers". The portal: [../../portal.md](../../portal.md), "Step 40". The site:
[../../site.md](../../site.md), "Step 40". Schema 9: [../../site-document.md](../../site-document.md), "Schema 9 (step 40)".

## Decisions

- **A flyer keeps its place among the event's photos.** Every ready item on an event has one, and `place('event')` wants
  exactly that list. So a flyer has two places, `event_position` and `flyer_position`; the portal shows it only with the
  flyers, and it goes back where it was when it stops being one. A move among the photos leaves the flyers' places alone.
- **A photo moved to another event stops being a flyer**, whatever way it is moved. A flyer's place is on its event.
- **The board leaves a flyer out too**, not only the gallery: it is not a photo of the day, and the board's photos are.
- **An upload joins the flyers after it is checked**, in a second call. If that one fails (three already, or 0018 not in)
  the picture is safe: it is with the event's photos, hidden, and the message says so.
- **On a computer the flyer stands where the generated art was**, 112 by 140, with See the flyer under it, so a card with a
  flyer is about 60 px taller and nothing else moves. On a phone, where there is no art, it is a row under Register, before
  the sponsors: Register stays where the thumb expects it.
- **The picture opens the viewer too**, for a tap, but only the button is a control: two controls beside each other with one
  purpose would be read twice.
- **The events are drawn again only when one of them has a flyer.** The cards do not wait for `/api/media`, so a site with no
  flyers draws exactly as it did.
- **Share's file is fetched before the tap.** Safari opens the share sheet only while the tap is being handled, so a fetch
  that starts with the tap is too late. The file is this site's own JPEG copy at 2048 px (`/_vercel/image`): no other site
  has to allow the fetch, and it is lighter than the original. A browser that cannot share files fetches nothing.
- **The link that is shared is the sign-up's** (`/#signup/<slug>`) while the event takes sign-ups, since that is what a flyer
  is for, and the Events section's when it does not.
- **"No flyer yet" is for open events only.** A draft or a closed one is not waiting for a flyer.

## For the kit

Nothing was missing: See the flyer, Download and Share are the kit's Clear glass, in the viewer with the solid tint its
other buttons have. Not in the kit: the thumbnail and its button on a card (`.ev-f`, `public/ui.css`), which only that place
has.

## Left out

- **A flyer on a past event**, and on the featured board: the prompt gives it to the upcoming event's card.
- **A PDF**: the uploader takes pictures. The help says how to make one.
- **A flyer in the page's share image**, or one for the site rather than an event.

## Not this step's, seen on the way

- The portal's text boxes in an item's card on Photos and video have no padding of their own at the sides: step 33's rule for
  them takes it away. The flyer's box has it; the others are as they were.

## Pictures

[Dusk, a phone](step-40-dusk.jpg): the event's card, the viewer, the event's Flyers and Today's row. The flyers are made up.

## Speed

`/` as an iPhone 13, on the local server, with two flyers on the next event: before (`c023dec`, `main` when the step began) and
after, the two servers taking turns, the median of 11 loads each (the lowest and highest in brackets). First paint and the
largest paint are the same moment here.

| Load | Requests | KB | First paint | Main thread busy |
|---|---|---|---|---|
| First visit | 33 → 33 | 1,007 → 1,015 (+0.8%) | 212 → 192 ms (144 to 300, 152 to 236) | 2,394 → 2,374 ms |
| Slow phone (CPU 4x, +150 ms) | 32 → 32 | 873 → 881 (+0.9%) | 636 → 680 ms (548 to 852, 568 to 816) | 3,487 → 4,095 ms (3,064 to 4,046, 3,260 to 6,028) |
| Returning | 33 → 32 | 116 → 117 (+0.9%) | 152 → 196 ms (116 to 288, 132 to 236) | 2,324 → 2,300 ms |

- **What the step adds is 8 KB uncompressed**: `ui.js`, `api.js`, `photos.js`, `ui.css`, and the flyers in `/api/media`. The
  flyer's picture is not asked for until the visitor scrolls near its card, so there is no request more.
- **Two numbers are past 10%.** The returning visit's first paint (+44 ms) is inside the runs' own spread. The slow phone's main
  thread (+17%) is not clearly so. With the water off (`--no-water`, 8 loads each) the same number is 1,650 → 1,550 ms, 6%
  less, and the returning first paint is 176 → 186 ms, so the page's own work is no slower: the extra is there only while the
  water draws, which a browser with no GPU does in software. Why it draws for longer was not looked into.
- With the water off the first visit's first paint went the other way, 190 → 230 ms (148 to 328, 160 to 276): on this machine
  first paint moves by more from run to run than this step could move it.
