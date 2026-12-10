# Step 9 screenshots (never merged)

This branch holds only screenshots for the step 9 pull request (`step-9-media`). It shares no history with `main`
and is never to be merged. Nothing here is served by the site.

## How they were made

- Chromium through Playwright, `deviceScaleFactor: 2`, `reducedMotion: 'reduce'`, the clock fixed at
  2026-12-10T17:00:00Z (noon in New York), fonts loaded before each shot.
- Phone is 390 × 844 CSS px and desktop is 1440 × 900 CSS px. A full-page phone shot is 780 px wide and a desktop one
  2880 px wide.
- `main` (at `d0b4e62`) and the branch were served side by side from their own `public/` folders, with **the same
  `/api` answers**. `/api/events` and `/api/results` came from the seeded database. `/api/media` was the branch's
  `public_media()` on the same database after `scripts/seed-media.mjs` (15 photos and the reel, in the seed's places).
- The portal ran the repository's own `public/admin/` and `/api/admin` router and routes, over a local Postgres with
  migrations 0001 to 0009 and made-up test data. Auth and Blob were stand-ins: the Blob one takes the presigned PUT
  and answers `head()`. So these are the real portal screens and routes, and no file went to Vercel.
- Nothing in these images comes from a real person's sign-up.

## The public page: identical apart from the two links

| File | What it shows |
|---|---|
| `public/full-phone-main.jpg`, `public/full-phone-branch.jpg` | The whole page at phone width, `main` and the branch |
| `public/full-desktop-main.jpg`, `public/full-desktop-branch.jpg` | The same at desktop width |
| `public/closeup-strip-*-{main,branch}.png` | The home strip and the new "See every photo and video" line under it |
| `public/closeup-footer-*-{main,branch}.png` | The footer's "More" column with "Gallery" before "Team portal" |
| `public/closeup-drone-phone-none.png` | The drone line with no video in the `drone` slot: unchanged |
| `public/closeup-drone-phone-chosen.png` | The drone line with a video in the slot: its caption and "Watch" |
| `public/viewer-desktop.png` | The viewer, with the line "caption · date label · credit" |

**Pixel check.** The branch was shot with the two new links hidden, and with the reel's `<video>` hidden on both sides
(its frame depends on timing), then compared to `main` with Pillow:

- phone, 780 × 30338: **identical**, no pixel differs;
- desktop, 2880 × 19516: **identical**, no pixel differs.

With the links shown, the branch is 79 CSS px taller: 39 for the "See every photo and video" line and 40 for the
"Gallery" footer link. Neither page had a script error.

## The gallery at `/gallery`

| File | What it shows |
|---|---|
| `gallery/gallery-phone.png` | Phone: grouped by event, newest first, then "More from Sunset Circuit", with the way back home |
| `gallery/gallery-desktop.jpg` | The same at desktop width |
| `gallery/gallery-phone-viewer.png` | A photo open in the viewer on a phone |

## The portal (phone)

| File | What it shows |
|---|---|
| `portal/photos-phone.png` | An event's Photos part (`#event/<slug>/photos`): upload, the items in order with their words, Show or Hide, up and down, and the photo-permission panel |
| `portal/media-tab-phone.jpg` | The Media tab (`#media`): every item with the filter, the home strip 1 to 4, the gallery order, the reel and drone slots, the storage meter and unfinished uploads |
| `portal/upload-queue-phone.png` | The upload queue after two failures, each with "Try again" and "Remove" |
| `portal/storage-meter-phone.png` | The storage meter over 80%, with its warning |
| `portal/storage-full-phone.png` | Uploads refused over 95%: "The photo store is nearly full (1 MB of 1 MB)…" (`storage_full`) |
| `portal/media-off-phone.png` | Uploading off, no Blob store connected (`media_off`), said in plain words. Words, order and places can still be changed |
