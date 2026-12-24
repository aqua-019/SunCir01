// lib/paypal.js: the settings, the pay links, money and request ids, what is kept from PayPal's answers, and the
// client's token handling. No network: fetch is a stand-in.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  paypalConfig, paypalHealth, siteUrl, centsToValue, valueToCents, requestIdFor, captureOf, orderOf, refundOf,
  linkedId, paypalClient, PAYPAL_BASE,
} from '../lib/paypal.js';
import { payLink } from '../lib/pay/online.js';

const ON = { PAYPAL_CLIENT_ID: 'id', PAYPAL_CLIENT_SECRET: 'secret-value', PAYPAL_ENV: 'live' };
const TOKEN = 'ab'.repeat(32);

test('paypalConfig: on only with an id, a secret and sandbox or live', () => {
  assert.equal(paypalConfig({}).configured, false);
  assert.equal(paypalConfig({ ...ON, PAYPAL_CLIENT_ID: '' }).configured, false);
  assert.equal(paypalConfig({ ...ON, PAYPAL_CLIENT_SECRET: '  ' }).configured, false);
  assert.equal(paypalConfig({ ...ON, PAYPAL_ENV: 'production' }).configured, false);
  assert.equal(paypalConfig({ ...ON, PAYPAL_ENV: '' }).configured, false);
  assert.equal(paypalConfig({ ...ON, PAYPAL_ENV: 'production' }).env, null);
  const live = paypalConfig(ON);
  assert.equal(live.configured, true);
  assert.equal(live.env, 'live');
  assert.equal(live.base, PAYPAL_BASE.live);
  assert.equal(live.webhookId, '');
  const sb = paypalConfig({ ...ON, PAYPAL_ENV: ' Sandbox ', PAYPAL_WEBHOOK_ID: ' WH1 ' });
  assert.equal(sb.env, 'sandbox');
  assert.equal(sb.base, 'https://api-m.sandbox.paypal.com');
  assert.equal(sb.webhookId, 'WH1');
});

test('paypalHealth: a boolean and the environment, never a value', () => {
  assert.deepEqual(paypalHealth({}), { configured: false, env: null });
  assert.deepEqual(paypalHealth({ ...ON, PAYPAL_ENV: 'sandbox' }), { configured: true, env: 'sandbox' });
  assert.ok(!JSON.stringify(paypalHealth(ON)).includes('secret'));
});

test('siteUrl and payLink: https (or http on localhost), the token after #, nothing when off', () => {
  assert.equal(siteUrl({}), null);
  assert.equal(siteUrl({ SITE_URL: 'https://sunset-circuit.com/' }), 'https://sunset-circuit.com');
  assert.equal(siteUrl({ SITE_URL: 'https://suncirc.vercel.app/some/path?x=1' }), 'https://suncirc.vercel.app');
  assert.equal(siteUrl({ SITE_URL: 'http://sunset-circuit.com' }), null);
  assert.equal(siteUrl({ SITE_URL: 'http://localhost:3000' }), 'http://localhost:3000');
  assert.equal(siteUrl({ SITE_URL: 'https://user:pw@sunset-circuit.com' }), null);
  assert.equal(siteUrl({ SITE_URL: 'not a url' }), null);
  const env = { ...ON, SITE_URL: 'https://sunset-circuit.com' };
  assert.equal(payLink(TOKEN, env), `https://sunset-circuit.com/pay#${TOKEN}`);
  assert.equal(payLink(TOKEN, { SITE_URL: 'https://sunset-circuit.com' }), null, 'PayPal off, and bitcoin: no link');
  assert.equal(payLink(TOKEN, ON), null, 'no SITE_URL: no link');
  assert.equal(payLink('short', env), null);
  assert.equal(payLink(TOKEN.toUpperCase(), env), null);
});

