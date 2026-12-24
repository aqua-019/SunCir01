// Bitcoin's interface (step 51, lib/bitcoin/index.js), the numbers (public/shared/bitcoin.js) and the stand-in service of
// scripts/fakes.mjs: the settings, a notification's hash, every status, and cents to satoshis in whole numbers. The pay
// routes are in test/bitcoin-routes.test.js, the database's part in test/db/bitcoin.test.js.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { bitcoinConfig, bitcoinHealth, bitcoinClient, useStandIn, noticeId, noticeHash, invoiceOf, STATUS_OF, HOLD_MINUTES } from '../lib/bitcoin/index.js';
import { satsFor, centsFor, rateOf, grouped, btc, dollars, fours } from '../public/shared/bitcoin.js';
import { createFakes, settingValues, BITCOIN_RATE_CENTS } from '../scripts/fakes.mjs';

const SITE = 'https://suncirc-git-step-51.vercel.app';
const KEY = 'fake-opennode-key';
const ON = { OPENNODE_API_KEY: KEY, OPENNODE_ENV: 'dev' };
afterEach(() => useStandIn(null));

function world(setup = true) {
  const env = settingValues('bitcoin', SITE, setup);
  const fakes = createFakes({ env, siteOrigin: () => SITE });
  useStandIn(fakes.bitcoinStandIn);
  const config = bitcoinConfig(env);
  return { env, fakes, config, client: bitcoinClient(config) };
}
const asked = () => ({ invoiceId: randomUUID(), amountCents: 4000, minutes: HOLD_MINUTES, callbackUrl: `${SITE}/api/pay/bitcoin/webhook` });

test('the settings: off without a key, an environment or an adapter, and off the wrong way round', () => {
  assert.equal(bitcoinConfig(ON).configured, false, 'no adapter: off, whatever the settings say');
  assert.equal(bitcoinClient(bitcoinConfig(ON)), null);
  world();
  assert.equal(bitcoinConfig(ON).configured, true);
  assert.equal(bitcoinConfig(ON).env, 'dev');
  for (const env of [{}, { ...ON, OPENNODE_API_KEY: ' ' }, { ...ON, OPENNODE_ENV: '' }, { ...ON, OPENNODE_ENV: 'test' }]) {
    assert.equal(bitcoinConfig(env).configured, false);
    assert.equal(bitcoinConfig(env).env, null);
  }
  const at = (mode, place) => bitcoinConfig({ ...ON, OPENNODE_ENV: mode, VERCEL_ENV: place });
  for (const [mode, place, on] of [['dev', 'preview', true], ['live', 'production', true], ['dev', 'production', false], ['live', 'preview', false], ['dev', 'development', true]]) {
    assert.equal(at(mode, place).configured, on, `${mode} in ${place}`);
    assert.equal(at(mode, place).wrong, !on);
  }
});

test('what becomes of the bitcoin: kept unless the setting says dollars', () => {
  world();
  assert.equal(bitcoinConfig(ON).settle, 'bitcoin');
  assert.equal(bitcoinConfig({ ...ON, BITCOIN_SETTLE: 'Dollars' }).settle, 'dollars');
  assert.equal(bitcoinConfig({ ...ON, BITCOIN_SETTLE: 'euros' }).settle, 'bitcoin');
});

test('health says whether it is on and where, never a value', () => {
  world();
  assert.deepEqual(bitcoinHealth(ON), { configured: true, env: 'dev' });
  assert.deepEqual(bitcoinHealth({}), { configured: false, env: null });
});

