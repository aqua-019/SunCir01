// Portal journeys: PayPal (step 50, docs/paypal.md). A payment made online and given back from the portal, whole, in part
// and then the rest, held twice, with PayPal's own news arriving first; one on its way, one that failed; staff, who see
// no refund. The site is set up as live here, against the stand-in PayPal, so the payments are in the record.
import { test, expect, unique, signIn, adminCall, makeEvent, dropEvent, sql } from '../support/fixtures.js';
import { openSignUp, holdOn } from '../support/portal.js';
import { payOnline, refundsAt, paypalSays } from '../support/paypal.js';

const lit = sql.literal;
const made = [];
test.beforeEach(async ({ settings }) => { await settings({ paypal: 'live' }); });
test.afterEach(() => {
  for (const slug of made.splice(0)) {
    const ids = sql.rows(`select p.id from public.payments as p join public.events as e on e.id = p.event_id where e.slug = ${lit(slug)}`).map(([id]) => lit(id));
    dropEvent(slug);
    if (ids.length) sql.run(`delete from public.payments where id in (${ids.join(', ')})`);
  }
});
/** An event of the journey's own, $40 a place, and one sign-up paid online. */
async function paidOnline(request, o = {}) {
  const u = unique(), event = makeEvent(u, { slug: `pp-${u}`, name: `Kite Circuit ${u}`, kind: 'paid', fee_adult_cents: 4000, fee_youth_cents: 2000, capacity: 90 });
  made.push(event.slug);
  return { event, ...(await payOnline(request, { event: event.slug, ...o })) };
}
async function openIt(page, w) {
  await page.goto(`/admin/#event/${w.event.slug}`);
  await openSignUp(page, w.name);
}
const refundButton = (page, words) => page.getByRole('button', { name: `Refund ${words} through PayPal`, exact: true });
const box = (page) => page.getByRole('alertdialog', { name: 'Refund through PayPal?' });
const entries = (w) => sql.rows(`select kind || ' ' || amount_cents as said from public.payment_entries where pass_code = ${lit(w.code)} order by created_at`).map(([said]) => said);

