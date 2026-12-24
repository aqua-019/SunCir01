// "Is PayPal ready?" (step 50): each line from the settings alone and then from PayPal, POST payments/check end to end
// against the stand-in PayPal (scripts/fakes.mjs), and that no key, no part of one and none of PayPal's own words is in
// an answer or a log. The card's words, in a browser, are in e2e/journeys/portal-paypal.spec.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { RATE_LIMITS } from '../lib/ratelimit.js';
import { paypalClient } from '../lib/paypal.js';
import { WEBHOOK_EVENTS, readyLines, readyState, webhookAddress } from '../lib/pay/ready.js';
import { createFakes, settingValues, PAYPAL_EVENTS } from '../scripts/fakes.mjs';

const SITE = 'https://suncirc-git-step-50-aquatic.vercel.app';
const NOW = Date.parse('2026-12-20T14:00:00Z');
const EMAIL = { RESEND_API_KEY: 're_made_up_for_this_test', EMAIL_FROM: 'Sunset Circuit <passes@sunset-circuit.com>' };
// Made up for this test: long enough that a part of one would be noticed.
const KEYS = { PAYPAL_CLIENT_ID: 'AXmadeupclientid7Qk2vZ', PAYPAL_CLIENT_SECRET: 'ELmadeupsecret9Tb4wLmXc', PAYPAL_WEBHOOK_ID: '8PTmadeupwebhook6F' };
const codes = (lines) => Object.fromEntries(lines.map((l) => [l.part, l.code]));
const yes = (lines) => lines.map((l) => (l.ok === null ? '-' : l.ok ? 'y' : 'n')).join('');

