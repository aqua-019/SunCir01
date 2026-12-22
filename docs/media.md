Photos and video (step 9): turning uploads on, the media model, uploading, the portal, the site and moving the store.

# Photos and video (step 9)

The team uploads photos and videos from a phone in the portal, writes their captions and alt text, and chooses what
the site shows and in what order. The files go to **Vercel Blob**, a public store; the browser sends them there itself
with a presigned `PUT`, and the site loads them from Blob's CDN by URL, never through a function. The browser has no
Blob library and no token: `@vercel/blob` is a server dependency, used only by `lib/blob.js`.

## Turn uploading on

Everything works with no Blob settings: the site shows whatever the `media` table holds (after the seed, the photos and
the reel in `public/media/`), the portal edits words, order and places, and uploading answers 503 `media_off`, which
the portal says in plain words. `GET /api/health` shows `media: { configured: false }`. To turn it on, with no code
change:

1. In the Vercel dashboard, Storage, create a Blob store with **public** access.
2. Connect it to the project for **Production and Preview**. Previews share the live database, so they share this one
   store too: a row made on a preview points at a file in it. The connection adds `BLOB_STORE_ID` (OIDC, Vercel's
   default) or, with a read-write token, `BLOB_READ_WRITE_TOKEN`; either turns uploading on. Never copy the token
   anywhere else.
3. Optionally set `MEDIA_STORAGE_MB` (the store's size for the meter; 1000 when unset, `0` for no limit) and
   `MEDIA_VIDEO_MAX_MB` (100 when unset).
4. Redeploy. `GET /api/health` shows `media: { configured: true }`.

**What Vercel's Blob reference says (checked December 10, 2026, against `@vercel/blob` 2.9.0):**

- The server calls `issueSignedToken({ pathname, operations: ['put'], allowedContentTypes, maximumSizeInBytes,
  validUntil })` and `presignUrl(token, { operation: 'put', access: 'public', pathname, allowedContentTypes,
  maximumSizeInBytes, addRandomSuffix: false, allowOverwrite: true, validUntil })`. The constraints are enforced at
  the CDN, so the URL is safe to hand to a browser. The content type comes from the pathname's extension (`.jpg`,
  `.mp4`, `.mov` here). Each URL is for one pathname and lives 30 minutes.
