// Portal journeys: press and hold (step 47, docs/look.md "The hold"). Marking money by hand takes 0.9 seconds of
// pressing: with a finger, a mouse and the keyboard, held to the end and let go early; what a screen reader's click does
// in its place; and where a tap is still enough (the door's "Paid, check in", in portal-door.spec.js). Then the stamp:
// In comes down on a person's row once the server has said they are in, and not before.
import { test, expect, unique, signIn, registerByApi, makeEvent, dropEvent, sql } from '../support/fixtures.js';
import { openSignUp, holdOn, asked } from '../support/portal.js';

const lit = sql.literal;
// These journeys have an event of their own each ($20 an adult), so they take none of June Circuit's 60 places.
const made = [];
test.afterEach(() => { for (const slug of made.splice(0)) dropEvent(slug); });
function ownEvent() {
  const u = unique();
  made.push(`hold-${u}`);
  return makeEvent(u, { slug: `hold-${u}`, name: `Breakwater Circuit ${u}`, kind: 'paid', fee_adult_cents: 2000, fee_youth_cents: 1000, capacity: 20 }).slug;
}
async function signUp(request, event = ownEvent()) {
  const u = unique(), name = `Hollis Reed ${u}`;
  const reg = await registerByApi(request, { event, email: `hollis.${u}@example.com`, people: [{ name, division: 'adult' }] });
  const row = () => sql.rows(`select payment_status, coalesce(payment_method, ''), (select count(*) from public.entrants p where p.registration_id = r.id and p.checked_in_at is not null)
    from public.registrations r where pass_code = ${lit(reg.pass_code)}`)[0];
  return { event, name, row };
}
const said = (page, text) => page.getByRole('status').filter({ hasText: text });
/** Everything the page sends that changes something. */
function changes(page) {
  const out = [];
  page.on('request', (r) => { if (r.method() === 'POST' && /\/api\/admin/.test(r.url())) out.push(new URL(r.url()).pathname + new URL(r.url()).search); });
  return out;
}

test('a hold marks a sign-up paid: let go early nothing is sent, held to the end it is', { tag: '@phone' }, async ({ page, request }) => {
  const { event, name, row } = await signUp(request);
  await signIn(page, 'owner');
  await page.goto(`/admin/#event/${event}`);
  await openSignUp(page, name);
  const sent = changes(page);
  const cash = page.getByRole('button', { name: 'Paid, check in, paid by Cash' });

  await holdOn(page, cash, { ms: 400 });
  await expect(cash).not.toHaveAttribute('data-lk-held');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  // A finger that slides off the button lets go of it.
  await holdOn(page, cash, { ms: 1100, slideOff: true });
  expect(sent, 'let go early, nothing is sent').toEqual([]);
  expect(row()).toEqual(['unpaid', '', '0']);

  await holdOn(page, cash);
  await expect(said(page, 'Marked paid by Cash and checked in 1 person.')).toBeVisible();
  expect(row()).toEqual(['paid', 'cash', '1']);
  expect(sent.length, 'one hold sends the payment and the check-in, once each').toBe(2);
});

test('a hold by the keyboard: Enter or Space held does it, let go early it does nothing, and the key presses nothing after', async ({ page, request }) => {
  const { event, name, row } = await signUp(request);
  await signIn(page, 'owner');
  await page.goto(`/admin/#event/${event}`);
  await openSignUp(page, name);
  const sent = changes(page);
  const card = page.getByRole('button', { name: 'Paid, check in, paid by Card' });
  for (const key of ['Enter', ' ']) {
    await card.focus();
    await page.keyboard.down(key);
    await expect(card).toHaveAttribute('data-lk-held', '');
    await page.waitForTimeout(350);
    await page.keyboard.up(key);
    await expect(card).not.toHaveAttribute('data-lk-held');
    await expect(card).toBeFocused();
  }
  expect(sent).toEqual([]);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await page.keyboard.down('Enter');
  await expect(said(page, 'Marked paid by Card and checked in 1 person.')).toBeVisible();
  // The key is still down: as the system repeats it, it presses nothing on the screen as it is now.
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect(row()).toEqual(['paid', 'card', '1']);
  expect(sent.length).toBe(2);
  // The sheet of changes: refunded by hand is a hold too, with Space.
  await page.getByText('Change payment', { exact: true }).click();
  await page.getByRole('group', { name: 'Status' }).getByRole('radio', { name: 'Refunded', exact: true }).check();
  const refund = page.getByRole('button', { name: 'Hold to mark refunded' });
  await refund.focus();
  await page.keyboard.down(' ');
  await expect.poll(row).toEqual(['refunded', 'card', '1']);
  await page.keyboard.up(' ');
});

