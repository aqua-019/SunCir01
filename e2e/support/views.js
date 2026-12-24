// Every page and window the screenshots (e2e/visual) and the accessibility checks (e2e/a11y) look at, brought to the
// same state the same way. Each view's open() leaves the page ready and answers what to look at:
//   { target }  a locator to photograph alone (a window, or the section an inline form opens in), or none for the
//               whole page, full length;
//   { scope }   the CSS selector of that window or section, for the accessibility scan (none: the whole page);
//   { mask }    locators covered in screenshots (times from the real clock). The particle water is hidden in every
//               screenshot by e2e/visual/screens.spec.js, since it sits behind the hero's text.
//   { exclude } a CSS selector the accessibility scan leaves out (Editor Mode's preview frame: the public page in it
//               is checked as itself);
//   { screen }  true to photograph the screen as it is shown rather than the page full length (Editor Mode: its panes
//               and its bar are sized to the screen);
//   { done }    what to put back afterwards.
// Views marked portal are taken at 390 only; the public ones at 390 and 1440; Editor Mode's at 390 and 1440, its three
// panes and the section picker at 1440 only, and the banner's group at 390 only. The portal's places from step 23
// (portal-places) at 390, with the bar at the bottom, and at 1440, with it at the top.
//   { only } on a view: 'screens' (a screenshot only: one section on its own, whose page the accessibility check sees
//            whole in home-everything) or 'a11y' (the accessibility check only).
//   { known } on a view: the place whose known accessibility problems it has (a view of the home page in other words).
//   { theme } on a view (step 14): the colour set the site is drawn in (a theme before step 28).
//   { portalSet } on a view (step 28): the colour set the portal is drawn in, chosen on the browser (axe only).
// From step 28 the accessibility check allows no color-contrast problem at all, known or not, in any view or set.
//
// The browser clock is fixed (page.clock.setFixedTime) relative to the 2030 test events, so the countdown and the
// featured event never move; the times the portal shows come from the seed's fixed moments.
import { randomUUID } from 'node:crypto';
import { expect, signIn, registerByApi, sql, homeReady, adminCall, account, answered, BASE } from './fixtures.js';
import { regDialog } from './site.js';
import { daysBetween } from '../../lib/admin/today.js';
import { numbersSql, numbersGoneSql } from '../../test/fixtures/numbers.mjs';
import { JUNE, addFlyers, dropFlyers } from './flyers.js';
import { EPISODES, addEpisodes, dropEpisodes } from './podcast.js';
import { makeBooks, dropBooks } from './books.js';
import { RECORD_NOT_READY } from '../../lib/admin/record.js';
import { stateOf } from '../../lib/pay/bitcoin.js';

export const NOW = new Date('2030-01-10T17:00:00Z'); // noon in New York, five months before the first test event
const AFTER_ALL = new Date('2031-01-10T17:00:00Z'); // no test event ahead: "Coming soon"
const BEFORE_DATA = new Date('2026-12-01T17:00:00Z'); // data.js's own events are still ahead, for the fallback

export const WIDTHS = { public: [390, 1440], portal: [390], editor: [390, 1440], 'editor-wide': [1440], 'editor-phone': [390],
  'portal-places': [390, 1440] };

/** Waits for what a view's pixels need (step 19: no longer for the network to go quiet, which a page that checks back
 *  every so often may never do): the fonts, every image, scrolling once through the page so lazy images load, video
 *  posters and CSS background images, the same in each frame (Editor Mode's preview), and an answer to every request
 *  the page has sent. */
export async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const step = Math.max(200, Math.floor(innerHeight * 0.8));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 50));
    }
    scrollTo(0, 0);
    await document.fonts.ready;
    // A select laid out before the web fonts arrived can keep the fallback font's baseline, a pixel off in some runs:
    // lay each one out again now that the fonts are in (its own display value is put back as it was).
    const selects = [...document.querySelectorAll('select')];
    const was = selects.map((s) => [s.style.getPropertyValue('display'), s.style.getPropertyPriority('display')]);
    for (const s of selects) s.style.setProperty('display', 'none', 'important');
    void document.body.offsetHeight;
    selects.forEach((s, i) => (was[i][0] ? s.style.setProperty('display', ...was[i]) : s.style.removeProperty('display')));
    void document.body.offsetHeight;
  });
  // The page itself was scrolled through, so all its images are wanted; in a frame, lazy ones off its screen stay unloaded.
  for (const frame of page.frames()) await frame.evaluate(pixelsIn, frame === page.mainFrame()).catch(() => {}); // a frame gone meanwhile has none
  await answered(page);
}

// In one document: the fonts, the images (with lazy ones too when all is true), and the pictures the images list leaves
// out, video posters and CSS backgrounds, loaded so they are drawn.
async function pixelsIn(all) {
  await document.fonts.ready;
  await Promise.all([...document.images].filter((i) => !i.complete && (all || i.loading !== 'lazy')).map((i) => new Promise((r) => { i.onload = i.onerror = r; })));
  const urls = new Set([...document.querySelectorAll('video[poster]')].map((v) => v.poster).filter(Boolean));
  for (const el of document.querySelectorAll('body *')) {
    for (const m of getComputedStyle(el).backgroundImage.matchAll(/url\("?([^")]+)"?\)/g)) if (!m[1].startsWith('data:')) urls.add(new URL(m[1], location.href).href);
  }
  await Promise.all([...urls].map((src) => new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = src; })));
  await document.fonts.ready;
}

async function home(page, at = NOW) {
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await homeReady(page);
  await settle(page);
}

/** Opens sign-up from the featured event and fills the steps before `step`, with made-up names. `step1` and `step2`
 *  (step 15) answer the questions on those steps, after their own fields. */
async function signUpAt(page, step, { step1, step2 } = {}) {
  await home(page);
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'June Circuit', exact: true }) })
    .getByRole('button', { name: 'Register' }).click();
  const d = regDialog(page);
  await expect(d.getByText('Step 1 of 4', { exact: true })).toBeVisible();
  await d.getByLabel('Your name', { exact: true }).fill('Avery Dunewood');
  await d.getByRole('button', { name: 'Add a child or family member' }).click();
  await d.getByLabel('Name of person 2', { exact: true }).fill('Rowan Dunewood');
  await d.locator('.pp').nth(1).getByRole('radio', { name: 'Youth' }).check();
  if (step1) await step1(d);
  if (step > 1) {
    await d.getByRole('button', { name: 'Continue' }).click();
    await expect(d.getByText('Step 2 of 4', { exact: true })).toBeVisible();
    await d.getByRole('textbox', { name: 'Email' }).fill('avery.dunewood@example.com');
    if (step2) await step2(d);
  }
  if (step > 2) {
    await d.getByRole('button', { name: 'Continue' }).click();
    await expect(d.getByText('Step 3 of 4', { exact: true })).toBeVisible();
    await d.getByRole('checkbox', { name: /I have read the waiver and agree/ }).check();
    await d.getByRole('checkbox', { name: /parent or legal guardian/ }).check();
    await d.getByRole('checkbox', { name: /I give permission for photos/ }).check();
    await d.getByRole('textbox', { name: 'Type your full name to sign' }).fill('Avery Dunewood');
  }
  if (step > 3) {
    await d.getByRole('button', { name: 'Continue' }).click();
    await expect(d.getByText('Step 4 of 4', { exact: true })).toBeVisible();
  }
  await expect(d.getByText(`Step ${step} of 4`, { exact: true })).toBeVisible();
  return { target: d, scope: '#sc-reg' };
}

/** A sign-up on June Circuit for the pay page, removed again by done(). */
async function payPage(page, request, settings, { paid = false, online = true } = {}) {
  const reg = await registerByApi(request, { event: 'jun15', email: 'pay.page@example.com', people: [{ name: 'Sky Paywell', division: 'adult' }, { name: 'Bay Paywell', division: 'youth' }] });
  const token = sql.value(`select pay_token from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`);
  if (paid) sql.run(`update public.registrations set payment_status = 'paid', payment_method = 'cash', paid_at = '2026-12-01T15:00:00Z' where pass_code = ${sql.literal(reg.pass_code)}`);
  if (!online) await settings({ paypal: false });
  await page.clock.setFixedTime(NOW);
  await page.goto(`/pay#${token}`);
  await expect(page.getByRole('main')).toContainText(paid ? 'This sign-up is already paid.' : online ? 'Pay $30 with PayPal' : 'Online payment is not available. Pay at check-in.');
  await settle(page);
  return { done: () => sql.run(`delete from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`) };
}

/** Today's next event says how far off it is (GET today's next.days), counted by the server from its own day, which
 *  the browser's fixed clock does not reach. Every portal view pins it to the fixed clock's day in New York (NOW), so
 *  the date line is photographed whole (step 23). */
const NOW_DAY = NOW.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); // 2030-01-10
// From step 48 Today also draws the hour, and Events the days: the hour is noon in New York, and the day the same one.
const pinned = (body) => {
  if (body?.next?.event_date) body.next.days = daysBetween(NOW_DAY, body.next.event_date);
  if (body && 'now' in body) Object.assign(body, { now: 12 * 60, today: NOW_DAY });
  return body;
};
async function pinDaysAway(page) {
  await page.route('**/api/admin/today', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: pinned(await response.json()) });
  });
  await page.route('**/api/admin/overview', async (route) => {
    const response = await route.fetch(), body = await response.json();
    await route.fulfill({ response, json: body?.today ? { ...body, today: NOW_DAY } : body });
  });
}

async function portal(page, hash, role = 'owner') {
  await page.clock.setFixedTime(NOW);
  await pinDaysAway(page);
  if (role) await signIn(page, role);
  await page.goto(`/admin/${hash}`);
  await expect(page.getByRole('main')).toBeVisible();
  await page.waitForFunction(() => !document.querySelector('.ld, [aria-busy="true"]'));
  // Editor Mode's tab (step 12) is left out of the portal's views from before it, so their screenshots stay as they
  // were; Editor Mode's own views show the tab bar with it. (The portal's CSP refuses the inline styles that
  // still.css arrives as, so it is hidden here, through the element's own style.)
  if (!hash.startsWith('#editor')) await page.locator('.ad-tabs a[data-tab="editor"]').evaluate((el) => { el.style.display = 'none'; });
  await settle(page);
}

// Times from the real clock in the portal: when someone last signed in.
const lastSeen = (page) => [page.getByText(/^Last seen /)];

// ------------------------------------------------------------------ Editor Mode (step 12)
// Every site version is removed afterwards (and the numbers start again at 1), so the other views see the default
// document. The versions' times are pinned to NOW, so the start line, the bar and the history never move.
const clearSite = () => sql.run('truncate table public.site_versions restart identity;');
const pinSite = () => sql.run(`update public.site_versions set created_at = ${sql.literal(NOW.toISOString())}, updated_at = ${sql.literal(NOW.toISOString())},
  published_at = case when published_at is null then null else ${sql.literal(NOW.toISOString())}::timestamptz end;`);
const frameOf = (page) => page.getByTitle(/^Preview of the site/);
/** The preview's page is left blank in these views (a mask would also cover the bar, which the frame runs under); it
 *  is photographed in editor-panes, and checked as itself by the public views. */
const blankFrame = (page) => frameOf(page).evaluate((el) => { el.style.visibility = 'hidden'; });
/** A change made in the Editor shows in its bar in two goes: "Changes not saved yet" at once, then the count and Undo a
 *  quarter of a second later (drawBarSoon in public/admin/editor.js). Two equal pictures fit in between, so every view that
 *  changes something waits for both before its picture (step 42). Undo is the sign where the count was the same before. */
