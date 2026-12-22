// Browser tests, screenshots and accessibility checks. They run against scripts/dev-server.mjs (HTTPS, fakes on) and
// the local Supabase stack; see "Testing" in docs/testing.md. Nothing here reaches Vercel, Supabase's hosted project,
// Resend, PayPal or Vercel Blob.
import { defineConfig, devices } from '@playwright/test';

const CI = !!process.env.CI;
const PORT = Number(process.env.SC_PORT || 3443);
const baseURL = `https://localhost:${PORT}`;
// CI runs the journeys, the screenshots, the accessibility checks and the look's ASSERT checks as four runs; each
// keeps its own report and results (SC_RUN=journeys, visual, a11y or look), so a failure in one does not hide another's.
const RUN = process.env.SC_RUN || 'local';

// Every page runs in New York time and US English, as the site's people do, and with reduced motion: the particle
// water renders in software on CI runners and would otherwise hold the main thread (the site supports the setting).
const common = { baseURL, ignoreHTTPSErrors: true, locale: 'en-US', timezoneId: 'America/New_York', reducedMotion: 'reduce' };
const desktop = { ...devices['Desktop Chrome'], ...common, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

export default defineConfig({
  testDir: 'e2e',
  outputDir: `test-results/${RUN}`,
  // One database and one server for every test: one worker, tests in file order.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
    // Not one pixel may differ by more than a hair: Playwright's default threshold (0.2) lets a pixel move about 50
    // steps of lightness, so a new shade of gold would pass. 0.01 allows only rounding (2 steps or so).
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css', maxDiffPixels: 0, threshold: 0.01 },
  },
  snapshotPathTemplate: 'e2e/visual/screenshots/{arg}{ext}',
  // The flaky reporter names every test that passed only on its retry, on the run's summary page on CI (step 22).
  reporter: CI
    ? [['list'], ['html', { open: 'never', outputFolder: `playwright-report/${RUN}` }], ['./e2e/support/flaky-reporter.js']]
    : [['list'], ['./e2e/support/flaky-reporter.js']],
  globalSetup: './e2e/support/global-setup.js',
  // Traces only for a test CI retries after a failure: recording every test would cost a third of the run.
  use: { ...common, trace: CI ? 'on-first-retry' : 'off', screenshot: 'only-on-failure', video: 'off' },
  projects: [
    // The journeys: every one at 1440 in Chromium, and those tagged @phone also on an iPhone in WebKit.
    { name: 'chromium', testDir: 'e2e/journeys', use: desktop },
    // WebKit keeps the trace of a test's first attempt when it fails (step 22): a WebKit journey failed once at a goto
    // with "WebKit encountered an internal error" and passed on its retry, which is all a retry's trace shows. Only 14
    // tests run here, so recording them costs little; the trace is kept only for a failed attempt.
    { name: 'webkit', testDir: 'e2e/journeys', grep: /@phone/, use: { ...devices['iPhone 15'], ...common, trace: CI ? 'retain-on-first-failure' : 'off' } },
    // Screenshots and accessibility: Chromium, at 390 and 1440 (each test sets its width). Each test stands on its
    // own (every view cleans up after itself), so CI can split them across two runners with --shard: fullyParallel
    // lets a shard take part of a file, not only whole files. With one worker they still run one at a time, in order.
    // The screenshots are taken with Chromium's partial raster off (step 36). While it takes a full-page picture
    // Chromium lays the page out at another size and back; after that it paints the words again, and with partial
    // raster it redraws only the box around them in each tile, unless a frame was painted in between (a busy machine),
    // when it redraws the tile whole. A rounded corner cut by that box's edge comes out a few levels apart from one
    // drawn whole, so a picture depended on timing (portal-team at 390, docs/testing.md). Off, a tile is always whole.
    { name: 'visual', testDir: 'e2e/visual', fullyParallel: true, use: { ...desktop, launchOptions: { args: ['--disable-partial-raster'] } } },
    { name: 'a11y', testDir: 'e2e/a11y', fullyParallel: true, use: desktop },
    // The 0.6 look's ASSERT checks (step 36): the same views as axe, one test a view and width, split by --shard as
    // axe is. A check that found something is not read again on CI's retry: the retry gives its findings back.
    { name: 'look', testDir: 'e2e/look', fullyParallel: true, use: desktop },
  ],
  webServer: {
    command: 'node scripts/dev-server.mjs',
    env: { SC_FAKES: '1', SC_PORT: String(PORT) },
    url: `${baseURL}/api/health`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: !CI,
    timeout: 60_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
