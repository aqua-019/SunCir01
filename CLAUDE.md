# SunCir01: the new sunset-circuit.com

Deployed by the Vercel project "suncirc" (team "aquatic") from `main`. Every pull request gets a preview deployment.

## Where things stand

- 0.3 is complete (step 16 closed it): the site document, Editor Mode, arranging the home page, themes, forms and help.
- 0.4 is complete (step 21 closed it): speed (17 and 20), clean-up (18), one set of rules and one way to call the
  server (19), and accessibility and the hero heading's contrast (21).
- 0.5 is complete (step 27 closed it): more team tools and Layer 2 functions, the portal simpler and quicker for the
  team, and further clean-up ([docs/portal.md](docs/portal.md), "The portal in 0.5").
  - 22: a CI that passes the first time (`npm run check`, the screenshots in Playwright's image), and clean-up.
  - 23: the portal in five places (Today, Events, Messages, Editor, More), Today in place of the overview, search,
    Messages filters and help for the whole portal.
  - 24: event day: the door screen (`#event/<slug>/door`) with scanning and a queue for a weak signal, walk-ups, a QR
    code on the pass, and faster results; the journeys and axe run inside Playwright's image.
  - 25: sign-ups: a waitlist for a full event (the site's form, the event's Waitlist part, Offer a spot), the team's
    note on a sign-up, and a new event made from an earlier one; the site document is schema 5.
  - 26: messages and volunteers: replies by email with the thread on the message, handing a message to a teammate
    (Mine), a booking request's stages with Bookings under Events, and an event's Volunteers.
  - 27: numbers and history: Numbers (`#numbers`, owners and staff) and Activity (`#activity`, owners), under More.
- 0.6 is under way (steps 28 to 36): the redesign of both layers, from the design pack in
  [docs/design/0.6/](docs/design/0.6/README.md). Who changes which part of the look: [docs/look.md](docs/look.md).
  - 28: the look's foundation: four colour sets (Dusk, Graphite, Sunrise, High contrast) in place of the themes, the
    tide pattern, the kit (`public/look.css`, `public/look.js`), schema 6 and its five word changes, and portal colours.
  - 29: the home page, top half: the header as a glass dock with the phone menu, one Register at a time on a phone,
    the hero's glass card with its countdown, and the intro, records, lanes and results board in the kit.
  - 30: the home page, bottom half and the library sections: Events, the reel, Book the Circuit, the crew, the FAQ,
    the footer with Back to the start line, and the eight library sections in the kit.
  - 31: the windows, the gallery, the pay page and the previews: every window a glass sheet or dialog over a scrim in
    the set's colour, sign-up's progress row and errors under their fields, one toast at a time, the dark viewer, and
    the gallery, the pay page and the preview pages in the kit.
  - 32: the portal's frame and quick places: the solid top bar, the five places as a floating glass bar on a phone and
    glass segmented tabs on a computer, and sign-in, Today, search, Events, Bookings, Messages, More, help, Setup,
    Payments and Team in the kit.
  - 33: an event and event day: the event's header and its parts as glass tabs that scroll on a phone, Sign-ups' chips
    and an open sign-up as a raised panel, Remove as an alert (Cancel first), the door with its offline chip, wells,
    Ledge methods and a toast with Undo, the walk-up as a sheet, and Results, Details, Photos, the waitlist,
    Volunteers and New event (with earlier events to start from) in the kit.
  - 34: More's working screens: the media meter, Email with slide to send, Numbers' chart from the tokens, Activity.
  - 35: Editor Mode, all in the kit.
  - 36: the checks that close 0.6: to come.
- Migrations 0012 to 0017 are applied to production. 0012 (`0012_drop_old_signup.sql`, step 19): Aqua applied it on
  December 15, 2026, before the freeze; only `register_signup_v2` and `submit_message_v2` remain, and service_role can
  execute both. 0013 (`0013_portal.sql`, step 23), 0014 (`0014_walk_ups.sql`, step 24) and 0015 (`0015_signups.sql`,
  step 25) are additive, each applied by Aqua before its step merged. 0016 (`0016_messages_volunteers.sql`, step 26)
  is additive: Aqua applied it to production on December 15, 2026, before step 26 merged. 0017 (`0017_numbers.sql`,
  step 27) only reads, and Aqua applied it before step 27 merged. What each adds, and what the code answers where one
  is not in (503 with a code of its own, the rest working as before): [docs/database.md](docs/database.md).
- The plan, step by step: [docs/roadmap.md](docs/roadmap.md).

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

## The 0.6 look

The approved look is 0.6's, in [docs/design/0.6/](docs/design/0.6/README.md) (decided December 16, 2026); "Start Line"
is no longer the approved look, and its colours carry on as Dusk. Steps 28 to 36 build it: what is built so far, and who
changes which part, is in [docs/look.md](docs/look.md). A step changes the look only as its prompt and the design pack
say, and only inside its own parts' blocks.

- **Four colour sets**: Dusk (the default, the pages' own `:root`), Graphite, Sunrise and High contrast (a file each in
  `public/themes/`), chosen for the site in Editor Mode's Look group, and for the portal by each person under More, on
  their browser. The values are binding: [docs/design/0.6/tokens.md](docs/design/0.6/tokens.md).
- **The kit**: `public/look.css` and `public/look.js` (`window.SCLOOK`), one set of components for both layers, every
  class `lk-`. Glass is for controls only.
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
  other, and each sets its old browser global (`window.SCRULES`, `window.SCRICH`); the pages and the portal load them
  as modules, and `lib/` imports them by path. From step 24 `public/admin/vendor/qr/` holds the QR decoder as its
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
- `e2e/`: the browser tests: journeys, screenshots and axe, and the screenshots' image (`e2e/image/`).
- `docs/`: everything else about the site, one file per part (the table below).
- `.github/`: CI and the "Update screenshots" workflow.

Every file, and what it holds: [docs/folders.md](docs/folders.md).

## Commands

- `npm test`: the unit tests, with no database (the database tests skip).
- `npm run test:db`: the database tests, against the local stack.
- `npm run test:e2e`: the browser journeys, in Chromium and, for `@phone`, WebKit as an iPhone, inside Playwright's image.
- `npm run check`: everything CI runs, in CI's order (unit, db, journeys, visual, a11y), stopping at the first part
  that fails; `npm run check -- <part>` runs one.
- `npm run test:visual`: the screenshots against the baselines, inside Playwright's Docker image.
- `npm run test:visual:update`: make or update the baselines, in the same image.
- `npm run test:a11y`: axe on every page and window, inside Playwright's image.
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
| Tests, `npm run check`, the fakes, screenshots and Playwright's image, axe, flaky tests, CI | [docs/testing.md](docs/testing.md) |
| The database and its migrations | [docs/database.md](docs/database.md) |
| What comes next | [docs/roadmap.md](docs/roadmap.md) |
| Page speed and measuring it | [docs/perf.md](docs/perf.md) |
| Caching and Skew Protection | [docs/caching.md](docs/caching.md) |
| The seed photos' thumbnails | [docs/thumbnails.md](docs/thumbnails.md) |
| Speed Insights and error alerts | [docs/monitoring.md](docs/monitoring.md) |
