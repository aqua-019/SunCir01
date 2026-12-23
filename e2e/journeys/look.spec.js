// The 0.6 look (step 28). Portal colours: a person's own set under More, kept on their browser only. Sunrise chosen
// survives a reload, its stylesheet is in before the first paint (the load timings), the public site keeps its own
// colours, and the portal never follows the site's set; a browser that refuses storage gets Dusk. Motion off: the Sun
// button's sheen is not built at all (no animation), as under reduced motion. Reduced transparency (step 36): nothing
// blurs, and glass is at its 92% tint. Every site version is removed before and after each test.
import { test, expect, sql, signIn, adminCall, homeReady } from '../support/fixtures.js';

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

  // The public site keeps its own colours (Dusk here): no set file, its own ground and theme-color. The home page's is the
  // evening's first stop (step 46).
  for (const [path, own] of [['/', '#3F213C'], ['/gallery', '#0F1423'], ['/pay', '#0F1423']]) {
    await page.goto(path);
    expect(await setLinks(page), path).toEqual([]);
    expect(await ground(page), path).toBe(own);
    await expect(page.locator('meta[name="theme-color"]'), path).toHaveAttribute('content', own);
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

// Reduced transparency (step 36; docs/design/0.6/tokens.md, "No support, or reduced transparency"). Playwright's
// emulateMedia has no setting for it, so Chromium is asked through its DevTools protocol, with reduced motion sent
// again beside it. The session stays open: an emulation ends with the session that asked for it.
async function transparency(page, client, value) {
  await client.send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-reduced-motion', value: 'reduce' },
    { name: 'prefers-reduced-transparency', value },
  ] });
  await expect.poll(() => page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches)).toBe(value === 'reduce');
}
/** Everything on the page that blurs what is behind it, shown or not, and the curtain of each open window. */
const blurring = (page) => page.evaluate(() => {
  const name = (el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + [...el.classList].map((c) => `.${c}`).join('');
  const found = new Set();
  for (const el of document.querySelectorAll('*')) {
    if (getComputedStyle(el).backdropFilter !== 'none') found.add(name(el));
  }
  for (const el of document.querySelectorAll('dialog[open]')) {
    if (getComputedStyle(el, '::backdrop').backdropFilter !== 'none') found.add(`${name(el)}::backdrop`);
  }
  return [...found].sort();
});

test('reduced transparency: nothing blurs and glass goes to its 92% tint, on the home page and in the portal', async ({ page }) => {
  const client = await page.context().newCDPSession(page);

  // The home page as a phone shows it: the hero's card blurs. Its menu open: the curtain blurs, and the card, which is
  // behind it, is solid (step 44).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await homeReady(page);
  const card = (names) => names.some((n) => /\.board(\.|$)/.test(n));
  expect(card(await blurring(page)), 'the hero\'s card blurs when nothing is asked').toBe(true);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
  const home = await blurring(page);
  expect(home, 'the menu\'s curtain blurs when nothing is asked').toContain('dialog#sc-menu.sc-menu.lk-curtain::backdrop');
  expect(card(home), 'the hero\'s card, behind the menu').toBe(false);
  expect(await page.locator('.board').evaluate((el) => getComputedStyle(el).backgroundColor), 'solid behind the menu').toBe('rgba(30, 38, 58, 0.92)');

  await transparency(page, client, 'reduce');
  expect(await blurring(page), 'the home page under reduced transparency').toEqual([]);
  // Dusk's glass at 92%, and the curtain at 92% of the well.
  expect(await page.locator('.board').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(30, 38, 58, 0.92)');
  expect(await page.locator('#sc-menu').evaluate((el) => getComputedStyle(el, '::backdrop').backgroundColor)).toMatch(/\/ 0\.92\)$/);

  // The portal, on Today. A window's header, the Undo toast, the door's toast and Editor Mode's two bars are only there
  // now and then, so each is stood in for by an element of its class: the portal's stylesheets are all on this page.
  await transparency(page, client, 'no-preference');
  await signIn(page, 'owner');
  await page.goto('/admin/#today');
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  const STAND_INS = ['lk-head', 'lk-toast', 'lk-dock'];
  await page.evaluate((names) => {
    for (const n of names) document.body.append(Object.assign(document.createElement('div'), { className: n }));
  }, STAND_INS);
  const portal = await blurring(page);
  expect(portal.some((n) => n.startsWith('p.status.')), 'the note at the foot, a kit toast, blurs when nothing is asked').toBe(true);
  for (const n of STAND_INS.map((c) => `div.${c}`)) expect(portal, `${n} blurs when nothing is asked`).toContain(n);
  expect(portal.some((n) => /^button\S*\.lk-clear/.test(n)), 'Refresh, the kit\'s Clear glass, blurs when nothing is asked').toBe(true);

  await transparency(page, client, 'reduce');
  expect(await blurring(page), 'the portal under reduced transparency').toEqual([]);
  expect(await page.locator('div.lk-head').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(30, 38, 58, 0.92)');
});
