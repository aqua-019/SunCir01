// Portal journeys: the portal's questions in the kit's alert (step 37), each cancelled first (nothing is sent and
// nothing changes) and then done, which does what the browser's own box did. The alerts another journey meets on its
// way are cancelled and done there: Undo all (portal-event-night), a photo's Delete (portal-media), Publish results
// (portal-results), Offer a spot (signups), Reset password and Deactivate (portal-team). Here are the rest: a sign-up's
// payment changes, a PayPal payment dealt with (in both places), the waiting passes, unfinished uploads, results taken
// down, removed and a record by hand, and the team's roles.
import { test, expect, unique, signIn, registerByApi, adminCall, sql } from '../support/fixtures.js';
import { FAKE_DOMAIN } from '../../scripts/fakes.mjs';
import { openSignUp, cancelThenDo, asked, holdOn } from '../support/portal.js';

const said = (page, text) => page.getByRole('status').filter({ hasText: text });
const lit = sql.literal;
const orderOf = (u) => `ALERT${u.toUpperCase()}`;

// Every sign-up made here goes again once its journey ends.
const made = [];
test.afterEach(() => {
  for (const u of made.splice(0)) {
    sql.run(`delete from public.payments where order_id = ${lit(orderOf(u))}`);
    sql.run(`delete from public.registrations where position(${lit(u)} in contact_email) > 0`);
  }
});
/** PayPal's payment for a sign-up made here: $20.00 taken, or less with `short`, which leaves it to be checked. */
function payPal(u, code, { short = false } = {}) {
  sql.run(`delete from public.payments where order_id = ${lit(orderOf(u))};
    insert into public.payments (registration_id, event_id, pass_code, environment, attempt, order_id, status, amount_cents, capture_id,
      captured_cents, captured_currency, captured_at, flag_reason, flagged_at)
    select id, event_id, pass_code, 'sandbox', 1, ${lit(orderOf(u))}, 'completed', total_cents, ${lit(`CAP${u.toUpperCase()}`)},
      total_cents - ${short ? 1000 : 0}, 'USD', now(), ${short ? "'amount_mismatch', now()" : 'null, null'}
      from public.registrations where pass_code = ${lit(code)}`);
}
async function signUp(request, host = 'example.com') {
  const u = unique();
  made.push(u);
  const name = `Merle Holm ${u}`;
  const reg = await registerByApi(request, { event: 'jun15', email: `merle.${u}@${host}`, people: [{ name, division: 'adult' }] });
  const payment = () => sql.value(`select payment_status from public.registrations where pass_code = ${lit(reg.pass_code)}`);
  return { u, name, code: reg.pass_code, payment };
}

test('a payment paid online asks about PayPal once the refund is held; unpaid and comp ask about the change', async ({ page, request }) => {
  const { u, name, code, payment } = await signUp(request);
  sql.run(`update public.registrations set payment_status = 'paid', payment_method = 'paypal', payment_ref = ${lit(`CAP${u.toUpperCase()}`)}, paid_at = now() where pass_code = ${lit(code)}`);
  payPal(u, code);
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15');
  await openSignUp(page, name);
  const save = page.getByRole('button', { name: 'Save payment' });
  const pick = async (word) => {
    const form = page.locator('form.pay-form');
    if (!(await form.isVisible())) await page.getByText(/^(Change payment|Other payment changes)$/).click();
    await page.getByRole('group', { name: 'Status' }).getByRole('radio', { name: word, exact: true }).check();
  };

  // A refund by hand is held (step 47), and asks about PayPal; Escape is Cancel too, and leaves the payment as it was.
  const paypal = { title: 'Save the change anyway?', yes: 'Save it anyway',
    line: 'This sign-up was paid online with PayPal. The money is still in PayPal: changing it here moves no money, and a refund happens in PayPal.' };
  await pick('Refunded');
  const refund = page.getByRole('button', { name: 'Hold to mark refunded' });
  await holdOn(page, refund);
  const first = await asked(page, null, paypal);
  await page.keyboard.press('Escape');
  await expect(first).toBeHidden();
  await expect(refund).toBeFocused();
  expect(payment()).toBe('paid');
  // A screen reader's click asks what the hold says, then the same.
  await refund.evaluate((b) => b.click());
  await (await asked(page, null, { title: 'Mark $20.00 as refunded?', line: 'Do this once the money is back with them.', yes: 'Mark refunded' })).getByRole('button', { name: 'Mark refunded' }).click();
  await (await asked(page, null, paypal)).getByRole('button', { name: 'Save it anyway' }).click();
  await expect.poll(payment).toBe('refunded');

  // Not paid online any more: only the change is asked about.
  await pick('Unpaid');
  await cancelThenDo(page, save, { title: 'Mark this sign-up unpaid?', line: 'How it was paid, the note and the time are cleared.', yes: 'Mark unpaid', by: 'Escape' });
  await expect.poll(payment).toBe('unpaid');
  await pick('Comp');
  await cancelThenDo(page, save, { title: 'Mark this sign-up comp?', line: 'They owe nothing.', yes: 'Mark comp' });
  await expect.poll(payment).toBe('comp');
});

