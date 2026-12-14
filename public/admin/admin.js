/* The team portal's screens: sign in, set a new password, overview, a new event, one event (its sign-ups: entrants,
   payments, check-in and emailing its entrants; its results; its details), messages, the email history and team.
   A classic script. Every call to the server goes through window.SCADMIN (api.js). Everything the server sends is
   put on the page as text, never as HTML. Times are shown in America/New_York, where the events are. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var state = { me: null, screen: null, forced: false, next: null, emailOn: null, newCount: 0, note: null, passes: null, flags: null };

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
    if (screen !== 'event') stopEventTimer();
    if (screen !== 'media') stopMediaTimer();
    if (screen !== 'password') unmountPassword();
    if (state.screen === 'editor' && screen !== 'editor' && window.SCEDITOR) window.SCEDITOR.leave();
    state.screen = screen;
    document.body.setAttribute('data-now', screen);
    if (screen !== 'event') document.title = screen === 'new-event' ? 'New event · Sunset Circuit Team' : screen === 'editor' ? 'Editor Mode · Sunset Circuit Team' : 'Sunset Circuit Team';
    $all('[data-screen]').forEach(function (el) { el.hidden = el.getAttribute('data-screen') !== screen; });
    var signedIn = !!state.me;
    $all('[data-when="in"]').forEach(function (el) { el.hidden = !signedIn; });
    $all('[data-when="tabs"]').forEach(function (el) { el.hidden = !signedIn || state.forced; });
    var under = screen === 'event' || screen === 'new-event';
    var tab = under ? 'overview' : screen;
    $all('[data-tab]').forEach(function (a) {
      if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', under ? 'true' : 'page');
      else a.removeAttribute('aria-current');
    });
    $all('[data-act="change-password"]').forEach(function (b) { b.hidden = state.forced; });
    clearTimeout(statusTimer);
    setText('status', '');
    window.scrollTo(0, 0);
  }

  function route() {
    var tab = (location.hash || '#overview').slice(1);
    var m = /^event\/([a-z0-9][a-z0-9-]{0,63})(?:\/(results|details|photos))?$/.exec(tab);
    if (m) return openEvent(m[1], m[2] || 'signups');
    // Editor Mode (editor.js) has its own addresses: #editor, #editor/<group>, #editor/history, #editor/search?q=.
    var ed = /^editor(?:\/(.*))?$/.exec(tab);
    // The Media tab at one of its places, from Editor Mode's "Change".
    var mp = /^media\/(home|reel|drone|gallery|upload)$/.exec(tab);
    if (!mp && window.SCEDITOR) window.SCEDITOR.clearBack();
    if (ed) {
      show('editor');
      if (window.SCEDITOR) return window.SCEDITOR.open(ed[1] || '', { me: state.me });
      return openEditorFiles();
    }
    if (mp) {
      show('media');
      return openMedia(null, mp[1]);
    }
    if (tab === 'new-event' && state.me.role === 'owner') {
      show('new-event');
      drawNewEvent();
      loaded();
      var first = $('#n-name');
      if (first && !first.value) first.focus();
      return;
    }
    if (['overview', 'messages', 'media', 'email', 'team'].indexOf(tab) < 0) tab = 'overview';
    if ((tab === 'team' || tab === 'email') && state.me.role !== 'owner') tab = 'overview';
    show(tab);
    if (tab === 'media') return openMedia(null);
    load(tab);
  }

  // ---------------------------------------------------------------- Editor Mode's files (step 17)
  // The portal loads only what every screen needs. Editor Mode's files come the first time #editor opens, in this order,
  // once: each takes the ones before it as it runs. A file that fails, and every file after it (which ran without it),
  // is loaded again by Try again; the files before it stay.
  var EDITOR_FILES = [['/site.js', 'SCSITE'], ['/admin/editor-core.js', 'SCEDITCORE'], ['/admin/editor-layout.js', 'SCEDITLAYOUT'],
    ['/admin/editor-forms.js', 'SCEDITFORMS'], ['/admin/help.js', 'SCHELP'], ['/admin/editor-help.js', 'SCEDITHELP'], ['/admin/editor.js', 'SCEDITOR']];
  var editorFiles = { done: 0, loading: null };
  function loadEditorFiles() {
    if (editorFiles.loading) return editorFiles.loading;
    var todo = EDITOR_FILES.slice(editorFiles.done);
    editorFiles.loading = Promise.all(todo.map(function (file) {
      return new Promise(function (settle) {
        var el = document.createElement('script');
        el.src = file[0];
        el.async = false;
        el.onload = function () { settle({ el: el, ok: !!window[file[1]] }); };
        el.onerror = function () { settle({ el: el, ok: false }); };
        document.body.appendChild(el);
      });
    })).then(function (results) {
      editorFiles.loading = null;
      var i = 0;
      while (i < results.length && results[i].ok) i++;
      editorFiles.done += i;
      results.slice(i).forEach(function (r) { if (r.el.parentNode) r.el.parentNode.removeChild(r.el); });
      return i === results.length && !!window.SCEDITOR;
    });
    return editorFiles.loading;
  }
  function openEditorFiles() {
    var host = $('[data-bind="editor"]');
    function line(kids) {
      if (!host) return;
      host.textContent = '';
      host.appendChild(h('h1', { id: 'ed-h', text: 'Editor Mode' }));
      kids.forEach(function (k) { host.appendChild(k); });
    }
    line([h('p', { class: 'hint', role: 'status', text: 'Opening Editor Mode…' })]);
    return loadEditorFiles().then(function (ok) {
      if (state.screen !== 'editor' || !state.me) return;
      if (ok) {
        if (host) host.textContent = '';
        return route();
      }
      var again = h('button', { type: 'button', class: 'btn alt sm', text: 'Try again', onclick: function () { openEditorFiles(); } });
      line([h('p', { class: 'msg-err', role: 'alert', text: 'Editor Mode could not open. Check the connection and try again.' }), again]);
      again.focus();
    });
  }

  function load(tab) {
    if (tab === 'overview') loadOverview();
    else if (tab === 'messages') loadMessages(false);
    else if (tab === 'team') loadTeam();
    else if (tab === 'email') loadEmails(false);
    else if (tab === 'media') loadMedia(true);
    else if (tab === 'event') refreshPart(true);
    else if (tab === 'new-event') drawNewEvent();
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
    state.passes = null;
    cancelRuns();
    mailList = freshMailList();
    $all('form').forEach(function (f) { f.reset(); });
    $all('.pw input').forEach(function (i) { i.type = 'password'; });
    $all('.pw-show').forEach(function (b) { b.textContent = 'Show'; b.setAttribute('aria-pressed', 'false'); });
    ['events', 'totals', 'passes', 'messages', 'people', 'mails', 'unfinished'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
    ['signin-error', 'password-error', 'add-error'].forEach(function (n) { showError(n, ''); });
    closeTemp();
    clearEvent();
    clearMedia();
    if (window.SCEDITOR) window.SCEDITOR.wipe();
    nev = { dd: {}, slugTyped: false, busy: false, msg: null, field: null };
    bound('new-event').forEach(function (el) { el.textContent = ''; });
    setText('name', '');
    setText('password-user', '');
    $all('[data-bind="password-user"]').forEach(function (i) { i.value = ''; });
    setHidden('new-count', true);
    setHidden('email-off', true);
    $all('[data-owner]').forEach(function (el) { el.hidden = true; });
    $('[data-act="more-messages"]').hidden = true;
    $('[data-act="more-mails"]').hidden = true;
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
    mountPassword();
    setText('password-why', forced
      ? 'You signed in with a temporary password. Choose your own before you go on.'
      : 'Choose a new password. Every other phone or computer you are signed in on will be signed out.');
    setHidden('current-hint', !forced);
    $('[data-act="cancel-password"]').hidden = forced;
    $all('[data-bind="password-user"]').forEach(function (i) { i.value = state.me ? state.me.email : ''; });
    showError('password-error', '');
    $('#pw-current').focus();
  }

  // The change-password form lives in a <template> and is on the page only while its screen shows, so the sign-in
  // screen has exactly one password box for password managers to fill.
  function mountPassword() {
    var slot = bound('password-slot')[0];
    if (!slot || $('form', slot)) return;
    slot.appendChild(document.getElementById('password-form').content.cloneNode(true));
    $('[data-form="password"]', slot).addEventListener('submit', onPassword);
    $('[data-act="cancel-password"]', slot).addEventListener('click', function () { unmountPassword(); route(); });
  }

  function unmountPassword() {
    var slot = bound('password-slot')[0];
    if (slot) slot.textContent = '';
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
    var res = e.results_published_at ? 'Results live' : e.results ? plural(e.results, 'result', 'results') + ', not published' : 'No results yet';
    // The whole card opens the event: the link in the heading is stretched over it. The results line and "mark it
    // past" sit above the stretched link.
    return h('article', { class: 'ev-card st-' + e.status }, [
      h('header', null, [
        h('h2', null, [h('a', { class: 'ev-link', href: '#event/' + e.slug, text: e.name })]),
        h('span', { class: 'tag st-' + e.status, text: STATUS_LABEL[e.status] || e.status })
      ]),
      h('p', { class: 'ev-when', text: whenLine }),
      h('dl', { class: 'nums' }, nums),
      h('p', { class: 'ev-res' + (e.results_published_at ? ' live' : '') }, [
        h('a', { href: partHref(e.slug, 'results'), text: res }),
        e.open_claims ? h('span', { class: 'tag warn', text: plural(e.open_claims, 'claim', 'claims') + ' to check' }) : null
      ]),
      e.date_passed && state.me && state.me.role === 'owner' ? h('div', { class: 'ev-passed' }, [
        h('p', { text: 'Date passed: mark it past.' }),
        h('button', { type: 'button', class: 'btn alt sm', text: 'Mark it past', onclick: function (x) { markPast(e, x.currentTarget); } })
      ]) : null,
      h('p', { class: 'ev-go', 'aria-hidden': 'true', text: 'Entrants and check-in →' })
    ]);
  }

  // Owners: an open or closed event whose date has gone becomes past, from its card.
  function markPast(e, btn) {
    busy(btn, true);
    A.updateEvent(e.slug, e.updated_at, { status: 'past' }).then(function (res) {
      busy(btn, false);
      if (state.screen !== 'overview') return;
      if (res.ok) { state.note = e.name + ' is now past.'; return loadOverview(); }
      if (handled(res)) return;
      state.note = messageFor(res);
      loadOverview();
    });
  }

  // ---- paying online (step 7)
  // Whether paying online is on, and in which PayPal environment. Never a key or an id.
  function setPaypalState(p) {
    var el = bound('paypal-state')[0];
    if (!el) return;
    el.textContent = '';
    el.hidden = !p;
    if (!p) return;
    if (!p.configured) {
      el.appendChild(h('b', { text: 'Paying online is off.' }));
      el.appendChild(document.createTextNode(' Nobody is offered PayPal: everyone pays at check-in.'));
      return;
    }
    el.appendChild(h('b', { text: p.env === 'sandbox' ? 'Paying online is on, in PayPal sandbox (test) mode.' : 'Paying online with PayPal is on (live).' }));
    var more = [];
    if (p.env === 'sandbox') more.push('No real money moves, and only sign-ups on test addresses are marked paid.');
    if (p.webhook === false) more.push('PayPal\'s notifications are not set up, so a payment is marked paid only when the payer comes back to the pay page, and refunds made in PayPal are not seen here.');
    if (p.links_in_email === false) more.push('Emails carry no pay link until SITE_URL is set.');
    if (more.length) el.appendChild(document.createTextNode(' ' + more.join(' ')));
  }

  // A flag in plain words. amount is the payment's amount in cents; refunded what PayPal has refunded of it.
  var FLAG_WORDS = {
    amount_mismatch: function () { return 'PayPal took a different amount from what this sign-up owes, so it was not marked paid. Check the payment in PayPal: refund it there, or settle the difference.'; },
    already_paid: function (f) { return 'Paid twice: this sign-up was already paid another way when ' + dollars(f.amount_cents) + ' came in through PayPal. Refund the PayPal payment in PayPal.'; },
    signup_removed: function (f) { return dollars(f.amount_cents) + ' came in through PayPal after this sign-up was removed. Refund it in PayPal.'; },
    sandbox_real_signup: function () { return 'A sandbox (test) payment was made on a real sign-up. No money moved and nothing was changed.'; },
    partial_refund: function (f) { return dollars(f.refunded_cents) + ' of the ' + dollars(f.amount_cents) + ' PayPal payment was refunded in PayPal. The sign-up still shows paid: change it here if it should not.'; },
    reversed: function () { return 'PayPal reversed this payment: the money was taken back. The sign-up still shows paid: check in PayPal and change it here.'; },
    dispute: function () { return 'The payer opened a dispute in PayPal. The sign-up still shows paid: answer the dispute in PayPal.'; }
  };
  function flagText(f) { return (FLAG_WORDS[f.reason] || function () { return 'This PayPal payment needs a look in PayPal.'; })(f); }
  function captureLine(f) {
    return [f.capture_id ? 'PayPal capture ' + f.capture_id : null, f.environment === 'sandbox' ? 'sandbox' : null].filter(Boolean).join(' · ');
  }

  // Owners: the flagged payments on the overview, each with "Mark as dealt with".
  function drawFlags() {
    var box = bound('flags')[0], list = state.flags;
    if (!box) return;
    box.textContent = '';
    if (!state.me || state.me.role !== 'owner' || !list || !list.length) return;
    var items = list.map(function (f) {
      var where = f.event ? f.event.name + (f.event.event_date ? ' · ' + day(f.event.event_date) : '') : 'An event';
      var who = f.pass_code ? 'pass ending ' + E.normCode(f.pass_code).slice(-4) : 'a sign-up';
      return h('li', { class: 'flag' }, [
        h('p', null, [h('b', { text: where + ' · ' + who + (f.removed ? ' (removed)' : '') })]),
        h('p', { text: flagText(f) }),
        h('p', { class: 'hint', text: [captureLine(f), f.at ? 'flagged ' + when(f.at) : null].filter(Boolean).join(' · ') }),
        h('div', { class: 'row' }, [
          f.event && f.event.slug && !f.removed ? h('a', { class: 'btn alt sm', href: '#event/' + f.event.slug, text: 'Open the event' }) : null,
          h('button', { type: 'button', class: 'btn alt sm', text: 'Mark as dealt with', onclick: function (e) { resolveFlag(f, e.currentTarget); } })
        ])
      ]);
    });
    box.appendChild(h('div', { class: 'card flags-card' }, [
      h('h2', { class: 'sub', text: 'PayPal payments to check' }),
      h('p', { class: 'hint', text: 'Refunds happen in PayPal, not here. Once one is dealt with there, mark it here.' }),
      h('ul', { class: 'flag-list' }, items)
    ]));
  }

  function resolveFlag(f, btn) {
    if (!window.confirm('Mark this PayPal payment as dealt with? It leaves this list. Nothing changes in PayPal or on the sign-up.')) return;
    busy(btn, true);
    A.resolvePayment(f.id).then(function (res) {
      busy(btn, false);
      if (!res.ok || !res.data) return failed(res);
      note(res.data.changed ? 'Marked as dealt with.' : 'Already dealt with.');
      if (Array.isArray(res.data.payment_flags)) state.flags = res.data.payment_flags;
      if (state.screen === 'overview') loadOverview();
      else if (state.screen === 'event') loadEvent(false);
    });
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

      setPaypalState(d.paypal);

      var totals = bound('totals')[0];
      totals.textContent = '';
      totals.appendChild(h('a', { class: 'tile', href: '#messages' }, [h('b', { text: String(d.new_messages) }), h('span', { text: d.new_messages === 1 ? 'new message' : 'new messages' })]));
      // Owners: flagged PayPal payments nobody has dealt with yet, counted here and listed below the tiles.
      state.flags = Array.isArray(d.payment_flags) ? d.payment_flags : null;
      if (state.flags && state.flags.length) {
        totals.appendChild(h('a', { class: 'tile flagged', href: '#overview', onclick: function (e) {
          e.preventDefault();
          var f = bound('flags')[0];
          if (f && f.scrollIntoView) f.scrollIntoView({ block: 'start' });
        } }, [h('b', { text: String(state.flags.length) }), h('span', { text: state.flags.length === 1 ? 'PayPal payment to check' : 'PayPal payments to check' })]));
      }
      drawFlags();
      // Waiting passes on real addresses; the ones on test addresses are never sent, so they are counted apart.
      state.passes = d.pass_emails || { waiting: Number(d.pass_emails_waiting) || 0, test_addresses: 0, undeliverable: 0 };
      totals.appendChild(h('div', { class: 'tile', 'data-bind': 'pass-tile' }));
      drawPassTile();
      drawPasses();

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

  // ---------------------------------------------------------------- one event: entrants, payments and check-in
  // Nothing here changes on screen until the server has answered: a row shows "Saving…" while a change is on its way,
  // then what the server saved. A failed change leaves the row as it was last saved and says so; pressing again is
  // always safe, because every change is idempotent on the server.
  var E = window.SCENTRANTS;
  var REFRESH_MS = 60000;
  var WIDE = window.matchMedia ? window.matchMedia('(min-width: 1000px)') : { matches: false };
  var fmtClock = new Intl.DateTimeFormat('en-US', { timeZone: NY, hour: 'numeric', minute: '2-digit' });
  var METHODS = [['cash', 'Cash'], ['card', 'Card'], ['paypal', 'PayPal'], ['venmo', 'Venmo'], ['zelle', 'Zelle'], ['bitcoin', 'Bitcoin'], ['other', 'Other']];
  var METHOD_WORD = {};
  METHODS.forEach(function (m) { METHOD_WORD[m[0]] = m[1]; });
  var PAY_WORD = { free: 'Free', unpaid: 'Unpaid', paid: 'Paid', comp: 'Comp', refunded: 'Refunded' };
  var DIV_WORD = { adult: 'Adult', youth: 'Youth' };
  // How a sign-up paid is on its Paid tag ("Paid · Cash"), so it has no column of its own: every column fits at 1024 px.
  var COLUMNS = [['names', 'Names'], ['people', 'People'], ['email', 'Email'], ['phone', 'Phone'], ['paid', 'Paid'],
    ['total', 'Total'], ['checked_in', 'Checked in'], ['photos', 'Photos'], ['pass', 'Pass'], ['signed_up', 'Signed up']];
  var PEOPLE_FIXED = 'Adult or youth, and who is on the sign-up, cannot be changed here because they change the fee. ' +
    'To change them, remove this sign-up and sign up again on the public page.';

  // One event's state. It is replaced whole when another event opens, so an answer for the old one finds itself stale.
  function freshEvent(slug) {
    return {
      slug: slug, data: null, sig: null, loadedAt: 0, shown: false,
      query: '', filter: 'all', sort: 'names', dir: 1, openId: null, anchor: null,
      busy: {}, saving: 0, gen: 0, again: false, timer: 0,
      drafts: {}, panels: {}, errors: {}, lastKey: null, mail: freshMail(),
      // step 8: which part shows; the details being edited; the results part
      part: 'signups', base: null, dd: {}, dbusy: false, dmsg: null, dfield: null, dwarnings: null,
      res: null, rsig: null, rgen: 0, rsaving: 0, rburst: 0, ragain: false, rloadedAt: 0, rstale: false, rbusy: {}, rerr: {},
      rdrafts: {}, rpanels: {}, rpending: {}, rfailed: {}, tab: null, ropen: null, rbox: null
    };
  }
  var ev = freshEvent(null);

  function stopEventTimer() { clearInterval(ev.timer); ev.timer = 0; }

  // Forget the event: on sign-out nothing typed or loaded is left on the page.
  function clearEvent() {
    stopEventTimer();
    ev = freshEvent(null);
    ['ev-totals', 'ev-list', 'ev-when', 'ev-count', 'ev-updated', 'ev-mail', 'res', 'details'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
    setText('ev-name', 'Event');
    setHidden('ev-status', true);
    $all('[data-form="ev-tools"], [data-form="ev-filter"]').forEach(function (f) { f.reset(); });
    composeButton();
  }

  function openEvent(slug, part) {
    if (ev.slug !== slug) {
      clearEvent();
      ev = freshEvent(slug);
    }
    ev.part = part || 'signups';
    show('event');
    showPart();
    stopEventTimer();
    ev.timer = setInterval(function () { autoRefresh(); }, REFRESH_MS);
    if (ev.data) renderEvent();
    loadEvent(!ev.data && ev.part !== 'results' && ev.part !== 'photos');
    if (ev.part === 'results') {
      drawResults();
      loadResults(!ev.res);
    }
    if (ev.part === 'photos') openMedia(slug);
  }

  // True while someone is typing in a box inside the list or the email: an automatic reload would close a phone's
  // keyboard.
  function typing() {
    var a = document.activeElement;
    var boxes = [bound('ev-list')[0], bound('ev-mail')[0], bound('details')[0], ev.rbox && ev.rbox.list, bound('photos')[0], bound('media')[0]];
    var inside = a && boxes.some(function (b) { return b && b.contains(a); });
    return !!(inside && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'radio' && a.type !== 'checkbox')));
  }

  function autoRefresh() {
    if (state.screen !== 'event' || document.hidden || typing()) return;
    if (ev.part === 'results') { if (!ev.rsaving) loadResults(false); return; }
    if (ev.part === 'photos') { if (!md.saving) loadMedia(false); return; }
    if (ev.saving) return;
    loadEvent(false);
  }

  // manual: the Refresh button or the first load, which say "Loading…" and report a failure on the status line.
  // Otherwise it is quiet, and a failure only says how old the list on screen is.
  function loadEvent(manual) {
    var mine = ev;
    if (!mine.slug) return;
    if (mine.saving) { mine.again = true; return; }
    var gen = ++mine.gen;
    if (manual) loading();
    A.eventDetail(mine.slug).then(function (res) {
      if (ev !== mine || mine.gen !== gen || state.screen !== 'event') return;
      if (!res.ok || !res.data) {
        if (handled(res)) return;
        if (manual || !mine.data) failed(res);
        if (mine.data) updated(mine, false);
        return;
      }
      if (manual) loaded();
      mine.loadedAt = Date.now();
      updated(mine, true);
      var sig = JSON.stringify(res.data);
      if (sig === mine.sig) return;
      mine.sig = sig;
      mine.data = res.data;
      renderEvent();
    });
  }

  function updated(mine, ok) {
    var at = fmtClock.format(new Date(mine.loadedAt || Date.now()));
    var line = bound('ev-updated')[0];
    line.textContent = ok ? 'Updated ' + at + '.' : 'Could not reload at ' + fmtClock.format(new Date()) + '. This list is from ' + at + '.';
    line.classList.toggle('stale', !ok);
  }

  // ---- drawing
  function tile(big, small, cls) {
    return h('div', { class: 'tile' + (cls ? ' ' + cls : '') }, [h('b', { text: big }), h('span', { text: small })]);
  }

  function renderEvent() {
    var d = ev.data;
    if (!d) return;
    var e = d.event, t = d.totals;
    setText('ev-name', e.name);
    var tag = bound('ev-status')[0];
    tag.className = 'tag st-' + e.status;
    tag.textContent = STATUS_LABEL[e.status] || e.status;
    tag.hidden = false;
    setText('ev-when', [day(e.event_date), e.checkin_time ? 'check-in ' + clock(e.checkin_time) : '', e.start_time ? 'start ' + clock(e.start_time) : '',
      [e.venue, e.city].filter(Boolean).join(', ')].filter(Boolean).join(' · '));
    document.title = e.name + (ev.part !== 'signups' ? ' · ' + PART_NAMES[ev.part] : '') + ' · Sunset Circuit Team';
    showPart();
    if (ev.part === 'details') return drawDetails();
    if (ev.part !== 'signups') return;

    var box = bound('ev-totals')[0];
    box.textContent = '';
    box.appendChild(tile(t.checked_in + ' / ' + t.people, 'checked in of ' + plural(t.people, 'person', 'people') + ' coming (' + plural(t.adults, 'adult', 'adults') + ', ' + t.youth + ' youth)'));
    if (e.kind === 'paid' || t.unpaid_registrations) {
      box.appendChild(tile(String(t.unpaid_registrations), (t.unpaid_registrations === 1 ? 'sign-up unpaid' : 'sign-ups unpaid') +
        (t.unpaid_registrations ? ' · ' + dollars(t.owed_cents) + ' owed' : ''), t.unpaid_registrations ? 'owes' : null));
    } else box.appendChild(tile('Free', (e.kind === 'hosted' ? 'hosted event' : 'event') + ': nothing to pay'));
    box.appendChild(t.capacity == null ? tile('No limit', 'on places') : tile(String(t.spots_left), (t.spots_left === 1 ? 'place left' : 'places left') + ' of ' + t.capacity));
    box.appendChild(tile(String(t.registrations), t.registrations === 1 ? 'sign-up' : 'sign-ups'));
    drawMail();
    renderList();
  }

  function visibleRegs() { return E.sort(E.filter(ev.data.registrations, ev.query, ev.filter), ev.sort, ev.dir); }

  function renderList() {
    if (!ev.data) return;
    var box = bound('ev-list')[0];
    var keep = remember(box);
    var all = ev.data.registrations.length, regs = visibleRegs();
    setText('ev-count', regs.length === all ? plural(all, 'sign-up', 'sign-ups') : 'Showing ' + regs.length + ' of ' + plural(all, 'sign-up', 'sign-ups'));
    box.textContent = '';
    if (!all) box.appendChild(h('p', { class: 'hint', text: 'No sign-ups yet.' }));
    else if (!regs.length) box.appendChild(h('p', { class: 'hint', text: 'No sign-up matches. Check the spelling, or try the last four characters of the pass code.' }));
    else box.appendChild(WIDE.matches ? grid(regs) : cards(regs));
    restore(box, keep);
  }

  // Before a redraw: which row is on screen and where, and which control has the focus, so the redraw changes neither.
  function remember(box) {
    var keep = { id: null, top: 0, focus: null, start: null, end: null };
    var pick = ev.anchor ? $('[data-reg="' + ev.anchor + '"]', box) : null;
    ev.anchor = null;
    if (!pick && ev.openId) {
      var open = $('[data-reg="' + ev.openId + '"]', box);
      if (open) { var o = open.getBoundingClientRect(); if (o.bottom > 0 && o.top < window.innerHeight) pick = open; }
    }
    if (!pick) {
      var rows = $all('[data-reg]', box);
      for (var i = 0; i < rows.length; i++) if (rows[i].getBoundingClientRect().bottom > 0) { pick = rows[i]; break; }
    }
    if (pick) { keep.id = pick.getAttribute('data-reg'); keep.top = pick.getBoundingClientRect().top; }
    var a = document.activeElement;
    if (a && box.contains(a) && a.getAttribute('data-k')) {
      keep.focus = a.getAttribute('data-k');
      if (/^(text|search|email|tel)$/.test(a.type)) { keep.start = a.selectionStart; keep.end = a.selectionEnd; }
    } else if (ev.lastKey && (!a || a === document.body)) keep.focus = ev.lastKey;
    return keep;
  }

  function restore(box, keep) {
    if (keep.id && window.scrollY > 0) {
      var el = $('[data-reg="' + keep.id + '"]', box);
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - keep.top);
    }
    if (keep.focus) {
      var f = $('[data-k="' + keep.focus + '"]', box);
      if (f && f.disabled) return; // busy: the answer's redraw puts it back
      if (!f && keep.focus === ev.lastKey) f = $('[data-k="' + keep.focus.split(':')[0] + ':toggle"]', box);
      if (keep.focus === ev.lastKey) ev.lastKey = null;
      if (!f) return;
      f.focus({ preventScroll: true });
      if (keep.start != null && f.setSelectionRange) f.setSelectionRange(keep.start, keep.end);
    }
  }

  function payTag(r) {
    var s = r.payment_status;
    if (s === 'unpaid') return h('span', { class: 'tag pay-unpaid', text: 'Owes ' + dollars(r.total_cents) });
    if (s === 'paid' && paidOnline(r)) return h('span', { class: 'tag pay-paid', text: 'Paid · PayPal online' });
    if (s === 'paid') return h('span', { class: 'tag pay-paid', text: 'Paid' + (r.payment_method ? ' · ' + METHOD_WORD[r.payment_method] : '') });
    return h('span', { class: 'tag pay-' + s, text: PAY_WORD[s] || s });
  }

  function inTag(r) {
    var n = E.inCount(r), all = r.people.length;
    if (!n) return h('span', { class: 'tag in-none', text: 'Not checked in' });
    if (n < all) return h('span', { class: 'tag in-some', text: n + ' of ' + all + ' checked in' });
    return h('span', { class: 'tag in-all', text: all === 1 ? '✓ Checked in' : '✓ All ' + all + ' checked in' });
  }

  function photoTag(r) { return r.photo_permission ? null : h('span', { class: 'tag nophoto', text: 'No photos' }); }

  function regClass(r) {
    return 'reg pay-' + r.payment_status + (E.allIn(r) ? ' all-in' : '') + (ev.openId === r.id ? ' open' : '') + (ev.busy[r.id] ? ' saving' : '');
  }

  function toggle(id) {
    ev.openId = ev.openId === id ? null : id;
    ev.anchor = id;
    renderList();
  }

  function cards(regs) {
    var picks = picking();
    return h('ul', { class: 'regs' + (picks ? ' picking' : '') }, regs.map(function (r) {
      var open = ev.openId === r.id;
      return h('li', { class: regClass(r), 'data-reg': r.id, 'aria-busy': ev.busy[r.id] ? 'true' : null }, [
        picks ? pickBox(r) : null,
        h('button', { type: 'button', class: 'reg-top', 'aria-expanded': open ? 'true' : 'false', 'data-k': r.id + ':toggle', onclick: function () { toggle(r.id); } }, [
          h('span', { class: 'reg-names' }, r.people.map(function (p) {
            return h('span', { class: 'reg-p' + (p.checked_in_at ? ' in' : '') }, [p.name, ' ', h('small', { text: DIV_WORD[p.division] || p.division })]);
          })),
          h('span', { class: 'reg-tags' }, [payTag(r), inTag(r), photoTag(r)])
        ]),
        open ? body(r) : null
      ]);
    }));
  }

  // A pass code that may break after its dashes (SC-2345-<wbr>6789-<wbr>AFHK), so the grid's Pass column stays narrow.
  function codeBreaks(code) {
    var bits = String(code || '').split('-'), kids = [];
    bits.forEach(function (b, i) {
      if (i) kids.push(h('wbr'));
      kids.push(b + (i < bits.length - 1 ? '-' : ''));
    });
    return h('code', null, kids);
  }

  function sortBy(key) {
    if (ev.sort === key) ev.dir = -ev.dir;
    else { ev.sort = key; ev.dir = 1; }
    renderList();
  }

  function grid(regs) {
    var picks = picking();
    var head = h('tr', null, (picks ? [h('th', { scope: 'col', class: 'g-pick' }, [pickAllBox(regs)])] : []).concat(COLUMNS.map(function (c) {
      var on = ev.sort === c[0];
      return h('th', { scope: 'col', 'aria-sort': on ? (ev.dir === 1 ? 'ascending' : 'descending') : null }, [
        h('button', { type: 'button', class: 'th-sort', 'data-k': 'sort:' + c[0], onclick: function () { sortBy(c[0]); } }, [
          c[1], h('span', { class: 'arrow', 'aria-hidden': 'true', text: on ? (ev.dir === 1 ? ' ▲' : ' ▼') : '' })
        ])
      ]);
    })));
    var rows = [];
    regs.forEach(function (r) {
      var open = ev.openId === r.id, n = E.inCount(r);
      var adults = r.people.filter(function (p) { return p.division === 'adult'; }).length;
      rows.push(h('tr', { class: regClass(r), 'data-reg': r.id, 'aria-busy': ev.busy[r.id] ? 'true' : null }, [
        picks ? h('td', { class: 'g-pick' }, [pickBox(r)]) : null,
        h('td', { class: 'g-names' }, [h('button', { type: 'button', class: 'g-toggle', 'aria-expanded': open ? 'true' : 'false', 'data-k': r.id + ':toggle', onclick: function () { toggle(r.id); } },
          r.people.map(function (p) { return h('span', { class: 'reg-p' + (p.checked_in_at ? ' in' : '') }, [p.name, ' ', h('small', { text: DIV_WORD[p.division] || p.division })]); }))]),
        h('td', { class: 'num' }, [String(r.people.length), h('small', { text: adults + ' A · ' + (r.people.length - adults) + ' Y' })]),
        h('td', { class: 'g-email', text: r.contact_email || '' }),
        h('td', { class: 'g-phone', text: r.contact_phone || '' }),
        h('td', null, [payTag(r)]),
        h('td', { class: 'num', text: dollars(r.total_cents) }),
        h('td', null, [n === r.people.length ? h('span', { class: 'tag in-all', text: '✓ ' + n }) : n ? h('span', { class: 'tag in-some', text: n + ' of ' + r.people.length }) : h('span', { class: 'g-dim', text: 'No' })]),
        h('td', null, [r.photo_permission ? h('span', { class: 'g-dim', text: 'Yes' }) : h('span', { class: 'tag nophoto', text: 'No photos' })]),
        h('td', { class: 'g-pass' }, [codeBreaks(r.pass_code)]),
        h('td', { class: 'g-when', text: when(r.signed_up_at) })
      ]));
      if (open) rows.push(h('tr', { class: 'g-open' }, [h('td', { colspan: String(COLUMNS.length + (picks ? 1 : 0)) }, [body(r)])]));
    });
    return h('div', { class: 'grid-wrap' }, [h('table', { class: 'ev-grid' }, [
      h('caption', { class: 'sr', text: 'Sign-ups. Choose a column heading to sort by it; choose the names to open a sign-up.' }),
      h('thead', null, [head]), h('tbody', null, rows)
    ])]);
  }

  // ---- the open sign-up
  function draft(k, fallback) { return Object.prototype.hasOwnProperty.call(ev.drafts, k) ? ev.drafts[k] : fallback; }
  function dropDrafts(prefix) { Object.keys(ev.drafts).forEach(function (k) { if (k.indexOf(prefix) === 0) delete ev.drafts[k]; }); }

  function button(text, cls, k, fn, label) {
    return h('button', { type: 'button', class: 'btn ' + cls, 'data-k': k, 'aria-label': label || null, text: text, onclick: fn });
  }

  // A text box whose typing survives a redraw.
  function textBox(r, name, attrs, label, hint) {
    var k = r.id + ':' + name, id = 'f-' + r.id + '-' + name.replace(/[^a-z0-9-]/gi, '-');
    var a = { id: id, 'data-k': k, autocomplete: 'off', oninput: function (e) { ev.drafts[k] = e.target.value; } };
    Object.keys(attrs).forEach(function (x) { if (x !== 'value') a[x] = attrs[x]; });
    var input = h('input', a);
    input.value = draft(k, attrs.value == null ? '' : attrs.value);
    return h('div', { class: 'fld' }, [h('label', { for: id, text: label }), input, hint ? h('p', { class: 'hint', text: hint }) : null]);
  }

  // A row of radio buttons whose choice survives a redraw.
  function choice(r, name, options, current, label, onpick) {
    var k = r.id + ':' + name, picked = draft(k, current);
    return h('fieldset', { class: 'fld' }, [
      h('legend', { class: 'lbl', text: label }),
      h('div', { class: 'seg ' + name }, options.map(function (o) {
        return h('label', null, [h('input', { type: 'radio', name: k, value: o[0], checked: picked === o[0], 'data-k': k + ':' + o[0], onchange: function () {
          ev.drafts[k] = o[0];
          if (onpick) onpick(o[0]);
        } }), o[1]]);
      }))
    ]);
  }

  // A panel that stays open or closed across redraws.
  function panel(r, name, title, kids, cls) {
    var k = r.id + ':' + name;
    return h('details', { class: 'reg-panel' + (cls ? ' ' + cls : ''), open: !!ev.panels[k], ontoggle: function (e) { ev.panels[k] = e.target.open; } }, [
      h('summary', { 'data-k': k, text: title })
    ].concat(kids));
  }

  function body(r) {
    var owner = state.me && state.me.role === 'owner';
    var kids = [];
    if (ev.busy[r.id]) kids.push(h('p', { class: 'reg-saving', text: 'Saving…' }));
    if (ev.errors[r.id]) kids.push(h('p', { class: 'msg-err', role: 'alert', text: ev.errors[r.id] }));
    regFlags(r, owner).forEach(function (el) { kids.push(el); });
    if (r.payment_status === 'unpaid') kids.push(owes(r));
    kids.push(people(r));
    kids.push(payment(r, owner));
    kids.push(passBox(r));
    kids.push(details(r));
    if (owner) { kids.push(correct(r)); kids.push(remove(r)); }
    var wrap = h('div', { class: 'reg-body' }, kids);
    if (ev.busy[r.id]) $all('button, input, textarea, select', wrap).forEach(function (el) { el.disabled = true; });
    return wrap;
  }

  // An unpaid sign-up: what is owed, "Paid, check in" with the method in one tap, and "Check in, still owes".
  function owes(r) {
    var notIn = r.people.length - E.inCount(r);
    var lead = notIn ? 'Paid, check in' + (notIn < r.people.length ? ' the rest' : '') : 'Mark paid';
    var noteK = r.id + ':owes-note';
    return h('div', { class: 'owes', role: 'group', 'aria-label': 'Owes ' + dollars(r.total_cents) }, [
      h('p', { class: 'owes-h' }, [h('b', { text: 'Owes ' + dollars(r.total_cents) }), h('span', { text: 'Not paid yet · ' + plural(r.people.length, 'person', 'people') })]),
      h('p', { class: 'owes-lbl', text: lead + ': how did they pay?' }),
      h('div', { class: 'methods' }, METHODS.map(function (m) {
        return button(m[1], 'sm', r.id + ':owes:' + m[0], function () {
          var note = String(draft(noteK, '')).trim();
          if (note.length > 200) return rowError(r, 'The note is over 200 characters. Shorten it.');
          if (notIn) payAndCheckIn(r, m[0], note, r.id + ':owes:' + m[0]);
          else setPayment(r, 'paid', m[0], note, r.id + ':owes:' + m[0]);
        }, lead + ', paid by ' + m[1]);
      })),
      textBox(r, 'owes-note', { type: 'text', maxlength: '200' }, 'Note, optional', null),
      notIn ? button(notIn < r.people.length ? 'Check in the rest, still owes' : 'Check in, still owes', 'alt sm still-owes', r.id + ':still-owes', function () {
        checkin(r, null, true, r.id + ':still-owes');
      }) : null
    ]);
  }

  function people(r) {
    var unpaid = r.payment_status === 'unpaid', n = E.inCount(r), notIn = r.people.length - n;
    var top = [];
    if (r.people.length > 1 && notIn && !unpaid) {
      top.push(button(n ? 'Check in the other ' + notIn : 'Check in all ' + r.people.length, 'sm', r.id + ':all-in', function () { checkin(r, null, true, r.id + ':all-in'); }));
    }
    if (r.people.length > 1 && n) {
      top.push(button('Undo all', 'alt sm', r.id + ':all-out', function () {
        if (window.confirm('Undo check-in for everyone on this sign-up? Their check-in times are cleared.')) checkin(r, null, false, r.id + ':all-out');
      }));
    }
    return h('section', { class: 'reg-people', 'aria-label': 'People' }, [
      top.length ? h('div', { class: 'row reg-people-acts' }, top) : null,
      h('ul', { class: 'pp-list' }, r.people.map(function (p) {
        var k = r.id + ':p:' + p.id;
        return h('li', { class: 'pp' + (p.checked_in_at ? ' in' : '') }, [
          h('span', { class: 'pp-who' }, [h('b', { text: p.name }), h('small', { text: DIV_WORD[p.division] || p.division })]),
          h('span', { class: 'pp-state', text: p.checked_in_at ? '✓ In ' + when(p.checked_in_at) + (p.checked_in_by ? ' · ' + p.checked_in_by : '') : 'Not checked in' }),
          p.checked_in_at
            ? button('Undo', 'alt sm', k, function () { checkin(r, [p.id], false, k); }, 'Undo check-in for ' + p.name)
            : button('Check in', (unpaid ? 'alt ' : '') + 'sm', k, function () { checkin(r, [p.id], true, k); }, 'Check in ' + p.name + (unpaid ? ', still owes' : ''))
        ]);
      }))
    ]);
  }

  function paidLine(r) {
    var bits = [];
    if (r.payment_method) bits.push('by ' + METHOD_WORD[r.payment_method]);
    if (r.paid_at) bits.push('marked ' + when(r.paid_at) + (r.paid_by ? ' by ' + r.paid_by : ''));
    return bits.join(', ');
  }

  // Paid online: the sign-up's current payment is a PayPal capture (the server says so in paypal.paid_online).
  function paidOnline(r) { return !!(r.payment_status === 'paid' && r.paypal && r.paypal.paid_online); }

  function onlineLine(r) {
    var p = r.paypal.paid_online;
    return 'Paid online with PayPal ' + dollars(p.amount_cents != null ? p.amount_cents : r.total_cents) +
      (p.paid_at ? ', ' + when(p.paid_at) : '') + (p.environment === 'sandbox' ? ' (sandbox)' : '');
  }

  // A PayPal payment refunded in PayPal: the refunded sign-up's line says so.
  function refundedOnline(r) {
    return r.payment_status === 'refunded' && r.paypal && r.paypal.payments.some(function (p) { return p.status === 'refunded'; });
  }

  // The sign-up's PayPal flags in plain words, and a payment still clearing. Owners can mark a flag dealt with.
  function regFlags(r, owner) {
    var out = [];
    if (!r.paypal) return out;
    r.paypal.flags.forEach(function (f) {
      var k = r.id + ':flag:' + f.payment_id;
      out.push(h('div', { class: 'warn-box flag-box', role: 'note' }, [
        h('p', null, [h('b', { text: 'PayPal: ' }), flagText(f)]),
        captureLine(f) ? h('p', { class: 'hint', text: captureLine(f) }) : null,
        owner ? button('Mark as dealt with', 'alt sm', k, function () {
          if (!window.confirm('Mark this PayPal payment as dealt with? Nothing changes in PayPal or on the sign-up.')) return;
          run(r, k, function () { return A.resolvePayment(f.payment_id); }, function (mine, d) {
            mine.again = true;
            return d.changed ? 'Marked as dealt with.' : 'Already dealt with.';
          });
        }) : null
      ]));
    });
    var clearing = r.paypal.payments.filter(function (p) { return p.status === 'pending'; });
    if (clearing.length && r.payment_status === 'unpaid') {
      out.push(h('p', { class: 'warn-box', text: 'A PayPal payment of ' + dollars(clearing[0].amount_cents) +
        ' is still clearing in PayPal. The sign-up is marked paid by itself once PayPal completes it: do not take money for it at check-in meanwhile.' }));
    }
    return out;
  }

  function payment(r, owner) {
    var s = r.payment_status;
    if (s === 'free') return h('p', { class: 'reg-pay hint', text: 'No fee for this sign-up: nothing to pay.' });
    var online = paidOnline(r);
    var line = s === 'unpaid' ? 'Unpaid · ' + dollars(r.total_cents) + ' owed'
      : online ? onlineLine(r)
      : s === 'paid' ? 'Paid ' + dollars(r.total_cents) + (paidLine(r) ? ' ' + paidLine(r) : '')
      : s === 'comp' ? 'Comp · no charge (the fee would be ' + dollars(r.total_cents) + ')'
      : refundedOnline(r) ? 'Refunded ' + dollars(r.total_cents) + ' in PayPal · was paid online'
      : 'Refunded ' + dollars(r.total_cents) + (r.payment_method ? ' · was paid by ' + METHOD_WORD[r.payment_method] : '');
    var head = [h('p', { class: 'reg-pay' }, [h('b', { text: 'Payment: ' }), line]), r.payment_note ? h('p', { class: 'reg-note', text: 'Note: ' + r.payment_note }) : null];
    if (online && r.paypal.paid_online.capture_id) head.push(h('p', { class: 'reg-note', text: 'PayPal capture ' + r.paypal.paid_online.capture_id }));
    if (!owner && (s === 'comp' || s === 'refunded')) return h('section', { class: 'reg-paybox' }, head.concat(h('p', { class: 'hint', text: 'Only an owner can change a comp or refunded sign-up.' })));
    if (!owner && s === 'unpaid') return h('section', { class: 'reg-paybox' }, head);
    if (!owner && online) return h('section', { class: 'reg-paybox' }, head.concat(h('p', { class: 'hint', text: 'Paid online. Only an owner can change it.' })));

    var options = [['unpaid', 'Unpaid'], ['paid', 'Paid']];
    if (owner) options.push(['comp', 'Comp']);
    if (owner && (s === 'paid' || s === 'refunded')) options.push(['refunded', 'Refunded']);
    var picked = draft(r.id + ':pay-status', s);
    var methodBox = choice(r, 'pay-method', METHODS, r.payment_method, 'How they paid');
    var noteBox = textBox(r, 'pay-note', { type: 'text', maxlength: '200', value: r.payment_note || '' }, 'Note, optional', null);
    function shape(to) { methodBox.hidden = to !== 'paid'; noteBox.hidden = to === 'unpaid'; }
    var statusBox = choice(r, 'pay-status', options, s, 'Status', shape);
    shape(picked);
    var form = h('form', { class: 'pay-form', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var to = draft(r.id + ':pay-status', s);
      var method = to === 'paid' ? draft(r.id + ':pay-method', r.payment_method) : null;
      var note = to === 'unpaid' ? null : String(draft(r.id + ':pay-note', r.payment_note || '')).trim();
      if (to === 'paid' && !method) return rowError(r, 'Choose how they paid.');
      if (note && note.length > 200) return rowError(r, 'The note is over 200 characters. Shorten it.');
      if (online && !window.confirm('This sign-up was paid online with PayPal. The money is still in PayPal: changing it here moves no money, ' +
        'and a refund happens in PayPal. Save the change anyway?')) return;
      if (to === 'unpaid' && s !== 'unpaid' && !window.confirm('Mark this sign-up unpaid? How it was paid, the note and the time are cleared.')) return;
      if (to === 'refunded' && s !== 'refunded' && !window.confirm('Mark ' + dollars(r.total_cents) + ' as refunded? Do this once the money is back with them.')) return;
      if (to === 'comp' && s !== 'comp' && !window.confirm('Mark this sign-up comp? They owe nothing.')) return;
      setPayment(r, to, method, note, r.id + ':pay-save');
    } }, [online ? h('p', { class: 'warn-box', text: 'Paid online with PayPal. The money is in PayPal: changing this here does not refund it. Refund in PayPal first; a full refund there marks this sign-up refunded by itself.' }) : null,
      statusBox, methodBox, noteBox, h('button', { type: 'submit', class: 'btn sm', 'data-k': r.id + ':pay-save', text: 'Save payment' })]);
    return h('section', { class: 'reg-paybox' }, head.concat(panel(r, 'pay', s === 'unpaid' ? 'Other payment changes' : 'Change payment', [form])));
  }

  function details(r) {
    var kv = [];
    if (r.contact_email) {
      var href = mailto(r.contact_email, 'Sunset Circuit: ' + ev.data.event.name);
      kv = kv.concat(row('Email', href ? h('a', { href: href, text: r.contact_email }) : r.contact_email));
    }
    kv = kv.concat(row('Phone', r.contact_phone ? h('a', { href: 'tel:' + r.contact_phone.replace(/[^\d+]/g, ''), text: r.contact_phone }) : 'None given'));
    kv = kv.concat(row('Pass code', h('code', { text: r.pass_code })));
    kv = kv.concat(row('Signed up', when(r.signed_up_at)));
    kv = kv.concat(row('Total', dollars(r.total_cents) + ' for ' + plural(r.people.length, 'person', 'people')));
    kv = kv.concat(row('Waiver signed by', r.waiver_name || 'Not recorded'));
    kv = kv.concat(row('Waiver', waiverLine(r)));
    kv = kv.concat(row('Photos', r.photo_permission ? 'Allowed' : h('b', { class: 'no-photos', text: 'No photos of anyone on this sign-up' })));
    kv = kv.concat(row('News emails', r.news_opt_in ? 'Yes' : 'No'));
    kv = kv.concat(row('Privacy note', r.privacy_note ? h('span', { class: 'pre', text: r.privacy_note }) : 'None'));
    var box = h('dl', { class: 'kv reg-kv' }, kv);
    var ans = answersBox(r);
    return ans ? h('div', null, [ans, box]) : box;
  }

  // Step 15: the waiver this sign-up accepted, with "Read it" (its words exactly as step 3 showed them).
  function waiverLine(r) {
    if (!r.waiver || r.waiver.version == null) return 'Signed before waiver versions were kept.';
    var k = r.id + ':waiver';
    return h('span', { class: 'waiver-line' }, [
      h('span', { text: 'Accepted the waiver of version ' + r.waiver.version + (r.waiver.version === 0 ? ' (the original words)' : '') + ' ' }),
      button('Read it', 'alt sm', k, function () { waiverOpen(r.waiver.id, r.waiver.version, k); }, 'Read it: the waiver this sign-up accepted')
    ]);
  }

  // The waiver window: a dialog with the title, the short text and the full text, as plain text with line breaks.
  function waiverOpen(id, version, k) {
    var d = $('#waiver-dlg');
    if (!d) {
      d = h('dialog', { id: 'waiver-dlg', class: 'adm-dlg', 'aria-labelledby': 'waiver-dlg-h' });
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
      document.body.appendChild(d);
    }
    // The list may have been drawn again meanwhile: focus goes back to the button as it is now.
    d.onclose = function () { var b = $('[data-k="' + k + '"]'); if (b) b.focus(); };
    function fill(kids) {
      d.textContent = '';
      d.appendChild(h('div', { class: 'adm-dlg-in' }, [
        h('header', { class: 'adm-dlg-h' }, [
          h('div', null, [h('p', { class: 'kicker', text: 'Waiver, version ' + version }), h('h2', { id: 'waiver-dlg-h', tabindex: '-1', text: 'The waiver they accepted' })]),
          h('button', { type: 'button', class: 'btn alt sm', text: 'Close', onclick: function () { d.close(); } })
        ]),
        h('div', { class: 'adm-dlg-b' }, kids)
      ]));
    }
    fill([h('p', { class: 'hint', text: 'Loading…' })]);
    if (!d.open) d.showModal();
    $('#waiver-dlg-h').focus();
    A.waiver(id).then(function (res) {
      if (!d.open) return;
      var w = res.ok && res.data && res.data.waiver;
      if (!w) {
        var e = A.errorOf(res);
        fill([h('p', { class: 'msg-err', role: 'alert', text: (e && e.message) || (res.status ? 'The waiver could not be loaded. Try again.' : 'The portal could not be reached. Check the connection and try again.') })]);
        return;
      }
      fill([
        h('h3', { class: 'pre', text: w.title }),
        h('p', { class: 'pre', text: w.text }),
        h('p', { class: 'pre', text: w.full }),
        w.first_used_at ? h('p', { class: 'hint', text: 'First accepted ' + when(w.first_used_at) + '.' }) : null
      ]);
      $('#waiver-dlg-h').focus();
    });
  }

  // Step 15: the answers to the forms' questions, as they were asked: the sign-up's own, then each person's under their
  // name. "–" for a question left unanswered. Nothing when the sign-up was asked nothing.
  function answerRows(list) {
    return h('dl', { class: 'kv ans-kv' }, list.reduce(function (kv, a) { return kv.concat(row(a.label, a.shown ? h('span', { class: 'pre', text: a.shown }) : '–')); }, []));
  }
  function answersBox(r) {
    var own = r.answers || [], people = r.people.filter(function (p) { return p.answers && p.answers.length; });
    if (!own.length && !people.length) return null;
    var kids = [h('h3', { class: 'ans-h', text: 'Answers' })];
    if (own.length) kids.push(answerRows(own));
    people.forEach(function (p) { kids.push(h('h4', { class: 'ans-who', text: p.name })); kids.push(answerRows(p.answers)); });
    return h('section', { class: 'reg-answers', 'aria-label': 'Answers' }, kids);
  }

  // Owners: correct the contact email, the phone and each person's name.
  function correct(r) {
    var form = h('form', { class: 'fix-form', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var email = String(draft(r.id + ':c-email', r.contact_email || '')).trim();
      var phone = String(draft(r.id + ':c-phone', r.contact_phone || '')).trim();
      var names = r.people.map(function (p) { return { id: p.id, name: String(draft(r.id + ':c-name:' + p.id, p.name)).trim() }; });
      if (!email) return rowError(r, 'Enter the contact email address.');
      for (var i = 0; i < names.length; i++) if (!names[i].name) return rowError(r, 'Enter a name for each person.');
      var k = r.id + ':c-save';
      var newAddress = email.toLowerCase() !== String(r.contact_email || '').toLowerCase();
      run(r, k, function () { return A.updateRegistration(r.id, { email: email, phone: phone, people: names }); }, function (mine, d) {
        dropDrafts(r.id + ':c-');
        mine.panels[r.id + ':correct'] = false;
        if (!d.changed) return 'Nothing to change: it already says that.';
        if (!newAddress) return 'Corrected.';
        mine.again = true; // reload, so the pass email line knows the pass went to the old address
        return r.pass_email && r.pass_email.last_sent_at
          ? 'Corrected. Their pass went to the old address: use “Send the pass to the new address” if they need it.'
          : 'Corrected.';
      });
    } }, [
      textBox(r, 'c-email', { type: 'email', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', maxlength: '254', value: r.contact_email || '' }, 'Contact email'),
      textBox(r, 'c-phone', { type: 'tel', inputmode: 'tel', maxlength: '30', value: r.contact_phone || '' }, 'Phone', 'Leave it empty to remove it.')
    ].concat(r.people.map(function (p, i) {
      return textBox(r, 'c-name:' + p.id, { type: 'text', maxlength: '80', value: p.name }, 'Person ' + (i + 1) + ' (' + (DIV_WORD[p.division] || p.division).toLowerCase() + ')');
    })).concat([
      h('p', { class: 'hint fixed', text: PEOPLE_FIXED }),
      h('button', { type: 'submit', class: 'btn sm', 'data-k': r.id + ':c-save', text: 'Save corrections' })
    ]));
    return panel(r, 'correct', 'Correct email, phone or names', [form]);
  }

  // Owners: remove the sign-up. Asks for the last four characters of the pass code, and first says so if it is paid.
  function remove(r) {
    var ackK = r.id + ':remove-ok', paidKey = 'paid:' + r.paid_at + ':' + r.payment_method;
    var kids = [];
    if (r.payment_status === 'paid' && ev.panels[ackK] !== paidKey) {
      kids.push(h('p', { class: 'warn-box', text: paidOnline(r)
        ? onlineLine(r) + (r.paypal.paid_online.capture_id ? ' (capture ' + r.paypal.paid_online.capture_id + ')' : '') +
          '. Refund it in PayPal first: removing the sign-up does not give the money back, and a refund cannot be made from here.'
        : 'This sign-up is marked paid: ' + dollars(r.total_cents) + (paidLine(r) ? ' ' + paidLine(r) : '') +
          '. Removing it does not give any money back. Settle that with them first.' }));
      kids.push(button('I understand, go on', 'alt sm', r.id + ':remove-go', function () {
        ev.panels[ackK] = paidKey;
        renderList();
        var code = $('[data-k="' + r.id + ':rm-code"]');
        if (code) code.focus();
      }));
    } else {
      var n = r.people.length;
      kids.push(h('p', { class: 'hint', text: 'This deletes the sign-up and its ' + plural(n, 'person', 'people') + ' and frees ' + plural(n, 'place', 'places') +
        ' at once. It cannot be undone: to put them back, they sign up again on the public page.' }));
      kids.push(h('p', { class: 'hint', text: 'Their privacy note, if they left one, is deleted with it. In the email history their address is ' +
        'blanked, and so is the text of their pass email and of any team notice about them: the history keeps only whether each email went, and when.' }));
      kids.push(h('form', { class: 'rm-form', novalidate: true, onsubmit: function (e) {
        e.preventDefault();
        var code = E.normCode(draft(r.id + ':rm-code', ''));
        var reason = String(draft(r.id + ':rm-reason', '')).trim();
        if (code !== E.normCode(r.pass_code).slice(-4)) return rowError(r, 'Those are not the last four characters of this pass code. Check the pass code above.');
        if (!reason) return rowError(r, 'Say why it is being removed.');
        if (reason.length > 200) return rowError(r, 'The reason is over 200 characters. Shorten it.');
        var seen = r.payment_status;
        run(r, r.id + ':rm-save', function () { return A.removeRegistration(r.id, reason, seen); }, function (mine, d) {
          mine.data.registrations = mine.data.registrations.filter(function (x) { return x.id !== r.id; });
          if (mine.openId === r.id) mine.openId = null;
          dropDrafts(r.id + ':');
          return 'Removed the sign-up ending ' + E.normCode(r.pass_code).slice(-4) + '. ' + plural(n, 'place is', 'places are') + ' free again.';
        }, function (mine, res) {
          if (A.errorOf(res).code === 'payment_changed') delete mine.panels[ackK];
        });
      } }, [
        textBox(r, 'rm-code', { type: 'text', maxlength: '20', autocapitalize: 'characters', spellcheck: 'false' }, 'Last four characters of the pass code'),
        textBox(r, 'rm-reason', { type: 'text', maxlength: '200' }, 'Why it is being removed', 'Kept in the team log with the pass code and the numbers, without names or contact details.'),
        h('button', { type: 'submit', class: 'btn sm danger', 'data-k': r.id + ':rm-save', text: 'Remove this sign-up' })
      ]));
    }
    return panel(r, 'remove', 'Remove this sign-up', kids, 'danger-panel');
  }

  // ---- changes
  function rowError(r, text) {
    ev.errors[r.id] = text;
    status(text);
    renderList();
  }

  function failText(res) {
    if (!res || res.status === 0) {
      return 'Not confirmed: the portal could not be reached, so this change may not have been saved. The sign-up shows what was last ' +
        'confirmed, and the list reloads when the connection is back. Pressing again is safe.';
    }
    return 'Not saved. ' + (A.errorOf(res).message || 'Something went wrong.') + ' The sign-up shows what was last saved. Pressing again is safe.';
  }

  // Sends one change for a sign-up. call() answers like any SCADMIN call; done(mine, data) returns the note to show.
  // The row is busy until the answer comes: no other change to it can start, and no reload runs meanwhile.
  function run(r, key, call, done, failedToo) {
    var mine = ev;
    if (mine.busy[r.id]) return;
    mine.busy[r.id] = true;
    mine.saving++;
    mine.gen++; // an older reload still on its way would draw the row as it was before this change
    mine.lastKey = key;
    delete mine.errors[r.id];
    renderList();
    call().then(function (res) {
      delete mine.busy[r.id];
      mine.saving--;
      if (ev !== mine || !state.me) return;
      if (res.ok && res.data) {
        apply(mine, res.data);
        var text = done(mine, res.data, res);
        if (res.partial) { mine.errors[r.id] = res.partial; status(res.partial); mine.again = true; } else if (text) note(text);
      } else if (!handled(res)) {
        var why = (failedToo && failedToo(mine, res)) || failText(res);
        mine.errors[r.id] = why;
        status(why);
        mine.again = true;
      }
      mine.sig = null;
      if (state.screen === 'event') renderEvent();
      mine.lastKey = null;
      if (!mine.saving && mine.again) { mine.again = false; loadEvent(false); }
    });
  }

  function apply(mine, d) {
    if (d.registration) {
      mine.data.registrations = mine.data.registrations.map(function (x) {
        if (x.id !== d.registration.id) return x;
        // A change answers the sign-up without its pass email line: keep the one on screen until the next reload.
        if (!('pass_email' in d.registration) && 'pass_email' in x) d.registration.pass_email = x.pass_email;
        // Only a payment change answers its PayPal payments: keep the ones on screen otherwise.
        if (!('paypal' in d.registration) && 'paypal' in x) d.registration.paypal = x.paypal;
        return d.registration;
      });
    }
    if (d.totals) mine.data.totals = d.totals;
  }

  function checkin(r, ids, on, key) {
    run(r, key, function () { return A.checkin(r.id, ids, on); }, function (mine, d) {
      if (!d.changed) return on ? 'Already checked in. Nothing changed.' : 'Already not checked in. Nothing changed.';
      var who = ids && ids.length === 1 ? r.people.filter(function (p) { return p.id === ids[0]; }).map(function (p) { return p.name; })[0] : null;
      if (on) return 'Checked in ' + (who || plural(d.changed, 'person', 'people')) + '.';
      return 'Check-in undone for ' + (who || plural(d.changed, 'person', 'people')) + '.';
    });
  }

  function payNote(d, to, method) {
    if (!d.changed) return 'Already saved that way. Nothing changed.';
    if (to === 'paid') return 'Marked paid by ' + METHOD_WORD[method] + '.';
    return 'Marked ' + PAY_WORD[to].toLowerCase() + '.';
  }

  function setPayment(r, to, method, note, key) {
    run(r, key, function () { return A.setPayment(r.id, to, method, note); }, function (mine, d) {
      dropDrafts(r.id + ':pay-');
      dropDrafts(r.id + ':owes-');
      mine.panels[r.id + ':pay'] = false;
      return payNote(d, to, method);
    });
  }

  // "Paid, check in": the payment is saved first, then everyone not yet in is checked in. If the check-in fails, the
  // row shows the payment (it was saved) and says the check-in was not.
  function payAndCheckIn(r, method, note, key) {
    var paid = null;
    run(r, key, function () {
      return A.setPayment(r.id, 'paid', method, note).then(function (res) {
        if (!res.ok || !res.data) return res;
        paid = res.data;
        return A.checkin(r.id, null, true).then(function (res2) {
          if (res2.ok && res2.data) return res2;
          if (handled(res2)) return res2;
          return { ok: true, status: 200, data: paid, partial: 'Marked paid by ' + METHOD_WORD[method] + ', but the check-in was ' +
            (res2.status === 0 ? 'not confirmed: the portal could not be reached' : 'not saved: ' + (A.errorOf(res2).message || 'something went wrong')) +
            '. Press Check in to try again.' };
        });
      });
    }, function (mine, d) {
      dropDrafts(r.id + ':owes-');
      return 'Marked paid by ' + METHOD_WORD[method] + ' and checked in ' + plural(d.changed, 'person', 'people') + '.';
    });
  }

  function onExport(e) {
    var btn = e.currentTarget;
    busy(btn, true);
    status('Preparing the CSV…');
    A.exportCsv(ev.slug).then(function (res) {
      busy(btn, false);
      if (!res.ok || !res.file) return failed(res);
      var url = URL.createObjectURL(res.file.blob);
      var a = h('a', { href: url, download: res.file.name, class: 'sr' });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      note('Downloaded ' + res.file.name + '.');
    });
  }

  function bindEvent() {
    var tools = $('[data-form="ev-tools"]');
    tools.addEventListener('submit', function (e) { e.preventDefault(); $('#ev-q').blur(); });
    $('#ev-q').addEventListener('input', function (e) {
      ev.query = e.target.value;
      if (!ev.data) return;
      var regs = E.filter(ev.data.registrations, ev.query, ev.filter);
      if (regs.length === 1 && ev.query.trim()) ev.openId = regs[0].id; // one match: open it, ready to check in
      renderList();
    });
    var filters = $('[data-form="ev-filter"]');
    filters.addEventListener('submit', function (e) { e.preventDefault(); });
    $all('input[name="show"]', filters).forEach(function (i) {
      i.addEventListener('change', function () { ev.filter = i.value; renderList(); });
    });
    $('[data-act="export"]').addEventListener('click', onExport);
    $('[data-act="compose"]').addEventListener('click', toggleCompose);
    var onWide = function () { if (state.screen === 'event') renderList(); };
    if (WIDE.addEventListener) WIDE.addEventListener('change', onWide); else if (WIDE.addListener) WIDE.addListener(onWide);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden || !state.me) return;
      if (state.screen === 'media') { if (!md.saving && !typing()) loadMedia(false); return; }
      if (state.screen !== 'event') return;
      if (ev.part === 'results') { if (!ev.rsaving) loadResults(false); }
      else if (ev.part === 'photos') { if (!md.saving && !typing()) loadMedia(false); }
      else if (!ev.saving) loadEvent(false);
    });
  }

  // ---------------------------------------------------------------- one event: its four parts (steps 8 and 9)
  // Sign-ups (#event/<slug>), Results (#event/<slug>/results), Details (#event/<slug>/details) and, from step 9, Photos
  // (#event/<slug>/photos, drawn by the photos and videos section below). Each part loads and
  // reloads on its own; the header above them comes from GET event.
  var R = window.SCRULES;
  var PART_NAMES = { signups: 'Sign-ups', results: 'Results', details: 'Details', photos: 'Photos' };

  function partHref(slug, part) { return '#event/' + slug + (part && part !== 'signups' ? '/' + part : ''); }
  function isOwner() { return !!(state.me && state.me.role === 'owner'); }

  function showPart() {
    var p = ev.part || 'signups';
    $all('[data-ev-part]').forEach(function (a) {
      var mine = a.getAttribute('data-ev-part');
      a.setAttribute('href', partHref(ev.slug, mine));
      if (mine === p) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $all('[data-ev-view]').forEach(function (v) { v.hidden = v.getAttribute('data-ev-view') !== p; });
  }

  // The Refresh button, the timer and coming back to the tab reload the part on screen.
  function refreshPart(manual) {
    if (ev.part === 'results') return loadResults(manual);
    if (ev.part === 'photos') return loadMedia(manual);
    loadEvent(manual);
  }

  // Before a redraw: the first row on screen and where it is, and the box that has the focus, so the redraw moves
  // neither. rowAttr names the attribute that marks a row.
  function keepPlace(box, rowAttr) {
    var keep = { id: null, top: 0, focus: null, start: null, end: null };
    var rows = $all('[' + rowAttr + ']', box);
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getBoundingClientRect().bottom > 0) { keep.id = rows[i].getAttribute(rowAttr); keep.top = rows[i].getBoundingClientRect().top; break; }
    }
    var a = document.activeElement;
    if (a && box.contains(a) && a.getAttribute('data-k')) {
      keep.focus = a.getAttribute('data-k');
      if (/^(text|search|email|tel)$/.test(a.type)) { keep.start = a.selectionStart; keep.end = a.selectionEnd; }
    }
    return keep;
  }
  function putBack(box, rowAttr, keep) {
    if (keep.id && window.scrollY > 0) {
      var el = $('[' + rowAttr + '="' + keep.id + '"]', box);
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - keep.top);
    }
    if (!keep.focus) return;
    var f = $('[data-k="' + keep.focus + '"]', box);
    if (!f || f.disabled) return;
    f.focus({ preventScroll: true });
    if (keep.start != null && f.setSelectionRange) f.setSelectionRange(keep.start, keep.end);
  }

  // ---------------------------------------------------------------- an event's details: owners edit, staff read
  // The form shows the event as it was when editing began (ev.base) with what was typed over it (ev.dd). Saving sends
  // only what differs from ev.base, with ev.base's updated_at: if someone saved the event meanwhile, nothing is saved
  // and the event as it is now is shown instead. A reload never moves ev.base while something is typed.
  var EV_KIND_WORD = { free: 'Free', paid: 'Paid', hosted: 'Hosted' };
  var EV_STATUS_OPTIONS = [['draft', 'Draft'], ['open', 'Open'], ['closed', 'Closed'], ['past', 'Past']];
  var EV_STATUS_HINT = {
    draft: 'Not on the site. An event with sign-ups cannot go back to a draft.',
    open: 'On the site, and people can sign up. Only for an event dated today or later.',
    closed: 'On the site as "Sign-up opens soon". Nobody can sign up.',
    past: 'On the site with the past events, once its date has come.'
  };
  var SCHEDULE_MAX = 20;
  var EVENT_FORM_FIELDS = ['name', 'event_date', 'status', 'checkin_time', 'start_time', 'sunset_time', 'venue', 'address', 'city', 'kind',
    'fee_adult_cents', 'fee_youth_cents', 'capacity', 'host_fee_cents', 'host_up_to', 'challenges', 'schedule'];
  var CHALLENGE_LIST = [['run', '400m Run'], ['pushups', 'Pushups'], ['squats', 'Squat Jumps'], ['plank', 'Plank']];

  function centsText(c) {
    if (c == null) return '';
    var n = Number(c) || 0;
    return n % 100 ? (n / 100).toFixed(2) : String(n / 100);
  }
  // "30", "30.5", "$30.00" -> cents. '' -> empty. Anything else -> NaN.
  function readDollars(s) {
    var t = String(s == null ? '' : s).replace(/[\s$,]/g, '');
    if (!t) return null;
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return NaN;
    return Math.round(parseFloat(t) * 100);
  }
  function readCount(s) {
    var t = String(s == null ? '' : s).trim();
    if (!t) return null;
    return /^\d{1,5}$/.test(t) ? +t : NaN;
  }
  function oneLine(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  // The form's text for each field of an event.
  function formOf(e, k) {
    if (k === 'fee_adult_cents' || k === 'fee_youth_cents' || k === 'host_fee_cents') return centsText(e[k]);
    if (k === 'capacity' || k === 'host_up_to') return e[k] == null ? '' : String(e[k]);
    if (k === 'challenges') return (e.challenges || []).slice();
    if (k === 'schedule') return (e.schedule || []).map(function (l) { return { time: l.time || '', title: l.title || '', note: l.note || '' }; });
    return e[k] == null ? '' : String(e[k]);
  }

  // What the form says now, as the server takes it: { value } or { error, field }.
  function wireOf(get) {
    var v = {}, k;
    v.name = oneLine(get('name'));
    v.event_date = get('event_date') || null;
    v.status = get('status');
    ['checkin_time', 'start_time', 'sunset_time'].forEach(function (t) { v[t] = get(t) || null; });
    ['venue', 'address', 'city'].forEach(function (t) { v[t] = oneLine(get(t)) || null; });
    v.kind = get('kind');
    var fa = readDollars(get('fee_adult_cents')), fy = readDollars(get('fee_youth_cents'));
    if (v.kind === 'paid') {
      if (fa !== fa) return { error: 'Give the adult fee in dollars, such as 30 or 12.50.', field: 'fee_adult_cents' };
      if (fy !== fy) return { error: 'Give the youth fee in dollars, such as 15, or 0.', field: 'fee_youth_cents' };
      v.fee_adult_cents = fa || 0;
      v.fee_youth_cents = fy || 0;
    } else { v.fee_adult_cents = 0; v.fee_youth_cents = 0; }
    var cap = readCount(get('capacity'));
    if (cap !== cap || cap === 0) return { error: 'Capacity is a number of people from 1 to 2000, or empty for no limit.', field: 'capacity' };
    v.capacity = cap;
    if (v.kind === 'hosted') {
      var hf = readDollars(get('host_fee_cents')), hu = readCount(get('host_up_to'));
      if (hf !== hf) return { error: 'Give the host fee in dollars, or leave it empty.', field: 'host_fee_cents' };
      if (hu !== hu || hu === 0) return { error: 'How many guests the host fee covers: a number, or empty.', field: 'host_up_to' };
      v.host_fee_cents = hf;
      v.host_up_to = hu;
    } else { v.host_fee_cents = null; v.host_up_to = null; }
    var picked = get('challenges') || [];
    // in the event's own order: the order they are run on the night, and the board's tabs
    var known = CHALLENGE_LIST.map(function (c) { return c[0]; });
    v.challenges = picked.filter(function (c, i) { return known.indexOf(c) >= 0 && picked.indexOf(c) === i; });
    if (!v.challenges.length) return { error: 'Choose at least one challenge.', field: 'challenges' };
    var lines = [];
    var sched = get('schedule') || [];
    for (k = 0; k < sched.length; k++) {
      var l = sched[k], title = oneLine(l.title), noteText = oneLine(l.note);
      if (!l.time && !title && !noteText) continue; // an empty line is left out
      if (!/^\d{2}:\d{2}$/.test(l.time || '')) return { error: 'Schedule line ' + (k + 1) + ': give it a time.', field: 'schedule' };
      if (!title) return { error: 'Schedule line ' + (k + 1) + ': give it a title.', field: 'schedule' };
      lines.push({ time: l.time, title: title, note: noteText || null, n: k });
    }
    // in time order, as the server keeps it; lines at the same time keep their order
    lines.sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : a.n - b.n; });
    v.schedule = lines.map(function (l) { return { time: l.time, title: l.title, note: l.note }; });
    return { value: v };
  }
  function same(a, b) { return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b); }

  function dget(k) {
    if (Object.prototype.hasOwnProperty.call(ev.dd, k)) return ev.dd[k];
    return formOf(ev.base, k);
  }
  function dirty() { return Object.keys(ev.dd).length > 0; }

  // { changed: { field: value }, error, field }.
  function detailChanges() {
    var now = wireOf(dget), was = wireOf(function (k) { return formOf(ev.base, k); });
    if (now.error) return now;
    var changed = {};
    EVENT_FORM_FIELDS.forEach(function (k) {
      if (!was.value || !same(now.value[k], was.value[k])) changed[k] = now.value[k];
    });
    return { changed: changed };
  }

  function dfield(name, label, attrs, hint) {
    var id = 'd-' + name.replace(/_/g, '-');
    var a = { id: id, name: name, 'data-k': 'd:' + name, autocomplete: 'off', oninput: function (e) { ev.dd[name] = e.target.value; detailNotes(); } };
    Object.keys(attrs || {}).forEach(function (x) { a[x] = attrs[x]; });
    var input = h('input', a);
    input.value = dget(name);
    return h('div', { class: 'fld' + (ev.dfield === name ? ' bad' : '') }, [h('label', { for: id, text: label }), input, hint ? h('p', { class: 'hint', text: hint }) : null]);
  }
  function dchoice(name, label, options, hint, disabled) {
    var picked = dget(name);
    return h('fieldset', { class: 'fld' + (ev.dfield === name ? ' bad' : '') }, [
      h('legend', { class: 'lbl', text: label }),
      h('div', { class: 'seg' }, options.map(function (o) {
        return h('label', null, [h('input', { type: 'radio', name: 'd-' + name, value: o[0], checked: picked === o[0], disabled: disabled, 'data-k': 'd:' + name + ':' + o[0], onchange: function () {
          ev.dd[name] = o[0];
          drawDetails();
        } }), o[1]]);
      })),
      hint ? h('p', { class: 'hint', 'data-hint': name, text: hint }) : null
    ]);
  }

  // The board shows the challenges in the event's order; one ticked later goes last.
  function chOrderText(picked) {
    var names = picked.map(function (c) { return (CHALLENGE_LIST.filter(function (x) { return x[0] === c; })[0] || [c, c])[1]; });
    return (names.length ? 'On the site in this order: ' + names.join(', ') + '. One you tick goes last. ' : '') +
      'A challenge that has results on this event cannot be taken off.';
  }
  function challengeBoxes(readonly) {
    var picked = dget('challenges');
    return h('fieldset', { class: 'fld' + (ev.dfield === 'challenges' ? ' bad' : '') }, [
      h('legend', { class: 'lbl', text: 'Challenges' }),
      h('div', { class: 'checks' }, CHALLENGE_LIST.map(function (c) {
        return h('label', { class: 'check' }, [h('input', { type: 'checkbox', value: c[0], checked: picked.indexOf(c[0]) >= 0, disabled: readonly, 'data-k': 'd:ch:' + c[0], onchange: function (e) {
          var now = dget('challenges').filter(function (x) { return x !== c[0]; });
          if (e.target.checked) now.push(c[0]);
          ev.dd.challenges = now;
          var hint = $('[data-bind="d-ch-order"]'); if (hint) hint.textContent = chOrderText(now);
          detailNotes();
        } }), c[1]]);
      })),
      h('p', { class: 'hint', 'data-bind': 'd-ch-order', text: chOrderText(picked) })
    ]);
  }

  function scheduleEditor() {
    var lines = dget('schedule');
    function set(i, k, v) {
      var copy = dget('schedule').map(function (l) { return { time: l.time, title: l.title, note: l.note }; });
      copy[i][k] = v;
      ev.dd.schedule = copy;
      detailNotes();
    }
    var list = h('ol', { class: 'sched-edit' }, lines.map(function (l, i) {
      return h('li', { 'data-line': String(i) }, [
        h('div', { class: 'fld sched-time' }, [h('label', { for: 'd-st-' + i, text: 'Time' }),
          h('input', { id: 'd-st-' + i, type: 'time', value: l.time, 'data-k': 'd:st:' + i, oninput: function (e) { set(i, 'time', e.target.value); } })]),
        h('div', { class: 'fld sched-title' }, [h('label', { for: 'd-sn-' + i, text: 'What' }),
          h('input', { id: 'd-sn-' + i, type: 'text', maxlength: '40', autocomplete: 'off', value: l.title, 'data-k': 'd:sn:' + i, oninput: function (e) { set(i, 'title', e.target.value); } })]),
        h('div', { class: 'fld sched-note' }, [h('label', { for: 'd-so-' + i }, ['Note ', h('span', { class: 'opt', text: '(optional)' })]),
          h('input', { id: 'd-so-' + i, type: 'text', maxlength: '80', autocomplete: 'off', value: l.note, 'data-k': 'd:so:' + i, oninput: function (e) { set(i, 'note', e.target.value); } })]),
        h('button', { type: 'button', class: 'lnk sched-rm', text: 'Remove line', 'aria-label': 'Remove schedule line ' + (i + 1), onclick: function () {
          var copy = dget('schedule').slice();
          copy.splice(i, 1);
          ev.dd.schedule = copy;
          drawDetails();
        } })
      ]);
    }));
    return h('fieldset', { class: 'fld' + (ev.dfield === 'schedule' ? ' bad' : '') }, [
      h('legend', { class: 'lbl', text: 'Schedule' }),
      h('p', { class: 'hint', text: 'Shown on the site, minute by minute, while this is the next event. Saved in time order. None: the block is hidden.' }),
      lines.length ? list : null,
      lines.length < SCHEDULE_MAX ? h('button', { type: 'button', class: 'btn alt sm', text: 'Add a line', onclick: function () {
        ev.dd.schedule = dget('schedule').concat([{ time: '', title: '', note: '' }]);
        drawDetails();
        var last = $('[data-k="d:st:' + (ev.dd.schedule.length - 1) + '"]');
        if (last) last.focus();
      } }) : h('p', { class: 'hint', text: 'Up to ' + SCHEDULE_MAX + ' lines.' })
    ]);
  }

  // What saving would do, said before saving: new fees, capacity below the people going, a date moved.
  function detailNotes() {
    var box = $('[data-bind="d-notes"]');
    if (!box) return;
    box.textContent = '';
    var c = detailChanges(), t = ev.data && ev.data.totals, regs = t ? t.registrations : 0;
    var save = $('[data-act="d-save"]');
    if (save) save.disabled = !!ev.dbusy || !dirty();
    var discard = $('[data-act="d-discard"]');
    if (discard) discard.hidden = !dirty();
    if (c.error) return;
    var ch = c.changed, lines = [];
    if (regs && ('fee_adult_cents' in ch || 'fee_youth_cents' in ch)) {
      lines.push('The new fees apply to new sign-ups only. The ' + plural(regs, 'sign-up', 'sign-ups') + ' already made keep what they owe.');
    }
    if ('capacity' in ch && ch.capacity != null && t && ch.capacity < t.people) {
      lines.push(t.people + ' people are already going, more than ' + ch.capacity + '. Nobody is removed; new sign-ups stop until places free up.');
    }
    if ('event_date' in ch && regs) {
      lines.push(plural(regs, 'sign-up has', 'sign-ups have') + ' the old date in their pass email. After saving, email entrants to tell them.');
    }
    lines.forEach(function (l) { box.appendChild(h('p', { class: 'warn-box', text: l })); });
  }

  function readonlyDetails(e) {
    var fee = e.kind === 'paid' ? dollars(e.fee_adult_cents) + ' adult · ' + dollars(e.fee_youth_cents) + ' youth' : (e.kind === 'hosted' ? 'Guests free' : 'Free');
    var host = e.kind === 'hosted' && e.host_fee_cents != null ? dollars(e.host_fee_cents) + (e.host_up_to ? ' for up to ' + e.host_up_to + ' guests' : '') : null;
    var rows = [
      ['Name', e.name], ['Date', day(e.event_date)], ['Status', STATUS_LABEL[e.status] || e.status],
      ['Check-in', clock(e.checkin_time) || 'Not set'], ['Start', clock(e.start_time) || 'Not set'], ['Sunset', clock(e.sunset_time) || 'Not set'],
      ['Venue', e.venue || 'Not set'], ['Address', e.address || 'Not set'], ['City', e.city || 'Not set'],
      ['Kind', EV_KIND_WORD[e.kind] || e.kind], ['Fees', fee], host ? ['Host fee', host] : null,
      ['Capacity', e.capacity == null ? 'No limit' : String(e.capacity)],
      ['Challenges', e.challenges.map(function (c) { return (CHALLENGE_LIST.filter(function (x) { return x[0] === c; })[0] || [c, c])[1]; }).join(', ')]
    ].filter(Boolean);
    var kv = [];
    rows.forEach(function (r) { kv = kv.concat(row(r[0], r[1])); });
    return [
      h('p', { class: 'hint', text: 'Only an owner can change these.' }),
      h('dl', { class: 'kv' }, kv),
      h('h2', { class: 'sub', text: 'Schedule' }),
      e.schedule.length ? h('ol', { class: 'sched-read' }, e.schedule.map(function (l) {
        return h('li', null, [h('b', { text: clock(l.time) }), ' ' + l.title, l.note ? h('span', { class: 'hint', text: ' · ' + l.note }) : null]);
      })) : h('p', { class: 'hint', text: 'No schedule: the site shows none.' })
    ];
  }

  function drawDetails() {
    var box = bound('details')[0];
    if (!box || !ev.data) return;
    if (!ev.base || !dirty()) ev.base = ev.data.event;
    var keep = keepPlace(box, 'data-line');
    box.textContent = '';
    var e = ev.base, owner = isOwner(), t = ev.data.totals || {};
    if (!owner) {
      readonlyDetails(ev.data.event).forEach(function (el) { box.appendChild(el); });
      return;
    }
    var regs = t.registrations || 0;
    var kids = [];
    if (ev.dmsg) kids.push(h('p', { class: 'msg-err', role: 'alert', text: ev.dmsg }));
    if (ev.dwarnings && ev.dwarnings.length) {
      ev.dwarnings.forEach(function (w) {
        kids.push(h('div', { class: 'warn-box' }, [
          h('p', { text: w.message }),
          w.code === 'date_moved' ? h('button', { type: 'button', class: 'btn alt sm', text: 'Email entrants', onclick: function () {
            ev.mail.open = true;
            location.hash = partHref(ev.slug, 'signups');
          } }) : null
        ]));
      });
    }
    if (dirty() && ev.data.event.updated_at !== e.updated_at) {
      kids.push(h('p', { class: 'warn-box', text: 'Someone else saved this event since you began. Saving will not change anything: discard your changes to see it as it is now.' }));
    }
    kids.push(dfield('name', 'Name', { type: 'text', maxlength: '60', autocapitalize: 'words' }));
    kids.push(dfield('event_date', 'Date', { type: 'date', min: '2020-01-01', max: '2100-12-31' },
      regs ? 'People have signed up: if the date moves, email them.' : null));
    kids.push(dchoice('status', 'Status', EV_STATUS_OPTIONS, EV_STATUS_HINT[dget('status')] || ''));
    kids.push(h('div', { class: 'three' }, [
      dfield('checkin_time', 'Check-in', { type: 'time' }),
      dfield('start_time', 'Start', { type: 'time' }),
      dfield('sunset_time', 'Sunset', { type: 'time' })
    ]));
    kids.push(dfield('venue', 'Venue', { type: 'text', maxlength: '80' }));
    kids.push(dfield('address', 'Address', { type: 'text', maxlength: '80' }));
    kids.push(dfield('city', 'City', { type: 'text', maxlength: '80' }));
    kids.push(dchoice('kind', 'Free, paid or hosted', [['free', 'Free'], ['paid', 'Paid'], ['hosted', 'Hosted']],
      regs ? 'This event has sign-ups, so this cannot change.' : 'Free and hosted events charge guests nothing.', regs > 0));
    var kind = dget('kind');
    if (kind === 'paid') {
      kids.push(h('div', { class: 'two' }, [
        dfield('fee_adult_cents', 'Adult fee ($)', { type: 'text', inputmode: 'decimal' }),
        dfield('fee_youth_cents', 'Youth fee ($)', { type: 'text', inputmode: 'decimal' })
      ]));
    }
    if (kind === 'hosted') {
      kids.push(h('div', { class: 'two' }, [
        dfield('host_fee_cents', 'Host fee ($)', { type: 'text', inputmode: 'decimal' }, 'Optional.'),
        dfield('host_up_to', 'Covers up to', { type: 'text', inputmode: 'numeric' }, 'Guests. Optional.')
      ]));
    }
    kids.push(dfield('capacity', 'Capacity', { type: 'text', inputmode: 'numeric' }, 'People. Empty for no limit.' + (t.people ? ' ' + t.people + ' going now.' : '')));
    kids.push(challengeBoxes(false));
    kids.push(scheduleEditor());
    kids.push(h('div', { 'data-bind': 'd-notes' }));
    kids.push(h('div', { class: 'row d-acts' }, [
      h('button', { type: 'button', class: 'btn alt', 'data-act': 'd-discard', hidden: !dirty(), text: 'Discard changes', disabled: ev.dbusy, onclick: function () {
        ev.dd = {};
        ev.dmsg = null;
        ev.dfield = null;
        drawDetails();
      } }),
      h('button', { type: 'submit', class: 'btn wide', 'data-act': 'd-save', 'aria-busy': ev.dbusy ? 'true' : null, text: ev.dbusy ? 'Saving…' : 'Save changes' })
    ]));
    box.appendChild(h('form', { class: 'card details', novalidate: true, onsubmit: function (x) { x.preventDefault(); saveDetails(); } }, kids));
    if (e.can_delete) {
      box.appendChild(h('details', { class: 'reg-panel danger-panel card' }, [
        h('summary', { text: 'Delete this draft' }),
        h('p', { class: 'hint', text: 'A draft nobody has signed up to, with no messages, emails or results, can be deleted. This cannot be undone.' }),
        h('button', { type: 'button', class: 'btn danger', text: 'Delete ' + e.name, onclick: function (x) { deleteDraft(x.currentTarget); } })
      ]));
    }
    detailNotes();
    putBack(box, 'data-line', keep);
  }

  function saveDetails() {
    var mine = ev;
    if (mine.dbusy || !mine.data) return;
    var c = detailChanges();
    if (c.error) {
      mine.dmsg = c.error;
      mine.dfield = c.field;
      drawDetails();
      return status(c.error);
    }
    var keys = Object.keys(c.changed);
    if (!keys.length) {
      mine.dd = {};
      mine.dmsg = null;
      drawDetails();
      return note('Nothing changed.');
    }
    mine.dbusy = true;
    mine.saving++;
    mine.gen++; // a reload already on its way would bring back the event as it was
    mine.dmsg = null;
    mine.dfield = null;
    mine.dwarnings = null;
    drawDetails();
    A.updateEvent(mine.slug, mine.base.updated_at, c.changed).then(function (res) {
      mine.dbusy = false;
      mine.saving--;
      if (ev !== mine || !state.me) return;
      var d = res.data || {}, code = A.errorOf(res).code;
      // A first press that was saved but whose answer was lost comes back as changed elsewhere: if the event now
      // holds exactly what was sent, it was saved.
      var sentArrived = code === 'changed_elsewhere' && d.event && keys.every(function (k) { return same(d.event[k], c.changed[k]); });
      if ((res.ok && d.event) || sentArrived) {
        mine.dd = {};
        mine.data.event = d.event;
        mine.base = d.event;
        mine.dwarnings = res.ok ? d.warnings : null;
        note(res.ok && !d.changed ? 'Nothing changed.' : 'Saved.');
      } else if (code === 'changed_elsewhere' && d.event) {
        mine.dd = {};
        mine.data.event = d.event;
        mine.base = d.event;
        mine.dmsg = A.errorOf(res).message;
        status(mine.dmsg);
      } else if (!handled(res)) {
        mine.dmsg = res.status === 0
          ? 'Not confirmed: the portal could not be reached, so this may not have been saved. What you typed is still here; pressing Save again is safe.'
          : 'Not saved. ' + (A.errorOf(res).message || 'Something went wrong.');
        mine.dfield = A.errorOf(res).field || null;
        status(mine.dmsg);
      }
      mine.sig = null;
      if (state.screen === 'event') renderEvent();
      if (!mine.saving && mine.again) { mine.again = false; loadEvent(false); }
    });
  }

  function deleteDraft(btn) {
    var mine = ev, e = mine.base;
    if (!window.confirm('Delete the draft "' + e.name + '"? This cannot be undone.')) return;
    busy(btn, true);
    A.deleteEvent(mine.slug).then(function (res) {
      busy(btn, false);
      if (ev !== mine) return;
      if (!res.ok) return failed(res);
      state.note = 'Deleted the draft ' + e.name + '.';
      clearEvent();
      location.hash = '#overview';
    });
  }

  // ---------------------------------------------------------------- a new event (owners)
  var MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function suggestSlug(date) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
    return m && +m[2] >= 1 && +m[2] <= 12 ? MON[+m[2] - 1] + (+m[3]) : '';
  }
  var nev = { dd: {}, slugTyped: false, busy: false, msg: null, field: null };
  function nget(k, fallback) { return Object.prototype.hasOwnProperty.call(nev.dd, k) ? nev.dd[k] : fallback; }

  function drawNewEvent() {
    var box = bound('new-event')[0];
    if (!box) return;
    var keep = keepPlace(box, 'data-none');
    box.textContent = '';
    function field(name, label, attrs, hint) {
      var id = 'n-' + name.replace(/_/g, '-');
      var a = { id: id, 'data-k': 'n:' + name, autocomplete: 'off', oninput: function (e) {
        nev.dd[name] = e.target.value;
        if (name === 'slug') nev.slugTyped = true;
        if (name === 'event_date' && !nev.slugTyped) {
          var s = $('#n-slug');
          nev.dd.slug = suggestSlug(e.target.value);
          if (s) s.value = nev.dd.slug;
        }
      } };
      Object.keys(attrs).forEach(function (x) { a[x] = attrs[x]; });
      var input = h('input', a);
      input.value = nget(name, '');
      return h('div', { class: 'fld' + (nev.field === name ? ' bad' : '') }, [h('label', { for: id, text: label }), input, hint ? h('p', { class: 'hint', text: hint }) : null]);
    }
    var kind = nget('kind', 'free');
    var kids = [
      nev.msg ? h('p', { class: 'msg-err', role: 'alert', text: nev.msg }) : null,
      field('name', 'Name', { type: 'text', maxlength: '60', autocapitalize: 'words', placeholder: 'Sunset Circuit at the Pier' }),
      field('event_date', 'Date', { type: 'date', min: '2020-01-01', max: '2100-12-31' }),
      field('slug', 'Web address', { type: 'text', maxlength: '32', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'jan16' },
        'Lower-case letters, digits and dashes, such as jan16. It names the event in the portal\'s links and never changes.'),
      h('fieldset', { class: 'fld' + (nev.field === 'kind' ? ' bad' : '') }, [
        h('legend', { class: 'lbl', text: 'Free, paid or hosted' }),
        h('div', { class: 'seg' }, [['free', 'Free'], ['paid', 'Paid'], ['hosted', 'Hosted']].map(function (o) {
          return h('label', null, [h('input', { type: 'radio', name: 'n-kind', value: o[0], checked: kind === o[0], 'data-k': 'n:kind:' + o[0], onchange: function () { nev.dd.kind = o[0]; drawNewEvent(); } }), o[1]]);
        }))
      ]),
      kind === 'paid' ? h('div', { class: 'two' }, [
        field('fee_adult_cents', 'Adult fee ($)', { type: 'text', inputmode: 'decimal' }),
        field('fee_youth_cents', 'Youth fee ($)', { type: 'text', inputmode: 'decimal' })
      ]) : null,
      field('capacity', 'Capacity', { type: 'text', inputmode: 'numeric' }, 'People. Empty for no limit.'),
      field('city', 'City', { type: 'text', maxlength: '80', placeholder: 'Jacksonville Beach, FL' }),
      h('button', { type: 'submit', class: 'btn wide', 'aria-busy': nev.busy ? 'true' : null, disabled: nev.busy, text: nev.busy ? 'Saving…' : 'Save the draft' })
    ];
    box.appendChild(h('form', { class: 'card', novalidate: true, onsubmit: function (e) { e.preventDefault(); createDraft(); } }, kids));
    putBack(box, 'data-none', keep);
  }

  function createDraft() {
    if (nev.busy) return;
    var kind = nget('kind', 'free');
    var f = { name: oneLine(nget('name', '')), event_date: nget('event_date', ''), kind: kind };
    var slug = String(nget('slug', '')).trim();
    function bad(text, field) { nev.msg = text; nev.field = field; drawNewEvent(); status(text); }
    if (!f.name) return bad('Give the event a name.', 'name');
    if (!f.event_date) return bad('Pick the date of the event.', 'event_date');
    if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(slug)) return bad('The web address is 2 to 32 lower-case letters, digits and dashes, such as jan16.', 'slug');
    if (kind === 'paid') {
      var fa = readDollars(nget('fee_adult_cents', '')), fy = readDollars(nget('fee_youth_cents', ''));
      if (fa !== fa) return bad('Give the adult fee in dollars, such as 30.', 'fee_adult_cents');
      if (fy !== fy) return bad('Give the youth fee in dollars, such as 15, or 0.', 'fee_youth_cents');
      f.fee_adult_cents = fa || 0;
      f.fee_youth_cents = fy || 0;
    }
    var cap = readCount(nget('capacity', ''));
    if (cap !== cap || cap === 0) return bad('Capacity is a number of people from 1 to 2000, or empty for no limit.', 'capacity');
    if (cap != null) f.capacity = cap;
    var city = oneLine(nget('city', ''));
    if (city) f.city = city;
    nev.busy = true;
    nev.msg = null;
    nev.field = null;
    drawNewEvent();
    A.createEvent(slug, f).then(function (res) {
      nev.busy = false;
      if (!state.me) return;
      if (res.ok && res.data && res.data.event) {
        nev = { dd: {}, slugTyped: false, busy: false, msg: null, field: null };
        state.note = 'Draft saved. Fill in the rest, then open it.';
        location.hash = partHref(res.data.event.slug, 'details');
        return;
      }
      if (handled(res)) return;
      var err = A.errorOf(res);
      nev.msg = res.status === 0
        ? 'Not confirmed: the portal could not be reached, so the draft may not have been saved. Pressing Save again is safe.'
        : (err.message || 'Something went wrong.') + (err.code === 'slug_taken' ? ' If you just pressed Save, it was saved: find it on the overview.' : '');
      nev.field = err.field || null;
      if (state.screen === 'new-event') drawNewEvent();
      status(nev.msg);
    });
  }

  // ---------------------------------------------------------------- results, entered on the night (owners and staff)
  // The add form is built once per challenge and never redrawn while it is used, so a phone's keyboard stays up from
  // one result to the next. Saving clears it at once and keeps the focus in the name box; the result shows in the
  // list only when the server has saved it. A result that could not be saved goes back in the boxes, or, if the next
  // one is already being typed, waits under the form with Try again (the same request id, so it is never saved twice).
  function rdraft(c) {
    if (!ev.rdrafts[c]) ev.rdrafts[c] = { name: '', value: '', rid: null };
    return ev.rdrafts[c];
  }
  function resChallenge(id) {
    return ev.res ? ev.res.challenges.filter(function (c) { return c.id === id; })[0] || null : null;
  }
  function canEnter() { return !!(ev.res && ev.res.event.event_date <= (ev.res.today || R.venueToday())); }
  function unitWord(c) { return c.unit === 'time' ? 'Time' : 'Reps'; }
  function nameOf(r) { return r.name == null ? 'Unknown Athlete' : r.name; }

  // ok: a load or an answer has just brought the list from the server; false: a reload failed.
  function resUpdated(mine, ok) {
    mine.rstale = !ok;
    if (ok) mine.rloadedAt = Date.now();
    writeUpdated(mine);
  }
  function writeUpdated(mine) {
    var ok = !mine.rstale;
    var line = $('[data-bind="res-updated"]');
    if (!line) return;
    var at = fmtClock.format(new Date(mine.rloadedAt || Date.now()));
    line.textContent = ok ? 'Updated ' + at + '.' : 'Could not reload at ' + fmtClock.format(new Date()) + '. This list is from ' + at + '.';
    line.classList.toggle('stale', !ok);
  }

  function loadResults(manual) {
    var mine = ev;
    if (!mine.slug) return;
    if (mine.rsaving) { mine.ragain = true; return; }
    var gen = ++mine.rgen;
    if (manual) loading();
    A.results(mine.slug).then(function (res) {
      if (ev !== mine || mine.rgen !== gen || state.screen !== 'event') return;
      if (!res.ok || !res.data) {
        if (handled(res)) return;
        if (manual || !mine.res) failed(res);
        if (mine.res) resUpdated(mine, false);
        return;
      }
      if (manual) loaded();
      resUpdated(mine, true);
      var sig = JSON.stringify(res.data);
      if (sig === mine.rsig) return;
      mine.rsig = sig;
      mine.res = res.data;
      if (ev.part === 'results') drawResults();
    });
  }

  // Sends one results change. key marks what is busy; done(mine, data) returns the note to show. Answers that carry
  // the results screen replace it, unless other changes are still on their way: then the screen is read again once
  // they are all back, so an older answer never hides a newer result.
  function rrun(key, call, done, onFail) {
    var mine = ev;
    if (mine.rbusy[key]) return;
    mine.rbusy[key] = true;
    mine.rsaving++;
    mine.rburst++;
    mine.rgen++;
    delete mine.rerr[key];
    drawResults();
    call().then(function (res) {
      delete mine.rbusy[key];
      mine.rsaving--;
      if (ev !== mine || !state.me) return;
      if (res.ok && res.data) {
        if (res.data.results && mine.rburst === 1 && !mine.rsaving) { mine.res = res.data.results; mine.rsig = null; resUpdated(mine, true); } else mine.ragain = true;
        var text = done(mine, res.data);
        if (text) note(text);
      } else if (!handled(res)) {
        var why = (onFail && onFail(mine, res)) || (res.status === 0
          ? 'Not confirmed: the portal could not be reached, so this may not have been saved. The list shows what was last confirmed. Pressing again is safe.'
          : 'Not saved. ' + (A.errorOf(res).message || 'Something went wrong.'));
        if (why !== true) { mine.rerr[key] = why; status(why); }
        mine.ragain = true;
      }
      if (!mine.rsaving) mine.rburst = 0;
      if (state.screen === 'event' && ev.part === 'results') drawResults();
      if (!mine.rsaving && mine.ragain) { mine.ragain = false; loadResults(false); }
    });
  }

  // "Assigned to Cal P." and not "Assigned to Cal P..": a sentence ending in a name gets a full stop only if it has none.
  function stop(s) { return /[.!?]$/.test(s) ? s : s + '.'; }

  function placeWord(n) {
    var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function publishBox(d) {
    var e = d.event, owner = isOwner(), n = d.count;
    if (e.published) {
      return h('div', { class: 'card res-pub live' }, [
        h('p', { class: 'res-pub-h' }, [h('span', { class: 'tag st-open', text: 'Live on the site' }), ' ' + plural(n, 'result', 'results')]),
        h('p', { class: 'hint', text: 'Published ' + when(e.published_at) + (e.published_by ? ' by ' + e.published_by : '') + '. Every change you save here shows on the site at its next load.' }),
        owner ? h('button', { type: 'button', class: 'btn alt sm', text: 'Take results down', disabled: !!ev.rbusy.pub, onclick: function () {
          if (!window.confirm('Take the results of ' + e.name + ' off the site? They stay saved here.')) return;
          rrun('pub', function () { return A.publishResults(ev.slug, false); }, function () { return 'Taken off the site.'; });
        } }) : null,
        ev.rerr.pub ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr.pub }) : null
      ]);
    }
    var why = e.status === 'draft' ? 'A draft is not on the site: open or close the event first.' : !canEnter() ? 'Results go on the site from ' + day(e.event_date) + '.' : !n ? 'Add results first.' : null;
    return h('div', { class: 'card res-pub' }, [
      h('p', { class: 'res-pub-h' }, [h('b', { text: 'Not on the site yet.' }), ' ' + plural(n, 'result', 'results') + ' saved.']),
      why ? h('p', { class: 'hint', text: why }) : h('p', { class: 'hint', text: 'Results show on the site only once published.' }),
      h('button', { type: 'button', class: 'btn sm', text: 'Publish results (' + n + ')', disabled: !!why || !!ev.rbusy.pub, onclick: function () {
        if (!window.confirm('Put ' + plural(n, 'result', 'results') + ' of ' + e.name + ' on the site?')) return;
        rrun('pub', function () { return A.publishResults(ev.slug, true); }, function () { return 'Published: live on the site.'; });
      } }),
      ev.rerr.pub ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr.pub }) : null
    ]);
  }

  function claimsBox(d) {
    var open = d.claims.filter(function (m) { return m.status !== 'done'; });
    if (!open.length) return null;
    return h('div', { class: 'card res-claims' }, [
      h('h2', { class: 'sub', text: open.length === 1 ? 'A claim to check' : open.length + ' claims to check' }),
      h('ul', null, open.map(function (m) {
        var c = resChallenge(m.challenge), r = null;
        if (c) r = c.results.filter(function (x) { return x.id === m.result_id; })[0] || null;
        var key = 'claim:' + m.id;
        return h('li', { class: 'claim' }, [
          h('p', null, [h('b', { text: m.name }), ' says this result is theirs: ' + (c ? c.name : 'a challenge') + ', ' + (m.shown || '') + (r ? ' (' + placeWord(r.place) + ' place).' : '.')]),
          h('p', { class: 'hint', text: 'Received ' + when(m.received_at) + (r && r.name != null ? '. That result is already named ' + r.name + '.' : '') }),
          h('div', { class: 'row' }, [
            h('button', { type: 'button', class: 'btn sm', text: 'Assign to ' + m.name, disabled: !!ev.rbusy[key], onclick: function () {
              rrun(key, function () { return A.assignClaim(m.id); }, function (mine, data) {
                return stop('Assigned to ' + m.name) + (data.other_claims_closed ? ' ' + plural(data.other_claims_closed, 'other claim', 'other claims') + ' on it closed.' : '');
              });
            } }),
            h('button', { type: 'button', class: 'btn alt sm', text: 'Dismiss', disabled: !!ev.rbusy[key], onclick: function () {
              rrun(key, function () { return A.dismissClaim(m.id); }, function (mine) {
                mine.res.claims = mine.res.claims.filter(function (x) { return x.id !== m.id; });
                mine.ragain = true;
                return 'Claim dismissed.';
              });
            } })
          ]),
          ev.rerr[key] ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr[key] }) : null
        ]);
      }))
    ]);
  }

  function resTabs(d) {
    return h('fieldset', { class: 'res-tabs-f' }, [
      h('legend', { class: 'sr', text: 'Challenge' }),
      h('div', { class: 'seg res-tabs' }, d.challenges.map(function (c) {
        return h('label', null, [h('input', { type: 'radio', name: 'res-tab', value: c.id, checked: ev.tab === c.id, onchange: function () {
          ev.tab = c.id;
          ev.ropen = null;
          drawResults();
        } }), h('span', null, [c.name, h('small', { text: String(c.results.length) })])]);
      }))
    ]);
  }

  // The add form for challenge c. Built once and kept while the same challenge shows.
  function buildAdd(c) {
    var dr = rdraft(c.id);
    var err = h('p', { class: 'msg-err', role: 'alert', hidden: true });
    var shown = h('p', { class: 'hint res-shown', 'aria-live': 'polite' });
    var nameIn = h('input', { id: 'res-name', type: 'text', list: 'res-names', maxlength: '40', autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next', 'data-k': 'add:name' });
    var valueIn = h('input', { id: 'res-value', type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'done', 'data-k': 'add:value', 'aria-describedby': 'res-value-hint' });
    nameIn.value = dr.name;
    valueIn.value = dr.value;
    function showValue() {
      var t = valueIn.value.trim();
      if (!t) { shown.textContent = c.unit === 'time' ? 'm:ss, or the digits alone: 118 is 1:18, 78 is 78 seconds.' : 'A whole number of reps.'; return; }
      var p = R.parseValue(c.unit, t);
      shown.textContent = p.ok ? '= ' + R.formatValue(c.unit, p.value) + (c.unit === 'reps' ? ' reps' : '') : p.message;
    }
    nameIn.addEventListener('input', function () { dr.name = nameIn.value; err.hidden = true; });
    nameIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); valueIn.focus(); } });
    valueIn.addEventListener('input', function () { dr.value = valueIn.value; showValue(); });
    valueIn.addEventListener('keydown', function () { err.hidden = true; });
    shown.id = 'res-value-hint';
    showValue();
    var form = h('form', { class: 'card res-add', novalidate: true, 'data-for': c.id }, [
      h('h2', { class: 'sub', text: 'Add a result · ' + c.name }),
      err,
      h('div', { class: 'res-add-row' }, [
        h('div', { class: 'fld res-n' }, [h('label', { for: 'res-name', text: 'Name' }), nameIn]),
        h('div', { class: 'fld res-v' }, [h('label', { for: 'res-value', text: unitWord(c) }), valueIn])
      ]),
      shown,
      h('p', { class: 'hint', text: 'No name: it shows as Unknown Athlete until someone claims it.' }),
      h('button', { type: 'submit', class: 'btn wide', text: 'Save result' }),
      h('div', { 'data-bind': 'res-pending' })
    ]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var p = R.parseValue(c.unit, valueIn.value);
      if (!p.ok) {
        err.textContent = p.message;
        err.hidden = false;
        valueIn.focus();
        return;
      }
      err.hidden = true;
      var rid = dr.rid || A.newId();
      var entry = { key: 'add:' + rid, challenge: c.id, name: oneLine(nameIn.value), text: valueIn.value.trim(), value: p.value, rid: rid };
      // the boxes are free for the next one at once; the focus stays in them so the keyboard stays up
      nameIn.value = '';
      valueIn.value = '';
      dr.name = '';
      dr.value = '';
      dr.rid = null;
      showValue();
      nameIn.focus();
      sendNew(entry);
    });
    return form;
  }

  function sendNew(entry) {
    var mine = ev;
    mine.rpending[entry.key] = entry;
    rrun(entry.key, function () {
      return A.saveResult({ event: mine.slug, challenge: entry.challenge, name: entry.name, value: entry.value, request_id: entry.rid });
    }, function (m, data) {
      delete m.rpending[entry.key];
      return (data.replayed ? 'Already saved: ' : 'Saved: ') + (entry.name || 'Unknown Athlete') + ' · ' + R.formatValue(resChallenge(entry.challenge) ? resChallenge(entry.challenge).unit : 'reps', entry.value) + '.';
    }, function (m, res) {
      delete m.rpending[entry.key];
      var why = res.status === 0
        ? 'Not confirmed: the portal could not be reached, so ' + (entry.name || 'this result') + ' · ' + entry.text + ' may not have been saved. Pressing Save again is safe.'
        : 'Not saved: ' + (entry.name || 'Unknown Athlete') + ' · ' + entry.text + '. ' + (A.errorOf(res).message || 'Something went wrong.');
      if (A.errorOf(res).code === 'request_conflict') { status(why); return true; }
      // back in the boxes if they are empty and still for this challenge, with the same request id; else it waits
      var form = $('.res-add[data-for="' + entry.challenge + '"]');
      var nameIn = form && $('#res-name', form), valueIn = form && $('#res-value', form);
      if (form && !nameIn.value && !valueIn.value && !Object.keys(m.rpending).some(function (k) { return m.rpending[k].challenge === entry.challenge; })) {
        var dr = rdraft(entry.challenge);
        nameIn.value = entry.name;
        valueIn.value = entry.text;
        dr.name = entry.name;
        dr.value = entry.text;
        dr.rid = entry.rid;
        valueIn.dispatchEvent(new Event('input'));
        var err = $('.msg-err', form);
        err.textContent = why;
        err.hidden = false;
        status(why);
        return true;
      }
      m.rfailed[entry.key] = { entry: entry, why: why };
      status(why);
      return true;
    });
  }

  function pendingLines(c) {
    var kids = [];
    Object.keys(ev.rpending).forEach(function (k) {
      var p = ev.rpending[k];
      if (p.challenge === c.id) kids.push(h('p', { class: 'reg-saving', text: 'Saving ' + (p.name || 'Unknown Athlete') + ' · ' + R.formatValue(c.unit, p.value) + '…' }));
    });
    Object.keys(ev.rfailed).forEach(function (k) {
      var f = ev.rfailed[k];
      if (f.entry.challenge !== c.id) return;
      kids.push(h('div', { class: 'msg-err res-failed' }, [
        h('p', { text: f.why }),
        h('div', { class: 'row' }, [
          h('button', { type: 'button', class: 'btn sm', text: 'Try again', onclick: function () { delete ev.rfailed[k]; sendNew(f.entry); } }),
          h('button', { type: 'button', class: 'btn alt sm', text: 'Discard', onclick: function () { delete ev.rfailed[k]; drawResults(); } })
        ])
      ]));
    });
    return kids;
  }

  function recordLine(c) {
    var r = c.record;
    return h('p', { class: 'res-record' }, r
      ? ['Record: ', h('b', { text: r.shown }), ' · ' + r.name + (r.date ? ' · ' + day(r.date) : '') + (r.event_name ? ' (' + r.event_name + ')' : '')]
      : ['No record yet for ' + c.name + '.']);
  }

  function resultRow(c, r) {
    var open = ev.ropen === r.id, key = 'row:' + r.id, busyNow = !!ev.rbusy[key];
    var kids = [
      h('button', { type: 'button', class: 'res-top', 'aria-expanded': open ? 'true' : 'false', 'data-k': 'res:' + r.id, onclick: function () {
        ev.ropen = open ? null : r.id;
        drawResults();
      } }, [
        h('span', { class: 'res-place', text: String(r.place) }),
        h('span', { class: 'res-name' }, [nameOf(r), r.name == null ? h('span', { class: 'tag unclaimed', text: 'Unclaimed' }) : null]),
        h('span', { class: 'res-val', text: r.shown })
      ])
    ];
    if (busyNow) kids.push(h('p', { class: 'reg-saving', text: 'Saving…' }));
    if (ev.rerr[key]) kids.push(h('p', { class: 'msg-err', role: 'alert', text: ev.rerr[key] }));
    if (c.record_offer === r.id) {
      var rk = 'rec:' + r.id;
      kids.push(h('div', { class: 'res-offer' }, [
        h('p', { text: c.record ? 'Beats the record of ' + c.record.shown + ' (' + c.record.name + ').' : 'There is no record for ' + c.name + ' yet.' }),
        h('button', { type: 'button', class: 'btn sm', text: 'Make it the record', disabled: !!ev.rbusy[rk], onclick: function () {
          rrun(rk, function () { return A.setRecord({ result_id: r.id }); }, function (mine, data) {
            if (data.records && mine.res) mine.res.records = data.records;
            mine.ragain = true;
            return stop('The ' + c.name + ' record is now ' + r.shown + ', ' + r.name);
          });
        } }),
        ev.rerr[rk] ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr[rk] }) : null
      ]));
    }
    if (open) {
      var dk = 'row:' + r.id, dr = ev.rdrafts[dk] || (ev.rdrafts[dk] = { name: r.name == null ? '' : r.name, value: r.shown });
      var nameIn = h('input', { id: 'rn-' + r.id, type: 'text', list: 'res-names', maxlength: '40', autocomplete: 'off', autocapitalize: 'words', 'data-k': 'rn:' + r.id, oninput: function (e) { dr.name = e.target.value; } });
      var valueIn = h('input', { id: 'rv-' + r.id, type: 'text', inputmode: 'numeric', autocomplete: 'off', 'data-k': 'rv:' + r.id, oninput: function (e) { dr.value = e.target.value; } });
      nameIn.value = dr.name;
      valueIn.value = dr.value;
      kids.push(h('form', { class: 'res-edit', novalidate: true, onsubmit: function (e) {
        e.preventDefault();
        var p = R.parseValue(c.unit, dr.value);
        if (!p.ok) { ev.rerr[key] = p.message; return drawResults(); }
        rrun(key, function () {
          return A.saveResult({ event: ev.slug, challenge: c.id, id: r.id, name: oneLine(dr.name), value: p.value });
        }, function (mine, data) {
          delete mine.rdrafts[dk];
          mine.ropen = null;
          return data.changed ? 'Saved.' : 'Nothing changed.';
        });
      } }, [
        h('div', { class: 'res-add-row' }, [
          h('div', { class: 'fld res-n' }, [h('label', { for: 'rn-' + r.id, text: 'Name' }), nameIn]),
          h('div', { class: 'fld res-v' }, [h('label', { for: 'rv-' + r.id, text: unitWord(c) }), valueIn])
        ]),
        h('p', { class: 'hint', text: 'Entered ' + when(r.entered_at) + (r.entered_by ? ' by ' + r.entered_by : '') + (r.changed_at ? '. Changed ' + when(r.changed_at) + (r.changed_by ? ' by ' + r.changed_by : '') : '') + '.' }),
        h('div', { class: 'row' }, [
          h('button', { type: 'submit', class: 'btn sm', text: 'Save', disabled: busyNow }),
          h('button', { type: 'button', class: 'btn alt sm', text: 'Cancel', disabled: busyNow, onclick: function () { delete ev.rdrafts[dk]; ev.ropen = null; delete ev.rerr[key]; drawResults(); } }),
          h('button', { type: 'button', class: 'btn danger sm', text: 'Remove', disabled: busyNow, onclick: function () {
            if (!window.confirm('Remove ' + nameOf(r) + ' · ' + r.shown + ' from ' + c.name + '?')) return;
            rrun(key, function () { return A.removeResult(r.id); }, function (mine, data) {
              delete mine.rdrafts[dk];
              mine.ropen = null;
              return 'Removed.' + (data.claims_closed ? ' ' + plural(data.claims_closed, 'claim', 'claims') + ' on it closed.' : '');
            });
          } })
        ])
      ]));
    }
    return h('li', { class: 'res-row' + (open ? ' open' : '') + (r.name == null ? ' unknown' : ''), 'data-res': r.id }, kids);
  }

  // Owners: a record by hand, for the challenge on screen.
  function handRecord(c) {
    var k = 'hand:' + c.id, dr = ev.rdrafts[k] || (ev.rdrafts[k] = { name: '', value: '', date: '' });
    var open = !!ev.rpanels[k];
    function input(name, attrs) {
      var a = { id: 'hr-' + name, 'data-k': 'hr:' + name, autocomplete: 'off', oninput: function (e) { dr[name] = e.target.value; } };
      Object.keys(attrs).forEach(function (x) { a[x] = attrs[x]; });
      var el = h('input', a);
      el.value = dr[name];
      return el;
    }
    return h('details', { class: 'reg-panel', open: open, ontoggle: function (e) { ev.rpanels[k] = e.target.open; } }, [
      h('summary', { text: 'Set the ' + c.name + ' record by hand' }),
      h('form', { class: 'res-edit', novalidate: true, onsubmit: function (e) {
        e.preventDefault();
        var p = R.parseValue(c.unit, dr.value), name = oneLine(dr.name);
        if (!name) { ev.rerr[k] = 'Give the name the record is under.'; return drawResults(); }
        if (!p.ok) { ev.rerr[k] = p.message; return drawResults(); }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dr.date)) { ev.rerr[k] = 'Give the date the record was set.'; return drawResults(); }
        if (!window.confirm('Make ' + name + ' · ' + R.formatValue(c.unit, p.value) + ' the ' + c.name + ' record?')) return;
        rrun(k, function () { return A.setRecord({ challenge: c.id, name: name, value: p.value, date: dr.date }); }, function (mine, data) {
          if (data.records && mine.res) mine.res.records = data.records;
          delete mine.rdrafts[k];
          mine.rpanels[k] = false;
          mine.ragain = true;
          return stop('The ' + c.name + ' record is now ' + R.formatValue(c.unit, p.value) + ', ' + name);
        });
      } }, [
        h('p', { class: 'hint', text: 'For a record set somewhere this portal did not see. A record from a result here is set with "Make it the record" under that result.' }),
        ev.rerr[k] ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr[k] }) : null,
        h('div', { class: 'fld' }, [h('label', { for: 'hr-name', text: 'Name' }), input('name', { type: 'text', maxlength: '40', autocapitalize: 'words' })]),
        h('div', { class: 'two' }, [
          h('div', { class: 'fld' }, [h('label', { for: 'hr-value', text: unitWord(c) }), input('value', { type: 'text', inputmode: 'numeric' })]),
          h('div', { class: 'fld' }, [h('label', { for: 'hr-date', text: 'Date' }), input('date', { type: 'date', max: R.venueToday(), min: '2000-01-01' })])
        ]),
        h('button', { type: 'submit', class: 'btn sm', text: 'Set the record', disabled: !!ev.rbusy[k] })
      ])
    ]);
  }

  // The results part. Its parts are redrawn in their own boxes; the add form is kept while its challenge shows.
  function drawResults() {
    var host = bound('res')[0];
    if (!host) return;
    var d = ev.res;
    if (!d) { if (!host.firstChild) host.appendChild(h('p', { class: 'hint', text: 'Loading the results…' })); return; }
    if (!ev.rbox || !host.contains(ev.rbox.top)) {
      host.textContent = '';
      ev.rbox = { top: h('div'), tabs: h('div'), add: h('div'), pending: h('div'), list: h('div', { class: 'res-list-box' }), foot: h('div'), names: h('datalist', { id: 'res-names' }), addFor: null };
      [ev.rbox.top, ev.rbox.tabs, ev.rbox.add, ev.rbox.pending, ev.rbox.list, ev.rbox.foot, ev.rbox.names].forEach(function (el) { host.appendChild(el); });
    }
    var b = ev.rbox, e = d.event;
    if (!ev.tab || e.challenges.indexOf(ev.tab) < 0) ev.tab = e.challenges[0] || null;
    var c = resChallenge(ev.tab);
    var keep = keepPlace(b.list, 'data-res');

    b.top.textContent = '';
    b.top.appendChild(publishBox(d));
    var claims = claimsBox(d);
    if (claims) b.top.appendChild(claims);

    b.names.textContent = '';
    d.suggestions.forEach(function (s) { b.names.appendChild(h('option', { value: s })); });

    b.tabs.textContent = '';
    if (d.challenges.length > 1) b.tabs.appendChild(resTabs(d));

    var addFor = c ? c.id + ':' + canEnter() : '';
    if (b.addFor !== addFor) {
      b.add.textContent = '';
      if (c && canEnter()) b.add.appendChild(buildAdd(c));
      else if (c) b.add.appendChild(h('p', { class: 'notice', text: 'Results can be entered from ' + day(e.event_date) + ', the day of the event.' }));
      b.addFor = addFor;
    }

    b.pending.textContent = '';
    b.list.textContent = '';
    if (c) {
      pendingLines(c).forEach(function (el) { b.pending.appendChild(el); });
      b.list.appendChild(recordLine(c));
      if (!c.results.length) b.list.appendChild(h('p', { class: 'hint', text: 'No ' + c.name + ' results yet.' }));
      else b.list.appendChild(h('ol', { class: 'res-list', 'aria-label': c.name + ', best first' }, c.results.map(function (r) { return resultRow(c, r); })));
      if (isOwner()) b.list.appendChild(handRecord(c));
    }
    b.foot.textContent = '';
    b.foot.appendChild(h('p', { class: 'hint' + (ev.rstale ? ' stale' : ''), 'data-bind': 'res-updated' }));
    writeUpdated(ev);
    putBack(b.list, 'data-res', keep);
  }

  // ---------------------------------------------------------------- email: words, times and counts
  var REASON = {
    not_configured: 'Email was off',
    test_address: 'A test address, never emailed',
    no_recipient: 'No address',
    invalid_recipient: 'Not an address that can get email',
    daily_quota_exceeded: 'The daily email limit was reached',
    monthly_quota_exceeded: 'The monthly email limit was reached',
    rate_limit_exceeded: 'Too many at once: it is tried again',
    concurrent_idempotent_requests: 'Being sent at the same moment elsewhere: it is tried again',
    stopped: 'The message was stopped',
    signup_removed: 'The sign-up was removed',
    address_changed: 'The sign-up’s address was changed',
    no_longer_unpaid: 'No longer unpaid',
    already_sent: 'Already sent',
    timeout: 'The email service did not answer in time',
    network_error: 'The email service could not be reached',
    bad_response: 'The email service’s answer could not be read',
    invalid_from_address: 'The sending address is not set up in Resend',
    invalid_api_key: 'The Resend key is not right',
    restricted_api_key: 'The Resend key cannot send email',
    missing_api_key: 'The Resend key is missing',
    internal_server_error: 'The email service had a problem',
    application_error: 'The email service had a problem',
    error: 'Something went wrong'
  };
  function reasonText(code, http) {
    if (!code) return '';
    if (code === 'validation_error' && http === 403) return 'Refused: the sending domain is not verified in Resend';
    if (REASON[code]) return REASON[code];
    if (/^http_5/.test(code) || http >= 500) return 'The email service had a problem';
    if (http === 422 || code === 'validation_error') return 'Refused by the email service';
    return 'Not sent (' + code + ')';
  }
  function lower(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : ''; }
  var KIND_WORD = { event_message: 'To entrants', pass: 'Pass', team_notice: 'Team notice', test: 'Test' };
  var RCPT_WORD = { sent: 'Sent', failed: 'Failed', skipped: 'Not sent', queued: 'Queued' };
  var AUDIENCE_WORD = { all: 'Everyone on the event', unpaid: 'Unpaid sign-ups', selected: 'Sign-ups picked by hand' };
  var IDLE_MAX = 40;

  function resumeText(iso) { var w = when(iso); return w ? w + ' (New York time)' : 'midnight UTC'; }
  // Resend counts a day in UTC: the next midnight UTC is when the daily limit starts again.
  function nextMidnightUTC() {
    var n = new Date();
    return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1)).toISOString();
  }
  function limitText(quota) { return quota === 'monthly_quota_exceeded' ? 'the monthly email limit is reached' : 'the daily email limit is reached'; }
  function countsLine(c) {
    var bits = [c.sent + ' sent'];
    if (c.failed) bits.push(c.failed + ' failed');
    if (c.not_sent) bits.push(c.not_sent + ' not sent');
    if (c.queued) bits.push(c.queued + ' still queued');
    return bits.join(' · ') + ' (' + plural(c.total, 'email', 'emails') + ')';
  }
  function pause(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  // ---------------------------------------------------------------- sending a message to entrants, batch by batch
  // A saved message is sent by asking the server for one small batch after another. A run does that in this tab until
  // none is left, a limit is reached, the message is stopped or a call fails, and the screens show how far it has got,
  // whichever screen is open. Closing the tab leaves the rest queued: the message waits at the top of the Email history
  // with Continue. The server never sends one email twice, so Continue from two tabs at once is safe.
  var runs = {};

  function cancelRuns() { runs = {}; passRun = null; }

  function runChanged() {
    if (state.screen === 'event') updateMail();
    if (state.screen === 'email') drawUnfinished();
  }

  function drive(id, row) {
    var old = runs[id];
    if (old && old.state === 'sending') return old;
    var run = runs[id] = { id: id, state: 'sending', email: row || (old && old.email) || null, error: null, quota: null, resumeAt: null, idle: 0, halt: false, inflight: false };
    runChanged();
    step(run);
    return run;
  }

  function step(run) {
    run.inflight = true;
    A.emailContinue(run.id).then(function (res) {
      run.inflight = false;
      if (runs[run.id] !== run || !state.me) return;
      if (!res.ok || !res.data) {
        run.state = 'error';
        run.error = handled(res) ? '' : res.status === 0
          ? 'The portal could not be reached, so this batch may or may not have gone. No email goes twice: press Continue to go on.'
          : messageFor(res);
        return runChanged();
      }
      var d = res.data, b = d.batch;
      run.email = d.email;
      if (b.stopped || run.halt) run.state = 'stopped';
      else if (!d.left) run.state = 'done';
      else if (b.quota) { run.state = 'quota'; run.quota = b.quota; run.resumeAt = b.resume_at; }
      else {
        var wait = b.wait_ms || 0;
        if (!b.taken) {
          // Nothing to take while some are queued: another tab or phone has them in hand. Look again in a moment.
          if (++run.idle > IDLE_MAX) {
            run.state = 'error';
            run.error = 'Another tab or phone seems to be sending this message. Press Continue to look again.';
            return runChanged();
          }
          wait = Math.max(wait, 3000);
        } else run.idle = 0;
        runChanged();
        pause(wait).then(function () { if (runs[run.id] === run && run.state === 'sending') step(run); });
        return;
      }
      runChanged();
      if (state.screen === 'email') loadEmails(false, true);
    });
  }

  function stopMessage(id, btn) {
    if (!window.confirm('Stop this message? Everyone it has not gone to yet is marked not sent. This cannot be undone.')) return;
    busy(btn, true);
    A.emailStop(id).then(function (res) {
      busy(btn, false);
      if (!res.ok || !res.data) return failed(res);
      var run = runs[id];
      // A batch on its way ends after the email in hand and reports the stop; otherwise the run ends here.
      if (run && run.inflight) run.halt = true;
      else runs[id] = { id: id, state: 'stopped', email: res.data.email, error: null, idle: 0 };
      note(res.data.stopped ? 'Stopped. ' + plural(res.data.stopped, 'email was', 'emails were') + ' not sent.' : 'Nothing was left to send.');
      runChanged();
      if (state.screen === 'email') loadEmails(false, true);
    });
  }

  function retryMessage(id, btn) {
    busy(btn, true);
    A.emailRetry(id).then(function (res) {
      busy(btn, false);
      if (!res.ok || !res.data) return failed(res);
      if (!res.data.requeued) { note('Nothing to try again.'); return loadEmails(false, true); }
      note(plural(res.data.requeued, 'email is', 'emails are') + ' back in the queue. Sending them now.');
      drive(id, res.data.email);
      loadEmails(false, true);
    });
  }

  // How far a message has got, with Continue and Stop when they apply. run is this tab's run, or null; row is the
  // message as the server last described it.
  function runView(run, row) {
    var e = (run && run.email) || row || {};
    var id = run ? run.id : e.id;
    var c = e.counts || { total: 0, sent: 0, failed: 0, not_sent: 0, queued: 0 };
    var st = run ? run.state : 'waiting';
    var tried = c.sent + c.failed + c.not_sent;
    var of = c.sent + ' of ' + plural(c.total, 'email', 'emails') + ' sent';
    var head = st === 'sending' ? 'Sending: ' + of + '.'
      : st === 'done' ? 'Done: ' + of + '.'
      : st === 'stopped' ? 'Stopped: ' + of + '.'
      : st === 'quota' ? 'Paused, ' + limitText(run.quota) + ': ' + of + '.'
      : st === 'error' ? 'Paused: ' + of + '.'
      : 'Not finished: ' + of + ', ' + c.queued + ' still queued.';
    var kids = [h('p', null, [h('b', { text: head })]), h('progress', { max: String(c.total || 1), value: String(tried), 'aria-label': 'Emails tried so far' })];
    var more = [];
    if (c.failed) more.push(c.failed + ' failed');
    if (c.not_sent) more.push(c.not_sent + ' not sent');
    if (c.queued && st !== 'sending' && st !== 'waiting') more.push(c.queued + ' still queued');
    if (more.length) kids.push(h('p', { class: 'hint', text: more.join(' · ') + '.' }));
    if (st === 'quota') {
      kids.push(h('p', { class: 'warn-box', text: run.resumeAt
        ? 'The rest wait in the queue. Sending can go on after ' + resumeText(run.resumeAt) + ': press Continue then, here or in the Email history.'
        : 'The rest wait in the queue. Resend’s monthly limit has no set time to start again: check the Resend dashboard, then press Continue.' }));
    }
    if (st === 'error' && run.error) kids.push(h('p', { class: 'msg-err', role: 'alert', text: run.error }));
    if (st === 'waiting' && c.quota) kids.push(h('p', { class: 'hint', text: 'Last paused because ' + limitText(c.quota) + '.' }));
    if (st === 'done' && c.failed) kids.push(h('p', { class: 'hint', text: 'To try the ones that failed again, open this message in the Email history.' }));
    var acts = [];
    if (st !== 'sending' && c.queued) {
      acts.push(h('button', { type: 'button', class: 'btn sm', text: 'Continue', onclick: function () { drive(id, e); } }));
    }
    if (c.queued || st === 'sending') {
      acts.push(h('button', { type: 'button', class: 'btn alt sm danger', text: 'Stop', onclick: function (x) { stopMessage(id, x.currentTarget); } }));
    }
    if (acts.length) kids.push(h('div', { class: 'row mail-acts' }, acts));
    return h('div', { class: 'mail-prog st-' + st }, kids);
  }

  // ---------------------------------------------------------------- one event: email its entrants (owners)
  // The composer is built once while it is open, so what is typed is never redrawn away; only its counts, the preview
  // and the progress are redrawn. Nothing typed is kept anywhere but this page.
  var MAIL_RULE = 'For news about this event only: times, parking, the weather. It goes to the contact address of each sign-up, ' +
    'one email per address, each on its own. There is no unsubscribe link, and the news box on the sign-up form is not used.';

  function freshMail() {
    return { open: false, audience: 'all', subject: '', body: '', includePass: false, selected: {}, preview: null, busy: '', error: '', runId: null, box: null };
  }

  function picking() { return !!(ev.mail.open && ev.mail.audience === 'selected' && state.me && state.me.role === 'owner'); }

  // The picked sign-ups still on the event. Picks survive search, filters, sorting and reloads; a removed one drops out.
  function selectedIds() {
    if (!ev.data) return [];
    return ev.data.registrations.filter(function (r) { return ev.mail.selected[r.id]; }).map(function (r) { return r.id; });
  }

  function mailMessage() {
    var m = ev.mail;
    return { event: ev.slug, audience: m.audience, registration_ids: m.audience === 'selected' ? selectedIds() : [], subject: m.subject, body: m.body, include_pass: m.includePass };
  }
  function mailSig() { return JSON.stringify(mailMessage()); }

  function audienceCount(a) {
    var regs = ev.data ? ev.data.registrations : [];
    if (a === 'unpaid') return regs.filter(function (r) { return r.payment_status === 'unpaid'; }).length;
    if (a === 'selected') return selectedIds().length;
    return regs.length;
  }

  function composeButton() {
    var b = $('[data-act="compose"]');
    if (!b) return;
    b.setAttribute('aria-expanded', ev.mail.open ? 'true' : 'false');
    b.textContent = ev.mail.open ? 'Close the email' : 'Email entrants';
  }

  function toggleCompose() {
    ev.mail.open = !ev.mail.open;
    drawMail();
    renderList();
    if (ev.mail.open && ev.mail.box) {
      ev.mail.box.scrollIntoView({ block: 'start' });
      $('#mail-h', ev.mail.box).focus({ preventScroll: true });
    } else $('[data-act="compose"]').focus();
  }

  function drawMail() {
    var slot = bound('ev-mail')[0];
    composeButton();
    if (!slot) return;
    if (!ev.mail.open || !ev.data) { slot.textContent = ''; ev.mail.box = null; return; }
    if (!ev.mail.box || !slot.contains(ev.mail.box)) {
      slot.textContent = '';
      ev.mail.box = buildMail();
      slot.appendChild(ev.mail.box);
    }
    updateMail();
  }

  function part(name) { return ev.mail.box ? $('[data-part="' + name + '"]', ev.mail.box) : null; }

  function buildMail() {
    var m = ev.mail;
    function edited() { m.error = ''; updateMail(); }
    var who = h('div', { class: 'seg mail-who' }, [['all', 'Everyone'], ['unpaid', 'Unpaid'], ['selected', 'Selected']].map(function (o) {
      return h('label', null, [
        h('input', { type: 'radio', name: 'mail-who', value: o[0], checked: m.audience === o[0], onchange: function () { m.audience = o[0]; edited(); renderList(); } }),
        h('span', null, [o[1], ' ', h('span', { class: 'mail-n', 'data-n': o[0] })])
      ]);
    }));
    var subject = h('input', { id: 'mail-subject', type: 'text', maxlength: '120', autocomplete: 'off', oninput: function (e) { m.subject = e.target.value; edited(); } });
    subject.value = m.subject;
    var text = h('textarea', { id: 'mail-body', rows: '8', maxlength: '5000', 'aria-describedby': 'mail-body-n', oninput: function (e) { m.body = e.target.value; edited(); } });
    text.value = m.body;
    var pass = h('input', { type: 'checkbox', id: 'mail-pass', onchange: function (e) { m.includePass = e.target.checked; edited(); } });
    pass.checked = m.includePass;
    return h('section', { class: 'card mail', 'aria-labelledby': 'mail-h' }, [
      h('div', { class: 'mail-top' }, [h('h2', { id: 'mail-h', tabindex: '-1', text: 'Email entrants' }), h('button', { type: 'button', class: 'btn alt sm', text: 'Close', onclick: toggleCompose })]),
      h('p', { class: 'hint mail-rule', text: MAIL_RULE }),
      h('p', { class: 'warn-box', 'data-part': 'off', hidden: true, text: 'Email is off on this deployment. You can write and preview a message, but it cannot be sent or tested, and nothing is saved.' }),
      h('fieldset', { class: 'fld' }, [
        h('legend', { class: 'lbl', text: 'Who gets it (sign-ups)' }), who,
        h('div', { class: 'mail-pick', 'data-part': 'pick', hidden: true }, [
          h('p', { class: 'hint', 'data-part': 'pick-n', 'aria-live': 'polite' }),
          h('div', { class: 'row' }, [
            h('button', { type: 'button', class: 'btn alt sm', text: 'Select all showing', onclick: function () { selectShowing(true); } }),
            h('button', { type: 'button', class: 'btn alt sm', text: 'Clear', onclick: function () { selectShowing(false, true); } })
          ])
        ])
      ]),
      h('div', { class: 'fld' }, [h('label', { for: 'mail-subject', text: 'Subject' }), subject]),
      h('div', { class: 'fld' }, [h('label', { for: 'mail-body', text: 'Message' }), text, h('p', { class: 'hint', id: 'mail-body-n', 'data-part': 'body-n' })]),
      h('label', { class: 'check', for: 'mail-pass' }, [pass, h('span', { text: 'Add each person’s pass code and what they owe' })]),
      h('p', { class: 'msg-err', role: 'alert', 'data-part': 'err', hidden: true }),
      h('div', { class: 'row mail-acts' }, [h('button', { type: 'button', class: 'btn sm', 'data-part': 'preview-btn', text: 'Preview', onclick: onPreview })]),
      h('div', { class: 'mail-preview', 'data-part': 'preview' }),
      h('div', { class: 'mail-run', 'data-part': 'run', 'aria-live': 'polite' })
    ]);
  }

  function updateMail() {
    var m = ev.mail, box = m.box;
    if (!box || !ev.data) return;
    part('off').hidden = !(ev.data.email && ev.data.email.configured === false);
    ['all', 'unpaid', 'selected'].forEach(function (a) { $('[data-n="' + a + '"]', box).textContent = '(' + audienceCount(a) + ')'; });
    part('pick').hidden = m.audience !== 'selected';
    var picked = selectedIds().length;
    part('pick-n').textContent = (picked ? plural(picked, 'sign-up', 'sign-ups') + ' picked. ' : 'None picked yet. ') +
      'Tick the box on each sign-up in the list below. Search, filters and sorting keep what you picked.';
    part('body-n').textContent = m.body.length.toLocaleString('en-US') + ' of 5,000 characters. Plain text: line breaks are kept, and a web address starting with https:// becomes a link. ' +
      'Every email ends with why they got it, the team name and the site.';
    var err = part('err');
    err.textContent = m.error || '';
    err.hidden = !m.error;
    part('preview-btn').disabled = !!m.busy;
    drawPreview();
    drawRun();
  }

  function drawPreview() {
    var m = ev.mail, box = part('preview'), p = m.preview;
    box.textContent = '';
    if (!p) return;
    if (p.sig !== mailSig()) {
      box.appendChild(h('p', { class: 'warn-box', text: 'You changed the message or who gets it since the preview. Preview it again before you send it.' }));
      return;
    }
    var d = p.data, kids = [];
    var line = d.emails
      ? plural(d.emails, 'email', 'emails') + ', one to each address, for ' + plural(d.signups, 'sign-up', 'sign-ups') + '.'
      : 'Nobody to email: no sign-up in this group has an address that can be emailed.';
    if (d.shared) line += ' ' + plural(d.shared, 'address has', 'addresses have') + ' more than one sign-up, and gets one email.';
    kids.push(h('p', { class: 'mail-count' }, [h('b', { text: line })]));
    if (d.left_out && d.left_out.length) {
      kids.push(h('p', { class: 'hint', text: 'Left out: ' + plural(d.left_out.length, 'test address', 'test addresses') + ', never emailed (' +
        d.left_out.map(function (x) { return x.email; }).join(', ') + ').' }));
    }
    var off = d.email && d.email.configured === false;
    if (!off && d.daily && d.daily.limit && d.daily.sent_today != null) {
      var t = d.daily.sent_today + ' of the ' + d.daily.limit + ' emails a day have gone today.';
      if (!d.daily.fits) t += ' This message will not all go today: the rest wait in the queue, and sending can go on after ' + resumeText(nextMidnightUTC()) + '.';
      kids.push(h('p', { class: d.daily.fits ? 'hint' : 'warn-box', text: t }));
    }
    if (off) kids.push(h('p', { class: 'warn-box', text: 'Email is off, so this cannot be sent or tested. Nothing is saved.' }));
    if (d.preview) {
      kids.push(h('p', { class: 'lbl mail-as', text: 'What ' + d.preview.to + ' gets:' }));
      kids.push(h('div', { class: 'mail-text' }, [
        h('p', { class: 'mail-hd' }, [h('span', { text: 'Subject: ' }), d.preview.subject]),
        h('div', { class: 'pre', text: d.preview.text })
      ]));
    }
    var acts = [h('button', { type: 'button', class: 'btn alt sm', text: 'Send a test to me', onclick: onTest })];
    if (d.emails) acts.push(h('button', { type: 'button', class: 'btn sm', text: 'Send ' + plural(d.emails, 'email', 'emails'), onclick: onSend }));
    kids.push(h('div', { class: 'row mail-acts' }, acts));
    kids.push(h('p', { class: 'hint', text: 'The test goes only to you, at ' + d.test_to + ', with “Test:” before the subject. Nobody else gets it.' }));
    kids.forEach(function (k) { box.appendChild(k); });
    if (m.busy) $all('button', box).forEach(function (b) { b.disabled = true; });
  }

  function drawRun() {
    var box = part('run'), run = ev.mail.runId ? runs[ev.mail.runId] : null;
    box.textContent = '';
    if (run) box.appendChild(runView(run, null));
  }

  function onPreview() {
    var m = ev.mail, mine = ev, msg = mailMessage();
    if (!msg.subject.trim()) { m.error = 'Write a subject.'; updateMail(); return $('#mail-subject').focus(); }
    if (!msg.body.trim()) { m.error = 'Write the message.'; updateMail(); return $('#mail-body').focus(); }
    if (msg.audience === 'selected' && !msg.registration_ids.length) { m.error = 'Pick at least one sign-up: tick the box on each in the list below.'; return updateMail(); }
    m.busy = 'preview';
    m.error = '';
    updateMail();
    var sig = JSON.stringify(msg);
    A.emailPreview(msg).then(function (res) {
      if (ev !== mine) return;
      m.busy = '';
      if (!res.ok || !res.data) {
        m.preview = null;
        if (!handled(res)) m.error = messageFor(res);
      } else m.preview = { sig: sig, msg: msg, data: res.data, requestId: A.newId() };
      updateMail();
      var b = part('preview');
      if (m.preview && b) b.scrollIntoView({ block: 'nearest' });
    });
  }

  function onTest() {
    var m = ev.mail, p = m.preview, mine = ev;
    if (!p || p.sig !== mailSig() || m.busy) return;
    m.busy = 'test';
    m.error = '';
    updateMail();
    status('Sending the test…');
    A.emailTest(p.msg, A.newId()).then(function (res) {
      if (ev !== mine) return;
      m.busy = '';
      if (!res.ok || !res.data) {
        if (!handled(res)) { m.error = messageFor(res); status(m.error); }
        return updateMail();
      }
      updateMail();
      var d = res.data;
      if (d.status === 'sent') note('Test sent to ' + d.to + '.');
      else status('The test was not sent: ' + lower(reasonText(d.reason)) + '.');
    });
  }

  function onSend() {
    var m = ev.mail, p = m.preview, mine = ev;
    if (!p || p.sig !== mailSig() || !p.data.emails || m.busy) return;
    // With email off the server refuses it and says so; there is nothing to confirm.
    var off = p.data.email && p.data.email.configured === false;
    if (!off && !window.confirm('Send ' + plural(p.data.emails, 'email', 'emails') + ' now? Each address gets its own email. This cannot be taken back.')) return;
    m.busy = 'send';
    m.error = '';
    updateMail();
    A.emailSend(p.msg, p.requestId, p.data.emails).then(function (res) {
      if (ev !== mine) return;
      m.busy = '';
      if (!res.ok || !res.data) {
        var code = A.errorOf(res).code;
        if (code === 'audience_changed' || code === 'selection_changed') m.preview = null;
        if (!handled(res)) {
          m.error = res.status === 0
            ? 'The portal could not be reached, so the message may or may not have been saved. Press Send again: it is never saved twice.'
            : messageFor(res);
        }
        return updateMail();
      }
      // Saved: the message is in the Email history now. The form is cleared for the next one.
      m.runId = res.data.id;
      m.preview = null;
      m.subject = '';
      m.body = '';
      m.includePass = false;
      $('#mail-subject').value = '';
      $('#mail-body').value = '';
      $('#mail-pass').checked = false;
      drive(res.data.id, { id: res.data.id, subject: p.msg.subject, counts: res.data.counts });
      updateMail();
    });
  }

  // ---- picking sign-ups by hand
  function regNames(r) { return r.people.map(function (p) { return p.name; }).join(', '); }

  function pickBox(r) {
    return h('label', { class: 'reg-pick' }, [
      h('input', { type: 'checkbox', 'data-k': r.id + ':pick', checked: !!ev.mail.selected[r.id], onchange: function (e) {
        if (e.target.checked) ev.mail.selected[r.id] = true; else delete ev.mail.selected[r.id];
        var all = $('[data-k="pick:all"]');
        if (all) all.checked = allShowingPicked();
        updateMail();
      } }),
      h('span', { class: 'sr', text: 'Pick ' + regNames(r) + ' for the email' })
    ]);
  }

  function allShowingPicked() {
    var regs = visibleRegs();
    return regs.length > 0 && regs.every(function (r) { return ev.mail.selected[r.id]; });
  }

  function pickAllBox() {
    return h('label', { class: 'reg-pick' }, [
      h('input', { type: 'checkbox', 'data-k': 'pick:all', checked: allShowingPicked(), onchange: function (e) { selectShowing(e.target.checked); } }),
      h('span', { class: 'sr', text: 'Pick every sign-up showing' })
    ]);
  }

  // on: pick every sign-up the search and filter show; off: unpick them, or with everyone, unpick all.
  function selectShowing(on, everyone) {
    if (everyone) ev.mail.selected = {};
    else visibleRegs().forEach(function (r) { if (on) ev.mail.selected[r.id] = true; else delete ev.mail.selected[r.id]; });
    renderList();
    updateMail();
  }

  // ---- the pass email of one sign-up, and sending it again (owners and staff)
  function passBox(r) {
    var pe = r.pass_email;
    if (pe === undefined) return null; // the line could not be read this time: say nothing rather than something wrong
    var k = r.id + ':pass-again', label = 'Email the pass again', text;
    if (!pe) {
      text = 'Never tried.';
      label = 'Email the pass';
    } else {
      var bits = [];
      if (pe.status === 'sent') bits.push('Sent ' + when(pe.at) + (pe.sent_to_current ? '.' : ', to an earlier address.'));
      else if (pe.status === 'queued') bits.push('On its way.');
      else if (pe.status) bits.push((pe.status === 'failed' ? 'Failed' : 'Not sent') + (pe.at ? ' ' + when(pe.at) : '') + ': ' + lower(reasonText(pe.reason)) + '.');
      if (pe.status !== 'sent' && pe.last_sent_at) bits.push('Last sent ' + when(pe.last_sent_at) + (pe.sent_to_current ? '.' : ', to an earlier address.'));
      if (!pe.last_sent_at) label = 'Email the pass';
      else if (!pe.sent_to_current) label = 'Send the pass to the new address';
      text = bits.join(' ');
    }
    return h('section', { class: 'reg-passmail' }, [
      h('p', null, [h('b', { text: 'Pass email: ' }), text]),
      h('div', { class: 'row' }, [
        button(label, 'alt sm', k, function () { resendPass(r, k); }),
        h('span', { class: 'hint', text: 'To ' + (r.contact_email || 'no address') })
      ])
    ]);
  }

  // A new request id for every press: the button is busy until the answer, and the server refuses a second pass to
  // the same sign-up within a minute, so a double tap sends one.
  function resendPass(r, key) {
    run(r, key, function () { return A.resendPass(r.id, A.newId()); }, function (mine, d) {
      mine.again = true; // reload, so the pass email line shows this one
      if (d.status === 'sent') return d.replayed ? 'That pass had already gone.' : 'Pass emailed to ' + r.contact_email + '.';
      if (d.status === 'queued') return 'The pass is on its way.';
      var why = d.reason === 'daily_quota_exceeded' && d.resume_at
        ? 'the daily email limit is reached. Try again after ' + resumeText(d.resume_at)
        : lower(reasonText(d.reason));
      mine.errors[r.id] = 'The pass was not sent: ' + why + '.';
      status(mine.errors[r.id]);
      return null;
    }, function (mine, res) {
      if (res.status === 0) {
        return 'Not confirmed: the portal could not be reached, so the pass may or may not have gone. Look at the pass email line ' +
          'once the list reloads before you press again.';
      }
      return 'The pass was not sent. ' + (A.errorOf(res).message || 'Something went wrong.');
    });
  }

  // ---------------------------------------------------------------- overview: the waiting pass emails (owners)
  // Sent a few at a time while the page is open, the same sign-ups the script sends: listed events that have not taken
  // place, real addresses only. A pause (a limit, a lost connection) keeps the run's place, and Continue goes on.
  var passRun = null;

  function drawPassTile() {
    var t = bound('pass-tile')[0], p = state.passes;
    if (!t || !p) return;
    t.textContent = '';
    t.appendChild(h('b', { text: String(p.waiting) }));
    t.appendChild(h('span', { text: (p.waiting === 1 ? 'pass email waiting' : 'pass emails waiting') + (state.emailOn === false ? ' for email to be turned on' : '') }));
    if (p.test_addresses) t.appendChild(h('span', { text: plural(p.test_addresses, 'more is a test address', 'more are test addresses') + ', never sent' }));
    // Resend refused these addresses (a 422): sending again would fail the same way, so they are not waiting.
    if (p.undeliverable) t.appendChild(h('span', { text: p.undeliverable + ' could not be delivered' }));
  }

  function drawPasses() {
    var box = bound('passes')[0], p = state.passes, run = passRun;
    if (!box) return;
    box.textContent = '';
    if (!state.me || state.me.role !== 'owner' || !p) return;
    if (!run && (!p.waiting || state.emailOn === false)) return;
    var kids = [];
    if (run) {
      var tried = run.sent + run.failed + run.notSent, total = Math.max(run.total, tried + run.left);
      var head = run.state === 'sending' ? 'Sending the waiting passes: ' + run.sent + ' of ' + total + ' sent.'
        : run.state === 'done' ? 'Done: ' + run.sent + ' of ' + total + ' sent.'
        : 'Paused: ' + run.sent + ' of ' + total + ' sent.';
      kids.push(h('p', null, [h('b', { text: head })]));
      kids.push(h('progress', { max: String(total || 1), value: String(tried), 'aria-label': 'Pass emails tried so far' }));
      var more = [];
      if (run.failed) more.push(run.failed + ' failed');
      if (run.notSent) more.push(run.notSent + ' not sent');
      if (more.length) kids.push(h('p', { class: 'hint', text: more.join(' · ') + '. The Email tab says why.' }));
      if (run.state === 'quota') {
        kids.push(h('p', { class: 'warn-box', text: 'Paused: ' + limitText(run.quota) + '. ' + (run.resumeAt
          ? 'Sending can go on after ' + resumeText(run.resumeAt) + '.'
          : 'The monthly limit has no set time to start again: check the Resend dashboard.') }));
      }
      if (run.state === 'error' && run.error) kids.push(h('p', { class: 'msg-err', role: 'alert', text: run.error }));
    } else {
      kids.push(h('p', null, [h('b', { text: plural(p.waiting, 'pass email is', 'pass emails are') + ' waiting.' }),
        ' Sign-ups on events still to come whose pass has not gone, such as those made while email was off.']));
    }
    if ((!run || run.state !== 'sending') && p.waiting && state.emailOn !== false) {
      var resume = run && (run.state === 'quota' || run.state === 'error');
      kids.push(h('div', { class: 'row' }, [h('button', { type: 'button', class: 'btn sm', text: resume ? 'Continue' : 'Send the waiting pass emails', onclick: startPasses })]));
      if (!resume) kids.push(h('p', { class: 'hint', text: 'They go out a few at a time while this page is open. Test addresses are never sent to.' }));
    }
    box.appendChild(h('div', { class: 'card passes-card', 'aria-live': 'polite' }, kids));
  }

  function startPasses() {
    var p = state.passes;
    if (passRun && passRun.state === 'sending') return;
    if (passRun && (passRun.state === 'quota' || passRun.state === 'error')) {
      passRun.state = 'sending';
      passRun.error = null;
      passRun.idle = 0;
    } else {
      if (!window.confirm('Email ' + plural(p.waiting, 'waiting pass', 'waiting passes') + ' now?')) return;
      passRun = { state: 'sending', total: p.waiting, left: p.waiting, sent: 0, failed: 0, notSent: 0, after: null, error: null, quota: null, resumeAt: null, idle: 0 };
    }
    drawPasses();
    passStep(passRun);
  }

  function redrawPasses() { if (state.screen === 'overview') { drawPassTile(); drawPasses(); } }

  function passStep(run) {
    A.sendPasses(null, run.after).then(function (res) {
      if (passRun !== run || !state.me) return;
      if (!res.ok || !res.data) {
        run.state = 'error';
        run.error = handled(res) ? '' : res.status === 0
          ? 'The portal could not be reached, so the last batch may or may not have gone. No pass goes twice: press Continue to go on.'
          : messageFor(res);
        return redrawPasses();
      }
      var d = res.data, b = d.batch;
      run.sent += b.sent;
      run.failed += b.failed;
      run.notSent += b.not_sent;
      run.after = d.after;
      run.left = d.left;
      if (d.pass_emails) state.passes = d.pass_emails;
      if (b.quota) { run.state = 'quota'; run.quota = b.quota; run.resumeAt = b.resume_at; }
      else if (!d.left) run.state = 'done';
      else {
        var wait = b.wait_ms || 0;
        if (!b.taken) {
          if (++run.idle > IDLE_MAX) {
            run.state = 'error';
            run.error = 'Another tab or phone seems to be sending these. Press Continue to look again.';
            return redrawPasses();
          }
          wait = Math.max(wait, 3000);
        } else run.idle = 0;
        redrawPasses();
        pause(wait).then(function () { if (passRun === run && run.state === 'sending') passStep(run); });
        return;
      }
      redrawPasses();
    });
  }

  // ---------------------------------------------------------------- the email history (owners)
  function freshMailList() { return { kind: '', next: null, unfinished: [], open: {}, gen: 0 }; }
  var mailList = freshMailList();

  function mailItem(e) {
    var body = h('div', { class: 'mail-body' });
    var details = h('details', { open: !!mailList.open[e.id], ontoggle: function () {
      if (details.open) mailList.open[e.id] = true; else delete mailList.open[e.id];
      if (details.open && !body.firstChild) loadMail(e.id, body);
    } }, [
      h('summary', null, [
        h('span', { class: 'msg-top' }, [h('span', { class: 'tag mk-' + e.kind, text: KIND_WORD[e.kind] || e.kind }), h('time', { datetime: e.created_at, text: when(e.created_at) })]),
        h('b', { class: 'msg-name', text: e.subject || (e.erased ? '(removed with the sign-up)' : '(no subject)') }),
        h('span', { class: 'mail-meta', text: [e.event ? e.event.name : null, e.sent_by ? 'Sent by ' + e.sent_by : 'Automatic'].filter(Boolean).join(' · ') }),
        h('span', { class: 'mail-counts', text: countsLine(e.counts) })
      ]),
      body
    ]);
    return h('li', { class: 'mail-item k-' + e.kind }, [details]);
  }

  function loadMail(id, box) {
    box.textContent = '';
    box.appendChild(h('p', { class: 'hint', text: 'Loading…' }));
    A.email(id).then(function (res) {
      box.textContent = '';
      if (!res.ok || !res.data) {
        if (!handled(res)) box.appendChild(h('p', { class: 'msg-err', text: messageFor(res) }));
        return;
      }
      drawMailDetail(box, res.data.email);
    });
  }

  function drawMailDetail(box, d) {
    var kv = [];
    if (d.event) kv = kv.concat(row('Event', d.event.name + (d.event.event_date ? ' · ' + day(d.event.event_date) : '')));
    kv = kv.concat(row('Sent by', d.sent_by || 'Automatic'));
    kv = kv.concat(row('When', when(d.created_at)));
    if (d.audience) kv = kv.concat(row('To', AUDIENCE_WORD[d.audience] + (d.include_pass ? ', with their pass codes and what they owe' : '')));
    if (d.stopped_at) kv = kv.concat(row('Stopped', when(d.stopped_at) + (d.stopped_by ? ' by ' + d.stopped_by : '')));
    kv = kv.concat(row('How it went', countsLine(d.counts)));
    box.appendChild(h('dl', { class: 'kv' }, kv));
    if (d.subject || d.body) {
      box.appendChild(h('div', { class: 'mail-text' }, [
        h('p', { class: 'mail-hd' }, [h('span', { text: 'Subject: ' }), d.subject || '']),
        d.body ? h('div', { class: 'pre', text: d.body }) : h('p', { class: 'hint', text: d.erased ? 'The text was removed with the sign-up.' : 'No text kept.' })
      ]));
    }
    if (d.kind === 'event_message' && d.counts.retryable) {
      var n = d.counts.retryable;
      box.appendChild(h('div', { class: 'row' }, [h('button', { type: 'button', class: 'btn sm', text: 'Try the ' + (n === 1 ? 'one' : n) + ' that failed again', onclick: function (x) { retryMessage(d.id, x.currentTarget); } })]));
    }
    box.appendChild(h('h3', { class: 'rcpts-h', text: 'Who it went to (' + d.recipients.length + ')' }));
    box.appendChild(h('ul', { class: 'rcpts' }, d.recipients.map(function (x) {
      var why = x.reason && !(x.status === 'sent' && x.reason !== 'already_sent') ? reasonText(x.reason, x.http_status) + (x.final ? '. Trying again cannot help.' : '') : '';
      return h('li', { class: 'rcpt rs-' + x.status }, [
        h('span', { class: 'rcpt-to', text: x.erased ? 'Address removed with the sign-up' : x.email }),
        h('span', { class: 'tag rs-' + x.status, text: RCPT_WORD[x.status] || x.status }),
        x.at ? h('time', { class: 'rcpt-at', datetime: x.at, text: when(x.at) }) : null,
        why ? h('span', { class: 'rcpt-why', text: why }) : null,
        x.pass_codes && x.pass_codes.length ? h('span', { class: 'rcpt-codes', text: 'Pass ' + x.pass_codes.join(', ') }) : null
      ]);
    })));
  }

  // Unfinished messages to entrants wait at the top with Continue and Stop, and so does any this tab is sending.
  function drawUnfinished() {
    var box = bound('unfinished')[0];
    if (!box) return;
    box.textContent = '';
    var seen = {}, items = [];
    mailList.unfinished.forEach(function (e) { seen[e.id] = true; items.push(e); });
    Object.keys(runs).forEach(function (id) {
      var r = runs[id];
      if (!seen[id] && r.email && (r.state === 'sending' || r.state === 'quota' || r.state === 'error')) items.push(r.email);
    });
    items = items.filter(function (e) { var r = runs[e.id]; return !r || (r.state !== 'done' && r.state !== 'stopped'); });
    if (!items.length) return;
    box.appendChild(h('h2', { class: 'sub', text: 'Not finished' }));
    items.forEach(function (e) {
      box.appendChild(h('div', { class: 'card unf' }, [
        h('p', { class: 'unf-h' }, [h('b', { text: e.subject || '(no subject)' }), e.event ? ' · ' + e.event.name : '', e.created_at ? ' · ' + when(e.created_at) : '']),
        runView(runs[e.id] || null, e)
      ]));
    });
  }

  // quiet: a reload after a change, with no "Loading…" line.
  function loadEmails(more, quiet) {
    var list = bound('mails')[0], moreBtn = $('[data-act="more-mails"]');
    var gen = ++mailList.gen, kind = mailList.kind;
    if (!quiet) loading();
    busy(moreBtn, true);
    A.emails(kind, more ? mailList.next : null).then(function (res) {
      busy(moreBtn, false);
      if (state.screen !== 'email' || gen !== mailList.gen) return;
      if (!res.ok || !res.data) return failed(res);
      if (!quiet) loaded();
      var d = res.data;
      if (d.email) setEmailNotice(d.email.configured);
      if (!more) {
        list.textContent = '';
        mailList.unfinished = d.unfinished || [];
        drawUnfinished();
      }
      d.emails.forEach(function (e) { list.appendChild(mailItem(e)); });
      if (!list.children.length) list.appendChild(h('li', { class: 'hint', text: kind ? 'No emails of this kind yet.' : 'No emails yet.' }));
      mailList.next = d.next;
      moreBtn.hidden = !d.next;
    });
  }

  // ---------------------------------------------------------------- photos and videos (step 9): owners and staff
  // Two screens share this code: an event's Photos part (#event/<slug>/photos: its items in the board's order, the
  // upload, the photo-permission panel) and the Media tab (#media: every item, the home strip, the gallery, the reel
  // and drone slots, unfinished uploads). md.scope is the event's slug, null for the Media tab, or undefined.
  // Nothing shows as changed until the server says so. Typed words are kept in mdrafts (by item and field) and survive
  // a redraw and a reload, until saved or signed out. Every change can be pressed again safely.
  var M = window.SCMEDIA;
  var MEDIA_OFF_TEXT = 'Uploading is off on this deployment: no photo store (Vercel Blob) is connected. Photos and videos ' +
    'already on the site stay as they are, and their words, order and places can still be changed.';
  var MEDIA_FIELDS = ['caption', 'alt', 'note', 'date_label', 'credit', 'focus', 'event'];
  function freshMedia(scope) {
    return { scope: scope, data: null, sig: null, gen: 0, busy: {}, err: {}, saving: 0, again: false, loadedAt: 0, stale: false, filter: '', target: '', input: null, timer: 0 };
  }
  var md = freshMedia(undefined);
  var mdrafts = {};
  // The upload queue: files go up one after another; a failure stops only that file.
  var uploads = [];
  var uploading = null;

  function onMediaScreen() {
    return md.scope === null ? state.screen === 'media' : (md.scope !== undefined && state.screen === 'event' && ev.part === 'photos' && ev.slug === md.scope);
  }
  function mediaHost() { return md.scope === null ? bound('media')[0] : bound('photos')[0]; }
  function openMedia(scope, at) {
    if (md.scope !== scope) {
      stopMediaTimer();
      md = freshMedia(scope);
      // the other screen's list goes, so no field or file input is on the page twice
      ['media', 'photos'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
    }
    md.place = at || null;
    // The Photos part reloads on the event's own timer; the Media tab has its own.
    if (scope === null && !md.timer) md.timer = setInterval(function () { if (!document.hidden && !typing() && !md.saving && onMediaScreen()) loadMedia(false); }, REFRESH_MS);
    drawMedia();
    loadMedia(!md.data);
  }
  function stopMediaTimer() { clearInterval(md.timer); md.timer = 0; }
  function loadMedia(manual) {
    var mine = md;
    if (mine.scope === undefined) return;
    if (mine.saving) { mine.again = true; return; }
    var gen = ++mine.gen;
    if (manual) loading();
    A.media(mine.scope).then(function (res) {
      if (md !== mine || mine.gen !== gen || !onMediaScreen()) return;
      if (!res.ok || !res.data) {
        if (handled(res)) return;
        if (manual || !mine.data) failed(res);
        if (mine.data) { mine.stale = true; writeMediaUpdated(); }
        return;
      }
      if (manual) loaded();
      mine.stale = false;
      mine.loadedAt = Date.now();
      var sig = JSON.stringify(res.data);
      if (sig === mine.sig) { writeMediaUpdated(); return; }
      mine.sig = sig;
      mine.data = res.data;
      drawMedia();
    });
  }
  function writeMediaUpdated() {
    var line = $('[data-bind="media-updated"]', mediaHost() || document);
    if (!line) return;
    var at = fmtClock.format(new Date(md.loadedAt || Date.now()));
    line.textContent = md.stale ? 'Could not reload at ' + fmtClock.format(new Date()) + '. This list is from ' + at + '.' : 'Updated ' + at + '.';
    line.classList.toggle('stale', md.stale);
  }

  // An item or the places as the server answered them, put in the list on screen.
  function applyItem(m) {
    if (!md.data || !m || !m.id) return;
    var i = md.data.items.map(function (x) { return x.id; }).indexOf(m.id);
    var here = md.scope === null || m.event === md.scope;
    if (i >= 0 && here) md.data.items[i] = m;
    else if (i >= 0) md.data.items.splice(i, 1);
    else if (here) md.data.items.unshift(m);
    md.sig = null;
  }
  function applyPlaces(p) { if (md.data && p) { md.data.places = p; md.sig = null; } }

  // Sends one change. key marks what is busy; done(data) returns the note to show.
  // Where the site document uses an item (step 13: GET media's on_site, live and in the draft), in words, or null.
  var mwarn = {};
  function usedOn(m) {
    var o = m && m.on_site, live = o && Array.isArray(o.published) ? o.published : [], draft = o && Array.isArray(o.draft) ? o.draft : [];
    var onlyDraft = draft.filter(function (x) { return live.indexOf(x) < 0; });
    if (!live.length && !onlyDraft.length) return null;
    var cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
    return (live.length ? 'Used on the site: ' + live.join(', ') + '.' : '') + (onlyDraft.length ? (live.length ? ' ' : '') + 'In the draft: ' + cap(onlyDraft.join(', ')) + '.' : '');
  }
  function focusWarn(id) { var w = document.querySelector('[data-warn="' + id + '"]'); if (w) w.focus(); }

  function mrun(key, call, done) {
    var mine = md;
    if (mine.busy[key]) return;
    mine.busy[key] = true;
    mine.saving++;
    mine.gen++;
    delete mine.err[key];
    drawMedia();
    call().then(function (res) {
      delete mine.busy[key];
      mine.saving--;
      if (md !== mine || !state.me) return;
      if (res.ok && res.data) {
        var text = done(res.data);
        if (text) note(text);
      } else if (!handled(res)) {
        var why = res.status === 0
          ? 'Not confirmed: the portal could not be reached, so this may not have been saved. The list shows what was last confirmed. Pressing again is safe.'
          : 'Not saved. ' + (A.errorOf(res).message || 'Something went wrong.');
        mine.err[key] = why;
        status(why);
      }
      mine.again = true;
      if (onMediaScreen()) drawMedia();
      if (!mine.saving && mine.again) { mine.again = false; loadMedia(false); }
    });
  }

  function mval(m, k) {
    var key = m.id + ':' + k;
    if (Object.prototype.hasOwnProperty.call(mdrafts, key)) return mdrafts[key];
    return m[k] == null ? '' : String(m[k]);
  }
  // The fields typed over what was saved: { field: value } with '' sent as null.
  function mchanges(m) {
    var out = {};
    MEDIA_FIELDS.forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(mdrafts, m.id + ':' + k)) return;
      var now = k === 'event' ? mdrafts[m.id + ':' + k] : oneLine(mdrafts[m.id + ':' + k]);
      var was = m[k] == null ? '' : String(m[k]);
      if (now !== was) out[k] = now === '' ? null : now;
    });
    return out;
  }
  function dropMediaDrafts(m, fields) {
    (fields || MEDIA_FIELDS).forEach(function (k) { delete mdrafts[m.id + ':' + k]; });
  }
  function markDirty(m) {
    var b = $('[data-save="' + m.id + '"]', mediaHost() || document);
    if (b) b.disabled = !Object.keys(mchanges(m)).length || !!md.busy[m.id + ':save'];
  }

  function itemName(m) { return m.caption || (m.kind === 'video' ? 'Untitled video' : 'Untitled photo'); }
  function seconds(n) { n = Math.round(Number(n) || 0); return Math.floor(n / 60) + ':' + ('0' + (n % 60)).slice(-2); }
  function eventOrder(d) {
    return d.items.filter(function (m) { return m.status === 'ready' && m.event === md.scope && m.event_position != null; })
      .sort(function (a, b) { return a.event_position - b.event_position; });
  }
  function byId(d, id) { return d.items.filter(function (m) { return m.id === id; })[0] || null; }
  function moved(ids, id, by) {
    var i = ids.indexOf(id), j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return null;
    var out = ids.slice();
    out[i] = ids[j];
    out[j] = id;
    return out;
  }
  function place(list, ids, key, text) {
    mrun(key, function () { return A.mediaPlace(list, md.scope, ids); }, function (d) {
      applyPlaces(d.places);
      if (list === 'event' && md.data) d.ids.forEach(function (id, i) { var m = byId(md.data, id); if (m) m.event_position = i + 1; });
      return text;
    });
  }

  function thumbOf(m, cls) {
    if (m.status !== 'ready' || !m.thumb_url) return h('div', { class: 'md-ph ' + (cls || ''), 'aria-hidden': 'true' }, [m.status === 'ready' ? '' : 'Not finished']);
    var img = h('img', { src: m.thumb_url, alt: '', loading: 'lazy', decoding: 'async', class: cls || '' });
    if (m.focus) img.style.objectPosition = m.focus;
    return img;
  }
  function mtag(text, cls) { return h('span', { class: 'tag' + (cls ? ' ' + cls : ''), text: text }); }

  function itemTags(m, d, first) {
    var t = [];
    if (m.status !== 'ready') t.push(mtag(m.unfinished ? 'Unfinished upload' : 'Uploading', 'warn'));
    else t.push(m.visible ? mtag('On the site', 'ok') : mtag('Hidden'));
    if (m.kind === 'video') t.push(mtag('Video' + (m.duration ? ' ' + seconds(m.duration) : '')));
    if (m.kind === 'video' && first) t.push(mtag('Recap video'));
    if (m.home_position) t.push(mtag('Home ' + m.home_position));
    if (m.gallery_position) t.push(mtag('Gallery ' + m.gallery_position));
    if (m.feature === 'reel') t.push(mtag('The reel'));
    if (m.feature === 'drone') t.push(mtag('Drone recap'));
    if (md.scope === null) t.push(h('span', { class: 'md-ev', text: m.event ? (m.event_name || m.event) + (m.event_date ? ' · ' + day(m.event_date) : '') : 'Not on an event' }));
    return h('p', { class: 'md-tags' }, t);
  }

  function mfield(m, k, label, max, hint) {
    var id = 'md-' + m.id + '-' + k;
    var input = h('input', { id: id, type: 'text', maxlength: max, autocomplete: 'off', 'data-k': 'md:' + m.id + ':' + k,
      oninput: function (e) { mdrafts[m.id + ':' + k] = e.target.value; markDirty(m); } });
    input.value = mval(m, k);
    return h('div', { class: 'fld' }, [h('label', { for: id, text: label }), input, hint ? h('p', { class: 'hint', text: hint }) : null]);
  }
  function eventPicker(m, d) {
    var id = 'md-' + m.id + '-event', cur = mval(m, 'event');
    var sel = h('select', { id: id, 'data-k': 'md:' + m.id + ':event', onchange: function (e) { mdrafts[m.id + ':event'] = e.target.value; markDirty(m); } },
      [h('option', { value: '', text: 'Not on an event' })].concat(d.events.map(function (e) {
        return h('option', { value: e.slug, text: (e.name || e.slug) + (e.event_date ? ' · ' + day(e.event_date) : '') });
      })));
    sel.value = cur;
    return h('div', { class: 'fld' }, [h('label', { for: id, text: 'Event' }), sel]);
  }

  function itemCard(m, d, i, order) {
    var key = function (k) { return m.id + ':' + k; };
    var isBusy = function (k) { return !!md.busy[key(k)]; };
    var kids = [thumbOf(m, 'md-thumb')];
    var body = h('div', { class: 'md-body' });
    var first = md.scope ? order[0] && order[0].id === m.id : false;
    body.appendChild(itemTags(m, d, first || (md.scope === null && m.kind === 'video' && m.event && m.event_position === 1)));

    if (m.status !== 'ready') {
      body.appendChild(h('p', { class: 'hint', text: m.unfinished
        ? 'Started ' + when(m.uploaded_at) + ' and never finished. It is not on the site.'
        : 'Its files are on their way, or the upload stopped. It is not on the site.' }));
    } else {
      var vid = m.kind === 'video';
      var form = h('div', { class: 'md-fields' }, [
        mfield(m, 'caption', vid ? 'Title' : 'Caption', 80, vid ? 'Needed before it shows on the site.' : null),
        vid ? null : mfield(m, 'alt', 'Alt text', 160, 'What the photo shows, for people who cannot see it. Needed before it shows on the site.'),
        mfield(m, 'date_label', 'Date', 30, 'Shown under the caption, such as Sep 12, 2026.'),
        mfield(m, 'credit', 'Credit', 60, null),
        mfield(m, 'note', 'Note', 120, null),
        vid ? null : mfield(m, 'focus', 'Focus point', 11, 'Where the crop centres, across then down, such as 50% 24%. Empty is the middle.'),
        eventPicker(m, d)
      ]);
      body.appendChild(form);
    }

    var acts = [];
    if (m.status === 'ready') {
      var changes = mchanges(m);
      acts.push(h('button', { type: 'button', class: 'btn sm', 'data-save': m.id, disabled: !Object.keys(changes).length || isBusy('save'),
        text: isBusy('save') ? 'Saving…' : 'Save changes', onclick: function () {
          var ch = mchanges(m);
          if (!Object.keys(ch).length) return;
          mrun(key('save'), function () { return A.mediaUpdate(m.id, ch); }, function (r) { dropMediaDrafts(m, Object.keys(ch)); applyItem(r.media); return 'Saved.'; });
        } }));
      var used = usedOn(m);
      acts.push(h('button', { type: 'button', class: 'btn alt sm', disabled: isBusy('vis'),
        text: m.visible ? (mwarn[m.id] === 'hide' ? 'Hide it anyway' : 'Hide') : 'Show on the site', onclick: function () {
          // step 13: an item the site document uses needs a second tap, after the warning says where
          if (m.visible && used && mwarn[m.id] !== 'hide') { mwarn[m.id] = 'hide'; drawMedia(); focusWarn(m.id); return; }
          delete mwarn[m.id];
          var ch = m.visible ? {} : mchanges(m);
          ch.visible = !m.visible;
          mrun(key('vis'), function () { return A.mediaUpdate(m.id, ch); }, function (r) {
            dropMediaDrafts(m, Object.keys(ch));
            applyItem(r.media);
            return r.media.visible ? 'It is on the site now.' : 'Hidden. It keeps its places and comes back to them when shown.';
          });
        } }));
      if (md.scope && order.length > 1 && m.event === md.scope) {
        var ids = order.map(function (x) { return x.id; });
        acts.push(h('button', { type: 'button', class: 'btn alt sm', disabled: i === 0 || isBusy('up'), 'aria-label': 'Move ' + itemName(m) + ' up', text: 'Up',
          onclick: function () { var to = moved(ids, m.id, -1); if (to) place('event', to, key('up'), 'Moved up.'); } }));
        acts.push(h('button', { type: 'button', class: 'btn alt sm', disabled: i === ids.length - 1 || isBusy('down'), 'aria-label': 'Move ' + itemName(m) + ' down', text: 'Down',
          onclick: function () { var to = moved(ids, m.id, 1); if (to) place('event', to, key('down'), 'Moved down.'); } }));
        if (m.kind === 'video' && i > 0) {
          acts.push(h('button', { type: 'button', class: 'btn alt sm', disabled: isBusy('recap'), text: 'Use as the recap video', onclick: function () {
            place('event', [m.id].concat(ids.filter(function (x) { return x !== m.id; })), key('recap'), 'It is the recap video now: first on the event\'s page.');
          } }));
        }
      }
      if (md.scope === null) {
        var home = d.places.home, gal = d.places.gallery;
        if (m.kind === 'photo' && home.indexOf(m.id) < 0) {
          acts.push(h('button', { type: 'button', class: 'btn alt sm', disabled: home.length >= 4 || isBusy('home'),
            text: home.length >= 4 ? 'Home strip is full' : 'Put on the home strip', onclick: function () { place('home', home.concat(m.id), key('home'), 'On the home strip.'); } }));
        }
        if (gal.indexOf(m.id) < 0) {
          acts.push(h('button', { type: 'button', class: 'btn alt sm', disabled: isBusy('gal'), text: 'Add to the gallery',
            onclick: function () { place('gallery', gal.concat(m.id), key('gal'), 'Added to the end of the gallery.'); } }));
        }
        if (m.kind === 'video') {
          [['reel', 'Use as the reel'], ['drone', 'Use as the drone recap']].forEach(function (f) {
            if (m.feature === f[0]) return;
            acts.push(h('button', { type: 'button', class: 'btn alt sm', disabled: isBusy('feat'), text: f[1], onclick: function () {
              mrun(key('feat'), function () { return A.mediaFeature(m.id, f[0]); }, function (r) { applyItem(r.media); applyPlaces(r.places); return f[0] === 'reel' ? 'It is the reel now.' : 'It is the drone recap now.'; });
            } }));
          });
        }
      }
    }
    if (m.can_delete) {
      acts.push(h('button', { type: 'button', class: 'btn alt sm danger', disabled: isBusy('del'), text: isBusy('del') ? 'Deleting…' : mwarn[m.id] === 'del' ? 'Delete it anyway' : 'Delete', onclick: function () {
        if (usedOn(m) && mwarn[m.id] !== 'del') { mwarn[m.id] = 'del'; drawMedia(); focusWarn(m.id); return; }
        delete mwarn[m.id];
        var what = m.kind === 'video' ? 'this video' : 'this photo';
        var warn = m.storage === 'site' ? ' It comes off the site; its file stays in the site\'s own folder.' : ' Its files are deleted from the photo store for good.';
        if (!window.confirm('Delete ' + what + '?' + warn)) return;
        mrun(key('del'), function () { return A.mediaDelete(m.id); }, function (r) {
          if (md.data) md.data.items = md.data.items.filter(function (x) { return x.id !== m.id; });
          applyPlaces(r.places);
          dropMediaDrafts(m);
          return 'Deleted.';
        });
      } }));
    }
    if (m.status === 'ready' && m.url) acts.push(h('a', { class: 'lnk', href: m.url, target: '_blank', rel: 'noopener', text: 'Open the file' }));
    if (mwarn[m.id] && usedOn(m)) {
      body.appendChild(h('div', { class: 'notice md-warn', role: 'alert', 'data-warn': m.id, tabindex: '-1' }, [
        h('p', { text: usedOn(m) + (mwarn[m.id] === 'hide' ? ' Hiding it takes it off the page.' : ' Deleting it takes it off the page for good.') }),
        h('button', { type: 'button', class: 'btn alt sm', text: mwarn[m.id] === 'hide' ? 'Keep it shown' : 'Keep it', onclick: function () { delete mwarn[m.id]; drawMedia(); } })
      ]));
    }
    body.appendChild(h('div', { class: 'md-acts' }, acts));
    var err = ['save', 'vis', 'up', 'down', 'recap', 'home', 'gal', 'feat', 'del'].map(function (k) { return md.err[key(k)]; }).filter(Boolean)[0];
    if (err) body.appendChild(h('p', { class: 'msg-err', role: 'alert', text: err }));
    var who = [m.uploaded_by ? 'Uploaded by ' + m.uploaded_by + (m.uploaded_at ? ', ' + when(m.uploaded_at) : '') : m.storage === 'site' ? 'From the current site' : null,
      m.changed_by ? 'Changed by ' + m.changed_by + (m.changed_at ? ', ' + when(m.changed_at) : '') : null].filter(Boolean).join(' · ');
    if (who) body.appendChild(h('p', { class: 'hint md-who', text: who }));
    kids.push(body);
    return h('li', { class: 'md-item' + (m.visible ? '' : ' hidden-item'), 'data-mid': m.id }, kids);
  }

  // ---- the storage meter, the permission panel, the upload box
  function meterBox(s) {
    var bar = h('span');
    if (s.share != null) bar.style.width = Math.min(100, Math.round(s.share * 100)) + '%';
    return h('div', { class: 'md-meter' + (s.warn ? ' warn' : '') }, [
      h('p', null, [h('b', { text: 'Photo store ' }), s.text]),
      s.share == null ? null : h('div', { class: 'md-bar', 'aria-hidden': 'true' }, [bar]),
      s.full ? h('p', { class: 'notice', text: 'The photo store is nearly full: new uploads are refused. Delete photos or videos nobody needs first.' })
        : s.warn ? h('p', { class: 'notice', text: 'The photo store is over 80% full. Delete photos or videos nobody needs before it fills up.' }) : null
    ]);
  }
  function permissionBox(p) {
    if (!p) return null;
    var kids = [h('h2', { text: 'Photo permission' })];
    if (!p.people) kids.push(h('p', { text: 'Nobody has signed up for this event yet.' }));
    else if (!p.no_permission) kids.push(h('p', { text: 'Everyone signed up (' + plural(p.people, 'person', 'people') + ') gave photo permission.' }));
    else {
      kids.push(h('p', null, [h('b', { text: plural(p.no_permission, 'person', 'people') + ' of ' + p.people }), ' did not give photo permission. Leave them out of photos you show:']));
      kids.push(h('p', { class: 'md-names', text: p.names.join(', ') }));
    }
    if (p.privacy_notes) kids.push(h('p', { text: plural(p.privacy_notes, 'sign-up', 'sign-ups') + ' sent a privacy note. Read ' + (p.privacy_notes === 1 ? 'it' : 'them') + ' on the sign-up before showing photos.' }));
    if (p.no_permission || p.privacy_notes) {
      kids.push(h('p', null, [h('a', { href: partHref(md.scope, 'signups'), text: 'See them in Sign-ups', onclick: function () {
        var r = $('[data-form="ev-filter"] input[value="no_photos"]');
        if (r) { r.checked = true; ev.filter = 'no_photos'; }
      } }), ' (the No photos filter).']));
    }
    return h('section', { class: 'md-perm card' + (p.no_permission ? ' warn' : '') }, kids);
  }

  function uploadBox(d) {
    var off = !d.media.configured;
    var kids = [h('h2', { text: 'Add photos and videos' })];
    if (off) kids.push(h('p', { class: 'notice', text: MEDIA_OFF_TEXT }));
    if (md.scope === null) {
      var sel = h('select', { id: 'md-target', 'data-k': 'md:target', disabled: off, onchange: function (e) { md.target = e.target.value; } },
        [h('option', { value: '', text: 'Not on an event' })].concat(d.events.map(function (e) {
          return h('option', { value: e.slug, text: (e.name || e.slug) + (e.event_date ? ' · ' + day(e.event_date) : '') });
        })));
      sel.value = md.target;
      kids.push(h('div', { class: 'fld' }, [h('label', { for: 'md-target', text: 'Add them to' }), sel]));
    }
    // One file input per screen, kept across redraws: a phone's picker may answer after a reload has redrawn the list.
    if (!md.input) {
      md.input = h('input', { type: 'file', class: 'sr', multiple: true, 'data-k': 'md:files',
        accept: 'image/*,video/mp4,video/quicktime,.mp4,.mov,.m4v', onchange: function (e) {
          var files = Array.prototype.slice.call(e.target.files || []);
          e.target.value = '';
          if (files.length && md.data) enqueue(files, md.scope === null ? (md.target || null) : md.scope, md.data.limits);
        } });
    }
    md.input.disabled = off;
    kids.push(h('label', { class: 'btn' + (off ? ' disabled' : '') }, ['Choose photos or videos', md.input]));
    kids.push(h('p', { class: 'hint', text: 'Photos are made smaller on this phone and lose their location and camera details before they go up. ' +
      'Videos go up as they are, so export a web version first: MP4, 1080p, under ' + d.limits.video_max_text + '. A video\'s location data is not removed. ' +
      'New uploads are hidden until you show them.' }));
    kids.push(h('ul', { class: 'md-queue', 'data-bind': 'media-queue', 'aria-live': 'polite' }));
    return h('section', { class: 'md-up card' }, kids);
  }

  // ---- the Media tab's places: the reel and drone slots, the home strip and the gallery
  function slotsBox(d) {
    var row = function (feature, title, empty) {
      var id = d.places[feature], m = id ? byId(d, id) : null;
      return h('div', { class: 'md-slot' }, [
        h('h3', { text: title }),
        m ? h('div', { class: 'md-mini' }, [thumbOf(m, 'md-mini-img'), h('span', { text: itemName(m) + (m.visible ? '' : ' (hidden: not on the site)') }),
          h('button', { type: 'button', class: 'btn alt sm', disabled: !!md.busy[feature + ':clear'], text: 'Clear', onclick: function () {
            mrun(feature + ':clear', function () { return A.mediaFeature(m.id, null); }, function (r) { applyItem(r.media); applyPlaces(r.places); return 'Cleared.'; });
          } })]) : h('p', { class: 'hint', text: empty })
      ]);
    };
    return h('section', { class: 'md-slots card' }, [
      h('h2', { text: 'Reel and drone recap' }),
      row('reel', 'The reel', 'None chosen: the site plays the promo reel that came with it. Pick a video below with "Use as the reel".'),
      row('drone', 'Drone recap', 'None chosen: the site keeps its "Drone footage slot" line. Pick a video below with "Use as the drone recap".')
    ]);
  }
  function orderBox(d, list, title, hint, empty) {
    var ids = d.places[list];
    var items = ids.map(function (id) { return byId(d, id); }).filter(Boolean);
    var kids = [h('h2', { text: title }), h('p', { class: 'hint', text: hint })];
    if (!items.length) kids.push(h('p', { class: 'hint', text: empty }));
    else {
      kids.push(h('ol', { class: 'md-order' }, items.map(function (m, i) {
        var k = list + ':' + m.id;
        return h('li', { class: 'md-mini' + (m.visible ? '' : ' hidden-item') }, [
          thumbOf(m, 'md-mini-img'),
          h('span', { text: itemName(m) + (m.visible ? '' : ' (hidden)') }),
          h('span', { class: 'md-mini-acts' }, [
            h('button', { type: 'button', class: 'btn alt sm', disabled: i === 0 || !!md.busy[k + ':up'], 'aria-label': 'Move ' + itemName(m) + ' up', text: 'Up',
              onclick: function () { var to = moved(ids, m.id, -1); if (to) place(list, to, k + ':up', 'Moved up.'); } }),
            h('button', { type: 'button', class: 'btn alt sm', disabled: i === items.length - 1 || !!md.busy[k + ':down'], 'aria-label': 'Move ' + itemName(m) + ' down', text: 'Down',
              onclick: function () { var to = moved(ids, m.id, 1); if (to) place(list, to, k + ':down', 'Moved down.'); } }),
            h('button', { type: 'button', class: 'btn alt sm', disabled: !!md.busy[k + ':out'], 'aria-label': 'Take ' + itemName(m) + ' off', text: 'Take off',
              onclick: function () { place(list, ids.filter(function (x) { return x !== m.id; }), k + ':out', 'Taken off. It stays in the list below.'); } })
          ])
        ]);
      })));
    }
    var err = Object.keys(md.err).filter(function (x) { return x.indexOf(list + ':') === 0; }).map(function (x) { return md.err[x]; })[0];
    if (err) kids.push(h('p', { class: 'msg-err', role: 'alert', text: err }));
    return h('section', { class: 'md-places card' }, kids);
  }
  function unfinishedBox(d) {
    if (!d.unfinished) return null;
    return h('section', { class: 'md-unf notice' }, [
      h('p', { text: plural(d.unfinished, 'upload was', 'uploads were') + ' started more than 24 hours ago and never finished. ' + (d.unfinished === 1 ? 'It is' : 'They are') + ' not on the site.' }),
      isOwner() ? h('button', { type: 'button', class: 'btn alt sm', disabled: !!md.busy.clear, text: 'Clear unfinished uploads', onclick: function () {
        if (!window.confirm('Delete every unfinished upload, and its files in the photo store?')) return;
        mrun('clear', function () { return A.mediaClear(); }, function (r) { return r.cleared ? plural(r.cleared, 'unfinished upload', 'unfinished uploads') + ' cleared.' : 'Nothing to clear.'; });
      } }) : h('p', { class: 'hint', text: 'An owner can clear them.' }),
      md.err.clear ? h('p', { class: 'msg-err', role: 'alert', text: md.err.clear }) : null
    ]);
  }
  function filterBox(d) {
    var sel = h('select', { id: 'md-filter', 'data-k': 'md:filter', onchange: function (e) { md.filter = e.target.value; drawMedia(); } },
      [h('option', { value: '', text: 'Everything' }), h('option', { value: ':hidden', text: 'Hidden' }), h('option', { value: ':none', text: 'Not on an event' })]
        .concat(d.events.map(function (e) { return h('option', { value: e.slug, text: (e.name || e.slug) + (e.event_date ? ' · ' + day(e.event_date) : '') }); })));
    sel.value = md.filter;
    return h('div', { class: 'fld md-filter' }, [h('label', { for: 'md-filter', text: 'Show' }), sel]);
  }
  function filtered(d) {
    var f = md.filter;
    return d.items.filter(function (m) {
      if (!f) return true;
      if (f === ':hidden') return !m.visible;
      if (f === ':none') return !m.event;
      return m.event === f;
    });
  }

  function drawMedia() {
    var host = mediaHost();
    if (!host || !onMediaScreen()) return;
    var d = md.data;
    if (!d) {
      if (!$('[data-bind="media-loading"]', host)) { host.textContent = ''; host.appendChild(h('p', { class: 'hint', 'data-bind': 'media-loading', text: 'Loading photos and videos…' })); }
      return;
    }
    var keep = keepPlace(host, 'data-mid');
    host.textContent = '';
    var back = md.scope === null && window.SCEDITOR ? window.SCEDITOR.backLink() : null;
    if (back) host.appendChild(h('p', { class: 'md-back' }, [h('a', { href: back, class: 'btn alt sm', text: 'Back to Editor Mode' })]));
    host.appendChild(meterBox(d.storage));
    if (md.scope) {
      var perm = permissionBox(d.permission);
      if (perm) host.appendChild(perm);
    }
    host.appendChild(placed(uploadBox(d), 'upload'));
    var order = md.scope ? eventOrder(d) : [];
    var list;
    if (md.scope === null) {
      host.appendChild(placed(slotsBox(d), 'reel drone'));
      host.appendChild(placed(orderBox(d, 'home', 'Home strip', 'Four photos under "Records to beat" on the home page, left to right.',
        'No photos on the home strip: it shows nothing. Pick photos below with "Put on the home strip".'), 'home'));
      host.appendChild(placed(orderBox(d, 'gallery', 'Gallery', 'The gallery page, grouped by event and in this order within each.',
        'The gallery is empty. Add photos and videos below with "Add to the gallery".'), 'gallery'));
      var unf = unfinishedBox(d);
      if (unf) host.appendChild(unf);
      host.appendChild(h('h2', { class: 'md-all-h', text: 'Every photo and video' }));
      host.appendChild(filterBox(d));
      list = filtered(d);
    } else {
      host.appendChild(h('h2', { class: 'md-all-h', text: 'On this event' }));
      host.appendChild(h('p', { class: 'hint', text: 'In the order the event\'s page shows them. The first video is its recap video. Hidden ones keep their place.' }));
      // the event's order first, then uploads still on their way
      list = order.concat(d.items.filter(function (m) { return order.indexOf(m) < 0; }));
    }
    if (!list.length) host.appendChild(h('p', { class: 'hint', text: md.scope === null && md.filter ? 'Nothing matches.' : 'No photos or videos yet.' }));
    else host.appendChild(h('ul', { class: 'md-list' }, list.map(function (m) { return itemCard(m, d, order.indexOf(m), order); })));
    host.appendChild(h('p', { class: 'hint' + (md.stale ? ' stale' : ''), 'data-bind': 'media-updated' }));
    writeMediaUpdated();
    drawUploads();
    putBack(host, 'data-mid', keep);
    // Opened at a place from Editor Mode: that box is brought into view once.
    if (md.place && md.scope === null) {
      var at = $all('[data-place]', host).filter(function (el) { return el.getAttribute('data-place').split(' ').indexOf(md.place) >= 0; })[0];
      md.place = null;
      if (at) at.scrollIntoView({ block: 'start' });
    }
  }
  function placed(el, names) { el.setAttribute('data-place', names); return el; }

  // ---- the upload queue
  var STEP_WORD = { waiting: 'Waiting', preparing: 'Getting it ready', starting: 'Starting', sending: 'Sending', checking: 'Checking' };
  function enqueue(files, scope, limits) {
    files.forEach(function (f) {
      uploads.push({ key: A.newId(), file: f, name: f.name || 'file', scope: scope, limits: limits, state: 'waiting', sent: 0, total: f.size || 0,
        message: null, retry: false, requestId: A.newId(), prepared: null, preview: null, mediaId: null });
    });
    drawUploads();
    pump();
  }
  function pump() {
    if (uploading || !state.me) return;
    var u = uploads.filter(function (x) { return x.state === 'waiting'; })[0];
    if (!u) return;
    uploading = u;
    runUpload(u).then(function () {
      uploading = null;
      drawUploads();
      pump();
    });
  }
  function upFail(u, message, retry) {
    u.state = 'failed';
    u.message = message;
    u.retry = retry;
    drawUploads();
    return null;
  }
  function upFailRes(u, res) {
    if (handled(res)) return upFail(u, 'Stopped: sign in again, then press Try again.', true);
    if (res.status === 0) return upFail(u, 'The portal could not be reached. Nothing is lost: press Try again.', true);
    var e = A.errorOf(res);
    return upFail(u, e.message || 'Something went wrong.', res.status !== 400);
  }
  function runUpload(u) {
    if (!state.me) return Promise.resolve();
    u.state = 'preparing';
    u.message = null;
    drawUploads();
    var max = u.limits ? u.limits.video_max_bytes : 100 * 1000 * 1000;
    var ready = u.prepared ? Promise.resolve(u.prepared) : M.prepare(u.file, max);
    return ready.then(function (p) {
      u.prepared = p;
      if (!u.preview && window.URL && URL.createObjectURL) u.preview = URL.createObjectURL(p.thumb);
      u.total = p.file.size + p.thumb.size;
      u.sent = 0;
      u.state = 'starting';
      drawUploads();
      return A.mediaUpload({ request_id: u.requestId, event: u.scope || null, kind: p.kind, width: p.width, height: p.height,
        duration: p.kind === 'video' ? p.duration : undefined,
        files: [{ role: 'file', type: p.type, size: p.file.size }, { role: 'thumb', type: 'image/jpeg', size: p.thumb.size }] })
        .then(function (res) {
          if (!res.ok || !res.data || !res.data.media) return upFailRes(u, res);
          u.mediaId = res.data.media.id;
          if (res.data.media.status === 'ready') return upDone(u);
          return sendFiles(u, res.data.uploads);
        });
    }, function (err) { return upFail(u, (err && err.message) || M.UNREADABLE, !!(err && err.retry)); });
  }
  function sendFiles(u, list) {
    u.state = 'sending';
    var base = 0;
    var chain = Promise.resolve(true);
    list.forEach(function (up) {
      chain = chain.then(function (ok) {
        if (!ok || !state.me) return false;
        var blob = up.role === 'file' ? u.prepared.file : u.prepared.thumb, start = base;
        base += blob.size;
        return M.put(up.url, blob, up.type, function (n) { u.sent = start + n; drawUploads(); }).then(function (r) {
          if (r.ok) return true;
          upFail(u, 'The file could not be sent to the photo store' + (r.status ? ' (it answered ' + r.status + ')' : '') + '. Press Try again.', true);
          return false;
        });
      });
    });
    return chain.then(function (ok) {
      if (!ok || !state.me) return null;
      u.state = 'checking';
      u.sent = u.total;
      drawUploads();
      return A.mediaConfirm(u.mediaId).then(function (res) {
        if (!res.ok || !res.data) return upFailRes(u, res);
        return upDone(u);
      });
    });
  }
  function upDone(u) {
    uploads = uploads.filter(function (x) { return x !== u; });
    if (u.preview && window.URL) URL.revokeObjectURL(u.preview);
    note(u.name + ' is uploaded. ' + (u.prepared && u.prepared.note ? u.prepared.note + ' ' : '') + 'It stays hidden until you show it on the site.');
    if (onMediaScreen()) loadMedia(false);
    return null;
  }
  function drawUploads() {
    var host = mediaHost();
    var box = host && onMediaScreen() ? $('[data-bind="media-queue"]', host) : null;
    if (!box) return;
    box.textContent = '';
    uploads.filter(function (u) { return md.scope === null || u.scope === md.scope; }).forEach(function (u) {
      var pct = u.total ? Math.min(100, Math.floor(u.sent / u.total * 100)) : 0;
      var bar = h('span');
      bar.style.width = pct + '%';
      var acts = [];
      if (u.state === 'failed' && u.retry) acts.push(h('button', { type: 'button', class: 'btn sm', text: 'Try again', onclick: function () { u.state = 'waiting'; drawUploads(); pump(); } }));
      if (u.state === 'failed' || u.state === 'waiting') {
        acts.push(h('button', { type: 'button', class: 'btn alt sm', text: 'Remove', onclick: function () {
          uploads = uploads.filter(function (x) { return x !== u; });
          if (u.preview && window.URL) URL.revokeObjectURL(u.preview);
          drawUploads();
        } }));
      }
      box.appendChild(h('li', { class: 'md-q' + (u.state === 'failed' ? ' failed' : '') }, [
        u.preview ? h('img', { src: u.preview, alt: '', class: 'md-mini-img' }) : h('div', { class: 'md-ph md-mini-img', 'aria-hidden': 'true' }),
        h('div', null, [
          h('p', { class: 'md-q-name', text: u.name }),
          u.state === 'failed' ? h('p', { class: 'msg-err', role: 'alert', text: u.message })
            : h('p', { class: 'hint', text: STEP_WORD[u.state] + (u.state === 'sending' ? ' · ' + pct + '%' : '') + (u.scope ? '' : ' · not on an event') }),
          // a video that goes up with a plain dark poster says why
          u.prepared && u.prepared.note ? h('p', { class: 'hint', text: u.prepared.note }) : null,
          u.state === 'sending' || u.state === 'checking' ? h('div', { class: 'md-bar', 'aria-hidden': 'true' }, [bar]) : null,
          acts.length ? h('div', { class: 'md-acts' }, acts) : null
        ])
      ]));
    });
  }
  window.addEventListener('beforeunload', function (e) {
    if (!uploading) return;
    e.preventDefault();
    e.returnValue = '';
  });
  function clearMedia() {
    stopMediaTimer();
    md = freshMedia(undefined);
    mdrafts = {};
    uploads.forEach(function (u) { if (u.preview && window.URL) URL.revokeObjectURL(u.preview); });
    uploads = [];
    ['media', 'photos'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
  }

  // ---------------------------------------------------------------- messages
  var KIND_LABEL = { contact: 'Message', booking: 'Booking', volunteer: 'Volunteer', privacy: 'Privacy note', claim: 'Result claim' };
  // The claims on screen, by the result they are for, so Assign can mark the others on that result done too.
  var claimItems = [];
  var MSG_STATUS = { 'new': 'New', read: 'Read', done: 'Done' };

  function mailto(email, subject) {
    var at = email.lastIndexOf('@');
    if (at < 1) return null;
    return 'mailto:' + encodeURIComponent(email.slice(0, at)) + '@' + encodeURIComponent(email.slice(at + 1)) +
      '?subject=' + encodeURIComponent(subject || 'Re: your message to Sunset Circuit');
  }

  function row(label, value) { return [h('dt', { text: label }), h('dd', null, [value])]; }

  function messageItem(m) {
    var preview = (m.text || '').replace(/\s+/g, ' ').trim();
    if (m.claim) preview = [m.claim.challenge_name, m.claim.shown, m.event && m.event.name].filter(Boolean).join(' · ');
    if (!preview && m.event) preview = m.event.name;
    if (preview.length > 90) preview = preview.slice(0, 88) + '…';

    var statusEl = h('span', { class: 'msg-status', text: MSG_STATUS[m.status] || m.status });
    var acts = h('div', { class: 'row msg-acts' });
    var li = h('li', { class: 'msg st-' + m.status });

    // A result claim: Assign names the result and closes the claim; Dismiss closes it and changes nothing else.
    function claimDone(to) {
      var from = m.status;
      m.status = to;
      li.className = 'msg st-' + to;
      statusEl.textContent = MSG_STATUS[to];
      if (from === 'new' && to !== 'new') setNewCount(state.newCount - 1);
      drawActions();
    }
    function claimAct(btn, assign) {
      busy(btn, true);
      (assign ? A.assignClaim(m.id) : A.dismissClaim(m.id)).then(function (res) {
        busy(btn, false);
        if (!res.ok) {
          if (A.errorOf(res).code === 'claim_closed') claimDone('done');
          return failed(res);
        }
        claimDone('done');
        if (assign) {
          claimItems.forEach(function (c) { if (c.m !== m && c.m.claim.result_id === m.claim.result_id && c.m.status !== 'done') c.done('done'); });
          note(stop('Assigned to ' + m.name) + (res.data.other_claims_closed ? ' ' + plural(res.data.other_claims_closed, 'other claim', 'other claims') + ' on that result closed.' : ''));
        } else note('Claim dismissed.');
      });
    }
    if (m.claim) claimItems.push({ m: m, done: claimDone });

    function drawActions() {
      acts.textContent = '';
      if (m.claim && m.status !== 'done') {
        acts.appendChild(h('button', { type: 'button', class: 'btn sm', text: 'Assign to ' + (m.name || 'them'), onclick: function (e) { claimAct(e.currentTarget, true); } }));
        acts.appendChild(h('button', { type: 'button', class: 'btn alt sm', text: 'Dismiss', onclick: function (e) { claimAct(e.currentTarget, false); } }));
        return;
      }
      if (m.claim) return;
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
    if (m.claim) {
      kv = kv.concat(row('Challenge', m.claim.challenge_name || '(gone)'));
      kv = kv.concat(row('Result', m.claim.shown || '(gone)'));
      kv = kv.concat(row('Claimed name', m.name || ''));
      if (m.event) kv = kv.concat(row('Results', h('a', { href: partHref(m.event.slug, 'results'), text: 'Open the results of ' + m.event.name })));
    } else (m.detail_rows || []).forEach(function (r) { kv = kv.concat(row(r[0], String(r[1]))); });
    kv = kv.concat(row('Received', when(m.received_at)));

    li.appendChild(h('details', null, [
      h('summary', null, [
        h('span', { class: 'msg-top' }, [h('span', { class: 'tag k-' + m.kind, text: KIND_LABEL[m.kind] || m.kind }), statusEl, h('time', { datetime: m.received_at, text: when(m.received_at) })]),
        h('b', { class: 'msg-name', text: m.name || '(no name)' }),
        preview ? h('span', { class: 'msg-line', text: preview }) : null
      ]),
      h('div', { class: 'msg-body' }, [
        m.text ? h('p', { class: 'msg-text', text: m.text }) : null,
        // Step 15: the answers to the form's questions, as they were asked.
        m.answers && m.answers.length ? h('section', { class: 'reg-answers', 'aria-label': 'Answers' }, [h('h3', { class: 'ans-h', text: 'Answers' }), answerRows(m.answers)]) : null,
        h('dl', { class: 'kv' }, kv),
        acts
      ])
    ]));
    return li;
  }

  function loadMessages(more) {
    var list = bound('messages')[0], moreBtn = $('[data-act="more-messages"]');
    if (!more) { list.textContent = ''; state.next = null; moreBtn.hidden = true; claimItems = []; }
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
    setText('temp-title', '');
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
    $('[data-form="add"]').addEventListener('submit', onAdd);
    $all('[data-act="sign-out"]').forEach(function (b) { b.addEventListener('click', onSignOut); });
    $all('[data-act="change-password"]').forEach(function (b) { b.addEventListener('click', function () { showPassword(false); }); });
    $all('[data-act="refresh"]').forEach(function (b) { b.addEventListener('click', function () { load(state.screen); }); });
    $('[data-act="more-messages"]').addEventListener('click', function () { loadMessages(true); });
    $('[data-act="more-mails"]').addEventListener('click', function () { loadEmails(true); });
    var mailFilter = $('[data-form="mail-filter"]');
    mailFilter.addEventListener('submit', function (e) { e.preventDefault(); });
    $all('input[name="kind"]', mailFilter).forEach(function (i) {
      i.addEventListener('change', function () { mailList.kind = i.value; mailList.open = {}; loadEmails(false); });
    });
    $('[data-act="copy-temp"]').addEventListener('click', onCopy);
    $('[data-act="close-temp"]').addEventListener('click', closeTemp);
    // Show and Hide on any password box, including the change-password form that comes and goes.
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.pw-show');
      if (!b) return;
      var input = document.getElementById(b.getAttribute('data-show'));
      if (!input) return;
      var showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      b.textContent = showing ? 'Show' : 'Hide';
      b.setAttribute('aria-pressed', showing ? 'false' : 'true');
      input.focus();
    });
    bindEvent();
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
