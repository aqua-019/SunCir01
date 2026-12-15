/* The team portal's shell: which screen shows and the addresses (#overview, #event/<slug>/..., #editor/...), Editor
   Mode's files loaded the first time #editor opens, the other screens' files loaded on demand too (step 20), signing in
   and out, changing a password, and the wiring. The screens themselves are in the portal-*.js files, with what they
   share in portal.js and dom.js.

   Adds to SCPORTAL: show. Takes from SCPORTAL: what portal.js adds, as listed below; from the other files,
   loadOverview (portal-overview.js); stopEventTimer, clearEvent, openEvent, bindEvent, refreshPart (portal-event.js);
   drawNewEvent (portal-details.js); cancelRuns, freshMailList, loadEmails (portal-email.js); openMedia,
   stopMediaTimer, loadMedia, clearMedia (portal-media.js); loadMessages, closeTemp, onCopy, loadTeam, onAdd
   (portal-team.js). Shares: mailList (portal-email.js). Replaces (with P.share): nev (portal-details.js), mailList
   (portal-email.js).

   A classic script, loaded last. Every call to the server goes through window.SCADMIN (api.js). Everything the server
   sends is put on the page as text, never as HTML. Times are shown in America/New_York, where the events are. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, $all = D.$all, h = D.h;
  var state = P.state, bound = P.bound, setText = P.setText, setHidden = P.setHidden, messageFor = P.messageFor,
    status = P.status, loaded = P.loaded, handled = P.handled, busy = P.busy, showError = P.showError,
    refreshCounts = P.refreshCounts;
  // From the other files, found in SCPORTAL when called (a file may load after this one). From step 20 only
  // portal-overview.js comes with the page: the other screens' files come on demand (SCREEN_FILES, below). What runs
  // whether or not they have come (leaving a screen, signing out) is called only once its file has added it (soft).
  function soft(name) { return function () { if (P[name]) return P[name].apply(null, arguments); }; }
  var loadOverview = P.late('loadOverview'), stopEventTimer = soft('stopEventTimer'),
    clearEvent = soft('clearEvent'), openEvent = P.late('openEvent'), bindEvent = P.late('bindEvent'),
    refreshPart = P.late('refreshPart'), drawNewEvent = P.late('drawNewEvent'), cancelRuns = soft('cancelRuns'),
    freshMailList = P.late('freshMailList'), loadEmails = P.late('loadEmails'), openMedia = P.late('openMedia'),
    stopMediaTimer = soft('stopMediaTimer'), loadMedia = P.late('loadMedia'), clearMedia = soft('clearMedia'),
    loadMessages = P.late('loadMessages'), closeTemp = soft('closeTemp'), onCopy = P.late('onCopy'),
    loadTeam = P.late('loadTeam'), onAdd = P.late('onAdd');
  // Shared with other files (see portal.js): this file's copy follows every P.share.
  var mailList;
  P.watch('mailList', function (v) { mailList = v; });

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
    status('');
    window.scrollTo(0, 0);
  }

  function route() {
    var tab = (location.hash || '#overview').slice(1);
    var target = screenOf(tab);
    if (target !== 'overview' && target !== 'editor' && !screenFiles.ready()) return openScreens(target);
    unopening();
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

  // ---------------------------------------------------------------- files loaded on demand (steps 17 and 20)
  // Step 20: the deployment's id, when the page carries it (api/page.js draws it with Skew Protection on), goes on every
  // file loaded here, as on the page's own: the same deployment's file, which the browser keeps a year.
  var DPL = (function () {
    var meta = document.querySelector('meta[name="sc-dpl"]'), id = meta && meta.getAttribute('content');
    return id && /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : null;
  })();
  function tagged(src) { return DPL ? src + (src.indexOf('?') < 0 ? '?' : '&') + 'dpl=' + DPL + '&sc-dpl=' + DPL : src; }

  // A group of files loaded in order, once, by load() (one load at a time: a second call gets the first's promise).
  // Each file is [address, name]: it ran when window[name] or SCPORTAL[name] is there. load() settles true once all ran.
  // inOrder: each file takes the ones before it as it runs, so a file that fails, and every file after it (which ran
  // without it), is loaded again next time; the files before it stay. Otherwise only the files that failed are loaded
  // again (a portal file adds to SCPORTAL, and must not run twice).
  function fileGroup(files, inOrder) {
    var ran = files.map(function () { return false; });
    var g = { loading: null };
    g.ready = function () { return ran.every(Boolean); };
    g.load = function () {
      if (g.ready()) return Promise.resolve(true);
      if (g.loading) return g.loading;
      var todo = [];
      ran.forEach(function (done, i) { if (!done) todo.push(i); });
      g.loading = Promise.all(todo.map(function (i) {
        return new Promise(function (settle) {
          var el = document.createElement('script');
          el.src = tagged(files[i][0]);
          el.async = false;
          el.onload = function () { settle({ i: i, el: el, ok: !!(window[files[i][1]] || P[files[i][1]]) }); };
          el.onerror = function () { settle({ i: i, el: el, ok: false }); };
          document.body.appendChild(el);
        });
      })).then(function (results) {
        g.loading = null;
        var broken = false;
        results.forEach(function (r) {
          if (r.ok && !(inOrder && broken)) { ran[r.i] = true; return; }
          broken = true;
          if (r.el.parentNode) r.el.parentNode.removeChild(r.el);
        });
        return g.ready();
      });
      return g.loading;
    };
    return g;
  }

  // Editor Mode's files (step 17) come the first time #editor opens, in this order.
  var EDITOR_FILES = [['/site.js', 'SCSITE'], ['/admin/editor-core.js', 'SCEDITCORE'], ['/admin/editor-tools.js', 'SCEDITTOOLS'],
    ['/admin/editor-layout.js', 'SCEDITLAYOUT'], ['/admin/editor-forms.js', 'SCEDITFORMS'], ['/admin/help.js', 'SCHELP'],
    ['/admin/editor-help.js', 'SCEDITHELP'], ['/admin/editor-fields.js', 'SCEDITFIELDS'], ['/admin/editor-preview.js', 'SCEDITPREVIEW'],
    ['/admin/editor-sheets.js', 'SCEDITSHEETS'], ['/admin/editor.js', 'SCEDITOR']];
  var editorFiles = fileGroup(EDITOR_FILES, true);
  function loadEditorFiles() { return editorFiles.load(); }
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

  // Step 20: every screen but the overview (and Editor Mode, above) needs these, which the page does not load: they come
  // the first time one of those screens opens, or once the overview is drawn and the phone is idle, whichever is first.
  // media.js before portal-media.js, which uses it.
  var SCREEN_FILES = [['/admin/media.js', 'SCMEDIA'], ['/admin/portal-email.js', 'loadEmails'], ['/admin/portal-event.js', 'openEvent'],
    ['/admin/portal-details.js', 'drawDetails'], ['/admin/portal-results.js', 'loadResults'], ['/admin/portal-media.js', 'openMedia'],
    ['/admin/portal-team.js', 'loadMessages']];
  var screenFiles = fileGroup(SCREEN_FILES, false);
  var eventBound = false;
  function loadScreenFiles() {
    return screenFiles.load().then(function (ok) {
      // the event screen's own controls are wired once its file is here
      if (P.bindEvent && !eventBound) { eventBound = true; bindEvent(); }
      return ok;
    });
  }
  // Which screen an address opens, as route() reads it.
  function screenOf(tab) {
    if (/^event\//.test(tab)) return 'event';
    if (/^editor(?:\/|$)/.test(tab)) return 'editor';
    if (/^media\//.test(tab)) return 'media';
    if (tab === 'new-event' && state.me && state.me.role === 'owner') return 'new-event';
    return ['messages', 'media', 'email', 'team'].indexOf(tab) >= 0 ? tab : 'overview';
  }
  // While the files come, the tab shows as chosen and no screen shows (none works without its file): "Opening…" under
  // the status line, or the failure and Try again.
  var opening = null, openTry = 0;
  function unopening() { if (opening && opening.parentNode) opening.parentNode.removeChild(opening); opening = null; }
  function openScreens(target) {
    var mine = ++openTry;
    show(target);
    $all('[data-screen]').forEach(function (el) { el.hidden = true; });
    function line(kids) {
      if (!opening) {
        var st = bound('status')[0];
        opening = h('div', { 'data-bind': 'opening' });
        st.parentNode.insertBefore(opening, st.nextSibling);
      }
      opening.textContent = '';
      kids.forEach(function (k) { opening.appendChild(k); });
    }
    // Busy while the files load (as a screen's own loading is, for whatever waits on it); the failure is not.
    line([h('p', { class: 'hint', role: 'status', text: 'Opening…' })]);
    opening.setAttribute('aria-busy', 'true');
    return loadScreenFiles().then(function (ok) {
      // only the latest address asked for goes on, and nothing if it no longer needs the files or nobody is signed in
      if (mine !== openTry || !state.me || !opening) return;
      if (ok) return route();
      var again = h('button', { type: 'button', class: 'btn alt sm', text: 'Try again', onclick: function () { openScreens(screenOf((location.hash || '#overview').slice(1))); } });
      line([h('p', { class: 'msg-err', role: 'alert', text: 'This screen could not open. Check the connection and try again.' }), again]);
      opening.removeAttribute('aria-busy');
      again.focus();
    });
  }
  // Once the overview is drawn: the screens' files while the phone is idle, so the next tap does not wait for them. A
  // failure says nothing here; the screen that needs them tries again.
  function prefetchScreens() {
    if (screenFiles.ready()) return;
    var go = function () { if (state.me) loadScreenFiles(); };
    if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 2000 });
    else setTimeout(go, 200);
  }

  function load(tab) {
    if (tab === 'overview') { var drawn = loadOverview(); if (drawn && drawn.then) drawn.then(prefetchScreens); }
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
    openTry++;
    unopening();
    state.me = null;
    state.note = null;
    state.emailOn = null;
    state.forced = false;
    state.next = null;
    state.passes = null;
    if (P.cancelRuns) cancelRuns(); else P.share('passRun', null);
    if (P.freshMailList) P.share('mailList', freshMailList());
    $all('form').forEach(function (f) { f.reset(); });
    $all('.pw input').forEach(function (i) { i.type = 'password'; });
    $all('.pw-show').forEach(function (b) { b.textContent = 'Show'; b.setAttribute('aria-pressed', 'false'); });
    ['events', 'totals', 'passes', 'messages', 'people', 'mails', 'unfinished'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
    ['signin-error', 'password-error', 'add-error'].forEach(function (n) { showError(n, ''); });
    closeTemp();
    clearEvent();
    clearMedia();
    if (window.SCEDITOR) window.SCEDITOR.wipe();
    P.share('nev', { dd: {}, slugTyped: false, busy: false, msg: null, field: null });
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
    // An address straight to another screen (a reload, a bookmark): its files start now, beside the sign-in check.
    var first = screenOf((location.hash || '#overview').slice(1));
    if (first !== 'overview' && first !== 'editor' && location.hash) loadScreenFiles();
    A.me().then(function (res) {
      if (res.ok && res.data && res.data.me) return signedIn(res.data.me);
      if (res.status === 401) return showSignin('');
      showSignin(messageFor(res));
    });
  }

  start();

  P.add({ show: show });
})();
