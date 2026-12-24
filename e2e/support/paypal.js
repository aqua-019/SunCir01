// A sign-up paid online with no browser (step 50), and what PayPal says about it afterwards, all through the stand-in
// PayPal (scripts/fakes.mjs). With settings({ paypal: 'live' }) the payment is a real one to the site, and is in the record.
import { randomUUID } from 'node:crypto';
import { expect, registerByApi, unique, BASE } from './fixtures.js';

/** outcome: how its capture goes. Answers { name, code, capture }: whose it is, its pass code and PayPal's id for the payment. */
export async function payOnline(request, { event, name = `Pia Lantern ${unique()}`, people = 1, outcome = 'approve' }) {
  const reg = await registerByApi(request, { event, people: Array.from({ length: people }, (_, n) => ({ name: n ? `${name} ${n + 1}` : name, division: 'adult' })), email: `pay.${unique()}@example.com` });
  const headers = { origin: BASE };
  const start = await (await request.post('/api/pay/start', { headers, data: { token: reg.pay_token } })).json();
  const order = new URL(start.approve_url).searchParams.get('token');
  await request.post('/__fakes/paypal/approve', { data: { token: order, outcome } });
  const paid = await (await request.post('/api/pay/capture', { headers, data: { order_id: order } })).json();
  expect(paid.outcome).toBe(outcome === 'approve' ? 'paid' : outcome);
  const { paypal } = await (await request.get('/__fakes/state')).json();
  return { name, code: reg.pass_code, capture: paypal.orders.find((o) => o.id === order).captures[0].id };
}

/** How the next refunds go, one settled, or a held answer let go: see /__fakes/paypal/refunds. Answers the refund. */
export async function refundsAt(request, what) {
  return (await (await request.post('/__fakes/paypal/refunds', { data: what })).json()).refund;
}

/** One of PayPal's events, as PayPal sends it. Answers its outcome. */
export async function paypalSays(request, type, resource, id = `WH-${randomUUID()}`) {
  const r = await request.post('/api/pay/webhook', {
    headers: {
      'paypal-auth-algo': 'SHA256withRSA', 'paypal-cert-url': 'https://api.paypal.com/v1/notifications/certs/CERT-FAKE', 'paypal-transmission-id': randomUUID(),
      'paypal-transmission-sig': 'FAKE-VALID-SIGNATURE', 'paypal-transmission-time': new Date().toISOString(),
    },
    data: { id, event_version: '1.0', create_time: new Date().toISOString(), event_type: type, resource },
  });
  expect(r.status()).toBe(200);
  return (await r.json()).outcome;
}
