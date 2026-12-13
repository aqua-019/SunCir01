// Editor Mode, the look (step 14): Blue Hour chosen and published, then Start Line restored from the history and the
// page exactly as it was; the particle water turned off on a phone (no WebGL context is ever asked for, and sign-up still
// works); the sound turned off (no sound button, and no AudioContext is ever made); and motion turned off (the reveals do
// not run, even for a visitor whose system allows motion). Every site version is removed before and after each test.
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
/** The theme's stylesheet link, if any, and whether it is the last thing in <head>. */
const themeLink = (page) => page.evaluate(() => {
  const links = [...document.querySelectorAll('link[rel="stylesheet"][href^="/themes/"]')];
  return { hrefs: links.map((l) => l.getAttribute('href')), last: links.length ? document.head.lastElementChild === links[0] : null };
});
const pageBg = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('the owner chooses Blue Hour and publishes it; restoring the version before it brings Start Line back exactly', async ({ page }) => {
  await signIn(page, 'owner');
  await publishDoc(page);
  const before = { home: await drawn(page, '/'), gallery: await drawn(page, '/gallery'), pay: await drawn(page, '/pay') };
  expect(before.home).not.toContain('/themes/');

  await openEditor(page, 'look');
  const themes = page.getByRole('radiogroup', { name: 'Theme' });
  await expect(themes.getByRole('radio')).toHaveCount(4);
  await expect(themes.getByRole('radio', { name: 'Start Line Now on the site' })).toBeChecked();
  await themes.getByRole('radio', { name: 'Blue Hour', exact: true }).check();
  await expect(said(page, 'Theme: Blue Hour')).toBeAttached();
  await expect(themes.getByRole('radio', { name: 'Blue Hour', exact: true })).toBeFocused();
  await saved(page);
  // The preview reloads in the chosen theme.
  await expect(preview(page).locator('link[href="/themes/blue-hour.css"]')).toBeAttached();
  await bar(page).getByRole('button', { name: '1 change' }).click();
  await expect(page.getByRole('dialog').getByText('Theme: Start Line → Blue Hour')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await publishNow(page);

  for (const path of ['/', '/gallery', '/pay']) {
    await page.goto(path);
    expect(await themeLink(page), path).toEqual({ hrefs: ['/themes/blue-hour.css'], last: true });
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#120F24');
    expect(await pageBg(page), path).toBe('rgb(18, 15, 36)');
  }
  await openEditor(page, 'look');
  await expect(page.getByRole('radio', { name: 'Blue Hour Now on the site' })).toBeChecked();

  await openEditor(page, 'history');
  await page.getByRole('button', { name: 'Restore version 1' }).click();
  await expect(page.getByText('Version 1 is now the draft. Publish it to put it back on the site.')).toBeVisible();
  await publishNow(page);
  expect(await drawn(page, '/')).toBe(before.home);
  expect(await drawn(page, '/gallery')).toBe(before.gallery);
  expect(await drawn(page, '/pay')).toBe(before.pay);
  await page.goto('/');
  await homeReady(page);
  expect(await themeLink(page)).toEqual({ hrefs: [], last: null });
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0E121B');
  expect(await pageBg(page)).toBe('rgb(14, 18, 27)');
});

test('@phone the particle water turned off on a phone: no WebGL context is ever asked for, and sign-up still works', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'owner');
  await publishDoc(page);
  await openEditor(page, 'look');
  const water = page.getByRole('switch', { name: 'Particle water' });
  await expect(water).toBeChecked();
  await expect(page.getByText('Off: the top shows a still painted sunset. Lighter on phones.')).toBeVisible();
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

  const u = unique();
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  await fillSignUp(page, { people: [{ name: `Wren Calder ${u}` }], email: `wren.${u}@example.com` });
  const code = await submitSignUp(page);
  expect(code).toMatch(/^SC-/);
  const kinds = await page.evaluate(() => window.__contexts);
  expect(kinds.filter((k) => /webgl/i.test(k))).toEqual([]);
  expect(errors).toEqual([]);
});

test('the sound turned off: no sound button or volume, no AudioContext is ever made, and the drone line stays', async ({ page }) => {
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
  await expect(reel.locator('[data-sc="drone"]')).toBeVisible();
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
