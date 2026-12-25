// The pay page's Bitcoin routes (step 51, lib/pay/bitcoin.js) with the stand-in service of scripts/fakes.mjs and a store in
// memory that follows 0021_bitcoin_invoices.sql as far as these need (the rules themselves are tested on Postgres, in
// test/db/bitcoin.test.js). What is sent, what is answered, what is believed, and that nothing private is ever logged.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handlePay } from '../lib/pay/router.js';
import { bitcoinClient, useStandIn, noticeHash } from '../lib/bitcoin/index.js';
import { createFakes, settingValues } from '../scripts/fakes.mjs';

const SITE = 'https://suncirc-git-step-51.vercel.app';
afterEach(() => useStandIn(null));

function world({ setup = true, total = 4000, dbMissing = false } = {}) {
  const env = setup ? settingValues('bitcoin', SITE, setup) : {};
  const fakes = createFakes({ env, siteOrigin: () => SITE });
  useStandIn(fakes.bitcoinStandIn);
  const w = { env, fakes, logs: [], now: Date.now(), calls: [], invoices: [], reg: { id: randomUUID(), token: 'ab'.repeat(32), code: 'SC-ABCD-EFGH-JKMN', status: 'unpaid', ref: null, total } };
  const { reg } = w;
  const info = () => ({ event: { name: 'December Circuit', event_date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00' }, adults: 1, youth: 1, total_cents: reg.total, status: reg.status, paid_online: false, pending: false, event_over: false });
  const json = (i) => (i ? { ...i, paid_this: reg.ref === i.service_id } : null);
  const gone = () => { if (dbMissing) throw Object.assign(new Error('no such function'), { code: 'PGRST202' }); };
  const open = (i) => ['waiting', 'seen', 'underpaid'].includes(i.status);
  w.store = {
    info: async (token) => (token === reg.token ? info() : null),
    sunsetOf: async () => null,
    bitcoinSignup: async (a) => {
      gone();
      w.calls.push(['signup', a]);
      if ((a.token ?? reg.token) !== reg.token) throw Object.assign(new Error('x'), { code: 'P0001', message: 'pay_not_found' });
      const i = w.invoices.find((x) => x.service_id === reg.ref) || w.invoices.find(open) || w.invoices.at(-1);
      return { registration_id: reg.id, payable: reg.status === 'unpaid', reason: reg.status === 'unpaid' ? null : 'not_unpaid', info: info(), amount_cents: reg.total, pass_code: reg.code, invoice: json(i), next_attempt: w.invoices.length + 1 };
    },
    bitcoinInvoiceMade: async (a) => {
      w.calls.push(['made', a]);
      const payable = reg.status === 'unpaid';
      for (const i of w.invoices) if (i.status === 'waiting') i.status = 'closed';
      const i = { id: a.id, number: 142 + w.invoices.length, service_id: a.serviceId, environment: a.env, attempt: a.attempt, status: payable ? 'waiting' : 'closed', amount_cents: a.amountCents, amount_sats: a.amountSats, missing_sats: null, network: null, expires_at: a.expiresAt, paid_at: null, flag: null };
      w.invoices.push(i);
      return { payable, info: info(), invoice: json(i) };
    },
    bitcoinChange: async (a) => {
      gone();
      w.calls.push(['change', a]);
      const i = w.invoices.find((x) => x.service_id === a.serviceId && x.id === a.invoiceId && x.environment === a.env);
      if (!i) return { changed: false, outcome: 'not_ours' };
      if (i.status === 'paid' || (i.status === a.status && i.missing_sats === a.missingSats) || (a.status === 'expired' && i.status !== 'waiting')) return { changed: false, outcome: 'no_change', invoice: json(i), info: info() };
      Object.assign(i, { status: a.status, missing_sats: a.missingSats, network: a.network ?? i.network });
      if (a.status === 'paid') {
        i.paid_at = a.paidAt;
        if (reg.status === 'unpaid') Object.assign(reg, { status: 'paid', ref: i.service_id }); else i.flag = 'already_paid';
      }
      return { changed: true, outcome: i.flag ? 'flagged' : a.status, flag: i.flag, invoice: json(i), info: info() };
    },
  };
  const line = (level) => (...a) => w.logs.push(`${level} ${a.map(String).join(' ')}`);
  const deps = { store: w.store, paypal: () => null, bitcoin: (c) => bitcoinClient(c), limit: async (_, name) => { w.limited = name; return { ok: true }; }, env, now: () => w.now, log: { info: line('info'), warn: line('warn'), error: line('error') } };
  w.post = async (route, body, headers = {}) => {
    const r = await handlePay(new Request(`${SITE}/api/pay/${route}`, { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }), deps);
    return { status: r.status, body: await r.json() };
  };
  w.notice = async (body) => {
    const r = await handlePay(new Request(`${SITE}/api/pay/bitcoin/webhook`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body }), deps);
    return { status: r.status, body: await r.json() };
  };
  w.start = () => w.post('bitcoin/start', { token: reg.token });
  w.status = (have) => w.post('bitcoin/status', { token: reg.token, have });
  w.charge = () => [...fakes.state.bitcoin.charges.values()].at(-1);
  return w;
}
const FIELDS = ['amount_cents', 'amount_sats', 'at', 'codes', 'flag', 'hold_s', 'left_s', 'lightning_out', 'missing_cents', 'missing_sats', 'network', 'number', 'paid_at', 'pass_code', 'status', 'test'];

test('start makes one invoice for what the sign-up owes, and tells the service nothing about the person', async () => {
  const w = world();
  const r = await w.start();
  assert.equal(r.status, 200);
  const i = r.body.invoice;
  assert.deepEqual(Object.keys(i).sort(), FIELDS);
  assert.deepEqual([i.number, i.status, i.amount_cents, i.amount_sats, i.hold_s, i.left_s, i.test, i.pass_code], ['SC-0142', 'waiting', 4000, 40000, 900, 900, true, null]);
  const c = w.charge();
  assert.deepEqual(c.asked, ['amountCents', 'callbackUrl', 'invoiceId', 'minutes']);
  assert.equal(c.orderId, w.invoices[0].id);
  assert.equal(c.callbackUrl, `${SITE}/api/pay/bitcoin/webhook`);
  assert.deepEqual([i.codes.lightning.link, i.codes.onchain.link], [`lightning:${c.lightning}`, `bitcoin:${c.address}?amount=0.00040000`]);
  const kept = JSON.stringify(w.calls);
  for (const text of [c.lightning, c.address]) assert.ok(!kept.includes(text), 'the database is given neither text');
  assert.equal(w.limited, 'pay_start');
  for (const k of ['lightning', 'onchain']) assert.deepEqual(Object.keys(i.codes[k]).sort(), ['link', 'svg', 'text']);
  // A second press goes on with the same one.
  assert.equal((await w.start()).body.invoice.number, 'SC-0142');
  assert.equal(w.fakes.state.bitcoin.charges.size, 1);
});

// Step 52: read as someone trying to cheat it.
test('an amount the browser sends is not read: the invoice is for what the sign-up owes, in cents and in satoshis', async () => {
  const w = world();
  const cheap = { token: w.reg.token, amount: 1, amount_cents: 1, amount_sats: 1, total_cents: 1, settle: 'dollars', status: 'paid' };
  const { invoice } = (await w.post('bitcoin/start', cheap)).body;
  assert.deepEqual([invoice.amount_cents, invoice.amount_sats, invoice.status], [4000, 40000, 'waiting']);
  assert.equal(w.charge().amountCents, 4000, 'and that is what the service was asked for');
  assert.equal((await w.post('bitcoin/status', cheap)).body.invoice.status, 'waiting');
  assert.equal(w.reg.status, 'unpaid');
});

test('a Lightning invoice that ends before the price does: the code goes, on-chain stays, and one press makes another', async () => {
  const w = world();
  const first = (await w.start()).body.invoice;
  assert.equal(first.lightning_out, false);
  w.fakes.pay({ how: 'dark' });
  const s = (await w.status(first.at)).body.invoice;
  assert.deepEqual([s.status, s.lightning_out, Object.keys(s.codes), s.number], ['waiting', true, ['onchain'], 'SC-0142']);
  const again = (await w.status(s.at)).body.invoice;
  assert.deepEqual([again.lightning_out, 'codes' in again], [true, false]);
  w.fakes.state.bitcoin.down = true;
  const lost = (await w.status(s.at)).body.invoice;
  assert.deepEqual([lost.at, lost.lightning_out], [s.at, true], 'an answer that did not come changes nothing on the page');
  w.fakes.state.bitcoin.down = false;
  const next = (await w.start()).body.invoice;
  assert.deepEqual([next.number, next.lightning_out, w.fakes.state.bitcoin.charges.size], ['SC-0143', false, 2]);
  assert.ok(next.codes.lightning);
  // The service gives another of its own: the code is changed for it, and nothing else.
  const c = w.charge();
  Object.assign(c, { lightning: c.lightning + 'q', lightningUntil: new Date(Date.parse(c.lightningUntil) + 600_000).toISOString() });
  const other = (await w.status(next.at)).body.invoice;
  assert.deepEqual([other.number, other.codes.lightning.text], ['SC-0143', c.lightning]);
});

test('bitcoin that comes just after the price ran out is found by the page, and a new code is not made for it', async () => {
  const w = world();
  const first = (await w.start()).body.invoice;
  w.now += 16 * 60_000;
  assert.equal((await w.status(first.at)).body.invoice.status, 'expired');
  w.fakes.state.bitcoin.down = true;
  assert.equal((await w.start()).status, 502, 'not known whether it came: no second code');
  w.fakes.state.bitcoin.down = false;
  w.fakes.pay({ how: 'seen', notify: 'never' });
  const s = (await w.start()).body.invoice;
  assert.deepEqual([s.number, s.status, w.fakes.state.bitcoin.charges.size], ['SC-0142', 'seen', 1]);
  w.fakes.pay({ how: 'pay', notify: 'never' });
  assert.equal((await w.status(s.at)).body.invoice.status, 'paid');
});

test('status: every state, on both networks, and a code only when there is a new one to show', async () => {
  const w = world();
  const first = (await w.start()).body.invoice;
  let s = (await w.status(first.at)).body.invoice;
  assert.deepEqual([s.status, 'codes' in s, w.limited], ['waiting', false, 'pay_status']);
  assert.ok((await w.status('')).body.invoice.codes.lightning, 'a page that has none gets it');
  w.fakes.pay({ how: 'short', cents: 2500 });
  s = (await w.status(first.at)).body.invoice;
  assert.deepEqual([s.status, s.missing_sats, s.missing_cents, s.left_s], ['underpaid', 15000, 1500, 0]);
  assert.deepEqual(Object.keys(s.codes), ['onchain'], 'the rest goes to the address');
  assert.match(s.codes.onchain.link, /\?amount=0\.00015000$/);
  w.fakes.pay({ how: 'seen' });
  s = (await w.status(s.at)).body.invoice;
  assert.deepEqual([s.status, s.network, s.codes], ['seen', 'onchain', undefined]);
  w.fakes.pay({ how: 'pay' });
  const paid = (await w.status(s.at)).body;
  assert.deepEqual([paid.invoice.status, paid.invoice.network, paid.invoice.pass_code, paid.signup.status], ['paid', 'onchain', 'SC-ABCD-EFGH-JKMN', 'paid']);
  assert.ok(paid.invoice.paid_at);
  assert.equal((await w.start()).body.invoice.status, 'paid', 'and nothing new is made for a paid sign-up');

  const x = world();
  const at = (await x.start()).body.invoice.at;
  x.fakes.pay({ how: 'pay' });
  assert.deepEqual([(await x.status(at)).body.invoice.status, x.invoices[0].network], ['paid', 'lightning'], 'Lightning goes straight to paid');
  const y = world();
  await y.start();
  y.fakes.pay({ how: 'short', cents: 2500, rest: false });
  assert.deepEqual((await y.status('')).body.invoice.codes, {}, 'no way to send the rest');
});

test('the price runs out by our clock, and one press gets a new one', async () => {
  const w = world();
  const at = (await w.start()).body.invoice.at;
  w.now += 14 * 60_000;
  assert.equal((await w.status(at)).body.invoice.left_s, 60);
  w.now += 61_000;
  const s = (await w.status(at)).body.invoice;
  assert.deepEqual([s.status, s.left_s, s.codes], ['expired', 0, undefined]);
  const next = (await w.start()).body.invoice;
  assert.deepEqual([next.number, next.status, w.invoices.map((i) => i.status)], ['SC-0143', 'waiting', ['expired', 'waiting']]);
  // The service does not know the charge any more: it has run out too.
  w.fakes.state.bitcoin.charges.clear();
  assert.equal((await w.status(next.at)).body.invoice.status, 'expired');
});

test('paid another way meanwhile: nobody is asked for it again, and what came all the same is said to be looked at', async () => {
  const w = world();
  const at = (await w.start()).body.invoice.at;
  w.reg.status = 'paid';
  const s = await w.status(at);
  assert.deepEqual([s.body.invoice, s.body.signup.status], [null, 'paid']);
  assert.deepEqual([(await w.start()).status, (await w.start()).body.error.code], [409, 'not_payable']);
  w.fakes.pay({ how: 'pay' });
  const f = (await w.status(at)).body.invoice;
  assert.deepEqual([f.status, f.flag, f.pass_code], ['flagged', 'already_paid', null]);
});

test('a part came and the rest was paid at the door: nobody is asked for the rest', async () => {
  const w = world();
  await w.start();
  w.fakes.pay({ how: 'short', cents: 2500 });
  const at = (await w.status('')).body.invoice.at;
  w.reg.status = 'paid';
  assert.deepEqual([(await w.status(at)).body.invoice, (await w.status(at)).body.signup.status], [null, 'paid']);
  assert.equal((await w.post('info', { token: w.reg.token })).body.invoice, null);
  w.fakes.state.bitcoin.down = true;
  assert.equal((await w.status(at)).body.invoice, null, 'nor while the service cannot be asked');
});

test('a part came and the service could not be read since: no code, rather than one for the whole', async () => {
  const w = world();
  const at = (await w.start()).body.invoice.at;
  const [form] = w.fakes.pay({ how: 'short', cents: 2500 }).notices;
  await w.notice(form);
  w.fakes.state.bitcoin.down = true;
  const s = (await w.status(at)).body.invoice;
  assert.deepEqual([s.status, s.missing_cents, 'codes' in s, s.at === at], ['underpaid', 1500, false, false]);
  w.fakes.state.bitcoin.down = false;
  assert.match((await w.status('')).body.invoice.codes.onchain.link, /amount=0\.00015000$/);
});

test('a notification is a nudge: its hash proves the id, and what is believed is what the service then says', async () => {
  const w = world();
  await w.start();
  const c = w.charge();
  const lie = new URLSearchParams({ id: c.id, status: 'paid', order_id: c.orderId, hashed_order: noticeHash(c.key, c.id) }).toString();
  assert.deepEqual((await w.notice(lie)).body, { ok: true, outcome: 'no_change' });
  assert.equal(w.reg.status, 'unpaid', 'the word in it is not read');
  const [form] = w.fakes.pay({ how: 'pay' }).notices;
  assert.deepEqual((await w.notice(form)).body.outcome, 'paid');
  assert.deepEqual((await w.notice(form)).body.outcome, 'no_change', 'twice');
  assert.equal(w.reg.status, 'paid');
  for (const bad of [form.replace(/hashed_order=.{8}/, 'hashed_order=00000000'), 'id=1', '', '{"id":"x"}']) assert.equal((await w.notice(bad)).status, 400);
  const other = randomUUID();
  assert.deepEqual(await w.notice(new URLSearchParams({ id: other, hashed_order: noticeHash(c.key, other) }).toString()), { status: 200, body: { ok: true, outcome: 'not_ours' } });
  w.fakes.state.bitcoin.down = true;
  assert.equal((await w.notice(form)).status, 502, 'send it again later');
});

test('a notification that comes before the service shows the change: the next read has it', async () => {
  const w = world();
  const at = (await w.start()).body.invoice.at;
  const [form] = w.fakes.pay({ how: 'pay', notify: 'first' }).notices;
  assert.equal((await w.notice(form)).body.outcome, 'no_change');
  assert.equal((await w.status(at)).body.invoice.status, 'paid');
});

test('the service cannot be reached: nothing is taken, and a page that is open keeps what it shows', async () => {
  const w = world();
  const at = (await w.start()).body.invoice.at;
  w.fakes.state.bitcoin.down = true;
  assert.deepEqual([(await w.status(at)).status, (await w.status(at)).body.invoice.status], [200, 'waiting']);
  const s = await w.start();
  assert.deepEqual([s.status, s.body.error.code], [502, 'bitcoin_unavailable']);
  const x = world({ setup: 'refused' });
  assert.equal((await x.start()).status, 502);
  assert.equal(x.invoices.length, 0);
});

test('off without a key, and a code of its own until 0021 is applied; the rest of the page works as before', async () => {
  const off = world({ setup: false });
  assert.deepEqual([(await off.start()).status, (await off.start()).body.error.code], [503, 'bitcoin_off']);
  assert.equal((await off.notice('id=x')).body.error.code, 'not_configured');
  const i = await off.post('info', { token: off.reg.token });
  assert.deepEqual([i.status, i.body.bitcoin, i.body.invoice, i.body.signup.status, off.calls.length], [200, false, null, 'unpaid', 0]);

  const soon = world({ dbMissing: true });
  assert.deepEqual([(await soon.start()).status, (await soon.start()).body.error.code], [503, 'bitcoin_not_ready']);
  const c = await soon.fakes.bitcoinStandIn({ key: soon.env.OPENNODE_API_KEY }).make({ invoiceId: randomUUID(), amountCents: 1000, minutes: 15, callbackUrl: SITE });
  assert.equal((await soon.notice(soon.fakes.pay({ id: c.invoice.id }).notices[0])).body.error.code, 'bitcoin_not_ready');
  const j = await soon.post('info', { token: soon.reg.token });
  assert.deepEqual([j.status, j.body.bitcoin, j.body.invoice], [200, false, null]);
});

test('info: the invoice to go back to, and no other', async () => {
  const w = world();
  const info = async () => (await w.post('info', { token: w.reg.token })).body;
  assert.deepEqual([(await info()).bitcoin, (await info()).invoice], [true, null]);
  await w.start();
  const back = (await info()).invoice;
  assert.deepEqual([back.status, back.number, back.codes], ['waiting', 'SC-0142', undefined]);
  w.invoices[0].status = 'expired';
  assert.equal((await info()).invoice, null, 'one that ran out is not gone back to');
  await w.start();
  w.fakes.pay({ how: 'pay' });
  await w.status('');
  assert.deepEqual([(await info()).invoice.status, (await info()).invoice.pass_code], ['paid', 'SC-ABCD-EFGH-JKMN'], 'the receipt, whenever the link is opened');
});

test('the calls are the pay page’s own: another site, another token and another method are refused', async () => {
  const w = world();
  assert.equal((await w.post('bitcoin/start', { token: w.reg.token }, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await w.post('bitcoin/start', { token: 'short' })).status, 400);
  assert.equal((await w.post('bitcoin/status', { token: 'cd'.repeat(32) })).status, 404);
});

test('no key, invoice, address, token, pass code or id is ever logged', async () => {
  const w = world();
  const secret = [w.reg.token, w.reg.code, w.reg.id, w.env.OPENNODE_API_KEY];
  const at = (await w.start()).body.invoice.at;
  const c = w.charge();
  secret.push(c.lightning, c.address, c.id, c.orderId);
  const [form] = w.fakes.pay({ how: 'pay' }).notices;
  await w.notice('id=nothing');
  await w.notice(form);
  await w.status(at);
  w.fakes.state.bitcoin.down = true;
  await w.notice(form);
  w.store.bitcoinSignup = async () => { throw Object.assign(new Error(secret.join(' ')), { code: '57014' }); };
  assert.equal((await w.start()).status, 503);
  const said = w.logs.join('\n');
  assert.ok(w.logs.length >= 7);
  assert.match(said, /pay: POST bitcoin\/start 200/);
  assert.match(said, /pay: bitcoin notification paid/);
  for (const s of secret) assert.ok(!said.toLowerCase().includes(String(s).toLowerCase()), 'a private value in the log');
});
