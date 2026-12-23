# Caching and Skew Protection (steps 17 to 20)

What each address is cached as, why, and what Vercel's documentation says about it. The rules are in `vercel.json`
(files) and `lib/site/page.js` (the three pages and, from step 20, the portal's page); `scripts/dev-server.mjs` applies
the same `vercel.json` rules locally and `test/dev-server.test.js` holds them. From step 43 the files are the build's, from
`dist/`, under the same names and in the same folders, so every rule below holds as it was.

## The rules

| Address | `Cache-Control` | Why |
|---|---|---|
| `/`, `/gallery`, `/pay` (drawn by `api/page.js`) | `public, max-age=0, must-revalidate` to the browser; `Vercel-CDN-Cache-Control: public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400` on Vercel's CDN | The CDN keeps a page an hour, then serves the kept page at once while it draws a fresh one in the background (up to a day), so no visitor waits for the function after the first hour. A publish still deletes the tag `site`, and a deleted page is drawn before the next visit is answered, so the first visit after a publish shows the new version |
| The fallback, and a page whose media read failed | The same, with `Vercel-CDN-Cache-Control: public, max-age=60` | Unchanged: the published version is back within a minute |
| A preview (`?preview=`) and any address with a query | `no-store` | Unchanged |
| `/admin`, `/admin/` (drawn by `api/page.js` from step 20) | `public, max-age=0, must-revalidate` to the browser, as the old static file had, with a strong `ETag` from the page's bytes (a 304 when the browser names it); `Vercel-CDN-Cache-Control: public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400`; `Vercel-Cache-Tag: admin` | The page is the same for everyone (who is signed in comes from `/api/admin/...`), so the CDN keeps it like the public pages. Nothing deletes the tag: the page changes only with a deploy, and the CDN's cache is per deployment. With a query, `no-store` and no tag. `/admin/index.html` answers 308 to `/admin/` |
| `.js` and `.css` with `sc-dpl=<deployment id>` in the query | `public, max-age=31536000, immutable` | Written by the pages, and from step 20 by the portal's page and Editor Mode's and the screens' on-demand files, while Skew Protection is on (below): the address names the deployment, so its file never changes |
| `.js` and `.css` without it | Vercel's default, `public, max-age=0, must-revalidate` | Unchanged: the browser asks again each visit (a 304 when nothing changed) |
| `/fonts/...` | `public, max-age=31536000, immutable` | A font file never changes in place: a changed file goes in a new folder (`/fonts/v2/`) |
| `/media/...` (the seed's photos, their thumbnails, the reel) | `public, max-age=86400, stale-while-revalidate=604800` | A returning phone shows the photos from its cache for a day without asking. The seed's files are not changed in place either; uploads are on Blob's own host, outside these rules |
| `/_vercel/image?url=...` (a photo's AVIF or WebP copy, step 38) | The photo's own `Cache-Control`: `/media/...`'s rule above, or, for an upload, Blob's (a month, its default, which nothing here changes); a refusal `public, max-age=0, must-revalidate`. `Vary: Accept` | Vercel's CDN keeps a copy for the longer of the photo's `max-age` and `minimumCacheTTL` in `vercel.json`, 31 days, across deploys. A changed photo takes a new name, as before; a deleted one's copies are deleted (below) |
| `/look/...` (the ground's still picture, step 45, in place of step 28's tile; the social links' glyphs, step 39) | `public, max-age=86400, stale-while-revalidate=604800` | The stylesheets ask for it by a plain address (`url(/look/drift.webp)`), which no deployment tag can reach, so it is kept a day like the photos and a returning visit does not ask again. A changed picture takes a new name |
| `/admin/...` (the portal's files) | Unchanged headers; the year when tagged (above) | Every `/admin` and `/admin/(.*)` header (the frame ban, the CSP, the referrer rule, `nosniff`, `X-Robots-Tag`) is the same, on the page and on its files: header rules match the address asked for, never the one a rewrite leads to |
| `/api/results`, `/api/media` (step 19) | `public, max-age=0, must-revalidate` to the browser; `Vercel-CDN-Cache-Control: public, max-age=60, stale-while-revalidate=300, stale-if-error=86400`; `Vercel-Cache-Tag: results` or `media` | Every visit to the home page and the gallery asks for them, and they change only when the team changes something. Cleared at once by tag when that happens (below). With any query, or on an error, `no-store` and no tag |
| `/api/events` | `no-store` | Unchanged: its spots left move with every sign-up |

## Results and photos on the CDN (step 19)

`GET /api/results` and `GET /api/media` answer through `publicData` in `lib/http.js`:

- `Cache-Control: public, max-age=0, must-revalidate`: the browser asks again each time, as before.
- `Vercel-CDN-Cache-Control: public, max-age=60, stale-while-revalidate=300, stale-if-error=86400`: Vercel's CDN keeps
  the answer a minute, then serves it while it asks again in the background (up to five minutes), and for a day if the
  function fails.
- `Vercel-Cache-Tag: results` (or `media`), so the portal can delete it.
- **Any query string** (`/api/results?x=1`, even a bare `?`) answers `Cache-Control: no-store`, no CDN header, no tag, as
  the pages do. An error answer (500 `database_unreachable`) is `no-store` as before, so the CDN never keeps one.

**What clears each tag.** The portal deletes the tag with `dangerouslyDeleteByTag` (`clearTag` in `lib/site/purge.js`,
injected as `purgeTag`) right after the change is saved, so the next visit is drawn fresh:

| Tag | Cleared after |
|---|---|
| `results` | A result saved or removed on an event whose results are published (`results/save`, `results/remove`); results published or taken down (`results/publish`, when that changed anything); a record set (`record/set`); a claim assigned (`claims/assign`); an event change to a field the answer shows, its name, date, slug, status or challenges (`event/update`) |
| `media` | An item shown, hidden, or edited while shown (`media/update`); placed or moved (`media/place`); featured as the reel or the drone video (`media/feature`); deleted (`media/delete`); an event change to its name, date, slug, status or challenges (`event/update`) |

Nothing else clears them: a result on an event whose results are not published, an item edited while hidden, an
upload's confirm, a sign-up. If a clear fails (Vercel's 429, or no purge API, as locally and in CI), the change still
stands, the answer is the same, and only a code is logged (`admin: results cache not cleared: purge_rate_limited`);
the answer catches up within a minute. A clear of `site` (a publish, a change to a photo the page names) is separate
and unchanged.

**A deleted photo's copies (step 38).** The optimizer's copies of a photo outlive the photo in Vercel's CDN, and a
redeploy does not clear them. So deleting an item (`media/delete`) also calls `dangerouslyDeleteBySrcImage` with its
file's and its thumbnail's addresses (`clearPhotos` in `lib/site/purge.js`, injected as `purgePhotos`), after the row is
gone. It must be the address the page gave the optimizer, to the letter. If it fails, a code is logged as above; no page
names the photo any more, but its copies answer until their time is up. A browser that has already shown the photo keeps
its own copy for as long as it was told to, as it did before.

## The portal's page (step 20)

`/admin` and `/admin/` are rewritten to `/api/page?p=admin`, which answers the template `site/templates/admin.html`
(the portal's old `public/admin/index.html`, moved). It reads no site document and no database: `adminResponse` in
`lib/site/page.js` only tags the same-origin scripts and stylesheets with the deployment's id (`adminPage`, using
`tagAssets` from `lib/site/render.js`) and adds `<meta name="sc-dpl" content="<id>">`. `public/admin/admin.js` reads that
meta tag and adds `?dpl=<id>&sc-dpl=<id>` to every file it loads later: Editor Mode's eleven files and the seven screen
files (`portal.md`). Without Skew Protection's variables, the page is the template byte for byte and nothing is tagged.

So a returning visit to the portal asks the network for the page (a revalidation: the page carries a strong `ETag`
made from its bytes, `adminTag`, and answers 304 when `If-None-Match` names it, as the static file did) and its API
calls only: every script, stylesheet and font comes from the browser's cache until the next
deploy. The page is never cached with a query (`no-store`), a `HEAD` gets the same headers and no body, and anything
but `GET` or `HEAD` is 405.

The `/admin` headers before and after, from `curl -I` on production and on this step's preview: see the step 20
section of `perf.md`.

## Skew Protection

**It is on for this project**: the step 17 preview's pages came out tagged, which happens only when Vercel sets
`VERCEL_SKEW_PROTECTION_ENABLED=1`. Vercel offers it on the Pro and Enterprise plans only.

**What the pages do.** When `VERCEL_SKEW_PROTECTION_ENABLED` is `1` and `VERCEL_DEPLOYMENT_ID` is set, `api/page.js`
adds `?dpl=<id>&sc-dpl=<id>` to every same-origin script and stylesheet on the three pages and, from step 20, on the
portal's page (`tagAssets` in `lib/site/render.js`): never another site's address, an inline script, a preload, an
image or a font. With either variable missing, nothing is added and the pages are byte for byte as before.

- `dpl` is Skew Protection's: Vercel serves the file from the deployment that drew the page, even after the next deploy.
- `sc-dpl` is the same id under the site's own name, for the year-long rule. Vercel takes `dpl` out of the query once it
  has routed the request, before `vercel.json`'s header rules run, so a rule keyed on `dpl` never matches. Seen on the
  step 17 preview on December 14, 2026:
  - `/ui.css?dpl=<that deployment's id>` answered `max-age=0, must-revalidate`, like `/ui.css`;
  - `/ui.css?dpl=x` (no such deployment) answered the year;
  - `/?dpl=<id>&x=1` was still a query to the page function (`no-store`): only `dpl` goes.
- A request without `sc-dpl` gets its own header even after a tagged one: the header is chosen per request, though
  Vercel's cache key ignores the query of a static file.

**To check it on production** after the merge (Vercel's steps, if it ever needs turning on again: the project's Settings
› Advanced › Skew Protection, with "Enable access to System Environment Variables" on, then redeploy):

```bash
curl -s https://suncirc.vercel.app/ | grep -o 'src="ui.js[^"]*"'
```

```bash
curl -sI 'https://suncirc.vercel.app/ui.js?dpl=<id>&sc-dpl=<id>' | grep -i cache-control
```

The first shows `ui.js?dpl=dpl_...&amp;sc-dpl=dpl_...`. Put that id in the second, which answers
`public, max-age=31536000, immutable`. Leave Maximum Age at its default (12 hours on Pro). It counts from when a
deployment was made, and only matters to a page left open across a deploy, since the public pages load every file
when they open.

## What Vercel's documentation says (read December 14, 2026)

From [Skew Protection](https://vercel.com/docs/skew-protection) (last updated September 16, 2026):

- Available on Pro and Enterprise. Projects made before November 19, 2024, or without a supported framework, turn it on
  in Project Settings, with System Environment Variables exposed.
- Other frameworks check that `VERCEL_SKEW_PROTECTION_ENABLED` is `1` and add `VERCEL_DEPLOYMENT_ID` to each request, as a
  `dpl` query parameter (what this site does), an `x-deployment-id` header or a `__vdpl` cookie. The page does not say
  that `dpl` is taken out of the query afterwards; the preview showed it.
- "Skew Protection doesn't pin full-page navigations": a reload or a new tab gets the latest deployment, which then names
  its own files.
- It ignores the deployment id on cross-origin requests.
- The default Maximum Age is 12 hours on Pro and one day on Enterprise. A request for a deployment older than that, or
  one that no longer exists, is served by the current deployment.

From [CDN cache](https://vercel.com/docs/caching/cdn-cache) (last updated September 14, 2026) and
[Cache-Control headers](https://vercel.com/docs/caching/cache-control-headers) (September 14, 2026):

- `Vercel-CDN-Cache-Control` has top priority for Vercel's CDN and is not passed to the browser; with it set,
  `Cache-Control` is passed to the browser as it is.
- "When `Cache-Control` is the only cache header on the response, Vercel's proxy consumes `stale-while-revalidate`"
  (and `s-maxage`, `stale-if-error`): the browser does not see them. The `/media/` rule's `stale-while-revalidate` is
  therefore for Vercel's CDN, and the browser keeps a photo for the `max-age` day.
- Static files are cached on Vercel's network for the lifetime of the deployment after the first request.
- The longest cache time is one year.

From [Purging Vercel CDN cache](https://vercel.com/docs/caching/cdn-cache/purge) (September 3, 2026): the cache key
includes the deployment's URL, and "query strings are ignored for static files". Invalidating a tag serves the old
page while the new one is drawn in the background; deleting it (`dangerouslyDeleteByTag`, what a publish does)
regenerates "in the foreground on the next request".

From [vercel.json](https://vercel.com/docs/project-configuration/vercel-json): a header rule may carry `has` and
`missing` conditions, here `{ "type": "query", "key": "sc-dpl" }`. `scripts/dev-server.mjs` supports query conditions
only, and throws on any other kind, so a rule it cannot follow is never silently left out. It does not take `dpl` out
as Vercel does: it has no deployments.
