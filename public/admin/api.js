/* SCADMIN: every call the team portal makes to /api/admin, one small function per route, so any markup can reuse
   them. A classic script with no imports and no keys: the session lives in HttpOnly cookies the page cannot read.

   Each call answers { ok, status, data } and never throws. status 0 means the server could not be reached.
   data.error is { code, message, field } on a refusal.

   Two answers are handled here for every call:
     401 signed_out                 Before giving up, GET me is tried once: if another request has just renewed the
                                    session, the call is sent again. Otherwise the onSignedOut handler runs.
     403 password_change_required   The onPasswordChange handler runs. */
(function () {
  'use strict';
  var TIMEOUT_MS = 20000;
  var handlers = { signedOut: function () {}, passwordChange: function () {} };

  // file: true for a download. A successful answer that is not JSON then comes back as { file: { blob, name } }.
  function send(method, route, body, file) {
    if (!window.fetch) return Promise.resolve({ ok: false, status: 0, data: null });
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, TIMEOUT_MS) : 0;
    var opt = { method: method, headers: { accept: file ? 'text/csv, application/json' : 'application/json' }, cache: 'no-store', credentials: 'same-origin' };
    if (method === 'POST') { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body || {}); }
    if (ctl) opt.signal = ctl.signal;
    return fetch('/api/admin/' + route, opt).then(function (r) {
      var type = r.headers.get('content-type') || '';
      if (file && r.ok && type.indexOf('application/json') < 0) {
        return r.blob().then(function (blob) {
          clearTimeout(timer);
          var m = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '');
          return { ok: true, status: r.status, data: null, file: { blob: blob, name: m ? m[1] : 'export.csv' } };
        }, function () { clearTimeout(timer); return { ok: false, status: 0, data: null }; });
      }
      return r.json().then(null, function () { return null; }).then(function (d) {
        clearTimeout(timer);
        return { ok: r.ok, status: r.status, data: d };
      });
    }, function () { clearTimeout(timer); return { ok: false, status: 0, data: null }; });
  }

  function codeOf(res) { return res && res.data && res.data.error ? res.data.error.code : null; }

  function request(method, route, body, file) {
    return send(method, route, body, file).then(function (res) {
      if (res.status === 401 && codeOf(res) === 'signed_out' && route !== 'me' && route !== 'login') {
        return send('GET', 'me').then(function (again) {
          if (again.ok) return send(method, route, body, file).then(after);
          handlers.signedOut(res);
          return res;
        });
      }
      return after(res);
    });
    function after(res) {
      if (res.status === 401 && codeOf(res) === 'signed_out' && route !== 'login') handlers.signedOut(res);
      if (res.status === 403 && codeOf(res) === 'password_change_required') handlers.passwordChange(res);
      return res;
    }
  }

  /* POST login: { email, password }. Sets the cookies. Answers { me: { id, name, email, role, must_change_password } }. */
  function login(email, password) { return request('POST', 'login', { email: email, password: password }); }
  /* POST logout: ends this session at Supabase and clears the cookies. */
  function logout() { return request('POST', 'logout', {}); }
  /* GET me: { me: { id, name, email, role, must_change_password } }. */
  function me() { return request('GET', 'me'); }
  /* POST password: { current, new }. Answers { me } and renews the cookies; every other session is ended. */
  function changePassword(current, next) { return request('POST', 'password', { current: current, 'new': next }); }
  /* GET overview: { today, events: [...], new_messages, pass_emails_waiting, email: { configured, team_inbox } }. */
  function overview() { return request('GET', 'overview'); }
  /* GET messages: { messages: [...], next }. Pass next back as before for the following 50. */
  function messages(before) { return request('GET', 'messages' + (before ? '?before=' + encodeURIComponent(before) : '')); }
  /* POST messages/status: { id, status } with status 'new', 'read' or 'done'. */
  function setMessageStatus(id, status) { return request('POST', 'messages/status', { id: id, status: status }); }
  /* GET staff (owners): { staff: [{ id, name, email, role, active, must_change_password, last_seen_at, you }] }. */
  function staff() { return request('GET', 'staff'); }
  /* POST staff (owners): { name, email, role }. Answers { staff, temporary_password, reactivated } once. */
  function addStaff(person) { return request('POST', 'staff', { name: person.name, email: person.email, role: person.role }); }
  /* POST staff/reset (owners): { id }. Answers { staff, temporary_password } once. */
  function resetStaff(id) { return request('POST', 'staff/reset', { id: id }); }
  /* POST staff/update (owners): { id, name, role, active }. Re-activating answers a temporary_password once. */
  function updateStaff(person) {
    return request('POST', 'staff/update', { id: person.id, name: person.name, role: person.role, active: person.active });
  }

  /* GET event: { today, event, totals, registrations: [{ id, pass_code, signed_up_at, contact_email, contact_phone,
     news_opt_in, photo_permission, privacy_note, waiver_name, total_cents, payment_status, payment_method, payment_note,
     paid_at, paid_by, people: [{ id, name, division, checked_in_at, checked_in_by }] }] }. Any event, drafts included. */
  function eventDetail(slug) { return request('GET', 'event?slug=' + encodeURIComponent(slug)); }
  /* POST checkin: everyone on the sign-up when entrantIds is null, else those people. checkedIn false undoes it.
     Every change below answers { changed, registration, totals }: the sign-up as saved, and the event's numbers. */
  function checkin(registrationId, entrantIds, checkedIn) {
    var body = { registration_id: registrationId, checked_in: checkedIn };
    if (entrantIds) body.entrant_ids = entrantIds;
    return request('POST', 'checkin', body);
  }
  /* POST payment: status 'paid' (with method cash, card, paypal, venmo, zelle, bitcoin or other, and an optional note),
     'unpaid', or for owners 'comp' and 'refunded'. */
  function setPayment(registrationId, status, method, note) {
    return request('POST', 'payment', { registration_id: registrationId, status: status, method: method || null, note: note || null });
  }
  /* POST registration/update (owners): { contact_email, contact_phone, people: [{ id, name }] }. */
  function updateRegistration(registrationId, c) {
    return request('POST', 'registration/update', { registration_id: registrationId, contact_email: c.email, contact_phone: c.phone || '', people: c.people });
  }
  /* POST registration/remove (owners): paymentStatus is the status the owner saw; if it has changed, nothing is removed. */
  function removeRegistration(registrationId, reason, paymentStatus) {
    return request('POST', 'registration/remove', { registration_id: registrationId, reason: reason, payment_status: paymentStatus || null });
  }
  /* GET export (owners): the entrants as CSV. Answers { ok, file: { blob, name } }, or a refusal like any other call. */
  function exportCsv(slug) { return request('GET', 'export?event=' + encodeURIComponent(slug), null, true); }

  /* The error the server sent, { code, message, field }, or an empty object. */
  function errorOf(res) { return (res && res.data && res.data.error) || {}; }
  function onSignedOut(fn) { handlers.signedOut = fn; }
  function onPasswordChange(fn) { handlers.passwordChange = fn; }

  window.SCADMIN = {
    request: request, login: login, logout: logout, me: me, changePassword: changePassword, overview: overview,
    messages: messages, setMessageStatus: setMessageStatus, staff: staff, addStaff: addStaff, resetStaff: resetStaff,
    updateStaff: updateStaff, eventDetail: eventDetail, checkin: checkin, setPayment: setPayment,
    updateRegistration: updateRegistration, removeRegistration: removeRegistration, exportCsv: exportCsv,
    errorOf: errorOf, onSignedOut: onSignedOut, onPasswordChange: onPasswordChange
  };
})();
