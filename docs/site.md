What the public site shows and where its data comes from, step by step, and the search-engine rules.

# The public site

From step 11 every word on the three public pages comes from the published site document, and the pages are drawn on
the server by `api/page.js` from `site/templates/` (see "The site document" in [site-document.md](site-document.md)). With the default document the pages are
the same as before, word for word and pixel for pixel. Data still comes from `/api/*` as below. From step 12 the team
changes those words in the portal's Editor Mode (see "Editor Mode" in [editor.md](editor.md)), and from step 13 it also arranges the home page
there: the sections' order, where each shows, their layouts, sections from a library and an announcement banner (see
"Schema 2" in [site-document.md](site-document.md) and "Arranging the home page" in [editor.md](editor.md)). The default document, and any schema 1 document brought up to schema 2,
still draw the same pages, pixel for pixel; each 0.2 section's first layout adds no class and no markup.

From step 14 the team can also choose the whole site's look in Editor Mode: until step 28 one of four ready-made themes
(Start Line, Blue Hour, Low Tide, High contrast), from step 28 one of four colour sets (Dusk, Graphite, Sunrise, High
contrast), and three switches (motion, particle water, sound), see [themes.md](themes.md). The default, Dusk, has no
stylesheet link and no attribute added. The portal follows its own set, chosen by each person ([look.md](look.md)).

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

Step 20 is speed again, and changes nothing a visitor sees but the particle water on a device that cannot keep up. The
fonts stay in `public/fonts/v1/`: Google's unhinted files were tried and changed every screenshot on CI ([perf.md](perf.md)).
The particle water starts once the page is usable and steps down on a slow device: half
the particles, then a pixel ratio of 1, after 2 seconds of frames with a median over 25 ms ("Particle water on, per
device" in [themes.md](themes.md)). The portal's page is drawn by `api/page.js` and cached like the public pages, and
its other screens load on demand ([portal.md](portal.md)). See [perf.md](perf.md) for every number, before and after.

Step 21 is accessibility, and changes one thing a visitor sees, on purpose: in Start Line the sky behind the hero
heading's last line holds a darker colour (`--sky-hold`) and only then turns coral, so the heading is at 3:1 or more on
the sky ("Contrast" in [themes.md](themes.md)); the other themes are as they were. The rest moves no pixel: the results
tables' scrollers take focus (`tabindex="0"`, a region named by the table's heading, the tabs' panel named by the
chosen tab) with the page's focus ring and scroll by key; the hero board's Register button is after its `dl`, and the
sign-up review's Change buttons are inside their `dd`, both kept in place by CSS subgrid. No word was added or changed.

Step 25 adds **the waitlist**, and changes nothing on an event with a spot left: those pages are the same as before,
pixel for pixel. While an open event has no spot left (from `GET /api/events`; never while the live list cannot be
read), its Register buttons stay and open "This event is full" (`public/ui.js`, the window `sc-wait`, labelled
"Waitlist") instead of the four sign-up steps: how many are coming (adults and youth, 1 to 8 in all), a name, an email,
a phone if they like, and the news box. No waiver and no payment. **Join the waitlist** posts to `POST /api/message`
with kind `waitlist` (`SCAPI.sendMessage`), one request id per opening, and the window then says "You're on the list"
and "You're on the waitlist for {event}. We'll email you if a spot opens." The same address on the same event answers
the first entry, unchanged, and says the same. They get an email saying so, and the team a notice; a test address is
never emailed. Every word is in the site document (schema 5, the `waitlist.*` keys, see [site-document.md](site-document.md)).
Until migration 0015 is applied the form says "The waitlist isn't open yet. Try again soon." When the team offers a
spot, the email's link is `/#signup/<slug>`: once the events have loaded, sign-up opens for that event by itself (or its
waitlist, if the spot has gone again), and the address goes back to the plain page. The team's side, and why the
waitlist is a table of its own and not a message: "Sign-ups: the waitlist, the team's notes and a new event from an
earlier one" in [portal.md](portal.md).

Step 28 starts 0.6 and changes every page on purpose: every colour, the ground with its tide pattern (the particles, from step 45), the type, focus
and motion tokens are the new look's, in the colour set the document chooses (a Start Line, Blue Hour or Low Tide
document comes up as Dusk, [themes.md](themes.md)). No section changed its shape or layout: steps 29 to 31 restyle them
with the kit ([look.md](look.md)). The site document goes to schema 6 with five word changes, and the four new words are
in the page, hidden, until their steps draw them ([site-document.md](site-document.md), "Schema 6"). The hero card's
button shows the header's Register words until step 29.

