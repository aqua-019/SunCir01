# Speed Insights and error alerts (step 17)

## Speed Insights

Real visitors' page speed, from Vercel. The site loads Vercel's script with a plain tag, so there is no npm package and
no inline snippet: with `SPEED_INSIGHTS_SRC` set, `api/page.js` adds `<script defer src="...">` before `</body>` on `/`,
`/gallery` and `/pay` (never on a preview, never in the portal). Unset, nothing is added. The value must be a path on the
site itself, starting with one `/`, at most 200 characters, with no space or quote (`speedInsightsSrc` in
`lib/site/render.js`); anything else is ignored.

**Price** (Vercel's [Limits and pricing](https://vercel.com/docs/speed-insights/limits-and-pricing), last updated
September 23, 2026, read December 14, 2026):

- Speed Insights is free on every plan, Hobby included: 10,000 events over a rolling 30 days, shared across the team,
  showing the Real Experience Score with path and route counts, over 24 hours and 7 days.
- Past 10,000 events the free tier pauses collection for at least 14 days, and longer while the last 30 days stay above
  5,000. The site keeps running and nothing is charged.
- Speed Insights Plus (Pro only): $10 per project a month plus $0.65 per 10,000 events, with every Core Web Vital (FCP,
  LCP, INP, CLS, TTFB) and every breakdown. Not needed here.

**To turn it on:**

1. In the project's Speed Insights tab, press Enable (the free tier).
2. Redeploy. Vercel's [quickstart](https://vercel.com/docs/speed-insights/quickstart) (September 1, 2026): "Your
   deployments automatically include routes to collect Speed Insights events (scoped at `/_vercel/speed-insights/*` and
   `/<unique-path>/*`)", and for plain HTML "there is no need to install the `@vercel/speed-insights` package": the page
   adds `<script defer src="/<unique-path>/script.js">`. The tab's HTML setup shows the project's own path; otherwise use
   `/_vercel/speed-insights/script.js`. Check it answers: `curl -sI https://suncirc.vercel.app/<that path>` is a 200.
3. Add `SPEED_INSIGHTS_SRC=<that path>` for **Production only** (previews would count their visits against the shared
   10,000), and redeploy again.
4. Check: `curl -s https://suncirc.vercel.app/ | grep -n 'defer src='` shows the one tag, just before `</body>`. Data
   shows in the tab after some visits.

Vercel's snippet also has an inline `window.si` queue; it is only for calling the script before it loads, which this
site never does, so it is left out. The script and its events stay on the site's own host, so no CSP changes: the public
pages have none, and the pay page's `script-src 'self'` and `connect-src 'self'` allow it.

## Error alerts

No code: alerts are a team setting. From Vercel's [Alerts](https://vercel.com/docs/alerts) (September 9, 2026) and
[Configure alerts](https://vercel.com/docs/alerts/configure-alerts) (September 16, 2026), read December 14, 2026:

- Alerts are on Pro and Enterprise only. The built-in **Error anomaly** monitor fires when a route's five-minute count of
  5xx answers is unusually high against its recent baseline (4xx can be chosen instead).
- Built-in monitors need **Observability Plus**, a paid add-on: $1.20 per million events
  ([Observability Plus](https://vercel.com/docs/observability/observability-plus), July 6, 2026). It is on by default
  for teams created or upgraded to Pro on or after April 3, 2026; older Pro teams turn it on themselves. Error anomalies
  start once it has been on for 24 hours.
- Skew Protection is on for this project, and Vercel offers it on Pro and Enterprise only, so alerts are available
  here; check under the team's Settings › Billing whether Observability Plus is on before adding a monitor. Without
  alerts, the functions' logs (Logs tab) still show every `site_unreadable`, `email` and `paypal` code the site logs.

**To turn them on** (Pro): the team's Settings › Alerts › Add Monitor › Error anomaly (5xx) › name it › project
`suncirc` › Create Monitor › choose the severity (Medium) and where to send it (email or Slack) › Done.