test('a PayPal payment dealt with, on its sign-up and on Payments', async ({ page, request }) => {
  const { u, name, code } = await signUp(request);
  const open = () => sql.value(`select count(*) from public.payments where order_id = ${lit(orderOf(u))} and flag_reason is not null and flag_resolved_at is null`);
  const deal = page.getByRole('button', { name: 'Mark as dealt with' });
  payPal(u, code, { short: true });
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15');
  await openSignUp(page, name);
  await cancelThenDo(page, deal, { title: 'Mark this PayPal payment as dealt with?', line: 'Nothing changes in PayPal or on the sign-up.', yes: 'Mark as dealt with' });
  await expect(said(page, 'Marked as dealt with.')).toBeVisible();
  expect(open()).toBe('0');

  payPal(u, code, { short: true });
  await page.goto('/admin/#payments');
  const mine = page.locator('.flag-list > li').filter({ hasText: `pass ending ${code.slice(-4)}` });
  await cancelThenDo(page, mine.getByRole('button', { name: 'Mark as dealt with' }), { title: 'Mark this PayPal payment as dealt with?',
    line: 'It leaves this list. Nothing changes in PayPal or on the sign-up.', yes: 'Mark as dealt with' });
  await expect(said(page, 'Marked as dealt with.')).toBeVisible();
  await expect(mine).toHaveCount(0);
  expect(open()).toBe('0');
});

test('the waiting passes are emailed only once asked', async ({ page, request, settings, fakes }) => {
  await settings({ email: false });
  const { u } = await signUp(request, FAKE_DOMAIN);
  await settings({ email: true });
  await signIn(page, 'owner');
  await page.goto('/admin/#today');
  await cancelThenDo(page, page.getByRole('button', { name: 'Send the waiting pass emails' }), { title: /^Email \d+ waiting pass(es)? now\?$/,
    line: 'They go out a few at a time while this page is open.', yes: 'Email now' });
  await expect.poll(async () => (await fakes.emails()).filter((m) => [].concat(m.to).join().includes(u)).length, { timeout: 30_000 }).toBe(1);
});

test('unfinished uploads are cleared only once asked', async ({ page }) => {
  const path = `media/e2e-alert-${unique()}.jpg`;
  sql.run(`insert into public.media (created_at, kind, status, storage, file_pathname, file_type, file_bytes, thumb_pathname, thumb_bytes, width, height, alt)
    values (now() - interval '2 days', 'photo', 'uploading', 'blob', ${lit(path)}, 'image/jpeg', 2000, ${lit(path)}, 1, 1600, 1200, 'E2E upload alert')`);
  const left = () => sql.value(`select count(*) from public.media where file_pathname = ${lit(path)}`);
  try {
    await signIn(page, 'owner');
    await page.goto('/admin/#media');
    await cancelThenDo(page, page.getByRole('button', { name: 'Clear unfinished uploads' }), { title: 'Delete every unfinished upload?',
      line: 'Its files in the photo store are deleted too.', yes: 'Delete' });
    await expect.poll(left).toBe('0');
  } finally {
    sql.run(`delete from public.media where file_pathname = ${lit(path)}`);
  }
});

