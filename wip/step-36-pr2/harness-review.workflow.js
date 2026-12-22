export const meta = {
  name: 'step36-harness-review',
  description: 'Step 36: the one review of the ASSERT checks. It breaks each check on purpose once to show it can fail, applies the owner\'s rulings (ASSERT 6 by layers, shards under 15 minutes), and commits.',
  phases: [
    { title: 'Review', detail: 'one agent: break each check once, apply the rulings, fix what is proven, commit' },
  ],
}

const SP = '/tmp/claude-0/s/517930048627/scratchpad'
const A = args || {}

const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    commit: { type: 'string', description: 'hash of the commit you made, or empty with the reason in summary' },
    broken_on_purpose: {
      type: 'array',
      description: 'one line per ASSERT from 1 to 16: the fault you made, where, and what the check reported (its message), or why it could not be shown',
      items: { type: 'string' },
    },
    defects_fixed: { type: 'array', items: { type: 'string' }, description: 'each defect you proved in the harness and how you fixed it' },
    rulings_applied: { type: 'array', items: { type: 'string' } },
    shards: { type: 'string', description: 'the measured cost of a view-width, the slowest slice, the shard counts chosen for axe and for the ASSERT checks, and the arithmetic that keeps each job under 15 minutes' },
    unit_tests: { type: 'object', properties: { total: { type: 'number' }, pass: { type: 'number' }, fail: { type: 'number' }, skipped: { type: 'number' } }, required: ['total', 'pass', 'fail', 'skipped'] },
    browser_runs: { type: 'array', items: { type: 'string' }, description: 'each browser run: the command, what it covered, its real result' },
    how_to_read_ci: { type: 'string', description: 'what a job log holds for each view and for each finding, and the exact text to grep for' },
    expected_first_run: { type: 'array', items: { type: 'string' }, description: 'what you expect CI to report on real views, per ASSERT, from your sample' },
    not_done: { type: 'array', items: { type: 'string' } },
    open_points: { type: 'array', items: { type: 'string' } },
    docs_needed: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'commit', 'broken_on_purpose', 'defects_fixed', 'rulings_applied', 'shards', 'unit_tests', 'browser_runs', 'how_to_read_ci', 'not_done', 'open_points'],
}

phase('Review')
const reviewed = await agent(`You are the one reviewer of the ASSERT checks that close version 0.6 of this site (step 36). You review, and you also make the changes your review and the owner's latest rulings call for, and commit them.

Read these two files first, whole:
- ${SP}/prompt-36.md  (the user's prompt for step 36, verbatim, with the facts and the stack lock the coordinator added)
- ${SP}/rulings-36.md (the coordinator's rulings; its FIRST section is the owner's instructions of December 21, which override the rest; its last section binds every agent)

The repository is /home/user/SunCir01, branch step-36-check. Its CLAUDE.md is in your context. The harness was written
by another agent and committed locally as ${A.commit} (git show --stat ${A.commit}; files under e2e/look/, the part
'look' in scripts/check.mjs, the project in playwright.config.js, the CI job, test/check.test.js, and unit tests).
The commit after it turns partial raster off for the screenshots and remakes 32 baselines: not yours to review.
The author wrote the harness BEFORE the owner's instructions arrived, so it still follows the older rulings in three
places you must change (below). The author's own report:
${A.report || '(not available: read the code)'}

YOUR WORK, in this order. Keep moving: this is one pass, not an investigation. A side issue is reported in a line.

1. THE REVIEW: break each check on purpose once, to show that it can fail.
   For each ASSERT from 1 to 16: make the fault the check exists to catch, and show what the check reports.
   - Browser checks (1, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14): the harness has canary tests that make a fault on the kit page. Do not rely on them alone: for each ASSERT make ONE fault of your own on a REAL view (a scratch spec that opens a view from e2e/support/views.js, injects the fault through the DOM or CSSOM after it opens, then calls the harness's own reading and verdict), and read the failure message. It must name the view, the set, the width, the element and the measured value. A scratch spec may sit in the working copy while you use it (for example e2e/look/zz-break.scratch.spec.js) but is never committed and is gone before you commit.
   - Unit-test checks: 5 and 15 are in test/; 3 and 16 are kept ready under ${SP}/later-tests/ (they land with their fixes later). Break the thing each holds in a scratch copy of the files (never in the repository) and see the test fail.
   - Where a check cannot be made to fail, or fails without naming what it should, or passes on a fault it should catch: that is a defect in the harness. Fix it.
   - While you are in each check, look once for the opposite error too: a faultless real view it would flag because a reading is taken at a bad moment (mid-transition, before fonts or lazy content settle, a toast leaving). Fix what you can prove.

2. THE OWNER'S RULINGS (see the rulings file for the exact words):
   a. ASSERT 6 counts LAYERS, not elements: a bar or dock is one, a window or sheet is one (with its header, scrim and the glass inside it), a toast is one, and the page's own glass controls, all together, are one. Three at most at once. Every view's element count is recorded, and never fails a test. Rewrite the reading, the verdict, the canary and the unit tests to that.
   b. Shards: axe in six (check it is so). The ASSERT checks in enough shards for every job to stay under 15 minutes from start to finish. Measure what a view-width costs (opening it plus the readings) on a sample of your own, find the slowest slice of the list (shards are equal counts in file order; ${SP}/harness/ holds CI's timings for axe over the same views, which tell you which stretches are slow), and choose the count. Show the arithmetic. Keep .github/workflows/ci.yml, scripts/check.mjs and test/check.test.js agreeing (the scout's notes on that test's traps are in ${SP}/scout-harness.md section 1.5).
   c. CI is where the first whole pass runs, and artifacts cannot be downloaded from this environment: only job logs can be read. So every test prints ONE line to standard output when it ends, whether it passed or not: 'look-reading <view> at <width> <compact JSON>' where the JSON holds what each ASSERT measured there (for 6: layers and elements; for 2: the most accent controls in view; for 11: the smallest target; and so on; counts and extremes only, under 500 characters). And every finding's message is one line that starts 'ASSERT <n> · <view> · <set> · <width> · <element> · <measured>' so a log can be grepped. Check that Playwright's list reporter shows both in the job log (run one failing and one passing view and read the output).

3. WHAT STAYS: the list of known things stays EMPTY (real views will fail in CI's first run: that is wanted, and you change no check to make a real view pass). Nothing under public/, site/, lib/, api/ or supabase/ changes. Checks measure what the user's prompt says, as the rulings read it.

4. PROVE AND COMMIT. Run the whole unit suite (npm test). In the browser, through the stack lock, in holds under ten minutes, run only what you changed: the canaries, and a handful of real views (the home page whole at both widths, one portal view in two sets, one Editor Mode view, one view with a window open, a kit page). Do NOT run the whole look project locally: CI does. Commit locally, staging by path: 'Step 36: the ASSERT checks, after review: layers for ASSERT 6, shards under 15 minutes, readings in the log', a short body, the two attribution lines from the rulings. Do not push.

Return the structured result: for each of the sixteen ASSERTs, the fault you made and what the check said.`, { label: 'the one review: break each check once', phase: 'Review', schema: SCHEMA })

return { reviewed }
