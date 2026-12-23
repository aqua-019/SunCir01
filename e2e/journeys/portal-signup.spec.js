// Portal journey: an event's sign-ups in the 0.6 look (step 33). A sign-up opened, its payment changed and its team
// note saved; Remove (owners) asks first in an alert, Cancel first, wants the last four of the pass code and a reason,
// and only then removes it; and the event's parts, tabs that scroll sideways on a phone, keep the current one in view.
import { test, expect, unique, signIn, registerByApi, sql } from '../support/fixtures.js';
import { openSignUp, holdOn } from '../support/portal.js';

// Every sign-up made here goes again once the journey ends, as on the door screen's journeys.
const made = [];
const mine = (u) => { made.push(u); return u; };
test.afterEach(() => {
  for (const u of made.splice(0)) sql.run(`delete from public.registrations where position(${sql.literal(u)} in contact_email) > 0`);
});

const said = (page, text) => page.getByRole('status').filter({ hasText: text });

test('a sign-up opened: its payment changed, a note saved, and Remove asks first, with Cancel first', { tag: '@phone' }, async ({ page, request }) => {
  const u = mine(unique());
  const name = `Tam Wren ${u}`;
  const reg = await registerByApi(request, { event: 'jun15', email: `tam.${u}@example.com`, people: [{ name, division: 'adult' }] });
  const payment = () => sql.rows(`select payment_status, coalesce(payment_method, '') from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`)[0];
  const last4 = reg.pass_code.replace(/-/g, '').slice(-4);

  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15');
  await openSignUp(page, name);

  // The payment: paid by Venmo, from the open sign-up's payment changes.
  await page.getByText('Other payment changes', { exact: true }).click();
  await page.getByRole('group', { name: 'Status' }).getByRole('radio', { name: 'Paid', exact: true }).check();
  await page.getByRole('group', { name: 'How they paid' }).getByRole('radio', { name: 'Venmo' }).check();
  await holdOn(page, page.getByRole('button', { name: 'Hold to mark paid' }));
  await expect(said(page, 'Marked paid by Venmo.')).toBeVisible();
  expect(payment()).toEqual(['paid', 'venmo']);

  // The team's note.
  await page.getByRole('textbox', { name: 'Team note' }).fill(`Brings a spare rope ${u}`);
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(said(page, 'Note saved.')).toBeVisible();
  expect(sql.value(`select coalesce(team_note, '') from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`)).toBe(`Brings a spare rope ${u}`);

  // Remove: an alert, Cancel first and Remove last, saying what was paid. Cancel keeps it.
  const removeBtn = page.getByRole('button', { name: 'Remove this sign-up' });
  await removeBtn.click();
  const alert = page.getByRole('alertdialog', { name: 'Remove this sign-up?' });
  await expect(alert).toBeVisible();
  await expect(alert.getByText(/^This sign-up is marked paid: /)).toBeVisible();
  const acts = alert.locator('.rm-acts').getByRole('button');
  await expect(acts).toHaveText(['Cancel', 'Remove']);
  await acts.first().click();
  await expect(alert).toBeHidden();
  await expect(removeBtn).toBeFocused();
  expect(sql.value(`select count(*) from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`)).toBe('1');

  // The wrong last four is refused, in the alert; the right ones and a reason remove it.
  await removeBtn.click();
  await alert.getByRole('textbox', { name: 'Last four characters of the pass code' }).fill('ZZZZ');
  await alert.getByRole('textbox', { name: 'Why it is being removed' }).fill('Signed up twice');
  await alert.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(alert.getByRole('alert')).toHaveText(/^Those are not the last four characters/);
  expect(sql.value(`select count(*) from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`)).toBe('1');
  await alert.getByRole('textbox', { name: 'Last four characters of the pass code' }).fill(last4.toLowerCase());
  await alert.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(said(page, `Removed the sign-up ending ${last4}. 1 place is free again.`)).toBeVisible();
  expect(sql.value(`select count(*) from public.registrations where pass_code = ${sql.literal(reg.pass_code)}`)).toBe('0');
});

test('the event\'s parts: tabs that keep the current one in view, scrolling sideways on a phone', { tag: '@phone' }, async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15/volunteers');
  const parts = page.getByRole('navigation', { name: 'This event' });
  const current = parts.getByRole('link', { name: 'Volunteers' });
  await expect(current).toHaveAttribute('aria-current', 'page');
  await expect(current).toBeInViewport({ ratio: 1 });
  // Back to the first: it comes into view in its turn, and is the one current.
  await parts.getByRole('link', { name: 'Sign-ups' }).click();
  await expect(page).toHaveURL(/#event\/jun15$/);
  const first = parts.getByRole('link', { name: 'Sign-ups' });
  await expect(first).toHaveAttribute('aria-current', 'page');
  await expect(first).toBeInViewport({ ratio: 1 });
  await expect(parts.locator('[aria-current]')).toHaveCount(1);
});
