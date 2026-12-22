// Step 17: the reel's video is not downloaded on the first visit, only once it comes within about a screen, and with
// reduced motion it never plays by itself; the portal loads Editor Mode's files only when Editor Mode opens, once, and
// "Try again" works after a failed load. Every site version is removed before and after each test.
// Step 20: the portal's other screens load on demand ("Opening…", "Try again", never twice, deep links after a reload)
// and while idle once the first screen (Today, from step 23) is drawn; the sign-ups list's refresh keeps unchanged
// rows as the same nodes, with the focus, the search and the words typed in the open sign-up.
import { test, expect, sql, signIn, adminCall, homeReady, unique, registerByApi } from '../support/fixtures.js';
import { openSignUp } from '../support/portal.js';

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
  await expect(video).toHaveAttribute('poster', '/_vercel/image?url=%2Fmedia%2Freel-poster.jpg&w=1280&q=75');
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

test('the portal: Today loads without Editor Mode\'s files; opening it loads each once, in order', async ({ page }) => {
  await signIn(page, 'owner');
  const asked = [];
  // the portal's own requests: Editor Mode's preview frame loads the home page and its files too
  page.on('request', (r) => { if (r.frame() === page.mainFrame()) asked.push(new URL(r.url()).pathname); });
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  for (const f of EDITOR_FILES) expect(count(asked, f), f).toBe(0);
  expect(await page.evaluate(() => typeof window.SCEDITOR)).toBe('undefined');

  await page.getByRole('navigation', { name: 'Portal' }).getByRole('link', { name: 'Editor' }).click();
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Find any text' })).toBeVisible();
  expect(asked.filter((p) => EDITOR_FILES.includes(p))).toEqual(EDITOR_FILES);

  // Away and back: nothing is loaded again.
  await page.getByRole('navigation', { name: 'Portal' }).getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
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

// ------------------------------------------------------------------ step 20: the portal's screens on demand
// From step 23 Today comes with the page, and the Events, Payments and How the site is set up screens (the overview's
// file) and the help come on demand with the others; from step 24 the door screen's three too (its QR decoder, in
// /admin/vendor/, only on its first Scan); from step 26 the message features and the volunteer list.
const SCREEN_FILES = ['/admin/media.js', '/admin/portal-overview.js', '/admin/portal-email.js', '/admin/portal-event.js',
  '/admin/portal-details.js', '/admin/portal-results.js', '/admin/portal-media.js', '/admin/portal-team.js', '/admin/portal-help.js',
  '/admin/door-core.js', '/admin/portal-door.js', '/admin/portal-walkup.js', '/admin/portal-messages.js', '/admin/portal-volunteers.js'];
const SCREENS = [
  ['#events', { name: 'Events', level: 1 }],
  ['#messages', { name: 'Messages', level: 1 }],
  ['#media', { name: 'Photos and video', level: 1 }],
  ['#email', { name: 'Email', level: 1 }],
  ['#team', { name: 'Team', level: 1 }],
  ['#new-event', { name: 'New event', level: 1 }],
  ['#payments', { name: 'Payments', level: 1 }],
  ['#setup', { name: 'How the site is set up', level: 1 }],
  ['#more', { name: 'More', level: 1 }],
];

test('the portal: the other screens\' files come once Today is drawn, each once, and every screen opens', async ({ page }) => {
  await signIn(page, 'owner');
  const asked = [];
  page.on('request', (r) => { if (r.frame() === page.mainFrame()) asked.push(new URL(r.url()).pathname); });
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  const html = await (await page.request.get('/admin/')).text();
  for (const f of SCREEN_FILES) expect(html, f).not.toContain(f);
  expect(html).toContain('/admin/portal-today.js');
  // fetched while idle, after Today's call (Today makes no call to GET overview)
  await expect.poll(() => SCREEN_FILES.filter((f) => !asked.includes(f))).toEqual([]);
  const today = asked.indexOf('/api/admin/today');
  expect(today).toBeGreaterThan(-1);
  for (const f of SCREEN_FILES) expect(asked.indexOf(f), f).toBeGreaterThan(today);
  expect(asked.indexOf('/api/admin/overview')).toBe(-1);

  for (const [hash, heading] of SCREENS) {
    await page.goto('/admin/' + hash);
    await expect(page.getByRole('heading', heading)).toBeVisible();
  }
  await page.goto('/admin/#event/jun15');
  await expect(page.getByRole('searchbox', { name: 'Find a sign-up' })).toBeVisible();
  await page.goto('/admin/#event/jun15/door');
  await expect(page.getByRole('searchbox', { name: 'Find someone' })).toBeFocused();
  for (const f of SCREEN_FILES) expect(count(asked, f), f).toBe(1);
  expect(asked.filter((f) => f.startsWith('/admin/vendor/'))).toEqual([]);
});

test('the portal: a deep link opens its screen after a reload, before Today is ever drawn', async ({ page }) => {
  await signIn(page, 'staff');
  await page.goto('/admin/#event/jun15');
  await expect(page.getByRole('searchbox', { name: 'Find a sign-up' })).toBeVisible();
  const asked = [];
  page.on('request', (r) => { if (r.frame() === page.mainFrame()) asked.push(new URL(r.url()).pathname); });
  await page.reload();
  await expect(page.getByRole('searchbox', { name: 'Find a sign-up' })).toBeVisible();
  await expect(page.getByText('Opening…')).toHaveCount(0);
  // The counts' call to /api/admin/overview is made on every screen but Today, as before; Today is never drawn, nor
  // the Events list.
  await expect(page.locator('[data-screen="today"]')).toBeHidden();
  expect(asked).not.toContain('/api/admin/today');
  expect(await page.locator('[data-bind="needs"]').evaluate((el) => el.childElementCount), 'no row of Today drawn').toBe(0);
  expect(await page.locator('[data-bind="events"]').evaluate((el) => el.childElementCount), 'no event row drawn').toBe(0);
  for (const f of SCREEN_FILES) expect(count(asked, f), f).toBe(1);
});

test('the portal: a screen that could not load says so, and Try again fetches only what failed', async ({ page }) => {
  await signIn(page, 'owner');
  const asked = [];
  page.on('request', (r) => { if (r.frame() === page.mainFrame()) asked.push(new URL(r.url()).pathname); });
  await page.route('**/admin/portal-results.js', (route) => route.abort());
  await page.goto('/admin/#event/jun15');
  await expect(page.getByRole('alert')).toHaveText('This screen could not open. Check the connection and try again.');
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(again).toBeFocused();
  await expect(page.getByRole('searchbox', { name: 'Find a sign-up' })).toBeHidden();

  await page.unroute('**/admin/portal-results.js');
  await again.click();
  await expect(page.getByRole('searchbox', { name: 'Find a sign-up' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('Opening…')).toHaveCount(0);
  // Asked for again (once more when the screen opens, if the first try had already failed by then, and by Try again),
  // but in the page once; every other file only once.
  expect(count(asked, '/admin/portal-results.js')).toBeGreaterThanOrEqual(2);
  expect(await page.locator('script[src*="/admin/portal-results.js"]').count(), 'one script in the page').toBe(1);
  for (const f of SCREEN_FILES.filter((x) => x !== '/admin/portal-results.js')) expect(count(asked, f), f).toBe(1);
});

// ------------------------------------------------------------------ step 20: the sign-ups list keeps its rows
test('the sign-ups list: a refresh redraws only the row that changed, and keeps the focus and the typed words', { tag: '@phone' }, async ({ page, request }) => {
  const u = unique();
  const kept = await registerByApi(request, { event: 'jun15', email: `heron.${u}@example.com`, people: [{ name: `Heron Vale ${u}`, division: 'adult' }] });
  const changed = await registerByApi(request, { event: 'jun15', email: `plover.${u}@example.com`, people: [{ name: `Plover Vale ${u}`, division: 'adult' }] });
  await signIn(page, 'staff');
  await page.goto('/admin/#event/jun15');
  const search = page.getByRole('searchbox', { name: 'Find a sign-up' });
  await expect(search).toBeVisible();

  // Search for both, open one and type in its note, then mark every row's node.
  await openSignUp(page, `Heron Vale ${u}`);
  const note = page.getByRole('textbox', { name: 'Note, optional' }).first();
  await note.fill(`paying at the gate ${u}`);
  await search.fill(`Vale ${u}`);
  await expect(page.locator('[data-bind="ev-list"] [data-reg]')).toHaveCount(2);
  await note.focus();
  await page.evaluate(() => document.querySelectorAll('[data-bind="ev-list"] [data-reg]').forEach((n) => { n.__kept = true; }));

  // Someone else checks the other sign-up in; the list refreshes (as its timer does).
  const detail = await adminCall(page, 'event?slug=jun15');
  const reg = detail.data.registrations.find((r) => r.pass_code === changed.pass_code);
  const res = await adminCall(page, 'checkin', { registration_id: reg.id, entrant_ids: reg.people.map((p) => p.id), checked_in: true });
  expect(res.status).toBe(200);
  await page.evaluate(() => window.SCPORTAL.loadEvent(false));
  await expect(page.getByRole('button', { name: new RegExp(`^✓ Plover Vale ${u}`) })).toBeVisible();

  const rows = await page.evaluate((ids) => {
    const out = {};
    document.querySelectorAll('[data-bind="ev-list"] [data-reg]').forEach((n) => { out[n.getAttribute('data-reg')] = !!n.__kept; });
    return { changed: out[ids.changed], count: Object.keys(out).length };
  }, { changed: reg.id });
  expect(rows).toEqual({ changed: false, count: 2 });
  // the open sign-up is drawn again, with its words and the focus where they were; the search stays
  await expect(note).toHaveValue(`paying at the gate ${u}`);
  await expect(note).toBeFocused();
  await expect(search).toHaveValue(`Vale ${u}`);

  // Closed and unchanged: the same node after another refresh.
  await page.getByRole('button', { name: new RegExp(`^Heron Vale ${u}`) }).click();
  await page.evaluate(() => document.querySelectorAll('[data-bind="ev-list"] [data-reg]').forEach((n) => { n.__kept = true; }));
  await page.evaluate(() => window.SCPORTAL.loadEvent(false));
  await page.waitForLoadState('networkidle');
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-bind="ev-list"] [data-reg]')].every((n) => n.__kept))).toBe(true);
  expect(kept.pass_code).toBeTruthy();
});
