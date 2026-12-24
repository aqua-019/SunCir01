/* Messages (#messages, owners and staff), with its filters from step 23, and the team (#team, owners).

   Adds to SCPORTAL: loadMessages, clearMessages, closeTemp, onCopy, loadTeam, onAdd. Takes from SCPORTAL: what
   portal.js adds, as listed below.

   A classic script, after portal.js and before admin.js (index.html loads them in order). Every call to the server
   goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, h = D.h, when = D.when, day = D.day, plural = D.plural, stop = D.stop, mailto = D.mailto, row = D.row,
    ask = D.ask;
  var state = P.state, bound = P.bound, setText = P.setText, setHidden = P.setHidden, messageFor = P.messageFor,
    status = P.status, note = P.note, loading = P.loading, loaded = P.loaded, handled = P.handled, failed = P.failed,
    busy = P.busy, showError = P.showError, setNewCount = P.setNewCount, refreshCounts = P.refreshCounts,
    answerRows = P.answerRows, partHref = P.partHref;

  // ---------------------------------------------------------------- messages
  var KIND_LABEL = { contact: 'Message', booking: 'Booking', volunteer: 'Volunteer', privacy: 'Privacy note', claim: 'Result claim' };
  // The claims on screen, by the result they are for, so Assign can mark the others on that result done too.
  var claimItems = [];
  var MSG_STATUS = { 'new': 'New', read: 'Read', done: 'Done' };

  // Step 23: the filters, each with its count: #messages/new, /bookings, /volunteers, /claims, /contact (the contact
  // form's, "Messages") and /all. #messages alone shows New when there are new ones, All when not. The server filters
  // (GET messages ?kind= and ?status=), so the paging is right. Before migration 0013 it cannot: the screen shows All,
  // with "Filters aren't ready yet." From step 26, Mine: the messages handed to you and not done (?mine=1), shown once
  // the counts have it (migration 0016).
  var FILTERS = [
    { id: 'new', label: 'New', ask: { status: 'new' }, count: function (c) { return c.all['new']; }, none: 'No new messages. What people send from the site shows here first.', to: ['See all messages', '#messages/all'] },
    { id: 'mine', label: 'Mine', ask: { mine: 1 }, count: function (c) { return c.mine ? c.mine.total : 0; }, none: 'Nothing is handed to you. A message you take, or are handed, shows here.', to: ['See new messages', '#messages/new'] },
    { id: 'bookings', label: 'Bookings', ask: { kind: 'booking' }, count: function (c) { return c.booking.total; }, none: 'No bookings yet. Requests from the site’s booking form show here.', to: ['See what is booked', '#bookings'] },
    { id: 'volunteers', label: 'Volunteers', ask: { kind: 'volunteer' }, count: function (c) { return c.volunteer.total; }, none: 'No volunteers yet. Offers from the site’s volunteer form show here.', to: ['See all messages', '#messages/all'] },
    { id: 'claims', label: 'Claims', ask: { kind: 'claim' }, count: function (c) { return c.claim.total; }, none: 'No result claims yet. When someone says a result is theirs, it shows here.', to: ['See all messages', '#messages/all'] },
    { id: 'contact', label: 'Messages', ask: { kind: 'contact' }, count: function (c) { return c.contact.total; }, none: 'No messages from the contact form yet. They show here with the email to answer.', to: ['See all messages', '#messages/all'] },
    { id: 'all', label: 'All', ask: null, count: function (c) { return c.all.total; }, none: 'No messages yet. Everything sent from the site’s forms shows here.', to: ['See Events', '#events'] }
  ];
  function filterOf(id) { return FILTERS.filter(function (f) { return f.id === id; })[0] || null; }
  // filter: the one showing; ready: false once the server said it cannot filter; open: a message to open once listed.
  var ms = { filter: 'all', implicit: false, ready: true, counts: null, gen: 0, open: null, pages: 0 };
  var OPEN_PAGES = 10;

  function drawFilters() {
    var nav = bound('ms-filters')[0];
    if (!nav) return;
    nav.textContent = '';
    nav.hidden = !ms.ready || !ms.counts;
    setHidden('ms-not-ready', ms.ready);
    if (nav.hidden) return;
    FILTERS.forEach(function (f) {
      var on = f.id === ms.filter;
      if (f.id === 'mine' && !ms.counts.mine && !on) return;
      nav.appendChild(h('a', { class: on ? 'on' : null, href: '#messages/' + f.id, 'aria-current': on ? 'true' : null }, [
        f.label, ' ', h('b', { class: 'num', text: String(f.count(ms.counts) || 0) })
      ]));
    });
  }
  // A message marked new or not new changes the New count.
  function bumpNew(kind, by) {
    if (!ms.counts) return;
    ms.counts.all['new'] = Math.max(0, ms.counts.all['new'] + by);
    if (ms.counts[kind]) ms.counts[kind]['new'] = Math.max(0, ms.counts[kind]['new'] + by);
    drawFilters();
  }
  // Step 26: one of yours handed on, taken, or marked done or not done.
  function bumpMine(by) {
    if (!ms.counts || !ms.counts.mine) return;
    ms.counts.mine.total = Math.max(0, ms.counts.mine.total + by);
    drawFilters();
  }
  function isMine(m) { return !!(m.assigned && m.assigned.to && state.me && m.assigned.to.id === state.me.id && m.status !== 'done'); }

  // Step 48: from 1100 px one message is open at a time, beside the list, and the list is as tall as it at least.
  var BESIDE = window.matchMedia ? window.matchMedia('(min-width: 1100px)') : { matches: false };
  var tall = window.ResizeObserver ? new ResizeObserver(function (all) {
    all.forEach(function (x) {
      var list = x.target.closest('[data-bind="messages"]');
      if (list) list.style.minHeight = x.target.offsetHeight ? x.target.offsetHeight + 'px' : '';
    });
  }) : null;
  function beside(e) {
    var det = e.target, list = det.closest('[data-bind="messages"]'), body = $('.msg-body', det);
    if (!list || det.parentNode.parentNode !== list || !tall) return;
    if (!det.open) { tall.unobserve(body); if (!$('details[open] .msg-side', list)) list.style.minHeight = ''; return; }
    tall.observe(body);
    if (BESIDE.matches) D.$all('.msg > details[open]', list).forEach(function (o) { if (o !== det) o.open = false; });
  }

  function messageItem(m) {
    var preview = (m.text || '').replace(/\s+/g, ' ').trim();
    if (m.claim) preview = [m.claim.challenge_name, m.claim.shown, m.event && m.event.name].filter(Boolean).join(' · ');
    if (!preview && m.event) preview = m.event.name;
    if (preview.length > 90) preview = preview.slice(0, 88) + '…';

    var statusEl = h('span', { class: 'msg-status lk-status', text: MSG_STATUS[m.status] || m.status });
    var acts = h('div', { class: 'row msg-acts' });
    var li = h('li', { class: 'msg st-' + m.status, 'data-msg': m.id });

    // A result claim: Assign names the result and closes the claim; Dismiss closes it and changes nothing else.
    function claimDone(to) {
      var from = m.status;
      m.status = to;
      li.className = 'msg st-' + to;
      statusEl.textContent = MSG_STATUS[to];
      if (from === 'new' && to !== 'new') { setNewCount(state.newCount - 1); bumpNew(m.kind, -1); }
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
        acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Assign to ' + (m.name || 'them'), onclick: function (e) { claimAct(e.currentTarget, true); } }));
        acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Dismiss', onclick: function (e) { claimAct(e.currentTarget, false); } }));
        return;
      }
      if (m.claim) return;
      [['read', 'Mark read'], ['done', 'Mark done'], ['new', 'Mark new']].forEach(function (pair) {
        if (pair[0] === m.status) return;
        acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-40 ' + (pair[0] === 'new' ? 'lk-clear' : 'lk-ledge'), text: pair[1], onclick: function (e) { setStatus(e.currentTarget, pair[0]); } }));
      });
    }
    function setStatus(btn, to) {
      busy(btn, true);
      A.setMessageStatus(m.id, to).then(function (res) {
        busy(btn, false);
        if (!res.ok) return failed(res);
        var from = m.status, was = isMine(m);
        m.status = to;
        li.className = 'msg st-' + to;
        statusEl.textContent = MSG_STATUS[to];
        if (from === 'new' && to !== 'new') { setNewCount(state.newCount - 1); bumpNew(m.kind, -1); }
        if (from !== 'new' && to === 'new') { setNewCount(state.newCount + 1); bumpNew(m.kind, 1); }
        if (was !== isMine(m)) bumpMine(was ? -1 : 1);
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
        h('span', { class: 'msg-top' }, [h('span', { class: 'lk-tag lk-22 k-' + m.kind, text: KIND_LABEL[m.kind] || m.kind }), statusEl, h('time', { datetime: m.received_at, text: when(m.received_at) })]),
        h('b', { class: 'msg-name', text: m.name || '(no name)' }),
        preview ? h('span', { class: 'msg-line', text: preview }) : null
      ]),
      // Step 48: on a computer the open message stands beside the list (msg-side, admin.css "widths").
      h('div', { class: 'msg-side' }, [h('div', { class: 'msg-body' }, [
        m.text ? h('p', { class: 'msg-text', text: m.text }) : null,
        // Step 15: the answers to the form's questions, as they were asked.
        m.answers && m.answers.length ? h('section', { class: 'reg-answers', 'aria-label': 'Answers' }, [h('h3', { class: 'ans-h', text: 'Answers' }), answerRows(m.answers)]) : null,
        h('dl', { class: 'kv' }, kv),
        acts
      ])])
    ]));
    li.firstChild.addEventListener('toggle', beside);
    if (P.decorateMessage) P.decorateMessage(li, m); // step 26 (portal-messages.js)
    return li;
  }

  // more: the next page of the filter showing. Otherwise to: { filter, open } from the address (#messages/<filter>/<id>),
  // or nothing (Refresh: the filter showing, from the top).
  function loadMessages(more, to) {
    var list = bound('messages')[0], moreBtn = $('[data-act="more-messages"]');
    if (!more) {
      list.textContent = ''; list.style.minHeight = ''; state.next = null; moreBtn.hidden = true; claimItems = [];
      if (to) {
        var f = filterOf(to.filter);
        ms.filter = f ? f.id : state.newCount > 0 ? 'new' : 'all';
        ms.implicit = !f;
        ms.open = to.open || null;
        ms.pages = 0;
      }
      if (!ms.ready) ms.filter = 'all';
      drawFilters();
    }
    var gen = ++ms.gen, shown = filterOf(ms.filter);
    loading();
    busy(moreBtn, true);
    A.messages(more ? state.next : null, shown.ask).then(function (res) {
      busy(moreBtn, false);
      if (state.screen !== 'messages' || gen !== ms.gen) return;
      if (!res.ok || !res.data) {
        // Before migration 0013: All, with the note.
        if (A.errorOf(res).code === 'filters_not_ready' && ms.filter !== 'all') {
          ms.ready = false;
          return loadMessages(false);
        }
        // Before migration 0016: Mine is not there yet. All, with the server's words.
        if (A.errorOf(res).code === 'not_ready' && ms.filter === 'mine') {
          ms.filter = 'all';
          failed(res);
          return loadMessages(false);
        }
        return failed(res);
      }
      loaded();
      var d = res.data;
      if (!more) {
        // #messages alone, before the count of new ones was known: New, once the answer says there are some.
        if (ms.implicit && ms.filter === 'all' && d.counts && d.counts.all['new'] > 0 && !ms.open) {
          ms.filter = 'new';
          ms.implicit = false;
          return loadMessages(false);
        }
        ms.counts = d.counts || null;
        if (!d.counts) ms.ready = false;
        drawFilters();
        if (d.counts) setNewCount(d.counts.all['new']);
      }
      d.messages.forEach(function (m) { list.appendChild(messageItem(m)); });
      if (!list.children.length) list.appendChild(D.empty(shown.none, shown.to, 'li'));
      state.next = d.next;
      moreBtn.hidden = !state.next;
      if (ms.open) openListed(list);
    });
    if (!more && state.emailOn == null) refreshCounts();
  }

  // #messages/<filter>/<id> (a search's message): opened once it is listed, reading older pages until it is.
  function openListed(list) {
    var el = list.querySelector('[data-msg="' + ms.open + '"]');
    if (!el && state.next && ++ms.pages < OPEN_PAGES) return loadMessages(true);
    ms.open = null;
    if (!el) return note('That message is not in this list any more.');
    var det = el.querySelector('details');
    if (det) det.open = true;
    el.scrollIntoView({ block: 'start' });
    var sum = el.querySelector('summary');
    if (sum) sum.focus({ preventScroll: true });
  }

  function clearMessages() {
    ms = { filter: 'all', implicit: false, ready: ms.ready, counts: null, gen: ms.gen + 1, open: null, pages: 0 };
    bound('ms-filters').forEach(function (el) { el.textContent = ''; el.hidden = true; });
    setHidden('ms-not-ready', true);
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

  // Runs one team change and shows its result. question ({ title, text, yes }) is asked first when given.
  function teamAction(btn, question, call, title) {
    if (question) return ask(Object.assign({ from: btn }, question), function () { teamAction(btn, null, call, title); });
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
      // Step 32: the role as an outline tag, whether they can sign in as a status chip with its word.
      h('span', { class: 'lk-tag lk-22', text: p.role === 'owner' ? 'Owner' : 'Staff' }),
      p.you ? h('span', { class: 'lk-tag lk-22', text: 'You' }) : null,
      h('span', { class: 'lk-status lk-22 ' + (p.active ? 'lk-ok' : 'lk-err'), text: p.active ? 'Active' : 'Deactivated' }),
      p.active && p.must_change_password ? h('span', { class: 'lk-status lk-sun lk-22', text: 'Temporary password' }) : null
    ];
    var acts = h('div', { class: 'row p-acts' });
    var item = { id: p.id, name: p.name, role: p.role, active: p.active };

    if (!p.you && p.active) {
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Reset password', onclick: function (e) {
        teamAction(e.currentTarget,
          { title: 'Give ' + p.name + ' a new temporary password?', text: 'Their current password stops working and every device they are signed in on is signed out.', yes: 'Reset password' },
          function () { return A.resetStaff(p.id); },
          function () { return 'Temporary password for ' + p.name; });
      } }));
      var toRole = p.role === 'owner' ? 'staff' : 'owner';
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: p.role === 'owner' ? 'Make staff' : 'Make owner', onclick: function (e) {
        teamAction(e.currentTarget,
          toRole === 'owner' ? { title: 'Make ' + p.name + ' an owner?', text: 'Owners can change the team.', yes: 'Make owner' }
            : { title: 'Make ' + p.name + ' staff?', text: 'They will no longer be able to change the team.', yes: 'Make staff' },
          function () { return A.updateStaff({ id: p.id, name: p.name, role: toRole, active: true }); });
      } }));
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40 p-off', text: 'Deactivate', onclick: function (e) {
        teamAction(e.currentTarget,
          { title: 'Deactivate ' + p.name + '?', text: 'They are signed out everywhere at once and cannot sign in until an owner re-activates them.', yes: 'Deactivate' },
          function () { return A.updateStaff({ id: p.id, name: p.name, role: p.role, active: false }); });
      } }));
    }
    if (!p.active) {
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Re-activate', onclick: function (e) {
        teamAction(e.currentTarget,
          { title: 'Re-activate ' + p.name + '?', text: 'They get a new temporary password.', yes: 'Re-activate' },
          function () { return A.updateStaff({ id: p.id, name: p.name, role: p.role, active: true }); },
          function () { return 'Temporary password for ' + p.name; });
      } }));
    }

    var nameInput = h('input', { class: 'lk-field', type: 'text', name: 'name', maxlength: '80', autocomplete: 'off', 'aria-label': 'Name for ' + p.name, value: p.name });
    var rename = h('details', { class: 'p-edit' }, [
      h('summary', { text: 'Change name' }),
      h('form', { class: 'row p-name', novalidate: true, onsubmit: function (e) {
        e.preventDefault();
        var name = nameInput.value.trim();
        if (!name) return status('Enter a name.');
        if (name === item.name) return;
        teamAction($('button', e.target), null, function () { return A.updateStaff({ id: item.id, name: name, role: item.role, active: item.active }); });
      } }, [nameInput, h('button', { type: 'submit', class: 'lk-btn lk-ledge lk-48', text: 'Save' })])
    ]);

    return h('li', { class: 'person' + (p.active ? '' : ' off') }, [
      h('div', { class: 'p-h' }, [h('b', { text: p.name })].concat(tags)),
      h('p', { class: 'p-email', text: p.email }),
      h('p', { class: 'hint p-seen', text: p.last_seen_at ? 'Last seen ' + when(p.last_seen_at) : 'Has not signed in yet' }),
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

  P.add({ loadMessages: loadMessages, clearMessages: clearMessages, closeTemp: closeTemp, onCopy: onCopy, loadTeam: loadTeam, onAdd: onAdd,
    messageItem: messageItem, bumpNew: bumpNew, bumpMine: bumpMine, isMine: isMine });
})();
