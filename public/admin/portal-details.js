/* An event's Details part (#event/<slug>/details: owners edit, staff read) and a new event (#new-event, owners). From
   step 25 an owner can make a new event from the one on screen: New event opens filled from it (SCSIGNUPS.copyEvent),
   all but its web address, date and status, and saves as a draft through POST event/create as any new event does.

   Adds to SCPORTAL: drawDetails, drawNewEvent. Takes from SCPORTAL: what portal.js adds, as listed below; from the
   other files, clearEvent, loadEvent, renderEvent (portal-event.js). Shares: ev (portal-event.js), nev (replaced
   here).

   A classic script, after portal.js and before admin.js (index.html loads them in order). Every call to the server
   goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, h = D.h, day = D.day, clock = D.clock, dollars = D.dollars, plural = D.plural, keepPlace = D.keepPlace,
    putBack = D.putBack, oneLine = D.oneLine, row = D.row, ask = D.ask;
  var state = P.state, bound = P.bound, status = P.status, note = P.note, handled = P.handled, failed = P.failed,
    busy = P.busy, STATUS_LABEL = P.STATUS_LABEL, partHref = P.partHref, isOwner = P.isOwner;
  // From the other files, found in SCPORTAL when called (a file may load after this one).
  var clearEvent = P.late('clearEvent'), loadEvent = P.late('loadEvent'), renderEvent = P.late('renderEvent');
  // Shared with other files (see portal.js): this file's copy follows every P.share.
  var ev;
  P.watch('ev', function (v) { ev = v; });

  // ---------------------------------------------------------------- an event's details: owners edit, staff read
  // The form shows the event as it was when editing began (ev.base) with what was typed over it (ev.dd). Saving sends
  // only what differs from ev.base, with ev.base's updated_at: if someone saved the event meanwhile, nothing is saved
  // and the event as it is now is shown instead. A reload never moves ev.base while something is typed.
  var EV_KIND_WORD = { free: 'Free', paid: 'Paid', hosted: 'Hosted' };
  var EV_STATUS_OPTIONS = [['draft', 'Draft'], ['open', 'Open'], ['closed', 'Closed'], ['past', 'Past']];
  var EV_STATUS_HINT = {
    draft: 'Not on the site. An event with sign-ups cannot go back to a draft.',
    open: 'On the site, and people can sign up. Only for an event dated today or later.',
    closed: 'On the site as "Sign-up opens soon". Nobody can sign up.',
    past: 'On the site with the past events, once its date has come.'
  };
  // An event's limits, the slug and the times: public/shared/rules.js (window.SCRULES), the server's own copy (step 22).
  var R = window.SCRULES;
  var SCHEDULE_MAX = R.EVENT_LIMITS.scheduleMax;
  var EVENT_FORM_FIELDS = ['name', 'event_date', 'status', 'checkin_time', 'start_time', 'sunset_time', 'venue', 'address', 'city', 'kind',
    'fee_adult_cents', 'fee_youth_cents', 'capacity', 'host_fee_cents', 'host_up_to', 'challenges', 'schedule'];
  // The four challenges and their names: public/shared/rules.js (window.SCRULES), the one copy.
  var CHALLENGE_LIST = window.SCRULES.CHALLENGE_IDS.map(function (id) { return [id, window.SCRULES.CHALLENGES[id].name]; });

  function centsText(c) {
    if (c == null) return '';
    var n = Number(c) || 0;
    return n % 100 ? (n / 100).toFixed(2) : String(n / 100);
  }
  // "30", "30.5", "$30.00" -> cents. '' -> empty. Anything else -> NaN.
  function readDollars(s) {
    var t = String(s == null ? '' : s).replace(/[\s$,]/g, '');
    if (!t) return null;
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return NaN;
    return Math.round(parseFloat(t) * 100);
  }
  function readCount(s) {
    var t = String(s == null ? '' : s).trim();
    if (!t) return null;
    return /^\d{1,5}$/.test(t) ? +t : NaN;
  }

  // The form's text for each field of an event.
  function formOf(e, k) {
    if (k === 'fee_adult_cents' || k === 'fee_youth_cents' || k === 'host_fee_cents') return centsText(e[k]);
    if (k === 'capacity' || k === 'host_up_to') return e[k] == null ? '' : String(e[k]);
    if (k === 'challenges') return (e.challenges || []).slice();
    if (k === 'schedule') return (e.schedule || []).map(function (l) { return { time: l.time || '', title: l.title || '', note: l.note || '' }; });
    return e[k] == null ? '' : String(e[k]);
  }

  // What the form says now, as the server takes it: { value } or { error, field }.
  function wireOf(get) {
    var v = {}, k;
    v.name = oneLine(get('name'));
    v.event_date = get('event_date') || null;
    v.status = get('status');
    ['checkin_time', 'start_time', 'sunset_time'].forEach(function (t) { v[t] = get(t) || null; });
    ['venue', 'address', 'city'].forEach(function (t) { v[t] = oneLine(get(t)) || null; });
    v.kind = get('kind');
    var fa = readDollars(get('fee_adult_cents')), fy = readDollars(get('fee_youth_cents'));
    if (v.kind === 'paid') {
      if (fa !== fa) return { error: 'Give the adult fee in dollars, such as 30 or 12.50.', field: 'fee_adult_cents' };
      if (fy !== fy) return { error: 'Give the youth fee in dollars, such as 15, or 0.', field: 'fee_youth_cents' };
      v.fee_adult_cents = fa || 0;
      v.fee_youth_cents = fy || 0;
    } else { v.fee_adult_cents = 0; v.fee_youth_cents = 0; }
    var cap = readCount(get('capacity'));
    if (cap !== cap || cap === 0) return { error: 'Capacity is a number of people from 1 to 2000, or empty for no limit.', field: 'capacity' };
    v.capacity = cap;
    if (v.kind === 'hosted') {
      var hf = readDollars(get('host_fee_cents')), hu = readCount(get('host_up_to'));
      if (hf !== hf) return { error: 'Give the host fee in dollars, or leave it empty.', field: 'host_fee_cents' };
      if (hu !== hu || hu === 0) return { error: 'How many guests the host fee covers: a number, or empty.', field: 'host_up_to' };
      v.host_fee_cents = hf;
      v.host_up_to = hu;
    } else { v.host_fee_cents = null; v.host_up_to = null; }
    var picked = get('challenges') || [];
    // in the event's own order: the order they are run on the night, and the board's tabs
    var known = CHALLENGE_LIST.map(function (c) { return c[0]; });
    v.challenges = picked.filter(function (c, i) { return known.indexOf(c) >= 0 && picked.indexOf(c) === i; });
    if (!v.challenges.length) return { error: 'Choose at least one challenge.', field: 'challenges' };
    var lines = [];
    var sched = get('schedule') || [];
    for (k = 0; k < sched.length; k++) {
      var l = sched[k], title = oneLine(l.title), noteText = oneLine(l.note);
      if (!l.time && !title && !noteText) continue; // an empty line is left out
      if (!/^\d{2}:\d{2}$/.test(l.time || '')) return { error: 'Schedule line ' + (k + 1) + ': give it a time.', field: 'schedule' };
      if (!title) return { error: 'Schedule line ' + (k + 1) + ': give it a title.', field: 'schedule' };
      lines.push({ time: l.time, title: title, note: noteText || null, n: k });
    }
    // in time order, as the server keeps it; lines at the same time keep their order
    lines.sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : a.n - b.n; });
    v.schedule = lines.map(function (l) { return { time: l.time, title: l.title, note: l.note }; });
    return { value: v };
  }
  // Step 48: under an empty Sunset time, the one worked out for the date and the city (public/shared/sun.js), to take
  // with a press; it never fills itself in. put(time) writes it. Nothing without a date, or once a time is there.
  function offerSunset(name, date, city, time, put) {
    var box = $('[data-bind="' + name + '"]'), s = !time && window.SCSUN.sunsetAt(date, city);
    if (!box) return;
    var key = s ? s.time + s.place + city : '';
    if (box.getAttribute('data-of') === key) return; // the same offer stays the same button, with the focus on it
    box.setAttribute('data-of', key);
    box.textContent = '';
    if (!s) return;
    box.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-k': name, text: 'Use ' + clock(s.time).toLowerCase() + ', worked out for this date', onclick: function () { put(s.time); } }));
    box.appendChild(h('p', { class: 'hint', text: s.known ? 'When the sun sets in ' + s.place + ' that day.'
      : 'When the sun sets in ' + s.place + ' that day: ' + (oneLine(city) ? oneLine(city) + ' is not a place the portal knows.' : 'this event has no city yet.') }));
  }
  function sunsetSlot(name) { return h('div', { class: 'sun-offer', 'data-bind': name }); }

  function same(a, b) { return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b); }
  // The first of fields, in the order the server reads them (order), that is outside an event's limits, with the
  // server's words for it (public/shared/rules.js); null when none is.
  function overLimit(fields, order) {
    for (var i = 0; i < order.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(fields, order[i])) continue;
      var problem = R.eventFieldProblem(order[i], fields[order[i]]);
      if (problem) return { error: problem, field: order[i] };
    }
    return null;
  }

  function dget(k) {
    if (Object.prototype.hasOwnProperty.call(ev.dd, k)) return ev.dd[k];
    return formOf(ev.base, k);
  }
  function dirty() { return Object.keys(ev.dd).length > 0; }

  // { changed: { field: value }, error, field }.
  function detailChanges() {
    var now = wireOf(dget), was = wireOf(function (k) { return formOf(ev.base, k); });
    if (now.error) return now;
    var changed = {};
    EVENT_FORM_FIELDS.forEach(function (k) {
      if (!was.value || !same(now.value[k], was.value[k])) changed[k] = now.value[k];
    });
    return { changed: changed };
  }

  function dfield(name, label, attrs, hint) {
    var id = 'd-' + name.replace(/_/g, '-');
    var a = { id: id, name: name, 'data-k': 'd:' + name, autocomplete: 'off', oninput: function (e) { ev.dd[name] = e.target.value; detailNotes(); } };
    Object.keys(attrs || {}).forEach(function (x) { a[x] = attrs[x]; });
    var input = h('input', a);
    input.value = dget(name);
    return D.field(id, label, input, hint, ev.dfield === name);
  }
  function dchoice(name, label, options, hint, disabled) {
    var picked = dget(name);
    return h('fieldset', { class: 'fld' + (ev.dfield === name ? ' lk-bad' : '') }, [
      h('legend', { class: 'lbl', text: label }),
      D.choices('d:' + name, options, picked, function (to) { ev.dd[name] = to; drawDetails(); }, disabled),
      hint ? h('p', { class: 'hint', 'data-hint': name, text: hint }) : null
    ]);
  }

  // The board shows the challenges in the event's order; one ticked later goes last.
  function chOrderText(picked) {
    var names = picked.map(function (c) { return (CHALLENGE_LIST.filter(function (x) { return x[0] === c; })[0] || [c, c])[1]; });
    return (names.length ? 'On the site in this order: ' + names.join(', ') + '. One you tick goes last. ' : '') +
      'A challenge that has results on this event cannot be taken off.';
  }
  function challengeBoxes(readonly) {
    var picked = dget('challenges');
    return h('fieldset', { class: 'fld' + (ev.dfield === 'challenges' ? ' lk-bad' : '') }, [
      h('legend', { class: 'lbl', text: 'Challenges' }),
      h('div', { class: 'checks' }, CHALLENGE_LIST.map(function (c) {
        return h('label', { class: 'check' }, [h('input', { type: 'checkbox', class: 'lk-check', value: c[0], checked: picked.indexOf(c[0]) >= 0, disabled: readonly, 'data-k': 'd:ch:' + c[0], onchange: function (e) {
          var now = dget('challenges').filter(function (x) { return x !== c[0]; });
          if (e.target.checked) now.push(c[0]);
          ev.dd.challenges = now;
          var hint = $('[data-bind="d-ch-order"]'); if (hint) hint.textContent = chOrderText(now);
          detailNotes();
        } }), c[1]]);
      })),
      h('p', { class: 'hint', 'data-bind': 'd-ch-order', text: chOrderText(picked) })
    ]);
  }

  function scheduleEditor() {
    var lines = dget('schedule');
    function set(i, k, v) {
      var copy = dget('schedule').map(function (l) { return { time: l.time, title: l.title, note: l.note }; });
      copy[i][k] = v;
      ev.dd.schedule = copy;
      detailNotes();
    }
    var list = h('ol', { class: 'sched-edit' }, lines.map(function (l, i) {
      return h('li', { 'data-line': String(i) }, [
        h('div', { class: 'fld sched-time' }, [h('label', { for: 'd-st-' + i, text: 'Time' }),
          h('input', { id: 'd-st-' + i, type: 'time', value: l.time, 'data-k': 'd:st:' + i, oninput: function (e) { set(i, 'time', e.target.value); } })]),
        h('div', { class: 'fld sched-title' }, [h('label', { for: 'd-sn-' + i, text: 'What' }),
          h('input', { id: 'd-sn-' + i, type: 'text', maxlength: '40', autocomplete: 'off', value: l.title, 'data-k': 'd:sn:' + i, oninput: function (e) { set(i, 'title', e.target.value); } })]),
        h('div', { class: 'fld sched-note' }, [h('label', { for: 'd-so-' + i }, ['Note ', h('span', { class: 'opt', text: '(optional)' })]),
          h('input', { id: 'd-so-' + i, type: 'text', maxlength: '80', autocomplete: 'off', value: l.note, 'data-k': 'd:so:' + i, oninput: function (e) { set(i, 'note', e.target.value); } })]),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32 sched-rm', text: 'Remove line', 'aria-label': 'Remove line ' + (i + 1), onclick: function () {
          var copy = dget('schedule').slice();
          copy.splice(i, 1);
          ev.dd.schedule = copy;
          drawDetails();
        } })
      ]);
    }));
    return h('fieldset', { class: 'fld' + (ev.dfield === 'schedule' ? ' lk-bad' : '') }, [
      h('legend', { class: 'lbl', text: 'Schedule' }),
      h('p', { class: 'hint', text: 'Shown on the site, minute by minute, while this is the next event. Saved in time order. None: the block is hidden.' }),
      lines.length ? list : null,
      lines.length < SCHEDULE_MAX ? h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Add a line', onclick: function () {
        ev.dd.schedule = dget('schedule').concat([{ time: '', title: '', note: '' }]);
        drawDetails();
        var last = $('[data-k="d:st:' + (ev.dd.schedule.length - 1) + '"]');
        if (last) last.focus();
      } }) : h('p', { class: 'hint', text: 'Up to ' + SCHEDULE_MAX + ' lines.' })
    ]);
  }

  // What saving would do, said before saving: new fees, capacity below the people going, a date moved.
  function detailNotes() {
    var box = $('[data-bind="d-notes"]');
    if (!box) return;
    box.textContent = '';
    offerSunset('d-sunset', dget('event_date'), dget('city'), dget('sunset_time'), function (time) {
      ev.dd.sunset_time = time;
      drawDetails();
      $('#d-sunset-time').focus();
    });
    var c = detailChanges(), t = ev.data && ev.data.totals, regs = t ? t.registrations : 0;
    var save = $('[data-act="d-save"]');
    if (save) save.disabled = !!ev.dbusy || !dirty();
    var discard = $('[data-act="d-discard"]');
    if (discard) discard.hidden = !dirty();
    if (c.error) return;
    var ch = c.changed, lines = [];
    if (regs && ('fee_adult_cents' in ch || 'fee_youth_cents' in ch)) {
      lines.push('The new fees apply to new sign-ups only. The ' + plural(regs, 'sign-up', 'sign-ups') + ' already made keep what they owe.');
    }
    if ('capacity' in ch && ch.capacity != null && t && ch.capacity < t.people) {
      lines.push(t.people + ' people are already going, more than ' + ch.capacity + '. Nobody is removed; new sign-ups stop until places free up.');
    }
    if ('event_date' in ch && regs) {
      lines.push(plural(regs, 'sign-up has', 'sign-ups have') + ' the old date in their pass email. After saving, email entrants to tell them.');
    }
    lines.forEach(function (l) { box.appendChild(h('p', { class: 'lk-note', text: l })); });
  }

  function readonlyDetails(e) {
    var fee = e.kind === 'paid' ? dollars(e.fee_adult_cents) + ' adult · ' + dollars(e.fee_youth_cents) + ' youth' : (e.kind === 'hosted' ? 'Guests free' : 'Free');
    var host = e.kind === 'hosted' && e.host_fee_cents != null ? dollars(e.host_fee_cents) + (e.host_up_to ? ' for up to ' + e.host_up_to + ' guests' : '') : null;
    var rows = [
      ['Name', e.name], ['Date', day(e.event_date)], ['Status', STATUS_LABEL[e.status] || e.status],
      ['Check-in', clock(e.checkin_time) || 'Not set'], ['Start', clock(e.start_time) || 'Not set'], ['Sunset', clock(e.sunset_time) || 'Not set'],
      ['Venue', e.venue || 'Not set'], ['Address', e.address || 'Not set'], ['City', e.city || 'Not set'],
      ['Kind', EV_KIND_WORD[e.kind] || e.kind], ['Fees', fee], host ? ['Host fee', host] : null,
      ['Capacity', e.capacity == null ? 'No limit' : String(e.capacity)],
      ['Challenges', e.challenges.map(function (c) { return (CHALLENGE_LIST.filter(function (x) { return x[0] === c; })[0] || [c, c])[1]; }).join(', ')]
    ].filter(Boolean);
    var kv = [];
    rows.forEach(function (r) { kv = kv.concat(row(r[0], r[1])); });
    return [
      h('p', { class: 'hint', text: 'Only an owner can change these.' }),
      h('dl', { class: 'kv' }, kv),
      h('h2', { class: 'sub', text: 'Schedule' }),
      e.schedule.length ? h('ol', { class: 'sched-read' }, e.schedule.map(function (l) {
        return h('li', null, [h('b', { text: clock(l.time) }), ' ' + l.title, l.note ? h('span', { class: 'hint', text: ' · ' + l.note }) : null]);
      })) : h('p', { class: 'hint', text: 'No schedule: the site shows none.' })
    ];
  }

  function drawDetails() {
    var box = bound('details')[0];
    if (!box || !ev.data) return;
    if (!ev.base || !dirty()) ev.base = ev.data.event;
    var keep = keepPlace(box, 'data-line');
    box.textContent = '';
    var e = ev.base, owner = isOwner(), t = ev.data.totals || {};
    if (!owner) {
      readonlyDetails(ev.data.event).forEach(function (el) { box.appendChild(el); });
      return;
    }
    var regs = t.registrations || 0;
    var kids = [];
    if (ev.dmsg) kids.push(h('p', { class: 'msg-err', role: 'alert', text: ev.dmsg }));
    if (ev.dwarnings && ev.dwarnings.length) {
      ev.dwarnings.forEach(function (w) {
        kids.push(h('div', { class: 'lk-note d-warn', role: 'note' }, [
          h('p', null, [h('span', { class: 'lk-note-i', 'aria-hidden': 'true', text: '!' }), w.message]),
          w.code === 'date_moved' ? h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Email entrants', onclick: function () {
            ev.mail.open = true;
            location.hash = partHref(ev.slug, 'signups');
          } }) : null
        ]));
      });
    }
    if (dirty() && ev.data.event.updated_at !== e.updated_at) {
      kids.push(h('p', { class: 'lk-alert d-elsewhere', role: 'alert', text: 'Someone else saved this event since you began. Saving will not change anything: discard your changes to see it as it is now.' }));
    }
    kids.push(dfield('name', 'Name', { type: 'text', maxlength: '60', autocapitalize: 'words' }));
    kids.push(dfield('event_date', 'Date', { type: 'date', min: '2020-01-01', max: '2100-12-31' },
      regs ? 'People have signed up: if the date moves, email them.' : null));
    kids.push(dchoice('status', 'Status', EV_STATUS_OPTIONS, EV_STATUS_HINT[dget('status')] || ''));
    kids.push(h('div', { class: 'three' }, [
      dfield('checkin_time', 'Check-in', { type: 'time' }),
      dfield('start_time', 'Start', { type: 'time' }),
      dfield('sunset_time', 'Sunset', { type: 'time' })
    ]));
    kids.push(sunsetSlot('d-sunset'));
    kids.push(dfield('venue', 'Venue', { type: 'text', maxlength: '80' }));
    kids.push(dfield('address', 'Address', { type: 'text', maxlength: '80' }));
    kids.push(dfield('city', 'City', { type: 'text', maxlength: '80' }));
    kids.push(dchoice('kind', 'Free, paid or hosted', [['free', 'Free'], ['paid', 'Paid'], ['hosted', 'Hosted']],
      regs ? 'This event has sign-ups, so this cannot change.' : 'Free and hosted events charge guests nothing.', regs > 0));
    var kind = dget('kind');
    if (kind === 'paid') {
      kids.push(h('div', { class: 'two' }, [
        dfield('fee_adult_cents', 'Adult fee ($)', { type: 'text', inputmode: 'decimal' }),
        dfield('fee_youth_cents', 'Youth fee ($)', { type: 'text', inputmode: 'decimal' })
      ]));
    }
    if (kind === 'hosted') {
      kids.push(h('div', { class: 'two' }, [
        dfield('host_fee_cents', 'Host fee ($)', { type: 'text', inputmode: 'decimal' }, 'Optional.'),
        dfield('host_up_to', 'Covers up to', { type: 'text', inputmode: 'numeric' }, 'Guests. Optional.')
      ]));
    }
    kids.push(dfield('capacity', 'Capacity', { type: 'text', inputmode: 'numeric' }, 'People. Empty for no limit.' + (t.people ? ' ' + t.people + ' going now.' : '')));
    kids.push(challengeBoxes(false));
    kids.push(scheduleEditor());
    kids.push(h('div', { 'data-bind': 'd-notes' }));
    kids.push(h('div', { class: 'row d-acts' }, [
      h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', 'data-act': 'd-discard', hidden: !dirty(), text: 'Discard changes', disabled: ev.dbusy, onclick: function () {
        ev.dd = {};
        ev.dmsg = null;
        ev.dfield = null;
        drawDetails();
      } }),
      h('button', { type: 'submit', class: 'lk-btn lk-sun lk-48 d-save', 'data-act': 'd-save', 'aria-busy': ev.dbusy ? 'true' : null, text: ev.dbusy ? 'Saving…' : 'Save changes' })
    ]));
    box.appendChild(h('form', { class: 'lk-panel details', novalidate: true, onsubmit: function (x) { x.preventDefault(); saveDetails(); } }, kids));
    box.appendChild(h('div', { class: 'lk-panel ne-from' }, [
      h('h2', { class: 'sub', text: 'A new event like this one' }),
      h('p', { class: 'hint', text: 'A new draft with this event’s name, times, place, fees, capacity, challenges and running order. ' +
        'You pick its date. Its sign-ups, results, photos and messages stay here.' }),
      h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', 'data-act': 'd-copy', text: 'Make a new event from this one', onclick: fromThis })
    ]));
    if (e.can_delete) {
      box.appendChild(h('details', { class: 'reg-panel danger-panel lk-panel' }, [
        h('summary', { text: 'Delete this draft' }),
        h('p', { class: 'hint', text: 'A draft nobody has signed up to, with no messages, emails or results, can be deleted. This cannot be undone.' }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Delete ' + e.name, onclick: function (x) { deleteDraft(x.currentTarget); } })
      ]));
    }
    detailNotes();
    putBack(box, 'data-line', keep);
  }

  function saveDetails() {
    var mine = ev;
    if (mine.dbusy || !mine.data) return;
    var c = detailChanges();
    if (c.error) {
      mine.dmsg = c.error;
      mine.dfield = c.field;
      drawDetails();
      return status(c.error);
    }
    var keys = Object.keys(c.changed);
    if (!keys.length) {
      mine.dd = {};
      mine.dmsg = null;
      drawDetails();
      return note('Nothing changed.');
    }
    // A limit the server would refuse, said as its refusal is, without sending.
    var over = overLimit(c.changed, keys);
    if (over) {
      mine.dmsg = 'Not saved. ' + over.error;
      mine.dfield = over.field;
      mine.dwarnings = null;
      drawDetails();
      return status(mine.dmsg);
    }
    mine.dbusy = true;
    mine.saving++;
    mine.gen++; // a reload already on its way would bring back the event as it was
    mine.dmsg = null;
    mine.dfield = null;
    mine.dwarnings = null;
    drawDetails();
    A.updateEvent(mine.slug, mine.base.updated_at, c.changed).then(function (res) {
      mine.dbusy = false;
      mine.saving--;
      if (ev !== mine || !state.me) return;
      var d = res.data || {}, code = A.errorOf(res).code;
      // A first press that was saved but whose answer was lost comes back as changed elsewhere: if the event now
      // holds exactly what was sent, it was saved.
      var sentArrived = code === 'changed_elsewhere' && d.event && keys.every(function (k) { return same(d.event[k], c.changed[k]); });
      if ((res.ok && d.event) || sentArrived) {
        mine.dd = {};
        mine.data.event = d.event;
        mine.base = d.event;
        mine.dwarnings = res.ok ? d.warnings : null;
        note(res.ok && !d.changed ? 'Nothing changed.' : 'Saved.');
      } else if (code === 'changed_elsewhere' && d.event) {
        mine.dd = {};
        mine.data.event = d.event;
        mine.base = d.event;
        mine.dmsg = A.errorOf(res).message;
        status(mine.dmsg);
      } else if (!handled(res)) {
        mine.dmsg = P.unsaved(res, 'this may not have been saved. What you typed is still here; pressing Save again is safe.');
        mine.dfield = A.errorOf(res).field || null;
        status(mine.dmsg);
      }
      mine.sig = null;
      if (state.screen === 'event') renderEvent();
      if (!mine.saving && mine.again) { mine.again = false; loadEvent(false); }
    });
  }

  // Step 33: Delete asks in the kit's alert, Cancel first and Delete last, and the focus goes back to Delete on Cancel.
  function deleteDraft(btn) {
    ask({ id: 'del-dlg', kicker: 'Draft', title: 'Delete the draft "' + ev.base.name + '"?', text: 'This cannot be undone.', yes: 'Delete', from: btn },
      function () { reallyDelete(btn); });
  }
  function reallyDelete(btn) {
    var mine = ev, e = mine.base;
    busy(btn, true);
    A.deleteEvent(mine.slug).then(function (res) {
      busy(btn, false);
      if (ev !== mine) return;
      if (!res.ok) return failed(res);
      state.note = 'Deleted the draft ' + e.name + '.';
      clearEvent();
      location.hash = '#events';
    });
  }

  // ---------------------------------------------------------------- a new event (owners)
  var MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function suggestSlug(date) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
    return m && +m[2] >= 1 && +m[2] <= 12 ? MON[+m[2] - 1] + (+m[3]) : '';
  }
  var nev;
  P.watch('nev', function (v) { nev = v; });
  // Step 25: New event, filled from the event on screen as it was last saved (not what is being typed on its Details).
  function fromThis() {
    startFrom(ev.data.event);
    location.hash = '#new-event';
  }
  function startFrom(e) {
    var copied = window.SCSIGNUPS.copyEvent(e);
    P.share('nev', { dd: { name: copied.name || '', kind: copied.kind || 'free', fee_adult_cents: centsText(copied.fee_adult_cents),
      fee_youth_cents: centsText(copied.fee_youth_cents), capacity: copied.capacity == null ? '' : String(copied.capacity), city: copied.city || '', sunset_time: copied.sunset_time || '' },
    slugTyped: false, busy: false, msg: null, field: null, from: { name: e.name, fields: copied }, focus: 'n-event-date' });
  }

  // Step 33: on New event, the earlier events as a list to choose from, newest first; choosing one fills the form from
  // it, as "Make a new event from this one" on its Details does. The list is GET overview's, read once a visit.
  var earlier = { list: null, failed: false, asking: false, picking: null };
  function loadEarlier() {
    if (earlier.asking || earlier.list) return;
    earlier.asking = true;
    earlier.failed = false;
    A.overview().then(function (res) {
      earlier.asking = false;
      if (res.ok && res.data && Array.isArray(res.data.events)) {
        earlier.list = res.data.events.slice().sort(function (a, b) { return a.event_date < b.event_date ? 1 : a.event_date > b.event_date ? -1 : 0; }).slice(0, 8);
      } else if (!handled(res)) earlier.failed = true;
      if (state.screen === 'new-event') drawNewEvent();
    });
  }
  function pickEarlier(slug) {
    if (earlier.picking) return;
    earlier.picking = slug;
    drawNewEvent();
    A.eventDetail(slug).then(function (res) {
      earlier.picking = null;
      if (res.ok && res.data && res.data.event) {
        startFrom(res.data.event);
        drawNewEvent();
        return;
      }
      if (!handled(res)) failed(res);
      drawNewEvent();
    });
  }
  function earlierBox() {
    var kids = [h('h2', { class: 'sub', id: 'ne-earlier-h', text: 'Or start from an earlier event' }),
      h('p', { class: 'hint', text: 'Its times, place, fees, capacity, challenges and running order come with it. You pick its date.' })];
    if (earlier.failed) {
      kids.push(h('p', { class: 'msg-err', text: 'The events could not be loaded.' }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Try again', onclick: function () { loadEarlier(); drawNewEvent(); } }));
    } else if (!earlier.list) {
      kids.push(h('p', { class: 'hint ne-earlier-wait', text: 'Loading the events…' }));
    } else if (!earlier.list.length) {
      kids.push(h('p', { class: 'hint', text: 'No events yet.' }));
    } else {
      kids.push(h('ul', { class: 'ne-earlier-list' }, earlier.list.map(function (e) {
        var mine = earlier.picking === e.slug;
        return h('li', null, [h('button', { type: 'button', class: 'ne-earlier-b', 'data-k': 'ne-from:' + e.slug, disabled: !!earlier.picking,
          'aria-busy': mine ? 'true' : null, onclick: function () { pickEarlier(e.slug); } }, [
          h('b', { text: e.name }), h('span', { text: mine ? 'Filling the form…' : day(e.event_date) + ' · ' + (STATUS_LABEL[e.status] || e.status) })
        ])]);
      })));
    }
    return h('section', { class: 'lk-panel ne-earlier', 'aria-labelledby': 'ne-earlier-h' }, kids);
  }
  // What the new event takes from the earlier one beyond the form's fields, said in a few lines.
  function fromBox() {
    var c = nev.from.fields, times = [['Check-in', c.checkin_time], ['Start', c.start_time]].filter(function (t) { return t[1]; });
    var names = (c.challenges || []).map(function (id) { return (CHALLENGE_LIST.filter(function (x) { return x[0] === id; })[0] || [id, id])[1]; });
    var kv = [];
    [['Times', times.map(function (t) { return t[0] + ' ' + clock(t[1]); }).join(' · ') || 'Not set'],
      ['Venue', c.venue || 'Not set'], ['Address', c.address || 'Not set'],
      nget('kind', 'free') === 'hosted' && c.host_fee_cents != null ? ['Host fee', dollars(c.host_fee_cents) + (c.host_up_to ? ' for up to ' + c.host_up_to + ' guests' : '')] : null,
      ['Challenges', names.join(', ') || 'All four'], ['Running order', plural((c.schedule || []).length, 'line', 'lines')]
    ].filter(Boolean).forEach(function (r) { kv = kv.concat(row(r[0], r[1])); });
    return h('div', { class: 'lk-panel ne-from-box' }, [
      h('p', { text: 'From ' + nev.from.name + '. Pick its date; change the rest here or on its Details once it is saved.' }),
      h('dl', { class: 'kv' }, kv),
      h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Start from empty instead', onclick: function () {
        P.share('nev', { dd: {}, slugTyped: false, busy: false, msg: null, field: null });
        drawNewEvent();
      } })
    ]);
  }
  P.share('nev', { dd: {}, slugTyped: false, busy: false, msg: null, field: null });
  function nget(k, fallback) { return Object.prototype.hasOwnProperty.call(nev.dd, k) ? nev.dd[k] : fallback; }

  function drawNewEvent() {
    var box = bound('new-event')[0];
    if (!box) return;
    var keep = keepPlace(box, 'data-none');
    box.textContent = '';
    function field(name, label, attrs, hint) {
      var id = 'n-' + name.replace(/_/g, '-');
      var a = { id: id, 'data-k': 'n:' + name, autocomplete: 'off', oninput: function (e) {
        nev.dd[name] = e.target.value;
        if (name === 'slug') nev.slugTyped = true;
        if (name === 'event_date' && !nev.slugTyped) {
          var s = $('#n-slug');
          nev.dd.slug = suggestSlug(e.target.value);
          if (s) s.value = nev.dd.slug;
        }
        offer();
      } };
      Object.keys(attrs).forEach(function (x) { a[x] = attrs[x]; });
      var input = h('input', a);
      input.value = nget(name, '');
      return D.field(id, label, input, hint, nev.field === name);
    }
    function offer() {
      // an earlier event's sunset is its own date's: until it is changed, the new date's is offered beside it
      var time = nget('sunset_time', ''), copied = nev.from && time === nev.from.fields.sunset_time;
      offerSunset('n-sunset', nget('event_date', ''), nget('city', ''), copied ? '' : time, function (to) {
        nev.dd.sunset_time = to;
        if (nev.from) nev.from.fields.sunset_time = null;
        drawNewEvent();
        $('#n-sunset-time').focus();
      });
    }
    var kind = nget('kind', 'free');
    var kids = [
      nev.from ? fromBox() : null,
      nev.msg ? h('p', { class: 'msg-err', role: 'alert', text: nev.msg }) : null,
      field('name', 'Name', { type: 'text', maxlength: '60', autocapitalize: 'words', placeholder: 'Sunset Circuit at the Pier' }),
      field('event_date', 'Date', { type: 'date', min: '2020-01-01', max: '2100-12-31' }),
      field('slug', 'Web address', { type: 'text', maxlength: '32', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'jan16' },
        'Lower-case letters, digits and dashes, such as jan16. It names the event in the portal\'s links and never changes.'),
      h('fieldset', { class: 'fld' + (nev.field === 'kind' ? ' lk-bad' : '') }, [
        h('legend', { class: 'lbl', text: 'Free, paid or hosted' }),
        D.choices('n:kind', [['free', 'Free'], ['paid', 'Paid'], ['hosted', 'Hosted']], kind, function (to) { nev.dd.kind = to; drawNewEvent(); })
      ]),
      kind === 'paid' ? h('div', { class: 'two' }, [
        field('fee_adult_cents', 'Adult fee ($)', { type: 'text', inputmode: 'decimal' }),
        field('fee_youth_cents', 'Youth fee ($)', { type: 'text', inputmode: 'decimal' })
      ]) : null,
      field('capacity', 'Capacity', { type: 'text', inputmode: 'numeric' }, 'People. Empty for no limit.'),
      field('city', 'City', { type: 'text', maxlength: '80', placeholder: 'Jacksonville Beach, FL' }),
      field('sunset_time', 'Sunset', { type: 'time' }, 'Optional.'),
      sunsetSlot('n-sunset'),
      h('button', { type: 'submit', class: 'lk-btn lk-sun lk-48 ne-save', 'aria-busy': nev.busy ? 'true' : null, disabled: nev.busy, text: nev.busy ? 'Saving…' : 'Save the draft' })
    ];
    box.appendChild(h('form', { class: 'lk-panel ne-form', novalidate: true, onsubmit: function (e) { e.preventDefault(); createDraft(); } }, kids));
    if (!nev.from) { box.appendChild(earlierBox()); loadEarlier(); }
    offer();
    putBack(box, 'data-none', keep);
    if (nev.focus) { var go = $('#' + nev.focus); nev.focus = null; if (go) go.focus(); }
  }

  function createDraft() {
    if (nev.busy) return;
    var kind = nget('kind', 'free');
    var f = { name: oneLine(nget('name', '')), event_date: nget('event_date', ''), kind: kind };
    var slug = String(nget('slug', '')).trim();
    function bad(text, field) { nev.msg = text; nev.field = field; drawNewEvent(); status(text); }
    if (!f.name) return bad('Give the event a name.', 'name');
    if (!f.event_date) return bad('Pick the date of the event.', 'event_date');
    if (!R.EVENT_SLUG.test(slug)) return bad('The web address is 2 to 32 lower-case letters, digits and dashes, such as jan16.', 'slug');
    if (kind === 'paid') {
      var fa = readDollars(nget('fee_adult_cents', '')), fy = readDollars(nget('fee_youth_cents', ''));
      if (fa !== fa) return bad('Give the adult fee in dollars, such as 30.', 'fee_adult_cents');
      if (fy !== fy) return bad('Give the youth fee in dollars, such as 15, or 0.', 'fee_youth_cents');
      f.fee_adult_cents = fa || 0;
      f.fee_youth_cents = fy || 0;
    }
    var cap = readCount(nget('capacity', ''));
    if (cap !== cap || cap === 0) return bad('Capacity is a number of people from 1 to 2000, or empty for no limit.', 'capacity');
    if (cap != null) f.capacity = cap;
    var city = oneLine(nget('city', ''));
    if (city) f.city = city;
    var sets = nget('sunset_time', '') || null;
    if (sets) f.sunset_time = sets;
    // from an earlier event: its copy, with the form over it (a field emptied here stays empty)
    if (nev.from) f = window.SCSIGNUPS.newEventFields(nev.from.fields, Object.assign({ capacity: cap, city: city || null, sunset_time: null }, f));
    // A limit the server would refuse, in its words, in the order it reads a new event's fields.
    var over = overLimit(f, EVENT_FORM_FIELDS);
    if (over) return bad(over.error, over.field);
    nev.busy = true;
    nev.msg = null;
    nev.field = null;
    drawNewEvent();
    A.createEvent(slug, f).then(function (res) {
      nev.busy = false;
      if (!state.me) return;
      if (res.ok && res.data && res.data.event) {
        P.share('nev', { dd: {}, slugTyped: false, busy: false, msg: null, field: null });
        state.note = 'Draft saved. Fill in the rest, then open it.';
        location.hash = partHref(res.data.event.slug, 'details');
        return;
      }
      if (handled(res)) return;
      var err = A.errorOf(res);
      nev.msg = res.status === 0
        ? P.noAnswer('the draft may not have been saved. Pressing Save again is safe.')
        : (err.message || 'Something went wrong.') + (err.code === 'slug_taken' ? ' If you just pressed Save, it was saved: find it in Events.' : '');
      nev.field = err.field || null;
      if (state.screen === 'new-event') drawNewEvent();
      status(nev.msg);
    });
  }

  P.add({ drawDetails: drawDetails, drawNewEvent: drawNewEvent });
})();
