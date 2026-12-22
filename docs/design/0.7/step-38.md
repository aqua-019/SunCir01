# Step 38: the photos in WebP and AVIF

Every photo the site and the portal show asks Vercel Image Optimization for a copy at about the width it is drawn at,
in AVIF or WebP by what the browser takes. Nothing a visitor sees changes but the bytes. How an address is built:
[../../media.md](../../media.md), "How a photo's address is built". What was read, what it saves and what a month uses:
[../../perf.md](../../perf.md), "Step 38: WebP and AVIF". How long a copy is kept: [../../caching.md](../../caching.md).

## Decisions

- **`src` stays the JPEG, `srcset` names the copies.** A browser without `srcset`, a refusal and an address the helper
  does not know all end at the file the page showed before. `<picture>` would have wrapped every tile in a new element
  and changed what the styles match; the optimizer picks the format by itself, so it had nothing to add.
- **The tiles' copies are made from the 640 px thumbnail**, the viewer's and the page's own two photos' from the full
  file. The same files as before, so a local screenshot, where the original answers, is the same picture.
- **Four widths**: 384, 640, 1280 and 2048. A width is asked for only up to the file's own, and named in `srcset` by the
  pixels that come back, since the optimizer never makes a photo larger.
- **`sizes` counts what is cut.** A landscape photo in the strip's upright tile is drawn 1.67 times as wide as the
  tile, so the tile's own width would have fetched a softer picture than today's.
- **AVIF first, then WebP, at one quality, 75.** Looked at side by side on the preview at nearly twice their size, the
  JPEG, the WebP and the AVIF of three seed photos (a sunset, faces, a sky) could not be told apart. Both formats double
  the count of transformations, and the count stays well inside Hobby's.
- **The fallback is one listener a page**, not an `onerror` on each picture: the portal's CSP refuses inline handlers.
  An image's error does not bubble, so it is heard on the way down. The library's and the page's own photos are drawn by
  the server and can fail before a script runs, so those are looked for once at the start. Without `srcset` there is
  nothing left to take away: the original failing too ends it.
- **A poster has no `srcset`**, so it takes one address (1280, whole), and its failure says nothing on the page: an
  `Image` asks for the same address, which the browser fetches once for both, and the original goes back if it fails.
- **Deleting a photo deletes its copies from the CDN** (`clearPhotos`, `lib/site/purge.js`). Not in the plan, but without
  it a photo taken down at someone's request would still answer at the optimizer's address for a month or more.
- **`vercel.json` allows any Blob store's `/media/….jpg`**, as the portal's CSP does. The store's id would keep another
  Vercel customer's photos from being optimized on this site's count, but it is not in the repository, and the tests' and
  a new owner's stores have their own. Worth narrowing at the 1.0 handover.

## The screenshots

Four baselines changed. Three are `home-everything` in Graphite, Sunrise and High contrast at 390: one tile ("Group photo"), in the
two places it is drawn small, 317 pixels, by at most 19 levels of 255. The photo is on that page at more than one size. It
was one address and is now one per width, so the browser most likely decodes each on its own (step 30 met the same thing
with another photo). The new pixels were the same in five runs of five.

The fourth is `volunteer-window` at 390 (the Crew section, with its photo): the chosen date, "Jun 15", is one pixel higher,
level with the dates beside it, where the old picture had it a pixel low. No layout changed. The browser draws that word
on one of two lines, most likely by when the row is first drawn, and the photo now loads from another address. It was the
same in eight runs of eight, and laying the row out again did not move it. The same view at 1440, and `forms-volunteer`
at 1440, still pass only on a retry now and then, as `volunteer-window` at 1440 did before this step.

## For the kit

Nothing: no new part, and no rule changed.

## Left out

- **The logo** (`media/logo.jpg`): the browser asks for the same file for the tab's icon, so a copy for the header would
  be one more request, not fewer bytes.
- **The share image** stays the JPEG, as the plan says: the apps that read it are not all known to take AVIF or WebP.
- **An upload's preview in the queue** is a file still on the person's own phone.
- **Preloading the first photos**: they are drawn once `/api/media` answers, so the page does not know them in time.
