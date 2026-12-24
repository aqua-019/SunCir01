// The public side of step 7: the pay page's pure parts (public/pay/pay.js, run in a vm as the browser would load it),
// the sign-up confirmation's pay link, the footer link, the media placeholder, and the noindex rules.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { siteWindow, renderedPage } from './site-window.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function loadPay() {
  const window = siteWindow('pay');
  vm.runInNewContext(read('public/pay/pay.js'), { window, document: { querySelector: () => null }, URL }, { filename: 'pay.js' });
  // Objects made in the vm have its prototypes: plain copies compare with deepEqual.
  const plain = (f) => (...a) => JSON.parse(JSON.stringify(f(...a)) ?? 'null');
  const P = { ...window.SCPAY };
  for (const k of ['returnOf', 'view']) P[k] = plain(window.SCPAY[k]);
  return P;
}
const P = loadPay();
const signup = (o = {}) => ({ event: { name: 'December Circuit', date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00' }, adults: 1, youth: 1, total_cents: 3000, status: 'unpaid', paid_online: false, pending: false, event_over: false, ...o });

test('pay page: dates, money and people in words', () => {
  assert.equal(P.dateLong('2026-12-19'), 'Saturday, December 19');
  assert.equal(P.dateLong('2027-01-16'), 'Saturday, January 16');
  assert.equal(P.dateLong('bad'), '');
  assert.equal(P.clock('15:30:00'), '3:30 pm');
  assert.equal(P.clock('09:05'), '9:05 am');
  assert.equal(P.dollars(3000), '$30');
  assert.equal(P.dollars(3050), '$30.50');
  assert.equal(P.dollars(285000), '$2,850');
  assert.equal(P.whoText({ adults: 2, youth: 1 }), '2 adults, 1 youth');
  assert.equal(P.whoText({ adults: 1, youth: 0 }), '1 adult');
});

test('pay page: the token only from after #, and PayPal\'s return read from the query', () => {
  const t = 'ab'.repeat(32);
  assert.equal(P.tokenOf('#' + t), t);
  assert.equal(P.tokenOf('#' + t.toUpperCase()), t);
  assert.equal(P.tokenOf('#short'), null);
  assert.equal(P.tokenOf(''), null);
  assert.deepEqual(P.returnOf('?paypal=return&token=5O190127TN364715T&PayerID=QYR5Z8XDVJNXQ'), { kind: 'return', orderId: '5O190127TN364715T' });
  assert.deepEqual(P.returnOf('?paypal=return&token=bad%20id'), { kind: 'return', orderId: null });
  assert.deepEqual(P.returnOf('?paypal=cancel&token=5O190127TN364715T'), { kind: 'cancel' });
  assert.equal(P.returnOf(''), null);
  assert.equal(P.returnOf('?x=1'), null);
  assert.equal(P.safeApproveUrl('https://www.sandbox.paypal.com/checkoutnow?token=A'), 'https://www.sandbox.paypal.com/checkoutnow?token=A');
  assert.equal(P.safeApproveUrl('https://paypal.com.evil.example/'), null);
  assert.equal(P.safeApproveUrl('javascript:alert(1)'), null);
});

test('pay page: what each sign-up is told, and when there is a button', () => {
  const v = (s, outcome, o = {}) => P.view(s, o.online ?? true, o.sandbox ?? false, outcome ?? null, o.flag ?? null);
  // PayPal off
  assert.deepEqual(v(signup(), null, { online: false }), { tone: '', mark: 'info', title: 'Pay at check-in', text: 'Online payment is not available. Pay at check-in.', also: [], button: null, receipt: false });
  // unpaid
  let x = v(signup());
  assert.deepEqual(x.button, { act: 'pay', label: 'Pay $30 with PayPal' });
  assert.ok(x.also.includes('Paying at check-in is still fine.'));
  assert.ok(!x.also.some((t) => /sandbox/.test(t)));
  assert.ok(v(signup(), null, { sandbox: true }).also.some((t) => /sandbox/.test(t)));
  // back from PayPal, paid
  x = v(signup({ status: 'paid', paid_online: true }), 'paid');
  assert.equal(x.title + ' ' + x.text, 'You’re paid. See you on Saturday, December 19.');
  assert.equal(x.button, null);
  assert.equal(v(signup({ status: 'paid', paid_online: true }), 'already').text, 'See you on Saturday, December 19.');
  // already paid another way, comp, free, refunded: say so, no button
  for (const status of ['paid', 'comp', 'free', 'refunded']) {
    const y = v(signup({ status }));
    assert.equal(y.button, null, status);
    assert.ok(y.text.length > 10, status);
  }
  assert.match(v(signup({ status: 'paid' })).text, /^This sign-up is already paid\. See you on Saturday, December 19\.$/);
  // cancelled, declined, not finished: say so and offer to try again
  for (const outcome of ['cancel', 'declined', 'expired', 'not_approved']) {
    const y = v(signup(), outcome);
    assert.deepEqual(y.button, { act: 'pay', label: 'Try again' }, outcome);
    assert.match(y.text, /nothing was charged/, outcome);
  }
  // sandbox on a real sign-up, flagged, pending, over
  assert.match(v(signup(), 'test').text, /sandbox \(test\) payment/);
  assert.equal(v(signup(), 'test').button, null);
  assert.match(v(signup(), 'flagged', { flag: 'amount_mismatch' }).text, /do not pay again/);
  assert.match(v(signup({ status: 'paid' }), 'flagged', { flag: 'already_paid' }).text, /refund the PayPal payment/);
  assert.equal(v(signup({ pending: true })).button, null);
  assert.match(v(signup({ pending: true })).text, /still clearing/);
  assert.equal(v(signup({ event_over: true })).button, null);
  assert.equal(v(null).text, P.BAD_LINK);
});

test('pay page: each state\'s status chip (step 31)', () => {
  const v = (s, outcome, o = {}) => P.view(s, o.online ?? true, o.sandbox ?? false, outcome ?? null, o.flag ?? null);
  assert.equal(v(signup()).mark, '', 'payable: the button says it all');
  assert.equal(v(signup({ status: 'paid', paid_online: true }), 'paid').mark, 'ok');
  assert.equal(v(signup({ pending: true })).mark, 'wait');
  assert.equal(v(signup(), 'pending').mark, 'wait');
  for (const outcome of ['declined', 'expired', 'not_approved', 'test']) assert.equal(v(signup(), outcome).mark, 'bad', outcome);
  assert.equal(v(signup(), 'flagged', { flag: 'amount_mismatch' }).mark, 'bad');
  assert.equal(v(signup(), 'cancel').mark, 'info', 'left PayPal');
  for (const status of ['comp', 'free', 'refunded']) assert.equal(v(signup({ status })).mark, 'info', status);
  assert.equal(v(signup({ event_over: true })).mark, 'info');
  assert.equal(v(signup(), null, { online: false }).mark, 'info', 'online off');
  assert.equal(v(null).mark, 'bad', 'not found');
  const js = read('public/pay/pay.js');
  assert.match(js, /class: 'lk-btn lk-sun lk-48 pay-go'/, 'the button is the Sun at 48 px');
  assert.match(js, /'pay-also pay-test lk-tag'/, 'the sandbox note is an outline tag');
});

test('pay page: every state has its name on its chip, and only a paid one is a receipt (step 50)', () => {
  const v = (s, outcome, o = {}) => P.view(s, o.online ?? true, false, outcome ?? null, o.flag ?? null);
  const names = [
    [v(signup()), ''], [v(signup(), 'declined'), 'Declined'], [v(signup(), 'expired'), 'Not finished'], [v(signup(), 'not_approved'), 'Not finished'], [v(signup(), 'cancel'), 'Not paid yet'],
    [v(signup(), 'pending'), 'Clearing'], [v(signup(), 'test'), 'A test payment'], [v(signup(), 'flagged'), 'Being checked'], [v(signup({ status: 'comp' })), 'Nothing to pay'],
    [v(signup({ status: 'free' })), 'Nothing to pay'], [v(signup({ total_cents: 0 })), 'Nothing to pay'], [v(signup({ status: 'refunded' })), 'Refunded'],
    [v(signup({ event_over: true })), 'It has taken place'], [v(null), 'Not found'], [v(signup(), null, { online: false }), 'Pay at check-in'],
  ];
  for (const [y, title] of names) assert.deepEqual([y.title, y.receipt], [title, false], title);
  for (const outcome of ['paid', 'already', null]) assert.deepEqual([v(signup({ status: 'paid' }), outcome).title, v(signup({ status: 'paid' }), outcome).receipt], ['You’re paid.', true]);
});

test('pay page: the receipt\'s sunset is the one the event\'s card has on the home page (step 50)', () => {
  const of = (e, today) => JSON.parse(JSON.stringify(P.sunOf(e, today)));
  assert.deepEqual(of({ name: 'December Circuit', date: '2026-12-19', slug: 'dec19', sunset_time: '17:28:00' }, '2026-12-09'), { month: 12, minutes: 1048, days: 10, seed: 'dec19' });
  assert.deepEqual(of({ name: 'December Circuit', date: '2026-12-19' }, '2026-12-19'), { month: 12, minutes: null, days: 0, seed: 'December Circuit 2026-12-19' }, 'the server could not say which event');
  const tokens = (file, name) => new RegExp(`${name} = (\\{[^}]+\\})`).exec(read(file))[1];
  assert.equal(tokens('public/pay/pay.js', 'SUN'), tokens('public/ui.js', 'SUN_TOKENS'), 'the same ten colours of the set');
});

test('pay page markup: noindex, no referrer, no PayPal script, absolute paths, calls through SCAPI', async () => {
  const html = await renderedPage('pay');
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.ok(!/paypalobjects|paypal\.com\/sdk|<script[^>]+paypal/i.test(html), 'no PayPal JavaScript SDK');
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ['/shared/rich.js', '/shared/sunset.js', '/site.js', '/api.js', '/look.js', '/pay/pay.js', '/shore.js']);
  assert.ok(!/<script>(?!<\/script>)/.test(html) && !/style="/.test(html), 'nothing inline: the CSP allows none');
  // the one script without src is the words, a data block the browser never runs
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)].map((m) => m[1].trim());
  assert.deepEqual(inline, ['type="application/json" id="sc-site"']);
  const js = read('public/pay/pay.js');
  assert.ok(!/fetch\(/.test(js), 'every call goes through window.SCAPI');
  assert.ok(!/localStorage/.test(js));
  for (const f of ['payInfo', 'payStart', 'payCapture']) assert.ok(read('public/api.js').includes(`${f}: ${f}`), f);
});

test('the sign-up confirmation offers "Pay now online" only when the server sends a pay token', () => {
  const ui = read('public/ui.js');
  assert.ok(ui.includes("(reg.pay_token && reg.total_cents > 0 ? "));
  assert.ok(ui.includes("href=\"/pay#' + esc(reg.pay_token) + '\""));
  assert.ok(ui.includes(">' + esc(T('signup.done.pay')) + '</a>"));
  assert.equal(siteWindow('home').SCSITE.t('signup.done.pay'), 'Pay now online');
});

test('tidy-ups: the footer has a quiet "Team portal" link in More, and the media placeholder text', async () => {
  const html = await renderedPage('home');
  const more = /<div><h3>More<\/h3>(.*?)<\/div>/.exec(html)[1];
  assert.ok(more.endsWith('<a href="/admin">Team portal</a>'), 'a plain text link, styled like the others in More');
  assert.ok(!html.includes('Team sign-in'));
  const ui = read('public/ui.js');
  assert.ok(ui.includes("<small>' + esc(T('board.media.later')) + '</small>"));
  assert.equal(siteWindow('home').SCSITE.t('board.media.later'), 'Photos go up here after the event.');
  assert.ok(!ui.includes('From Team view, straight from a phone'));
});

test('noindex: a rule of its own for /admin, /api and /pay, kept apart from the site-wide one; no robots.txt listing', () => {
  const v = JSON.parse(read('vercel.json'));
  const robots = (src) => v.headers.filter((h) => h.source === src && h.headers.some((x) => x.key === 'X-Robots-Tag' && x.value === 'noindex, nofollow'));
  assert.equal(robots('/(.*)').length, 1, 'the site-wide rule, removed at launch');
  for (const src of ['/admin', '/admin/(.*)', '/api/(.*)', '/pay', '/pay/(.*)']) {
    const r = robots(src);
    assert.equal(r.length, 1, src);
    assert.equal(r[0].headers.length, 1, `${src}: X-Robots-Tag alone, so the launch change does not touch it`);
  }
  assert.match(read('site/templates/admin.html'), /<meta name="robots" content="noindex, nofollow">/);
  let txt = '';
  try { txt = read('public/robots.txt'); } catch { /* none */ }
  assert.ok(!/admin|\/pay/i.test(txt));
  assert.ok(v.rewrites.some((r) => r.source === '/api/pay/:path*' && r.destination === '/api/pay?route=:path*'));
  const pay = (key) => v.headers.filter((h) => h.source === '/pay').flatMap((h) => h.headers).find((x) => x.key === key)?.value;
  assert.match(pay('Content-Security-Policy'), /script-src 'self';/);
  assert.match(pay('Content-Security-Policy'), /connect-src 'self';/);
  assert.equal(pay('Referrer-Policy'), 'no-referrer');
  assert.equal(pay('X-Frame-Options'), 'DENY');
});

test('nine functions, and nothing under public/ holds a key or talks to PayPal, Supabase or Vercel Blob', () => {
  const fns = readdirSync(join(ROOT, 'api')).filter((f) => f.endsWith('.js')).sort();
  assert.deepEqual(fns, ['admin.js', 'events.js', 'health.js', 'media.js', 'message.js', 'page.js', 'pay.js', 'register.js', 'results.js']);
  const walk = (dir) => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  for (const f of walk(join(ROOT, 'public')).filter((p) => /\.(js|html|css)$/.test(p))) {
    const s = readFileSync(f, 'utf8');
    assert.ok(!/api-m(\.sandbox)?\.paypal\.com|PAYPAL_CLIENT|supabase\.co|SUPABASE_|sb_secret_|sb_publishable_/i.test(s), f);
    // no Blob library, no Blob token and no Blob setting in the browser (step 9)
    assert.ok(!/@vercel\/blob|vercel_blob_rw_|BLOB_READ_WRITE_TOKEN|BLOB_STORE_ID|VERCEL_OIDC_TOKEN|issueSignedToken|presignUrl/i.test(s), f);
  }
});
