# Sunset Circuit 0.7

0.7 begins with what 0.6 left out, and then gives the site what the old one still has and this one has not: photos in
lighter formats, the social links, sponsors by month, flyers and the podcast. It is built one step at a time, one pull
request each, on 0.6's look, which stays the approved one ([../0.6/README.md](../0.6/README.md)).

## The six steps

| Step | What it makes | Notes |
|---|---|---|
| 37 | 0.6's follow-through: the words 0.6 left out, Today's venue, the kit's alerts, Numbers on a phone, seven causes from step 36's list | [step-37.md](step-37.md) |
| 38 | The photos in WebP and AVIF through Vercel Image Optimization | [step-38.md](step-38.md) |
| 39 | The social links (Facebook, Meetup, Linktree, Instagram) in the footer and the phone menu, and sponsors by month in the old site's tiers | [step-39.md](step-39.md) |
| 40 | Flyers: up to three on each event, with See, Download and Share | [step-40.md](step-40.md) |
| 41 | The podcast: the winners' episode on each event, linked from the board and the winners' names, and a Podcast section | [step-41.md](step-41.md) |
| 42 | The checks that close 0.7 | |

Each step keeps its notes in `step-NN.md` here: its decisions, "For the kit" (what it added to the kit) and "Left out"
(and why).

## The rules every step keeps

- **0.6's look holds.** Glass only on controls, panels opaque, one Sun a view, at most three glass layers, 8 px between
  glass controls, alerts and sheets with Cancel first, `--coral-text` for state marks, `--spring` and `--spring-fx`
  only. Every view a step adds goes in `e2e/support/views.js`, so axe and the ASSERT checks run on it in all four sets at
  390 and 1440, and it passes with nothing added to either known list (`e2e/look/known.json`, `e2e/a11y/known.json`).
- **The kit first.** Build from `public/look.css` and `SCLOOK`. What the kit lacks goes into the kit itself: its block,
  its row in [../../look.md](../../look.md) and its place on the kit page, without moving a pixel of what already uses it.
- **Words.** A new public word is a row in `lib/site/spec.js` and its text in `lib/site/default.js`; a schema step in
  `lib/site/upgrade.js` adds the defaults where a document lacks them and keeps the team's own; `test/site-keys.test.js`
  passes; and [../../site-document.md](../../site-document.md) says what the schema's number brought. Schema 7 is
  step 37's, 8 step 39's, 9 step 40's, 10 step 41's.
- **The team does it themselves**, from the portal or Editor Mode, on a phone and a computer. Each task has a help topic
  in the words they use, and nothing needs a developer.
- **Links to other sites** are `https` only, checked against the hosts the step names. The check lives in
  `public/shared/`, so the browser and the server use the same one. No tracking part is kept, and the links have
  `rel="noopener noreferrer"`. No script, frame, player or picture from another site loads before the person asks for it.
- **Every state, every layout**: loading, empty, error, the fallback when `/api` cannot be reached, disabled, hover,
  pressed and focus; phone and computer; all four sets; Motion, Particle water and Sound off. With nothing to show, a
  part draws nothing, so a site that does not use it looks as before.
- **`CLAUDE.md`'s rules hold**: nine functions, logs with codes and counts only, `public/` as browser code, and
  `CLAUDE.md` under 15,000 bytes: a step's line there is one short line, and the detail is in the docs it links.
- **A migration only where the step's prompt asks for one**: additive, following [../../database.md](../../database.md).
  Until it is applied the code answers 503 with a code of its own and the rest works as before; Aqua applies it to
  production before the pull request merges, so the docs say so from the start.
