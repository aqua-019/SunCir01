# Step 36, second pull request: work in progress (a backup, not for merging)

This branch only keeps unfinished work safe. It is not a pull request and nothing here is reviewed. Step 36's first
pull request (number 39, `step-36-check`) closes 0.6; the second starts from `main` once that one is merged, and
takes from this branch what it needs, commit by commit.

What is here:

- `0005f60`, the ASSERT checks (`e2e/look/`), their part in `npm run check` and their CI job, as their author left
  them. Written before two later rulings, which the review still has to apply: ASSERT 6 counts layers, not elements
  (the bar or dock is one, a window or sheet is one, a toast is one, the page's own glass controls together are one;
  three at most at once; each view's element count is recorded and never fails), and the checks get enough CI shards to
  stay under 15 minutes each. It also sets axe to six shards, which the first pull request already does.
- `df1f76b`, Start Line's aliases and unread tokens removed, with no pixel moved (on `3214b11`, merged in here), and
  `tokens-author-report.json`, its author's report: how it was checked, what was left and why, the docs still needed.
- `harness-author-report.json`: the author's own report (what was run, the canaries, each view's cost, deviations, open
  points, the docs still needed).
- `later-tests/`: unit tests for ASSERT 3 and 16, and the static halves of 7 and 9, ready to go into `test/` once the
  tokens are `oklch()`; they fail on today's files, as they should.
- `harness-review.workflow.js`: the one review still to run. It breaks each check on purpose once, to show that the
  check can fail.
- `rulings.md`: my working notes on the rulings, written before the step was split in two; where they differ from the
  list below, the list wins.

What the second pull request holds, in Aqua's words of December 21, 2026: "the harness with its one review, ASSERT 3,
the tokens, the kit folds, the dead rules and the speed table", and "fix only contrast, target size and reduced
motion. Mark anything else that fails as known, with its measured value, and list it for me."
