// Step 46: the home page as one evening. The ground goes from the afterglow to first light in whatever sections the team
// shows, with no seam between two of them; the lanes are one row that slides sideways on a phone, by touch and by keyboard;
// and the countdown reaches zero and stays there.
import { test, expect, homeReady, signIn, adminCall, sql } from '../support/fixtures.js';

const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.afterEach(clear);

async function publish(page, change) {
  clear();
  await signIn(page, 'owner');
  const site = await adminCall(page, 'site');
  const doc = structuredClone(site.data.default);
  await change(doc, site.data);
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: null });
  expect(saved.status, JSON.stringify(saved.data?.errors || '')).toBe(200);
  expect((await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at })).status).toBe(200);
}

/** The page's own left edge, a pixel wide, from the foot of the hero to the foot of the page, as it is drawn without the
 *  particles: the biggest step in colour from one row to the next, and the colours at both ends. */
async function edge(page) {
  await page.addStyleTag({ content: '#drift,body::before{visibility:hidden!important}.top,.dock,.sc-banner{display:none!important}' });
  const at = await page.evaluate(() => { scrollTo(0, 0); return { y: Math.ceil(document.querySelector('.hero').getBoundingClientRect().bottom + scrollY), h: document.documentElement.scrollHeight }; });
  const shot = await page.screenshot({ fullPage: true, clip: { x: 0, y: at.y + 1, width: 1, height: at.h - at.y - 2 } });
  return page.evaluate(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = 1; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, 1, img.height).data, row = (y) => [d[y * 4], d[y * 4 + 1], d[y * 4 + 2]];
    let most = 0, where = 0;
    for (let y = 1; y < img.height; y++) { const step = Math.max(...row(y).map((v, i) => Math.abs(v - row(y - 1)[i]))); if (step > most) { most = step; where = y; } }
    const probe = (v) => { g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(v); g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    return { most, where, first: row(0), last: row(img.height - 1), eve0: probe('--eve-0'), eve6: probe('--eve-6') };
  }, 'data:image/png;base64,' + shot.toString('base64'));
}
/** Each ground on the page, in order: its own stop, and the stop it blends from. */
const grounds = (page) => page.evaluate(() => [...document.querySelectorAll('.lk-eve')].map((s) => [s.style.getPropertyValue('--eve'), s.style.getPropertyValue('--eve-up')]));
async function oneEvening(page, sections) {
  const all = await grounds(page);
  expect(all).toHaveLength(sections + 1); // and the footer
  expect(all[0][0]).toBe('var(--eve-0)');
  expect(all.at(-1)[0]).toBe('var(--eve-6)');
  for (let i = 1; i < all.length; i++) expect(all[i][1], `ground ${i + 1} starts on the one before it`).toBe(all[i - 1][0]);
  const seen = await edge(page);
  expect(seen.most, `the biggest step from one row to the next, at ${seen.where}`).toBeLessThanOrEqual(3);
  for (const [a, b] of [[seen.first, seen.eve0], [seen.last, seen.eve6]]) for (let i = 0; i < 3; i++) expect(Math.abs(a[i] - b[i])).toBeLessThanOrEqual(2);
}

for (const width of [390, 1440]) {
  test(`the page with three sections goes from the afterglow to first light, with no seam, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await publish(page, (doc) => { for (const s of doc.sections) if (!['hero', 'events', 'faq'].includes(s.type)) s.show = 'none'; });
    await page.goto('/');
    await homeReady(page);
    await oneEvening(page, 2);
  });

  test(`and with every section moved, one hidden and every library section on it, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await publish(page, async (doc) => {
      const media = (await adminCall(page, 'site/media')).data;
      const photo = media.photos[0].id;
      const [hero, ...rest] = doc.sections;
      rest.reverse();
      rest.find((s) => s.type === 'crew').show = 'none';
      const lib = (type, layout, content) => ({ id: `${type.replace(/_/g, '-')}-1`, type, show: 'all', layout, content });
      doc.lists.sponsors = [{ id: 'pier', name: 'Pier Street Coffee', logo: null, link: '', tier: '', from: null, to: null }];
      rest.splice(1, 0, lib('text', 'narrow', { kicker: '', heading: 'A heading', body: 'Some words.' }),
        lib('text_image', 'right', { kicker: '', heading: 'A heading', body: 'Some words.', photo, caption: '' }));
      rest.splice(5, 0, lib('photos', 'three', { kicker: '', heading: 'Photos', photos: media.photos.slice(0, 3).map((p) => p.id), captions: true }),
        lib('video', 'wide', { kicker: '', heading: 'A video', video: media.videos[0].id, words: '' }),
        lib('cta', 'quiet', { heading: 'Race the next sunset', words: '', button: 'Register', target: 'window:signup' }));
      rest.push(lib('sponsors', 'row', { kicker: '', heading: 'With thanks', which: 'all' }), lib('quote', 'large', { quote: 'I am back every month.', who: 'Jordan Reyes', role: '', photo: null }),
        lib('numbers', 'row', { kicker: '', heading: 'So far', numbers: [{ id: 'events', value: '14', label: 'Circuits' }, { id: 'people', value: '412', label: 'People' }] }));
      doc.sections = [hero, ...rest];
    });
    await page.goto('/');
    await homeReady(page);
    await oneEvening(page, await page.locator('main > section').count() - 1);
  });
}

