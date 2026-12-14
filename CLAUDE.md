# SunCir01: the new sunset-circuit.com

Deployed by the Vercel project "suncirc" (team "aquatic") from `main`. Every pull request gets a preview deployment.

## ARCHITECTURE (holds for every later step)

- Layer 1 is the public site. Layer 2 is the signed-in team portal at /admin (from step 4).
- The browser never talks to Supabase. Both layers call `/api/...` and nothing else; no Supabase key, URL or
  library reaches `public/`.
- Server functions in /api are the only code that talks to Supabase, Resend
  or PayPal. Secret keys never appear in browser code.
- Plain JavaScript, ES modules. No framework, no bundler, no TypeScript.
- Database: the Supabase project "Sunset Circuit Supabase". Row Level Security
  is on for every table, with no policies for anon or authenticated. All
  access goes through /api using the secret key.
- Money is integer cents. Dates and times use real date and time types,
  in America/New_York.

## The Start Line look is approved

The public site's look is "Start Line", approved on the December 8, 2026 call. Do not change how it looks or
behaves (colours, type, layout, motion, sound, copy, the sign-up flow) unless you are asked to. Back-end work
goes beside the site, not into it.

From step 11 every word on the three public pages comes from the published site document, and the pages are drawn on
the server by `api/page.js` from `site/templates/` (see "The site document"). With the default document the pages are
the same as before, word for word and pixel for pixel. Data still comes from `/api/*` as below. From step 12 the team
changes those words in the portal's Editor Mode (see "Editor Mode"), and from step 13 it also arranges the home page
there: the sections' order, where each shows, their layouts, sections from a library and an announcement banner (see
"Schema 2" and "Arranging the home page"). The default document, and any schema 1 document brought up to schema 2,
still draw the same pages, pixel for pixel; each 0.2 section's first layout adds no class and no markup.

From step 14 the team can also choose the whole site's look in Editor Mode: one of four ready-made themes (Start Line,
Blue Hour, Low Tide, High contrast) and three switches (motion, particle water, sound), see "Themes (step 14)". Start
Line stays the default and the approved look: with Start Line and every switch on, the pages are the same as before,
pixel for pixel, with no stylesheet link and no attribute added. The portal itself is never themed.

From step 15 the team also adds questions to the four public forms in Editor Mode (sign-up, the booking request, the
volunteer form and "Message the team"), and changes the waiver there; each sign-up keeps the waiver it accepted, word for
word (see "Forms and the waiver (step 15)"). With no questions the public pages are the same as before, pixel for pixel:
the forms add no markup. The core sign-up fields stay as they are, and no answer ever changes a price.

Step 16 changes Editor Mode only: help ("Help: how do I…"), a checklist before every publish and a line when someone
else saves, publishes or discards the draft (see "Help, the publish checklist and two editors (step 16)"). On the public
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
type (see "Paying online").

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
  "Photos and video").

With the seed run, the page is the same as before step 9, pixel for pixel, apart from the two links.

## Folder layout

