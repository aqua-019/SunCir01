# Caching and Skew Protection (step 17)

What each address is cached as, why, and what Vercel's documentation says about it. The rules are in `vercel.json`
(files) and `lib/site/page.js` (the three pages); `scripts/dev-server.mjs` applies the same `vercel.json` rules locally
and `test/dev-server.test.js` holds them.

## The rules

| Address | `Cache-Control` | Why |
|---|---|---|
| `/`, `/gallery`, `/pay` (drawn by `api/page.js`) | `public, max-age=0, must-revalidate` to the browser; `Vercel-CDN-Cache-Control: public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400` on Vercel's CDN | The CDN keeps a page an hour, then serves the kept page at once while it draws a fresh one in the background (up to a day), so no visitor waits for the function after the first hour. A publish still deletes the tag `site`, so the next visit after a publish draws the new version before it answers |
| The fallback, and a page whose media read failed | The same, with `Vercel-CDN-Cache-Control: public, max-age=60` | Unchanged: the published version is back within a minute |
| A preview (`?preview=`) and any address with a query | `no-store` | Unchanged |
| `.js` and `.css` with `?dpl=<deployment id>` | `public, max-age=31536000, immutable` | Only written by the pages while Skew Protection is on (below): the address names the deployment, so its file never changes |
| `.js` and `.css` without `?dpl=` (every file today, and the portal's always) | Vercel's default, `public, max-age=0, must-revalidate` | Unchanged: the browser asks again each visit (a 304 when nothing changed) |
| `/fonts/...` | `public, max-age=31536000, immutable` | A font file never changes in place: a changed file goes in a new folder (`/fonts/v2/`) |
| `/media/...` (the seed's photos, their thumbnails, the reel) | `public, max-age=86400, stale-while-revalidate=604800` | A returning phone shows the photos from its cache for a day without asking. The seed's files are not changed in place either; uploads are on Blob's own host, outside these rules |
| `/admin/...` | Unchanged | The portal's own files are never tagged and keep their headers |

## Skew Protection

**What it does here.** While it is on, Vercel sets `VERCEL_SKEW_PROTECTION_ENABLED=1` and `VERCEL_DEPLOYMENT_ID` for the
functions. When both are set, `api/page.js` adds `?dpl=<id>` to every same-origin script and stylesheet on the three
pages (`tagAssets` in `lib/site/render.js`): never another site's address, an inline script, a preload, an image or a
font. A page drawn by one deployment then loads that deployment's files even after the next deploy, and the files can be
cached for a year. With either variable missing, nothing is added and the pages are byte for byte as before.

**It needs the Pro plan.** "Skew Protection is available on Enterprise and Pro plans." CLAUDE.md describes this
project as Hobby (the twelve-function limit). On Hobby the switch is not offered: nothing changes, and the long caching of
`.js` and `.css` simply never applies. Everything else in step 17 works on Hobby.

**To turn it on** (Vercel's steps, for a project without a supported framework):

1. Check the project has "Enable access to System Environment Variables" on (Settings › Environment Variables).
2. The project's Settings › Advanced: scroll to **Skew Protection** and turn the switch on.
3. Leave Maximum Age at its default (12 hours on Pro). It counts from when a deployment was made, and only matters to a
   page left open across a deploy; the public pages load every file when they open.
4. Redeploy the latest production deployment. Then check (below).

**To check it** on the deployment's own address:

```bash
curl -s https://suncirc.vercel.app/ | grep -o 'src="/ui.js[^"]*"'
```

```bash
curl -sI 'https://suncirc.vercel.app/ui.js?dpl=<the id from the line above>' | grep -i cache-control
```

The first shows `/ui.js?dpl=dpl_...`; the second `public, max-age=31536000, immutable`. Without Skew Protection the
first shows `/ui.js` alone.

## What Vercel's documentation says (read December 14, 2026)

From [Skew Protection](https://vercel.com/docs/skew-protection) (last updated September 16, 2026):

- Available on Pro and Enterprise. Projects made before November 19, 2024, or without a supported framework, turn it on
  in Project Settings, with System Environment Variables exposed.
- Other frameworks check that `VERCEL_SKEW_PROTECTION_ENABLED` is `1` and add `VERCEL_DEPLOYMENT_ID` to each request, as a
  `dpl` query parameter (what this site does), an `x-deployment-id` header or a `__vdpl` cookie.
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

From [Purging Vercel CDN cache](https://vercel.com/docs/caching/cdn-cache/purge) (September 3, 2026):

- The cache key includes the deployment's URL, and "query strings are ignored for static files". The `?dpl=` rule sets
  the header Vercel answers with; whether the CDN could answer an untagged request with a header it kept for a tagged one
  was checked on the step 17 preview (see the pull request).

From [vercel.json](https://vercel.com/docs/project-configuration/vercel-json): a header rule may carry `has` and
`missing` conditions, here `{ "type": "query", "key": "dpl" }`. `scripts/dev-server.mjs` supports query conditions only,
and throws on any other kind, so a rule it cannot follow is never silently left out.
