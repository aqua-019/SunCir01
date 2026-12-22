# Step 43: lighter files, and nothing nobody uses

What the step decided, what it left and why. The rules it keeps are in [README.md](README.md); the weights and the paint
times, before and after, are in [../../perf.md](../../perf.md) ("Step 43").

## The build

`scripts/build.mjs` writes `dist/` from `public/`, one file in and one file out ([../../folders.md](../../folders.md)).

- **A warning stops the build.** esbuild only warns about a stylesheet it cannot read, and guesses the rest.
- **`lib/` and `api/` read the source.** `lib/` imports `public/shared/` from `public/`: what a function weighs is nothing a
  visitor downloads.
- **The templates' comments** go once, when `lib/site/templates.js` reads them. The marks the renderer looks for
  (`<!--sc:...-->` and the like) stay, and a drawn page has none left.
- **`data-per` is gone** from the three templates and `ui.js`: it named the design records behind a part, and nothing read it.
- **What ships is what is tested**: every browser test builds first and runs on `dist/`.

## The design notes (schema 11)

The window, its button, its 26 words, and the lists `stats`, `fixes`, `design` and `catalogue`. No list had another reader.
The footer's column "Walkthrough" held only their link, so the column goes too. In a stored document, a link of the team's
own to the window goes with it, a column left empty by that goes, and a call to action that led there leads to sign-up
with its own words ("Schema 11" in [../../site-document.md](../../site-document.md)). The records are in
[../0.6/](../0.6/README.md) and in the git history.

## What went, by group

- **Rules no view uses**: `.seg`, `.sw`, `.tabs`; the old chips, which are the kit's now (`.tag.warn`, `.ok`, `.new`,
  `.st-*`, `.k-*`, `.r-owner`, `.t-*`, `.sg-*` and `.vs-not_needed`; the ones left are an FAQ answer's source, a reply's
  email and the search's); the old button's danger, wide, disabled and flag-box forms, and the whole of it on the home
  page (the portal still writes `btn alt sm` in three places); `.md-warn*`, `.eyebrow`; the portal's `.card` and
  `.narrow>.hint`; `.ev .lk-word`; and the tokens
  `--seg-narrow-flow` and `--seg-narrow-cols` in every set.
- **One label moved, and stays moved**: without `.tag.new`, the FAQ's "New in this design" labels are 5.6 px further left,
  in line with the answer above them. Their class comes from the data (`'tag src ' + x[2]`, `public/ui.js`), so the search
  for the name missed it.
- **Sizes only the kit page showed**: `.lk-hl`, `.lk-title`, `.lk-body`, `.lk-small`, `.lk-64`, `.lk-28`, `.lk-22`, `.lk-36`,
  `.lk-toast-t`. The page's own words use its own classes now.
- **Code nothing calls**: `SET_IDS`, `UNDO_MINUTES`, `PHONE_MAX`, `SCADMIN.siteVersion` (the route `GET site/version` stays:
  it is part of the portal's API, and tested), `applyMessage` and the list it kept, five shares no file took, two fields
  of Editor Mode's state, three unused names, and four parts of `specJson()` the portal never read.
- **`ui.js`'s `seg()`** writes the kit's row, where its output used to be rewritten before it was drawn.

## What the coverage run showed

`scripts/look-coverage.mjs` over 507 visits: every view of the ASSERT checks at both widths, and Chromium's journeys. 239
rules were used by none of them. 25 had nothing that makes them, and went (they are in the list above). The other 214 stay,
each looked up in the scripts and the templates:

- **States no test visits**: a pointer over it, focus, a press, an error line, an empty list, a stale copy, a drag; the
  door's camera, search and refusals; an alert about an event's date; a file that failed.
- **Other browsers**: the `-moz-` parts of a slider and a meter, no `linear()`, no `backdrop-filter`, no hover, print, less
  transparency.
- **`.tag.rs-*`**: a reply's email that failed, was skipped or waits (`'rs-' + status`, `portal-messages.js`).

## Rules that repeat

349 rules had the same declarations as another in the same block and the same at-rule. 96 are merged into 77 others. A rule
moves only where every rule it passes either sets none of the same properties or has another specificity, so no two rules
that can override each other changed places (checked over every such pair, about 124,000, before and after).

Left for step 44: 89, each of which would have to pass a rule it competes with; the vendor parts of a slider and a meter,
which must stand alone, since one unknown selector drops a whole rule; `:has()` beside a selector without it, for the same
reason in an older browser; and everything that repeats across blocks.

## `CLAUDE.md`

From 14,410 to 8,208 bytes. No rule went; where each line taken out stands now:

| What it said | Where it is |
|---|---|
| 0.3, 0.4 and 0.5, a line each | [../../roadmap.md](../../roadmap.md): its first lines, "0.4, done" and "0.5, done" |
| 0.6 and 0.7, step by step (28 to 42) | [../../roadmap.md](../../roadmap.md), "0.6, done" and "0.7, done" |
| What each migration adds, when Aqua applied it, and what the code answers without one | [../../database.md](../../database.md) |
| The day the look was approved, and Start Line carrying on as Dusk | [../0.6/README.md](../0.6/README.md), "The decisions" |
| The look's values are binding; the ASSERT checks measure its rules on every view | [../../look.md](../../look.md), [../../testing.md](../../testing.md) |
| Where the site's set is chosen, and each person's own for the portal | [../../look.md](../../look.md), "Portal colours" and its first part |
| The hero's heading at 3:1, and where it falls short | [../../themes.md](../../themes.md) |
| The Hobby plan's 12 functions | [../../folders.md](../../folders.md) |
| The shared modules' globals by name, what "pure" means there, and the QR decoder | [../../folders.md](../../folders.md) |
| `SCADMIN` sends through `SCAPI.send` | [../../portal.md](../../portal.md) |
| `id`'s default | [../../database.md](../../database.md) |
| A preview records every email as skipped, and answers 409 `publish_on_live_site` | [../../environment.md](../../environment.md), [../../site-document.md](../../site-document.md) |
| The header rules' paths one by one, and why there is no `robots.txt` | [../../site.md](../../site.md) |
| Baselines on a laptop or on CI, and `npm run check` before a push | [../../testing.md](../../testing.md) |
| What is in each folder, file by file | [../../folders.md](../../folders.md) |
| The browsers each command uses | [../../testing.md](../../testing.md) |
