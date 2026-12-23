// Portal journey: the door screen on event day (step 24). Find a sign-up by name (accents and case ignored) and by the
// last four of its pass code, check people in, "Paid, check in" by cash, undo; a check-in made with no signal waits
// on the phone, through a reload, and goes when the signal is back, while a payment never waits; a walk-up on a paid
// event, signed on the phone, paid by cash, checked in and emailed its pass with the QR code; a walk-up refused on a
// full event; scanning a pass with Chromium's fake camera; and a heat of results typed row by row and pasted as a list.
// Staff do the day-of work, so staff sign in, except where an owner's link is checked.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { test, expect, unique, signIn, registerByApi, adminCall, sql, BASE } from '../support/fixtures.js';
import { holdOn } from '../support/portal.js';
import { passCamera } from '../support/camera.js';
import { FAKE_DOMAIN } from '../../scripts/fakes.mjs';

const checkedIn = (code) => sql.rows(`
  select e.full_name, (e.checked_in_at is not null)::text from public.entrants e
    join public.registrations g on g.id = e.registration_id where g.pass_code = ${sql.literal(code)} order by e.seq`);
const payment = (code) => sql.rows(`select payment_status, coalesce(payment_method, '') from public.registrations where pass_code = ${sql.literal(code)}`)[0];
const lastFour = (code) => code.replace(/-/g, '').slice(-4);

// Every sign-up a journey here makes goes again once it ends, its people with it: these journeys run in Chromium and
// again in WebKit, and would otherwise take 14 of June Circuit's 60 places from the journeys after them.
const made = [];
const mine = (u) => { made.push(u); return u; };
test.afterEach(() => {
  for (const u of made.splice(0)) sql.run(`delete from public.registrations where position(${sql.literal(u)} in contact_email) > 0`);
});

/** The door screen's own region (named by the event) and its status line, which screen readers hear. */
const door = (page, name = 'June Circuit') => page.getByRole('region', { name });
const said = (page, name) => door(page, name).getByRole('status').first();
const findBox = (page) => page.getByRole('searchbox', { name: 'Find someone' });

