// Paying in bitcoin on the pay page (step 51), with the stand-in service of scripts/fakes.mjs: every state on both networks,
// the page closed and opened again, and the sample. The door's code is in portal-bitcoin.spec.js.
import { test, expect, signIn, routePayPal, sql } from '../support/fixtures.js';
import { owes, wallet, serviceDown, invoice, code, openInvoice } from '../support/bitcoin.js';
import { openSignUp } from '../support/portal.js';

const PHONE = { tag: '@phone' };
const receipt = (page) => page.getByRole('region', { name: 'Your sign-up' });
const said = (page) => invoice(page).getByRole('status');
/** Reads the picture on the screen as a camera would: drawn on a canvas at the size it is shown at. */
const scanned = (img) => img.evaluate(async (el) => {
  const c = document.createElement('canvas'), s = Math.round(el.getBoundingClientRect().width);
  c.width = c.height = s;
  const x = c.getContext('2d', { willReadFrequently: true });
  await el.decode();
  x.drawImage(el, 0, 0, s, s);
  return { width: s, height: s, data: [...x.getImageData(0, 0, s, s).data] };
});
async function reads(img) {
  const { default: decodeQR } = await import('qr/decode.js');
  const px = await scanned(img);
  return decodeQR({ ...px, data: Uint8Array.from(px.data) });
}

