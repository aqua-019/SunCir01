/* The team portal's screens: sign in, set a new password, overview, messages and team.
   A classic script. Every call to the server goes through window.SCADMIN (api.js). Everything the server sends is
   put on the page as text, never as HTML. Times are shown in America/New_York, where the events are. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var state = { me: null, screen: null, forced: false, next: null, emailOn: null, newCount: 0, note: null };

  // ---------------------------------------------------------------- small helpers
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function bound(name) { return $all('[data-bind="' + name + '"]'); }
  function setText(name, text) { bound(name).forEach(function (el) { el.textContent = text; }); }
  function setHidden(name, hidden) { bound(name).forEach(function (el) { el.hidden = hidden; }); }

  // h('p', { class: 'x', text: 'y' }, [children]) builds an element. Strings become text nodes.
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    (kids || []).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  var NY = 'America/New_York';
  var fmtWhen = new Intl.DateTimeFormat('en-US', { timeZone: NY, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  var fmtDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  var money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  function when(iso) {
    if (!iso) return '';
    // Postgres may write "2026-12-09 15:04:05.123456+00": make it an ISO string Date reads everywhere.
    var d = new Date(String(iso).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
    return isNaN(d.getTime()) ? '' : fmtWhen.format(d);
  }
  function day(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    return m ? fmtDay.format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))) : (ymd || '');
  }
  function clock(hhmm) {
    var m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
    if (!m) return '';
    var hr = +m[1];
    return (hr % 12 || 12) + ':' + m[2] + (hr < 12 ? ' AM' : ' PM');
  }
  function dollars(cents) { return money.format((Number(cents) || 0) / 100); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function messageFor(res) {
    if (!res || res.status === 0) return 'The portal cannot be reached. Check your connection and try again.';
    return A.errorOf(res).message || 'Something went wrong. Try again in a minute.';
  }

  // The status line. A note fades after a few seconds; loading lines and errors stay until the next action.
  var statusTimer = 0;
  function status(text) { clearTimeout(statusTimer); setText('status', text || ''); }
  function note(text) { status(text); if (text) statusTimer = setTimeout(function () { setText('status', ''); }, 6000); }
  function loading() { status('Loading…'); }
  // Called when a screen has loaded: shows the note left for it, if any, or clears "Loading…".
  function loaded() { var n = state.note; state.note = null; if (n) note(n); else status(''); }
  // A refusal the api.js handlers already deal with (signed out, password change needed) shows nothing here.
  function handled(res) { var c = A.errorOf(res).code; return c === 'signed_out' || c === 'password_change_required'; }
  function failed(res) { if (!handled(res)) status(messageFor(res)); }

  function busy(btn, on) {
    if (!btn) return;
    btn.disabled = on;
    if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
  }

  function showError(name, text) {
    setText(name, text || '');
    setHidden(name, !text);
  }

  // ---------------------------------------------------------------- screens
  function show(screen) {
    if (state.screen === 'team' && screen !== 'team') closeTemp();
    state.screen = screen;
    $all('[data-screen]').forEach(function (el) { el.hidden = el.getAttribute('data-screen') !== screen; });
    var signedIn = !!state.me;
    $all('[data-when="in"]').forEach(function (el) { el.hidden = !signedIn; });
    $all('[data-when="tabs"]').forEach(function (el) { el.hidden = !signedIn || state.forced; });
    $all('[data-tab]').forEach(function (a) {
      if (a.getAttribute('data-tab') === screen) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    $all('[data-act="change-password"]').forEach(function (b) { b.hidden = state.forced; });
    clearTimeout(statusTimer);
    setText('status', '');
    window.scrollTo(0, 0);
  }

  function route() {
    var tab = (location.hash || '#overview').slice(1);
    if (['overview', 'messages', 'team'].indexOf(tab) < 0) tab = 'overview';
    if (tab === 'team' && state.me.role !== 'owner') tab = 'overview';
    show(tab);
    load(tab);
  }

  function load(tab) {
    if (tab === 'overview') loadOverview();
    else if (tab === 'messages') loadMessages(false);
    else if (tab === 'team') loadTeam();
  }

  function showSignin(note) {
    state.me = null;
    state.forced = false;
    show('signin');
    showError('signin-error', note || '');
    var email = $('#si-email');
    if (email) email.focus();
  }

  // Everything that was typed or loaded goes, so nothing is left on the screen for the next person.
  function wipe() {
    state.me = null;
    state.note = null;
    state.emailOn = null;
    state.forced = false;
    state.next = null;
    $all('form').forEach(function (f) { f.reset(); });
    $all('.pw input').forEach(function (i) { i.type = 'password'; });
    $all('.pw-show').forEach(function (b) { b.textContent = 'Show'; b.setAttribute('aria-pressed', 'false'); });
    ['events', 'totals', 'messages', 'people'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
    ['signin-error', 'password-error', 'add-error'].forEach(function (n) { showError(n, ''); });
    closeTemp();
    setText('name', '');
    setText('password-user', '');
    $all('[data-bind="password-user"]').forEach(function (i) { i.value = ''; });
    setHidden('new-count', true);
    setHidden('email-off', true);
    $all('[data-owner]').forEach(function (el) { el.hidden = true; });
    $('[data-act="more-messages"]').hidden = true;
    // The next person to sign in on this phone starts at the overview, not on the last screen used.
    if (location.hash && window.history && history.replaceState) history.replaceState(null, '', location.pathname + location.search);
  }

  function signedOut() {
    if (!state.me && state.screen === 'signin') return;
    wipe();
    showSignin('You are signed out. Sign in to continue.');
  }

  function signedIn(me) {
    state.me = me;
    setText('name', me.name + ' · ' + (me.role === 'owner' ? 'Owner' : 'Staff'));
    $all('[data-owner]').forEach(function (el) { el.hidden = me.role !== 'owner'; });
    if (me.must_change_password) return showPassword(true);
    state.forced = false;
    route();
    if (state.screen !== 'overview') refreshCounts();
  }

  function showPassword(forced) {
    state.forced = forced;
    show('password');
    setText('password-why', forced
      ? 'You signed in with a temporary password. Choose your own before you go on.'
      : 'Choose a new password. Every other phone or computer you are signed in on will be signed out.');
    setHidden('current-hint', !forced);
    $('[data-act="cancel-password"]').hidden = forced;
    $all('[data-bind="password-user"]').forEach(function (i) { i.value = state.me ? state.me.email : ''; });
    showError('password-error', '');
    $('#pw-current').focus();
  }

  // ---------------------------------------------------------------- sign in and out
  function onSignin(e) {
    e.preventDefault();
    var form = e.target, btn = $('button[type="submit"]', form);
    var email = form.email.value.trim(), password = form.password.value;
    showError('signin-error', '');
    if (!email || !password) return showError('signin-error', 'Enter your email address and your password.');
    busy(btn, true);
    A.login(email, password).then(function (res) {
      busy(btn, false);
      form.password.value = '';
      if (res.ok && res.data && res.data.me) {
        form.reset();
        signedIn(res.data.me);
        return;
      }
      showError('signin-error', messageFor(res));
      form.password.focus();
    });
  }

  function onSignOut(e) {
    var btn = e.currentTarget;
    busy(btn, true);
    A.logout().then(function (res) {
      busy(btn, false);
      if (res.ok || res.status === 401) {
        wipe();
        showSignin('You are signed out.');
        return;
      }
      status(messageFor(res));
    });
  }

  function onPassword(e) {
    e.preventDefault();
    var form = e.target, btn = $('button[type="submit"]', form);
    var current = form.current.value, next = form['new'].value;
    showError('password-error', '');
    if (!current) { showError('password-error', 'Enter your current password.'); return form.current.focus(); }
    if (!next) { showError('password-error', 'Enter a new password.'); return form['new'].focus(); }
    busy(btn, true);
    A.changePassword(current, next).then(function (res) {
      busy(btn, false);
      if (res.ok && res.data) {
        form.reset();
        if (!res.data.signed_in) {
          wipe();
          showSignin('Your new password is saved. Sign in with it.');
          return;
        }
        state.note = 'Your new password is saved. Any other phone or computer you were signed in on is now signed out.';
        signedIn(res.data.me);
        return;
      }
      if (handled(res)) return;
      showError('password-error', messageFor(res));
      var field = A.errorOf(res).field;
      if (field && form[field]) form[field].focus();
    });
  }

  // ---------------------------------------------------------------- overview
  function setEmailNotice(configured) {
    state.emailOn = configured;
    setHidden('email-off', configured !== false);
  }

  function setNewCount(n) {
    state.newCount = Math.max(0, n | 0);
    setText('new-count', String(state.newCount));
    setHidden('new-count', !state.newCount);
  }

  function refreshCounts() {
    A.overview().then(function (res) {
      if (!res.ok || !res.data) return;
      setEmailNotice(res.data.email && res.data.email.configured);
      setNewCount(res.data.new_messages);
    });
  }

  var STATUS_LABEL = { draft: 'Draft · not listed', open: 'Open', closed: 'Listed · sign-up not open', past: 'Past' };

  function stat(label, value, small) {
    return h('div', null, [h('dt', { text: label }), h('dd', null, [String(value), small ? h('small', { text: small }) : null])]);
  }

  function eventCard(e) {
    var whenLine = [day(e.event_date), clock(e.start_time), e.city].filter(Boolean).join(' · ');
    var nums = [
      stat('Going', e.going, plural(e.adults, 'adult', 'adults') + ' · ' + e.youth + ' youth'),
      e.capacity != null ? stat('Spots left', Math.max(0, e.capacity - e.going), 'of ' + e.capacity) : stat('Capacity', 'No limit'),
      stat('Sign-ups', e.registrations),
      stat('Unpaid', e.unpaid_registrations, e.unpaid_registrations ? dollars(e.owed_cents) + ' owed' : (e.kind === 'paid' ? 'all settled' : e.kind + ' event')),
      stat('Volunteers', e.volunteers),
      stat('New messages', e.new_messages)
    ];
    return h('article', { class: 'ev-card st-' + e.status }, [
      h('header', null, [h('h2', { text: e.name }), h('span', { class: 'tag st-' + e.status, text: STATUS_LABEL[e.status] || e.status })]),
      h('p', { class: 'ev-when', text: whenLine }),
      h('dl', { class: 'nums' }, nums)
    ]);
  }

  function loadOverview() {
    loading();
    A.overview().then(function (res) {
      if (state.screen !== 'overview') return;
      if (!res.ok || !res.data) return failed(res);
      loaded();
      var d = res.data;
      setEmailNotice(d.email && d.email.configured);
      setNewCount(d.new_messages);

      var totals = bound('totals')[0];
      totals.textContent = '';
      totals.appendChild(h('a', { class: 'tile', href: '#messages' }, [h('b', { text: String(d.new_messages) }), h('span', { text: d.new_messages === 1 ? 'new message' : 'new messages' })]));
      totals.appendChild(h('div', { class: 'tile' }, [
        h('b', { text: String(d.pass_emails_waiting) }),
        h('span', { text: (d.pass_emails_waiting === 1 ? 'pass email waiting' : 'pass emails waiting') + (d.email && !d.email.configured ? ' for email to be turned on' : '') })
      ]));

      var box = bound('events')[0];
      box.textContent = '';
      var upcoming = d.events.filter(function (e) { return e.upcoming; });
      var past = d.events.filter(function (e) { return !e.upcoming; });
      if (!d.events.length) box.appendChild(h('p', { class: 'hint', text: 'No events yet.' }));
      upcoming.forEach(function (e) { box.appendChild(eventCard(e)); });
      if (past.length) {
        box.appendChild(h('h2', { class: 'sub', text: 'Past events' }));
        past.forEach(function (e) { box.appendChild(eventCard(e)); });
      }
    });
  }

  // ---------------------------------------------------------------- messages
  var KIND_LABEL = { contact: 'Message', booking: 'Booking', volunteer: 'Volunteer', privacy: 'Privacy note' };
  var MSG_STATUS = { 'new': 'New', read: 'Read', done: 'Done' };

  function mailto(email) {
    var at = email.lastIndexOf('@');
    if (at < 1) return null;
    return 'mailto:' + encodeURIComponent(email.slice(0, at)) + '@' + encodeURIComponent(email.slice(at + 1)) +
      '?subject=' + encodeURIComponent('Re: your message to Sunset Circuit');
  }

  function row(label, value) { return [h('dt', { text: label }), h('dd', null, [value])]; }

  function messageItem(m) {
    var preview = (m.text || '').replace(/\s+/g, ' ').trim();
    if (!preview && m.event) preview = m.event.name;
    if (preview.length > 90) preview = preview.slice(0, 88) + '…';

    var statusEl = h('span', { class: 'msg-status', text: MSG_STATUS[m.status] || m.status });
    var acts = h('div', { class: 'row msg-acts' });
    var li = h('li', { class: 'msg st-' + m.status });

    function drawActions() {
      acts.textContent = '';
      [['read', 'Mark read'], ['done', 'Mark done'], ['new', 'Mark new']].forEach(function (pair) {
        if (pair[0] === m.status) return;
        acts.appendChild(h('button', { type: 'button', class: 'btn ' + (pair[0] === 'new' ? 'alt ' : '') + 'sm', text: pair[1], onclick: function (e) { setStatus(e.currentTarget, pair[0]); } }));
      });
    }
    function setStatus(btn, to) {
      busy(btn, true);
      A.setMessageStatus(m.id, to).then(function (res) {
        busy(btn, false);
        if (!res.ok) return failed(res);
        var from = m.status;
        m.status = to;
        li.className = 'msg st-' + to;
        statusEl.textContent = MSG_STATUS[to];
        if (from === 'new' && to !== 'new') setNewCount(state.newCount - 1);
        if (from !== 'new' && to === 'new') setNewCount(state.newCount + 1);
        drawActions();
        note('Marked ' + MSG_STATUS[to].toLowerCase() + '.');
      });
    }
    drawActions();

    var kv = [];
    if (m.email) {
      var href = mailto(m.email);
      kv = kv.concat(row('Email', href ? h('a', { href: href, text: m.email }) : m.email));
    }
    if (m.phone) kv = kv.concat(row('Phone', h('a', { href: 'tel:' + m.phone.replace(/[^\d+]/g, ''), text: m.phone })));
    if (m.event) kv = kv.concat(row('Event', m.event.name + (m.event.event_date ? ' · ' + day(m.event.event_date) : '')));
    if (m.pass_code) kv = kv.concat(row('Pass code', m.pass_code));
    (m.detail_rows || []).forEach(function (r) { kv = kv.concat(row(r[0], String(r[1]))); });
    kv = kv.concat(row('Received', when(m.received_at)));

    li.appendChild(h('details', null, [
      h('summary', null, [
        h('span', { class: 'msg-top' }, [h('span', { class: 'tag k-' + m.kind, text: KIND_LABEL[m.kind] || m.kind }), statusEl, h('time', { datetime: m.received_at, text: when(m.received_at) })]),
        h('b', { class: 'msg-name', text: m.name || '(no name)' }),
        preview ? h('span', { class: 'msg-line', text: preview }) : null
      ]),
      h('div', { class: 'msg-body' }, [
        m.text ? h('p', { class: 'msg-text', text: m.text }) : null,
        h('dl', { class: 'kv' }, kv),
        acts
      ])
    ]));
    return li;
  }

  function loadMessages(more) {
    var list = bound('messages')[0], moreBtn = $('[data-act="more-messages"]');
    if (!more) { list.textContent = ''; state.next = null; moreBtn.hidden = true; }
    loading();
    busy(moreBtn, true);
    A.messages(more ? state.next : null).then(function (res) {
      busy(moreBtn, false);
      if (state.screen !== 'messages') return;
      if (!res.ok || !res.data) return failed(res);
      loaded();
      res.data.messages.forEach(function (m) { list.appendChild(messageItem(m)); });
      if (!list.children.length) list.appendChild(h('li', { class: 'hint', text: 'No messages yet.' }));
      state.next = res.data.next;
      moreBtn.hidden = !state.next;
    });
    if (!more && state.emailOn == null) refreshCounts();
  }

  // ---------------------------------------------------------------- team
  function showTemp(title, password) {
    setText('temp-title', title);
    setText('temp-password', password);
    setText('temp-copied', '');
    setHidden('temp', false);
    var box = bound('temp')[0];
    box.scrollIntoView({ block: 'start' });
    $('[data-act="copy-temp"]').focus();
  }

  function closeTemp() {
    setText('temp-password', '');
    setText('temp-copied', '');
    setHidden('temp', true);
  }

  function onCopy() {
    var code = bound('temp-password')[0], text = code.textContent;
    function selectIt() {
      var r = document.createRange();
      r.selectNodeContents(code);
      var s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
      setText('temp-copied', 'Selected. Copy it from your phone’s menu.');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { setText('temp-copied', 'Copied.'); }, selectIt);
    } else selectIt();
  }

  // Runs one team change and shows its result. confirmText is asked first when given.
  function teamAction(btn, confirmText, call, title) {
    if (confirmText && !window.confirm(confirmText)) return;
    busy(btn, true);
    call().then(function (res) {
      busy(btn, false);
      if (!res.ok) { failed(res); if (!handled(res)) loadTeam(true); return; }
      if (res.data.temporary_password) showTemp(title(res.data), res.data.temporary_password);
      if (res.data.warning) status(res.data.warning); else note('Saved.');
      loadTeam(true);
    });
  }

  function personItem(p) {
    var tags = [
      h('span', { class: 'tag ' + (p.role === 'owner' ? 'r-owner' : 'r-staff'), text: p.role === 'owner' ? 'Owner' : 'Staff' }),
      p.you ? h('span', { class: 'tag t-you', text: 'You' }) : null,
      !p.active ? h('span', { class: 'tag t-off', text: 'Deactivated' }) : null,
      p.active && p.must_change_password ? h('span', { class: 'tag t-temp', text: 'Temporary password' }) : null
    ];
    var acts = h('div', { class: 'row p-acts' });
    var item = { id: p.id, name: p.name, role: p.role, active: p.active };

    if (!p.you && p.active) {
      acts.appendChild(h('button', { type: 'button', class: 'btn sm', text: 'Reset password', onclick: function (e) {
        teamAction(e.currentTarget,
          'Give ' + p.name + ' a new temporary password? Their current password stops working and every device they are signed in on is signed out.',
          function () { return A.resetStaff(p.id); },
          function () { return 'Temporary password for ' + p.name; });
      } }));
      var toRole = p.role === 'owner' ? 'staff' : 'owner';
      acts.appendChild(h('button', { type: 'button', class: 'btn alt sm', text: p.role === 'owner' ? 'Make staff' : 'Make owner', onclick: function (e) {
        teamAction(e.currentTarget,
          toRole === 'owner' ? 'Make ' + p.name + ' an owner? Owners can change the team.' : 'Make ' + p.name + ' staff? They will no longer be able to change the team.',
          function () { return A.updateStaff({ id: p.id, name: p.name, role: toRole, active: true }); });
      } }));
      acts.appendChild(h('button', { type: 'button', class: 'btn alt sm danger', text: 'Deactivate', onclick: function (e) {
        teamAction(e.currentTarget,
          'Deactivate ' + p.name + '? They are signed out everywhere at once and cannot sign in until an owner re-activates them.',
          function () { return A.updateStaff({ id: p.id, name: p.name, role: p.role, active: false }); });
      } }));
    }
    if (!p.active) {
      acts.appendChild(h('button', { type: 'button', class: 'btn sm', text: 'Re-activate', onclick: function (e) {
        teamAction(e.currentTarget,
          'Re-activate ' + p.name + '? They get a new temporary password.',
          function () { return A.updateStaff({ id: p.id, name: p.name, role: p.role, active: true }); },
          function () { return 'Temporary password for ' + p.name; });
      } }));
    }

    var nameInput = h('input', { type: 'text', name: 'name', maxlength: '80', autocomplete: 'off', 'aria-label': 'Name for ' + p.name, value: p.name });
    var rename = h('details', { class: 'p-edit' }, [
      h('summary', { text: 'Change name' }),
      h('form', { class: 'row', novalidate: true, onsubmit: function (e) {
        e.preventDefault();
        var name = nameInput.value.trim();
        if (!name) return status('Enter a name.');
        if (name === item.name) return;
        teamAction($('button', e.target), null, function () { return A.updateStaff({ id: item.id, name: name, role: item.role, active: item.active }); });
      } }, [nameInput, h('button', { type: 'submit', class: 'btn alt sm', text: 'Save' })])
    ]);

    return h('li', { class: 'person' + (p.active ? '' : ' off') }, [
      h('div', { class: 'p-h' }, [h('b', { text: p.name })].concat(tags)),
      h('p', { class: 'p-email', text: p.email }),
      h('p', { class: 'hint', text: p.last_seen_at ? 'Last seen ' + when(p.last_seen_at) : 'Has not signed in yet' }),
      acts.children.length ? acts : null,
      rename
    ]);
  }

  function loadTeam(keepStatus) {
    var list = bound('people')[0];
    if (!keepStatus) loading();
    A.staff().then(function (res) {
      if (state.screen !== 'team') return;
      if (!res.ok || !res.data) return failed(res);
      if (!keepStatus) loaded();
      list.textContent = '';
      res.data.staff.forEach(function (p) { list.appendChild(personItem(p)); });
    });
  }

  function onAdd(e) {
    e.preventDefault();
    var form = e.target, btn = $('button[type="submit"]', form);
    var name = form.name.value.trim(), email = form.email.value.trim();
    var role = (form.querySelector('input[name="role"]:checked') || {}).value || 'staff';
    showError('add-error', '');
    if (!name) { showError('add-error', 'Enter their name.'); return form.name.focus(); }
    if (!email) { showError('add-error', 'Enter their email address.'); return form.email.focus(); }
    busy(btn, true);
    A.addStaff({ name: name, email: email, role: role }).then(function (res) {
      busy(btn, false);
      if (res.ok && res.data) {
        form.reset();
        showTemp('Temporary password for ' + res.data.staff.name + (res.data.reactivated ? ' (re-activated)' : ''), res.data.temporary_password);
        loadTeam(true);
        return;
      }
      if (handled(res)) return;
      showError('add-error', messageFor(res));
      var field = A.errorOf(res).field;
      if (field && form[field]) form[field].focus();
    });
  }

  // ---------------------------------------------------------------- wiring
  function bind() {
    $('[data-form="signin"]').addEventListener('submit', onSignin);
    $('[data-form="password"]').addEventListener('submit', onPassword);
    $('[data-form="add"]').addEventListener('submit', onAdd);
    $all('[data-act="sign-out"]').forEach(function (b) { b.addEventListener('click', onSignOut); });
    $all('[data-act="change-password"]').forEach(function (b) { b.addEventListener('click', function () { showPassword(false); }); });
    $('[data-act="cancel-password"]').addEventListener('click', function () { $('[data-form="password"]').reset(); route(); });
    $all('[data-act="refresh"]').forEach(function (b) { b.addEventListener('click', function () { load(state.screen); }); });
    $('[data-act="more-messages"]').addEventListener('click', function () { loadMessages(true); });
    $('[data-act="copy-temp"]').addEventListener('click', onCopy);
    $('[data-act="close-temp"]').addEventListener('click', closeTemp);
    $all('.pw-show').forEach(function (b) {
      b.addEventListener('click', function () {
        var input = document.getElementById(b.getAttribute('data-show'));
        var showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
        b.textContent = showing ? 'Show' : 'Hide';
        b.setAttribute('aria-pressed', showing ? 'false' : 'true');
        input.focus();
      });
    });
    window.addEventListener('hashchange', function () {
      if (state.me && !state.forced) route();
    });
    A.onSignedOut(signedOut);
    A.onPasswordChange(function () {
      if (!state.me) return;
      state.me.must_change_password = true;
      showPassword(true);
    });
  }

  function start() {
    bind();
    A.me().then(function (res) {
      if (res.ok && res.data && res.data.me) return signedIn(res.data.me);
      if (res.status === 401) return showSignin('');
      showSignin(messageFor(res));
    });
  }

  start();
})();