test('the door: find by name and by the last four, check in, Paid check in by cash, undo, other passes', { tag: '@phone' }, async ({ page, request }) => {
  const u = mine(unique());
  const family = await registerByApi(request, {
    event: 'jun15', email: `brandt.${u}@example.com`,
    people: [{ name: `Élodie Brandt ${u}`, division: 'adult' }, { name: `Noé Brandt ${u}`, division: 'youth' }],
  });
  const solo = await registerByApi(request, { event: 'jun15', email: `quay.${u}@example.com`, people: [{ name: `Sage Quay ${u}`, division: 'adult' }] });
  const july = await registerByApi(request, { event: 'jul20', email: `july.${u}@example.com`, people: [{ name: `Juno Vale ${u}`, division: 'adult' }] });

  await signIn(page, 'staff');
  await page.goto('/admin/#event/jun15/door');
  await expect(page.getByRole('heading', { level: 1, name: 'June Circuit' })).toBeVisible();
  await expect(findBox(page)).toBeFocused();
  // In Events, with the door's own help topic beside its title.
  await expect(page.getByRole('navigation', { name: 'Portal' }).getByRole('link', { name: 'Events' })).toHaveAttribute('aria-current', 'page');
  await expect(door(page).getByRole('link', { name: 'Help: check people in at the door' })).toHaveAttribute('href', '#help/door');

  // By name, as typed at the door: no accents, any case. One match opens by itself.
  await findBox(page).fill(`elodie BRANDT ${u}`);
  const card = page.getByRole('article', { name: `Élodie Brandt ${u}, Noé Brandt ${u}` });
  await expect(card).toBeVisible();
  await expect(card.getByRole('group', { name: 'Owes $30.00' })).toBeVisible();
  await card.getByRole('button', { name: `Check in Noé Brandt ${u}, still owes` }).click();
  await expect(said(page)).toHaveText(`Noé Brandt ${u} checked in.`);
  // The box is cleared and ready for the next person; the sign-up stays open under it.
  await expect(findBox(page)).toHaveValue('');
  await expect(findBox(page)).toBeFocused();
  await expect(card.getByRole('button', { name: `Undo check-in for Noé Brandt ${u}` })).toBeVisible();
  expect(checkedIn(family.pass_code)).toEqual([[`Élodie Brandt ${u}`, 'false'], [`Noé Brandt ${u}`, 'true']]);
  // The rest, still owing.
  await card.getByRole('button', { name: 'Check in the rest, still owes', exact: true }).click();
  await expect(said(page)).toHaveText(`Élodie Brandt ${u} checked in.`);
  expect(checkedIn(family.pass_code).map((r) => r[1])).toEqual(['true', 'true']);
  expect(payment(family.pass_code)).toEqual(['unpaid', '']);

  // By the last four of the pass code: Paid, check in, by cash, in one tap.
  await findBox(page).fill(lastFour(solo.pass_code));
  const soloCard = page.getByRole('article', { name: `Sage Quay ${u}` });
  await soloCard.getByRole('button', { name: 'Paid, check in, paid by Cash' }).click();
  await expect(said(page)).toHaveText(`Paid by Cash. Sage Quay ${u} checked in.`);
  expect(payment(solo.pass_code)).toEqual(['paid', 'cash']);
  expect(checkedIn(solo.pass_code)).toEqual([[`Sage Quay ${u}`, 'true']]);
  // Undo the check-in from the toast (the card has its own Undo too); the payment stays.
  await expect(soloCard.getByRole('button', { name: `Undo check-in for Sage Quay ${u}` })).toBeVisible();
  await door(page).getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(said(page)).toHaveText(`Check-in undone for Sage Quay ${u}.`);
  expect(checkedIn(solo.pass_code)).toEqual([[`Sage Quay ${u}`, 'false']]);
  await expect(door(page).getByRole('button', { name: 'Undo', exact: true })).toBeHidden();
  expect(payment(solo.pass_code)).toEqual(['paid', 'cash']);

  // The whole pass code, with or without its dashes.
  await findBox(page).fill(solo.pass_code.replace(/-/g, '').toLowerCase());
  await expect(soloCard).toBeVisible();
  // Another event's pass says whose it is, with a way there; a code nobody has says so.
  await findBox(page).fill(july.pass_code);
  await expect(page.getByRole('alert')).toHaveText('This pass is for the July Circuit. Open its door screen');
  await expect(page.getByRole('link', { name: 'Open its door screen' })).toHaveAttribute('href', '#event/jul20/door');
  await findBox(page).fill('SC-2222-3333-4444');
  await expect(page.getByRole('alert')).toHaveText('No sign-up has this pass code.');

  // On the event's Sign-ups, the way in.
  await page.goto('/admin/#event/jun15');
  await page.getByRole('link', { name: 'Open the door screen' }).click();
  await expect(page).toHaveURL(/#event\/jun15\/door$/);
  await expect(findBox(page)).toBeFocused();
});

test('no signal: a check-in waits on the phone, through a reload, and goes when the signal is back; a payment never waits', async ({ page, request, context }) => {
  const u = mine(unique());
  const pair = await registerByApi(request, {
    event: 'jun15', email: `moss.${u}@example.com`,
    people: [{ name: `Ren Moss ${u}`, division: 'adult' }, { name: `Ula Moss ${u}`, division: 'adult' }],
  });
  const other = await registerByApi(request, { event: 'jun15', email: `pell.${u}@example.com`, people: [{ name: `Vic Pell ${u}`, division: 'adult' }] });
  await signIn(page, 'staff');
  await page.goto('/admin/#event/jun15/door');
  await findBox(page).fill(`Ren Moss ${u}`);
  const card = page.getByRole('article', { name: `Ren Moss ${u}, Ula Moss ${u}` });
  await expect(card).toBeVisible();

  await context.setOffline(true);
  await card.getByRole('button', { name: `Check in Ren Moss ${u}, still owes` }).click();
  await expect(said(page)).toHaveText(`No signal: Ren Moss ${u} will be checked in when it is back.`);
  await expect(page.getByText('Waiting to send (1)')).toBeVisible();
  // Never shown as in before the server says so.
  await expect(card.getByText('Waiting to send', { exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: `Undo check-in for Ren Moss ${u}` })).toHaveCount(0);
  expect(checkedIn(pair.pass_code)).toEqual([[`Ren Moss ${u}`, 'false'], [`Ula Moss ${u}`, 'false']]);
  // A payment is never kept to send later.
  await card.getByRole('button', { name: 'Paid, check in, paid by Cash' }).click();
  await expect(said(page)).toHaveText('No signal: try Paid, check in again when there is signal. Nothing was saved.');
  expect(payment(pair.pass_code)).toEqual(['unpaid', '']);

  // The signal comes back: it goes by itself, once.
  await context.setOffline(false);
  await expect(said(page)).toHaveText(`Sent: Ren Moss ${u} checked in.`);
  await expect(page.getByText(/^Waiting to send/)).toHaveCount(0);
  expect(checkedIn(pair.pass_code)).toEqual([[`Ren Moss ${u}`, 'true'], [`Ula Moss ${u}`, 'false']]);

  // No answer from the server (a dead spot): the check-in waits, and is still waiting after a reload.
  await page.route(/\/api\/admin\/checkin/, (route) => route.abort('internetdisconnected'));
  await findBox(page).fill(`Vic Pell ${u}`);
  await page.getByRole('article', { name: `Vic Pell ${u}` }).getByRole('button', { name: `Check in Vic Pell ${u}, still owes` }).click();
  await expect(said(page)).toHaveText(`No answer: Vic Pell ${u} will be checked in when the signal is back.`);
  await expect(page.getByText('Waiting to send (1)')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Waiting to send (1)')).toBeVisible();
  expect(checkedIn(other.pass_code)).toEqual([[`Vic Pell ${u}`, 'false']]);
  await page.unroute(/\/api\/admin\/checkin/);
  await page.getByRole('button', { name: 'Send now' }).click();
  await expect(said(page)).toHaveText(`Sent: Vic Pell ${u} checked in.`);
  await expect(page.getByText(/^Waiting to send/)).toHaveCount(0);
  expect(checkedIn(other.pass_code)).toEqual([[`Vic Pell ${u}`, 'true']]);
  // Nothing is left on the phone.
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('sc-door-queue')) || '[]')).toEqual([]);
});