| Path | What it holds |
|---|---|
| `public/` | Layer 1, the public site's files. Vercel serves this folder as the site root, so nothing outside it can be downloaded. No build step. From step 11 the three pages themselves are drawn by `api/page.js` |
| `site/templates/` | The three pages as templates: `home.html` (with the Start Line styles), `gallery.html`, `pay.html`, `header.html`, `footer.html` and one file per section in `sections/`: the ten 0.2 sections and, from step 13, the eight library types (`text.html`, `text_image.html`, `photos.html`, `video.html`, `cta.html`, `sponsors.html`, `quote.html`, `numbers.html`), whose `{{t c.<field>}}`, `{{r c.<field>}}` and `{{a c.<field>}}` are the section's own content. `{{t key}}` text, `{{a key}}` attribute, `{{r key}}` rich text, `{{v ...}}` and `{{x ...}}` the renderer's own slots. From step 14 `<!--sc:water-->...<!--/sc:water-->` (and `motion`, `sound`, or `!name` for "while off") marks a block drawn only while that switch is on (or off); the markers are never written to the page. Outside `public/`, bundled with `api/page.js` |
| `public/themes/` | Step 14: one stylesheet per theme other than Start Line (`blue-hour.css`, `low-tide.css`, `high-contrast.css`), each a single `:root` rule setting every Start Line token and nothing else. Linked last in `<head>` only on a page whose document chooses that theme (see "Themes (step 14)") |
| `public/sections.css` | Step 13: the layouts other than each type's first (`l-<id>`), the library sections, the banner and the device classes (`sc-phone` hides from 901 px up, `sc-computer` up to 900 px). Start Line custom properties only. Linked only by a page whose document needs it, so the default document's pages load nothing new |
| `public/site.js` | `window.SCSITE`: `t(key, vars)`, `rich`, `list`, `fill`, `render`, from the `#sc-site` block the server writes. A classic script, loaded first on every public page (and in the portal, for Editor Mode's "As it will look"). Its rich-text copy agrees with `lib/site/rich.js` (a test). From step 12, in Editor Mode's frame only (`preview: true` in the block), it also takes the Editor's live words and reports taps (see "Editor Mode"). From step 13 it also shows a banner drawn `hidden` once its first day comes, leaves out (or marks for one device) the links to sections not shown everywhere, and hands the library sections' photos to the viewer (`SCSITE.media()`). From step 14 `SCSITE.reduced()`: the site's Motion switch is off (`data-motion="off"` on `<html>`) or the visitor prefers reduced motion. From step 15 `SCSITE.form(name)` (a form's questions, home page only) and `SCSITE.version()` (the number of the version the page was drawn from, 0 for the default document, sent back with every form), and in the Editor's frame the `sc-open` message (opens a form) |
| `public/ui.js`, `public/ui.css` | Sign-up, results, booking, volunteers, contact, FAQ, sound, and from step 9 the photos and video (`SCUI.media`: the tiles, the viewer, the reel and the drone line, which the gallery page reuses). From step 13 also the records strip's carousel arrows (`l-carousel`) and the library photos in the viewer. From step 15 the forms' questions, drawn, read and checked by one set of helpers (`qDraw`, `qRead`, `qCheck`, `qSend`, `qReview`) in all four forms, and `site_version` and `answers` on every form's post. The team's tools are in the portal, not here |
| `public/api.js` | `window.SCAPI`: every call the page and the pay page make to `/api`, in small named functions. Load it before `ui.js` |
| `public/rules.js` | `window.SCRULES`: the rules the page and the portal share, pure: `venueToday`, `listed`, `featured`, `parseValue`, `formatValue`, `points`, `rank`, and from step 13 `bannerShows` (the banner's days, as `bannerState` in `lib/site/render.js`), and from step 15 `questionsFor(form, { event, division })` (which questions a form asks, as `questionsFor` in `lib/forms.js`). Load it before `ui.js` and `admin.js`. `test/rules.test.js` checks it agrees with `lib/challenges.js` and `lib/forms.js`, and `test/site-layout.test.js` that `bannerShows` agrees with `lib/site/render.js` |
| `public/shore.js` | The particle water (WebGL) |
| `public/data.js` | Only fallbacks, and the seeds' source: events, results, records, photos, the gallery and the reel (no headcounts). `SC.schedule` is Dec 19's running order (`SC.scheduleEvent`), for the seed and the fallback. The FAQ, roles, offers, extras, prize and the design catalogue (0.2's `records.js`) are in the site document |
| `public/media/` | Photos, logo and the reel. The media seed's rows point here (`storage` `site`); uploads from the portal go to Vercel Blob. From step 17 `thumbs/`, the seed photos' 640 px thumbnails (`docs/thumbnails.md`) |
| `public/fonts/` | Step 17: Barlow Condensed (600, 700, 800) and Barlow (400 to 700) in `v1/`, the woff2 files Google serves to Chrome on a computer (the hinted ones, `docs/perf.md`), with `fonts.css` (`font-display: swap`) and `OFL.txt`. Cached a year, so a changed file goes in a new folder |
| `public/gallery/` | The gallery at `/gallery` (drawn from `site/templates/gallery.html`): `gallery.css` and `gallery.js` (`window.SCGALLERY` holds its pure parts, for the tests). Grouped by event, newest first, then the items on no event. It loads `/site.js`, `/data.js`, `/api.js`, `/rules.js`, `/ui.js` and `/ui.css`: no keys, no Blob library |
| `public/pay/` | The pay page at `/pay` (drawn from `site/templates/pay.html`): `pay.css` and `pay.js` (`window.SCPAY` holds its pure parts, for the tests). It loads `/ui.css`, `/site.js`, `/api.js` and itself: no PayPal script, no keys |
| `public/admin/` | Layer 2, the team portal at `/admin`: `index.html`, `admin.js` (the screens: the overview, the new event, an event's Sign-ups, Results, Photos and Details, the email composer, the Email tab, the Media tab, messages and team), `admin.css`, `api.js` (`window.SCADMIN`, one small function per `/api/admin` route), `entrants.js` (`window.SCENTRANTS`: the event screen's search, filters and sorting, pure functions) `media.js` (`window.SCMEDIA`: getting a photo or video ready in the browser, re-encoding photos without their metadata, and the presigned PUT), and from step 12 Editor Mode: `editor.js` (`window.SCEDITOR`, the screen), `editor-core.js` (`window.SCEDITCORE`: the fields built from the spec, the checks, the changes list, ids, undo, save timing and search, pure functions) and `editor.css`, and from step 13 `editor-layout.js` (`window.SCEDITLAYOUT`: "Arrange the home page", the library picker, the library sections' photo and video pickers, the banner's status line and the search and shared-link previews, and from step 14 the Look group's theme cards and switches; its pure parts are in `editor-core.js`), and from step 15 `editor-forms.js` (`window.SCEDITFORMS`: the four Forms groups, the question picker, each question's fields and the waiver note; its pure parts, new questions, ids, a new type, copies, the checks, the changes list's lines and where a question is asked in words, are in `editor-core.js`), and from step 16 `help.js` (`window.SCHELP`: the help topics as data and their search, pure, portal words only) and `editor-help.js` (`window.SCEDITHELP`: "Help: how do I…", each group's "?", the panel and the "New to Editor Mode?" card); the checklist and the two-editors decision are pure parts of `editor-core.js` (`checklist`, `checkUrls`, `elsewhere`). It also loads `/rules.js`. From step 17 `index.html` loads only what every screen needs, and `admin.js` adds `/site.js` and Editor Mode's six files, in order and once, the first time `#editor` opens. Classic scripts, no keys, no Blob library |
| `api/` | Vercel Functions. The only code that holds secrets or talks to Supabase, Resend or PayPal |
| `api/health.js` | `GET /api/health`: `{ ok: true, events: <count>, email: { configured, team_inbox: <count> }, paypal: { configured, env }, media: { configured } }`, or a 500 with a plain message |
| `api/events.js` | `GET /api/events`: the open and closed events dated today or later in New York, with fees, capacity, `going`, `spots_left`, `volunteers` (`{ <role id>: <count> }`, or `null` if the counts could not be read) and, from step 8, `schedule` (`[{ time, title, note }]`). Never drafts |
| `api/results.js` | `GET /api/results`: `{ events, records }`, the published results of every listed event newest first and the four records. Nothing unpublished, no claims, nothing from sign-ups. `Cache-Control: no-store` |
| `api/media.js` | `GET /api/media`: `{ home, gallery, events, reel, drone }`, the items that are ready and visible, with nothing about who uploaded them. `Cache-Control: no-store`. The files are served by Blob's CDN (or the site), never through here |
| `api/register.js` | `POST /api/register`: validates a sign-up, prices it from the event row, saves it through `register_signup` (from step 15 `register_signup_v2`, with the answers checked against the page's version and the waiver it showed), then sends the pass email. The answer's `registration.email` is `sent`, `skipped` or `failed`, and `registration.pay_token` is there only when paying online is on and the sign-up owes money |
| `api/message.js` | `POST /api/message`: a contact message, booking request, volunteer offer or (step 8) a claim on an unclaimed result. Saves it through `submit_message` (from step 15 `submit_message_v2`, with the answers checked against the page's version), then emails the team inbox |
| `api/admin.js` | Every `/api/admin/<route>`: one function for the whole portal. It only calls `handleAdmin` in `lib/admin/router.js` |
| `api/pay.js` | Every `/api/pay/<route>`: the pay page's `info`, `start` and `capture`, and PayPal's `webhook`. It only calls `handlePay` in `lib/pay/router.js` |
| `api/page.js` | `/`, `/gallery` and `/pay`, rewritten to `/api/page?p=<page>`: the page drawn from the published site document (or the default), cached on Vercel's CDN; from step 12, with `?preview=<token>`, one version for Editor Mode, never cached. It only calls `handlePage` in `lib/site/page.js` |
| `lib/` | Server-only modules shared by `api/` and `scripts/`. Never imported from `public/` |
| `lib/db.js` | The one Supabase client, built from the environment with the secret key |
| `lib/fields.js` | Shared field rules: request ids, names, email, phone, CR/LF stripping and the honeypot check |
| `lib/signup.js` | Sign-up validation: pure functions, one error `{ code, message, field }` at a time, in step order |
| `lib/messages.js` | `/api/message` validation per kind, the same way |
| `lib/forms.js` | Step 15: the forms' questions on the server. `questionsFor` (the same rule as `SCRULES.questionsFor`), `readAnswers` (the answers a visitor sent, checked against the questions of the version they saw), `shownOf` (an answer in words), `readSiteVersion`, `versionState` and `resolveFormVersion` (which version a form may still be sent from), `waiverOf` and `waiverSha` (the waiver as a version words it, and its sha256 with `node:crypto`), `formQuestions` and `answersOf` (saved answers as the portal reads them). Pure apart from the hash |
| `lib/form-store.js` | Step 15: the two reads `resolveFormVersion` takes, `readFormVersion` (`site_form_version`) and `versionExists`. Server only; nothing about the visitor goes in or out |
| `lib/challenges.js` | The four challenges (`run`, `pushups`, `squats`, `plank`) with name, unit and which way is best; reading a typed value, showing it, ranking with shared places, points, result names and the record offer. Pure |
| `lib/results.js` | The results requests' readers and the answer shapes: the portal's Results screen, the records and the public `/api/results`. Pure |
| `lib/seed.js` | The three seed scripts' rows from `public/data.js`, what a run would change, and the SQL `--sql` prints. Pure apart from reading `data.js` |
| `lib/email.js` | `sendEmail()`: one email through Resend with plain `fetch`. Never throws, records every attempt, logs codes only |
| `lib/email-templates.js` | The pass email, the team notice (a claim's too) and the message to entrants as pure functions returning `{ subject, text, html }` |
| `lib/notify.js` | Sends the pass email and the team notices from database rows, with their idempotency keys |
| `lib/ratelimit.js` | The Postgres-backed rate limit for the public POST routes |
| `lib/fees.js` | Fee maths in integer cents, from the event row only |
| `lib/passcode.js` | Pass codes: `SC-XXXX-XXXX-XXXX` from 17 characters that are hard to mishear or misread |
| `lib/events.js` | Turns event rows into the public `/api/events` shape, running order included |
| `lib/blob.js` | Vercel Blob, server only: the settings (`blobConfig`, `mediaHealth`), and `vercelBlob()` with `presignPut`, `head` and `del` through `@vercel/blob`, loaded only when a call needs it. Errors become codes; never logs a pathname or a token |
| `lib/media.js` | Media in the portal and on the site: the request readers, the confirm check, the storage meter, the answer shapes, the public `/api/media` shape and (step 12) `sitePickerOf`, Editor Mode's photo picker. Pure |
| `lib/paypal.js` | PayPal's REST API with plain `fetch`: the settings, the access token, orders, capture, webhook verification, and readers that keep only ids, statuses, amounts, the fee and times from PayPal's answers. Never logs a body, a token or a link |
| `lib/pay/router.js` | The pay dispatcher: the route, then for the page's routes the same-origin and JSON checks, the rate limit and the body. The webhook reads its own raw body. Every dependency is injectable |
| `lib/pay/routes.js` | The pay routes: start, the capture shared by the page and the webhook, and the webhook events |
| `lib/pay/store.js` | The `pay_*` functions of migration 0007 |
| `lib/http.js` | JSON answers, error answers and a request body reader capped at 10 KB |
| `lib/site/spec.js` | The site document's spec: every section, key and list with its label, kind, limits, placeholders and where it shows; which keys and lists each page's scripts get. From step 13 also each type's layouts (`LAYOUTS`), the library (`LIBRARY`), the reserved ids, the show choices and the banner; from step 14 the theme ids (`THEMES`, from `themes.js`), the switches with their lines (`SWITCHES`) and `THEME_DEFAULT`. `specJson()` for the portal |
| `lib/site/themes.js` | Step 14: each theme's id, name, one-line description, five swatches (token and colour), theme-color and stylesheet (`null` for Start Line), and `themeOf(id)`. `test/site-themes.test.js` checks the swatches and theme-color against the stylesheets |
| `lib/site/schema.js` | `validate(doc)` → `{ ok, errors }` (pure), `countChanges` (the audit's changed-key count, mirrored by `site_changed_keys` in 0010) and `docBytes` (the size as Postgres measures it) |
| `lib/site/default.js` | The default document: 0.2's words, lists, nav and footer exactly. It validates |
| `lib/site/upgrade.js` | Brings an older document to the current schema, one step at a time. From step 13 the step from 1 to 2 (see "Schema 2"), from step 14 the step from 2 to 3 (see "Themes (step 14)"), from step 15 the step from 3 to 4 (see "Forms and the waiver (step 15)"); a schema 4 document passes unchanged |
| `lib/site/rich.js` | Escaping for text and attributes, the safe rich-text marks, targets, placeholders and plurals. Pure; `public/site.js` holds the browser copy |
| `lib/site/render.js` | Draws a page from a document and the templates, and writes the `#sc-site` block. From step 13 also the sections in their order with their show and layout classes, the library sections, the banner (`bannerState`), the `og:` and `twitter:` lines, and `mediaIdsOf` and `mediaUsesOf` (which media a document names, and where, in words). From step 14 `lookOf` (the theme and switches, with Start Line and all on for anything else), `switchBlocks`, the theme's link and theme-color, and `data-motion="off"`. Pure |
| `lib/site/templates.js` | Reads `site/templates/` once per function instance |
| `lib/site/page.js` | `handlePage`: which page, which document (published, default or fallback), the headers and the logs; from step 12 the preview mode (`?preview=`), its headers, banner and "preview has ended" page; from step 13 the one media read for the media a document names (`readMedia`). Every dependency is injectable |
| `lib/site/preview.js` | Editor Mode's preview tokens (step 12): `previewKey` (derived from `SUPABASE_SECRET_KEY` under its own label), `makeToken`, `verifyToken`, `previewPath`. Pure apart from `node:crypto` |
| `lib/site/versions.js` | The portal's site routes' readers (`readPreviewLink` from step 12), the check before a save or publish (upgrade, then validate), the answer shapes (with each version's changed-key count, and from step 13 `first_version` from `firstsOf`) and `publishAllowed` (not on a preview). Pure |
| `lib/site/purge.js` | Clears the tag `site` from Vercel's CDN after a publish with `dangerouslyDeleteByTag` (`@vercel/functions`); throws a code when it cannot |
| `lib/site/links.js` | Step 16: the publish checklist's link check (`POST site/check-links`): `readCheckLinks`, the refused hosts and address ranges (`refusedUrl`, `publicAddress`), `checkOne` and `checkLinks` (dns and fetch passed in), `countsOf` for the log. Server only, built-in modules only (`node:dns`, `node:net`) |
| `lib/admin/router.js` | The portal's dispatcher: route name, POST checks, session, staff row, role, then the handler. Every dependency is injectable |
| `lib/admin/routes.js` | The route table and one handler per route |
| `lib/admin/session.js` | Who is asking: checks the access token with Supabase Auth, refreshes once when it has expired |
| `lib/admin/auth.js` | Supabase Auth calls. Sign-in, refresh and token checks on a new short-lived client with the publishable key; `auth.admin.*` on the secret-key client. Never throws |
| `lib/admin/store.js` | The portal's database reads and the `admin_*` functions of migrations 0004 to 0010 |
| `lib/admin/events.js` | Events in the portal: the create and update readers, the rules (mirrors of 0008, for the tests), the warnings and the answer shapes. Pure |
| `lib/admin/cookies.js` | The two session cookies: reading, writing, clearing |
| `lib/admin/origin.js` | The same-origin and JSON checks every portal POST passes first |
| `lib/admin/passwords.js` | Password rules and the temporary password maker |
| `lib/admin/team.js` | The team rules (no changing yourself, one active owner) and the shapes the portal answers with |
| `lib/admin/entrants.js` | Entrants, payments and check-in: the request readers, the payment and check-in rules (mirrors of 0005, for the tests), the answer shapes and the CSV writer. Pure |
| `lib/admin/payments.js` | The portal's PayPal shapes: a sign-up's payments and open flags, the overview's flag list, and `{ id }` for `payments/resolve`. Pure |
| `lib/admin/mail.js` | Emailing from the portal: the request readers, who gets a message (one email per address), the batch sender with its pacing and quota stop, which failures are final, and the answer shapes. Pure: the sender is passed in |
| `test/` | `node:test` tests for the `lib/` modules, `public/admin/entrants.js`, `public/admin/media.js`, `public/rules.js`, the seeds, the dev server's `vercel.json` routing, the CI artifact scrubber and the pure parts of `public/pay/pay.js` and `public/gallery/gallery.js`, with stand-ins for Supabase, Resend and PayPal. Run `npm test` |
| `test/db/` | The database tests (step 10): the migrations from scratch, the lockdown, the races and a sample of refusals, against the local stack, and from step 15 `forms.test.js` (0011: answers, the shared waiver rows, the old functions and the version rules). From step 16 `site.test.js` also covers `GET site/state`'s store read. They skip without `SC_TEST_DB_URL`. `helpers.js` refuses any address not on this machine. Run `npm run test:db` |
| `test/fixtures/` | `seed.json`: the test data `scripts/test-seed.mjs` loads. Events in 2030, made-up names, `@example.com` addresses only. `v0.2/`: 0.2's three pages as they were, for the test that the default document draws them again. From step 13 `site-v1.json`, a schema 1 document (step 12's default), for the upgrade tests and the restore journey, and `arranged.js`, a schema 2 document using every library type, layout and the banner, for the unit tests (from step 14 it is upgraded to schema 3 like any other) |
| `test/site-window.js` | For the tests: runs `public/site.js` in a window with a page's `#sc-site` block, and draws a page from the default document |
| `e2e/` | The browser tests (Playwright, step 10). `journeys/` the public and portal journeys, `visual/` the screenshots (`screenshots/` holds the baselines, made on CI only), `a11y/` the axe checks and `known.json`, `support/` what they share: the fixtures, the fakes' browser side and `views.js`, every page and window the screenshots and axe look at. From step 12 `journeys/portal-editor.spec.js` (Editor Mode) and `visual/marks.spec.js` (the frame's click-to-edit marks change no pixel); from step 13 `journeys/portal-layout.spec.js` (arranging the home page, the library, the banner, the used-photo warning and restoring a schema 1 version); from step 14 `journeys/portal-look.spec.js` (a theme published and Start Line restored, and each switch off); from step 15 `journeys/forms-questions.spec.js` (questions added and answered on all four forms, the portal and the CSV, the waiver changing between two sign-ups, a tab left open across a publish, a form sent from a preview, and every question type on a phone); from step 16 `journeys/portal-help.spec.js` (the publish checklist with Fix it and Publish anyway, All clear, the help and its search, two people at once, and High contrast at 320 px); from step 17 `journeys/speed.spec.js` (the reel's lazy `src` with and without motion, and Editor Mode's files loaded on demand, a failed load and Try again) |
| `docs/` | Step 17: `perf.md` (measuring, and the numbers), `caching.md` (the cache rules, Skew Protection and what Vercel's docs say), `thumbnails.md` and `monitoring.md` (Speed Insights, error alerts) |
| `scripts/` | One-off Node scripts run from a terminal |
| `scripts/perf.mjs` | Step 17, `npm run perf -- <url>`: three loads as an iPhone 13 (first, slow, returning), a table and JSON in `perf-results/` (git-ignored). A protected preview's share link signs in first and is measured without its token, which is never saved. See `docs/perf.md` |
| `scripts/seed-events.mjs` | Adds the events in `public/data.js` that the table does not have, and fills an existing event's empty running order. `--overwrite` also writes the existing events' `data.js` columns again (never status or running order). `--dry-run`, `--sql` |
| `scripts/seed-results.mjs` | Adds the past events in `public/data.js`, their results (published, "Unknown Athlete" unclaimed) and the four records, skipping an event that has results and a record that exists. `--dry-run`, `--sql` |
| `scripts/seed-media.mjs` | Adds the 15 photos and the reel in `public/data.js` that the table does not have (by file), shown, with their places where those are free. `--dry-run`, `--sql`. From step 17 `--thumbs` points the seeded photos whose small image is still the photo at their thumbnails |
| `scripts/send-pending-passes.mjs` | Emails the pass to every registration that has none recorded as sent. Prints counts only |
| `scripts/dev-server.mjs` | The local server for the tests and `npm run dev:local`: HTTPS on `https://localhost:3443` with a throwaway self-signed certificate, `public/` as the site root, `/api/<name>` to the `fetch` handler of `api/<name>.js`, and every rewrite, redirect and header in `vercel.json`, read from the file (headers by the path the browser asked for, as on Vercel; from step 17 a header rule's `has` and `missing` on the query, and it throws on any other kind). With `SC_FAKES=1` it loads `scripts/fakes.mjs` and adds `/__fakes/*` and `/__test/settings`. Never deployed |
| `scripts/fakes.mjs`, `scripts/fakes-undici-shim.mjs` | The fakes for Resend, PayPal and Vercel Blob, server side, under `SC_FAKES=1` only (see "Testing") |
| `scripts/local-stack.mjs` | Starts the Supabase CLI's local stack (Docker) with the migrations, and writes `.env.test`. `--reset`, `--stop` |
| `scripts/test-seed.mjs` | Empties the LOCAL database and loads the test data: the three seeds' past events, results, records and media, `test/fixtures/seed.json`, and an owner and a staff member made through Auth with fresh passwords in `.env.test`. `--limits` only empties `rate_limit_hits`. Refuses a database not on this machine |
| `scripts/dev-local.mjs` | `npm run dev:local`: the three above in a row, then the server with the fakes on |
| `scripts/sql.mjs`, `scripts/env-file.mjs`, `scripts/serve-bytes.mjs` | What those share: psql in the stack's container, `.env` files, byte ranges |
| `scripts/scrub-artifacts.mjs` | CI only, on failure: takes the passwords and keys out of the Playwright reports and traces before they are uploaded (see "Testing") |
| `supabase/migrations/` | SQL migrations, numbered in order |
| `supabase/config.toml` | The Supabase CLI's local stack only (ports, Auth with public sign-up off). Changes nothing about the hosted project |
| `playwright.config.js` | The browser projects: `chromium` (1440 wide), `webkit` (an iPhone, `@phone` journeys only), `visual` and `a11y` |
| `.github/workflows/` | `ci.yml` (every pull request and push to main) and `update-screenshots.yml` (by hand, or the `update-screenshots` label on a pull request). See "Testing" |
| `vercel.json` | The `X-Robots-Tag: noindex, nofollow` rules (see "Search engines"). Rewrites `/api/admin/:path*` to `/api/admin?route=:path*`, `/api/pay/:path*` to `/api/pay?route=:path*`, and `/`, `/gallery`, `/gallery/`, `/pay` and `/pay/` to `/api/page?p=<page>`; redirects `/index.html` to `/`; adds the framing, referrer and content-security headers for `/admin` (whose CSP has `frame-src 'self'` from step 12, for Editor Mode's preview), `/api/admin`, `/pay` and `/api/pay`; gives `api/admin.js` and `api/pay.js` a `maxDuration` of 60 seconds; and bundles `site/templates/**` with `api/page.js` (`includeFiles`). From step 17 the `/admin` and `/pay` CSPs take styles and fonts from the site only, a `.js` or `.css` asked for with `sc-dpl=` is cached a year (Vercel takes `dpl` out before the header rules), `/fonts/` a year and `/media/` a day (`docs/caching.md`) |

Code under `public/` is browser code: classic scripts, no imports from `lib/` or `api/`, no keys. Browser code
reaches the back end only by calling `/api/...`.

There are nine functions: `health`, `events`, `results`, `media`, `register`, `message`, `admin`, `pay` and `page`. The Hobby
plan allows 12, so new portal routes go in `lib/admin/routes.js` and new pay routes in `lib/pay/routes.js`, never in a new
file under `api/`.

## Search engines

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

## Environment

Variables live in the Vercel project. Pull them into `.env.local` (git-ignored) and never print or commit a value.

| Variable | Used by |
|---|---|
| `SUPABASE_URL` | `lib/db.js`: the Supabase project URL |
| `SUPABASE_SECRET_KEY` | `lib/db.js`: the secret key. Server only; it bypasses RLS. `lib/ratelimit.js` also derives its hashing key from it |
| `RESEND_API_KEY` | `lib/email.js`: the Resend API key. Server only. Email is off without it |
| `EMAIL_FROM` | `lib/email.js`: the sender, such as `Sunset Circuit <passes@sunset-circuit.com>`, on a domain verified in Resend. Email is off without it |
| `EMAIL_REPLY_TO` | Optional. Where replies to the pass email go. Unset: no reply-to, and the email does not invite replies |
| `EMAIL_DAILY_LIMIT` | Optional. How many emails a day the Resend plan sends, for the composer's warning that a message will not all go today. Unset: 100 (the Free plan). `0`: no daily limit. It never stops a send; Resend's own quota answer does |
| `TEAM_INBOX` | Optional. One or more addresses, comma-separated, that get a notice for every saved message. Unset or empty: notices are recorded as skipped, `no_team_inbox` |
| `SUPABASE_PUBLISHABLE_KEY` | `lib/admin/auth.js`: the key for signing in, refreshing and checking a person's token. `SUPABASE_ANON_KEY` works in its place. Without either, the portal answers 503 `not_configured` and names the variable |
| `PAYPAL_CLIENT_ID` | `lib/paypal.js`: the PayPal REST app's client id. Server only. Paying online is off without it |
| `PAYPAL_CLIENT_SECRET` | `lib/paypal.js`: the app's secret. Server only. Paying online is off without it |
| `PAYPAL_ENV` | `sandbox` or `live`, matching the app the two values above come from. Anything else, or unset, is off |
| `PAYPAL_WEBHOOK_ID` | The id PayPal gives the webhook made for this site. Unset: every webhook event is refused (503) and changes nothing; paying still works through the return to the pay page |
| `BLOB_READ_WRITE_TOKEN` | `lib/blob.js`: the Vercel Blob store's read-write token. Server only. Uploading is off without it (or `BLOB_STORE_ID`) |
| `BLOB_STORE_ID` | Set by a store connection that uses OIDC, Vercel's default. `lib/blob.js` then uses the function's OIDC token instead of a static one. With both set, the token is used |
| `MEDIA_STORAGE_MB` | Optional. The store's size in MB, for the meter and the 95% stop. Unset or not a whole number: 1000. `0`: no limit |
| `MEDIA_VIDEO_MAX_MB` | Optional. The largest video, in MB. Unset (or `0`): 100 |
| `VERCEL_ENV` | Set by Vercel (`production`, `preview` or `development`). On `preview`, publishing the site document is refused (409 `publish_on_live_site`). Never set it by hand |
| `SPEED_INSIGHTS_SRC` | Optional, Production only (step 17). The path on this site of Vercel's Speed Insights script; the three public pages add `<script defer src>` before `</body>` (`docs/monitoring.md`). Unset or not a plain path: nothing is added |
| `VERCEL_SKEW_PROTECTION_ENABLED`, `VERCEL_DEPLOYMENT_ID` | Set by Vercel while Skew Protection is on (it is, for this project). With both, the three pages add `?dpl=<id>&sc-dpl=<id>` to their own scripts and stylesheets (`docs/caching.md`). Never set them by hand |
| `SITE_URL` | Optional. The site's own address, such as `https://sunset-circuit.com`, for the "Pay now online" link in emails. Unset (or not `https`): emails carry no pay link. The pay page itself never needs it |

The two Supabase variables are set for Production and Preview by the Supabase integration, which also adds other
variables (`POSTGRES_*`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_*`
and more). The code uses only the variables above (and `SUPABASE_ANON_KEY` when the publishable key is missing). The Supabase ones are not set for Development, so `vercel env pull`
brings down neither: check database work on a preview deployment, or pull the preview values with
`vercel env pull .env.local --environment=preview`.

### Turn email on

Everything works with no email settings: sign-ups and messages are saved, and each email is recorded in
`email_log` as `skipped`: a pass email with the reason `not_configured`, a team notice with `no_team_inbox` while
`TEAM_INBOX` is unset (with `TEAM_INBOX` set and email off, `not_configured`). In the portal the composer still previews, but sending, the
test, the waiting passes and "Email the pass again" answer 409 `email_off`, say so in plain words, and save nothing.
To turn email on, with no code change:

1. In Resend, verify the sending domain and create an API key that can send.
2. In the Vercel project, add `RESEND_API_KEY` and `EMAIL_FROM` (and `EMAIL_REPLY_TO`, `TEAM_INBOX` if wanted) for
   **Production only**. Previews share the live database, so a preview with email on would email real entrants
   from a branch nobody has approved. Previews stay at `email.configured: false`, and record every email as
   skipped.
3. Redeploy. `GET /api/health` then shows `email.configured: true` and how many team addresses there are.
4. To email the passes of sign-ups made while email was off, press "Send the waiting pass emails" on the portal's
   overview, or run the script below once.

Every email has an idempotency key (`pass/<registration id>`, `msg/<message id>/<address>`, and from the portal
`entrants/<email id>/<recipient id>`, `pass/<registration id>/<request id>` and `test/<email id>`), kept by Resend for
24 hours, so a retry or a replayed request is never delivered twice. Reserved test addresses (`example.com`,
`example.org`, `example.net`, `localhost`, `*.test`, `*.example`, `*.invalid`) are never emailed. The Free plan
stops at 100 emails a day: a sign-up still succeeds, and its email is recorded as `failed` with
`daily_quota_exceeded`.

Logs carry codes and counts only. Never log a key, an email address, a name or a message body, a password, a
temporary password, a token or a cookie value.

## Paying online (step 7)

Paying at check-in is unchanged and stays the default. Paying online is an extra: a "Pay now online" link that leads
to PayPal's own checkout. The browser never runs PayPal code: the server makes the order, the browser goes to PayPal's
page to approve it, PayPal sends the person back to `/pay`, and the server captures. There is no PayPal JavaScript SDK
on any page and no PayPal key in `public/`.

### Turn paying online on

Everything works with no PayPal settings, as it did before step 7: no pay link shows anywhere (the sign-up
confirmation, the pass email, a message with the pass), `POST /api/register` answers no `pay_token`, `start` and
`capture` answer 503 `paypal_off`, `/pay` says "Online payment is not available. Pay at check-in.", and the portal's
overview says paying online is off. `GET /api/health` shows `paypal: { configured: false, env: null }`.

**Sandbox in Preview, live in Production, never the other way round.** Previews share the live database. With
sandbox settings a preview can only ever mark a test sign-up paid (the sandbox rule below); live settings on a preview
would take real money from a branch nobody has approved. With no code change:

1. **Sandbox app.** At developer.paypal.com, signed in as the business account, open Apps & Credentials, switch to
   Sandbox and create an app (type Merchant). Copy its client id and secret.
2. **Sandbox webhook.** In that app, add a webhook with the URL `https://<preview address>/api/pay/webhook` (a
   branch's own address, such as `suncirc-git-<branch>-<team>.vercel.app`, stays the same across its pushes) and the
   events listed under "Webhook events" below. Copy the webhook id PayPal shows.
3. **Preview settings.** In the Vercel project, for **Preview only**: `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`
   (the sandbox ones), `PAYPAL_ENV=sandbox` and `PAYPAL_WEBHOOK_ID`. Leave `SITE_URL` out of Preview: email is off
   there anyway. Redeploy the preview; `GET /api/health` shows `paypal: { configured: true, env: "sandbox" }`.
4. **Try it.** Sign up on the preview with a test address (`@example.com`), press "Pay now online", and pay with a
   sandbox personal account (Sandbox accounts in the developer dashboard has one, with its password). The sign-up
   shows "Paid online with PayPal" in the portal. A sandbox payment on a sign-up with a real address is recorded as
   a test, flagged, and changes nothing.
5. **Live app and webhook.** Switch Apps & Credentials to Live, create the app, and add a webhook with the URL
   `https://<production address>/api/pay/webhook` and the same events.
6. **Production settings.** For **Production only**: the live `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`,
   `PAYPAL_ENV=live`, the live `PAYPAL_WEBHOOK_ID`, and `SITE_URL` (the production address, `https://...`) so the pass
   email carries the pay link. Redeploy production.

If Vercel's Deployment Protection covers previews, PayPal cannot reach a preview's webhook (it gets Vercel's sign-in
page) and its events are retried by PayPal and then given up. Paying still works: the return to `/pay` captures and
marks the sign-up paid on its own. To test webhooks on a protected preview, use Vercel's "Protection Bypass for
Automation" secret in the webhook URL PayPal holds; never put that secret in the repository.

### How a payment goes

1. The person opens `/pay#<pay token>`. The token is after the `#`, so it is never sent to a server in an address or
   a Referer; the page posts it to `POST /api/pay/info` and shows the event, the date, how many adults and youth, and
   the total. No names, email or phone.
2. "Pay $30 with PayPal" posts the token to `POST /api/pay/start`. The server reads the sign-up's own `total_cents`,
   makes a PayPal order for that amount in USD (or reuses the open one) and answers PayPal's approval link. The page
   keeps the token in `sessionStorage` for the round trip, then goes to PayPal.
3. PayPal sends the person back to `/pay?paypal=return&token=<order id>` (or `?paypal=cancel`). The page puts the
   address back to `/pay#<pay token>`, clears `sessionStorage`, and posts the order id to `POST /api/pay/capture`. The
   server captures and, if every check passes, marks the sign-up paid: status `paid`, method `paypal`, `paid_at` the
   capture time, `paid_by` null (nobody on the team), and the capture id in `payment_ref`. The page says "You're
   paid. See you on Saturday, December 19."
4. The webhook is the backstop. If the person closes the tab after approving, `CHECKOUT.ORDER.APPROVED` captures the
   order; `PAYMENT.CAPTURE.COMPLETED` records a capture the return did not. Whichever arrives second changes nothing.

Cancelled at PayPal, declined, or expired: the page says so and offers to try again (a new order is made). Paid,
comp, free or refunded: it says so, with no button. A capture PayPal is still clearing says so and shows paid once
PayPal finishes.

### Routes

All under `/api/pay/`, JSON, errors in the public shape `{ error: { code, message, field } }`, `Cache-Control:
no-store`. `info`, `start` and `capture` pass the portal's same-origin and JSON checks (403 `cross_origin`, 415
`not_json`), a 10 KB body, and the rate limiter per connection: `info` 60, `start` 20 and `capture` 30 per 10 minutes.
The webhook takes neither: PayPal calls it, and it is verified with PayPal instead.

| Route | What |
|---|---|
| `POST info` | `{ token }`. `{ online, sandbox, signup }`, where `signup` is the event's name, date, check-in and start times, `adults`, `youth`, `total_cents`, `status`, `paid_online`, `pending` and `event_over`. Answers with PayPal off too (`online: false`). 400 `invalid_token`, 404 `not_found` |
| `POST start` | `{ token }`. Unpaid sign-ups on an event still to come only (409 `not_payable` with `reason` and `signup` otherwise). `{ approve_url }`, always an `https` address on `paypal.com`; or, if the open order was already approved, the capture's answer |
| `POST capture` | `{ order_id }`. `{ outcome, flag, signup }`: `paid`, `pending`, `declined`, `test`, `flagged`, `already`, `not_needed`, `expired` or `not_approved`. 404 `not_found` for an order this site did not make, 409 `signup_removed` |
| `POST webhook` | PayPal's events, verified first (see below) |

PayPal unreachable answers 502 `paypal_unavailable` with "Nothing was charged" (or, for a capture, "you will never be
charged twice"); pressing again is always safe.

### The rules

- **The amount comes from the database**: the sign-up's own `total_cents`, in USD. Nothing the browser sends sets a
  price. No part payments, no fees added. Free and hosted sign-ups owe nothing and are never sent to PayPal.
- **Never charged twice.** `PayPal-Request-Id` on create is derived from the environment, the sign-up and the attempt
  number, and on capture from the order id, as a sha256 in UUID form, so a second press, a second return and the
  webhook reach PayPal with the same id. A second press reuses the open order. Every `pay_*` function locks the
  sign-up's row first, then the payment's.
- **Never marked paid wrongly.** A capture is checked under that lock. It is recorded and flagged, and the sign-up does
  not change, when: the sign-up was removed (`signup_removed`); the amount or currency differs from the sign-up's total
  or the order's (`amount_mismatch`); the sign-up is already paid, comp or refunded another way (`already_paid`, for an
  owner to refund in PayPal); or it is a sandbox payment on a real sign-up (`sandbox_real_signup`). A sign-up that is
  not unpaid is never sent to PayPal: `start` refuses it and an open order of it is not captured.
- **The sandbox rule.** With `PAYPAL_ENV=sandbox`, a completed payment marks paid only a sign-up whose contact address
  is a reserved test address (the same list as `isTestAddress` and `email_is_reserved`). On any other sign-up it is
  recorded as a test (`outcome: "test"`, flag `sandbox_real_signup`) and changes nothing. Every payment row records its
  environment, and a sandbox event can only touch a sandbox payment.
- **The pay token** is `registrations.pay_token`: 64 hex characters from two random UUIDs (244 random bits), made with
  the row by the column's default, so every existing sign-up got one when 0007 ran. It opens the pay page for that
  sign-up only and does nothing else: it is not the pass code and does not show names or contact details. It goes
  only after `#` in links and in POST bodies, never in a query string, and is never logged. `pay_tokens()` hands it
  out only for a sign-up that is unpaid, owes money and is on a listed event still to come.
- **What is kept.** PayPal's answers include the payer's name, email and address. Only the money trail is stored, in
  `payments`: the order id, the capture id, the status, the amount asked and the amount captured, the currency,
  PayPal's fee when given, the refunded total, the times, the environment and any flag. Nothing about the payer, and
  never a PayPal body. `paypal_webhook_events` keeps each verified event's id, type, environment and what was done.
- **Logs** carry the route, statuses and PayPal's error codes. Never a PayPal body, an access token, the client secret,
  a pay token, an order id or a pay link.
- **Everything is recorded** in `audit_log`, with ids and counts only: `payment_started` (an order made),
  `payment_captured`, `payment_pending`, `payment_declined`, `payment_voided` (an order closed unpaid),
  `payment_refunded`, `payment_reversed`, `payment_flagged`, and an owner's `payment_flag_resolved`. Rows PayPal causes
  have no staff member.

### Webhook events

The webhook address is `<site>/api/pay/webhook`. Every event is verified first, with PayPal's
`/v1/notifications/verify-webhook-signature`, the five `PAYPAL-*` transmission headers, `PAYPAL_WEBHOOK_ID` and the
body exactly as it arrived. An event that is not verified answers 400 `unverified` and changes nothing; without
`PAYPAL_WEBHOOK_ID` every event answers 503. A verified event is handled once: its id goes into
`paypal_webhook_events`, and the same event again answers `no_change`. If PayPal cannot be reached while handling one,
the answer is 502 and PayPal sends it again later.

Subscribe the webhook to:

| Event | What it does |
|---|---|
| `CHECKOUT.ORDER.APPROVED`, `CHECKOUT.ORDER.COMPLETED` | Captures the order, as the return to `/pay` does |
| `PAYMENT.CAPTURE.COMPLETED` | Records the capture and marks the sign-up paid, as the return does. Whichever comes second changes nothing |
| `PAYMENT.CAPTURE.PENDING`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.DECLINED` | A capture still clearing, or one that failed. Nothing is marked paid |
| `PAYMENT.CAPTURE.REFUNDED` | A full refund makes the sign-up `refunded` (the method and the time stay). A partial refund is flagged and the status stays |
| `PAYMENT.CAPTURE.REVERSED` | Flagged (`reversed`); the status stays |
| `CUSTOMER.DISPUTE.CREATED`, `CUSTOMER.DISPUTE.UPDATED` | The disputed capture is flagged (`dispute`); the status stays |
| `CHECKOUT.PAYMENT-APPROVAL.REVERSED` | The order is closed; nothing was charged |

Any other event (`CUSTOMER.DISPUTE.RESOLVED` included) is verified, recorded and otherwise ignored. Refunds are made
in PayPal only: the portal has no refund button.

### In the portal

- The overview says whether paying online is on, and sandbox or live, and notes a missing webhook or missing email
  links. Owners also see "PayPal payments to check": every flagged payment nobody has dealt with, in plain words,
  with "Mark as dealt with" once it has been refunded or checked in PayPal (`POST payments/resolve`). A full refund
  clears a flag that asked for one by itself; a reversal or a dispute stays until an owner marks it.
- On the event screen a sign-up paid online shows "Paid online with PayPal", the amount, the time and the capture id
  (and "sandbox" for a test). A flag shows on its sign-up in plain words.
- Staff cannot change the payment of a sign-up PayPal marked paid (403 `payment_online`). An owner can, after a warning
  that the money stays in PayPal and any refund is made there.
- Removing a sign-up paid online first says to refund it in PayPal. A capture that arrives for a removed sign-up is
  recorded and flagged `signup_removed`.

## Photos and video (step 9)

The team uploads photos and videos from a phone in the portal, writes their captions and alt text, and chooses what
the site shows and in what order. The files go to **Vercel Blob**, a public store; the browser sends them there itself
with a presigned `PUT`, and the site loads them from Blob's CDN by URL, never through a function. The browser has no
Blob library and no token: `@vercel/blob` is a server dependency, used only by `lib/blob.js`.

### Turn uploading on

Everything works with no Blob settings: the site shows whatever the `media` table holds (after the seed, the photos and
the reel in `public/media/`), the portal edits words, order and places, and uploading answers 503 `media_off`, which
the portal says in plain words. `GET /api/health` shows `media: { configured: false }`. To turn it on, with no code
change:

1. In the Vercel dashboard, Storage, create a Blob store with **public** access.
2. Connect it to the project for **Production and Preview**. Previews share the live database, so they share this one
   store too: a row made on a preview points at a file in it. The connection adds `BLOB_STORE_ID` (OIDC, Vercel's
   default) or, with a read-write token, `BLOB_READ_WRITE_TOKEN`; either turns uploading on. Never copy the token
   anywhere else.
3. Optionally set `MEDIA_STORAGE_MB` (the store's size for the meter; 1000 when unset, `0` for no limit) and
   `MEDIA_VIDEO_MAX_MB` (100 when unset).
4. Redeploy. `GET /api/health` shows `media: { configured: true }`.

**What Vercel's Blob reference says (checked December 10, 2026, against `@vercel/blob` 2.9.0):**

- The server calls `issueSignedToken({ pathname, operations: ['put'], allowedContentTypes, maximumSizeInBytes,
  validUntil })` and `presignUrl(token, { operation: 'put', access: 'public', pathname, allowedContentTypes,
  maximumSizeInBytes, addRandomSuffix: false, allowOverwrite: true, validUntil })`. The constraints are enforced at
  the CDN, so the URL is safe to hand to a browser. The content type comes from the pathname's extension (`.jpg`,
  `.mp4`, `.mov` here). Each URL is for one pathname and lives 30 minutes.
- **The presigned PUT goes to `https://vercel.com/api/blob/?pathname=...`** (the SDK's API address), with the
  delegation and signature in the query string. The browser sends the body only: no token, no header of its own.
- **Public files are served from `https://<store id>.public.blob.vercel-storage.com/<pathname>`.** `head()` answers
  that URL, its size and its content type, or throws `BlobNotFoundError` when the file is not there.
- `del()` takes up to 1,000 pathnames, succeeds for a file that is not there, and a deleted file can stay in the
  CDN cache for up to a minute. Deletes are free.
- Vercel uses multipart uploads above 100 MB, and caches nothing over 512 MB. The portal sends each file as one PUT,
  so keep `MEDIA_VIDEO_MAX_MB` at 100 or below: a single presigned PUT larger than that was not tried.
- **The portal CSP** (`vercel.json`, `/admin` and `/admin/(.*)`) therefore gains only:
  `https://*.public.blob.vercel-storage.com` in `img-src` and `media-src`, `https://vercel.com` in `connect-src`,
  and `blob:` in `img-src` and `media-src` for the previews made on the phone. The store's id is not known until it
  exists, hence the wildcard on Blob's public host only. The public pages have no CSP, so nothing changed there.

**Hobby limits** (Vercel's Blob pricing as read on December 10, 2026): 1 GB stored, 10 GB of transfer and 2,000
advanced operations a month; every item uploaded takes at least two (its file and its small image). When one runs
out, Blob stops for 30 days: the site's photos stop loading and uploads fail. Keep `MEDIA_STORAGE_MB` at the store's real size so
the meter warns at 80% and uploads stop at 95%.

### The media model

One row per item in `media` (migration 0009): `kind` (photo or video), `status` (`uploading` until the server has
checked both files, then `ready`), `visible` (new uploads are hidden), `storage` (`blob`, or `site` for the seed's
files in `public/media/`), the main file and a small image (a photo's thumbnail, a video's poster frame), each with
its pathname, URL and size, the width and height, a video's length, the words, the places and who uploaded and last
changed it.

- **Words**: `alt` (at most 160), `caption` (80; a video's title), `note` (120), `date_label` (30; starts as the event's
  date and follows the event when the item moves), `credit` (60), each one line, and `focus` (`50% 24%`, the crop).
- **Showing**: a photo is never visible without alt text (409 `alt_required`), a video never without a caption (409
  `caption_required`), and nothing before it is ready (409 `not_ready`). `first_shown_at` records the first time.
- **Places**: `event_position` (the order on its event's board; every ready item on an event has one, a moved item
  goes last), `gallery_position` (the gallery's order; null is not in it), `home_position` (1 to 4, photos only:
  409 `photos_only`) and `feature` (`reel` or `drone`, videos only: 409 `videos_only`, one video each; choosing another
  takes the slot). A hidden item keeps its places; the site leaves it out.
- **Deleting**: owners delete anything; staff only their own upload while it has never been shown (403, "only their
  own uploads" or "has been on the site"). The files are deleted from Blob first, then the row. If Blob refuses, the
  row stays and the screen says to try again (502 `storage_unavailable`). An item from the seed has no files in Blob:
  only its row goes. An event with media cannot be deleted (409 `in_use`).
- **Hidden is not secret.** The store is public, so a hidden item's files load for anyone who has their URL. The URL
  holds the row id and 12 random characters, and only the portal ever answers it for a hidden item.
- Pathnames are `media/<event slug or "site">/<row id>-<12 random characters>.<jpg|mp4|mov>`, with `-thumb.jpg` or
  `-poster.jpg` for the small image. They are kept, so URLs can be rebuilt on another store.

### Uploading

1. The phone picks files (several, sent one after another; a failure stops only that file, with "Try again").
   - **A photo** (up to 30 MB as picked) is read with `createImageBitmap(file, { imageOrientation: 'from-image' })`, so
     it comes out upright, and drawn again as two JPEGs: at most 2048 px on the long side, and a 640 px thumbnail. The
     canvas writes no metadata, and `SCMEDIA.stripMetadata` removes every APP1 to APP15 and comment segment anyway, so
     **no EXIF and no GPS ever leaves the phone**. A photo the browser cannot read (such as a HEIC photo in a browser that cannot
     open HEIC) is refused with "This photo can't be read here. Share it as a JPEG and try again."
   - **A video** is MP4 or MOV up to `MEDIA_VIDEO_MAX_MB`. The browser checks it can play it, takes a poster frame at
     about 1 second as a JPEG, and sends the video as it is: export a web version first (MP4, 1080p). A video's own
     location data is not removed in this step.
   - **How the video check runs** (`SCMEDIA.prepareVideo`), for iOS WebKit (every browser on an iPhone):
     - the `<video>` is put in the document while checking, off-screen and invisible (through `element.style`: the portal
       CSP drops a style attribute), muted and `playsinline`, then `src` and `load()`;
     - it waits up to 20 s for the details, then up to 8 s for the first picture (`loadeddata`) before seeking, because
       iOS ignores an earlier seek and never fires `seeked`;
     - if `seeked` has not come 4 s after the seek (or the first picture never came), it calls `play()`, takes the first
       `timeupdate` or `requestVideoFrameCallback` frame, then pauses (4 s more).
   - **Only an `error` from the element, or details with no size or length, refuse a video** ("This video can't be
     played here (error 4, format not supported, while reading its details)…"). Details that never come say so, with
     "Try again".
   - **When no frame can be taken**, the video goes up with a plain dark poster, and the queue and the "uploaded" note
     say "No preview frame could be taken (…), so it goes up with a plain dark poster." Every message names the step
     it stopped at.
2. `POST media/upload` with a `request_id` made once per file: the row (`uploading`, hidden) and one presigned PUT URL
   per file, for that pathname, its type and exactly its declared size at most. Over 95% of `MEDIA_STORAGE_MB` it
   answers 409 `storage_full` and makes nothing. The same `request_id` answers the same row with fresh URLs.
3. The browser PUTs each file to its URL, with progress (`XMLHttpRequest`, because `fetch` cannot report upload
   progress).
4. `POST media/confirm` checks both files with `head()`: there, the size sent, the type sent, on Blob's public host.
   Anything else is 409 `upload_incomplete` with `problem: { role, reason }` and changes nothing; "Try again" sends
   the files again. Then the row is `ready` and hidden, last on its event.
5. An upload never confirmed is "unfinished" after 24 hours. Owners press "Clear unfinished uploads" on the Media tab
   (`POST media/clear`): their files are deleted, then their rows.

The storage meter ("412 MB of 1,000 MB") counts every file in Blob, uploads under way included, warns from 80% and
stops new uploads from 95%.

### In the portal

- **Photos** on the event screen (`#event/<slug>/photos`, owners and staff): upload; the event's items in order, each
  with its thumbnail and its caption, alt text, note, date, credit and focus, all editable; "Show on the site" / "Hide";
  up and down; "Use as the recap video" (a video to the top of the event); and the photo-permission panel: who on the
  event has no photo permission, by name, and how many sign-ups sent a privacy note, with a link to Sign-ups filtered
  to them.
- **Media** tab (`#media`, owners and staff): every item, newest first, with a filter (an event, "Not on an event",
  hidden only); the home strip 1 to 4; the gallery and its order; the reel and drone slots; the storage meter; and the
  unfinished uploads.
- Nothing shows as changed before the server says so; typed words are kept through a reload of the list (Refresh,
  every 60 seconds and on coming back to the tab, not while typing or saving); pressing again is always safe.

### On the site

- `GET /api/media` (`public_media()`, `Cache-Control: no-store`): `{ home, gallery, events, reel, drone }`. `home` is
  up to four photos in order; `gallery` the gallery's items in order, each naming its event (`{ slug, name, date }`,
  or null, and never a draft); `events` the listed events' items by slug, in each event's order; `reel` and `drone`
  a video or null. Each item is `{ id, kind, url, thumb_url, width, height, alt, caption, note, date_label, credit,
  focus }` and a video's `duration`. Only ready and visible items; nothing about who uploaded or changed one, no
  pathname, no status. `lib/media.js` keeps only these keys and drops any URL that is not on Blob's public host or
  under `/media/`.
- The page: see the top of this file.
- **The gallery** at `/gallery` (`public/gallery/`): the Start Line look, phone first, grouped by event, newest first,
  then the items on no event; a way back home; the same tiles and viewer as the page. Grey placeholders while it
  loads, and the `data.js` gallery if `/api/media` cannot be reached. No `noindex` of its own.

### Moving the store (the 1.0 handover)

When the site moves to Sasha's own Vercel project, the Blob store does not move with it: make a new public store
there, copy every file across under the same pathname (the `file_pathname` and `thumb_pathname` columns list them),
then rebuild each `blob` row's `file_url` and `thumb_url` as `https://<new store id>.public.blob.vercel-storage.com/
<pathname>`. Seeded rows (`storage` `site`) need nothing. The CSP's wildcard already allows the new host.

## The site document (step 11)

Every word a visitor can read on `/`, `/gallery` and `/pay` lives in one JSON document, kept in versions in
`site_versions` (migration 0010): the sections' copy, every window, toasts, empty states, placeholders and buttons,
the `alt`, `aria-label`, `title` and `placeholder` attributes, `<title>` and the meta description. Not in it: data from
`/api/*` and its fallbacks in `public/data.js`, messages the server answers with, and the portal. From step 12 the
portal's Editor Mode edits it (see "Editor Mode").

### What is in it

`lib/site/spec.js` says what may be in a document; `lib/site/default.js` is 0.2's words exactly; `lib/site/schema.js`
checks one. A document is:

| Part | What |
|---|---|
| `schema` | `4` from step 15 (`3` from step 14, `2` from step 13, `1` before). A later schema gets a step in `lib/site/upgrade.js`, which runs before every check and every drawing (see "Schema 2", "Themes (step 14)" and "Forms and the waiver (step 15)") |
| `theme` | From step 14 `{ id, motion, water, sound }`: the theme (`start-line`, `blue-hour`, `low-tide` or `high-contrast`) and the three switches, each `true` or `false` (see "Themes (step 14)"). Schemas 1 and 2 had the string `"start-line"` |
| `meta` | `pages: { home, gallery, pay }`, each `{ title, description }`; `share_image`, a media id (a ready, visible photo) or null; `robots`, `"noindex, nofollow"` until launch or `""` (the home page's robots meta; the header rules in `vercel.json` are apart from it) |
| `nav` | The header's `links` (`{ id, label, target }`), the Register button's words and, from step 13, `banner`, the announcement banner: `{ on, words, tone, starts, ends }` |
| `sections` | From step 13 `[{ id, type, show, layout, content }]`, the home page's sections top to bottom: the ten 0.2 types `hero`, `intro`, `records`, `lanes`, `board`, `events`, `reel`, `book`, `crew`, `faq`, each once with its type as its id and no `content`, and up to 20 library sections (`text`, `text_image`, `photos`, `video`, `cta`, `sponsors`, `quote`, `numbers`) with their own id and `content`; 30 in all. `show` is `all`, `phone`, `computer` or `none`; `layout` one of the type's layouts. Schema 1 had `[{ id, type, visible }]` |
| `words` | A flat map of key to text (488 keys from step 15). Each key's label, kind (`text`, `rich`, `label`), limits (most characters, may it be empty, may it have lines, which placeholders) and where it shows are in `spec.js` |
| `lists` | `faq`, `offers`, `extras`, `roles`, `prize`, `circuit` (minutes, per extra person), `stats`, `short_cities`, `fixes`, `design` and `catalogue` (the design notes): the content of 0.2's `data.js` and `records.js` that is not a fallback. Items have ids, unique in their list |
| `footer` | `columns`, each `{ id, title, links: [{ id, label, target }] }` |
| `forms` | From step 15 `{ signup, booking, volunteer, contact }`, each `{ questions }`: the questions each form asks after its own fields (see "Forms and the waiver (step 15)") |

- **Placeholders.** Numbers and dates are worked out in code; a word names them, `{date}`, `{n}`, `{name}`, and only
  those its spec lists. A plural is two keys, `<key>.one` and `<key>.other`, chosen by `{n}`. The browser fills them
  in (`SCSITE.t(key, vars)`), the server for the words it draws.
- **Rich text** (kind `rich`): only what 0.2's own markup used: `**bold**`, `==gold highlight==` (0.2's
  `<span>` highlight), `[text](target)` and, where the key allows lines, a line break. Everything else is shown as
  typed: `<b>` and `<script>` are text. `lib/site/rich.js` is the one implementation; `public/site.js` holds a browser
  copy, and a test keeps the two in agreement.
- **Targets** (links and `[text](target)`): `https://...`, a `#section` on the page, one of the site's own paths
  (`/`, `/gallery`, `/admin` and the like, `SITE_PATHS`), or `window:contact`, `window:privacy`, `window:notes`. Never
  `javascript:`, `http:` or anything else.
- **The check** (`validate(doc)`) answers `{ ok, errors }`, every error `{ path, code, message }` with `path` a JSON
  Pointer (`/words/hero.title`). It refuses unknown and missing keys, text over its limit, a line break where none is
  allowed, a placeholder the key does not take, a bad target, a list item missing a field, a duplicate id, a section
  twice or missing, and a document over 256 KB (measured as Postgres measures `octet_length(doc::text)`).
- **Adding a word** means a row in `spec.js`, its text in `default.js`, and using it in a template or a browser file.
  `test/site-keys.test.js` fails for a key used but not in the spec or the default, a key in the spec that nothing
  uses, a word-like literal left in `ui.js`, `shore.js`, `gallery.js` or `pay.js`, and a key the browser reads but the
  page does not send.

### Schema 2 (step 13)

Schema 2 is the home page's arrangement, kept in the same jsonb column: no migration (0011 is step 15's).
Nothing in `site_changed_keys` (0010) or `countChanges` changed: they count `sections` and `nav` as one key each.

- **The upgrade** (`lib/site/upgrade.js`, 1 to 2): `visible: true` becomes `show: 'all'` and `false` `'none'`; each
  section gets its type's first layout and its type as its id; `nav` gains the banner, off and empty. It runs before
  every check and every drawing, in `api/page.js` and in `GET site` and `GET site/version`, so the Editor only ever
  sees the current schema (3 from step 14). A schema 1 version stays as it was in the database until it is saved
  again: restored, it becomes the current schema at its first save. `test/site-layout.test.js` draws a schema 1 document, upgraded, byte for byte as the
  default document; `test/site-render.test.js` holds the default's pages to 0.2's, apart from the head's share lines
  (below), which change no pixel.
- **Layouts** (`LAYOUTS` in `spec.js`): each type's first is its default, and for the ten 0.2 sections it is 0.2's own
  and adds no class and no markup. Any other is the class `l-<id>` on the section's root, CSS only, in
  `public/sections.css`: hero left or centred; intro split or centred; records strip, grid or carousel; lanes stacked
  or across; board standard only; events, book and crew right or left; reel beside or above; faq two columns or one.
- **Show**: `phone` draws the section with `sc-phone` (hidden from 901 px up), `computer` with `sc-computer` (hidden up
  to 900 px), `none` not at all. 900 px is where 0.2's bottom bar with Register appears. Hiding a section breaks
  nothing on the page.
- **The checks** (`validate`), beyond step 11's: the hero is first (`hero_first`) and shown everywhere (`hero_shown`);
  each 0.2 type is there exactly once (`missing_section`: "cannot be deleted. Hide it instead.", `duplicate_type`);
  at most 20 library sections (`too_many_library`) and 30 in all (`too_many`); every id unique (`duplicate_id`); a
  library id matches `^[a-z][a-z0-9-]{1,31}$` (`bad_id`) and is not reserved (`reserved_id`); the layout is one of the
  type's (`bad_layout`); the content passes its type's fields (`LIBRARY` in `spec.js`); a `#id` target is a 0.2 anchor
  or a library section's id; `window:signup` only on a call to action's button; and the banner has words while on and
  does not end before it starts (`ends_before_starts`).
- **Reserved ids** (`RESERVED_IDS`): a library section's id is its anchor on the page (`#text-1`), so it may never be
  an id the page already has: every fixed `id="..."` in `site/templates/` (`top`, `main`, `marks`, `sc-reg` and the
  rest), the ten 0.2 types, and `gallery`, `pay`, `admin`, `api`, `media`. `test/site-reserved.test.js` reads every
  template and fails for an id missing from the list. The Editor makes new ids as `<type>-<n>` (`text-image-1`) and
  never changes one.
- **The banner lives under `nav`** because it is part of the header, and because 0010's `site_changed_keys` and
  `countChanges` already count `nav` as one key: a banner at the top level would have needed a migration to be counted.
- **Library content**: every field is optional where it names media (a photo, a video, a logo). Media must be ready and
  shown on the site; anything else is left out when drawing. A section with nothing to show (a photos section none of
  whose photos is ready and shown, a video section without its video) is not drawn, and the Editor says why. A quote "With
  photo" whose photo is not on the site draws as Large; a text-and-image section without its photo draws as text.

### How a page is drawn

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
| `?preview=<token>` (step 12, see "Editor Mode") | `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `X-Frame-Options: SAMEORIGIN`, no CDN header, no tag |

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
stated; it was checked on the preview (see "Search engines").

### Versions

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

## Editor Mode (step 12)

The portal's "Editor" tab, for owners and staff, on a phone or a computer: every word on `/`, its windows, `/gallery`
and `/pay`, the lists (the FAQ and the rest), the header and footer, the share picture and the search words, with a
live preview, publishing and the history, and from step 13 the home page's arrangement (see "Arranging the home
page"), from step 14 the look (see "Themes (step 14)") and from step 15 the forms' questions and the waiver (see "Forms
and the waiver (step 15)"). The document never holds HTML, CSS or script: only
step 11's rich marks.

### The tab and its addresses

- `#editor` (the outline), `#editor/<group>` (a group's fields, such as `#editor/section-faq`), `#editor/history`,
  `#editor/search?q=<words>` (kept through a reload) and from step 13 `#editor/arrange` and `#editor/lib-<section id>`
  (a library section's fields), from step 14 `#editor/look`, and from step 15 `#editor/form-<form>` (a form's
  questions). The screen's title is "Editor Mode".
- It reads `GET site` once and builds everything from the spec (`SCEDITCORE.build`): with the default document 44
  groups and 524 fields (step 13 added the announcement banner's group, step 14 the Look group, which has no word
  fields, and step 15 the four Forms groups, with the forms' 15 words and their four question lists), plus one group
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
- `admin.js` only adds the tab and hands `#editor` to `SCEDITOR`; the Editor's code is in `editor.js`,
  `editor-core.js` and `editor.css`. From step 17 `admin.js` loads those files the first time `#editor` opens, saying
  "Opening Editor Mode…", or "Editor Mode could not open. Check the connection and try again." with **Try again**. `#media/home`, `#media/reel`, `#media/drone`, `#media/gallery` and `#media/upload`
  open the Media tab at that place, and the Media tab then offers "Back to Editor Mode".

### Fields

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

### The live preview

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

### Saving, conflicts and publishing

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
  16)"); "Publish now" saves, then publishes. Afterwards the Editor reads `<meta name="sc-version">` from `/`: "Version N is
  live on the site.", or, if `/` still shows an older one, "Published. The site will show it within the hour."
- **Discard** asks for a second tap and lists what will be lost.
- **History**: every version's number, status (Live, Draft, Earlier), who and when, its note and how many keys
  changed. "Preview" shows it in the pane; "Restore" makes it the draft (first offering to discard an open draft,
  listing what would be lost); "Copy a preview link (24 hours)" on the draft and on any version. "To undo a bad
  publish, restore the version before it, then publish."
- **Every page says its version**: `<meta name="sc-version" content="N">` (0 for the default document).

### Find any text, and Photos and video

- "Find any text" searches every word's value, label and place and the lists' text, ignoring case and accents
  (`SCEDITCORE.search`). Choosing a match opens its field, scrolls the preview to it and outlines it.
- The "Photos and video" group shows the home strip's four photos, the reel, the drone video and how many items the
  gallery shows, with "Photos change the site as soon as you place them; they are not part of the draft." "Change"
  opens the Media tab at that place. The share picture is part of the draft.

### On a preview deployment

Drafts save there (previews share the live database, so it is the live draft) and publishing is refused. The Editor
says "This is a preview of the code. Drafts you save here are the live draft; publish from the live site's portal."

## Arranging the home page (step 13)

Editor Mode's additions for the home page's arrangement. The document's side is "Schema 2" above; the Editor's code is
`public/admin/editor-layout.js` (`SCEDITLAYOUT`), with its pure parts (moves, show, layouts, ids, adding, duplicating,
deleting, the link picker's sections, the hidden-link notes, the banner's status, the empty-section reasons and the
changes list's wording) in `editor-core.js`. Nothing about publishing, conflicts or previews changed.

### Arrange the home page (`#editor/arrange`)

- One row per section, top to bottom, in a list ("The home page's sections, top to bottom"): its name, a **Show**
  select (Everywhere, Phones only, Computers only, Hidden), a **Layout** select (only when the type has more than one),
  **Move up** and **Move down**, "Its words" (its fields), and on a computer drag. Library rows also have **Edit**,
  **Duplicate** and **Delete**. Every button's name says which section it is for ("Move up: The FAQ").
- The top has no Show and cannot move: "The top always comes first: it carries the next date and Register." The ten
  0.2 sections cannot be deleted, only hidden.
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
- **Phones** (under 768 px) get Show only, with "Reorder, layouts and new sections are on a tablet or computer." The
  page's own split is different: Show's "phones" are screens up to 900 px, "computers" 901 px and up.
- **Saving**: a change to the arrangement saves one second after the last one (`SOON_MS` in `SCEDITCORE.saver`), then
  the preview reloads, keeping its place. Undo and redo cover arrangement changes like any other.
- **The preview**: a tap on a section in the frame selects its row (each section's root carries `data-sc-section`).
- **The changes list** reads: "Moved: The FAQ, now above Book the Circuit", "Hidden on phones: The reel", "Shown
  everywhere: …", "Layout: Records to beat, now Grid", "Added: Text and image, Our story", "Deleted: Quote", and for a
  library section's words the usual label, old and new. Key order is never a change (a jsonb round trip reorders
  object keys).

### Library sections

- Each library section is its own group (`#editor/lib-<id>`) under the home page, with its fields from `LIBRARY` in
  `spec.js`: kicker (the eyebrow line), heading (an h2), rich text, a photo or video picker (ready, shown items from
  `GET site/media`; "None"; "Upload a new one" opens the Media tab), a list of photos (2 to 12, in order), sponsors
  (name, logo shown on white, `https://` site), numbers, a quote with who said it, and a call to action's button and
  target.
- **A call to action's target** can be `window:signup` ("Opens: sign-up for the next event"): only there. Its button opens
  sign-up for the featured event and hides, like every Register button, while no event is ahead.
- **Empty**: a photos section none of whose photos is on the site, or a video section without its video, is not
  drawn; its group says why ("Not on the page: none of its photos is on the site. Choose photos that are shown.").
- Photos in a library section open the page's viewer on a tap; videos have their poster and `preload="metadata"`.
  Photos prepared in the portal are drawn on white before they are encoded (`SCMEDIA`), so a transparent PNG logo
  stays readable on the sponsors' white tiles.

### The announcement banner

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

### Links, sharing, media and history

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

## Themes (step 14)

The team changes the whole public site's look without a developer: a theme and three switches, chosen in Editor Mode's
Look group (`#editor/look`). Ready-made themes only: no colour pickers, no free CSS, no fonts but Barlow Condensed and
Barlow. The portal is not themed, and a theme is never per page or per section.

### The document (schema 3)

- `theme` is `{ id, motion, water, sound }`. The id is one of `THEMES` in `spec.js` (`start-line`, `blue-hour`,
  `low-tide`, `high-contrast`); the switches are booleans, all `true` by default. `validate` refuses an unknown id
  (`/theme/id`, `bad_theme`), a switch that is not a boolean (`bad_switch`) and unknown or missing keys.
- **The upgrade** (`lib/site/upgrade.js`, 2 to 3): the string becomes `{ id: <that string>, motion: true, water: true,
  sound: true }`. A schema 1 document comes up through both steps. Production's version 1 and every step 13 version
  draw exactly as before (`test/site-look.test.js` holds them byte for byte).
- No migration: it is the same jsonb column, `site_changed_keys` (0010) and `countChanges` already count `theme` as one
  key (0011 is step 15's).

### The tokens

Every colour a visitor can see (photos and the logo apart) is a custom property, set once in the same `:root` block in
`site/templates/home.html`, `public/gallery/gallery.css` and `public/pay/pay.css` (a test keeps the three equal), and
used by those files, `public/ui.css` and `public/sections.css`; `public/shore.js` reads the water's colours from them
and `public/ui.js` the canvas art's. The groups: surfaces and ink (`--bg`, `--surface`, `--surface-2`, `--field`,
`--ink`, `--ink-2`, `--line`, `--line-strong`), accents (`--coral`, `--on-coral`, `--gold`, `--navy`, `--on-navy`,
`--deep`, `--sea`, `--coral-hi`, `--coral-lo`), states (`--focus`, `--err`, `--bar`, `--tag-bg`, `--tag-ink`), paper
(`--ink-hi`, `--paper`, `--on-paper`, `--on-paper-2`, `--cream`), the sky and sea behind the hero (`--sky-1` to
`--sky-5`, `--sea-1`, `--sea-2`), the sun (`--sun-1` to `--sun-3`, `--sun-glow`), the particle water (`--water-*`), the
overlays (`--top-bg`, `--dock-bg`, `--band-card`, `--meter-bg`, `--meter-line`, `--shade`, `--scrim`, `--photo-fade`,
`--toast-bg`, `--toast-line`), and type and shape (`--font-d`, `--font-b`, `--text-size`, `--r`, `--r-btn`, `--focus-w`,
`--link-deco`, `--ease`, `--dur-sheet`, and from step 16 three for screens below 360 px: `--foot-narrow`, the footer's
columns, `1fr 1fr` in Start Line, Blue Hour and Low Tide, which is how the footer already was, and `1fr` in High
contrast; `--seg-narrow-flow` and `--seg-narrow-cols`, a row of choices (`.seg` in `ui.css`), `column` and `none` (one
row, as before) except in High contrast, `row` and `repeat(auto-fit,minmax(4.5rem,1fr))`, so it wraps). `ui.css` gives
the last two fallbacks equal to Start Line's, so the portal, which does not set them, is unchanged. Start Line's values are the approved look's, unchanged. `public/admin/admin.css`
sets the ones `ui.css` needs at Start Line's values, so the portal never changes. The Editor frame's own highlight and
the "preview has ended" page keep their literal colours: neither is part of the site's look.

### The themes

| Theme | Line | File |
|---|---|---|
| Start Line | The approved look: night navy, coral and gold, with the sun going down over the water. | none |
| Blue Hour | After sunset: deep indigo and violet, with pink-coral and amber accents. | `public/themes/blue-hour.css` |
| Low Tide | The ocean: deep teal and sea green, with sand accents. | `public/themes/low-tide.css` |
| High contrast | Near-black, white and gold, with larger type: the most readable, in bright sun or for low vision. | `public/themes/high-contrast.css` |

- A theme's file is one `:root` rule that sets every token Start Line defines, and nothing else: no other selector, no
  `var()`, `url()` or `!important`, the fonts, `--ease` and `--dur-sheet` as Start Line's (`test/site-themes.test.js`).
- The renderer links it last in `<head>` on all three pages, a same-origin stylesheet (the pay page's CSP has no
  `'unsafe-inline'`), and writes the theme's `theme-color` meta. Start Line has no file and no link.
- High contrast also underlines every link (`--link-deco`), keeps the hero's words on a plain, near-black sky, has
  4 px focus rings (`--focus-w`) and 112.5% type (`--text-size`); its layout is checked at 390 px.
- `lib/site/themes.js` holds each theme's name, line, five swatches and theme-color (its `--bg`).

**Adding a theme**: its file in `public/themes/` (copy one and change the values); a row in `THEME_LIST` in
`lib/site/themes.js` (id, name, line, five swatches from its file, theme-color, stylesheet); then run
`SC_CONTRAST=1 node --test test/site-themes.test.js` until every pair passes; add its id to `THEMES_14` in
`e2e/support/views.js` for the screenshots and axe, and make the baselines with the "Update screenshots" label.

### The switches

All on by default. Drawn on the server where possible, and the browser obeys too. Words the page no longer shows stay
in the document.

- **Motion off**: what `prefers-reduced-motion` gives, for every visitor. The server writes `data-motion="off"` on
  `<html>`; `ui.css` treats it exactly like the media query (no animation or transition); `ui.js`, `shore.js` and
  `site.js` (`SCSITE.reduced()`) treat it as reduced motion, so the reveals, the counters and the reel's autoplay never
  start. The gallery has no motion of its own beyond `ui.css`.
- **Particle water off**: the painted sky, sun and sea stay; `shore.js` is not loaded, the canvas and the particle meter
  are not drawn, and no WebGL context is ever asked for. Lighter on phones.
- **Sound off**: the reel's sound player is not drawn (the start button, the wave bars, the volume and its words), so
  no AudioContext is ever made. The reel's video and the drone line stay, the line under the video (`.watch-g.one` in
  `sections.css`, which is then linked).
- The Editor's reel and top groups say in one line when a switch leaves their part out.

### Contrast

`test/site-themes.test.js` computes WCAG contrast for every theme from its stylesheet (Start Line from its `:root`
block): 4.5:1 for text, 3:1 for large text, control borders and the focus ring. The pairs: `--ink` and `--ink-2` on
`--bg`, `--surface`, `--surface-2` (and on `--sea` and `--deep`, the band); `--gold` on the surfaces and `--coral` on
`--bg`; `--on-coral` on `--coral`, `--on-navy` on `--gold` and `--navy`, `--tag-ink` on `--tag-bg`; the three banner
tones; `--err` on `--bg` and `--surface`; `--on-paper` and `--on-paper-2` on `--paper`; `--line-strong` and `--focus`
on the surfaces; and the hero's kicker (`--gold`, on `--sky-1` and `--sky-2`, 4.5:1) and heading (`--ink-hi` and
`--gold`, on `--sky-1` to `--sky-4`, 3:1), every stop of the sky behind them. Start Line takes the same test and is not
changed: its heading against `--sky-4` (2.88:1 white, 1.83:1 gold) is below 3:1, recorded in the test as it is.
`SC_CONTRAST=1` prints every ratio. Axe checks the pages themselves (see "Accessibility").

### In Editor Mode (the Look group)

- After "Header and footer" in the outline, on phones too. Four theme cards in one radio group ("Theme"): name, line,
  five swatches and "Now on the site" on the published one; choosing one is announced in the toast. Three switches
  (`role="switch"`), each with its line: Motion "Off: nothing moves or fades in, for everyone.", Particle water "Off:
  the top shows a still painted sunset. Lighter on phones.", Sound "Off: the sound player is not shown, and no sound
  can start."
- A change is structural, as in step 13: it saves one second after the last change, and the preview reloads in the
  chosen theme. Undo and redo cover it.
- The changes list reads "Theme: Start Line → Blue Hour" and "Particle water: on → off" (`lookChanges` in
  `editor-core.js`).

## Forms and the waiver (step 15)

The team adds questions to the four public forms in Editor Mode, without a developer: sign-up, the booking request, the
volunteer form and "Message the team" (the claim window and the pay page take none). The answers are kept with the
sign-up, each person or the message, as they were asked, and each sign-up keeps the waiver it accepted, word for word.
The decisions of December 12, 2026: one answers field, saved with the questions as asked; the server checks each answer
against the questions of the version the visitor saw; the core sign-up fields stay locked; a question never changes a
price; owners and staff both edit and publish.

**Answers are personal information**, handled like contact details: never logged, never in an `audit_log` row, never in
any public route's answer; removed with their sign-up or message; shown only in the portal, the CSV and the team's
emails. The Editor says so above every form's questions: "Ask only what you need, and never for card, bank or ID
numbers."

### The document (schema 4)

- `forms` is `{ signup, booking, volunteer, contact }`, each `{ questions }`, at most 10 a form (`QUESTIONS_MAX` in
  `spec.js`).
- A question is `{ id, label, help, type, required }` and, by its type and form, only:
  - `options` for `choice` and `choices`: 2 to 20, each `{ id, label }`, the label at most 60 characters;
  - `min` and `max` for `number`: whole numbers from -1,000,000 to 1,000,000, or null;
  - `from` and `to` for `date`: `YYYY-MM-DD`, or null;
  - on sign-up only, `ask` (`signup`, once per sign-up, or `person`, for each person), `people` (with `person`:
    `everyone`, `adults` or `youth`) and `events` (empty for every event, or up to 20 event slugs).
- The label is one plain line of at most 120 characters, `help` at most 200 (rich, bold and links only). The seven types:
  `short` (one line, at most 120), `long` (lines, at most 1,000), `choice` (buttons for up to 6 options, a select for
  more), `choices` (tick any), `tick` (one box; required means it must be ticked), `number` and `date`.
- Ids (a question's and an option's) match `^[a-z][a-z0-9-]{1,31}$` and are unique in their form or question. The Editor
  makes a question's id from its first label (`SCEDITCORE.idFrom`) and never changes it after the first save.
- **The core sign-up fields are not questions** and cannot be changed or moved: the names, adult or youth, email, phone,
  the waiver and its signature, the guardian box, photo permission and the privacy note. No answer changes a price.
- **The checks** (`validate`), beyond step 14's: `too_many_questions`, `bad_question_id`, `duplicate_question`,
  `bad_question_type`, `not_flag` (required), `bad_options`, `duplicate_option`, `bad_range` (min after max, from after
  to), `bad_scope` (ask, people, events), and a field the type or form does not take (`bad_range`, `bad_options` or
  `bad_scope` for those, `unknown_key` for anything else).
- **The upgrade** (`lib/site/upgrade.js`, 3 to 4): `forms` with four empty lists, and the 15 words step 15 added
  (`WORDS_15`: the browser's checks on answers, "Not answered", "Your answers") with their default text where the
  document lacks them. With no questions none of them shows, so every earlier version draws as before, and a schema 1, 2
  or 3 version comes up through each step in turn.
- No new column for the document: `site_changed_keys` (replaced in 0011) and `countChanges` count `forms` as one key,
  and a test holds them equal.

### On the page

- With no questions nothing changes, pixel for pixel: the forms add no markup and no class, and the earlier screenshots
  pass unchanged.
- The home page's `#sc-site` block carries `forms` (the four forms' questions) and `version` (the number of the version
  drawn, 0 for the default document). The gallery and the pay page carry neither.
- `SCRULES.questionsFor(form, { event, division })` decides which questions apply, the same rule as `questionsFor` in
  `lib/forms.js` (`test/rules.test.js` keeps them equal). A sign-up question with events is asked only on those
  events.
- `ui.js` draws them with one set of helpers, after each form's own fields:
  - sign-up: each person's questions under that person on step 1 (for their division and the event), the sign-up's own
    on step 2 after the contact details, and every answer in step 4's review ("Your answers", with "Change" back to
    the step);
  - booking: after the request's fields;
  - volunteer: in the role's form, after "Take a spot";
  - "Message the team": in the window, after the message.
- The browser checks each answer in the page's words ("Answer this question.", "Tick this box to go on.", "Choose at
  least one.", "Use a whole number.", "Use a number from 1 to 500.", and the date checks), shows the first problem and
  focuses its field. The server checks again.
- Every form posts `site_version` (when the page has one) and `answers`, `{ <question id>: value }`; on sign-up each
  person's go in `people[i].answers`. `POST /api/register` and `POST /api/message` take bodies of up to 32 KB (10 KB
  before). A claim that sends either is refused (`invalid_claim`).

### The version rules

The server never takes the questions from the browser. It reads the version the page names (`site_form_version` in
0011, through `lib/form-store.js`) and checks every answer against that version's questions (`resolveFormVersion` and
`readAnswers` in `lib/forms.js`):

| The page's version | Answer |
|---|---|
| The live version, or none named | Checked against its questions |
| Stopped being live (the next publish) less than 24 hours ago (`LIVE_GRACE_MS`) | Checked against its questions: a tab left open across a publish still sends |
| Stopped more than 24 hours ago, or a number no version has | 409 `form_changed`, "This form has changed. Reload the page and try again." |
| A version never published (a draft, in the Editor's frame or a shared preview link) | 409 `preview_only`: sign-up "This is a preview, so nothing was sent. Sign up on the live page.", messages "This is a preview, so nothing was sent. Send it from the live page." Nothing is saved |

- 0 is the default document: live while nothing is published, and for 24 hours after the first publish.
- An answer to a question that version does not ask (or does not ask this person, or on this event) is refused with
  `form_changed`; a required question left empty, a value of the wrong kind or out of its range is a 400 on that
  answer's field (`answers.<id>` or `people.<n>.answers.<id>`), in the browser's words.
- **Saved answers** are every question asked, in the form's order, each `{ id, label, type, value, shown }`: the label as
  it was asked, the value as read (text, an option id, option ids in the options' order, `true` or `false`, a whole
  number, `YYYY-MM-DD`, or null) and `shown`, the answer in words (a choice's label, choices' labels joined by "; ",
  "Yes" or "No"), `''` when not answered. At most 32 KB as text (`ANSWERS_MAX_BYTES`), on the sign-up, each person and
  the message, with `form_version`.

### The waiver

- The waiver a sign-up accepts is the version's own words for it: step 3's heading (with the event's name filled in),
  the short text and the full text (`waiverOf` in `lib/forms.js`). `/api/register` hashes `[title, text, full]` as JSON
  in UTF-8 with sha256 (`node:crypto`).
- `waiver_texts` keeps one row per wording ever accepted, by its sha256. `register_signup_v2` inserts it `on conflict
  (sha256) do nothing` and links the sign-up to it (`waiver_id`), with the version whose words they were
  (`waiver_version`). Rows are only ever added: service_role may select and insert, never update or delete, and a
  wording in use cannot be deleted (`on delete restrict`). Sign-ups from before step 15 have none.
- In the Editor, the sign-up window's group (`#editor/window-signup`) says "Changing the waiver changes what new entrants
  agree to. Everyone who signed up before keeps the waiver they accepted." When the draft's waiver differs from the live
  one, the publish sheet says "The waiver changed" and "Publish now" waits for "I have read the new waiver".

### In the portal

- **Sign-ups**: an open sign-up shows its answers ("Answers": the sign-up's own, then each person's under their name),
  and "Accepted the waiver of version N" with "Read it", which opens "The waiver they accepted": the heading, the short
  text and the full text exactly as step 3 showed them, and when the wording was first accepted (`GET waiver?id=`).
  Before step 15: "Signed before waiver versions were kept." The search also finds a sign-up by an answer, as shown.
- **Messages**: a booking request, volunteer offer or message with answers shows them under the message. The team's
  notice email lists them too ("Answers", each "label: answer", in the text and the HTML).
- **The CSV** gains "Waiver version" after "Signed up (New York)", then one column per question asked on the event,
  headed by its label as last asked: the published sign-up form's questions first, in its order, then those no longer
  asked, in the order they first appear. A sign-up question's answer is on each of its people's rows, a person's on
  theirs. The same leading-character rule applies to answers as to every value.

### In Editor Mode (the Forms groups)

- "Forms" in the outline, after Lists: one group per form, `#editor/form-signup`, `form-booking`, `form-volunteer` and
  `form-contact`, named as `FORM_NAMES` in `spec.js`. Each has "Its words" (the form's own window or section group),
  "Show in the preview" (the frame opens the form, `sc-open`), the privacy line, and the questions in order: each row
  with its label, its type in words, Required (or "Must be ticked") and, on sign-up, where it is asked ("Each person:
  youth only · jun15"); Up, Down, Duplicate and Delete (Undo in the toast); drag on a computer; open for its fields.
- **Add a question** opens a picker of the seven types, each with its name and one line. A question's fields: the
  label, help, Required, the options (add, remove, up and down), the least and the most or the earliest and the latest
  day, and on sign-up "Asked" (once per sign-up or for each person), "Who" (everyone, adults only, youth only) and
  "Events" (every event, or the events chosen from the overview's list, newest first). A question the live version asks
  says "Answers already given stay with their sign-ups, as they were asked."
- **Phones** (under 768 px) edit the words only: "Adding and arranging questions is on a tablet or computer."
- **Saving**: adding, moving, deleting and changing a type or a choice are structural, saved one second after the last
  change, and the preview reloads; typing in a question's words saves on the usual timer.
- **The changes list** reads "Sign-up: question added, T-shirt size", "question removed, …", "question changed, …" and
  "questions reordered". "Find any text" also searches each question's label, help and options' labels.
- **On a preview deployment**, as before: drafts save (the live draft), publishing is refused.

## Help, the publish checklist and two editors (step 16)

Editor Mode's last step for 0.3: help written for the team, a checklist before every publish, and a line when someone
else changes the draft. No migration, no new function file, no new library; the public site is as before (see the top
of this file). The help's words are portal words, in portal code: none of them is in the site document.

### Before you publish (the checklist)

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
    description over 155; the banner on but out of its days (its status line's words); a new theme or switch ("The
    whole site changes look: …"); a required question new to sign-up while an event is open ("People who already
    signed up for … were not asked it."); a question no longer asked ("Answers already given stay with their
    sign-ups."); a link the check could not test ("Could not be checked: open it yourself to check.", with the link).
- With nothing in the first two kinds it says **"All clear"**. With no change since the live version: "Nothing has
  changed since the live version.", and Publish is disabled.
- The sheet opens at once; the photos, the events and the link check fill it in (the section is `aria-busy` until they
  have, "Checking links…" while the check runs, at most about 20 seconds). If the check cannot run: "Links were not
  checked", and nothing is blocked. A link's answer is kept in page memory for 10 minutes (not "could not check").
- The same sheet comes up when publishing a restored version. Items in a section that is not drawn are not listed again.

### The link check (`POST site/check-links`)

`lib/site/links.js`, with `node:dns` and `fetch` passed in, so the tests never reach the network.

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
- **The gap**: the built-in `fetch` looks the name up again when it connects, so a name whose answer changes between the
  two lookups could reach an address the first did not show. The check answers only a state, never a body or a header,
  and only to someone signed in.
- **Under the fakes** (`SC_FAKES=1` only): `https://ok.links.example/…` answers 200 and `https://missing.links.example/
  …` 404 (the `.example` refusal is lifted for those two names only); no name is looked up and every other host fails
  as the fakes make it ("could not be checked").

### Help in Editor Mode

- **"Help: how do I…"** at the top of the outline (phones too), and a **"?"** beside each group's title ("Help: How do I
  change the look?") that opens that group's topic (`SCHELP.topicFor`). On a computer the panel covers the preview pane,
  with "Back to the preview"; on a phone it is a full-screen sheet with "Back to editing". Escape closes it and focus
  goes back to the button that opened it.
- A search box ("Search the help") over the topics' titles, keywords and steps, ignoring case and accents. Each topic:
  its title as a question (a heading), 2 to 6 short steps, and **"Take me there"** (an Editor or portal address; the
  Media tab then offers "Back to Editor Mode").
- The topics, in order: How do I change words on the site?; How do I find a word quickly?; How do I add or replace a
  photo or a video?; How do I choose the home strip, the reel and the drone video?; How do I move, hide or show a
  section, or show it on phones or computers only?; How do I add a section?; How do I show an announcement with dates?;
  How do I change the look?; How do I add questions to a form?; How do I change the waiver?; How do I see it on a phone
  before it goes live?; How do I share a preview with someone?; How do I publish, and what does the checklist mean?;
  How do I undo a publish?; What happens when two of us edit at once?; What can't I change here, and where do I change
  it? (prices, dates and spots in the event's Details, results in Results, photo captions in the Media tab; the core
  sign-up fields and the portal itself not at all).
- **"New to Editor Mode?"** at the top of the outline the first time, offering the first, the eleventh and the
  thirteenth topics; "Got it" hides it for good on that browser (`localStorage` `sc-editor-help-seen`, inside a
  try/catch: a browser that refuses storage just shows it again).

### Two people at once (`GET site/state`)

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

### Polish

- **Sponsors**: one tile size in both layouts (row and grid), logos fitted to one greatest height, names centred, and
  the same gap under the heading as other sections' headings (`public/sections.css`). Only `library-sponsors-*` and
  the three themes' `home-everything` views, which carry both Sponsors sections, change.
- **Banner days** in the changes list and the Publish sheet read "Sunday, December 13", and "(nothing)" for no day.
- **High contrast at 320 px**: the footer's headings were cut by about 5 px. Below 360 px the footer's columns follow
  `--foot-narrow` (`site/templates/home.html`), which is `1fr` only in High contrast. A row of choices (the volunteer
  board's events, `.seg` in `ui.css`) was wider than the screen there once six events were listed; below 360 px it
  follows `--seg-narrow-flow` and `--seg-narrow-cols`, which wrap it only in High contrast. Nothing moves at 390 or
  1440, in any theme, or in any other theme at any width (Start Line's own 2 px at 320 px with six events is as it
  was).

## The team portal (Layer 2)

`/admin` is a signed-in portal for the Sunset Circuit team, built phone first. It is plain markup in `public/admin/`
in the Start Line colours and type; the Layer 2 redesign happens elsewhere and is not this code. Every call it makes
goes through `window.SCADMIN` in `public/admin/api.js`. There is no public sign-up of any kind: the first owner is
made by hand (see `README.md`) and everyone after is added from the Team screen.

### Routes

All under `/api/admin/`, JSON in and out, errors in the public routes' shape `{ error: { code, message, field } }`,
and every answer `Cache-Control: no-store`.

| Route | Who | What |
|---|---|---|
| `POST login` | anyone | `{ email, password }`. Sets the cookies. Answers `{ me }` with name, email, role and `must_change_password` |
| `POST logout` | signed in | Ends this session at Supabase and clears both cookies |
| `GET me` | signed in | `{ me }` |
| `POST password` | signed in | `{ current, new }`. Clears `must_change_password` and signs every other session out |
| `GET overview` | owner, staff | Every event (drafts and past included) with status, date, capacity, sign-ups, people going (adults, youth), unpaid sign-ups and what they owe in cents, volunteers and new messages, and from step 8 `updated_at`, `results` (how many), `results_published_at`, `open_claims` and `date_passed` (open or closed after its date), and from step 9 `media` (how many items); also whether email is on, `pass_emails: { waiting, test_addresses, undeliverable }`, `paypal: { configured, env, webhook, links_in_email }`, `media: { configured }` and, for owners only, `payment_flags` (the flagged PayPal payments nobody has dealt with, or null if they could not be read) |
| `GET messages` | owner, staff | Newest first, 50 at a time: `{ messages, next }`. Pass `next` back as `?before=` for the following 50. A claim carries `claim: { result_id, challenge, challenge_name, value, shown }`. From step 15 every message carries `answers` (its saved answers, `[]` for none) |
| `POST messages/status` | owner, staff | `{ id, status }` with `new`, `read` or `done` |
| `GET staff` | owner | The team: name, email, role, active, `must_change_password`, last seen |
| `POST staff` | owner | `{ name, email, role }`. Answers a temporary password once. An address that already has an account (someone deactivated, or an Auth user with no staff row) is re-activated or reused with a new temporary password instead of failing |
| `POST staff/reset` | owner | `{ id }`. A new temporary password, answered once. Not for yourself: use `POST password` |
| `POST staff/update` | owner | `{ id, name, role, active }`. Deactivating ends their sessions at once; re-activating answers a temporary password once |
| `GET event?slug=` | owner, staff | One event, drafts and past ones included: `{ today, event, totals, registrations, email: { configured }, paypal: { configured, env } }`, every sign-up with its people, `pass_email` (how its latest pass email went) and `paypal` (null, or `{ paid_online, payments, flags }`). From step 8 `event` holds every field, `updated_at` and `can_delete`, and the answer a short `results` summary; from step 9 also `media` (how many items), and `can_delete` is false while the event has any. From step 15 each sign-up also has `answers`, `form_version` and `waiver` (`{ id, version }`, or null before step 15), and each person `answers` |
| `POST event/create` | owner | `{ slug, name, event_date, ... }`: any of the event's fields. Always a draft. Answers `{ event }`. 409 `slug_taken` |
| `POST event/update` | owner | `{ slug, updated_at, ...changed }`: only the fields that changed, with the `updated_at` it loaded. Answers `{ event, warnings }`, or 409 `changed_elsewhere` with `event` as it is now and nothing saved |
| `POST event/delete` | owner | `{ slug }`. Only a draft with no sign-ups, messages, emails or results (409 `in_use`) |
| `GET results?event=` | owner, staff | The Results screen: the event's challenges in its order, each with its results best first (place, points, the shown value, who entered or changed it and when), its record and the record offer; open claims; the four records; and name suggestions (checked-in entrants as first name and last initial, and names on the event's other challenges, never a full name) |
| `POST results/save` | owner, staff | `{ event, challenge, id, name, value, request_id }`. No `id` adds (idempotent on `request_id`); an `id` changes that result. From the event's date on (409 `not_yet`) |
| `POST results/remove` | owner, staff | `{ id }`. Its open claims are closed; a record made from it stays |
| `POST results/publish` | owner, staff | `{ event, published }`. Publishing: anyone on the team. Taking down (`published: false`): owners only (403) |
| `POST record/set` | owner, staff | `{ result_id }`: make a result the record (anyone on the team). `{ challenge, name, value, date }`: by hand (owners only, 403) |
| `POST claims/assign` | owner, staff | `{ id }` of a claim: names the result, marks the claim done and every other open claim on that result done |
| `POST claims/dismiss` | owner, staff | `{ id }`: marks the claim done and changes nothing else |
| `POST checkin` | owner, staff | `{ registration_id, entrant_ids, checked_in }`. Leave `entrant_ids` out for everyone on the sign-up. `checked_in: false` undoes |
| `POST payment` | owner, staff | `{ registration_id, status, method, note }`. `comp` and `refunded`, and any change to a comp or refunded sign-up, are owner only, and so is any change to a sign-up PayPal marked paid (403 `payment_online`) |
| `POST payments/resolve` | owner | `{ id }` of a flagged PayPal payment: it has been dealt with in PayPal. Answers `{ changed, payment_flags }` |
| `POST registration/update` | owner | `{ registration_id, contact_email, contact_phone, people: [{ id, name }] }` |
| `POST registration/remove` | owner | `{ registration_id, reason, payment_status }`. Deletes the sign-up and its people; its places are free at once |
| `GET export?event=` | owner | The event's entrants as a CSV download, one row per person. From step 15 with "Waiver version" and a column per question |
| `GET waiver?id=` | owner, staff | Step 15: one waiver wording a sign-up accepted, `{ waiver: { id, title, text, full, first_used_at } }`, word for word. 400 `invalid`, 404 `not_found` |
| `GET emails` | owner | The email history, newest first, 50 at a time: `{ emails, next, unfinished, email }`. Optional `?event=`, `?kind=` (`event_message`, `pass`, `team_notice`, `test`) and `?before=` |
| `GET email?id=` | owner | One email with its subject, body and every recipient's address, status, reason and time |
| `POST email/preview` | owner | `{ event, audience, registration_ids, subject, body, include_pass }`. Saves nothing. Answers how many emails and sign-ups, the test addresses left out, the text as the first recipient gets it, the daily count and whether email is on |
| `POST email/test` | owner | The same, plus `request_id`. One email to the signed-in owner's own address, with "Test:" before the subject |
| `POST email/send` | owner | The same, plus `request_id` and `expected_count`. Saves the message and queues one recipient per address: `{ id, replayed, counts }` |
| `POST email/continue` | owner | `{ id }`. Sends the next batch: `{ batch, email, left, busy_elsewhere }` |
| `POST email/stop` | owner | `{ id }`. Everyone still queued is marked not sent, `stopped`. Works with email off |
| `POST email/retry` | owner | `{ id }`. Puts the failures that may yet work back in the queue; Continue sends them |
| `POST passes/send` | owner | `{ event, after }`, both optional. Sends the next batch of waiting pass emails: `{ batch, after, left, pass_emails }` |
| `POST pass/resend` | owner, staff | `{ registration_id, request_id }`. One sign-up's pass, to its address now |
| `GET media?event=` | owner, staff | An event's Photos part, or without `event` the Media tab: `{ event, items, places, storage, unfinished, events, permission, media: { configured }, limits }`. Each item has its words, places, files, who uploaded and changed it, and `can_delete` for the person asking; from step 13 also `on_site: { published, draft }`, where the live version and the draft of the site document use it, in words (empty lists when the document could not be read) |
| `POST media/upload` | owner, staff | `{ request_id, event, kind, width, height, duration, files: [{ role, type, size }] }`. A hidden `uploading` row and `uploads: [{ role, url, type, size, valid_until }]`, one presigned PUT per file. 503 `media_off`, 409 `storage_full` |
| `POST media/confirm` | owner, staff | `{ id }`. Checks both files with `head()`; 409 `upload_incomplete` with `problem`, or the row ready and hidden |
| `POST media/update` | owner, staff | `{ id, ...changed }`: any of `caption`, `alt`, `note`, `date_label`, `credit`, `focus`, `visible`, `event`. 409 `alt_required`, `caption_required`, `not_ready`. From step 13 a change to an item the published site document uses clears the tag `site` (a failed purge is logged and the change stands) |
| `POST media/place` | owner, staff | `{ list, event, ids }`: `event` (exactly that event's ready items, 409 `list_changed`), `gallery`, or `home` (at most four photos, 409 `photos_only`) |
| `POST media/feature` | owner, staff | `{ id, feature }`: `reel`, `drone` or null. Ready videos only (409 `videos_only`) |
| `POST media/delete` | owner, staff | `{ id }`. Owners anything; staff only their own upload that has never been shown (403). Blob first, then the row; 502 `storage_unavailable` leaves the row. From step 13 deleting an item the published site document uses clears the tag `site` |
| `POST media/clear` | owner | Deletes the uploads unfinished for more than 24 hours, files first |
| `GET site` | owner, staff | The site document: `{ draft, published, versions, spec, default, publish_here }`. The draft and the published version with their documents, the last 50 versions without, the spec the editor follows, the default document, and false on a preview. From step 12 each version also has `changed_keys` (from its audit row, or null), and from step 13 `first_version` (true when there was no live version to compare it with). Every document is upgraded to the current schema first |
| `GET site/version?id=` | owner, staff | One version with its document: `{ version }` |
| `POST site/draft` | owner, staff | `{ doc, updated_at, note }`, a body of up to 272 KB. The document is upgraded and checked first: 400 `invalid_document` with `errors` (every one) and nothing saved. `updated_at` is the draft's as loaded, or null when there was none; 409 `changed_elsewhere` with `draft` otherwise. Answers `{ created, draft }` |
| `POST site/publish` | owner, staff | `{ id, updated_at }`. Checked again, published (the old published version archived), and the tag `site` cleared: `{ published, previous, cache: 'cleared' or 'not_cleared' }`. 409 `publish_on_live_site` on a preview, `changed_elsewhere` for a stale `updated_at` |
| `POST site/discard` | owner, staff | `{ id, updated_at }`. The draft is archived, not deleted: `{ discarded }` |
| `POST site/restore` | owner, staff | `{ id }` of any version. A new draft with its document: `{ draft }`. 409 `draft_exists` while there is a draft |
| `POST site/preview-link` | owner, staff | `{ id, kind, page }`: `kind` `frame` (2 hours, the Editor's own pane) or `share` (24 hours), `page` `home` (the default), `gallery` or `pay`. `{ url, expires_at }`, the version's preview address on this site. 404 `not_found`, 503 `preview_off` without `SUPABASE_SECRET_KEY`. One `site_preview_link` audit row |
| `GET site/state` | owner, staff | Step 16: where the draft and the live version stand, for Editor Mode's check every 30 seconds: `{ draft, published, discarded }` with numbers, times and names (and `*_by_you`), no documents. `no-store` |
| `POST site/check-links` | owner, staff | Step 16: `{ urls }`, 1 to 40 distinct `https://` addresses. `{ results: [{ url, state, status }] }` (`ok`, `not_found`, `server_error`, `no_such_site`, `could_not_check`). 400 `not_https`, `too_many`; 429 after 10 calls in 10 minutes per staff member. Keeps nothing, no audit row (see "The link check") |
| `GET site/media` | owner, staff | Editor Mode's photo picker: `{ photos, videos, showing: { home, reel, drone, gallery }, media: { configured } }`. The ready, shown photos (`id`, `kind`, `visible`, `thumb_url`, `url`, `caption`, `alt`, `event_name`, `event_date`) and from step 13 the ready, shown videos (the same, with `url` null), for the library sections, what the four home places, the reel and the drone slot show, and how many items the gallery shows. Nothing about who uploaded or changed an item |

The dispatcher checks, in this order: the route (404, or 405 with `Allow`); for a POST, that it comes from this
site and is JSON (403 `cross_origin`, 415 `not_json`) before anything is read; the session (401 `signed_out`, or 503
when Auth cannot be reached); the staff row (missing or inactive is 401 `signed_out`); `must_change_password` (403
`password_change_required` on everything but `me`, `password` and `logout`); the role (403 `forbidden`). A POST must
carry an `Origin` that matches the site, or `Sec-Fetch-Site: same-origin` when Origin is missing.

Roles: `staff` do the day-of work and see everything: they check people in, mark sign-ups paid or unpaid, enter,
change, remove and publish results, make a result the record and deal with claims. Team changes, adding, editing and
deleting events, corrections, removals, comp and refunded, exports, emailing entrants, the waiting passes, the email
history, taking results down and setting a record by hand are for `owner` only; anyone on the team may email one
sign-up its pass again. From step 9 staff also upload photos and videos, write their words, show and hide them, set
every place and slot, and delete their own uploads that have never been shown; owners delete any item and clear
unfinished uploads. From step 11 owners and staff both save, publish, discard and restore versions of the site
document, and from step 12 both use Editor Mode and make preview links. An owner cannot demote,
deactivate or reset themself, at least one active owner always remains, and nobody is ever deleted.

### Entrants, payments and check-in

The event screen is `/admin/#event/<slug>`, reached from an event's card on the overview, so a reload stays on it.

- `GET event` answers, per sign-up: `id`, `pass_code`, `signed_up_at`, `contact_email`, `contact_phone`, `news_opt_in`,
  `photo_permission`, `privacy_note`, `waiver_name`, `total_cents`, `payment_status`, `payment_method`,
  `payment_note`, `paid_at`, `paid_by` (a name) and `people` in sign-up order, each with `id`, `name`, `division`,
  `checked_in_at` and `checked_in_by` (a name), and from step 15 the sign-up's `answers`, `form_version` and `waiver`,
  and each person's `answers`. `totals`: registrations, people, adults, youth, checked_in,
  unpaid_registrations, owed_cents, capacity, spots_left.
- Every change answers `{ changed, registration, totals }`: the sign-up as saved and the event's numbers. For a
  check-in `changed` is how many people changed; otherwise true or false. A change that changes nothing adds no
  audit row.
- Payments are marked by hand for the sign-up's whole total; there are no part payments. Free and hosted sign-ups
  are `free` and refuse every payment change (409 `payment_free`). `paid` needs a method: cash, card, paypal, venmo,
  zelle, bitcoin or other (400 `method_required`), takes an optional note of at most 200 characters, and records
  when and who; changing a paid sign-up's method keeps the first time. Only `paid` takes a method and `unpaid` takes
  no note. Back to `unpaid` clears the method, the note, the time and who. `comp` and `refunded` are owner only (403
  `forbidden`), and so is any change to a sign-up that is already comp or refunded. Refunded comes only from paid
  (409 `not_paid`) and keeps the method and the time.
- From step 7 a sign-up can also be paid online, and PayPal marks it: `paid`, method `paypal`, `paid_at` the capture
  time, `paid_by` null, the capture id in `payment_ref`. Only an owner can change such a sign-up's payment (403
  `payment_online` for staff), after the screen warns that the money stays in PayPal. Marking `paypal` by hand, for a
  payment taken outside the site, stays open to staff. See "Paying online".
- Check-in: `entrant_ids` left out means everyone on the sign-up; otherwise 1 to 8 of its people (409
  `people_changed` for anyone not on it). Checking in sets the time and who only for people not already in, so the
  first time stays; undoing clears both. It works whatever the payment status; the screen shows an unpaid sign-up's
  debt in a gold box with "Paid, check in" (one tap per method) beside "Check in, still owes".
- Corrections (owner): the contact email, the phone (empty removes it) and any of the people's names. Adult or youth,
  and adding or removing people, change the fee: a `division` key is refused (400 `people_fixed`) and the screen
  says to remove the sign-up and sign up again.
- Removal (owner): the reason is 1 to 200 characters. `payment_status` is the status the owner saw; if it has
  changed meanwhile nothing is removed (409 `payment_changed`). The sign-up and its people go in one transaction.
  The screen first asks for the last four characters of the pass code and, for a paid sign-up, says what was paid.
  The removal also deletes the sign-up's privacy-note message, if it sent one, and blanks its address in the email
  history (each email's status and time are kept). The audit row keeps the pass code, adult and youth counts, people
  checked in, total, payment status and method, the reason and how many messages and email addresses went: never
  names or contact details.
- Export (owner): `text/csv; charset=utf-8`, `Content-Disposition: attachment` named
  `sunset-circuit-<slug>-entrants-<New York date>.csv`, `Cache-Control: no-store`. UTF-8 with a byte-order mark,
  CRLF lines, one row per person: event, pass code, name, adult or youth, contact email, phone, payment status,
  method, sign-up total in dollars (on the sign-up's first row only, so the column adds up to the event's total),
  checked-in time in New York, photo permission, news opt-in, signed-up time in New
  York; from step 15 the waiver version, then one column per question asked on the event (see "Forms and the waiver
  (step 15)"). A value starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe. The export is
  written to `audit_log` first; if that fails, no file leaves.
- A sign-up that is gone answers 404 `not_found`. Every change locks the sign-up's row, so of two phones at once the
  second waits, sees the first's result, changes nothing more, and both end with the same state.
- The screen never shows a change before the server confirms it. While one is on its way the sign-up is busy and no
  reload runs. A failure says so in plain words, the row shows what was last saved, and pressing again is safe.
  "Paid, check in" is two calls, payment first. The list reloads with Refresh, every 60 seconds and when the tab is
  looked at again (not while saving, nor while typing in a box in the list), keeping the search, the open sign-up,
  typed text, focus and the scroll position. Times show in America/New_York.

### Emailing entrants

The composer opens with "Email entrants" on an event's screen (owners). The Email tab holds the history.

- Who: everyone on the event, the unpaid, or sign-ups picked by hand (1 to 500, all on that event), on any event,
  past ones included. Addresses come only from the database; no route takes an address to send to, except that the
  test goes to the signed-in owner's own address from their staff row. One email per address, compared without regard
  to case, each sent on its own: never a shared To, Cc or Bcc. Reserved test addresses are left out and listed in the
  preview. Event messages only: `news_opt_in` is not used and there is no unsubscribe link, and the composer says so.
- The message: a subject of 1 to 120 characters on one line, and a plain-text body of 1 to 5,000 characters.
  Everything is escaped; only text starting with `https://` becomes a link. `include_pass` adds each sign-up's
  people, pass code and what is owed or paid, and, when paying online is on and `SITE_URL` is set, "Pay now online:
  <link>" under each unpaid sign-up (its own link only). Every email ends "You are getting this because you signed up for
  {event} on {date}.", the team name and the site. From and Reply-To are the pass email's.
- Send: the preview's count goes back as `expected_count`; if the audience has changed since, nothing is saved (409
  `audience_changed` with the new number, or `selection_changed`). Otherwise one `email_log` row and one queued
  recipient per address are saved in one transaction. The same `request_id` answers the first message again.
- Batches: the page calls `email/continue` again and again. Each call takes at most 10 queued recipients (row locks
  with `skip locked`, then `claimed_at`), sends them through `sendEmail()` one at a time, 250 ms apart, for at most
  about 20 seconds, and releases what it did not get to. Two tabs never take the same recipient; a claim older than
  five minutes belongs to a call that died and is taken again. The idempotency key is the same on every try, so
  Resend delivers it once. At take time a recipient whose sign-ups were removed, whose address changed or who is no
  longer unpaid (for the unpaid) is marked not sent with that reason. A sent recipient never becomes anything else.
- Quota: on `daily_quota_exceeded` or `monthly_quota_exceeded` sending stops, the rest stay queued, and the screen
  says when it can go on (Resend's daily quota resets at midnight UTC, shown in New York time; the monthly one has no
  fixed time). `rate_limit_exceeded` and `concurrent_idempotent_requests` put the recipient back and the page waits
  1.5 seconds. `invalid_idempotent_request` means Resend already took that key: it is recorded as sent.
- Stop marks everyone still queued as not sent, `stopped`. Retry puts failures back in the queue, except those that
  can never work: an HTTP 422 from Resend (a refused address or message) and `invalid_recipient`. Every other failure
  (403, 5xx, a timeout, a network error) can be retried. The test and "pass again" are sent at once and are never
  held: a quota there is a failure.
- Waiting passes (owner): the same sign-ups as `scripts/send-pending-passes.mjs` (events open or closed and still to
  come, no pass recorded as sent), in batches from the overview, with a count that follows. Test addresses are
  counted apart, and so (from step 7) are passes Resend refused for good (an HTTP 422, or not an address), shown as
  "N could not be delivered": sending those again cannot work, so they are neither counted as waiting nor taken. The
  script stays as it is. The pass, from here and from "pass again", carries the pay link as at sign-up.
- Pass again (owner and staff): the open sign-up says how its pass email went and offers "Email the pass again" (or
  "Send the pass to the new address" after an address correction). Each press carries a new `request_id`; a second
  pass to the same sign-up within a minute is refused (409 `too_soon`, with `retry_after` in seconds).
- History: newest first, with when, kind, event, subject, who sent it or "Automatic" (passes at sign-up and team
  notices), and counts. Unfinished messages sit at the top with Continue and Stop. The detail lists each recipient's
  address, status, reason in plain words and time, with "Try the N that failed again" when some can be retried.
- Leaving the screen loses nothing: a saved message waits in the history to be continued. Typed text survives a
  redraw and a reload of the list; nothing is kept in browser storage.
- Vercel: `api/admin.js` has `maxDuration` 60 (Hobby with Fluid compute allows up to 300). A batch stays well under
  it, and the page allows each call 58 seconds.

### Events, results, records and claims (step 8)

The event screen has three parts, each with its own address: `#event/<slug>` (Sign-ups), `#event/<slug>/results` and
`#event/<slug>/details`, and from step 9 a fourth, `#event/<slug>/photos` (see "Photos and video"). A new event is `#new-event` (owners). Details is editable by owners and read-only for staff.

**Events** (`lib/admin/events.js`, `admin_event_*` in 0008):

- Fields: `slug` (set at creation, never changed, `^[a-z0-9][a-z0-9-]{1,31}$`, unique: 409 `slug_taken`; the screen
  suggests one from the date, `jan16`), `name` (1 to 60, one line), `event_date`, `checkin_time`, `start_time`,
  `sunset_time` (optional, `HH:MM`), `venue`, `address`, `city` (optional, at most 80), `kind` (free, paid or hosted, by
  the `lib/fees.js` rules: paid needs a fee above 0, free and hosted keep both guest fees at 0, the host fields are for
  hosted only), `fee_adult_cents`, `fee_youth_cents` (dollars in the form, cents over the wire, at most $1,000),
  `capacity` (optional, 1 to 2000), `host_fee_cents`, `host_up_to`, `status`, `challenges` (1 to 4 of run, pushups,
  squats and plank, each once, in the order they are run: the board's tab order; a new event gets all four) and
  `schedule` (0 to 20 lines `{ time, title, note }`, title 1 to 40, note at most 80, kept in time order).
- A new event is always a draft. `open` only if its date is today or later (409 `date_passed`); `past` only if it is
  today or earlier (409 `date_ahead`). These two are checked only when the status or the date changes. Back to draft,
  or a new `kind`, while it has sign-ups: 409 `has_signups`. Taking off a challenge that has results: 409
  `has_results`. Delete: only a draft with no sign-ups, messages, emails or results (409 `in_use`).
- Allowed with a warning, before saving and in the answer's `warnings`: capacity below the people going
  (`capacity_below_going`), a new date on an event with sign-ups (`date_moved`, with "Email entrants"), new fees on an
  event with sign-ups (`fees_new_signups_only`: they apply to new sign-ups only).
- **Two phones.** An update carries the `updated_at` it loaded. If the row has changed since, nothing is saved: 409
  `changed_elsewhere` with the event as it is now, which the screen shows. `events.updated_at` is moved by a trigger on
  every change to the event's details, from anywhere (the portal, a script, the SQL editor), but not by publishing.
- The overview's card shows the results state (none yet, "N results, not published", "Results live"), claims to
  check, and for an open or closed event after its date "Date passed: mark it past" with a button (owners).

**Results** (`lib/challenges.js`, `lib/results.js`):

- One row per result: event, challenge, athlete name, value, and who entered and last changed it and when. Values are
  whole numbers: a time (run, plank) is 1 to 3599 seconds, typed and shown as `m:ss` (`1:18`, `118` and `78` are all
  78); reps (pushups, squats) 1 to 999. The four challenges, their unit and which way is best are constants in
  `lib/challenges.js`, `public/data.js` and `public/rules.js`, and a test keeps them equal.
- Names are 1 to 40 characters on one line, shown as typed. Empty is unclaimed: shown as "Unknown Athlete" with an
  Unclaimed tag. One result per name per challenge per event, compared without regard to case (409 `name_taken`);
  unclaimed results are exempt.
- Ranking: best first. Equal values share a place and the same points, and the next place skips (1, 1, 3). Points are
  the sample rule: 10 for first, one fewer for each place after, never below 1. The overall standings add each
  athlete's points across the challenges (names compared without regard to case; each unclaimed result is its own
  row).
- Entering, changing and removing results: owners and staff, from the event's date on (409 `not_yet`). Adding is
  idempotent on `request_id`.
- Publishing: results show on the public site only once published (`results_published_at`). Owners and staff publish
  (not a draft, not before the date, not with no results); only owners take results down. After publishing, every
  saved change shows at the next load.

**Records:** one per challenge (`records`): name, value, date, and the event and result it came from while they
exist. A saved, named result on a published event that strictly beats its record gets "Make it the record" (owners and
staff). Owners can also set one by hand (a date from 2000 to today). A record never changes by itself: not when its
result is changed or removed, and not when a better result is entered.

**Claims:** `POST /api/message` with `{ request_id, kind: 'claim', name, details: { result_id }, website }`. The name
follows the results' rules; no email or phone. The rate limit (6 per 10 minutes) and the honeypot apply.
`submit_message` checks the result exists, is on a published event and is unclaimed (409 `claimed`, 404
`result_not_found`), and that the name has no result in that challenge (409 `name_taken`). The team inbox gets a notice
with the event, challenge, value and claimed name. In the portal, Messages shows "Result claim" with a link to the
event's Results, where open claims sit at the top. **Assign** names the result, marks the claim done and every other
open claim on that result done; **Dismiss** marks it done and changes nothing else. Owners and staff do both. Removing
a result closes its claims.

**The public board** (`GET /api/results`, `public_results()`): `{ events: [{ slug, name, date, challenges: [{
challenge, results: [{ id, name, value, shown }] }] }], records: [{ challenge, name, value, shown, date }] }`, events
newest first, results best first, an unclaimed result's name `null`. Only non-draft events with published results.
Never anything unpublished, a claim, an entered-by, or anything from sign-ups.

### Sessions

- Two cookies, `__Host-sc-access` (the Supabase access token, as long as it lives) and `__Host-sc-refresh` (the
  refresh token, 30 days, written again every time it is used). Both `HttpOnly`, `Secure`, `SameSite=Lax`,
  `Path=/`, no `Domain`. Page scripts cannot read them. Only sign-in, a refresh, a password change and sign-out
  write them; a refused session never clears them, so a late answer cannot wipe cookies another request has just
  renewed.
- Every request checks the access token with the Auth server (`getUser`), which notices a revoked session at once.
  An expired token is refreshed once and the new cookies go on the answer. Two requests that refresh together both
  succeed: Auth answers a reused refresh token within its reuse interval (10 seconds by default), and `api.js`
  checks `me` once more before treating a 401 as signed out.
- Sign-in, refresh and token checks run on a new supabase-js client per call, with the publishable key and no
  stored session or auto refresh. The secret-key client in `lib/db.js` is used for the database and `auth.admin.*`
  only. Never sign a person in on it.
- Old sessions stop at once after a password change (Auth deletes every session of a user whose password changes;
  the portal then signs in afresh and calls `signOut('others')`), a reset (the same, then `signOut('global')`) and a
  deactivation (the portal refuses an inactive staff row on every request, and Auth gets an unknowable password and
  a ban).
- Passwords are 12 to 72 characters (and at most 72 bytes, the bcrypt limit), not the current one and not the
  person's email, with no composition rules. Temporary passwords look like `7K4M-XR9W-H3AY-M2FW`: 16 characters
  from the pass-code alphabet, made on the server, answered once, never stored or logged.
- Sign-in is rate limited with the existing limiter: 20 tries per connection in 10 minutes and 10 per address in 15
  minutes, counted right or wrong (`login` and `login_email` in `lib/ratelimit.js`). A password change counts too.
- Every sign-in, sign-out, team change, password change, password reset and message status change is one row in
  `audit_log`, and so is every payment change, check-in or undo, correction, removal and export, and every message to entrants
  saved, batch sent, stopped or retried, test, batch of waiting passes and pass sent again, with who did it and counts,
  and every flagged PayPal payment an owner marks as dealt with. From step 8 also every event created, changed or
  deleted (with the field names), result saved or removed, publish and take-down, record set and claim assigned or
  dismissed, with ids, counts, challenges and field names. From step 9 also every upload started and confirmed,
  item changed (with the field names), list reordered, slot set, item deleted and batch of unfinished uploads
  cleared, with ids, kinds, counts, bytes and field names. From step 11 also every site draft saved, version
  published, draft discarded and version restored, with version numbers and changed-key counts, and from step 12 every
preview link made (`site_preview_link`, with the version number and the kind; never the token or the link). Step 16's
`site/state` and `site/check-links` write no audit row. Never an address, a
  subject or a body, never an athlete's or entrant's name, never a caption, alt text, note, credit or file name, and
  never a word of the site document.

### Supabase Auth settings

In the Supabase dashboard for "Sunset Circuit Supabase", Authentication:

- Turn off "Allow new users to sign up". People are only ever created by the portal.
- Leave the password requirements at none (or at most a minimum length of 16), or Auth refuses the temporary
  passwords and the portal says so.
- Keep refresh token rotation on and the reuse interval at its default of 10 seconds.

## Run it locally

```bash
npm install
vercel link --yes --project suncirc --scope aquatic-17b9f112
vercel env pull .env.local
vercel dev
```

Then open http://localhost:3000 for the site and http://localhost:3000/admin/ for the portal. The portal's
`__Host-` cookies are `Secure`: Chrome and Firefox keep them on `http://localhost`, Safari does not. http://localhost:3000/api/health answers 500 here until
`SUPABASE_URL` and `SUPABASE_SECRET_KEY` are set for Development; until then check it on the preview deployment.
The pages are drawn by `api/page.js`, so `npx serve public` no longer shows them. `node scripts/dev-server.mjs`
serves everything at https://localhost:3443 with no accounts: with no database it draws the default document (and logs
`page: site_unreadable db_not_configured`), with the local stack whatever is published there.

Run the tests (no database needed):

```bash
npm test
```

Seed the events and the past results from `public/data.js`. Both add only what is missing (an event, an empty running
order, an event's results, a record), so a second run changes nothing. `--dry-run` says what would change; `--sql`
prints the same change as one transaction to paste into the Supabase SQL editor, and needs no variables:

```bash
node scripts/seed-events.mjs --dry-run
node scripts/seed-events.mjs
node scripts/seed-results.mjs --dry-run
node scripts/seed-results.mjs
node scripts/seed-results.mjs --sql > seed-results.sql
```

Seed the photos and the reel (after `seed-results`, whose past events they go on). It adds only items whose file the
table does not have, and takes a place only where it is free:

```bash
node scripts/seed-media.mjs --dry-run
node scripts/seed-media.mjs
node scripts/seed-media.mjs --sql > seed-media.sql
```

`node scripts/seed-events.mjs --overwrite` writes the existing events' `data.js` columns again, as the script did up to
step 7, but never their status or running order.

Email the pass to sign-ups that have none recorded as sent (after turning email on). It needs the Supabase and email
variables, for example from `vercel env pull .env.local --environment=production`, prints counts only, sends at most
four a second and stops at the first `daily_quota_exceeded`:

```bash
node scripts/send-pending-passes.mjs --dry-run
node scripts/send-pending-passes.mjs --event dec19
node scripts/send-pending-passes.mjs
```

## Testing (step 10)

A pull request merges only when CI is green. CI (`.github/workflows/ci.yml`) runs on every pull request and every push
to main, needs no secret, and never uses the Vercel project or the hosted Supabase project: everything runs against
the Supabase CLI's local stack and the fakes below.

### The three kinds of test

| Kind | Where | Run | Needs |
|---|---|---|---|
| Unit | `test/*.test.js` | `npm test` | Nothing: no Docker, no network, a few seconds. The database tests in `test/db/` skip |
| Database | `test/db/*.test.js` | `npm run test:db` | The local stack and the seed |
| Browser | `e2e/journeys/` (journeys), `e2e/visual/` (screenshots), `e2e/a11y/` (axe) | `npm run test:e2e`, `npm run test:visual`, `npm run test:a11y` | The local stack. Each run seeds afresh and starts the dev server with the fakes (or uses the one `npm run dev:local` started) |

To run everything on a laptop (Docker needed):

```bash
npm ci
npx playwright install chromium webkit   # once
node scripts/local-stack.mjs             # the stack and .env.test
node scripts/test-seed.mjs
npm test && npm run test:db && npm run test:e2e && npm run test:a11y
```

`npm run dev:local` starts the stack, seeds and serves the site at https://localhost:3443 with the fakes on, to look
around by hand; the two accounts' addresses and passwords are in `.env.test`.

- **The database tests** cover: all eleven migrations applied from scratch, in order, on an empty database; the lockdown
  (with the publishable key every table answers nothing and every function is refused, and `anon` and `authenticated`
  hold no privilege on any table, sequence or function); the races (two sign-ups for the last spot, two check-ins of
  one person, two saves of one event with the same `updated_at`, three tabs taking one message's recipients); and a
  sample of refusals (`date_passed`, `has_signups`, `payment_online`, `alt_required`, `storage_full`). From step 11
  `test/db/site.test.js`: 0010 in place and locked down, one draft and one published at most, two publishes and two
  saves at once, restore, the table's checks, and audit rows with numbers only. It removes every site version before
  and after, so the browser tests start with nothing published. From step 15 `test/db/forms.test.js`: 0011 in place and
  locked down (service_role cannot update or delete a `waiver_texts` row, and the old functions keep their argument
  lists), answers and the waiver saved by `register_signup_v2`, one shared waiver row however many sign-ups race to
  accept a new wording, the last spot with answers, the old `register_signup` and `submit_message` still saving as
  before, answers in the team notice and in Messages, a removal taking the answers with it, `site_form_version` with the
  version rules, and `site_changed_keys` equal to `countChanges`.
- **The journeys** run in Chromium at 1440 wide; those tagged `@phone` also in WebKit as an iPhone (WebKit runs in CI;
  install it locally to run it there). Every page runs in New York time with reduced motion, which the site supports:
  the particle water renders in software on CI runners and would otherwise hold the main thread.
- **Find things by role and visible text.** No test ids are added to the site. The only ids tests use are the
  honeypot fields (hidden by design) and, to frame a screenshot or an axe scan, the public page's section ids.
- **Test data** (`test/fixtures/seed.json`): events in 2030, made-up names, `@example.com` addresses. A journey makes
  its own sign-ups with a unique suffix, so it can run again on the same data. Deliverable test addresses use the
  `.local` domain `e2e.sunset-circuit.local`: it is not on the reserved list, so its email reaches the Resend fake,
  and it can never receive real mail. The seed empties the local database first and refuses one that is not on this
  machine; so do the database tests.
- **`.env.test`** (git-ignored, mode 0600) holds the local stack's values under the names the code reads
  (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`), `SC_TEST_DB_URL`, and the owner's and staff
  member's passwords, made fresh on every seed. Never print or commit it.

### The local stack

`supabase/config.toml` is for the local stack only, with public sign-up off in Auth. The CLI version is pinned in
`package.json` (`config.supabase_cli`, 3.6.0) and CI installs that one. The CLI takes each migration's number as its
version: `0001_init.sql` to `0011_forms.sql` apply as they are, as versions 0001 to 0011, and are not renamed.
`scripts/local-stack.mjs` writes `.env.test` from `supabase status -o env --override-name ...`.

### The fakes

No test reaches Resend, PayPal or Vercel Blob. Server side, `scripts/dev-server.mjs` with `SC_FAKES=1` (never in a
deployment) wraps the process's `fetch`: requests to `api.resend.com`, `api-m.sandbox.paypal.com` and Blob's API are
answered by `scripts/fakes.mjs`, Supabase and loopback go through, and every other host fails as a network error
would.

- **Resend** keeps every email (from, to, subject, text, HTML, idempotency key) and answers the same key with the
  first id.
- **PayPal** makes orders and captures; an order waits for approval, which says how its capture goes: approved,
  pending or declined. The same `PayPal-Request-Id` answers the first result, so nothing is captured twice.
- **Blob** signs uploads, keeps the bytes sent to the presigned URL and answers `head()` truthfully.
- **The link check** (step 16): `https://ok.links.example/…` answers 200 and `https://missing.links.example/…` 404;
  no name is looked up, and every other address is "could not be checked" (the default document's footer links to
  `sunset-circuit.com` are always "Good to know" in the tests).
- **In the browser** Playwright's `page.route` stands in for the presigned `PUT` to `vercel.com/api/blob`, Blob's
  public host and PayPal's approval page (which sends the browser back to `/pay?paypal=return&token=<order id>`).
- **On or off per test.** `/__test/settings` turns email, PayPal and Blob on or off by setting or removing the same
  environment variables the code reads (fake values). Each is tested both ways; after every test all three are on.
  From step 12 `{ preview: true }` sets `VERCEL_ENV=preview`, so publishing is refused as on a preview deployment;
  after every test it is off again.
  `{ database: false }` makes every request from the server to Supabase fail as with the database stopped (the stack
  keeps running); after every test it is reachable again.

### Screenshots

`e2e/visual/screens.spec.js` photographs every page and window in `e2e/support/views.js`: the public ones at 390 and
1440, the portal at 390. Pages are taken full length; a window (the sign-up steps, the message, booking, volunteer and
claim forms, the viewer) on its own. The browser clock is fixed at January 10, 2030, before every test event;
motion is reduced, animations and the caret are off, the particle water (`e2e/visual/still.css`) and the videos' own
controls are hidden, so are the fixed header and the phone's bottom bar in a window taken on its own
(`e2e/visual/on-its-own.css`), "Last seen" times are masked, and each waits for the fonts (from `/fonts/v1/` from step 17), every
image and the API placeholders. `toHaveScreenshot` takes stylesheets only as files (`stylePath`).
No pixel may differ beyond rounding (`maxDiffPixels: 0`, `threshold: 0.01`; Playwright's default 0.2 would let a new
shade of a colour pass). The seed pins every time the portal shows, and the media rows' order.

From step 12 Editor Mode's views (`editor-outline`, `editor-fields`, `editor-rich`, `editor-publish` and
`editor-history` at 390 and 1440, `editor-panes` at 1440) are taken as the screen shows them (`screen: true`): its
panes and bar are sized to the screen. The preview's page is left blank in them (the frame is photographed whole in
`editor-panes`), axe leaves the frame out (`exclude`; its pages are checked as themselves), and the versions' times
are pinned to the fixed clock. The portal's views from before step 12 hide the Editor tab through the element's own
style (the portal's CSP refuses the inline styles that `still.css` arrives as), so their screenshots are unchanged.

From step 13 the screenshots also take, from a published version made through the portal's own routes (`siteDoc` in
`views.js`, removed after each view): each 0.2 section's layouts other than its first (`layout-<type>-<layout>`, 10
views), every library type in every layout (`library-<type>-<layout>`, 17), the banner in each colour
(`banner-gold`, `banner-coral`, `banner-night`, the top of the screen), each at 390 and 1440; and the Editor's
`editor-arrange` (390 and 1440), `editor-picker` (1440) and `editor-banner` (390). A view's `only` keeps it to the
screenshots (`'screens'`) or to axe (`'a11y'`). The 42 baselines of the public pages and the portal from before stay
as they were: with the default document the pages are the same pixels. Step 12's Editor views change only where the
Editor gained something ("Arrange the home page", the banner's group, "The first version").

From step 14 the screenshots also take, at 390 and 1440, each new theme's `<theme>-home`, `<theme>-gallery` and
`<theme>-pay-payable` (full length), `<theme>-signup-step-1` and `<theme>-home-everything`; with Start Line,
`water-off-top` (the top of the home page with the particle water off) and `sound-off-reel` (the reel with the sound
off); and the Editor's `editor-look`. A view's `theme` draws it in that theme: `views.js` publishes a version in it
first (`themed()`, and `LOOK` for the views that publish their own). The public baselines from before stay as they
were.

From step 15 the screenshots also take, from a published version that asks questions on all four forms (`Q15` in
`views.js`): `forms-signup-step-1`, `forms-signup-step-2`, `forms-signup-step-4`, `forms-booking`, `forms-volunteer`
and `forms-contact` at 390 and 1440, and `high-contrast-forms-signup-step-2`; in the portal at 390,
`portal-signup-answers` (a sign-up with its answers and the waiver line), `portal-waiver-window` and
`portal-messages-answers`, from a sign-up and a message made through the public routes with their moments and pass code
pinned; and the Editor's `editor-forms` (390 and 1440), `editor-question` and `editor-question-picker` (1440) and
`editor-publish-waiver` (390 and 1440, the sheet waiting for "I have read the new waiver"). Every baseline from before
stays as it was: with no questions the forms add no markup.

From step 16 the screenshots also take the Editor's `editor-help` (390 and 1440: the panel open, with "New to Editor
Mode?" in the outline), `editor-help-topic` (390), `editor-checklist` (390 and 1440: a Check and Good to know) and
`editor-elsewhere` (1440: the staff member's save, pinned to 12:04, told to the owner). Editor Mode's other views leave
the "New to Editor Mode?" card out (as after "Got it"), and the Publish sheet views wait for the checklist to fill in
(`aria-busy`). What changed from before: every Editor view (the outline's "Help: how do I…" and each group's "?"), the
Publish sheet views (`editor-publish`, `editor-publish-waiver`: "Before you publish") and `library-sponsors-row` and
`library-sponsors-grid` (the tiles), and `blue-hour-`, `low-tide-` and `high-contrast-home-everything` (their Sponsors
sections). Every other public baseline is unchanged.

From step 17 a tile drawn from a seed photo loads its 640 px thumbnail (`public/media/thumbs/`), so 50 baselines changed:
`home`, `home-coming-soon`, `viewer`, `gallery`, `fallback`, `layout-records-grid`, `layout-records-carousel`,
`library-text-image-right` and `-left`, `library-photos-three`, `-two` and `-four`, `library-sponsors-row` and `-grid`
and `library-quote-photo` at 390 and 1440, `portal-event-photos` and `portal-media` at 390, and each new theme's
`-home`, `-gallery` and `-home-everything` at both. The fonts come from `/fonts/v1/`, Google's own files: every view
without a photo is unchanged.

- **Baselines are made on the CI runner, never on a laptop**: run the "Update screenshots" workflow on the branch
  (Actions tab, or `gh api -X POST repos/aqua-019/SunCir01/actions/workflows/update-screenshots.yml/dispatches -f
  ref=<branch>`), or add the label `update-screenshots` to the branch's pull request (it takes the label off when
  done). It commits them to that branch and starts CI again. It refuses to run on main. GitHub offers Run workflow
  only for a workflow that is on main; the label works before that too.
- **A pull request that changes a screenshot says which one and why.** They show only test data.

### Accessibility

`e2e/a11y/axe.spec.js` runs axe on the same pages and windows at the same widths. The gate: no new serious or
critical problem. `e2e/a11y/known.json` lists the ones that were already there (one entry per rule and place, with
what it is); they are for 0.4 to fix. A problem is new when its rule has no entry at that place, or covers more
elements than the entry says. Take an entry out when it is fixed.

From step 13 `home-everything` (axe only, 390 and 1440) is the home page with every library type, layouts other than
the first, sections shown on one device and the banner on. It is held to the home page's own entries (`known:
'home'`), so nothing was added to `known.json` for it.

From step 14 every public view axe checks is checked again in each new theme (`<theme>-<view>`, 20 views each, at 390
and 1440), held to that view's own entries, with one rule more: no `color-contrast` problem at all, whatever its
impact, known or not. Nothing was added to `known.json` for them.

From step 15 axe checks the same step 15 views, each held to its form's own entries (`known`: `signup-step-1`,
`booking-window` and the rest), and High contrast's sign-up step 2 with the theme rule. They are not repeated in every
theme. Nothing was added to `known.json` for them.

From step 16 axe checks the help panel (`editor-help`, `editor-help-topic`), the checklist (`editor-checklist`) and the
line (`editor-elsewhere`). The help's search has a label, each topic is a heading, and the checklist's kinds are headings
with their counts. Nothing was added to `known.json` for them.

### CI

- `unit`: `npm ci` and `npm test` on Node 22 and 24.
- `stack`: the Supabase CLI and the local stack, the seed, the database tests, the journeys (both browsers), the
  screenshots and axe, each Playwright run with its own report. On failure it uploads the reports, the traces (of a
  test's retry) and the screenshot diffs. npm and Playwright's browsers are cached.
- **No password or key goes up with them.** A trace keeps what a test typed and the bodies of the requests it sent,
  so before the upload `scripts/scrub-artifacts.mjs` replaces with asterisks every `.env.test` value named
  `*PASSWORD*`, `*KEY*` or `*SECRET*`, every password a journey made (listed in `.e2e-secrets` by `secret()` in
  `e2e/support/fixtures.js`, so wrap any new one in it) and anything shaped like a temporary password, in plain files,
  zipped traces and the HTML report's own zip. If it fails, nothing is uploaded. The Team journeys, which show a
  temporary password on screen, keep no screenshots or screencast.

## Database

- Apply migrations in order. With the Supabase CLI linked to "Sunset Circuit Supabase", `supabase db push`;
  otherwise paste the file into the Supabase SQL editor.
- Every table has `id uuid` (default `gen_random_uuid()`), `created_at timestamptz`, an index on each foreign
  key, and RLS enabled with no policies. `anon` and `authenticated` hold no privileges on them.
- Event dates are `date` and event times are `time`, both wall-clock values at the venue in America/New_York.
  Moments in time are `timestamptz`.
- Money columns end in `_cents` and are integers.
- From step 2 an event's `status` belongs to the database: `draft` (not listed), `open` (listed, sign-up open),
  `closed` (listed, "Sign-up opens soon") or `past`. The seed script keeps the status of an event that already
  exists and adds a new one as `draft` (or `past` if its date has gone). From step 8 owners open events in the portal
  (Details, Status); by hand it is `update public.events set status = 'open' where slug = 'dec19';`.
- From step 8 an event dated before today in New York is not listed, whatever its status: `list_public_events()`
  leaves it out, `register_signup` refuses it (`event_not_open`, DETAIL `past`, "This event has already taken
  place.") and `submit_message` refuses a volunteer offer for it. Migration 0002 sets dec17 to draft and tampa
  to closed on rows the step 1 seed made; on a database that was never seeded, run the seed and set the statuses
  by hand.
- Sign-ups are saved only by `public.register_signup(...)` (from step 15 `register_signup_v2`), one transaction that
  locks the event row. Only `service_role` may execute it and `list_public_events()`.
- Messages are saved only by `public.submit_message(...)` (from step 15 `submit_message_v2`). It checks a volunteer's event is listed, and a repeated
  `request_id` returns the first message instead of saving another (`messages.request_id` is unique).
- Every email attempt is one `email_log` row and one `email_log_recipients` row, written by `public.record_email(...)`
  with its status (`sent`, `skipped`, `failed`), error code and idempotency key.
- The rate limit stores only an HMAC of the route, the client IP and the UTC date in `rate_limit_hits`, never an IP.
  `public.rate_limit_hit(...)` counts a request and removes rows older than an hour as it runs. Limits are constants
  in `lib/ratelimit.js`: 20 sign-ups and 6 messages per 10 minutes per connection, and for the portal 20 sign-in
  tries per 10 minutes per connection and 10 per 15 minutes per email address (an HMAC of the address, never the
  address), and from step 16 10 link checks per 10 minutes per staff member (an HMAC of their id). If the limiter fails, the
  request goes through and a code is logged.
- Every function is `security invoker` with `set search_path = ''`, and only `service_role` may execute it.
- From step 4 `staff` also holds `email` (lower case, unique), `active`, `must_change_password` and `last_seen_at`.
  The portal changes the team only through the `admin_*` functions, which hold the team rules under one lock and
  write the `audit_log` row in the same transaction. `audit_log` is append-only: `service_role` may only select and
  insert.
- A new sequence gets the same treatment as a new table: revoke everything from `anon` and `authenticated` and grant
  only what `service_role` needs. Supabase grants new sequences to both roles by default.
- From step 6 `email_log` also holds `audience`, `include_pass`, `request_id` (unique), `stopped_at`, `stopped_by` and
  `erased_at`; `email_log_recipients` holds `claimed_at`, `attempts`, `attempted_at`, `http_status` and `erased_at`, and
  uses the `queued` status; `email_recipient_registrations` links each recipient of a message to its sign-ups. The
  0006 functions take, send and record recipients so that none is ever delivered twice, and write their `audit_log`
  row in the same transaction.
- From step 5 `registrations` also holds `paid_at`, `payment_note` (at most 200 characters) and `paid_by`, and
  `payment_method` is null or one of cash, card, paypal, venmo, zelle, bitcoin and other. `entrants` holds
  `checked_in_by` and `seq`, an identity column that keeps people in the order they were signed up. The 0005
  functions check the rules, make the change and write its `audit_log` row in one transaction, locking the
  sign-up's row first.
- From step 8 `events` also holds `challenges` (`text[]`, 1 to 4, in running order, default all four), `schedule`
  (`jsonb`, checked by `event_schedule_ok`), `updated_at` (moved by the `events_touch_updated_at` trigger on every
  change but publishing), `results_published_at` and `results_published_by`. `results` holds one row per result
  (`name` null for unclaimed, `value` an integer checked per challenge, `request_id` unique, `entered_by`/`entered_at`,
  `changed_by`/`changed_at`), with a unique index on `(event_id, challenge, lower(name))` where the name is set.
  `records` holds one row per challenge (unique), with its own copies of name, value and date, and `event_id` and
  `result_id` set null if those go. `messages.kind` also allows `claim` (`from_name` and `details { result_id,
  challenge, value }`, no contact details). The 0008 functions lock the event, then the result, then the record, then
  the message, and write their `audit_log` row in the same transaction.
- From step 9 `media` holds one row per photo or video (see "Photos and video"), with `event_id` `on delete
  restrict`, `uploaded_by` and `changed_by` set null if a staff row goes, a unique `request_id` and unique places
  (deferrable, so a reorder is one statement). Its checks hold the rules too: a visible photo has alt text and a
  visible video a caption, only photos take a home place and only videos a feature. The 0009 functions take one
  transaction lock for all media (`pg_advisory_xact_lock(hashtext('public.media'))`), then the item's row, and write
  their `audit_log` row in the same transaction. `scripts/seed-media.mjs` inserts the seed's rows directly (`--sql`
  takes the same lock).
- From step 7 `registrations` also holds `pay_token` (64 hex characters, unique, made by the column's default, so
  `register_signup` is unchanged), and `payment_ref` holds the PayPal capture id while a sign-up is paid by it. The
  `payments` table has one row per PayPal order: the sign-up (set null if it is removed), copies of its pass code and
  event, the environment, the order and capture ids, status, amounts, currency, fee, refunded total, times and a flag.
  `paypal_webhook_events` has one row per verified webhook event, by PayPal's event id. Nothing about a payer is stored
  anywhere. The `pay_*` functions lock the sign-up's row, then the payment's, and write their `audit_log` row with
  no staff member in the same transaction.
- From step 11 `site_versions` holds one row per version of the site document: `number` (an identity, counting up),
  `status` (`draft`, `published` or `archived`), `doc` (`jsonb`, an object of at most 256 KB as `octet_length(doc::text)`),
  `schema` (equal to `doc->'schema'`), `note`, `based_on`, who made, changed and published it and when. Partial unique
  indexes allow one draft and one published row. The `admin_site_*` functions take one transaction lock for the
  document (`pg_advisory_xact_lock(hashtext('public.site_versions'))`), check `updated_at`, and write their
  `audit_log` row in the same transaction. `public_site()` answers the published version (and its share image's URL)
  or null. `site_versions_number_seq` is revoked from anon and authenticated.
- From step 15 `registrations` also holds `answers` (`jsonb`, an array, default `[]`, at most 32 KB as text),
  `form_version` (the site version the sign-up was sent from, 0 for the default document), `waiver_id` (to
  `waiver_texts`, `on delete restrict`) and `waiver_version`; `entrants` holds `answers`; `messages` holds `answers` and
  `form_version`. All are null (or `[]`) before step 15. `waiver_texts` holds one row per waiver wording ever accepted:
  `sha256` (unique), `title`, `text`, `full_text`, `created_at` (when a sign-up first accepted it); service_role may
  only select and insert. Sign-ups are saved by `register_signup_v2` (the 13 arguments, then `answers` and each
  person's `answers` inside the people, `form_version` and the waiver), messages by `submit_message_v2` (the 8, then
  `answers` and `form_version`). `register_signup` and `submit_message` keep their names, arguments and answers as thin
  calls to the `_v2` with no answers and no waiver, so code from before step 15 saves exactly what it saved; a later
  migration may drop them once nothing deployed calls them. `site_form_version(p_number)` answers which questions a
  form sent from that version is checked against (see "Forms and the waiver (step 15)"). Answers never go into
  `audit_log` and leave with their sign-up or message.

Migrations, in order:

| File | What it does |
|---|---|
| `0001_init.sql` | The tables: events, registrations, entrants, messages, staff, email_log and email_log_recipients |
| `0002_signup.sql` | `registrations.request_id`, `register_signup`, `list_public_events` and the event statuses |
| `0003_email_forms.sql` | Additive: links email_log to registrations and messages, recipient error codes and idempotency keys, `messages.request_id`, the `rate_limit_hits` table and the functions `record_email`, `submit_message`, `message_for_notice`, `pass_email_details`, `registrations_without_pass_email`, `list_volunteer_counts` and `rate_limit_hit` |
| `0004_team_portal.sql` | Additive, one transaction: the new `staff` columns (email backfilled from `auth.users`), an index for the messages list, the `audit_log` table and the functions `admin_overview`, `admin_list_messages`, `admin_set_message_status`, `admin_add_staff`, `admin_update_staff`, `admin_reset_staff_password`, `admin_password_changed`, `admin_seen`, `admin_audit`, `admin_lock_team` and `admin_staff_json` |
| `0005_entrants_checkin.sql` | Additive, one transaction: `registrations.paid_at`, `payment_note`, `paid_by` and a check on `payment_method`; `entrants.checked_in_by` and `seq`; and the functions `admin_event`, `admin_checkin`, `admin_set_payment`, `admin_update_registration`, `admin_remove_registration`, `admin_actor`, `admin_registration_json` and `admin_event_totals` |
| `0006_email_entrants.sql` | Additive, one transaction: the new `email_log` and `email_log_recipients` columns, the `email_recipient_registrations` table, the functions `email_is_reserved`, `email_failure_is_final`, `admin_email_audience`, `admin_email_queue`, `admin_email_take`, `admin_email_result`, `admin_email_stop`, `admin_email_retry`, `admin_email_counts`, `admin_email_row`, `admin_list_emails`, `admin_email_detail`, `admin_email_test`, `admin_pass_waiting`, `admin_pass_take`, `admin_pass_resend`, `admin_event_pass_emails` and `admin_emails_sent_today`; `pass_email_details` and `admin_remove_registration` replaced with the same name, arguments and answer; `entrants_seq_seq` revoked from anon and authenticated |
| `0007_paypal.sql` | Additive, one transaction, safe to apply while production runs the step 6 code: `registrations.pay_token` (backfilled), the `payments` and `paypal_webhook_events` tables, the functions `pay_info`, `pay_info_json`, `pay_start`, `pay_order_created`, `pay_order_status`, `pay_capture_begin`, `pay_capture_record`, `pay_refund_record`, `pay_flag_record`, `pay_webhook_seen`, `pay_webhook_record`, `pay_tokens`, `admin_registration_payments`, `admin_payment_flags`, `admin_payment_resolve`, `record_email_attempt` (`record_email` with Resend's HTTP status), `pass_undeliverable` and `admin_pass_counts`; `admin_set_payment`, `admin_pass_waiting` and `admin_pass_take` replaced with the same name, arguments and answer |
| `0008_events_results.sql` | Additive, one transaction, safe to apply while production runs the step 7 code: the `events` columns `challenges`, `schedule`, `updated_at`, `results_published_at` and `results_published_by` with the `events_touch_updated_at` trigger; the `results` and `records` tables; `claim` in `messages.kind`; the functions `event_schedule_ok`, `short_name`, `admin_event_json`, `admin_event_fields`, `admin_event_check`, `admin_event_create`, `admin_event_update`, `admin_event_delete`, `admin_results_summary`, `admin_records_json`, `admin_results`, `admin_result_save`, `admin_result_remove`, `admin_results_publish`, `admin_record_set`, `admin_claim_assign`, `admin_claim_dismiss` and `public_results`; `list_public_events` (the date filter and `schedule`), `register_signup`, `submit_message`, `admin_overview` and `admin_event` replaced with the same name and arguments, their answers only gaining columns or keys |
| `0009_media.sql` | Additive, one transaction, safe to apply while production runs the step 8 code: the `media` table and its checks; the functions `admin_media_item_json`, `admin_media_used_bytes`, `admin_media_places`, `admin_media_permission`, `admin_media`, `admin_media_files_json`, `admin_media_upload`, `admin_media_confirm`, `admin_media_update`, `admin_media_place`, `admin_media_feature`, `admin_media_deletable`, `admin_media_delete`, `admin_media_unfinished`, `admin_media_clear` and `public_media`; `admin_event_json` (`can_delete` false with media), `admin_event_delete` (409 `in_use` with media), `admin_event` and `admin_overview` (a `media` count) replaced with the same name and arguments |
| `0010_site.sql` | Additive, one transaction, safe to apply while production runs the step 10 code: the `site_versions` table with its checks, partial unique indexes and sequence (revoked from anon and authenticated); the functions `site_changed_keys`, `site_doc_check`, `admin_site_version_json`, `public_site`, `admin_site`, `admin_site_version`, `admin_site_save`, `admin_site_publish`, `admin_site_discard` and `admin_site_restore`; the comment on `audit_log.action` lists the four new actions. No function is replaced |
| `0011_forms.sql` | Additive, one transaction, safe to apply while production runs the step 14 code: the `waiver_texts` table (select and insert only, for service_role); `registrations.answers`, `form_version`, `waiver_id` and `waiver_version`, `entrants.answers`, `messages.answers` and `form_version`, all with defaults; the functions `register_signup_v2`, `submit_message_v2`, `site_form_version` and `admin_waiver`; `register_signup` and `submit_message` replaced with the same name, arguments and answer, as thin calls to their `_v2`; `admin_registration_json`, `message_for_notice` and `site_changed_keys` (which counts `forms`) replaced with the same name and arguments; `admin_list_messages` dropped and made again in the same transaction with the same name and arguments, its answer gaining `answers` (a table function's columns cannot change in place). No table or column is dropped or renamed |

## After 0.3

Step 16 closes 0.3. What comes next, so nobody starts it by accident inside 0.3:

- **0.4**: StartLine2 as a theme that brings its own layouts; the portal's redesign (the Layer 2 redesign happening
  elsewhere); extra pages beyond the three; a design decision on Start Line's hero heading against the sky's coral stop
  (`--sky-4`, 2.88:1 white and 1.83:1 gold, below 3:1, recorded in `test/site-themes.test.js`); the entries in
  `e2e/a11y/known.json`; and a migration that drops the old `register_signup` and `submit_message` once nothing deployed
  calls them.
- **0.5**: the team's own tools.
- **1.0**: the handover to Sasha's own accounts: the Vercel project, the Supabase project, the Blob store (see "Moving
  the store"), Resend and PayPal.
