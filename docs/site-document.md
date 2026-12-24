The site document (step 11): what is in it, schema 2, how a page is drawn and cached, and its versions.

# The site document (step 11)

Every word a visitor can read on `/`, `/gallery` and `/pay` lives in one JSON document, kept in versions in
`site_versions` (migration 0010): the sections' copy, every window, toasts, empty states, placeholders and buttons,
the `alt`, `aria-label`, `title` and `placeholder` attributes, `<title>` and the meta description. Not in it: data from
`/api/*` and its fallbacks in `public/data.js`, messages the server answers with, and the portal. From step 12 the
portal's Editor Mode edits it (see "Editor Mode" in [editor.md](editor.md)).

## What is in it

`lib/site/spec.js` says what may be in a document; `lib/site/default.js` is the words a site that has published nothing shows (0.2's, with what each schema changed); `lib/site/schema.js`
checks one. A document is:

| Part | What |
|---|---|
| `schema` | `14` from step 51 (`13` from step 50, `12` from step 46, `11` from step 43, `10` from step 41, `9` from step 40, `8` from step 39, `7` from step 37, `6` from step 28, `5` from step 25, `4` from step 15, `3` from step 14, `2` from step 13, `1` before). A later schema gets a step in `lib/site/upgrade.js`, which runs before every check and every drawing (see "Schema 2", "Schema 5 (step 25)", "Schema 6 (step 28)", "Schema 7 (step 37)", "Schema 8 (step 39)", "Schema 9 (step 40)", "Schema 10 (step 41)", "Schema 11 (step 43)", "Schema 12 (step 46)", "Schema 13 (step 50)", "The document (schema 6)" in [themes.md](themes.md) and "Forms and the waiver (step 15)" in [forms.md](forms.md)) |
| `theme` | From step 14 `{ id, motion, water, sound }`: from step 28 the colour set (`dusk`, `graphite`, `sunrise` or `high-contrast`; before it the theme, `start-line`, `blue-hour`, `low-tide` or `high-contrast`) and the three switches, each `true` or `false` (see [themes.md](themes.md) and [look.md](look.md)). Schemas 1 and 2 had the string `"start-line"` |
| `meta` | `pages: { home, gallery, pay }`, each `{ title, description }`; `share_image`, a media id (a ready, visible photo) or null; `robots`, `"noindex, nofollow"` until launch or `""` (the home page's robots meta; the header rules in `vercel.json` are apart from it) |
| `nav` | The header's `links` (`{ id, label, target }`), the Register button's words and, from step 13, `banner`, the announcement banner: `{ on, words, tone, starts, ends }` |
| `sections` | From step 13 `[{ id, type, show, layout, content }]`, the home page's sections top to bottom: the eleven fixed types, 0.2's ten `hero`, `intro`, `records`, `lanes`, `board`, `events`, `reel`, `book`, `crew`, `faq` and from step 41 `podcast`, each once with its type as its id and no `content`, and up to 20 library sections (`text`, `text_image`, `photos`, `video`, `cta`, `sponsors`, `quote`, `numbers`) with their own id and `content`; 31 in all. `show` is `all`, `phone`, `computer` or `none`; `layout` one of the type's layouts. Schema 1 had `[{ id, type, visible }]` |
| `words` | A flat map of key to text (488 keys from step 15, 514 from step 25, 517 from step 28, 521 from step 37, 529 from step 39, 535 from step 40, 544 from step 41, 518 from step 43, 513 from step 46). Each key's label, kind (`text`, `rich`, `label`), limits (most characters, may it be empty, may it have lines, which placeholders) and where it shows are in `spec.js` |
| `lists` | `faq`, `offers`, `extras`, `roles`, `prize`, `circuit` (minutes, per extra person), `short_cities`, from step 39 `social` (the social links) and `sponsors`, and from step 41 `podcast` (where to listen to the show); until step 43 also `stats`, `fixes`, `design` and `catalogue` (the design notes): the content of 0.2's `data.js` and `records.js` that is not a fallback. Items have ids, unique in their list |
| `footer` | `columns`, each `{ id, title, links: [{ id, label, target }] }` |
| `forms` | From step 15 `{ signup, booking, volunteer, contact }`, each `{ questions }`: the questions each form asks after its own fields (see "Forms and the waiver (step 15)" in [forms.md](forms.md)) |

- **Placeholders.** Numbers and dates are worked out in code; a word names them, `{date}`, `{n}`, `{name}`, and only
  those its spec lists. A plural is two keys, `<key>.one` and `<key>.other`, chosen by `{n}`. The browser fills them
  in (`SCSITE.t(key, vars)`), the server for the words it draws.
- **Rich text** (kind `rich`): only what 0.2's own markup used: `**bold**`, `==gold highlight==` (0.2's
  `<span>` highlight), `[text](target)` and, where the key allows lines, a line break. Everything else is shown as
  typed: `<b>` and `<script>` are text. From step 19 `public/shared/rich.js` is the one implementation: the server
  imports it (through `lib/site/rich.js`) and the browser loads it as a module (`window.SCRICH`), which `public/site.js`
  uses. Until then `public/site.js` held a browser copy, kept in agreement by a test.
- **Targets** (links and `[text](target)`): `https://...`, a `#section` on the page, one of the site's own paths
  (`/`, `/gallery`, `/admin` and the like, `SITE_PATHS`), or `window:contact`, `window:privacy`. Never
  `javascript:`, `http:` or anything else.
- **The check** (`validate(doc)`) answers `{ ok, errors }`, every error `{ path, code, message }` with `path` a JSON
  Pointer (`/words/hero.title`). It refuses unknown and missing keys, text over its limit, a line break where none is
  allowed, a placeholder the key does not take, a bad target, a list item missing a field, a duplicate id, a section
  twice or missing, and a document over 256 KB (measured as Postgres measures `octet_length(doc::text)`).
- **Adding a word** means a row in `spec.js`, its text in `default.js`, and using it in a template or a browser file.
  `test/site-keys.test.js` fails for a key used but not in the spec or the default, a key in the spec that nothing
  uses, a word-like literal left in `ui.js`, `shore.js`, `gallery.js` or `pay.js`, and a key the browser reads but the
  page does not send.

## Schema 2 (step 13)

Schema 2 is the home page's arrangement, kept in the same jsonb column: no migration (0011 is step 15's).
Nothing in `site_changed_keys` (0010) or `countChanges` changed: they count `sections` and `nav` as one key each.

