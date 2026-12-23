/* What GET overview draws, from step 23: Events (#events), one row per event; Payments (#payments, owners), the
   flagged PayPal payments and how paying online is set up; How the site is set up (#setup, owners and staff); and the
   line on an event's screen with the overview's numbers its parts do not show (volunteers, new messages, the results,
   photos). Today (portal-today.js) took the overview's place at #overview.

   Adds to SCPORTAL: loadEvents, loadPayments, loadSetup, drawAlso, clearOverview. Takes from SCPORTAL: what portal.js
   adds, as listed below; from the other files, loadEvent (portal-event.js).

   A classic script, loaded on demand with the other screens' files (admin.js's SCREEN_FILES). Every call to the server
   goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN, E = window.SCENTRANTS;
  var D = window.SCDOM, P = window.SCPORTAL;
  var h = D.h, when = D.when, day = D.day, plural = D.plural, place = D.place, ask = D.ask;
  var state = P.state, bound = P.bound, note = P.note, loading = P.loading, loaded = P.loaded, failed = P.failed,
    busy = P.busy, setEmailNotice = P.setEmailNotice, setNewCount = P.setNewCount, flagText = P.flagText,
    captureLine = P.captureLine, partHref = P.partHref, REFRESH_MS = P.REFRESH_MS;
  // From the other files, found in SCPORTAL when called (a file may load after this one).
  var loadEvent = P.late('loadEvent');

  // The last overview read, for the event screen's line (ov.at: when).
  var ov = { data: null, at: 0, gen: 0 };

  // Every screen here reads GET overview. screen: the screen it is for, so an answer for one left behind draws nothing.
  function readOverview(screen, manual) {
    var gen = ++ov.gen;
    if (manual) loading();
    return A.overview().then(function (res) {
      if (!state.me) return null;
      if (res.ok && res.data) {
        ov.data = res.data;
        ov.at = Date.now();
        setEmailNotice(res.data.email && res.data.email.configured);
        setNewCount(res.data.new_messages);
      }
      if (gen !== ov.gen || state.screen !== screen) return null;
      if (!res.ok || !res.data) { failed(res); return null; }
      if (manual) loaded();
      return res.data;
    });
  }

  // ---------------------------------------------------------------- Events
  var STATUS = { draft: 'Draft', open: 'Open', closed: 'Closed', past: 'Past' };

  // Step 32: a row is a small date tile, the name with its state as a chip with its word (Draft and Past outlined, Open
  // with a tide dot, Closed neutral), the date, going and spots, the unpaid as a gold count chip, and a chevron.
  var MON = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
  function tile(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || ''), d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
    return h('span', { class: 'date-tile sm', 'aria-hidden': 'true' }, d ? [h('span', { class: 'date-m', text: MON.format(d) }), h('span', { class: 'date-d', text: String(d.getUTCDate()) })] : []);
  }
  var CHIP = { draft: 'lk-tag', open: 'lk-status', closed: 'lk-status lk-quiet', past: 'lk-tag' };
  function eventRow(e) {
    var spots = e.capacity == null ? 'No limit' : plural(Math.max(0, e.capacity - e.going), 'spot left', 'spots left');
    return h('li', null, [h('a', { class: 'ev-row lk-row st-' + e.status, href: '#event/' + e.slug }, [
      tile(e.event_date),
      h('span', { class: 'ev-row-m' }, [
        h('span', { class: 'ev-row-h' }, [
          h('b', { class: 'ev-row-n', text: e.name }),
          h('span', { class: (CHIP[e.status] || 'lk-tag') + ' lk-24', text: STATUS[e.status] || e.status })
        ]),
        h('span', { class: 'ev-row-d', text: day(e.event_date) + (e.date_passed ? ' · its day has passed' : '') }),
        h('span', { class: 'ev-row-nums' }, [
          h('span', { text: e.going + ' going' }),
          h('span', { text: spots }),
          e.unpaid_registrations ? h('span', { class: 'lk-count lk-22 ev-owe', text: e.unpaid_registrations + ' unpaid' }) : h('span', { text: '0 unpaid' })
        ])
      ]),
      h('span', { class: 'lk-row-go', 'aria-hidden': 'true', text: '\u203a' })
    ])]);
  }

  // The rows are kept by event: a row whose event (and the role) is unchanged since the last draw is the same node.
  // The past events' fold is kept too, open or not.
  var rows = { box: null, sig: {}, el: {}, heads: {} };
  function drawEvents(box, events) {
    if (rows.box !== box || !box.firstChild) rows = { box: box, sig: {}, el: {}, heads: {} };
    var role = state.me ? state.me.role : '', sig = {}, el = {};
    function row(e) {
      var s = JSON.stringify(e) + '|' + role, n = rows.sig[e.slug] === s ? rows.el[e.slug] : eventRow(e);
      sig[e.slug] = s; el[e.slug] = n;
      return n;
    }
    function head(key, text) {
      var hd = rows.heads[key] || (rows.heads[key] = h('h2', { class: 'sub' }));
      hd.textContent = text;
      return hd;
    }
    function list(key, items) {
      var ul = rows.heads[key + ':ul'] || (rows.heads[key + ':ul'] = h('ul', { class: 'ev-list-rows lk-rows' }));
      place(ul, items.map(row));
      return ul;
    }
    function byDate(a, b) { return a.event_date < b.event_date ? -1 : a.event_date > b.event_date ? 1 : 0; }
    // Coming up: open and closed events, soonest first (one whose day has passed and is not yet past comes first).
    var coming = events.filter(function (e) { return e.status === 'open' || e.status === 'closed'; }).sort(byDate);
    var drafts = events.filter(function (e) { return e.status === 'draft'; }).sort(byDate);
    var past = events.filter(function (e) { return e.status === 'past'; }).sort(function (a, b) { return byDate(b, a); });
    var want = [];
    if (!events.length) want.push(rows.heads.none || (rows.heads.none = h('p', { class: 'hint lk-said', text: 'No events yet.' })));
    if (coming.length) want.push(head('coming', 'Coming up'), list('coming', coming));
    if (drafts.length) want.push(head('drafts', 'Drafts · not on the site'), list('drafts', drafts));
    if (past.length) {
      var fold = rows.heads.past || (rows.heads.past = h('details', { class: 'ev-past lk-fold' }, [h('summary'), h('div')]));
      fold.firstChild.textContent = 'Past events (' + past.length + ')';
      place(fold.lastChild, [list('past', past)]);
      want.push(fold);
    }
    rows.sig = sig; rows.el = el;
    place(box, want);
  }

  function loadEvents(manual) {
    return readOverview('events', manual !== false).then(function (d) {
      if (d) drawEvents(bound('events')[0], d.events || []);
    });
  }

  // ---------------------------------------------------------------- Payments (owners)
  // Whether paying online is on, and in which PayPal environment. Never a key or an id.
  function paypalWords(p) {
    if (!p) return null;
    if (!p.configured) return { head: 'Paying online is off.', more: ['Nobody is offered PayPal: everyone pays at check-in.'] };
    var more = [];
    if (p.env === 'sandbox') more.push('No real money moves, and only sign-ups on test addresses are marked paid.');
    if (p.webhook === false) more.push('PayPal\'s notifications are not set up, so a payment is marked paid only when the payer comes back to the pay page, and refunds made in PayPal are not seen here.');
    if (p.links_in_email === false) more.push('Emails carry no pay link until SITE_URL is set.');
    return { head: p.env === 'sandbox' ? 'Paying online is on, in PayPal sandbox (test) mode.' : 'Paying online with PayPal is on (live).', more: more };
  }
  function setPaypalState(p) {
    var el = bound('paypal-state')[0], w = paypalWords(p);
    if (!el) return;
    el.textContent = '';
    el.hidden = !w;
    if (!w) return;
    el.appendChild(h('b', { text: w.head }));
    if (w.more.length) el.appendChild(document.createTextNode(' ' + w.more.join(' ')));
  }

  function drawFlags() {
    var box = bound('flags')[0], list = state.flags;
    if (!box) return;
    box.textContent = '';
    if (!state.me || state.me.role !== 'owner') return;
    if (!list) {
      box.appendChild(h('p', { class: 'hint lk-said', text: 'The PayPal payments to check couldn\'t be read. Refresh to try again.' }));
      return;
    }
    if (!list.length) {
      box.appendChild(h('p', { class: 'hint lk-said', text: 'No PayPal payments to check.' }));
      return;
    }
    var items = list.map(function (f) {
      var where = f.event ? f.event.name + (f.event.event_date ? ' · ' + day(f.event.event_date) : '') : 'An event';
      var who = f.pass_code ? 'pass ending ' + E.normCode(f.pass_code).slice(-4) : 'a sign-up';
      return h('li', { class: 'flag' }, [
        h('p', null, [h('b', { text: where + ' · ' + who + (f.removed ? ' (removed)' : '') })]),
        h('p', { text: flagText(f) }),
        h('p', { class: 'hint', text: [captureLine(f), f.at ? 'flagged ' + when(f.at) : null].filter(Boolean).join(' · ') }),
        h('div', { class: 'row' }, [
          f.event && f.event.slug && !f.removed ? h('a', { class: 'lk-btn lk-clear lk-40', href: '#event/' + f.event.slug, text: 'Open the event' }) : null,
          h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Mark as dealt with', onclick: function (e) { resolveFlag(f, e.currentTarget); } })
        ])
      ]);
    });
    box.appendChild(h('div', { class: 'flags-card' }, [
      h('h2', { class: 'sub', text: 'PayPal payments to check' }),
      h('p', { class: 'hint', text: 'Refunds happen in PayPal, not here. Once one is dealt with there, mark it here.' }),
      h('ul', { class: 'flag-list lk-rows' }, items)
    ]));
  }

  function resolveFlag(f, btn) {
    ask({ title: 'Mark this PayPal payment as dealt with?', text: 'It leaves this list. Nothing changes in PayPal or on the sign-up.',
      yes: 'Mark as dealt with', from: btn }, function () { reallyResolve(f, btn); });
  }
  function reallyResolve(f, btn) {
    busy(btn, true);
    A.resolvePayment(f.id).then(function (res) {
      busy(btn, false);
      if (!res.ok || !res.data) return failed(res);
      note(res.data.changed ? 'Marked as dealt with.' : 'Already dealt with.');
      if (Array.isArray(res.data.payment_flags)) state.flags = res.data.payment_flags;
      if (state.screen === 'payments') loadPayments(false);
      else if (state.screen === 'event') loadEvent(false);
    });
  }

  function loadPayments(manual) {
    return readOverview('payments', manual !== false).then(function (d) {
      if (!d) return;
      setPaypalState(d.paypal);
      state.flags = Array.isArray(d.payment_flags) ? d.payment_flags : null;
      drawFlags();
    });
  }

  // ---------------------------------------------------------------- How the site is set up (owners and staff)
  function setting(name, on, words, more) {
    // Step 32: one row each, the state as a status chip with its word (On a tide dot, Off neutral).
    return [h('div', { class: 'su-row' }, [
      h('dt', null, [h('b', { text: name }), h('span', { class: 'lk-status lk-24' + (on ? '' : ' lk-quiet'), text: words })]),
      h('dd', { text: more })
    ])];
  }
  function drawSetup(d) {
    var box = bound('setup')[0];
    if (!box) return;
    var kids = [], email = d.email || {}, p = d.paypal, media = d.media || {};
    kids = kids.concat(setting('Email', !!email.configured, email.configured ? 'On' : 'Off', email.configured
      ? 'Passes, notices to the team and emails to entrants are sent.'
      : 'Nothing is emailed: messages from the site are saved in Messages, and every email the site would have sent is listed in Email as not sent.'));
    if (p) {
      var w = paypalWords(p);
      kids = kids.concat(setting('Paying online', !!p.configured, !p.configured ? 'Off' : p.env === 'sandbox' ? 'Sandbox (test)' : 'Live', w.head + (w.more.length && !p.configured ? ' ' + w.more.join(' ') : '')));
      if (p.configured) {
        kids = kids.concat(setting('PayPal\'s notifications', p.webhook !== false, p.webhook !== false ? 'Set up' : 'Not set up', p.webhook !== false
          ? 'Payments and refunds made in PayPal are seen here.'
          : 'A payment is marked paid only when the payer comes back to the pay page, and refunds made in PayPal are not seen here.'));
        kids = kids.concat(setting('Pay links in emails', p.links_in_email !== false, p.links_in_email !== false ? 'On' : 'Off', p.links_in_email !== false
          ? 'Passes and reminders to unpaid sign-ups carry a link to pay online.'
          : 'Emails carry no pay link until SITE_URL is set.'));
      }
    }
    kids = kids.concat(setting('Uploads', !!media.configured, media.configured ? 'On' : 'Off', media.configured
      ? 'Photos and videos can be uploaded from Photos and video, and from an event\'s Photos.'
      : 'Photos and videos cannot be uploaded until the site\'s storage is set up. The ones already there still show.'));
    place(box, kids);
  }
  function loadSetup(manual) {
    return readOverview('setup', manual !== false).then(function (d) { if (d) drawSetup(d); });
  }

  // ---------------------------------------------------------------- the event screen's line
  // What the overview's card showed of this event and the event's own parts do not: volunteers, new messages, the
  // results and the photos. From the last overview read, read again when older than a minute. From step 26 the
  // volunteers lead to the event's own Volunteers part.
  function alsoLine(e) {
    var res = e.results_published_at ? 'Results live' : e.results ? plural(e.results, 'result', 'results') + ', not published' : 'No results yet';
    // Step 33: each an outline tag (a link), side by side.
    return [
      h('a', { class: 'lk-tag', href: partHref(e.slug, 'volunteers'), text: plural(e.volunteers, 'volunteer', 'volunteers') }),
      h('a', { class: 'lk-tag', href: '#messages/new', text: plural(e.new_messages, 'new message', 'new messages') }),
      h('a', { class: 'lk-tag', href: partHref(e.slug, 'results'), text: res }),
      e.open_claims ? h('a', { class: 'lk-tag', href: partHref(e.slug, 'results'), text: plural(e.open_claims, 'claim', 'claims') + ' to check' }) : null,
      h('a', { class: 'lk-tag', href: partHref(e.slug, 'photos'), text: plural(e.media, 'photo or video', 'photos and videos') })
    ].filter(Boolean);
  }
  function drawAlso(slug) {
    var el = bound('ev-also')[0];
    if (!el) return;
    function draw() {
      var e = ov.data && (ov.data.events || []).filter(function (x) { return x.slug === slug; })[0];
      if (state.screen !== 'event' || el.getAttribute('data-slug') !== slug) return;
      el.textContent = '';
      el.hidden = !e;
      if (e) alsoLine(e).forEach(function (k) { el.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    }
    if (el.getAttribute('data-slug') !== slug) { el.textContent = ''; el.hidden = true; el.setAttribute('data-slug', slug); }
    if (ov.data && Date.now() - ov.at < REFRESH_MS) return draw();
    A.overview().then(function (res) {
      if (!state.me) return;
      if (res.ok && res.data) { ov.data = res.data; ov.at = Date.now(); }
      draw();
    });
  }

  // Sign-out: nothing read is kept.
  function clearOverview() {
    ov = { data: null, at: 0, gen: ov.gen + 1 };
    rows = { box: null, sig: {}, el: {}, heads: {} };
    ['events', 'flags', 'setup', 'paypal-state', 'ev-also'].forEach(function (n) {
      bound(n).forEach(function (el) { el.textContent = ''; el.removeAttribute('data-slug'); });
    });
  }

  P.add({ loadEvents: loadEvents, loadPayments: loadPayments, loadSetup: loadSetup, drawAlso: drawAlso, clearOverview: clearOverview });
})();
