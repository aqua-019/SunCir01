// The 0.6 look (step 28). Portal colours: a person's own set under More, kept on their browser only. Sunrise chosen
// survives a reload, its stylesheet is in before the first paint (the load timings), the public site keeps its own
// colours, and the portal never follows the site's set; a browser that refuses storage gets Dusk. Motion off: the Sun
// button's sheen is not built at all (no animation), as under reduced motion. Every site version is removed before and
// after each test.
import { test, expect, sql, signIn, adminCall } from '../support/fixtures.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(clear);
test.afterEach(clear);

/** The page's ground as the screen shows it, in sRGB (the sets write oklch(), which getComputedStyle keeps). */
const ground = (page) => page.evaluate(() => {
  const c = document.createElement('canvas').getContext('2d');
  c.fillStyle = getComputedStyle(document.body).backgroundColor;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
});
/** The set stylesheets on the page: their paths, in order. */
const setLinks = (page) => page.evaluate(() =>
  [...document.querySelectorAll('link[rel="stylesheet"][href^="/themes/"]')].map((l) => new URL(l.href).pathname));
const more = (page) => page.getByRole('group', { name: 'Portal colours' });

async function openMore(page) {
  await page.goto('/admin/#more');
  await expect(more(page)).toBeVisible();
}

test('portal colours: Sunrise survives a reload, is in before the first paint, and changes nothing on the site', async ({ page }) => {
  await signIn(page, 'owner');
  await openMore(page);
  // Dusk to start with: no set file, the radio on Dusk, the note said.
  expect(await setLinks(page)).toEqual([]);
  await expect(more(page).getByRole('radio', { name: 'Dusk' })).toBeChecked();
  await expect(more(page)).toHaveAccessibleDescription('This changes how the portal looks on this browser only. The site keeps its own colours.');
  await expect(more(page).getByRole('radio', { name: 'Sunrise' }))
    .toHaveAccessibleDescription('Light sand and clay, with the sunset accent: for daytime and bright screens.');
  expect(await ground(page)).toBe('#0F1423');

  // Chosen: at once, with no reload, and nothing sent to the server.
  const calls = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) calls.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await more(page).getByRole('radio', { name: 'Sunrise' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-portal-set', 'sunrise');
  await expect.poll(() => ground(page)).toBe('#F5EFE7');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#F5EFE7');
  expect(await setLinks(page)).toEqual(['/themes/sunrise.css']);
  expect(await page.evaluate(() => localStorage.getItem('sc-portal-set'))).toBe('sunrise');
  expect(calls.filter((c) => !c.startsWith('GET ')), 'nothing about the choice goes to the server').toEqual([]);

  // A reload: the set's file is written where set.js stands, before the portal's own stylesheets, and it has arrived
  // before the first paint, so the portal never paints Dusk first.
  await page.reload();
  await expect(more(page).getByRole('radio', { name: 'Sunrise' })).toBeChecked();
  const order = await page.evaluate(() => [...document.head.querySelectorAll('link[rel="stylesheet"]')].map((l) => new URL(l.href).pathname));
  expect(order.indexOf('/themes/sunrise.css'), 'the set before the portal\'s own stylesheets').toBeLessThan(order.indexOf('/admin/admin.css'));
  // The paint entries are recorded once the frame is shown, which can come a little after the page is ready to use.
  await expect.poll(() => page.evaluate(() => performance.getEntriesByType('paint').length), 'a first paint was recorded').toBeGreaterThan(0);
  const timing = await page.evaluate(() => {
    const css = performance.getEntriesByType('resource').find((e) => new URL(e.name).pathname === '/themes/sunrise.css');
    const paint = performance.getEntriesByName('first-paint')[0] || performance.getEntriesByName('first-contentful-paint')[0];
    return { css: css && css.responseEnd, paint: paint && paint.startTime, blocking: css && css.renderBlockingStatus };
  });
  expect(timing.css, 'the set\'s file was loaded').toBeGreaterThan(0);
  expect(timing.paint, 'a first paint was recorded').toBeGreaterThan(0);
  expect(timing.css, 'the set\'s file arrived before the first paint').toBeLessThanOrEqual(timing.paint);
  if (timing.blocking) expect(timing.blocking).toBe('blocking');
  expect(await ground(page)).toBe('#F5EFE7');

  // The public site keeps its own colours (Dusk here): no set file, its own ground and theme-color.
  for (const path of ['/', '/gallery', '/pay']) {
    await page.goto(path);
    expect(await setLinks(page), path).toEqual([]);
    expect(await ground(page), path).toBe('#0F1423');
    await expect(page.locator('meta[name="theme-color"]'), path).toHaveAttribute('content', '#0F1423');
  }

  // Back to Dusk: the file goes, and so does the choice's colour.
  await openMore(page);
  await more(page).getByRole('radio', { name: 'Dusk' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-portal-set', 'dusk');
  expect(await setLinks(page)).toEqual([]);
  expect(await ground(page)).toBe('#0F1423');
});

test('portal colours: the portal never follows the site\'s set; staff choose their own', async ({ page }) => {
  await signIn(page, 'owner');
  const site = await adminCall(page, 'site');
  const doc = structuredClone(site.data.default);
  doc.theme.id = 'graphite';
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: null });
  expect(saved.status, JSON.stringify(saved.data?.error || {})).toBe(200);
  const pub = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
  expect(pub.status).toBe(200);
  await page.goto('/');
  expect(await setLinks(page)).toEqual(['/themes/graphite.css']);
  // The portal stays in its own: Dusk, with no set file.
  await openMore(page);
  expect(await setLinks(page)).toEqual([]);
  expect(await ground(page)).toBe('#0F1423');

  await page.context().clearCookies();
  await signIn(page, 'staff');
  await openMore(page);
  await more(page).getByRole('radio', { name: 'High contrast' }).check();
  await expect.poll(() => ground(page)).toBe('#000000');
  await page.reload();
  await expect(more(page).getByRole('radio', { name: 'High contrast' })).toBeChecked();
  expect(await setLinks(page)).toEqual(['/themes/high-contrast.css']);
});

test('portal colours: a browser that refuses storage, or holds an unknown set, gets Dusk', async ({ page }) => {
  await signIn(page, 'owner');
  await page.addInitScript(() => localStorage.setItem('sc-portal-set', 'blue-hour'));
  await openMore(page);
  await expect(page.locator('html')).toHaveAttribute('data-portal-set', 'dusk');
  expect(await setLinks(page)).toEqual([]);
  await expect(more(page).getByRole('radio', { name: 'Dusk' })).toBeChecked();

  const refused = await page.context().newPage();
  const errors = [];
  refused.on('pageerror', (e) => errors.push(e.message));
  await refused.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('Refused', 'SecurityError'); } });
  });
  await refused.goto('/admin/#more');
  await expect(more(refused)).toBeVisible();
  await expect(refused.locator('html')).toHaveAttribute('data-portal-set', 'dusk');
  expect(await setLinks(refused)).toEqual([]);
  // Choosing still changes this page; it is only not kept.
  await more(refused).getByRole('radio', { name: 'Graphite' }).check();
  await expect.poll(() => ground(refused)).toBe('#131313');
  expect(errors).toEqual([]);
  await refused.close();
});

test('motion off: the Sun button\'s sheen is never built, as under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const sun = page.locator('.lk-btn.lk-sun:not(:disabled)').first();
  const animations = () => sun.evaluate((el) => el.getAnimations({ subtree: true }).map((a) => a.animationName || a.constructor.name));
  const sheen = () => sun.evaluate((el) => getComputedStyle(el, '::after').content);

  await page.goto('/__test/kit?set=dusk');
  await expect(sun).toBeVisible();
  expect(await animations(), 'motion on: the sheen runs').toContain('lk-sheen');

  await page.goto('/__test/kit?set=dusk&motion=off');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  expect(await animations()).toEqual([]);
  expect(await sheen(), 'no sheen layer at all').toBe('none');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/__test/kit?set=dusk');
  expect(await animations()).toEqual([]);
  expect(await sheen()).toBe('none');
});
