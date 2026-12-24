// Portal journeys: bitcoin (step 51, docs/bitcoin.md), with the stand-in service of scripts/fakes.mjs. The door's code, on both
// networks, paid, short, run out and with the service away; the two ways in Sign-ups; Payments: is Bitcoin ready, the sample,
// a receipt, a refund and a payment to check. The pay page's own are in bitcoin.spec.js.
import { test, expect, unique, signIn, makeEvent, dropEvent, sql } from '../support/fixtures.js';
import { openSignUp, holdOn } from '../support/portal.js';
import { owes, wallet, serviceDown, openInvoice } from '../support/bitcoin.js';

const PHONE = { tag: '@phone' };
const window_ = (page) => page.getByRole('dialog', { name: / in bitcoin$/ });
const said = (page) => window_(page).getByRole('status');
const code = (page, network = 'Lightning') => window_(page).getByRole('img', { name: `The ${network} code to scan` });
const charges = async (fakes) => (await fakes.state()).bitcoin.charges;
const stands = (code_) => sql.rows(`select payment_status, coalesce(payment_method, ''), coalesce(payment_ref, '') from public.registrations where pass_code = ${sql.literal(code_)}`)[0];
const made = [];
test.afterEach(() => {
  for (const slug of made.splice(0)) {
    const ids = sql.rows(`select b.id from public.bitcoin_invoices as b join public.events as e on e.id = b.event_id where e.slug = ${sql.literal(slug)}`).map(([id]) => sql.literal(id));
    dropEvent(slug);
    if (ids.length) sql.run(`delete from public.bitcoin_invoices where id in (${ids.join(', ')})`);
  }
});
/** An event of the journey's own, $40 a place, so that its payments stand alone on Payments. */
function anEvent() {
  const u = unique(), event = makeEvent(u, { slug: `btc-${u}`, name: `Satoshi Circuit ${u}`, kind: 'paid', fee_adult_cents: 4000, fee_youth_cents: 2000, capacity: 90 });
  made.push(event.slug);
  return event;
}
async function atTheDoor(page, name) {
  await page.goto('/admin/#event/jun15/door');
  await page.getByRole('searchbox', { name: 'Find someone' }).fill(name);
  await page.getByRole('button', { name: 'Bitcoin', exact: true }).click();
}

test('the door: Show a code, paid by Lightning, and Check in, by staff', PHONE, async ({ page, request, settings, fakes }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await signIn(page, 'staff');
  await atTheDoor(page, who.name);
  await expect(window_(page).getByRole('button', { name: 'Already paid me' })).toBeVisible();
  expect(await charges(fakes)).toHaveLength(0); // nothing is asked for until a code is
  await window_(page).getByRole('button', { name: 'Show a code' }).click();
  await expect(code(page)).toBeVisible();
  await expect(window_(page).getByRole('heading', { name: '$20 in bitcoin' })).toBeFocused();
  await expect(window_(page)).toContainText(who.name);
  await expect(window_(page).getByRole('timer')).toHaveText(/^held for 1[45]:\d\d$/);
  await expect(window_(page)).toContainText('20,000 sats');
  await expect(said(page)).toHaveText('Waiting for the payment.');
  const box = await window_(page).boundingBox(), size = page.viewportSize();
  expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, size.width, size.height]);
  await window_(page).getByRole('radio', { name: 'On-chain' }).check({ force: true });
  await expect(code(page, 'On-chain')).toBeVisible();

  expect(await wallet(request, 'pay')).toEqual(['paid']);
  await expect(said(page)).toHaveText('Paid: $20 in bitcoin, Lightning.');
  await window_(page).getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(window_(page)).toHaveCount(0);
  await expect(page.getByRole('article')).toContainText('Paid · Bitcoin');
  await expect(page.getByRole('button', { name: `Undo check-in for ${who.name}` })).toBeVisible();
  expect(stands(who.code).slice(0, 2)).toEqual(['paid', 'bitcoin']);
});

