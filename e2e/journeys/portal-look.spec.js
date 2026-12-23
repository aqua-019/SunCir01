// Editor Mode, the look (step 14; from step 28 the colour sets): Graphite chosen and published, its stylesheet last in
// <head> on all three pages; then Dusk restored from the history, with no link and the page exactly as it was; and
// Dusk chosen again in Colours, which puts the link away. The particle water turned off on a phone (no WebGL context is ever asked for, and sign-up still
// works); the sound turned off (no sound button, and no AudioContext is ever made); and motion turned off (the reveals do
// not run, even for a visitor whose system allows motion). From step 35: Editor Mode stays in the person's portal colours
// while its preview reloads in the set chosen in Look. Every site version is removed before and after each test.
import { test, expect, sql, signIn, adminCall, unique, homeReady } from '../support/fixtures.js';
import { eventCard, fillSignUp, submitSignUp } from '../support/site.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(clear);
test.afterEach(clear);

/** A version made from the default document (changed by `change`), saved and published through the API. */
async function publishDoc(page, change) {
  const site = await adminCall(page, 'site');
  const doc = structuredClone(site.data.default);
  if (change) change(doc);
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: null });
  expect(saved.status, JSON.stringify(saved.data?.error || {})).toBe(200);
  const pub = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
  expect(pub.status).toBe(200);
  return doc;
}
const bar = (page) => page.getByRole('region', { name: 'Save and publish' });
async function openEditor(page, sub = '') {
  await page.goto(`/admin/#editor${sub ? `/${sub}` : ''}`);
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(bar(page).getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
}
const preview = (page) => page.getByTitle(/^Preview of the site/).contentFrame();
async function saved(page) {
  await expect(bar(page).getByRole('status')).toHaveText(/^Saved \d/);
}
async function publishNow(page) {
  await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publish' }).getByRole('button', { name: 'Publish now' }).click();
  await expect(page.getByText(/Version \d+ is live/).first()).toBeVisible();
}
const said = (page, text) => page.getByRole('status').filter({ hasText: new RegExp(`^${text}`) });
/** A page as the server draws it, without the version number it carries (its meta, and from step 15 the home page's
 *  `#sc-site` block, which ends with it). */
async function drawn(page, path) {
  const r = await page.request.get(path);
  expect(r.status()).toBe(200);
  return (await r.text()).replace(/<meta name="sc-version" content="\d+">/, '').replace(/,"version":\d+\}<\/script>/, '}</script>');
}
/** The colour set's stylesheet link, if any, and whether it is the last thing in <head>. */
const themeLink = (page) => page.evaluate(() => {
  const links = [...document.querySelectorAll('link[rel="stylesheet"][href^="/themes/"]')];
  return { hrefs: links.map((l) => l.getAttribute('href')), last: links.length ? document.head.lastElementChild === links[0] : null };
});
/** The page's ground as the screen shows it, in sRGB: the sets write their colours as oklch(), which getComputedStyle
 *  keeps, so the colour is painted on a canvas and read back. */
const pageBg = (page) => page.evaluate(() => {
  const c = document.createElement('canvas').getContext('2d');
  c.fillStyle = getComputedStyle(document.body).backgroundColor;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
});
// Each set's ground: its theme-color, and the page's background (lib/site/themes.js). The home page's is the evening's first
// stop (step 46).
const GROUND = { dusk: { hex: '#0F1423', rgb: 'rgb(15, 20, 35)' }, graphite: { hex: '#131313', rgb: 'rgb(19, 19, 19)' } };
const EVENING = { dusk: { hex: '#3F213C', rgb: 'rgb(63, 33, 60)' }, graphite: { hex: '#2B221F', rgb: 'rgb(43, 34, 31)' } };
const groundOf = (path, set) => (path === '/' ? EVENING : GROUND)[set];
const PATHS = ['/', '/gallery', '/pay'];
async function inDusk(page) {
  for (const path of PATHS) {
    await page.goto(path);
    if (path === '/') await homeReady(page);
    expect(await themeLink(page), path).toEqual({ hrefs: [], last: null });
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', groundOf(path, 'dusk').hex);
    expect(await pageBg(page), path).toBe(groundOf(path, 'dusk').rgb);
  }
}

