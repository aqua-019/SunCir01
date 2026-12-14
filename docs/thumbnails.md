# The seed photos' thumbnails (step 17)

The seed's 15 photos in `public/media/` were their own thumbnails: a home-strip tile loaded the whole photo (up to
231,443 bytes). From step 17 each has a small copy in `public/media/thumbs/`, under the same name: at most 640 px on the long
side (as the portal's uploads make theirs), JPEG quality 80, with no metadata. They are committed.

They were made with ImageMagick 6.9 (`convert`), from the repository's root:

```bash
mkdir -p public/media/thumbs
for f in a01 a13 a20 a25 b03 c29 c31 c34 c42 s7-groupbeach s7-ocean s7-podium s7-sasha s7-winners sep12-plank; do convert "public/media/$f.jpg" -resize 640x640 -strip -quality 80 "public/media/thumbs/$f.jpg"; done
```

`-resize 640x640` keeps the shape and never makes a photo larger; `-strip` drops EXIF and every other profile. The 15
come to 782,654 bytes against 2,179,048 for the photos. `test/media.test.js` checks each is there, 640 px on its long side, the
same shape as its photo and smaller. `logo.jpg` and `reel-poster.jpg` have none: the logo is not a tile, and the
poster shows full size in the reel (it is the reel's small image already).

A new seed photo: add it to `public/data.js` (its `thumb` follows from the name), run the line above for it alone, and
commit both files.

## Using them

- `public/data.js` names each photo's thumbnail (`thumb`), so the fallback tiles use them.
- `scripts/seed-media.mjs` adds new rows with the thumbnail as the small image (`thumb_pathname`, `thumb_url`,
  `thumb_bytes`).
- Rows already made by an earlier seed still point their small image at the photo. **`node scripts/seed-media.mjs
  --thumbs`** moves those to the thumbnails: only rows from the seed (`storage` `site`) whose small image is still the
  photo itself, so a second run changes nothing and an upload is never touched. `--dry-run` lists what it would change
  (`c31 would use media/thumbs/c31.jpg`); `--sql` prints the same change as one transaction for the SQL editor, under
  the media lock. It needs the production Supabase variables, like the other seeds:

```bash
node scripts/seed-media.mjs --thumbs --dry-run
```

```bash
node scripts/seed-media.mjs --thumbs
```

On production it lists the 15 photos: the seed has 15 photo rows (the reel is the sixteenth row, whose small image is
its poster), and there are 17 JPEGs in `public/media/` with the logo and the poster. The home strip's four tiles go from
591,425 bytes to 221,312.

It was run on production on December 14, 2026: the 15 seed photos now use their 640 px thumbnails, and the home strip
went from 578 KB to 216 KB.