test('results: one removed, a record by hand, and an event taken off the site and put back', async ({ page }) => {
  const u = unique(), name = `Wyn Reed ${u}`;
  const before = sql.rows(`select name, value::text, record_date::text from public.records where challenge = 'pushups'`)[0];
  const live = () => sql.value(`select (results_published_at is not null)::text from public.events where slug = 'oct14'`);
  const mine = () => sql.value(`select count(*) from public.results where name = ${lit(name)}`);
  await signIn(page, 'owner');
  try {
    expect((await adminCall(page, 'results/save', { event: 'oct14', challenge: 'pushups', name, value: 3, request_id: crypto.randomUUID() })).status).toBe(200);
    await page.goto('/admin/#event/oct14/results');
    await page.getByRole('group', { name: 'Challenge' }).getByRole('radio', { name: /^Pushups/ }).check();
    await page.getByRole('button', { name: new RegExp(`^\\d+ ${name} `) }).click();
    await cancelThenDo(page, page.locator('.res-row.open').getByRole('button', { name: 'Remove', exact: true }), { title: `Remove ${name} · 3 from Pushups?`,
      line: 'The result is deleted, and any claim on it is closed.', yes: 'Remove' });
    await expect.poll(mine).toBe('0');

    await page.getByText('Set the Pushups record by hand', { exact: true }).click();
    const form = page.locator('form', { has: page.getByRole('button', { name: 'Set the record' }) });
    await form.getByRole('textbox', { name: 'Name' }).fill(name);
    await form.getByRole('textbox', { name: 'Reps' }).fill('199');
    await form.getByLabel('Date').fill('2026-10-14');
    await cancelThenDo(page, form.getByRole('button', { name: 'Set the record' }), { title: `Make ${name} · 199 the Pushups record?`,
      line: 'It shows on the site as the record.', yes: 'Set the record' });
    await expect.poll(() => sql.value(`select name from public.records where challenge = 'pushups'`)).toBe(name);

    expect(live()).toBe('true');
    await cancelThenDo(page, page.getByRole('button', { name: 'Take results down' }), { title: /^Take the results of .+ off the site\?$/,
      line: 'They stay saved here.', yes: 'Take them down' });
    await expect.poll(live).toBe('false');
  } finally {
    sql.run(`delete from public.results where name = ${lit(name)}`);
    sql.run(`update public.records set name = ${lit(before[0])}, value = ${Number(before[1])}, record_date = ${lit(before[2])} where challenge = 'pushups'`);
    sql.run(`update public.events set results_published_at = coalesce(results_published_at, now()) where slug = 'oct14'`);
  }
});

test('the team: made an owner, made staff again, and re-activated', { tag: '@phone' }, async ({ page }) => {
  const u = unique(), name = `Ira Holt ${u}`, email = `ira.${u}@example.com`;
  await signIn(page, 'owner');
  expect((await adminCall(page, 'staff', { name, email, role: 'staff' })).status).toBeLessThan(300);
  const is = () => sql.rows(`select role, active::text from public.staff where email = ${lit(email)}`)[0].join(' ');
  await page.goto('/admin/#team');
  const person = page.getByRole('listitem').filter({ hasText: email });
  await cancelThenDo(page, person.getByRole('button', { name: 'Make owner' }), { title: `Make ${name} an owner?`, line: 'Owners can change the team.', yes: 'Make owner' });
  await expect.poll(is).toBe('owner true');
  await cancelThenDo(page, person.getByRole('button', { name: 'Make staff' }), { title: `Make ${name} staff?`, line: 'They will no longer be able to change the team.', yes: 'Make staff' });
  await expect.poll(is).toBe('staff true');
  expect((await adminCall(page, 'staff/update', { id: sql.value(`select id from public.staff where email = ${lit(email)}`), name, role: 'staff', active: false })).status).toBe(200);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await cancelThenDo(page, person.getByRole('button', { name: 'Re-activate' }), { title: `Re-activate ${name}?`, line: 'They get a new temporary password.', yes: 'Re-activate' });
  await expect.poll(is).toBe('staff true');
});