**Step 29: the top half in the 0.6 look.** The banner, the header, the hero, the intro, Records to beat, Pick your lane
and the results board take the kit's classes and the mockup's shapes ([design/0.6/applied/step-29.md](design/0.6/applied/step-29.md)).
The header is a floating glass dock: the logo, the five links (the one for the section on screen marked
`aria-current="location"`), Register, and on a phone a menu button. The phone menu is a modal `<dialog>` over a blurred
curtain, holding the same links as the dock (so a hidden section's link is left out of both): focus goes to its close
button and back to the menu button, Escape or a link closes it, and the page behind is inert. On a phone there is one
Register at a time: the header's while the hero is on screen, the bottom bar's (price and Register) once it has gone by,
from an IntersectionObserver on the hero (`<body data-sc-past>`). The hero card has no Register of its own any more: its
one control is See the board (to `#board`), beside the spots-left chip. Its date tile shows the featured event's month
and day, and its countdown (four wells: days, hours, minutes, seconds) counts to the featured event's date and start
time at the venue, in New York time, read from the same events as before (`/api/events`, else `data.js`); with no event
ahead the wells show "–" and the card says Coming soon, and there is no Register anywhere. The countdown ticks once a
second and its seconds dip with `--spring-fx`, still under reduced motion or Motion off. The board's events are
underline tabs, its challenges a sliding glass segmented row, its tables the kit's with a bar beside each score, and
Unclaimed, Claim and Claimed the kit's status chips and buttons. No word was added, removed or changed; the countdown's
unit words are not shown, since the document has none. The pure parts of `public/home.js` are tested in
`test/home.test.js`; the menu and the one Register in `e2e/journeys/public-top.spec.js`.

**Step 30: the bottom half and the library in the 0.6 look.** Events, the reel, Book the Circuit, the crew sheet, the
FAQ, the footer and the eight library sections take the kit's classes and the mockup's shapes
([design/0.6/applied/step-30.md](design/0.6/applied/step-30.md)); their data comes from where it did. Events is two
columns on a computer (1.35 to 1, the cards on one side, the running order and the race-day note on the other; the
left layout swaps them) and one on a phone. Each event card is raised: its month label, the date as a big number with
the weekday, the name with New as a glass word, the place and start, a spots bar, the prices and Register as a Ledge
button (or "Sign-up opens soon" as a status chip; a full event's Register still opens the waitlist). "{date}, minute by
minute" is a timeline in a well, the sunset in `--hl`, hidden with no running order. The reel is a media card with a
glass play pill (gone while it plays) and its caption in a glass pill; the sound player a panel with Play the set in
Clear glass, the wave bars in `--tide` and the volume as the kit's slider with its value beside it, not drawn with
Sound off; the drone line a panel. Book the Circuit's form has the offers as selectable raised cards (the chosen one
ringed in `--coral` with a ✓), the kit's filled fields, Who pays as glass segmented tabs, the extras as the kit's
checkboxes, an error under its field with an icon, the estimate in a well with its total big, and Request a quote as
a Ledge at 48 px. The crew's events are glass segmented tabs and its roles rows in a panel, each with "2 of 4 filled" and
a bar in `--tide` and Take a spot as a Ledge button (Full, disabled, when no spot is left). The FAQ's search is a glass
field with an icon; what it finds is marked in `--hl` with an underline, and a question is a panel while closed and
raised while open. The footer is on the ground with the pattern: links in ink 2, going to ink with an underline on
hover and focus, and, after the small print, **Back to the start line** (`footer.top`), a link with its arrow to
`#top`, in place of step 28's hidden stand-in. In the library a photo is a media card (its caption a glass pill, a tap
opens the viewer), a video a media card with a glass play pill, the call to action's band raised
and its quiet layout a panel, each with a Ledge at 48 px, sponsors on white tiles, a quote large in Barlow 500 with
its marks in `--hl`, and numbers each in a well, big in `--num`. No word was added, removed or changed. The journeys:
`e2e/journeys/public-bottom.spec.js`.