test('refunded whole from the sign-up: asked first, then held; the sign-up and the record say so', { tag: '@phone' }, async ({ page, request, fakes }) => {
  const w = await paidOnline(request);
  await signIn(page, 'owner');
  await openIt(page, w);
  await refundButton(page, '$40').click();
  await expect(box(page)).toHaveAccessibleDescription(`$40 goes back to the PayPal account or card that paid for ${w.name}. This cannot be undone. The sign-up is then marked refunded.`);
  await expect(box(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
  // Cancelled, and let go early: nothing is sent.
  await box(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(box(page)).toHaveCount(0);
  await expect(refundButton(page, '$40')).toBeFocused();
  await refundButton(page, '$40').click();
  const hold = box(page).getByRole('button', { name: 'Hold to refund $40' });
  await holdOn(page, hold, { ms: 300 });
  expect((await fakes.state()).paypal.refunds).toHaveLength(0);
  await holdOn(page, hold);
  await expect(page.getByRole('status').filter({ hasText: '$40 sent back through PayPal.' })).toBeVisible();
  await expect(box(page)).toHaveCount(0);
  await expect(page.locator('.reg-pay')).toContainText(/Refunded/);
  await expect(page.getByRole('button', { name: /^Refund \$/ })).toHaveCount(0);
  expect((await fakes.state()).paypal.refunds).toMatchObject([{ capture: w.capture, status: 'COMPLETED', cents: 4000, keys: [] }]);
  expect(entries(w)).toEqual(['payment 4000', 'refund 4000']);
});

test('a part from the receipt on Payments, and then the rest', { tag: '@phone' }, async ({ page, request, fakes }) => {
  const w = await paidOnline(request);
  await signIn(page, 'owner');
  await page.goto(`/admin/#payments?event=${w.event.slug}`);
  const rows = page.getByRole('region', { name: 'The payments', exact: true }).locator('.pm-list > li'), receipt = page.getByRole('region', { name: 'Receipt' });
  await rows.first().getByRole('button').click();
  await refundButton(receipt, '$40').click();
  const part = box(page).getByRole('radio', { name: 'A part' }), amount = box(page).getByRole('textbox', { name: 'How much, in dollars' });
  await part.check();
  await expect(amount).toBeFocused();
  // Nothing, and more than there is: it says how much there is, and sends nothing.
  await holdOn(page, box(page).getByRole('button', { name: 'Hold to refund', exact: true }));
  await expect(box(page).getByRole('alert')).toHaveText('Say how much, up to $40.');
  await amount.fill('41');
  await holdOn(page, box(page).getByRole('button', { name: 'Hold to refund', exact: true }));
  await expect(box(page).getByRole('alert')).toHaveText('Say how much, up to $40.');
  await amount.fill('$10');
  await expect(box(page)).toHaveAccessibleDescription(/^\$10 goes back .* This cannot be undone\. The sign-up stays paid\.$/);
  await holdOn(page, box(page).getByRole('button', { name: 'Hold to refund $10' }));
  await expect(receipt.getByText('$10 of $40 sent back')).toBeVisible();
  await expect(receipt.getByRole('listitem')).toHaveCount(2);
  expect(entries(w)).toEqual(['payment 4000', 'refund 1000']);
  // The owner made it here, so nothing asks them to check it.
  await expect(page.getByRole('region', { name: 'To check' }).filter({ hasText: w.code.slice(-4) })).toHaveCount(0);

  await refundButton(receipt, '$30').click();
  await expect(box(page).getByRole('radio', { name: 'All that is left, $30' })).toBeChecked();
  await holdOn(page, box(page).getByRole('button', { name: 'Hold to refund $30' }));
  await expect(receipt.getByRole('listitem')).toHaveCount(3);
  await expect(receipt.getByRole('button', { name: /^Refund \$/ })).toHaveCount(0);
  expect(entries(w)).toEqual(['payment 4000', 'refund 1000', 'refund 3000']);
  expect((await fakes.state()).paypal.refunds.map((r) => [r.cents, r.keys])).toEqual([[1000, ['amount']], [3000, []]]);
  expect(sql.rows(`select payment_status from public.registrations where pass_code = ${lit(w.code)}`)).toEqual([['refunded']]);
});

test('held twice and pressed from two places: one refund, one entry', async ({ page, request, fakes }) => {
  const w = await paidOnline(request);
  await signIn(page, 'owner');
  await openIt(page, w);
  const [[id]] = sql.rows(`select id from public.payments where capture_id = ${lit(w.capture)}`);
  await refundsAt(request, { next: ['hold'] });
  await refundButton(page, '$40').click();
  const hold = box(page).getByRole('button', { name: 'Hold to refund $40' });
  await holdOn(page, hold);
  await expect.poll(async () => (await fakes.state()).paypal.refunds.length).toBe(1);
  await expect(hold).toBeDisabled();
  const other = await adminCall(page, 'payments/refund', { id, refunded_cents: 0 });
  expect(other.status).toBe(200);
  await refundsAt(request, { release: true });
  await expect(page.locator('.reg-pay')).toContainText(/Refunded/);
  expect((await fakes.state()).paypal.refunds).toHaveLength(1);
  expect(entries(w)).toEqual(['payment 4000', 'refund 4000']);
});

test('PayPal’s own news arrives before its answer, and again after: one entry, and no payment to check', async ({ page, request, fakes }) => {
  const w = await paidOnline(request);
  await signIn(page, 'owner');
  await openIt(page, w);
  await refundsAt(request, { next: ['hold'] });
  await refundButton(page, '$40').click();
  await box(page).getByRole('radio', { name: 'A part' }).check();
  await box(page).getByRole('textbox', { name: 'How much, in dollars' }).fill('10');
  await holdOn(page, box(page).getByRole('button', { name: 'Hold to refund $10' }));
  await expect.poll(async () => (await fakes.state()).paypal.refunds.length).toBe(1);
  const refund = await refundsAt(request, { id: (await fakes.state()).paypal.refunds[0].id });
  expect(await paypalSays(request, 'PAYMENT.CAPTURE.REFUNDED', refund)).toBe('flagged');
  await refundsAt(request, { release: true });
  await expect(page.getByText('$10 of $40 sent back')).toBeVisible();
  expect(await paypalSays(request, 'PAYMENT.CAPTURE.REFUNDED', refund)).toBe('no_change');
  expect(entries(w)).toEqual(['payment 4000', 'refund 1000']);
  expect(sql.rows(`select count(*) from public.payments where capture_id = ${lit(w.capture)} and flagged_at is not null and flag_resolved_at is null`)).toEqual([['0']]);
});

test('on its way until PayPal says it went; one PayPal could not send says so, and can be sent again', async ({ page, request, fakes }) => {
  const w = await paidOnline(request);
  await signIn(page, 'owner');
  await openIt(page, w);
  const send = async () => { await refundButton(page, '$40').click(); await holdOn(page, box(page).getByRole('button', { name: 'Hold to refund $40' })); };
  await refundsAt(request, { next: ['REFUND_FAILED_INSUFFICIENT_FUNDS'] });
  await send();
  await expect(box(page).getByRole('alert')).toHaveText('There is not enough money in the PayPal account. Add some in PayPal, then try again. Nothing was sent back.');
  await box(page).getByRole('button', { name: 'Cancel' }).click();

  await refundsAt(request, { next: ['pending'] });
  await send();
  await expect(page.getByText('On its way: $40')).toBeVisible();
  await expect(refundButton(page, '$40')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ask PayPal again' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Still on its way.' })).toBeVisible();
  const [{ id }] = (await fakes.state()).paypal.refunds;
  await refundsAt(request, { id, status: 'FAILED' });
  await page.getByRole('button', { name: 'Ask PayPal again' }).click();
  await expect(page.getByText('PayPal could not send the $40 back, so they do not have it.', { exact: false })).toBeVisible();
  expect(entries(w)).toEqual(['payment 4000']);

  await refundsAt(request, { next: ['pending'] });
  await send();
  await expect(page.getByText('On its way: $40')).toBeVisible();
  const second = (await fakes.state()).paypal.refunds[1];
  expect(await paypalSays(request, 'PAYMENT.CAPTURE.REFUNDED', await refundsAt(request, { id: second.id, status: 'COMPLETED' }))).toBe('refunded');
  await page.reload();
  await openIt(page, w);
  await expect(page.getByText('On its way: $40')).toHaveCount(0);
  await expect(page.locator('.reg-pay')).toContainText(/Refunded/);
  expect(entries(w)).toEqual(['payment 4000', 'refund 4000']);
});

test('a payment to check goes back whole: no part is offered, and none is sent', async ({ page, request, fakes }) => {
  const w = await paidOnline(request);
  sql.run(`update public.payments set flag_reason = 'already_paid', flagged_at = now(), flag_resolved_at = null where capture_id = ${lit(w.capture)}`);
  const [[id]] = sql.rows(`select id from public.payments where capture_id = ${lit(w.capture)}`);
  await signIn(page, 'owner');
  await openIt(page, w);
  await refundButton(page, '$40').click();
  await expect(box(page)).toHaveAccessibleDescription(/To send only a part, mark the payment as dealt with first\./);
  await expect(box(page).getByRole('radio')).toHaveCount(0);
  expect((await adminCall(page, 'payments/refund', { id, refunded_cents: 0, amount_cents: 1000 })).status).toBe(400);
  expect((await fakes.state()).paypal.refunds).toHaveLength(0);
  await holdOn(page, box(page).getByRole('button', { name: 'Hold to refund $40' }));
  await expect(page.locator('.reg-pay')).toContainText(/Refunded/);
  expect(entries(w)).toEqual(['payment 4000', 'refund 4000']);
  expect(sql.rows(`select count(*) from public.payments where id = ${lit(id)} and flag_resolved_at is null`)).toEqual([['0']]);
});

test('staff see no refund, and cannot send one; with PayPal off nobody can', async ({ page, request, settings, fakes }) => {
  const w = await paidOnline(request);
  const [[id]] = sql.rows(`select id from public.payments where capture_id = ${lit(w.capture)}`);
  await signIn(page, 'staff');
  await openIt(page, w);
  await expect(page.locator('.reg-pay')).toContainText('Paid online with PayPal');
  await expect(page.getByRole('button', { name: /^Refund \$/ })).toHaveCount(0);
  expect((await adminCall(page, 'payments/refund', { id, refunded_cents: 0 })).status).toBe(403);
  await page.context().clearCookies();
  await settings({ paypal: false });
  await signIn(page, 'owner');
  await openIt(page, w);
  await expect(page.getByText(`PayPal capture ${w.capture}`)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Refund \$/ })).toHaveCount(0);
  expect((await adminCall(page, 'payments/refund', { id, refunded_cents: 0 })).status).toBe(503);
  expect((await fakes.state()).paypal.refunds).toHaveLength(0);
});

