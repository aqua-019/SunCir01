// OpenNode's adapter (step 51), against the answers its documentation gives as examples (read on December 24, 2026): what it
// is asked, what is taken from each answer, and what is never logged. No test here reaches a network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { openNode, HOSTS } from '../lib/bitcoin/opennode.js';
import { bitcoinConfig, WATCH_MINUTES, HOLD_MINUTES } from '../lib/bitcoin/index.js';

const KEY = 'on-key-1f2e3d4c', OURS = '3f9a4c1e-2f0b-4d5c-8a77-90b1c2d3e4f5', ID = '6eb4caec-456e-4531-a87a-320ca919a99d';
const PAYREQ = 'lntb193620n1p3sgfyrpp5vsy5xumnky24rvt3aty94d4srrwy2rhp94yqzwu6er5x9eymh2zsdqawdsk6urvv40kgetnvdexjur5d9hkucqzpgxqzjhsp5uvmlp5xkteze6qmty';
const ADDRESS = '2NAyVsR6N8opLW9na23yBhkWqizEmwDVwvm';
const ASKED = { invoiceId: OURS, amountCents: 1250, minutes: WATCH_MINUTES, callbackUrl: 'https://site.test/api/pay/bitcoin/webhook' };

// docs/creating-a-charge, with our id and amount.
const made = (o = {}) => ({ data: {
  id: ID, description: 'x', desc_hash: false, created_at: 1661215876, status: 'unpaid', amount: 19362, callback_url: ASKED.callbackUrl, success_url: null,
  hosted_checkout_url: `https://checkout.opennode.com/${ID}`, order_id: OURS, currency: 'USD', source_fiat_value: 12.5, fiat_value: 12.5, auto_settle: false,
  notif_email: null, address: ADDRESS, metadata: { name: 'nakamoto', email: 'sample@sample.com' }, chain_invoice: { address: ADDRESS }, uri: `bitcoin:${ADDRESS}`,
  ttl: 1440, lightning_invoice: { expires_at: 1661216474, payreq: PAYREQ }, ...o,
} });
// reference/charge-info.
const charge = (o = {}) => ({ data: {
  id: ID, description: 'x', price: 150077, status: 'unpaid', created_at: '2026-02-05T15:41:55.423Z', expires_at: '2026-02-06T15:41:55.423Z', fee: 1500,
  currency: 'USD', order_id: OURS, onchain: [], lightning: { id: '27733897-92bd-4dd5-a6c5-cb8d98ef707a', status: 'pending', price: 150077, payreq: PAYREQ,
    expires_at: '2026-02-05T15:51:54.478Z', settled_at: null },
  metadata: {}, address: ADDRESS, missing_amt: 150077, settled_at: null, payment_method: null, ttl: 1440, ...o,
} });

function world(answer, { settle = '', env = 'dev' } = {}) {
  const calls = [], log = [];
  const keep = (...a) => log.push(a.join(' '));
  const fetch = async (url, init) => {
    calls.push({ url, ...init, body: init.body ? JSON.parse(init.body) : null });
    const a = typeof answer === 'function' ? answer(calls.length) : answer;
    if (a instanceof Error) throw a;
    return new Response(typeof a[1] === 'string' ? a[1] : JSON.stringify(a[1]), { status: a[0] });
  };
  const config = bitcoinConfig({ OPENNODE_API_KEY: KEY, OPENNODE_ENV: env, BITCOIN_SETTLE: settle });
  return { calls, log, client: openNode(config, { fetch, log: { info: keep, warn: keep, error: keep } }) };
}

test('make: dollars, our id, a day to look for it, and nothing about a person', async () => {
  const w = world([201, made()]);
  const r = await w.client.make(ASKED);
  const { url, method, headers, body, redirect } = w.calls[0];
  assert.deepEqual([url, method, headers.authorization, redirect], ['https://dev-api.opennode.com/v1/charges', 'POST', KEY, 'error']);
  assert.deepEqual(body, { amount: 12.5, currency: 'USD', order_id: OURS, callback_url: ASKED.callbackUrl, ttl: 1440, auto_settle: false, description: 'Sunset Circuit sign-up' });
  assert.ok(HOLD_MINUTES < WATCH_MINUTES);
  assert.deepEqual(r, { ok: true, status: 201, issue: null, invoice: {
    id: ID, status: 'waiting', invoiceId: OURS, amountSats: 19362, missingSats: null, network: null, expiresAt: '2022-08-24T00:51:16.000Z', paidAt: null,
    lightning: PAYREQ, lightningUntil: '2022-08-23T01:01:14.000Z', address: ADDRESS } });
  assert.deepEqual(w.log, []);
});

test('the live host for live, and dollars when the setting says so', async () => {
  const w = world([201, made()], { env: 'live', settle: 'dollars' });
  await w.client.make(ASKED);
  assert.equal(w.calls[0].url, `${HOSTS.live}/v1/charges`);
  assert.equal(HOSTS.live, 'https://api.opennode.com');
  assert.equal(w.calls[0].body.auto_settle, true);
});

