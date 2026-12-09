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

  function send(method, route, body) {
    if (!window.fetch) return Promise.resolve({ ok: false, status: 0, data: null });
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, TIMEOUT_MS) : 0;
    var opt = { method: method, headers: { accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin' };
    if (method === 'POST') { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body || {}); }
    if (ctl) opt.signal = ctl.signal;
    return fetch('/api/admin/' + route, opt).then(function (r) {
      return r.json().then(null, function () { return null; }).then(function (d) {
        clearTimeout(timer);
        return { ok: r.ok, status: r.status, data: d };
      });
    }, function () { clearTimeout(timer); return { ok: false, status: 0, data: null }; });
  }

  function codeOf(res) { return res && res.data && res.data.error ? res.data.error.code : null; }

  function request(method, route, body) {
    return send(method, route, body).then(function (res) {
      if (res.status === 401 && codeOf(res) === 'signed_out' && route !== 'me' && route !== 'login') {
        return send('GET', 'me').then(function (again) {
          if (again.ok) return send(method, route, body).then(after);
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

  /* The error the server sent, { code, message, field }, or an empty object. */
  function errorOf(res) { return (res && res.data && res.data.error) || {}; }
  function onSignedOut(fn) { handlers.signedOut = fn; }
  function onPasswordChange(fn) { handlers.passwordChange = fn; }

  window.SCADMIN = {
    request: request, login: login, logout: logout, me: me, changePassword: changePassword, overview: overview,
    messages: messages, setMessageStatus: setMessageStatus, staff: staff, addStaff: addStaff, resetStaff: resetStaff,
    updateStaff: updateStaff, errorOf: errorOf, onSignedOut: onSignedOut, onPasswordChange: onPasswordChange
  };
})();