test('the door: too little, the rest to the same code, and the code that ran out', PHONE, async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await signIn(page, 'staff');
  await atTheDoor(page, who.name);
  await window_(page).getByRole('button', { name: 'Show a code' }).click();
  await expect(code(page)).toBeVisible();
  await wallet(request, 'dark');
  await expect(window_(page).getByText('The Lightning code ran out. This one is on-chain.')).toBeVisible();
  await expect(code(page, 'On-chain')).toBeVisible();
  await window_(page).getByRole('button', { name: 'Get a new code' }).click();
  await expect(code(page)).toBeVisible();
  await wallet(request, 'expire', { notify: 'never' });
  await expect(said(page)).toHaveText('The price ran out. Nothing was taken.');
  await expect(window_(page).getByRole('img')).toHaveCount(0);

  await serviceDown(request, true);
  await window_(page).getByRole('button', { name: 'Get a new code' }).click();
  await expect(window_(page).getByRole('alert')).toContainText('could not be reached just now. Nothing was taken.');
  await serviceDown(request, false);
  await window_(page).getByRole('button', { name: 'Show a code' }).click();
  await expect(code(page)).toBeVisible();
  await wallet(request, 'short', { cents: 1250 });
  await expect(said(page)).toHaveText('$12.50 came, and $7.50 (7,500 sats) is missing. This code takes the rest.');
  await expect(window_(page).getByRole('heading', { name: '$7.50 in bitcoin' })).toBeVisible();
  await expect(code(page, 'On-chain')).toBeVisible();
  await wallet(request, 'pay', { notify: 'never' });
  await expect(said(page)).toHaveText('Paid: $20 in bitcoin, On-chain.');
  await window_(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('article')).toContainText('Paid · Bitcoin');
});

test('the door: Already paid me is held, and with bitcoin off the button is what it was', PHONE, async ({ page, request, settings, fakes }) => {
  await settings({ bitcoin: true });
  const who = await owes(request), other = await owes(request);
  await signIn(page, 'staff');
  await atTheDoor(page, who.name);
  const hand = window_(page).getByRole('button', { name: 'Already paid me' });
  await holdOn(page, hand, { ms: 300 });
  await expect(hand).toBeVisible();
  expect(stands(who.code)[0]).toBe('unpaid');
  await holdOn(page, hand);
  await expect(window_(page)).toHaveCount(0);
  await expect(page.getByRole('article')).toContainText('Paid · Bitcoin');
  expect(stands(who.code)).toEqual(['paid', 'bitcoin', '']);
  expect(await charges(fakes)).toHaveLength(0);

  await settings({ bitcoin: false });
  await page.reload();
  await page.getByRole('searchbox', { name: 'Find someone' }).fill(other.name);
  await page.getByRole('button', { name: 'Paid, check in, paid by Bitcoin' }).click();
  await expect(page.getByRole('article')).toContainText('Paid · Bitcoin');
});

