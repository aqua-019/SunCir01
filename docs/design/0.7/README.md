# Sunset Circuit 0.7

**0.7 is built** (step 42 closed it, December 22, 2026): its last part, step 41, is `main` at `32bce4d`.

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
| 42 | The checks that close 0.7: the ASSERT lines on every view it added, the team's tasks on a phone, the links to other sites, and the speed | "What the checks measured", below; [../../testing.md](../../testing.md), "The links to other sites"; [../../perf.md](../../perf.md), "Step 42" |

Each step keeps its notes in `step-NN.md` here: its decisions, "For the kit" (what it added to the kit) and "Left out"
(and why).

## What the checks measured

The sixteen ASSERT lines of [../0.6/SP-06.md](../0.6/SP-06.md), read on what 0.7 added: 27 views (step 37's 14 alerts,
steps 39 and 40's nine, step 41's four), each in the four colour sets at 390 and 1440 px, so 216 readings of the full
run's 1,262. The numbers are from `main`'s run 51123989970 at `32bce4d`, after step 41's merge; step 42 adds no view, and
its own runs read the same. Every one passed, in axe as in the checks, with nothing added to either known list since step
37 made the ASSERTs' again (36 entries; axe's is empty). FAILED names what the known list still holds.

| ASSERT | On 0.7's 27 views | On the whole site |
|---|---|---|
| 1, glass only on controls | VERIFIED: 0 panels, cards or lists are glass, of up to 57 glass elements a view | FAILED: 1 panel, the head of Editor Mode's help at 1440 px (`div.ed-hp-top`, `blur(14px)`) |
| 2, one accent-filled control | VERIFIED: 1 at most | FAILED on the kit's page only: 7 on its sheet of every component, 2 with its dock |
| 3, tokens in `oklch()` with a role | VERIFIED, in comments: 48 colour tokens in each of 7 blocks, each with its role and its twin | VERIFIED: the same |
| 4, no state by colour alone | VERIFIED: 240 chips, 324 bars and 72 chosen items told by a word, a sign or a line as well | VERIFIED: 4,370 chips, 2,154 bars, 24 charts and 1,248 chosen items |
| 5, text at 4.5:1 or more | VERIFIED: axe's contrast rule found nothing | VERIFIED: nothing, in 1,262 readings |
| 6, three glass layers at most | VERIFIED: 3 at most | FAILED: 4, a window over two bars and the page's own glass, on 17 views of a window or a sheet; 6 on the kit's page |
| 7, the two springs only | VERIFIED: every one of 5,088 moves is one of the two springs, or the sheen, the one exception | FAILED: the phone's Register bar turns `visibility` off in a `linear` 0 s; the kit's busy ring turns at a steady rate, and the radio's wave bars move in steps |
| 8, nothing moves under reduced motion | VERIFIED: 0 animations, 0 sheens | VERIFIED: 0 and 0 |
| 9, a press shows within 150 ms | VERIFIED: pressed on the kit's page, 15 of 15 kinds of control | VERIFIED: the same (7 of 15 as 0.6 closed) |
| 10, navigation neutral | VERIFIED: a chroma of 0.02 at most in 192 links (0.05 is allowed) | VERIFIED: 0.02 at most in 3,716 |
| 11, a 44 × 44 px touch | FAILED on one view, in a part from before 0.7: the links under an event's name take 36 px of height where they wrap on a phone (`portal-flyers` at 390). All else, the flyers included, takes 44 px, to half a pixel's rounding | FAILED: those links, on 11 views; the 32 px buttons in Editor Mode's history and in Photos and video, 40 px; a link in centred words, 34 px; the header under a preview's banner, 36 px; the kit's dock, 16 px |
| 12, shape by rank | VERIFIED: 920 buttons, each its rank's shape | VERIFIED: 8,690 |
| 13, 8 px between glass controls | VERIFIED: 8 px or more | FAILED: 6 px between a "?" in Editor Mode and the button under it, on 4 views |
| 14, one set-piece | VERIFIED: nothing runs for ever but the sheen | FAILED on the kit's page only: its busy ring |
| 15, no two sets share ground and accent | VERIFIED: 0 pairs | VERIFIED: 0 pairs |
| 16, hover and press mixed from the base | VERIFIED: 0.7's rules mix tokens | FAILED: 1 rule, `.lk-sun:hover`, mixes in the literal `white` |

What the known list still holds is 0.6's, and is with the clean-up in 0.8 ([../../roadmap.md](../../roadmap.md)).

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
