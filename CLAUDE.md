# SunCir01: the new sunset-circuit.com

Deployed by the Vercel project "suncirc" (team "aquatic") from `main`. Every pull request gets a preview deployment.

## Where things stand

- 0.3 is complete (step 16 closed it): the site document, Editor Mode, arranging the home page, themes, forms and help.
- 0.4 is complete (step 21 closed it): speed (17 and 20), clean-up (18), one set of rules and one way to call the
  server (19), and accessibility and the hero heading's contrast (21).
- 0.5 is complete (step 27 closed it): a CI that passes the first time (22), the portal in five places (23), event
  day at the door (24), the waitlist and the team's notes (25), replies, bookings and volunteers (26), and Numbers
  and Activity (27): [docs/portal.md](docs/portal.md), "The portal in 0.5".
- 0.6 is complete (steps 28 to 36; step 36 closed it): the redesign of both layers, from the design pack in
  [docs/design/0.6/](docs/design/0.6/README.md). What the look is made of: [docs/look.md](docs/look.md).
  - 28: the foundation: four colour sets in place of the themes, the tide pattern, the kit, schema 6, portal colours.
  - 29: the home page's top half: the glass dock and phone menu, the hero's glass card, intro, records, lanes, board.
  - 30: the home page's bottom half (events, reel, book, crew, FAQ, footer) and the eight library sections.
  - 31: every window a glass sheet or dialog, one toast at a time, the viewer, the gallery, the pay page, the previews.
  - 32: the portal's frame (the top bar, the five places in glass) and its quick places, from sign-in to Team.
  - 33: an event and event day: the event's parts, Sign-ups, the door, walk-ups, Results, Details, Photos, Volunteers.
  - 34: More's working screens: the media meter, Email with slide to send, Numbers' chart from the tokens, Activity.
  - 35: Editor Mode, all in the kit.
  - 36: closing it, in two pull requests. The first: the coverage map walked (12 views added), the screenshots taken
    with partial raster off, axe in six CI shards, the portal's form error line at 4.5:1 or more in Sunrise, and every
    rule that blurs answered for reduced transparency. The second: the design pack's ASSERT lines as checks on every
    view (`npm run test:look`), each colour token's role and `oklch()` twin in a comment, Start Line's aliases gone,
    and fixes for contrast and target size only. What the checks still find is in `e2e/look/known.json`; that, the
    kit's folds and the rules no view uses are 0.8's.
- 0.7 is complete (step 42 closed it): what the team keeps itself, and lighter photos:
  [docs/design/0.7/README.md](docs/design/0.7/README.md).
  - 37: 0.6 followed through: the words it left out, the kit's alerts, Numbers on a phone: [docs/portal.md](docs/portal.md).
  - 38: every photo asks for its AVIF or WebP copy through `SCPHOTO` (`public/shared/photos.js`): [docs/media.md](docs/media.md).
  - 39: the social links, and sponsors by tier and month, two lists kept in Editor Mode (schema 8): [docs/site.md](docs/site.md).
  - 40: up to three flyers on each event, with See, Download and Share (schema 9): [docs/media.md](docs/media.md).
  - 41: the podcast: the winners' episode on each event, and a Podcast section (schema 10): [docs/site.md](docs/site.md).
  - 42: the checks: the ASSERTs, the team's tasks on a phone, the links to other sites, speed: [docs/testing.md](docs/testing.md).
- Migrations 0012 to 0019 are applied to production (0018, flyers, and 0019, episodes, before steps 40 and 41 merged).
  What each adds, when Aqua applied it, and what the code answers where one is not in: [docs/database.md](docs/database.md).
- The plan, step by step, and what comes next: [docs/roadmap.md](docs/roadmap.md).

## ARCHITECTURE (holds for every later step)

- Layer 1 is the public site. Layer 2 is the signed-in team portal at /admin (from step 4).
- The browser never talks to Supabase. Both layers call `/api/...` and nothing else; no Supabase key, URL or
  library reaches `public/`.
- Server functions in /api are the only code that talks to Supabase, Resend
  or PayPal. Secret keys never appear in browser code.
- Plain JavaScript, ES modules. No framework, no bundler, no TypeScript. A build step strips comments and spaces,
  one file in and one file out.
- Database: the Supabase project "Sunset Circuit Supabase". Row Level Security
  is on for every table, with no policies for anon or authenticated. All
  access goes through /api using the secret key.
- Money is integer cents. Dates and times use real date and time types,
  in America/New_York.

## The 0.6 look

