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