async function counted(page, count) {
  const bar = page.getByRole('region', { name: 'Save and publish' });
  await expect(bar.getByRole('button', { name: count, exact: true })).toBeEnabled();
  await expect(bar.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
}

/** Opens Editor Mode at `hash`, signed in as the owner, after `versions()` has made the site versions it should show.
 *  Step 16's "New to Editor Mode?" card is left out (as after "Got it") unless `card` is true. */
async function editor(page, hash, versions, { card = false } = {}) {
  clearSite();
  await page.clock.setFixedTime(NOW);
  if (!card) await page.addInitScript(() => { try { localStorage.setItem('sc-editor-help-seen', '1'); } catch { /* storage refused */ } });
  await signIn(page, 'owner');
  if (versions) { await versions(); pinSite(); }
  await portal(page, hash, null);
  await expect(page.getByRole('heading', { name: 'Editor Mode', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Save and publish' }).getByRole('status')).not.toBeEmpty();
  await settle(page);
}
/** A version saved (and published unless `publish` is false) through the API: the current one with `change` made. */
async function siteVersion(page, change, { publish = true, note = null } = {}) {
  const site = (await adminCall(page, 'site')).data;
  const doc = structuredClone(site.draft?.doc || site.published?.doc || site.default);
  Object.assign(doc.words, change);
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: site.draft?.updated_at ?? null, note });
  expect(saved.status, 'site/draft').toBe(200);
  if (publish) {
    const pub = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
    expect(pub.status, 'site/publish').toBe(200);
  }
}

/** A version saved (and published unless `publish` is false) through the API: the current one, changed by `change`. */
async function siteDoc(page, change, { publish = true, note = null } = {}) {
  const site = (await adminCall(page, 'site')).data;
  const doc = structuredClone(site.draft?.doc || site.published?.doc || site.default);
  await change(doc, await mediaOf(page));
  if (LOOK) doc.theme = { ...doc.theme, ...LOOK };
  const saved = await adminCall(page, 'site/draft', { doc, updated_at: site.draft?.updated_at ?? null, note });
  expect(saved.status, `site/draft ${JSON.stringify(saved.data?.error || {})} ${JSON.stringify(saved.data?.errors || [])}`).toBe(200);
  if (publish) {
    const pub = await adminCall(page, 'site/publish', { id: saved.data.draft.id, updated_at: saved.data.draft.updated_at });
    expect(pub.status, 'site/publish').toBe(200);
  }
}

// ------------------------------------------------------------------ help, the checklist and two editors (step 16)
/** "Before you publish" has its photos, the events and the link check's answers (the footer's own links to
 *  sunset-circuit.com cannot be checked under the fakes, so they are always "Good to know"). */
async function checklistReady(sheet) {
  await expect(sheet.getByRole('region', { name: 'Before you publish' })).toBeVisible();
  await expect(sheet.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(sheet.getByText('Checking links…')).toHaveCount(0);
}
/** The staff member saves the draft from their own session (another phone), changed by `change`; the save's time is
 *  then pinned to 12:04 in New York, four minutes after the versions the owner's Editor loaded. */
async function staffSaves(request, change) {
  const login = await request.post('/api/admin/login', { data: account('staff'), headers: { origin: BASE } });
  expect(login.status(), 'sign-in as staff').toBe(200);
  const site = await (await request.get('/api/admin/site')).json();
  const doc = structuredClone(site.draft?.doc || site.published?.doc || site.default);
  change(doc);
  const r = await request.post('/api/admin/site/draft', { data: { doc, updated_at: site.draft?.updated_at ?? null }, headers: { origin: BASE } });
  expect(r.status(), 'site/draft as staff').toBe(200);
  sql.run(`update public.site_versions set updated_at = ${sql.literal(new Date(NOW.getTime() + 4 * 60000).toISOString())} where status = 'draft';`);
}

// ------------------------------------------------------------------ layouts, the library and the banner (step 13)
// The seed's photos and its reel, by file, for the library's sections.
async function mediaOf(page) {
  const m = (await adminCall(page, 'site/media')).data;
  const photo = (file) => {
    const p = m.photos.find((x) => x.url === `/media/${file}`);
    expect(p, `the seed's ${file}`).toBeTruthy();
    return p.id;
  };
  return { photo, video: m.videos[0]?.id };
}
// Each library type's words (and, given the seed's media, its photos), the same in every view.
const LIB = {
  text: () => ({ kicker: 'Our story', heading: 'Four challenges, one beach',
    body: 'It started with a stopwatch, a crate of medals and twelve people on the sand.\n\nNow it is the **first Saturday** of every month, ==whatever the weather==. [Book the Circuit](#book) for your school or team.' }),
  text_image: (m) => ({ kicker: 'Since 2025', heading: 'Every result is kept',
    body: 'Times and reps go on the board the same night, so next month you race **your own number**.', photo: m ? m.photo('a25.jpg') : null, caption: 'First place, October' }),
  photos: (m) => ({ kicker: 'Last month', heading: 'On the sand', photos: ['a01.jpg', 'a13.jpg', 'a20.jpg', 'c29.jpg', 'b03.jpg', 's7-ocean.jpg'].map((f) => m.photo(f)), captions: true }),
  video: (m) => ({ kicker: 'Watch', heading: 'Start line to sprint', video: m.video, words: 'Ninety seconds of the September Circuit, from the start line to the last plank.' }),
  cta: () => ({ heading: 'Race the next sunset', words: 'Sign up in a minute. Pay at check-in, or **online**.', button: 'Register', target: 'window:signup' }),
  sponsors: () => ({ kicker: 'With thanks', heading: 'The people who make it happen', which: 'current' }),
  quote: (m) => ({ quote: 'My daughter beat my plank time in March. I have not lived it down, and I am back every month to try.', who: 'Jordan Reyes', role: 'Runs the 400m every month', photo: m ? m.photo('s7-groupbeach.jpg') : null }),
  numbers: () => ({ kicker: 'So far', heading: 'The Circuit in numbers', numbers: [
    { id: 'events', value: '14', label: 'Circuits run on the beach' }, { id: 'people', value: '412', label: 'People on the board' },
    { id: 'kids', value: '96', label: 'Kids who raced' }, { id: 'best', value: '0:58', label: 'The fastest 400m' }] }),
};
// The site's sponsors (step 39: one list for the site), with no tiers and no months.
const SPONSORS = (m) => [
  { id: 'shoreline', name: 'Shoreline Running Co.', logo: m.photo('c42.jpg'), link: 'https://example.com/shoreline' },
  { id: 'pier', name: 'Pier Street Coffee', logo: null, link: '' },
  { id: 'dune', name: 'Dune Physio', logo: m.photo('s7-sasha.jpg'), link: '' },
  { id: 'tide', name: 'Tide Table Kitchen', logo: null, link: 'https://example.com/tide' },
].map((s) => ({ ...s, tier: '', from: null, to: null }));
const BANNER = { on: true, words: '**Sign-up for the February Circuit is open.** [See the dates](#events)', tone: 'gold', starts: null, ends: null };
// The 0.2 sections' layouts other than their first, and where each sits on the page.
const LAYOUTS_02 = [['hero', 'centred', '#top'], ['intro', 'centred', 'section.intro'], ['records', 'grid', 'section:has(#marks)'],
  ['records', 'carousel', 'section:has(#marks)'], ['lanes', 'across', '#lanes'], ['events', 'left', '#events'], ['reel', 'above', '#reel'],
  ['book', 'left', '#book'], ['crew', 'left', '#crew'], ['faq', 'one', '#faq']];

/** The home page with a published version made from the default by `change`; every version is removed by done(). */
async function homeWith(page, change) {
  clearSite();
  await page.clock.setFixedTime(NOW);
  await signIn(page, 'owner');
  await siteDoc(page, change);
  await home(page);
}
const libSection = (type, layout, content) => ({ id: `${type.replace(/_/g, '-')}-1`, type, show: 'all', layout, content });

const STEP13 = [
  ...LAYOUTS_02.map(([type, layout, where]) => ({ name: `layout-${type}-${layout}`, kind: 'public', only: 'screens', open: async ({ page }) => {
    await homeWith(page, (doc) => { doc.sections.find((x) => x.type === type).layout = layout; });
    const section = page.locator(where);
    await expect(section).toHaveClass(new RegExp(`(^| )l-${layout}( |$)`));
    await section.scrollIntoViewIfNeeded();
    return { target: section, scope: where, done: clearSite };
  } })),
  ...Object.entries({ text: ['narrow', 'centred'], text_image: ['right', 'left'], photos: ['three', 'two', 'four'], video: ['wide', 'beside'],
    cta: ['band', 'quiet'], sponsors: ['row', 'grid'], quote: ['large', 'photo'], numbers: ['row', 'two'] }).flatMap(([type, layouts]) => layouts.map((layout) => ({
    name: `library-${type.replace(/_/g, '-')}-${layout}`, kind: 'public', only: 'screens', open: async ({ page }) => {
      const id = `${type.replace(/_/g, '-')}-1`;
      await homeWith(page, (doc, media) => {
        doc.sections.splice(2, 0, libSection(type, layout, LIB[type](media)));
        if (type === 'sponsors') doc.lists.sponsors = SPONSORS(media);
      });
      const section = page.locator(`#${id}`);
      await expect(section).toBeVisible();
      await section.scrollIntoViewIfNeeded();
      return { target: section, scope: `#${id}`, done: clearSite };
    } }))),
  // The banner in each tone: the top of the page as the screen shows it.
  ...['gold', 'coral', 'night'].map((tone) => ({ name: `banner-${tone}`, kind: 'public', open: async ({ page }) => {
    await homeWith(page, (doc) => { doc.nav.banner = { ...BANNER, tone }; });
    await expect(page.getByRole('note')).toBeVisible();
    return { screen: true, scope: '[data-sc-banner]', done: clearSite };
  } })),
  // Everything at once, for the accessibility check: the banner, every library section, and the 0.2 sections in a
  // layout other than their first.
  { name: 'home-everything', kind: 'public', only: 'a11y', known: 'home', open: async ({ page }) => {
    await homeWith(page, (doc, media) => {
      doc.nav.banner = { ...BANNER };
      doc.lists.sponsors = SPONSORS(media);
      for (const [type, layout] of LAYOUTS_02) if (!(type === 'records' && layout === 'carousel')) doc.sections.find((x) => x.type === type).layout = layout;
      const more = [['text', 'narrow'], ['text', 'centred'], ['text_image', 'right'], ['text_image', 'left'], ['photos', 'three'], ['photos', 'two'],
        ['photos', 'four'], ['video', 'wide'], ['video', 'beside'], ['cta', 'band'], ['cta', 'quiet'], ['sponsors', 'row'], ['sponsors', 'grid'],
        ['quote', 'large'], ['quote', 'photo'], ['numbers', 'row'], ['numbers', 'two']];
      const count = {};
      more.forEach(([type, layout], i) => {
        count[type] = (count[type] || 0) + 1;
        const s = libSection(type, layout, LIB[type](media));
        // Step 30: here, with the crew's photo (a20 at full size) and the photo sets' a20 thumbnail at three sizes on one
        // page, that tile came out one of two ways in about half the runs, every pixel a little off (decoding); with c31
        // in its place, the same in ten runs out of ten.
        if (type === 'photos') s.content.photos = s.content.photos.map((id) => (id === media.photo('a20.jpg') ? media.photo('c31.jpg') : id));
        s.id = `${type.replace(/_/g, '-')}-${count[type]}`;
        doc.sections.splice(2 + i, 0, s);
      });
    });
    await expect(page.getByRole('note')).toBeVisible();
    return { done: clearSite };
  } },
];

// ------------------------------------------------------------------ themes and switches (step 14)
// While LOOK is set, every version siteDoc makes is drawn in that theme (a view's own document change included).
let LOOK = null;
// With Dusk (Start Line before step 28): the top of the home page with the particle water off, and the reel with the
// sound off.
const STEP14 = [
  { name: 'water-off-top', kind: 'public', known: 'home', open: async ({ page }) => {
    await homeWith(page, (doc) => { doc.theme.water = false; });
    await expect(page.locator('#sea')).toHaveCount(0);
    await expect(page.locator('#meter')).toHaveCount(0);
    return { screen: true, scope: '#top', done: clearSite };
  } },
  { name: 'sound-off-reel', kind: 'public', known: 'home', open: async ({ page }) => {
    await homeWith(page, (doc) => { doc.theme.sound = false; });
    const reel = page.locator('#reel');
    await expect(reel.locator('[data-sc-sound], [data-sc-vol]')).toHaveCount(0);
    await expect(reel.locator('[data-sc="drone"]')).toBeHidden(); // nothing until a recap is chosen (step 46)
    await reel.scrollIntoViewIfNeeded();
    return { target: reel, scope: '#reel', done: clearSite };
  } },
];
// Every public view the accessibility check looks at, again in each colour set but Dusk (from step 28; the three themes
// of step 14 before). Screenshots of these in each set: the home page, the gallery and the pay page full length,
// sign-up's first step, and everything at once.
const THEMES_14 = ['graphite', 'sunrise', 'high-contrast'];
const THEME_SHOTS = ['home', 'gallery', 'pay-payable', 'signup-step-1', 'home-everything', 'home-menu']; // home-menu from step 39: the social links at its foot
function themed(view, id) {
  return { ...view, name: `${id}-${view.name}`, theme: id, known: view.known || view.name, only: THEME_SHOTS.includes(view.name) ? undefined : 'a11y',
    open: async (args) => {
      LOOK = { id };
      try {
        clearSite();
        await args.page.clock.setFixedTime(NOW);
        await signIn(args.page, 'owner');
        await siteDoc(args.page, () => {});
        const shown = await view.open(args);
        await expect(args.page.locator(`link[href="/themes/${id}.css"]`)).toBeAttached();
        return { ...shown, done: () => { try { shown.done?.(); } finally { clearSite(); } } };
      } finally {
        LOOK = null;
      }
    } };
}

const EDITOR = [
  // One column on a phone (the outline), three panes on a computer. The preview is masked: the frame's page is
  // photographed as itself, and once whole in editor-panes.
  { name: 'editor-outline', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor');
    await expect(page.getByRole('navigation', { name: 'Editor outline' }).getByRole('link', { name: 'Home page', exact: true })).toBeVisible();
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-fields', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/section-faq');
    await expect(page.getByRole('heading', { name: 'The FAQ', level: 2 })).toBeVisible();
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  // A rich field with its marks, the link picker open on a section, and the text as it will look. Nothing is changed,
  // so nothing is saved.
  { name: 'editor-rich', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/section-intro');
    const box = page.getByRole('textbox', { name: 'The big line under the hero' });
    const text = await box.inputValue();
    const at = text.indexOf('next month');
    await box.evaluate((el, [s, e]) => { el.focus(); el.setSelectionRange(s, e); }, [at, at + 'next month'.length]);
    await page.getByRole('toolbar', { name: 'Marks for The big line under the hero' }).getByRole('button', { name: 'Link' }).click();
    await page.getByRole('combobox', { name: 'The link goes to' }).selectOption({ label: 'Book the Circuit: offers and the quote form' });
    await expect(page.getByRole('button', { name: 'Add the link' })).toBeEnabled();
    await page.evaluate(() => document.activeElement?.blur());
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-publish', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/section-hero', async () => {
      await siteVersion(page, {});
      await siteVersion(page, { 'hero.title': 'Four challenges. ==One sunset, every month.==', 'hero.kicker': 'Jacksonville Beach · first Saturday' }, { publish: false });
    });
    await page.getByRole('region', { name: 'Save and publish' }).getByRole('button', { name: 'Publish', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Publish' });
    await checklistReady(sheet);
    await sheet.getByRole('textbox', { name: 'What changed, for the history' }).fill('The top says every month');
    return { target: sheet, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-history', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/history', async () => {
      await siteVersion(page, {}, { note: 'The site as it came' });
      await siteVersion(page, { 'hero.kicker': 'Jacksonville Beach · first Saturday' }, { note: 'A new line at the top' });
      await siteVersion(page, { 'hero.kicker': 'Jacksonville Beach · every month' }, { publish: false });
    });
    await expect(page.getByRole('listitem').filter({ hasText: 'Version 3' })).toContainText('Draft');
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  // Step 13: Arrange the home page, with a section added from the library, the reel on computers only and Volunteer
  // hidden (a phone shows Show only); the library picker; the banner's group, on a phone.
  { name: 'editor-arrange', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/arrange', async () => {
      await siteDoc(page, () => {});
      await siteDoc(page, (doc) => {
        doc.sections.find((x) => x.type === 'reel').show = 'computer';
        doc.sections.find((x) => x.type === 'crew').show = 'none';
        doc.sections.find((x) => x.type === 'records').layout = 'grid';
        doc.sections.splice(2, 0, { id: 'text-image-1', type: 'text_image', show: 'all', layout: 'right', content: { ...LIB.text_image(), photo: null } });
      }, { publish: false });
    });
    await expect(page.getByRole('heading', { name: 'Arrange the home page', level: 2 })).toBeVisible();
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-picker', kind: 'editor-wide', open: async ({ page }) => {
    await editor(page, '#editor/arrange');
    await page.getByRole('button', { name: 'Add a section here, below The line under the top' }).click();
    const picker = page.getByRole('dialog', { name: 'Add a section' });
    await expect(picker.getByRole('button', { name: /^Text and image/ })).toBeFocused({ timeout: 2000 }).catch(() => {});
    await page.evaluate(() => document.activeElement?.blur());
    return { target: picker, scope: '.ed-lib-pick', exclude: 'iframe', done: clearSite };
  } },
  // Step 14: the Look group, from step 28 with Graphite and the water off in the draft while Dusk is on the site.
  { name: 'editor-look', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/look', async () => {
      await siteDoc(page, () => {});
      await siteDoc(page, (doc) => { doc.theme = { ...doc.theme, id: 'graphite', water: false }; }, { publish: false });
    });
    const themes = page.getByRole('radiogroup', { name: 'Colours' });
    await expect(themes.getByRole('radio')).toHaveCount(4);
    await expect(themes.getByRole('radio', { name: 'Graphite', exact: true })).toBeChecked();
    await expect(themes.getByRole('radio', { name: 'Dusk Live' })).not.toBeChecked();
    for (const name of ['Motion', 'Particle water', 'Sound']) await expect(page.getByRole('switch', { name, exact: true })).toBeAttached();
    await expect(page.getByRole('switch', { name: 'Particle water' })).not.toBeChecked();
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-banner', kind: 'editor-phone', open: async ({ page }) => {
    await editor(page, '#editor/banner', async () => {
      await siteDoc(page, (doc) => { doc.nav.banner = { ...BANNER, tone: 'coral', ends: '2030-01-20' }; }, { publish: false });
    });
    await expect(page.getByRole('status').filter({ hasText: 'Showing now, until the end of Sunday, January 20' })).toBeVisible();
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  // The three panes with the preview in them, on a computer.
  { name: 'editor-panes', kind: 'editor-wide', open: async ({ page }) => {
    await editor(page, '#editor/section-hero');
    const frame = frameOf(page).contentFrame();
    await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();
    // Step 35: the site's own colours (Dusk) in the frame, whichever set the portal is in.
    await expect(frame.locator('link[href^="/themes/"]')).toHaveCount(0);
    await frame.locator('body').evaluate(async () => {
      const style = document.createElement('style');
      style.textContent = '#sea { visibility: hidden !important; }';
      document.head.appendChild(style);
      for (const v of document.querySelectorAll('video')) v.controls = false;
      while (document.querySelector('.ld')) await new Promise((r) => setTimeout(r, 50));
    });
    await settle(page); // the frame's fonts, images, posters and backgrounds too, and every request answered
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
];

// ------------------------------------------------------------------ the forms' questions and the waiver (step 15)
// With no questions the forms are as before (the views above). These views publish questions on all four forms first.
const SIZES = [{ id: 'size-s', label: 'S' }, { id: 'size-m', label: 'M' }, { id: 'size-l', label: 'L' }, { id: 'size-xl', label: 'XL' }];
const Q15 = {
  signup: [
    { id: 'shirt', label: 'T-shirt size', help: 'Ours run small: **size up** if in doubt.', type: 'choice', required: true, ask: 'person', people: 'everyone', events: [], options: SIZES },
    { id: 'swim', label: 'I can swim 50 metres', type: 'tick', required: true, ask: 'person', people: 'adults', events: [] },
    { id: 'club', label: 'Club or gym', type: 'short', required: false, ask: 'signup', events: [] },
    { id: 'here-for', label: 'Which challenges are you here for?', type: 'choices', required: true, ask: 'signup', events: [],
      options: [{ id: 'run', label: 'Run' }, { id: 'push-ups', label: 'Push-ups' }, { id: 'squats', label: 'Squats' }, { id: 'plank', label: 'Plank' }] },
  ],
  booking: [
    { id: 'group-size', label: 'Expected group size', type: 'number', required: true, min: 1, max: 500 },
    { id: 'group-notes', label: 'Anything we should know about the group?', type: 'long', required: false },
  ],
  volunteer: [
    { id: 'shirt', label: 'T-shirt size', type: 'choice', required: true, options: SIZES },
    { id: 'before', label: 'I have volunteered at a Circuit before', type: 'tick', required: false },
  ],
  contact: [
    { id: 'best-time', label: 'Best time to reach you', type: 'choice', required: false,
      options: [{ id: 'morning', label: 'Morning' }, { id: 'afternoon', label: 'Afternoon' }, { id: 'evening', label: 'Evening' }] },
  ],
};
const withQuestions = (doc) => { for (const [form, list] of Object.entries(Q15)) doc.forms[form].questions = structuredClone(list); };
/** Signed in as the owner, with a version that asks Q15 published (in the LOOK theme while one is set). */
async function formsLive(page) {
  clearSite();
  await page.clock.setFixedTime(NOW);
  await signIn(page, 'owner');
  await siteDoc(page, withQuestions);
}
// Each person's questions answered on step 1; the sign-up's own on step 2.
const ANSWER_STEP1 = async (d) => {
  await d.locator('.pp').nth(0).getByRole('group', { name: /^T-shirt size/ }).getByRole('radio', { name: 'M', exact: true }).check();
  await d.locator('.pp').nth(1).getByRole('group', { name: /^T-shirt size/ }).getByRole('radio', { name: 'S', exact: true }).check();
  await d.locator('.pp').nth(0).getByRole('checkbox', { name: 'I can swim 50 metres' }).check();
};
const ANSWER_STEP2 = async (d) => {
  await d.getByRole('textbox', { name: /^Club or gym/ }).fill('Harbor Barbell');
  const here = d.getByRole('group', { name: /^Which challenges are you here for\?/ });
  await here.getByRole('checkbox', { name: 'Run' }).check();
  await here.getByRole('checkbox', { name: 'Plank' }).check();
};
const formsStep = (step) => async ({ page }) => {
  await formsLive(page);
  const shown = await signUpAt(page, step, { step1: ANSWER_STEP1, step2: ANSWER_STEP2 });
  if (step === 4) await expect(shown.target.getByText('Which challenges are you here for?: Run; Plank')).toBeVisible();
  return { ...shown, done: clearSite };
};
const FORMS_STEP_2 = { name: 'forms-signup-step-2', kind: 'public', known: 'signup-step-2', open: formsStep(2) };

/** A sign-up on June Circuit with answers and the waiver of version 1, its moments and pass code pinned; done() removes it. */
async function signUpWithAnswers(page) {
  await formsLive(page);
  const reg = await registerByApi(page.request, {
    event: 'jun15', email: 'marin.coastly@example.com', site_version: 1,
    people: [{ name: 'Marin Coastly', division: 'adult', answers: { shirt: 'size-l', swim: true } }, { name: 'Pip Coastly', division: 'youth', answers: { shirt: 'size-s' } }],
    answers: { club: 'Harbor Barbell', 'here-for': ['run', 'plank'] },
  });
  const at = sql.literal(NOW.toISOString());
  // Its pass email's record too (skipped, a test address): the sign-up says when it was tried.
  sql.run(`update public.registrations set pass_code = 'SC-2345-6789-AFHK', created_at = ${at}, waiver_signed_at = ${at} where pass_code = ${sql.literal(reg.pass_code)};
    update public.waiver_texts set created_at = ${at} where id = (select waiver_id from public.registrations where pass_code = 'SC-2345-6789-AFHK');
    update public.email_log set created_at = ${at} where registration_id = (select id from public.registrations where pass_code = 'SC-2345-6789-AFHK');
    update public.email_log_recipients set created_at = ${at}, attempted_at = case when attempted_at is null then null else ${at}::timestamptz end
     where log_id in (select l.id from public.email_log as l join public.registrations as r on r.id = l.registration_id where r.pass_code = 'SC-2345-6789-AFHK');`);
  await portal(page, '#event/jun15', null);
  const toggle = page.getByRole('button', { name: /^Marin Coastly/ }).first();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const item = page.locator('li[data-reg]').filter({ has: toggle });
  await expect(item.getByRole('region', { name: 'Answers' })).toContainText('Which challenges are you here for?');
  await expect(item.getByText('Accepted the waiver of version 1')).toBeVisible();
  return { item, done: () => { sql.run(`delete from public.registrations where pass_code = 'SC-2345-6789-AFHK'`); clearSite(); } };
}

const STEP15 = [
  // The public forms with questions, at 390 and 1440 (each held to its form's own known problems).
  { name: 'forms-signup-step-1', kind: 'public', known: 'signup-step-1', open: formsStep(1) },
  FORMS_STEP_2,
  { name: 'forms-signup-step-4', kind: 'public', known: 'signup-step-4', open: formsStep(4) },
  { name: 'forms-booking', kind: 'public', known: 'booking-window', open: async ({ page }) => {
    await formsLive(page);
    await home(page);
    const form = page.locator('#book');
    await form.getByRole('group', { name: 'What are you planning?' }).getByRole('radio', { name: /^Gyms / }).check();
    await form.getByRole('textbox', { name: 'Expected group size' }).fill('40');
    await form.scrollIntoViewIfNeeded();
    return { target: form, scope: '#book', done: clearSite };
  } },
  { name: 'forms-volunteer', kind: 'public', known: 'volunteer-window', open: async ({ page }) => {
    await formsLive(page);
    await home(page);
    const role = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Setup', exact: true }) });
    await role.getByRole('button', { name: 'Take a spot' }).click();
    await expect(role.getByRole('group', { name: /^T-shirt size/ })).toBeVisible();
    const board = page.locator('#crew');
    await board.scrollIntoViewIfNeeded();
    return { target: board, scope: '#crew', done: clearSite };
  } },
  { name: 'forms-contact', kind: 'public', known: 'message-window', open: async ({ page }) => {
    await formsLive(page);
    await home(page);
    await page.getByRole('button', { name: 'Message the team' }).click();
    const d = page.getByRole('dialog', { name: 'Message the team' });
    await expect(d.getByRole('group', { name: /^Best time to reach you/ })).toBeVisible();
    return { target: d, scope: '#sc-contact', done: clearSite };
  } },
  // Sign-up's second step in High contrast: a screenshot as well as the accessibility check.
  { ...themed(FORMS_STEP_2, 'high-contrast'), only: undefined },

  // The portal at 390: a sign-up with its answers and the waiver line, the waiver it accepted, and a message with answers.
  { name: 'portal-signup-answers', kind: 'portal', known: 'portal-event-signups', open: async ({ page }) => {
    const { item, done } = await signUpWithAnswers(page);
    // The search bar sticks to the top of the screen, over a sign-up photographed on its own: here it stays in its
    // place (through the element's own style: the portal's CSP refuses inline styles).
    await page.locator('.ev-tools').evaluate((el) => { el.style.position = 'static'; });
    await item.scrollIntoViewIfNeeded();
    return { target: item, scope: 'li[data-reg]:has(.reg-answers)', done };
  } },
  { name: 'portal-waiver-window', kind: 'portal', open: async ({ page }) => {
    const { item, done } = await signUpWithAnswers(page);
    await item.getByRole('button', { name: 'Read it: the waiver this sign-up accepted' }).click();
    const w = page.getByRole('dialog', { name: 'The waiver they accepted' });
    await expect(w).toContainText('Waiver, version 1');
    await expect(w).toContainText('First accepted');
    return { target: w, scope: '#waiver-dlg', done };
  } },
  { name: 'portal-messages-answers', kind: 'portal', known: 'portal-messages', open: async ({ page }) => {
    await formsLive(page);
    const r = await page.request.post('/api/message', { headers: { origin: BASE }, data: {
      request_id: randomUUID(), kind: 'contact', name: 'Lena Harbor', email: 'lena.harbor@example.com', website: '', site_version: 1,
      message: 'Is the Circuit still on if it rains? We are bringing six from the running club.', answers: { 'best-time': 'evening' } } });
    expect(r.status(), 'api/message').toBe(201);
    sql.run(`update public.messages set created_at = ${sql.literal(NOW.toISOString())} where from_name = 'Lena Harbor'`);
    await portal(page, '#messages', null);
    const item = page.getByRole('region', { name: 'Messages' }).getByRole('listitem').filter({ hasText: 'Lena Harbor' });
    await item.locator('summary').click();
    await expect(item.getByRole('region', { name: 'Answers' })).toContainText('Evening');
    await settle(page);
    return { target: item, scope: 'li.msg:has(.reg-answers)',
      done: () => { sql.run(`delete from public.messages where from_name = 'Lena Harbor'`); clearSite(); } };
  } },

  // Editor Mode: the sign-up form's questions (a phone edits their words only), one question open, the question
  // picker, and the publish sheet when the waiver has changed.
  { name: 'editor-forms', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/form-signup', async () => {
      await siteDoc(page, () => {});
      await siteDoc(page, withQuestions, { publish: false });
    });
    await expect(page.getByRole('list', { name: /: the questions, in the order they are asked$/ }).getByRole('listitem')).toHaveCount(4);
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-question', kind: 'editor-wide', open: async ({ page }) => {
    await editor(page, '#editor/form-signup', async () => {
      await siteDoc(page, () => {});
      await siteDoc(page, withQuestions, { publish: false });
    });
    const toggle = page.getByRole('button', { name: /^T-shirt size/ }).first();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await page.evaluate(() => document.activeElement?.blur());
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-question-picker', kind: 'editor-wide', open: async ({ page }) => {
    await editor(page, '#editor/form-signup');
    await page.getByRole('button', { name: 'Add a question' }).click();
    const picker = page.getByRole('dialog', { name: 'Add a question' });
    await expect(picker.getByRole('button', { name: /^Short answer/ })).toBeVisible();
    await page.evaluate(() => document.activeElement?.blur());
    return { target: picker, scope: '.ed-q-pick', exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-publish-waiver', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/window-signup', async () => {
      await siteVersion(page, {});
      await siteVersion(page, { 'signup.step3.waiver.full': 'Swimmers wear a bright cap. Everyone stays between the flags, and a parent or guardian stays on the beach for every child.' }, { publish: false });
    });
    await page.getByRole('region', { name: 'Save and publish' }).getByRole('button', { name: 'Publish', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Publish' });
    await checklistReady(sheet);
    await expect(sheet.getByText('The waiver changed')).toBeVisible();
    await expect(sheet.getByRole('checkbox', { name: 'I have read the new waiver' })).not.toBeChecked();
    await expect(sheet.getByRole('button', { name: 'Publish now' })).toBeDisabled();
    return { target: sheet, exclude: 'iframe', done: clearSite };
  } },

  // Step 16: the help panel with "New to Editor Mode?" in the outline (over the preview on a computer, the whole screen
  // on a phone), one topic open on a phone, the publish checklist with a Check and Good to know, and the line that says
  // someone else saved the draft.
  { name: 'editor-help', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor', null, { card: true });
    await expect(page.getByRole('region', { name: 'New to Editor Mode?' })).toBeVisible();
    await page.getByRole('button', { name: 'Help: how do I…' }).click();
    const panel = page.getByRole('dialog', { name: 'Help: how do I…' });
    await expect(panel.getByRole('searchbox', { name: 'Search the help' })).toBeVisible();
    await expect(panel.getByRole('heading', { level: 3 })).toHaveCount(19);
    await page.evaluate(() => document.activeElement?.blur());
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-help-topic', kind: 'editor-phone', open: async ({ page }) => {
    await editor(page, '#editor');
    await page.getByRole('button', { name: 'Help: how do I…' }).click();
    const panel = page.getByRole('dialog', { name: 'Help: how do I…' });
    await panel.getByRole('button', { name: 'How do I publish, and what does the checklist mean?' }).click();
    await expect(panel.getByRole('heading', { name: 'How do I publish, and what does the checklist mean?', level: 3 })).toBeFocused();
    await page.evaluate(() => document.activeElement?.blur());
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-checklist', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/section-hero', async () => {
      await siteDoc(page, () => {});
      await siteDoc(page, (doc) => {
        doc.words['hero.kicker'] = 'Jacksonville Beach · every month';
        doc.sections.splice(3, 0, { id: 'photos-1', type: 'photos', show: 'all', layout: 'three', content: { kicker: '', heading: 'From the sand', photos: [], captions: false } });
      }, { publish: false });
    });
    await page.getByRole('region', { name: 'Save and publish' }).getByRole('button', { name: 'Publish', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Publish' });
    await checklistReady(sheet);
    await expect(sheet.getByRole('heading', { name: 'Check (1)' })).toBeVisible();
    await expect(sheet.getByRole('heading', { name: /^Good to know \(\d+\)$/ })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Publish anyway' })).toBeEnabled();
    await page.evaluate(() => document.activeElement?.blur());
    return { target: sheet, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-elsewhere', kind: 'editor-wide', open: async ({ page, request }) => {
    await editor(page, '#editor/section-hero', async () => {
      await siteDoc(page, () => {});
      await siteDoc(page, (doc) => { doc.words['hero.kicker'] = 'Jacksonville Beach · first Saturday'; }, { publish: false });
    });
    await staffSaves(request, (doc) => { doc.words['hero.kicker'] = 'Jacksonville Beach · every month'; });
    // Editor Mode asks every 30 seconds, and at once when the tab is looked at again.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const line = page.locator('.ed-else');
    await expect(line).toContainText(/Jordan Saltmarsh saved the draft at 12:04\sPM\. Their changes are in your editor now\./);
    await expect(page.getByRole('textbox', { name: 'The small line above the big line' })).toHaveValue('Jacksonville Beach · every month');
    await expect(page.getByText(/^Draft saved by Jordan Saltmarsh/)).toBeVisible();
    // The preview reloads with their draft; it is left blank here, so the screen does not wait for its page.
    await blankFrame(page);
    await page.evaluate(() => document.fonts.ready);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
];

// ------------------------------------------------------------------ the portal in five places (step 23)
/** A step 23 view: the portal at `hash` with all five places in its bar (portal() hides Editor Mode's tab for the
 *  views from before step 12; it is put back here). */
async function places(page, hash, role = 'owner') {
  await portal(page, hash, role);
  await page.locator('.ad-tabs a[data-tab="editor"]').evaluate((el) => { el.style.removeProperty('display'); });
  await settle(page);
}
const todayShown = async (page) => {
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  await expect(page.getByRole('list', { name: 'What needs you' }).getByRole('listitem').first()).toBeVisible();
};

const STEP23 = [
  { name: 'portal-today', kind: 'portal-places', open: async ({ page }) => {
    await places(page, '#today');
    await todayShown(page);
    return {};
  } },
  { name: 'portal-today-staff', kind: 'portal-places', open: async ({ page }) => {
    await places(page, '#today', 'staff');
    await todayShown(page);
    return {};
  } },
  // Nothing needs the owner: the new messages read and Spring Circuit past, both put back afterwards.
  { name: 'portal-today-empty', kind: 'portal-places', open: async ({ page }) => {
    const fresh = sql.rows(`select id from public.messages where status = 'new'`).map((r) => r[0]);
    const list = fresh.map(sql.literal).join(', ') || 'null';
    // From step 26 the seed's volunteer offers are confirmed too, so Today has no "volunteers to confirm".
    const offered = sql.rows(`select id from public.messages where kind = 'volunteer' and volunteer_state is null`).map((r) => r[0]);
    const vols = offered.map(sql.literal).join(', ') || 'null';
    sql.run(`update public.messages set status = 'read' where id in (${list}); update public.events set status = 'past' where slug = 'may25';
             update public.messages set volunteer_state = 'confirmed' where id in (${vols});`);
    const done = () => sql.run(`update public.messages set status = 'new' where id in (${list}); update public.events set status = 'open' where slug = 'may25';
             update public.messages set volunteer_state = null where id in (${vols});`);
    try {
      await places(page, '#today');
      await expect(page.getByText('Nothing needs you right now.')).toBeVisible();
    } catch (err) { done(); throw err; }
    return { done };
  } },
  { name: 'portal-events', kind: 'portal-places', open: async ({ page }) => {
    await places(page, '#events');
    await expect(page.getByText(/^Earlier events \(\d+\)$/)).toBeVisible();
    return {};
  } },
  { name: 'portal-messages-volunteers', kind: 'portal-places', open: async ({ page }) => {
    await places(page, '#messages/volunteers');
    await expect(page.getByRole('navigation', { name: 'Show messages' }).getByRole('link', { name: /^Volunteers/ })).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('[data-bind="messages"] > li').first()).toBeVisible();
    return {};
  } },
  { name: 'portal-more', kind: 'portal-places', open: async ({ page }) => {
    await places(page, '#more');
    await expect(page.getByRole('heading', { name: 'More', level: 1 })).toBeVisible();
    return {};
  } },
  { name: 'portal-setup', kind: 'portal-places', open: async ({ page }) => {
    await places(page, '#setup');
    await expect(page.getByRole('heading', { name: 'How the site is set up', level: 1 })).toBeVisible();
    return {};
  } },
  { name: 'portal-payments', kind: 'portal-places', open: async ({ page }) => {
    await places(page, '#payments');
    await expect(page.getByRole('heading', { name: 'Payments', level: 1 })).toBeVisible();
    await relay49(page);
    return {};
  } },
  // A search with people and a message in its answer: in the header's box at 1440, Today's own at 390. The seed's pass
  // codes are fixed (test/fixtures/seed.json, from step 25), so they show.
  { name: 'portal-search', kind: 'portal-places', open: async ({ page }) => {
    await places(page, '#today');
    await todayShown(page);
    await page.getByRole('searchbox', { name: 'Find a person, pass code or message' }).filter({ visible: true }).fill('delgado');
    const found = page.locator('[data-bind="found"]');
    await expect(found.getByRole('link', { name: /^Rosa Delgado/ }).first()).toBeVisible();
    await expect(found).not.toHaveAttribute('aria-busy');
    await settle(page);
    return {};
  } },
  { name: 'portal-help', kind: 'portal-places', open: async ({ page }) => {
    await places(page, '#help');
    await expect(page.getByRole('searchbox', { name: 'Search the help' })).toBeVisible();
    return {};
  } },
];

export const VIEWS = [
  // ------------------------------------------------------------------ the public site
  { name: 'home', kind: 'public', open: async ({ page }) => { await home(page); return {}; } },
  { name: 'home-coming-soon', kind: 'public', open: async ({ page }) => {
    await home(page, AFTER_ALL);
    await expect(page.getByText('Coming soon').first()).toBeVisible();
    return {};
  } },
  { name: 'signup-step-1', kind: 'public', open: ({ page }) => signUpAt(page, 1) },
  { name: 'signup-step-2', kind: 'public', open: ({ page }) => signUpAt(page, 2) },
  { name: 'signup-step-3', kind: 'public', open: ({ page }) => signUpAt(page, 3) },
  { name: 'signup-step-4', kind: 'public', open: ({ page }) => signUpAt(page, 4) },
  { name: 'message-window', kind: 'public', open: async ({ page }) => {
    await home(page);
    await page.getByRole('button', { name: 'Message the team' }).click();
    const d = page.getByRole('dialog', { name: 'Message the team' });
    await expect(d.getByRole('textbox', { name: 'Your message' })).toBeVisible();
    return { target: d, scope: '#sc-contact' };
  } },
  { name: 'booking-window', kind: 'public', open: async ({ page }) => {
    await home(page);
    const form = page.locator('#book');
    await form.getByRole('group', { name: 'What are you planning?' }).getByRole('radio', { name: /^Gyms / }).check();
    await form.scrollIntoViewIfNeeded();
    return { target: form, scope: '#book' };
  } },
  { name: 'volunteer-window', kind: 'public', open: async ({ page }) => {
    await home(page);
    const role = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Setup', exact: true }) });
    await role.getByRole('button', { name: 'Take a spot' }).click();
    await expect(role.getByRole('button', { name: 'Confirm' })).toBeVisible();
    const board = page.locator('#crew');
    await board.scrollIntoViewIfNeeded();
    return { target: board, scope: '#crew' };
  } },
  { name: 'claim-window', kind: 'public', open: async ({ page }) => {
    sql.run(`update public.results set name = null where name like 'Claimant %'`); // the seed's unclaimed result
    await home(page);
    await page.getByRole('radiogroup', { name: 'Event' }).first().getByRole('radio', { name: 'Oct 14' }).check();
    await page.getByRole('tablist', { name: 'Challenge' }).getByRole('tab', { name: 'Squat Jumps' }).click();
    const board = page.getByRole('region', { name: 'Results by challenge' });
    await board.getByRole('button', { name: 'Someone else' }).click();
    await expect(board.getByRole('textbox', { name: 'Name to show' })).toBeVisible();
    const section = page.locator('#board');
    await section.scrollIntoViewIfNeeded();
    return { target: section, scope: '#board' };
  } },
  { name: 'viewer', kind: 'public', open: async ({ page }) => {
    await home(page);
    const { home: strip } = await (await page.request.get('/api/media')).json();
    await page.getByRole('button', { name: new RegExp(`^${strip[0].alt}`) }).first().click();
    const d = page.getByRole('dialog', { name: 'Media viewer' });
    await expect(d.getByRole('img', { name: strip[0].alt })).toBeVisible();
    await d.getByRole('img', { name: strip[0].alt }).evaluate((img) => img.decode());
    return { target: d, scope: '#sc-light' };
  } },
  { name: 'gallery', kind: 'public', open: async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('/gallery');
    await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toBeVisible();
    await page.waitForFunction(() => !document.querySelector('.ld'));
    await settle(page);
    return {};
  } },
  { name: 'pay-payable', kind: 'public', open: ({ page, request, settings }) => payPage(page, request, settings) },
  { name: 'pay-paid', kind: 'public', open: ({ page, request, settings }) => payPage(page, request, settings, { paid: true }) },
  { name: 'pay-online-off', kind: 'public', open: ({ page, request, settings }) => payPage(page, request, settings, { online: false }) },
  { name: 'fallback', kind: 'public', open: async ({ page }) => {
    await page.route('**/api/**', (route) => route.abort());
    await home(page, BEFORE_DATA);
    await expect(page.getByText('Sign-up is unavailable right now. Please try again later.').first()).toBeVisible();
    return {};
  } },

  // ------------------------------------------------------------------ the team portal
  { name: 'portal-sign-in', kind: 'portal', open: async ({ page }) => {
    await portal(page, '', null);
    await expect(page.getByRole('heading', { name: 'Team sign-in' })).toBeVisible();
    return {};
  } },
  { name: 'portal-overview', kind: 'portal', open: async ({ page }) => { await portal(page, '#overview'); return { mask: lastSeen(page) }; } },
  { name: 'portal-event-signups', kind: 'portal', open: async ({ page }) => {
    await portal(page, '#event/jun15');
    await expect(page.getByRole('searchbox', { name: 'Find a sign-up' })).toBeVisible();
    return {};
  } },
  { name: 'portal-event-results', kind: 'portal', open: async ({ page }) => {
    await portal(page, '#event/oct14/results');
    await expect(page.getByText('Live on the site', { exact: true })).toBeVisible();
    return {};
  } },
  { name: 'portal-event-details', kind: 'portal', open: async ({ page }) => {
    await portal(page, '#event/jun15/details');
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('June Circuit');
    return {};
  } },
  { name: 'portal-event-photos', kind: 'portal', open: async ({ page }) => {
    await portal(page, '#event/feb22/photos');
    await expect(page.getByRole('textbox', { name: 'Alt text' }).first()).toBeVisible();
    return {};
  } },
  { name: 'portal-email-composer', kind: 'portal', open: async ({ page }) => {
    await portal(page, '#event/jun15');
    await page.getByRole('button', { name: 'Email entrants' }).click();
    const composer = page.getByRole('region', { name: 'Email entrants' });
    await expect(composer.getByRole('textbox', { name: 'Subject' })).toBeVisible();
    return {};
  } },
  { name: 'portal-messages', kind: 'portal', open: async ({ page }) => {
    await portal(page, '#messages');
    await expect(page.getByRole('region', { name: 'Messages' }).getByRole('listitem').first()).toBeVisible();
    return {};
  } },
  { name: 'portal-team', kind: 'portal', open: async ({ page }) => {
    // As the seed left them, whichever views ran first (from step 28 the views run by owning step, and staff sign in
    // earlier): the staff member has not signed in yet.
    sql.run("update public.staff set last_seen_at = null where role = 'staff';");
    await portal(page, '#team');
    await expect(page.getByRole('heading', { name: 'Team', exact: true })).toBeVisible();
    return { mask: lastSeen(page) };
  } },
  { name: 'portal-media', kind: 'portal', open: async ({ page }) => {
    await portal(page, '#media');
    await expect(page.getByRole('heading', { name: 'Photos and video', exact: true })).toBeVisible();
    return {};
  } },

  // ------------------------------------------------------------------ Editor Mode
  ...EDITOR,

  // ------------------------------------------------------------------ layouts, the library and the banner (step 13)
  ...STEP13,

  // ------------------------------------------------------------------ the switches with Dusk (step 14)
  ...STEP14,

  // ------------------------------------------------------------------ the forms' questions and the waiver (step 15)
  ...STEP15,

  // ------------------------------------------------------------------ the portal in five places (step 23)
  ...STEP23,
];
// ------------------------------------------------------------------ the three other colour sets (step 14, the sets from 28)
// (The views of steps 14 and 15 are not repeated here: sound-off-reel's set views are made in step 30's block, and
// water-off-top's and the forms' in step 36's; sign-up's second step with questions is taken in High contrast above.)
VIEWS.push(...THEMES_14.flatMap((id) => VIEWS.filter((v) => v.kind === 'public' && v.only !== 'screens' && !v.theme && !STEP14.includes(v) && !STEP15.includes(v)).map((v) => themed(v, id))));

// ------------------------------------------------------------------ event day (step 24)
// The door screen as a phone at the door shows it (390) and at 1440; a sign-up that owes, found by name; the walk-up
// form's first two steps, filled in; and a heat of results put in the rows from a pasted list (not saved, so the
// results the other views show stay as they are). Staff do the day-of work, so staff sign in. Taken as step 23's are,
// with the five places in the bar (Events marked).

async function doorScreen(page) {
  await places(page, '#event/jun15/door', 'staff');
  await expect(page.getByRole('heading', { level: 1, name: 'June Circuit' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Find someone' })).toBeFocused();
}

async function walkUpFilled(page) {
  await doorScreen(page);
  await page.getByRole('button', { name: 'Add a walk-up' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Rowan Hale');
  await page.getByRole('button', { name: 'Add a person' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).nth(1).fill('Ellis Hale');
  await page.getByRole('group', { name: 'Adult or youth' }).nth(1).getByRole('radio', { name: 'Youth' }).check();
  await page.getByRole('textbox', { name: 'Email, for the pass' }).fill('rowan.hale@example.com');
}

const STEP24 = [
  { name: 'portal-door', kind: 'portal-places', open: async ({ page }) => { await doorScreen(page); return {}; } },
  { name: 'portal-door-found', kind: 'portal', open: async ({ page }) => {
    await doorScreen(page);
    await page.getByRole('searchbox', { name: 'Find someone' }).fill('delgado');
    await expect(page.getByRole('group', { name: 'Owes $40.00' })).toBeVisible();
    await settle(page);
    // The seed's pass codes are fixed (test/fixtures/seed.json, from step 25): the line with the last four shows.
    return {};
  } },
  { name: 'portal-door-walkup', kind: 'portal', open: async ({ page }) => {
    await walkUpFilled(page);
    await settle(page);
    return {};
  } },
  { name: 'portal-door-waiver', kind: 'portal', open: async ({ page }) => {
    await walkUpFilled(page);
    await page.getByRole('button', { name: 'Next: hand them the phone' }).click();
    await expect(page.getByRole('heading', { name: 'Read and sign' })).toBeFocused();
    await settle(page);
    return {};
  } },
  { name: 'portal-results-heat', kind: 'portal', open: async ({ page }) => {
    await places(page, '#event/nov08/results', 'staff');
    await expect(page.getByRole('heading', { name: 'Enter a heat · 400m Run' })).toBeVisible();
    await page.getByRole('button', { name: 'Paste a list' }).click();
    await page.getByRole('textbox', { name: 'Paste a list' }).fill('Ana Ruiz, 1:18\nBen Ortiz\t1:24\nCy Lam, soon');
    await page.getByRole('button', { name: 'Put them in the rows' }).click();
    await expect(page.getByText(/^Line 3: /)).toBeVisible();
    await settle(page);
    return { target: page.locator('.res-heat'), scope: '.res-heat' };
  } },
];
VIEWS.push(...STEP24);
// ------------------------------------------------------------------ sign-ups (step 25)
// The waitlist's form and its done screen on the full Sprint Heat (390 and 1440, and in each new theme for the
// accessibility check); the portal's Waitlist part, a sign-up with the team's note, and New event filled from an
// earlier one (390). Every time the portal shows is pinned: the entries are put in with their own moments, and
// removed again by done().
const WAITLIST_VIEW = 'view.waitlist.';
async function waitlistForm(page) {
  await home(page);
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Sprint Heat', exact: true }) })
    .getByRole('button', { name: 'Register' }).click();
  const d = page.getByRole('dialog', { name: 'Waitlist' });
  await expect(d.getByRole('heading', { name: 'This event is full' })).toBeVisible();
  await d.getByRole('combobox', { name: 'Adults' }).selectOption('2');
  await d.getByRole('combobox', { name: 'Youth' }).selectOption('1');
  await d.getByRole('textbox', { name: 'Your name' }).fill('Rowan Tidewater');
  await d.getByRole('textbox', { name: 'Email' }).fill(`${WAITLIST_VIEW}rowan@example.com`);
  return d;
}
function clearWaitlist() {
  sql.run(`delete from public.waitlist where email like ${sql.literal(`${WAITLIST_VIEW}%`)}`);
}
/** Three entries on Sprint Heat, joined on the seed's moment, one offered a spot by Jordan an hour later. */
function waitlistEntries() {
  clearWaitlist();
  const at = (h) => sql.literal(new Date(Date.parse('2026-12-01T15:00:00Z') + h * 3_600_000).toISOString());
  const staff = `(select id from public.staff where email = 'staff@example.com')`;
  sql.run(`insert into public.waitlist (event_id, request_id, created_at, name, email, phone, adults, youth, offers, offered_at, offered_by)
    select e.id, gen_random_uuid(), v.created_at::timestamptz, v.name, v.email, v.phone, v.adults, v.youth, v.offers, v.offered_at::timestamptz, case when v.offers > 0 then ${staff} end
      from public.events e, (values
        (${at(0)}, 'Rowan Tidewater', '${WAITLIST_VIEW}rowan@example.com', '904 555 0142', 2, 1, 1, ${at(2)}),
        (${at(1)}, 'Ellis Brightwater', '${WAITLIST_VIEW}ellis@example.com', null, 1, 0, 0, null),
        (${at(3)}, 'Sasha Fernley', '${WAITLIST_VIEW}sasha@example.com', null, 1, 1, 0, null)
      ) as v (created_at, name, email, phone, adults, youth, offers, offered_at)
     where e.slug = 'jun29';`);
}

const STEP25 = [
  { name: 'waitlist-form', kind: 'public', open: async ({ page }) => {
    const d = await waitlistForm(page);
    await settle(page);
    return { target: d, scope: '#sc-wait', done: clearWaitlist };
  } },
  { name: 'waitlist-done', kind: 'public', open: async ({ page }) => {
    clearWaitlist();
    const d = await waitlistForm(page);
    await d.getByRole('button', { name: 'Join the waitlist' }).click();
    await expect(d.getByRole('heading', { name: "You're on the list" })).toBeVisible();
    await settle(page);
    return { target: d, scope: '#sc-wait', done: clearWaitlist };
  } },
  { name: 'portal-waitlist', kind: 'portal', open: async ({ page }) => {
    waitlistEntries();
    await portal(page, '#event/jun29/waitlist');
    await expect(page.getByText('No spots free, 3 waiting.', { exact: true })).toBeVisible();
    return { done: clearWaitlist };
  } },
  { name: 'portal-signup-note', kind: 'portal', open: async ({ page }) => {
    const reg = await registerByApi(page.request, { event: 'jun15', email: 'note.view@example.com', people: [{ name: 'Marlow Kestrel', division: 'adult' }] });
    const at = sql.literal(NOW.toISOString());
    sql.run(`update public.registrations set pass_code = 'SC-3456-789A-FHKM', created_at = ${at}, waiver_signed_at = ${at},
        team_note = 'Needs the ramp at the north gate. Their sister signs up on the night.', team_note_at = ${at},
        team_note_by = (select id from public.staff where email = 'staff@example.com')
      where pass_code = ${sql.literal(reg.pass_code)};
      update public.email_log set created_at = ${at} where registration_id = (select id from public.registrations where pass_code = 'SC-3456-789A-FHKM');
      update public.email_log_recipients set created_at = ${at}, attempted_at = case when attempted_at is null then null else ${at}::timestamptz end
       where log_id in (select l.id from public.email_log as l join public.registrations as r on r.id = l.registration_id where r.pass_code = 'SC-3456-789A-FHKM');`);
    await portal(page, '#event/jun15');
    const toggle = page.getByRole('button', { name: /^Marlow Kestrel/ }).first();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/^Written .+ by Jordan Saltmarsh\.$/)).toBeVisible();
    await settle(page);
    return { done: () => sql.run(`delete from public.registrations where pass_code = 'SC-3456-789A-FHKM'`) };
  } },
  { name: 'portal-new-event-from', kind: 'portal', open: async ({ page }) => {
    await portal(page, '#event/jun15/details');
    await page.getByRole('button', { name: 'Make a new event from this one' }).click();
    // New event is drawn once this shows (until then Details' own Name and Date are the ones on screen).
    await expect(page.getByText(/^From June Circuit\. Pick its date/)).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('June Circuit');
    await page.getByRole('textbox', { name: 'Date', exact: true }).fill('2030-12-21');
    await expect(page.getByRole('textbox', { name: 'Web address', exact: true })).toHaveValue('dec21');
    await settle(page);
    return {};
  } },
];
VIEWS.push(...STEP25, ...THEMES_14.flatMap((id) => STEP25.filter((v) => v.kind === 'public').map((v) => themed(v, id))));
// ------------------------------------------------------------------ messages and volunteers (step 26)
// A message with its thread, the reply form, a booking request at Booked (handed to a teammate), the Bookings screen,
// and June Circuit's volunteer list, which is taken at 1440 as well (as the portal's places are). Their messages are
// made here at fixed moments and taken out again by done().

const STAFF_ID = (name) => `(select id from public.staff where display_name = ${sql.literal(name)})`;
const minutesFromNow = (n) => new Date(NOW.getTime() + n * 60_000).toISOString(); // NOW being the browser's fixed clock

/** A message as the site's forms leave one, received at NOW plus `minutes` (or at `at`), with the step 26 columns in
 *  `extra` (SQL values by column). Answers its id. */
function message26({ kind, name, email, phone = null, body = null, details = {}, event = null, minutes = -90, at, status = 'new', extra = {} }) {
  const cols = ['kind', 'from_name', 'from_email', 'from_phone', 'body', 'details', 'status', 'created_at', 'event_id', ...Object.keys(extra)];
  const vals = [kind, name, email, phone, body, JSON.stringify(details), status, at || minutesFromNow(minutes)].map(sql.literal)
    .concat(event ? `(select id from public.events where slug = ${sql.literal(event)})` : 'null', Object.values(extra));
  return sql.value(`insert into public.messages (${cols.join(', ')}) values (${vals.join(', ')}) returning id`);
}

/** A reply on a message, as the portal leaves one once its email has gone: sent by Morgan Tidewell at NOW plus `minutes`. */
function reply26(id, { subject, body, minutes }) {
  const at = sql.literal(minutesFromNow(minutes)), s = sql.literal(subject), b = sql.literal(body), m = sql.literal(id);
  sql.run(`with l as (insert into public.email_log (kind, subject, body, recipient_count, message_id, sent_by, created_at)
                      values ('reply', ${s}, ${b}, 1, ${m}, ${STAFF_ID('Morgan Tidewell')}, ${at}) returning id),
                r as (insert into public.email_log_recipients (log_id, email, status, created_at)
                      select l.id, (select from_email from public.messages where id = ${m}), 'sent', ${at} from l)
           insert into public.message_replies (message_id, staff_id, subject, body, email_log_id, request_id, created_at)
           select ${m}, ${STAFF_ID('Morgan Tidewell')}, ${s}, ${b}, l.id, gen_random_uuid(), ${at} from l`);
}

const forget26 = (names) => () => sql.run(`delete from public.email_log where message_id in (select id from public.messages where from_name in (${names.map(sql.literal).join(', ')}));
  delete from public.messages where from_name in (${names.map(sql.literal).join(', ')})`);

const SCHOOL = { what: 'school', date: '2030-03-06', city: 'Tampa', people: 40, pay: 'host', extras: [], estimate_cents: 95000 };
/** A booking at Booked: its day and start time at the venue, and its price in cents (null: none). */
const BOOKED = (day, time, cents) => ({ stage: `'booked'`, price_cents: String(cents),
  booked_for: `(${sql.literal(`${day} ${time}`)}::timestamp at time zone 'America/New_York')` });

/** One message on the Messages screen (All), opened. */
async function opened26(page, name) {
  await portal(page, '#messages/all');
  const item = page.getByRole('region', { name: 'Messages' }).getByRole('listitem').filter({ has: page.locator('.msg-name', { hasText: name }) });
  await item.locator('summary').first().click();
  return item;
}

VIEWS.push(
  { name: 'portal-message-thread', kind: 'portal', known: 'portal-messages', open: async ({ page }) => {
    const id = message26({ kind: 'contact', name: 'Tess Marlow', email: 'tess.marlow@example.com', minutes: -150,
      body: 'Can my son run with me? He is 11 and has done two 5Ks this year.' });
    reply26(id, { minutes: -35, subject: 'Re: your message to Sunset Circuit',
      body: 'Hi Tess,\n\nYes: from 10 he runs in Youth, and you sign up together on one form.\n\nSee you on the 15th.' });
    sql.run(`update public.messages set status = 'read' where id = ${sql.literal(id)}`);
    const item = await opened26(page, 'Tess Marlow');
    await expect(item.getByRole('list', { name: 'The thread' }).getByRole('listitem')).toHaveCount(2);
    await settle(page);
    return { target: item, scope: 'li.msg:has(ol.thread)', done: forget26(['Tess Marlow']) };
  } },
  { name: 'portal-reply', kind: 'portal', known: 'portal-messages', open: async ({ page }) => {
    message26({ kind: 'contact', name: 'Owen Quay', email: 'owen.quay@example.com', minutes: -50,
      body: 'Where do we park on the night? Our group is coming in two cars.' });
    const item = await opened26(page, 'Owen Quay');
    await item.getByRole('button', { name: 'Reply', exact: true }).click();
    const form = item.getByRole('form', { name: 'Reply to Owen Quay' });
    await form.getByRole('textbox', { name: 'Reply' }).fill('Hi Owen,\n\nPark on 2nd Ave: the lot by the pier fills by 5.\nThe map: https://sunset-circuit.com/#where');
    await page.evaluate(() => document.activeElement?.blur());
    await settle(page);
    return { target: item, scope: 'li.msg:has(form.reply)', done: forget26(['Owen Quay']) };
  } },
  { name: 'portal-booking-booked', kind: 'portal', known: 'portal-messages', open: async ({ page }) => {
    message26({ kind: 'booking', name: 'Priya Lakeside', email: 'priya.lakeside@example.com', phone: '(904) 555-0147', minutes: -240, status: 'read',
      body: 'Field day for our school: two classes, about forty children.', details: SCHOOL,
      extra: { ...BOOKED('2030-03-06', '16:00', 35000), assigned_to: STAFF_ID('Jordan Saltmarsh'), assigned_by: STAFF_ID('Morgan Tidewell'),
        assigned_at: sql.literal(minutesFromNow(-56)) } });
    const item = await opened26(page, 'Priya Lakeside');
    await expect(item.getByRole('radio', { name: 'Booked', exact: true })).toBeChecked();
    await settle(page);
    return { target: item, scope: 'li.msg:has(form.booked-form)', done: forget26(['Priya Lakeside']) };
  } },
  { name: 'portal-bookings', kind: 'portal', open: async ({ page }) => {
    message26({ kind: 'booking', name: 'Priya Lakeside', email: 'priya.lakeside@example.com', minutes: -240, status: 'read',
      body: 'Field day for our school: two classes, about forty children.', details: SCHOOL, extra: BOOKED('2030-03-06', '16:00', 35000) });
    message26({ kind: 'booking', name: 'Cole Brightwater', email: 'cole.brightwater@example.com', minutes: -300, status: 'done',
      body: 'A team morning for our gym members.', details: { ...SCHOOL, what: 'gym', date: '2030-04-20', city: 'Jacksonville Beach', people: 25, estimate_cents: 75000 },
      extra: BOOKED('2030-04-20', '09:30', null) });
    message26({ kind: 'booking', name: 'Mara Seagrove', email: 'mara.seagrove@example.com', minutes: -60 * 24 * 90, status: 'done',
      body: 'A sunset session for our conference, before the dinner.', details: { ...SCHOOL, what: 'conference', date: '2026-10-03', city: 'St. Augustine', people: 60, estimate_cents: 180000 },
      extra: BOOKED('2026-10-03', '11:00', 60000) });
    await portal(page, '#bookings');
    await expect(page.getByRole('heading', { name: 'Coming up' })).toBeVisible();
    await expect(page.locator('[data-bind="bookings"] > ul.msgs > li')).toHaveCount(2);
    await settle(page);
    return { done: forget26(['Priya Lakeside', 'Cole Brightwater', 'Mara Seagrove']) };
  } },
  { name: 'portal-volunteers', kind: 'portal-places', open: async ({ page }) => {
    message26({ kind: 'volunteer', name: 'Noor Bayside', email: 'noor.bayside@example.com', phone: '(904) 555-0162', event: 'jun15', at: '2026-12-03T14:20:00Z', // beside the seed's offers
      body: 'I timed the October one and can do it again.', details: { role: 'timers' }, extra: { volunteer_state: `'confirmed'` } });
    sql.run(`update public.messages set volunteer_state = 'confirmed' where from_name = 'Iris Calloway'`);
    // And an offer the team does not need (step 36), so the list holds one in each state: the seed's other offer is
    // still Offered.
    message26({ kind: 'volunteer', name: 'Wren Ashcombe', email: 'wren.ashcombe@example.com', event: 'jun15', at: '2026-12-04T15:10:00Z', status: 'read',
      details: { role: 'setup' }, extra: { volunteer_state: `'not_needed'` } });
    await portal(page, '#event/jun15/volunteers');
    await expect(page.getByRole('region', { name: 'Timers' }).getByRole('listitem')).toHaveCount(2);
    await expect(page.getByRole('region', { name: 'Setup' }).getByRole('listitem')).toHaveCount(1);
    await settle(page);
    return { done: () => {
      forget26(['Noor Bayside', 'Wren Ashcombe'])();
      sql.run(`update public.messages set volunteer_state = null where from_name = 'Iris Calloway'`);
    } };
  } },
);

// ------------------------------------------------------------------ Numbers and Activity (step 27)
// Numbers shows two past events made by hand (test/fixtures/numbers.mjs), the fall run with the spring run laid over
// it: their numbers never move, and the chart does not depend on today. Activity shows ten rows pinned to two days
// around NOW, in the seed's two team members' names, with every other row of the audit log taken out first (the
// sign-ins of the views before it carry the real clock's times). Taken as step 23's are, with the five places in the bar
// (More marked); staff's at 390 only.

const NUMBERS = 'num-';
function numbersEvents() {
  sql.run(numbersGoneSql(NUMBERS));
  sql.run(numbersSql(NUMBERS));
  return () => sql.run(numbersGoneSql(NUMBERS));
}
async function numbersOpen(page, role) {
  const done = numbersEvents();
  await places(page, `#numbers/${NUMBERS}fall${role === 'owner' ? `?compare=${NUMBERS}spring` : ''}`, role);
  await expect(page.getByRole('heading', { name: 'Sign-ups over time' })).toBeVisible();
  return done;
}

/** The ten rows Activity shows: [New York time, who (owner, staff or nobody), action, target, details]. */
function activitySql() {
  const ev = (slug) => `(select id from public.events where slug = ${sql.literal(slug)})`;
  const who = { owner: `(select id from public.staff where role = 'owner' order by created_at limit 1)`,
    staff: `(select id from public.staff where role = 'staff' order by created_at limit 1)`, none: 'null' };
  const rows = [
    ['2030-01-10 19:02', 'owner', 'checkin', `'registration', gen_random_uuid()`, `jsonb_build_object('event_id', ${ev('jun15')}, 'people', 3)`],
    ['2030-01-10 18:40', 'staff', 'payment', `'registration', gen_random_uuid()`,
      `jsonb_build_object('event_id', ${ev('jun15')}, 'from', 'unpaid', 'to', 'paid', 'method', 'cash')`],
    ['2030-01-10 12:05', 'owner', 'site_published', `'site_version', gen_random_uuid()`, `jsonb_build_object('version', 7)`],
    ['2030-01-10 09:30', 'owner', 'email_queued', `'email', gen_random_uuid()`, `jsonb_build_object('event_id', ${ev('jun15')}, 'recipients', 24)`],
    ['2030-01-10 08:45', 'owner', 'sign_in', `'staff', ${who.owner}`, `'{}'::jsonb`],
    ['2030-01-09 16:20', 'staff', 'result_added', `'result', gen_random_uuid()`, `jsonb_build_object('event_id', ${ev('nov08')})`],
    ['2030-01-09 15:10', 'owner', 'event_updated', `'event', ${ev('jul20')}`,
      `jsonb_build_object('fields', jsonb_build_array('status'), 'status_from', 'draft', 'status_to', 'open')`],
    ['2030-01-09 11:00', 'none', 'payment_captured', `'payment', gen_random_uuid()`, `jsonb_build_object('event_id', ${ev('jun15')})`],
    ['2030-01-09 10:15', 'owner', 'staff_added', `'staff', ${who.staff}`, `jsonb_build_object('role', 'staff')`],
    ['2030-01-09 09:00', 'owner', 'media_uploaded', `'media', gen_random_uuid()`, `jsonb_build_object('kind', 'photo')`],
  ];
  return `begin;
delete from public.audit_log;
insert into public.audit_log (created_at, staff_id, action, target_type, target_id, details) values
${rows.map(([at, by, action, target, details]) => `  ((${sql.literal(at)}::timestamp at time zone 'America/New_York'), ${who[by]}, ${sql.literal(action)}, ${target}, ${details})`).join(',\n')};
commit;`;
}

VIEWS.push(
  { name: 'portal-numbers', kind: 'portal-places', open: async ({ page }) => ({ done: await numbersOpen(page, 'owner') }) },
  { name: 'portal-numbers-table', kind: 'portal-places', open: async ({ page }) => {
    const done = await numbersOpen(page, 'owner');
    await page.getByRole('button', { name: 'Show as a table' }).click();
    await expect(page.getByRole('table', { name: 'Numbers Fall Run: sign-ups per day' })).toBeVisible();
    await settle(page);
    return { done };
  } },
  { name: 'portal-numbers-staff', kind: 'portal', open: async ({ page }) => ({ done: await numbersOpen(page, 'staff') }) },
  { name: 'portal-activity', kind: 'portal-places', open: async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await signIn(page, 'owner');
    sql.run(activitySql());
    await places(page, '#activity', null);
    await expect(page.getByText('Morgan checked in 3 people at the June Circuit')).toBeVisible();
    return {};
  } },
);

// ══════════════════════════════════════════════════════════════════ the views by owning step (0.6, from step 28)
// Every view belongs to the step of 0.6 that brings it into the new look and remakes its screenshots
// (docs/design/0.6/coverage.md, "The screenshot views and their owners"). The views above stay where the step that made
// them put them; each block below names the views one step owns, and a step of 0.6 adds its new views inside its own
// block (as objects in its list), and nowhere else, so 29 to 35 do not collide. A view's set views (high-contrast-… and
// the other sets') go with it. VIEWS runs in the blocks' order. Every view is owned exactly once: a view left out, or
// named twice, stops the run.
const BY_STEP = [];
/** A step's views: names of views above (a RegExp for a family), then any view objects of its own. */
const owns = (step, views) => BY_STEP.push({ step, views });

// ── views: step 28 (the look's foundation) ──
// The kit page (scripts/kit-page.mjs, served with the fakes only): every component of the kit in each colour set.
const KIT_SETS = { dusk: 'Dusk', graphite: 'Graphite', sunrise: 'Sunrise', 'high-contrast': 'High contrast' };
const kit = (id) => ({ name: `kit-${id}`, kind: 'public', known: 'kit', open: async ({ page }) => {
  await page.goto(`/__test/kit?set=${id}`);
  await expect(page.getByRole('heading', { name: KIT_SETS[id], level: 1, exact: true })).toBeVisible();
  await expect(page.locator('main.kit')).toHaveAttribute('data-set', id);
  return {};
} });
owns(28, Object.keys(KIT_SETS).map(kit));
// Every view of the portal and of Editor Mode the accessibility check looks at, again in each portal colour set but
// Dusk (axe only; <set>-<view>, owned with its view). A person's set is kept on their browser (sc-portal-set), so it is
// put there before the page opens; Editor Mode's preview shows the site's set, and axe leaves the frame out anyway.
const PORTAL_KINDS = ['portal', 'portal-places', 'editor', 'editor-wide', 'editor-phone'];
function inPortalSet(view, id) {
  return { ...view, name: `${id}-${view.name}`, portalSet: id, known: view.known || view.name, only: 'a11y',
    open: async (args) => {
      await args.page.addInitScript((set) => { try { localStorage.setItem('sc-portal-set', set); } catch { /* Dusk */ } }, id);
      const shown = await view.open(args);
      await expect(args.page.locator('html')).toHaveAttribute('data-portal-set', id);
      return shown;
    } };
}
VIEWS.push(...THEMES_14.flatMap((id) => VIEWS.filter((v) => PORTAL_KINDS.includes(v.kind) && v.only !== 'screens').map((v) => inPortalSet(v, id))));
// ── end: step 28 ──

// ── views: step 29 (the home page, top half) ──
// home, home-coming-soon and fallback are remade by 29 and again by 30, after rebasing on 29.
// home-menu: the phone menu open, as the screen shows it (390 only: a computer has no menu). board-claimed: the board
// after this visitor claimed the seed's unclaimed result (Claimed · staff to confirm); the claim is taken out again
// afterwards, so the portal's views see the messages as the seed left them. Both again in each set, for axe.
WIDTHS['public-phone'] = [390];
WIDTHS['public-wide'] = [1440];
const CLAIMANT = 'Avery Dunewood';
const STEP29 = [
  { name: 'home-menu', kind: 'public-phone', known: 'home', open: async ({ page }) => {
    await home(page);
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'Menu' });
    await expect(menu.getByRole('button', { name: 'Close the menu' })).toBeFocused();
    return { screen: true };
  } },
  { name: 'board-claimed', kind: 'public', known: 'home', open: async ({ page }) => {
    const unclaim = () => sql.run(`update public.results set name = null where name like 'Claimant %';
      delete from public.messages where kind = 'claim' and from_name = ${sql.literal(CLAIMANT)};`);
    unclaim();
    await home(page);
    await page.getByRole('radiogroup', { name: 'Event' }).first().getByRole('radio', { name: 'Oct 14' }).check();
    await page.getByRole('tablist', { name: 'Challenge' }).getByRole('tab', { name: 'Squat Jumps' }).click();
    const board = page.getByRole('region', { name: 'Results by challenge' });
    await board.getByRole('button', { name: 'Someone else' }).click();
    await board.getByRole('textbox', { name: 'Name to show' }).fill(CLAIMANT);
    await board.getByRole('button', { name: 'Claim', exact: true }).click();
    await expect(board.getByRole('row', { name: new RegExp(`${CLAIMANT} Claimed`) })).toBeVisible();
    // The toast saying it was sent goes after 4.2 s (to opacity 0, which Playwright still counts as shown).
    await expect(page.locator('.sc-toast')).not.toHaveClass(/\bon\b/, { timeout: 10_000 });
    const section = page.locator('#board');
    await section.scrollIntoViewIfNeeded();
    return { target: section, scope: '#board', done: unclaim };
  } },
];
owns(29, ['home', 'home-coming-soon', 'fallback', 'banner-gold', 'banner-coral', 'banner-night', 'water-off-top',
  'layout-hero-centred', 'layout-intro-centred', 'layout-records-grid', 'layout-records-carousel', 'layout-lanes-across',
  ...STEP29, ...THEMES_14.flatMap((id) => STEP29.map((v) => themed(v, id)))]);
// ── end: step 29 ──

// ── views: step 30 (the home page, bottom half, and the library) ──
// home, home-coming-soon and fallback are 29's and remade by 30. faq-open: the FAQ with a search that matches and its
// answers open, the matches marked. book-estimate: Book the Circuit with an offer chosen, guests paying and an extra
// ticked, so the estimate well is filled. Both in each set too; and, for axe only, every library view, the bottom
// half's other layouts and the reel with Sound off in each set (the library views have no screenshots in the sets).
const STEP30 = [
  { name: 'faq-open', kind: 'public', known: 'home', open: async ({ page }) => {
    await home(page);
    const faq = page.locator('#faq');
    await faq.getByRole('searchbox', { name: 'Search the questions' }).fill('park');
    await expect(faq.locator('details[open] mark').first()).toBeVisible();
    await faq.scrollIntoViewIfNeeded();
    return { target: faq, scope: '#faq' };
  } },
  { name: 'book-estimate', kind: 'public', known: 'home', open: async ({ page }) => {
    await home(page);
    const book = page.locator('#book');
    await book.getByRole('group', { name: 'What are you planning?' }).getByRole('radio', { name: /^Gyms / }).check();
    await book.getByRole('group', { name: 'Who pays?' }).getByRole('radio', { name: 'Guests pay an entry fee when they register' }).check();
    await book.getByRole('group', { name: 'Add to the day' }).getByRole('checkbox').first().check();
    await expect(book.locator('.est .lk-num')).toBeVisible();
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await book.scrollIntoViewIfNeeded();
    return { target: book, scope: '#book' };
  } },
];
const MINE_30 = /^(sound-off-reel|layout-(events-left|reel-above|book-left|crew-left|faq-one)|library-.*)$/;
owns(30, ['sound-off-reel', 'layout-events-left', 'layout-reel-above', 'layout-book-left', 'layout-crew-left', 'layout-faq-one',
  /^library-/, 'home-everything', ...STEP30,
  ...THEMES_14.flatMap((id) => STEP30.concat(VIEWS.filter((v) => !v.theme && MINE_30.test(v.name))).map((v) => themed(v, id)))]);
// ── end: step 30 ──

// ── views: step 31 (the windows, the gallery, the pay page, previews) ──
// signup-done: sign-up finished, its pass code pinned (the server's own code is random; the sign-up is removed again).
// privacy-window: the footer's window; photo-privacy-window: step 3 left without the photo box
// ticked. pay-pending, pay-declined and pay-not-found: the pay page's other states, through the PayPal fake (and a
// token no sign-up has). preview-banner: a draft shared with "Copy a preview link", its bar over the page as the screen
// shows it (its set views are step 36's); preview-ended: a preview address that has ended (its page has no document, so
// it has no set but Dusk). The windows and the pay states again in each set, for axe only.
const PIN_CODE = 'SC-3456-789A-FHKM';
async function payState(page, request, outcome) {
  const reg = await registerByApi(request, { event: 'jun15', email: 'pay.page@example.com', people: [{ name: 'Sky Paywell', division: 'adult' }, { name: 'Bay Paywell', division: 'youth' }] });
  const token = sql.value(`select pay_token from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`);
  const { routePayPal } = await import('./fixtures.js'); // imported here, in step 31's own block
  await routePayPal(page, outcome);
  await page.clock.setFixedTime(NOW);
  await page.goto(`/pay#${token}`);
  await page.getByRole('button', { name: 'Pay $30 with PayPal' }).click();
  return { done: () => sql.run(`delete from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`) };
}
const STEP31 = [
  { name: 'signup-done', kind: 'public', open: async ({ page }) => {
    let real = null;
    await page.route('**/api/register', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (body?.registration?.pass_code) { real = body.registration.pass_code; body.registration.pass_code = PIN_CODE; }
      return route.fulfill({ response, json: body });
    });
    const { target: d } = await signUpAt(page, 4);
    await d.getByRole('button', { name: 'Register', exact: true }).click();
    await expect(d.getByRole('heading', { name: 'You are in.' })).toBeVisible();
    await expect(d.getByRole('img', { name: `Check-in code ${PIN_CODE}` })).toBeVisible();
    await settle(page);
    return { target: d, scope: '#sc-reg', done: () => real && sql.run(`delete from public.registrations where pass_code = ${sql.literal(real)}`) };
  } },
  { name: 'privacy-window', kind: 'public', open: async ({ page }) => {
    await home(page);
    await page.getByRole('contentinfo').getByRole('button', { name: 'Privacy', exact: true }).click();
    const d = page.getByRole('dialog', { name: 'Privacy' });
    await expect(d.getByRole('heading', { name: 'Privacy' })).toBeVisible();
    await settle(page);
    return { target: d, scope: '#sc-priv' };
  } },
  { name: 'photo-privacy-window', kind: 'public', open: async ({ page }) => {
    const { target: reg } = await signUpAt(page, 3);
    await reg.getByRole('checkbox', { name: /I give permission for photos/ }).uncheck();
    await reg.getByRole('button', { name: 'Continue' }).click();
    const d = page.getByRole('dialog', { name: 'Privacy concerns' });
    await expect(d).toBeVisible();
    await settle(page);
    // The sign-up shows through this window's glass, scrolled wherever Playwright left it to tick the box (273 px, or now
    // and then 23): always at its end.
    await reg.locator('.dlg-b').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    return { target: d, scope: '#sc-photo' };
  } },
  { name: 'pay-pending', kind: 'public', open: async ({ page, request }) => {
    const shown = await payState(page, request, 'pending');
    await expect(page.getByText(/^PayPal is still clearing your payment\./)).toBeVisible();
    await settle(page);
    return shown;
  } },
  { name: 'pay-declined', kind: 'public', open: async ({ page, request }) => {
    const shown = await payState(page, request, 'decline');
    await expect(page.getByText(/^PayPal could not take that payment, so nothing was charged\./)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await settle(page);
    return shown;
  } },
  { name: 'pay-not-found', kind: 'public', open: async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto(`/pay#${'0'.repeat(64)}`);
    await expect(page.getByRole('main').locator('.pay-msg')).toBeVisible();
    await settle(page);
    return {};
  } },
];
const PREVIEWS_31 = [
  { name: 'preview-banner', kind: 'public', known: 'home', open: async ({ page }) => {
    clearSite();
    await page.clock.setFixedTime(NOW);
    await signIn(page, 'owner');
    await siteDoc(page, () => {}, { publish: false });
    pinSite();
    const draft = (await adminCall(page, 'site')).data.draft;
    const link = await adminCall(page, 'site/preview-link', { id: draft.id, kind: 'share', page: 'home' });
    expect(link.status, 'site/preview-link').toBe(200);
    await page.context().clearCookies();
    await page.goto(new URL(link.data.url).pathname + new URL(link.data.url).search);
    await expect(page.getByRole('note')).toHaveText(/^Preview of version 1 \(draft\), not live\. Made /);
    await homeReady(page);
    await settle(page);
    return { screen: true, done: clearSite };
  } },
  { name: 'preview-ended', kind: 'public', open: async ({ page }) => {
    await page.goto('/?preview=v1.ended');
    await expect(page.getByRole('heading', { name: 'This preview has ended' })).toBeVisible();
    await settle(page);
    return {};
  } },
];
owns(31, ['signup-step-1', 'signup-step-2', 'signup-step-3', 'signup-step-4', 'message-window', 'booking-window', 'volunteer-window',
  'claim-window', 'viewer', 'gallery', 'pay-payable', 'pay-paid', 'pay-online-off', 'waitlist-form', 'waitlist-done',
  'forms-signup-step-1', 'forms-signup-step-2', 'forms-signup-step-4', 'forms-booking', 'forms-volunteer', 'forms-contact',
  ...STEP31, ...PREVIEWS_31, ...THEMES_14.flatMap((id) => STEP31.map((v) => themed(v, id)))]);
/** A window, its glass and its rounded corners are drawn over the page behind it. The screenshot hides parts of that
 *  page as it is taken (still.css and on-its-own.css: the water, the header, the tide pattern), and the window was drawn
 *  one of two ways, a few levels apart at its rounded edges (corners, fields, the buttons' shadows), depending on
 *  whether it had been drawn again over the page as hidden before the picture: forms-signup-step-1 at 390 on CI, and
 *  about five times in ten at 1440 here. With a window open, the view hides the same parts first (on-its-own.css's
 *  only for a window taken on its own), waits for the window's own animations to end and for two frames, so the
 *  screenshot changes nothing and the window is always drawn the same way. */
async function steadyWindow(page, onItsOwn) {
  // Screenshots only: axe (which opens the same views) is to see the page whole.
  const { test } = await import('@playwright/test');
  if (test.info().project.name !== 'visual') return;
  if (!(await page.locator('dialog.sc-dlg[open]').count())) return;
  await page.evaluate(async (onItsOwn) => {
    const sheet = [...document.styleSheets].find((s) => { try { return s.cssRules && s.href && new URL(s.href).origin === location.origin; } catch { return false; } });
    const rules = ['#sea{visibility:hidden!important}'];
    if (onItsOwn) rules.push('.top,.dock{visibility:hidden!important}', 'body::before,.lk-ground::before{visibility:hidden!important}');
    for (const rule of rules) sheet.insertRule(rule, sheet.cssRules.length);
    const running = [];
    for (const d of document.querySelectorAll('dialog.sc-dlg[open]')) {
      for (const a of d.getAnimations({ subtree: true })) {
        if (a.effect && a.effect.getComputedTiming().endTime !== Infinity) running.push(a.finished.catch(() => {}));
      }
    }
    await Promise.all(running);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, onItsOwn);
}
for (const v of VIEWS) {
  if (v.kind !== 'public') continue;
  const open = v.open;
  v.open = async (args) => {
    const shown = await open(args);
    await steadyWindow(args.page, Boolean(shown && shown.target && !shown.screen));
    return shown;
  };
}
// ── end: step 31 ──

// ── views: step 32 (the portal's frame and quick places) ──
// Step 32 draws the frame (the top bar, the five places, the titles, "?") and the quick places in the 0.6 look. Every
// view it owns is taken at 390 and 1440 (portal-places) with all five places in the bar, so the frame is seen as both a
// phone and a computer show it; its views' set views (axe) follow. New: portal-password (Change password, from More),
// portal-colours (the four sets as cards, on their own), portal-help-topic (one topic's steps), all at 390, and
// portal-computer-today (Today as a computer's screen shows it, the bar at the top, 1440 only). portal-today is also
// photographed in Graphite, Sunrise and High contrast at 390, and portal-computer-today in Sunrise at 1440 (named
// <set>-<view>, like the set views axe sees).
const MINE_32 = ['portal-sign-in', 'portal-overview', 'portal-today', 'portal-today-staff', 'portal-today-empty', 'portal-events',
  'portal-bookings', 'portal-booking-booked', 'portal-messages', 'portal-messages-volunteers', 'portal-messages-answers',
  'portal-message-thread', 'portal-reply', 'portal-more', 'portal-setup', 'portal-payments', 'portal-search', 'portal-help', 'portal-team'];
const base32 = (v) => (v.portalSet ? v.name.slice(v.portalSet.length + 1) : v.name);
/** Puts Editor Mode's tab back after a view from before step 12 opened (portal() hides it). */
const allPlaces = async (page) => {
  const tab = page.locator('.ad-tabs a[data-tab="editor"]');
  if (await tab.count()) await tab.evaluate((el) => { el.style.removeProperty('display'); });
};
/**
 * Lays the places out afresh once everything is in. On a computer they are centred glass tabs: putting Editor's tab back
 * and Messages' count arriving move them after a first paint, and Chromium can leave a letter's edge pixels where it was
 * (as the Publish sheet did, docs/testing.md), so the bar is drawn whole once more before the picture.
 */
const relayTabs = (page) => page.evaluate(async () => {
  const bar = document.querySelector('.ad-tabs');
  if (!bar) return;
  bar.style.setProperty('display', 'none', 'important');
  void document.body.offsetHeight;
  bar.style.removeProperty('display');
  void document.body.offsetHeight;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
});
for (const v of VIEWS) {
  if (!MINE_32.includes(base32(v))) continue;
  if (v.kind === 'portal') v.kind = 'portal-places';
  if (v.portalSet) continue; // a set view calls its view's open, wrapped below
  const open = v.open;
  v.open = async (args) => {
    const shown = await open(args);
    await allPlaces(args.page);
    await settle(args.page);
    await relayTabs(args.page);
    return shown;
  };
}
WIDTHS['portal-wide'] = [1440];
const STEP32 = [
  { name: 'portal-password', kind: 'portal', open: async ({ page }) => {
    await places(page, '#more');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('heading', { name: 'Set a new password', level: 1 })).toBeVisible();
    await settle(page);
    await relayTabs(page);
    return {};
  } },
  { name: 'portal-colours', kind: 'portal', open: async ({ page }) => {
    await places(page, '#more');
    const group = page.getByRole('group', { name: 'Portal colours' });
    // The set this browser uses is the checked one (Dusk here; the set's own in each set's copy).
    await expect(group.getByRole('radio', { checked: true })).toHaveCount(1);
    return { target: group, scope: '.set-pick' };
  } },
  { name: 'portal-help-topic', kind: 'portal', open: async ({ page }) => {
    await places(page, '#help/checkin');
    await expect(page.getByRole('link', { name: 'Take me there' })).toBeVisible();
    await relayTabs(page);
    return {};
  } },
  { name: 'portal-computer-today', kind: 'portal-wide', open: async ({ page }) => {
    await places(page, '#today');
    await todayShown(page);
    await settle(page);
    await relayTabs(page);
    return { screen: true };
  } },
];
/** A screenshot of a view in a portal colour set: the set view axe already sees, photographed (screens only). */
const shotInSet = (view, id, kind) => ({ ...inPortalSet(view, id), kind, only: 'screens' });
const today32 = VIEWS.find((v) => v.name === 'portal-today');
owns(32, [...MINE_32, ...STEP32, ...THEMES_14.flatMap((id) => STEP32.map((v) => inPortalSet(v, id))),
  ...THEMES_14.map((id) => shotInSet(today32, id, 'portal-places')), shotInSet(STEP32[3], 'sunrise', 'portal-wide')]);
// ── end: step 32 ──

// ── views: step 33 (an event, and event day) ──
// Step 33 draws an event's screen and event day in the 0.6 look. Every view it owns is taken at 390 and 1440
// (portal-places) with all five places in the bar, as step 32's are, but for the two in PHONE_33 (390 only); its
// views' set views (axe) follow. New, at 390: portal-signup-open (a sign-up open: people, payment, answers, note),
// portal-remove (Remove's alert), portal-door-offline (no signal: the chip and a check-in waiting to send),
// portal-results-claims (a claim to check at the top of Results) and portal-new-event (the form, with the earlier
// events to start from). portal-door and portal-door-found are also photographed in Sunrise and High contrast, and
// portal-event-signups in Graphite (390, <set>-<view>).
const MINE_33 = ['portal-event-signups', 'portal-event-results', 'portal-event-details', 'portal-event-photos', 'portal-signup-answers',
  'portal-waiver-window', 'portal-signup-note', 'portal-door', 'portal-door-found', 'portal-door-walkup', 'portal-door-waiver',
  'portal-results-heat', 'portal-waitlist', 'portal-volunteers', 'portal-new-event-from'];
// A sign-up's answers and the waiver it accepted are photographed on a phone only: they open a sign-up in the phone's
// list, which a computer shows as a table.
const PHONE_33 = ['portal-signup-answers', 'portal-waiver-window'];
/**
 * Lays the screen on show out afresh once everything is in. Its glass buttons and tabs were drawn one of two ways, a
 * pixel apart in their letters, in some runs and not others (the Refresh button and the parts' tabs, Scan a pass, the
 * walk-up sheet's corner): the race docs/testing.md tells of for Editor Mode's panes and the Publish sheet. Everything
 * on the screen but what holds the focus is taken out and put back in one go, so the focus stays where it was, and
 * every scroll place inside it (the parts' row) is put back. The page itself is left at its top, as settle() leaves it:
 * a full-page picture taken with the glass scrolled out of the screen (the composer scrolls itself into view) came
 * out one of two ways, and from the top the same way ten times in ten.
 */
const relayScreen33 = (page) => page.evaluate(async () => {
  await document.fonts.ready;
  const on = document.activeElement;
  const out = [];
  const walk = (el) => {
    for (const c of el.children) {
      if (on && c.contains(on)) walk(c);
      else out.push(c);
    }
  };
  for (const s of document.querySelectorAll('.screen:not([hidden])')) walk(s);
  const scrolled = [...document.querySelectorAll('.screen:not([hidden]) *')].filter((el) => el.scrollLeft || el.scrollTop)
    .map((el) => [el, el.scrollLeft, el.scrollTop]);
  const was = out.map((el) => [el.style.getPropertyValue('display'), el.style.getPropertyPriority('display')]);
  for (const el of out) el.style.setProperty('display', 'none', 'important');
  void document.body.offsetHeight;
  out.forEach((el, i) => (was[i][0] ? el.style.setProperty('display', ...was[i]) : el.style.removeProperty('display')));
  void document.body.offsetHeight;
  for (const [el, l, t] of scrolled) { el.scrollLeft = l; el.scrollTop = t; }
  scrollTo({ left: 0, top: 0, behavior: 'instant' });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
});
for (const v of VIEWS) {
  if (!MINE_33.includes(base32(v))) continue;
  if (v.kind === 'portal' && !PHONE_33.includes(base32(v))) v.kind = 'portal-places';
  if (v.portalSet) continue; // a set view calls its view's open, wrapped below
  const open = v.open;
  v.open = async (args) => {
    const shown = await open(args);
    await allPlaces(args.page);
    await settle(args.page);
    await relayTabs(args.page);
    await relayScreen33(args.page);
    return shown;
  };
}
// Step 34's composer opens over an event's screen, whose header and tabs are step 33's glass: once every request is
// answered (settle()), that screen is laid out afresh too. The view itself (what it opens and checks) is step 34's, as
// it was.
for (const v of VIEWS) {
  if (v.name !== 'portal-email-composer') continue;
  const open = v.open;
  v.open = async (args) => {
    const shown = await open(args);
    await settle(args.page);
    await relayScreen33(args.page);
    return shown;
  };
}
/** The seed's Delgado sign-up (three people, $40.00 owed), opened on June Circuit's Sign-ups (at 390). */
async function delgadoOpen(page) {
  await places(page, '#event/jun15');
  await page.getByRole('searchbox', { name: 'Find a sign-up' }).fill('delgado');
  // The one match opens by itself.
  const toggle = page.getByRole('button', { name: /^Rosa Delgado/ }).first();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  return toggle;
}
const CLAIM_33 = 'Robin Saltash';
const forgetClaim33 = () => sql.run(`delete from public.messages where kind = 'claim' and from_name = ${sql.literal(CLAIM_33)}`);
const STEP33 = [
  { name: 'portal-signup-open', kind: 'portal', known: 'portal-event-signups', open: async ({ page }) => {
    await delgadoOpen(page);
    await expect(page.getByRole('group', { name: 'Owes $40.00' })).toBeVisible();
    await settle(page);
    await relayTabs(page);
    return {};
  } },
  { name: 'portal-remove', kind: 'portal', known: 'portal-event-signups', open: async ({ page }) => {
    await delgadoOpen(page);
    await page.getByRole('button', { name: 'Remove this sign-up' }).click();
    const d = page.getByRole('alertdialog', { name: 'Remove this sign-up?' });
    await expect(d.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await settle(page);
    return { target: d, scope: '#rm-dlg' };
  } },
  { name: 'portal-door-offline', kind: 'portal', known: 'portal-door', open: async ({ page }) => {
    await doorScreen(page);
    await page.getByRole('searchbox', { name: 'Find someone' }).fill('delgado');
    await expect(page.getByRole('group', { name: 'Owes $40.00' })).toBeVisible();
    // No signal: the check-in waits on the phone (nothing reaches the server, so the seed stays as it is).
    await page.context().setOffline(true);
    await page.getByRole('button', { name: 'Check in Rosa Delgado, still owes' }).click();
    await expect(page.locator('.door-net')).toHaveText('Offline · 1 to send');
    await settle(page);
    await relayTabs(page);
    return {};
  } },
  { name: 'portal-results-claims', kind: 'portal', known: 'portal-event-results', open: async ({ page }) => {
    forgetClaim33();
    sql.run(`update public.results set name = null where name like 'Claimant %'`); // the seed's unclaimed result
    const rid = sql.value(`select r.id from public.results r join public.events e on e.id = r.event_id
      where e.slug = 'oct14' and r.name is null order by r.challenge, r.id limit 1`);
    const r = await page.request.post('/api/message', { headers: { origin: BASE },
      data: { request_id: randomUUID(), kind: 'claim', name: CLAIM_33, details: { result_id: rid }, website: '' } });
    expect(r.status(), 'api/message').toBe(201);
    sql.run(`update public.messages set created_at = ${sql.literal(NOW.toISOString())} where kind = 'claim' and from_name = ${sql.literal(CLAIM_33)}`);
    await places(page, '#event/oct14/results');
    await expect(page.getByRole('heading', { name: 'A claim to check' })).toBeVisible();
    await settle(page);
    await relayTabs(page);
    return { done: forgetClaim33 };
  } },
  { name: 'portal-new-event', kind: 'portal', open: async ({ page }) => {
    await places(page, '#new-event');
    await expect(page.getByRole('heading', { name: 'Or start from an earlier event' })).toBeVisible();
    await expect(page.locator('.ne-earlier-b').first()).toBeVisible();
    await settle(page);
    await relayTabs(page);
    return {};
  } },
];
for (const v of STEP33) {
  const open = v.open;
  v.open = async (args) => {
    const shown = await open(args);
    await relayScreen33(args.page);
    return shown;
  };
}
const named33 = (name) => VIEWS.find((v) => v.name === name);
owns(33, [...MINE_33, ...STEP33, ...THEMES_14.flatMap((id) => STEP33.map((v) => inPortalSet(v, id))),
  ...['sunrise', 'high-contrast'].flatMap((id) => ['portal-door', 'portal-door-found'].map((n) => shotInSet(named33(n), id, 'portal'))),
  ...THEMES_14.map((id) => shotInSet(named33('portal-event-signups'), id, 'portal-places'))]);
// ── end: step 33 ──

// ── views: step 34 (More's working screens) ──
// Step 34 draws Photos and video, Email, Numbers and Activity in the 0.6 look. Every view it owns is taken at 390 and
// 1440 (portal-places) with all five places in the bar, as 32's and 33's are; its views' set views (axe) follow. The
// composer is now written and previewed, so it shows the preview and the slide to send. New, at 390:
// portal-email-history (the Email screen: a message not finished at the top, with Continue and Stop, then the history),
// portal-email-detail (one message open: Try again and who it went to), portal-email-sending (a message slid to send,
// its batch under way) and portal-media-unfinished (the Unfinished uploads box of Photos and video, with an upload
// that never finished).
// portal-numbers is also photographed in Graphite, Sunrise and High contrast, and portal-email-composer in Sunrise
// (390, <set>-<view>).
const MINE_34 = ['portal-media', 'portal-email-composer', 'portal-numbers', 'portal-numbers-table', 'portal-numbers-staff', 'portal-activity'];
const DOMAIN_34 = 'e2e.sunset-circuit.local'; // FAKE_DOMAIN in scripts/fakes.mjs: an address the fakes take, not a test one
/**
 * June Circuit's five seed sign-ups made emailable (their example.com addresses are test addresses, never emailed),
 * and every email the run has logged so far cleared (the seed has none; earlier views' pass emails, skipped, carry the
 * day's real time). The function returned puts the addresses back and clears the emails the view made.
 */
function mailReady34() {
  const ids = sql.rows(`select r.id from public.registrations r join public.events e on e.id = r.event_id
    where e.slug = 'jun15' and r.contact_email like '%@example.com'`).map((r) => r[0]);
  const list = ids.map((id) => sql.literal(id)).join(', ');
  const swap = (from, to) => (ids.length ? sql.run(`update public.registrations
    set contact_email = replace(contact_email, ${sql.literal(`@${from}`)}, ${sql.literal(`@${to}`)}) where id in (${list})`) : null);
  sql.run('delete from public.email_log;');
  swap('example.com', DOMAIN_34);
  return () => {
    sql.run('delete from public.email_log;');
    swap(DOMAIN_34, 'example.com');
  };
}
/** Opens June Circuit's composer, writes a message and previews it: the slide to send shows. */
async function composed34(page, subject, body) {
  const composer = page.getByRole('region', { name: 'Email entrants' });
  if (!(await composer.isVisible())) await page.getByRole('button', { name: 'Email entrants' }).click();
  await composer.getByRole('textbox', { name: 'Subject' }).fill(subject);
  await composer.getByRole('textbox', { name: 'Message' }).fill(body);
  await composer.getByRole('button', { name: 'Preview' }).click();
  await expect(composer.getByText('5 emails, one to each address, for 5 sign-ups.')).toBeVisible();
  await expect(composer.getByRole('button', { name: 'Send 5 emails' })).toBeVisible();
  return composer;
}
/**
 * On a phone the composer is the whole screen and scrolls on its own, so a full-page picture would show the event under
 * it: at 390 it is photographed as the screen shows it, scrolled so `part` (the slide, or the batch under way) ends just
 * above the screen's foot. On a computer it is a panel in the page, photographed whole.
 */
async function composerScreen34(page, part) {
  const phone = page.viewportSize().width < 1000;
  if (phone) {
    // The places' glass bar floats over the composer's foot (its padding lets the part scroll clear of it): the part
    // ends 16 px above the bar.
    await page.locator(`section.mail [data-part="${part}"]`).evaluate((el) => {
      const box = el.closest('section.mail');
      const bar = document.querySelector('nav.ad-tabs');
      const foot = bar && bar.getBoundingClientRect().height ? bar.getBoundingClientRect().top : box.getBoundingClientRect().bottom;
      box.scrollTop += el.getBoundingClientRect().bottom - (foot - 16);
    });
  }
  return phone;
}
const PARKING_34 = ['Parking at the June Circuit', 'Park in the north lot by the boathouse. The start line opens at 7:30, and the first heat goes at 8:00.'];
/** A message to June Circuit's entrants, made the way the composer makes it, its batches sent until done (or paused). */
async function message34(page, request, subject, body, fail = []) {
  const m = { event: 'jun15', audience: 'all', subject, body, include_pass: false };
  const preview = await adminCall(page, 'email/preview', m);
  expect(preview.status, 'email/preview').toBe(200);
  if (fail.length) expect((await request.post('/__fakes/resend/fail', { data: { names: fail } })).ok()).toBe(true);
  const sent = await adminCall(page, 'email/send', { ...m, request_id: randomUUID(), expected_count: preview.data.emails });
  expect(sent.status, 'email/send').toBe(200);
  for (let i = 0; i < 4; i += 1) {
    const r = await adminCall(page, 'email/continue', { id: sent.data.id });
    expect(r.status, 'email/continue').toBe(200);
    if (!r.data.left || r.data.batch.quota) break;
  }
  return sent.data.id;
}
/** Pins a message's times (and its recipients') to a moment in the fixed clock's week, New York time. */
// The recipients are listed by when they were made, then by their random id: each is made a second after the one before
// it in the order of their addresses (the screen shows the minute), so the list is in the same order on every run.
const pinMail34 = (id, at) => sql.run(`
  update public.email_log set created_at = (${sql.literal(at)}::timestamp at time zone 'America/New_York') where id = ${sql.literal(id)};
  with o as (select id, row_number() over (order by email) - 1 as n from public.email_log_recipients where log_id = ${sql.literal(id)})
  update public.email_log_recipients as r set created_at = (${sql.literal(at)}::timestamp at time zone 'America/New_York') + o.n * interval '1 second',
    claimed_at = case when r.claimed_at is null then null else (${sql.literal(at)}::timestamp at time zone 'America/New_York') end,
    attempted_at = case when r.attempted_at is null then null else (${sql.literal(at)}::timestamp at time zone 'America/New_York') + interval '1 minute' end
    from o where r.id = o.id;`);
/** Which recipient the fakes failed follows the order the batch took them in, which is random: the one failure moves to
 *  the second address in order, its outcome swapped with that recipient's, so the same address fails on every run. */
const failSecond34 = (id) => sql.run(`
  with f as (select id from public.email_log_recipients where log_id = ${sql.literal(id)} and status = 'failed'),
       t as (select id from public.email_log_recipients where log_id = ${sql.literal(id)} order by email offset 1 limit 1),
       pair as (select f.id as fid, t.id as tid from f, t where f.id <> t.id)
  update public.email_log_recipients as r set status = s.status, provider_id = s.provider_id, error_code = s.error_code,
    http_status = s.http_status, attempts = s.attempts, claimed_at = s.claimed_at, attempted_at = s.attempted_at
    from pair, public.email_log_recipients as s
    where (r.id = pair.fid and s.id = pair.tid) or (r.id = pair.tid and s.id = pair.fid);`);
/**
 * The Email screen's history as these views show it: water (all five sent), results (four sent, one the email service
 * had a problem with, which trying again can fix), a test, and parking (two sent before the daily limit: not finished).
 * The fakes answer every failure they are given with 422, which trying again can never fix, so the results' one is
 * written as a 503.
 */
async function history34(page, request) {
  await page.clock.setFixedTime(NOW);
  await signIn(page, 'owner');
  const water = await message34(page, request, 'Bring water: it will be hot', 'There is water at the start line and at the turn, but bring your own bottle too.');
  pinMail34(water, '2030-01-08 16:20');
  const results = await message34(page, request, 'Results are up', 'Every time from Saturday is on the results board now.', ['', 'internal_server_error']);
  sql.run(`update public.email_log_recipients set http_status = 503, error_code = 'http_503' where log_id = ${sql.literal(results)} and status = 'failed'`);
  failSecond34(results);
  pinMail34(results, '2030-01-09 10:05');
  const test = await adminCall(page, 'email/test', { event: 'jun15', audience: 'all', subject: PARKING_34[0], body: PARKING_34[1], include_pass: false, request_id: randomUUID() });
  expect(test.status, 'email/test').toBe(200);
  pinMail34(sql.value("select id from public.email_log where kind = 'test' order by created_at desc limit 1"), '2030-01-10 09:10');
  const parking = await message34(page, request, ...PARKING_34, ['', '', 'daily_quota_exceeded']);
  pinMail34(parking, '2030-01-10 09:30');
  return { results, parking };
}
async function emailScreen34(page) {
  await places(page, '#email', null);
  await expect(page.getByText('Not finished: 2 of 5 emails sent, 3 still queued.')).toBeVisible();
  await expect(page.locator('.mails .mail-item')).toHaveCount(4);
}
const STEP34 = [
  { name: 'portal-email-history', kind: 'portal', open: async ({ page, request }) => {
    const done = mailReady34();
    try {
      await history34(page, request);
      await emailScreen34(page);
      return { done };
    } catch (err) { done(); throw err; }
  } },
  { name: 'portal-email-detail', kind: 'portal', known: 'portal-email-history', open: async ({ page, request }) => {
    const done = mailReady34();
    try {
      await history34(page, request);
      await emailScreen34(page);
      const item = page.locator('.mails .mail-item').filter({ hasText: 'Results are up' });
      await item.locator('summary').click();
      await expect(item.getByRole('button', { name: 'Try the one that failed again' })).toBeVisible();
      await expect(item.getByRole('table', { name: 'Who it went to (5)' })).toBeVisible();
      await settle(page);
      return { done };
    } catch (err) { done(); throw err; }
  } },
  { name: 'portal-email-sending', kind: 'portal', known: 'portal-email-composer', open: async ({ page, request }) => {
    const done = mailReady34();
    try {
      await places(page, '#event/jun15');
      const composer = await composed34(page, ...PARKING_34);
      // The third email meets Resend's rate limit, and so does its one retry: the batch stops there, two sent and three
      // waiting. The page would take the next batch 1.5 seconds later; the wait the server asks for is stretched while
      // the picture is taken, so the message is caught under way.
      await page.route('**/api/admin/email/continue', async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        if (body?.batch && body.left) body.batch.wait_ms = 10 * 60 * 1000;
        await route.fulfill({ response, json: body });
      });
      expect((await request.post('/__fakes/resend/fail', { data: { names: ['', '', 'rate_limit_exceeded', 'rate_limit_exceeded'] } })).ok()).toBe(true);
      await composer.getByRole('button', { name: 'Send 5 emails' }).focus();
      await page.keyboard.press('Enter');
      await expect(composer.getByText('Sending: 2 of 5 emails sent.')).toBeVisible({ timeout: 20_000 });
      await settle(page);
      return { done, screen: await composerScreen34(page, 'run') };
    } catch (err) { done(); throw err; }
  } },
  { name: 'portal-media-unfinished', kind: 'portal', known: 'portal-media', open: async ({ page }) => {
    const path = 'media/e2e-unfinished-view.jpg';
    const done = () => sql.run("delete from public.media where alt = 'E2E upload unfinished view'");
    done();
    sql.run(`insert into public.media (created_at, kind, status, storage, file_pathname, file_type, file_bytes, thumb_pathname, thumb_bytes, width, height, alt)
      values (now() - interval '2 days', 'photo', 'uploading', 'blob', ${sql.literal(path)}, 'image/jpeg', 2000000, ${sql.literal(path)}, 1, 1600, 1200, 'E2E upload unfinished view')`);
    try {
      await places(page, '#media');
      await expect(page.getByRole('heading', { name: 'Unfinished uploads' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Clear unfinished uploads' })).toBeVisible();
      return { done, target: page.locator('.md-unf') };
    } catch (err) { done(); throw err; }
  } },
];
for (const v of VIEWS) {
  if (!MINE_34.includes(base32(v))) continue;
  if (v.kind === 'portal') v.kind = 'portal-places';
  if (v.portalSet) continue; // a set view calls its view's open, wrapped below
  const open = v.open;
  v.open = async (args) => {
    const ready = v.name === 'portal-email-composer' ? mailReady34() : null;
    try {
      const shown = await open(args);
      if (ready) await composed34(args.page, ...PARKING_34);
      await allPlaces(args.page);
      await settle(args.page);
      await relayTabs(args.page);
      if (!ready) return shown;
      const screen = await composerScreen34(args.page, 'slide');
      await relayScreen33(args.page);
      return { ...shown, screen, done: () => { shown.done?.(); ready(); } };
    } catch (err) { ready?.(); throw err; }
  };
}
for (const v of STEP34) {
  const open = v.open;
  v.open = async (args) => {
    const shown = await open(args);
    await settle(args.page);
    await relayTabs(args.page);
    await relayScreen33(args.page);
    return shown;
  };
}
const named34 = (name) => VIEWS.find((v) => v.name === name);
owns(34, [...MINE_34, ...STEP34, ...THEMES_14.flatMap((id) => STEP34.map((v) => inPortalSet(v, id))),
  ...THEMES_14.map((id) => shotInSet(named34('portal-numbers'), id, 'portal')), shotInSet(named34('portal-email-composer'), 'sunrise', 'portal')]);
// ── end: step 34 ──

// ── views: step 35 (Editor Mode) ──
// Step 35 draws Editor Mode in the 0.6 look. Every editor- view above is its own, at the widths its kind gives, and so
// are their set views (axe, made in step 28's block). New, at 390 and 1440: editor-sharing (the search result and the
// shared link drawn as they will look, with a share picture chosen), editor-media (Photos and video: each place a panel
// of media cards), editor-conflict (the sheet when someone else saved the draft first) and editor-find (Find any text
// and its results); their set views follow (axe). editor-outline and editor-publish are also photographed in Graphite,
// Sunrise and High contrast (<set>-<view>, 390 and 1440). editor-panes checks that the preview's page is the site's
// (Dusk, with no set of its own) in every portal set.
const STEP35 = [
  { name: 'editor-sharing', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/sharing', async () => {
      await siteDoc(page, () => {});
      await siteDoc(page, (doc, media) => { doc.meta.share_image = media.photo('c31.jpg'); }, { publish: false });
    });
    const shared = page.getByRole('img', { name: /^How a shared link to the home page may look: .*, with the share picture$/ });
    await expect(shared).toBeVisible();
    await shared.scrollIntoViewIfNeeded();
    await expect.poll(() => shared.locator('img').evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-media', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/media');
    // the group's own heading (on a computer the outline has one of the same name)
    await expect(page.locator('h2.ed-group-h', { hasText: 'Photos and video' })).toBeVisible();
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  // The staff member saves first, from another phone; the owner's Save then finds the draft changed: the sheet, with
  // the owner's change that is not saved, Load theirs and Keep mine.
  { name: 'editor-conflict', kind: 'editor', open: async ({ page, request }) => {
    await editor(page, '#editor/section-hero', async () => {
      await siteDoc(page, () => {});
      await siteDoc(page, (doc) => { doc.words['hero.kicker'] = 'Jacksonville Beach · first Saturday'; }, { publish: false });
    });
    await staffSaves(request, (doc) => { doc.words['hero.kicker'] = 'Jacksonville Beach · every month'; });
    await page.getByRole('textbox', { name: 'The small line above the big line' }).fill('Jacksonville Beach · the last Saturday');
    await counted(page, '1 change');
    await page.getByRole('region', { name: 'Save and publish' }).getByRole('button', { name: 'Save', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Someone else saved the draft' });
    await expect(sheet).toContainText(/Jordan Saltmarsh saved the draft at Jan 10, 12:04\sPM/);
    await expect(sheet.getByRole('button', { name: 'Keep mine' })).toBeVisible();
    await page.evaluate(() => document.activeElement?.blur());
    await blankFrame(page);
    return { target: sheet, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-find', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor');
    await page.getByRole('searchbox', { name: 'Find any text' }).fill('sunset');
    const heading = page.getByRole('heading', { name: 'Find any text', level: 2 });
    await expect(heading).toBeVisible();
    await expect(page.getByRole('button', { name: /^The site's name, beside the logo on every page/ })).toBeVisible();
    await page.evaluate(() => document.activeElement?.blur());
    await heading.scrollIntoViewIfNeeded();
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
];
const named35 = (name) => VIEWS.find((v) => v.name === name);
owns(35, [/^editor-/, ...STEP35, ...THEMES_14.flatMap((id) => STEP35.map((v) => inPortalSet(v, id))),
  ...THEMES_14.flatMap((id) => ['editor-outline', 'editor-publish'].map((name) => shotInSet(named35(name), id, 'editor')))]);
// ── end: step 35 ──

// ── views: step 36 (the coverage map, walked) ──
// Step 36 walks docs/design/0.6/coverage.md and adds a view for what no test showed. New, each again in the three other
// sets for axe:
//   home-scrolled         Book the Circuit with the page scrolled, at 390 and 1440: the header stuck and its current
//                         link, a toast held on the screen, and on a phone the Register bar with the toast above it;
//   signup-error          sign-up's first step with the name left out: the error under its field (390);
//   crew-full             the crew board with a role that needs no one else: its button says Full and is off (390);
//   board-photos          the board on an event with a recap video and a photo (390);
//   gallery-banner        the gallery with the banner on, as the screen shows it (390);
//   portal-sign-in-error  sign-in sent with both fields empty; portal-sign-in-wait: too many tries (390);
//   portal-today-rows     Today with a row of every kind but the waitlist's, whose source could not be read, so "Some
//                         things couldn't be checked." shows; portal-today-no-event: nothing needs you and no event is
//                         coming up (390);
//   portal-payments-flag  Payments with a PayPal payment to check; portal-signup-flag: that payment's flag on its
//                         sign-up (390);
//   portal-message-claim  a claim open in Messages, with its link to the results (390).
// And the set views the earlier steps left out, for axe only: the hero with the water off, the forms' questions and
// the shared preview's bar in the sets they were not scanned in, and Records to beat as a carousel in all four.
const EV_36 = {
  jun15: { slug: 'jun15', name: 'June Circuit', event_date: '2030-06-15' },
  oct14: { slug: 'oct14', name: 'October Circuit', event_date: '2026-10-14' },
  nov08: { slug: 'nov08', name: 'November Circuit', event_date: '2026-11-08' },
  may25: { slug: 'may25', name: 'Spring Circuit', event_date: '2025-05-17' },
};
// A row of every kind but the waitlist's and the flyer's (portal-today-flyer, step 40), in the server's order (ROW_KINDS in
// lib/admin/today.js).
const ROWS_36 = [
  { id: 'claims:oct14', kind: 'claims', count: 2, event: EV_36.oct14 },
  { id: 'messages', kind: 'messages', count: 4, bookings: 1, volunteers: 2, claims: 1 },
  { id: 'mine', kind: 'mine', count: 1 },
  { id: 'bookings', kind: 'bookings', count: 1 },
  { id: 'mark_past:may25', kind: 'mark_past', event: { ...EV_36.may25, updated_at: null } },
  { id: 'results:nov08', kind: 'results', count: 12, event: EV_36.nov08 },
  { id: 'unpaid:jun15', kind: 'unpaid', count: 3, owed_cents: 9000, event: EV_36.jun15 },
  { id: 'volunteers:jun15', kind: 'volunteers', count: 1, event: EV_36.jun15 },
  { id: 'passes', kind: 'passes', count: 3, test_addresses: 2, undeliverable: 1 },
  { id: 'payments', kind: 'payments', count: 1 },
  { id: 'emails', kind: 'emails', count: 1, first: null },
  { id: 'uploads', kind: 'uploads', count: 2 },
  { id: 'draft', kind: 'draft', at: minutesFromNow(-175), by: 'Jordan Saltmarsh', by_you: false }, // 9:05 AM in New York
];
/** Today as an owner, its answer changed by `change(body)` on its way to the page. */
async function today36(page, change) {
  await places(page, '#today');
  // Added after portal()'s own route for this address, so this one answers: it pins the days as that one does.
  await page.route('**/api/admin/today', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    pinned(body);
    change(body);
    if (body.next?.event_date) body.next.days = daysBetween(NOW_DAY, body.next.event_date);
    await route.fulfill({ response, json: body });
  });
  // A click event and no more, so no pointer is left on Refresh.
  await page.locator('[data-screen="today"] [data-act="refresh"]').dispatchEvent('click');
}
/** A PayPal payment to check on the seed's Delgado sign-up: PayPal took $10 less than the sign-up owes, so the payment
 *  was flagged and the sign-up left unpaid. Answers what takes the payment out again. */
function flag36() {
  const done = () => sql.run(`delete from public.payments where order_id = 'VIEW36ORDER'`);
  done();
  const at = sql.literal(minutesFromNow(-120)); // 10:00 AM in New York
  sql.run(`insert into public.payments (created_at, updated_at, registration_id, event_id, pass_code, environment, attempt, order_id, status,
      amount_cents, capture_id, captured_cents, captured_currency, captured_at, flag_reason, flagged_at)
    select ${at}, ${at}, r.id, r.event_id, r.pass_code, 'sandbox', 1, 'VIEW36ORDER', 'completed',
      r.total_cents, 'VIEW36CAPTURE', r.total_cents - 1000, 'USD', ${at}, 'amount_mismatch', ${at}
    from public.registrations as r join public.events as e on e.id = r.event_id
    where e.slug = 'jun15' and r.contact_email = 'rosa.delgado@example.com'`);
  return done;
}
const QUINN_36 = 'Quinn Harborlight';
const STEP36 = [
  { name: 'home-scrolled', kind: 'public', known: 'home', open: async ({ page }) => {
    await home(page);
    // The toast as the page says it, and no sound started: no pointer is left over a button, and nothing scrolls.
    await page.evaluate(() => window.SCUI.toast(window.SCSITE.t('sound.on')));
    const toast = page.locator('.sc-toast');
    await expect(toast).toHaveClass(/\bon\b/);
    await expect(toast).toHaveText('Sound on. This set is made in your browser.');
    await page.evaluate(() => clearTimeout(window.SCUI.toast.t)); // the toast stays, for the picture and for axe
    // settle() left the page at its top: Book the Circuit goes to the top of the screen, the same every time.
    await page.evaluate(() => document.querySelector('#book').scrollIntoView({ block: 'start', behavior: 'instant' }));
    await expect(page.locator('body')).toHaveAttribute('data-sc-past', '');
    await expect(page.locator('.top')).toHaveClass(/\bstuck\b/);
    await expect(page.locator('.sc-dock .sc-nav a[aria-current="location"]')).toHaveAttribute('href', '#book');
    if (page.viewportSize().width <= 900) await expect(page.locator('.dock').getByRole('button', { name: 'Register' })).toBeVisible();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    return { screen: true };
  } },
  { name: 'signup-error', kind: 'public-phone', known: 'signup-step-1', open: async ({ page }) => {
    await home(page);
    await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'June Circuit', exact: true }) })
      .getByRole('button', { name: 'Register' }).click();
    const d = regDialog(page);
    await expect(d.getByText('Step 1 of 4', { exact: true })).toBeVisible();
    await d.getByRole('button', { name: 'Continue' }).click(); // with no name yet
    const name = d.getByLabel('Your name', { exact: true });
    await expect(d.getByRole('alert')).toHaveText('Add your name so we know who is coming.');
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await expect(name).toBeFocused();
    await settle(page);
    await steadyWindow(page, true); // step 31's loop gives this to the windows of the steps before it only
    return { target: d, scope: '#sc-reg' };
  } },
  { name: 'crew-full', kind: 'public-phone', known: 'home', open: async ({ page }) => {
    // One offer for June Circuit's DJ, a role that needs one person. It is read and confirmed, so Today's rows stay as
    // they are while it is there.
    const done = forget26([QUINN_36]);
    done();
    message26({ kind: 'volunteer', name: QUINN_36, email: 'quinn.harborlight@example.com', event: 'jun15', status: 'read',
      details: { role: 'dj' }, extra: { volunteer_state: `'confirmed'` } });
    try {
      await home(page);
      const role = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'DJ or emcee', exact: true }) });
      await expect(role).toHaveClass(/\bfull\b/);
      await expect(role.getByRole('button', { name: 'Full', exact: true })).toBeDisabled();
      const board = page.locator('#crew');
      await board.scrollIntoViewIfNeeded();
      return { target: board, scope: '#crew', done };
    } catch (err) { done(); throw err; }
  } },
  { name: 'board-photos', kind: 'public-phone', known: 'home', open: async ({ page }) => {
    await home(page);
    // September Circuit: the seed puts the reel on it as its recap video, and one photo.
    await page.getByRole('radiogroup', { name: 'Event' }).first().getByRole('radio', { name: 'Sep 12' }).check();
    const board = page.locator('#board');
    const media = board.locator('[data-sc="evmedia"]');
    await expect(media.locator('button.ph.vid')).toHaveCount(1);
    await expect(media.locator('button.ph:not(.vid)')).toHaveCount(1);
    // The empty card beside them is a note to the team (step 46).
    await expect(media.getByText('Add more photos')).toHaveCount(0);
    await page.evaluate(() => document.activeElement?.blur());
    await page.mouse.move(0, 0); // off the tab it chose
    await settle(page); // the two pictures the event brought
    await board.scrollIntoViewIfNeeded();
    return { target: board, scope: '#board' };
  } },
  { name: 'gallery-banner', kind: 'public-phone', known: 'gallery', open: async ({ page }) => {
    clearSite();
    await page.clock.setFixedTime(NOW);
    await signIn(page, 'owner');
    await siteDoc(page, (doc) => { doc.nav.banner = { ...BANNER }; });
    await page.goto('/gallery');
    await expect(page.getByRole('note')).toBeVisible();
    await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toBeVisible();
    await page.waitForFunction(() => !document.querySelector('.ld'));
    await settle(page);
    return { screen: true, scope: '[data-sc-banner]', done: clearSite };
  } },
  { name: 'portal-sign-in-error', kind: 'portal', known: 'portal-sign-in', open: async ({ page }) => {
    await portal(page, '', null);
    await expect(page.getByRole('heading', { name: 'Team sign-in' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign in', exact: true }).dispatchEvent('click'); // both fields empty
    await expect(page.locator('[data-bind="signin-error"]')).toHaveText('Enter your email address and your password.');
    return {};
  } },
  { name: 'portal-sign-in-wait', kind: 'portal', known: 'portal-sign-in', open: async ({ page }) => {
    // The server's answer to one try too many for an address (RATE_LIMIT_EMAIL_MESSAGE in lib/ratelimit.js), given by
    // the route: no try is made, and none is counted.
    await page.route('**/api/admin/login', (route) => route.fulfill({ status: 429, headers: { 'retry-after': '900' },
      json: { error: { code: 'rate_limited', message: 'Too many tries for this email address. Wait 15 minutes and try again.', field: null } } }));
    await portal(page, '', null);
    await expect(page.getByRole('heading', { name: 'Team sign-in' })).toBeVisible();
    const form = page.locator('form[data-form="signin"]');
    await form.getByLabel('Email', { exact: true }).fill('morgan.tidewell@example.com');
    await form.getByLabel('Password', { exact: true }).fill('not-the-password');
    await form.getByRole('button', { name: 'Sign in', exact: true }).dispatchEvent('click');
    const line = page.locator('[data-bind="signin-error"]');
    await expect(line).toHaveText('Too many tries for this email address. Wait 15 minutes and try again.');
    await expect(line).toHaveClass(/\blk-wait\b/);
    await expect(form.getByLabel('Password', { exact: true })).toBeFocused();
    return {};
  } },
  { name: 'portal-today-rows', kind: 'portal', known: 'portal-today', open: async ({ page }) => {
    await today36(page, (body) => { body.rows = structuredClone(ROWS_36); body.unchecked = ['waitlist']; body.new_messages = 4; });
    await expect(page.getByRole('list', { name: 'What needs you' }).getByRole('listitem')).toHaveCount(ROWS_36.length);
    await expect(page.getByText("Some things couldn't be checked. Refresh to try again.")).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send the waiting pass emails' })).toBeVisible();
    return {};
  } },
  { name: 'portal-today-no-event', kind: 'portal', known: 'portal-today', open: async ({ page }) => {
    await today36(page, (body) => { body.rows = []; body.next = null; body.unchecked = []; body.new_messages = 0; });
    await expect(page.getByText('Nothing needs you right now.')).toBeVisible();
    await expect(page.getByText('No event coming up.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'New event', exact: true })).toBeVisible();
    return {};
  } },
  { name: 'portal-payments-flag', kind: 'portal', known: 'portal-payments', open: async ({ page }) => {
    const done = flag36();
    try {
      await places(page, '#payments');
      await expect(page.getByRole('heading', { name: 'Payments to check', level: 2 })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Mark as dealt with' })).toBeVisible();
      await relay49(page);
      return { done };
    } catch (err) { done(); throw err; }
  } },
  { name: 'portal-signup-flag', kind: 'portal', known: 'portal-event-signups', open: async ({ page }) => {
    const done = flag36();
    try {
      await delgadoOpen(page);
      await expect(page.getByRole('note').filter({ hasText: 'PayPal took a different amount from what this sign-up owes' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Mark as dealt with' })).toBeVisible();
      return { done };
    } catch (err) { done(); throw err; }
  } },
  { name: 'portal-message-claim', kind: 'portal', known: 'portal-messages', open: async ({ page }) => {
    // The claim that portal-results-claims makes: the seed's unclaimed result, claimed through the site's own route
    // and received at the fixed clock's moment.
    forgetClaim33();
    sql.run(`update public.results set name = null where name like 'Claimant %'`);
    const rid = sql.value(`select r.id from public.results r join public.events e on e.id = r.event_id
      where e.slug = 'oct14' and r.name is null order by r.challenge, r.id limit 1`);
    try {
      const r = await page.request.post('/api/message', { headers: { origin: BASE },
        data: { request_id: randomUUID(), kind: 'claim', name: CLAIM_33, details: { result_id: rid }, website: '' } });
      expect(r.status(), 'api/message').toBe(201);
      sql.run(`update public.messages set created_at = ${sql.literal(NOW.toISOString())} where kind = 'claim' and from_name = ${sql.literal(CLAIM_33)}`);
      const item = await opened26(page, CLAIM_33);
      await expect(item.getByRole('link', { name: /^Open the results of / })).toBeVisible();
      return { target: item, scope: 'li.msg:has(details[open])', done: forgetClaim33 };
    } catch (err) { forgetClaim33(); throw err; }
  } },
];
// Step 36's portal views are taken as 32's, 33's and 34's are: all five places in the bar, every answer in, and the bar
// and the screen laid out afresh.
for (const v of STEP36) {
  if (!PORTAL_KINDS.includes(v.kind)) continue;
  const open = v.open;
  v.open = async (args) => {
    const shown = await open(args);
    try {
      await allPlaces(args.page);
      await settle(args.page);
      await relayTabs(args.page);
      await relayScreen33(args.page);
      return shown;
    } catch (err) { shown.done?.(); throw err; }
  };
}
// The set views the earlier steps left out, for axe only (<set>-<view>).
const FORMS_36 = STEP15.filter((v) => v.kind === 'public' && !v.theme); // the public site's six forms views, in Dusk
// Records to beat as a carousel is a picture only in step 29's block, and is the one layout home-everything leaves
// out: this is the same view for axe, in Dusk and in each set.
const carousel36 = { ...VIEWS.find((v) => v.name === 'layout-records-carousel'), only: 'a11y', known: 'home' };
const SETS_36 = [
  ...THEMES_14.map((id) => themed(STEP14[0], id)), // the hero with the water off
  // The forms' questions. Sign-up's second step has had its High contrast view since step 15.
  ...THEMES_14.flatMap((id) => FORMS_36.filter((v) => !(id === 'high-contrast' && v === FORMS_STEP_2)).map((v) => themed(v, id))),
  ...THEMES_14.map((id) => themed(PREVIEWS_31[0], id)), // the shared preview's bar, over a draft in the set
  carousel36, ...THEMES_14.map((id) => themed(carousel36, id)),
];
owns(36, [...STEP36,
  ...THEMES_14.flatMap((id) => STEP36.map((v) => (PORTAL_KINDS.includes(v.kind) ? inPortalSet(v, id) : themed(v, id)))),
  ...SETS_36]);
// ── end: step 36 ──

// ── views: step 37 (0.6's follow-through) ──
// The portal's questions, asked in the kit's alert in place of the browser's own box. Each is opened from its own
// button and left open; nothing is ever pressed in it, so the seed stays as it is. Axe and the ASSERT checks see all of
// them in the four sets at 390 and 1440. Three are photographed too, at 390: a refund (the second question of a
// payment made online), deleting a photo and taking results off the site. Undo all, a second change of payment, Make
// staff and Re-activate differ from one of these in their words alone, and the journeys press them
// (portal-alerts.spec.js).
/** The alert that pressing `button` opens, on its own. */
async function alert37(page, button, title, done) {
  await button.click();
  const d = page.getByRole('alertdialog', { name: title });
  await expect(d.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await settle(page);
  return { target: d, scope: '#ask-dlg', done };
}
/** The seed's Delgado sign-up, paid online. Answers what puts it back to unpaid. */
function paidOnline37() {
  const where = `where contact_email = 'rosa.delgado@example.com' and event_id = (select id from public.events where slug = 'jun15')`;
  const at = sql.literal(minutesFromNow(-120));
  const done = () => sql.run(`delete from public.payments where order_id = 'VIEW37ORDER';
    update public.registrations set payment_status = 'unpaid', payment_method = null, payment_ref = null, paid_at = null ${where}`);
  done();
  sql.run(`insert into public.payments (created_at, updated_at, registration_id, event_id, pass_code, environment, attempt, order_id, status,
      amount_cents, capture_id, captured_cents, captured_currency, captured_at)
    select ${at}, ${at}, id, event_id, pass_code, 'sandbox', 1, 'VIEW37ORDER', 'completed', total_cents, 'VIEW37CAPTURE', total_cents, 'USD', ${at}
      from public.registrations ${where};
    update public.registrations set payment_status = 'paid', payment_method = 'paypal', payment_ref = 'VIEW37CAPTURE', paid_at = ${at} ${where}`);
  return done;
}
/** That sign-up's payment form, with `status` chosen. */
async function payForm37(page, status) {
  await delgadoOpen(page);
  if (!(await page.locator('form.pay-form').isVisible())) await page.getByText('Change payment', { exact: true }).click();
  await page.getByRole('group', { name: 'Status' }).getByRole('radio', { name: status, exact: true }).check();
}
/** The first question of changing that payment to `status`. */
async function payAsk37(page, status, done) {
  await payForm37(page, status);
  return alert37(page, page.getByRole('button', { name: 'Save payment' }), 'Save the change anyway?', done);
}
/** A view whose rows are its own: put in by `make`, which answers what takes them out, on success or not. */
const with37 = (make, open) => async ({ page }) => {
  const done = make();
  try { return await open(page, done); } catch (err) { done(); throw err; }
};
const teamRow37 = (page) => page.getByRole('listitem').filter({ hasText: 'staff@example.com' });
const ALERTS_37 = [
  { name: 'portal-alert-refund', known: 'portal-event-signups', open: with37(paidOnline37, async (page, done) => {
    // Step 47: refunded by hand is a hold. The alert is what a screen reader's click, which cannot hold, opens.
    await payForm37(page, 'Refunded');
    await page.getByRole('button', { name: 'Hold to mark refunded' }).evaluate((b) => b.click());
    const d = page.getByRole('alertdialog', { name: 'Mark $40.00 as refunded?' });
    await expect(d.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.mouse.move(0, 0); // off the button it pressed, which stood where this one's action does
    await settle(page);
    return { target: d, scope: '#ask-dlg', done };
  }) },
  { name: 'portal-alert-delete-photo', known: 'portal-media', open: async ({ page }) => {
    await places(page, '#media');
    const card = page.getByRole('listitem').filter({ has: page.getByRole('textbox', { name: 'Alt text' }) }).last();
    return alert37(page, card.getByRole('button', { name: 'Delete' }), 'Delete this photo?');
  } },
  { name: 'portal-alert-results-down', known: 'portal-event-results', open: async ({ page }) => {
    await places(page, '#event/oct14/results');
    return alert37(page, page.getByRole('button', { name: 'Take results down' }), /^Take the results of .+ off the site\?$/);
  } },
  // Axe and the ASSERT checks only.
  { name: 'portal-alert-paid-online', known: 'portal-event-signups', open: with37(paidOnline37, (page, done) => payAsk37(page, 'Unpaid', done)) },
  { name: 'portal-alert-dealt-with', known: 'portal-payments', open: with37(flag36, async (page, done) => {
    await places(page, '#payments');
    return alert37(page, page.getByRole('button', { name: 'Mark as dealt with' }), 'Mark this PayPal payment as dealt with?', done);
  }) },
  { name: 'portal-alert-passes', known: 'portal-today', open: async ({ page }) => {
    await today36(page, (body) => { body.rows = structuredClone(ROWS_36); });
    return alert37(page, page.getByRole('button', { name: 'Send the waiting pass emails' }), 'Email 3 waiting passes now?');
  } },
  { name: 'portal-alert-uploads', known: 'portal-media', open: with37(() => {
    const done = () => sql.run("delete from public.media where alt = 'E2E upload alert view'");
    const path = sql.literal('media/e2e-alert-view.jpg');
    done();
    sql.run(`insert into public.media (created_at, kind, status, storage, file_pathname, file_type, file_bytes, thumb_pathname, thumb_bytes, width, height, alt)
      values (now() - interval '2 days', 'photo', 'uploading', 'blob', ${path}, 'image/jpeg', 2000000, ${path}, 1, 1600, 1200, 'E2E upload alert view')`);
    return done;
  }, async (page, done) => {
    await places(page, '#media');
    return alert37(page, page.getByRole('button', { name: 'Clear unfinished uploads' }), 'Delete every unfinished upload?', done);
  }) },
  { name: 'portal-alert-publish', known: 'portal-event-results', open: with37(() => {
    // November Circuit is not published and has no result in the seed: one of its own.
    const done = () => sql.run("delete from public.results where name = 'Quinn Harborlight'");
    done();
    sql.run(`insert into public.results (event_id, challenge, name, value)
      select id, 'run', 'Quinn Harborlight', 95 from public.events where slug = 'nov08'`);
    return done;
  }, async (page, done) => {
    await places(page, '#event/nov08/results');
    return alert37(page, page.getByRole('button', { name: 'Publish results (1)' }), 'Put 1 result of November Circuit on the site?', done);
  }) },
  { name: 'portal-alert-result', known: 'portal-event-results', open: async ({ page }) => {
    await places(page, '#event/oct14/results');
    await page.locator('.res-row > .res-top').first().click();
    return alert37(page, page.locator('.res-row.open').getByRole('button', { name: 'Remove', exact: true }), /^Remove .+\?$/);
  } },
  { name: 'portal-alert-record', known: 'portal-event-results', open: async ({ page }) => {
    await places(page, '#event/oct14/results');
    await page.getByText(/^Set the .+ record by hand$/).click();
    const form = page.locator('form', { has: page.getByRole('button', { name: 'Set the record' }) });
    await form.getByRole('textbox', { name: 'Name' }).fill('Quinn Harborlight');
    await form.getByRole('textbox', { name: /^(Time|Reps)$/ }).fill('61');
    await form.getByLabel('Date').fill('2026-10-14');
    return alert37(page, form.getByRole('button', { name: 'Set the record' }), /^Make Quinn Harborlight · .+ record\?$/);
  } },
  { name: 'portal-alert-password', known: 'portal-team', open: async ({ page }) => {
    await places(page, '#team');
    return alert37(page, teamRow37(page).getByRole('button', { name: 'Reset password' }), 'Give Jordan Saltmarsh a new temporary password?');
  } },
  { name: 'portal-alert-owner', known: 'portal-team', open: async ({ page }) => {
    await places(page, '#team');
    return alert37(page, teamRow37(page).getByRole('button', { name: 'Make owner' }), 'Make Jordan Saltmarsh an owner?');
  } },
  { name: 'portal-alert-deactivate', known: 'portal-team', open: async ({ page }) => {
    await places(page, '#team');
    return alert37(page, teamRow37(page).getByRole('button', { name: 'Deactivate' }), 'Deactivate Jordan Saltmarsh?');
  } },
  { name: 'portal-alert-offer', known: 'portal-event-signups', open: with37(() => { waitlistEntries(); return clearWaitlist; }, async (page, done) => {
    await places(page, '#event/jun29/waitlist');
    await page.getByRole('checkbox', { name: 'Pick Ellis Brightwater to offer a spot' }).check();
    return alert37(page, page.getByRole('button', { name: 'Offer a spot to 1 person' }), /^Email 1 person a link to sign up for .+\?$/, done);
  }) },
].map((v) => ({ ...v, kind: 'portal-places', only: 'a11y' }));
owns(37, [...ALERTS_37, ...THEMES_14.flatMap((id) => ALERTS_37.map((v) => inPortalSet(v, id))),
  ...ALERTS_37.slice(0, 3).map((v) => ({ ...v, kind: 'portal', only: 'screens' }))]);
// ── end: step 37 ──

// ── views: step 39 (the social links and the sponsors) ──
// New, at 390 and 1440 in Dusk, and in the other sets for axe and the ASSERT checks: editor-social (the Social links
// group, one link open with an address its network does not take, so its error shows); editor-sponsors (the Sponsors
// group, one sponsor open with a tier and months, and the line naming the events it will show on); home-sponsors (a
// Sponsors section by tier); event-card-sponsors (the June Circuit's card, with more sponsors than its row holds); and
// board-sponsors (the October Circuit's, under its results).
const SPONSORS_39 = (m) => [
  { id: 'tide', name: 'Tide Table Kitchen', tier: 'bronze', from: '2030-06', to: '2030-07' },
  { id: 'shoreline', name: 'Shoreline Running Co.', logo: m.photo('c42.jpg'), link: 'https://example.com/shoreline', tier: 'founding' },
  { id: 'pier', name: 'Pier Street Coffee', tier: 'gold', from: '2030-06', to: '2030-06', link: 'https://example.com/pier' },
  { id: 'dune', name: 'Dune Physio', logo: m.photo('s7-sasha.jpg'), tier: 'gold', from: '2026-10', to: '2030-06', link: 'https://example.com/dune' },
  { id: 'salt', name: 'Salt Marsh Kayaks', tier: 'silver', from: '2026-09', to: '2030-08' },
  { id: 'boards', name: 'First Light Boards', logo: m.photo('b03.jpg'), tier: 'silver', from: '2030-06', to: '2030-06' },
  { id: 'water', name: 'Cold Spring Water', tier: 'in_kind', from: '2026-10', to: '2026-10' },
  { id: 'friends', name: 'Friends of the Pier' },
].map((s) => ({ logo: null, link: '', tier: '', from: null, to: null, ...s }));
/** Puts a line that has just appeared in the middle of the screen, once its font is in: it can be the first words on the
 *  screen in their weight, and a line that wraps onto three lines in the fallback font and then onto two in its own was
 *  centred 10 px off (step 39). That was one of editor-social's two faults at 390; the other, the one CI went on seeing,
 *  was the bar's count, which `counted` waits for (step 42). */
const centred = (line) => line.evaluate(async (el) => {
  const of = getComputedStyle(el);
  await document.fonts.load(`${of.fontWeight} ${of.fontSize} ${of.fontFamily}`, el.textContent);
  document.activeElement?.blur();
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
});
const withSponsors = (page) => homeWith(page, (doc, media) => {
  doc.lists.sponsors = SPONSORS_39(media);
  doc.sections.splice(-1, 0, libSection('sponsors', 'row', { ...LIB.sponsors(), which: 'all' }));
});
const STEP39_PUBLIC = [
  { name: 'home-sponsors', kind: 'public', open: async ({ page }) => {
    await withSponsors(page);
    const section = page.locator('#sponsors-1');
    await expect(section.getByRole('heading', { level: 3 })).toHaveText(['Founding partners', 'Gold partners', 'Silver partners', 'Bronze partners', 'In-kind support']);
    await section.scrollIntoViewIfNeeded();
    return { target: section, scope: '#sponsors-1', done: clearSite };
  } },
  { name: 'event-card-sponsors', kind: 'public', open: async ({ page }) => {
    await withSponsors(page);
    const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'June Circuit', exact: true }) });
    await expect(card.getByText('With thanks to')).toBeVisible();
    await expect(card.getByRole('link', { name: 'and 1 more' })).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    return { target: card, scope: '.ev:has(.spn)', done: clearSite };
  } },
  { name: 'board-sponsors', kind: 'public', open: async ({ page }) => {
    await withSponsors(page);
    const results = page.locator('[data-sc="results"]');
    await expect(results.getByText('With thanks to')).toBeVisible();
    await results.scrollIntoViewIfNeeded();
    return { target: results, scope: '[data-sc="results"]', done: clearSite };
  } },
];
const STEP39_EDITOR = [
  { name: 'editor-social', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/list-social', async () => {
      await siteDoc(page, () => {});
    });
    await page.getByRole('button', { name: "Sunset Circuit's Meetup group", exact: true }).click();
    await page.getByRole('combobox', { name: 'The network' }).selectOption('youtube');
    const said = page.getByText(/That address is on Meetup\./);
    await expect(said).toBeVisible();
    await counted(page, '1 change');
    await centred(said);
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
  { name: 'editor-sponsors', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor/list-sponsors', async () => {
      await siteDoc(page, (doc, media) => { doc.lists.sponsors = SPONSORS_39(media).slice(0, 4); });
    });
    await page.getByRole('button', { name: 'Dune Physio', exact: true }).click();
    await expect(page.locator('.ed-logo-m img')).toBeVisible();
    const line = page.getByText(/^Shows on .*June Circuit \(June 15\)/);
    await expect(line).toBeVisible();
    await centred(line);
    await blankFrame(page);
    return { screen: true, exclude: 'iframe', done: clearSite };
  } },
];
owns(39, [...STEP39_PUBLIC, ...THEMES_14.flatMap((id) => STEP39_PUBLIC.map((v) => themed(v, id))), ...STEP39_EDITOR, ...THEMES_14.flatMap((id) => STEP39_EDITOR.map((v) => inPortalSet(v, id)))]);
// ── end: step 39 ──

// ── views: step 40 (flyers) ──
// New: event-card-flyer (the June Circuit's card with its first flyer) and flyer-viewer (the viewer on its two flyers,
// Download and Share), at 390 and 1440 in Dusk and at 390 in Sunrise; portal-flyers (an event's Photos part with a flyer
// on the site and one still hidden, with nothing written for it) and portal-today-flyer (Today with "No flyer yet"), at
// 390. Axe and the ASSERT checks see all four at 390 and 1440 in every set. The flyers are made up
// (e2e/support/flyers.js) and taken out again afterwards.
const STEP40_PUBLIC = [
  { name: 'event-card-flyer', kind: 'public', open: async ({ page }) => {
    await addFlyers(page);
    try {
      await home(page);
      const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'June Circuit', exact: true }) });
      await expect(card.getByRole('button', { name: 'See the flyer' })).toBeVisible();
      await card.scrollIntoViewIfNeeded();
      await card.getByRole('img', { name: JUNE[0].alt }).evaluate((img) => img.decode());
      return { target: card, scope: '.ev.has-fly', done: dropFlyers };
    } catch (err) { dropFlyers(); throw err; }
  } },
  { name: 'flyer-viewer', kind: 'public', open: async ({ page }) => {
    await addFlyers(page);
    try {
      await home(page);
      await page.getByRole('button', { name: 'See the flyer' }).click();
      const d = page.getByRole('dialog', { name: 'Media viewer' });
      await expect(d.getByText('Flyer 1 of 2')).toBeVisible();
      await d.getByRole('img', { name: JUNE[0].alt }).evaluate((img) => img.decode());
      await steadyWindow(page, true);
      return { target: d, scope: '#sc-light', done: dropFlyers };
    } catch (err) { dropFlyers(); throw err; }
  } },
];
const STEP40_PORTAL = [
  { name: 'portal-flyers', kind: 'portal-places', known: 'portal-event-photos', only: 'a11y', open: async ({ page }) => {
    await addFlyers(page, 'jun15', [JUNE[0], { ...JUNE[1], visible: false, alt: null }]);
    try {
      await places(page, '#event/jun15/photos');
      await expect(page.getByRole('heading', { name: 'Flyers (up to 3)' })).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'What the flyer says' })).toHaveCount(2);
      return { done: dropFlyers };
    } catch (err) { dropFlyers(); throw err; }
  } },
  { name: 'portal-today-flyer', kind: 'portal-places', known: 'portal-today', only: 'a11y', open: async ({ page }) => {
    await today36(page, (body) => { body.rows = [...ROWS_36.filter((r) => r.kind === 'unpaid'), { id: 'flyer:jun15', kind: 'flyer', event: EV_36.jun15 }]; body.unchecked = []; });
    await expect(page.getByRole('list', { name: 'What needs you' }).getByRole('link', { name: /^No flyer yet/ })).toBeVisible();
    return {};
  } },
];
owns(40, [...STEP40_PUBLIC, ...THEMES_14.flatMap((id) => STEP40_PUBLIC.map((v) => themed(v, id))),
  ...STEP40_PUBLIC.map((v) => ({ ...themed(v, 'sunrise'), kind: 'public-phone', only: 'screens' })),
  ...STEP40_PORTAL, ...THEMES_14.flatMap((id) => STEP40_PORTAL.map((v) => inPortalSet(v, id))),
  ...STEP40_PORTAL.map((v) => ({ ...v, kind: 'portal', only: 'screens' }))]);