test('make: an answer for another amount, currency or invoice is no invoice', async () => {
  for (const o of [{ source_fiat_value: 12 }, { currency: 'BTC' }, { order_id: null }, { id: null }]) {
    const w = world([201, made(o)]);
    assert.deepEqual(await w.client.make(ASKED), { ok: false, status: 502, issue: 'bad_answer', invoice: null }, JSON.stringify(o));
  }
});

test('read: every status, on both networks', async () => {
  const read = async (o) => { const w = world([200, charge(o)]); const r = await w.client.read(ID); assert.equal(w.calls[0].url, `${HOSTS.dev}/v2/charge/${ID}`); assert.equal(w.calls[0].method, undefined); return r.invoice; };
  const pick = (i) => [i.status, i.network, i.amountSats, i.missingSats, i.paidAt];
  const first = await read();
  assert.deepEqual(pick(first), ['waiting', null, 150077, null, null], 'what is missing means something only once some of it came');
  assert.deepEqual([first.lightning, first.lightningUntil, first.address, first.expiresAt], [PAYREQ, '2026-02-05T15:51:54.478Z', ADDRESS, '2026-02-06T15:41:55.423Z']);
  assert.deepEqual(pick(await read({ status: 'processing' })), ['seen', 'onchain', 150077, null, null]);
  assert.deepEqual(pick(await read({ status: 'underpaid', missing_amt: 125366 })), ['underpaid', 'onchain', 150077, 125366, null]);
  assert.deepEqual(pick(await read({ status: 'paid', payment_method: 'lightning', settled_at: '2026-02-05T15:43:00.000Z' })), ['paid', 'lightning', 150077, null, '2026-02-05T15:43:00.000Z']);
  assert.deepEqual(pick(await read({ status: 'paid', payment_method: 'onchain', settled_at: '2026-02-05T16:00:00.000Z' })), ['paid', 'onchain', 150077, null, '2026-02-05T16:00:00.000Z']);
  for (const [theirs, ours] of [['expired', 'expired'], ['failed', 'failed'], ['refunded', 'refunded'], ['something_new', null]]) assert.equal((await read({ status: theirs })).status, ours);
  assert.equal((await read({ lightning: null })).lightning, null, 'a charge with no Lightning invoice');
});

test('read: an id it does not know, another charge in the answer, and an id that is not one', async () => {
  assert.equal((await world([400, { success: false, message: 'Invalid ID' }]).client.read(ID)).status, 404);
  assert.equal((await world([400, { success: false, message: 'Something else' }]).client.read(ID)).status, 400, 'any other refusal says nothing about the charge');
  assert.equal((await world([404, { success: false, message: 'x' }]).client.read(ID)).status, 404);
  assert.equal((await world([200, charge({ id: 'another-charge-1' })]).client.read(ID)).ok, false);
  const w = world([200, charge()]);
  assert.equal((await w.client.read('../account/balance')).status, 404);
  assert.equal(w.calls.length, 0);
});

test('a notification: its hash as their documentation makes it', () => {
  const { client } = world([200, charge()]);
  const hashed_order = createHmac('sha256', KEY).update(ID).digest('hex');
  const form = (o) => new URLSearchParams({ id: ID, status: 'paid', order_id: OURS, price: '150077', ...o }).toString();
  assert.equal(client.notice(form({ hashed_order })), ID);
  assert.equal(client.notice(form({ hashed_order: hashed_order.replace(/^./, (c) => (c === 'a' ? 'b' : 'a')) })), null);
  assert.equal(client.notice(form()), null);
});

test('check: a key that may ask is taken, one that may not is refused, and silence is neither', async () => {
  const check = (a) => world(a).client.check();
  assert.deepEqual(await check([400, { success: false, message: 'Invalid ID' }]), { ok: true, refused: false });
  for (const s of [401, 403, 400]) assert.deepEqual(await check([s, { success: false, message: 'Not authorized' }]), { ok: false, refused: true }, String(s));
  for (const a of [[500, 'oops'], [429, {}], new TypeError('fetch failed')]) assert.deepEqual(await check(a), { ok: false, refused: false });
});

test('it never throws, and logs codes alone', async () => {
  const slow = Object.assign(new Error('x'), { name: 'TimeoutError' });
  const secret = { success: false, message: `${KEY} ${ID} ${ADDRESS} ${PAYREQ}` };
  for (const [a, issue] of [[slow, 'timeout'], [new TypeError(KEY), 'network_error'], [[401, secret], 'http_401'], [[500, `<html>${ADDRESS}`], 'http_500'], [[200, 'not json'], 'bad_answer'], [[200, { data: null }], 'bad_answer']]) {
    const w = world(a);
    for (const r of [await w.client.make(ASKED), await w.client.read(ID)]) { assert.equal(r.ok, false); assert.equal(r.issue, issue); assert.equal(r.invoice, null); }
    assert.equal(w.log.length, 2);
    for (const line of w.log) assert.match(line, /^bitcoin: (make|read)( \d{3})? [a-z_0-9]+$/);
  }
});