test('Lightning: the code, the copy, the wallet’s link, then paid at once, a receipt, and paid in the portal', PHONE, async ({ page, request, settings, fakes }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await page.goto(`/pay#${who.token}`);
  await expect(page.getByRole('button', { name: 'Pay $20 with PayPal' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay with Bitcoin' }).click();
  const box = invoice(page);
  await expect(box.getByRole('heading', { name: 'June Circuit', level: 1 })).toBeFocused();
  await expect(box.getByText(/^Invoice SC-\d{4,}$/)).toBeVisible();
  await expect(box.getByRole('timer')).toHaveText(/^1[45]:\d\d$/);
  await expect(said(page)).toHaveText('Waiting for your payment.');
  await expect(box.getByRole('listitem').filter({ hasText: 'Waiting' })).toHaveAttribute('aria-current', 'step');

  // The amount, and a press for each other way to say it.
  await expect(box.getByText('$20', { exact: true })).toBeVisible();
  const unit = box.getByRole('button', { name: /Show it another way/ });
  for (const text of ['20,000 sats', '0.00020000 BTC', '1 BTC = $100,000', '20,000 sats']) { await expect(unit).toContainText(text); await unit.click(); }

  // The code reads as the invoice the wallet's link opens, and the text under it is its ends.
  const charge = async () => (await fakes.state()).bitcoin.charges.at(-1);
  const link = (await box.getByRole('link', { name: 'Open my wallet' }).getAttribute('href')).replace('lightning:', '');
  expect(link).toMatch(/^lntb2000standin/);
  expect(await reads(code(page, 'lightning'))).toBe(`LIGHTNING:${link.toUpperCase()}`);
  await expect(box.locator('.btc-text b').first()).toHaveText(link.slice(0, 4));
  await expect(box.locator('.btc-text b').last()).toHaveText(link.slice(Math.floor((link.length - 1) / 4) * 4));
  expect((await charge()).cents).toBe(2000);

  expect(await wallet(request, 'pay', { notify: 'twice' })).toEqual(['paid', 'no_change']);
  await expect(page.getByRole('heading', { name: 'Your receipt', level: 1 })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('You’re paid.');
  for (const text of ['Paid with Bitcoin', '$20', '20,000 sats', '1 BTC = $100,000', 'Lightning', who.code]) await expect(receipt(page)).toContainText(text);
  await expect(page.locator('canvas.pay-sun')).toBeVisible();
  await expect(invoice(page)).toHaveCount(0);

  // Opened again, it is the same receipt.
  await page.goto('/');
  await page.goto(`/pay#${who.token}`);
  await expect(receipt(page)).toContainText('Paid with Bitcoin');
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15');
  await openSignUp(page, who.name);
  await expect(page.getByText(/^Payment: .*[Bb]itcoin/).first()).toBeVisible();
});

test('on-chain: seen, the page closed, and opened again once it is final', PHONE, async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await openInvoice(page, who.token);
  await invoice(page).getByRole('button', { name: 'On-chain' }).click();
  await expect(invoice(page).getByText('On-chain takes about ten minutes, and works from any bitcoin wallet.')).toBeVisible();
  const link = await invoice(page).getByRole('link', { name: 'Open my wallet' }).getAttribute('href');
  expect(link).toMatch(/^bitcoin:tb1qstandin\w+\?amount=0\.00020000$/);
  expect(await reads(code(page, 'onchain'))).toBe(link);

  await wallet(request, 'seen', { notify: 'never' });
  await expect(invoice(page).getByText('We can see it. It is final after one confirmation, about 10 minutes.', { exact: true })).toBeVisible();
  await expect(said(page)).toHaveText('We can see it. It is final after one confirmation, about 10 minutes. You can close this page. Your pay link shows it as paid once it is.');
  await expect(invoice(page).getByRole('listitem').filter({ hasText: 'Seen' })).toHaveAttribute('aria-current', 'step');
  await expect(invoice(page).getByRole('img')).toHaveCount(0); // nobody sends it twice

  // Closed and opened again: still seen, with no press. Then final while nobody is looking.
  await page.goto('/');
  await page.goto(`/pay#${who.token}`);
  await expect(invoice(page).getByText('You can close this page. Your pay link shows it as paid once it is.', { exact: true })).toBeVisible();
  await page.goto('/');
  expect(await wallet(request, 'pay')).toEqual(['paid']);
  await page.goto(`/pay#${who.token}`);
  await expect(receipt(page)).toContainText('On-chain');
  await expect(page.getByRole('status')).toContainText('You’re paid.');
});

test('closed while it waits and opened again: the same invoice, and a notification that comes first is caught up', PHONE, async ({ page, request, settings, fakes }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await openInvoice(page, who.token);
  const number = await invoice(page).getByText(/^Invoice SC-/).textContent();
  await page.goto('/');
  await page.goto(`/pay#${who.token}`);
  await expect(code(page, 'lightning')).toBeVisible();
  await expect(invoice(page).getByText(number)).toBeVisible();
  expect((await fakes.state()).bitcoin.charges).toHaveLength(1);
  expect(await wallet(request, 'pay', { notify: 'first' })).toEqual(['no_change']);
  await expect(page.getByRole('heading', { name: 'Your receipt' })).toBeVisible();
});

test('paid too little: what came, what is missing, the rest to the same address; and with no way to send it, the team', PHONE, async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await openInvoice(page, who.token);
  await invoice(page).getByRole('button', { name: 'On-chain' }).click();
  await wallet(request, 'short', { cents: 1250 });
  await expect(invoice(page).getByText('$12.50 (12,500 sats) came. $7.50 (7,500 sats) is missing.', { exact: true })).toBeVisible();
  await expect(said(page)).toContainText('Send the rest to this code.');
  await expect(invoice(page).getByRole('link', { name: 'Open my wallet' })).toHaveAttribute('href', /\?amount=0\.00007500$/);
  expect(await reads(code(page, 'onchain'))).toMatch(/\?amount=0\.00007500$/);
  await wallet(request, 'pay');
  await expect(page.getByRole('heading', { name: 'Your receipt' })).toBeVisible();

  const other = await owes(request);
  await page.goto('/');
  await openInvoice(page, other.token);
  // The site was told, and then the service could not be read: the code for the whole amount is not offered for the rest.
  await wallet(request, 'short', { cents: 1250 });
  await serviceDown(request, true);
  await expect(invoice(page).getByText('Paid too little', { exact: true })).toBeVisible();
  await expect(invoice(page).getByRole('link', { name: 'Open my wallet' })).toHaveCount(0);
  await serviceDown(request, false);
  await expect(invoice(page).getByRole('link', { name: 'Open my wallet' })).toHaveAttribute('href', /\?amount=0\.00007500$/);
  await wallet(request, 'short', { cents: 500, rest: false });
  await expect(invoice(page).getByText('Show this to the team at check-in.', { exact: true })).toBeVisible();
  await expect(invoice(page).getByRole('img')).toHaveCount(0);
  await expect(invoice(page).getByRole('link', { name: 'Open my wallet' })).toHaveCount(0);
});

test('the price runs out: the code goes, nothing was taken, and one press gets a new one', PHONE, async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await openInvoice(page, who.token);
  await wallet(request, 'expire', { notify: 'never' });
  await expect(invoice(page).getByText('The price ran out. Nothing was taken.').first()).toBeVisible();
  await expect(invoice(page).getByRole('link', { name: 'Open my wallet' })).toHaveCount(0);
  await expect(invoice(page).getByRole('button', { name: 'Copy' })).toHaveCount(0);
  await expect(invoice(page).getByRole('img')).toHaveCount(0);
  await invoice(page).getByRole('button', { name: 'Get a new code' }).click();
  await expect(code(page, 'lightning')).toBeVisible();
  await expect(invoice(page).getByRole('timer')).toHaveText(/^1[45]:/);
  await wallet(request, 'fail');
  await expect(invoice(page).getByText('The payment did not go through. Nothing was taken.').first()).toBeVisible();
});

test('a Lightning code that ends before the price does: on-chain stays, and one press gets a new one', PHONE, async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await openInvoice(page, who.token);
  await wallet(request, 'dark');
  const words = 'This Lightning code ran out. Get a new one, or pay on-chain.';
  const line = invoice(page).getByRole('paragraph').filter({ hasText: words });
  await expect(line).toBeVisible();
  await expect(said(page)).toHaveText(words);
  await expect(code(page, 'lightning')).toHaveCount(0);
  await expect(code(page, 'onchain')).toBeVisible();
  const number = await invoice(page).getByText(/^Invoice SC-\d+$/).textContent();
  await page.getByRole('button', { name: 'Get a new code' }).click();
  await expect(code(page, 'lightning')).toBeVisible();
  await expect(line).toHaveCount(0);
  await expect(invoice(page).getByText(number, { exact: true })).toHaveCount(0);
  expect(await wallet(request, 'pay')).toEqual(['paid']);
  await expect(receipt(page)).toContainText('Paid with Bitcoin');
});