// ── end: step 40 ──

// ── views: step 41 (the podcast) ──
// New: home-podcast (the section with three events' episodes), home-podcast-none (the show's links alone) and
// board-episode (the board with Listen to the winners and a winner's headphones), at 390 and 1440 in Dusk, and the two
// home ones at 390 in Sunrise; portal-results-episode (an event's Results part, its episode saved), at 390. Axe and the
// ASSERT checks see all four at 390 and 1440 in every set. The episodes are made up (e2e/support/podcast.js) and taken
// out again afterwards.
const podcastView = (name, episodes) => ({ name, kind: 'public', known: 'home', open: async ({ page }) => {
  addEpisodes(episodes);
  try {
    await home(page);
    const section = page.locator('#podcast');
    await expect(section.getByRole('link', { name: 'Apple Podcasts' })).toBeVisible();
    await expect(section.getByRole('link', { name: /^Listen to / })).toHaveCount(episodes.length);
    await section.scrollIntoViewIfNeeded();
    return { target: section, scope: '#podcast', done: dropEpisodes };
  } catch (err) { dropEpisodes(); throw err; }
} });
const STEP41_HOME = [podcastView('home-podcast', EPISODES), podcastView('home-podcast-none', [])];
const STEP41_PUBLIC = [...STEP41_HOME,
  { name: 'board-episode', kind: 'public', known: 'home', open: async ({ page }) => {
    addEpisodes();
    try {
      await home(page);
      const results = page.locator('[data-sc="results"]');
      await expect(results.getByRole('link', { name: 'Listen to the winners' })).toBeVisible();
      await expect(results.getByRole('link', { name: /^Listen to .+ on the podcast$/ }).first()).toBeVisible();
      await results.scrollIntoViewIfNeeded();
      return { target: results, scope: '[data-sc="results"]', done: dropEpisodes };
    } catch (err) { dropEpisodes(); throw err; }
  } },
];
const STEP41_PORTAL = [
  { name: 'portal-results-episode', kind: 'portal-places', known: 'portal-event-results', only: 'a11y', open: async ({ page }) => {
    addEpisodes();
    try {
      await places(page, '#event/oct14/results');
      const box = page.locator('.res-episode');
      await expect(box.getByRole('textbox', { name: 'Episode title' })).toHaveValue(EPISODES[0].title);
      await expect(box.getByRole('button', { name: 'Remove' })).toBeVisible();
      await box.scrollIntoViewIfNeeded();
      return { target: box, scope: '.res-episode', done: dropEpisodes };
    } catch (err) { dropEpisodes(); throw err; }
  } },
];
owns(41, [...STEP41_PUBLIC, ...THEMES_14.flatMap((id) => STEP41_PUBLIC.map((v) => themed(v, id))),
  ...STEP41_HOME.map((v) => ({ ...themed(v, 'sunrise'), kind: 'public-phone', only: 'screens' })),
  ...STEP41_PORTAL, ...THEMES_14.flatMap((id) => STEP41_PORTAL.map((v) => inPortalSet(v, id))),
  ...STEP41_PORTAL.map((v) => ({ ...v, kind: 'portal', only: 'screens' }))]);
