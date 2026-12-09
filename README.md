# SunCir01: Sunset Circuit, the Start Line build

The working repository for the new sunset-circuit.com.

It starts from "Start Line", the direction Sasha Hodder chose on December 8, 2026: the site's dark colours,
scoreboard type, results up front. The first commit is the pitched mockup exactly as shown
(`aqua-019/sunset2` at `eb43a1c`).

The site is still plain static files with no build step. They live in `public/`, which Vercel serves as the
site root. Beside it sits a back-end skeleton: server functions in `api/`, a Supabase client in `lib/`, and SQL
migrations in `supabase/`. See `CLAUDE.md` for the architecture and the folder layout.

## Run it

Serve the site alone:

```
npx serve public
```

Or run the site and the functions together with `vercel dev` (see `CLAUDE.md`).

On Vercel, the project uses the "Other" preset and no build command. `vercel.json` only adds a no-index header
so search engines leave the site alone until it launches.

## What is in here

| File | What it holds |
|---|---|
| `public/index.html` | The page and the Start Line styles |
| `public/ui.css`, `public/ui.js` | Sign-up, check-in, results, booking, volunteers, team tools, FAQ, sound |
| `public/shore.js` | The particle water (WebGL, one draw call) |
| `public/data.js` | Events, results, FAQ and sample numbers. The prize and the Circuit length are set at the top |
| `public/records.js` | The design-catalogue records applied on this page |
| `public/media/` | Photos, logo and a 12-second reel taken from sunset-circuit.com |
| `api/`, `lib/`, `scripts/`, `supabase/`, `test/` | The back end: sign-up, events, migrations and tests. See `CLAUDE.md` |

## Decided on the December 8 call

- Tampa is Saturday, April 10, 2027.
- The prize is a flat $100. There is no prize pool.
- Every booked Circuit is 60 minutes, for every audience.
- Photo permission is its own acknowledgement at the waiver step. Unticked means no permission, and a pop-up
  offers to send a privacy concern to Sasha.

## Not built yet

- Sign-ups are saved in Supabase from step 2: the events list and spots left come from `/api/events`, and the
  last step of sign-up posts to `/api/register`. Nothing is emailed or charged yet: the pass is shown on screen,
  paid events are paid at check-in, and email arrives in step 3. Migration `0002_signup.sql` has to be applied
  before any of this works on a deployment.
- The privacy message is not emailed yet. `photoNoteSend()` in `public/ui.js` is where the email route connects.
- There is no login. Team view is a section of the public page.
- The waiver, the photography advisory and the message to parents are bracketed placeholders. Sunset Circuit
  supplies the wording.

## Read this before sharing

- Results, records, photos, logo and the venue address are real, from the current site. Prices, start times,
  headcounts, booking prices and the December 17 event are samples and are labelled "Sample" on the page.
- The photos, logo and video belong to Sunset Circuit and show real people. Keep this repository and its
  deployment to the review group until the site launches.
