/* The pay page at /pay: what one sign-up owes, and a button that sends the person to PayPal's own page to pay it.
   A classic script with no imports and no keys, and no PayPal script: every call goes through window.SCAPI
   (public/api.js), and the server makes and captures the order.

   The link is /pay#<pay token>. The token stays after the #, so it is never sent to a server in an address or a
   Referer; it only leaves this page in a POST body. Before going to PayPal it is kept in sessionStorage (this tab
   only), because PayPal sends the person back to /pay?paypal=return&token=<order id>&PayerID=... without it. Back
   here the address goes straight back to /pay#<pay token>, the order is captured, and the token leaves
   sessionStorage. Capturing again, by a reload or a second tab, never charges or records twice.

   window.SCPAY holds the pure parts (dates, words, which message a sign-up gets) for the tests. Every word comes
   from the site document through window.SCSITE (public/site.js, loaded first). */
(function () {
  'use strict';
  var KEY = 'sc-pay-token';
  var TOKEN = /^[0-9a-f]{64}$/;
  var ORDER = /^[A-Z0-9]{1,36}$/;
  var T = function (k, v) { return window.SCSITE.t(k, v); };
  var BAD_LINK = T('pay.bad_link');
  var OFF = T('pay.off');
  function names(key, i) { return T(key).split(' ')[i]; }

  // ---------------------------------------------------------------- pure parts

  // '2026-12-19' -> 'Saturday, December 19'. The date is the event's own calendar date: no time zone applies.
  function dateLong(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    if (!m) return '';
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return names('date.days', d.getUTCDay()) + ', ' + names('date.months', d.getUTCMonth()) + ' ' + d.getUTCDate();
  }
  // '16:00:00' -> '4:00 pm'
  function clock(hms) {
    var m = /^(\d{2}):(\d{2})/.exec(String(hms || ''));
    if (!m) return '';
    var h = +m[1];
    return (h % 12 || 12) + ':' + m[2] + ' ' + (h < 12 ? T('date.am') : T('date.pm'));
  }
  function dollars(cents) {
    var c = Math.max(0, Math.round(Number(cents) || 0));
    var whole = Math.floor(c / 100).toLocaleString('en-US');
    return '$' + whole + (c % 100 ? '.' + String(c % 100 + 100).slice(1) : '');
  }
  function whoText(s) {
    var a = s.adults || 0, y = s.youth || 0;
    return [a ? T('pay.who.adults', { n: a }) : '', y ? T('pay.who.youth', { n: y }) : ''].filter(Boolean).join(', ') || T('pay.who.nobody');
  }
  function seeYou(s) {
    var day = s && s.event ? dateLong(s.event.date) : '';
    return day ? T('pay.see_you', { date: day }) : T('pay.see_you.anyday');
  }
  function tokenOf(hash) {
    var t = String(hash || '').replace(/^#/, '').trim().toLowerCase();
    return TOKEN.test(t) ? t : null;
  }
  // PayPal's return: /pay?paypal=return&token=<order id>&PayerID=... Cancel: /pay?paypal=cancel&token=<order id>.
  function returnOf(search) {
    var q = {};
    String(search || '').replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = decodeURIComponent((i < 0 ? kv : kv.slice(0, i)).replace(/\+/g, ' '));
      var v = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
      if (!(k in q)) q[k] = v;
    });
    if (q.paypal === 'return') {
      var id = String(q.token || '').trim().toUpperCase();
      return { kind: 'return', orderId: ORDER.test(id) ? id : null };
    }
    if (q.paypal === 'cancel') return { kind: 'cancel' };
    return null;
  }
  // Only ever PayPal's own page, over https.
  function safeApproveUrl(u) {
    try {
      var x = new URL(String(u));
      if (x.protocol === 'https:' && (x.hostname === 'paypal.com' || /\.paypal\.com$/.test(x.hostname))) return x.href;
    } catch (e) { /* not a link */ }
    return null;
  }

  // Which message a sign-up gets. s: the sign-up as the server answers it (or null); online, sandbox: from the answer;
  // outcome: what just happened ('paid', 'already', 'not_needed', 'pending', 'declined', 'expired', 'not_approved',
  // 'test', 'flagged', 'refunded', or 'cancel' when the person left PayPal), or null on a plain visit.
  // Answers { tone: 'ok' | 'bad' | '', mark, title, text, also: [], button: null | { act: 'pay' | 'check', label }, receipt }.
  // title: the state's name, on its chip (step 50). receipt: it is paid, so the box is its receipt.
  // mark (step 31) is the state's status chip: 'ok' (paid), 'bad' (declined, not finished, a test or flagged payment,
  // a broken link), 'wait' (PayPal still clearing), 'info' (nothing to pay online, left PayPal, online off), or '' when
  // the sign-up can be paid and the button says it all.
  function view(s, online, sandbox, outcome, flag) {
    var v = { tone: '', mark: '', title: '', text: '', also: [], button: null, receipt: false };
    if (!online) { v.mark = 'info'; v.title = T('pay.off.title'); v.text = OFF; return v; }
    if (!s) { v.tone = 'bad'; v.mark = 'bad'; v.title = T('pay.not_found.title'); v.text = BAD_LINK; return v; }
    var payBtn = { act: 'pay', label: T('pay.button', { total: dollars(s.total_cents) }) };
    var again = { act: 'pay', label: T('pay.again') };
    var unpaid = s.status === 'unpaid', open = unpaid && !s.event_over && !s.pending;

    if (outcome === 'test') {
      v.tone = 'bad'; v.mark = 'bad';
      v.title = T('pay.test.title');
      v.text = T('pay.test.message');
      return v;
    }
    if (outcome === 'flagged') {
      v.tone = 'bad'; v.mark = 'bad';
      v.title = T('pay.flagged.title');
      v.text = flag === 'already_paid' ? T('pay.flagged.already') : T('pay.flagged.mismatch');
      return v;
    }
    if (outcome === 'declined' && open) {
      v.tone = 'bad'; v.mark = 'bad';
      v.title = T('pay.declined.title');
      v.text = T('pay.declined.message');
      v.button = again;
      return v;
    }
    if ((outcome === 'expired' || outcome === 'not_approved') && open) {
      v.tone = 'bad'; v.mark = 'bad';
      v.title = T('pay.unfinished.title');
      v.text = T('pay.unfinished.message');
      v.button = again;
      return v;
    }
    if (outcome === 'cancel' && open) {
      v.mark = 'info';
      v.title = T('pay.cancel.title');
      v.text = T('pay.cancel.message');
      v.button = again;
      return v;
    }

    if (s.status === 'paid') {
      v.tone = 'ok'; v.mark = 'ok'; v.receipt = true;
      v.title = T('pay.paid.title');
      v.text = s.paid_online || outcome === 'paid' || outcome === 'already' ? seeYou(s) : T('pay.paid.message', { see_you: seeYou(s) });
      return v;
    }
    v.mark = 'info'; v.title = T('pay.nothing.title');
    if (s.status === 'comp') { v.text = T('pay.comp.message', { see_you: seeYou(s) }); return v; }
    if (s.status === 'free') { v.text = T('pay.free.message', { see_you: seeYou(s) }); return v; }
    if (s.status === 'refunded') { v.title = T('pay.refunded.title'); v.text = T('pay.refunded.message'); return v; }
    if (!unpaid) { v.text = T('pay.not_unpaid.message'); return v; }
    if (s.pending || outcome === 'pending') {
      v.mark = 'wait';
      v.title = T('pay.pending.title');
      v.text = T('pay.pending.message');
      return v;
    }
    if (s.event_over) { v.title = T('pay.over.title'); v.text = T('pay.over.message'); return v; }
    if (!(s.total_cents > 0)) { v.text = T('pay.zero.message'); return v; }
    v.mark = ''; v.title = '';
    v.button = payBtn;
    v.also.push(T('pay.also.checkin'));
    v.also.push(T('pay.also.paypal'));
    if (sandbox) v.also.push(T('pay.also.sandbox'));
    return v;
  }

  window.SCPAY = { dateLong: dateLong, clock: clock, dollars: dollars, whoText: whoText, tokenOf: tokenOf, returnOf: returnOf,
    safeApproveUrl: safeApproveUrl, view: view, sunOf: sunOf, BAD_LINK: BAD_LINK, OFF: OFF };

  // ---------------------------------------------------------------- the page
  var stateBox = document.querySelector('[data-bind="state"]');
  if (!stateBox || !window.SCAPI) return; // loaded by the tests, or api.js is missing
  var API = window.SCAPI;
  var page = { token: null, orderId: null, online: false, sandbox: false, signup: null };

  function bound(name) { return document.querySelector('[data-bind="' + name + '"]'); }
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') el.textContent = attrs[k];
      else if (k === 'onclick') el.addEventListener('click', attrs[k]);
      else if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function store(token) { try { if (token) sessionStorage.setItem(KEY, token); else sessionStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
  function stored() { try { return tokenOf(sessionStorage.getItem(KEY)); } catch (e) { return null; } }
  // The address without PayPal's query, so a reload shows the sign-up and the order id and PayerID leave the history.
  function cleanAddress() {
    try { history.replaceState(null, '', '/pay' + (page.token ? '#' + page.token : '')); } catch (e) { /* old browser */ }
  }
  function loaded() { var g = bound('loading'); if (g) g.hidden = true; drift(); }
  /* The particles behind the page (step 45) start once the sign-up is drawn; shore.js is the page's last file. */
  var drifts = false;
  function drift() {
    if (document.readyState !== 'complete') return addEventListener('load', drift, { once: true });
    if (!drifts && window.SCShore) { drifts = true; window.SCShore.drift(); }
  }

  function drawSignup(s) {
    var box = bound('signup');
    if (!s || !page.online) { box.hidden = true; return; }
    var e = s.event || {};
    bound('ev-name').textContent = e.name || T('site.name');
    bound('ev-when').textContent = [dateLong(e.date), e.checkin_time ? T('pay.checkin_from', { time: clock(e.checkin_time) }) : ''].filter(Boolean).join(' · ');
    bound('who').textContent = whoText(s);
    bound('total').textContent = dollars(s.total_cents);
    box.hidden = false;
  }

  // Step 50: once it is paid the box is its receipt: the event's own sunset over it, the one its card has on the home page
  // (public/shared/sunset.js), and what was paid. The colours are the set's, as ui.js's art() reads them.
  var SUN = { night: '--sky-1', dusk: '--sky-2', rose: '--mauve', teal: '--tide', coral: '--water-coral', gold: '--water-gold', sun: '--sun-1', deep: '--water-deep', sea: '--water-sea', foam: '--water-foam' };
  function dayOf(ymd) { var p = String(ymd || '').split('-'); return Date.UTC(+p[0], p[1] - 1, +p[2]) / 864e5; }
  // What it is drawn from: today is the venue's own day.
  function sunOf(e, today) {
    var m = /^(\d{2}):(\d{2})/.exec(e.sunset_time || '');
    return { month: +String(e.date || '').split('-')[1] || 1, minutes: m ? m[1] * 60 + +m[2] : null, days: dayOf(e.date) - dayOf(today) || 0, seed: e.slug || [e.name, e.date].join(' ') };
  }
  function drawSunset(e) {
    var c = h('canvas', { class: 'pay-sun', 'data-bind': 'sunset', width: 800, height: 260, 'aria-hidden': 'true' }), x = c.getContext('2d', { willReadFrequently: true }), look = getComputedStyle(document.documentElement), set = {}, of, p, sky;
    if (!window.SCSUNSET || !x) return;
    Object.keys(SUN).forEach(function (k) {
      x.fillStyle = look.getPropertyValue(SUN[k]).trim(); x.fillRect(0, 0, 1, 1);
      set[k] = [].slice.call(x.getImageData(0, 0, 1, 1).data, 0, 3);
    });
    of = sunOf(e, new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }));
    of.w = c.width; of.h = c.height;
    p = window.SCSUNSET.sunset(of, set);
    sky = x.createLinearGradient(0, 0, 0, p.horizon);
    function dot(d) { x.fillStyle = d.colour; x.beginPath(); x.arc(d.x, d.y, d.r, 0, 6.2832); x.fill(); }
    p.sky.forEach(function (s) { sky.addColorStop(s.at, s.colour); });
    x.fillStyle = sky; x.fillRect(0, 0, of.w, p.horizon); dot(p.sun);
    x.fillStyle = p.water; x.fillRect(0, p.horizon, of.w, of.h - p.horizon); p.dots.forEach(dot);
    bound('title').before(c);
  }
  function drawReceipt(on) {
    var s = on && page.signup, old = bound('sunset');
    if (old) old.remove();
    bound('title').textContent = T(s ? 'pay.receipt.title' : 'pay.title');
    bound('total-label').textContent = T(!s ? 'pay.total' : s.paid_online ? 'pay.receipt.paypal' : 'pay.receipt.paid');
    if (s) drawSunset(s.event || {});
  }

  // Step 31: a state is a status chip (its tone's colour at 22%, its sign: a tick, the alert sign, a clock or the
  // information sign, and from step 50 its name) and its line under it. The button is the page's one Sun, 48 px.
  var MARKS = {
    ok: '<path d="M4 12.5l5 5L20 6.5"/>', bad: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>',
    wait: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.01"/>'
  };
  var TONES = { ok: 'lk-ok', bad: 'lk-err', wait: 'lk-sun' };
  function message(mark, tone, title, text, role) {
    var sign = h('span', { class: 'lk-sign pay-mark', 'aria-hidden': 'true' });
    sign.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square">' + (MARKS[mark] || MARKS.info) + '</svg>';
    return h('div', { class: 'pay-msg m-' + (mark || 'info') + (tone ? ' ' + tone : ''), role: role || null },
      [h('p', { class: 'lk-status ' + (TONES[mark] || 'lk-quiet') + ' pay-chip' }, [sign, title ? h('b', { text: title }) : null]), h('p', { class: 'pay-line', text: text })]);
  }
  function payButton(b) {
    return h('button', { type: 'button', class: 'lk-btn lk-sun lk-48 pay-go', 'data-act': b.act, text: b.label, onclick: b.act === 'check' ? onCheck : onPay });
  }
  function drawView(v) {
    // Back from PayPal in a tab that does not know the pay link: a new payment starts from the link itself.
    if (v.button && v.button.act === 'pay' && !page.token) { v.button = null; v.also = [T('pay.also.reopen')]; }
    stateBox.textContent = '';
    drawReceipt(v.receipt);
    if (v.title || v.text) stateBox.appendChild(message(v.mark, v.tone, v.title, v.text));
    if (v.button) stateBox.appendChild(payButton(v.button));
    var sandboxNote = T('pay.also.sandbox');
    v.also.forEach(function (t) { stateBox.appendChild(h('p', { class: t === sandboxNote ? 'pay-also pay-test lk-tag' : 'pay-also', text: t })); });
  }

  // A refusal or a lost connection, in plain words. retry: a button that does the same again.
  function drawError(text, retry, title) {
    loaded();
    stateBox.textContent = '';
    stateBox.appendChild(message('bad', 'bad', T(title || 'pay.error.title'), text, 'alert'));
    if (retry) stateBox.appendChild(payButton(retry));
  }

  // The answers that say there is no such sign-up or payment; anything else is a hitch.
  function gone(res) { return /^(400|404|409)$/.test(res.status) ? 'pay.not_found.title' : null; }

  function show(d, outcome) {
    page.online = d.online === true;
    page.sandbox = d.sandbox === true;
    if (d.signup) page.signup = d.signup;
    loaded();
    drawSignup(page.signup);
    drawView(view(page.signup, page.online, page.sandbox, outcome || null, d.flag || null));
  }

  function busy(btn, on, text) {
    if (!btn) return;
    btn.disabled = on;
    if (on) { btn.setAttribute('aria-busy', 'true'); btn.setAttribute('data-label', btn.textContent); btn.textContent = text; }
    else { btn.removeAttribute('aria-busy'); btn.textContent = btn.getAttribute('data-label') || btn.textContent; }
  }

  function loadInfo(outcome) {
    if (!page.token) { loaded(); page.online = true; return drawView(view(null, true, false, null, null)); }
    API.payInfo(page.token).then(function (res) {
      if (res.ok && res.data) return show(res.data, outcome);
      if (res.status === 0) return drawError(T('pay.error.offline_info'));
      drawError(API.errorOf(res).message || BAD_LINK, null, gone(res));
    });
  }

  function onPay(e) {
    var btn = e && e.currentTarget;
    if (!page.token) return drawError(BAD_LINK, null, 'pay.not_found.title');
    busy(btn, true, T('pay.busy.start'));
    store(page.token);
    API.payStart(page.token).then(function (res) {
      var d = res.data || {};
      if (res.ok && d.approve_url) {
        var url = safeApproveUrl(d.approve_url);
        if (url) { window.location.assign(url); return; } // the button stays busy while the browser leaves
        busy(btn, false);
        return drawError(T('pay.error.paypal'), { act: 'pay', label: T('pay.again') });
      }
      busy(btn, false);
      if (res.ok && d.outcome) { store(null); return show(d, d.outcome); } // the order was already approved: captured now
      if (res.status === 409 && d.signup) { page.signup = d.signup; return show({ online: true, sandbox: page.sandbox, signup: d.signup }, null); }
      if (res.status === 0) return drawError(T('pay.error.offline_start'), { act: 'pay', label: T('pay.again') });
      if (res.status === 503 && API.errorOf(res).code === 'paypal_off') { page.online = false; drawSignup(null); return drawView(view(null, false)); }
      drawError(API.errorOf(res).message || T('pay.error.start'), res.status >= 500 ? { act: 'pay', label: T('pay.again') } : null);
    });
  }

  function capture(btn) {
    busy(btn, true, T('pay.busy.check'));
    API.payCapture(page.orderId).then(function (res) {
      busy(btn, false);
      var d = res.data || {};
      if (res.ok && d.outcome) {
        store(null);
        return show(d, d.outcome);
      }
      if (res.status === 0) {
        return drawError(T('pay.error.offline_capture'), { act: 'check', label: T('pay.check_again') });
      }
      if (res.status === 503 && API.errorOf(res).code === 'paypal_off') { store(null); page.online = false; loaded(); drawSignup(null); return drawView(view(null, false)); }
      if (res.status >= 500) {
        return drawError(API.errorOf(res).message || T('pay.error.capture'), { act: 'check', label: T('pay.check_again') });
      }
      store(null);
      drawError(API.errorOf(res).message || T('pay.error.not_found'), null, gone(res));
    });
  }
  function onCheck(e) { capture(e && e.currentTarget); }

  function start() {
    var back = returnOf(location.search);
    page.token = tokenOf(location.hash) || (back ? stored() : null);
    if (back) cleanAddress();
    if (back && back.kind === 'return') {
      if (!back.orderId) return drawError(T('pay.error.not_found'), null, 'pay.not_found.title');
      page.orderId = back.orderId;
      // Show the sign-up while the payment is captured, if this tab knows it.
      stateBox.appendChild(message('wait', '', T('pay.confirming.title'), T('pay.confirming')));
      return capture(null);
    }
    if (back && back.kind === 'cancel') { store(null); return loadInfo('cancel'); }
    loadInfo(null);
  }

  window.addEventListener('hashchange', function () {
    var t = tokenOf(location.hash);
    if (t && t !== page.token) { page.token = t; page.signup = null; drawSignup(null); drawReceipt(false); stateBox.textContent = ''; loadInfo(null); }
  });
  start();
})();
