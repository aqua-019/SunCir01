# SunCir01: the new sunset-circuit.com

Deployed by the Vercel project "suncirc" (team "aquatic") from `main`. Every pull request gets a preview deployment.

## Where things stand

- 0.3 is complete (step 16 closed it): the site document, Editor Mode, arranging the home page, themes, forms and help.
- 0.4 is complete (step 21 closed it): speed (17 and 20), clean-up (18), one set of rules and one way to call the
  server (19), and accessibility and the hero heading's contrast (21).
- 0.5 is in progress, steps 22 to 27: more team tools and Layer 2 functions, the portal simpler and quicker for the
  team, and further clean-up. Step 22 is done: a CI that passes the first time, and clean-up. Step 23 is done: the
  portal in five places (Today, Events, Messages, Editor, More), Today in place of the overview, search, Messages filters and
  help for the whole portal ([docs/portal.md](docs/portal.md)). Step 24 is done: event day, the door screen
  (`#event/<slug>/door`) with scanning and a queue for a weak signal, walk-ups, a QR code on the pass, and faster
  results; the journeys and axe run inside Playwright's image, as the screenshots do. Step 25 is done: sign-ups, a
  waitlist for a full event (the site's form, the event's Waitlist part, Offer a spot), the team's note on a sign-up,
  and a new event made from an earlier one; the site document is schema 5. Step 26 is done: messages and volunteers,
  replies by email from the portal with the thread on the message, handing a message to a teammate (Mine in Messages,
  and on Today), a booking request's stages with Bookings under Events, and an event's Volunteers with Email the
  volunteers.
- Migration 0012 (`0012_drop_old_signup.sql`, written in step 19) is applied: Aqua applied it to production on
  December 15, 2026, before the freeze. Only `register_signup_v2` and `submit_message_v2` remain, and service_role can
  execute both.
- Migration 0013 (`0013_portal.sql`, step 23) is applied: Aqua applies it to production before step 23 merges. It is
  additive and adds `admin_search` and `admin_list_messages_filtered`; where it is not in, the portal's search and
  Messages filters say they are not ready yet.
- Migration 0014 (`0014_walk_ups.sql`, step 24): Aqua applies it to production before step 24 merges. It is additive:
  `registrations.walk_up` and `admin_add_walk_up`, with `admin_registration_json` gaining `walk_up`. Until it is in,
  Add a walk-up answers 503 `walkups_not_ready` ("Walk-ups aren't ready yet.") and the rest of the door screen works.
- Migration 0015 (`0015_signups.sql`, step 25): Aqua applies it to production before step 25 merges. It is additive:
  the `waitlist` table, `registrations.team_note` (with `_by` and `_at`), `email_log.waitlist_id`, the waitlist's and
  the note's functions, `admin_waitlist_today`, and `admin_registration_json` and `admin_search` replaced with the same
  arguments and answers, each gaining fields. Until it is in, the site's waitlist form answers 503 `waitlist_not_ready`
  ("The waitlist isn't open yet. Try again soon."), a note 503 `notes_not_ready` ("Notes aren't ready yet."), and the
  rest works as before.
- Migration 0016 (`0016_messages_volunteers.sql`, step 26) is applied: Aqua applied it to production on December 15,
  2026, before step 26 merged. It is additive: the `message_replies` table, the `messages` columns for handing, a
  booking's stage and a volunteer's state, the reply and volunteer functions, `admin_list_messages_v2` (Mine) and
  `admin_messages_today`, and the email audience functions and `admin_search` replaced with the same arguments and
  answers. Where it is not in, the new actions answer 503 `not_ready` ("This isn't ready yet."), Messages has no
  Mine, and the rest works as before.
- Freeze: nothing merges to `main` from December 18 to December 20, 2026. A pull request not merged by the end of
  December 17 waits until December 21.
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

## The Start Line look is approved

The public site's look is "Start Line", approved on the December 8, 2026 call. Do not change how it looks or
behaves (colours, type, layout, motion, sound, copy, the sign-up flow) unless you are asked to. Back-end work
goes beside the site, not into it.

Start Line stays the default and the approved look: with Start Line and every switch on, the pages are the same as
before, pixel for pixel, with no stylesheet link and no attribute added.

From step 21 the hero's heading meets 3:1 on the sky at the sizes the tests measure (the sky holds a darker colour
behind its last line; where it still falls short is in [docs/themes.md](docs/themes.md)), and Start Line is not the
final design: both layers are redesigned in 0.6 or 0.7.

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

- `public/`: Layer 1, the public site's files, served as the site root, and Layer 2, the portal, in `public/admin/`.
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
| Themes, the switches, the tokens, contrast | [docs/themes.md](docs/themes.md) |
| The forms' questions and the waiver | [docs/forms.md](docs/forms.md) |
| The team portal: routes, entrants, email, events, results, sessions | [docs/portal.md](docs/portal.md) |
| Tests, `npm run check`, the fakes, screenshots and Playwright's image, axe, flaky tests, CI | [docs/testing.md](docs/testing.md) |
| The database and its migrations | [docs/database.md](docs/database.md) |
| What comes next | [docs/roadmap.md](docs/roadmap.md) |
| Page speed and measuring it | [docs/perf.md](docs/perf.md) |
| Caching and Skew Protection | [docs/caching.md](docs/caching.md) |
| The seed photos' thumbnails | [docs/thumbnails.md](docs/thumbnails.md) |
| Speed Insights and error alerts | [docs/monitoring.md](docs/monitoring.md) |