test('a notification: the hash proves the id, and nothing else in it is read', () => {
  const id = randomUUID();
  const hash = createHmac('sha256', KEY).update(id).digest('hex');
  const form = (o) => new URLSearchParams(o).toString();
  assert.equal(noticeHash(KEY, id), hash);
  assert.equal(noticeId(form({ id, status: 'paid', hashed_order: hash }), KEY), id);
  assert.equal(noticeId(form({ id, status: 'anything', hashed_order: hash.toUpperCase() }), KEY), id);
  for (const [why, body] of [
    ['another id', form({ id: randomUUID(), hashed_order: hash })],
    ['another key', form({ id, hashed_order: noticeHash('another', id) })],
    ['no hash', form({ id, status: 'paid' })],
    ['a short hash', form({ id, hashed_order: hash.slice(0, 62) })],
    ['not hex', form({ id, hashed_order: 'z'.repeat(64) })],
    ['no id', form({ hashed_order: noticeHash(KEY, '') })],
    ['an id of another shape', form({ id: '../../x', hashed_order: noticeHash(KEY, '../../x') })],
    ['JSON', JSON.stringify({ id, hashed_order: hash })],
    ['nothing', ''],
  ]) assert.equal(noticeId(body, KEY), null, why);
  assert.equal(noticeId(form({ id, hashed_order: createHmac('sha256', 'x').update(id).digest('hex') }), ''), null, 'no key');
});

test('every status of the service has our word, and a word we do not know has none', () => {
  const id = randomUUID();
  const said = (status, more) => invoiceOf({ id, status, ...more });
  assert.deepEqual(Object.keys(STATUS_OF).map((s) => said(s, { missingSats: 1 }).status), ['waiting', 'seen', 'underpaid', 'paid', 'expired', 'failed', 'refunded']);
  assert.equal(said('constructor').status, null);
  assert.equal(said('settled').status, null);
  assert.equal(said('underpaid').status, null, 'too little, by how much is not said: not believed');
  assert.equal(said('underpaid', { missingSats: 15000 }).missingSats, 15000);
  assert.equal(said('paid', { missingSats: 15000 }).missingSats, null, 'only what is missing now');
});

test('an invoice: only what is known, whole and in shape is let through', () => {
  const i = invoiceOf({
    id: 'charge-0001', orderId: randomUUID(), status: 'unpaid', amountSats: 40000.5, network: 'carrier', expiresAt: 'soon', paidAt: 12,
    lightning: 'lnbc1"><script>', address: 'bc1 q', customerEmail: 'a@example.com', payer: 'Ana',
  });
  assert.deepEqual(Object.keys(i).sort(), ['address', 'amountSats', 'expiresAt', 'id', 'invoiceId', 'lightning', 'missingSats', 'network', 'paidAt', 'status']);
  for (const k of ['amountSats', 'network', 'expiresAt', 'paidAt', 'lightning', 'address']) assert.equal(i[k], null, k);
  assert.equal(invoiceOf({ id: 'x' }), null);
  assert.equal(invoiceOf(null), null);
});

test('cents and satoshis: whole numbers only, both ways', () => {
  assert.equal(satsFor(4000, 10_000_000), 40000);
  assert.equal(satsFor(4000, 9_501_234), 42100, 'rounded up: 42099.82');
  assert.equal(satsFor(1, 10_000_000), 10);
  assert.equal(satsFor(0, 10_000_000), 0);
  assert.equal(satsFor(90_000_000, 3), 3_000_000_000_000_000, 'exact at the largest amounts');
  assert.equal(centsFor(15000, { cents: 4000, sats: 40000 }), 1500);
  assert.equal(centsFor(42099, { cents: 4000, sats: 42100 }), 3999, 'rounded down');
  assert.equal(rateOf(4000, 40000), 100000);
  assert.equal(rateOf(4000, 42100), 95011);
  for (const cents of [1, 99, 3000, 4050, 12345]) {
    for (const rate of [6_543_210, 9_999_999, 12_345_678]) {
      const sats = satsFor(cents, rate);
      assert.ok(Number.isSafeInteger(sats));
      assert.ok(BigInt(sats) * BigInt(rate) >= BigInt(cents) * 100000000n && BigInt(sats - 1) * BigInt(rate) < BigInt(cents) * 100000000n);
    }
  }
  for (const bad of [40.5, -1, '4000', null, NaN, 2 ** 53]) assert.throws(() => satsFor(bad, 10_000_000), RangeError, String(bad));
  assert.throws(() => satsFor(4000, 0), RangeError);
  assert.throws(() => satsFor(100_000_000, 10_000_000), RangeError, 'too large to be exact');
});

