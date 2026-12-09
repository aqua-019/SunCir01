# SunCir01: the new sunset-circuit.com

Deployed by the Vercel project "suncirc" (team "aquatic") from `main`. Every pull request gets a preview deployment.

## ARCHITECTURE (holds for every later step)

- Layer 1 is the public site. Layer 2 will be a signed-in team portal at /admin.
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

From step 2 the page reads its events list, headcounts and spots left from `GET /api/events`, and sign-up posts to
`POST /api/register`. Everything else still comes from `public/data.js`. If `/api/events` cannot be reached, the
page lists the events in `public/data.js` and says sign-up is unavailable.

## Folder layout

| Path | What it holds |
|---|---|
| `public/` | Layer 1, the public site. Vercel serves this folder as the site root, so nothing outside it can be downloaded. No build step. |
| `public/index.html` | The page and the Start Line styles |
| `public/ui.js`, `public/ui.css` | Sign-up, check-in, results, booking, volunteers, team tools, FAQ, sound |
| `public/shore.js` | The particle water (WebGL) |
| `public/data.js` | Events, results, FAQ and sample numbers. The page reads this; for events it is only the fallback |
| `public/records.js` | The design-catalogue records applied on the page |
| `public/media/` | Photos, logo and the reel |
| `api/` | Vercel Functions. The only code that holds secrets or talks to Supabase, Resend or PayPal |
| `api/health.js` | `GET /api/health`: `{ ok: true, events: <count> }`, or a 500 with a plain message |
| `api/events.js` | `GET /api/events`: the open and closed events with fees, capacity, `going` and `spots_left`. Never drafts |
| `api/register.js` | `POST /api/register`: validates a sign-up, prices it from the event row, saves it through `register_signup` |
| `lib/` | Server-only modules shared by `api/` and `scripts/`. Never imported from `public/` |
| `lib/db.js` | The one Supabase client, built from the environment with the secret key |
| `lib/signup.js` | Sign-up validation: pure functions, one error `{ code, message, field }` at a time, in step order |
| `lib/fees.js` | Fee maths in integer cents, from the event row only |
| `lib/passcode.js` | Pass codes: `SC-XXXX-XXXX-XXXX` from 17 characters that are hard to mishear or misread |
| `lib/events.js` | Turns event rows into the public `/api/events` shape |
| `lib/http.js` | JSON answers, error answers and a request body reader capped at 10 KB |
| `test/` | `node:test` tests for the `lib/` modules. Run `npm test` |
| `scripts/` | One-off Node scripts run from a terminal |
| `scripts/seed-events.mjs` | Upserts the events in `public/data.js` into the `events` table by slug. Keeps each event's status |
| `supabase/migrations/` | SQL migrations, numbered in order |
| `vercel.json` | Adds the `X-Robots-Tag: noindex, nofollow` header to every response until launch |

Code under `public/` is browser code: classic scripts, no imports from `lib/` or `api/`, no keys. Browser code
reaches the back end only by calling `/api/...`.

## Environment

Variables live in the Vercel project. Pull them into `.env.local` (git-ignored) and never print or commit a value.

| Variable | Used by |
|---|---|
| `SUPABASE_URL` | `lib/db.js`: the Supabase project URL |
| `SUPABASE_SECRET_KEY` | `lib/db.js`: the secret key. Server only; it bypasses RLS |

Both are set for Production and Preview by the Supabase integration, which also adds other variables
(`POSTGRES_*`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_*` and more).
The code uses only the two above. They are not set for Development, so `vercel env pull` brings down neither:
check database work on a preview deployment, or pull the preview values with
`vercel env pull .env.local --environment=preview`.

## Run it locally

```bash
npm install
vercel link --yes --project suncirc --scope aquatic-17b9f112
vercel env pull .env.local
vercel dev
```

Then open http://localhost:3000 for the site. http://localhost:3000/api/health answers 500 here until
`SUPABASE_URL` and `SUPABASE_SECRET_KEY` are set for Development; until then check it on the preview deployment.
To look at the static site alone, `npx serve public` works too.

Run the tests (no database needed):

```bash
npm test
```

Seed or re-seed the events from `public/data.js` (overwrites those events' columns, except status):

```bash
node scripts/seed-events.mjs --dry-run
node scripts/seed-events.mjs
```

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
  exists and adds a new one as `draft` (or `past` if its date has gone). Open an event on purpose, for example
  `update public.events set status = 'open' where slug = 'dec19';`. Migration 0002 sets dec17 to draft and tampa
  to closed on rows the step 1 seed made; on a database that was never seeded, run the seed and set the statuses
  by hand.
- Sign-ups are saved only by `public.register_signup(...)`, one transaction that locks the event row. Only
  `service_role` may execute it and `list_public_events()`.