The approved look is 0.6's, in [docs/design/0.6/](docs/design/0.6/README.md) (decided December 16, 2026); "Start Line"
is no longer the approved look, and its colours carry on as Dusk. Steps 28 to 36 built it: what it is made of, and
which part of the CSS each rule belongs to, is in [docs/look.md](docs/look.md). A change to the look keeps the design
pack's rules and stays inside its own part's block. The ASSERT checks measure those rules on every view
([docs/testing.md](docs/testing.md)).

- **Four colour sets**: Dusk (the default, the pages' own `:root`), Graphite, Sunrise and High contrast (a file each in
  `public/themes/`), chosen for the site in Editor Mode's Look group, and for the portal by each person under More, on
  their browser. The values are binding: [docs/design/0.6/tokens.md](docs/design/0.6/tokens.md).
- **The kit**: `public/look.css` and `public/look.js` (`window.SCLOOK`), one set of components for both layers, every
  class `lk-`. Glass is for controls only: what may be glass is listed in `e2e/look/verdicts.js`.
- **The tide pattern** on every ground, never in High contrast; **two springs** for every motion, none under reduced
  motion or Motion off.
- Every page works with each switch off, in each set, on a phone and a computer. No new font, no new library, no inline
  style where the CSP applies.

The hero's heading meets 3:1 on the sky in every set at the sizes the tests measure; where it still falls short is in
[docs/themes.md](docs/themes.md).

What each step changed on the public site, and where its data comes from: [docs/site.md](docs/site.md).

## Rules every change keeps

A summary: each rule's detail is in the doc it ends with.

- **Secrets.** Secret keys never appear in browser code (ARCHITECTURE, above). Variables live in the Vercel project.
  Pull them into `.env.local` (git-ignored) and never print or commit a value.
  [docs/environment.md](docs/environment.md)
- **Logs.** Logs carry codes and counts only. Never log a key, an email address, a name or a message body, a
  password, a temporary password, a token or a cookie value. [docs/environment.md](docs/environment.md)
- **Nine functions.** There are nine functions: `health`, `events`, `results`, `media`, `register`, `message`,
  `admin`, `pay` and `page`. The Hobby plan allows 12, so new portal routes go in `lib/admin/routes.js` and new pay
  routes in `lib/pay/routes.js`, never in a new file under `api/`. [docs/folders.md](docs/folders.md)
- **Browser code.** Code under `public/` is browser code: classic scripts, no imports from `lib/` or `api/`, no keys.
  The one exception is `public/shared/` (from step 19): the rules the browser and the server share, written once, as
  ES modules. They are pure (no page, no `fetch`, no keys, no `process`, no timers), import nothing, not even each
  other, and each sets its browser global (`window.SCRULES`, `window.SCRICH`, `window.SCPHOTO`, `window.SCSOCIAL`, `window.SCPODCAST`); the pages and the
  portal load them as modules, and `lib/` imports them by path. From step 24 `public/admin/vendor/qr/` holds the QR decoder as its
  package published it, with its licence, loaded only by the door screen. Every call from the page goes through `window.SCAPI` in
  `public/api.js`. In the portal, every call it makes goes through `window.SCADMIN` in `public/admin/api.js`, which
  sends through `SCAPI.send`. [docs/folders.md](docs/folders.md), [docs/site.md](docs/site.md),
  [docs/portal.md](docs/portal.md)
- **Words.** From step 11 every word on the three public pages comes from the published site document. Adding a word
  means a row in `spec.js`, its text in `default.js`, and using it in a template or a browser file.
  [docs/site.md](docs/site.md), [docs/site-document.md](docs/site-document.md)
- **Money and time.** Money columns end in `_cents` and are integers. Event dates are `date` and event times are
  `time`, both wall-clock values at the venue in America/New_York. [docs/database.md](docs/database.md)
- **Database.** Every table has `id uuid` (default `gen_random_uuid()`), `created_at timestamptz`, an index on each
  foreign key, and RLS enabled with no policies. `anon` and `authenticated` hold no privileges on them. Every
  function is `security invoker` with `set search_path = ''`, and only `service_role` may execute it. A new sequence
  gets the same treatment as a new table. Migrations are additive, and are applied to production only when Aqua asks.
  [docs/database.md](docs/database.md)
- **Previews share the live database.** Previews stay at `email.configured: false`, and record every email as
  skipped. **Sandbox in Preview, live in Production, never the other way round.** On `preview`, publishing the site
  document is refused (409 `publish_on_live_site`). [docs/environment.md](docs/environment.md),
  [docs/paypal.md](docs/paypal.md), [docs/site-document.md](docs/site-document.md)
- **Search engines.** The first header rule, `"source": "/(.*)"`, covers the whole site until launch. **Remove that
  one rule at launch**, and nothing else. The rules after it, one per line, for `/admin`, `/admin/(.*)`, `/api/(.*)`,
  `/pay` and `/pay/(.*)`, **stay after launch**: the portal, the API and the pay page are never to be listed. There
  is no `robots.txt` entry for `/admin` (a `robots.txt` would only advertise where the portal is), and none is to be
  added. [docs/site.md](docs/site.md)
