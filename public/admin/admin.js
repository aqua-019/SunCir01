/* The team portal's shell: which screen shows and the addresses, Editor Mode's files loaded the first time #editor
   opens, the other screens' files loaded on demand too (step 20), signing in and out, changing a password, and the
   wiring. The screens themselves are in the portal-*.js files, with what they share in portal.js and dom.js.

   Step 23: five places, Today (#today), Events (#events), Messages (#messages), Editor (#editor) and More (#more), at
   the top on a computer and in a bar at the bottom on a phone. Every screen is in one of them (PLACE), which is marked
   aria-current="page". The addresses: #today (and the old #overview), #events, #event/<slug>[/results|/details|
   /photos], #event/<slug>/signup/<id>, #event/<slug>?show=<filter>, #new-event, #messages[/<filter>[/<id>]], #editor/...,
   #more, #media[/<place>], #email[/unfinished], #team, #payments[?method=&event=&when=], #setup, #help[/<topic>], and from step 27
   #numbers[/<slug>][?compare=<slug>,...] and #activity (owners).

   Adds to SCPORTAL: show. Takes from SCPORTAL: what portal.js adds, as listed below; from the other files, openToday,
   loadToday, stopTodayTimer, clearToday (portal-today.js); loadEvents, loadSetup, clearOverview
   (portal-overview.js); loadPayments, clearPayments (payments.js); stopEventTimer, clearEvent, openEvent, bindEvent, refreshPart (portal-event.js); drawNewEvent
   (portal-details.js); cancelRuns, freshMailList, loadEmails (portal-email.js); openMedia, stopMediaTimer, loadMedia,
   clearMedia (portal-media.js); loadMessages, clearMessages, closeTemp, onCopy, loadTeam, onAdd (portal-team.js);
   openHelp, clearHelp (portal-help.js); loadNumbers (portal-numbers.js); loadActivity (portal-activity.js). Shares:
   mailList (portal-email.js). Replaces (with P.share): nev (portal-details.js), mailList (portal-email.js).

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
  // From the other files, found in SCPORTAL when called (a file may load after this one). From step 23 only
  // portal-today.js comes with the page: the other screens' files come on demand (SCREEN_FILES, below). What runs
  // whether or not they have come (leaving a screen, signing out) is called only once its file has added it (soft).
  function soft(name) { return function () { if (P[name]) return P[name].apply(null, arguments); }; }
  var openToday = P.late('openToday'), loadToday = P.late('loadToday'), stopTodayTimer = P.late('stopTodayTimer'),
    clearToday = P.late('clearToday'), loadEvents = P.late('loadEvents'), loadPayments = P.late('loadPayments'),
    loadSetup = P.late('loadSetup'), clearOverview = soft('clearOverview'), clearPayments = soft('clearPayments'), openHelp = P.late('openHelp'),
    clearHelp = soft('clearHelp'), clearMessages = soft('clearMessages'), stopEventTimer = soft('stopEventTimer'),
    clearEvent = soft('clearEvent'), openEvent = P.late('openEvent'), bindEvent = P.late('bindEvent'),
    refreshPart = P.late('refreshPart'), drawNewEvent = P.late('drawNewEvent'), cancelRuns = soft('cancelRuns'),
    freshMailList = P.late('freshMailList'), loadEmails = P.late('loadEmails'), openMedia = P.late('openMedia'),
    stopMediaTimer = soft('stopMediaTimer'), loadMedia = P.late('loadMedia'), clearMedia = soft('clearMedia'),
    loadMessages = P.late('loadMessages'), closeTemp = soft('closeTemp'), onCopy = P.late('onCopy'),
    loadTeam = P.late('loadTeam'), onAdd = P.late('onAdd'),
    openDoor = P.late('openDoor'), stopDoor = soft('stopDoor'), clearDoor = soft('clearDoor');
  // step 27: Numbers (portal-numbers.js) and Activity (portal-activity.js)
  var loadNumbers = P.late('loadNumbers'), loadActivity = P.late('loadActivity');
  // Shared with other files (see portal.js): this file's copy follows every P.share.
  var mailList;
  P.watch('mailList', function (v) { mailList = v; });
  var evNow;
  P.watch('ev', function (v) { evNow = v; });

  // ---------------------------------------------------------------- screens
  // The place each screen is in: the one marked in the bar.
  var PLACE = { today: 'today', events: 'events', event: 'events', 'new-event': 'events', door: 'events', bookings: 'events', messages: 'messages', editor: 'editor',
    more: 'more', media: 'more', email: 'more', team: 'more', payments: 'more', setup: 'more', help: 'more',
    numbers: 'more', activity: 'more' };
  var TITLE = { today: 'Today', events: 'Events', 'new-event': 'New event', bookings: 'Bookings', messages: 'Messages', editor: 'Editor Mode', more: 'More',
    media: 'Photos and video', email: 'Email', team: 'Team', payments: 'Payments', setup: 'How the site is set up', help: 'How do I…',
    numbers: 'Numbers', activity: 'Activity' };

  function show(screen) {
    if (state.screen === 'team' && screen !== 'team') closeTemp();
    if (screen !== 'today') stopTodayTimer();
    if (screen !== 'event') stopEventTimer();
    if (screen !== 'media') stopMediaTimer();
    if (screen !== 'door') stopDoor();
    if (screen !== 'password') unmountPassword();
    if (state.screen === 'editor' && screen !== 'editor' && window.SCEDITOR) window.SCEDITOR.leave();
    state.screen = screen;
    document.body.setAttribute('data-now', screen);
    // An event's screen and its door screen name the event themselves.
    if (screen !== 'event' && screen !== 'door') document.title = TITLE[screen] ? TITLE[screen] + ' · Sunset Circuit Team' : 'Sunset Circuit Team';
    $all('[data-screen]').forEach(function (el) { el.hidden = el.getAttribute('data-screen') !== screen; });
    var signedIn = !!state.me;
    $all('[data-when="in"]').forEach(function (el) { el.hidden = !signedIn; });
    $all('[data-when="tabs"]').forEach(function (el) { el.hidden = !signedIn || state.forced; });
    $all('[data-when="forced"]').forEach(function (el) { el.hidden = !signedIn || !state.forced; });
    // The place you are in, from inside it too (an event's screen is in Events).
    var place = PLACE[screen];
    $all('[data-tab]').forEach(function (a) {
      if (a.getAttribute('data-tab') === place) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    $all('[data-act="change-password"]').forEach(function (b) { b.hidden = state.forced; });
    status('');
    window.scrollTo(0, 0);
  }

  // Step 47: how the change to the address's place is drawn (SCLOOK.change): between the five places in the direction of
  // the bar, and between the parts of an event. Any other change is a cut, as it was.
  var PLACES = ['today', 'events', 'messages', 'editor', 'more'];
  function way() {
    var tab = location.hash.slice(1) || 'today', to = screenOf(tab), from = PLACES.indexOf(PLACE[state.screen]), by = PLACES.indexOf(PLACE[to]) - from;
    if (from < 0) return null;
    if (by) return by > 0 ? 'next' : 'back';
    return state.screen === 'event' && to === 'event' && evNow && tab.split(/[/?]/)[1] === evNow.slug ? 'part' : null;
  }

  function route() {
    var tab = (location.hash || '#today').slice(1);
    var target = screenOf(tab);
    if (NEEDS_FILES.indexOf(target) >= 0 && !(screenFiles.ready() && (!OWN[target] || OWN[target].ready()))) return openScreens(target);
    unopening();
    // Step 24: the door screen, #event/<slug>/door (in Events, as an event's screens are).
    var door = /^event\/([a-z0-9][a-z0-9-]{0,63})\/door$/.exec(tab);
    if (door) return openDoor(door[1]);
    // An event's parts (from step 25 also its Waitlist, from step 26 its Volunteers); from step 23 also one sign-up (from the search) and a filter
    // (from Today), from step 48 a place in Results and the email to an event's people (Today's next job).
    var m = /^event\/([a-z0-9][a-z0-9-]{0,63})(?:\/(results|details|photos|waitlist|volunteers)|\/signup\/([0-9a-f-]{36}))?(?:\?show=(all|not_in|unpaid|no_photos)|\?(do=email)|\?at=(ties|publish))?$/.exec(tab);
    if (m) return openEvent(m[1], m[2] || 'signups', { signup: m[3] || null, show: m[4] || null, mail: !!m[5], at: m[6] || null });
    // Editor Mode (editor.js) has its own addresses: #editor, #editor/<group>, #editor/history, #editor/search?q=.
    var ed = /^editor(?:\/(.*))?$/.exec(tab);
    // Photos and video at one of its places, from Editor Mode's "Change" (or the unfinished uploads, from Today).
    var mp = /^media\/(home|reel|drone|gallery|upload|unfinished)$/.exec(tab);
    if ((!mp || mp[1] === 'unfinished') && window.SCEDITOR) window.SCEDITOR.clearBack();
    if (ed) {
      show('editor');
      if (window.SCEDITOR) return window.SCEDITOR.open(ed[1] || '', { me: state.me });
      return openEditorFiles();
    }
    if (mp) {
      show('media');
      return openMedia(null, mp[1]);
    }
    var owner = state.me.role === 'owner';
    if (tab === 'new-event' && owner) {
      show('new-event');
      drawNewEvent();
      loaded();
      var first = $('#n-name');
      if (first && !first.value) first.focus();
      return;
    }
    var ms = /^messages(?:\/(new|mine|bookings|volunteers|claims|contact|all))?(?:\/([0-9a-f-]{36}))?$/.exec(tab);
    if (ms) {
      show('messages');
      return loadMessages(false, { filter: ms[1] || null, open: ms[2] || null });
    }
    var hp = /^help(?:\/([a-z-]{1,40}))?$/.exec(tab);
    if (hp) {
      show('help');
      return openHelp(hp[1] || null);
    }
    if (tab === 'email/unfinished' && owner) {
      show('email');
      mailList.place = 'unfinished';
      return loadEmails(false);
    }
    // Step 27: #numbers, #numbers/<slug> and #numbers/<slug>?compare=<slug>,<slug>; #activity (owners).
    var nm = /^numbers(?:\/([a-z0-9][a-z0-9-]{0,63}))?(?:\?compare=([a-z0-9,-]{0,200}))?$/.exec(tab);
    if (nm) {
      show('numbers');
      return loadNumbers(nm[1] || null, nm[2] ? nm[2].split(',').filter(Boolean) : []);
    }
    if (tab === 'activity' && owner) {
      show('activity');
      return loadActivity(false);
    }
    // Step 49: #payments?method=<way>&event=<slug>&when=<month|year> (owners).
    if (target === 'payments') {
      show('payments');
      return loadPayments(tab.slice(9));
    }
    // #overview (before step 23) is Today now.
    if (tab === 'overview' && window.history && history.replaceState) history.replaceState(null, '', '#today');
    if (SCREENS.indexOf(tab) < 0 || (OWNERS.indexOf(tab) >= 0 && !owner)) tab = 'today';
    show(tab);
    if (tab === 'media') return openMedia(null);
    load(tab);
  }
  // The screens an address names on its own, the ones for owners only, and the ones that need SCREEN_FILES.
  var SCREENS = ['today', 'events', 'messages', 'more', 'media', 'email', 'team', 'payments', 'setup', 'help', 'bookings', 'numbers', 'activity'];
  var OWNERS = ['email', 'team', 'payments', 'activity'];
  var NEEDS_FILES = ['events', 'event', 'new-event', 'messages', 'media', 'email', 'team', 'payments', 'setup', 'help', 'bookings', 'numbers', 'activity'];

  // ---------------------------------------------------------------- files loaded on demand (steps 17 and 20)
  // Step 20: the deployment's id, when the page carries it (api/page.js draws it with Skew Protection on), goes on every
  // file loaded here, as on the page's own: the same deployment's file, which the browser keeps a year.
  var DPL = P.DPL = (function () {
    var meta = document.querySelector('meta[name="sc-dpl"]'), id = meta && meta.getAttribute('content');
    return id && /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : null;
  })();
  function tagged(src) { return DPL ? src + (src.indexOf('?') < 0 ? '?' : '&') + 'dpl=' + DPL + '&sc-dpl=' + DPL : src; }

  // A group of files loaded in order, once, by load() (one load at a time: a second call gets the first's promise).
  // Each file is [address, name]: it ran when window[name] or SCPORTAL[name] is there, however it came (help.js comes
  // with the help screen or with Editor Mode, whichever opens first). A stylesheet (step 49) has no name. load() settles
  // true once all ran.
  // inOrder: each file takes the ones before it as it runs, so a file that fails, and every file after it (which ran
  // without it), is loaded again next time; the files before it stay. Otherwise only the files that failed are loaded
  // again (a portal file adds to SCPORTAL, and must not run twice).
  function fileGroup(files, inOrder) {
    var ran = files.map(function () { return false; });
    var g = { loading: null };
    function here(f) { return !!(f[1] && (window[f[1]] || P[f[1]])); }
    g.ready = function () { return ran.every(function (done, i) { return done || (ran[i] = here(files[i])); }); };
    g.load = function () {
      if (g.ready()) return Promise.resolve(true);
      if (g.loading) return g.loading;
      var todo = [];
      ran.forEach(function (done, i) { if (!done && !(ran[i] = here(files[i]))) todo.push(i); });
      g.loading = Promise.all(todo.map(function (i) {
        return new Promise(function (settle) {
          var f = files[i], el = f[1] ? h('script', { src: tagged(f[0]) }) : h('link', { rel: 'stylesheet', href: tagged(f[0]) });
          el.async = false;
          el.onload = function () { settle({ i: i, el: el, ok: !f[1] || here(f) }); };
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
  // Step 23: the help screen (#help) needs help.js, Editor Mode's topics and the portal's, and nothing else of Editor Mode.
  var helpFiles = fileGroup(EDITOR_FILES.filter(function (f) { return f[1] === 'SCHELP'; }), false);
  // Step 49: Payments has files of its own, for owners, which no other screen loads. But paypal.js (step 50), which a sign-up
  // paid online loads too, for its refund, and bitcoin's (step 51), which one that owes loads for its code.
  var PAY_FILES = [['/admin/payments.css'], ['/admin/paypal.js', 'drawRefunds'], ['/admin/payments.js', 'loadPayments'],
    ['/admin/bitcoin.css'], ['/admin/bitcoin.js', 'openBitcoin']];
  var OWN = { help: helpFiles, payments: fileGroup(PAY_FILES, false) };
  P.guideFiles = fileGroup([['/admin/guide.js', 'drawGuide']], false); // step 52: only when one is opened
  var paypalFiles = fileGroup(PAY_FILES.slice(1, 2), false), btcFiles = fileGroup(PAY_FILES.slice(3), false);
  /** A sign-up's PayPal payments: what went back, what is on its way, and the button that sends the rest. */
  P.refunds = function (list, o) {
    var box = h('div', { class: 'row' });
    function draw() { if (paypalFiles.ready()) P.drawRefunds(box, list, o); else box.textContent = 'The refund could not open. Refresh to try again.'; }
    if (paypalFiles.ready()) draw(); else paypalFiles.load().then(draw);
    return box;
  };
  /** Step 51: Bitcoin, for a sign-up that owes: a code to show, or already paid (bitcoin.js, openBitcoin). */
  P.payBitcoin = function (o) { btcFiles.load().then(function (ok) { if (ok) P.openBitcoin(o); else P.note('That could not open. Refresh to try again.'); }); };
  function openEditorFiles() {
    var host = $('[data-bind="editor"]');
    function line(kids) {
      if (!host) return;
      host.textContent = '';
      host.appendChild(portalLink());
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
      var again = h('button', { type: 'button', class: 'lk-btn lk-clear', text: 'Try again', onclick: function () { openEditorFiles(); } });
      line([h('p', { class: 'msg-err', role: 'alert', text: 'Editor Mode could not open. Check the connection and try again.' }), again]);
      again.focus();
    });
  }

  // Editor Mode's way back to the portal on a phone, where the portal's bar is hidden while Editor Mode is open (as
  // editor.js draws it once its files are here).
  function portalLink() { return h('p', { class: 'ev-back ed-portal' }, [h('a', { href: '#today', text: '← Portal' })]); }

  // Step 20: every screen but Today and More (and Editor Mode, above) needs these, which the page does not load: they
  // come the first time one of those screens opens, or once Today is drawn and the phone is idle, whichever is first.
  // media.js before portal-media.js, which uses it; from step 24 the door screen's three (door-core.js first); from step
  // 25 the sign-ups' two (signups.js first); from step 26 the message features and the volunteer list; from step 27 the
  // charts (charts.js, before portal-numbers.js, which uses it), Numbers and Activity, last.
  var SCREEN_FILES = [['/admin/media.js', 'SCMEDIA'], ['/admin/portal-overview.js', 'loadEvents'], ['/admin/portal-email.js', 'loadEmails'],
    ['/admin/portal-event.js', 'openEvent'], ['/admin/portal-details.js', 'drawDetails'], ['/admin/portal-results.js', 'loadResults'],
    ['/admin/portal-media.js', 'openMedia'], ['/admin/portal-team.js', 'loadMessages'], ['/admin/portal-help.js', 'openHelp'],
    ['/admin/door-core.js', 'SCDOORCORE'], ['/admin/portal-door.js', 'openDoor'], ['/admin/portal-walkup.js', 'walkUp'],
    ['/admin/signups.js', 'SCSIGNUPS'], ['/admin/portal-signups.js', 'loadWaitlist'],
    ['/admin/portal-messages.js', 'decorateMessage'], ['/admin/portal-volunteers.js', 'openVolunteers'],
    ['/admin/charts.js', 'SCCHARTS'], ['/admin/portal-numbers.js', 'loadNumbers'], ['/admin/portal-activity.js', 'loadActivity']];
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
    var first = tab.split(/[/?]/)[0];
    if (first === 'event' || first === 'editor') return first;
    if (tab === 'new-event' && state.me && state.me.role === 'owner') return 'new-event';
    return SCREENS.indexOf(first) >= 0 && (first !== 'payments' || (state.me && state.me.role === 'owner')) ? first : 'today';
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
    return Promise.all([loadScreenFiles(), !OWN[target] || OWN[target].load()]).then(function (r) {
      var ok = r[0] && r[1];
      // only the latest address asked for goes on, and nothing if it no longer needs the files or nobody is signed in
      if (mine !== openTry || !state.me || !opening) return;
      if (ok) return route();
      var again = h('button', { type: 'button', class: 'lk-btn lk-clear', text: 'Try again', onclick: function () { openScreens(screenOf((location.hash || '#today').slice(1))); } });
      line([h('p', { class: 'msg-err', role: 'alert', text: 'This screen could not open. Check the connection and try again.' }), again]);
      opening.removeAttribute('aria-busy');
      again.focus();
    });
  }
  // Once Today is drawn: the screens' files while the phone is idle, so the next tap does not wait for them. A failure
  // says nothing here; the screen that needs them tries again.
  function prefetchScreens() {
    if (screenFiles.ready()) return;
    var go = function () { if (state.me) loadScreenFiles(); };
    if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 2000 });
    else setTimeout(go, 200);
  }

  function load(tab, again) {
    if (tab === 'today') { var drawn = again ? loadToday(true) : openToday(); if (drawn && drawn.then) drawn.then(prefetchScreens); }
    else if (tab === 'more') loaded();
    else if (tab === 'events') loadEvents(true);
    else if (tab === 'payments') loadPayments();
    else if (tab === 'setup') loadSetup(true);
    else if (tab === 'help') loaded();
    else if (tab === 'messages') loadMessages(false);
    else if (tab === 'team') loadTeam();
    else if (tab === 'email') loadEmails(false);
    else if (tab === 'media') loadMedia(true);
    else if (tab === 'event') refreshPart(true);
    else if (tab === 'new-event') drawNewEvent();
    else if (tab === 'bookings') P.loadBookings();
    else if (tab === 'numbers') loadNumbers();
    else if (tab === 'activity') loadActivity(false);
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
    clearToday();
    clearOverview();
    clearPayments();
    clearHelp();
    clearMessages();
    ['messages', 'people', 'mails', 'unfinished', 'bookings', 'vol', 'vol-counts', 'vol-mail'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
    ['signin-error', 'password-error', 'add-error'].forEach(function (n) { showError(n, ''); });
    closeTemp();
    clearEvent();
    clearMedia();
    clearDoor();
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
    // The next person to sign in on this phone starts at Today, not on the last screen used.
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
    if (state.screen !== 'today') refreshCounts();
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
    bound('signin-error')[0].classList.remove('lk-wait');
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
      // Step 32: too many tries is a wait, not a mistake: the line shows as an alert with a clock.
      bound('signin-error')[0].classList.toggle('lk-wait', res.status === 429);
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
    $all('[data-act="refresh"]').forEach(function (b) { b.addEventListener('click', function () { load(state.screen, true); }); });
    $('[data-act="more-messages"]').addEventListener('click', function () { loadMessages(true); });
    $('[data-act="more-mails"]').addEventListener('click', function () { loadEmails(true); });
    var mailFilter = $('[data-form="mail-filter"]');
    mailFilter.addEventListener('submit', function (e) { e.preventDefault(); });
    $all('input[name="kind"]', mailFilter).forEach(function (i) {
      i.addEventListener('change', function () { mailList.kind = i.value; mailList.open = {}; loadEmails(false); });
    });
    $('[data-act="copy-temp"]').addEventListener('click', onCopy);
    $('[data-act="close-temp"]').addEventListener('click', closeTemp);
    // Step 38: a picture the optimizer refuses goes back to its JPEG, on every screen.
    window.SCPHOTO.watch(document);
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
      if (state.me && !state.forced) window.SCLOOK.change(way(), route);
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
    var first = screenOf((location.hash || '#today').slice(1));
    if (NEEDS_FILES.indexOf(first) >= 0 && location.hash) loadScreenFiles();
    A.me().then(function (res) {
      if (res.ok && res.data && res.data.me) return signedIn(res.data.me);
      if (res.status === 401) return showSignin('');
      showSignin(messageFor(res));
    });
  }

  start();

  P.add({ show: show });
})();
