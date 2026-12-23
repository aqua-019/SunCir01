/* SCPORTAL: what the portal's screen files share. The state (state, and the variables replaced whole, see "What the
   files share" below), bound, setText and setHidden, the status line (status, note, loading, loaded, failed), busy
   and showError, the portal's messageFor and handled, the tab counts (setEmailNotice, setNewCount, refreshCounts),
   the words more than one screen uses (an event's status, a PayPal flag, why an email was not sent) and a few helpers
   of the event screen's parts (partHref, isOwner, typing, answerRows). And the place where each file adds what other
   files call (add) and finds it (late), and Editor Mode's own (room).

   A classic script, after dom.js and before the screen files (portal-*.js) and admin.js. Every call to the server
   goes through window.SCADMIN (api.js). */
(function () {
  'use strict';
  var D = window.SCDOM;
  var $all = D.$all, h = D.h, when = D.when, dollars = D.dollars, row = D.row;

  // ---------------------------------------------------------------- what the files share
  // Each screen file adds the functions other files call with P.add({ name: fn }), and takes another file's function
  // with P.late('name'), which finds it in SCPORTAL when it is called: the files may load in any order after this one.
  // A variable that is replaced whole is shared: one event's state (ev), the Photos part's and the Media tab's (md), a
  // new event's form (nev), the Email tab's list (mailList) and the waiting passes' run (passRun). The file that
  // replaces one calls P.share(name, value), and every file that reads it keeps its own copy with P.watch(name, fn).
  // JavaScript runs one thing at a time, so every copy changes together.
  //
  // Editor Mode's files (editor-*.js, step 18) do the same in their own room, SCPORTAL.room('editor'), apart from the
  // portal's names. A room takes a name again (the loader's Try again runs a file that already ran), the portal not.
  function registry(target, again) {
    var shared = {}, watchers = {};
    target.add = function (names) {
      Object.keys(names).forEach(function (k) {
        if (!again && Object.prototype.hasOwnProperty.call(target, k)) throw new Error('SCPORTAL.' + k + ' is added twice');
        target[k] = names[k];
      });
      return names;
    };
    target.late = function (name) { return function () { return target[name].apply(null, arguments); }; };
    target.share = function (name, value) {
      shared[name] = value;
      (watchers[name] || []).forEach(function (fn) { fn(value); });
    };
    target.watch = function (name, fn) {
      (watchers[name] = watchers[name] || []).push(fn);
      if (Object.prototype.hasOwnProperty.call(shared, name)) fn(shared[name]);
    };
    return target;
  }
  var P = window.SCPORTAL = registry({}, false);
  var rooms = {};
  P.room = function (name) { return rooms[name] || (rooms[name] = registry({}, true)); };

  // typing() reads one event's state.
  var ev;
  P.watch('ev', function (v) { ev = v; });

  var A = window.SCADMIN;
  var state = { me: null, screen: null, forced: false, next: null, emailOn: null, newCount: 0, note: null, passes: null, flags: null };
  function bound(name) { return $all('[data-bind="' + name + '"]'); }
  function setText(name, text) { bound(name).forEach(function (el) { el.textContent = text; }); }
  function setHidden(name, hidden) { bound(name).forEach(function (el) { el.hidden = hidden; }); }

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

  /** What a change that did not go through says. lost: the rest of the sentence when no answer came. */
  function noAnswer(lost) { return 'Not confirmed: the portal could not be reached, so ' + lost; }
  function unsaved(res, lost) {
    return res.status === 0 ? noAnswer(lost || 'this may not have been saved. The list shows what was last confirmed. Pressing again is safe.')
      : 'Not saved. ' + (A.errorOf(res).message || 'Something went wrong.');
  }
  /** The line over a list: when it was loaded (ms), and that a reload failed since. */
  function updatedLine(line, at, ok) {
    var clock = D.fmtClock, from = clock.format(new Date(at || Date.now()));
    line.textContent = ok ? 'Updated ' + from + '.' : 'Could not reload at ' + clock.format(new Date()) + '. This list is from ' + from + '.';
    line.classList.toggle('stale', !ok);
  }

  /** A CSV: the button is busy while it is made, and then the file is saved. asked: the call's promise. */
  function download(btn, asked) {
    busy(btn, true);
    status('Preparing the CSV…');
    asked.then(function (res) {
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

  function showError(name, text) {
    setText(name, text || '');
    setHidden(name, !text);
  }

  // ---------------------------------------------------------------- the tabs' counts, and words more than one screen uses
  function setEmailNotice(configured) {
    state.emailOn = configured;
    setHidden('email-off', configured !== false);
  }

  // The Messages place reads "Messages, 3 new": the number shows, the words are for screen readers.
  function setNewCount(n) {
    state.newCount = Math.max(0, n | 0);
    // The badge shows the number; a screen reader hears the tab as "Messages, 3 new" (its link's name: hidden words
    // beside the label would be read with a space before the comma). The space before the badge in the page keeps
    // the words seen, "Messages 3", inside that name.
    bound('new-count').forEach(function (el) {
      window.SCLOOK.roll(el, state.newCount || '', 'new');
      var link = el.closest('a');
      if (!link) return;
      if (state.newCount) link.setAttribute('aria-label', 'Messages, ' + state.newCount + ' new');
      else link.removeAttribute('aria-label');
    });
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
  var REFRESH_MS = 60000;

  // True while someone is typing in a box inside the list or the email: an automatic reload would close a phone's
  // keyboard.
  function typing() {
    var a = document.activeElement;
    var boxes = [bound('ev-list')[0], bound('ev-mail')[0], bound('details')[0], ev.rbox && ev.rbox.list, bound('photos')[0], bound('media')[0]];
    var inside = a && boxes.some(function (b) { return b && b.contains(a); });
    return !!(inside && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'radio' && a.type !== 'checkbox')));
  }

  // Step 15: the answers to the forms' questions, as they were asked: the sign-up's own, then each person's under their
  // name. "–" for a question left unanswered. Nothing when the sign-up was asked nothing.
  function answerRows(list) {
    return h('dl', { class: 'kv ans-kv' }, list.reduce(function (kv, a) { return kv.concat(row(a.label, a.shown ? h('span', { class: 'pre', text: a.shown }) : '–')); }, []));
  }

  function partHref(slug, part) { return '#event/' + slug + (part && part !== 'signups' ? '/' + part : ''); }
  function isOwner() { return !!(state.me && state.me.role === 'owner'); }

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
    error: 'Something went wrong',
    // step 26
    volunteer_withdrawn: 'The offer to volunteer was removed',
    no_longer_confirmed: 'No longer a confirmed volunteer',
    message_removed: 'The message was removed'
  };
  function reasonText(code, http) {
    if (!code) return '';
    if (code === 'validation_error' && http === 403) return 'Refused: the sending domain is not verified in Resend';
    if (REASON[code]) return REASON[code];
    if (/^http_5/.test(code) || http >= 500) return 'The email service had a problem';
    if (http === 422 || code === 'validation_error') return 'Refused by the email service';
    return 'Not sent (' + code + ')';
  }
  var IDLE_MAX = 40;

  function resumeText(iso) { var w = when(iso); return w ? w + ' (New York time)' : 'midnight UTC'; }
  function limitText(quota) { return quota === 'monthly_quota_exceeded' ? 'the monthly email limit is reached' : 'the daily email limit is reached'; }
  function pause(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  P.add({ state: state, bound: bound, setText: setText, setHidden: setHidden, messageFor: messageFor, status: status,
    note: note, loading: loading, loaded: loaded, handled: handled, failed: failed, busy: busy, download: download, noAnswer: noAnswer, unsaved: unsaved, updatedLine: updatedLine, showError: showError,
    setEmailNotice: setEmailNotice, setNewCount: setNewCount, refreshCounts: refreshCounts,
    STATUS_LABEL: STATUS_LABEL, flagText: flagText, captureLine: captureLine, REFRESH_MS: REFRESH_MS, typing: typing,
    answerRows: answerRows, partHref: partHref, isOwner: isOwner, reasonText: reasonText, IDLE_MAX: IDLE_MAX,
    resumeText: resumeText, limitText: limitText, pause: pause });
})();