test('the owner chooses Graphite and publishes it: the three pages load it; restoring the version before brings Dusk back exactly', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDoc(page);
  const before = { home: await drawn(page, '/'), gallery: await drawn(page, '/gallery'), pay: await drawn(page, '/pay') };
  expect(before.home).not.toContain('/themes/');

  await openEditor(page, 'look');
  const sets = page.getByRole('radiogroup', { name: 'Colours' });
  await expect(sets.getByRole('radio')).toHaveCount(4);
  await expect(sets.getByRole('radio', { name: 'Dusk Live' })).toBeChecked();
  for (const name of ['Graphite', 'Sunrise', 'High contrast']) await expect(sets.getByRole('radio', { name, exact: true })).not.toBeChecked();
  await sets.getByRole('radio', { name: 'Graphite', exact: true }).check();
  await expect(said(page, 'Colours: Graphite')).toBeAttached();
  await expect(sets.getByRole('radio', { name: 'Graphite', exact: true })).toBeFocused();
  await saved(page);
  // The preview reloads in the chosen set.
  await expect(preview(page).locator('link[href="/themes/graphite.css"]')).toBeAttached();
  await bar(page).getByRole('button', { name: '1 change' }).click();
  await expect(page.getByRole('dialog').getByText('Colours: Dusk → Graphite')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await publishNow(page);

  for (const path of PATHS) {
    await page.goto(path);
    expect(await themeLink(page), path).toEqual({ hrefs: ['/themes/graphite.css'], last: true });
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', groundOf(path, 'graphite').hex);
    expect(await pageBg(page), path).toBe(groundOf(path, 'graphite').rgb);
  }
  await openEditor(page, 'look');
  await expect(page.getByRole('radio', { name: 'Graphite Live' })).toBeChecked();

  await openEditor(page, 'history');
  await page.getByRole('button', { name: 'Restore version 1' }).click();
  await expect(page.getByText('Version 1 is now the draft. Publish it to put it back on the site.')).toBeVisible();
  await publishNow(page);
  expect(await drawn(page, '/')).toBe(before.home);
  expect(await drawn(page, '/gallery')).toBe(before.gallery);
  expect(await drawn(page, '/pay')).toBe(before.pay);
  await inDusk(page);
});

test('the owner chooses Graphite, publishes, then chooses Dusk in Colours and publishes: the link is gone from all three pages', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDoc(page, (doc) => { doc.theme.id = 'graphite'; });
  await page.goto('/gallery');
  expect(await themeLink(page)).toEqual({ hrefs: ['/themes/graphite.css'], last: true });

  await openEditor(page, 'look');
  const sets = page.getByRole('radiogroup', { name: 'Colours' });
  await expect(sets.getByRole('radio', { name: 'Graphite Live' })).toBeChecked();
  await sets.getByRole('radio', { name: 'Dusk', exact: true }).check();
  await expect(said(page, 'Colours: Dusk')).toBeAttached();
  await saved(page);
  await expect(preview(page).locator('link[href^="/themes/"]')).toHaveCount(0);
  await publishNow(page);
  await inDusk(page);
});

// Step 35: Editor Mode is drawn in the person's own portal colours (Sunrise here, kept on this browser) and its preview
// in the site's. Choosing Graphite in Look reloads the frame in Graphite; Editor Mode stays in Sunrise.
test('Editor Mode keeps the portal\'s colours while its preview shows the site\'s: Graphite chosen, Editor Mode still Sunrise', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('sc-portal-set', 'sunrise'); } catch { /* Dusk */ } });
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'look');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-portal-set', 'sunrise');
  const frame = preview(page);
  await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(frame.locator('link[href^="/themes/"]')).toHaveCount(0);
  const portalGround = await pageBg(page);
  expect(portalGround).not.toBe(GROUND.dusk.rgb);

  await page.getByRole('radiogroup', { name: 'Colours' }).getByRole('radio', { name: 'Graphite', exact: true }).check();
  await saved(page);
  await expect(frame.locator('link[href="/themes/graphite.css"]')).toBeAttached();
  await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await frame.locator('body').evaluate((body) => {
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = getComputedStyle(body).backgroundColor;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
    return `rgb(${r}, ${g}, ${b})`;
  })).toBe(EVENING.graphite.rgb);
  // Editor Mode itself: still Sunrise, with no Graphite stylesheet of its own.
  await expect(html).toHaveAttribute('data-portal-set', 'sunrise');
  await expect(page.locator('head link[href*="/themes/graphite.css"]')).toHaveCount(0);
  await expect(page.locator('head link[href*="/themes/sunrise.css"]')).toHaveCount(1);
  expect(await pageBg(page)).toBe(portalGround);
});