// ── end: step 41 ──

// ── views: step 46 (the home page as one evening) ──
// New: home-three (the page with three sections: the evening in three stops), event-cards-seasons (a card for each
// season, and one on the day itself, so its sun is on the water), records-line (the records with a line under two of
// them, from a made-up history) and records-plain (the published ones, too few for a line). At 390 and 1440 in every
// set, with axe and the ASSERT checks. Podcast with an episode is step 41's home-podcast, its pictures in every set too.
// The dates and the results are changed in the page's answers (page.route), not in the database.
const DAYS_46 = [['jan12', 'January Circuit', '2030-01-12', '17:46'], ['apr20', 'April Circuit', '2030-04-20', '19:58'], ['jul20', 'July Circuit', '2030-07-20', '20:28'], ['oct12', 'October Circuit', '2030-10-12', '18:57'], ['jan10', 'Tonight', '2030-01-10', '17:44']];
const MARKS_46 = [['nov08', '2025-11-08', 48, 121], ['dec13', '2025-12-13', 61, 150], ['jan10', '2026-01-10', 61, 205]];
async function answerWith(page, path, change) {
  await page.route(path, async (route) => { const res = await route.fetch(); const body = await res.json(); change(body); await route.fulfill({ response: res, json: body }); });
}
const STEP46 = [
  { name: 'home-three', kind: 'public', known: 'home', open: async ({ page }) => {
    await homeWith(page, (doc) => { for (const s of doc.sections) if (!['hero', 'events', 'faq'].includes(s.type)) s.show = 'none'; });
    await expect(page.locator('main > section')).toHaveCount(3);
    return { done: clearSite };
  } },
  { name: 'event-cards-seasons', kind: 'public', known: 'home', open: async ({ page }) => {
    await answerWith(page, '**/api/events', (body) => {
      const like = body.events.find((e) => e.slug === 'jun15');
      body.events = DAYS_46.map(([slug, name, date, sunset]) => ({ ...like, id: `e2e-${slug}`, slug, name, event_date: date, sunset_time: sunset, schedule: [] }));
    });
    await home(page);
    const list = page.locator('[data-sc="events"]');
    await expect(list.getByRole('article')).toHaveCount(DAYS_46.length);
    await list.scrollIntoViewIfNeeded();
    return { target: list, scope: '[data-sc="events"]' };
  } },
  ...[true, false].map((line) => ({ name: line ? 'records-line' : 'records-plain', kind: 'public', known: 'home', open: async ({ page }) => {
    if (line) await answerWith(page, '**/api/results', (body) => {
      for (const [slug, date, reps, secs] of MARKS_46) body.events.push({ slug, name: slug, date,
        challenges: [['pushups', reps, String(reps)], ['plank', secs, `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`]].map(([challenge, value, shown]) => ({ challenge,
          results: [{ id: `e2e-${slug}-${challenge}`, name: 'Alex Marlowe', value, shown }] })) });
      body.events.sort((a, z) => (a.date < z.date ? 1 : -1));
    });
    await home(page);
    const marks = page.locator('#marks');
    await expect(marks.locator('.rec-l')).toHaveCount(line ? 2 : 0);
    await marks.scrollIntoViewIfNeeded();
    return { target: marks, scope: '#marks' };
  } })),
];
owns(46, [...STEP46, ...THEMES_14.flatMap((id) => STEP46.map((v) => ({ ...themed(v, id), only: undefined }))),
  // step 41's section with episodes, its pictures in the sets that had none (Sunrise has 390)
  ...['graphite', 'high-contrast'].flatMap((id) => STEP41_HOME.slice(0, 1).map((v) => ({ ...themed(v, id), only: 'screens' }))),
  { ...themed(STEP41_HOME[0], 'sunrise'), kind: 'public-wide', only: 'screens' }]);
