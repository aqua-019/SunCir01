# Step 41: the podcast

Every month the podcast talks with the winners. The team adds that episode's title and link to its event; a visitor finds it
from the event's results, from the winners' names and from a Podcast section, and finds the show from the home page. Nothing
plays on the site, and nothing from another site loads before a link is pressed. Migration 0019:
[../../database.md](../../database.md). The portal: [../../portal.md](../../portal.md), "Step 41". The site:
[../../site.md](../../site.md), "Step 41". Editor Mode: [../../editor.md](../../editor.md), "The podcast (step 41)". Schema 10:
[../../site-document.md](../../site-document.md), "Schema 10 (step 41)".

## Decisions

- **No feed.** The old site read the show's Buzzsprout feed, which has no episodes in it today. The team adds each link.
- **An episode is its event's, not the document's.** It goes live when it is saved, like results, and needs no publish.
- **The page asks for nothing more.** An episode comes with its event in `/api/results` and `/api/events`; the section takes
  both and draws each event once. While they load it shows the show's links only: the page cannot know yet whether there will
  be an episode, so it holds no place for one.
- **An episode shows once its event's results are published**, or while the event is still ahead. A past event whose results
  are not published is in neither answer, and the portal's line says so.
- **A winner is a challenge's first place**, as the challenge's table ranks it, and each of them on a tie. The board has no
  table by division, so there is no mark for a division's winner; the overall standings and the podium have none, since
  their first place is a total and not a win.
- **No mark on a result this visitor has just claimed**: it is still for the staff to confirm.
- **YouTube's `v` is the only part of a query kept.** An Apple Podcasts episode is named after the `?` (`?i=`), so its link
  opens the show and not the episode. The portal's line and the help say so.
- **The link is cleaned as it is pasted or saved, not as the box is left.** Leaving the box by pressing Save put the line in
  above the button, which moved from under the press, and nothing was saved. The journey presses Save once from the box.
- **With no link to the show and no episode the section waits hidden**, not left out, because the server does not know the
  episodes. So do the links to it.
- **31 sections in all**, one more than before, so a page that had all 20 of its own can still be saved.
- **Buzzsprout has no glyph in Simple Icons.** Its link takes our own headphones, the board's.

## For the kit

- **`lk-worded`** on an icon link: the glyph with its word beside it, for Listen on ([../../look.md](../../look.md)). It is on the
  kit page with the icon buttons, near the top: at its foot it made the page longer, and pushed the sample dock out of the
  last screen, where ASSERT 6's known finding looks for it.
- Three glyphs in `public/look/social/icons.svg`: Spotify and Apple Podcasts, unchanged from Simple Icons 16.41.0, and the
  headphones, drawn here.

## Left out

- **A player**, and a feed: the prompt wants neither.
- **An episode with no event**, such as one with the crew. The show's links have it.

## Not checked

- **The show's three links** were not opened: this session's network does not allow Spotify, Apple or YouTube. They are the
  old site's, as the prompt gives them.
- **Spotify's and Apple's own rules for their marks** were not read.

## Pictures

[Dusk, a phone](step-41-dusk.jpg): the section, the board and the portal. The episodes are made up.
