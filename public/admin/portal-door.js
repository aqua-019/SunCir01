/* The door screen (#event/<slug>/door, owners and staff, step 24): checking people in at the door on a phone held in
   one hand. The event's name and day, three big numbers (checked in, still to come, walk-ups), a find box that finds
   as it is typed (a name, the whole pass code or its last four: SCDOORCORE.find, on the list GET event sent, with no
   request per letter), Scan a pass (the camera), and Add a walk-up (portal-walkup.js).

   With a weak signal a check-in waits in a queue (SCDOORCORE.queue: ids only, in localStorage) and is sent when the
   signal is back; the screen says "Waiting to send (2)" and never shows anyone in before the server says so. A payment
   is never queued. The list is read again every 30 seconds while the screen shows, unless something is on its way.

   Adds to SCPORTAL: openDoor, stopDoor, clearDoor. Takes from SCPORTAL: what portal.js adds, show (admin.js) and
   walkUp, clearWalkUp (portal-walkup.js).

   A classic script, loaded on demand after door-core.js (admin.js, SCREEN_FILES). Every call to the server goes
   through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN, C = window.SCDOORCORE;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, h = D.h, when = D.when, day = D.day, plural = D.plural, dollars = D.dollars, fmtClock = D.fmtClock;
  var state = P.state, handled = P.handled, failed = P.failed, loading = P.loading, loaded = P.loaded;
  var show = P.late('show'), walkUp = P.late('walkUp');
  function clearWalkUp() { if (P.clearWalkUp) P.clearWalkUp(); }

  var DOOR_MS = 30000;
  var HITS_MAX = 8;
  // The methods in the order the door taps them: cash first.
  var METHODS = [['cash', 'Cash'], ['card', 'Card'], ['paypal', 'PayPal'], ['venmo', 'Venmo'], ['zelle', 'Zelle'], ['bitcoin', 'Bitcoin'], ['other', 'Other']];
  var METHOD_WORD = {};
  METHODS.forEach(function (m) { METHOD_WORD[m[0]] = m[1]; });
  var DIV_WORD = { adult: 'Adult', youth: 'Youth' };

  var Q = C.queue((function () { try { return window.localStorage; } catch (x) { return null; } })());

  // ---------------------------------------------------------------- state
  // One event's door. Replaced whole when another event's door opens, so an answer for the old one finds itself stale.
  function fresh(slug) {
    return { slug: slug, data: null, sig: null, gen: 0, loadedAt: 0, stale: false, again: false, timer: 0,
      query: '', openId: null, busy: {}, sending: 0, flushing: false, errors: {}, looked: {}, other: null,
      lookFailed: null, pendingCode: null, failedLoad: false, view: 'find', scan: null };
  }
  var dr = fresh(null);

  // ---------------------------------------------------------------- the screen, built once
  var ui = {};
  function build() {
    ui.back = h('a', { class: 'lk-btn lk-clear lk-32', href: '#events', text: '‹ Sign-ups' }); // openDoor points it at the event
    // Step 33: no signal, or check-ins waiting to send, as a chip beside the way back ("Offline · 2 to send"). The line
    // under the tiles still says it in full, with Send now; the chip is not a live region, the status line is.
    ui.netWords = h('span');
    ui.net = h('span', { class: 'lk-status lk-gold door-net', hidden: true }, [ui.netWords]);
    ui.name = h('h1', { id: 'door-h', text: 'Door' });
    ui.day = h('p', { class: 'door-day' });
    ui.tiles = h('div', { class: 'door-tiles' });
    ui.wait = h('div', { class: 'door-wait', hidden: true });
    ui.q = h('input', { id: 'door-q', class: 'lk-search', type: 'search', placeholder: 'Name or last four', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false',
      enterkeyhint: 'search', 'aria-describedby': 'door-q-h' });
    ui.clear = h('button', { type: 'button', class: 'lk-find-x', 'aria-label': 'Clear the box', hidden: true, onclick: function () {
      clearBox();
      drawFound();
      ui.q.focus();
    } }, [h('span', { 'aria-hidden': 'true', text: '✕' })]);
    ui.scanBtn = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', onclick: startScan }, [h('span', { class: 'door-ic', 'aria-hidden': 'true', text: '▣' }), 'Scan a pass']);
    ui.walkBtn = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', onclick: openWalkUp }, [h('span', { class: 'door-ic', 'aria-hidden': 'true', text: '＋' }), 'Add a walk-up']);
    // What was just done, as the kit's toast; after a check-in it carries Undo for the people just checked in.
    ui.said = h('p', { class: 'door-said', role: 'status' });
    ui.undo = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', hidden: true, text: 'Undo' });
    ui.toast = h('div', { class: 'door-toast lk-toast' }, [h('span', { class: 'door-toast-i lk-toast-i', 'aria-hidden': 'true', text: '✓' }), ui.said, ui.undo]);
    ui.scan = h('div', { class: 'door-scan-box' });
    ui.found = h('div', { class: 'door-found' });
    ui.updated = h('p', { class: 'hint door-updated' });
    ui.findPart = h('div', { class: 'door-find-part' }, [
      h('form', { class: 'door-find', role: 'search', novalidate: true, onsubmit: function (e) { e.preventDefault(); } }, [
        h('label', { for: 'door-q', class: 'sr', text: 'Find someone' }),
        h('span', { class: 'lk-find' }, [h('span', { class: 'lk-find-i', 'aria-hidden': 'true', text: '⌕' }), ui.q, ui.clear]),
        h('p', { class: 'hint', id: 'door-q-h', text: 'A name, the pass code, or its last four.' })
      ]),
      h('div', { class: 'door-acts' }, [ui.scanBtn, ui.walkBtn]),
      ui.scan,
      ui.found
    ]);
    ui.walk = h('div', { class: 'door-walk lk-page-sheet', hidden: true });
    ui.section = h('section', { class: 'screen door', 'data-screen': 'door', hidden: true, 'aria-labelledby': 'door-h' }, [
      h('div', { class: 'ev-back door-top' }, [ui.back, ui.net]),
      // The "?" opens the door's help topic, as every screen's does (step 23).
      h('div', { class: 'screen-h' }, [ui.name, h('span', { class: 'h-acts' }, [
        h('a', { class: 'help-q', href: '#help/door', 'aria-label': 'Help: check people in at the door', text: '?' })
      ])]),
      ui.day,
      ui.tiles,
      ui.wait,
      ui.findPart,
      ui.toast,
      ui.walk,
      ui.updated
    ]);
    var after = $('[data-screen="event"]');
    if (after && after.parentNode) after.parentNode.insertBefore(ui.section, after.nextSibling);
    else (($('main') || document.body)).appendChild(ui.section);
    ui.q.addEventListener('input', function () {
      dr.query = ui.q.value;
      ui.clear.hidden = !ui.q.value;
      dr.openId = null;
      dr.other = null;
      drawFound();
    });
    ui.q.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && ui.q.value) { e.preventDefault(); clearBox(); drawFound(); }
    });
  }

  // ---------------------------------------------------------------- opening and leaving
  function openDoor(slug) {
    if (dr.slug !== slug) {
      stopDoor();
      clearWalkUp();
      dr = fresh(slug);
      ui.q.value = '';
      ui.said.textContent = '';
      ui.tiles.textContent = '';
      ui.found.textContent = '';
      ui.name.textContent = 'Door';
      ui.day.textContent = '';
    }
    show('door');
    document.title = 'Door · Sunset Circuit Team';
    ui.back.setAttribute('href', '#event/' + slug);
    clearInterval(dr.timer);
    dr.timer = setInterval(tick, DOOR_MS);
    setView(dr.view);
    draw();
    load(!dr.data);
    flush();
    if (dr.view === 'find') ui.q.focus();
  }

  // Leaving the screen: the camera stops and nothing is read again. What was loaded stays for coming back.
  function stopDoor() {
    clearInterval(dr.timer);
    dr.timer = 0;
    stopScan();
  }

  // Signing out: nothing typed or loaded is left on the page. The queue stays (ids only), to go when a person is signed
  // in and the door screen opens again.
  function clearDoor() {
    stopDoor();
    clearWalkUp();
    dr = fresh(null);
    if (!ui.section) return;
    ui.q.value = '';
    ['said', 'tiles', 'found', 'walk', 'updated', 'day'].forEach(function (k) { ui[k].textContent = ''; });
    ui.name.textContent = 'Door';
    setView('find');
  }

  function tick() {
    if (state.screen !== 'door' || document.hidden || D.held()) return;
    flush();
    if (dr.view === 'find' && !dr.sending && !dr.flushing) load(false);
  }

  // ---------------------------------------------------------------- reading the list
  // manual: the first load, which says "Loading…" and reports a failure on the status line. Otherwise it is quiet.
  function load(manual) {
    var mine = dr;
    if (!mine.slug) return;
    if (mine.sending || mine.flushing) { mine.again = true; return; }
    var gen = ++mine.gen;
    if (manual) loading();
    A.eventDetail(mine.slug).then(function (res) {
      if (dr !== mine || mine.gen !== gen || state.screen !== 'door' || (!manual && mine.data && D.held())) return;
      if (!res.ok || !res.data) {
        if (handled(res)) return;
        if (manual || !mine.data) failed(res);
        mine.stale = !!mine.data;
        mine.failedLoad = !mine.data;
        drawUpdated();
        if (!mine.data) drawFound();
        return;
      }
      if (manual) loaded();
      mine.loadedAt = Date.now();
      mine.stale = false;
      mine.failedLoad = false;
      drawUpdated();
      var sig = JSON.stringify(res.data);
      if (sig === mine.sig) return;
      mine.sig = sig;
      mine.data = res.data;
      draw();
    });
  }

  function regs() { return dr.data ? dr.data.registrations : []; }
  function regById(id) { return regs().filter(function (r) { return r.id === id; })[0] || null; }

  // A change's answer: the sign-up as saved and the event's totals.
  function apply(mine, d) {
    if (!mine.data || !d) return;
    if (d.registration) {
      var found = false;
      mine.data.registrations = mine.data.registrations.map(function (x) {
        if (x.id !== d.registration.id) return x;
        found = true;
        D.markIn(x, d.registration);
        if (!('pass_email' in d.registration) && 'pass_email' in x) d.registration.pass_email = x.pass_email;
        if (!('paypal' in d.registration) && 'paypal' in x) d.registration.paypal = x.paypal;
        return d.registration;
      });
      if (!found) { D.markIn(null, d.registration); mine.data.registrations.push(d.registration); }
    }
    if (d.totals) mine.data.totals = d.totals;
    mine.sig = null;
  }

  // ---------------------------------------------------------------- drawing
  function draw() {
    drawTop();
    drawWait();
    drawFound();
    drawUpdated();
    // a pass code looked up and found on this event, added since the list was read: it opens once the list has it
    var code = dr.pendingCode;
    if (code && regs().some(function (x) { return x.pass_code === code; })) {
      dr.pendingCode = null;
      found(code);
    }
  }

  function drawTop() {
    var d = dr.data;
    if (!d) return;
    ui.name.textContent = d.event.name;
    document.title = d.event.name + ' · Door · Sunset Circuit Team';
    ui.day.textContent = day(d.event.event_date) + ' · door' + (d.event.status === 'past' ? ' · this event has taken place' : '');
    var c = C.counts(d.registrations);
    ui.tiles.textContent = '';
    [[c.in, 'checked in'], [c.to_come, 'still to come'], [c.walk_ups, c.walk_ups === 1 ? 'walk-up' : 'walk-ups']].forEach(function (t) {
      ui.tiles.appendChild(h('p', { class: 'lk-well lk-stat' }, [D.num(String(t[0]), dr.slug + ' ' + t[1].replace(/s$/, '')), h('span', { text: t[1] })]));
    });
  }

  function online() { return navigator.onLine !== false; }

  function drawWait() {
    var n = dr.slug ? Q.count(dr.slug) : 0;
    var chip = [online() ? '' : 'Offline', n ? (dr.flushing && online() ? 'Sending ' + n : n + ' to send') : ''].filter(Boolean).join(' · ');
    ui.netWords.textContent = chip;
    ui.net.hidden = !chip;
    ui.net.classList.toggle('off', !online());
    ui.wait.textContent = '';
    if (!n && online()) { ui.wait.hidden = true; return; }
    ui.wait.hidden = false;
    if (n) {
      ui.wait.appendChild(h('p', null, [h('b', { text: 'Waiting to send (' + n + ')' }), ' ' + (online()
        ? (dr.flushing ? 'Sending…' : 'Check-ins made without a signal. They go as soon as it is back.')
        : 'No signal. These check-ins go as soon as it is back.')]));
      if (online() && !dr.flushing) ui.wait.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Send now', onclick: flush }));
    } else {
      ui.wait.appendChild(h('p', null, [h('b', { text: 'No signal.' }), ' A check-in waits here and goes as soon as the signal is back.']));
    }
  }

  function drawUpdated() {
    if (!dr.loadedAt) { ui.updated.textContent = ''; return; }
    var at = fmtClock.format(new Date(dr.loadedAt));
    ui.updated.textContent = dr.stale ? 'Could not reload at ' + fmtClock.format(new Date()) + '. This list is from ' + at + '.' : 'Updated ' + at + '.';
    ui.updated.classList.toggle('stale', dr.stale);
  }

  function say(text, onUndo) {
    ui.said.classList.remove('bad');
    ui.toast.classList.remove('bad');
    ui.said.textContent = text || '';
    ui.toast.classList.toggle('on', !!text);
    ui.undo.hidden = !onUndo;
    ui.undo.onclick = onUndo ? function () { ui.undo.hidden = true; onUndo(); } : null;
  }
  function sayBad(text) {
    say(text);
    ui.said.classList.add('bad');
    ui.toast.classList.add('bad');
  }

  // Names as people say them: "Ana", "Ana and Ben", "Ana, Ben and Cy"; past three, "4 people".
  function listNames(names) {
    if (names.length > 3) return plural(names.length, 'person', 'people');
    if (names.length < 2) return names[0] || '';
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }
  function namesOf(r) { return r.people.map(function (p) { return p.name; }).join(', '); }
  function notIn(r) { return r.people.filter(function (p) { return !p.checked_in_at; }); }
  function inCount(r) { return r.people.length - notIn(r).length; }
  function unpaid(r) { return r.payment_status === 'unpaid'; }

  // The people a queued check-in is for, by id.
  function queuedIds(r) {
    var ids = {};
    Q.list(dr.slug).forEach(function (it) {
      if (it.r !== r.id) return;
      r.people.forEach(function (p) { if (!it.e || it.e.indexOf(p.id) >= 0) ids[p.id] = true; });
    });
    return ids;
  }

  // What shows under the box: the sign-up opened, the sign-ups found, or what to do next.
  function drawFound() {
    var keepK = document.activeElement && ui.found.contains(document.activeElement) ? document.activeElement.getAttribute('data-k') : null;
    ui.found.textContent = '';
    var kids = foundKids();
    kids.forEach(function (k) { if (k) ui.found.appendChild(k); });
    if (keepK) {
      var again = ui.found.querySelector('[data-k="' + keepK + '"]');
      if (again && !again.disabled) again.focus();
    }
  }

  function foundKids() {
    if (!dr.data) {
      if (dr.failedLoad) return [h('p', { class: 'msg-err', text: 'The list could not be loaded.' }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Try again', 'data-k': 'reload', onclick: function () { load(true); } })];
      return [h('p', { class: 'hint', text: 'Loading the list…' })];
    }
    if (dr.openId) {
      var open = regById(dr.openId);
      if (open) return [card(open)];
      dr.openId = null;
    }
    var q = dr.query.trim();
    if (!q) return [h('p', { class: 'hint door-help', text: 'Type a name or the last four of the pass code, or scan the pass.' })];
    var hits = C.find(regs(), q);
    if (hits.length === 1) return [card(hits[0].reg)];
    if (hits.length > 1) {
      var shown = hits.slice(0, HITS_MAX);
      return [
        h('p', { class: 'door-count', text: hits.length + ' sign-ups match. Pick one:' }),
        h('ul', { class: 'door-hits lk-rows' }, shown.map(function (hit) { return h('li', null, [hitButton(hit.reg)]); })),
        hits.length > HITS_MAX ? h('p', { class: 'hint', text: (hits.length - HITS_MAX) + ' more: type more of the name.' }) : null
      ];
    }
    var code = C.passOf(q);
    if (code) {
      lookUp(code);
      return otherPass(code);
    }
    return [
      h('p', { class: 'door-none', text: 'No one on the list matches "' + q + '".' }),
      h('p', { class: 'hint', text: 'Check the spelling, try the last four of the pass code, or add them as a walk-up.' })
    ];
  }

  function hitButton(r) {
    var bits = ['Pass …' + C.normCode(r.pass_code).slice(-4), inCount(r) + ' of ' + r.people.length + ' in'];
    if (unpaid(r)) bits.push('owes ' + dollars(r.total_cents));
    if (Q.list(dr.slug).some(function (it) { return it.r === r.id; })) bits.push('waiting to send');
    return h('button', { type: 'button', class: 'door-hit lk-row', 'data-k': 'hit:' + r.id, onclick: function () { openReg(r.id); } }, [
      h('b', { text: namesOf(r) }), h('span', { text: bits.join(' · ') })
    ]);
  }

  function openReg(id) {
    dr.openId = id;
    drawFound();
    var first = ui.found.querySelector('.door-card .lk-btn:not([disabled])');
    if (first) first.focus();
  }

  // The box clears and takes the focus for the next person; the sign-up just changed stays open under it.
  function clearBox() {
    ui.q.value = '';
    ui.clear.hidden = true;
    dr.query = '';
    dr.other = null;
  }
  function nextPerson(r) {
    clearBox();
    dr.openId = r ? r.id : null;
    drawFound();
    ui.q.focus();
  }

  function card(r) {
    var busy = !!dr.busy[r.id], waiting = queuedIds(r), out = notIn(r), owes = unpaid(r) && r.total_cents > 0;
    var waitingOut = out.filter(function (p) { return !waiting[p.id]; });
    var sub = ['Pass …' + C.normCode(r.pass_code).slice(-4), plural(r.people.length, 'person', 'people')];
    if (r.walk_up) sub.push('walk-up');
    var kids = [
      h('h2', { class: 'door-names', id: 'door-card-h', text: namesOf(r) }),
      h('p', { class: 'door-sub', text: sub.join(' · ') })
    ];
    // Step 25: the team's note on this sign-up, so the door sees it before checking anyone in. Never kept offline.
    if (r.team_note) kids.push(h('p', { class: 'door-note lk-note' }, [h('b', { text: 'Team note: ' }), r.team_note]));
    if (owes) kids.push(owesBox(r, busy, waitingOut));
    else if (r.payment_status === 'paid' || r.payment_status === 'comp' || r.payment_status === 'free') {
      kids.push(h('p', { class: 'door-paid', text: r.payment_status === 'paid' ? 'Paid' + (r.payment_method ? ' · ' + METHOD_WORD[r.payment_method] : '') : r.payment_status === 'comp' ? 'Comp: nothing to pay' : 'Free: nothing to pay' }));
    }
    if (!owes && waitingOut.length > 1) {
      kids.push(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48 door-all', 'data-k': 'all:' + r.id, disabled: busy,
        text: waitingOut.length === r.people.length ? 'Check in everyone (' + waitingOut.length + ')' : 'Check in the other ' + waitingOut.length,
        onclick: function () { checkIn(r, waitingOut.length === r.people.length ? null : ids(waitingOut)); } }));
    }
    kids.push(h('ul', { class: 'door-people' }, r.people.map(function (p) { return personRow(r, p, busy, waiting[p.id], owes); })));
    if (busy) kids.push(h('p', { class: 'reg-saving', text: 'Saving…' }));
    if (dr.errors[r.id]) kids.push(h('p', { class: 'msg-err', role: 'alert', text: dr.errors[r.id] }));
    return h('article', { class: 'door-card lk-raised' + (owes ? ' owes-card' : ''), 'aria-labelledby': 'door-card-h' }, kids);
  }

  function ids(people) { return people.map(function (p) { return p.id; }); }

  function personRow(r, p, busy, waiting, owes) {
    var stateLine, btn = null;
    if (p.checked_in_at) {
      stateLine = h('span', { class: 'door-in' }, D.inLine(p));
      btn = h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', 'data-k': 'undo:' + p.id, disabled: busy, text: 'Undo', 'aria-label': 'Undo check-in for ' + p.name,
        onclick: function () { undo(r, [p]); } });
    } else if (waiting) {
      stateLine = h('span', { class: 'door-waiting', text: 'Waiting to send' });
    } else {
      stateLine = h('span', { class: 'door-out', text: owes ? 'Not in · still owes' : 'Not checked in' });
      btn = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40 door-in-btn', 'data-k': 'in:' + p.id, disabled: busy, text: 'Check in',
        'aria-label': 'Check in ' + p.name + (owes ? ', still owes' : ''), onclick: function () { checkIn(r, [p.id]); } });
    }
    return h('li', { class: 'door-person' + (p.checked_in_at ? ' in' : '') + (waiting ? ' waiting' : '') }, [
      h('span', { class: 'door-who' }, [h('b', { text: p.name }), h('small', { text: DIV_WORD[p.division] || p.division })]),
      stateLine,
      btn
    ]);
  }

  // An unpaid sign-up: what it owes, "Paid, check in" with the method in one tap (cash first: a
  // queue is waiting, and Undo is beside it), and "Check in, still owes". With everyone in, marking it paid is held.
  function owesBox(r, busy, out) {
    var lead = out.length ? 'Paid, check in' : 'Mark paid';
    return h('div', { class: 'owes door-owes', role: 'group', 'aria-label': 'Owes ' + dollars(r.total_cents) }, [
      h('p', { class: 'owes-h' }, [h('b', { class: 'lk-count owes-n', text: 'Owes ' + dollars(r.total_cents) }), h('span', { text: 'not paid yet' })]),
      h('p', { class: 'owes-lbl', text: lead + (out.length ? ': how did they pay?' : ': press and hold how they paid') }),
      h('div', { class: 'methods door-methods' }, METHODS.map(function (m) {
        var b = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', 'data-k': 'pay:' + m[0], disabled: busy, text: m[1], 'aria-label': lead + ', paid by ' + m[1],
          onclick: out.length ? function () { payIn(r, m[0]); } : null });
        return out.length ? b : D.hold(b, function () { return D.paidWords(r.total_cents, m[1]); }, function () { payIn(r, m[0]); });
      })),
      out.length ? h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48 still-owes', 'data-k': 'owes-in:' + r.id, disabled: busy,
        text: out.length < r.people.length ? 'Check in the rest, still owes' : 'Check in, still owes',
        onclick: function () { checkIn(r, out.length === r.people.length ? null : ids(out)); } }) : null
    ]);
  }

  // ---------------------------------------------------------------- changes
  // The server answered but could not take it now (or no answer came): a check-in waits for the signal.
  function transient(res) { return !res || res.status === 0 || res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504; }

  function begin(mine, r) {
    mine.busy[r.id] = true;
    mine.sending++;
    mine.gen++; // a reload already on its way would draw the sign-up as it was before this change
    delete mine.errors[r.id];
    drawFound();
  }
  function end(mine, r) {
    delete mine.busy[r.id];
    mine.sending--;
    if (dr !== mine) return false;
    if (state.screen === 'door') { drawTop(); drawWait(); drawFound(); }
    if (!mine.sending && mine.again) { mine.again = false; load(false); }
    return true;
  }

  // Check in these people (null: everyone on the sign-up not yet in). Without a signal it waits in the queue.
  function checkIn(r, which) {
    var mine = dr;
    if (mine.busy[r.id]) return;
    var people = which ? r.people.filter(function (p) { return which.indexOf(p.id) >= 0; }) : notIn(r);
    var who = listNames(people.map(function (p) { return p.name; }));
    var item = { k: A.newId(), s: mine.slug, r: r.id, e: which };
    if (!online()) {
      Q.add(item);
      say('No signal: ' + who + ' will be checked in when it is back.');
      drawWait();
      return nextPerson(r);
    }
    begin(mine, r);
    nextPerson(r);
    A.checkin(r.id, which, true).then(function (res) {
      if (res.ok && res.data) {
        apply(mine, res.data);
        if (dr === mine) say(res.data.changed ? who + ' checked in.' : 'Already checked in: ' + who + '.', res.data.changed ? undoer(mine, r.id, people) : null);
      } else if (handled(res)) {
        // the sign-in screen takes over
      } else if (transient(res)) {
        Q.add(item);
        if (dr === mine) say('No answer: ' + who + ' will be checked in when the signal is back.');
      } else if (dr === mine) {
        mine.errors[r.id] = 'Not checked in. ' + (A.errorOf(res).message || 'Something went wrong.') + ' Press Check in to try again.';
        sayBad(mine.errors[r.id]);
      }
      end(mine, r);
    });
  }

  // The toast's Undo: the check-in just made, for those people, on the sign-up as it is now.
  function undoer(mine, id, people) {
    return function () {
      if (dr !== mine) return;
      var r = regs().filter(function (x) { return x.id === id; })[0];
      if (r) undo(r, people);
    };
  }

  // Undo the check-in of these people (one, from their row; or those the toast's Undo is for).
  function undo(r, people) {
    var mine = dr;
    if (mine.busy[r.id]) return;
    if (!online()) { sayBad('No signal: Undo needs one. Try again when it is back.'); return; }
    var who = listNames(people.map(function (p) { return p.name; }));
    begin(mine, r);
    A.checkin(r.id, ids(people), false).then(function (res) {
      if (res.ok && res.data) {
        apply(mine, res.data);
        if (dr === mine) say(res.data.changed ? 'Check-in undone for ' + who + '.' : who + (people.length > 1 ? ' were' : ' was') + ' not checked in. Nothing changed.');
      } else if (!handled(res) && dr === mine) {
        mine.errors[r.id] = res.status === 0
          ? 'Not confirmed: no answer came, so the Undo may not have been saved. Try again when there is a signal.'
          : 'Not undone. ' + (A.errorOf(res).message || 'Something went wrong.');
        sayBad(mine.errors[r.id]);
      }
      end(mine, r);
    });
  }

  // "Paid, check in": the payment first, then everyone not yet in. A payment never waits in the queue: without a
  // signal it is not sent, and the screen says to try again. A check-in that cannot go after a saved payment waits.
  function payIn(r, method) {
    var mine = dr;
    if (mine.busy[r.id]) return;
    var word = METHOD_WORD[method];
    if (!online()) {
      mine.errors[r.id] = 'No signal: try Paid, check in again when there is signal. Nothing was saved.';
      sayBad(mine.errors[r.id]);
      return drawFound();
    }
    var out = notIn(r), who = listNames(out.map(function (p) { return p.name; }));
    begin(mine, r);
    A.setPayment(r.id, 'paid', method, '').then(function (res) {
      if (!res.ok || !res.data) {
        if (!handled(res) && dr === mine) {
          mine.errors[r.id] = res.status === 0
            ? 'Not confirmed: no answer came, so the payment may not have been saved. Try Paid, check in again when there is signal.'
            : 'Not saved. ' + (A.errorOf(res).message || 'Something went wrong.');
          sayBad(mine.errors[r.id]);
        }
        return end(mine, r);
      }
      apply(mine, res.data);
      if (!out.length) {
        if (dr === mine) { say('Marked paid by ' + word + '.'); nextPerson(r); }
        return end(mine, r);
      }
      var item = { k: A.newId(), s: mine.slug, r: r.id, e: null };
      A.checkin(r.id, null, true).then(function (res2) {
        if (res2.ok && res2.data) {
          apply(mine, res2.data);
          if (dr === mine) say('Paid by ' + word + '. ' + who + ' checked in.', undoer(mine, r.id, out));
        } else if (handled(res2)) {
          // the sign-in screen takes over
        } else if (transient(res2)) {
          Q.add(item);
          if (dr === mine) say('Paid by ' + word + '. The check-in is waiting to send.');
        } else if (dr === mine) {
          mine.errors[r.id] = 'Marked paid by ' + word + ', but the check-in was not saved: ' + (A.errorOf(res2).message || 'something went wrong') + '. Press Check in to try again.';
          sayBad(mine.errors[r.id]);
        }
        if (dr === mine && !mine.errors[r.id]) nextPerson(r);
        end(mine, r);
      });
    });
  }

  // ---------------------------------------------------------------- the queue, sent
  // One at a time, oldest first. Each goes when the server confirms it, or refuses it for good (a removed sign-up);
  // no answer, or a server that cannot take it now, leaves it and the ones after it for the next try.
  function flush() {
    drawWait();
    if (dr.flushing || !state.me || !online()) return;
    var items = Q.list();
    if (!items.length) return;
    var mine = dr, names = [], refused = 0;
    mine.flushing = true;
    drawWait();
    (function next(i) {
      if (i >= items.length || !state.me) return done();
      var it = items[i];
      A.checkin(it.r, it.e, true).then(function (res) {
        if (res.ok && res.data) {
          Q.drop(it.k);
          if (dr === mine && it.s === mine.slug) {
            var r = regById(it.r);
            if (r) r.people.forEach(function (p) { if (!it.e || it.e.indexOf(p.id) >= 0) { if (!p.checked_in_at) names.push(p.name); } });
            apply(mine, res.data);
          }
          return next(i + 1);
        }
        if (handled(res) || transient(res) || res.status >= 500) return done();
        Q.drop(it.k);
        refused++;
        next(i + 1);
      });
    })(0);
    function done() {
      mine.flushing = false;
      if (dr !== mine) return;
      if (refused) sayBad(plural(refused, 'check-in', 'check-ins') + ' waiting to send could not be saved. Find the person and check them in again.');
      else if (names.length) say('Sent: ' + listNames(names) + ' checked in.');
      if (state.screen === 'door') { drawTop(); drawWait(); drawFound(); }
      if (mine.again) { mine.again = false; load(false); }
    }
  }

  // ---------------------------------------------------------------- a pass code from another event, or none
  function lookUp(code) {
    var mine = dr;
    if (mine.looked[code]) return;
    mine.looked[code] = 'asking';
    A.passEvent(code).then(function (res) {
      if (dr !== mine) return;
      if (res.ok && res.data && res.data.event) mine.looked[code] = res.data.event;
      else if (res.status === 404) mine.looked[code] = 'none';
      else { delete mine.looked[code]; mine.lookFailed = code; }
      if (res.ok && res.data && res.data.event && res.data.event.slug === mine.slug) {
        // on this event's list, added since it was read: read it again and open it
        mine.pendingCode = code;
        load(false);
        return;
      }
      if (state.screen === 'door' && (C.passOf(dr.query) === code || dr.other === code)) drawFound();
    });
  }

  function otherPass(code) {
    var got = dr.looked[code];
    if (got && typeof got === 'object' && got.slug !== dr.slug) {
      return [h('p', { class: 'door-none', role: 'alert' }, ['This pass is for the ' + got.name + '. ',
        h('a', { href: '#event/' + got.slug + '/door', text: 'Open its door screen' })])];
    }
    if (got && typeof got === 'object') return [h('p', { class: 'hint', text: 'This pass is for this event: reading the list again…' })];
    if (got === 'none') return [h('p', { class: 'door-none', role: 'alert', text: 'No sign-up has this pass code.' })];
    if (dr.lookFailed === code && !got) {
      return [h('p', { class: 'door-none', text: 'This pass code is not on this event\'s list, and it could not be looked up: no answer came.' }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-k': 'look', text: 'Try again', onclick: function () { dr.lookFailed = null; lookUp(code); drawFound(); } })];
    }
    return [h('p', { class: 'hint', text: 'Looking up this pass code…' })];
  }

  // A pass code read by the camera (or typed whole): its sign-up on this list opens, as if found by the box.
  function found(code) {
    var r = regs().filter(function (x) { return x.pass_code === code; })[0];
    if (r) {
      clearBox();
      say('Pass found: ' + namesOf(r) + '.');
      return openReg(r.id);
    }
    clearBox();
    dr.other = code;
    ui.q.value = code;
    dr.query = code;
    drawFound();
    ui.q.focus();
  }

  // ---------------------------------------------------------------- the camera
  // BarcodeDetector where the browser has it with QR codes; elsewhere the vendored decoder (vendor/qr/, the qr
  // package's decoder and its licence), loaded the first time Scan is pressed. Frames are read a few times a second
  // until one holds a pass code of this site's shape. The camera stops when a sign-up opens, the screen is left,
  // the phone is put away, or Stop is pressed.
  var DPL = (function () {
    var meta = document.querySelector('meta[name="sc-dpl"]'), id = meta && meta.getAttribute('content');
    return id && /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : null;
  })();
  var DECODER = '/admin/vendor/qr/decode.js' + (DPL ? '?dpl=' + DPL : '');
  var decoder = null;

  function reader() {
    function vendored() {
      if (!decoder) decoder = import(DECODER).then(function (m) { return m.decodeQR; }, function (err) { decoder = null; throw err; });
      return decoder.then(function (decodeQR) {
        var canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
        return function (video) {
          var w = video.videoWidth, hgt = video.videoHeight;
          if (!w || !hgt) return Promise.resolve([]);
          var scale = Math.min(1, 720 / Math.max(w, hgt));
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(hgt * scale);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          try { return Promise.resolve([decodeQR({ width: img.width, height: img.height, data: img.data })]); } catch (x) { return Promise.resolve([]); }
        };
      });
    }
    if (window.BarcodeDetector && window.BarcodeDetector.getSupportedFormats) {
      return window.BarcodeDetector.getSupportedFormats().then(function (formats) {
        if (formats.indexOf('qr_code') < 0) return vendored();
        var det = new window.BarcodeDetector({ formats: ['qr_code'] });
        return function (video) {
          return det.detect(video).then(function (codes) { return codes.map(function (c) { return c.rawValue; }); }, function () { return []; });
        };
      }, vendored);
    }
    return vendored();
  }

  function noCamera(text) {
    stopScan();
    sayBad(text + ' Type the name or the last four of the pass code instead.');
    ui.q.focus();
  }

  function startScan() {
    if (dr.scan) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return noCamera('This browser cannot use the camera here.');
    var video = h('video', { class: 'door-video', autoplay: true, muted: true, playsinline: true, 'aria-label': 'What the camera sees' });
    video.muted = true;
    var line = h('p', { class: 'door-scan-l lk-viewer-l', role: 'status', text: 'Starting the camera…' });
    var sc = dr.scan = { video: video, stream: null, timer: 0, line: line, stopped: false };
    ui.scanBtn.hidden = true;
    ui.scan.textContent = '';
    // Step 33: the camera fills the screen, dark in every set, the pass held in a glass frame; Close is a glass circle.
    // It holds the focus while it is open, and Escape closes it as Close does.
    var close = h('button', { type: 'button', class: 'lk-icon door-scan-x', 'aria-label': 'Close the camera', 'data-k': 'stop', onclick: function () { stopScan(); ui.q.focus(); } },
      [h('span', { 'aria-hidden': 'true', text: '✕' })]);
    ui.scan.appendChild(h('div', { class: 'door-scan lk-viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Scan a pass', onkeydown: function (e) {
      if (e.key === 'Escape') { e.preventDefault(); stopScan(); ui.q.focus(); } else if (e.key === 'Tab') { e.preventDefault(); close.focus(); }
    } }, [
      close,
      h('div', { class: 'door-frame' }, [video]),
      line
    ]));
    close.focus();
    say('');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(function (stream) {
      if (sc.stopped || dr.scan !== sc) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      sc.stream = stream;
      video.srcObject = stream;
      var played = video.play();
      if (played && played.catch) played.catch(function () {});
      line.textContent = 'Hold the pass\'s QR code in the frame.';
      return reader().then(function (read) {
        if (sc.stopped) return;
        var told = false;
        (function frame() {
          if (sc.stopped) return;
          read(video).then(function (texts) {
            if (sc.stopped) return;
            for (var i = 0; i < texts.length; i++) {
              var code = C.passOf(texts[i]);
              if (code) { stopScan(); return found(code); }
            }
            if (texts.length && !told) { told = true; line.textContent = 'That QR code is not a Sunset Circuit pass. Hold the pass\'s code in the frame.'; }
            sc.timer = setTimeout(frame, 200);
          });
        })();
      }, function () {
        if (!sc.stopped) noCamera('The pass reader could not load. Check the connection.');
      });
    }, function (err) {
      if (sc.stopped) return;
      var name = err && err.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') noCamera('The camera was not allowed, so the pass cannot be scanned.');
      else if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') noCamera('No camera was found on this phone.');
      else noCamera('The camera could not start.');
    });
  }

  function stopScan() {
    var sc = dr.scan;
    if (!sc) return;
    sc.stopped = true;
    clearTimeout(sc.timer);
    if (sc.stream) sc.stream.getTracks().forEach(function (t) { t.stop(); });
    sc.video.srcObject = null;
    dr.scan = null;
    if (ui.scan) ui.scan.textContent = '';
    if (ui.scanBtn) ui.scanBtn.hidden = false;
  }

  // ---------------------------------------------------------------- walk-ups (portal-walkup.js)
  function setView(view) {
    dr.view = view;
    ui.findPart.hidden = view !== 'find';
    ui.walk.hidden = view !== 'walkup';
  }

  function openWalkUp() {
    stopScan();
    setView('walkup');
    say('');
    var mine = dr;
    walkUp(ui.walk, {
      slug: mine.slug,
      done: function (d) {
        if (dr !== mine) return;
        apply(mine, d);
        setView('find');
        var r = d.registration;
        var bits = ['Walk-up added: ' + (r ? namesOf(r) : 'the sign-up') + '.'];
        if (r && inCount(r)) bits.push(r.people.length === inCount(r) ? 'Checked in.' : inCount(r) + ' checked in.');
        if (d.email === 'sent') bits.push('Pass emailed.');
        else if (d.email === 'skipped') bits.push('The pass email was skipped here.');
        else if (d.email === 'failed') bits.push('The pass email did not go: send it again from Sign-ups.');
        say(bits.join(' '));
        draw();
        nextPerson(r);
      },
      cancel: function () {
        if (dr !== mine) return;
        setView('find');
        draw();
        ui.q.focus();
      }
    });
  }

  // ---------------------------------------------------------------- wiring
  build();
  window.addEventListener('online', function () { if (state.screen === 'door') flush(); });
  window.addEventListener('offline', function () { if (state.screen === 'door') drawWait(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopScan();
    else if (state.screen === 'door') tick();
  });
  P.add({ openDoor: openDoor, stopDoor: stopDoor, clearDoor: clearDoor });
})();