test('a screen reader\'s click cannot hold: it opens the alert with the same words, Cancel first', async ({ page, request }) => {
  const { event, name, row } = await signUp(request);
  await signIn(page, 'owner');
  await page.goto(`/admin/#event/${event}`);
  await openSignUp(page, name);
  const sent = changes(page);
  const venmo = page.getByRole('button', { name: 'Paid, check in, paid by Venmo' });
  const words = { title: 'Mark $20.00 paid by Venmo?', line: 'Do this once you have the money. Everyone not in yet is checked in.', yes: 'Mark paid' };
  await venmo.focus();
  await venmo.evaluate((b) => b.click());
  await (await asked(page, null, words)).getByRole('button', { name: 'Cancel' }).click();
  await expect(venmo).toBeFocused();
  expect(sent).toEqual([]);
  await venmo.evaluate((b) => b.click());
  await (await asked(page, null, words)).getByRole('button', { name: 'Mark paid' }).click();
  await expect.poll(row).toEqual(['paid', 'venmo', '1']);
});

/** Holds every check-in's answer until `go()`. Answers how many were asked for, and go. */
async function heldCheckIns(page) {
  let go;
  const wait = new Promise((ok) => { go = ok; });
  let asked = 0;
  await page.route(/\/api\/admin\b.*checkin/, async (route) => { asked += 1; await wait; await route.continue(); });
  return { go, asked: () => asked };
}
/** Every time a stamp starts to come down on this page, by the row it is on. */
async function watchStamps(page) {
  await page.evaluate(() => {
    window.stamps = [];
    document.addEventListener('animationstart', (e) => { if (e.animationName === 'lk-hit') window.stamps.push(e.target.closest('li').querySelector('b').textContent); }, true);
  });
  return () => page.evaluate(() => window.stamps);
}

test('the stamp: In comes down on the row once the server has said yes, a screen reader hears it once, and Undo takes it off', { tag: '@phone' }, async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const event = ownEvent();
  await signIn(page, 'staff');
  for (const part of ['/door', '']) {
    const { name } = await signUp(request, event);
    await page.unrouteAll();
    await page.goto(`/admin/#event/${event}${part}`);
    await page.reload();
    if (part) await page.getByRole('searchbox', { name: 'Find someone' }).fill(name);
    else await openSignUp(page, name);
    const stamps = await watchStamps(page);
    const held = await heldCheckIns(page);
    const row = page.getByRole('listitem').filter({ hasText: name }).filter({ has: page.getByRole('button', { name: `Check in ${name}, still owes` }) });
    await row.getByRole('button', { name: `Check in ${name}, still owes` }).click();
    await expect.poll(held.asked).toBe(1);
    await expect(page.locator('.lk-stamp'), 'nothing is stamped before the server answers').toHaveCount(0);
    held.go();
    const stamp = page.locator('.lk-stamp');
    await expect(stamp).toHaveText('In');
    await expect(said(page, 'hecked in').filter({ hasText: name.split(' ')[0] }), 'said once').toHaveCount(1);
    await expect.poll(stamps, 'it comes down once').toEqual([name]);
    await page.getByRole('button', { name: `Undo check-in for ${name}` }).click();
    await expect(stamp).toHaveCount(0);
  }
});
