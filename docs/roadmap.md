What comes after 0.4: 0.4 step by step, as it closed, and the plan from 0.5 to 1.0.

# 0.4, done

Step 21 closes 0.4 (steps 17 to 21).

- 17, speed, first pass: done (`3950eb4`).
- 18, clean-up: done (`ba53a6c`).
- 19, one set of rules and one way to call the server: done (`a3d5a24`). The shared rules folder `public/shared/` (the rules written twice, in `lib/` and `public/`, now once,
  as ES modules both load); one pattern for every call to the server (`SCAPI.send` in the browser, `lib/http.js` on the
  server); caching `/api/results` and `/api/media` on the CDN, cleared by tag; migration 0012 dropping the old
  `register_signup` and `submit_message` (applied to production by Aqua after the merge); the link check connecting
  only to the address it checked; making CI sturdier (the local stack checks its ports before it starts, the
  screenshots wait for what each view needs instead of a quiet network, and the Editor views are laid out again once
  the fonts are in). The rules still written twice, and how each copy differs, are listed in the pull request.
- 20, speed, second pass: done (`07c8646`). The portal's page drawn by `api/page.js` and cached on the CDN, its files
  tagged with the deployment, so a returning visit asks the network for the page (a 304) and its API calls only; the
  portal's other screens loaded on demand and while idle; the particle water
  started after the page is usable and stepping down on a device that cannot keep up; the sign-ups list and the
  overview's cards drawn again only where they changed. Not made, with the numbers in [perf.md](perf.md): splitting
  `ui.js` and three changes inside it; Google's unhinted fonts, tried in `fonts/v2/`, changed every screenshot on CI
  and came out. Image formats: a report and a recommendation (WebP through Vercel Image Optimization), in
  [perf.md](perf.md); they now come with the redesign (below).
- 21, accessibility and the hero heading's contrast: this step, done. Start Line's sky holds a darker colour
  (`--sky-hold`) behind the heading's last line and only then turns coral, so the heading is at 3:1 or more on the sky
  at the sizes the tests measure ("Contrast" in [themes.md](themes.md), with where it still falls short); the nine
  problems in `e2e/a11y/known.json` are fixed and the file is empty, so any serious or critical axe problem now fails
  CI ("Accessibility" in [testing.md](testing.md)).

Still to do from 0.4: migration 0012 (`0012_drop_old_signup.sql`, step 19) is applied to production by Aqua after the
freeze (December 18 to 20, 2026). Not made in 0.4, from the plan written when 0.3 closed: StartLine2 as a theme with
its own layouts, the portal's redesign and pages beyond the three. They belong to the redesign in 0.6 or 0.7.

# After 0.4

- **0.5**: more team tools and Layer 2 functions, the portal made simpler and quicker for the team, and further
  clean-up.
- **0.6 or 0.7**: a full redesign of the public site and the portal (Layers 1 and 2), designed as mock-ups first.
  The four themes are likely replaced. Image formats (WebP through Vercel Image Optimization, step 20's report) come
  with it, or earlier if the photos grow.
- **0.8**: further clean-up and tightening, and the team's comments. Then payments:
  - PayPal's live credentials;
  - Bitcoin invoicing;
  - one record of payments by Bitcoin, PayPal and card;
  - a merch shop through Printful.
- **1.0**: the handover to Sasha's own accounts.
- Not in a version yet: the team's session in Editor Mode, on the newest live version, with the metrics kept for it.