// ---------------------------------------------------------------- is PayPal ready?
const card = (page) => page.locator('details').filter({ has: page.locator('summary', { hasText: 'Is PayPal ready?' }) });
const line = (page, part) => card(page).locator('.su-row').filter({ has: page.getByText(part, { exact: true }) });
async function openPayments(page) {
  await page.goto('/admin/#payments');
  await expect(card(page)).toBeVisible();
}
async function says(page, lines) {
  for (const [part, word, text] of lines) { await expect(line(page, part)).toContainText(word); await expect(line(page, part)).toContainText(text); }
}

test('the card with nothing set: it waits for keys, says where each goes, takes none, and stays closed once closed', { tag: '@phone' }, async ({ page, settings }) => {
  await settings({ paypal: false });
  await signIn(page, 'owner');
  await openPayments(page);
  await expect(card(page)).toHaveAttribute('open', '');
  await expect(card(page)).toContainText('PayPal is built. It waits for keys.');
  await says(page, [
    ['Checkout, receipts and refunds', 'Ready', 'Built, and always ready.'], ['Client ID and secret', 'Not yet', 'Not set: PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET.'],
    ['Sandbox or live', 'Not yet', 'Not set: PAYPAL_ENV.'], ['Notifications from PayPal', 'Not yet', 'Not set: PAYPAL_WEBHOOK_ID.'],
  ]);
  await expect(card(page).getByRole('heading', { name: 'The four values it waits for' })).toBeVisible();
  await expect(card(page).locator('.pr-vals > li > b')).toHaveText(['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_ENV', 'PAYPAL_WEBHOOK_ID']);
  await expect(card(page).locator('.pr-vals')).toContainText('/api/pay/webhook');
  // The guide opens in the card (step 52), from a file of its own, and goes nowhere else.
  const guide = card(page).getByRole('button', { name: 'The guide' });
  await expect(page.locator('script[src*="/admin/guide.js"]')).toHaveCount(0);
  await guide.click();
  const words = card(page).getByRole('region', { name: 'Turning PayPal on' });
  await expect(words.getByRole('heading', { name: '4. The first real payment' })).toBeVisible();
  await expect(words).toContainText('PAYPAL_CLIENT_SECRET');
  await expect(words.locator('a')).toHaveCount(0);
  await guide.click();
  await expect(words).toBeHidden();
  await expect(card(page).locator('input, textarea, select')).toHaveCount(0);
  await card(page).locator('summary').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sc-pp-closed'))).toBe('waiting'); // the browser says it closed a moment after
  await page.reload();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).not.toHaveAttribute('open');
  // How the site is set up has the same answer, in one line.
  await page.goto('/admin/#setup');
  await expect(page.locator('.su-row').filter({ hasText: 'Paying online' })).toContainText('PayPal is built. It waits for keys.');
});

