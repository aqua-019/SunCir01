Editor Mode (steps 12, 13, 16 and 35): the tab, fields, the live preview, saving, arranging the home page, help, the publish checklist, two editors and the 0.6 look.

# Editor Mode (step 12)

The portal's "Editor" tab, for owners and staff, on a phone or a computer: every word on `/`, its windows, `/gallery`
and `/pay`, the lists (the FAQ and the rest), the header and footer, the share picture and the search words, with a
live preview, publishing and the history, and from step 13 the home page's arrangement (see "Arranging the home
page"), from step 14 the look (from step 28 the colour set and the switches: [themes.md](themes.md)) and from step 15 the forms' questions and the waiver (see "Forms
and the waiver (step 15)"). The document never holds HTML, CSS or script: only
step 11's rich marks.

## The tab and its addresses

- `#editor` (the outline), `#editor/<group>` (a group's fields, such as `#editor/section-faq`), `#editor/history`,
  `#editor/search?q=<words>` (kept through a reload) and from step 13 `#editor/arrange` and `#editor/lib-<section id>`
  (a library section's fields), from step 14 `#editor/look`, and from step 15 `#editor/form-<form>` (a form's
  questions). The screen's title is "Editor Mode".
- It reads `GET site` once and builds everything from the spec (`SCEDITCORE.build`): with the default document 48
  groups and 583 fields (step 13 added the announcement banner's group, step 14 the Look group, which has no word
  fields, step 15 the four Forms groups, with the forms' 15 words and their four question lists, step 25 the waitlist
  window's 26 words, and step 28 three more: the phone menu's two in "Header and footer" and See the board in the hero's
  group, less the hero card's own Register, step 37 five more and one less, step 39 Social links with its heading, and
  Sponsors with its seven words, step 40 the flyers' six, in Events and the viewer, and step 41 The podcast with its seven words, two more in The
  board, and Podcast links), plus one group
  per library section; a change to the arrangement builds them again. The outline: the pages (the home page with
  "Arrange the home page", its sections in their order with "Windows" under them, the gallery, the pay page, "Every
  page"), Header and footer (with "Announcement banner"), Look, Lists, Forms, Sharing and search, Photos and video, and
  the history.
- Starting: with a draft, it opens the draft and says who saved it last and when; otherwise it starts from the
  published version (or the default document) and the first save makes the draft.
- From 1024 px wide: three panes, the outline, the fields and the live preview. Narrower: one column, and "Preview"
  opens the preview full screen, with "Back to editing" returning to the same place. The bottom bar holds the save
  state, the changes count, Undo, Redo, Save, Publish and More (History, "Copy a preview link (24 hours)", "Discard the
  draft").
- From step 23 Editor is one of the portal's five places. On a phone (under 1000 px) the portal's bar of five is hidden
  while Editor Mode shows, so the editor's own bar has the bottom of the screen, and **"← Portal"** at its top goes back
  to Today. On a computer the five places stay under the header ([portal.md](portal.md)).
- `admin.js` only adds the tab and hands `#editor` to `SCEDITOR`; the Editor's code is in `editor.js`,
  `editor-core.js` and `editor.css`. From step 17 `admin.js` loads those files the first time `#editor` opens, saying
  "Opening Editor Mode…", or "Editor Mode could not open. Check the connection and try again." with **Try again**.
  From step 20 they carry the deployment's id while Skew Protection is on, like the page's own files (see
  [caching.md](caching.md)). `#media/home`, `#media/reel`, `#media/drone`, `#media/gallery` and `#media/upload`
  open the Media tab at that place (Photos and video, under More, from step 23), and the Media tab then offers "Back to
  Editor Mode".

## Fields

Each field shows its label, then where it shows, then the box.

- **Text and labels**: a count against the limit ("34 of 80"), gold from 90%, and the box stops at the limit; "This
  cannot be empty" unless the spec allows it.
- **Placeholders** are explained under the box ("`{date}` becomes the event's date"). One the spec does not allow is
  marked as it is typed; removing one the original has gets a gentle note and is allowed.
- **Plurals** are shown together, "With 1" and "With more than 1".
- **Rich text** has Bold, Gold highlight, Link and (where the key allows lines) Line break. The link picker offers
  the home page's sections, the site's pages and an `https://` address, checked as it is typed (windows only for the
  header and footer). Under the box, "As it will look", drawn by `SCSITE.render`.
- **Numbers** have their least and most; **choices** are a select in words; the **share picture** is a picker of
  the ready, shown photos (`GET site/media`), "None", and "Upload a new one" (the Media tab's uploader, and back).
- **Lists**: add, remove (with an Undo toast), up and down, drag on a computer. A new item's id is made from its name
  (`SCEDITCORE.idFrom`, "Parking & rides?" is `parking-rides`) and never changes after the first save.
- "Back to the original" on every field shows the original first, then "Put the original back".
- The validator's errors (JSON Pointer paths) show on their fields after a save or publish is refused, with links to
  them; the Editor runs the same kind of checks (`SCEDITCORE.checkDoc`) before it sends a save.

## The live preview

- The frame shows the draft (or the version being looked at) through a preview token: `/?preview=<token>`,
  `/gallery?preview=<token>`, and for the pay page `/api/page?p=pay&preview=<token>` (`/pay` sends `X-Frame-Options:
  DENY`). Before the first save there is no version, and the frame shows the live page.
- **The rewrites keep the visitor's query.** Checked on the step 12 preview deployment (December 12, 2026): Vercel
  passes `?preview=` through the rewrites of `/`, `/gallery` and `/pay` to `api/page`, and where the address and the
  rewrite both name `p`, the rewrite's wins (`/?p=pay` draws the home page). `scripts/dev-server.mjs` does the same,
  and `test/dev-server.test.js` holds it. Vercel's runtime logs record the request's path without its query.
- **Tokens** (`lib/site/preview.js`): `v1.<version id>.<expires>.<signature>`, the signature HMAC-SHA256 over the id,
  the expiry and the kind with a key derived from `SUPABASE_SECRET_KEY` under its own label. The kind is signed, not
  written: `frame` lives 2 hours, `share` 24 hours, and an expiry further ahead than its kind allows is refused. The
  signature is compared as text, so only the exact token made is accepted. `POST site/preview-link` makes them.
- **What a token opens**: that one version, as it is now (a draft's link shows the draft's latest save). A shared link
  carries a thin banner, "Preview of version N (draft), not live. Made {date}.", or "Version N, now live." once it is
  published; the Editor's frame has no banner. An expired, altered or unknown token gets a plain "This preview has
  ended" page with a 404.
- **Headers**: `Cache-Control: no-store` and no CDN header or tag, `X-Robots-Tag: noindex, nofollow`,
  `Referrer-Policy: no-referrer` (and the meta), `X-Frame-Options: SAMEORIGIN`. These come from `lib/site/page.js`
  itself, so they stay after launch.
- **Logs**: codes only (`preview_ended <reason>` at info level, `preview_unreadable <code>`), never a token and never
  the address of a preview request.
- **Click to edit**: in the frame only, each element holding a word carries `data-sc-key` (and `data-sc-attr` for
  `alt` and `aria-label`), and each home section `data-sc-section`. Attributes only: `e2e/visual/marks.spec.js` checks
  the three pages at 390 and 1440 are the same pixels with and without them. A tap on a marked word opens its field;
  on a computer, hovering outlines it.
- **Live typing**: the Editor sends each word to the frame with `postMessage` (`sc-word`), and `site.js` redraws it
  at once; it acts only when the page's block says `preview: true` and the message comes from its same-origin parent,
  and sets only text attributes. A word the page fills in itself, a list, the header, the footer or the meta reloads
  the frame after the next save, keeping the scroll place (`sc-reload`, `sc-at`). The frame tells the Editor
  `sc-ready` and `sc-pick`; the Editor tells it `sc-show` (outline a word) and `sc-scroll`.
- Widths: Phone 390, Tablet 768 and Computer 1440, scaled to fit the pane, remembered in page memory only.
- The portal's CSP gains `frame-src 'self'` and nothing else.

## Saving, conflicts and publishing

- **Saving** goes through `POST site/draft` with the `updated_at` it loaded. While typing: at most one save every 20
  seconds (counted from the first change the last save did not carry), and 3 seconds after the last change
  (`SCEDITCORE.saver`, `QUIET_MS` and `GAP_MS`). At once on Save, Publish, leaving the Editor, hiding the tab and
  leaving the page. The bar says "Saved 12:04", "Saving…", "Not saved: <why>" or "Changes not saved yet"; a failed save
  is tried again 20 seconds later.
- **Undo and redo** for the visit: the buttons, Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z (or Ctrl+Y). Typing on in one field is
  one step.
- **Two people**: a save answered `changed_elsewhere` says who saved and when, lists your unsaved changes, and offers
  "Load theirs" (their draft opens, your changes are dropped) or "Keep mine" (a second tap saves over theirs). Nothing is
  overwritten without one of those taps.
- **The changes list** (from the bar's count) compares the draft with the published version by label, old and new side
  by side, with counts for lists ("FAQ: 1 question added, 2 changed").
- **Publish**: a sheet with the changes and an optional note ("What changed, for the history", at most 120
  characters), and from step 16 "Before you publish" first (see "Help, the publish checklist and two editors (step
  16)"); "Publish now" saves, then publishes. Afterwards the Editor reads `<meta name="sc-version">` from `/` (from step 19 through `SCAPI.send`,
  as text, without cookies): "Version N is
  live on the site.", or, if `/` still shows an older one, "Published. The site will show it within the hour."
- **Discard** asks for a second tap and lists what will be lost.
- **History**: every version's number, status (Live, Draft, Earlier), who and when, its note and how many keys
  changed. "Preview" shows it in the pane; "Restore" makes it the draft (first offering to discard an open draft,
  listing what would be lost); "Copy a preview link (24 hours)" on the draft and on any version. "To undo a bad
  publish, restore the version before it, then publish."
- **Every page says its version**: `<meta name="sc-version" content="N">` (0 for the default document).

## Find any text, and Photos and video

- "Find any text" searches every word's value, label and place and the lists' text, ignoring case and accents
  (`SCEDITCORE.search`). Choosing a match opens its field, scrolls the preview to it and outlines it.
- The "Photos and video" group shows the home strip's four photos, the reel, the drone video and how many items the
  gallery shows, with "Photos change the site as soon as you place them; they are not part of the draft." "Change"
  opens the Media tab at that place. The share picture is part of the draft.

## On a preview deployment

Drafts save there (previews share the live database, so it is the live draft) and publishing is refused. The Editor
says "This is a preview of the code. Drafts you save here are the live draft; publish from the live site's portal."

# Arranging the home page (step 13)

Editor Mode's additions for the home page's arrangement. The document's side is "Schema 2" in [site-document.md](site-document.md); the Editor's code is
`public/admin/editor-layout.js` (`SCEDITLAYOUT`), with its pure parts (moves, show, layouts, ids, adding, duplicating,
deleting, the link picker's sections, the hidden-link notes, the banner's status, the empty-section reasons and the
changes list's wording) in `editor-core.js`. Nothing about publishing, conflicts or previews changed.

## Arrange the home page (`#editor/arrange`)

- One row per section, top to bottom, in a list ("The home page's sections, top to bottom"): its name, a **Show**
  select (Everywhere, Phones only, Computers only, Hidden), a **Layout** select (only when the type has more than one),
  **Move up** and **Move down**, "Its words" (its fields), and on a computer drag. Library rows also have **Edit**,
  **Duplicate** and **Delete**. Every button's name says which section it is for ("Move up: The FAQ").
- The top has no Show and cannot move: "The top always comes first: it carries the next date and Register." The ten
  fixed sections (0.2's ten and the podcast) cannot be deleted, only hidden.
- **Moves are announced** in the Editor's toast, a status that screen readers hear ("Moved below Pick your lane"),
  and focus stays on the button pressed. Move up and Move down are drag's keyboard way.
- **Delete** of a library section takes it out with Undo in the toast. If links point at it (the header, the footer, a
  call to action or rich text), the row first names them, and a second tap deletes the section and takes those links
  out in the same step (a call to action's button then goes to `#top`).
- **"Add a section here"** under each row opens the library picker: the eight types, each with a small drawing, its
  name and one line. The new section goes below that row, starts with its type's starter words, gets an id
  (`<type>-<n>`), and its fields open: "Added Text below The FAQ. Write its words here." **Duplicate** copies a library
  section below itself with a new id. A page with 20 library sections or 30 in all says "The page holds as many
  sections as it can."
- **The ground follows the order** (step 46). The page goes from the afterglow under the hero to first light at the footer, and
  each section takes its colour from where it stands, not from what it is: move one, hide one or add one, and the rest take
  their new places, with no seam and nothing to choose. A section on phones only or on computers only takes the colour of
  the one above it, so there is no gap on the screens without it. A Call to action keeps the card or the band it is drawn on.
- **Phones** (under 768 px) get Show only, with "Reorder, layouts and new sections are on a tablet or computer." The
  page's own split is different: Show's "phones" are screens up to 900 px, "computers" 901 px and up.
- **Saving**: a change to the arrangement saves one second after the last one (`SOON_MS` in `SCEDITCORE.saver`), then
  the preview reloads, keeping its place. Undo and redo cover arrangement changes like any other.
- **The preview**: a tap on a section in the frame selects its row (each section's root carries `data-sc-section`).
- **The changes list** reads: "Moved: The FAQ, now above Book the Circuit", "Hidden on phones: The reel", "Shown
  everywhere: …", "Layout: Records to beat, now Grid", "Added: Text and image, Our story", "Deleted: Quote", and for a
  library section's words the usual label, old and new. Key order is never a change (a jsonb round trip reorders
  object keys).

## Library sections

- Each library section is its own group (`#editor/lib-<id>`) under the home page, with its fields from `LIBRARY` in
  `spec.js`: kicker (the eyebrow line), heading (an h2), rich text, a photo or video picker (ready, shown items from
  `GET site/media`; "None"; "Upload a new one" opens the Media tab), a list of photos (2 to 12, in order), who a Sponsors
  section shows (Current or All; the sponsors are one list, below), numbers, a quote with who said it, and a call to action's button and
  target.
- **A call to action's target** can be `window:signup` ("Opens: sign-up for the next event"): only there. Its button opens
  sign-up for the featured event and hides, like every Register button, while no event is ahead.
- **Empty**: a photos section none of whose photos is on the site, or a video section without its video, is not
  drawn; its group says why ("Not on the page: none of its photos is on the site. Choose photos that are shown."). From
  step 39 the same goes for a Sponsors section with nobody to show.
- Photos in a library section open the page's viewer on a tap; videos have their poster and `preload="metadata"`.
  Photos prepared in the portal are drawn on white before they are encoded (`SCMEDIA`), so a transparent PNG logo
  stays readable on the sponsors' white tiles.

## Social links and Sponsors (step 39)

Two groups under Lists, each with its help topic, on a phone and a computer.

- **Social links** (`#editor/list-social`; Header and footer links to it): up to 8, each with its network, its label (its
  accessible name and its tooltip) and its address. An address pasted with a `?` or a `#` in it loses everything from there
  on, a line says what was taken off, and "Open it to check (a new tab)" opens what is left: a few links need that part (a
  YouTube video's, a Facebook profile's by number), so it is worth a look. An address on another network's host says which
  network to choose. Up, Down and dragging reorder them, and Remove has Undo. The heading over the icons is a word in Header
  and footer.
- **Sponsors** (`#editor/list-sponsors`; The board, Next starts and each Sponsors section link to it): up to 40, each with
  its name, logo (the photos already on the site, behind "Choose a logo"), site, tier, and first and last month. Choosing one
  month fills the other in, and "No month" clears both. The line under them says where the sponsor will show: "Shows on June
  Circuit (June 15) and Beach Circuit (July 4, a draft).", from the portal's own list of events. **Sort by tier** puts the
  list in tier order and keeps the order within each. The tiers' headings and the words on an event are under the list.
- **A Sponsors section** has its kicker, its heading and who it shows. It is not on the page while it would show nobody: its
  group, its row in the arrangement and the publish checklist say so.

## The podcast (step 41)

- **The podcast** (`#editor/section-podcast`) has the Podcast section's words. It can be moved, hidden or shown on one kind of
  screen under Arrange like any fixed section, and cannot be deleted. The board's two words for an episode are with The board.
- **Podcast links** (`#editor/list-podcast`; the section links to it): where the show can be listened on, up to 6, each with
  its place (Spotify, Apple Podcasts, YouTube or Buzzsprout), the word beside its icon and the show's address there. Add,
  Up, Down and Remove. A pasted address loses its tracking part and a line says so; one on another of the places says which
  to choose.
- **The episodes are not here**: each is added to its event, in the portal's Results ([portal.md](portal.md), "Step 41"). With
  no link and no episode the section is not drawn, on the site or in the preview.
- Help: "How do I change the Podcast section, or where to listen?".

## The announcement banner

- **Header and footer › Announcement banner** (`#editor/banner`): Show the banner, the words (rich text, one
  line, at most 120 characters, bold and links only), its colour (Gold, Coral or Night, each meeting WCAG AA for its
  text and links), Starts on and Ends after (optional New York days, both included).
- The group's status line says "Showing now" (and ", until the end of Sunday, January 20" with an end), "Starts Friday,
  January 15", "Ended on January 9", "Off: the banner is not shown." or "Off until it has words."
- **On the page**: the home page and the gallery, never the pay page. It is the first thing in the header, so it moves
  with the header and covers nothing: `site.js` keeps `--sc-banner-h` at its height, and the hero and the section
  anchors make room for it. The server draws it `hidden` before its first day and leaves it out after its last; a page
  kept on the CDN overnight is put right by `site.js` with `SCRULES.bannerShows(starts, ends, venueToday())`, which
  `test/site-layout.test.js` keeps equal to `bannerState` in `render.js`. With the banner off, the pages are the same
  pixels as before.

## Links, sharing, media and history

- **The link picker** offers the library sections beside the 0.2 anchors. A field with a link to a section not shown
  everywhere gets a note: "Hidden with The reel (phones)" (the link shows only on computers), or "Hidden with The
  reel: the section is hidden, so the link is not shown."
- **Sharing and search** shows how the home page may look in search results (its title and description, with a note
  past 60 and 155 characters, where results usually cut them) and as a shared link (with the share picture, or small
  without one).
- **The Media tab**: `GET media` answers, for each item, `on_site: { published, draft }`, where the live version and the
  draft use it, in words. Hiding or deleting an item the site uses first shows a warning ("Used on the site: the share
  picture. Hiding it takes it off the page.") and needs a second tap. A change to an item the published version uses
  (`media/update`, `media/delete`) clears the tag `site` as a publish does, so the page follows at the next visit.
- **History** says "N changes" for each version, from its audit row, or "The first version" for one there was no live
  version to compare with (from the audit rows' `previous` and `based_on`, `firstsOf` in `versions.js`; no SQL change).

# Help, the publish checklist and two editors (step 16)

Editor Mode's last step for 0.3: help written for the team, a checklist before every publish, and a line when someone
else changes the draft. No migration, no new function file, no new library; the public site is as before (see the top
of [site.md](site.md)). The help's words are portal words, in portal code: none of them is in the site document.

## Before you publish (the checklist)

- The Publish sheet opens with **"Before you publish"**, above "What goes live" and the note. It is worked out in the
  browser by `SCEDITCORE.checklist` from the draft, the live version, the spec, `GET site/media`, the overview's events
  and the link check. Every item says what is wrong in plain words and where it is ("Header and footer › The links in
  the header › Reel"), and has **"Fix it"**, which closes the sheet and opens that field (outlined) or group. The kinds
  are headings with their counts ("Check (3)"), each item a list item:
  - **Needs your tick**: Publish now waits for it. Only the waiver today: "The waiver changed", with "I have read the new
    waiver" (step 15's tick, now inside the checklist).
  - **Check**: allowed, but "Publish now" becomes **"Publish anyway"** while any is left. A library section with nothing
    to show (step 13's reason); a link (the header, the footer, a call to action's button, rich text) to a section that
    is hidden or not drawn ("A link goes to The reel, which is hidden, so the link is not shown."); a link the check
    found broken ("Not found", "The site had an error", "No such site", then the address); a photo or video the draft
    names that is not on the site ("It will not show until it is shown on the Media tab.").
  - **Good to know**: blocks nothing. A link to a section shown on one kind of screen ("Shows on computers only, with
    The reel."); no share picture ("Shared links will show without a picture."); a search title over 60 characters or a
    description over 155; the banner on but out of its days (its status line's words); a new colour set or switch ("The
    whole site changes look: …"); a required question new to sign-up while an event is open ("People who already
    signed up for … were not asked it."); a question no longer asked ("Answers already given stay with their
    sign-ups."); a link the check could not test ("Could not be checked: open it yourself to check.", with the link).
- With nothing in the first two kinds it says **"All clear"**. With no change since the live version: "Nothing has
  changed since the live version.", and Publish is disabled.
- The sheet opens at once; the photos, the events and the link check fill it in (the section is `aria-busy` until they
  have, "Checking links…" while the check runs, at most about 20 seconds). If the check cannot run: "Links were not
  checked", and nothing is blocked. A link's answer is kept in page memory for 10 minutes (not "could not check").
- The same sheet comes up when publishing a restored version. Items in a section that is not drawn are not listed again.

## The link check (`POST site/check-links`)

`lib/site/links.js`, with `node:dns` and the request passed in, so the tests never reach the network.

- **The request**: `{ urls }`, 1 to 40 distinct `https://` addresses (up to 200 sent with repeats, each at most 2,048
  characters). Anything else is 400: `invalid_request`, `not_https` ("Only https:// addresses can be checked.") or
  `too_many`. The answer: `{ results: [{ url, state, status }] }`, `state` one of `ok`, `not_found` (404, 410),
  `server_error` (5xx), `no_such_site` (the name does not resolve) or `could_not_check` (anything else: a refused host,
  a timeout, 401, 403, 429, a redirect to a refused place, too many redirects).
- **Refused without a request**: a port other than 443, a user name or password in the address, an IP address, a
  single-label name, and names ending `localhost`, `.local`, `.internal`, `.test`, `.example` or `.invalid`. Every
  address the name resolves to (`dns.lookup`, all of them) must be public: no loopback, private, link-local, shared
  (CGNAT), multicast, documentation, benchmarking or reserved range, IPv4 or IPv6, IPv4-mapped included. Each redirect
  (at most 3) is checked by the same rules before it is followed.
- **The requests**: HEAD, then GET when the site answers 405 or 501; the body is never read. 6 seconds per address, 5 at
  a time, the whole call at most 20 seconds, `User-Agent: SunsetCircuitLinkCheck/1.0`.
- **Kept**: nothing. No audit row. The log says how many were checked and the count of each state, never an address.
- **Rate limit**: 10 calls per 10 minutes per staff member (`site_links` in `lib/ratelimit.js`), 429 with
  `Retry-After`.
- **The address checked is the address connected to** (step 19). Each request goes over `node:https` (`httpsAsk`)
  with its own `lookup` (`checkedLookup`): the name is looked up once, inside the connection, every address it answers
  is checked by the rules above, and the connection is handed only addresses that passed. A name that answers a
  public address and then a private one (DNS rebinding) is refused, and nothing connects to it. Until step 19 the
  built-in `fetch` looked the name up again when it connected, so a name whose answer changed between the two lookups
  could reach an address the first had not shown ("the gap"); that second lookup is gone. Node's documentation
  (v22): `http.request`'s `lookup` is a "custom lookup function. Default: `dns.lookup()`", and `https.request` takes
  the same options; with `autoSelectFamily` (on by default from Node 20) the socket asks `lookup` for all addresses
  and tries each, which `checkedLookup` answers with the checked ones only. The check still answers only a state,
  never a body or a header, and only to someone signed in.
- **Under the fakes** (`SC_FAKES=1` only): `https://ok.links.example/…` answers 200 and `https://missing.links.example/
  …` 404 (the `.example` refusal is lifted for those two names only); no name is looked up and every other host fails
  as the fakes make it ("could not be checked").

## Help in Editor Mode

- **"Help: how do I…"** at the top of the outline (phones too), and a **"?"** beside each group's title ("Help: How do I
  change the look?") that opens that group's topic (`SCHELP.topicFor`). On a computer the panel covers the preview pane,
  with "Back to the preview"; on a phone it is a full-screen sheet with "Back to editing". Escape closes it and focus
  goes back to the button that opened it.
- From step 23 the help is the whole portal's: `help.js` holds the portal's topics too (`PORTAL`: Today, finding
  someone, check-in, paid, emailing entrants, a pass again, results, claims, an event's status, a new event, a
  teammate, messages, payments and how the site is set up), and "How do I…" under More (`#help`) shows every topic, the
  portal's and Editor Mode's, with one search over them all. Editor Mode's panel still shows and searches its own. The
  Editor topics' steps say "Photos and video, under More" where they said "the Media tab".
- A search box ("Search the help") over the topics' titles, keywords and steps, ignoring case and accents. Each topic:
  its title as a question (a heading), 2 to 6 short steps, and **"Take me there"** (an Editor or portal address; the
  Media tab then offers "Back to Editor Mode").
- The topics, in order: How do I change words on the site?; How do I find a word quickly?; How do I add or replace a
  photo or a video?; How do I choose the home strip, the reel and the drone video?; How do I move, hide or show a
  section, or show it on phones or computers only?; How do I add a section?; How do I show an announcement with dates?;
  How do I add or change the links to our groups? and How do I add a sponsor, or show one on an event? (step 39);
  How do I change the look?; How do I add questions to a form?; How do I change the waiver?; How do I see it on a phone
  before it goes live?; How do I share a preview with someone?; How do I publish, and what does the checklist mean?;
  How do I undo a publish?; What happens when two of us edit at once?; What can't I change here, and where do I change
  it? (prices, dates and spots in the event's Details, results in Results, photo captions in the Media tab, Photos and
  video from step 23; the core sign-up fields and the portal itself not at all).
- **"New to Editor Mode?"** at the top of the outline the first time, offering how to change words, how
  to see it on a phone and how to publish; "Got it" hides it for good on that browser (`localStorage` `sc-editor-help-seen`, inside a
  try/catch: a browser that refuses storage just shows it again).

## Two people at once (`GET site/state`)

- `GET site/state` (owners and staff, `no-store`): `{ draft: { id, number, updated_at, updated_by, updated_by_you } |
  null, published: { id, number, published_at, published_by, published_by_you } | null, discarded: { id, number,
  discarded_at, discarded_by, discarded_by_you } | null }`, names only, no documents (`discarded` is the latest version
  archived without being published).
- Editor Mode asks every 30 seconds while it is open and the tab is shown, at once when the tab is shown again, and
  never while a save or a publish is on its way. `SCEDITCORE.elsewhere` decides from what this tab knows:
  - **Saved**, nothing unsaved here: their draft loads, keeping the place: "Morgan Tidewell saved the draft at 12:04.
    Their changes are in your editor now." With unsaved changes: "Morgan Tidewell saved the draft at 12:04." with "See
    what they changed", "Load theirs" and "Keep mine for now" (step 12's choice still comes at the next save).
  - **Published** (or **discarded**), nothing unsaved: the live version loads: "Morgan Tidewell published version 6 at
    12:05." With unsaved changes, also "Your changes will start a new draft when you save, compared with version 6.";
    the next save first shows "Start a new draft?" with the changes, and "Save as a new draft" sends `updated_at: null`.
  - **You**, in another tab: "You saved the draft in another tab at 12:04." and the like.
- The line is a status (screen readers hear it) under the title, and stays until it is closed or the next change. The
  conflict sheet clears it, since it offers the same choices. "Draft saved by …" under the title follows.

## Polish

- **Sponsors**: one tile size in both layouts (row and grid), logos fitted to one greatest height, names centred, and
  the same gap under the heading as other sections' headings (`public/sections.css`). Only `library-sponsors-*` and
  the three themes' `home-everything` views, which carry both Sponsors sections, change.
- **Banner days** in the changes list and the Publish sheet read "Sunday, December 13", and "(nothing)" for no day.
- **High contrast at 320 px**: the footer's headings were cut by about 5 px. Below 360 px the footer's columns follow
  `--foot-narrow` (`site/templates/home.html`), which is `1fr` only in High contrast. The volunteer board's row of
  events, wider than the screen there once six were listed, got its own two tokens; since step 30 it is the kit's row,
  which wraps, and step 43 took the two out.

## Step 35: Editor Mode in the 0.6 look

Editor Mode is drawn in the kit (`public/look.css`), in the person's own portal colours (More › Portal colours, step
28), while its preview draws the site in the site's set: the frame loads `/themes/<set>.css` only for the set chosen in
Look, so with the portal in Sunrise and Graphite chosen, the frame is Graphite and the rest of Editor Mode stays Sunrise
(`portal-look.spec.js`). Everything is in the `editor (step 35)` block of `editor.css` and the markup of the
`editor*.js` files; the kit did not change. The design notes, the rows of the ledger and the comparison with the mockup:
[design/0.6/applied/step-35.md](design/0.6/applied/step-35.md).

- **The top bar** is solid (`lk-topbar`): on a phone (under 1000 px) "← Portal" as a Clear glass button, then "Editor
  Mode" and the save state as a status chip at its right end. The chip only mirrors the bottom bar's, which is the one
  screen readers hear (the top one is `aria-hidden`). Its tones: Saved in `--ok`, Saving… in the tide, "Changes not
  saved yet" in gold, "Not saved: …" in `--err`, nothing yet quiet.
- **The panes**: the outline and the fields are panels; from 1024 px the preview is a raised frame with Page as a filled
  select and the widths (Phone, Tablet, Computer) as glass segmented tabs, 32 px. The preview's own page is the site's,
  with its own ground.
- **The bottom bar** is glass, floating 8 px from the sides: the save state, the changes count as a chip (a button that
  opens the changes list; an outline tag at nothing), Undo and Redo as small Clear buttons, Save (Ledge), Publish (the
  Sun, the screen's one) and More (Clear). On a phone it is two rows: the state, the count, Undo and Redo, then Preview,
  Save, Publish and More, each a quarter. Below 1024 px Undo and Redo show their icons only and keep their names. More
  opens a raised menu above the bar: History and Copy a preview link (Ledge), Discard the draft (a cut).
- **The outline**: rows with chevrons; the current one carries `aria-current="page"` and a coral rule 3 px wide at its
  left; a group's changes and problems are chips. Find any text is the kit's search field with its icon.
- **Fields**: the kit's fields (filled, 48 px, round), their counts and variable tags under them, an error with its dot
  and the gold note for a word that changes the site at once. Rich text's marks are a segmented toolbar; "As it will
  look" is a well; the link picker is the kit's sheet under the toolbar, inline, so the words stay in view.
- **Pickers** (the share picture, a photo): media cards; the chosen one ringed in coral with a tick. **Lists**: their
  items as rows on the panel, Up and Down small Clear buttons and Remove a small cut. **Arrange**: each section a panel
  row, "Add a section here" a dashed row, the library picker a sheet of raised cards with each section's drawing in a
  well; Delete asks with Keep it first.
- **The announcement banner**: its colour is three radio cards (Gold, Coral, Night), each drawing its tone (it was a
  select); its status line is a chip: showing in `--ok`, waiting in gold, off or ended quiet.
- **Look**: the four sets as raised radio cards with their five swatches, the chosen one ringed in tide, the published
  one marked "Live" as a glass word (it said "Now on the site"); the three switches are the kit's.
- **Forms**: each question a row, the privacy line a panel with its lock; the question picker a sheet of raised cards.
  **Sharing and search**: the search result and the shared card drawn in panels. **Photos and video**: the four slots as
  media cards with Change, the note a panel with its sign.
- **The sheets** (publish, the changes, discard, restore, conflict, start a new draft): the kit's sheet, rising from the
  bottom on a phone and a centred dialog from 700 px, over the set's well; actions at the end, Cancel first and the
  action last (Publish now the Sun, Discard and Restore Ink). The publish checklist's kinds are headings with their
  chips (Tick in the Sun's tone, Check in gold, Good to know quiet) and counts; Fix it is a small cut; "All clear" an ok
  chip. The conflict sheet keeps its two answers, Load theirs and Keep mine.
- **History**: each version a panel row with its state: Live a tide chip, Draft a gold one, Earlier an outline tag.
  **Help**: a raised panel over the preview on a computer, a sheet on a phone, its top glass and sticky. **Someone
  else** (step 16's line) is a panel with a tide rule.
- The toast is the kit's, with its sign: 4 seconds, 9 with Undo, as before.

With Motion off or reduced motion nothing rises or slides; without backdrop-filter, or with reduced transparency, the
glass is `--glass-solid`; High contrast has no particles and no blur. A glass control inside a glass surface (the bar's
buttons, a sheet's) keeps the tint and rim with no second blur.
