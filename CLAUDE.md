# SunCir01: the new sunset-circuit.com

Deployed by the Vercel project "suncirc" (team "aquatic") from `main`. Every pull request gets a preview deployment.

## Where things stand

- 0.3 to 0.8 are complete (steps 1 to 52). What each step did, and what comes next: [docs/roadmap.md](docs/roadmap.md).
- 0.8, the newest: lighter files, one kit, colour depth and motion, the portal, and payments. The rules it added, and what differs
  from its plan: [docs/design/0.8/README.md](docs/design/0.8/README.md). Showing it to people: [docs/demo.md](docs/demo.md).
- Migrations 0012 to 0021 are applied to production: [docs/database.md](docs/database.md).

## ARCHITECTURE (holds for every later step)

- Layer 1 is the public site. Layer 2 is the signed-in team portal at /admin.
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

## The look

0.6's, in [docs/design/0.6/](docs/design/0.6/README.md), with what 0.8's README changes. What it is made of, and which
part of the CSS each rule belongs to: [docs/look.md](docs/look.md). A change stays inside its own part's block.

- **Four colour sets**: Dusk (the default, the pages' own `:root`), Graphite, Sunrise and High contrast (`public/themes/`).
- **The kit**: `public/look.css` and `public/look.js` (`window.SCLOOK`), for both layers, every class `lk-`; the parts only
  the portal draws are in `public/admin/kit.css`. Glass is for
  controls only; what may be glass is listed in `e2e/look/verdicts.js`.
- **The particles** on every ground, never in High contrast, and quiet under words: a part with a fill of its own sets
  `--quiet:transparent;--quiet-w:auto`; **two springs** for every motion, none under reduced
  motion or Motion off.
- Every page works with each switch off, in each set, on a phone and a computer. No new font, no new library, no inline
  style where the CSP applies.

## Rules every change keeps

Each rule's detail is in the doc it ends with.

- **Secrets.** Never in browser code. Variables live in the Vercel project; pull them into `.env.local` (git-ignored) and
  never print or commit a value. [docs/environment.md](docs/environment.md)
- **Logs** carry codes and counts only: never a key, an email address, a name, a message body, a password (temporary ones
  too), a token or a cookie value. [docs/environment.md](docs/environment.md)
- **Nine functions**: `health`, `events`, `results`, `media`, `register`, `message`, `admin`, `pay` and `page`. New portal
  routes go in `lib/admin/routes.js`, new pay routes in `lib/pay/routes.js`, never in a new file under `api/`.
  [docs/folders.md](docs/folders.md)
- **Browser code** (`public/`) is classic scripts, with no imports from `lib/` or `api/`. The exception is
  `public/shared/`: rules the browser and the server share, as pure ES modules that import nothing and each set one
  browser global. Every call goes through `window.SCAPI` (`public/api.js`), the portal's through `window.SCADMIN`
  (`public/admin/api.js`). `public/admin/vendor/` stays as its package published it. [docs/folders.md](docs/folders.md)
- **Words.** Every word on the public pages comes from the published site document: a new one is a row in `spec.js`, its
  text in `default.js`, and its use in a template or a browser file. [docs/site-document.md](docs/site-document.md)
- **Money and time.** Money columns end in `_cents`. Event dates are `date` and event times `time`, wall-clock values at
  the venue. [docs/database.md](docs/database.md)
- **Database.** Every table has `id uuid`, `created_at timestamptz`, an index on each foreign key, and RLS on with no
  policies; `anon` and `authenticated` hold no privileges, on a new sequence either. Every function is `security invoker`
  with `set search_path = ''`, executed by `service_role` only. Migrations are additive, and go to production only when
  Aqua asks. [docs/database.md](docs/database.md)
- **Previews share the live database.** They stay at `email.configured: false`, and publishing the site document there is
  refused. PayPal is **Sandbox in Preview, Live in Production, never the other way round**.
  [docs/environment.md](docs/environment.md), [docs/paypal.md](docs/paypal.md)
- **Search engines.** At launch, remove the first header rule (`"source": "/(.*)"`) and nothing else: the rules after it,
  for the portal, the API and the pay page, stay. No `robots.txt` entry for `/admin`. [docs/site.md](docs/site.md)
- **Screenshots.** Baselines are made in Playwright's Docker image (`npm run test:visual:update`), never outside it. A
  pull request merges only when CI is green. [docs/testing.md](docs/testing.md)
- **Attribution.** Every commit message and pull request description ends with the attribution lines the session's
  instructions give. [docs/testing.md](docs/testing.md)

## Folders

Every file, and what it holds: [docs/folders.md](docs/folders.md).

- `public/`: the public site, with the portal in `public/admin/`. `dist/` is what the build makes of it, and what ships.
- `site/templates/`: the three public pages, drawn on the server by `api/page.js`.
- `api/`: the nine functions. `lib/`: server-only modules; the portal's handlers are in `lib/admin/handlers/`.
- `scripts/`: Node scripts run from a terminal. `supabase/`: the migrations, in order, and the local stack's settings.
- `test/`: unit tests, and the database's in `test/db/`. `e2e/`: journeys, screenshots, axe and the ASSERT checks.
- `docs/`, and `.github/` (CI and the "Update screenshots" workflow).

## Commands

- `npm test`: the unit tests. `npm run test:db`: the database tests, against the local stack.
- `npm run check`: everything CI runs, in its order (unit, db, journeys, visual, a11y, look); `-- <part>` runs one.
- `npm run test:e2e`, `test:visual`, `test:a11y`, `test:look`: one part, inside Playwright's image, on `dist/`.
- `npm run test:visual:update`: make or update the baselines.
- `npm run build`: `public/` to `dist/`; `-- --sizes` for the weights.
- `npm run dev:local`: the local stack, the seed and the site at https://localhost:3443 with the fakes on.
- `npm run perf -- <url>`: three loads as an iPhone 13.

## Read before you change

| Part of the site | Read first |
|---|---|
| What the public pages show, the featured event, search engines | [docs/site.md](docs/site.md) |
| Where a file is and what it holds | [docs/folders.md](docs/folders.md) |
| Environment variables, turning email on | [docs/environment.md](docs/environment.md) |
| Running it locally, the seeds, the waiting passes | [docs/running.md](docs/running.md) |
| The payments record, Payments, every payment and refund | [docs/payments.md](docs/payments.md) |
| Paying online, PayPal | [docs/paypal.md](docs/paypal.md) |
| Turning PayPal on, on the call with Sasha (the portal shows it too) | [docs/paypal-turn-on.md](docs/paypal-turn-on.md) |
| Paying in bitcoin, OpenNode, the door's code | [docs/bitcoin.md](docs/bitcoin.md) |
| Photos, video and flyers, Vercel Blob | [docs/media.md](docs/media.md) |
| The site document, drawing and caching the pages, versions | [docs/site-document.md](docs/site-document.md) |
| Editor Mode, help, the publish checklist, two editors | [docs/editor.md](docs/editor.md) |
| The site's colour set and switches, the hero's words on the sky | [docs/themes.md](docs/themes.md) |
| The look: sets, tokens, particles, kit, contrast, whose CSS is whose | [docs/look.md](docs/look.md) |
| The forms' questions and the waiver | [docs/forms.md](docs/forms.md) |
| The team portal: routes and every screen | [docs/portal.md](docs/portal.md) |
| Tests, the fakes, screenshots, axe, the ASSERT checks, CI | [docs/testing.md](docs/testing.md) |
| The database and its migrations | [docs/database.md](docs/database.md) |
| What was done, and what comes next | [docs/roadmap.md](docs/roadmap.md) |
| Showing the site to somebody, and clearing up after | [docs/demo.md](docs/demo.md) |
| Page speed and measuring it | [docs/perf.md](docs/perf.md) |
| Caching and Skew Protection | [docs/caching.md](docs/caching.md) |
| The seed photos' thumbnails | [docs/thumbnails.md](docs/thumbnails.md) |
| Speed Insights and error alerts | [docs/monitoring.md](docs/monitoring.md) |
