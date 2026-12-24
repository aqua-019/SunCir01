/* The sample invoice (step 51): /pay?sample=bitcoin, which the team opens from Payments to show people. The pay page as it
   is, with this file answering in the API's place: made-up numbers, no call to the site or to any service, and no record.
   Its code is a picture of its own (sample.svg), which holds "SAMPLE ONLY. NOT A PAYMENT ADDRESS" and nothing else. Under
   the box are the three outcomes to press. Loaded only on that address (lib/site/page.js). */
(function () {
  'use strict';
  var TEXT = 'SAMPLE ONLY. NOT A PAYMENT ADDRESS';
  var T = function (k) { return window.SCSITE.t(k); };
  var CENTS = 4000, SATS = 40000, HOLD = 900;
  var number = 142, ends = 0, s = null, wait = 0;
  var code = { text: TEXT, link: null, image: '/pay/sample.svg' };

  function state(status, extra) {
    var o = { number: 'SC-0' + number, status: status, flag: null, test: false, amount_cents: CENTS, amount_sats: SATS, missing_sats: null, missing_cents: null,
      network: null, hold_s: HOLD, left_s: 0, paid_at: null, pass_code: null };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    o.at = [o.number, status, o.missing_sats || 0].join(':');
    return o;
  }
  function begin() {
    clearTimeout(wait);
    ends = Date.now() + HOLD * 1000;
    s = state('waiting', { codes: { lightning: code, onchain: code } });
  }
  function signup() {
    return { event: { name: T('pay.btc.sample.event'), date: '2027-01-16', checkin_time: '15:30:00', start_time: '16:00:00' }, adults: 1, youth: 1, total_cents: CENTS,
      status: s.status === 'paid' ? 'paid' : 'unpaid', paid_online: false, pending: false, event_over: false };
  }
  function answer() {
    if (s.status === 'waiting' && Date.now() >= ends) s = state('expired');
    if (s.status === 'waiting') s.left_s = Math.round((ends - Date.now()) / 1000);
    return Promise.resolve({ ok: true, status: 200, data: JSON.parse(JSON.stringify({ online: false, sandbox: false, bitcoin: true, invoice: s, signup: signup() })) });
  }
  function to(next) { clearTimeout(wait); s = next; var on = window.SCBTCPAY.current(); if (on) on.ask(); }
  function paid(net) { return state('paid', { network: net, paid_at: new Date().toISOString(), pass_code: 'SC-SAMP-LEPA-SS00' }); }

  var TRY = { pay: 'pay.btc.sample.pay', short: 'pay.btc.sample.short', out: 'pay.btc.sample.out', again: 'pay.btc.sample.again' };
  // Pressed on the board's own terms: Lightning is paid at once, on-chain is seen first.
  var DO = {
    pay: function () {
      var on = window.SCBTCPAY.current(), net = on && on.net() || 'lightning';
      if (!on || s.status === 'expired') return;
      if (net === 'lightning' || s.status === 'seen') return to(paid(net));
      to(state('seen', { network: net }));
      wait = setTimeout(function () { to(paid(net)); }, 5000);
    },
    short: function () { if (s.status === 'waiting') to(state('underpaid', { network: 'onchain', missing_sats: 15000, missing_cents: 1500, codes: { onchain: code } })); },
    out: function () { if (s.status === 'waiting') to(state('expired')); },
    again: function () { number += 1; begin(); window.SCPAY.load(); }
  };

  window.SCBTCSAMPLE = {
    payInfo: answer, payBitcoinStatus: answer, errorOf: window.SCAPI.errorOf,
    payBitcoinStart: function () { if (s.status !== 'waiting' || Date.now() >= ends) { number += 1; begin(); } return answer(); }
  };
  begin();

  document.addEventListener('DOMContentLoaded', function () {
    var h = window.SCPAY.h, main = document.getElementById('main'), box = main.querySelector('.pay-box');
    box.before(h('p', { class: 'btc-sample' }, [h('b', { class: 'lk-status lk-sun', text: T('pay.btc.sample') }), ' ' + T('pay.btc.sample.line')]));
    box.after(h('section', { class: 'btc-try', 'aria-label': T('pay.btc.sample.try') }, [h('p', { text: T('pay.btc.sample.try') }),
      h('div', {}, Object.keys(TRY).map(function (k) { return h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-try': k, text: T(TRY[k]), onclick: DO[k] }); }))]));
  });
})();
