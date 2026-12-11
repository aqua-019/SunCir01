/* SCAPI: every call the page makes to /api, in small named functions that any markup can reuse.
   A classic script with no imports and no keys. Load it before ui.js.
   Each call answers { ok, status, data } and never throws: status 0 means the server could not be reached. */
(function () {
  'use strict';
  var TIMEOUT_MS = 15000;
  // Starting and capturing a payment wait for PayPal: the server allows each PayPal call up to 20 seconds.
  var PAY_TIMEOUT_MS = 45000;

  function request(path, body, wait) {
    if (!window.fetch) return Promise.resolve({ ok: false, status: 0, data: null });
    var ctl = window.AbortController ? new AbortController() : null, timer = ctl ? setTimeout(function () { ctl.abort(); }, wait || TIMEOUT_MS) : 0;
    var opt = { method: body ? 'POST' : 'GET', headers: { accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin' };
    if (body) { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body); }
    if (ctl) opt.signal = ctl.signal;
    return fetch(path, opt).then(function (r) {
      return r.json().then(null, function () { return null; }).then(function (d) { clearTimeout(timer); return { ok: r.ok, status: r.status, data: d }; });
    }, function () { clearTimeout(timer); return { ok: false, status: 0, data: null }; });
  }

  /* One id per attempt, so a retry of the same attempt can never save twice. */
  function newId() {
    var c = window.crypto; if (c && c.randomUUID) return c.randomUUID();
    var b = new Uint8Array(16); c.getRandomValues(b); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  /* GET /api/events: { events: [...] } with fees in cents, capacity, going, spots_left and volunteers per event. */
  function getEvents() { return request('/api/events'); }
  /* GET /api/results: { events, records }. The published results, newest event first, and the four records. */
  function getResults() { return request('/api/results'); }
  /* GET /api/media: { home, gallery, events, reel, drone }. The photos and videos the team chose, visible ones only:
     the home strip's four, the gallery in order (each with its event or null), each event's own by slug, and the two
     video slots (an item or null). An item: { id, kind, url, thumb_url, width, height, alt, caption, note, date_label,
     credit, focus } (and duration for a video). */
  function getMedia() { return request('/api/media'); }
  /* POST /api/register: { request_id, event, people, email, ... }. A saved sign-up answers { registration: { pass_code, email, ... } }. */
  function register(payload) { return request('/api/register', payload); }
  /* POST /api/message: { request_id, kind: 'contact' | 'booking' | 'volunteer' | 'claim', name, email, ... }. Saved answers { message: { kind } }. */
  function sendMessage(payload) { return request('/api/message', payload); }

  /* Paying online (/pay). token is the sign-up's pay token, from the link's #: it is only ever sent in a POST body.
     Every answer carries { online, sandbox } (online false: paying online is off) and the sign-up as the page shows it:
     { event: { name, date, checkin_time, start_time }, adults, youth, total_cents, status, paid_online, pending,
     event_over }, never a name or an address. */
  function payInfo(token) { return request('/api/pay/info', { token: token }); }
  /* Answers { approve_url }: PayPal's own page, to go to. Or 409 not_payable with { reason, signup }. */
  function payStart(token) { return request('/api/pay/start', { token: token }, PAY_TIMEOUT_MS); }
  /* After PayPal sends the person back: captures the order. Answers { outcome, flag, signup }. Safe to repeat: a
     payment is never taken or recorded twice. */
  function payCapture(orderId) { return request('/api/pay/capture', { order_id: orderId }, PAY_TIMEOUT_MS); }

  /* What an answer to a POST means for the attempt:
     'done'     saved: the answer carries data[key]
     'dropped'  the server answered ok with nothing saved: the hidden field was filled
     'refused'  a 4xx: nothing was saved, so the next try is a new attempt with a new id
     'retry'    no answer or a 5xx: send the same id again, so an attempt that did save is returned, not saved twice */
  function outcome(res, key) {
    if (res.ok && res.data && res.data[key]) return 'done';
    if (res.ok) return 'dropped';
    if (res.status >= 400 && res.status < 500) return 'refused';
    return 'retry';
  }
  /* The error the server sent, { code, message, field }, or an empty object. */
  function errorOf(res) { return (res.data && res.data.error) || {}; }

  window.SCAPI = { request: request, newId: newId, getEvents: getEvents, getResults: getResults, getMedia: getMedia, register: register, sendMessage: sendMessage, outcome: outcome, errorOf: errorOf,
    payInfo: payInfo, payStart: payStart, payCapture: payCapture };
})();
