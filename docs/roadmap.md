What comes after 0.3: the plan written when it closed, and 0.4 step by step.

# After 0.3

Step 16 closes 0.3. What comes next, so nobody starts it by accident inside 0.3:

- **0.4**: StartLine2 as a theme that brings its own layouts; the portal's redesign (the Layer 2 redesign happening
  elsewhere); extra pages beyond the three; a design decision on Start Line's hero heading against the sky's coral stop
  (`--sky-4`, 2.88:1 white and 1.83:1 gold, below 3:1, recorded in `test/site-themes.test.js`); the entries in
  `e2e/a11y/known.json`; and a migration that drops the old `register_signup` and `submit_message` once nothing deployed
  calls them (written in step 19: `0012_drop_old_signup.sql`).
- **0.5**: the team's own tools.
- **1.0**: the handover to Sasha's own accounts: the Vercel project, the Supabase project, the Blob store (see "Moving
  the store" in [media.md](media.md)), Resend and PayPal.


# The 0.4 plan

- 17, speed, first pass: done (`3950eb4`).
- 18, clean-up: done (`ba53a6c`).
- 19, one set of rules and one way to call the server: done (`a3d5a24`). The shared rules folder `public/shared/` (the rules written twice, in `lib/` and `public/`, now once,
  as ES modules both load); one pattern for every call to the server (`SCAPI.send` in the browser, `lib/http.js` on the
  server); caching `/api/results` and `/api/media` on the CDN, cleared by tag; migration 0012 dropping the old
  `register_signup` and `submit_message` (applied to production by Aqua after the merge); the link check connecting
  only to the address it checked; making CI sturdier (the local stack checks its ports before it starts, the
  screenshots wait for what each view needs instead of a quiet network, and the Editor views are laid out again once
  the fonts are in). The rules still written twice, and how each copy differs, are listed in the pull request.
- 20, speed, second pass: this step, done. The portal's page drawn by `api/page.js` and cached on the CDN, its files
  tagged with the deployment, so a returning visit asks the network for the page (a 304) and its API calls only; the
  portal's other screens loaded on demand and while idle; the particle water
  started after the page is usable and stepping down on a device that cannot keep up; the sign-ups list and the
  overview's cards drawn again only where they changed. Not made, with the numbers in [perf.md](perf.md): splitting
  `ui.js` and three changes inside it; Google's unhinted fonts, tried in `fonts/v2/`, changed every screenshot on CI
  and came out. Image formats: a report and a recommendation for 0.5 (WebP through Vercel Image
  Optimization), in [perf.md](perf.md).
- 21: accessibility (the entries in `e2e/a11y/known.json`) and the hero heading's contrast decision.
- 0.5: the new look of Layers 1 and 2, designed in chat first, and more for the team's tools.
- 1.0: the handover to Sasha's own accounts.
