// Step 17: the reel's video is not downloaded on the first visit, only once it comes within about a screen, and with
// reduced motion it never plays by itself; the portal loads Editor Mode's files only when Editor Mode opens, once, and
// "Try again" works after a failed load. Every site version is removed before and after each test.
import { test, expect, sql, signIn, adminCall, homeReady } from '../support/fixtures.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(clear);
test.afterEach(clear);

// Counts calls to play() on any video, from before the page's own scripts run.
const countPlays = () => {
  window.__plays = 0;
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.__plays++; return play.call(this); };
};

async function publishDoc(page, fn) {
  const site = await adminCall(page, 'site');
  const doc = structuredClone(site.data.published?.doc ?? site.data.default);
  fn(doc);
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: site.data.draft?.updated_at ?? null });
  expect(saved.status, JSON.stringify(saved.data?.error ?? null)).toBe(200);
  const pub = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
  expect(pub.status).toBe(200);
}

/** The home page with the reel far below, and every address the page asked for. */
async function openHome(page) {
  const asked = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.addInitScript(countPlays);
  await page.goto('/');
  await homeReady(page);
  const video = page.locator('#reel [data-sc="reel"] video');
  await expect(video).toHaveAttribute('data-src', '/media/reel.mp4');
  await expect(video).toHaveAttribute('poster', '/media/reel-poster.jpg');
  return { asked, video };
}

test('the reel: no src until it comes near, then it plays on view as before', async ({ page }) => {
  await signIn(page, 'owner');
  // The particle water is off, so the page does not draw WebGL in software on the test machine.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await publishDoc(page, (doc) => { doc.theme.water = false; });
  const { asked, video } = await openHome(page);
  await page.waitForLoadState('networkidle');
  expect(await video.getAttribute('src')).toBeNull();
  expect(asked.filter((p) => p.endsWith('.mp4')), 'no video on the first load').toEqual([]);

  await page.locator('#reel').scrollIntoViewIfNeeded();
  await expect(video).toHaveAttribute('src', '/media/reel.mp4');
  await expect(video).not.toHaveAttribute('data-src', /./);
  await expect.poll(() => page.evaluate(() => window.__plays)).toBeGreaterThan(0);
});

test('the reel with reduced motion: the same src when near, and it never plays by itself', async ({ page }) => {
  const { asked, video } = await openHome(page);
  await page.waitForLoadState('networkidle');
  expect(await video.getAttribute('src')).toBeNull();
  expect(asked.filter((p) => p.endsWith('.mp4'))).toEqual([]);
  await page.locator('#reel').scrollIntoViewIfNeeded();
  await expect(video).toHaveAttribute('src', '/media/reel.mp4');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__plays)).toBe(0);
  expect(await video.evaluate((v) => v.paused && !v.autoplay)).toBe(true);
});

const EDITOR_FILES = ['/site.js', '/admin/editor-core.js', '/admin/editor-tools.js', '/admin/editor-layout.js', '/admin/editor-forms.js', '/admin/help.js', '/admin/editor-help.js', '/admin/editor-fields.js', '/admin/editor-preview.js', '/admin/editor-sheets.js', '/admin/editor.js'];
const count = (asked, file) => asked.filter((p) => p === file).length;

test('the portal: the overview loads without Editor Mode\'s files; opening it loads each once, in order', async ({ page }) => {
  await signIn(page, 'owner');
  const asked = [];
  // the portal's own requests: Editor Mode's preview frame loads the home page and its files too
  page.on('request', (r) => { if (r.frame() === page.mainFrame()) asked.push(new URL(r.url()).pathname); });
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  for (const f of EDITOR_FILES) expect(count(asked, f), f).toBe(0);
  expect(await page.evaluate(() => typeof window.SCEDITOR)).toBe('undefined');

  await page.getByRole('navigation', { name: 'Portal' }).getByRole('link', { name: 'Editor' }).click();
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Find any text' })).toBeVisible();
  expect(asked.filter((p) => EDITOR_FILES.includes(p))).toEqual(EDITOR_FILES);

  // Away and back: nothing is loaded again.
  await page.getByRole('navigation', { name: 'Portal' }).getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible();
  await page.getByRole('navigation', { name: 'Portal' }).getByRole('link', { name: 'Editor' }).click();
  await expect(page.getByRole('searchbox', { name: 'Find any text' })).toBeVisible();
  for (const f of EDITOR_FILES) expect(count(asked, f), f).toBe(1);

  // A reload on an Editor Mode address opens it again.
  await page.goto('/admin/#editor/history');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Find any text' })).toBeVisible();
});

test('the portal: a failed load says so, and Try again opens Editor Mode', async ({ page }) => {
  await signIn(page, 'owner');
  const asked = [];
  page.on('request', (r) => { if (r.frame() === page.mainFrame()) asked.push(new URL(r.url()).pathname); });
  await page.route('**/admin/editor-forms.js', (route) => route.abort());
  await page.goto('/admin/#editor');
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('Editor Mode could not open. Check the connection and try again.');
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(again).toBeFocused();
  await expect(page.getByRole('searchbox', { name: 'Find any text' })).toHaveCount(0);

  await page.unroute('**/admin/editor-forms.js');
  await again.click();
  await expect(page.getByRole('searchbox', { name: 'Find any text' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  // the files before the one that failed are not fetched again
  expect(count(asked, '/site.js')).toBe(1);
  expect(count(asked, '/admin/editor-core.js')).toBe(1);
  expect(count(asked, '/admin/editor-layout.js')).toBe(1);
  expect(count(asked, '/admin/editor-forms.js')).toBe(2);
  expect(count(asked, '/admin/editor.js')).toBe(2);
});