// ── end: step 46 ──

// ── views: step 47 (presses) ──
// New, in the four sets: pressed (the kit page's part with each rank pressed, a hold at half, the stamp, and the switch
// on and off) and portal-signup-held (a sign-up that owes, one method held half way).
const pressed47 = (id) => ({ name: `pressed-${id}`, kind: 'public', known: 'kit', open: async (args) => {
  await kit(id).open(args);
  const part = args.page.getByRole('region', { name: 'Pressed, held, stamped' });
  await part.scrollIntoViewIfNeeded();
  return { target: part, scope: '.kit-press' };
} });
const HELD_47 = { name: 'portal-signup-held', kind: 'portal', known: 'portal-event-signups', open: async ({ page }) => {
  await delgadoOpen(page);
  const owes = page.getByRole('group', { name: 'Owes $40.00' });
  await owes.getByRole('button', { name: /paid by Cash$/ }).evaluate((b) => { b.setAttribute('data-lk-held', ''); b.style.setProperty('--lk-p', '.5'); });
  await settle(page);
  return { target: owes, scope: '.owes' };
} };
owns(47, [...Object.keys(KIT_SETS).map(pressed47), HELD_47, ...THEMES_14.map((id) => ({ ...inPortalSet(HELD_47, id), only: undefined }))]);
// ── end: step 47 ──