test('the time: heard at 5 minutes and at 1, and at the end the page says so by itself', async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await page.clock.install();
  await openInvoice(page, who.token);
  await expect(said(page)).toHaveText('Waiting for your payment.');
  // The server keeps saying what is left by its own clock; here it is not asked, so the page counts alone.
  await page.route('**/api/pay/bitcoin/status', (route) => route.abort());
  await page.clock.runFor(601_000);
  await expect(said(page)).toHaveText('5 minutes left at this price.');
  await expect(invoice(page).getByRole('timer')).toHaveText(/^4:5\d$/);
  await page.clock.runFor(240_000);
  await expect(said(page)).toHaveText('1 minute left at this price.');
  await page.clock.runFor(61_000);
  await expect(invoice(page).getByText('The price ran out. Nothing was taken.').first()).toBeVisible();
});

test('it asks every 3 seconds, every 10 after two minutes, and not at all while it is hidden', async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await page.clock.install();
  await openInvoice(page, who.token);
  let asked = 0;
  await page.route('**/api/pay/bitcoin/status', (route) => { asked += 1; return route.fulfill({ status: 500, json: { error: { code: 'x', message: 'x' } } }); });
  const during = async (seconds) => { asked = 0; for (let s = 0; s < seconds; s += 1) { await page.clock.runFor(1000); await page.evaluate(() => new Promise((r) => setTimeout(r, 0))).catch(() => {}); } return asked; };
  const show = (state) => page.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, state);
  expect(await during(30)).toBeGreaterThanOrEqual(8);
  await show(true);
  expect(await during(30)).toBe(0);
  await page.clock.runFor(60_000);
  await show(false);
  const late = await during(30);
  expect(late).toBeGreaterThanOrEqual(2);
  expect(late).toBeLessThanOrEqual(4);
});

test('one way to pay at a time: PayPal closes the code, and a bitcoin payment that comes all the same waits for an owner', async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await openInvoice(page, who.token);
  await invoice(page).getByRole('button', { name: 'Pay another way' }).click();
  await routePayPal(page, 'approve');
  await page.getByRole('button', { name: 'Pay $20 with PayPal' }).click();
  await expect(page.getByText('You’re paid.')).toBeVisible();
  await expect(receipt(page)).toContainText('Paid with PayPal');
  const state = sql.value(`select i.status from public.bitcoin_invoices i join public.registrations r on r.id = i.registration_id where r.pay_token = ${sql.literal(who.token)}`);
  expect(state).toBe('closed');
  expect(await wallet(request, 'late')).toEqual(['flagged']);
  await page.goto('/');
  await page.goto(`/pay#${who.token}`);
  await expect(page.getByText('This sign-up was already paid another way when your bitcoin came in.', { exact: false })).toBeVisible();
});

test('PayPal pressed while bitcoin is on its way: back to the invoice, which says so', async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await openInvoice(page, who.token);
  await invoice(page).getByRole('button', { name: 'Pay another way' }).click();
  await expect(page.getByRole('button', { name: 'Pay $20 with PayPal' })).toBeVisible();
  await wallet(request, 'seen');
  await page.getByRole('button', { name: 'Pay $20 with PayPal' }).click();
  await expect(invoice(page).getByText('We can see it. It is final after one confirmation, about 10 minutes.', { exact: true })).toBeVisible();
});

