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

On Vercel, the project uses the "Other" preset and no build command. `vercel.json` adds a no-index header so
search engines leave the site alone until it launches, sends every `/api/admin/...` call to the one portal function,
and adds framing and referrer headers to the portal.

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
| `public/admin/` | The team portal at `/admin`: sign in, overview, messages and team |
| `api/`, `lib/`, `scripts/`, `supabase/`, `test/` | The back end: events, sign-up, messages, email, the portal, migrations and tests. See `CLAUDE.md` |

## The team portal

`/admin` is for the Sunset Circuit team. Nobody can sign up for it: the first owner is made by hand, once, and
everyone after that is added by an owner from the Team screen, with a temporary password that is shown once.

### Make the first owner

Do this once, after migration `0004_team_portal.sql` is applied.

1. In the Supabase dashboard for "Sunset Circuit Supabase", open Authentication, then Users. Choose Add user, then
   Create new user. Enter the owner's email address and a password of 12 characters or more, and tick
   "Auto Confirm User" so the address counts as confirmed. No email is sent.
2. In the SQL editor, run this with the same address and the owner's name:

   ```sql
   insert into public.staff (user_id, email, display_name, role)
   select id, lower(btrim(email)), 'Sasha Hodder', 'owner'
   from auth.users
   where lower(email) = lower('owner@example.com');
   ```

   It should say one row was inserted. Zero rows means the address does not match the user made in step 1.
   Check with `select display_name, email, role, active from public.staff;`.
3. In Authentication, open the sign-in settings (Sign In / Providers) and turn off "Allow new users to sign up".

Then sign in at `/admin` with that address and password. To add the rest of the team, open Team, fill in "Add a
person", and pass the temporary password on in person or by message. They choose their own when they first sign in.

### Supabase Auth settings the portal relies on

- "Allow new users to sign up" off (step 3 above).
- Password requirements at none, or a minimum length of 16 or less. Temporary passwords are 16 characters of
  capital letters and digits, and Auth would refuse them under stricter rules. The portal says so if it happens.
- Refresh token rotation on, with the reuse interval at its default of 10 seconds.

### If someone forgets their password

There is no "forgot password" email. An owner opens Team and presses Reset password for them. Their old password
and every session they had stop working at once, and they get a temporary password to change on first sign-in. An
owner who forgets theirs asks another owner. If the only owner is locked out, make a second owner with steps 1 and 2
above (a new address), sign in as them, and reset the first owner from the Team screen.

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
- The team portal at `/admin` (linked as "Team sign-in" in the footer): email and password sign-in, an overview of
  every event with its numbers, the messages from the site with read and done, and for owners the team: add a
  person, reset a password, change a role, deactivate and re-activate. See "The team portal" below.
- Migrations `0001` to `0004` have to be applied, in order, before any of this works on a deployment.

## Not built yet

- Nothing is charged. Paid events are paid at check-in.
- The portal has no entrants list, payments, check-in, emailing entrants or exports yet (step 5). The "Team view"
  section and the check-in walkthrough on the public page are still the mockup's.
- The pass on screen and in the email has a decorative code drawing, not a real QR code.
- The waiver, the photography advisory, the message to parents and the privacy policy are bracketed
  placeholders. Sunset Circuit supplies the wording.

## Read this before sharing

- Results, records, photos, logo and the venue address are real, from the current site. Prices, start times,
  how many volunteers each role needs and booking prices are samples and are labelled "Sample" on the page.
- The photos, logo and video belong to Sunset Circuit and show real people. Keep this repository and its
  deployment to the review group until the site launches.
