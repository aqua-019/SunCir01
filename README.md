# SunCir01: Sunset Circuit, the Start Line build

The working repository for the new sunset-circuit.com.

It starts from "Start Line", the direction Sasha Hodder chose on December 8, 2026: the site's dark colours,
scoreboard type, results up front. The first commit is the pitched mockup exactly as shown
(`aqua-019/sunset2` at `eb43a1c`).

The site is still plain static files with no build step. They live in `public/`, which Vercel serves as the
site root. Beside it sits the back end: server functions in `api/`, shared server code in `lib/`, and SQL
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
| `public/ui.css`, `public/ui.js` | Sign-up, check-in, results, booking, volunteers, contact, team tools, FAQ, sound |
| `public/api.js` | The page's calls to `/api`, in small named functions any markup can reuse |
| `public/shore.js` | The particle water (WebGL, one draw call) |
| `public/data.js` | Results, FAQ, roles, offers and sample prices. The fallback events list. The prize and the Circuit length are set at the top |
| `public/records.js` | The design-catalogue records applied on this page |
| `public/media/` | Photos, logo and a 12-second reel taken from sunset-circuit.com |
| `api/`, `lib/`, `scripts/`, `supabase/`, `test/` | The back end: events, sign-up, messages, email, migrations and tests. See `CLAUDE.md` |

## Decided on the December 8 call

- Tampa is Saturday, April 10, 2027.
- The prize is a flat $100. There is no prize pool.
- Every booked Circuit is 60 minutes, for every audience.
- Photo permission is its own acknowledgement at the waiver step. Unticked means no permission, and a pop-up
  offers to send a privacy concern to Sasha.

## What works

- Events, headcounts and volunteer counts come from `/api/events`. Until it answers, the list shows grey
  placeholders and no numbers; if it cannot be reached, the page lists the events in `public/data.js` with no
  headcounts and says sign-up is unavailable.
- Sign-ups are saved by `/api/register`. The booking request, the volunteer board and the "Message the team"
  dialog are saved by `/api/message`. The photo privacy note is saved with the sign-up.
- Email goes through Resend once its settings are in Vercel (see "Turn email on" in `CLAUDE.md`). Each sign-up
  gets its pass by email, and each saved message, booking, volunteer offer or privacy note is emailed to the team
  inbox. With no settings everything still saves, and each email is recorded as skipped.
- Both public POST routes are rate limited per connection.
- Migrations `0001` to `0003` have to be applied, in order, before any of this works on a deployment.

## Not built yet

- Nothing is charged. Paid events are paid at check-in.
- There is no login. Team view is a section of the public page.
- The pass on screen and in the email has a decorative code drawing, not a real QR code.
- The waiver, the photography advisory, the message to parents and the privacy policy are bracketed
  placeholders. Sunset Circuit supplies the wording.

## Read this before sharing

- Results, records, photos, logo and the venue address are real, from the current site. Prices, start times,
  how many volunteers each role needs and booking prices are samples and are labelled "Sample" on the page.
- The photos, logo and video belong to Sunset Circuit and show real people. Keep this repository and its
  deployment to the review group until the site launches.
