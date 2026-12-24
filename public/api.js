/* SCAPI: every call the page makes to /api, in small named functions that any markup can reuse.
   A classic script with no imports and no keys. Load it before ui.js; the portal loads it before /admin/api.js.
   Each call answers { ok, status, data } and never throws: status 0 means the server could not be reached.

   send() is the one way the browser calls the server (step 19): the page's calls here and the portal's in
   /admin/api.js (window.SCADMIN) all go through it.
     - It waits opts.wait milliseconds (TIMEOUT_MS unless given), then gives up: the answer is then status 0.
     - No answer (status 0) is { ok: false, status: 0, data: null }; an answer that is not JSON is { ok, status, data: null }.
     - A GET that gets no answer, or a 502, 503 or 504, is tried once more after one second. A POST is never repeated:
       the caller decides (a retry of a sign-up sends the same request_id, so it can never save twice). */
(function () {
  'use strict';
  var TIMEOUT_MS = 15000;
  // Starting and capturing a payment wait for PayPal: the server allows each PayPal call up to 20 seconds.
  var PAY_TIMEOUT_MS = 45000;
  var AGAIN_MS = 1000;

  function noAnswer() { return { ok: false, status: 0, data: null }; }
  function tryAgain(status) { return status === 0 || status === 502 || status === 503 || status === 504; }

  /* method 'GET' or 'POST'. opts: { body, wait, read, credentials }.
       body         a POST's body, sent as JSON ({} when none)
       read 'json'  the default: data is the answer as JSON, or null when it is not JSON
            'file'  a download: a successful answer that is not JSON comes back as { file: { blob, name } }
            'text'  data is the answer's text (Editor Mode reads the live home page this way)
       credentials  'same-origin' unless given */
  function send(method, path, opts) {
    opts = opts || {};
    if (!window.fetch) return Promise.resolve(noAnswer());
    return once(method, path, opts).then(function (res) {
      if (method !== 'GET' || !tryAgain(res.status)) return res;
      return new Promise(function (done) { setTimeout(done, AGAIN_MS); }).then(function () { return once(method, path, opts); });
    });
  }
  function once(method, path, opts) {
    var read = opts.read || 'json';
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, opts.wait || TIMEOUT_MS) : 0;
    var accept = read === 'file' ? 'text/csv, application/json' : read === 'text' ? 'text/html' : 'application/json';
    var opt = { method: method, headers: { accept: accept }, cache: 'no-store', credentials: opts.credentials || 'same-origin' };
    if (method === 'POST') { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(opts.body || {}); }
    // A header of the caller's own (step 23: the portal's search sends its words in one, never in the address).
    if (opts.headers) Object.keys(opts.headers).forEach(function (k) { opt.headers[k] = opts.headers[k]; });
    if (ctl) opt.signal = ctl.signal;
    function done(res) { clearTimeout(timer); return res; }
    return fetch(path, opt).then(function (r) {
      if (read === 'text') return r.text().then(function (t) { return done({ ok: r.ok, status: r.status, data: t }); }, function () { return done(noAnswer()); });
      if (read === 'file' && r.ok && (r.headers.get('content-type') || '').indexOf('application/json') < 0) {
        return r.blob().then(function (blob) {
          var m = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '');
          return done({ ok: true, status: r.status, data: null, file: { blob: blob, name: m ? m[1] : 'export.csv' } });
        }, function () { return done(noAnswer()); });
      }
      return r.json().then(null, function () { return null; }).then(function (d) { return done({ ok: r.ok, status: r.status, data: d }); });
    }, function () { return done(noAnswer()); });
  }

  /* A call to /api: a GET with no body, a POST with one. */
  function request(path, body, wait) { return send(body ? 'POST' : 'GET', path, { body: body, wait: wait }); }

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
  /* GET /api/media: { home, gallery, events, flyers, reel, drone }. The photos and videos the team chose, visible ones only:
     the home strip's four, the gallery in order (each with its event or null), each event's own by slug, each
     event's flyers by slug (step 40; each with its download_url too), and the two video slots (an item or null). An item: { id, kind, url, thumb_url, width, height, alt, caption, note, date_label,
     credit, focus } (and duration for a video). */
  function getMedia() { return request('/api/media'); }
  /* A picture of this site's as a file, for the share sheet (step 40): address is its copy on the image optimizer
     (SCPHOTO.address), asked for as a JPEG, which every phone can send on. Answers { ok, file: { blob } }. */
  function picture(address) { return send('GET', address, { read: 'file', headers: { accept: 'image/jpeg' } }); }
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

  /* Paying in bitcoin (step 51). Start answers { invoice, signup }: the open invoice, or a new one. Status answers the same
     for what there is; have is the invoice's `at`, and its codes come only when they are not what the page has. */
  function payBitcoinStart(token) { return request('/api/pay/bitcoin/start', { token: token }, PAY_TIMEOUT_MS); }
  function payBitcoinStatus(token, have) { return request('/api/pay/bitcoin/status', { token: token, have: have || '' }); }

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
  function errorOf(res) { return (res && res.data && res.data.error) || {}; }

  window.SCAPI = { send: send, request: request, newId: newId, getEvents: getEvents, getResults: getResults, getMedia: getMedia, picture: picture, register: register, sendMessage: sendMessage, outcome: outcome, errorOf: errorOf,
    payInfo: payInfo, payStart: payStart, payCapture: payCapture, payBitcoinStart: payBitcoinStart, payBitcoinStatus: payBitcoinStatus };
})();
