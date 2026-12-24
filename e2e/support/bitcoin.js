// Paying in bitcoin in a journey (step 51): a sign-up of its own, and what a wallet or time does to its invoice, through the
// stand-in service (scripts/fakes.mjs). settings({ bitcoin: true }) turns it on, in the dev environment; 'live' is a real
// payment to the site, so it is in the payments record.
import { expect, registerByApi, unique } from './fixtures.js';

/** A sign-up of one adult that owes something. Answers { name, token, code }. */
export async function owes(request, { event = 'jun15', name = `Bea Coin ${unique()}`, email = `coin.${unique()}@example.com` } = {}) {
  const reg = await registerByApi(request, { event, people: [{ name, division: 'adult' }], email });
  return { name, token: reg.pay_token, code: reg.pass_code };
}

const post = async (request, data) => { const r = await request.post('/__fakes/bitcoin', { data }); expect(r.ok()).toBeTruthy(); return r.json(); };
/**
 * What happens to the last invoice made (or to id): how is 'pay', 'seen', 'short' (cents of it came; rest: false when there
 * is no way to send the rest), 'late', 'expire', 'fail', 'refund' or 'dark' (its Lightning invoice has ended). notify: 'last' (it has happened, and the service says
 * so), 'first' (it says so before it can be read), 'twice', or 'never' (the page finds it by itself). Answers the outcome of
 * each notification the site was sent.
 */
export async function wallet(request, how, more = {}) {
  const outcomes = [];
  for (const form of (await post(request, { how, ...more })).notices) {
    const r = await request.post('/api/pay/bitcoin/webhook', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, data: form });
    expect(r.status()).toBe(200);
    outcomes.push((await r.json()).outcome);
  }
  return outcomes;
}
/** The service cannot be reached, or can be again. */
export const serviceDown = (request, down) => post(request, { down });

/** The invoice on the page: the box with the sky, the amount and the code. */
export const invoice = (page) => page.locator('[data-bind="invoice"]');
export const code = (page, network) => invoice(page).getByRole('img', { name: network === 'onchain' ? 'The bitcoin address and the amount as a code to scan' : 'The Lightning invoice as a code to scan' });

/** Opens a sign-up's pay link and presses Pay with Bitcoin. */
export async function openInvoice(page, token) {
  await page.goto(`/pay#${token}`);
  await page.getByRole('button', { name: 'Pay with Bitcoin' }).click();
  await expect(code(page, 'lightning')).toBeVisible();
}
