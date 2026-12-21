/* Messages, step 26 (owners and staff): Reply by email and the thread, Hand to… and Take it, a booking request's stage
   (New, Talking, Booked with its day, time and price, Not booked), and Bookings (#bookings, under the events).

   Adds to SCPORTAL: decorateMessage (portal-team.js calls it on each message it draws), replyPanel and threadOf (the
   Volunteers part uses them), loadBookings, applyMessage. Takes from SCPORTAL: what portal.js adds, as listed below;
   messageItem (portal-team.js).

   A classic script, after portal.js and before admin.js. Every call to the server goes through window.SCADMIN
   (api.js), and everything the server sends goes on the page as text, never as HTML. Nothing typed is kept anywhere
   but this page. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, h = D.h, when = D.when, day = D.day, clock = D.clock, dollars = D.dollars, plural = D.plural, lower = D.lower;
  var state = P.state, bound = P.bound, messageFor = P.messageFor, status = P.status, note = P.note, loading = P.loading,
    loaded = P.loaded, handled = P.handled, failed = P.failed, busy = P.busy, setNewCount = P.setNewCount,
    reasonText = P.reasonText;
  var messageItem = P.late('messageItem');

  var MSG_STATUS = { 'new': 'New', read: 'Read', done: 'Done' };
  var STAGES = [['new', 'New'], ['talking', 'Talking'], ['booked', 'Booked'], ['not_booked', 'Not booked']];
  var STAGE_WORD = { 'new': 'New', talking: 'Talking', booked: 'Booked', not_booked: 'Not booked' };
  var VOL_WORD = { offered: 'Offered', confirmed: 'Confirmed', not_needed: 'Not needed' };
  var EMAIL_WORD = { sent: 'Sent', queued: 'Sending', skipped: 'Not sent', failed: 'Failed' };
  var NY = 'America/New_York';
  var fmtTime = D.fmtClock;
  var fmtYmd = new Intl.DateTimeFormat('en-CA', { timeZone: NY, year: 'numeric', month: '2-digit', day: '2-digit' });

  // "12:04 PM" today, "Dec 9, 12:04 PM" on another day (New York time).
  function short(iso) {
    var d = new Date(String(iso || '').replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
    if (isNaN(d.getTime())) return '';
    return fmtYmd.format(d) === fmtYmd.format(new Date()) ? fmtTime.format(d) : when(iso);
  }

  function handedLine(a) {
    if (!a || !a.to) return '';
    if (a.by && a.by.id === a.to.id) return 'Taken by ' + a.to.name + ', ' + short(a.at);
    return 'Handed to ' + a.to.name + (a.by ? ' by ' + a.by.name : '') + ', ' + short(a.at);
  }

  // "Sat, Mar 6, 2027 · 4:00 PM to 5:00 PM · $350.00"
  function bookedLine(b) {
    if (!b) return '';
    return [day(b.day), clock(b.start) + ' to ' + clock(b.end), b.price_cents != null ? dollars(b.price_cents) : null].filter(Boolean).join(' · ');
  }

  function emailLine(e) {
    if (!e || !e.status) return '';
    var w = EMAIL_WORD[e.status] || e.status;
    return e.reason && e.status !== 'sent' ? w + ': ' + lower(reasonText(e.reason)) : w;
  }

  // ---------------------------------------------------------------- the teammates, for Hand to
  var team = null, teamFor = null;
  function teammates() {
    var me = state.me && state.me.id;
    if (team && teamFor === me) return Promise.resolve(team);
    return A.teammates().then(function (res) {
      if (!res.ok || !res.data) return Promise.reject(res);
      team = res.data.team || [];
      teamFor = me;
      return team;
    });
  }

  // A message's new state from the server, on every copy drawn of it, and the new-messages count.
  var drawn = {};
  function applyMessage(next) {
    if (!next || !next.id) return;
    (drawn[next.id] || []).forEach(function (item) { item.apply(next); });
  }

  // ---------------------------------------------------------------- the thread
  // The visitor's message first, then each reply with who sent it, when, and how its email went.
  function threadOf(m, textEl) {
    if (!m.replies || !m.replies.length) return null;
    var first = h('li', { class: 'th-in' }, [
      h('p', { class: 'th-h' }, [h('b', { text: m.name || '(no name)' }), ' · ', h('time', { datetime: m.received_at, text: when(m.received_at) })]),
      textEl || h('p', { class: 'msg-text', text: m.text || '(No message written.)' })
    ]);
    return h('ol', { class: 'thread', 'aria-label': 'The thread' }, [first].concat(m.replies.map(function (y) {
      return h('li', { class: 'th-out' }, [
        h('p', { class: 'th-h' }, [
          h('b', { text: 'Reply' + (y.by ? ' from ' + y.by.name : '') }), ' · ', h('time', { datetime: y.at, text: when(y.at) }),
          y.email && y.email.status ? h('span', { class: 'tag rs-' + y.email.status, text: emailLine(y.email) }) : null
        ]),
        h('p', { class: 'mail-hd' }, [h('span', { text: 'Subject: ' }), y.subject]),
        h('p', { class: 'msg-text', text: y.body })
      ]);
    })));
  }

  // ---------------------------------------------------------------- Reply
  // The reply form for one message: a subject that starts as the server suggests, the words, Send and Cancel.
  //   done(message): after the server answered with the message as it is now
  function replyPanel(m, done, cancel) {
    var requestId = A.newId();
    var sid = 'rp-s-' + m.id, bid = 'rp-b-' + m.id, nid = 'rp-n-' + m.id;
    var subject = h('input', { id: sid, type: 'text', maxlength: '120', autocomplete: 'off', value: (m.reply && m.reply.subject) || '' });
    var count = h('p', { class: 'hint', id: nid });
    var text = h('textarea', { id: bid, rows: '6', maxlength: '5000', 'aria-describedby': nid, oninput: counted });
    var err = h('p', { class: 'msg-err', role: 'alert', hidden: true });
    var send = h('button', { type: 'submit', class: 'lk-btn lk-ink lk-40', text: 'Send reply' });
    function counted() {
      count.textContent = text.value.length.toLocaleString('en-US') + ' of 5,000 characters. Plain text: line breaks are kept, and a web address ' +
        'starting with https:// becomes a link. It is signed with your name.';
    }
    function fail(t) { err.textContent = t; err.hidden = !t; }
    counted();
    var form = h('form', { class: 'pt-form reply', novalidate: true, 'aria-label': 'Reply to ' + (m.name || 'this message'), onsubmit: function (e) {
      e.preventDefault();
      var s = subject.value.trim(), b = text.value.trim();
      if (!s) { fail('Write a subject.'); return subject.focus(); }
      if (!b) { fail('Write the reply.'); return text.focus(); }
      fail('');
      busy(send, true);
      status('Sending the reply…');
      A.replyMessage(m.id, requestId, s, text.value).then(function (res) {
        busy(send, false);
        if (!res.ok || !res.data) {
          if (handled(res)) return status('');
          // No answer: the same press again is a replay, never a second email.
          var t = res.status === 0 ? 'The portal could not be reached, so the reply may or may not have gone. Press Send reply again: it never goes twice.' : messageFor(res);
          fail(t);
          return status(t);
        }
        requestId = A.newId();
        var d = res.data;
        if (d.status === 'sent') note('Reply sent to ' + m.email + '.');
        else if (d.status) status('The reply is saved, but the email was not sent: ' + lower(reasonText(d.reason)) + '.');
        else note('Reply saved.');
        done(d.message);
      });
    } }, [
      h('h3', { class: 'reply-h', text: 'Reply by email' }),
      h('p', { class: 'hint', text: 'To ' + m.email + ' only, from the team’s address. Their answer comes back to the team inbox.' }),
      h('div', { class: 'fld' }, [h('label', { for: sid, text: 'Subject' }), subject]),
      h('div', { class: 'fld' }, [h('label', { for: bid, text: 'Reply' }), text, count]),
      err,
      h('div', { class: 'row msg-acts' }, [send, h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Cancel', onclick: function () { cancel(); } })])
    ]);
    form.focusFirst = function () { text.focus(); };
    return form;
  }

  // ---------------------------------------------------------------- Hand to…
  function handPanel(m, done, cancel) {
    var id = 'ho-' + m.id;
    var pick = h('select', { id: id }, [h('option', { value: '', text: 'Nobody' })]);
    var go = h('button', { type: 'submit', class: 'lk-btn lk-ink lk-40', text: 'Hand over' });
    var form = h('form', { class: 'pt-form hand', novalidate: true, 'aria-label': 'Hand ' + (m.name ? m.name + '’s message' : 'this message') + ' to a teammate', onsubmit: function (e) {
      e.preventDefault();
      assign(m, pick.value || null, go, done);
    } }, [
      h('div', { class: 'fld' }, [h('label', { for: id, text: 'Hand to' }), pick]),
      h('p', { class: 'hint', text: 'The message says who has it. Nobody is emailed.' }),
      h('div', { class: 'row msg-acts' }, [go, h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Cancel', onclick: function () { cancel(); } })])
    ]);
    busy(go, true);
    teammates().then(function (list) {
      list.forEach(function (p) {
        var o = h('option', { value: p.id, text: p.name + (state.me && p.id === state.me.id ? ' (you)' : '') });
        if (m.assigned && m.assigned.to && m.assigned.to.id === p.id) o.selected = true;
        pick.appendChild(o);
      });
      busy(go, false);
    }, function (res) { busy(go, false); failed(res); });
    form.focusFirst = function () { pick.focus(); };
    return form;
  }

  function assign(m, to, btn, done) {
    busy(btn, true);
    A.assignMessage(m.id, to).then(function (res) {
      busy(btn, false);
      if (!res.ok || !res.data) return failed(res);
      var a = res.data.message && res.data.message.assigned;
      note(!a ? 'Handed to nobody.' : a.to.id === (state.me && state.me.id) ? 'It’s yours.' : 'Handed to ' + a.to.name + '.');
      done(res.data.message);
    });
  }

  // ---------------------------------------------------------------- a booking's stage
  function stageBox(m, done) {
    var name = 'stg-' + m.id, cur = m.stage || 'new';
    var dayId = 'bk-d-' + m.id, startId = 'bk-t-' + m.id, priceId = 'bk-p-' + m.id;
    var b = m.booked || {};
    var dayIn = h('input', { id: dayId, type: 'date', value: b.day || (m.details && typeof m.details.date === 'string' ? m.details.date : '') });
    var startIn = h('input', { id: startId, type: 'time', step: '60', value: b.start || '' });
    var priceIn = h('input', { id: priceId, type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'Optional', value: b.price_cents != null ? (b.price_cents / 100).toFixed(2) : '' });
    var save = h('button', { type: 'submit', class: 'lk-btn lk-ink lk-40', text: m.stage === 'booked' ? 'Save the booking' : 'Book it' });
    var err = h('p', { class: 'msg-err', role: 'alert', hidden: true });
    var form = h('form', { class: 'pt-form booked-form', novalidate: true, hidden: cur !== 'booked', onsubmit: function (e) {
      e.preventDefault();
      if (!dayIn.value) { err.textContent = 'Choose the day it is booked for.'; err.hidden = false; return dayIn.focus(); }
      if (!startIn.value) { err.textContent = 'Choose the start time. It lasts an hour.'; err.hidden = false; return startIn.focus(); }
      err.hidden = true;
      move('booked', save, dayIn.value, startIn.value.slice(0, 5), priceIn.value.trim());
    } }, [
      h('div', { class: 'bk-grid' }, [
        h('div', { class: 'fld' }, [h('label', { for: dayId, text: 'Day' }), dayIn]),
        h('div', { class: 'fld' }, [h('label', { for: startId, text: 'Start time' }), startIn]),
        h('div', { class: 'fld' }, [h('label', { for: priceId, text: 'Price in dollars' }), priceIn])
      ]),
      h('p', { class: 'hint', text: 'It lasts an hour: the end is worked out. The price is optional.' }),
      err,
      h('div', { class: 'row msg-acts' }, [save])
    ]);
    function move(to, el, d, t, p) {
      busy(el, true);
      A.stageMessage(m.id, to, d, t, p).then(function (res) {
        busy(el, false);
        if (!res.ok || !res.data) {
          var e = A.errorOf(res);
          if (to === 'booked' && !handled(res)) { err.textContent = messageFor(res); err.hidden = false; }
          failed(res);
          if (e.field && form[e.field]) form[e.field].focus();
          return;
        }
        note(to === 'booked' ? 'Booked: ' + bookedLine(res.data.message.booked) + '.' : 'Moved to ' + STAGE_WORD[to] + '.');
        done(res.data.message);
      });
    }
    var seg = h('div', { class: 'lk-seg lk-40 stages' }, STAGES.map(function (s) {
      return h('label', null, [h('input', { type: 'radio', name: name, value: s[0], checked: cur === s[0], onchange: function (e) {
        form.hidden = s[0] !== 'booked';
        if (s[0] === 'booked') { if (!dayIn.value) dayIn.focus(); else startIn.focus(); return; }
        move(s[0], e.currentTarget);
      } }), s[1]]);
    }));
    return h('fieldset', { class: 'fld stage-box' }, [h('legend', { class: 'lbl', text: 'Stage' }), seg, form]);
  }

  // ---------------------------------------------------------------- one message, step 26's parts
  // Called by portal-team.js's messageItem with the item it drew: adds who it is handed to, a booking's stage, the
  // thread, Reply, Take it and Hand to….
  function decorateMessage(li, m) {
    var summary = $('summary', li), body = $('.msg-body', li), acts = $('.msg-acts', body);
    // Before migration 0016 a message has none of the extras: nothing to add.
    if (!summary || !body || !acts || !('replies' in m)) return;
    var text = $('.msg-text', body);
    var lines = h('span', { class: 'msg-x' });
    summary.appendChild(lines);
    var thread = h('div', { class: 'msg-thread' });
    body.insertBefore(thread, body.firstChild);
    var stage = h('div', { class: 'msg-stage' });
    var more = h('div', { class: 'row msg-acts msg-more' });
    var panel = h('div', { class: 'msg-panel' });
    acts.parentNode.insertBefore(stage, acts);
    acts.parentNode.insertBefore(more, acts.nextSibling);
    more.parentNode.insertBefore(panel, more.nextSibling);
    var open = '';

    function draw() {
      lines.textContent = '';
      if (m.kind === 'booking') lines.appendChild(h('span', { class: 'msg-hand' }, [h('span', { class: 'lk-status sg-' + (m.stage || 'new'), text: STAGE_WORD[m.stage || 'new'] }), m.booked ? ' ' + bookedLine(m.booked) : '']));
      if (m.kind === 'volunteer') lines.appendChild(h('span', { class: 'msg-hand' }, [h('span', { class: 'lk-status vs-' + (m.volunteer_state || 'offered'), text: VOL_WORD[m.volunteer_state || 'offered'] }), m.role && m.role.name ? ' ' + m.role.name : '']));
      if (m.assigned) lines.appendChild(h('span', { class: 'msg-hand', text: handedLine(m.assigned) }));
      if (m.replies.length) lines.appendChild(h('span', { class: 'msg-hand', text: plural(m.replies.length, 'reply', 'replies') }));
      thread.textContent = '';
      var t = threadOf(m, text);
      if (t) thread.appendChild(t);
      else if (text && text.parentNode !== body) body.insertBefore(text, thread.nextSibling);
      stage.textContent = '';
      if (m.kind === 'booking') stage.appendChild(stageBox(m, apply));
      more.textContent = '';
      if (m.reply && m.reply.can) more.appendChild(h('button', { type: 'button', class: 'lk-btn lk-sun lk-40', text: 'Reply', 'aria-expanded': open === 'reply' ? 'true' : 'false', onclick: function () { toggle('reply'); } }));
      var mine = m.assigned && state.me && m.assigned.to.id === state.me.id;
      if (!mine) more.appendChild(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Take it', onclick: function (e) { assign(m, state.me.id, e.currentTarget, apply); } }));
      more.appendChild(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Hand to…', 'aria-expanded': open === 'hand' ? 'true' : 'false', onclick: function () { toggle('hand'); } }));
    }

    function toggle(what) {
      open = open === what ? '' : what;
      panel.textContent = '';
      var close = function () { open = ''; panel.textContent = ''; draw(); };
      if (open === 'reply') panel.appendChild(replyPanel(m, function (next) { open = ''; panel.textContent = ''; apply(next); }, close));
      if (open === 'hand') panel.appendChild(handPanel(m, function (next) { open = ''; panel.textContent = ''; apply(next); }, close));
      draw();
      if (panel.firstChild) panel.firstChild.focusFirst();
    }

    // The message as the server has it now: its status (replying reads it), handing, stage and thread.
    function apply(next) {
      if (!next) return;
      var from = m.status, was = P.isMine(m);
      Object.keys(next).forEach(function (k) { m[k] = next[k]; });
      if (from !== m.status) {
        li.className = 'msg st-' + m.status;
        var st = $('.msg-status', li);
        if (st) st.textContent = MSG_STATUS[m.status] || m.status;
        if (from === 'new') { setNewCount(state.newCount - 1); P.bumpNew(m.kind, -1); }
      }
      if (was !== P.isMine(m)) P.bumpMine(was ? -1 : 1);
      draw();
    }

    (drawn[m.id] = drawn[m.id] || []).push({ apply: apply });
    draw();
  }

  // ---------------------------------------------------------------- Bookings (#bookings)
  var bookingsGen = 0;
  function loadBookings() {
    var box = bound('bookings')[0], gen = ++bookingsGen;
    if (!box) return;
    loading();
    A.bookings().then(function (res) {
      if (state.screen !== 'bookings' || gen !== bookingsGen) return;
      if (!res.ok || !res.data) {
        failed(res);
        return;
      }
      loaded();
      drawn = {};
      var d = res.data;
      box.textContent = '';
      box.appendChild(h('h2', { class: 'sub', text: 'Coming up' }));
      if (!d.upcoming.length) box.appendChild(h('p', { class: 'hint', text: 'No bookings coming up. Move a booking request to Booked in Messages.' }));
      else box.appendChild(h('ul', { class: 'msgs' }, d.upcoming.map(function (m) { return messageItem(m); })));
      if (d.past.length) {
        box.appendChild(h('details', { class: 'bk-past' }, [
          h('summary', { text: 'Past bookings (' + d.past_count + ')' }),
          h('ul', { class: 'msgs' }, d.past.map(function (m) { return messageItem(m); })),
          d.past_count > d.past.length ? h('p', { class: 'hint', text: 'The latest ' + d.past.length + ' are shown.' }) : null
        ]));
      }
    });
  }

  P.add({ decorateMessage: decorateMessage, replyPanel: replyPanel, threadOf: threadOf, loadBookings: loadBookings,
    applyMessage: applyMessage, bookedLine: bookedLine, handedLine: handedLine, VOL_WORD: VOL_WORD });
})();