// ── views: step 48 (the portal follows the sun) ──
// New: Today at four hours of an event's day (portal-day-noon, -doors, -start and -sunset, each with its job), an open message
// (portal-messages-open: beside the list at 1440) and Today with nothing planned (portal-day-none), at 390 and 1440. Axe and
// ASSERT read the first three hours and the message in the other three sets as well. Pictures in the four sets, at both widths:
// Events, an open message and an event (step 33's block), and Today (step 32's); the doors' hour at 390.
const DAY_48 = { slug: 'jun15', name: 'June Circuit', event_date: NOW_DAY, city: 'Jacksonville Beach, FL', doors: '15:00', start: '16:00', sunset: '17:49', going: 48, in: 0, unsigned: 3, taken_cents: 0 };
const HOURS_48 = {
  noon: { now: 12 * 60, event: { taken_cents: 16000 }, job: { kind: 'doors', count: 5 } },
  doors: { now: 15 * 60 + 30, event: { in: 29, taken_cents: 24000 }, job: { kind: 'check_in', count: 19 } },
  start: { now: 16 * 60 + 40, event: { in: 46, unsigned: 0, taken_cents: 26000 }, job: { kind: 'results', count: 2, also: 'publish' } },
  sunset: { now: 17 * 60 + 49, event: { in: 46, unsigned: 0, taken_cents: 26000 }, job: { kind: 'ties', count: 2, challenge: 'pushups', also: 'publish' } },
};
const day48 = (name) => ({ name: `portal-day-${name}`, kind: 'portal-places', known: 'portal-today', open: async ({ page }) => {
  const { now, event, job } = HOURS_48[name];
  await today36(page, (body) => {
    const e = { ...DAY_48, ...event };
    Object.assign(body, { now, band: { event: e, job: { ...job, event: { slug: e.slug, name: e.name, event_date: e.event_date } } } });
  });
  await expect(page.locator('[data-bind="band"] .lk-job')).toBeVisible();
  await settle(page);
  return {};
} });
const DAYS_48 = Object.keys(HOURS_48).map(day48);
const NONE_48 = { name: 'portal-day-none', kind: 'portal-places', known: 'portal-today', open: async ({ page }) => {
  await today36(page, (body) => { Object.assign(body, { next: null, band: { event: null, job: null } }); });
  await expect(page.getByRole('heading', { name: 'Nothing planned yet' })).toBeVisible();
  await settle(page);
  await relayTabs(page);
  return {};
} };
const OPEN_48 = { name: 'portal-messages-open', kind: 'portal-places', known: 'portal-messages', open: async ({ page }) => {
  await places(page, '#messages/all');
  const item = page.locator('[data-bind="messages"] .msg').filter({ hasText: 'Hal Brenner' });
  await item.locator('summary').click();
  await expect(item.getByRole('button', { name: 'Reply', exact: true })).toBeVisible();
  await settle(page);
  return {};
} };
const events48 = VIEWS.find((v) => v.name === 'portal-events');
owns(48, [...DAYS_48, NONE_48, OPEN_48,
  ...THEMES_14.flatMap((id) => [...DAYS_48.slice(0, 3), OPEN_48].map((v) => inPortalSet(v, id))),
  ...THEMES_14.flatMap((id) => [shotInSet(OPEN_48, id, 'portal-places'), shotInSet(events48, id, 'portal-places'), shotInSet(DAYS_48[1], id, 'portal')])]);
