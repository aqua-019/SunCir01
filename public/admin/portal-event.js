/* One event (#event/<slug>): the header, the Sign-ups part (the list as cards or a table, search, filters and
   sorting, an open sign-up with its payment, check-in, answers, waiver, corrections and removal, the export), the
   parts (Sign-ups, Results, Details, Photos and from step 25 Waitlist) and their reloads, and picking sign-ups for an
   email. Step 25's Waitlist part, a sign-up's team note and its pass email line are drawn by portal-signups.js.

   From step 23 an address can open the event at one sign-up (#event/<slug>/signup/<id>, from the search), with a
   filter (#event/<slug>?show=unpaid, from Today) or ready to find someone (Today's Check-in), and the "?" beside the
   title opens the help for the part showing.

   Adds to SCPORTAL: stopEventTimer, clearEvent, openEvent, loadEvent, renderEvent, renderList, visibleRegs,
   bindEvent, refreshPart, runReg. Takes from SCPORTAL: what portal.js adds, as listed below; from the other files, show
   (admin.js); drawDetails (portal-details.js); loadResults, drawResults (portal-results.js); freshMail, picking,
   composeButton, toggleCompose, drawMail, updateMail, pickBox, pickAllBox, allShowingPicked (portal-email.js);
   openMedia, loadMedia (portal-media.js); drawAlso (portal-overview.js); removeAlert (portal-signups.js).
   Shares: ev (replaced here), md (portal-media.js).

   A classic script, after portal.js and before admin.js (index.html loads them in order). Every call to the server
   goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, $all = D.$all, h = D.h, when = D.when, day = D.day, clock = D.clock, dollars = D.dollars,
    plural = D.plural, fmtClock = D.fmtClock, mailto = D.mailto, row = D.row, place = D.place, ask = D.ask;
  var state = P.state, bound = P.bound, setText = P.setText, setHidden = P.setHidden, status = P.status,
    note = P.note, loading = P.loading, loaded = P.loaded, handled = P.handled, failed = P.failed, busy = P.busy,
    STATUS_LABEL = P.STATUS_LABEL, flagText = P.flagText, captureLine = P.captureLine, REFRESH_MS = P.REFRESH_MS,
    typing = P.typing, answerRows = P.answerRows, partHref = P.partHref;
  // From the other files, found in SCPORTAL when called (a file may load after this one).
  var show = P.late('show'), drawDetails = P.late('drawDetails'), loadResults = P.late('loadResults'),
    drawResults = P.late('drawResults'), freshMail = P.late('freshMail'), picking = P.late('picking'),
    composeButton = P.late('composeButton'), toggleCompose = P.late('toggleCompose'), drawMail = P.late('drawMail'),
    updateMail = P.late('updateMail'), openMedia = P.late('openMedia'), loadMedia = P.late('loadMedia'),
    drawAlso = P.late('drawAlso'), pickBox = P.late('pickBox'), pickAllBox = P.late('pickAllBox'),
    allShowingPicked = P.late('allShowingPicked'), loadWaitlist = P.late('loadWaitlist'), drawWaitlist = P.late('drawWaitlist'),
    noteBox = P.late('noteBox'), noteTag = P.late('noteTag'), passBox = P.late('passBox');
  // Shared with other files (see portal.js): this file's copy follows every P.share.
  var md;
  P.watch('md', function (v) { md = v; });

  // ---------------------------------------------------------------- one event: entrants, payments and check-in
  // Nothing here changes on screen until the server has answered: a row shows "Saving…" while a change is on its way,
  // then what the server saved. A failed change leaves the row as it was last saved and says so; pressing again is
  // always safe, because every change is idempotent on the server.
  var E = window.SCENTRANTS;
  var WIDE = window.matchMedia ? window.matchMedia('(min-width: 1000px)') : { matches: false };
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
      query: '', filter: 'all', sort: 'names', dir: 1, openId: null, anchor: null, reveal: null,
      busy: {}, saving: 0, gen: 0, again: false, timer: 0,
      drafts: {}, panels: {}, errors: {}, lastKey: null, mail: freshMail(),
      // step 8: which part shows; the details being edited; the results part
      part: 'signups', base: null, dd: {}, dbusy: false, dmsg: null, dfield: null, dwarnings: null,
      res: null, rsig: null, rgen: 0, rsaving: 0, rburst: 0, ragain: false, rloadedAt: 0, rstale: false, rbusy: {}, rerr: {},
      rdrafts: {}, rpanels: {}, rpending: {}, rfailed: {}, tab: null, ropen: null, rbox: null
    };
  }
  var ev;
  P.watch('ev', function (v) { ev = v; });
  P.share('ev', freshEvent(null));

  function stopEventTimer() { clearInterval(ev.timer); ev.timer = 0; }

  // Forget the event: on sign-out nothing typed or loaded is left on the page.
  function clearEvent() {
    stopEventTimer();
    P.share('ev', freshEvent(null));
    ['ev-totals', 'ev-list', 'ev-when', 'ev-at', 'ev-count', 'ev-updated', 'ev-mail', 'res', 'details'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
    setText('ev-name', 'Event');
    setHidden('ev-status', true);
    $all('[data-form="ev-tools"], [data-form="ev-filter"]').forEach(function (f) { f.reset(); });
    composeButton();
  }

  // to (step 23): { signup: a sign-up's id to open and show, show: a filter (all, not_in, unpaid, no_photos) }, from the
  // address. (Today's Check-in opened Sign-ups with the focus in Find until step 24; it opens the door screen now.)
  function openEvent(slug, part, to) {
    if (ev.slug !== slug) {
      clearEvent();
      P.share('ev', freshEvent(slug));
    }
    ev.part = part || 'signups';
    show('event');
    showPart();
    arrive(to || {});
    stopEventTimer();
    ev.timer = setInterval(function () { autoRefresh(); }, REFRESH_MS);
    if (ev.data) renderEvent();
    loadEvent(!ev.data && ev.part !== 'results' && ev.part !== 'photos' && ev.part !== 'waitlist' && ev.part !== 'volunteers');
    if (ev.part === 'waitlist') { drawWaitlist(); loadWaitlist(!ev.wl || !ev.wl.data); }
    if (ev.part === 'volunteers') P.openVolunteers(slug); // step 26 (portal-volunteers.js)
    if (ev.part === 'results') {
      drawResults();
      loadResults(!ev.res);
    }
    if (ev.part === 'photos') openMedia(slug);
  }

  // Where the address asks the Sign-ups to be: the search and filter set so the sign-up shows, and it opens.
  var SHOWS = ['all', 'not_in', 'unpaid', 'no_photos'];
  function arrive(to) {
    if (!to.signup && !to.show) return;
    ev.query = '';
    var q = $('#ev-q');
    if (q) q.value = '';
    if (to.signup || to.show) {
      ev.filter = SHOWS.indexOf(to.show) >= 0 ? to.show : 'all';
      $all('[data-form="ev-filter"] input[name="show"]').forEach(function (i) { i.checked = i.value === ev.filter; });
    }
    if (to.signup) { ev.openId = to.signup; ev.reveal = to.signup; }
    if (ev.data) renderList();
  }

  // Once the list is drawn: the sign-up the address named, scrolled to with its toggle focused.
  function reveal(box) {
    var id = ev.reveal;
    ev.reveal = null;
    var el = $('[data-reg="' + id + '"]', box);
    if (!el) {
      ev.openId = null;
      status('That sign-up is not on this event any more.');
      return;
    }
    el.scrollIntoView({ block: 'start' });
    var t = $('[data-k="' + id + ':toggle"]', box);
    if (t) t.focus({ preventScroll: true });
  }

  function autoRefresh() {
    if (state.screen !== 'event' || document.hidden || typing()) return;
    if (ev.part === 'results') { if (!ev.rsaving) loadResults(false); return; }
    if (ev.part === 'photos') { if (!md.saving) loadMedia(false); return; }
    if (ev.part === 'waitlist') { if (!ev.wl || !ev.wl.saving) loadWaitlist(false); return; }
    if (ev.part === 'volunteers') return P.loadVolunteers(false);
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
  var STATE_CHIP = { draft: 'lk-tag', open: 'lk-status', closed: 'lk-status lk-quiet', past: 'lk-tag' };
  function tile(big, small, cls) {
    return h('div', { class: 'tile' + (cls ? ' ' + cls : '') }, [h('b', { text: big }), h('span', { text: small })]);
  }

  function renderEvent() {
    var d = ev.data;
    if (!d) return;
    var e = d.event, t = d.totals;
    setText('ev-name', e.name);
    // Step 33: the state as a chip with its word (as on Events), the line in ink 2 (the day, the sign-ups and what is
    // still to collect), and when and where under it in ink 3.
    var tag = bound('ev-status')[0];
    tag.className = (STATE_CHIP[e.status] || 'lk-tag') + ' ev-st st-' + e.status;
    tag.textContent = STATUS_LABEL[e.status] || e.status;
    tag.hidden = false;
    setText('ev-when', [day(e.event_date), plural(t.registrations, 'sign-up', 'sign-ups'),
      t.owed_cents ? dollars(t.owed_cents) + ' to collect' : ''].filter(Boolean).join(' · '));
    setText('ev-at', [e.checkin_time ? 'Check-in ' + clock(e.checkin_time) : '', e.start_time ? 'start ' + clock(e.start_time) : '',
      [e.venue, e.city].filter(Boolean).join(', ')].filter(Boolean).join(' · '));
    document.title = e.name + (ev.part !== 'signups' ? ' · ' + PART_NAMES[ev.part] : '') + ' · Sunset Circuit Team';
    showPart();
    drawAlso(ev.slug);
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
    box.appendChild(h('p', { class: 'door-link' }, [h('a', { class: 'lk-btn lk-ledge lk-48', href: '#event/' + ev.slug + '/door', text: 'Open the door screen' })]));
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
    // Step 33: each filter chip's count, of the whole list (what is typed in Find aside)
    $all('[data-form="ev-filter"] [data-n]').forEach(function (b) { b.textContent = String(E.filter(ev.data.registrations, '', b.getAttribute('data-n')).length); });
    if (all && regs.length) drawRows(box, regs);
    else {
      ev.list = null;
      box.textContent = '';
      box.appendChild(h('p', { class: 'hint', text: all ? 'No sign-up matches. Check the spelling, or try the last four characters of the pass code.' : 'No sign-ups yet.' }));
    }
    restore(box, keep);
    if (ev.reveal) reveal(box);
  }

  // Step 20: a redraw changes only the rows that changed. A closed row is kept by its sign-up's id with what it shows
  // (rowSig: the sign-up as the server sent it, whether it is saving, and whether it is picked for an email); while
  // that is the same, the row is the same node, so the focus on it and the list's scroll stay as they are. The open
  // sign-up is drawn again each time, as before: its typed words and panels come back from ev.drafts and ev.panels.
  function rowSig(r, picks) {
    return JSON.stringify(r) + '|' + (ev.busy[r.id] ? 'b' : '') + '|' + (picks ? (ev.mail.selected[r.id] ? 'p1' : 'p0') : '');
  }

  function drawRows(box, regs) {
    var wide = !!WIDE.matches, picks = picking();
    var L = ev.list;
    if (!L || L.wide !== wide || !box.contains(L.root)) {
      box.textContent = '';
      L = ev.list = { wide: wide, rows: {}, root: null, body: null, head: null, headSig: null };
      if (wide) {
        L.head = h('thead');
        L.body = h('tbody');
        L.root = h('div', { class: 'grid-wrap' }, [h('table', { class: 'ev-grid' }, [
          h('caption', { class: 'sr', text: 'Sign-ups. Choose a column heading to sort by it; choose the names to open a sign-up.' }),
          L.head, L.body
        ])]);
      } else L.root = L.body = h('ul');
      box.appendChild(L.root);
    }
    if (wide) {
      var headSig = [ev.sort, ev.dir, picks ? (allShowingPicked() ? 'all' : 'some') : ''].join('|');
      if (headSig !== L.headSig) {
        L.headSig = headSig;
        L.head.textContent = '';
        L.head.appendChild(gridHead(picks));
      }
    } else L.body.className = 'regs' + (picks ? ' picking' : '');

    var want = [], rows = {};
    regs.forEach(function (r) {
      var sig = ev.openId === r.id ? null : rowSig(r, picks), had = L.rows[r.id];
      var els = sig && had && had.sig === sig ? had.els : wide ? gridRow(r, picks) : [cardRow(r, picks)];
      rows[r.id] = { sig: sig, els: els };
      els.forEach(function (el) { want.push(el); });
    });
    L.rows = rows;
    place(L.body, want);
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

  // Step 33: a sign-up's state as status chips, each a sign and a word, so no state is told by colour alone: ✓ in
  // (success), ◑ some in, ◐ owes (gold), ○ paid (quiet); free and comp as outline tags, refunded and no photos in red.
  function chip(cls, sign, words) {
    return h('span', { class: cls + ' ev-chip' }, [h('span', { class: 'ev-sign', 'aria-hidden': 'true', text: sign }), words]);
  }
  function payTag(r) {
    var s = r.payment_status;
    if (s === 'unpaid') return chip('lk-status ch-owes pay-unpaid', '◐', 'Owes ' + dollars(r.total_cents));
    if (s === 'paid' && paidOnline(r)) return chip('lk-tag pay-paid', '○', 'Paid · PayPal online');
    if (s === 'paid') return chip('lk-tag pay-paid', '○', 'Paid' + (r.payment_method ? ' · ' + METHOD_WORD[r.payment_method] : ''));
    if (s === 'refunded') return chip('lk-status lk-err pay-refunded', '↺', 'Refunded');
    return h('span', { class: 'lk-tag pay-' + s, text: PAY_WORD[s] || s });
  }

  function inTag(r) {
    var n = E.inCount(r), all = r.people.length;
    if (!n) return h('span', { class: 'lk-tag in-none', text: 'Not checked in' });
    if (n < all) return chip('lk-status in-some', '◑', n + ' of ' + all + ' in');
    return chip('lk-status lk-ok in-all', '✓', all === 1 ? 'In' : 'All ' + all + ' in');
  }

  function photoTag(r) { return r.photo_permission ? null : chip('lk-status lk-err nophoto', '!', 'No photos'); }

  // The line under the names: how many people, and how they paid.
  function regLine(r) {
    var bits = [plural(r.people.length, 'person', 'people')];
    if (r.payment_status === 'paid') bits.push(paidOnline(r) ? 'PayPal online' : r.payment_method ? METHOD_WORD[r.payment_method] : 'paid');
    return h('span', { class: 'reg-line', text: bits.join(' · ') });
  }

  function regClass(r) {
    return 'reg pay-' + r.payment_status + (E.allIn(r) ? ' all-in' : '') + (ev.openId === r.id ? ' open' : '') + (ev.busy[r.id] ? ' saving' : '');
  }

  function toggle(id) {
    ev.openId = ev.openId === id ? null : id;
    ev.anchor = id;
    renderList();
  }

  // One sign-up as a card (a phone): the list is a <ul class="regs"> of these.
  function cardRow(r, picks) {
    var open = ev.openId === r.id;
    return h('li', { class: regClass(r), 'data-reg': r.id, 'aria-busy': ev.busy[r.id] ? 'true' : null }, [
      picks ? pickBox(r) : null,
      h('button', { type: 'button', class: 'reg-top', 'aria-expanded': open ? 'true' : 'false', 'data-k': r.id + ':toggle', onclick: function () { toggle(r.id); } }, [
        h('span', { class: 'reg-names' }, r.people.map(function (p) {
          return h('span', { class: 'reg-p' + (p.checked_in_at ? ' in' : '') }, [p.name, ' ', h('small', { text: DIV_WORD[p.division] || p.division })]);
        })),
        regLine(r),
        h('span', { class: 'reg-tags' }, [inTag(r), payTag(r), photoTag(r), noteTag(r)])
      ]),
      open ? body(r) : null
    ]);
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

  // The grid's (a computer's) heading row, and one sign-up as its row, with the open sign-up's row under it.
  function gridHead(picks) {
    return h('tr', null, (picks ? [h('th', { scope: 'col', class: 'g-pick' }, [pickAllBox()])] : []).concat(COLUMNS.map(function (c) {
      var on = ev.sort === c[0];
      return h('th', { scope: 'col', 'aria-sort': on ? (ev.dir === 1 ? 'ascending' : 'descending') : null }, [
        h('button', { type: 'button', class: 'th-sort', 'data-k': 'sort:' + c[0], onclick: function () { sortBy(c[0]); } }, [
          c[1], h('span', { class: 'arrow', 'aria-hidden': 'true', text: on ? (ev.dir === 1 ? ' ▲' : ' ▼') : '' })
        ])
      ]);
    })));
  }

  function gridRow(r, picks) {
    var open = ev.openId === r.id, n = E.inCount(r);
    var adults = r.people.filter(function (p) { return p.division === 'adult'; }).length;
    var row = h('tr', { class: regClass(r), 'data-reg': r.id, 'aria-busy': ev.busy[r.id] ? 'true' : null }, [
      picks ? h('td', { class: 'g-pick' }, [pickBox(r)]) : null,
      h('td', { class: 'g-names' }, [h('button', { type: 'button', class: 'g-toggle', 'aria-expanded': open ? 'true' : 'false', 'data-k': r.id + ':toggle', onclick: function () { toggle(r.id); } },
        r.people.map(function (p) { return h('span', { class: 'reg-p' + (p.checked_in_at ? ' in' : '') }, [p.name, ' ', h('small', { text: DIV_WORD[p.division] || p.division })]); })), noteTag(r)]),
      h('td', { class: 'num' }, [String(r.people.length), h('small', { text: adults + ' A · ' + (r.people.length - adults) + ' Y' })]),
      h('td', { class: 'g-email', text: r.contact_email || '' }),
      h('td', { class: 'g-phone', text: r.contact_phone || '' }),
      h('td', null, [payTag(r)]),
      h('td', { class: 'num', text: dollars(r.total_cents) }),
      h('td', null, [n === r.people.length ? chip('lk-status lk-ok in-all', '✓', String(n)) : n ? chip('lk-status in-some', '◑', n + ' of ' + r.people.length) : h('span', { class: 'g-dim', text: 'No' })]),
      h('td', null, [r.photo_permission ? h('span', { class: 'g-dim', text: 'Yes' }) : chip('lk-status lk-err nophoto', '!', 'No photos')]),
      h('td', { class: 'g-pass' }, [codeBreaks(r.pass_code)]),
      h('td', { class: 'g-when', text: when(r.signed_up_at) })
    ]);
    return open ? [row, h('tr', { class: 'g-open' }, [h('td', { colspan: String(COLUMNS.length + (picks ? 1 : 0)) }, [body(r)])])] : [row];
  }

  // ---- the open sign-up
  function draft(k, fallback) { return Object.prototype.hasOwnProperty.call(ev.drafts, k) ? ev.drafts[k] : fallback; }
  function dropDrafts(prefix) { Object.keys(ev.drafts).forEach(function (k) { if (k.indexOf(prefix) === 0) delete ev.drafts[k]; }); }

  function button(text, cls, k, fn, label) {
    // Step 33: cls is the kit's rank (lk-btn lk-ledge lk-40 and the like).
    return h('button', { type: 'button', class: cls, 'data-k': k, 'aria-label': label || null, text: text, onclick: fn });
  }

  // A text box whose typing survives a redraw.
  function textBox(r, name, attrs, label, hint) {
    var k = r.id + ':' + name, id = 'f-' + r.id + '-' + name.replace(/[^a-z0-9-]/gi, '-');
    var a = { id: id, 'data-k': k, autocomplete: 'off', oninput: function (e) { ev.drafts[k] = e.target.value; } };
    Object.keys(attrs).forEach(function (x) { if (x !== 'value') a[x] = attrs[x]; });
    a.class = 'lk-field' + (a.class ? ' ' + a.class : '');
    var input = h('input', a);
    input.value = draft(k, attrs.value == null ? '' : attrs.value);
    return h('div', { class: 'fld' }, [h('label', { for: id, text: label }), input, hint ? h('p', { class: 'hint', text: hint }) : null]);
  }

  // A row of radio buttons whose choice survives a redraw.
  function choice(r, name, options, current, label, onpick) {
    var k = r.id + ':' + name, picked = draft(k, current);
    return h('fieldset', { class: 'fld' }, [
      h('legend', { class: 'lbl', text: label }),
      h('div', { class: 'lk-seg lk-40 ev-seg ' + name }, options.map(function (o) {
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
    kids.push(noteBox(r));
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
      h('p', { class: 'owes-h' }, [h('b', { class: 'lk-count owes-n', text: 'Owes ' + dollars(r.total_cents) }), h('span', { text: 'Not paid yet · ' + plural(r.people.length, 'person', 'people') })]),
      h('p', { class: 'owes-lbl', text: lead + ': how did they pay?' }),
      h('div', { class: 'methods' }, METHODS.map(function (m) {
        return button(m[1], 'lk-btn lk-ledge lk-48', r.id + ':owes:' + m[0], function () {
          var note = String(draft(noteK, '')).trim();
          if (note.length > 200) return rowError(r, 'The note is over 200 characters. Shorten it.');
          if (notIn) payAndCheckIn(r, m[0], note, r.id + ':owes:' + m[0]);
          else setPayment(r, 'paid', m[0], note, r.id + ':owes:' + m[0]);
        }, lead + ', paid by ' + m[1]);
      })),
      textBox(r, 'owes-note', { type: 'text', maxlength: '200' }, 'Note, optional', null),
      notIn ? button(notIn < r.people.length ? 'Check in the rest, still owes' : 'Check in, still owes', 'lk-btn lk-cut lk-48 still-owes', r.id + ':still-owes', function () {
        checkin(r, null, true, r.id + ':still-owes');
      }) : null
    ]);
  }

  function people(r) {
    var unpaid = r.payment_status === 'unpaid', n = E.inCount(r), notIn = r.people.length - n;
    var top = [];
    if (r.people.length > 1 && notIn && !unpaid) {
      top.push(button(n ? 'Check in the other ' + notIn : 'Check in all ' + r.people.length, 'lk-btn lk-ledge lk-40', r.id + ':all-in', function () { checkin(r, null, true, r.id + ':all-in'); }));
    }
    if (r.people.length > 1 && n) {
      top.push(button('Undo all', 'lk-btn lk-clear lk-40', r.id + ':all-out', function () {
        ask({ title: 'Undo check-in for everyone on this sign-up?', text: 'Their check-in times are cleared.', yes: 'Undo all', from: this },
          function () { checkin(r, null, false, r.id + ':all-out'); });
      }));
    }
    return h('section', { class: 'reg-people', 'aria-label': 'People' }, [
      top.length ? h('div', { class: 'row reg-people-acts' }, top) : null,
      h('ul', { class: 'pp-list' }, r.people.map(function (p) {
        var k = r.id + ':p:' + p.id;
        return h('li', { class: 'pp' + (p.checked_in_at ? ' in' : '') }, [
          h('span', { class: 'pp-who' }, [h('b', { text: p.name }), h('small', { text: DIV_WORD[p.division] || p.division })]),
          h('span', { class: 'pp-state' }, p.checked_in_at
            ? [h('span', { class: 'pp-sign', 'aria-hidden': 'true', text: '✓' }), 'In ' + when(p.checked_in_at) + (p.checked_in_by ? ' · ' + p.checked_in_by : '')]
            : [h('span', { class: 'pp-sign', 'aria-hidden': 'true', text: '○' }), 'Not checked in']),
          p.checked_in_at
            ? button('Undo', 'lk-btn lk-clear lk-40', k, function () { checkin(r, [p.id], false, k); }, 'Undo check-in for ' + p.name)
            : button('Check in', 'lk-btn lk-40 ' + (unpaid ? 'lk-cut' : 'lk-ledge'), k, function () { checkin(r, [p.id], true, k); }, 'Check in ' + p.name + (unpaid ? ', still owes' : ''))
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
        h('p', { class: 'flag-h' }, [chip('lk-status lk-err', '!', 'PayPal flag'), h('span', { text: flagText(f) })]),
        captureLine(f) ? h('p', { class: 'hint flag-cap', text: captureLine(f) }) : null,
        owner ? button('Mark as dealt with', 'lk-btn lk-ledge lk-40', k, function () {
          ask({ title: 'Mark this PayPal payment as dealt with?', text: 'Nothing changes in PayPal or on the sign-up.', yes: 'Mark as dealt with', from: this }, function () {
            run(r, k, function () { return A.resolvePayment(f.payment_id); }, function (mine, d) {
              mine.again = true;
              return d.changed ? 'Marked as dealt with.' : 'Already dealt with.';
            });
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
    var head = [h('p', { class: 'reg-pay-h' }, [payTag(r)]), h('p', { class: 'reg-pay' }, [h('b', { text: 'Payment: ' }), line]),
      r.payment_note ? h('p', { class: 'reg-note', text: 'Note: ' + r.payment_note }) : null];
    if (online && r.paypal.paid_online.capture_id) head.push(h('p', { class: 'reg-note reg-cap', text: 'PayPal capture ' + r.paypal.paid_online.capture_id }));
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
      // What each change asks first; a sign-up paid online asks about PayPal before it.
      var from = $('[data-k="' + r.id + ':pay-save"]', form), save = function () { setPayment(r, to, method, note, r.id + ':pay-save'); };
      var q = to === s ? null : to === 'unpaid' ? { title: 'Mark this sign-up unpaid?', text: 'How it was paid, the note and the time are cleared.', yes: 'Mark unpaid', from: from }
        : to === 'refunded' ? { title: 'Mark ' + dollars(r.total_cents) + ' as refunded?', text: 'Do this once the money is back with them.', yes: 'Mark refunded', from: from }
        : to === 'comp' ? { title: 'Mark this sign-up comp?', text: 'They owe nothing.', yes: 'Mark comp', from: from } : null;
      var next = q ? function () { ask(q, save); } : save;
      if (!online) return next();
      ask({ title: 'Save the change anyway?', text: 'This sign-up was paid online with PayPal. The money is still in PayPal: changing it here moves no money, ' +
        'and a refund happens in PayPal.', yes: 'Save it anyway', from: from }, next);
    } }, [online ? h('p', { class: 'warn-box', text: 'Paid online with PayPal. The money is in PayPal: changing this here does not refund it. Refund in PayPal first; a full refund there marks this sign-up refunded by itself.' }) : null,
      statusBox, methodBox, noteBox, h('button', { type: 'submit', class: 'lk-btn lk-ledge lk-40', 'data-k': r.id + ':pay-save', text: 'Save payment' })]);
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
      button('Read it', 'lk-btn lk-cut lk-32', k, function () { waiverOpen(r.waiver.id, r.waiver.version, k); }, 'Read it: the waiver this sign-up accepted')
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
          h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Close', onclick: function () { d.close(); } })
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
      h('button', { type: 'submit', class: 'lk-btn lk-ledge lk-40', 'data-k': r.id + ':c-save', text: 'Save corrections' })
    ]));
    return panel(r, 'correct', 'Correct email, phone or names', [form]);
  }

  // Owners: remove the sign-up. Step 33: a Start-line cut opens an alert (Cancel first, Remove last as the Ink button: a
  // removal the owner chose is not shown in red). It says what was paid, if anything, and asks for the last four
  // characters of the pass code and why, as before; the paid sign-up's warning is in the alert, so it has no step of its own.
  function remove(r) {
    var k = r.id + ':remove';
    return h('div', { class: 'rm-row' }, [
      button('Remove this sign-up', 'lk-btn lk-cut lk-40', k, function () { P.removeAlert(r, k, removePaid(r)); })
    ]);
  }

  // What Remove's alert (portal-signups.js) says about the money, if the sign-up is paid.
  function removePaid(r) {
    if (r.payment_status !== 'paid') return null;
    return paidOnline(r)
      ? onlineLine(r) + (r.paypal.paid_online.capture_id ? ' (capture ' + r.paypal.paid_online.capture_id + ')' : '') +
        '. Refund it in PayPal first: removing the sign-up does not give the money back, and a refund cannot be made from here.'
      : 'This sign-up is marked paid: ' + dollars(r.total_cents) + (paidLine(r) ? ' ' + paidLine(r) : '') +
        '. Removing it does not give any money back. Settle that with them first.';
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
    $all('.ev-parts-box').forEach(function (nav) {
      nav.addEventListener('scroll', function () { edges(nav); }, { passive: true });
      window.addEventListener('resize', function () { if (state.screen === 'event') inView(nav); });
    });
    var onWide = function () { if (state.screen === 'event') renderList(); };
    if (WIDE.addEventListener) WIDE.addEventListener('change', onWide); else if (WIDE.addListener) WIDE.addListener(onWide);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden || !state.me) return;
      if (state.screen === 'media') { if (!md.saving && !typing()) loadMedia(false); return; }
      if (state.screen !== 'event') return;
      if (ev.part === 'results') { if (!ev.rsaving) loadResults(false); }
      else if (ev.part === 'photos') { if (!md.saving && !typing()) loadMedia(false); }
      else if (ev.part === 'waitlist') { if (!ev.wl || !ev.wl.saving) loadWaitlist(false); }
      else if (ev.part === 'volunteers') P.loadVolunteers(false);
      else if (!ev.saving) loadEvent(false);
    });
  }

  // ---------------------------------------------------------------- one event: its four parts (steps 8 and 9)
  // Sign-ups (#event/<slug>), Results (#event/<slug>/results), Details (#event/<slug>/details) and, from step 9, Photos
  // (#event/<slug>/photos, drawn by the photos and videos section below). Each part loads and
  // reloads on its own; the header above them comes from GET event.
  var PART_NAMES = { signups: 'Sign-ups', results: 'Results', details: 'Details', photos: 'Photos', waitlist: 'Waitlist', volunteers: 'Volunteers' };

  function showPart() {
    var p = ev.part || 'signups';
    $all('[data-ev-part]').forEach(function (a) {
      var mine = a.getAttribute('data-ev-part');
      a.setAttribute('href', partHref(ev.slug, mine));
      if (mine === p) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $all('[data-ev-view]').forEach(function (v) { v.hidden = v.getAttribute('data-ev-view') !== p; });
    var q = bound('ev-help')[0], help = PART_HELP[p];
    if (q && help) { q.setAttribute('href', '#help/' + help[0]); q.setAttribute('aria-label', 'Help: ' + help[1]); }
    // Step 25: the Waitlist part shows when the event has a waitlist (or it is the part open). With it, each part is
    // as wide as its word (class six: from step 26 Volunteers makes it the sixth), so every word stays on one line at
    // phone width; without it the five keep their equal widths on a computer.
    $all('[data-ev-part="waitlist"]').forEach(function (a) {
      a.hidden = p !== 'waitlist' && !(ev.data && ev.data.waitlist && ev.data.waitlist.entries);
      a.parentNode.classList.toggle('six', !a.hidden);
    });
    $all('.ev-parts-box').forEach(inView);
  }

  // Step 33: on a phone the parts scroll sideways: the current one is always in view (centred where it can be), and
  // an edge with more beyond it fades (ev-more-start, ev-more-end), so the row says there is more. The box around the
  // tabs scrolls, not the tabs' own row, so the kit's sliding chip measures them where they are.
  function inView(nav) {
    var cur = $('[aria-current="page"]', nav);
    if (cur && nav.scrollWidth > nav.clientWidth + 1) {
      var cr = cur.getBoundingClientRect(), nr = nav.getBoundingClientRect();
      var want = nav.scrollLeft + (cr.left - nr.left) - (nav.clientWidth - cr.width) / 2;
      nav.scrollLeft = Math.max(0, Math.min(want, nav.scrollWidth - nav.clientWidth));
    }
    edges(nav);
  }
  function edges(nav) {
    var more = nav.scrollWidth - nav.clientWidth;
    nav.classList.toggle('ev-more-start', more > 1 && nav.scrollLeft > 1);
    nav.classList.toggle('ev-more-end', more > 1 && nav.scrollLeft < more - 1);
  }
  // Step 23: the topic the "?" beside the title opens, for each part.
  var PART_HELP = { signups: ['checkin', 'check someone in'], results: ['results', 'enter results and publish them'],
    details: ['event-status', 'open, close or mark an event past'], photos: ['photos', 'add or replace a photo or a video'],
    waitlist: ['waitlist', 'offer a spot to someone on the waitlist'], volunteers: ['volunteers', 'confirm volunteers'] };

  // The Refresh button, the timer and coming back to the tab reload the part on screen.
  function refreshPart(manual) {
    if (ev.part === 'results') return loadResults(manual);
    if (ev.part === 'photos') return loadMedia(manual);
    if (ev.part === 'waitlist') return loadWaitlist(manual);
    if (ev.part === 'volunteers') { loadEvent(false); return P.loadVolunteers(manual); }
    loadEvent(manual);
  }

  P.add({ stopEventTimer: stopEventTimer, clearEvent: clearEvent, openEvent: openEvent, loadEvent: loadEvent,
    renderEvent: renderEvent, renderList: renderList, visibleRegs: visibleRegs, bindEvent: bindEvent,
    refreshPart: refreshPart, runReg: run });
})();