test('@phone the lanes are one row that slides sideways, and every lane\'s button is reached from the keyboard', async ({ page }) => {
  if ((page.viewportSize()?.width ?? 0) > 720) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await homeReady(page);
  const row = page.locator('.lanes'), lanes = row.locator('.lane');
  await row.scrollIntoViewIfNeeded();
  const boxes = await lanes.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: Math.round(r.top), w: r.width }; }));
  expect(new Set(boxes.map((b) => b.y)).size, 'one row').toBe(1);
  expect(boxes[1].x, 'the next one shows at the edge').toBeLessThan(page.viewportSize().width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page itself does not slide').toBe(true);
  await expect(lanes.nth(2)).not.toBeInViewport({ ratio: .5 });

  // Slid along, it comes to rest on a lane.
  await row.evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: 'instant' }));
  await expect(lanes.nth(2)).toBeInViewport({ ratio: .9 });
  await expect(lanes.nth(2)).toContainText('The leader');
  await row.evaluate((el) => el.scrollTo({ left: 0, behavior: 'instant' }));

  // Each button takes the focus in turn, and its lane comes to it.
  const buttons = [lanes.nth(0).getByRole('button', { name: 'Register' }), lanes.nth(1).getByRole('link'), lanes.nth(2).getByRole('link')];
  await buttons[0].focus();
  for (const [i, b] of buttons.entries()) {
    if (i) { if (await page.evaluate(() => /iPhone/.test(navigator.userAgent))) await b.focus(); else await page.keyboard.press('Tab'); } // Safari's Tab skips links unless it is set not to
    await expect(b).toBeFocused();
    await expect(b).toBeInViewport({ ratio: 1 });
  }
});

test('the lanes hold what is theirs: the next event with its places, the four records, the prize and the leader', async ({ page }) => {
  await page.goto('/');
  await homeReady(page);
  const lanes = page.locator('.lanes .lane');
  await expect(lanes.nth(0)).toContainText(/Jun 15\s*4:00 pm\s*\d+ of 60 spots left/i);
  const marks = await page.locator('#marks .rec > b').allTextContents();
  expect(marks).toHaveLength(4);
  for (const m of marks) await expect(lanes.nth(1).locator('dl')).toContainText(m.trim());
  await expect(lanes.nth(2)).toContainText('$100');
  const first = page.locator('[data-sc="results"] table').first().getByRole('rowheader').first();
  await expect(lanes.nth(2).locator('[data-sc="leader"]')).toContainText((await first.innerText()).trim());
});

test('the countdown reaches zero as the event starts, and stays there', async ({ page }) => {
  await page.clock.install({ time: new Date('2030-06-15T19:58:55Z') }); // a minute and five seconds before 4:00 pm in New York
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await homeReady(page);
  const wells = page.locator('.board .b-wells .num');
  await expect(wells.nth(2)).toHaveText(/^0[01]$/);
  await page.clock.runFor(70_000);
  await expect(wells).toHaveText(['00', '00', '00', '00']);
  await page.clock.runFor(5_000);
  await expect(wells).toHaveText(['00', '00', '00', '00']);
  expect(errors).toEqual([]);
});

test('with motion on, the minute turns over and lands on its number, and the seconds only change', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await publish(page, (doc) => { doc.theme.water = false; }); // no WebGL drawn in software here
  await page.clock.install({ time: new Date('2030-06-15T17:20:57Z') });
  await page.goto('/');
  await homeReady(page);
  await page.evaluate(() => { window.__flaps = []; new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => n.tagName === 'I' && window.__flaps.push([...document.querySelectorAll('.b-wells .num')].indexOf(m.target))))).observe(document.querySelector('.b-wells'), { childList: true, subtree: true }); });
  await page.clock.runFor(5_000);
  const wells = page.locator('.board .b-wells .num');
  await expect(wells.nth(2)).toHaveText('38');
  expect([...new Set(await page.evaluate(() => window.__flaps))]).toEqual([2]);
  await expect(wells.nth(2).locator('i')).toHaveCount(0);
});