// ── end: step 48 ──

// ── views: step 49 (the payments record) ──
// New, at 390 and 1440 in the four sets: Payments with a list (portal-payments-list: payments by every way, one changed, one
// refunded, one refunded in part, one undone, one whose sign-up was removed), with one way of paying, with a receipt open,
// with nothing yet and before the record is there; and a sign-up's "How this was paid". portal-payments-record is the
// window that records a payment, someone found and a way chosen (390, its picture in Dusk).
const BOOKS_49 = 'view49';
/** The bar and the screen laid out afresh once everything is in: a letter in a glass button could keep its first paint's edge pixels. */
// Its glass buttons again as the page is made as tall as it is for its picture (step 51): on a busy machine they could keep
// what was painted before that, without the fraction of a pixel they stand at ("Refresh" and Download a pixel narrower, 810
// pixels at 1440), as the segmented rows did in step 42 (relaySegs in e2e/visual/screens.spec.js).
const relayGlass51 = (page) => page.evaluate(() => addEventListener('resize', () => {
  const glass = [...document.querySelectorAll('.screen:not([hidden]) :is(.lk-clear, .help-q)')];
  const was = glass.map((el) => [el.style.getPropertyValue('display'), el.style.getPropertyPriority('display')]);
  for (const el of glass) el.style.setProperty('display', 'none', 'important');
  void document.body.offsetHeight;
  glass.forEach((el, i) => (was[i][0] ? el.style.setProperty('display', ...was[i]) : el.style.removeProperty('display')));
  void document.body.offsetHeight;
}));
const relay49 = async (page) => {
  await settle(page);
  await relayTabs(page);
  await relayScreen33(page);
  await relayGlass51(page);
};
const with49 = (hash, open) => with37(() => { const done = () => dropBooks(BOOKS_49); done(); makeBooks(BOOKS_49, { many: 12 }); return done; }, async (page, done) => {
  await places(page, hash);
  const shown = await open(page);
  await relay49(page);
  return { ...shown, done };
});
const entries49 = (page) => page.locator('.pm-list > li');
/** Payments, its record's answer changed on the way to the page. */
async function answer49(page, answer) {
  await page.route(/\/api\/admin\/payments(\?|$)/, answer);
  await places(page, '#payments');
}
const STEP49 = [
  { name: 'portal-payments-list', kind: 'portal-places', known: 'portal-payments', open: with49('#payments', async (page) => {
    await expect(entries49(page).filter({ hasText: 'A sign-up removed since' })).toHaveCount(1);
  }) },
  { name: 'portal-payments-one', kind: 'portal-places', known: 'portal-payments', open: with49(`#payments?method=cash&event=wl-${BOOKS_49}-d`, async (page) => {
    await expect(page.getByRole('button', { name: /^Cash / })).toHaveAttribute('aria-pressed', 'true');
  }) },
  { name: 'portal-payments-receipt', kind: 'portal-places', known: 'portal-payments', open: with49(`#payments?event=wl-${BOOKS_49}-d`, async (page) => {
    await entries49(page).filter({ hasText: 'Dina Vale' }).first().getByRole('button').click();
    await expect(page.getByRole('button', { name: 'Hold to record the refund' })).toBeVisible();
  }) },
  { name: 'portal-payments-empty', kind: 'portal-places', known: 'portal-payments', open: async ({ page }) => {
    await answer49(page, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), events: [], total_cents: 0, count: 0, parts: [], entries: [], next: null } });
    });
    await expect(page.getByText(/^No payments yet\./)).toBeVisible();
    await relay49(page);
    return {};
  } },
  { name: 'portal-payments-not-ready', kind: 'portal-places', known: 'portal-payments', open: async ({ page }) => {
    await answer49(page, (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'payments_not_ready', message: RECORD_NOT_READY } }) }));
    await expect(page.getByRole('link', { name: 'See the numbers' })).toBeVisible();
    await relay49(page);
    return {};
  } },
  { name: 'portal-signup-paid', kind: 'portal-places', known: 'portal-event-signups', open: with49(`#event/wl-${BOOKS_49}-d`, async (page) => {
    await page.getByRole('searchbox', { name: 'Find a sign-up' }).fill('Dina Vale');
    await page.getByText('How this was paid', { exact: true }).click();
    await expect(page.locator('.pe').getByRole('listitem')).toHaveCount(3);
  }) },
];
const RECORD_49 = { name: 'portal-payments-record', kind: 'portal', known: 'portal-payments', open: with49('#payments', async (page) => {
  await page.getByRole('button', { name: 'Record a payment' }).click();
  const box = page.getByRole('dialog', { name: 'Record a payment' });
  await box.getByRole('searchbox', { name: 'Who paid?' }).fill('Castillo');
  await box.getByRole('button', { name: /^Wren Castillo/ }).click();
  await box.getByRole('radio', { name: 'Venmo', exact: true }).check();
  return { target: box, scope: '#pm-dlg' };
}) };
owns(49, [...STEP49, RECORD_49, ...THEMES_14.flatMap((id) => [...STEP49.map((v) => ({ ...inPortalSet(v, id), only: undefined })), inPortalSet(RECORD_49, id)])]);
// ── end: step 49 ──

