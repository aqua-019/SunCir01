// Every page and window the screenshots (e2e/visual) and the accessibility checks (e2e/a11y) look at, brought to the
// same state the same way. Each view's open() leaves the page ready and answers what to look at:
//   { target }  a locator to photograph alone (a window, or the section an inline form opens in), or none for the
//               whole page, full length;
//   { scope }   the CSS selector of that window or section, for the accessibility scan (none: the whole page);
//   { mask }    locators covered in screenshots (times from the real clock). The particle water is hidden in every
//               screenshot by e2e/visual/screens.spec.js, since it sits behind the hero's text.
// Views marked portal are taken at 390 only; the public ones at 390 and 1440.
//
// The browser clock is fixed (page.clock.setFixedTime) relative to the 2030 test events, so the countdown and the
// featured event never move; the times the portal shows come from the seed's fixed moments.
import { expect, signIn, registerByApi, sql, homeReady } from './fixtures.js';
import { regDialog } from './site.js';

export const NOW = new Date('2030-01-10T17:00:00Z'); // noon in New York, five months before the first test event
const AFTER_ALL = new Date('2031-01-10T17:00:00Z'); // no test event ahead: "Coming soon"
const BEFORE_DATA = new Date('2026-12-01T17:00:00Z'); // data.js's own events are still ahead, for the fallback

export const WIDTHS = { public: [390, 1440], portal: [390] };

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
  await settle(page);
}

// Times from the real clock in the portal: when someone last signed in.
const lastSeen = (page) => [page.getByText(/^Last seen /)];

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
];