- **Screenshots.** **Baselines are made in Playwright's Docker image (`npm run test:visual:update`), on a laptop or on
  CI, never outside it.** A pull request merges only when CI is green. Before a push, `npm run check` runs what CI
  runs. [docs/testing.md](docs/testing.md)
- **Attribution.** Every commit message and every pull request description ends with the attribution lines the
  session's instructions give. [docs/testing.md](docs/testing.md)

## Folders

- `public/`: Layer 1, the public site's files, served as the site root, and Layer 2, the portal, in `public/admin/`;
  the 0.6 kit both share (`look.css`, `look.js`, `look/tide.svg`) and the colour sets (`themes/`): [docs/look.md](docs/look.md).
- `site/`: `site/templates/`, the three public pages as templates, drawn on the server by `api/page.js`.
- `api/`: the nine Vercel Functions, the only code that holds secrets.
- `lib/`: server-only modules shared by `api/` and `scripts/`; the portal's handlers are in `lib/admin/handlers/`.
- `scripts/`: Node scripts run from a terminal: the seeds, the local server, the fakes, the local stack, `perf.mjs`,
  `check.mjs` and `in-image.mjs`.
- `supabase/`: the SQL migrations, in order, and the local stack's settings.
- `test/`: the unit tests, and the database tests in `test/db/`.
- `e2e/`: the browser tests: journeys, screenshots, axe and the look's ASSERT checks (`e2e/look/`), and the
  screenshots' image (`e2e/image/`).
- `docs/`: everything else about the site, one file per part (the table below).
- `.github/`: CI and the "Update screenshots" workflow.

Every file, and what it holds: [docs/folders.md](docs/folders.md).

## Commands

- `npm test`: the unit tests, with no database (the database tests skip).
- `npm run test:db`: the database tests, against the local stack.
- `npm run test:e2e`: the browser journeys, in Chromium and, for `@phone`, WebKit as an iPhone, inside Playwright's image.
- `npm run check`: everything CI runs, in CI's order (unit, db, journeys, visual, a11y, look), stopping at the first
  part that fails; `npm run check -- <part>` runs one.
- `npm run test:visual`: the screenshots against the baselines, inside Playwright's Docker image.
- `npm run test:visual:update`: make or update the baselines, in the same image.
- `npm run test:a11y`: axe on every page and window, inside Playwright's image.
- `npm run test:look`: the look's ASSERT checks, inside Playwright's image.
- `npm run dev:local`: the local stack, the seed and the site at https://localhost:3443 with the fakes on.
- `npm run perf -- <url>`: three loads as an iPhone 13, with a table and JSON in `perf-results/`.

## Read before you change

| Part of the site | Read first |
|---|---|
| What the public pages show, where their data comes from, the featured event, search engines | [docs/site.md](docs/site.md) |
| Where a file is and what it holds | [docs/folders.md](docs/folders.md) |
| Environment variables, turning email on | [docs/environment.md](docs/environment.md) |
| Running it locally, the seeds, emailing the waiting passes | [docs/running.md](docs/running.md) |
| Paying online, PayPal | [docs/paypal.md](docs/paypal.md) |
| Photos and video, uploading, Vercel Blob | [docs/media.md](docs/media.md) |
| The site document, drawing and caching the pages, versions | [docs/site-document.md](docs/site-document.md) |
| Editor Mode, arranging the home page, help, the publish checklist, two editors | [docs/editor.md](docs/editor.md) |
| The site's colour set and the three switches, the hero's words on the sky | [docs/themes.md](docs/themes.md) |
| The 0.6 look: the colour sets, the tokens, the pattern, the kit, portal colours, contrast, which step owns which part of the CSS | [docs/look.md](docs/look.md) |
| The forms' questions and the waiver | [docs/forms.md](docs/forms.md) |
| The team portal: routes, entrants, email, events, results, sessions | [docs/portal.md](docs/portal.md) |
| Tests, `npm run check`, the fakes, screenshots and Playwright's image, axe, the ASSERT checks, flaky tests, CI | [docs/testing.md](docs/testing.md) |
| The database and its migrations | [docs/database.md](docs/database.md) |
| What comes next | [docs/roadmap.md](docs/roadmap.md) |
| Page speed and measuring it | [docs/perf.md](docs/perf.md) |
| Caching and Skew Protection | [docs/caching.md](docs/caching.md) |
| The seed photos' thumbnails | [docs/thumbnails.md](docs/thumbnails.md) |
| Speed Insights and error alerts | [docs/monitoring.md](docs/monitoring.md) |
