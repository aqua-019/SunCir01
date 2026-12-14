What the public site shows and where its data comes from, step by step, and the search-engine rules.

# The public site

From step 11 every word on the three public pages comes from the published site document, and the pages are drawn on
the server by `api/page.js` from `site/templates/` (see "The site document" in [site-document.md](site-document.md)). With the default document the pages are
the same as before, word for word and pixel for pixel. Data still comes from `/api/*` as below. From step 12 the team
changes those words in the portal's Editor Mode (see "Editor Mode" in [editor.md](editor.md)), and from step 13 it also arranges the home page
there: the sections' order, where each shows, their layouts, sections from a library and an announcement banner (see
"Schema 2" in [site-document.md](site-document.md) and "Arranging the home page" in [editor.md](editor.md)). The default document, and any schema 1 document brought up to schema 2,
still draw the same pages, pixel for pixel; each 0.2 section's first layout adds no class and no markup.

From step 14 the team can also choose the whole site's look in Editor Mode: one of four ready-made themes (Start Line,
Blue Hour, Low Tide, High contrast) and three switches (motion, particle water, sound), see "Themes (step 14)" in [themes.md](themes.md). Start
Line stays the default and the approved look: with Start Line and every switch on, the pages are the same as before,
pixel for pixel, with no stylesheet link and no attribute added. The portal itself is never themed.

From step 15 the team also adds questions to the four public forms in Editor Mode (sign-up, the booking request, the
volunteer form and "Message the team"), and changes the waiver there; each sign-up keeps the waiver it accepted, word for
word (see "Forms and the waiver (step 15)" in [forms.md](forms.md)). With no questions the public pages are the same as before, pixel for pixel:
the forms add no markup. The core sign-up fields stay as they are, and no answer ever changes a price.

