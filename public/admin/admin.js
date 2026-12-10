/* The team portal's screens: sign in, set a new password, overview, one event (entrants, payments and check-in),
   messages and team.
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
    if (screen !== 'event') stopEventTimer();
    if (screen !== 'password') unmountPassword();
    state.screen = screen;
    document.body.setAttribute('data-now', screen);
    if (screen !== 'event') document.title = 'Sunset Circuit Team';
    $all('[data-screen]').forEach(function (el) { el.hidden = el.getAttribute('data-screen') !== screen; });
    var signedIn = !!state.me;
    $all('[data-when="in"]').forEach(function (el) { el.hidden = !signedIn; });
    $all('[data-when="tabs"]').forEach(function (el) { el.hidden = !signedIn || state.forced; });
    var tab = screen === 'event' ? 'overview' : screen;
    $all('[data-tab]').forEach(function (a) {
      if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', screen === 'event' ? 'true' : 'page');
      else a.removeAttribute('aria-current');
    });
    $all('[data-act="change-password"]').forEach(function (b) { b.hidden = state.forced; });
    clearTimeout(statusTimer);
    setText('status', '');
    window.scrollTo(0, 0);
  }

  function route() {
    var tab = (location.hash || '#overview').slice(1);
    var m = /^event\/([a-z0-9][a-z0-9-]{0,63})$/.exec(tab);
    if (m) return openEvent(m[1]);
    if (['overview', 'messages', 'team'].indexOf(tab) < 0) tab = 'overview';
    if (tab === 'team' && state.me.role !== 'owner') tab = 'overview';
    show(tab);
    load(tab);
  }

  function load(tab) {
    if (tab === 'overview') loadOverview();
    else if (tab === 'messages') loadMessages(false);
    else if (tab === 'team') loadTeam();
    else if (tab === 'event') loadEvent(true);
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
    clearEvent();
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
    // The whole card opens the event: the link in the heading is stretched over it.
    return h('article', { class: 'ev-card st-' + e.status }, [
      h('header', null, [
        h('h2', null, [h('a', { class: 'ev-link', href: '#event/' + e.slug, text: e.name })]),
        h('span', { class: 'tag st-' + e.status, text: STATUS_LABEL[e.status] || e.status })
      ]),
      h('p', { class: 'ev-when', text: whenLine }),
      h('dl', { class: 'nums' }, nums),
      h('p', { class: 'ev-go', 'aria-hidden': 'true', text: 'Entrants and check-in →' })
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
  var COLUMNS = [['names', 'Names'], ['people', 'People'], ['email', 'Email'], ['phone', 'Phone'], ['paid', 'Paid'], ['how', 'How'],
    ['total', 'Total'], ['checked_in', 'Checked in'], ['photos', 'Photos'], ['pass', 'Pass'], ['signed_up', 'Signed up']];
  var PEOPLE_FIXED = 'Adult or youth, and who is on the sign-up, cannot be changed here because they change the fee. ' +
    'To change them, remove this sign-up and sign up again on the public page.';

  // One event's state. It is replaced whole when another event opens, so an answer for the old one finds itself stale.
  function freshEvent(slug) {
    return {
      slug: slug, data: null, sig: null, loadedAt: 0, shown: false,
      query: '', filter: 'all', sort: 'names', dir: 1, openId: null, anchor: null,
      busy: {}, saving: 0, gen: 0, again: false, timer: 0,
      drafts: {}, panels: {}, errors: {}, lastKey: null
    };
  }
  var ev = freshEvent(null);

  function stopEventTimer() { clearInterval(ev.timer); ev.timer = 0; }

  // Forget the event: on sign-out nothing typed or loaded is left on the page.
  function clearEvent() {
    stopEventTimer();
    ev = freshEvent(null);
    ['ev-totals', 'ev-list', 'ev-when', 'ev-count', 'ev-updated'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
    setText('ev-name', 'Event');
    setHidden('ev-status', true);
    $all('[data-form="ev-tools"], [data-form="ev-filter"]').forEach(function (f) { f.reset(); });
  }

  function openEvent(slug) {
    if (ev.slug !== slug) {
      clearEvent();
      ev = freshEvent(slug);
    }
    show('event');
    stopEventTimer();
    ev.timer = setInterval(function () { autoRefresh(); }, REFRESH_MS);
    if (ev.data) renderEvent();
    loadEvent(!ev.data);
  }

  // True while someone is typing in a box inside the list: an automatic reload would close a phone's keyboard.
  function typing() {
    var a = document.activeElement, box = bound('ev-list')[0];
    return !!(a && box && box.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'radio' && a.type !== 'checkbox')));
  }

  function autoRefresh() {
    if (state.screen !== 'event' || document.hidden || ev.saving || typing()) return;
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
    document.title = e.name + ' · Sunset Circuit Team';

    var box = bound('ev-totals')[0];
    box.textContent = '';
    box.appendChild(tile(t.checked_in + ' / ' + t.people, 'checked in of ' + plural(t.people, 'person', 'people') + ' coming (' + plural(t.adults, 'adult', 'adults') + ', ' + t.youth + ' youth)'));
    if (e.kind === 'paid' || t.unpaid_registrations) {
      box.appendChild(tile(String(t.unpaid_registrations), (t.unpaid_registrations === 1 ? 'sign-up unpaid' : 'sign-ups unpaid') +
        (t.unpaid_registrations ? ' · ' + dollars(t.owed_cents) + ' owed' : ''), t.unpaid_registrations ? 'owes' : null));
    } else box.appendChild(tile('Free', (e.kind === 'hosted' ? 'hosted event' : 'event') + ': nothing to pay'));
    box.appendChild(t.capacity == null ? tile('No limit', 'on places') : tile(String(t.spots_left), (t.spots_left === 1 ? 'place left' : 'places left') + ' of ' + t.capacity));
    box.appendChild(tile(String(t.registrations), t.registrations === 1 ? 'sign-up' : 'sign-ups'));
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
    return h('ul', { class: 'regs' }, regs.map(function (r) {
      var open = ev.openId === r.id;
      return h('li', { class: regClass(r), 'data-reg': r.id, 'aria-busy': ev.busy[r.id] ? 'true' : null }, [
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

  function sortBy(key) {
    if (ev.sort === key) ev.dir = -ev.dir;
    else { ev.sort = key; ev.dir = 1; }
    renderList();
  }

  function grid(regs) {
    var head = h('tr', null, COLUMNS.map(function (c) {
      var on = ev.sort === c[0];
      return h('th', { scope: 'col', 'aria-sort': on ? (ev.dir === 1 ? 'ascending' : 'descending') : null }, [
        h('button', { type: 'button', class: 'th-sort', 'data-k': 'sort:' + c[0], onclick: function () { sortBy(c[0]); } }, [
          c[1], h('span', { class: 'arrow', 'aria-hidden': 'true', text: on ? (ev.dir === 1 ? ' ▲' : ' ▼') : '' })
        ])
      ]);
    }));
    var rows = [];
    regs.forEach(function (r) {
      var open = ev.openId === r.id, n = E.inCount(r);
      var adults = r.people.filter(function (p) { return p.division === 'adult'; }).length;
      rows.push(h('tr', { class: regClass(r), 'data-reg': r.id, 'aria-busy': ev.busy[r.id] ? 'true' : null }, [
        h('td', { class: 'g-names' }, [h('button', { type: 'button', class: 'g-toggle', 'aria-expanded': open ? 'true' : 'false', 'data-k': r.id + ':toggle', onclick: function () { toggle(r.id); } },
          r.people.map(function (p) { return h('span', { class: 'reg-p' + (p.checked_in_at ? ' in' : '') }, [p.name, ' ', h('small', { text: DIV_WORD[p.division] || p.division })]); }))]),
        h('td', { class: 'num' }, [String(r.people.length), h('small', { text: adults + ' A · ' + (r.people.length - adults) + ' Y' })]),
        h('td', { class: 'g-email', text: r.contact_email || '' }),
        h('td', { class: 'g-phone', text: r.contact_phone || '' }),
        h('td', null, [payTag(r)]),
        h('td', { text: r.payment_method ? METHOD_WORD[r.payment_method] : '' }),
        h('td', { class: 'num', text: dollars(r.total_cents) }),
        h('td', null, [n === r.people.length ? h('span', { class: 'tag in-all', text: '✓ ' + n }) : n ? h('span', { class: 'tag in-some', text: n + ' of ' + r.people.length }) : h('span', { class: 'g-dim', text: 'No' })]),
        h('td', null, [r.photo_permission ? h('span', { class: 'g-dim', text: 'Yes' }) : h('span', { class: 'tag nophoto', text: 'No photos' })]),
        h('td', null, [h('code', { text: r.pass_code })]),
        h('td', { class: 'g-when', text: when(r.signed_up_at) })
      ]));
      if (open) rows.push(h('tr', { class: 'g-open' }, [h('td', { colspan: String(COLUMNS.length) }, [body(r)])]));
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
    if (r.payment_status === 'unpaid') kids.push(owes(r));
    kids.push(people(r));
    kids.push(payment(r, owner));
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

  function payment(r, owner) {
    var s = r.payment_status;
    if (s === 'free') return h('p', { class: 'reg-pay hint', text: 'No fee for this sign-up: nothing to pay.' });
    var line = s === 'unpaid' ? 'Unpaid · ' + dollars(r.total_cents) + ' owed'
      : s === 'paid' ? 'Paid ' + dollars(r.total_cents) + (paidLine(r) ? ' ' + paidLine(r) : '')
      : s === 'comp' ? 'Comp · no charge (the fee would be ' + dollars(r.total_cents) + ')'
      : 'Refunded ' + dollars(r.total_cents) + (r.payment_method ? ' · was paid by ' + METHOD_WORD[r.payment_method] : '');
    var head = [h('p', { class: 'reg-pay' }, [h('b', { text: 'Payment: ' }), line]), r.payment_note ? h('p', { class: 'reg-note', text: 'Note: ' + r.payment_note }) : null];
    if (!owner && (s === 'comp' || s === 'refunded')) return h('section', { class: 'reg-paybox' }, head.concat(h('p', { class: 'hint', text: 'Only an owner can change a comp or refunded sign-up.' })));
    if (!owner && s === 'unpaid') return h('section', { class: 'reg-paybox' }, head);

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
      if (to === 'unpaid' && s !== 'unpaid' && !window.confirm('Mark this sign-up unpaid? How it was paid, the note and the time are cleared.')) return;
      if (to === 'refunded' && s !== 'refunded' && !window.confirm('Mark ' + dollars(r.total_cents) + ' as refunded? Do this once the money is back with them.')) return;
      if (to === 'comp' && s !== 'comp' && !window.confirm('Mark this sign-up comp? They owe nothing.')) return;
      setPayment(r, to, method, note, r.id + ':pay-save');
    } }, [statusBox, methodBox, noteBox, h('button', { type: 'submit', class: 'btn sm', 'data-k': r.id + ':pay-save', text: 'Save payment' })]);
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
    kv = kv.concat(row('Photos', r.photo_permission ? 'Allowed' : h('b', { class: 'no-photos', text: 'No photos of anyone on this sign-up' })));
    kv = kv.concat(row('News emails', r.news_opt_in ? 'Yes' : 'No'));
    kv = kv.concat(row('Privacy note', r.privacy_note ? h('span', { class: 'pre', text: r.privacy_note }) : 'None'));
    return h('dl', { class: 'kv reg-kv' }, kv);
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
      run(r, k, function () { return A.updateRegistration(r.id, { email: email, phone: phone, people: names }); }, function (mine, d) {
        dropDrafts(r.id + ':c-');
        mine.panels[r.id + ':correct'] = false;
        return d.changed ? 'Corrected.' : 'Nothing to change: it already says that.';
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
      kids.push(h('p', { class: 'warn-box', text: 'This sign-up is marked paid: ' + dollars(r.total_cents) + (paidLine(r) ? ' ' + paidLine(r) : '') +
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
        if (failedToo) failedToo(mine, res);
        mine.errors[r.id] = failText(res);
        status(failText(res));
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
      mine.data.registrations = mine.data.registrations.map(function (x) { return x.id === d.registration.id ? d.registration : x; });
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
    var onWide = function () { if (state.screen === 'event') renderList(); };
    if (WIDE.addEventListener) WIDE.addEventListener('change', onWide); else if (WIDE.addListener) WIDE.addListener(onWide);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.me && state.screen === 'event' && !ev.saving) loadEvent(false);
    });
  }

  // ---------------------------------------------------------------- messages
  var KIND_LABEL = { contact: 'Message', booking: 'Booking', volunteer: 'Volunteer', privacy: 'Privacy note' };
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
