// Bitcoin in the portal (step 51): the code at the door (POST bitcoin/code), "Is Bitcoin ready?" (POST bitcoin/check), and what
// a sign-up, a receipt and Payments to check say of an invoice, with the stand-in service of scripts/fakes.mjs. The screens are
// in e2e/journeys/portal-bitcoin.spec.js; the rules themselves are tested on Postgres, in test/db/bitcoin.test.js.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { RATE_LIMITS } from '../lib/ratelimit.js';
import { bitcoinClient, useStandIn } from '../lib/bitcoin/index.js';
import { bitcoinLines, bitcoinState } from '../lib/bitcoin/ready.js';
import { bitcoinReceipt, bitcoinLine, bitcoinFlagOf, linesOf } from '../lib/admin/bitcoin.js';
import { createFakes, settingValues } from '../scripts/fakes.mjs';

const SITE = 'https://suncirc-git-step-51.vercel.app', NOW = Date.parse('2026-12-20T14:00:00Z');
const KEY = 'madeupservicekey7Qk2vZ';
afterEach(() => useStandIn(null));
const codes = (lines) => Object.fromEntries(lines.map((l) => [l.part, l.code]));

test('the lines, from the settings alone: nothing, half, and each mode where it belongs', () => {
  useStandIn(createFakes({ env: {}, siteOrigin: () => SITE }).bitcoinStandIn);
  assert.deepEqual(bitcoinLines({}), [
    { part: 'key', ok: false, code: 'missing', missing: ['OPENNODE_API_KEY'] }, { part: 'mode', ok: false, code: 'missing', want: 'dev', missing: ['OPENNODE_ENV'] },
    { part: 'settle', ok: true, code: 'bitcoin' }, { part: 'service', ok: null, code: 'waiting' },
  ]);
  const mode = (OPENNODE_ENV, VERCEL_ENV) => { const l = bitcoinLines({ OPENNODE_API_KEY: KEY, OPENNODE_ENV, VERCEL_ENV }); return [l[1].ok, l[1].code, l[1].want, bitcoinState(l)]; };
  assert.deepEqual(mode('live', 'production'), [true, 'fits', 'live', 'on']);
  assert.deepEqual(mode('dev', 'preview'), [true, 'fits', 'dev', 'on']);
  assert.deepEqual(mode('dev', 'production'), [false, 'dev_on_live', 'live', 'off']);
  assert.deepEqual(mode('live', 'preview'), [false, 'live_on_preview', 'dev', 'off']);
  assert.deepEqual(mode('test', 'preview'), [false, 'unknown', 'dev', 'off']);
  assert.equal(codes(bitcoinLines({ BITCOIN_SETTLE: 'dollars' })).settle, 'dollars');
});

