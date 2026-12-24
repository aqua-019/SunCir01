/* What GET overview draws, from step 23: Events (#events), from step 48 a line in time with the sun where we are now, one
   row per event and the next one raised with its own sunset (with GET timeline beside it); Payments (#payments, owners), the
   flagged PayPal payments and how paying online is set up; How the site is set up (#setup, owners and staff); and the
   line on an event's screen with the overview's numbers its parts do not show (volunteers, new messages, the results,
   photos). Today (portal-today.js) took the overview's place at #overview.

   Adds to SCPORTAL: loadEvents, loadPayments, loadSetup, drawAlso, clearOverview. Takes from SCPORTAL: what portal.js
   adds, as listed below; from the other files, loadEvent (portal-event.js), and picture and sunOn (portal-sky.js).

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
  var CHIP = { draft: 'lk-tag', open: 'lk-status', closed: 'lk-status lk-quiet', past: 'lk-tag' };
  var PAST_SHOWN = 3;

  // Step 48: Events is a line in time, the sun on it where we are now. The past is sunk into wells above it, the latest
  // three shown and the rest folded; the next event (the one the home page picks) is raised, with its own sunset and what
  // is ready; later ones and drafts are outlines. The rows come from GET overview, and what a timeline adds (who won, who
  // came, what is ready) from GET timeline: without it the rows are whole, and say less.
  function far(days) { return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + days + ' days'; }
  function said(e, more) {
    var over = e.status === 'past', came = more && (more.came || more.results);
    return h('span', { class: 'ev-row-nums' }, [
      came ? h('span', { text: more.came ? more.came + ' came' : plural(more.results, 'person', 'people') }) : null,
      h('span', { text: e.going + (e.capacity == null ? '' : ' of ' + e.capacity) + ' going' }),
      over ? null : h('span', { text: e.capacity == null ? 'No limit' : plural(Math.max(0, e.capacity - e.going), 'spot left', 'spots left') }),
      e.unpaid_registrations ? h('span', { class: 'lk-count lk-22 ev-owe', text: e.unpaid_registrations + ' unpaid' }) : h('span', { text: '0 unpaid' })
    ]);
  }
  function chip(e) { return h('span', { class: (CHIP[e.status] || 'lk-tag') + ' lk-24', text: STATUS[e.status] || e.status }); }
  function wonBy(more) {
    var w = more && more.winners;
    if (!w || !w.length) return null;
    return (w.length > 2 ? w.length + ' level for first' : w.length === 2 ? w[0] + ' and ' + w[1] + ' level for first' : w[0] + ' won');
  }

  // A row: a small date tile, the name with its state as a chip with its word (Draft and Past outlined, Open with a tide
  // dot, Closed neutral), the date (a past event's winner after it), its numbers, and a chevron. The whole row opens it.
  function eventRow(e, more) {
    var won = e.status === 'past' ? wonBy(more) : null;
    return h('li', null, [h('a', { class: 'ev-row lk-row st-' + e.status, href: '#event/' + e.slug }, [
      D.dateTile(e.event_date, ' lk-small'),
      h('span', { class: 'ev-row-m' }, [
        h('span', { class: 'ev-row-h' }, [h('b', { class: 'ev-row-n', text: e.name }), chip(e)]),
        h('span', { class: 'ev-row-d' }, [day(e.event_date) + (e.date_passed ? ' · its day has passed' : ''), won ? h('b', { class: 'ev-won', text: won }) : null]),
        said(e, more)
      ]),
      h('span', { class: 'lk-row-go', 'aria-hidden': 'true', text: '\u203a' })
    ])]);
  }

  // What is ready, each a link to where it is done, with a mark and a word: { word, ok, says, href }. r: GET timeline's next.
  function readyOf(e, r) {
    var at = '#event/' + e.slug, c = r.crew || {}, list = [{ word: 'Page', ok: r.page, says: r.page ? 'on the site' : 'no time or place', href: at + '/details' }];
    if (r.flyer != null) list.push({ word: 'Flyer', ok: r.flyer, says: r.flyer ? 'on the site' : 'none yet', href: at + '/photos' });
    list.push({ word: 'Volunteers', ok: !c.needed || c.confirmed >= c.needed, says: c.needed ? c.confirmed + ' of ' + c.needed : c.confirmed + ' confirmed', href: at + '/volunteers' });
    if (r.reminder !== undefined) list.push({ word: 'Reminder', ok: !!r.reminder, says: r.reminder ? 'sent ' + when(r.reminder).split(',')[0] : 'not sent', href: at + '?do=email' });
    return list;
  }
  function nextCard(e, r, days) {
    var pic = h('canvas', { width: '960', height: '320', 'aria-hidden': 'true' }), at = { slug: e.slug, event_date: e.event_date, city: e.city, sunset_time: r && r.sunset_time };
    P.picture(pic, at, days);
    return h('div', { class: 'ev-next lk-raised' }, [
      h('a', { class: 'ev-next-a', href: '#event/' + e.slug }, [
        h('span', { class: 'lk-media' }, [pic]),
        h('span', { class: 'ev-next-w' }, [
          h('span', { class: 'ev-row-h' }, [h('b', { class: 'lk-num ev-far', text: far(days) }), chip(e)]),
          h('b', { class: 'ev-row-n', text: e.name }),
          h('span', { class: 'ev-row-d', text: day(e.event_date) + ' · sunset ' + D.clock(clockOf(P.sunOn(at).set)) }),
          said(e)
        ])
      ]),
      r ? h('ul', { class: 'ev-ready', role: 'list', 'aria-label': 'What is ready' }, readyOf(e, r).map(function (x) {
        return h('li', null, [h('a', { href: x.href, class: x.ok ? 'is-ok' : null }, [h('i', { 'aria-hidden': 'true', text: x.ok ? '\u2713' : '' }), h('span', null, [h('b', { text: x.word }), h('small', { text: ' ' + x.says })])])]);
      })) : null
    ]);
  }
  function clockOf(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }

  // The rows are kept by event: a row whose event (and the role) is unchanged since the last draw is the same node.
  // The past events' fold is kept too, open or not.
  var rows = { box: null, sig: {}, el: {}, heads: {} };
  function drawEvents(box, events, today, more) {
    if (rows.box !== box || !box.firstChild) rows = { box: box, sig: {}, el: {}, heads: {} };
    var role = state.me ? state.me.role : '', sig = {}, el = {}, past = (more && more.past) || {};
    function keep(e, extra, make) {
      var s = JSON.stringify([e, extra]) + '|' + role + '|' + document.documentElement.getAttribute('data-portal-set'), n = rows.sig[e.slug] === s ? rows.el[e.slug] : make();
      sig[e.slug] = s; el[e.slug] = n;
      return n;
    }
    function row(e) { return keep(e, past[e.slug], function () { return eventRow(e, past[e.slug]); }); }
    function head(key, text, cls) {
      var hd = rows.heads[key] || (rows.heads[key] = h('h2', { class: 'sub' + (cls || '') }));
      hd.textContent = text;
      return hd;
    }
    function list(key, items) {
      var ul = rows.heads[key + ':ul'] || (rows.heads[key + ':ul'] = h('ul', { class: 'lk-along-r is-' + key }));
      place(ul, items.map(row));
      return ul;
    }
    function byDate(a, b) { return a.event_date < b.event_date ? -1 : a.event_date > b.event_date ? 1 : 0; }
    function of(test) { return events.filter(test).sort(byDate); }
    var ahead = function (e) { return e.status === 'open' || e.status === 'closed'; };
    // Down the line: what is over, oldest first and with the latest beside the sun (one whose day has passed and is not
    // marked past yet is among them, and never folded), the next event, the later ones, the drafts.
    var over = of(function (e) { return e.status === 'past'; }), late = of(function (e) { return ahead(e) && e.date_passed; });
    var next = window.SCRULES.featured(events, today), later = of(function (e) { return ahead(e) && !e.date_passed && e !== next; });
    var drafts = of(function (e) { return e.status === 'draft'; });
    var fold = over.length > PAST_SHOWN ? over.slice(0, -PAST_SHOWN) : [], want = [];
    if (!events.length) want.push(rows.heads.none || (rows.heads.none = D.empty('No events yet. Each one stands on this line, from its first draft to its results.', state.me && state.me.role === 'owner' ? ['Make the first one', '#new-event'] : null)));
    if (fold.length) {
      var f = rows.heads.past || (rows.heads.past = h('details', { class: 'ev-past lk-fold' }, [h('summary'), h('div')]));
      f.firstChild.textContent = 'Earlier events (' + fold.length + ')';
      place(f.lastChild, [list('fold', fold)]);
      want.push(f);
    }
    if (over.length + late.length) want.push(head('over', 'Past', fold.length ? ' sr' : ''), list('past', over.slice(fold.length).concat(late).sort(byDate)));
    if (events.length) want.push(head('now', 'Today, ' + day(today), ' lk-along-now'));
    if (next) {
      var r = more && more.next && more.next.slug === next.slug ? more.next : null, days = Math.round((Date.parse(next.event_date) - Date.parse(today)) / 86400000);
      want.push(keep(next, [r, days], function () { return nextCard(next, r, days); }));
    }
    if (later.length) want.push(head('later', 'Later'), list('later', later));
    if (drafts.length) want.push(head('drafts', 'Drafts · not on the site'), list('drafts', drafts));
    rows.sig = sig; rows.el = el;
    place(box, want);
  }

  // Both are read at once. A timeline that takes longer than a moment does not hold the rows back: it adds to them when it comes.
  function loadEvents(manual) {
    var more = A.timeline(), late = new Promise(function (done) { setTimeout(done, 1500); });
    return readOverview('events', manual !== false).then(function (d) {
      if (!d) return;
      function draw(m) {
        if (state.screen === 'events' && state.me && ov.data === d) drawEvents(bound('events')[0], d.events || [], d.today, m && m.ok ? m.data : null);
      }
      return Promise.race([more, late]).then(function (m) {
        draw(m);
        if (!m) more.then(function (then) { if (then.ok) draw(then); });
      });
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
      box.appendChild(D.empty('No PayPal payments to check. One that does not match a sign-up shows here.', ['See the numbers', '#numbers']));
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