test('Sign-ups: a code paid on-chain, closed while it is on its way, and marked paid by itself', PHONE, async ({ page, request, settings }) => {
  await settings({ bitcoin: true });
  const who = await owes(request);
  await signIn(page, 'owner');
  await page.goto('/admin/#event/jun15');
  await openSignUp(page, who.name);
  await page.getByRole('button', { name: 'Bitcoin', exact: true }).click();
  await window_(page).getByRole('button', { name: 'Show a code' }).click();
  await expect(code(page)).toBeVisible();
  await wallet(request, 'seen');
  await expect(said(page)).toContainText('We can see it. It is final after one confirmation, about 10 minutes.');
  await expect(window_(page).getByRole('img')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(window_(page)).toHaveCount(0);
  await expect(page.getByText(/^A bitcoin payment of \$20 is on its way\./)).toBeVisible();
  expect(await wallet(request, 'pay')).toEqual(['paid']);
  await page.getByRole('button', { name: 'Refresh' }).first().click();
  await expect(page.getByText(/^In bitcoin: 20,000 sats · 1 BTC = \$100,000 · On-chain · invoice SC-\d+ · test money\.$/)).toBeVisible();
});

test('Payments: a receipt says the satoshis and the rate, a refund says the wallet, and one that came short is dealt with', PHONE, async ({ page, request, settings }) => {
  await settings({ bitcoin: 'live' });
  const event = anEvent(), who = await owes(request, { event: event.slug }), short = await owes(request, { event: event.slug });
  await openInvoice(page, who.token);
  await wallet(request, 'pay');
  await expect(page.getByRole('heading', { name: 'Your receipt' })).toBeVisible();
  await page.goto('/');
  await openInvoice(page, short.token);
  await wallet(request, 'short', { cents: 2500 });

  await signIn(page, 'owner');
  await page.goto(`/admin/#payments?event=${event.slug}`);
  const flag = page.getByRole('listitem').filter({ hasText: '$25 (25,000 sats) of $40 came in bitcoin, and $15 (15,000 sats) is missing.' });
  await expect(flag).toBeVisible();
  await flag.getByRole('button', { name: 'Mark as dealt with' }).click();
  const alert = page.getByRole('alertdialog', { name: 'Mark this bitcoin payment as dealt with?' });
  await expect(alert).toContainText('Nothing changes in the wallet or on the sign-up.');
  await alert.getByRole('button', { name: 'Mark as dealt with' }).click();
  await expect(flag).toHaveCount(0);

  await page.getByRole('region', { name: 'The payments', exact: true }).locator('.pm-list > li').first().getByRole('button').click();
  const receipt = page.getByRole('region', { name: 'Receipt' });
  await expect(receipt).toContainText(/In bitcoin: 40,000 sats · 1 BTC = \$100,000 · Lightning · invoice SC-\d+/);
  await expect(receipt).toContainText('send the $40.00 back from the wallet');
  await expect(receipt.getByRole('button', { name: /through PayPal/ })).toHaveCount(0);
  await holdOn(page, receipt.getByRole('button', { name: 'Hold to record the refund' }));
  await expect(receipt).toContainText('Refunded');
  expect(stands(who.code)[0]).toBe('refunded');
});

test('Payments: is Bitcoin ready, Check now, and the sample, which is there with no key too', PHONE, async ({ page, context, settings, fakes }) => {
  await settings({ bitcoin: true });
  await signIn(page, 'owner');
  await page.goto('/admin/#payments');
  const card = page.locator('[data-bind="bitcoin-state"]');
  await card.getByText('Is Bitcoin ready?').click();
  await expect(card).toContainText('Paying in bitcoin is on.');
  await expect(card).toContainText('Dev, away from the live site: test money.');
  await expect(card).toContainText('Kept as bitcoin');
  // The guide (step 52) opens in the card, and stays open when Check now has drawn the card again.
  await card.getByRole('button', { name: 'The guide' }).click();
  const guide = card.getByRole('region', { name: 'Paying in bitcoin' });
  await expect(guide.getByRole('heading', { name: 'Turning it on' })).toBeVisible();
  await expect(guide.getByRole('link', { name: 'app.opennode.com' })).toHaveAttribute('href', 'https://app.opennode.com');
  await card.getByRole('button', { name: 'Check now' }).click();
  await expect(card).toContainText('Bitcoin is ready.');
  await expect(card).toContainText('It answers.');
  await expect(guide.getByRole('heading', { name: 'Turning it on' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'The guide' })).toHaveAttribute('aria-expanded', 'true');

  await settings({ bitcoin: false });
  await page.reload();
  await expect(card).toContainText('Paying in bitcoin is off. Until every line is right the pay page does not speak of it.');
  await expect(card).toContainText('Not set: OPENNODE_API_KEY.');
  const opened = context.waitForEvent('page');
  await card.getByRole('link', { name: 'See a sample invoice' }).click();
  const sample = await opened;
  await expect(sample.getByText('Sample', { exact: true }).first()).toBeVisible();
  expect(await charges(fakes)).toHaveLength(0);
});