- **The upgrade** (`lib/site/upgrade.js`, 1 to 2): `visible: true` becomes `show: 'all'` and `false` `'none'`; each
  section gets its type's first layout and its type as its id; `nav` gains the banner, off and empty. It runs before
  every check and every drawing, in `api/page.js` and in `GET site` and `GET site/version`, so the Editor only ever
  sees the current schema (3 from step 14). A schema 1 version stays as it was in the database until it is saved
  again: restored, it becomes the current schema at its first save. `test/site-layout.test.js` draws a schema 1 document, upgraded, byte for byte as the
  default document; `test/site-render.test.js` holds the default's pages to 0.2's, apart from the head's share lines
  (below), which change no pixel.
- **Layouts** (`LAYOUTS` in `spec.js`): each type's first is its default, and for 0.2's ten sections it is 0.2's own
  and adds no class and no markup. Any other is the class `l-<id>` on the section's root, CSS only, in
  `public/sections.css`: hero left or centred; intro split or centred; records strip, grid or carousel; lanes stacked
  or across; board and podcast standard only; events, book and crew right or left; reel beside or above; faq two columns or one.
- **Show**: `phone` draws the section with `sc-phone` (hidden from 901 px up), `computer` with `sc-computer` (hidden up
  to 900 px), `none` not at all. 900 px is where 0.2's bottom bar with Register appears. Hiding a section breaks
  nothing on the page.
- **The checks** (`validate`), beyond step 11's: the hero is first (`hero_first`) and shown everywhere (`hero_shown`);
  each fixed type is there exactly once (`missing_section`: "cannot be deleted. Hide it instead.", `duplicate_type`);
  at most 20 library sections (`too_many_library`) and 31 in all (`too_many`); every id unique (`duplicate_id`); a
  library id matches `^[a-z][a-z0-9-]{1,31}$` (`bad_id`) and is not reserved (`reserved_id`); the layout is one of the
  type's (`bad_layout`); the content passes its type's fields (`LIBRARY` in `spec.js`); a `#id` target is a fixed section's anchor
  or a library section's id; `window:signup` only on a call to action's button; and the banner has words while on and
  does not end before it starts (`ends_before_starts`).
