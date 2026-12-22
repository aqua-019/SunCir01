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

## The show's links

The show is HODLCast, by Sasha Hodder. Aqua's side opened all three links before the merge. Spotify's and YouTube's are the old
site's. The old site's Apple Podcasts link was dead, so the default is the show's own Apple page,
`https://podcasts.apple.com/us/podcast/hodlcast/id1436249038`. The section's words stay the old site's.

## Left out

- **A player**, and a feed: the prompt wants neither.
- **An episode with no event**, such as one with the crew. The show's links have it.

## Not checked

- **Spotify's and Apple's own rules for their marks** were not read.

## Speed

`/` as an iPhone 13, on the local server, with an episode on three past events: before (`24f574b`, `main` when the step
began) and after, the two servers taking turns, the median of 11 loads each (the lowest and highest in brackets). First
paint and the largest paint are the same moment here. KB leaves out `a13.jpg`, for the reason under the table.

| Load | Requests | KB | First paint | Main thread busy |
|---|---|---|---|---|
| First visit | 32 → 32 | 880 → 892 (+1.4%) | 224 → 204 ms (176 to 272, 184 to 280) | 2,346 → 2,371 ms (+1.1%) |
| Slow phone (CPU 4x, +150 ms) | 32 → 32 | 880 → 892 (+1.4%) | 644 → 660 ms (592 to 716, 584 to 788) | 3,805 → 3,817 ms (+0.3%) |
| Returning | 32 → 32 | 116 → 118 (+1.9%) | 208 → 160 ms (144 to 276, 144 to 268) | 2,299 → 2,389 ms (+3.9%) |

- **What the step adds is 12 KB uncompressed, 6 KB compressed**: `ui.js`, `ui.css`, `look.css`, three glyphs in `icons.svg`,
  the section in the page, and the episodes in `/api/results`. There is no request more, and none goes to another site.
- **`a13.jpg` (134 KB) is left out of the table.** It is the Events section's lazy photo, below the fold, which loads or not from
  run to run on both sides ([../../perf.md](../../perf.md)). On the first visit it came in 5 loads of 11 before and 7 of 11
  after; on the returning visit in 4 and 6; on the slow phone in none. With it, the first visit's medians read 880 → 1,026
  KB, which is the photo and not the step.
- First paint moves by more from run to run on this machine than between the two versions.

## Pictures

[Dusk, a phone](step-41-dusk.jpg): the section, the board and the portal. The episodes are made up.