test('the card half set: what is missing alone, before and after PayPal is asked', async ({ page, settings }) => {
  await settings({ paypal: 'half' });
  await signIn(page, 'owner');
  await openPayments(page);
  await expect(card(page)).toContainText('Paying online is on, but something is missing or wrong.');
  await expect(card(page).locator('.pr-vals > li > b')).toHaveText(['PAYPAL_WEBHOOK_ID']);
  await card(page).getByRole('button', { name: 'Check now' }).click();
  await says(page, [['Client ID and secret', 'Ready', 'PayPal takes them.'], ['Notifications from PayPal', 'Not yet', 'Not set: PAYPAL_WEBHOOK_ID.'], ['Links in emails', 'Not yet', 'Not set: SITE_URL.']]);
});

test('the card with all of it set: ready once PayPal is asked; events missing there are named; six checks an hour', { tag: '@phone' }, async ({ page, request, settings }) => {
  await settings({ paypal: true });
  await signIn(page, 'owner');
  await openPayments(page);
  await expect(card(page)).not.toHaveAttribute('open');
  await expect(card(page).locator('summary')).toContainText('Not checked');
  await card(page).locator('summary').click();
  const check = card(page).getByRole('button', { name: 'Check now' });
  await check.click();
  await expect(card(page).locator('summary')).toContainText(/Ready$/);
  await says(page, [['Client ID and secret', 'Ready', 'PayPal takes them.'], ['Sandbox or live', 'Ready', 'Sandbox, away from the live site'], ['Notifications from PayPal', 'Ready', 'every event is there'], ['Links in emails', 'Ready', 'carry the link to pay']]);
  await expect(check).toBeFocused();
  await expect(card(page)).toContainText('Asked PayPal');

  await request.post('/__fakes/paypal/webhook', { data: { without: ['PAYMENT.REFUND.FAILED'] } });
  await check.click();
  await says(page, [['Notifications from PayPal', 'Not yet', 'Events missing in PayPal: PAYMENT.REFUND.FAILED.']]);
  await request.post('/__fakes/paypal/webhook', { data: { url: 'https://elsewhere.example/hook' } });
  await check.click();
  await says(page, [['Notifications from PayPal', 'Not yet', 'They go to another address. In PayPal it must be https://']]);
  await expect(card(page)).not.toContainText('elsewhere');
  for (let n = 0; n < 3; n++) expect((await adminCall(page, 'payments/check', {})).status).toBe(200);
  await check.click();
  await expect(page.getByText('PayPal has been asked six times in the last hour. Wait a while, then check again.')).toBeVisible();
});

test('the card with a key PayPal refuses; staff see one line and cannot check', async ({ page, settings }) => {
  await settings({ paypal: 'refused' });
  await signIn(page, 'owner');
  await openPayments(page);
  await card(page).locator('summary').click();
  await card(page).getByRole('button', { name: 'Check now' }).click();
  await says(page, [['Client ID and secret', 'Not yet', 'PayPal does not take them.'], ['Notifications from PayPal', 'Not known', 'once PayPal takes the client ID and secret']]);
  // A page an owner left open says it on How the site is set up too.
  await page.goto('/admin/#setup');
  await expect(page.locator('.su-row').filter({ hasText: 'Paying online' })).toContainText('something is missing or wrong');
  await page.context().clearCookies();
  await signIn(page, 'staff');
  await page.reload();
  await expect(page.locator('.su-row').filter({ hasText: 'Paying online' })).toContainText('Paying online with PayPal is on.');
  expect((await adminCall(page, 'payments/check', {})).status).toBe(403);
});
