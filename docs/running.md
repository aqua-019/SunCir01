Running the site locally, the seed scripts and the script that emails the waiting passes.

# Run it locally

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

Vercel serves what the build makes of `public/`, in `dist/` (step 43; `vercel.json`'s build command). The local server
serves `public/` as it is, so a change shows at once. To see what ships, build it and serve that:

```bash
npm run build
SC_BUILT=1 node scripts/dev-server.mjs
```

Run the tests (no database needed):

```bash
npm test
```

Run everything CI runs, in CI's order, before a push (step 22; Docker needed for every part but the unit tests):

```bash
npm run check
```

It starts the local stack itself, runs `unit`, `db`, `journeys` (Chromium, and WebKit as an iPhone), `visual` (the
screenshots), `a11y` (axe) and `look` (the look's ASSERT checks), the last four inside Playwright's Docker image, and
stops at the first part that fails, saying which. `npm run check -- <part>` runs one part, and
`npm run check -- visual --shard=1/2` passes the rest to Playwright. `npm run test:visual:update` makes or updates
screenshot baselines, in the same image. See "npm run check", "Playwright's image" and "The ASSERT checks" in
[testing.md](testing.md).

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
