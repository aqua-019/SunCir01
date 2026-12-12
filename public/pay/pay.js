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
  // Answers { tone: 'ok' | 'bad' | '', title, text, also: [], button: null | { act: 'pay' | 'check', label } }.
  function view(s, online, sandbox, outcome, flag) {
    var v = { tone: '', title: '', text: '', also: [], button: null };
    if (!online) { v.text = OFF; return v; }
    if (!s) { v.tone = 'bad'; v.text = BAD_LINK; return v; }
    var payBtn = { act: 'pay', label: T('pay.button', { total: dollars(s.total_cents) }) };
    var again = { act: 'pay', label: T('pay.again') };
    var unpaid = s.status === 'unpaid', open = unpaid && !s.event_over && !s.pending;

    if (outcome === 'test') {
      v.tone = 'bad';
      v.text = T('pay.test.message');
      return v;
    }
    if (outcome === 'flagged') {
      v.tone = 'bad';
      v.text = flag === 'already_paid' ? T('pay.flagged.already') : T('pay.flagged.mismatch');
      return v;
    }
    if (outcome === 'declined' && open) {
      v.tone = 'bad';
      v.text = T('pay.declined.message');
      v.button = again;
      return v;
    }
    if ((outcome === 'expired' || outcome === 'not_approved') && open) {
      v.tone = 'bad';
      v.text = T('pay.unfinished.message');
      v.button = again;
      return v;
    }
    if (outcome === 'cancel' && open) {
      v.text = T('pay.cancel.message');
      v.button = again;
      return v;
    }

    if (s.status === 'paid') {
      v.tone = 'ok';
      v.title = T('pay.paid.title');
      v.text = s.paid_online || outcome === 'paid' || outcome === 'already' ? seeYou(s) : T('pay.paid.message', { see_you: seeYou(s) });
      return v;
    }
    if (s.status === 'comp') { v.text = T('pay.comp.message', { see_you: seeYou(s) }); return v; }
    if (s.status === 'free') { v.text = T('pay.free.message', { see_you: seeYou(s) }); return v; }
    if (s.status === 'refunded') { v.text = T('pay.refunded.message'); return v; }
    if (!unpaid) { v.text = T('pay.not_unpaid.message'); return v; }
    if (s.pending || outcome === 'pending') {
      v.text = T('pay.pending.message');
      return v;
    }
    if (s.event_over) { v.text = T('pay.over.message'); return v; }
    if (!(s.total_cents > 0)) { v.text = T('pay.zero.message'); return v; }
    v.button = payBtn;
    v.also.push(T('pay.also.checkin'));
    v.also.push(T('pay.also.paypal'));
    if (sandbox) v.also.push(T('pay.also.sandbox'));
    return v;
  }

  window.SCPAY = { dateLong: dateLong, clock: clock, dollars: dollars, whoText: whoText, tokenOf: tokenOf, returnOf: returnOf,
    safeApproveUrl: safeApproveUrl, view: view, BAD_LINK: BAD_LINK, OFF: OFF };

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
  function loaded() { var g = bound('loading'); if (g) g.hidden = true; }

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

  function drawView(v) {
    // Back from PayPal in a tab that does not know the pay link: a new payment starts from the link itself.
    if (v.button && v.button.act === 'pay' && !page.token) { v.button = null; v.also = [T('pay.also.reopen')]; }
    stateBox.textContent = '';
    if (v.title || v.text) stateBox.appendChild(h('div', { class: 'pay-msg' + (v.tone ? ' ' + v.tone : '') }, [v.title ? h('b', { text: v.title }) : null, v.text]));
    if (v.button) {
      stateBox.appendChild(h('button', { type: 'button', class: 'btn wide', 'data-act': v.button.act, text: v.button.label,
        onclick: v.button.act === 'check' ? onCheck : onPay }));
    }
    v.also.forEach(function (t) { stateBox.appendChild(h('p', { class: 'pay-also', text: t })); });
  }

  // A refusal or a lost connection, in plain words. retry: a button that does the same again.
  function drawError(text, retry) {
    loaded();
    stateBox.textContent = '';
    stateBox.appendChild(h('div', { class: 'pay-msg bad', role: 'alert' }, [text]));
    if (retry) stateBox.appendChild(h('button', { type: 'button', class: 'btn wide', 'data-act': retry.act, text: retry.label, onclick: retry.act === 'check' ? onCheck : onPay }));
  }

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
      drawError(API.errorOf(res).message || BAD_LINK);
    });
  }

  function onPay(e) {
    var btn = e && e.currentTarget;
    if (!page.token) return drawError(BAD_LINK);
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
      drawError(API.errorOf(res).message || T('pay.error.not_found'));
    });
  }
  function onCheck(e) { capture(e && e.currentTarget); }

  function start() {
    var back = returnOf(location.search);
    page.token = tokenOf(location.hash) || (back ? stored() : null);
    if (back) cleanAddress();
    if (back && back.kind === 'return') {
      if (!back.orderId) return drawError(T('pay.error.not_found'));
      page.orderId = back.orderId;
      // Show the sign-up while the payment is captured, if this tab knows it.
      stateBox.appendChild(h('div', { class: 'pay-msg' }, [T('pay.confirming')]));
      return capture(null);
    }
    if (back && back.kind === 'cancel') { store(null); return loadInfo('cancel'); }
    loadInfo(null);
  }

  window.addEventListener('hashchange', function () {
    var t = tokenOf(location.hash);
    if (t && t !== page.token) { page.token = t; page.signup = null; loadInfo(null); }
  });
  start();
})();
