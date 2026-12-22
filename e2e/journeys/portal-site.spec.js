// The site document (step 11), through the portal's API: a draft with a new hero line is saved and published, the page
// shows it, an older version is restored and published again; words are always text; and with the database stopped
// the page is drawn from the default document and says sign-up is unavailable. Every site version is removed before
// and after each test, so the journeys and screenshots that follow see the default document, as before.
import { test, expect, sql, signIn, adminCall, unique, homeReady } from '../support/fixtures.js';

const clear = () => sql.run('delete from public.site_versions;');
test.beforeEach(clear);
test.afterEach(clear);

const hero = (page) => page.getByRole('heading', { level: 1 });

/** Saves doc as the draft (there must be none, or pass the draft's updated_at) and publishes it. Answers the publish. */
async function publish(page, doc, updatedAt = null) {
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: updatedAt });
  expect(saved.status, JSON.stringify(saved.data?.errors || saved.data?.error)).toBe(200);
  const pub = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
  expect(pub.status).toBe(200);
  return { saved: saved.data.draft, published: pub.data };
}

test('a new hero line is saved, published and shown; an older version is restored and published again', async ({ page }) => {
  await signIn(page, 'staff');
  const site = await adminCall(page, 'site');
  expect(site.status).toBe(200);
  expect(site.data.published).toBeNull();
  expect(site.data.publish_here).toBe(true);
  const original = site.data.default;
  await page.goto('/');
  await homeReady(page);
  await expect(hero(page)).toHaveText('Four challenges. One sunset.');

  // Version 1: the default document as it is. Version 2: a new hero line.
  const one = await publish(page, original);
  const line = `Run the shore before dark ${unique()}`;
  const doc = structuredClone(original);
  doc.words['hero.title'] = line;
  const two = await publish(page, doc);
  expect(two.published.previous).toBe(one.saved.number);
  // Nothing here can clear Vercel's CDN, and the answer says so; the publish stands.
  expect(two.published.cache).toBe('not_cleared');

  await page.goto('/');
  await homeReady(page);
  await expect(hero(page)).toHaveText(line);
  // The words are in the page as sent, before any script runs.
  const source = await (await page.request.get('/')).text();
  expect(source).toContain(`<h1>${line}</h1>`);

  // Restore version 1 and publish it: the hero is the default again.
  const restored = await adminCall(page, 'site/restore', { id: one.saved.id });
  expect(restored.status).toBe(200);
  expect(restored.data.draft.based_on).toBe(one.saved.id);
  const again = await adminCall(page, 'site/publish', { id: restored.data.draft.id, updated_at: restored.data.draft.updated_at });
  expect(again.status).toBe(200);
  await page.reload();
  await homeReady(page);
  await expect(hero(page)).toHaveText('Four challenges. One sunset.');
  const versions = (await adminCall(page, 'site')).data.versions;
  expect(versions.map((v) => v.status)).toEqual(['published', 'archived', 'archived']);
});

test('a word with markup in it shows as typed, and a javascript: link is refused', async ({ page }) => {
  await signIn(page, 'owner');
  const doc = (await adminCall(page, 'site')).data.default;
  doc.words['hero.title'] = 'Beat the <b>clock</b> <script>alert(1)</script>';
  doc.words['header.logo.label'] = 'Home" onmouseover="alert(1)';
  await publish(page, doc);
  let dialogs = 0;
  page.on('dialog', (d) => { dialogs++; d.dismiss(); });
  await page.goto('/');
  await homeReady(page);
  await expect(hero(page)).toHaveText('Beat the <b>clock</b> <script>alert(1)</script>');
  await expect(hero(page).locator('b, script')).toHaveCount(0);
  const logo = page.getByRole('link', { name: 'Home" onmouseover="alert(1)' });
  await expect(logo).toBeVisible();
  await logo.hover();
  expect(await logo.getAttribute('onmouseover')).toBeNull();
  expect(dialogs).toBe(0);

  const bad = (await adminCall(page, 'site')).data.default;
  bad.nav.links[0].target = 'javascript:alert(1)';
  const draft = await adminCall(page, 'site/draft', { doc: bad, updated_at: null });
  expect(draft.status).toBe(400);
  expect(draft.data.error.code).toBe('invalid_document');
  expect(draft.data.errors.map((e) => e.path)).toContain('/nav/links/0/target');
});

test('with the database stopped the page is drawn from the default document and says sign-up is unavailable', async ({ page, settings }) => {
  // A published version with another hero line, which the page cannot read while the database is stopped.
  await signIn(page, 'owner');
  const doc = (await adminCall(page, 'site')).data.default;
  doc.words['hero.title'] = 'Not readable now';
  await publish(page, doc);

  await settings({ database: false });
  // data.js holds Dec 19, 2026 and Apr 10, 2027: the page's clock is set before both, so neither has gone by.
  await page.clock.setFixedTime(new Date('2026-12-01T12:00:00-05:00'));
  const res = await page.goto('/');
  expect(res.status()).toBe(200);
  // The fallback is cached for a minute only, so the published version is back soon after the database is.
  expect(res.headers()['vercel-cdn-cache-control']).toBe('public, max-age=60');
  await homeReady(page);
  await expect(hero(page)).toHaveText('Four challenges. One sunset.');
  await expect(page.getByText('Sign-up is unavailable right now. Please try again later.').first()).toBeVisible();
  await expect(page.getByText(/\d+ (of \d+|spots) left/)).toHaveCount(0);

  await settings({ database: true });
  await page.goto('/');
  await homeReady(page);
  await expect(hero(page)).toHaveText('Not readable now');
});
