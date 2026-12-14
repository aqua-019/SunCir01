/* The overview (#overview): every event as a card, the tiles, whether paying online is on, the flagged PayPal
   payments (owners), and the waiting pass emails, sent batch by batch from here (owners).

   Adds to SCPORTAL: loadOverview. Takes from SCPORTAL: what portal.js adds, as listed below; from the other files,
   loadEvent (portal-event.js). Shares: passRun (replaced here).

   A classic script, after portal.js and before admin.js (index.html loads them in order). Every call to the server
   goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN, E = window.SCENTRANTS;
  var D = window.SCDOM, P = window.SCPORTAL;
  var h = D.h, when = D.when, day = D.day, clock = D.clock, dollars = D.dollars, plural = D.plural, place = D.place;
  var state = P.state, bound = P.bound, messageFor = P.messageFor, note = P.note, loading = P.loading,
    loaded = P.loaded, handled = P.handled, failed = P.failed, busy = P.busy, setEmailNotice = P.setEmailNotice,
    setNewCount = P.setNewCount, STATUS_LABEL = P.STATUS_LABEL, flagText = P.flagText, captureLine = P.captureLine,
    partHref = P.partHref, IDLE_MAX = P.IDLE_MAX, resumeText = P.resumeText, limitText = P.limitText, pause = P.pause;
  // From the other files, found in SCPORTAL when called (a file may load after this one).
  var loadEvent = P.late('loadEvent');

  // ---------------------------------------------------------------- overview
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

  // Its promise settles once the overview is drawn (admin.js then fetches the other screens' files while idle).
  function loadOverview() {
    loading();
    return A.overview().then(function (res) {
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

      drawCards(bound('events')[0], d.events);
    });
  }

  // Step 20: the cards are kept by event. A card whose event (and the signed-in role) is unchanged since the last draw
  // is the same node; only the cards that changed are drawn again. Sign-out empties the box, which starts afresh.
  var cards = { box: null, sig: {}, el: {}, head: null };
  function drawCards(box, events) {
    if (cards.box !== box || !box.firstChild) cards = { box: box, sig: {}, el: {}, head: null };
    var role = state.me ? state.me.role : '', want = [], sig = {}, el = {};
    function card(e) {
      var s = JSON.stringify(e) + '|' + role, n = cards.sig[e.slug] === s ? cards.el[e.slug] : eventCard(e);
      sig[e.slug] = s; el[e.slug] = n; want.push(n);
    }
    var upcoming = events.filter(function (e) { return e.upcoming; });
    var past = events.filter(function (e) { return !e.upcoming; });
    if (!events.length) want.push(h('p', { class: 'hint', text: 'No events yet.' }));
    upcoming.forEach(card);
    if (past.length) {
      want.push(cards.head || (cards.head = h('h2', { class: 'sub', text: 'Past events' })));
      past.forEach(card);
    }
    cards.sig = sig; cards.el = el;
    place(box, want);
  }

  // ---------------------------------------------------------------- overview: the waiting pass emails (owners)
  // Sent a few at a time while the page is open, the same sign-ups the script sends: listed events that have not taken
  // place, real addresses only. A pause (a limit, a lost connection) keeps the run's place, and Continue goes on.
  var passRun;
  P.watch('passRun', function (v) { passRun = v; });
  P.share('passRun', null);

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
      P.share('passRun', { state: 'sending', total: p.waiting, left: p.waiting, sent: 0, failed: 0, notSent: 0, after: null, error: null, quota: null, resumeAt: null, idle: 0 });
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

  P.add({ loadOverview: loadOverview });
})();