test('no signal on a phone: the chip says Offline and how many wait, and goes once they are sent', { tag: '@phone' }, async ({ page, request, context }) => {
  const u = mine(unique());
  const one = await registerByApi(request, { event: 'jun15', email: `tor.${u}@example.com`, people: [{ name: `Ida Tor ${u}`, division: 'adult' }] });
  await signIn(page, 'staff');
  await page.goto('/admin/#event/jun15/door');
  const chip = door(page).locator('.door-net');
  await expect(chip).toBeHidden();
  await findBox(page).fill(`Ida Tor ${u}`);
  const card = page.getByRole('article', { name: `Ida Tor ${u}` });
  await expect(card).toBeVisible();

  await context.setOffline(true);
  await expect(chip).toHaveText('Offline');
  await card.getByRole('button', { name: `Check in Ida Tor ${u}, still owes` }).click();
  await expect(said(page)).toHaveText(`No signal: Ida Tor ${u} will be checked in when it is back.`);
  await expect(chip).toHaveText('Offline · 1 to send');
  expect(checkedIn(one.pass_code)).toEqual([[`Ida Tor ${u}`, 'false']]);

  await context.setOffline(false);
  await expect(said(page)).toHaveText(`Sent: Ida Tor ${u} checked in.`);
  await expect(chip).toBeHidden();
  expect(checkedIn(one.pass_code)).toEqual([[`Ida Tor ${u}`, 'true']]);
});

