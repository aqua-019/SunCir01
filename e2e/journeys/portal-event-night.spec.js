// Portal journey 3, on the night: find sign-ups by name and by pass code, check in one person and then the whole
// sign-up, "Paid, check in" by cash, and undo. Staff do the day-of work, so staff sign in.
import { test, expect, unique, signIn, registerByApi, sql } from '../support/fixtures.js';
import { openSignUp, cancelThenDo, holdOn } from '../support/portal.js';

const checkedIn = (code) => sql.rows(`
  select e.full_name, (e.checked_in_at is not null)::text from public.entrants e
    join public.registrations g on g.id = e.registration_id where g.pass_code = ${sql.literal(code)} order by e.seq`);

test('event night: search, check in one then all, paid by cash and checked in, undo', { tag: '@phone' }, async ({ page, request }) => {
  const u = unique();
  const family = await registerByApi(request, {
    event: 'jun15', email: `lark.${u}@example.com`,
    people: [{ name: `Lark Fenwick ${u}`, division: 'adult' }, { name: `Wren Fenwick ${u}`, division: 'youth' }, { name: `Robin Fenwick ${u}`, division: 'youth' }],
  });
  const solo = await registerByApi(request, { event: 'jun15', email: `finch.${u}@example.com`, people: [{ name: `Finch Abbott ${u}`, division: 'adult' }] });

  await signIn(page, 'staff');
  await page.goto('/admin/#event/jun15');

  // By name: one person in, then the rest. The sign-up still owes, and says so on each button.
  await openSignUp(page, `Wren Fenwick ${u}`, { firstName: `Lark Fenwick ${u}` });
  const people = page.getByRole('region', { name: 'People' });
  await expect(page.getByRole('group', { name: 'Owes $40.00' })).toBeVisible();
  await people.getByRole('button', { name: `Check in Wren Fenwick ${u}, still owes` }).click();
  await expect(people.getByRole('button', { name: `Undo check-in for Wren Fenwick ${u}` })).toBeVisible();
  expect(checkedIn(family.pass_code)).toEqual([[`Lark Fenwick ${u}`, 'false'], [`Wren Fenwick ${u}`, 'true'], [`Robin Fenwick ${u}`, 'false']]);
  await page.getByRole('button', { name: 'Check in the rest, still owes' }).click();
  await expect(people.getByRole('button', { name: /^Undo check-in for / })).toHaveCount(3);
  expect(checkedIn(family.pass_code).map((r) => r[1])).toEqual(['true', 'true', 'true']);
  // Undo all asks (step 37: in the kit's alert), and clears everyone.
  await cancelThenDo(page, page.getByRole('button', { name: 'Undo all' }), { title: 'Undo check-in for everyone on this sign-up?',
    line: 'Their check-in times are cleared.', yes: 'Undo all' });
  await expect(people.getByRole('button', { name: /^Undo check-in for / })).toHaveCount(0);
  expect(checkedIn(family.pass_code).map((r) => r[1])).toEqual(['false', 'false', 'false']);

  // By pass code: "Paid, check in" with cash in one tap.
  await openSignUp(page, solo.pass_code, { firstName: `Finch Abbott ${u}` });
  await holdOn(page, page.getByRole('button', { name: 'Paid, check in, paid by Cash' }));
  await expect(page.getByRole('region', { name: 'People' }).getByRole('button', { name: `Undo check-in for Finch Abbott ${u}` })).toBeVisible();
  expect(sql.rows(`select payment_status, payment_method from public.registrations where pass_code = ${sql.literal(solo.pass_code)}`)).toEqual([['paid', 'cash']]);
  expect(checkedIn(solo.pass_code)).toEqual([[`Finch Abbott ${u}`, 'true']]);
  // And undo the check-in; the payment stays.
  await page.getByRole('region', { name: 'People' }).getByRole('button', { name: `Undo check-in for Finch Abbott ${u}` }).click();
  await expect(page.getByRole('region', { name: 'People' }).getByRole('button', { name: /^Check in Finch Abbott/ })).toBeVisible();
  expect(checkedIn(solo.pass_code)).toEqual([[`Finch Abbott ${u}`, 'false']]);
  expect(sql.value(`select payment_status from public.registrations where pass_code = ${sql.literal(solo.pass_code)}`)).toBe('paid');
});
