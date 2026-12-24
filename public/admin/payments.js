/* Payments (step 49), owners: the record of every payment and refund, by every way of paying. The PayPal payments to
   check first, whenever there is one; what was taken, less what went back, as a number and as a bar of its parts by
   method; the filters, which are in the address; the list, newest first, each row opening into its sign-up's receipt;
   and what can be recorded from here, a payment and a refund, each held. docs/payments.md says what the record is.

   Loaded with payments.css the first time #payments opens (admin.js's payFiles), and for this screen only. A classic
   script: it adds loadPayments and clearPayments to SCPORTAL. Every call goes through window.SCADMIN (api.js), and
   everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN, E = window.SCENTRANTS, D = window.SCDOM, P = window.SCPORTAL;
  var h = D.h, when = D.when, day = D.day, dollars = D.dollars, plural = D.plural, WORD = D.METHOD_WORD;
  var state = P.state, bound = P.bound, busy = P.busy;

  // The ways of paying in the order of the bar: the colours that are hardest to tell apart are not neighbours.
  var WAYS = ['cash', 'bitcoin', 'paypal', 'venmo', 'card', 'zelle', 'other'];
  var SHOWN = 8;
  function fresh() { return { q: {}, data: null, error: null, open: null, receipt: null, wrong: null, seq: 0 }; }
  var pm = fresh();

  // ---------------------------------------------------------------- the address
  /** '?method=cash&event=dec19&when=month' of what is chosen, '' for all of it. What it does not know, the server refuses. */
  function query(q, more) {
    var s = ['method', 'event', 'when'].filter(function (k) { return q[k]; }).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).concat(more || []);
    return s.length ? '?' + s.join('&') : '';
  }
  function read(search) {
    var q = {};
    new URLSearchParams(search || '').forEach(function (v, k) { if (/^(method|event|when)$/.test(k) && v) q[k] = v; });
    return q;
  }
  function go(change) {
    pm.q = Object.assign({}, pm.q, change);
    pm.open = null;
    history.replaceState(null, '', '#payments' + query(pm.q));
    loadRecord();
  }

  // ---------------------------------------------------------------- loading
  // search: what the address says after "#payments?". With none (Refresh, or a change made here), the same again.
  function loadPayments(search) {
    if (search !== undefined) { pm.q = read(search); pm.open = null; }
    P.readOverview('payments', false).then(function (d) {
      if (!d) return;
      state.flags = Array.isArray(d.payment_flags) ? d.payment_flags : null;
      pm.paypal = d.paypal;
      drawFlags();
      P.drawReady(bound('paypal-state')[0], d.paypal);
      P.drawBitcoin(bound('bitcoin-state')[0], d.bitcoin);
    });
    return loadRecord();
  }
  // then(): what comes after the list is drawn, such as opening the entry just written.
  function loadRecord(then) {
    var mine = ++pm.seq, box = bound('pm')[0];
    P.loading();
    box.setAttribute('aria-busy', 'true');
    return A.payments(query(pm.q)).then(function (res) {
      if (mine !== pm.seq || state.screen !== 'payments') return;
      box.removeAttribute('aria-busy');
      var code = A.errorOf(res).code;
      if (!res.ok && code !== 'payments_not_ready' && code !== 'invalid') return P.failed(res);
      pm.data = res.ok ? res.data : null;
      pm.error = res.ok ? null : { code: code, text: P.messageFor(res) };
      P.loaded();
      if (then) return then();
      if (pm.open) return openEntry(pm.open);
      draw();
    });
  }
  function more(btn) {
    var mine = pm.seq, list = pm.data.entries;
    busy(btn, true);
    A.payments(query(pm.q, 'before=' + pm.data.next)).then(function (res) {
      if (mine !== pm.seq || !pm.data) return;
      busy(btn, false);
      if (!res.ok) return P.failed(res);
      pm.data.entries = list.concat(res.data.entries);
      pm.data.next = res.data.next;
      draw();
      var first = res.data.entries[0], row = first && D.$('[data-k="pm:' + first.id + '"]');
      if (row) row.focus({ preventScroll: true });
    });
  }

  // ---------------------------------------------------------------- the payments to check, PayPal's and in bitcoin
  function drawFlags() {
    var box = bound('flags')[0], list = state.flags;
    box.textContent = '';
    if (!list) return box.appendChild(h('p', { class: 'hint lk-said', text: 'The payments to check couldn\'t be read. Refresh to try again.' }));
    if (!list.length) return;
    box.appendChild(h('div', { class: 'flags-card' }, [
      h('h2', { class: 'sub', text: 'Payments to check' }),
      h('p', { class: 'hint', text: 'Give the money back where they are owed it, or settle it with them. Then mark it here.' }),
      h('ul', { class: 'flag-list lk-rows' }, list.map(function (f) {
        var where = f.event ? f.event.name + (f.event.event_date ? ' · ' + day(f.event.event_date) : '') : 'An event';
        var outside = f.reason === 'already_paid' || f.reason === 'amount_mismatch';   // 0020: it waits for an owner
        return h('li', { class: 'flag' }, [
          h('p', null, [h('b', { text: where + ' · ' + (f.pass_code ? ending(f.pass_code) : 'a sign-up') + (f.removed ? ' (removed)' : '') })]),
          h('p', { text: (f.text || P.flagText(f)) + (outside ? ' It is not in the total below.' : '') }),
          h('p', { class: 'hint', text: [f.line || P.captureLine(f), f.at ? 'flagged ' + when(f.at) : null].filter(Boolean).join(' · ') }),
          f.service ? null : P.refunds([f], { who: whose(f.pass_code), k: 'flag', done: function (said) { state.note = said; loadPayments(); } }),
          h('div', { class: 'row' }, [
            f.event && f.event.slug && !f.removed ? h('a', { class: 'lk-btn lk-clear lk-40', href: '#event/' + f.event.slug, text: 'Open the event' }) : null,
            h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Mark as dealt with', onclick: function () { resolve(f, this); } })
          ])
        ]);
      }))
    ]));
  }
  function resolve(f, btn) {
    D.ask({ title: 'Mark this ' + (f.service ? 'bitcoin' : 'PayPal') + ' payment as dealt with?', text: 'It leaves this list. Nothing changes ' + (f.service ? 'in the wallet' : 'in PayPal') + ' or on the sign-up.',
      yes: 'Mark as dealt with', from: btn }, function () {
      busy(btn, true);
      A.resolvePayment(f.id, f.service).then(function (res) {
        busy(btn, false);
        if (!res.ok) return P.failed(res);
        state.note = res.data.changed ? 'Marked as dealt with.' : 'Already dealt with.';
        loadPayments();
      });
    });
  }

  // ---------------------------------------------------------------- words
  function whose(code) { return 'the sign-up with the ' + ending(code || ''); }
  function ending(code) { return 'pass ending ' + E.normCode(code).slice(-4); }
  function by(m) { return m === 'other' ? 'another way' : 'by ' + (m === 'cash' || m === 'card' ? m : WORD[m]); }
  function minus(c) { return '\u2212' + dollars(c); }
  function names(people) { return people.map(function (p) { return p.name; }).join(', '); }
  /** What the total is of: "Taken by cash at December Circuit this month, less what went back." */
  function sumWords(d) {
    var q = pm.q, ev = eventsOf(d).filter(function (e) { return e.slug === q.event; })[0];
    return 'Taken' + (q.method ? ' ' + by(q.method) : '') + (ev ? ' at ' + ev.name : '') + (q.when ? ' this ' + q.when : '') + ', less what went back';
  }
  /** What has become of a payment, for its row: its refund and its correction are rows of their own. */
  function mark(e) {
    if (e.kind !== 'payment' || !(e.refunded_cents + e.corrected_cents)) return null;
    return e.corrected_cents ? 'Undone' : e.refunded_cents < e.amount_cents ? dollars(e.refunded_cents) + ' refunded' : 'Refunded';
  }
  /** Where the money has to be given back, before the refund is recorded: "give the $40.00 back in cash". */
  function giveBack(m, cents) {
    var it = ' the ' + dollars(cents);
    return m === 'cash' ? 'give' + it + ' back in cash' : m === 'card' ? 'refund' + it + ' on the card reader' : m === 'paypal' ? 'refund' + it + ' in PayPal'
      : m === 'bitcoin' ? 'send' + it + ' back from the wallet' : m === 'other' ? 'give' + it + ' back the way it came' : 'send' + it + ' back in ' + WORD[m];
  }

  // ---------------------------------------------------------------- the screen
  function eventsOf(d) {
    var list = d.events.slice(), t = d.this_event;
    if (t && !list.some(function (e) { return e.slug === t.slug; })) list.unshift(t);
    return list;
  }
  function draw() {
    var box = bound('pm')[0], d = pm.data, keep = D.keepPlace(box, 'data-pm');
    box.textContent = '';
    if (!d) {
      box.appendChild(pm.error.code === 'invalid' ? D.empty(pm.error.text, ['Show every payment', '#payments'])
        : D.empty(pm.error.text + ' Money taken is still saved on each sign-up.', ['See the numbers', '#numbers']));
      return;
    }
    box.appendChild(h('div', { class: 'pm-side' }, [sum(d), filters(d), h('div', { class: 'pm-acts' }, [
      h('button', { type: 'button', class: 'lk-btn lk-sun lk-48', 'data-k': 'pm:record', text: 'Record a payment', onclick: function () { record(null); } }),
      h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', 'data-k': 'pm:csv', text: 'Download', 'aria-label': 'Download these payments as a CSV', disabled: !d.count, onclick: function () {
        P.download(this, A.payments('/export' + query(pm.q), true));
      } })])]));
    box.appendChild(h('section', { class: 'pm-main', 'aria-label': 'The payments' }, d.entries.length ? [
      h('p', { class: 'pm-count', text: d.entries.length < d.count ? 'The latest ' + d.entries.length + ' of ' + d.count : plural(d.count, 'entry', 'entries') }),
      h('ul', { class: 'pm-list lk-rows' }, d.entries.map(row)),
      d.next ? h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48 pm-more', 'data-k': 'pm:more', text: 'Show older ones', onclick: function () { more(this); } }) : null
    ] : [query(pm.q) ? D.empty('Nothing like this yet.', ['Show every payment', '#payments'])
      : D.empty('No payments yet. Each one shows here when it is taken: at the door, on a sign-up, or online.', ['See Events', '#events'])]));
    D.putBack(box, 'data-pm', keep);
  }

  /** The total, the bar of its parts, and each part in words with its amount: pressed, it is the only one shown. */
  function sum(d) {
    var total = D.num(dollars(d.total_cents), 'payments'), parts = WAYS.map(function (m) { return d.parts.filter(function (p) { return p.method === m; })[0]; }).filter(Boolean), on = pm.q.method;
    total.className = 'lk-num';
    function chip(m, words, cents) {
      return h('button', { type: 'button', 'aria-pressed': String((on || '') === m), 'data-k': 'pm:way:' + m, onclick: function () { go({ method: m }); } },
        [m ? h('i', { class: 'pm-dot pm-' + m, 'aria-hidden': 'true' }) : null, words + ' ', cents == null ? null : h('b', { text: dollars(cents) })]);
    }
    return h('section', { class: 'pm-sum lk-raised', 'aria-label': 'What was taken' }, [
      h('p', { class: 'pm-total' }, [total, h('span', { text: sumWords(d) })]),
      parts.length ? h('div', { class: 'pm-bar', 'aria-hidden': 'true' }, parts.filter(function (p) { return p.cents > 0; }).map(function (p) {
        var seg = h('i', { class: 'pm-' + p.method + (on && on !== p.method ? ' off' : ''), title: WORD[p.method] + ' ' + dollars(p.cents) });
        seg.style.flexGrow = p.cents;
        return seg;
      })) : null,
      parts.length ? h('div', { class: 'lk-filters', role: 'group', 'aria-label': 'How it was paid' }, [chip('', 'All')].concat(parts.map(function (p) { return chip(p.method, WORD[p.method], p.cents); }))) : null
    ]);
  }

  /** "This event" is the event today or the next one, chosen in the list of events. */
  function filters(d) {
    var q = pm.q, t = d.this_event, whens = [['month', 'This month'], ['year', 'This year'], ['all', 'All']];
    if (t) whens.unshift(['event', 'This event']);
    var sel = h('select', { id: 'pm-event', class: 'lk-field', 'data-k': 'pm:event', onchange: function () { go({ event: this.value }); } }, [h('option', { value: '', text: 'Every event' })].concat(
      eventsOf(d).map(function (e) { return h('option', { value: e.slug, selected: e.slug === q.event, text: e.name + ' · ' + day(e.event_date) }); })));
    return h('div', { class: 'pm-filters' }, [
      h('div', { class: 'fld' }, [h('label', { for: 'pm-event', text: 'Event' }), h('span', { class: 'lk-select' }, [sel])]),
      h('fieldset', { class: 'fld' }, [h('legend', { class: 'lbl', text: 'When' }),
        D.choices('pm:when', whens, q.when || (t && q.event === t.slug ? 'event' : 'all'), function (to) {
          go(to === 'event' ? { event: t.slug, when: '' } : to !== 'all' ? { when: to } : { event: t && q.event === t.slug ? '' : q.event, when: '' });
        })])
    ]);
  }

  // ---------------------------------------------------------------- the list, and a receipt
  function row(e) {
    var open = pm.open === e.id, said = mark(e), back = e.kind !== 'payment';
    return h('li', { class: 'pm-row' + (open ? ' open' : '') + (back ? ' back' : ''), 'data-pm': e.id }, [
      h('button', { type: 'button', class: 'lk-row pm-top', 'data-k': 'pm:' + e.id, 'aria-expanded': String(open), 'aria-controls': open ? 'pm-receipt' : null, onclick: function () {
        if (!open) return openEntry(e.id);
        pm.open = null;
        draw();
      } }, [
        h('i', { class: 'pm-dot pm-' + e.method, 'aria-hidden': 'true' }),
        h('span', { class: 'pm-who' }, [
          h('b', { text: e.name ? e.name + (e.people > 1 ? ' + ' + (e.people - 1) : '') : 'A sign-up removed since' }),
          h('small', { text: [WORD[e.method] + (e.kind === 'refund' ? ' refund' : back ? ', undone' : ''), when(e.happened_at, true), e.event && !pm.q.event ? e.event.name : null, e.name ? null : ending(e.pass_code)].filter(Boolean).join(' · ') }),
          said ? h('span', { class: 'lk-status lk-quiet lk-24', text: said }) : null]),
        h('span', { class: 'pm-n', text: back ? minus(e.amount_cents) : dollars(e.amount_cents) })
      ]),
      open ? h('div', { class: 'pm-receipt', id: 'pm-receipt', role: 'region', 'aria-label': 'Receipt' }, receipt()) : null
    ]);
  }
  function openEntry(id) {
    var mine = pm.seq;
    pm.open = id;
    pm.receipt = pm.wrong = null;
    draw();
    return A.payments('/entry?id=' + id).then(function (res) {
      if (mine !== pm.seq || pm.open !== id) return;
      if (res.ok) pm.receipt = res.data; else pm.wrong = P.messageFor(res);
      draw();
    });
  }
  function receipt() {
    var d = pm.receipt, r = d && d.registration;
    if (!d) return [h('p', pm.wrong ? { class: 'msg-err', role: 'alert', text: pm.wrong } : { class: 'hint', 'aria-busy': 'true', text: 'Reading the receipt…' })];
    var pays = d.paypal ? d.paypal.payments : [];
    var link = r && d.event ? h('a', { class: 'lk-btn lk-clear lk-40', href: '#event/' + d.event.slug + '/signup/' + r.id, text: 'Open the sign-up' }) : null;
    return [
      h('h3', { text: (r ? r.names.join(', ') : 'A sign-up removed since') }),
      h('p', { class: 'hint', text: (d.event ? d.event.name + ' · ' + day(d.event.event_date) + ' · ' : '') + ending(d.pass_code) }),
      D.entryLines(d.entries),
      d.bitcoin ? h('div', null, d.bitcoin.map(function (line) { return h('p', { class: 'hint', text: 'In bitcoin: ' + line }); })) : null,
      pays.length ? P.refunds(pays, { who: r ? r.names[0] : whose(d.pass_code), done: function (said) { state.note = said; written(d.pass_code); } }) : null,
      pm.wrong ? h('p', { class: 'msg-err', role: 'alert', text: pm.wrong }) : null
    ].concat(next(d, r, link, pays.some(function (p) { return p.can_refund_cents || p.on_its_way_cents; })));
  }
  /** What can be done next, by how the sign-up stands now. */
  function next(d, r, link, here) {
    function said(text, acts) { return [h('p', { class: 'pm-next', text: text }), h('div', { class: 'pm-acts' }, (acts || []).concat(link))]; }
    if (!r) return [h('p', { class: 'pm-next', text: 'The sign-up was removed. What was paid stays in the record.' })];
    if (r.payment_status === 'unpaid') return said(dollars(r.total_cents) + ' is owed now.', [h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-k': 'pm:owed', text: 'Record a payment', onclick: function () {
      record({ id: r.id, pass_code: d.pass_code, total_cents: r.total_cents, event: d.event, people: r.names.map(function (n) { return { name: n }; }) });
    } })]);
    if (r.payment_status !== 'paid') return said(r.payment_status === 'comp' ? 'Comp now: nothing is owed.' : 'Refunded: nothing more to give back.');
    if (r.online) {
      return said(here ? 'A refund goes back the way they paid, and shows here by itself.' : 'To give it back, refund it in PayPal. ' + (pm.paypal && pm.paypal.configured && pm.paypal.webhook === false
        ? 'Then mark it refunded on the sign-up: PayPal\'s notifications are not set up, so it does not show here by itself.' : 'It shows here by itself once PayPal has.'));
    }
    var b = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-k': 'pm:refund', text: 'Hold to record the refund' }), where = giveBack(r.payment_method, r.total_cents);
    D.hold(b, function () { return { title: 'Record a refund of ' + dollars(r.total_cents) + '?', text: 'First ' + where + '. This only writes it down.', yes: 'Record the refund' }; }, function () {
      busy(b, true);
      A.setPayment(r.id, 'refunded').then(function (res) {
        if (!res.ok) { pm.wrong = P.unsaved(res); return draw(); }
        state.note = res.data.changed ? 'Refund recorded.' : 'Already refunded. Nothing changed.';
        written(d.pass_code);
      });
    });
    return said('For a refund, first ' + where + ', then hold. A mistake, or another way of paying, is put right on the sign-up.', [b]);
  }
  /** Something was recorded: the list again, with the sign-up's latest entry, which is the newest, open. */
  function written(code) {
    loadRecord(function () {
      var e = pm.data && pm.data.entries.filter(function (x) { return x.pass_code === code; })[0];
      if (!e) return draw();
      var opened = openEntry(e.id), top = D.$('[data-k="pm:' + e.id + '"]');
      top.focus({ preventScroll: true });
      top.scrollIntoView({ block: 'nearest' });
      return opened;
    });
  }

  // ---------------------------------------------------------------- Record a payment
  // Find who paid among the sign-ups that still owe, say how, and hold. one: the sign-up, when it is already known.
  function record(one) {
    var d = D.dialog({ id: 'pm-dlg', class: 'adm-dlg lk-window lk-solid', 'aria-labelledby': 'pm-dlg-h' }, one ? 'pm:owed' : 'pm:record');
    var owing = null, method = null, wrong = h('p', { class: 'msg-err', role: 'alert', hidden: true });
    function err(text) { wrong.textContent = text || ''; wrong.hidden = !text; }
    function fill(kids) {
      d.textContent = '';
      d.appendChild(h('div', { class: 'adm-dlg-in' }, [
        h('header', { class: 'adm-dlg-h lk-head' }, [h('h2', { id: 'pm-dlg-h', text: 'Record a payment' }), h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Close', onclick: function () { d.close(); } })]),
        h('div', { class: 'adm-dlg-b' }, kids)]));
    }
    function find() {
      var list = h('ul', { class: 'pm-found lk-rows' }), left = h('p', { class: 'hint', role: 'status' });
      var q = h('input', { id: 'pm-q', class: 'lk-search', type: 'search', autocomplete: 'off', placeholder: 'A name, or the end of a pass code', oninput: match });
      function match() {
        var hits = owing.filter(function (r) { return E.matches(r, q.value); });
        list.textContent = '';
        hits.slice(0, SHOWN).forEach(function (r) {
          list.appendChild(h('li', null, [h('button', { type: 'button', class: 'lk-row pm-top', onclick: function () { choose(r); } }, [
            h('span', { class: 'pm-who' }, [h('b', { text: names(r.people) }), h('small', { text: r.event.name + ' · ' + ending(r.pass_code) })]), h('span', { class: 'pm-n', text: dollars(r.total_cents) })])]));
        });
        list.hidden = !hits.length;
        left.textContent = !hits.length ? 'Nobody who still owes matches that.' : hits.length > SHOWN ? 'The first ' + SHOWN + ' of ' + hits.length + '. Type more of the name.' : plural(hits.length, 'sign-up still owes', 'sign-ups still owe') + '.';
      }
      if (!owing.length) return fill([h('p', { text: 'Every sign-up has paid. One shows here when it owes money.' })]);
      fill([h('div', { class: 'fld' }, [h('label', { for: 'pm-q', text: 'Who paid?' }), h('span', { class: 'lk-find' }, [h('span', { class: 'lk-find-i', 'aria-hidden': 'true', text: '⌕' }), q])]), left, list]);
      match();
      q.focus();
    }
    function choose(r) {
      var textK = h('input', { id: 'pm-note', class: 'lk-field', type: 'text', maxlength: '200', autocomplete: 'off' });
      var b = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: 'Hold to record ' + dollars(r.total_cents) });
      err();
      D.hold(b, function () {
        err(method ? '' : 'Choose how they paid.');
        return method && D.paidWords(r.total_cents, WORD[method]);
      }, function () { save(r, textK.value.trim(), b); });
      fill([
        h('p', { class: 'pm-for' }, [h('b', { text: names(r.people) }), h('span', { text: (r.event ? r.event.name + ' · ' : '') + ending(r.pass_code) }), h('span', { class: 'pm-n', text: dollars(r.total_cents) })]),
        h('fieldset', { class: 'fld' }, [h('legend', { class: 'lbl', text: 'How did they pay?' }), D.choices('pm-method', D.METHODS, method, function (m) { method = m; err(); })]),
        D.field('pm-note', 'Note, optional', textK, D.NOTE_KEPT), wrong,
        h('div', { class: 'pm-acts' }, [b, one ? null : h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Someone else', onclick: find })])
      ]);
      D.$('input', d).focus();
    }
    // The list may be minutes old, and a sign-up paid on another phone since would change its way of paying: it is asked again.
    function save(r, text, b) {
      busy(b, true);
      A.payments('?unpaid=1').then(function (res) {
        if (res.ok && !res.data.unpaid.some(function (x) { return x.id === r.id; })) return { said: 'This sign-up does not owe anything any more: it may have been paid on another phone. Nothing was recorded.' };
        return res.ok ? A.setPayment(r.id, 'paid', method, text) : res;
      }).then(function (res) {
        busy(b, false);
        if (!res.ok) return err(res.said || P.unsaved(res, 'this may not have been recorded. Close this and look at the list.'));
        d.close();
        state.note = 'Recorded: ' + dollars(r.total_cents) + ' ' + by(method) + ', ' + r.people[0].name + '.';
        if (pm.q.method && pm.q.method !== method) pm.q.method = '';
        if (pm.q.event && r.event && pm.q.event !== r.event.slug) pm.q.event = '';
        history.replaceState(null, '', '#payments' + query(pm.q));
        written(r.pass_code);
      });
    }
    if (one) choose(one);
    else {
      fill([h('p', { class: 'hint', 'aria-busy': 'true', text: 'Reading who still owes…' })]);
      A.payments('?unpaid=1').then(function (res) {
        if (!d.open) return;
        if (!res.ok) return fill([h('p', { class: 'msg-err', role: 'alert', text: P.messageFor(res) })]);
        owing = res.data.unpaid;
        find();
      });
    }
    d.showModal();
  }

  // Sign-out: nothing read is kept.
  function clearPayments() {
    var seq = pm.seq, d = document.getElementById('pm-dlg');
    pm = fresh();
    pm.seq = seq + 1;
    if (d) d.remove();
    ['pm', 'flags', 'paypal-state', 'bitcoin-state'].forEach(function (n) { bound(n)[0].textContent = ''; });
  }

  P.add({ loadPayments: loadPayments, clearPayments: clearPayments });
})();
