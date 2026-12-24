// The pay page while paying in bitcoin is on (step 51): what the server puts in it and when, the pure parts of
// public/pay/bitcoin.js run in a vm as the browser loads it, and the sample. Every state is pressed through in
// e2e/journeys/bitcoin.spec.js.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { pageWindow } from './site-window.js';
import { siteData } from '../lib/site/render.js';
import { handlePage } from '../lib/site/page.js';
import { defaultDocument, DEFAULT_WORDS } from '../lib/site/default.js';
import { upgrade, WORDS_51 } from '../lib/site/upgrade.js';
import { validate } from '../lib/site/schema.js';
import { WORDS, browserWords } from '../lib/site/spec.js';
import { useStandIn } from '../lib/bitcoin/index.js';
import { settingValues } from '../scripts/fakes.mjs';
import { asSchema13 } from './fixtures/schema-13.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SITE = 'https://suncirc-git-step-51.vercel.app';
afterEach(() => useStandIn(null));

const page = async (path, env = {}) => {
  const r = await handlePage(new Request(SITE + path), { env, read: async () => null, log: () => {} });
  return { html: await r.text(), cache: r.headers.get('cache-control'), cdn: r.headers.get('vercel-cdn-cache-control') };
};
const scripts = (html) => [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);

test('with no key no page has a word or a file of it; the sample has them, and is never cached', async () => {
  for (const path of ['/', '/gallery', '/pay', '/pay?paypal=cancel']) {
    const { html } = await page(path);
    assert.ok(!html.includes('pay.btc.') && !/pay\/bitcoin|shared\/bitcoin|pay\/sample/.test(html), path);
  }
  // The home page has always said what the prizes are paid in (its FAQ); the pay page says nothing at all.
  assert.doesNotMatch((await page('/pay')).html, /bitcoin|lightning|satoshi/i);
  assert.match((await page('/pay')).cdn, /max-age/);
  const sample = await page('/pay?sample=bitcoin');
  assert.deepEqual(scripts(sample.html).filter((s) => /bitcoin|sample|pay\.js/.test(s)), ['/shared/bitcoin.js', '/pay/bitcoin.js', '/pay/sample.js', '/pay/pay.js']);
  assert.equal(sample.cache, 'no-store');
  assert.ok(!(await page('/pay?sample=other')).html.includes('pay.btc.'));
});

