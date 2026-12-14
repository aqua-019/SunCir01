// Browser tests, screenshots and accessibility checks. They run against scripts/dev-server.mjs (HTTPS, fakes on) and
// the local Supabase stack; see "Testing" in docs/testing.md. Nothing here reaches Vercel, Supabase's hosted project,
// Resend, PayPal or Vercel Blob.
import { defineConfig, devices } from '@playwright/test';

const CI = !!process.env.CI;
const PORT = Number(process.env.SC_PORT || 3443);
const baseURL = `https://localhost:${PORT}`;
// CI runs the journeys, the screenshots and the accessibility checks as three runs; each keeps its own report and
// results (SC_RUN=journeys, visual or a11y), so a failure in one does not hide another's.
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
  reporter: CI ? [['list'], ['html', { open: 'never', outputFolder: `playwright-report/${RUN}` }]] : [['list']],
  globalSetup: './e2e/support/global-setup.js',
  // Traces only for a test CI retries after a failure: recording every test would cost a third of the run.
  use: { ...common, trace: CI ? 'on-first-retry' : 'off', screenshot: 'only-on-failure', video: 'off' },
  projects: [
    // The journeys: every one at 1440 in Chromium, and those tagged @phone also on an iPhone in WebKit.
    { name: 'chromium', testDir: 'e2e/journeys', use: desktop },
    { name: 'webkit', testDir: 'e2e/journeys', grep: /@phone/, use: { ...devices['iPhone 15'], ...common } },
    // Screenshots and accessibility: Chromium, at 390 and 1440 (each test sets its width).
    { name: 'visual', testDir: 'e2e/visual', use: desktop },
    { name: 'a11y', testDir: 'e2e/a11y', use: desktop },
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