test('how the numbers and the texts are written', () => {
  assert.deepEqual([0, 999, 1000, 42100, 1234567].map(grouped), ['0', '999', '1,000', '42,100', '1,234,567']);
  assert.deepEqual([1, 40000, 100000000, 1234567890].map(btc), ['0.00000001', '0.00040000', '1.00000000', '12.34567890']);
  assert.deepEqual([4000, 4050, 5, 123456].map(dollars), ['$40', '$40.50', '$0.05', '$1,234.56']);
  assert.deepEqual(fours('bc1qsample0142x'), ['bc1q', 'samp', 'le01', '42x']);
});

test('the stand-in makes an invoice, sent our own id and nothing about a person', async () => {
  const { client, fakes } = world();
  const a = asked(), r = await client.make(a);
  assert.equal(r.ok, true);
  assert.equal(r.invoice.status, 'waiting');
  assert.equal(r.invoice.invoiceId, a.invoiceId);
  assert.equal(r.invoice.amountSats, satsFor(4000, BITCOIN_RATE_CENTS));
  assert.ok(r.invoice.lightning && r.invoice.address);
  const [c] = fakes.snapshot().bitcoin.charges;
  assert.deepEqual(c.asked, ['amountCents', 'callbackUrl', 'invoiceId', 'minutes']);
  assert.equal(c.minutes, 15);
  assert.deepEqual((await client.read(r.invoice.id)).invoice, r.invoice);
  assert.equal((await client.read(randomUUID())).status, 404);
});

test('the stand-in pays, pays too little, pays late and expires; its notification comes first, last, twice or never', async () => {
  const { client, fakes } = world();
  const start = async () => (await client.make(asked())).invoice.id;
  const now = async (id) => (await client.read(id)).invoice;

  let id = await start(), r = fakes.pay({ id });
  assert.deepEqual(r.notices.map((n) => client.notice(n)), [id], 'last: it has happened, and here is word of it');
  assert.deepEqual([(await now(id)).status, (await now(id)).network], ['paid', 'lightning']);

  id = await start(); fakes.pay({ id, how: 'seen' });
  assert.deepEqual([(await now(id)).status, (await now(id)).network], ['seen', 'onchain']);
  fakes.pay({ id });
  assert.deepEqual([(await now(id)).status, (await now(id)).network], ['paid', 'onchain']);

  id = await start(); fakes.pay({ id, how: 'short', cents: 2500 });
  assert.deepEqual([(await now(id)).status, (await now(id)).missingSats, Boolean((await now(id)).address)], ['underpaid', 15000, true]);
  id = await start(); fakes.pay({ id, how: 'short', cents: 2500, rest: false });
  assert.equal((await now(id)).address, null, 'no way to send the rest');

  id = await start(); fakes.pay({ id, how: 'expire' });
  assert.equal((await now(id)).status, 'expired');
  fakes.pay({ id, how: 'late' });
  assert.equal((await now(id)).status, 'paid');

  id = await start(); r = fakes.pay({ id, notify: 'first' });
  assert.equal(client.notice(r.notices[0]), id);
  assert.equal((await now(id)).status, 'waiting', 'first: word of it comes before a read shows it');
  assert.equal((await now(id)).status, 'paid');

  assert.equal(fakes.pay({ id: await start(), notify: 'twice' }).notices.length, 2);
  assert.equal(fakes.pay({ id: await start(), notify: 'never' }).notices.length, 0);
});

test('the service not answering, and a key it refuses', async () => {
  const { client, fakes } = world();
  assert.deepEqual(await client.check(), { ok: true, refused: false });
  fakes.state.bitcoin.down = true;
  assert.deepEqual(await client.make(asked()), { ok: false, status: 0, issue: 'network_error', invoice: null });
  assert.deepEqual(await client.check(), { ok: false, refused: false });
  const no = world('refused').client;
  assert.deepEqual(await no.check(), { ok: false, refused: true });
  assert.equal((await no.make(asked())).status, 401);
});