const ROW = {
  id: 'i1', number: 142, registration_id: 'r1', pass_code: 'SC-ABCD-EFGH-JKMN', environment: 'live', service_id: 'c1', status: 'paid', amount_cents: 4000, amount_sats: 40000,
  missing_sats: null, network: 'lightning', flag_reason: null, flagged_at: null, flag_resolved_at: null, paid_this: true, events: { slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19' },
};
test('what a receipt, a sign-up and a payment to check say', () => {
  assert.equal(bitcoinReceipt(ROW), '40,000 sats · 1 BTC = $100,000 · Lightning · invoice SC-0142');
  assert.equal(bitcoinReceipt({ ...ROW, environment: 'dev', network: null }), '40,000 sats · 1 BTC = $100,000 · invoice SC-0142 · test money');
  assert.equal(bitcoinLine(ROW), 'In bitcoin: 40,000 sats · 1 BTC = $100,000 · Lightning · invoice SC-0142.');
  assert.match(bitcoinLine({ ...ROW, status: 'seen', paid_this: false }), /^A bitcoin payment of \$40 is on its way\./);
  const short = { ...ROW, status: 'underpaid', paid_this: false, missing_sats: '15000', flag_reason: 'underpaid', flagged_at: '2026-12-19T20:00:00Z' };
  assert.equal(bitcoinLine(short), '$25 (25,000 sats) of $40 came in bitcoin, and $15 (15,000 sats) is missing. The rest can still be sent to the same code. Invoice SC-0142.');
  for (const status of ['waiting', 'expired', 'closed', 'failed']) assert.equal(bitcoinLine({ ...ROW, status, paid_this: false }), null, status);

  const f = bitcoinFlagOf(short);
  assert.deepEqual([f.service, f.reason, f.amount_cents, f.pass_code, f.removed, f.event.slug], ['bitcoin', 'underpaid', 4000, ROW.pass_code, false, 'dec19']);
  assert.match(f.text, /is missing\. Take the rest at check-in, or send back what came\.$/);
  for (const [reason, words] of [['amount_mismatch', /owes another amount now/], ['already_paid', /^Paid twice/], ['signup_removed', /after this sign-up was removed/], ['dev_real_signup', /^A test payment/], ['new_one', /needs a look/]]) {
    assert.match(bitcoinFlagOf({ ...ROW, flag_reason: reason }).text, words);
  }
  assert.equal(bitcoinFlagOf({ ...ROW, registration_id: null, events: null }).removed, true);
  // The latest invoice (first in the list) speaks, unless it has nothing to say.
  assert.match(linesOf([{ ...ROW, status: 'expired', paid_this: false }, { ...ROW, number: 141 }, { ...ROW, number: 140 }]).r1, /SC-0141\.$/);
  assert.deepEqual(linesOf([{ ...ROW, registration_id: null }]), {});
});

// ---------------------------------------------------------------- the routes

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function world({ setup = true, missing = false, signup = {} } = {}) {
  const env = { ...(setup ? settingValues('bitcoin', SITE, setup) : {}), VERCEL_ENV: 'preview' };
  const fakes = createFakes({ env, siteOrigin: () => SITE });
  useStandIn(fakes.bitcoinStandIn);
  const w = { env, fakes, lines: [], limits: [], reg: randomUUID(), invoice: null, signup: { payable: true, reason: null, ...signup }, changes: [], open: [] };
  const say = (...a) => w.lines.push(a.map(String).join(' ')), log = { info: say, warn: say, error: say };
  const shown = () => (w.invoice ? { ...w.invoice, paid_this: w.invoice.status === 'paid' } : null);
  const staff = ['owner', 'staff'].map((role) => ({ id: `s-${role}`, user_id: `u-${role}`, email: `${role}@example.com`, display_name: role, role, active: true, must_change_password: false, last_seen_at: new Date(NOW).toISOString() }));
  const deps = {
    env, log, now: () => NOW, bitcoin: (c) => bitcoinClient(c), limit: async () => ({ ok: true }),
    limitFor: async (route, subject) => { w.limits.push([route, subject]); return w.limits.length > RATE_LIMITS[route].max ? { ok: false, retryAfter: 1800 } : { ok: true }; },
    store: {
      staffByUserId: async (u) => staff.find((s) => s.user_id === u), seen: async () => {},
      bitcoinSignup: async (a) => {
        w.asked = a;
        if (missing) throw Object.assign(new Error('x'), { code: 'PGRST202' });
        if (a.registrationId !== w.reg) throw Object.assign(new Error('x'), { code: 'P0001', message: 'pay_not_found' });
        return { registration_id: w.reg, info: { status: 'unpaid', event: {} }, amount_cents: 4000, pass_code: ROW.pass_code, invoice: shown(), next_attempt: 1, ...w.signup };
      },
      bitcoinInvoiceMade: async (a) => {
        w.invoice = { id: a.id, number: 142, service_id: a.serviceId, environment: a.env, status: 'waiting', amount_cents: a.amountCents, amount_sats: a.amountSats, missing_sats: null, network: null, expires_at: a.expiresAt, paid_at: null, flag: null };
        return { payable: true, info: { status: 'unpaid', event: {} }, invoice: shown() };
      },
      bitcoinChange: async (a) => { w.changes.push(a); Object.assign(w.invoice, { status: a.status, network: a.network, missing_sats: a.missingSats, paid_at: a.paidAt }); return { changed: true, outcome: a.status, flag: null, invoice: shown(), info: { status: a.status === 'paid' ? 'paid' : 'unpaid', event: {} } }; },
      bitcoinOpen: async (at, since) => { w.openAt = at; w.openSince = since; return w.invoice ? [w.invoice] : []; },
    },
    auth: {
      config: () => ({ url: 'https://example.supabase.co', key: 'pk', missing: [] }), getUser: async (t) => ({ ok: true, user: { id: readClaims(t).sub, email: 'x@example.com' } }),
      refresh: async () => ({ ok: false, error: { kind: 'rejected', code: 'x', status: 400 } }),
    },
  };
  w.call = async (route, body = {}, as = 'staff') => {
    const token = `h.${b64({ sub: `u-${as}`, sid: 's', exp: Math.floor(NOW / 1000) + 3600 })}.sig`;
    const res = await handleAdmin(new Request(`${SITE}/api/admin?route=${route}`, {
      method: 'POST', headers: { cookie: `${ACCESS_COOKIE}=${encodeURIComponent(token)}`, origin: SITE, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }), deps);
    return { status: res.status, data: await res.json() };
  };
  w.code = (more = {}) => w.call('bitcoin/code', { registration_id: w.reg, ...more });
  w.charge = () => [...fakes.state.bitcoin.charges.values()].at(-1);
  return w;
}

test('the door’s code: staff may show one, for the sign-up’s own amount, and what a wallet does to it comes back', async () => {
  assert.deepEqual(ROUTES['POST bitcoin/code'].roles, ['owner', 'staff']);
  const w = world();
  const made = (await w.code({ make: true, amount_cents: 1 })).data.invoice;
  assert.deepEqual([made.status, made.amount_cents, made.number, Object.keys(made.codes)], ['waiting', 4000, 'SC-0142', ['lightning', 'onchain']]);
  assert.deepEqual([w.asked.token ?? null, w.asked.registrationId], [null, w.reg], 'found by its id, never by its pay token');
  assert.equal(w.charge().callbackUrl, `${SITE}/api/pay/bitcoin/webhook`);
  assert.equal((await w.code({ have: made.at })).data.invoice.codes, undefined, 'nothing new, no code again');
  w.fakes.pay({ how: 'pay' });
  const paid = (await w.code({ have: made.at })).data.invoice;
  assert.deepEqual([paid.status, paid.network, w.changes.at(-1).source], ['paid', 'lightning', 'team']);
  const said = w.lines.join('\n');
  for (const text of [w.charge().lightning, w.charge().address, w.reg, w.env.OPENNODE_API_KEY, w.charge().id]) assert.ok(!said.includes(text), 'never logged');
});

test('no code when there is nothing to pay, no key, no service, no table or no such sign-up', async () => {
  let r = await world({ signup: { payable: false, reason: 'event_over' } }).code({ make: true });
  assert.deepEqual([r.status, r.data.error.code], [409, 'not_payable']);
  assert.match(r.data.error.message, /event is over/);
  assert.equal((await world({ signup: { payable: false, reason: 'not_unpaid' } }).code()).data.invoice, null, 'and only asked, that is no error');
  r = await world({ setup: false }).code({ make: true });
  assert.deepEqual([r.status, r.data.error.code], [503, 'bitcoin_off']);
  r = await world({ missing: true }).code({ make: true });
  assert.deepEqual([r.status, r.data.error.code], [503, 'bitcoin_not_ready']);
  const w = world();
  w.fakes.state.bitcoin.down = true;
  assert.equal((await w.code({ make: true })).status, 502);
  for (const id of ['', 'nope', randomUUID()]) assert.ok([400, 404].includes((await w.call('bitcoin/code', { registration_id: id, make: true })).status), id);
});

test('Check now: owners only, six an hour, and a payment whose notification was lost is caught up', async () => {
  assert.deepEqual([ROUTES['POST bitcoin/check'].roles, RATE_LIMITS.bitcoin_check], [['owner'], { max: 6, windowSeconds: 3600 }]);
  const w = world();
  assert.equal((await w.call('bitcoin/check')).status, 403);
  await w.code({ make: true });
  let r = await w.call('bitcoin/check', {}, 'owner');
  assert.deepEqual([r.data.state, codes(r.data.lines), r.data.caught, w.openAt], ['ready', { key: 'accepted', mode: 'fits', settle: 'bitcoin', service: 'answers' }, 0, 'dev']);
  assert.equal(w.openSince, new Date(NOW - 86_400_000).toISOString(), 'for as long as the service looks for a payment');
  for (const how of [{ how: 'short', cents: 2500 }, { how: 'short', cents: 3000 }, { how: 'pay' }]) {
    w.fakes.pay(how);
    assert.equal((await w.call('bitcoin/check', {}, 'owner')).data.caught, 1, 'a second part is news too');
  }
  assert.deepEqual(w.changes.map((c) => [c.status, c.missingSats]), [['underpaid', 15000], ['underpaid', 10000], ['paid', null]]);
  assert.equal((await w.call('bitcoin/check', {}, 'owner')).data.caught, 0, 'and nothing twice');
  w.fakes.state.bitcoin.down = true;
  r = await w.call('bitcoin/check', {}, 'owner');
  assert.deepEqual([r.data.state, codes(r.data.lines).service], ['off', 'silent']);
  assert.ok(!JSON.stringify(r.data).includes(w.env.OPENNODE_API_KEY));
  assert.equal((await w.call('bitcoin/check', {}, 'owner')).status, 429);
  assert.deepEqual(w.limits[0], ['bitcoin_check', 'bitcoin:preview']);
});