**Step 31: the windows and the other pages in the 0.6 look.** Every window (sign-up, the waitlist, the photo question,
Message the team, privacy, the viewer, and until step 43 the design notes) is a `dialog.sc-dlg` in the kit
([design/0.6/applied/step-31.md](design/0.6/applied/step-31.md)); what each says, and where its data comes from, is
unchanged. On a computer a window is a glass dialog 560 to 640 px wide; on a phone (640 px and under) a glass sheet
the full height of the screen, rising from the bottom with `--spring`; the four small ones (`.mini`: privacy, Message the
team, the photo question and the waitlist) are as tall as their words since step 46, never taller than the others. Its
header and footer are glass, its body an
opaque raised panel; the scrim is the set's own well colour at 80% (whole in High contrast). Close is a glass circle;
the footer puts Back, Cancel or Skip first in Clear glass and the window's main action last as the Sun. Sign-up heads
each step with a progress row (a numbered circle and bar per step, the steps' words beside them on a computer, and
"Step n of 4" under it), each person in a panel with their division as glass segmented tabs and "Add a child or family
member" as a Ledge, the waiver in a scrolling well, the signature on an underline, the review with
each Change in its row, the total in a well, and an error under the field it is about (the field ringed in `--err` and
described by it). The done screen has the pass in a panel with its code in a well. The forms' questions use the kit's
fields, a choice of up to six as wrapping segmented tabs and more as a select, and a number's bounds beside its label.
A toast is the kit's glass toast at the bottom centre with a ✓, ! or i, one at a time for four seconds, above the dock
on a phone. The viewer is dark (black at 92%) in every set, with its count and caption in a glass pill and Close, back
and next as glass circles; its arrow keys keep working after the first press. The gallery has the dock as its header
(the logo and Home), its title in the display type, its groups with their dates, the photos as media cards 2 across on
a phone and 4 on a computer with their captions as glass pills, and "Back to Sunset Circuit" as a link with its
arrow at its foot. The pay page is one raised card (`docs/paypal.md`). A preview's bar is solid `--well`, and the
"This preview has ended" page is a raised card in Dusk. No word was added, removed or changed. The journeys:
`e2e/journeys/windows.spec.js`.

**Step 36: reduced transparency, answered.** Step 36 closed 0.6 and changed no shape and no word on the public pages.
Its walk of the coverage map ([design/0.6/coverage.md](design/0.6/coverage.md)) found two rules on the home page that
blurred with no answer for a person who asks their device for less transparency, or for a browser with no
`backdrop-filter`: the hero's card (`.board`) and the phone menu's curtain (`.sc-menu::backdrop`). Both are
answered now, in `site/templates/home.html`: the card goes to the kit's 92% tint and its blur goes, and the curtain
goes to 92% of the set's well, with no blur. On the gallery a photo's caption (`.gal .ph-c`) gets the answer for no
`backdrop-filter` that it lacked (`public/gallery/gallery.css`). Nothing looks different to anyone else, and no
screenshot changed. What holds it, a unit test and one journey: [look.md](look.md), "Glass".

**Step 37: the words 0.6 left out.** Under the hero card's four countdown wells are their units, "days", "hrs", "min" and
"sec" (`hero.board.days` to `hero.board.seconds`); the wells stay hidden from screen readers, whose Countdown still reads
the time left in words. An event with a capacity says "52 of 60 left" (`events.card.spots_left`, which now takes
`{total}`); an event without one says nothing of its places, as before. While there is no drone video its line has "Soon" as
a glass word beside its title (`reel.drone.soon`), and with one it is as step 30 made it. The New tag, which nothing ever set,
is gone. The header's link for the section on screen has a short coral line under it, the footer's links and buttons are
44 px tall, and the board's challenge tabs take a 44 px touch. The document goes to schema 7
([site-document.md](site-document.md), "Schema 7").

**Step 39: the social links, and sponsors by month.** The footer has a row of round icons under "Find us", and so has the
foot of the phone menu: the Facebook group, the Meetup group, Linktree and Instagram, each going to its own page in the same
tab. They are drawn on the server from `lists.social` (`social` in `lib/site/render.js`), each a kit icon link with its label
as its name and its tooltip ([look.md](look.md)); with no links neither place draws anything. The glyphs are one cached file,
`/look/social/icons.svg`, and nothing is asked of the networks. The live site shows the four links as soon as the step is
live, because the upgrade adds them to the published document.