- **Reserved ids** (`RESERVED_IDS`): a library section's id is its anchor on the page (`#text-1`), so it may never be
  an id the page already has: every fixed `id="..."` in `site/templates/` (`top`, `main`, `marks`, `sc-reg` and the
  rest), the eleven fixed types, and `gallery`, `pay`, `admin`, `api`, `media`. `test/site-reserved.test.js` reads every
  template and fails for an id missing from the list. The Editor makes new ids as `<type>-<n>` (`text-image-1`) and
  never changes one.
- **The banner lives under `nav`** because it is part of the header, and because 0010's `site_changed_keys` and
  `countChanges` already count `nav` as one key: a banner at the top level would have needed a migration to be counted.
- **Library content**: every field is optional where it names media (a photo, a video, a logo). Media must be ready and
  shown on the site; anything else is left out when drawing. A section with nothing to show (a photos section none of
  whose photos is ready and shown, a video section without its video) is not drawn, and the Editor says why. A quote "With
  photo" whose photo is not on the site draws as Large; a text-and-image section without its photo draws as text.

## Schema 5 (step 25)

Schema 5 adds the 26 words of the waitlist window (`waitlist.*`: its label "Waitlist", its title "This event is full",
the note, the fields and their hints, **Join the waitlist**, the done window "You're on the list" with "You're on the
waitlist for {event}. We'll email you if a spot opens.", and its errors), each a row in `spec.js` with its default text
in `default.js`, so the team can change them in Editor Mode like any other word. Nothing else changes: no migration
(the document is in the same jsonb column), and `lib/site/upgrade.js`'s step 4 → 5 (`from4`) adds each of those words
with its default text where a document lacks it (`WORDS_25`), keeping any it has. The window opens only for an event
with no spot left, so with spots on every event a schema 4 document upgraded draws the same page, pixel for pixel. A
schema 4 version stays as it was in the database until it is saved again, as for every earlier schema.

## Schema 6 (step 28)

Schema 6 is 0.6's: the four colour sets replace the four themes, and five words change, the only public words 0.6 changes
(no step from 29 to 35 adds, removes or changes one).

- `theme.id`: `start-line`, `blue-hour` and `low-tide` become `dusk`, and `high-contrast` stays (rebuilt on the new
  look); the switches are kept ([themes.md](themes.md)).
- Four words are added, each a row in `spec.js` with its default text in `default.js`: `header.menu` "Menu" and
  `header.menu.close` "Close the menu" (the phone menu's button, step 29), `hero.board.see` "See the board" (the hero
  card's button, step 29) and `footer.top` "Back to the start line" (step 30). Each is drawn from now on, in a span
  with the `hidden` attribute where its step will put it: in the page, with no visible pixel, and not read out as
  stray words by a screen reader before its button or link exists. Steps 29 and 30 have since drawn all four.
- One word is removed: `hero.board.register`. Until step 29 gives the card See the board, the card's button shows the
  header's Register words (`register`), so the card keeps its shape.
- `lib/site/upgrade.js`'s step 5 → 6 (`from5`) maps the id, adds the four words with their default text where a
  document lacks them (`WORDS_28`), keeping any it has, and removes the gone one (`WORDS_28_GONE`). The page is drawn
  in the new look, on purpose. No migration: the same jsonb column.

## Schema 7 (step 37)

Schema 7 is 0.7's first: the words 0.6 left out.

- Five words are added, each a row in `spec.js` with its default text in `default.js`: `hero.board.days` "days",
  `hero.board.hours` "hrs", `hero.board.minutes` "min" and `hero.board.seconds` "sec", under the hero card's four
  countdown wells (hidden from screen readers with the wells: the card's Countdown term reads the time left in words);
  and `reel.drone.soon` "Soon", a glass word beside the drone line's title while no drone video is chosen.
- One word changes: `events.card.spots_left`, the spots on an event card, may now use `{total}` beside `{n}`, and its
  default is "{n} of {total} left" in place of "{n} spots left". It stays one word, because a card draws its spots only
  where the event has a capacity: a second word for a card without one would be a word that does nothing.
- One word is removed: `events.card.new`, the New tag on an event card, which nothing ever drew.
- `lib/site/upgrade.js`'s step 6 → 7 (`from6`) adds the five words where a document lacks them (`WORDS_37`), keeping any
  it has, removes the gone one (`WORDS_37_GONE`), and gives a document that still has 0.6's own default for the spots
  the new one; spots words the team wrote stay as they are, with or without `{total}`. No migration: the same jsonb
  column.

## Schema 8 (step 39)

Schema 8 has the site's social links and its sponsors, two lists the team keeps in Editor Mode.

- **`lists.social`**: up to 8 links, `{ id, network, label, url }`. `network` is `facebook`, `meetup`, `linktree`, `instagram`
  or `youtube`; `url` is `https` on that network's own host, with no query string and no fragment
  (`public/shared/social.js`, one rule for the browser and the server). The default document has four.
- **`lists.sponsors`**: up to 40, `{ id, name, logo, link, tier, from, to }`. `logo` is a photo's id or null; `link` is
  `https` or empty; `tier` is `founding`, `gold`, `silver`, `bronze`, `in_kind` or empty; `from` and `to` are months
  (`2027-01`) or null, both or neither, `from` no later than `to` (`monthsProblem` in `public/shared/rules.js`). The default
  document has none.
- **A Sponsors section** (`content` of the library's `sponsors`) no longer has a list. In its place is `which`: `current` or
  `all`.
- **Eight words**: `footer.social` "Find us"; the five tiers' headings, `sponsors.tier.founding` "Founding partners" to
  `sponsors.tier.in_kind` "In-kind support"; and `sponsors.thanks` "With thanks to" and `sponsors.more` "and {n} more" on an
  event.
- **Two new kinds of field**: `social` (an address checked against the network beside it) and `month`. A list may say
  `server` (drawn on the server, so it is not in the page's `#sc-site` block), `words` (the words at its place are edited in
  its group) and `also` (the other places in the Editor that link to it).

`lib/site/upgrade.js`'s step 7 → 8 (`from7`):

- adds the words (`WORDS_39`), and the four social links where a document has no such list. One the team has emptied stays
  empty;
- moves each Sponsors section's own list into `lists.sponsors`, in the sections' order, with the same ids, no tier and no
  months, and gives the section `which: 'current'`. A sponsor that was in two sections goes in once (the same name, whatever
  its capitals and spaces), with what the first one's lacked taken from the second; another sponsor with an id already taken
  gets the id with a number. Nobody is dropped, even past 40 (three full sections could make 48), which the check then
  refuses: a draft opens and the Editor asks for fewer before it saves, and a published version would be drawn as the
  default. The live site had no Sponsors section when this was written. So a page with
  one Sponsors section draws the same; where two had different lists, each now shows everyone;
- points the footer's link to `https://sunset-circuit.com/sponsors` at the first Sponsors section the page draws, where there
  is one. Any other target stays.

No migration: the same jsonb column.

## Schema 9 (step 40)

Schema 9 has the six words an event's flyers brought, and nothing else:

| Key | Default |
|---|---|
| `events.card.flyer` | See the flyer |
| `events.card.flyer_alt` | {event}'s flyer (the picture's words when its own are missing) |
| `viewer.flyer` | Flyer {n} of {total} |
| `viewer.download` | Download |
| `viewer.share` | Share |
| `viewer.copied` | Link copied |

`lib/site/upgrade.js`'s step 8 → 9 (`from8`) adds each at its default where a document lacks it (`WORDS_40`) and keeps the
team's own. The first two are edited with the Events section, the other four with the photo viewer. The flyers themselves
are not in the document: they are photos with a place on their event ([media.md](media.md), "Flyers"). No migration: the
same jsonb column.

## Schema 10 (step 41)

Schema 10 has the home page's Podcast section, the show's links and the board's words for an episode.

- **A fixed section, `podcast`**, the eleventh: there once, with one layout, after the board in the default document. Its
  anchor is `#podcast`. There may be 31 sections in all now, so a page with all 20 of its own still fits.
- **`lists.podcast`**: up to 6 links to the show, `{ id, service, label, url }`. `service` is `spotify`, `apple`, `youtube` or
  `buzzsprout`; `label` is the word beside its icon (30 characters); `url` is `https` on that place's own host, with no query
  string but YouTube's `v` and no fragment (`public/shared/podcast.js`, one rule for the browser and the server). The default
  document has three: Spotify, Apple Podcasts and YouTube.
- **Nine words**:

| Key | Default |
|---|---|
| `podcast.kicker` | After the race |
| `podcast.title` | The Sunset Circuit Podcast |
| `podcast.words` | Each episode is like an after-race cool-down session — relaxed, real, and full of insights you won't hear anywhere else. |
| `podcast.on` | Listen on |
| `podcast.latest` | The latest episodes |
| `podcast.listen` | Listen |
| `podcast.listen_to` | Listen to {episode} (the button's name for a screen reader) |
| `board.listen` | Listen to the winners |
| `board.listen_to` | Listen to {name} on the podcast (the name of a winner's headphones) |

- **One new kind of field**: `podcast`, an address checked against the place beside it.

`lib/site/upgrade.js`'s step 9 → 10 (`from9`) adds the words (`WORDS_41`) and the list where a document lacks them, and keeps
the team's own (a list they have emptied stays empty); puts the section right after the board, wherever the team has moved
it, shown everywhere; and points any link in the header or the footer that went to the old site's page
(`https://sunset-circuit.com/podcast`, with or without `www.` and a slash at the end) to `#podcast`. Any other target stays.
The episodes themselves are not in the document: each is on its event ([portal.md](portal.md), "Step 41"). No migration for
the document: the same jsonb column.

## Schema 11 (step 43)

Schema 11 is schema 10 without the design notes, the window about how the site was made. It was for reviewing the build, and
its data was in every home page. Gone: the window and `window:notes`, the 26 words under `notes.`, and the lists `stats`,
`fixes`, `design` and `catalogue`, which nothing else read. The records themselves stay in the design docs
([design/](design/0.6/README.md)).

`lib/site/upgrade.js`'s step 10 → 11 (`from10`) takes them out of a stored document and keeps everything else as the team
left it:

- A link in the header or the footer that opened the notes goes. A footer column left with no link by that goes with it (the
  default's "Walkthrough"); one with another link stays, with its heading.
- A call to action whose button opened the notes opens sign-up, as a new one does, with its own words.

An older version opened from history draws the same page without the link (`test/site-notes.test.js`). No migration: the same
jsonb column.

## Schema 12 (step 46)

Schema 12 takes the last words from the build off the page. `lib/site/upgrade.js`'s step 11 → 12 (`from11`) changes each
**only where the document still has the old default, letter for letter** (`WORDS_46_WAS`, `FAQ_46_WAS`, `HOME_META_46_WAS`);
anything the team wrote is kept as it is.

| What | Then |
|---|---|
| The home page's title and description | "Sunset Circuit · Fitness on the sand at Jacksonville Beach", and what the Circuit is in a sentence |
| `footer.small`, `faq.lede`, `records.hint`, `results.hint`, `results.claim.none`, `sound.on`, `book.est.sample`, `events.side.photo.caption`, `crew.photo.caption`, `media.from_site` | The same without the build, the demo or the site before this one |
| The answers to q2, q6, q10 and q12 | The rule, without the date that has passed; the numbers are as they were |
| The answer to q9 (weather) | "…message the team about your entry", until the team picks a refund or a transfer. It keeps its "ask" tag in Editor Mode |
| `privacy.kicker`, `privacy.intro` | "Questions about privacy go to the team." |
| `privacy.point.1` to `.3`, `privacy.sample` | Empty, and an empty one is not drawn. They are the place for a policy once the team has one |
| `hero.meter.pause`, `hero.meter.play` | What a screen reader calls the water's button, which is an icon now |

- **Added** (`WORDS_46`): `lanes.first.next` "The next one", `lanes.beat.records` "The records", `lanes.win.prize` "The prize",
  `lanes.win.leader` "The leader", and `privacy.ask` "Message the team", the privacy window's button.
- **Gone** (`WORDS_46_GONE`), with the parts that drew them, whoever wrote them: the particle count and its three notes, the
  drone's empty place (three words), and the Tampa example (three).
- **Notes to the team** are words a visitor never sees: `events.sample`, `events.schedule.sample`, `results.sample`, `book.sample`,
  `crew.sample`, `faq.sample`, the tags on the answers (`faq.src.*`) and the board's empty photo cards (`board.media.more`,
  `.none`, `.no_video`, `.add`, `.later`). They are drawn in Editor Mode's frame only: by the server between
  `<!--sc:editor-->` and `<!--/sc:editor-->`, and in the browser where `SCSITE.editor()` is true.

`test/site-evening-words.test.js` holds the step, and that no default word a visitor reads speaks of the build. No migration: the
same jsonb column.

## Schema 13 (step 50)

Schema 13 names the pay page's states. `lib/site/upgrade.js`'s step 12 → 13 (`from12`) adds sixteen words with their default
text (`WORDS_50`) and changes none, so a page the team wrote keeps every word of theirs.

- **Fourteen names** (`pay.<state>.title`), one on each state's chip: confirming "One moment", declined "Declined", unfinished
  "Not finished", cancel "Not paid yet", pending "Clearing", flagged "Being checked", test "A test payment", nothing "Nothing
  to pay", refunded "Refunded", over "It has taken place", off "Pay at check-in", not_found "Not found", error "That did not
  work", and receipt "Your receipt", the page's title once it is paid. Paid's was there before.
- **Two for the receipt's total**: `pay.receipt.paypal` "Paid with PayPal" and `pay.receipt.paid` "Paid".

They are in Editor Mode under Pages, Pay page, with the rest of its words. The state of every one:
[paypal.md](paypal.md), "How a payment goes".

## Schema 14 (step 51)

Schema 14 adds the words of paying in bitcoin. `lib/site/upgrade.js`'s step 13 → 14 (`from13`) adds sixty-one (`WORDS_51`, every
one a `pay.btc.` key) with their default text and changes none, so a page the team wrote keeps every word of theirs. They are
in Editor Mode under Pages, Pay page: the button and the invoice, the receipt's lines, and the team's sample.

**The page has them only while bitcoin is on.** They are a bundle of their own (`browser: ['bitcoin']` in `spec.js`), which
`render.js` adds to the pay page's words when the settings are whole, or for `/pay?sample=bitcoin`. With no key neither the
words nor the files that use them are in the page (`test/bitcoin-page.test.js`). [bitcoin.md](bitcoin.md).

## How a page is drawn

- `vercel.json` rewrites `/` to `/api/page?p=home`, `/gallery` and `/gallery/` to `?p=gallery`, `/pay` and `/pay/` to
  `?p=pay`, and redirects `/index.html` to `/` (308). The templates are `site/templates/` (outside `public/`, so they
  are never served as files), bundled with the function by `includeFiles`.
- `api/page.js` (`lib/site/page.js`) reads `public_site()` with a 3 second limit. A published version that upgrades and
  passes the check is drawn. With nothing published the default document is drawn (log `site_none_published`); if the
  database cannot be read, the version does not pass, or drawing fails, the default is drawn too (log
  `site_unreadable <code>`, `site_invalid <count>`, `site_upgrade_failed` or `site_render_failed`). Logs carry codes
  and counts only.
- `lib/site/render.js` is pure and escapes every word for where it lands: element text, an attribute, or rich text.
  The words the page's scripts use go in once, as `<script type="application/json" id="sc-site">` before the first
  script, with `<`, U+2028 and U+2029 escaped: only the keys that page's scripts read (`browser` in the spec), plus the
  lists on the home page.
- `public/site.js`, loaded first, reads that block into `window.SCSITE` (`t`, `rich`, `list`, `fill`, `render`).
  `ui.js`, `shore.js`, `gallery.js` and `pay.js` take every word from it. `public/data.js` keeps only fallbacks.
- GET and HEAD only (405 with `Allow` otherwise), 404 for an unknown `p`, `text/html; charset=utf-8`.
- **From step 13**, the sections are drawn in the document's order with their show and layout classes, the library
  sections from `site/templates/sections/<type>.html`, and `public/sections.css` linked only when the document needs
  it. When the document names media (the share picture, the library sections' photos, videos and logos), `api/page.js`
  reads those rows once, ready and shown only, with the same 3 second limit (`readMedia`). If that read fails the page
  is drawn without them, `site_media_unreadable <code>` is logged, and the page is cached as the fallback is (below).
  A document that names no media makes no read.
- **The head** carries `og:type`, `og:site_name`, `og:title`, `og:description` and `og:image` (the share picture, when
  there is one) and `twitter:card` (`summary_large_image` with a picture, `summary` without), from the page's title and
  description and the site's name: no new words.
- **Links to sections** (the header, the footer and rich text): a link to a section that is not drawn is left out (its
  words stay, as plain text in rich text), and a link to a section shown on one device only carries that device's
  class, so no link ever points at a section that is not on the screen. `hideLinks` in `rich.js` does it on the
  server; `site.js` does the same for the words the browser draws, from `hidden` in the `#sc-site` block.

**Caching.** A drawn page is kept on Vercel's CDN, so the function runs about once an hour per page; from step 17, past
the hour the CDN answers with the kept page while it draws the new one (`stale-while-revalidate`, up to a day):

| Case | Headers |
|---|---|
| A published version (or nothing published), on an address with no query | `Cache-Control: public, max-age=0, must-revalidate`, `Vercel-CDN-Cache-Control: public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400`, `Vercel-Cache-Tag: site` |
| The fallback (database unreadable, version refused) | The same, with `Vercel-CDN-Cache-Control: public, max-age=60`: the published version is back within a minute of the database |
| The published version, but its media read failed (step 13) | As the fallback (`max-age=60`): the version is drawn without the media it names, and with them again within a minute |
| Any query string (`/pay?paypal=return&token=...`, `/?x=1`) | `Cache-Control: no-store`, no CDN header, no tag |
| `?preview=<token>` (step 12, see "Editor Mode" in [editor.md](editor.md)) | `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `X-Frame-Options: SAMEORIGIN`, no CDN header, no tag |

**Publishing clears the cache.** `POST site/publish` deletes the tag `site` with `dangerouslyDeleteByTag` from
`@vercel/functions` (`lib/site/purge.js`, injected as `purgeSite`). Invalidating would mark the pages stale and the
next visitor would still get the old page while a new one is drawn in the background; deleting makes the next request
draw the page before it answers, so the first visit after a publish shows the new version. Vercel warns that a delete
can send many requests to the origin at once; one tag here covers three addresses. If the purge fails (Vercel's 429,
or no purge API, as locally and in CI) the publish still stands, the answer says `cache: 'not_cleared'` and a code is
logged; the pages catch up within the hour.

**What Vercel's docs say (read December 12, 2026):** a cache tag is set with the `Vercel-Cache-Tag` header; tags are
scoped to the environment, so a preview's purge never touches production's pages; `invalidateByTag` serves stale and
refreshes in the background, `dangerouslyDeleteByTag` refreshes in the foreground; purges are rate limited per
project and a refused one throws with 429 in its message; `Vercel-CDN-Cache-Control` takes priority over
`Cache-Control` for Vercel's CDN, is not passed on, and `Cache-Control` is passed to the browser as it is; the CDN
supports `stale-if-error` (the docs show it in `Cache-Control`; here it is in `Vercel-CDN-Cache-Control`, the header
Vercel's CDN reads first). Whether header rules match the address the browser asked for or the rewritten one is not
stated; it was checked on the preview (see "Search engines" in [site.md](site.md)).

## Versions

- At most one draft and one published version (partial unique indexes); every other version is `archived` and kept.
  Numbers count up from 1.
- A save carries the `updated_at` of the draft as the portal loaded it, or null when there was none. If the draft has
  changed since (or a draft appeared), nothing is saved: 409 `changed_elsewhere` with the draft as it is now. Publish
  and discard carry the draft's id and `updated_at` the same way.
- Restore makes a new draft from any version (409 `draft_exists` while there is a draft). Publishing it is a new
  publish.
- **Previews share the live database**, so a draft saved on a preview is the live draft. Publishing there is refused
  (`VERCEL_ENV=preview`: 409 `publish_on_live_site`, "Previews share the live database. Publish from the live site's
  portal."); drafts still save.
- Every save, publish, discard and restore is one `audit_log` row (`site_draft_saved`, `site_published`,
  `site_discarded`, `site_restored`) with version numbers and how many keys changed, never words.
