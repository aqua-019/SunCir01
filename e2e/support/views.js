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
// Views marked portal are taken at 390 only; the public ones at 390 and 1440; Editor Mode's at 390 and 1440, and its
// three panes at 1440 only.
//
// The browser clock is fixed (page.clock.setFixedTime) relative to the 2030 test events, so the countdown and the
// featured event never move; the times the portal shows come from the seed's fixed moments.
import { expect, signIn, registerByApi, sql, homeReady, adminCall } from './fixtures.js';
import { regDialog } from './site.js';

export const NOW = new Date('2030-01-10T17:00:00Z'); // noon in New York, five months before the first test event
const AFTER_ALL = new Date('2031-01-10T17:00:00Z'); // no test event ahead: "Coming soon"
const BEFORE_DATA = new Date('2026-12-01T17:00:00Z'); // data.js's own events are still ahead, for the fallback

export const WIDTHS = { public: [390, 1440], portal: [390], editor: [390, 1440], 'editor-wide': [1440] };

/** Waits for the fonts and every image, scrolling once through the page so lazy images load. */
export async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const step = Math.max(200, Math.floor(innerHeight * 0.8));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 50));
    }
    scrollTo(0, 0);
    await Promise.all([...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; })));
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
  await page.waitForLoadState('networkidle');
}

async function home(page, at = NOW) {
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await homeReady(page);
  await settle(page);
}

/** Opens sign-up from the featured event and fills the steps before `step`, with made-up names. */
async function signUpAt(page, step) {
  await home(page);
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'June Circuit', exact: true }) })
    .getByRole('button', { name: 'Register' }).click();
  const d = regDialog(page);
  await expect(d.getByText('Step 1 of 4', { exact: true })).toBeVisible();
  await d.getByLabel('Your name', { exact: true }).fill('Avery Dunewood');
  await d.getByRole('button', { name: 'Add a child or family member' }).click();
  await d.getByLabel('Name of person 2', { exact: true }).fill('Rowan Dunewood');
  await d.locator('.pp').nth(1).getByRole('radio', { name: 'Youth' }).check();
  if (step > 1) {
    await d.getByRole('button', { name: 'Continue' }).click();
    await expect(d.getByText('Step 2 of 4', { exact: true })).toBeVisible();
    await d.getByRole('textbox', { name: 'Email' }).fill('avery.dunewood@example.com');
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

async function portal(page, hash, role = 'owner') {
  await page.clock.setFixedTime(NOW);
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

/** Opens Editor Mode at `hash`, signed in as the owner, after `versions()` has made the site versions it should show. */
async function editor(page, hash, versions) {
  clearSite();
  await page.clock.setFixedTime(NOW);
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

const EDITOR = [
  // One column on a phone (the outline), three panes on a computer. The preview is masked: the frame's page is
  // photographed as itself, and once whole in editor-panes.
  { name: 'editor-outline', kind: 'editor', open: async ({ page }) => {
    await editor(page, '#editor');
    await expect(page.getByRole('navigation', { name: 'Editor outline' }).getByRole('link', { name: 'Home page' })).toBeVisible();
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
  // The three panes with the preview in them, on a computer.
  { name: 'editor-panes', kind: 'editor-wide', open: async ({ page }) => {
    await editor(page, '#editor/section-hero');
    const frame = frameOf(page).contentFrame();
    await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();
    await frame.locator('body').evaluate(async () => {
      const style = document.createElement('style');
      style.textContent = '#sea { visibility: hidden !important; }';
      document.head.appendChild(style);
      for (const v of document.querySelectorAll('video')) v.controls = false;
      while (document.querySelector('.ld')) await new Promise((r) => setTimeout(r, 50));
      await document.fonts.ready;
      await Promise.all([...document.images].filter((i) => !i.complete && i.loading !== 'lazy').map((i) => new Promise((r) => { i.onload = i.onerror = r; })));
    });
    await page.waitForLoadState('networkidle');
    return { screen: true, exclude: 'iframe', done: clearSite };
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
];