test('with a key the pay page has its words, its stylesheet and its scripts, and no other page has', async () => {
  useStandIn(() => ({}));
  const env = settingValues('bitcoin', SITE, true);
  const { html } = await page('/pay', env);
  assert.deepEqual(scripts(html), ['/shared/rich.js', '/shared/sunset.js', '/shared/bitcoin.js', '/site.js', '/api.js', '/look.js', '/pay/bitcoin.js', '/pay/pay.js', '/shore.js']);
  assert.match(html, /<link rel="stylesheet" href="\/pay\/pay\.css">\n<link rel="stylesheet" href="\/pay\/bitcoin\.css">/);
  for (const k of browserWords('bitcoin')) assert.ok(html.includes(`"${k}"`), k);
  assert.ok(!html.includes('pay/sample.js') && !html.includes(env.OPENNODE_API_KEY));
  assert.ok(!/<script>(?!<\/script>)/.test(html) && !/ style="/.test(html), 'nothing inline: the CSP allows none');
  for (const path of ['/', '/gallery']) assert.ok(!(await page(path, env)).html.includes('pay.btc.'), path);
});

test('schema 14: a schema 13 document comes up to the default with sixty-one words more, and the team’s own are kept', () => {
  const old = asSchema13(), before = JSON.stringify(old);
  assert.equal(validate(old).ok, false, 'not the current schema');
  assert.deepEqual(upgrade(old), defaultDocument());
  assert.equal(JSON.stringify(old), before);
  assert.equal(WORDS_51.length, 61);
  assert.deepEqual([...WORDS_51].sort(), Object.keys(WORDS).filter((k) => k.startsWith('pay.btc.')).sort());
  for (const k of WORDS_51) { assert.deepEqual(WORDS[k].browser, ['bitcoin'], k); assert.ok(DEFAULT_WORDS[k], k); }
  const own = asSchema13();
  own.words['pay.title'] = 'Our own';
  assert.equal(upgrade(own).words['pay.title'], 'Our own');
  for (const broken of [{ schema: 13 }, { schema: 13, words: null }]) assert.equal(upgrade(broken).schema, 14);
});

function load() {
  const window = pageWindow(), data = siteData(defaultDocument(), 'pay', false, { bitcoin: 'on' });
  const document = { getElementById: (id) => (id === 'sc-site' ? { textContent: data } : null), querySelector: () => null };
  for (const f of ['public/site.js', 'public/pay/bitcoin.js', 'public/pay/pay.js']) vm.runInNewContext(read(f), { window, document, console, URL, Date, Intl }, { filename: f });
  const plain = (o) => Object.fromEntries(Object.entries(o).map(([k, f]) => [k, typeof f === 'function' ? (...a) => JSON.parse(JSON.stringify(f(...a)) ?? 'null') : f]));
  return { P: plain(window.SCPAY), C: plain(window.SCBTCPAY) };
}
const { P, C } = load();
const state = (o = {}) => ({ number: 'SC-0142', status: 'waiting', flag: null, amount_cents: 4000, amount_sats: 40000, missing_sats: null, missing_cents: null, network: null, hold_s: 900, left_s: 900, paid_at: null, pass_code: null, ...o });

test('the amount three ways, what came and what is missing, and the time in figures', () => {
  assert.deepEqual(C.units(4000, 40000), ['40,000 sats', '0.00040000 BTC', '1 BTC = $100,000']);
  assert.equal(C.shortLine(state({ missing_sats: 15000, missing_cents: 1500 })), '$25 (25,000 sats) came. $15 (15,000 sats) is missing.');
  assert.deepEqual([900, 61, 60, 9, 0].map(C.clock), ['15:00', '1:01', '1:00', '0:09', '0:00']);
});

test('the sun goes down with the time, and is under the water when it is up', () => {
  assert.deepEqual([C.sunAt(900, 900), C.sunAt(450, 900), C.sunAt(0, 900)], [34, 76.5, 119]);
  assert.equal(C.sunAt(1200, 900), 34, 'never above where it starts');
  assert.ok(C.sunAt(0, 900) - 17 > 100, 'the whole of it under the horizon');
});

test('it asks every 3 seconds, and every 10 after two minutes', () => {
  assert.deepEqual([C.wait(0), C.wait(119_999), C.wait(120_000), C.wait(3_600_000)], [3000, 3000, 10_000, 10_000]);
});

test('the text under the code: groups of four with their ends bold, an address whole and an invoice without its middle', () => {
  const address = 'tb1q' + 'x9k2m8f4'.repeat(4) + 'zz', a = C.groups(address);
  assert.equal(a.map((g) => g.text).join(''), address);
  assert.ok(a.slice(0, -1).every((g) => g.text.length === 4));
  assert.deepEqual(a.map((g) => g.bold), a.map((_, i) => i < 2 || i > a.length - 3));
  const long = C.groups('lntb' + '0123456789'.repeat(28));
  assert.deepEqual([long.length, long[4].text, long[0].text, long.at(-1).text], [9, '…', 'lntb', '6789']);
  assert.equal(C.groups('SAMPLE ONLY. NOT A PAYMENT ADDRESS').map((g) => g.text).join(' '), 'SAMP LEON LYNO TAPA YMEN TADD RESS');
});

test('a receipt: both ways, the rate, the network, when, its number and the pass, and a sunset from its number alone', () => {
  assert.deepEqual(C.rows(state({ status: 'paid', network: 'onchain', paid_at: '2026-12-19T21:05:00Z', pass_code: 'SC-ABCD-EFGH-JKMN' })), [
    ['In bitcoin', '40,000 sats'], ['Rate', '1 BTC = $100,000'], ['Network', 'On-chain'], ['Paid on', 'Saturday, December 19, 4:05 pm'], ['Receipt', 'SC-0142'], ['Pass', 'SC-ABCD-EFGH-JKMN']]);
  assert.deepEqual(C.rows(state({ status: 'paid' })).map((r) => r[0]), ['In bitcoin', 'Rate', 'Receipt'], 'only what is known');
  const skies = ['SC-0142', 'SC-0143', 'SC-0144'].map((n) => C.sunset(n));
  assert.deepEqual(C.sunset('SC-0142'), skies[0]);
  assert.equal(new Set(skies.map((s) => JSON.stringify(s))).size, 3);
  for (const s of skies) assert.ok(s.month >= 1 && s.month <= 12 && s.days >= 0 && s.days < 90 && Number.isInteger(s.days));
});

test('a payment that is in and not on the sign-up: already paid, does not match, or a test', () => {
  assert.match(C.message(state({ flag: 'already_paid' })).text, /already paid another way/);
  for (const flag of ['amount_mismatch', 'signup_removed', null]) assert.match(C.message(state({ flag })).text, /Please do not pay again/);
  assert.equal(C.message(state({ flag: 'dev_real_signup' })).title, 'A test payment');
});

test('pay page: which buttons there are, with PayPal, with bitcoin, with both and with neither', () => {
  const s = { event: { name: 'December Circuit', date: '2026-12-19' }, adults: 1, youth: 0, total_cents: 4000, status: 'unpaid', pending: false, event_over: false };
  const v = (online, coin, outcome = null, over = {}) => { const x = P.view({ ...s, ...over }, online, false, outcome, null, coin); return [x.button?.label ?? null, x.coin === true, x.title]; };
  assert.deepEqual(v(true, true), ['Pay $40 with PayPal', true, '']);
  assert.deepEqual(v(false, true), [null, true, '']);
  assert.deepEqual(v(true, false), ['Pay $40 with PayPal', false, '']);
  assert.deepEqual(v(false, false), [null, false, 'Pay at check-in']);
  assert.deepEqual(v(true, true, 'declined'), ['Try again', true, 'Declined']);
  for (const over of [{ status: 'paid' }, { status: 'comp' }, { status: 'refunded' }, { pending: true }, { event_over: true }, { total_cents: 0 }]) assert.equal(v(true, true, null, over)[1], false, JSON.stringify(over));
});

test('nothing of the invoice is kept in the browser, and its files call nothing but what they are given', () => {
  for (const f of ['public/pay/bitcoin.js', 'public/pay/sample.js']) assert.doesNotMatch(read(f), /localStorage|sessionStorage|document\.cookie|\bfetch\(|XMLHttpRequest|sendBeacon|https?:\/\//, f);
  assert.doesNotMatch(read('public/pay/sample.js'), /SCAPI\.(?!errorOf\b)/, 'the sample answers for the API and never asks it');
  for (const f of readdirSync(new URL('../public/admin/', import.meta.url)).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(read('public/admin/' + f), /opennode/i, f);
});
