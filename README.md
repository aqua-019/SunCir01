# SunCir01: Sunset Circuit, the Start Line build

The working repository for the new sunset-circuit.com.

It starts from "Start Line", the direction Sasha Hodder chose on December 8, 2026: the site's dark colours,
scoreboard type, results up front. The first commit is the pitched mockup exactly as shown
(`aqua-019/sunset2` at `eb43a1c`).

It is still a plain static site: no build step, no dependencies, no server code.

## Run it

Open `index.html` in a browser, or serve the folder:

```
npx serve .
```

On Vercel, import the repository with the "Other" preset and no build command. `vercel.json` only adds a
no-index header so search engines leave the site alone until it launches.

## What is in here

| File | What it holds |
|---|---|
| `index.html` | The page and the Start Line styles |
| `ui.css`, `ui.js` | Sign-up, check-in, results, booking, volunteers, team tools, FAQ, sound |
| `shore.js` | The particle water (WebGL, one draw call) |
| `data.js` | Events, results, FAQ and sample numbers. The prize and the Circuit length are set at the top |
| `records.js` | The design-catalogue records applied on this page |
| `media/` | Photos, logo and a 12-second reel taken from sunset-circuit.com |

## Decided on the December 8 call

- Tampa is Saturday, April 10, 2027.
- The prize is a flat $100. There is no prize pool.
- Every booked Circuit is 60 minutes, for every audience.
- Photo permission is its own acknowledgement at the waiver step. Unticked means no permission, and a pop-up
  offers to send a privacy concern to Sasha.

## Not built yet

- Nothing is sent, charged or saved. Sign-ups live in the page's memory and vanish on reload.
- The privacy message is not emailed yet. `photoNoteSend()` in `ui.js` is where the email route connects.
- There is no login. Team view is a section of the public page.
- The waiver, the photography advisory and the message to parents are bracketed placeholders. Sunset Circuit
  supplies the wording.

## Read this before sharing

- Results, records, photos, logo and the venue address are real, from the current site. Prices, start times,
  headcounts, booking prices and the December 17 event are samples and are labelled "Sample" on the page.
- The photos, logo and video belong to Sunset Circuit and show real people. Keep this repository and its
  deployment to the review group until the site launches.