test('@phone the particle water turned off on a phone: no WebGL context is ever asked for, and sign-up still works', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'look');
  const water = page.getByRole('switch', { name: 'Particle water' });
  await expect(water).toBeChecked();
  await expect(page.getByText('Off: the top shows a still painted sunset, and no particles are behind the pages. Lighter on phones.')).toBeVisible();
  await water.uncheck();
  await expect(said(page, 'Particle water: off')).toBeAttached();
  await saved(page);
  await publishNow(page);

  // Every getContext call the page makes, by the kind of context asked for.
  await page.addInitScript(() => {
    window.__contexts = [];
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { window.__contexts.push(String(kind)); return get.call(this, kind, ...rest); };
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await homeReady(page);
  await expect(page.locator('script[src="shore.js"], script[src="/shore.js"]')).toHaveCount(0);
  await expect(page.locator('#sea')).toHaveCount(0);
  await expect(page.locator('#meter')).toHaveCount(0);
  // The painted sky, sun and sea stay.
  await expect(page.locator('.hero .sun')).toBeVisible();
  await expect(page.locator('.hero .sea-mask')).toBeAttached();
  expect(await page.evaluate(() => typeof window.SCShore)).toBe('undefined');
  // Step 45: nor any particle behind the pages, moving or still, on this page or the other two.
  const ground = () => page.evaluate(() => ({ water: document.documentElement.dataset.water, picture: getComputedStyle(document.body, '::before').display, shore: typeof window.SCShore, canvas: document.querySelectorAll('#drift').length }));
  const NOTHING = { water: 'off', picture: 'none', shore: 'undefined', canvas: 0 };
  expect(await ground()).toEqual(NOTHING);
  for (const path of ['/gallery', '/pay']) {
    await page.goto(path);
    expect(await ground(), path).toEqual(NOTHING);
  }
  await page.goto('/');
  await homeReady(page);

  const u = unique();
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  await fillSignUp(page, { people: [{ name: `Wren Calder ${u}` }], email: `wren.${u}@example.com` });
  const code = await submitSignUp(page);
  expect(code).toMatch(/^SC-/);
  const kinds = await page.evaluate(() => window.__contexts);
  expect(kinds.filter((k) => /webgl/i.test(k))).toEqual([]);
  expect(errors).toEqual([]);
});

test('the sound turned off: no sound button or volume, no AudioContext is ever made', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'look');
  await expect(page.getByText(/^Off: the sound player is not shown, and no sound can start\./)).toBeVisible();
  await page.getByRole('switch', { name: 'Sound' }).uncheck();
  await expect(said(page, 'Sound: off')).toBeAttached();
  await saved(page);
  await expect(preview(page).locator('[data-sc-sound]')).toHaveCount(0);
  // The reel's own group says why its player's words are not on the page.
  await openEditor(page, 'section-reel');
  await expect(page.getByText(/^Sound is off: the sound player is not shown\./)).toBeVisible();
  await publishNow(page);

  await page.addInitScript(() => {
    window.__audio = 0;
    for (const name of ['AudioContext', 'webkitAudioContext']) {
      const Real = window[name];
      if (!Real) continue;
      window[name] = class extends Real { constructor(...a) { super(...a); window.__audio += 1; } };
    }
  });
  await page.goto('/');
  await homeReady(page);
  const reel = page.locator('#reel');
  await reel.scrollIntoViewIfNeeded();
  await expect(reel.getByRole('button', { name: /the set$/ })).toHaveCount(0);
  await expect(reel.getByRole('slider', { name: 'Volume' })).toHaveCount(0);
  await expect(reel.getByRole('heading', { name: 'The start-line set' })).toHaveCount(0);
  await expect(page.locator('[data-sc-sound], [data-sc-vol], .wavebars')).toHaveCount(0);
  await expect(reel.locator('[data-sc="reel"] video')).toBeAttached();
  await expect(reel.locator('[data-sc="drone"]')).toBeHidden(); // no drone recap is chosen (step 46)
  await page.mouse.wheel(0, 4000);
  await page.keyboard.press('End');
  expect(await page.evaluate(() => window.__audio)).toBe(0);
});

test('motion turned off: the reveals do not run, even for a visitor whose system allows motion', async ({ page }) => {
  await signIn(page, 'owner');
  // The water is off in both, so the page does not draw WebGL in software on the test machine.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await publishDoc(page, (doc) => { doc.theme.water = false; });
  await page.goto('/');
  await homeReady(page);
  expect(await page.evaluate(() => document.documentElement.classList.contains('rv')), 'motion on: the reveals arm').toBe(true);
  expect(await page.locator('html').getAttribute('data-motion')).toBeNull();

  await publishDoc(page, (doc) => { doc.theme.water = false; doc.theme.motion = false; });
  await page.goto('/');
  await homeReady(page);
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  expect(await page.evaluate(() => document.documentElement.classList.contains('rv'))).toBe(false);
  expect(await page.evaluate(() => window.SCSITE.reduced())).toBe(true);
  // A section far below the top is there in full, with nothing to fade in.
  const low = page.locator('#crew [data-rv]').first();
  await low.scrollIntoViewIfNeeded();
  expect(await low.evaluate((el) => [getComputedStyle(el).opacity, getComputedStyle(el).transform])).toEqual(['1', 'none']);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
  // Through the Editor it reads as one line.
  await openEditor(page, 'look');
  await expect(page.getByRole('switch', { name: 'Motion' })).not.toBeChecked();
  await expect(page.getByText('Off: nothing moves or fades in, for everyone.')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Particle water' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Sound' })).toBeChecked();
});
