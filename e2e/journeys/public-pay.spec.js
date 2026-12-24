// Public journey 4: "Pay now online", through the PayPal fake. Sign-ups here use @example.com addresses: in sandbox
// mode only a reserved test address is ever marked paid (the sandbox rule in docs/paypal.md).
import { test, expect, homeReady, unique, signIn, registerByApi, routePayPal, BASE } from '../support/fixtures.js';
import { eventCard, regDialog, fillSignUp, submitSignUp } from '../support/site.js';
import { openSignUp } from '../support/portal.js';

test('pay now online: approved at PayPal, the sign-up shows paid in the portal', { tag: '@phone' }, async ({ page, fakes }) => {
  await routePayPal(page, 'approve');
  const name = `Pia Lantern ${unique()}`;
  await page.goto('/');
  await homeReady(page);
  await eventCard(page, 'June Circuit').getByRole('button', { name: 'Register' }).click();
  await fillSignUp(page, { people: [{ name }], email: `pia.${unique()}@example.com` });
  await submitSignUp(page);
  await expect(regDialog(page).getByText('You owe $20. Pay at check-in, or pay now online.')).toBeVisible();

  const [pay] = await Promise.all([page.waitForEvent('popup'), regDialog(page).getByRole('link', { name: 'Pay now online' }).click()]);
  await expect(pay.getByText('June Circuit', { exact: true })).toBeVisible();
  await pay.getByRole('button', { name: 'Pay $20 with PayPal' }).click();
  await expect(pay.getByText('You’re paid.')).toBeVisible();
  await expect(pay).toHaveURL(/\/pay#[0-9a-f]{64}$/);
  // Step 50: it is the receipt now, under the event's own sunset.
  await expect(pay.getByRole('heading', { name: 'Your receipt', level: 1 })).toBeVisible();
  await expect(pay.getByRole('region', { name: 'Your sign-up' })).toContainText('Paid with PayPal');
  expect(await pay.locator('canvas.pay-sun').evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return new Set(Array.from({ length: 200 }, (_, n) => d.slice(n * 4000, n * 4000 + 3).join())).size; })).toBeGreaterThan(8);
  expect((await fakes.state()).paypal.charges).toBe(1);

  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15');
  await openSignUp(page, name);
  await expect(page.getByText(/^Payment: Paid online with PayPal \$20\.00, .* \(sandbox\)/)).toBeVisible();
});

test('declined at PayPal: the page says nothing was charged and offers to try again; a second press is never a second charge', async ({ page, request, fakes }) => {
  const reg = await registerByApi(request, { event: 'jun15', people: [{ name: `Dov Reed ${unique()}`, division: 'adult' }], email: `dov.${unique()}@example.com` });
  expect(reg.pay_token).toMatch(/^[0-9a-f]{64}$/);
  const paypal = await routePayPal(page, 'decline');
  await page.goto(`/pay#${reg.pay_token}`);
  await page.getByRole('button', { name: 'Pay $20 with PayPal' }).click();
  await expect(page.getByText('PayPal could not take that payment, so nothing was charged.', { exact: false })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Declined');
  await expect(page.getByRole('heading', { name: 'Pay for your sign-up', level: 1 })).toBeVisible();
  await expect(page.locator('canvas.pay-sun')).toHaveCount(0);
  expect((await fakes.state()).paypal.charges).toBe(0);

  paypal.outcome = 'approve';
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('You’re paid.')).toBeVisible();
  const { paypal: pp } = await fakes.state();
  expect(pp.charges).toBe(1);

  // The same order captured again, as a second return or PayPal's webhook would: nothing more is charged.
  const order = pp.orders.find((o) => o.captures.length);
  const again = await request.post('/api/pay/capture', { headers: { origin: BASE }, data: { order_id: order.id } });
  expect((await again.json()).outcome).toBe('already');
  expect((await fakes.state()).paypal.charges).toBe(1);

  // The pay link now says paid, with no button to press.
  await page.goto('/');
  await page.goto(`/pay#${reg.pay_token}`);
  await expect(page.getByText('You’re paid.')).toBeVisible();
  await expect(page.getByRole('button', { name: /with PayPal|Try again/ })).toHaveCount(0);
  // Another link in the same tab, one that is not there: the receipt before it is gone, not left over the message.
  await expect(page.locator('canvas.pay-sun')).toHaveCount(1);
  await page.evaluate(() => { location.hash = '0'.repeat(64); });
  await expect(page.getByRole('status')).toContainText('Not found');
  await expect(page.getByRole('heading', { name: 'Pay for your sign-up', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Your sign-up' })).toHaveCount(0);
  await expect(page.locator('canvas.pay-sun')).toHaveCount(0);
});

test('with PayPal off there is no pay link, and the pay page says to pay at check-in', async ({ page, request, settings }) => {
  const reg = await registerByApi(request, { event: 'jun15', people: [{ name: `Oli Strand ${unique()}`, division: 'adult' }], email: `oli.${unique()}@example.com` });
  await settings({ paypal: false });
  const later = await registerByApi(request, { event: 'jun15', people: [{ name: `Ren Strand ${unique()}`, division: 'adult' }], email: `ren.${unique()}@example.com` });
  expect(later.pay_token).toBeUndefined();
  await page.goto(`/pay#${reg.pay_token}`);
  await expect(page.getByText('Online payment is not available. Pay at check-in.')).toBeVisible();
  await expect(page.getByRole('button', { name: /with PayPal/ })).toHaveCount(0);
});