Step 16 changes Editor Mode only: help ("Help: how do I…"), a checklist before every publish and a line when someone
else saves, publishes or discards the draft (see "Help, the publish checklist and two editors (step 16)" in [editor.md](editor.md)). On the public
site only two things changed: the Sponsors library section's tiles (one size, logos at one height, names centred), and
High contrast below 360 px, where the footer's columns now stack (its larger headings were cut) and a row of choices
wraps (the volunteer board's events overflowed with six), so the page is never wider than the screen. Every other page,
Start Line's included, is the same as before, pixel for pixel.

Step 17 is speed, and changes nothing a visitor sees but the seed photos' tiles, now drawn from 640 px thumbnails: the
fonts come from the site (`public/fonts/v1/`, no request to Google), a video gets its `src` only when it is about a
screen away, the pages stay on the CDN with `stale-while-revalidate`, and the portal loads Editor Mode's files the first
time `#editor` opens. Off unless switched on: `?dpl=` on the pages' own files under Skew Protection (on for this project), and Speed Insights
(`SPEED_INSIGHTS_SRC`). See `docs/` (`perf.md`, `caching.md`, `thumbnails.md`, `monitoring.md`).

From step 2 the page reads its events list, headcounts and spots left from `GET /api/events`, and sign-up posts to
`POST /api/register`. From step 3 the volunteer counts also come from `GET /api/events`, and the booking request,
the volunteer board and the "Message the team" dialog post to `POST /api/message`. Until `/api/events` answers, the
list shows grey placeholders and no numbers. If it cannot be reached, the page lists the events in `public/data.js`
with no headcounts and says sign-up is unavailable.

From step 8:

- **From `GET /api/events`** also each event's running order (`schedule`), for the schedule block.
- **From `GET /api/results`**: the board (tabs, both tables, the "Event page · {name} · {date}" line), the podium and
  "Records to beat". Until it answers they are grey placeholders; if it cannot be reached, or nothing is published,
  the results and records in `public/data.js` show instead, with nothing said. The board opens on the newest published
  event. From step 9 its photos and recap video come from `GET /api/media`, by the event's slug.
- **Claims** on an unclaimed result post to `POST /api/message` with kind `claim`. Once saved, that visitor's board
  shows the name with "Claimed · staff to confirm" (in page memory only); nothing changes for anyone else, and there is
  no Undo.
- **From the site document** (step 11): the FAQ, offers, extras, volunteer roles, the prize, the Circuit's length
  and every word. **Still from `public/data.js`**: only the fallbacks above. From step 9 the photos, the gallery and the
  reel come from `GET /api/media`, with `data.js` as their fallback.

**The featured event.** The page leads with one event, worked out in the browser by `SCRULES.featured()` in
`public/rules.js` from the live list (or from `data.js` when the live list cannot be reached): the earliest `open`
event dated today or later; if there is none, the earliest `closed` one; else none. "Today" is the day in New York
(`SCRULES.venueToday()`, the same as `(now() at time zone 'America/New_York')::date` on the server), so an event leads
until midnight at the venue. The hero ("Next Circuit", start, where, countdown, entry), the three Register buttons,
the dock, "{date} spots", the volunteer board's default event and the schedule block ("{date}, minute by minute")
follow it, through `data-sc-bind` (`featdate`, `featspots`, `featsched`, `where`) and `data-sc-feat`. With no event ahead, the hero keeps
its layout and says "Coming soon", start and entry show "–", and the Register buttons, the countdown, the spots and
the dock are hidden. The schedule block is hidden when the featured event has no running order. The page also leaves
out any event dated before today itself, whatever `/api/events` answers.

Every call from the page goes through `window.SCAPI` in `public/api.js` (`getEvents`, `getResults`, `getMedia`,
`register`, `sendMessage`, `payInfo`, `payStart`, `payCapture`, `newId`, `outcome`, `errorOf`). New markup should call those
rather than `fetch` directly.

From step 7 the page has two additions, and nothing else about it changed. When paying online is on and the sign-up
owes money, the confirmation says "You owe $30. Pay at check-in, or pay now online." with a "Pay now online" link to
`/pay#<pay token>` (a new tab). The footer's "More" column links to `/admin` as "Team portal", a plain text link like
its neighbours. The pay page itself is `site/templates/pay.html` with `public/pay/`, in the Start Line colours and
type (see "Paying online" in [paypal.md](paypal.md)).

From step 9 the photos and videos come from `GET /api/media`, in the same four places as before, and nothing else about
the page changed but two quiet links:

- **The home strip** shows the four photos in the home positions, 1 to 4.
- **The board's photo cards** show the items of the event the board has open, in that event's order; the placeholder
  cards stay when there are fewer.
- **The reel** plays the video in the `reel` slot (with none chosen, the reel in `data.js`).
- **The drone line**: a video in the `drone` slot turns "Drone footage slot" into its caption and a "Watch" button that
  opens it in the viewer. With none, the line stays as it was.
- Tiles use the thumbnails and posters; the full file loads only in the viewer, and videos have `preload="metadata"`.
  From step 17 the reel and the library videos are drawn with `data-src` and get their `src` about a screen away
  (`lazyVideo` in `ui.js`; at once without IntersectionObserver). Playing on view is unchanged, and never with reduced
  motion or the Motion switch off.
  The viewer's line is the caption, the date label and the credit, joined by " · ".
- Until `/api/media` answers, those spots are grey placeholders; if it cannot be reached, the photos and the reel in
  `public/data.js` show instead, with nothing said.
- **The links**: "Gallery" in the footer's "More" column, before "Team portal", and "See every photo and video" under
  the home strip, both to `/gallery`. The gallery page is `site/templates/gallery.html` with `public/gallery/` (see
  "Photos and video" in [media.md](media.md)).

With the seed run, the page is the same as before step 9, pixel for pixel, apart from the two links.

# Search engines

`vercel.json` has two kinds of `X-Robots-Tag: noindex, nofollow` rule, kept apart on purpose:

- The first header rule, `"source": "/(.*)"`, covers the whole site until launch. **Remove that one rule at launch**,
  and nothing else.
- The rules after it, one per line, for `/admin`, `/admin/(.*)`, `/api/(.*)`, `/pay` and `/pay/(.*)`, **stay after
  launch**: the portal, the API and the pay page are never to be listed.

The portal and the pay page also carry `<meta name="robots" content="noindex, nofollow">`. The gallery at `/gallery`
has no rule and no meta of its own: the site-wide rule covers it until launch, and after that it is listed like the
home page.

From step 11 `/`, `/gallery` and `/pay` are rewritten to `/api/page`. Header rules match the path the browser asked
for, not the rewritten one, so after launch `/` and `/gallery` get no `X-Robots-Tag` (the `/api/(.*)` rule does not
reach them) while `/pay` and every `/api/...` keep theirs. `scripts/dev-server.mjs` does the same, and
`test/dev-server.test.js` checks the after-launch headers with the site-wide rule taken out. From step 12 a preview page (`?preview=<token>`) sends `X-Robots-Tag: noindex, nofollow` itself, so it stays out
after launch too. There is no `robots.txt`
entry for `/admin` (a `robots.txt` would only advertise where the portal is), and none is to be added.