The sponsors are one list for the site, `lists.sponsors`: name, logo, site, tier, and the first and the last month they
support, or no months. They show in three places:

- **The Sponsors library section** shows the current ones (those with no months, and those whose months include today in New
  York) or all of them, each tier under its heading, highest first, then those with no tier. With no tiers it is the one
  plain list it was. `site.js` looks at the months again when the page opens, since the CDN may have kept it a day.
- **An upcoming event's card**: "With thanks to" and the logos of those whose months hold the event's day, highest tier first,
  four at most; past that "and 2 more", which goes to the Sponsors section when the page has one.
- **The board**: the chosen event's, all of them, in a row under its results.

A sponsor with no months is on no event, so nothing changes on an event until the team gives one months. Which sponsors an
event has is `SCRULES.sponsorsOf` in `public/shared/rules.js`; `ui.js` draws the row (`sponsorsRow`) from the `#sc-site`
block. A logo is on paper white, through `SCPHOTO`; without one the name shows. The footer's Sponsors link goes to the first
Sponsors section when the page has one, and to the old site's page until then. The document goes to schema 8
([site-document.md](site-document.md), "Schema 8 (step 39)"), and what was decided is in
[design/0.7/step-39.md](design/0.7/step-39.md).

**Step 40: flyers on each event.** An event with a flyer on the site shows it on its card in the Events section, from today
on: the first one as a small portrait picture with **See the flyer** (Clear glass). On a computer they stand where the
generated art was; on a phone, under Register. A past event shows none, the gallery and the board leave them out, and an
event with none is drawn as it was, so a site with no flyers looks as before. The flyers come with `GET /api/media`
(`flyers`), so the events are drawn first, and again once it answers when one of them has a flyer; the picture loads late,
through `SCPHOTO` (its place is `flyer`). If `/api` cannot be reached there are none.

See the flyer, or a tap on the picture, opens the dark viewer on all the event's flyers, "Flyer 1 of 2", with Previous and
Next where there are two or more, and two actions for the flyer on screen:

- **Download** is a link to the file's own download address, which the browser saves ([media.md](media.md), "Flyers"). A
  computer saves it with its downloads; Safari on an iPhone asks first and puts it in Files.
- **Share** opens the browser's share sheet with the event's link and the flyer as a picture (a phone, and Safari and Chrome
  on many computers; an iPhone's sheet also offers Save Image, for Photos). The link opens the event's sign-up while it is
  open, and the Events section otherwise. The picture is fetched as the flyer shows, and only where files can be shared,
  since Safari opens the sheet only during the tap; tapped before it has arrived, the link goes alone. Closing the sheet
  does nothing. Where the browser cannot share, the link is copied and the toast says "Link copied"; where it cannot copy
  either, the toast shows the link.

`flyersOf`, `flyerBox`, `flyersOpen` and `flyerShare` in `public/ui.js`. A photo's own alt is the thumbnail's; "{event}'s
flyer" is there for one without. The document goes to schema 9 for the six words ([site-document.md](site-document.md),
"Schema 9 (step 40)"), and what was decided is in [design/0.7/step-40.md](design/0.7/step-40.md). **A preview shares the live
database**: a flyer shown on a listed event from a preview is on the live site too.

**Step 41: the podcast.** Each month's episode with the winners is a title and a link on its event, saved in the portal
([portal.md](portal.md), "Step 41"). The site reads no feed: the old site read the show's Buzzsprout feed, which had no
episodes in it when this was written. Nothing plays here, and nothing from YouTube, Spotify, Apple or Buzzsprout is loaded
before someone presses a link, which opens in the same tab with `rel="noopener noreferrer"`.

- **The board**, on an event with an episode: **Listen to the winners** (Clear glass) under its results, and small headphones
  beside each challenge's winner, named "Listen to {name} on the podcast". The winner is the first place in a challenge's
  table, or each of them on a tie. An "Unknown Athlete", or a result this visitor has just claimed, has none. The board has
  no table by division, so there is none for a division's winner; the overall standings have none either.
- **The overall standings** show rank, athlete and points without sliding from 360 px up (step 47). The table measures its own
  card: where the challenges' columns do not fit, they are a second line under the name.
