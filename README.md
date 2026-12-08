# sunset2: Sunset Circuit mockup 02 of 3, "Start Line"

The site's dark colours, scoreboard type, results up front.

A working mockup for the Sunset Circuit website redesign, prepared for client review. It is a plain static site:
no build step, no dependencies, no server code.

## Run it

Open `index.html` in a browser, or serve the folder:

```
npx serve .
```

On Vercel, import the repository with the "Other" preset and no build command. `vercel.json` only adds a
no-index header so search engines leave the mockup alone.

## What is in here

| File | What it holds |
|---|---|
| `index.html` | This direction's page and its own styles |
| `ui.css`, `ui.js` | The parts all three mockups share: sign-up, check-in, results, booking, volunteers, team tools, FAQ, sound |
| `shore.js` | The particle water (WebGL, one draw call) |
| `data.js` | Events, results, FAQ and sample numbers |
| `records.js` | The design-catalogue records applied on this page |
| `media/` | Photos, logo and a 12-second reel taken from sunset-circuit.com |

## Read this before sharing

- It is a mockup. Nothing is sent, charged or saved. Sign-ups live in the page's memory and vanish on reload.
- Results, records, photos, logo and the venue address are real, from the current site. Prices, start times,
  headcounts, booking prices and the December 17 event are samples and are labelled "Sample" on the page.
- The photos, logo and video belong to Sunset Circuit and show real people. Keep this repository and its
  deployment to the review group, and remove them when the review is over.