- **The presigned PUT goes to `https://vercel.com/api/blob/?pathname=...`** (the SDK's API address), with the
  delegation and signature in the query string. The browser sends the body only: no token, no header of its own.
- **Public files are served from `https://<store id>.public.blob.vercel-storage.com/<pathname>`.** `head()` answers
  that URL, its size and its content type, or throws `BlobNotFoundError` when the file is not there.
- `del()` takes up to 1,000 pathnames, succeeds for a file that is not there, and a deleted file can stay in the
  CDN cache for up to a minute. Deletes are free.
- Vercel uses multipart uploads above 100 MB, and caches nothing over 512 MB. The portal sends each file as one PUT,
  so keep `MEDIA_VIDEO_MAX_MB` at 100 or below: a single presigned PUT larger than that was not tried.
- **The portal CSP** (`vercel.json`, `/admin` and `/admin/(.*)`) therefore gains only:
  `https://*.public.blob.vercel-storage.com` in `img-src` and `media-src`, `https://vercel.com` in `connect-src`,
  and `blob:` in `img-src` and `media-src` for the previews made on the phone. The store's id is not known until it
  exists, hence the wildcard on Blob's public host only. The public pages have no CSP, so nothing changed there.

**Hobby limits** (Vercel's Blob pricing as read on December 10, 2026): 1 GB stored, 10 GB of transfer and 2,000
advanced operations a month; every item uploaded takes at least two (its file and its small image). When one runs
out, Blob stops for 30 days: the site's photos stop loading and uploads fail. Keep `MEDIA_STORAGE_MB` at the store's real size so
the meter warns at 80% and uploads stop at 95%.

## The media model

One row per item in `media` (migration 0009): `kind` (photo or video), `status` (`uploading` until the server has
checked both files, then `ready`), `visible` (new uploads are hidden), `storage` (`blob`, or `site` for the seed's
files in `public/media/`), the main file and a small image (a photo's thumbnail, a video's poster frame), each with
its pathname, URL and size, the width and height, a video's length, the words, the places and who uploaded and last
changed it.

- **Words**: `alt` (at most 160), `caption` (80; a video's title), `note` (120), `date_label` (30; starts as the event's
  date and follows the event when the item moves), `credit` (60), each one line, and `focus` (`50% 24%`, the crop).
- **Showing**: a photo is never visible without alt text (409 `alt_required`), a video never without a caption (409
  `caption_required`), and nothing before it is ready (409 `not_ready`). `first_shown_at` records the first time.
- **Places**: `event_position` (the order on its event's board; every ready item on an event has one, a moved item
  goes last), `gallery_position` (the gallery's order; null is not in it), `home_position` (1 to 4, photos only:
  409 `photos_only`) and `feature` (`reel` or `drone`, videos only: 409 `videos_only`, one video each; choosing another
  takes the slot). A hidden item keeps its places; the site leaves it out. From step 40 `flyer_position` too (below).
- **Deleting**: owners delete anything; staff only their own upload while it has never been shown (403, "only their
  own uploads" or "has been on the site"). The files are deleted from Blob first, then the row. If Blob refuses, the
  row stays and the screen says to try again (502 `storage_unavailable`). An item from the seed has no files in Blob:
  only its row goes. An event with media cannot be deleted (409 `in_use`).
- **Hidden is not secret.** The store is public, so a hidden item's files load for anyone who has their URL. The URL
  holds the row id and 12 random characters, and only the portal ever answers it for a hidden item.
- Pathnames are `media/<event slug or "site">/<row id>-<12 random characters>.<jpg|mp4|mov>`, with `-thumb.jpg` or
  `-poster.jpg` for the small image. They are kept, so URLs can be rebuilt on another store.

### Flyers (step 40)

A flyer is a photo with a place on its event: `flyer_position`, 1 to 3, one photo each (migration 0018).

- **Photos only, on an event only**: 409 `photos_only` for a video, 409 `event_only` for a photo on another event or on
  none. A photo moved to another event stops being a flyer.
- **The other places' rules hold.** A flyer is uploaded hidden, keeps its place while it is hidden, and cannot show without
  alt text. It also keeps its place among the event's photos, and goes back there when it stops being a flyer.
- **Its alt text says what the flyer says**: the event, the date, the time and the price, in words (at most 160 characters,
  one line). The portal calls the field "What the flyer says".
- **A flyer is not one of the event's photos on the site**: the board and the gallery leave it out, even one that has a place
  in the gallery's order, which it keeps for when it is no longer a flyer.
- **A PDF is not taken**, since the uploader takes pictures: the portal says to save it as a picture first, and so does the
  help.
- **Its download address** is Blob's own: the file's address with `?download=1`, which Blob answers with
  `Content-Disposition: attachment`, so the browser saves the file rather than opening it (the same address the SDK's
  `getDownloadUrl` gives; checked December 22, 2026). `public_media()` writes it. A file that is part of the site
  (`storage` `site`) has its plain address, and the link's `download` attribute does the same there.

## Uploading

1. The phone picks files (several, sent one after another; a failure stops only that file, with "Try again").
   - **A photo** (up to 30 MB as picked) is read with `createImageBitmap(file, { imageOrientation: 'from-image' })`, so
     it comes out upright, and drawn again as two JPEGs: at most 2048 px on the long side, and a 640 px thumbnail. The
     canvas writes no metadata, and `SCMEDIA.stripMetadata` removes every APP1 to APP15 and comment segment anyway, so
     **no EXIF and no GPS ever leaves the phone**. A photo the browser cannot read (such as a HEIC photo in a browser that cannot
     open HEIC) is refused with "This photo can't be read here. Share it as a JPEG and try again."
   - **A video** is MP4 or MOV up to `MEDIA_VIDEO_MAX_MB`. The browser checks it can play it, takes a poster frame at
     about 1 second as a JPEG, and sends the video as it is: export a web version first (MP4, 1080p). A video's own
     location data is not removed in this step.
   - **How the video check runs** (`SCMEDIA.prepareVideo`), for iOS WebKit (every browser on an iPhone):
     - the `<video>` is put in the document while checking, off-screen and invisible (through `element.style`: the portal
       CSP drops a style attribute), muted and `playsinline`, then `src` and `load()`;
     - it waits up to 20 s for the details, then up to 8 s for the first picture (`loadeddata`) before seeking, because
       iOS ignores an earlier seek and never fires `seeked`;
     - if `seeked` has not come 4 s after the seek (or the first picture never came), it calls `play()`, takes the first
       `timeupdate` or `requestVideoFrameCallback` frame, then pauses (4 s more).
   - **Only an `error` from the element, or details with no size or length, refuse a video** ("This video can't be
     played here (error 4, format not supported, while reading its details)…"). Details that never come say so, with
     "Try again".
   - **When no frame can be taken**, the video goes up with a plain dark poster, and the queue and the "uploaded" note
     say "No preview frame could be taken (…), so it goes up with a plain dark poster." Every message names the step
     it stopped at.
2. `POST media/upload` with a `request_id` made once per file: the row (`uploading`, hidden) and one presigned PUT URL
   per file, for that pathname, its type and exactly its declared size at most. Over 95% of `MEDIA_STORAGE_MB` it
   answers 409 `storage_full` and makes nothing. The same `request_id` answers the same row with fresh URLs.
3. The browser PUTs each file to its URL, with progress (`XMLHttpRequest`, because `fetch` cannot report upload
   progress).
4. `POST media/confirm` checks both files with `head()`: there, the size sent, the type sent, on Blob's public host.
   Anything else is 409 `upload_incomplete` with `problem: { role, reason }` and changes nothing; "Try again" sends
   the files again. Then the row is `ready` and hidden, last on its event.
5. An upload never confirmed is "unfinished" after 24 hours. Owners press "Clear unfinished uploads" on the Media tab
   (`POST media/clear`): their files are deleted, then their rows.

The storage meter ("412 MB of 1,000 MB") counts every file in Blob, uploads under way included, warns from 80% and
stops new uploads from 95%.

## In the portal

- **Photos** on the event screen (`#event/<slug>/photos`, owners and staff): upload; the event's items in order, each
  with its thumbnail and its caption, alt text, note, date, credit and focus, all editable; "Show on the site" / "Hide";
  up and down; "Use as the recap video" (a video to the top of the event); and the photo-permission panel: who on the
  event has no photo permission, by name, and how many sign-ups sent a privacy note, with a link to Sign-ups filtered
  to them.
- **Flyers (up to 3)** (step 40), above the event's photos: Upload a flyer, What the flyer says, Show on the site, the
  order, Not a flyer and Delete; and "Use as a flyer" on a photo already on the event. See "Step 40" in
  [portal.md](portal.md).
- **Media** tab (`#media`, owners and staff): every item, newest first, with a filter (an event, "Not on an event",
  hidden only); the home strip 1 to 4; the gallery and its order; the reel and drone slots; the storage meter; and the
  unfinished uploads.
- Nothing shows as changed before the server says so; typed words are kept through a reload of the list (Refresh,
  every 60 seconds and on coming back to the tab, not while typing or saving); pressing again is always safe.

## On the site

- `GET /api/media` (`public_media()`, `Cache-Control: no-store`): `{ home, gallery, events, reel, drone, flyers }`. `home` is
  up to four photos in order; `gallery` the gallery's items in order, each naming its event (`{ slug, name, date }`,
  or null, and never a draft); `events` the listed events' items by slug, in each event's order; `reel` and `drone`
  a video or null; `flyers` (step 40) each listed event's flyers by slug, in order, each with a `download_url` besides an
  item's keys, and `{}` before 0018 is applied. Each item is `{ id, kind, url, thumb_url, width, height, alt, caption, note, date_label, credit,
  focus }` and a video's `duration`. Only ready and visible items; nothing about who uploaded or changed one, no
  pathname, no status. `lib/media.js` keeps only these keys and drops any URL that is not on Blob's public host or
  under `/media/`.
- The page: see the top of [site.md](site.md).
- **The gallery** at `/gallery` (`public/gallery/`): the Start Line look, phone first, grouped by event, newest first,
  then the items on no event; a way back home; the same tiles and viewer as the page. Grey placeholders while it
  loads, and the `data.js` gallery if `/api/media` cannot be reached. No `noindex` of its own.

### How a photo's address is built (step 38)

The photos stay JPEGs: in Blob, in `public/media/`, and in the page's `src` and the share image. Beside `src`, `srcset`
names copies from Vercel Image Optimization, which answers AVIF, WebP or JPEG by the browser's `Accept` header:

```
/_vercel/image?url=<the photo's address, encoded>&w=<384, 640, 1280 or 2048>&q=75
```

`public/shared/photos.js` (`window.SCPHOTO`) is the only code that writes one, so the server (`lib/site/render.js`), the
pages (`ui.js`, which the gallery uses) and the portal (`SCDOM.photo` in `dom.js`) draw the same `srcset`:

- **Which photos**: `/media/….jpg` on this site and `https://<store>.public.blob.vercel-storage.com/media/….jpg`. For any
  other address the helper answers null and the page draws the original alone. `vercel.json`'s `images` allows the same
  two, and only the widths and the quality above: Vercel answers 400 to anything else.
- **Which widths**: `PLACES` names each place a photo is drawn, with its file, its box's shape and its width.

  | Place | Drawn from | Box, computer | Box, phone |
  |---|---|---|---|
  | The home strip (Grid, Carousel) | thumbnail | 286 px (584, 464) from 901 px | half the window (half, 72%) |
  | The gallery, the board | thumbnail | 286 px from 701 px | half the window |
  | The library: Photos 4, 3 and 2 across | thumbnail | 286, 385, 584 px from 701 px | half, half, whole |
  | The library: Text and image; Quote | thumbnail | 536 px from 901 px; 220 px | whole; 220 px |
  | The page's own photos: Crew, Events | full file | 635 px, 438 px from 901 px | whole |
  | The viewer | full file | the window, at most 1200 px wide | the window less 24 px |
  | A sponsor's logo: the Sponsors section; an event's card and the board (step 39) | thumbnail | at most 81 px tall and 380 px wide; 36 and 126 | the same |
  | An event's first flyer, on its card (step 40) | thumbnail | 112 px, 4:5 | 72 px |
  | A video's poster: the reel, a library video, the viewer | poster | 1280, whole | 1280, whole |
  | The portal: a card, the reel and drone boxes, the strip, a row | thumbnail | 256, 540, 286, 64 px | whole, whole, half, 64 px |
  | The portal: a flyer (step 40) | thumbnail | 160 px, 4:5 | 31% of the window |
  | Editor Mode: the pickers and tiles, a photo list, the share card | thumbnail; the card, full file | 200, 64, 576 px | the same |

  A video's tile is drawn from its poster. A photo wider than its box is cut, so its `sizes` is larger by as much.
  Change a box's width in the CSS and its row in `PLACES` goes with it.
- **When the optimizer refuses** (an error, or 402 past the plan's limit), the picture loses `srcset` and the browser
  loads `src`, once (`fallBack`, `watch`); a poster goes back to its original (`watchPoster`).
- **An upload** is optimized when it is first shown: nothing is made ahead, and nothing is re-encoded on upload.
- **Deleting** a photo or video also deletes its copies from Vercel's CDN (`clearPhotos` in `lib/site/purge.js`). If that
  fails the photo is still deleted, and `admin: photo copies not cleared: <code>` is logged.
- **Locally and in the tests** `scripts/dev-server.mjs` answers the address with the original file, whole, and refuses
  what `vercel.json` would.

## Moving the store (the 1.0 handover)

When the site moves to Sasha's own Vercel project, the Blob store does not move with it: make a new public store
there, copy every file across under the same pathname (the `file_pathname` and `thumb_pathname` columns list them),
then rebuild each `blob` row's `file_url` and `thumb_url` as `https://<new store id>.public.blob.vercel-storage.com/
<pathname>`. Seeded rows (`storage` `site`) need nothing. The CSP's wildcard already allows the new host.