- **The Podcast section** (`#podcast`), after the board: the old site's words, **Listen on** with the show's links (drawn on
  the server from the document, each the kit's icon link with its word), and **The latest episodes**, up to six, newest event
  first, each with its event, its day, its title and Listen. With no episode, only the show's links. With no link either, the
  section and every link to it are drawn `hidden` with `data-sc-podcast`, and the browser shows them once there is an episode.
- **Where the episodes come from**: `episode` on each event of `GET /api/results` (published results) and `GET /api/events`,
  which the page asks for already, so there is no request more. If `/api` cannot be reached there are none.
- **The footer's Podcast link** goes to the section, where it went to the old site's page.

`episodeOf`, `winnerMark` and `renderEpisodes` in `public/ui.js`; `showLinksOf` and `showLink` in `lib/site/render.js`. The
document goes to schema 10 ([site-document.md](site-document.md), "Schema 10 (step 41)"), and what was decided is in
[design/0.7/step-41.md](design/0.7/step-41.md). **A preview shares the live database**: an episode saved on a listed event from
a preview is on the live site too.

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
`public/shared/rules.js` (`public/rules.js` before step 19) from the live list (or from `data.js` when the live list cannot be reached): the earliest `open`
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

**Step 47: what has no number is not drawn.** "{date} spots" in "Race day runs on one scan" is there only when the featured event
has a number of spots left: not for a hosted event, nor before sign-up opens. The bar at a phone's foot says the date (`featmd`)
over the price or "Hosted · guests register free". With no event open for sign-up, Register says "Sign-up opens soon." and
takes the visitor to the event's card (`data-ev-card`), which takes the focus; with no event at all, to the events.

**Step 46: the page is one evening.** The ground goes from the afterglow under the hero, through the night, to first light at the
foot, one flat colour a section, and changes only in the space between two of them ([look.md](look.md), "The evening"). What
else changed on the home page:

- **The hero.** Where the browser ties an animation to the scroll, the sun sinks behind the water as the hero leaves and the
  thin line under the dock fills as the page goes by; elsewhere the sun stands on the horizon and the line is full. The
  countdown's four wells are split-flap: a day, an hour or a minute that changes turns over, the seconds only change; the fold is
  a 1 px line. The water's meter is one glass button, Pause or Play.
- **Records to beat.** Each number rolls to its value once, when first seen. Under it is a thin line of the best so far, event by
  event, from the published results (`SCRULES.bestSoFar`): only with three events or more, and only when it ends on the
  record itself. The podium is three steps with a top face, rising 3, 2, 1.
- **Pick your lane.** Three raised cards, each with what belongs to it: the next event with its date and places, the four
  records, the prize and the leader (the most points on the newest board, every name of a tie). On a phone they are one row
  that slides sideways and rests on a card; a button the keyboard reaches brings its card with it.
- **Podcast.** The latest episode is a raised card with its event's sunset, the earlier ones rows under it. With no episode the
  section is a short band: the words, and where to listen.
- **Every event has its own sunset** (`public/shared/sunset.js`, `window.SCSUNSET`; `art()` in `public/ui.js`): the sky from
  the month and the sunset time, the sun's height from how far off the event is (on the water on the day itself), the
  water from its name. Each colour set gives its own colours. A flyer still comes first.
- **No word from the build.** The notes to the team ("Sample…", where an answer came from, the empty photo cards) are drawn in
  Editor Mode's frame only, and the privacy window says that questions go to the team, with a button to write to them
  ([site-document.md](site-document.md), "Schema 12").
- **The footer** has a column for each the team has, and no more.

At 390 the page is 13,421 px tall with the test data, from 15,703. What was decided is in
[design/0.8/step-46.md](design/0.8/step-46.md).

## Calling the server (step 19)

Every call the browser makes to the server, from the public pages, the pay page and the portal, goes through one
function, `SCAPI.send(method, path, { body, wait, read, credentials })` in `public/api.js`. The named functions above,
and every `SCADMIN` function in the portal, are a line or two each on top of it. It answers `{ ok, status, data }`:

- **One timeout.** One `AbortController` per try, ended after `wait`: 15 seconds on the public pages, 45 for
  `payStart` and `payCapture` (PayPal can be slow), and in the portal 20, 58 for a batch of emails and 30 for the link
  check, as before.
- **No answer** (no network, the timeout, a blocked request) is status `0` with `data: null`. An answer that is not
  JSON is its status with `data: null`. Either way `errorOf(res)` gives `{}`, and each caller's words for "could not
  reach the server" are unchanged.
- **One retry, for a GET only.** A GET with no answer, or a 502, 503 or 504, is sent once more after one second. A
  POST is never sent again by `send`: a sign-up, a message, a payment, a save or a publish happens once or not at all.
  (The portal's one resend, after a 401 `signed_out` and a successful `GET me`, is unchanged: the server refused the
  first before doing anything.)
- `read: 'file'` gives `{ blob, filename }` (the portal's CSV), `read: 'text'` the text (Editor Mode's check of the
  live version, below), and the default reads JSON. Every request asks `cache: 'no-store'` and sends cookies only to
  the site itself.

Two calls do not go through it, and say why in their code. Uploading a photo or video in the portal is an
`XMLHttpRequest` PUT straight to the presigned Vercel Blob address (`public/admin/media.js`): `fetch` cannot report an
upload's progress, and the bar needs it; it never reaches `/api`. And the fonts and scripts the pages load themselves
are not calls. Editor Mode's check of which version the live site shows, which read `<meta name="sc-version">` from
`/` with its own `fetch` before step 19, now goes through `SCAPI.send('GET', '/', { read: 'text', credentials: 'omit' })`.
`test/request.test.js` fails if any other `fetch`, `XMLHttpRequest`, `sendBeacon`, `EventSource` or `WebSocket` appears
under `public/`.

## The shared rules and the order scripts run (step 19)

The rules the browser and the server both need are written once, in `public/shared/` (see [folders.md](folders.md)):
`rules.js` (`SCRULES`) and `rich.js` (`SCRICH`), and from step 38 `photos.js` (`SCPHOTO`, how every photo's address is
built: [media.md](media.md)). From step 39 `social.js` (`SCSOCIAL`, the social networks' own hosts and the check on a link)
is the server's and Editor Mode's: the public pages do not load it. From step 41 `podcast.js` (`SCPODCAST`, the
same for the podcast's four places) is the server's and the portal's. They are ES modules: the server imports them by path, and the pages
load them with `<script type="module">`. Each sets its old global on its last line, so `ui.js`, `site.js`, the portal
and Editor Mode read `window.SCRULES` and `window.SCRICH` as before.

A module runs after the page is parsed, in document order with deferred scripts. So that every script still finds the
shared globals when it starts, the shared modules come first (written by the renderer's `site_data` slot, before
`site.js`), and every classic script on the three pages and in the portal is `defer`, in the order it was before. The
home page's start, which was an inline script at the end of the page (an inline script cannot be deferred), is
`public/home.js`, last. This was the least change: no script was rewritten to wait for the modules, and the order the
scripts run in is the order they are written in. A browser without modules (before Safari 11, Chrome 61, Firefox 60)
shows the page as the server drew it, but its scripts stop at the missing shared rules.

### Rules still written twice (step 22)

Step 22 made two more rules one copy, in `rules.js`, with nothing seen changed (`test/shared-moved.test.js` holds each
to the answers both sides gave before):

- **Reading a Postgres timestamp** (`momentOf`): the portal's times (`when` in `public/admin/dom.js`), Editor Mode's
  (`msOf` in `editor-tools.js`, the clock in `editor.js`), a form version's end (`lib/forms.js`) and the sign-up list's
  times (`nyTime` in `lib/admin/entrants.js`). `nyTime` did not cut microseconds and the others did; `Date.parse`
  drops every digit after the milliseconds anyway, so the answers are the same.
- **An event's field limits** (`EVENT_LIMITS`, `EVENT_SLUG`, `EVENT_TIME`, `eventFieldProblem`): the slug, the fees'
  $1,000 cap and the host fee's $10,000, capacity and "up to" from 1 to 2,000, one to four known challenges each once,
  the running order's 20 lines, and the start, end and check-in times. `lib/admin/events.js` refuses with these words,
  and the portal's Details form and New event now check the same before they send, and show the server's own words in
  the same place ("Not saved. …" and the field marked, on Details). Where a limit and something only the server can
  judge are both wrong, the portal now names the limit first.

Still twice, each copy keeping what it does, and why:

| Rule | Browser | Server | Why it stays twice |
|---|---|---|---|
| An email address | `public/ui.js` (`EMAIL_RE`) | `lib/fields.js` (`EMAIL`) | The forms show the site document's own words for an address the browser refuses (`book.error.email` and the others) and the server's for one the server refuses. The server's stricter pattern in the browser would show the document's words, not the server's, for an address in between (`"x"@example.com`, `a@b.c`). Its `\p{…}` would also stop `rules.js` in Safari 11.0, which runs modules but cannot read it |
| The time of a line in the running order | `portal-details.js` (`/^\d{2}:\d{2}$/`, "give it a time.") | `EVENT_TIME` ("give a time such as 15:30.") | The time picker gives only a time or nothing, so they agree. In a browser with no picker a typed "25:00" gets the server's words; with one copy it would get the browser's |
| A pay token, order id and PayPal approve link | `public/pay/pay.js` | `lib/paypal.js` | The browser's approve-link check refuses a bare `paypal.com` that the server's accepts, and the pay page does not load `rules.js`: one copy would change what the pay page loads and which link it follows |
| Media limits and messages (sizes, types, caption and alt lengths) | `public/admin/media.js` | `lib/media.js`, `lib/blob.js` | Worded for the screen in the browser; the server's are its refusals |
| Minors, guardian, at most 8 people | `public/ui.js` | `lib/signup.js` | The browser checks as the visitor types, in the document's words; the server's are refusals with codes |
| Event statuses, "Unknown Athlete", fixed people | `portal-details.js` (`EV_STATUS_OPTIONS`), `ui.js` | `lib/admin/events.js` (`EVENT_STATUSES`), `lib/challenges.js` (`UNCLAIMED`) | Labels in the browser, codes on the server |
| A form answer (whole number, date range, text length) | `public/ui.js` (`qCheck`) | `lib/forms.js` (`readAnswers`) | The browser trims and counts UTF-16 units; the server cleans lines and counts code points. One copy would change which answers the form lets through |
| A link target and the document's checks | `public/admin/editor-core.js` (`checkTarget`, `check`) | `lib/site/schema.js` (`validUrl`, `validate`) | The browser trims and checks case and host as the editor types, in its own words; the schema also checks dates, marks and lists |
| A section's anchor, a library section's empty reason | `editor-core.js` (`anchorOf`, `emptyReason`) | `lib/site/render.js` | `anchorOf` answers `null` for a library section whose id is its type, where the renderer uses the id |
| The sign-up total | `public/ui.js` | `lib/fees.js` | The same total for every sign-up the form allows (the server prices from the event row and checks for overflow); one copy means reworking `ui.js`, which the redesign replaces |
| Money and the 12-hour clock | `ui.js`, the portal | `lib/email-templates.js` and the portal's answers | `ui.js` writes no thousands separator with cents: one copy would change what visitors read |
| A claim's name | `ui.js` | `lib/challenges.js` (through `lib/messages.js`) | UTF-16 units against code points, and no NFC in the browser |
| Ranking places on the board | `ui.js` (`places`) | `lib/challenges.js` (`rank`) | `ui.js` works the ties out again from the shown strings of rows the server already ordered: the same places for those rows; one copy means reworking `ui.js` |

The general difference: the browser trims and counts UTF-16 units as the visitor types; the server cleans
(`cleanLine`, `cleanText`) and counts code points, and is the judge.

From step 7 the page has two additions, and nothing else about it changed. When paying online is on and the sign-up
owes money, the confirmation says "You owe $30. Pay at check-in, or pay now online." with a "Pay now online" link to
`/pay#<pay token>` (a new tab). The footer's "More" column links to `/admin` as "Team portal", a plain text link like
its neighbours. The pay page itself is `site/templates/pay.html` with `public/pay/`, in the site's colour set and
type (see "Paying online" in [paypal.md](paypal.md)).

From step 9 the photos and videos come from `GET /api/media`, in the same four places as before, and nothing else about
the page changed but two quiet links:

- **The home strip** shows the four photos in the home positions, 1 to 4.
- **The board's photo cards** show the items of the event the board has open, in that event's order. With none, neither the
  strip nor its heading is drawn (step 46); in Editor Mode's frame the empty cards still say what goes there.
- **The reel** plays the video in the `reel` slot (with none chosen, the reel in `data.js`).
- **The drone line**: a video in the `drone` slot shows its caption and a "Watch" button that opens it in the viewer. With
  none, nothing is drawn (step 46).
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
