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
sign-in needs a shareable link (the deployment's Share button) as the address.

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

- **Fonts** from the site (`/fonts/v1/`, a year's cache): no connection to two Google hosts before the first text, the
  same 21 files Google serves to Chrome. The returning load asks for none.
- **Photos** (`/media/`, a day's cache): a returning phone asks for none. With `scripts/seed-media.mjs --thumbs` run on
  production (Aqua's step after merge, see `thumbnails.md`) the home strip's four tiles go from 578 KB to 216 KB,
  about 362 KB off the first load. Until then the preview, which shares production's database, still loads the photos.
- **The reel** has no `src` until it is about a screen away, so the first load fetches nothing of it.
- **Pages** are served from Vercel's CDN while they are redrawn in the background (`stale-while-revalidate`), so after
  the first hour no visitor waits for the function. Measured by TTFB on a page already in the cache.
- **`.js` and `.css`** are cached for a year only once Skew Protection is on (Pro plan, see `caching.md`); until then a
  returning phone still revalidates them.
- **The portal** no longer loads Editor Mode's seven files (about 289 KB before compression) until `#editor` opens.