test('from the settings alone: nothing, half and all of it, sandbox and live where each belongs', () => {
  const none = readyLines({});
  assert.deepEqual(none, [
    { part: 'built', ok: true, code: 'ready' }, { part: 'keys', ok: false, code: 'missing', missing: ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'] },
    { part: 'mode', ok: false, code: 'missing', want: 'sandbox' }, { part: 'webhook', ok: false, code: 'missing' }, { part: 'links', ok: false, code: 'missing' },
  ]);
  assert.equal(readyState(none), 'waiting');
  const half = readyLines({ PAYPAL_CLIENT_ID: 'x', PAYPAL_ENV: 'live', VERCEL_ENV: 'production' });
  assert.deepEqual([codes(half).keys, half[1].missing, codes(half).mode, readyState(half)], ['missing', ['PAYPAL_CLIENT_SECRET'], 'fits', 'not_yet']);
  const all = { ...KEYS, ...EMAIL, PAYPAL_ENV: 'live', VERCEL_ENV: 'production', SITE_URL: 'https://sunset-circuit.com' };
  assert.deepEqual([yes(readyLines(all)), readyState(readyLines(all))], ['y-y-y', 'set']);

  assert.equal(readyState(readyLines({ ...all, RESEND_API_KEY: '' })), 'set', 'the links in emails can wait');

  const mode = (PAYPAL_ENV, VERCEL_ENV) => { const { ok, code, want } = readyLines({ PAYPAL_ENV, VERCEL_ENV })[2]; return [ok, code, want]; };
  assert.deepEqual(mode('live', 'production'), [true, 'fits', 'live']);
  assert.deepEqual(mode('sandbox', 'production'), [false, 'sandbox_on_live', 'live']);
  assert.deepEqual(mode('live', 'preview'), [false, 'live_on_preview', 'sandbox']);
  assert.deepEqual(mode('sandbox', 'preview'), [true, 'fits', 'sandbox']);
  assert.deepEqual(mode('live'), [false, 'live_on_preview', 'sandbox'], 'a computer of our own is not the live site');
  assert.deepEqual(mode('production', 'production'), [false, 'unknown', 'live']);

  const links = (env) => codes(readyLines(env)).links;
  assert.equal(links({ ...EMAIL, SITE_URL: 'https://sunset-circuit.com' }), 'on');
  assert.equal(links({ SITE_URL: 'https://sunset-circuit.com' }), 'email_off');
  assert.equal(links({ ...EMAIL, SITE_URL: 'sunset-circuit.com' }), 'missing');
  assert.equal(links({ VERCEL_ENV: 'preview' }), 'preview');
});

test('the webhook’s address: the live site’s own, and a preview’s branch address, which stays the same', () => {
  const at = (env, url = SITE) => webhookAddress(new Request(url), env);
  assert.equal(at({ VERCEL_ENV: 'production', SITE_URL: 'https://sunset-circuit.com' }, 'https://suncirc.vercel.app/x'), 'https://sunset-circuit.com/api/pay/webhook');
  assert.equal(at({ VERCEL_ENV: 'production' }, 'https://suncirc.vercel.app/x'), 'https://suncirc.vercel.app/api/pay/webhook');
  assert.equal(at({ VERCEL_ENV: 'preview', VERCEL_BRANCH_URL: 'suncirc-git-step-50-aquatic.vercel.app', SITE_URL: 'https://sunset-circuit.com' }, 'https://suncirc-abc123.vercel.app/x'), `${SITE}/api/pay/webhook`);
});

test('the events: docs/paypal.md’s table, the page for the call, the check and the stand-in PayPal have the same ones', () => {
  const read = (name) => readFileSync(new URL(`../docs/${name}.md`, import.meta.url), 'utf8'), doc = read('paypal');
  const named = (s) => [...s.matchAll(/`([A-Z-]+(?:\.[A-Z-]+)+)`/g)].map((m) => m[1]).sort();
  assert.deepEqual(named(doc.slice(doc.indexOf('Subscribe the webhook to:'), doc.indexOf('Any other event'))), [...WEBHOOK_EVENTS].sort());
  assert.deepEqual(named(read('paypal-turn-on')), [...WEBHOOK_EVENTS].sort());
  for (const e of WEBHOOK_EVENTS) assert.ok(PAYPAL_EVENTS.includes(e), e);
});

// ---------------------------------------------------------------- the route

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function world(over = {}) {
  const env = { ...KEYS, ...EMAIL, PAYPAL_ENV: 'sandbox', VERCEL_ENV: 'preview', VERCEL_BRANCH_URL: new URL(SITE).host, ...over };
  const fakes = createFakes({ env, siteOrigin: () => SITE });
  const lines = [], limits = [], asked = [], net = { down: false }, cache = new Map();
  const say = (...a) => lines.push(a.map(String).join(' '));
  const log = { info: say, warn: say, error: say };
  const fetch = async (url, init) => { asked.push(`${init.method} ${new URL(url).pathname}`); if (net.down) throw new TypeError('fetch failed'); return fakes.fakeFetch(url, init); };
  const staff = ['owner', 'staff'].map((role) => ({ id: `s-${role}`, user_id: `u-${role}`, email: `${role}@example.com`, display_name: role, role, active: true, must_change_password: false, last_seen_at: new Date(NOW).toISOString() }));
  const deps = {
    env, log, now: () => NOW, paypal: (config) => paypalClient(config, { fetch, log, cache }), limit: async () => ({ ok: true }),
    limitFor: async (route, subject) => { limits.push([route, subject]); return limits.length > RATE_LIMITS[route].max ? { ok: false, retryAfter: 1800 } : { ok: true }; },
    store: { staffByUserId: async (u) => staff.find((s) => s.user_id === u), seen: async () => {}, overview: async () => ({ events: [] }) },
    auth: {
      config: () => ({ url: 'https://example.supabase.co', key: 'pk', missing: [] }), getUser: async (t) => ({ ok: true, user: { id: readClaims(t).sub, email: 'x@example.com' } }),
      refresh: async () => ({ ok: false, error: { kind: 'rejected', code: 'x', status: 400 } }),
    },
  };
  async function call(method, route, as = 'owner') {
    const token = `h.${b64({ sub: `u-${as}`, sid: 's', exp: Math.floor(NOW / 1000) + 3600 })}.sig`;
    const res = await handleAdmin(new Request(`${SITE}/api/admin?route=${route}`, {
      method, headers: { cookie: `${ACCESS_COOKIE}=${encodeURIComponent(token)}`, ...(method === 'POST' ? { origin: SITE, 'content-type': 'application/json' } : {}) }, body: method === 'POST' ? '{}' : undefined,
    }), deps);
    const text = await res.text();
    return { status: res.status, text, data: JSON.parse(text) };
  }
  return { env, fakes, call, lines, limits, asked, net, check: (as) => call('POST', 'payments/check', as) };
}

test('POST payments/check: owners only, six an hour for the team together, the previews counted apart', async () => {
  assert.deepEqual([ROUTES['POST payments/check'].roles, RATE_LIMITS.paypal_check], [['owner'], { max: 6, windowSeconds: 3600 }]);
  const w = world();
  assert.equal((await w.check('staff')).status, 403);
  assert.deepEqual([w.limits, w.asked], [[], []]);
  for (let n = 0; n < 6; n++) assert.equal((await w.check()).status, 200);
  const asked = w.asked.length, over = await w.check();
  assert.deepEqual([over.status, over.data.error.code, w.asked.length], [429, 'rate_limited', asked]);
  assert.deepEqual(w.limits[0], ['paypal_check', 'paypal:preview']);
});

test('all of it set, and PayPal takes it: ready, with a new token each time', async () => {
  const w = world();
  const r = await w.check();
  assert.deepEqual([r.data.state, r.data.address, r.data.checked_at], ['ready', `${SITE}/api/pay/webhook`, '2026-12-20T14:00:00.000Z']);
  assert.deepEqual(codes(r.data.lines), { built: 'ready', keys: 'accepted', mode: 'fits', webhook: 'ready_preview', links: 'preview' });
  await w.check();
  assert.equal(w.asked.filter((a) => a.endsWith('/oauth2/token')).length, 2);
  const live = world({ PAYPAL_ENV: 'live', VERCEL_ENV: 'production', SITE_URL: 'https://sunset-circuit.com', VERCEL_PROJECT_PRODUCTION_URL: 'sunset-circuit.com' });
  live.fakes.webhookAt({ url: 'https://sunset-circuit.com/api/pay/webhook' });
  const l = await live.check();
  assert.deepEqual([l.data.state, yes(l.data.lines), codes(l.data.lines).webhook], ['ready', 'yyyyy', 'ready']);
});

test('on the live site, one deployment’s address or the branch’s is not ours: it stays with that deployment', async () => {
  const LIVE = { PAYPAL_ENV: 'live', VERCEL_ENV: 'production', SITE_URL: 'https://sunset-circuit.com', VERCEL_PROJECT_PRODUCTION_URL: 'suncirc.example', VERCEL_URL: 'suncirc-abc123.example', VERCEL_BRANCH_URL: new URL(SITE).host };
  const at = async (origin, over = {}) => {
    const w = world({ ...LIVE, ...over });
    w.fakes.webhookAt({ url: `${origin}/api/pay/webhook` });
    const { data } = await w.check();
    return [codes(data.lines).webhook, data.address];
  };
  const address = 'https://sunset-circuit.com/api/pay/webhook';
  assert.deepEqual(await at('https://sunset-circuit.com'), ['ready', address]);
  assert.deepEqual(await at('https://suncirc.example'), ['ready', address]);
  assert.deepEqual(await at('https://suncirc-abc123.example'), ['other_address', address]);
  assert.deepEqual(await at(SITE), ['other_address', address], 'even when that is where the owner is looking');
  assert.deepEqual(await at('https://suncirc.example', { SITE_URL: '' }), ['ready', 'https://suncirc.example/api/pay/webhook']);
});

test('nothing set: PayPal is not asked, and the four names are what the answer has', async () => {
  const w = world({ PAYPAL_CLIENT_ID: '', PAYPAL_CLIENT_SECRET: '', PAYPAL_ENV: '', PAYPAL_WEBHOOK_ID: '' });
  const r = await w.check();
  assert.deepEqual([r.data.state, w.asked.length, codes(r.data.lines)], ['waiting', 0, { built: 'ready', keys: 'missing', mode: 'missing', webhook: 'missing', links: 'preview' }]);
});

test('a key PayPal refuses, PayPal away, and a webhook gone, elsewhere or without its events', async () => {
  const refused = await world({ PAYPAL_CLIENT_SECRET: 'x:fake-refused-secret' }).check();
  assert.deepEqual([codes(refused.data.lines).keys, codes(refused.data.lines).webhook, refused.data.state], ['refused', 'waiting', 'not_yet']);

  const away = world();
  away.net.down = true;
  const a = await away.check();
  assert.deepEqual([codes(a.data.lines).keys, yes(a.data.lines), a.data.state], ['unreachable', 'y-y--', 'set'], 'not known is not a no');

  const at = async (webhook) => { const w = world(); w.fakes.webhookAt(webhook); return (await w.check()).data.lines[3]; };
  assert.deepEqual(await at({ gone: true }), { part: 'webhook', ok: false, code: 'not_found' });
  assert.deepEqual(await at({ url: 'https://sunset-circuit.com/api/pay/webhook' }), { part: 'webhook', ok: false, code: 'other_address' });
  assert.deepEqual(await at({ url: `${SITE}/api/webhook` }), { part: 'webhook', ok: false, code: 'other_address' });
  assert.deepEqual(await at({ url: `${SITE}/api/pay/webhook?x-vercel-protection-bypass=made-up` }), { part: 'webhook', ok: true, code: 'ready' });
  assert.deepEqual(await at({ without: ['PAYMENT.REFUND.FAILED', 'CUSTOMER.DISPUTE.CREATED'] }), { part: 'webhook', ok: false, code: 'events', missing: ['PAYMENT.REFUND.FAILED', 'CUSTOMER.DISPUTE.CREATED'] });
  const noId = await world({ PAYPAL_WEBHOOK_ID: '' }).check();
  assert.deepEqual([codes(noId.data.lines).keys, codes(noId.data.lines).webhook], ['accepted', 'missing']);
});

test('no key, no part of one, no address of PayPal’s and none of its words, in an answer or a log', async () => {
  const said = [];
  for (const [over, webhook] of [[{}, {}], [{}, { gone: true }], [{}, { url: 'https://elsewhere.example/hook?secret=made-up-too' }], [{ PAYPAL_CLIENT_SECRET: 'x:fake-refused-Zq8' }, {}]]) {
    const w = world(over);
    w.fakes.webhookAt(webhook);
    said.push((await w.check()).text, (await w.call('GET', 'overview')).text, (await w.call('GET', 'overview', 'staff')).text, w.lines.join('\n'));
  }
  const parts = [...Object.values(KEYS), EMAIL.RESEND_API_KEY].flatMap((k) => [k, k.slice(0, 8), k.slice(-6)]);
  for (const s of said) for (const bad of [...parts, 'fake-refused', 'Zq8', 'FAKE-ACCESS', 'elsewhere', 'made-up-too', 'Client Authentication failed', 'Invalid webhook id']) assert.ok(!s.includes(bad), `${bad} in ${s.slice(0, 200)}`);
  assert.ok(said.some((s) => /admin: paypal check built ready, keys refused/.test(s)));
});

test('the overview: owners are told each line, staff the one word', async () => {
  const w = world();
  const o = (await w.call('GET', 'overview')).data.paypal, s = (await w.call('GET', 'overview', 'staff')).data.paypal;
  assert.deepEqual([o.state, o.lines.length, o.address], ['set', 5, `${SITE}/api/pay/webhook`]);
  assert.deepEqual(s, { configured: true, env: 'sandbox', webhook: true, links_in_email: false, state: 'set' });
  assert.equal(w.asked.length, 0, 'looking asks PayPal nothing');
});
