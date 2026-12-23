// Editor Mode's preview frame (step 12) gets data-sc-key marks on every word drawn on the server, so a tap on a word
// opens its field. The marks are attributes only and must not move a pixel: the page drawn for the frame (a frame
// token, opened on its own, where the frame's script stays off) is photographed beside the live page, at both widths,
// and the two pictures must be the same. This compares two pictures taken in the same run, so it needs no baseline.
// From step 46 the frame of the home page also draws the notes to the team, which the live page does not have: they are left
// out of the picture (NOTES), and nothing else is.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, sql, signIn, adminCall, homeReady } from '../support/fixtures.js';
import { NOW, settle } from '../support/views.js';

const STILL = readFileSync(join(import.meta.dirname, 'still.css'), 'utf8');
const NOTES = '.smp,.ph.ghost,[data-sc="evphotos"]:not(:has(.ph:not(.ghost))){display:none!important}';
const clear = () => sql.run('truncate table public.site_versions restart identity;');
test.beforeEach(clear);
test.afterEach(clear);

async function picture(page, url, ready) {
  await page.clock.setFixedTime(NOW);
  await page.goto(url);
  await ready(page);
  await settle(page);
  await page.evaluate(() => { for (const v of document.querySelectorAll('video')) v.controls = false; });
  return page.screenshot({ fullPage: true, style: STILL + NOTES, animations: 'disabled', caret: 'hide', timeout: 20_000 });
}

const PAGES = [
  { page: 'home', path: '/', ready: homeReady },
  { page: 'gallery', path: '/gallery', ready: (p) => p.waitForFunction(() => !document.querySelector('.ld')) },
  // With no pay token after the #, the pay page says the link is not complete.
  { page: 'pay', path: '/pay', ready: (p) => expect(p.getByRole('main')).not.toBeEmpty() },
];

for (const width of [390, 1440]) {
  for (const { page: name, path, ready } of PAGES) {
    test(`the preview's marks change nothing on the ${name} page at ${width}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
      await signIn(page, 'owner');
      const site = await adminCall(page, 'site');
      const saved = await adminCall(page, 'site/draft', { doc: site.data.default, updated_at: null });
      expect((await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at })).status).toBe(200);
      const link = await adminCall(page, 'site/preview-link', { id: saved.data.draft.id, kind: 'frame', page: name });
      expect(link.status).toBe(200);
      const framed = new URL(link.data.url);

      const live = await picture(page, path, ready);
      const marked = await picture(page, framed.pathname + framed.search, ready);
      // The frame's page really is the marked one.
      expect(await page.locator('[data-sc-key]').count()).toBeGreaterThan(name === 'home' ? 50 : 2);
      // The notes are there on the home page, and only in the frame.
      expect(await page.locator('.smp').count() > 0, 'the notes to the team').toBe(name === 'home');
      if (!live.equals(marked)) {
        await info.attach('live.png', { body: live, contentType: 'image/png' });
        await info.attach('frame.png', { body: marked, contentType: 'image/png' });
      }
      expect(live.equals(marked), 'the page drawn for the frame looks exactly like the live page').toBe(true);
    });
  }
}