test('the service cannot be reached: nothing is taken, and the button tries again', async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await serviceDown(request, true);
  await page.goto(`/pay#${who.token}`);
  await page.getByRole('button', { name: 'Pay with Bitcoin' }).click();
  await expect(page.getByRole('alert')).toContainText('The bitcoin payment service could not be reached just now. Nothing was taken.');
  await serviceDown(request, false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(code(page, 'lightning')).toBeVisible();
});

test('a test payment never marks a real sign-up paid; PayPal off, Bitcoin is the button', PHONE, async ({ page, request, settings }) => {
  await settings({ bitcoin: true, paypal: false });
  const who = await owes(request, { email: `coin.${Date.now()}@sunset-real-sign-up.org` });
  await page.goto(`/pay#${who.token}`);
  await expect(page.getByRole('button', { name: /PayPal/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Pay with Bitcoin' }).click();
  await expect(invoice(page).getByText('Test mode: no real bitcoin moves.')).toBeVisible();
  expect(await wallet(request, 'pay')).toEqual(['test']);
  await expect(page.getByRole('status')).toContainText('That was a test payment, so no bitcoin moved and this sign-up is not marked paid.');
});

test('with no key the pay page says nothing of bitcoin', PHONE, async ({ page, request }) => {
  const who = await owes(request);
  await page.goto(`/pay#${who.token}`);
  await expect(page.getByRole('button', { name: 'Pay $20 with PayPal' })).toBeVisible();
  expect(await page.content()).not.toMatch(/bitcoin|lightning/i);
});

test('the sample left open until its price runs out: one press gets a new one', async ({ page }) => {
  await page.clock.install();
  await page.goto('/pay?sample=bitcoin');
  await expect(invoice(page).getByText('Invoice SC-0142')).toBeVisible();
  await page.clock.runFor(902_000);
  await expect(invoice(page).getByText('The price ran out. Nothing was taken.').first()).toBeVisible();
  await invoice(page).getByRole('button', { name: 'Get a new code' }).click();
  await expect(invoice(page).getByText('Invoice SC-0143')).toBeVisible();
});

test('the sample: marked, each outcome pressed as on the board, its code holds only its words, and nothing is asked or kept', PHONE, async ({ page }) => {
  const asked = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) asked.push(new URL(r.url()).pathname); });
  const kept = () => sql.value('select count(*) from public.bitcoin_invoices');
  const before = kept();
  await page.goto('/pay?sample=bitcoin');
  await expect(page.getByText('Sample', { exact: true })).toBeVisible();
  await expect(invoice(page).getByText('Invoice SC-0142')).toBeVisible();
  expect(await reads(code(page, 'lightning'))).toBe('SAMPLE ONLY. NOT A PAYMENT ADDRESS');
  await invoice(page).getByRole('button', { name: 'Open my wallet' }).click();
  await expect(invoice(page).getByText('On a real invoice this opens the wallet.').first()).toBeVisible();
  const press = (name) => page.getByRole('region', { name: 'Try each outcome' }).getByRole('button', { name }).click();

  await press('Pay too little');
  await expect(invoice(page).getByText('$25 (25,000 sats) came. $15 (15,000 sats) is missing.', { exact: true })).toBeVisible();
  await press('Pay it');
  await press('Start again');
  await expect(invoice(page).getByText('Invoice SC-0143')).toBeVisible();
  await press('Run out time');
  await expect(invoice(page).getByText('The price ran out. Nothing was taken.').first()).toBeVisible();
  await invoice(page).getByRole('button', { name: 'Get a new code' }).click();
  await expect(invoice(page).getByText('Invoice SC-0144')).toBeVisible();
  await press('Pay it'); // Lightning: at once
  await expect(page.getByRole('heading', { name: 'Your receipt' })).toBeVisible();
  await expect(receipt(page)).toContainText('SC-0144');
  await press('Start again');
  await invoice(page).getByRole('button', { name: 'On-chain' }).click();
  await press('Pay it');
  await expect(invoice(page).getByText('We can see it.', { exact: false }).first()).toBeVisible();
  await expect(receipt(page)).toContainText('On-chain', { timeout: 15_000 });
  await expect(page.getByText('Sample', { exact: true })).toBeVisible();
  expect(asked).toEqual([]);
  expect(kept()).toBe(before);
});