test('money in integer cents both ways', () => {
  assert.equal(centsToValue(3000), '30.00');
  assert.equal(centsToValue(3050), '30.50');
  assert.equal(centsToValue(5), '0.05');
  assert.throws(() => centsToValue(30.5));
  assert.throws(() => centsToValue(-1));
  assert.equal(valueToCents('30.00'), 3000);
  assert.equal(valueToCents('30'), 3000);
  assert.equal(valueToCents('30.5'), 3050);
  assert.equal(valueToCents('0.05'), 5);
  assert.equal(valueToCents('-30.00'), null);
  assert.equal(valueToCents('30.001'), null);
  assert.equal(valueToCents('1e3'), null);
  assert.equal(valueToCents(null), null);
});

test('requestIdFor: the same purpose gives the same id, a UUID within PayPal\'s limit', () => {
  const a = requestIdFor('order', 'live', 'reg-1', 1);
  assert.equal(a, requestIdFor('order', 'live', 'reg-1', 1));
  assert.notEqual(a, requestIdFor('order', 'live', 'reg-1', 2));
  assert.notEqual(a, requestIdFor('order', 'sandbox', 'reg-1', 1));
  assert.notEqual(requestIdFor('capture', 'live', 'ORDER1'), requestIdFor('capture', 'live', 'ORDER2'));
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(a.length <= 108);
});

const PAYER = { name: { given_name: 'Jamie', surname: 'Paywell' }, email_address: 'jamie@personal-mail.net', payer_id: 'PAYER123', address: { address_line_1: '12 Hidden Lane' } };

test('what is kept from an order and its capture: ids, statuses, amounts, fee and times, never the payer', () => {
  const o = orderOf({
    id: '5O190127TN364715T', status: 'COMPLETED', payer: PAYER, payment_source: { paypal: { email_address: PAYER.email_address, name: PAYER.name } },
    purchase_units: [{
      custom_id: 'reg-1', amount: { currency_code: 'USD', value: '30.00' }, shipping: { address: PAYER.address },
      payments: { captures: [{
        id: '3C679366HH908993F', status: 'COMPLETED', amount: { currency_code: 'USD', value: '30.00' },
        seller_receivable_breakdown: { gross_amount: { currency_code: 'USD', value: '30.00' }, paypal_fee: { currency_code: 'USD', value: '1.17' } },
        create_time: '2026-12-10T18:04:05Z', supplementary_data: { related_ids: { order_id: '5O190127TN364715T' } },
      }] },
    }],
    links: [{ rel: 'approve', href: 'https://www.paypal.com/checkoutnow?token=5O190127TN364715T' }],
  });
  assert.deepEqual(o, {
    id: '5O190127TN364715T', status: 'COMPLETED', approveUrl: 'https://www.paypal.com/checkoutnow?token=5O190127TN364715T',
    amountCents: 3000, currency: 'USD', customId: 'reg-1',
    captures: [{ id: '3C679366HH908993F', status: 'COMPLETED', amountCents: 3000, currency: 'USD', feeCents: 117,
      createTime: '2026-12-10T18:04:05.000Z', orderId: '5O190127TN364715T', customId: null }],
  });
  assert.ok(!JSON.stringify(o).match(/Jamie|Paywell|personal-mail|PAYER123|Hidden/));
});

test('the approval link: payer-action or approve, and only https on paypal.com', () => {
  const link = (href, rel = 'payer-action') => orderOf({ id: 'A1', status: 'PAYER_ACTION_REQUIRED', links: [{ rel, href }] }).approveUrl;
  assert.equal(link('https://www.sandbox.paypal.com/checkoutnow?token=A1'), 'https://www.sandbox.paypal.com/checkoutnow?token=A1');
  assert.equal(link('https://www.paypal.com/checkoutnow?token=A1', 'approve'), 'https://www.paypal.com/checkoutnow?token=A1');
  assert.equal(link('http://www.paypal.com/checkoutnow?token=A1'), null);
  assert.equal(link('https://paypal.com.evil.example/checkoutnow'), null);
  assert.equal(link('https://evilpaypal.com/x'), null);
  assert.equal(link('javascript:alert(1)'), null);
  assert.equal(link('https://www.paypal.com/x', 'self'), null);
});