// ── views: step 50 (PayPal, ready for its keys) ──
// New, at 390 and 1440 in the four sets: "Is PayPal ready?" on Payments with nothing set, half set, a refused key and all of
// it set (portal-paypal-waiting, -half, -refused, -ready), and the refund's alert (portal-paypal-refund). The pay page's other
// states (pay-returning, pay-receipt, pay-cancelled, pay-expired, pay-refunded, pay-over), whole in Dusk. In the other sets its
// states are the box alone, with step 31's three and the two of step 7 that are not photographed there: pay-payable shows
// each set's ground. portal-paypal-part is a sign-up with a part sent back (390, Dusk).
const card50 = (name, paypal, word, check = true) => ({ name: `portal-paypal-${name}`, kind: 'portal-places', known: 'portal-payments', open: async ({ page, settings }) => {
  await settings({ paypal });
  await page.route('**/api/admin/payments/check', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), checked_at: '2030-01-10T16:58:00.000Z' } });
  });
  await places(page, '#payments');
  const card = page.locator('details.pr').filter({ hasText: 'Is PayPal ready?' });
  if (!await card.evaluate((d) => d.open)) await card.locator('summary').click();
  if (check) {
    await card.getByRole('button', { name: 'Check now' }).click();
    await expect(card).toContainText('Asked PayPal');
    // The note of what it says stands over the card for a few seconds.
    await page.evaluate(() => { document.activeElement.blur(); document.querySelector('[data-bind="status"]').textContent = ''; });
  }
  await expect(card.locator('summary')).toContainText(word);
  await page.mouse.move(0, 0);
  await relay49(page);
  return { target: card, scope: 'details.pr' };
} });
/** The Delgado sign-up, paid online for real money, as the live site has it. */
const live50 = (then) => async ({ page, settings }) => {
  const done = paidOnline37();
  try {
    sql.run(`update public.payments set environment = 'live' where order_id = 'VIEW37ORDER'`);
    await settings({ paypal: 'live' });
    return { ...await then(page), done };
  } catch (err) { done(); throw err; }
};
const REFUND_50 = { name: 'portal-paypal-refund', kind: 'portal-places', known: 'portal-event-signups', open: live50(async (page) => {
  await delgadoOpen(page);
  await page.getByRole('button', { name: 'Refund $40 through PayPal' }).click();
  const box = page.getByRole('alertdialog', { name: 'Refund through PayPal?' });
  await expect(box.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.mouse.move(0, 0);
  await settle(page);
  return { target: box, scope: '#rf-dlg' };
}) };
const PART_50 = { name: 'portal-paypal-part', kind: 'portal', known: 'portal-event-signups', open: live50(async (page) => {
  sql.run(`update public.payments set refunded_cents = 1000 where order_id = 'VIEW37ORDER'`);
  await delgadoOpen(page);
  await expect(page.getByText('$10 of $40 sent back', { exact: true })).toBeVisible();
  await relay49(page);
  return { target: page.locator('.reg-paybox'), scope: '.reg-paybox' };
}) };
const PORTAL_50 = [card50('waiting', false, 'Not yet', false), card50('half', 'half', 'Not yet'), card50('refused', 'refused', 'Not yet'), card50('ready', true, 'Ready'), REFUND_50];

/** The pay page with the answer about its sign-up changed on the way, or back from PayPal: see returning50. */
const pay50 = (name, words, { signup = {}, address = '', capture = null } = {}) => ({ name: `pay-${name}`, kind: 'public', open: async ({ page, request }) => {
  const reg = await registerByApi(request, { event: 'jun15', email: 'pay.page@example.com', people: [{ name: 'Sky Paywell', division: 'adult' }, { name: 'Bay Paywell', division: 'youth' }] });
  const done = () => sql.run(`delete from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`);
  try {
    let body = null;
    await page.route('**/api/pay/info', async (route) => {
      const response = await route.fetch();
      body = await response.json();
      body.signup = { ...body.signup, ...signup, event: { ...body.signup.event, ...signup.event } };
      await route.fulfill({ response, json: body });
    });
    // An order of PayPal's that nobody made: 'wait' is never answered, as while PayPal is being asked.
    if (capture) await page.route('**/api/pay/capture', (route) => (capture === 'wait' ? null : route.fulfill({ json: { ...body, ok: true, online: true, sandbox: true, outcome: capture, signup: { event: { name: 'June Circuit', date: '2030-06-15', checkin_time: '15:30:00', start_time: '16:00:00' }, adults: 1, youth: 1, total_cents: 3000, status: 'unpaid', paid_online: false, pending: false, event_over: false } } })));
    await page.clock.setFixedTime(NOW);
    await page.goto(`/pay${address}#${reg.pay_token}`);
    await expect(page.getByRole('status')).toContainText(words);
    // Settling waits for every answer, and this one never comes.
    if (capture === 'wait') await page.evaluate(() => document.fonts.ready);
    else await settle(page);
    return { done };
  } catch (err) { done(); throw err; }
} });
const PAY_50 = [
  pay50('returning', 'Confirming your payment with PayPal…', { address: '?paypal=return&token=VIEW50ORDER', capture: 'wait' }),
  pay50('receipt', 'You’re paid.', { signup: { status: 'paid', paid_online: true, event: { slug: 'jun15', sunset_time: '20:28:00' } } }),
  pay50('cancelled', 'You left PayPal before paying', { address: '?paypal=cancel&token=VIEW50ORDER' }),
  pay50('expired', 'The payment was not finished at PayPal', { address: '?paypal=return&token=VIEW50ORDER', capture: 'expired' }),
  pay50('refunded', 'This sign-up was refunded', { signup: { status: 'refunded' } }),
  pay50('over', 'This event has already taken place', { signup: { event_over: true } }),
];
const boxOnly = (v) => ({ ...v, only: undefined, open: async (args) => ({ ...await v.open(args), target: args.page.locator('.pay-box') }) });
const SETS_50 = /-pay-(paid|online-off|pending|declined|not-found)$/;
for (const v of [...VIEWS, ...BY_STEP.flatMap((b) => b.views)].filter((v) => v.theme && SETS_50.test(v.name))) Object.assign(v, boxOnly({ ...v }));
owns(50, [...PORTAL_50, PART_50, ...PAY_50,
  ...THEMES_14.flatMap((id) => [...PORTAL_50.map((v) => ({ ...inPortalSet(v, id), only: undefined })), ...PAY_50.map((v) => boxOnly(themed(v, id)))])]);
// ── end: step 50 ──

// ── views: step 51 (Bitcoin invoices) ──
// New, at 390 and 1440, whole in Dusk and the box alone in the other sets: the pay page with both ways to pay (pay-btc-choice)
// and each state of an invoice: pay-btc-lightning, -onchain, -dark
// (the Lightning code ended before the price did), -seen, -short, -short-desk (no way to send the rest), -expired,
// -receipt, and the team's sample (-sample). In Dusk alone: a test payment on a real sign-up (-test), and the receipt for two
// more numbers (-receipt-143 and -144), for each number has a sunset of its own. The portal's, in the four sets: the two ways
// at the door and the code (portal-btc-ways, -code), and "Is Bitcoin ready?" off and ready (portal-btc-off, -ready). In Dusk:
// a receipt in bitcoin on Payments (portal-btc-receipt).
//
// The answers are made here with the server's own stateOf(), for an invoice of the stand-in's has another text each time.
const NOW_51 = NOW.getTime(), BTC_51 = { lightning: `lnbc300u1p${'5vj3k9x0q8wz7r2ydgtmn4s6fhcae'.repeat(9)}`, address: 'bc1q5vj3k9x0q8wz7r2ydgtmn4s6fhcaelpu3t7m0' };
const invoice51 = (status, { dark = false, number = 142, network = null, missing = null, rest = true, flag = null, env = 'live', cents = 3000, sats = 31250 } = {}) => ({
  ...stateOf({ number, status, environment: env, amount_cents: cents, amount_sats: sats, missing_sats: missing, network, expires_at: new Date(NOW_51 + 612000).toISOString(), paid_at: '2030-01-10T16:58:00Z', paid_this: !flag, flag },
    { now: NOW_51, passCode: 'SC-SKYP-AYWE-LL51', said: { lightning: status === 'waiting' ? BTC_51.lightning : null, lightningUntil: new Date(NOW_51 + (dark ? -1000 : 312000)).toISOString(), address: rest ? BTC_51.address : null } }),
});
/** The pay page of a sign-up of $30: what the press answers first, and what the page finds when it asks again. */
const pay51 = (name, { then = null, first = invoice51('waiting'), press = null, words, sign = {} } = {}) => ({ name: `pay-btc-${name}`, kind: 'public', open: async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const reg = await registerByApi(request, { event: 'jun15', email: 'pay.page@example.com', people: [{ name: 'Sky Paywell', division: 'adult' }, { name: 'Bay Paywell', division: 'youth' }] });
  const done = () => sql.run(`delete from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`);
  try {
    let body = null, started = false;
    await page.route('**/api/pay/info', async (route) => { const response = await route.fetch(); body = await response.json(); await route.fulfill({ response }); });
    const answer = (invoice) => ({ json: { ...body, invoice, signup: { ...body.signup, ...(invoice && invoice.status === 'paid' ? { status: 'paid' } : {}), ...sign } } });
    await page.route('**/api/pay/bitcoin/start', (route) => { started = true; return route.fulfill(answer(first)); });
    await page.route('**/api/pay/bitcoin/status', (route) => route.fulfill(answer(started ? then || first : null)));
    await page.clock.setFixedTime(NOW);
    await page.goto(`/pay#${reg.pay_token}`);
    const button = page.getByRole('button', { name: 'Pay with Bitcoin' });
    await expect(button).toBeVisible();
    if (name !== 'choice') await button.click();
    if (press) await page.getByRole('button', { name: press, exact: true }).click();
    if (words) await expect(page.locator('main')).toContainText(words);
    await page.evaluate(() => document.activeElement.blur());
    await page.mouse.move(0, 0);
    await settle(page);
    return { done };
  } catch (err) { done(); throw err; }
} });
const short51 = (rest) => invoice51('underpaid', { network: 'onchain', missing: 9375, rest });
const receipt51 = (name, number, network) => pay51(name, { then: invoice51('paid', { number, network }), words: 'Paid with Bitcoin' });
const PAY_51 = [
  pay51('choice'), pay51('lightning', { words: '10:12' }), pay51('onchain', { press: 'On-chain', words: 'On-chain takes about ten minutes' }),
  pay51('dark', { then: invoice51('waiting', { dark: true }), words: 'This Lightning code ran out.' }),
  pay51('seen', { then: invoice51('seen', { network: 'onchain' }), words: 'It is final after one confirmation' }),
  pay51('short', { then: short51(true), words: 'Send the rest to this code.' }), pay51('short-desk', { then: short51(false), words: 'Show this to the team at check-in.' }),
  pay51('expired', { then: invoice51('expired'), words: 'The price ran out.' }), receipt51('receipt', 142, 'lightning'),
  { name: 'pay-btc-sample', kind: 'public', open: async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('/pay?sample=bitcoin'); // it opens on its invoice
    await expect(page.locator('[data-bind="invoice"]').getByRole('img')).toBeVisible();
    await page.evaluate(() => document.activeElement.blur());
    await page.mouse.move(0, 0);
    await settle(page);
    return {};
  } },
];
const PAY_51_DUSK = [receipt51('receipt-143', 143, 'onchain'), receipt51('receipt-144', 144, 'lightning'),
  pay51('test', { then: invoice51('paid', { flag: 'dev_real_signup', env: 'dev' }), words: 'test payment' })];

/** The Delgado sign-up at June Circuit's door, with Bitcoin pressed. */
const door51 = (name, open) => ({ name: `portal-btc-${name}`, kind: 'portal-places', known: 'portal-door', open: async ({ page, settings }) => {
  await settings({ bitcoin: true });
  await page.route('**/api/admin/bitcoin/code', (route) => route.fulfill({ json: { ok: true, invoice: invoice51('waiting', { cents: 4000, sats: 41667 }) } }));
  await places(page, '#event/jun15/door');
  await page.getByRole('searchbox', { name: 'Find someone' }).fill('Delgado');
  await page.getByRole('button', { name: 'Bitcoin', exact: true }).click();
  const box = page.getByRole('dialog', { name: / in bitcoin$/ });
  await expect(box).toBeVisible();
  if (open) await open(box);
  await page.evaluate(() => document.activeElement.blur());
  await page.mouse.move(0, 0);
  await settle(page);
  return { target: box, scope: '#btc-dlg' };
} });
const ready51 = (name, bitcoin, word) => ({ name: `portal-btc-${name}`, kind: 'portal-places', known: 'portal-payments', open: async ({ page, settings }) => {
  await settings({ bitcoin });
  await page.route('**/api/admin/bitcoin/check', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), checked_at: '2030-01-10T16:58:00.000Z' } });
  });
  await places(page, '#payments');
  const card = page.locator('[data-bind="bitcoin-state"] details');
  if (!await card.evaluate((d) => d.open)) await card.locator('summary').click();
  if (bitcoin) {
    await card.getByRole('button', { name: 'Check now' }).click();
    await expect(card).toContainText('Asked the service');
    await page.evaluate(() => { document.activeElement.blur(); document.querySelector('[data-bind="status"]').textContent = ''; });
  }
  await expect(card.locator('summary')).toContainText(word);
  await page.mouse.move(0, 0);
  await relay49(page);
  return { target: card, scope: '[data-bind="bitcoin-state"]' };
} });
const PORTAL_51 = [door51('ways'), door51('code', async (box) => {
  await box.getByRole('button', { name: 'Show a code' }).click();
  await expect(box.getByRole('img', { name: 'The Lightning code to scan' })).toBeVisible();
  await expect(box.getByRole('status')).toHaveText('Waiting for the payment.');
}), ready51('off', false, 'Not yet'), ready51('ready', true, 'Ready')];
// Step 49's own sign-up that paid in bitcoin, as if by an invoice.
const RECEIPT_51 = { name: 'portal-btc-receipt', kind: 'portal-places', known: 'portal-payments', open: with49(`#payments?method=bitcoin&event=wl-${BOOKS_49}-d`, async (page) => {
  await page.route('**/api/admin/payments/entry*', async (route) => {
    const response = await route.fetch(), body = await response.json();
    const entries = body.entries.map((e) => ({ ...e, source: 'bitcoin', by: null }));
    await route.fulfill({ response, json: { ...body, entries, bitcoin: ['41,667 sats · 1 BTC = $96,000 · Lightning · invoice SC-0142'] } });
  });
  await entries49(page).first().getByRole('button').click();
  await expect(page.getByRole('region', { name: 'Receipt' })).toContainText('In bitcoin: 41,667 sats');
}) };
owns(51, [...PAY_51, ...PAY_51_DUSK, ...PORTAL_51, RECEIPT_51,
  ...THEMES_14.flatMap((id) => [...PAY_51.map((v) => boxOnly(themed(v, id))), ...PORTAL_51.map((v) => ({ ...inPortalSet(v, id), only: undefined }))])]);
// ── end: step 51 ──

// ── views: step 52 (0.8 checked) ──
// New, at 390 and 1440 in the four sets: "The guide" open on a card of Payments (portal-guide), Bitcoin's, which has every
// part one can have: headings, steps, lists, links and tables. The rest of step 52 adds no view.
const GUIDE_52 = { name: 'portal-guide', kind: 'portal-places', known: 'portal-payments', open: async ({ page, settings }) => {
  await settings({ bitcoin: true });
  await places(page, '#payments');
  const card = page.locator('details.pr').filter({ hasText: 'Is Bitcoin ready?' });
  if (!await card.evaluate((d) => d.open)) await card.locator('summary').click();
  await card.getByRole('button', { name: 'The guide' }).click();
  await expect(card.getByRole('heading', { name: 'The choice still open' })).toBeVisible();
  await page.mouse.move(0, 0);
  await relay49(page);
  // It starts .14 px short of a whole one, and the picture is three screens tall: on a busy machine a third of its lines then stood
  // a pixel lower than on a free one. From a whole pixel they always stand the same.
  await card.locator('.gd').evaluate((el) => { const y = el.getBoundingClientRect().top + scrollY; el.style.setProperty('margin-top', `${Math.ceil(y) - y}px`); });
  return { target: card.locator('.gd'), scope: '.gd' };
} };
owns(52, [GUIDE_52, ...THEMES_14.map((id) => ({ ...inPortalSet(GUIDE_52, id), only: undefined }))]);
// ── end: step 52 ──

{
  const base = (v) => (v.theme || v.portalSet ? v.name.slice((v.theme || v.portalSet).length + 1) : v.name);
  const ordered = [];
  for (const { step, views } of BY_STEP) {
    for (const x of views) {
      if (typeof x === 'object' && !(x instanceof RegExp)) { ordered.push(x); continue; }
      const group = VIEWS.filter((v) => (x instanceof RegExp ? x.test(base(v)) : base(v) === x));
      if (!group.length) throw new Error(`views.js: step ${step} owns ${x}, and no view is called that`);
      ordered.push(...group);
    }
  }
  const twice = [...new Set(ordered.filter((v, i) => ordered.indexOf(v) !== i).map((v) => v.name))];
  const left = VIEWS.filter((v) => !ordered.includes(v)).map((v) => v.name);
  if (twice.length || left.length) throw new Error(`views.js: every view is owned by one step (owned twice: ${twice.join(', ') || 'none'}; by none: ${left.join(', ') || 'none'})`);
  VIEWS.splice(0, VIEWS.length, ...ordered);
}

// A control stays down for a moment after a tap, so that a short one is seen (step 47, public/look.js). A view is open once
// what it pressed last is up again; the kit page's own pressed buttons stay as they are.
for (const view of VIEWS) {
  const { open } = view;
  view.open = async (args) => {
    const shown = await open(args);
    await args.page.waitForFunction(() => ![...document.querySelectorAll('.lk-down')].some((el) => !el.closest('.kit-press')));
    return shown;
  };
}
