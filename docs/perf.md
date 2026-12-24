# Page speed (steps 17, 20, 23, 27, 28, 38, 42 to 52)

Step 17's measurements come first; step 20's are in "Step 20: speed, second pass" below, then the image formats
report, Today in place of the overview (step 23), Numbers (step 27), 0.6's foundation (step 28), the photos in WebP
and AVIF (step 38), and 0.6 and 0.7 together against the site before them (step 42). 0.8 is step by step from "Step 43", and together in "Step 52".

## How it is measured

```bash
npm run perf
```

```bash
npm run perf -- https://<a preview's address>/
```

`scripts/perf.mjs` (Playwright's Chromium, no secret, changes nothing) loads the page three times as an iPhone 13:

- **first**: nothing cached, no slowdown;
- **slow**: nothing cached, the CPU 4 times slower and about 150 ms added to every request;
- **returning**: the first load's tab opened again, with the cache it kept.

For each it prints requests (answered by the network, 304s included, or by the browser's cache), the bytes that came
over the network by type, TTFB, FCP, LCP and the long tasks, then writes the same as JSON to `perf-results/`
(git-ignored). The long tasks include the particle water, which a headless browser draws in software: they are not a
phone's real cost, and Speed Insights (see `monitoring.md`) is the measure of real visitors. A preview behind Vercel's
sign-in is measured from its share link (the deployment's Share button): a separate browser opens it once for the
sign-in cookie, the measuring browsers get that cookie with empty caches, and they load the address without the token,
so Vercel's redirect is not counted. The token is never printed or saved.

The numbers below are the median of three runs from the same machine, on December 14, 2026. KB is the transfer size, in units of 1,024 bytes.

## Production before step 17 (`https://suncirc.vercel.app/`)

| Load | Requests (network / cache) | KB | HTML | JS | CSS | Fonts | Images | Video | API | TTFB | FCP | LCP | Long tasks |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| first | 26 (26 / 0) | 835 | 25 | 59 | 8.6 | 91 | 646 | 0.3 | 5.0 | 288 ms | 652 ms | 652 ms | 21, 4,526 ms |
| slow | 26 (26 / 0) | 835 | 25 | 59 | 8.6 | 91 | 646 | 0.3 | 5.0 | 484 ms | 1,052 ms | 1,052 ms | 22, 5,205 ms |
| returning | 26 (19 / 7) | 34 | 25 | 1.8 | 0.3 | 0 | 2.1 | 0.3 | 5.0 | 32 ms | 600 ms | 600 ms | 21, 4,699 ms |

- 6 scripts, 2 stylesheets (`ui.css` and Google's font CSS), 6 font files from Google, 7 images (the home strip's four
  photos, full size, are 578 KB of the 646), the reel's first bytes, 3 API calls.
- A returning phone still asks the network 19 times: the page, the 3 API calls, and 15 revalidations (`.js`, `.css`
  and the photos answer 304), since every file is sent `max-age=0, must-revalidate`.

## What step 17 changes, and what to expect

- **Fonts** from the site (`/fonts/v1/`, a year's cache): no connection to two Google hosts before the first text, and
  the returning load asks for none. They are the 21 files Google serves to Chrome on a computer (hinted, about 22 KB
  each, 306 KB in all). Google gives phones and Macs smaller, unhinted files (about 15 KB each), so a phone's first load
  now carries about 40 KB more font (133 KB against 91). The unhinted files were tried: the Editor's screenshot
  differences appear locally with any fonts and on CI with neither, so there is no sign the unhinted files change a
  pixel, but CI has not checked them. They wait for a step that tries them on CI (a `v2` folder). Step 20 tried them:
  every screenshot changed ("What came out", step 20).
- **Photos** (`/media/`, a day's cache): a returning phone asks for none. With `scripts/seed-media.mjs --thumbs` run on
  production (Aqua's step after merge, see `thumbnails.md`) the home strip's four tiles go from 578 KB to 216 KB,
  about 362 KB off the first load. Until then the preview, which shares production's database, still loads the photos.
  It was run on production on December 14, 2026: the 15 seed photos now use their 640 px thumbnails, and the home strip
  went from 578 KB to 216 KB.
- **The reel** has no `src` until it is about a screen away, so the first load fetches nothing of it.
- **Pages** are served from Vercel's CDN while they are redrawn in the background (`stale-while-revalidate`), so after
  the first hour no visitor waits for the function. Measured by TTFB on a page already in the cache.
- **`.js` and `.css`** on the three pages carry the deployment's id (Skew Protection is on for this project, see
  `caching.md`) and are cached for a year, so a returning phone asks for none of them until the next deploy.
- **The portal** no longer loads Editor Mode's seven files (about 289 KB before compression) until `#editor` opens.

## This PR's preview, against production at the same time

Measured at 16:50 UTC (11:50 in New York), production and then the preview of the step's first commit (`ce0f0d7`), three
runs each.

**Production** (`https://suncirc.vercel.app/`):

| Load | Requests (network / cache) | KB | HTML | JS | CSS | Fonts | Images | Video | API | TTFB | FCP | LCP | Long tasks |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| first | 26 (26 / 0) | 972 | 25 | 59 | 8.6 | 95 | 780 | 0.3 | 5.0 | 144 ms | 348 ms | 348 ms | 22, 4,264 ms |
| slow | 25 (25 / 0) | 838 | 25 | 59 | 8.6 | 95 | 646 | 0.3 | 5.0 | 167 ms | 552 ms | 552 ms | 23, 5,148 ms |
| returning | 26 (19 / 7) | 34 | 25 | 1.8 | 0.3 | 0 | 2.1 | 0.3 | 5.0 | 60 ms | 208 ms | 208 ms | 21, 4,264 ms |

**The preview**, without Vercel's toolbar (below):

| Load | Requests (network / cache) | KB | HTML | JS | CSS | Fonts | Images | Video | API | TTFB | FCP | LCP | Long tasks |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| first | 26 (26 / 0) | 1,011 | 25 | 59 | 8.7 | 133 | 780 | 0 | 5.3 | 135 ms | 680 ms | 680 ms | 32, 6,751 ms |
| slow | 25 (25 / 0) | 877 | 25 | 59 | 8.7 | 133 | 646 | 0 | 5.3 | 168 ms | 536 ms | 536 ms | 32, 7,128 ms |
| returning | 26 (12 / 14) | 32 | 25 | 1.8 | 0.3 | 0 | 0 | 0 | 5.3 | 93 ms | 212 ms | 212 ms | 30, 5,995 ms |

- **Vercel's toolbar** is on every preview and never on production: 5 requests (`feedback.js`, its frame, a sign-in
  check) and 63 KB, left out of the table above. It also keeps the network busy, so the measuring window runs about 8 s
  instead of 4.5 s, and the particle water, drawn in software, makes long tasks all that time. With `vercel.live`
  blocked, the preview's first load has 18 long tasks (about 3.9 s), against production's 22.
- **Images**: the first load fetches one more photo below the fold (`a13.jpg`, 134 KB) on both sites now; it did not
  earlier that day. That photo is lazy, and whether it loads depends on timing. The slow load shows the same 646 KB on both.
  Both still load the full photos until `seed-media --thumbs` runs on production.
- **Fonts**: 133 KB against 95, the hinted files (see above). Two fewer hosts to connect to, and none on a return.
- **Video**: no request for the reel until it is near.
- **Returning**: 12 requests to the network against 19 (one of them a 204 from `/` that only a preview asks for), and
  no photo or font. The 7 scripts and stylesheets still come back with a fresh copy on this preview, because its rule
  keyed on `dpl`, which Vercel takes out (see `caching.md`). With `sc-dpl` they come from the cache, and a returning
  phone asks for the page and its 3 API calls only.
- **TTFB, FCP and LCP** move with the network and the CDN's cache more than with the site: the preview's first-load FCP
  ran from 224 to 712 ms over nine loads, with the toolbar or without, and production's was 652 ms earlier that day
  and 348 ms here. Three runs cannot tell them apart; Speed Insights measures real visitors.
- **The portal** (`/admin/`, a computer, empty cache): 24 requests and 335,651 bytes on production, 17 and 246,297 on
  the preview. Editor Mode's seven files (89,170 bytes compressed) now come only when `#editor` opens.

## Step 20: speed, second pass

### How it is measured

```bash
node scripts/test-seed.mjs --big-event
```

```bash
SC_FAKES=1 VERCEL_SKEW_PROTECTION_ENABLED=1 VERCEL_DEPLOYMENT_ID=dpl_lab1 node scripts/dev-server.mjs
```

```bash
npm run perf -- --lab
```

`--lab` measures the local site (`https://localhost:3443`) three times and prints the medians. It needs the local
stack and the test seed (it signs in as the seed's owner, once per run), and refuses any address that is not local.
Skew Protection's two variables make the server tag the files as Vercel does. Every part can also run on its own:
`--no-water`, `--taps`, `--portal`, `--list <slug>`, `--runs <n>`.

- **The home page**, as an iPhone 13: first, slow (CPU 4 times slower, 150 ms more per request) and returning, as in
  step 17, and now the **main thread** of each load from Chrome's trace: busy (the time inside tasks), JavaScript (the
  CPU profiler's samples) and each script's own run and compile time. Then two taps on the slow profile (Register to
  step 1, a photo to the viewer) and the **first tap**: Register tapped as soon as the page's scripts have run, and how
  long the tap waited for the main thread.
- **The home page without the particle water**: the same three loads with `shore.js` blocked through Chrome's
  `Network.setBlockedURLs`, not Playwright's routing, which turns the browser's cache off and spoils the returning load.
- **The portal**, as an iPhone 13: the sign-in page, first and returning; signed in, the overview with an empty cache,
  opening an event's Sign-ups, opening Editor Mode, and the overview returning. From step 23 the first screen is Today:
  "signed in, first", "signed in, Refresh" (its Refresh tapped, until the status line empties) and "signed in,
  returning". Each step counts requests (network and
  cache), KB over the network, a gzip estimate (the local server does not compress, Vercel does; a 304 counts its own
  bytes), scripts, the time until the screen is usable and the busy main thread.
- **The list**: the event `big` (300 sign-ups) open on the slow profile; another phone checks one person in or out;
  Refresh; the time from the answer's arrival to the frame after the list changed, three times.

The local server answers a file with a strong ETag and a 304 when it has not changed, as Vercel does, and Chrome is told
to trust its throwaway certificate's key, so a returning load is cached as on the real site. TTFB is local and means
nothing here. **The particle water is drawn in software** in a headless browser (no GPU): every load with the water
spends seconds of main thread on it, which a phone's GPU does not. Those numbers compare the two versions of the code
on the same machine; they are not a phone's.

"Before" is `a3d5a24` (step 19's merge) and "after" is this branch as merged, with the fonts on `v1` (they came out:
below), measured the same way on the same machine (this session's cloud container) on December 15, 2026, medians of 3
runs, one after the other. "Before" ran from a copy of `a3d5a24` with only the two measuring files changed
(`scripts/dev-server.mjs` and `scripts/serve-bytes.mjs`: the ETag and its 304). The portal's table comes from a
separate `--portal` run of 3 on each, after the script learned to tell a 304 by its bytes (Chrome sometimes reports
the 304 too late, and the kept copy was then counted as sent). A first set of numbers, taken on December 14 in an
earlier container with the unhinted fonts, is replaced by these. KB are units of 1,024 bytes.

### Before and after

**The home page, with the particle water:**

| Load | | Requests (network / cache) | KB | Fonts KB | FCP | Busy | JavaScript | Long tasks |
|---|---|---|---|---|---|---|---|---|
| first | before | 26 (26 / 0) | 717 | 133 | 504 ms | 3,836 ms | 200 ms | 19, 4,275 ms |
| | after | 26 (26 / 0) | 720 | 133 | 232 ms | 2,276 ms | 182 ms | 15, 2,712 ms |
| slow | before | 26 (26 / 0) | 717 | 133 | 564 ms | 4,530 ms | 434 ms | 20, 4,808 ms |
| | after | 26 (26 / 0) | 720 | 133 | 492 ms | 3,980 ms | 381 ms | 27, 4,177 ms |
| returning | before | 27 (5 / 22) | 221 | 0 | 100 ms | 3,453 ms | 111 ms | 18, 3,907 ms |
| | after | 26 (4 / 22) | 87 | 0 | 132 ms | 2,284 ms | 107 ms | 15, 2,630 ms |

The before "returning" (221 KB) carries one more photo below the fold (`a13.jpg`, 134 KB), lazy, which loads or not
with timing, as in step 17. The 3 KB more on the first load is `shore.js`'s step-down.

**Taps on the slow profile:** Register to step 1, 302 ms before and 154 ms after; a photo to the viewer, 247 ms and
122 ms. **The first tap**, Register tapped as soon as the page's scripts have run: the scripts had run at 920 ms and
806 ms; the tap was handled at 1,267 ms and 836 ms (431 ms sooner); step 1 showed at 1,308 ms and 871 ms.

**The home page, without the particle water** (nothing else on the page changed, so these are the control):

| Load | | Requests (network / cache) | KB | Fonts KB | FCP | Busy | JavaScript | Long tasks |
|---|---|---|---|---|---|---|---|---|
| first | before | 28 (26 / 0) | 835 | 133 | 100 ms | 210 ms | 71 ms | 0 |
| | after | 27 (25 / 0) | 701 | 133 | 156 ms | 208 ms | 94 ms | 1, 61 ms |
| slow | before | 27 (25 / 0) | 701 | 133 | 500 ms | 913 ms | 330 ms | 3, 364 ms |
| | after | 27 (25 / 0) | 701 | 133 | 500 ms | 920 ms | 295 ms | 3, 347 ms |
| returning | before | 27 (4 / 21) | 87 | 0 | 152 ms | 188 ms | 88 ms | 1, 60 ms |
| | after | 27 (4 / 21) | 87 | 0 | 148 ms | 183 ms | 93 ms | 1, 61 ms |

The blocked `shore.js` is counted as a request but is neither network nor cache. The before "first" (835 KB) carries
the lazy `a13.jpg` again. Without the water the two versions are the same page, and they measure the same within the
run-to-run spread (FCP 100 and 156 ms on the first load, both 500 ms on the slow one).

**The portal**, as an iPhone 13 with no slowdown:

| Step | | Requests (network / cache) | KB | gzip KB | Scripts (from the network) | Usable | Busy |
|---|---|---|---|---|---|---|---|
| sign-in page, first | before | 27 (27 / 0) | 548 | 267 | 16 (16) | 132 ms | 120 ms |
| | after | 20 (20 / 0) | 348 | 203 | 9 (9) | 107 ms | 100 ms |
| sign-in page, returning | before | 27 (21 / 6) | 6.2 | 6.3 | 16 (16) | 105 ms | 102 ms |
| | after | 20 (2 / 18) | 0.7 | 0.8 | 9 (0) | 84 ms | 84 ms |
| overview, first | before | 30 (30 / 0) | 599 | 312 | 16 (16) | 155 ms | 148 ms |
| | after | 30 (30 / 0) | 608 | 316 | 16 (16) | 167 ms | 160 ms |
| Sign-ups of jun15, opened | before | 1 (1 / 0) | 5.3 | 2.0 | 0 | 43 ms | 29 ms |
| | after | 1 (1 / 0) | 5.3 | 2.0 | 0 | 45 ms | 27 ms |
| Editor Mode, opened | before | 34 (27 / 7) | 777 | 246 | 19 (19) | 101 ms | 188 ms |
| | after | 34 (21 / 13) | 709 | 224 | 19 (15) | 90 ms | 165 ms |
| overview, returning | before | 30 (22 / 8) | 13 | 7.7 | 16 (16) | 261 ms | 131 ms |
| | after | 30 (3 / 27) | 7.0 | 2.1 | 16 (0) | 202 ms | 125 ms |

The local server does not compress, so the gzip column estimates what Vercel sends; a 304 counts its own bytes. Usable
and busy times move by 20 to 30 ms between sets of runs of the same code. The overview's first load, usable, over three
sets of three runs each (the lab run, and two `--portal` runs): 151, 167 and 155 ms before, 137, 134 and 167 ms after;
the seven screen files now run after the overview is drawn, inside the measuring window. It carries 9 KB more (4 KB
compressed): the new code in `admin.js` (the screens' loader), `portal-event.js` (the list kept by key), `dom.js` and
`portal-overview.js`, and the page's tagged addresses.

**The sign-ups list** of `big`, 300 sign-ups, one changed per refresh, on the slow profile: **198 ms before, 42 ms
after**, and 0 of the 300 rows kept as the same nodes before, 299 after.

**The overview's event cards**, 14 cards, drawn again with nothing changed, on the slow profile (CPU 4 times slower),
from the answer's arrival to the frame after, timed in the page the way `--list` times the list (a small script of
this step's, not kept; medians of 7, on December 14 in the earlier container): **46 ms before, 25 ms after**. The same
wait around a change of one hidden node takes 6 ms.

### What stayed, and why

- **The portal's page through `api/page.js`** (section 1). A returning visit asks the network for the page and its API
  calls only: the sign-in page 21 requests to the network before, 2 after (the page and `GET me`), 6.2 KB to 0.7 KB;
  the overview 22 before, 3 after (the page, `GET me` and `GET overview`), 13 KB to 7 KB. Every script, stylesheet and
  font comes from the cache. The page carries its own strong ETag and answers 304, as the static file did: without
  it the page came back whole on every return (16 KB, 5.2 KB compressed). Editor Mode, opened: 27 requests to the
  network before, 21 after, since the portal and the preview frame's home page now ask for the same tagged `ui.css`,
  `api.js` and shared files.
- **The other screens on demand** (section 2). The sign-in page, every visitor's first visit, loads 7 scripts fewer:
  20 requests against 27, 200 KB fewer before compression (64 KB compressed), usable at 85 to 107 ms against 110 to
  138. Once signed in, the overview's first load still fetches the seven files, while idle after it is drawn, so its
  requests are the same in the measuring window and its time to usable is the same within the spread (above): the
  overview does not wait for files it does not use.
- **The particle water per device** (section 4). Starting it after the page is usable moved the first paint (FCP 504
  ms to 232 on the first load, 564 to 492 on the slow one) and the first tap (handled at 836 ms against 1,267).
  Stepping down on a slow device halved the particles on this machine's software renderer, as it would on a phone
  that cannot keep up: the first load's busy main thread went from 3,836 ms to 2,276, the slow load's from 4,530 to
  3,980, the returning load's from 3,453 to 2,284, and the taps from 302 to 154 ms and 247 to 122. These are a
  headless browser's numbers (above): on a phone that keeps up, the water stays at its full count and only the later
  start applies. The returning load's FCP (100 ms before, 132 after) is within the spread of the page without the
  water.
- **The list kept by key** (section 5): 198 ms to 42 ms per refresh of 300 sign-ups.
- **The overview's cards kept by key**: 46 ms to 25 ms per redraw.

### What came out, and why

- **Google's unhinted fonts** (section 3), in a `public/fonts/v2/` folder: the same families, weights and ranges as
  `v1`, 207,268 bytes for the 21 files against 313,312, so 41 KB less on the home page's first load (92 KB of fonts
  against 133) and 28 KB less on the portal's sign-in page. **CI's screenshots changed in every view compared with a
  baseline: 182 of 182** (run 49423843275, commit `3e5a335`; the 6 that passed are the preview-marks checks, which
  compare a page with itself). The glyphs' widths and line heights differ, so text wraps elsewhere and 37 views
  changed height (from 266 px shorter, `portal-media` at 390, to 73 px taller, the themes' `home-everything` at
  390). The fewest pixels changed were in `viewer` (1,571 at either width), the most in `high-contrast-home-everything`
  at 1440 (4,384,357). By page: the home page and its windows 16 views, the themes 32, the section layouts and
  banners 30, the forms 12, the sign-up steps 8, the gallery and pay 8, the library 34, the portal 13, Editor Mode 29.
  The baselines were not made again, as this step required: the pages point at `v1/` again and the `v2/` folder came
  out (its files are in commit `3e5a335`, for a step that may change how the site looks). The same run's journey at
  320 px in High contrast found the home page 6 px wider than the screen in Chromium with `v2` (326 px); it passed
  on `main`.
- **Splitting `ui.js`** (section 5). On the slow load `ui.js` costs 250 to 350 ms of main thread (285 ms with the water
  and 246 ms without on `a3d5a24` above; 294 and 343 ms on December 14), over the 50 ms line, so a split was looked at. Its compile is 1 ms: Chrome compiles it off the
  main thread while it streams. The run time is the first screen's own work: reading the theme's colours for the art
  (`art`, `token`) and the style recalculation they force, the first layout in `reveals`, and the first New York time
  zone lookup in `venueToday`. What the first screen does not need is the sign-up and its questions (lines 219 to 584,
  33,602 bytes, 10,236 compressed), the booking quote (908 to 987, 2,933 compressed) and the sound (1,131 to 1,206,
  2,985 compressed): about 16 KB of `ui.js`'s 34.8 KB compressed. Moved to a later file, those bytes would still load on
  every first visit, plus one request, and the main thread would save nothing (that code only defines functions at
  start). It would not meet any of the bars, so it was not made.
- **Three changes inside `ui.js` and `rules.js`**, tried and taken out: the New York date format made once and kept,
  the art's colours read only when there is a canvas to draw, and the reveals' layout reads done in one batch. Five
  runs each of `--no-water`, slow load, busy / JavaScript / `ui.js` / `rules.js`, in ms (December 14, in the earlier
  container):

  | `ui.js` / `rules.js` | Busy | JavaScript | `ui.js` | `rules.js` |
  |---|---|---|---|---|
  | as before / as before | 1,238 | 448 | 342 | 110 |
  | all three / changed | 1,229 | 469 | 352 | 75 |
  | the art only / changed | 1,133 | 396 | 308 | 75 |
  | all three / as before | 1,154 | 403 | 298 | 65 |

  The spread between runs of the same code is about 100 ms, and the order of the four rows changed from one set of
  runs to the next: none showed a saving of 20 ms that held. A CPU profile showed why: reading the art's colours later
  moved the style recalculation it forced, from `art` (104 ms to 45) to the first layout in `reveals` (91 ms to 150).
  `ui.js` and `rules.js` are as they were.

### The portal's headers, before and after

`vercel.json`'s `/admin` rules are unchanged, and header rules match the address asked for, so `/admin` keeps them
after the rewrite. `curl -I https://suncirc.vercel.app/admin/` on production (the static file) on December 14, 2026,
against the same request to the local server on this branch, which applies `vercel.json` the same way:

| Header | Production, before | This branch (local) |
|---|---|---|
| `content-security-policy` | `default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob: https://*.public.blob.vercel-storage.com; media-src 'self' blob: https://*.public.blob.vercel-storage.com; connect-src 'self' https://vercel.com; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` | The same, character for character |
| `x-frame-options` | `DENY` | `DENY` |
| `referrer-policy` | `same-origin` | `same-origin` |
| `x-content-type-options` | `nosniff` | `nosniff` |
| `x-robots-tag` | `noindex, nofollow` | `noindex, nofollow` |
| `cache-control` | `public, max-age=0, must-revalidate` | `public, max-age=0, must-revalidate` |
| `content-type` | `text/html; charset=utf-8` | `text/html; charset=utf-8` |
| `etag` | Vercel's, for the file | The page's own (`adminTag`), with a 304 when named |
| `vercel-cdn-cache-control`, `vercel-cache-tag` | none | `public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400` and `admin`, both for Vercel's CDN |
| `last-modified`, `accept-ranges`, `content-disposition`, `access-control-allow-origin: *` | Vercel's, on every static file | none: a function's answer does not get them |

`/admin/index.html`, a 200 with the same file before, answers 308 to `/admin/`. The same check on this PR's preview
is in the PR's description.

### Unit tests

`npm test` on `a3d5a24`: 805 tests, 770 passed, 35 skipped (the database tests, without the local stack), none
failed. On this branch: 821 tests, 786 passed, 35 skipped, none failed. The new ones cover the portal's page (`p=admin`, its
headers and tag, its Skew tagging, a query, `HEAD`, `POST`, its ETag and 304), the dev server's `/admin` rewrites and
redirect, every screen file present and loaded one way only, the particle water's step-down with frame times passed in,
and `perf.mjs`'s new parts. The browser journeys add, in `e2e/journeys/speed.spec.js`: the screens' files after the
overview, each once; a deep link after a reload; a failed load with Try again fetching only what failed; and the
sign-ups list keeping its unchanged rows, the focus, the search and the typed words across a refresh (also on an
iPhone in WebKit).

## Image formats (step 20, a report only)

Built in step 38, with AVIF as well: "Step 38: WebP and AVIF", at the end.

Nothing about images changes in step 20. Measured on December 14, 2026 with Pillow (WebP with `method=6`, AVIF with
`speed=6`), from the JPEGs the site serves. The qualities are encoder settings, not a match by eye: WebP 80 and AVIF 50
are about what a JPEG at 86 looks like, but that is to be checked by eye before anything changes.

| Files | JPEG (as served) | WebP 75 | WebP 80 | AVIF 50 | AVIF 75 |
|---|---|---|---|---|---|
| The 15 seed photos, full size (1280 px) | 2,128 KB | 1,482 KB (30% less) | 1,798 KB (15% less) | 1,063 KB (50% less) | 1,968 KB (8% less) |
| Their 15 thumbnails (640 px) | 764 KB | 459 KB (40% less) | 559 KB (27% less) | 321 KB (58% less) | 646 KB (15% less) |
| One upload as the portal makes it (2048 px, JPEG 0.86; a seed photo scaled up) | 639 KB | 329 KB | 393 KB | 206 KB | 412 KB |

The home page's first visit shows four thumbnails (216 KB): about 85 KB less as WebP 75, about 125 KB less as AVIF 50.

**Making them in the browser is not an option for uploads.** `media.js` re-encodes every photo on a canvas, and Safari
cannot encode WebP or AVIF from a canvas (it gives a PNG), nor can Chrome encode AVIF: the iPhones the team uploads
from would still send JPEGs.

**Vercel Image Optimization** (read on December 14, 2026: [Image Optimization](https://vercel.com/docs/image-optimization),
last updated August 13, 2026; [Limits and Pricing](https://vercel.com/docs/image-optimization/limits-and-pricing),
November 12, 2026; [Managing Usage & Costs](https://vercel.com/docs/image-optimization/managing-image-optimization-costs),
February 26, 2026; [vercel.json `images`](https://vercel.com/docs/project-configuration/vercel-json), August 14, 2026;
[Pricing](https://vercel.com/pricing)):

- Without Next.js it is the `images` property in `vercel.json` (`sizes` is required; `formats` takes `image/avif`
  and `image/webp`; `remotePatterns` must list Blob's host for the uploads; `minimumCacheTTL`) and addresses of the form
  `/_vercel/image?url=<source>&w=<one of sizes>&q=<quality>`. The browser's `Accept` header is part of the cache key,
  with the query and the source's content. An optimized image is kept for the larger of the source's `max-age` and
  `minimumCacheTTL` (3,600 seconds by default). No new dependency and no new function.
- Billed per transformation (each cache miss or stale image, per source, width, quality and format), per cache read
  and per cache write (in 8 KB units). Hobby includes 5,000 transformations, 300,000 cache reads and 100,000 cache
  writes a month; Pro is charged from the first, at $0.05 to $0.0812 per 1,000 transformations, $0.40 to $0.64 per
  million reads and $4.00 to $6.40 per million writes by region, out of Pro's $20 monthly usage credit first. Source
  images up to 8192 px; JPEG, PNG, WebP and AVIF are optimized, other formats are served as they are. On Hobby, past
  the limits, new images answer 402.
- Vercel's own advice for cost: one format (WebP only, not both), a `minimumCacheTTL` of 31 days for images that do
  not change, a short list of widths and qualities, and no optimizing images under 10 KB.
- For this site: about 100 photos at two widths (640 and 1280) in WebP only is about 200 transformations a month with
  a 31-day cache, about $0.02; even 10,000 visits a month reading five photos each from the global cache would be
  about $0.15 of reads. Well inside the $20 credit.

**Recommendation for 0.5:** serve WebP through Vercel Image Optimization, WebP only, widths 640 and 1280 (and 2048 for
the viewer), a 31-day `minimumCacheTTL`, `remotePatterns` for the Blob host, with the JPEGs kept as the sources and the
fallback (`<picture>` or `srcset`, nothing visible changes). AVIF saves more (half against WebP's third) but is slower
to make and a second format doubles the transformations; try it after WebP if the numbers ask for it. Check the
qualities by eye on the seed photos first, and try it on a preview before production.

## Step 23: Today in place of the overview

`npm run perf -- <url> --portal --runs 3` on the local stack, as an iPhone 13 with no slowdown, on December 15, 2026:
the overview at `7929424` and Today on this step, against the same database, with the same script. Medians of three.

| Step | The overview (`7929424`) | Today (step 23) |
|---|---|---|
| Signed in, first: first paint | 108 ms | 80 ms |
| Signed in, first: largest paint | 164 ms | 132 ms |
| Signed in, first: usable | 150 ms | 126 ms |
| Signed in, first: main thread busy | 152 ms | 142 ms |
| Signed in, first: requests | 30 | 32 (`portal-today.js`, and `portal-help.js` while idle) |
| The first screen's own call | `GET overview`, 5.9 KB | `GET today`, 0.8 KB |
| Refresh: usable | 46 ms | 45 ms |
| Refresh: the answer (KB, gzip KB) | 5.8, 1.2 | 0.8, 0.7 |
| Signed in, returning: first paint | 148 ms | 144 ms |
| Signed in, returning: usable | 167 ms | 157 ms |
| An event's Sign-ups, opened | 51 ms, 1 request | 45 ms, 2 requests |
| Editor Mode, opened | 87 ms | 93 ms |

Today asks for less: its answer holds codes and numbers, not every event. An event's Sign-ups now asks `GET overview`
too, once, for the event's line (volunteers, new messages, results and photos), which the overview had already read.
Editor Mode's 6 ms is within what moves between sets of runs of the same code (20 to 30 ms for busy times, above).

## Step 27: Numbers

Numbers opens with one request, `GET numbers`, which reads its numbers from the database in one go (one function per
kind of number, called at once). Measured on December 16, 2026 on the local stack, as an iPhone 13 with no slowdown,
five runs each, medians: the time from the start until the screen's first content is drawn (Today's first row,
Numbers' chart, Messages' first message), for the seed's next event.

| | Median | Requests to `/api/admin` |
|---|---|---|
| Numbers, opened from Today (its files already loaded while idle) | 35 ms | 1: `GET numbers` |
| `/admin/#numbers`, signed in, a first load | 145 ms | `GET me`, `GET numbers`, and the shell's `GET overview` (Messages' count, as on every screen but Today) |
| `/admin/#messages`, signed in, a first load, in the same runs | 156 ms | `GET me`, `GET overview` and `GET messages`, twice each |
| `/admin/` (Today), signed in, a first load, in the same runs | 116 ms | `GET me`, `GET today` |

The overview took 167 ms (signed in, returning, usable, in step 23's table above); Numbers takes 35 ms from inside the
portal and 145 ms on a first load. On the server, `GET numbers` answered in 16 ms (median of ten), `GET overview` in
26 ms and `GET today` in 23 ms in the same runs.

The three files the step adds load while idle with the other screens' files (`SCREEN_FILES`), never before Today is
drawn: `charts.js` 9.1 KB (3.5 KB gzipped), `portal-numbers.js` 18.5 KB (5.9 KB) and `portal-activity.js` 16.2 KB
(5.2 KB).

## Before 0.6

Step 28 brings the 0.6 look in (the kit's `look.css` and `look.js` on every page, a colour set's file where one is
chosen, the pattern's tile, `backdrop-filter` on controls). Before it, `npm run perf -- <url> --runs 3` (and
`npm run perf -- https://localhost:3443 --portal --runs 3`) on the local stack and the test seed, with the server
started as step 20's "How it is measured" says (Skew Protection's two variables, so the files carry the deployment's
tag as on Vercel), as an iPhone 13, on December 16, 2026, at `f2a8021` (0.5 closed, the design pack in): medians of
three. "Slow" is the script's 4G and 4× CPU run; "usable" in the portal is the first screen's content drawn.

| Page | Load | Requests | Bytes | First paint | Largest paint | Other |
|---|---|---|---|---|---|---|
| `/` | first | 27 | 867 KB | 168 ms | 168 ms | 15 long tasks, 2,717 ms (the particle water) |
| `/` | slow | | | 572 ms | 572 ms | |
| `/` | returning | 26 (4 over the network) | 89 KB | 176 ms | | |
| `/gallery` | first | 27 | 897 KB | 112 ms | 164 ms | |
| `/gallery` | slow | | | 464 ms | 1,092 ms | |
| `/gallery` | returning | | 11 KB | 60 ms | 120 ms | |
| `/pay` | first | 12 | 200 KB | 80 ms | 80 ms | |
| `/pay` | slow | | | 448 ms | 560 ms | |
| `/pay` | returning | | 6.5 KB | 56 ms | | |

| The portal (`/admin`, `--portal`) | Requests | Bytes | Usable | Main thread busy |
|---|---|---|---|---|
| Sign-in, first | 20 | 407 KB | 139 ms | 126 ms |
| Sign-in, returning | | 0.7 KB | 86 ms | |
| Signed in, first | 42 | 868 KB | 176 ms | 183 ms |
| Signed in, returning | | 1.6 KB | 212 ms | 154 ms |
| Refresh | | | 51 ms | |
| An event's Sign-ups, opened | | | 72 ms | |
| Editor Mode, opened | 34 | 739 KB | 110 ms | 195 ms |

The JSON of each run is in `perf-results/` on the machine that ran it (not committed). Step 28's numbers, measured the
same way, are under "Step 28: the look's foundation" below.

## Step 28: the look's foundation

Measured as "Before 0.6" above (the same server, seed and commands), on December 16, 2026, with step 28's changes in.
Before → after, medians of three.

| Page | Load | Requests | Bytes | First paint | Largest paint | Other |
|---|---|---|---|---|---|---|
| `/` | first | 27 → 30 | 867 → 911 KB | 168 → 132 ms | 168 → 132 ms | 15 → 16 long tasks, 2,717 → 2,479 ms |
| `/` | slow | | | 572 → 556 ms | 572 → 556 ms | |
| `/` | returning | 26 → 29 (4 → 4 over the network) | 89 → 92 KB | 176 → 192 ms | | |
| `/gallery` | first | 27 → 30 | 897 → 940 KB | 112 → 88 ms | 164 → 140 ms | |
| `/gallery` | slow | | | 464 → 412 ms | 1,092 → 1,144 ms | |
| `/gallery` | returning | (2 → 2 over the network) | 11.2 → 11.3 KB | 60 → 48 ms | 120 → 108 ms | |
| `/pay` | first | 12 → 15 | 200 → 242 KB | 80 → 76 ms | 80 → 76 ms | |
| `/pay` | slow | | | 448 → 452 ms | 560 → 572 ms | |
| `/pay` | returning | (1 → 1 over the network) | 6.5 → 6.6 KB | 56 → 48 ms | | |

| The portal (`/admin`, `--portal`) | Requests | Bytes | Usable | Main thread busy |
|---|---|---|---|---|
| Sign-in, first | 20 → 24 | 407 → 461 KB | 139 → 116 ms | 126 → 109 ms |
| Sign-in, returning | | 0.7 → 0.7 KB | 86 → 90 ms | |
| Signed in, first | 42 → 46 | 868 → 921 KB | 176 → 137 ms | 183 → 171 ms |
| Signed in, returning | | 1.6 → 1.6 KB | 212 → 160 ms | 154 → 141 ms |
| Refresh | | | 51 → 48 ms | |
| An event's Sign-ups, opened | | | 72 → 50 ms | |
| Editor Mode, opened | 34 → 36 | 739 → 744 KB | 110 → 72 ms | 195 → 143 ms |

Every time is within 10% of before or better. What the step adds is three files on every page (`look.css`, 30 KB, 8.2
KB gzipped; `look.js`, 7.7 KB, 2.7 KB; the tile `look/tide.svg`, 0.8 KB) and a fourth in the portal (`admin/set.js`,
6.8 KB, 2.6 KB), all tagged with the deployment and kept a year, but the tile, kept a day (`/look/` in `vercel.json`,
[caching.md](caching.md)): a returning visit asks the network for nothing more than before. The one number past 10% is
the pay page's bytes, 200 → 242 KB (+21%), since the kit is a large share of a small page; over the wire it is 141 →
154 KB gzipped (+9%). The home page's first load is 44 KB more: the kit's files (40 KB) and 3.6 KB more page, whose
Dusk block now writes each colour as `oklch()` with its hex beside it.

First paint on a computer's speed varies widely between loads of the same page (the home page's from 76 to 216 ms in
seven loads), so the two commits were also served side by side and loaded in turns, fifteen times each, as an iPhone
13 with no slowdown: the home page's first contentful paint 136 → 148 ms (median; +9%), the gallery's 80 → 76 ms, the
pay page's 60 → 64 ms, and the portal's sign-in page 84 → 64 ms first and 24 → 32 ms returning (largest paint). The
sign-in page's 8 ms on a return, measured before the tile had its day's cache, are its four new files read from the
cache and the tile asked for again; in the table above, with the tile cached, it is 86 → 90 ms.

## Step 38: WebP and AVIF

Every photo the site and the portal draw asks Vercel Image Optimization for a copy at about its own width, in AVIF or
WebP. How the address is built: [media.md](media.md), "How a photo's address is built".

### What was read (December 22, 2026)

[Image Optimization](https://vercel.com/docs/image-optimization) (last updated December 16, 2026),
[Limits and Pricing](https://vercel.com/docs/image-optimization/limits-and-pricing) (November 12),
[Managing Usage & Costs](https://vercel.com/docs/image-optimization/managing-image-optimization-costs) (December 16),
[vercel.json `images`](https://vercel.com/docs/project-configuration/vercel-json) (October 6) and the
[Build Output API's `images`](https://vercel.com/docs/build-output-api/configuration) (November 24):

- Without Next.js it is `images` in `vercel.json`, and addresses `/_vercel/image?url=&w=&q=`. `w` must be one of `sizes`
  and `q` one of `qualities`; `localPatterns` and `remotePatterns` are regular expressions there. Without `images` the
  address is a 404.
- A copy is kept by project, address, width, quality and `Accept`, for the longer of the source's `max-age` and
  `minimumCacheTTL` (a file of the site's own at most 31 days), and a new deployment does not clear it.
- A source is at most 8192 by 8192 px, and a copy at most 10 MB. The site's photos are at most 2048 px.
- **Hobby includes, a month, 5,000 transformations, 300,000 cache reads and 100,000 cache writes** (reads and writes in
  units of 8 KB). A transformation is counted for each copy made or made again. Past the limit nothing is charged: a new
  copy answers 402, which the page meets with the original JPEG, and the copies already kept go on working. Pro pays
  from the first: $0.05 to $0.0812 per 1,000 transformations.

### What a month uses

| | Copies |
|---|---|
| One photo: its thumbnail at 384 and 640, its full file at 384, 640, 1280 and 2048, each in two formats | 12 at most |
| The seed's 15 photos and the reel's poster | about 190 |
| 100 photos, every copy asked for in one month | 1,200, 24% of Hobby's 5,000 |
| 150 photos | 1,800, 36% |
| Photos before the limit | about 415 |

Writes: 1,800 copies of about 60 KB are about 14,000 units of the 100,000. Reads: the home page's first load is about 22
units, so 300,000 are at least 13,000 first visits a month, before what each region's own cache answers without a read.
Previews use the same count as production. Skew Protection is on, which Vercel offers on Pro only, so the plan may be
Pro (not confirmed); the count is kept inside Hobby's either way.

### What the preview answers

Commit `2364b8b`, one request each with the `Accept` header of the browser named:

| Asked for | Answer |
|---|---|
| A photo, by a browser that takes AVIF (`image/avif,image/webp,*/*`) | 200, `image/avif` |
| By one that takes WebP and not AVIF (`image/webp,*/*`) | 200, `image/webp` |
| By one that takes neither | 200, `image/jpeg` |
| A width not in `sizes`, another site's photo, a file that is not there or not a photo | 400; 404 for a missing file of the site's own |

A photo is never made larger than its file (`w=640` of a 480 px wide thumbnail is 480), and the answer carries the photo's
own `Cache-Control` ([caching.md](caching.md)).

| Photo | JPEG | WebP | AVIF |
|---|---|---|---|
| `thumbs/c31.jpg` at 640 | 28.6 KB | 12.4 KB | 9.8 KB |
| `thumbs/sep12-plank.jpg` at 640 | 73.2 KB | 52.0 KB | 27.4 KB |
| `thumbs/c34.jpg` at 640 | 41.2 KB | 23.2 KB | 15.9 KB |
| `thumbs/s7-winners.jpg` at 640 | 73.1 KB | 54.3 KB | 27.1 KB |
| **The home strip's four, on an iPhone 13** | **216 KB** | **142 KB (-34%)** | **80 KB (-63%)** |
| `a13.jpg` at 1280 (the Events photo) | 134 KB | 99 KB | 57 KB |
| `reel-poster.jpg` at 1280 | 21.5 KB | 10.8 KB | 9.4 KB |
| **Every photo of the home page's first load, on an iPhone 13** | **372 KB** | **252 KB (-32%)** | **146 KB (-61%)** |
| **Every photo of the gallery's first load, ten thumbnails at 640, on an iPhone 13** | **535 KB** | **346 KB (-35%)** | **201 KB (-62%)** |

On a computer (1440 px) the strip's four are 62 KB as AVIF and 108 KB as WebP, since two of them are asked for at 384.
Bytes are each answer's body; which copies are asked for was read from the browser, on the same page served locally.

### The largest paint and the total bytes

Not measured yet. `npm run perf` was run against production and this step's preview on December 22, 2026, but Vercel's
firewall challenged the container it ran in (403 with `x-vercel-mitigated: challenge` on about a third of the files, on
both sites), so the pages did not load whole and the numbers mean nothing. From a computer of the team's:

```bash
npm run perf -- https://suncirc.vercel.app/ --runs 3
```

and the same for `/gallery`, then both on the preview, from its share link.

## Step 42: 0.6 and 0.7 together

The site before 0.6 (`f2a8021`, the same commit as "Before 0.6" above) and step 42's branch, on December 22, 2026, side by
side: two servers on one machine and one database, started as "Before 0.6" says, taking turns, as an iPhone 13, medians of
five. This machine is not the one of December 16, so the left numbers differ from that table's; what counts is the pair.
Before → after; "compressed" is what the same files weigh as Vercel sends them.

| Page | Load | Requests | Bytes (compressed) | First paint | Largest paint |
|---|---|---|---|---|---|
| `/` | first | 27 → 33 | 733 → 892 KB (519 → 575) | 236 → 204 ms | 236 → 204 ms |
| `/` | slow | | | 572 → **688 ms (+20%)** | 572 → **688 ms (+20%)** |
| `/` | returning | 4 → 4 over the network | 89 → 113 KB (29 → 35) | 128 → **176 ms** | 128 → **176 ms** |
| `/gallery` | first | 28 → 33 | 897 → 1,035 KB (744 → 801) | 116 → 116 ms | 168 → **200 ms (+19%)** |
| `/gallery` | slow | | | 460 → 500 ms (+9%) | 1,076 → **1,252 ms (+16%)** |
| `/gallery` | returning | 2 → 2 over the network | 11.2 → 11.5 KB (3.3 → 3.4) | 64 → **112 ms** | 136 → **164 ms (+21%)** |
| `/pay` | first | 13 → 17 | 200 → 304 KB (141 → 187) | 84 → **124 ms** | 84 → **140 ms** |
| `/pay` | slow | | | 464 → 496 ms (+7%) | 576 → 620 ms (+8%) |
| `/pay` | returning | 1 → 1 over the network | 6.5 → 6.7 KB (2.8 → 2.9) | 68 → **80 ms (+18%)** | 72 → **88 ms (+22%)** |

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable | Main thread busy |
|---|---|---|---|---|
| Sign-in, first | 21 → 29 | 407 → 626 KB (218 → 296) | 160 → **207 ms (+29%)** | 155 → **202 ms** |
| Sign-in, returning | 2 → 2 over the network | 0.7 → 0.7 KB | 127 → **156 ms (+23%)** | 134 → **161 ms** |
| Signed in, first | 43 → 50 | 868 → 1,116 KB (403 → 475) | 213 → **244 ms (+15%)** | 257 → **291 ms** |
| Signed in, returning | 3 → 3 over the network | 1.6 → 1.7 KB | 211 → **276 ms (+31%)** | 192 → 203 ms |
| Refresh | 1 → 1 | 0.9 → 1.0 KB | 58 → 62 ms (+7%) | 20 → 23 ms |
| An event's Sign-ups, opened | 3 → 3 | 11.6 → 11.6 KB | 63 → **79 ms (+25%)** | 60 → **93 ms** |
| Editor Mode, opened | 35 → 39 | 739 → 840 KB (232 → 263) | 110 → **125 ms (+13%)** | 217 → **285 ms** |

In bold, what is more than 10% slower. Single loads of one page differ by 20 to 190 ms here (`/`, first, the most), so 10 to 20 ms on
one line says little; that nearly every line leans one way says the look has a price. Where it goes:

- **The stylesheets, which hold up the first paint.** `look.css` (35 KB, 9.6 compressed) is new on every page, `ui.css` went
  from 26 to 57 KB and the portal's `admin.css` from 59 to 125 KB: 34 → 99 KB on `/`, 116 → 259 KB in the portal. They
  are few files asked for at once, so the network adds little (they are in at 371 → 381 ms of the slow `/`); the
  browser's own work is what grew. Up to the first paint of `/`, with the processor four times slower: matching styles to
  elements 29 → 71 ms, reading the page 11 → 23 ms, preparing and painting 17 → 28 ms, laying out 117 → 115 ms.
- **More fonts**: `/gallery` and `/pay` ask for Barlow 500 and Barlow Condensed 700 (22 KB each) and no longer for Barlow
  600 (23 KB), and the portal's sign-in page for one more than before: 22 KB a page.
- **Glass and the pattern**, not measured apart from the rest: a headless browser has no GPU and blurs in software, which a
  phone does not, so some of this is not a phone's.
- **The home page's own HTML**: 74 → 99 KB (24 → 31 compressed), nearly all of what a returning visit downloads.

Nothing here waits on something it need not, so nothing was taken out of the look for it. What this table cannot show is
0.7's gain: the local server answers a photo's copy with the original JPEG, whole. On Vercel the home page's first load
asks for 146 KB of photos as AVIF in place of 372 KB, and the gallery's 201 KB in place of 535 KB ("What the preview
answers", above): 226 KB and 334 KB less, against the 56 and 57 KB more in the table. By that sum the first load of both
pages is lighter on the live site than before 0.6; the paint times there are still to be measured (above).

**Fixed on the way**: `scripts/dev-server.mjs` answered every photo's copy with `max-age=0`, so a returning visit here asked
for each photo again (12 requests on `/gallery` in place of 2, in the first runs). The live site answers
the photo's own rule, a day (read on `/_vercel/image` on December 22, 2026); the local server now does too, and
`test/dev-server.test.js` holds it. The rows of `/` and `/gallery` are from after that; `/pay` asks for no
such copy, and the portal for one, once (Editor Mode's preview).

What would win some of it back, for 0.8's clean-up: the rules no view uses, and the comments in the stylesheets, which are 9 of
the 24 KB of `look.css` and `ui.css` compressed, and 20 of the portal's 61 (Vercel sent the files as they were written, until step 43).

## Step 43: lighter files

What is sent, Brotli, in KB of 1,000 bytes, on `main` (`d706fef`) and on step 43's branch (`npm run build -- --sizes` gives
the same in KB of 1,024, with `shared/` counted):

| | Before | After |
|---|---|---|
| Home page, the document (the default one) | 26.0 KB | 15.3 KB |
| Home page, stylesheets | 24.6 KB | 14.7 KB |
| Home page, scripts | 59.4 KB | 40.8 KB |
| Portal, stylesheets | 51.8 KB | 34.1 KB |
| Portal, all scripts | 251.6 KB | 183.6 KB |

The pages, as "Step 42" measured them: `main` from `public/` and the branch from `dist/`, side by side on one machine and
one database, taking turns, as an iPhone 13, medians of five, on December 22, 2026. Before → after; "compressed" is what the
same files weigh as Vercel sends them, photos included.

| Page | Load | Requests | Bytes (compressed) | First paint | Largest paint |
|---|---|---|---|---|---|
| `/` | first | 32 → 32 | 914 → 755 KB (589 → 536) | 228 → 232 ms | 228 → 232 ms |
| `/` | slow | | | 580 → 588 ms | 580 → 588 ms |
| `/` | returning | 4 → 4 over the network | 116 → 80 KB (36 → 23) | 204 → 200 ms | 204 → 200 ms |
| `/gallery` | first | 32 → 32 | 1,060 → 941 KB (821 → 781) | 108 → 104 ms | 168 → 152 ms (-10%) |
| `/gallery` | slow | | | 432 → 424 ms | 1,192 → 1,184 ms |
| `/gallery` | returning | 2 → 2 over the network | 11.8 → 11.6 KB (3.5 → 3.4) | 84 → 84 ms | 124 → 112 ms (-10%) |
| `/pay` | first | 16 → 16 | 312 → 254 KB (192 → 171) | 96 → 92 ms | 96 → 92 ms |
| `/pay` | slow | | | 428 → 424 ms | 564 → 560 ms |
| `/pay` | returning | 1 → 1 over the network | 6.9 → 6.7 KB (3.0 → 2.9) | 60 → 64 ms | 60 → 64 ms |

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable | Main thread busy |
|---|---|---|---|---|
| Sign-in, first | 28 → 28 | 641 → 491 KB (303 → 252) | 143 → 134 ms (-7%) | 133 → 125 ms |
| Sign-in, returning | 2 → 2 over the network | 0.7 → 0.7 KB | 101 → 97 ms | 104 → 102 ms |
| Signed in, first | 49 → 49 | 1,143 → 833 KB (486 → 396) | 163 → 156 ms | 191 → 169 ms (-12%) |
| Signed in, returning | 3 → 3 over the network | 1.8 → 1.8 KB | 178 → 155 ms (-13%) | 142 → 142 ms |
| Refresh | 1 → 1 | 1.0 → 1.0 KB | 52 → 48 ms | 18 → 18 ms |
| An event's Sign-ups, opened | 2 → 2 | 11.9 → 11.9 KB | 59 → 62 ms | 61 → 63 ms |
| Editor Mode, opened | 22 → 22 over the network | 860 → 622 KB (269 → 203) | 103 → 97 ms | 199 → 182 ms (-9%) |

**The paint times did not move.** The slow first paint of `/` is 588 ms, under the 600 the step aimed for, but `main` is at
580 on this machine: it is a faster one than step 42's (688), and 8 ms either way is within what single loads differ by
(568 to 604). Comments cost a browser almost nothing to read; what holds the first paint of `/` is matching styles, laying
out and painting ("Step 42"), and this step leaves every rule that is used as it was. The portal, with the most script to
read, gains a little.

What the table cannot show: "slow" slows the processor four times and adds 150 ms to each answer, but does not limit the
download, so the bytes saved cost it no time. On a slow connection they do: before the first paint of `/`, its document and
stylesheets are 20.6 KB less, which is about 0.1 s at 1.6 Mbit/s, and a returning visit downloads a third less.

The first two rounds ran beside other work on the machine and spread more; the medians are the same without them, to
within 10 ms on every slow first paint.

## Step 44: one kit

What is sent, Brotli, in KB of 1,024 bytes, on `main` (`4dbe20a`) and on step 44's branch (`npm run build -- --sizes`):

| | Before | After |
|---|---|---|
| Home page, the document (the default one) | 15.0 KB | 14.6 KB |
| Home page, stylesheets | 12.7 KB | 15.5 KB |
| Home page, scripts | 45.2 KB | 45.6 KB |
| Portal, stylesheets | 33.6 KB | 32.9 KB |
| Portal, all scripts | 186.7 KB | 187.3 KB |

The kit (`look.css`) went from 4.6 to 8.8 KB and the parts' own stylesheets shrank. Both layers load the whole kit, so the
home page carries the parts that only the portal shows, and pays for them; the portal does not.

The pages, as "Step 43" measured them, both from `dist/`, medians of five, on December 23, 2026:

| Page | Load | Requests | Bytes (compressed) | First paint | Largest paint |
|---|---|---|---|---|---|
| `/` | first | 32 → 32 | 755 → 772 KB (536 → 539) | 208 → 224 ms | 208 → 224 ms |
| `/` | slow | | | 620 → 596 ms | 620 → 596 ms |
| `/` | returning | 16 → 16 over the network | 83 → 81 KB (27 → 27) | 212 → 252 ms | 212 → 252 ms |

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable | Main thread busy |
|---|---|---|---|---|
| Sign-in, first | 28 → 28 | 490 → 482 KB (251 → 251) | 168 → 166 ms | 160 → 145 ms |
| Signed in, first | 49 → 49 | 831 → 823 KB (396 → 395) | 188 → 214 ms | 231 → 243 ms |
| Signed in, returning | 48 → 48 | 12.9 → 12.9 KB | 205 → 206 ms | 187 → 177 ms |
| Editor Mode, opened | 38 → 38 | 623 → 622 KB (206 → 205) | 103 → 107 ms | 224 → 221 ms |

**No time moved by more than single loads differ by.** This machine was less steady than step 43's: the five first loads of
`/` painted between 192 and 296 ms before and between 148 and 348 ms after, the slow ones between 576 and 716 and between
568 and 636. In four of `main`'s first loads and two of the branch's, a photo below the fold came in time to be counted
(138 KB, a 33rd request); the first row counts the loads without it.

## Step 45: colour depth and particles

What is sent, Brotli, in KB of 1,024 bytes, on `main` (`6c16867`) and on step 45's branch (`npm run build -- --sizes`):

| | Before | After |
|---|---|---|
| Home page, the document (the default one) | 14.6 KB | 14.8 KB |
| Home page, stylesheets | 15.5 KB | 13.7 KB |
| Home page, scripts | 45.6 KB | 47.1 KB |
| **Home page, all three** | **75.7 KB** | **75.6 KB** |
| Portal, stylesheets | 32.9 KB | 35.2 KB |
| Portal, all scripts | 187.3 KB | 187.3 KB |
| The ground's picture, both layers | `tide.svg`, .4 KB | `drift.webp`, 18.8 KB |

The kit in two files gave the home page back 2.5 KB; the fills and the quiet patches took .7 of it, and the drift 1.5 KB of
script. The limits were 5 KB more on `/` and 4 in the portal, besides the picture. The gallery and the pay page load
`shore.js` from this step: 5 KB of script they did not have.

The pages, from `dist/`, `main` and the branch side by side on one machine and one database, as an iPhone 13, on December 23,
2026: medians of five, of three for `/pay`.

| Page | Load | Requests | Bytes (compressed) | First paint | Largest paint |
|---|---|---|---|---|---|
| `/` | first | 33 → 33 | 888 → 897 KB (661 → 679) | 148 → 152 ms | 148 → 152 ms |
| `/` | slow | | | 568 → 552 ms | 568 → 552 ms |
| `/` | returning | 16 → 16 over the network | 79 → 80 KB (26 → 26) | 176 → 116 ms | 176 → 116 ms |
| `/gallery` | first | 32 → 33 | 938 → 961 KB (766 → 791) | 84 → 104 ms | 156 → 152 ms |
| `/gallery` | slow | | | 432 → 440 ms | 1,204 → 1,212 ms |
| `/pay` | first | 16 → 17 | 266 → 289 KB (170 → 195) | 88 → 96 ms | 88 → 96 ms |
| `/pay` | slow | | | 432 → 440 ms | 572 → 572 ms |

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable | Main thread busy |
|---|---|---|---|---|
| Sign-in, first | 28 → 29 | 470 → 494 KB (245 → 266) | 118 → 112 ms | 108 → 107 ms |
| Signed in, first | 49 → 50 | 804 → 827 KB (386 → 408) | 143 → 157 ms | 153 → 165 ms |
| Signed in, returning | 48 → 49 | 13 → 13 KB | 151 → 144 ms | 140 → 130 ms |
| Editor Mode, opened | 38 → 38 | 607 → 612 KB (200 → 202) | 75 → 83 ms | 155 → 183 ms |

**No first paint moved by more than single loads differ by.** The one more request is `admin/kit.css` in the portal and
`shore.js` on the gallery and the pay page.

**Where the drift starts matters.** At first the two smaller pages loaded `shore.js` before their own script and started the
drift at `load`. On the slow profile the gallery's largest paint, its first photo, then came at 1,488 ms and the pay page's
at 720: setting the field up holds a slow processor for about 175 ms, just when the list of photos came back. Now `shore.js` is each
page's last file, the gallery starts the drift when its first photo is in, and the pay page when the sign-up is drawn.

**What the drift costs.** Ten seconds of scrolling from under the hero to the end of the home page, on the slow profile's
processor (four times slower), three runs, with the field moving and with the visit's pause on (the still picture alone):

| | Moving | Still |
|---|---|---|
| Time between frames, median | 16.7 ms | 16.7 ms |
| The same, 95th of 100 | 33.4 ms | 16.7 ms |
| Frames over 50 ms, of about 500 | 1 to 4 | 0 |
| Main thread, a frame | 17.7 to 18.1 ms | 5.0 to 5.3 ms |
| Of it, script | .7 ms | .6 to .7 ms |

The script is the same: a frame of the field is one draw call. The other 13 ms are this machine drawing the points in software, on
the processor the profile slows; a phone's graphics chip does that part. Even so the field had to give up only its first two
steps here (half the points, then a pixel ratio of 1) and not the third, the still picture. What a real phone does, and
whether it warms, only a phone can say: that is on Aqua's list.

## Step 46: the home page as one evening

What the step added, as sent (Brotli, `npm run build -- --sizes`), against `main` at `87419e0`:

| | Before | After |
|---|---|---|
| Home page: document, stylesheets, scripts | 14.8 + 13.8 + 47.1 = 75.7 KB | 15.7 + 14.0 + 48.8 = 78.5 KB (+2.8) |
| The portal: stylesheets, scripts | 35.2 + 187.3 KB | 35.5 + 187.5 KB (+.5) |

The document's part is the page's own style, the two stops of each section, and the notes that moved; the scripts' is
`shared/sunset.js`, the countdown's flaps, the records' lines and the lanes. The budget for steps 44 to 51 is 12 KB and 20.

Before and after, two rounds of three loads each, turn about on the same machine (both on `dist/`; medians of each round):

| Page | Load | Requests | Bytes (compressed) | First paint and largest paint |
|---|---|---|---|---|
| `/` | first | 33 → 34 | 897 → 909 KB (679 → 683) | 180, 244 → 256, 176 ms |
| `/` | slow | 32 → 33 | 763 → 774 KB (545 → 548) | 672, 692 → 656, 712 ms |
| `/` | returning | 16 → 17 over the network | 80 → 85 KB (26 → 27) | 248, 136 → 224, 148 ms |

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable |
|---|---|---|---|
| Sign-in, first | 29 → 29 | 494 → 496 KB (266 → 267) | 165 → 150 ms |
| Signed in, first | 50 → 50 | 827 → 829 KB (408 → 408) | 195 → 200 ms |
| Editor Mode, opened | 38 → 39 | 612 → 621 KB (202 → 205) | 100 → 117 ms |

**The first paint did not move**: two rounds of the same code differ by more than the two versions do. The one more request
is `shared/sunset.js`.

**The page is shorter.** With the test data at 390 it is 13,421 px tall, from 15,703; at 1440, 10,114.

## Step 47: presses and page changes

What the step added, as sent (Brotli, `npm run build -- --sizes`), against `main` at `05d0dec`:

| | Before | After |
|---|---|---|
| Home page: document, stylesheets, scripts | 15.6 + 14.0 + 48.8 = 78.4 KB | 15.5 + 14.6 + 50.9 = 81.0 KB (+2.6) |
| The portal: stylesheets, scripts | 35.6 + 187.5 KB | 36.6 + 189.4 KB (+2.9) |

`look.js` is most of both: the press, the hold, the digits and the changes of place. The portal paid for part of it by writing
once what two to four of its files each wrote (the CSV download, the payment methods, a list's "Updated" line, a change that did
not go through, a field, a row of radios, a date tile, a dialog).

Before and after, two rounds of three loads each, turn about on the same machine (both on `dist/`; medians of each round):

| Page | Load | Requests | Bytes (compressed) | First paint and largest paint |
|---|---|---|---|---|
| `/` | first | 34 → 34 | 909 → 917 KB | 176, 180 → 160, 192 ms |
| `/` | slow | 33 → 33 | 774 → 782 KB | 656, 700 → 692, 724 ms |
| `/` | returning | 17 → 17 over the network | 85 → 84 KB | 148, 264 → 152, 156 ms |

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable |
|---|---|---|---|
| Sign-in, first | 29 → 29 | 496 → 510 KB (267 → 272) | 169, 173 → 161, 168 ms |
| Signed in, first | 50 → 50 | 829 → 838 KB (408 → 412) | 214, 211 → 215, 207 ms |
| An event's Sign-ups, opened | 2 → 2 | 12 → 12 KB | 72, 77 → 91, 86 ms |
| Editor Mode, opened | 39 → 39 | 621 → 620 KB (205 → 205) | 107, 105 → 117, 120 ms |

**Sign-ups and Editor Mode take 10 to 19 ms more to open**: both are opened from Today here, so both are a change of place, and
the browser takes a picture of the screen first. The slow page's paint is inside what two rounds of the same code differ by.

**A change of place in the portal**, on the slow profile (CPU 4 times slower), from the press to the first frame: 91 to 122 ms
from place to place (56 to 119 as a cut), 133 and 148 between an event's parts (110 and 149). The longest task is 0 to 56 ms (0 to
82 as a cut). What was over 150 ms was left out: [design/0.8/step-47.md](design/0.8/step-47.md) has the numbers.

## Step 48: the portal follows the sun

What the step added, as sent (Brotli, `npm run build -- --sizes`), against `main` at `595c3f7`:

| | Before | After |
|---|---|---|
| Home page: document, stylesheets, scripts | 15.5 + 14.6 + 50.9 KB | the same |
| The portal: stylesheets, scripts | 36.6 + 189.4 KB | 38.1 + 199.3 KB (+11.4) |

About 5 KB of it is the sun: `portal-sky.js` 2.1, `shared/sun.js` 1.6 and `shared/sunset.js` 1.1, which the home page had. The band
and the next job are 1.9 in `portal-today.js`, the line of events 1.2 in `portal-overview.js`. **Steps 44 to 48 have added 17.1 of
the portal's 20 KB**, so steps 49 to 51 have 2.9 left between them.

Before and after, two rounds of three loads each, turn about on the same machine (both on `dist/`; medians of each round):

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable |
|---|---|---|---|
| Sign-in, first | 29 → 32 | 510 → 537 KB (272 → 282) | 101, 97 → 99, 101 ms |
| Signed in, first (Today) | 50 → 53 | 838 → 873 KB (412 → 425) | 128, 120 → 123, 126 ms |
| Signed in, returning | 49 → 52 (8 from the cache) | 13 → 14 KB | 143, 140 → 131, 131 ms |
| An event's Sign-ups, opened | 2 → 2 | 12 → 12 KB | 50, 50 → 49, 63 ms |
| Editor Mode, opened | 39 → 39 | 620 → 619 KB | 71, 81 → 84, 68 ms |

Each place opened from Today, on an iPhone 13 with the CPU 4 times slower, until its rows are drawn (medians of 8): **Events 66 →
103 ms**, Messages 65 → 64 ms. Events reads two answers at the same time in place of one, and draws the next event's sunset.

What the server answers in, on the local stack (the seed's 12 events):

| | Before | After |
|---|---|---|
| `GET today` (medians of 150, twice) | 16.7, 16.1 ms | 18.6, 17.4 ms |
| `GET overview` (median of 25) | 13 ms | 12.8 ms |
| `GET timeline` (median of 25) | | 11 ms |

`GET today` makes one read more, at the same time as its other reads: 1 to 2 ms here, where the database and the server share the
machine's processors.

## Step 49: the payments record

What the step added, as sent (Brotli, `npm run build -- --sizes`), against `main` at `c78d7c3`:

| | Before | After |
|---|---|---|
| Home page: document, stylesheets, scripts | 15.5 + 14.6 + 50.9 KB | the same |
| The portal: stylesheets, scripts | 38.1 + 199.4 KB | 38.2 + 199.8 KB (+0.6) |
| Payments' own files, `payments.js` and `payments.css`, the first time it opens | | 5.8 KB (5.1 + 0.7) |

Payments' old box went, 0.8 off `portal-overview.js`. What came is four help topics, 0.7, which load with Help, and 0.7 for the rest, most
of it a receipt's lines and their words, for a sign-up shows them too. **Steps 44 to 49 have added 17.7 of the portal's 20 KB.** From
this step the 20 KB are for what every screen loads, and Payments has a budget of its own: **5.8 of the 15 KB that steps 49 to 51 have
between them.**

Before and after, two rounds of three loads each, turn about on the same machine (both on `dist/`; medians of each round). This machine
is slower than step 48's, so only the pairs compare:

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable |
|---|---|---|---|
| Sign-in, first | 32 → 32 | 537 → 539 KB (282 → 283) | 140, 162 → 150, 162 ms |
| Signed in, first (Today) | 53 → 53 | 873 → 873 KB (425 → 425) | 201, 212 → 210, 202 ms |
| Signed in, returning | 52 → 52 (8 from the cache) | 14 → 14 KB | 201, 225 → 199, 207 ms |
| An event's Sign-ups, opened | 2 → 2 | 12 → 13 KB | 70, 80 → 68, 74 ms |
| Editor Mode, opened | 39 → 39 | 619 → 622 KB | 99, 113 → 102, 96 ms |

Payments opened for the first time, on an iPhone 13 with the CPU 4 times slower, its two files and two answers included, until its total is
drawn: **116 ms** (median of 6). `GET payments` answers in 15 ms on the local stack (median of 40).

## Step 50: PayPal, ready for its keys

What the step added, as sent (Brotli, `npm run build -- --sizes`), against `main` at `db4cdb2`:

| | Before | After |
|---|---|---|
| Home page: document, stylesheets, scripts | 15.5 + 14.6 + 50.9 KB | the same |
| The portal: stylesheets, scripts | 38.2 + 199.8 KB | 38.2 + 200.5 KB (+0.7) |
| Payments' own files, the first time it opens | 5.8 KB | 9.4 KB: `paypal.js` 3.4, `payments.js` 5.2, `payments.css` 0.8 |
| The pay page: `pay.js`, `pay.css`, and the sunset (`shared/sunset.js`) | 3.2 + 1.6 KB | 4.0 + 1.6 + 1.1 KB |

`paypal.js` is the refund's alert and the card, and is a file of Payments' group (`fileGroup` in `admin.js`): a sign-up with a payment
to give back loads it when it is opened. What every screen loads grew by the lines that ask for it, Activity's words and the help
topics. **Steps 44 to 50 have added 18.4 of the portal's 20 KB, and Payments' own files are 9.4 of the 15 KB that steps 49 to 51 have
between them**, so step 51 has 1.6 and 5.6.

Before and after, two rounds of three loads each, turn about on the same machine (both on `dist/`; medians of each round):

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable |
|---|---|---|---|
| Sign-in, first | 32 → 32 | 539 → 540 KB (283 → 283) | 121, 130 → 140, 130 ms |
| Signed in, first (Today) | 53 → 53 | 873 → 874 KB (425 → 426) | 158, 171 → 165, 148 ms |
| Signed in, returning | 53 → 53 (9 from the cache) | 14 → 14 KB | 182, 169 → 180, 159 ms |
| An event's Sign-ups, opened | 2 → 2 | 13 → 13 KB | 66, 69 → 69, 75 ms |
| Editor Mode, opened | 39 → 39 | 622 → 626 KB | 77, 84 → 93, 87 ms |

On an iPhone 13 with the CPU 4 times slower, medians of 6, three rounds: **Payments opened for the first time until its total is drawn,
121, 147, 156 → 143, 152, 168 ms**, with one file more and the card. The pay page until its state is drawn, not slowed down: 88, 122, 107
→ 97, 108, 113 ms.

## Step 51: Bitcoin invoices

What the step added, as sent (Brotli, `npm run build -- --sizes`), against `main` at `41eb9db`:

| | Before | After |
|---|---|---|
| Home page: document, stylesheets, scripts | 15.5 + 14.6 + 50.9 KB | the same |
| The portal: stylesheets, scripts | 38.2 + 200.5 KB | 38.2 + 201.3 KB (+0.8) |
| Payments' and Bitcoin's own files, the first time they are needed | 9.4 KB | 13.0 KB: `payments.js` 5.2, `paypal.js` 3.5, `bitcoin.js` 3.0, `payments.css` 0.8, `bitcoin.css` 0.4 |
| The pay page with no key: `pay.js`, `pay.css` | 4.0 + 1.6 KB | 4.6 + 1.6 KB |
| The pay page with bitcoin on, on top of that | | 5.2 KB: `bitcoin.js` 3.7, `bitcoin.css` 1.1, `shared/bitcoin.js` 0.4 |

**Steps 44 to 51 have added 19.2 of the portal's 20 KB, and the files of its own are 13.0 of the 15 KB.** What every screen loads grew by
the lines that ask for the code, Activity's words and the two help topics. A sign-up that owes loads only `bitcoin.js` and
`bitcoin.css` (3.4 KB), and only once Bitcoin is pressed. The two cards on Payments share one drawing (`readyCard` in `paypal.js`).

A code is an SVG inside the answer, 18 KB for a Lightning invoice and 8.5 for an address, which is 2.9 and 1.6 KB as sent. It comes only when
there is a new one to show: the questions in between are answered without it.

## Step 52: 0.8 together

The site before 0.8 (`18bb88f`, served from `public/` as it shipped) and step 52's branch (from `dist/`), on December 24, 2026, side by side
as step 42 did it: two servers on one machine and one database, taking turns, as an iPhone 13. Before → after.

What is sent, Brotli, in KB of 1,024 bytes:

| | Before 0.8 | Now |
|---|---|---|
| Home page, the document (the default one) | 25.4 KB | 15.5 KB |
| Home page, stylesheets | 21.1 KB | 14.6 KB |
| Home page, scripts | 68.6 KB | 50.9 KB |
| **Home page, all three** | **115.1 KB** | **81.0 KB** (goal: under 90) |
| Portal, stylesheets | 51.2 KB | 38.2 KB |
| Portal, all scripts | 259.6 KB | 201.5 KB |
| Payments, its own files, the first time it opens | | 13.1 KB |
| Payments, a guide, when one is opened | | 2.5 KB |

Medians, of nine loads for `/` and of five for the rest:

| Page | Load | Requests | Bytes (compressed) | First paint | Largest paint |
|---|---|---|---|---|---|
| `/` | first | 33 → 34 | 1,026 → 917 KB (709 → 685) | 212 → 224 ms | 212 → 224 ms |
| `/` | slow | | | 644 → 648 ms | 644 → 648 ms |
| `/` | returning | 4 → 4 over the network | 113 → 81 KB (35 → 23) | 252 → 236 ms | 252 → 236 ms |
| `/gallery` | first | 32 → 34 | 1,035 → 976 KB (801 → 796) | 120 → 128 ms | 200 → 180 ms |
| `/gallery` | slow | | | 496 → 480 ms | 1,252 → 1,316 ms |
| `/gallery` | returning | 2 → 2 over the network | 11 → 11 KB | 72 → 92 ms | 144 → 148 ms |
| `/pay` | first | 16 → 21 | 304 → 328 KB (187 → 210) | 104 → 132 ms | 116 → 384 ms |
| `/pay` | slow | | | 452 → **580 ms** | 584 → **864 ms** |
| `/pay` | returning | 1 → 1 over the network | 7 → 11 KB (3 → 4) | 76 → 76 ms | 76 → 364 ms |

| The portal (`/admin`, `--portal`) | Requests | Bytes (compressed) | Usable | Main thread busy |
|---|---|---|---|---|
| Sign-in, first | 28 → 32 | 626 → 541 KB (296 → 283) | 180 → 179 ms | 165 → 167 ms |
| Sign-in, returning | 2 → 2 over the network | 1 → 1 KB | 131 → 118 ms | 137 → 127 ms |
| Signed in, first | 49 → 53 | 1,116 → 878 KB (475 → 426) | 213 → 209 ms | 235 → 240 ms |
| Signed in, returning | 3 → 3 over the network | 2 → 2 KB | 225 → 223 ms | 190 → 214 ms |
| Refresh | 1 → 1 | 1 → 1 KB | 69 → 67 ms | 23 → 29 ms |
| An event's Sign-ups, opened | 2 → 2 | 12 → 13 KB | 77 → 99 ms | 83 → 126 ms |
| Editor Mode, opened | 22 → 22 over the network | 840 → 640 KB (262 → 206) | 114 → 118 ms | 238 → 287 ms |

**The two goals are met.** The home page is 81.0 KB, of 90. Its slow first paint is level: 644 → 648 ms over nine loads, and 708 → 692 over
fifteen more, taken only for this, in turns; single loads of one version differ by up to 230 ms. The home page paints
its largest thing, the headline, in the first paint. The portal opens as fast as it did, with a tenth less to
download, though an open event's Sign-ups takes 22 ms more.

**What did get slower: `/pay`, on this server.** Its own state is painted 280 ms later on the slow profile. It asks for five files more,
three of them Bitcoin's (the lab has Bitcoin on; with it off the first paint is 548 ms and the largest 892, so they are not why).
This server speaks HTTP/1.1, over which a browser opens six connections and queues the rest: `shared/sunset.js` takes the
place `pay.js` had, and `pay.js` comes one round trip later (at 669 ms, not 540). Vercel's HTTP/2 has no such queue, so what of
this is left on the live site has to be read there. The particles are not why either: starting them after the state was painted changed
nothing (892 → 904 ms), and was taken back. If the live site shows it too, the first thing to cut is `sunset.js` from the page's first load: only
a receipt draws a sunset.

**Two minutes of scrolling** the home page, down and up, on the slow profile's processor, twice each:

| | Before 0.8 | Now | Now, particles paused |
|---|---|---|---|
| Frames drawn | 6,801, 6,787 | 4,813, 4,937 | 2,645 in 45 s |
| **Frames over 16.7 ms** | **1.0, 1.1%** | **38.3, 34.9%** | **1.8%** |
| Over 33.3 ms | .8, .8% | 4.2, 3.8% | .2% |
| Over 50 ms | .8, .8% | 1.7, 1.8% | 0 |
| Median, 95th of 100 | 16.7, 16.8 ms | 16.7, 33.4 ms | 16.7, 16.8 ms |
| Main thread, a frame | 7.2, 7.3 ms | 24.7, 24.0 ms | 8.8 ms |
| Of it, script | .7 ms | .9 ms | 1.0 ms |

**All of it is the particles behind the page**, new in 0.8: paused, the page scrolls as it did. The script is under 1 ms a frame; the
rest is this machine drawing the points in software, on the slowed processor, which a phone's graphics chip does ("Step 45"). No goal was set for it, and nothing
was cut. If a real phone stutters, the first cut would be the field's frame rate while the page is being scrolled (every other frame: nobody follows a
point while the page moves), and after that its points.

**Still to measure, by Aqua, from a computer** (Vercel's firewall turns this container away): the live site's largest paint and bytes.

```bash
npm run perf -- https://suncirc.vercel.app/ --runs 5
npm run perf -- https://suncirc.vercel.app/gallery --runs 5
npm run perf -- https://suncirc.vercel.app/pay --runs 5
```

Read `LCP` in the `slow` rows, and `KB` in the `first` rows. The largest paint should be under 2,500 ms on `slow`; `/pay` beside `/gallery` says whether the
queue above was this server's alone.