test('a walk-up on a paid event: signed on the phone, paid by cash, checked in, the pass emailed with its QR code', { tag: '@phone' }, async ({ page, fakes }) => {
  const u = mine(unique());
  const [ivy, ash] = [`Ivy Rook ${u}`, `Ash Rook ${u}`];
  const email = `ivy.${u}@${FAKE_DOMAIN}`;
  await signIn(page, 'staff');
  await page.goto('/admin/#event/jun15/door');
  await page.getByRole('button', { name: 'Add a walk-up' }).click();

  // 1. Who: what the public sign-up asks.
  await expect(page.getByRole('heading', { name: 'Add a walk-up' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(ivy);
  await page.getByRole('button', { name: 'Add a person' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).nth(1).fill(ash);
  await page.getByRole('group', { name: 'Adult or youth' }).nth(1).getByRole('radio', { name: 'Youth' }).check();
  await page.getByRole('textbox', { name: 'Email, for the pass' }).fill(email);
  await page.getByRole('button', { name: 'Next: hand them the phone' }).click();

  // 2. The waiver, read and signed by the person, on the team member's phone.
  await expect(page.getByRole('heading', { name: 'Read and sign' })).toBeVisible();
  await expect(page.getByText('Hand the phone to Ivy.')).toBeVisible();
  const { data: form } = await adminCall(page, 'walkup?event=jun15');
  await expect(page.getByRole('heading', { name: form.waiver.title })).toBeVisible();
  await page.getByRole('checkbox', { name: 'I have read the waiver and agree to it for myself' }).check();
  await page.getByRole('checkbox', { name: `I am the parent or legal guardian of ${ash}` }).check();
  await page.getByRole('textbox', { name: 'Type your full name to sign' }).fill(ivy);
  await page.getByRole('button', { name: 'Signed: hand the phone back' }).click();

  // 3. Paying: the price is the event's, and Check them in now is on.
  await expect(page.getByRole('heading', { name: 'Paying' })).toBeVisible();
  await expect(page.getByText('$30.00')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /^Check them in now/ })).toBeChecked();
  await holdOn(page, page.getByRole('button', { name: 'Paid by Cash: add the walk-up' }));
  await expect(said(page)).toHaveText(`Walk-up added: ${ivy}, ${ash}. Checked in. Pass emailed.`);
  await expect(page.getByRole('article', { name: `${ivy}, ${ash}` }).getByText(/walk-up$/)).toBeVisible();

  const [reg] = sql.rows(`select id, pass_code, walk_up::text, payment_status, payment_method, total_cents, waiver_signed_name from public.registrations where contact_email = ${sql.literal(email)}`);
  expect(reg.slice(2)).toEqual(['true', 'paid', 'cash', '3000', ivy]);
  expect(checkedIn(reg[1])).toEqual([[ivy, 'true'], [ash, 'true']]);
  // The waiver as the phone showed it, word for word.
  expect(sql.rows(`select (w.title = ${sql.literal(form.waiver.title)})::text, (w.text = ${sql.literal(form.waiver.text)})::text, (w.full_text = ${sql.literal(form.waiver.full)})::text
    from public.registrations r join public.waiver_texts w on w.id = r.waiver_id where r.id = ${sql.literal(reg[0])}`)).toEqual([['true', 'true', 'true']]);
  // Who added it, with ids and counts only.
  const [audit] = sql.rows(`select s.email, a.details::text from public.audit_log a join public.staff s on s.id = a.staff_id
    where a.action = 'walk_up_added' and a.target_id = ${sql.literal(reg[0])}`);
  expect(audit[0]).toBe('staff@example.com');
  expect(audit[1]).not.toContain('Rook');
  expect(audit[1]).not.toContain('@');

  // The pass email, as at sign-up, with the QR code inline.
  const sent = (await fakes.emails()).filter((m) => [].concat(m.to).includes(email));
  expect(sent).toHaveLength(1);
  expect(sent[0].text).toContain(reg[1]);
  expect(sent[0].attachments).toEqual([expect.objectContaining({ filename: 'pass-qr.png', content_type: 'image/png', content_id: 'pass-qr' })]);
  expect(sent[0].html).toContain('src="cid:pass-qr"');
  expect(sent[0].html).toContain(reg[1]);
});

test('a walk-up on a full event is refused, and an owner is shown where to raise the capacity', async ({ page }) => {
  const u = unique();
  const email = `full.${u}@example.com`;
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun29/door');
  await expect(page.getByRole('heading', { level: 1, name: 'Sprint Heat' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a walk-up' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`Yan Full ${u}`);
  await page.getByRole('textbox', { name: 'Email, for the pass' }).fill(email);
  await page.getByRole('button', { name: 'Next: hand them the phone' }).click();
  await page.getByRole('checkbox', { name: 'I have read the waiver and agree to it for myself' }).check();
  await page.getByRole('textbox', { name: 'Type your full name to sign' }).fill(`Yan Full ${u}`);
  await page.getByRole('button', { name: 'Signed: hand the phone back' }).click();
  await holdOn(page, page.getByRole('button', { name: 'Paid by Cash: add the walk-up' }));
  await expect(page.getByRole('alert')).toContainText('This event is full.');
  await expect(page.getByRole('link', { name: 'Raise the capacity in Details' })).toHaveAttribute('href', '#event/jun29/details');
  expect(sql.value(`select count(*) from public.registrations where contact_email = ${sql.literal(email)}`)).toBe('0');
});

test('scanning a pass with the camera opens its sign-up, and the camera stops', async ({ request, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium plays a file as the camera');
  const u = mine(unique());
  const solo = await registerByApi(request, { event: 'jun15', email: `scan.${u}@example.com`, people: [{ name: `Wyn Scan ${u}`, division: 'adult' }] });
  const browser = await chromium.launch({ args: passCamera(solo.pass_code, join(tmpdir(), `sc-pass-${u}.y4m`)) });
  try {
    const context = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true, locale: 'en-US', timezoneId: 'America/New_York', reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const decoder = [];
    page.on('request', (r) => { if (r.url().includes('/admin/vendor/qr/')) decoder.push(new URL(r.url()).pathname); });
    await signIn(page, 'staff');
    await page.goto('/admin/#event/jun15/door');
    await expect(findBox(page)).toBeFocused();
    // The decoder is loaded only on the first Scan (a browser with BarcodeDetector never loads it; Chromium on Linux has none).
    const native = await page.evaluate(() => 'BarcodeDetector' in window);
    expect(decoder).toEqual([]);
    await page.getByRole('button', { name: 'Scan a pass' }).click();
    await expect(said(page)).toHaveText(`Pass found: Wyn Scan ${u}.`, { timeout: 20_000 });
    const card = page.getByRole('article', { name: `Wyn Scan ${u}` });
    await expect(card).toBeVisible();
    // The camera is off once the pass is found.
    await expect(page.getByRole('button', { name: 'Close the camera' })).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Scan a pass' })).toHaveCount(0);
    expect(await page.evaluate(() => [...document.querySelectorAll('video')].some((v) => v.srcObject))).toBe(false);
    if (!native) expect(decoder).toEqual(['/admin/vendor/qr/decode.js', '/admin/vendor/qr/index.js']);
    await card.getByRole('button', { name: 'Paid, check in, paid by Cash' }).click();
    await expect(said(page)).toHaveText(`Paid by Cash. Wyn Scan ${u} checked in.`);
    expect(checkedIn(solo.pass_code)).toEqual([[`Wyn Scan ${u}`, 'true']]);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('results: a heat typed row by row, and a pasted list checked before it is saved', async ({ page }) => {
  const u = unique();
  const [gil, hal, ida, jo, kit] = ['Gil', 'Hal', 'Ida', 'Jo', 'Kit'].map((n) => `${n} Heat ${u}`);
  const saved = () => Object.fromEntries(sql.rows(`select r.name, r.value from public.results r join public.events e on e.id = r.event_id
    where e.slug = 'nov08' and r.challenge = 'run' and r.name like ${sql.literal(`% Heat ${u}`)}`));
  await signIn(page, 'staff');
  await page.goto('/admin/#event/nov08/results');
  await expect(page.getByRole('heading', { name: 'Enter a heat · 400m Run' })).toBeVisible();
  const rows = page.getByRole('list', { name: 'Rows of 400m Run results' });

  // Enter moves on: the name, then the time, which saves the row and opens the next.
  await page.getByRole('combobox', { name: 'Row 1, athlete' }).fill(gil);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Row 1, time' })).toBeFocused();
  await page.keyboard.type('3:21');
  await page.keyboard.press('Enter');
  await expect(rows.getByText(`Saved: ${gil} · 3:21.`)).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Row 2, athlete' })).toBeFocused();
  // A time that cannot be one stays in its row, marked, until it is put right.
  await page.keyboard.type(hal);
  await page.keyboard.press('Enter');
  await page.keyboard.type('3:99');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Row 2, time' })).toBeFocused();
  expect(saved()[hal]).toBeUndefined();
  await page.getByRole('textbox', { name: 'Row 2, time' }).fill('3:25');
  await page.keyboard.press('Enter');
  await expect(rows.getByText(`Saved: ${hal} · 3:25.`)).toBeVisible();
  expect(saved()).toEqual({ [gil]: '201', [hal]: '205' });
  await expect(page.getByRole('button', { name: new RegExp(`^\\d+ ${gil} 3:21$`) })).toBeVisible();

  // Paste a list: each line is checked and shown in the rows; nothing is saved until Save the rows.
  await page.getByRole('button', { name: 'Paste a list' }).click();
  await page.getByRole('textbox', { name: 'Paste a list' }).fill(`${ida}, 3:30\n${jo}\t3:31\n${kit}, soon`);
  await page.getByRole('button', { name: 'Put them in the rows' }).click();
  await expect(page.getByText('3 lines put in the rows, 1 with a problem to fix. Nothing is saved yet: press Save the rows.')).toBeVisible();
  await expect(rows.getByText('Ready to save.')).toHaveCount(2);
  await expect(rows.getByText(/^Line 3: /)).toBeVisible();
  expect(saved()[ida]).toBeUndefined();
  await page.getByRole('button', { name: 'Save the rows' }).click();
  await expect(rows.getByText(`Saved: ${ida} · 3:30.`)).toBeVisible();
  await expect(rows.getByText(`Saved: ${jo} · 3:31.`)).toBeVisible();
  // The line with a problem stays in its row, unsaved, saying what to put right.
  await expect(rows.getByText(/^Enter the time as m:ss/)).toBeVisible();
  expect(saved()).toEqual({ [gil]: '201', [hal]: '205', [ida]: '210', [jo]: '211' });
});
