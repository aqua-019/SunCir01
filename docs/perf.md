# Page speed (step 17)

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
  pixel, but CI has not checked them. They wait for a step that tries them on CI (a `v2` folder).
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