test('a refund: its amount, the running total and the capture it belongs to', () => {
  const r = refundOf({
    id: '1JU08902781691411', status: 'COMPLETED', amount: { currency_code: 'USD', value: '10.00' },
    seller_payable_breakdown: { total_refunded_amount: { currency_code: 'USD', value: '10.00' } },
    links: [{ rel: 'up', href: 'https://api.paypal.com/v2/payments/captures/3C679366HH908993F', method: 'GET' }],
    payer: PAYER,
  });
  assert.deepEqual(r, { id: '1JU08902781691411', status: 'COMPLETED', amountCents: 1000, currency: 'USD', totalRefundedCents: 1000, captureId: '3C679366HH908993F' });
  assert.equal(linkedId([{ rel: 'up', href: 'https://x/v2/checkout/orders/ABC/' }], 'up', 'orders'), 'ABC');
  assert.equal(linkedId([{ rel: 'up', href: 'https://x/v2/checkout/orders/../../x' }], 'up', 'orders'), null);
  assert.equal(captureOf({ id: 'lower-case', status: 'COMPLETED' }).id, null);
});

test('the client: one token for many calls, a fresh one once on a 401, and logs with codes only', async () => {
  const calls = [];
  const lines = [];
  let tokens = 0;
  let reject = 1;
  const fetch = async (url, init) => {
    const u = new URL(url);
    calls.push([init.method, u.pathname, init.headers.authorization, init.headers['paypal-request-id'] || null]);
    if (u.pathname === '/v1/oauth2/token') {
      tokens++;
      assert.equal(init.headers.authorization, `Basic ${Buffer.from('id:secret-value').toString('base64')}`);
      assert.equal(init.body, 'grant_type=client_credentials');
      return new Response(JSON.stringify({ access_token: `TOKEN${tokens}`, expires_in: 32400 }), { status: 200 });
    }
    if (u.pathname.endsWith('/capture') && reject-- > 0) return new Response(JSON.stringify({ name: 'AUTHENTICATION_FAILURE' }), { status: 401 });
    if (u.pathname.endsWith('/capture')) {
      return new Response(JSON.stringify({ name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'ORDER_NOT_APPROVED', description: 'Payer Jamie has not approved' }] }), { status: 422 });
    }
    return new Response(JSON.stringify({ id: 'A1', status: 'CREATED', payer: PAYER }), { status: 200 });
  };
  const log = { warn: (...a) => lines.push(a.join(' ')), info: () => {}, error: (...a) => lines.push(a.join(' ')) };
  const c = paypalClient(paypalConfig(ON), { fetch, log, cache: new Map() });
  const g = await c.getOrder('A1');
  assert.equal(g.ok, true);
  assert.equal(g.order.id, 'A1');
  await c.getOrder('A1');
  assert.equal(tokens, 1, 'the token is reused');
  const cap = await c.captureOrder('A1', 'req-1');
  assert.equal(cap.ok, false);
  assert.equal(cap.status, 422);
  assert.equal(cap.issue, 'ORDER_NOT_APPROVED');
  assert.equal(tokens, 2, 'a 401 gets one fresh token');
  assert.deepEqual(calls.filter((x) => x[1].endsWith('/capture')).map((x) => [x[2], x[3]]), [['Bearer TOKEN1', 'req-1'], ['Bearer TOKEN2', 'req-1']]);
  assert.deepEqual(lines, ['paypal: capture 401 AUTHENTICATION_FAILURE', 'paypal: capture 422 ORDER_NOT_APPROVED']);
  const down = paypalClient(paypalConfig(ON), { fetch: async () => { throw new TypeError('fetch failed'); }, log, cache: new Map() });
  const d = await down.getOrder('A1');
  assert.deepEqual([d.ok, d.status, d.issue], [false, 0, 'network_error']);
  for (const line of lines) assert.ok(!/secret|TOKEN\d|Jamie/.test(line), line);
});
