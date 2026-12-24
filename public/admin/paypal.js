/* PayPal (step 50), for owners. The money that goes back through it: what of a payment went back, what is on its way, and
   the button that sends the rest, on a sign-up, on its receipt and on a payment to check. The button opens the one alert
   that is held as well: how much, who gets it and that it cannot be undone, and then the hold. And "Is PayPal ready?" on
   Payments: a line for each part, and Check now, which asks PayPal. docs/paypal.md, "Refunds" and "Is PayPal ready?".

   Loaded with Payments' own files, or the first time a sign-up paid online opens (admin.js's refunds()). A classic
   script: it adds drawRefunds, drawReady and readyCard (Bitcoin's card is drawn with it too) to SCPORTAL. Every call goes through window.SCADMIN (api.js), and everything
   the server sends goes on the page as text, never as HTML. No key is ever asked for, sent or shown here. */
(function () {
  'use strict';
  var A = window.SCADMIN, D = window.SCDOM, P = window.SCPORTAL, h = D.h;

  /** "$40", and "$12.50". */
  function short(cents) { return D.dollars(cents).replace(/\.00$/, ''); }
  /** "10", "$10" or "10.50" in cents; 0 when it is not an amount. */
  function centsOf(text) {
    var m = /^\$?\s*(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text.trim());
    return m ? Number(m[1]) * 100 + Number(((m[2] || '') + '00').slice(0, 2)) : 0;
  }
  function said(d) {
    return d.outcome === 'pending' ? short(d.amount_cents) + ' is on its way back. It shows here once PayPal has sent it.'
      : short(d.amount_cents) + ' sent back through PayPal.';
  }

  /** o: { who: whose sign-up it is, done(words): once something changed, k: what its data-k starts with }. */
  function drawRefunds(box, list, o) {
    list.forEach(function (p) {
      var id = p.id, k = (o.k || 'rf') + ':' + id, left = p.can_refund_cents, going = p.on_its_way_cents;
      if (p.refunded_cents && p.refunded_cents < p.amount_cents) box.appendChild(h('span', { class: 'lk-status lk-quiet', text: short(p.refunded_cents) + ' of ' + short(p.amount_cents) + ' sent back' }));
      if (going) {
        box.appendChild(h('span', { class: 'lk-status', text: 'On its way: ' + short(going) }));
        box.appendChild(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', 'data-k': k, text: 'Ask PayPal again', onclick: function () { again(p, o, this); } }));
      }
      if (left) box.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-k': k, text: 'Refund ' + short(left) + ' through PayPal', onclick: function () { open(p, o, k); } }));
    });
    box.hidden = !box.firstChild;
  }

  /** How the one on its way stands now. Nothing is sent. */
  function again(p, o, b) {
    P.busy(b, true);
    A.refund(p.id, p.refunded_cents, null, true).then(function (res) {
      P.busy(b, false);
      if (res.ok) return o.done(res.data.outcome === 'pending' ? 'Still on its way. PayPal has not sent it yet.' : said(res.data));
      if (/^refund_/.test(A.errorOf(res).code)) return o.done(P.messageFor(res));
      P.failed(res);
    });
  }

  function open(p, o, k) {
    var left = p.can_refund_cents, cents = left, over = false;
    var d = D.dialog({ id: 'rf-dlg', class: 'adm-dlg rm-dlg lk-window lk-solid', role: 'alertdialog', 'aria-labelledby': 'rf-h', 'aria-describedby': 'rf-s' }, k);
    var words = h('p', { id: 'rf-s', 'aria-live': 'polite' }), wrong = h('p', { class: 'msg-err', role: 'alert', hidden: true });
    var input = h('input', { id: 'rf-n', class: 'lk-field', type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: '9', oninput: function () { say(centsOf(input.value)); } });
    var part = D.field('rf-n', 'How much, in dollars', input, 'Up to ' + short(left) + '.');
    var cancel = h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Cancel', onclick: function () { d.close(); } });
    var hold = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: 'Hold to refund' });
    function err(text) { wrong.textContent = text || ''; wrong.hidden = !text; }
    /** The amount chosen, in every place that says it. More than is left is no amount. */
    function say(n) {
      cents = n > left ? 0 : n;
      err();
      hold.textContent = 'Hold to refund' + (cents ? ' ' + short(cents) : '');
      hold.setAttribute('data-lk-words', hold.textContent);
      words.textContent = (cents ? short(cents) : 'It') + ' goes back to the PayPal account or card that paid for ' + o.who + '. This cannot be undone.' +
        (p.whole_only ? ' To send only a part, mark the payment as dealt with first.' : '') +
        (!p.paid_this || !cents ? '' : cents === left ? ' The sign-up is then marked refunded.' : ' The sign-up stays paid.') + (p.environment === 'sandbox' ? ' It is test money.' : '');
    }
    d.textContent = '';
    d.appendChild(h('div', { class: 'adm-dlg-in' }, [
      h('header', { class: 'adm-dlg-h lk-head' }, [h('h2', { id: 'rf-h', text: 'Refund through PayPal?' })]),
      h('div', { class: 'adm-dlg-b' }, [
        p.whole_only ? null : h('fieldset', { class: 'fld' }, [h('legend', { class: 'lbl', text: 'How much?' }),
          D.choices('rf-all', [['all', (p.refunded_cents ? 'All that is left, ' : 'All of it, ') + short(left)], ['part', 'A part']], 'all', function (to) {
            part.hidden = to === 'all';
            say(to === 'all' ? left : centsOf(input.value));
            if (to === 'part') input.focus();
          })]),
        part, words, wrong,
        h('div', { class: 'lk-alert-acts rm-acts' }, [cancel, hold])])]));
    part.hidden = true;
    D.hold(hold, function () {
      if (!cents) { err('Say how much, up to ' + short(left) + '.'); input.focus(); return null; }
      return { title: 'Refund ' + short(cents) + ' through PayPal?', text: 'It goes back to whoever paid for ' + o.who + '. This cannot be undone.', yes: 'Refund ' + short(cents) };
    }, send);
    say(left);
    function send() {
      err();
      P.busy(hold, true);
      A.refund(p.id, p.refunded_cents, cents === left ? null : cents).then(function (res) {
        P.busy(hold, false);
        if (res.ok) { d.close(); return o.done(said(res.data)); }
        // What is on the screen is not what there is: nothing more can be done from here but to look again.
        over = /^(refund_changed|refund_by_hand|not_refundable|other_environment|not_found)$/.test(A.errorOf(res).code);
        hold.hidden = over;
        if (over) { cancel.textContent = 'Close'; cancel.focus(); }
        err(res.status === 0 ? P.noAnswer('this refund may or may not have gone. Hold again: it is never sent twice.') : P.messageFor(res));
      });
    }
    var leave = function () { d.close(); }, back = d.onclose;
    window.addEventListener('hashchange', leave);
    d.onclose = function () { window.removeEventListener('hashchange', leave); back(); if (over) o.done(null); };
    d.showModal();
    cancel.focus();
  }

  // ---------------------------------------------------------------- is PayPal ready?
  var PART = { built: 'Checkout, receipts and refunds', keys: 'Client ID and secret', mode: 'Sandbox or live', webhook: 'Notifications from PayPal', links: 'Links in emails' };
  /** What a line says, by its code. l: the line; r: the whole answer. */
  var SAYS = {
    built: { ready: 'Built, and always ready.' },
    keys: {
      set: 'Set. Check now asks PayPal whether it takes them.',
      accepted: 'PayPal takes them.',
      refused: 'PayPal does not take them. Copy both again from the same app, and look that it is the right one: sandbox or live.'
    },
    mode: {
      unknown: 'PAYPAL_ENV must say sandbox or live. It says something else.',
      fits: function (l) { return l.want === 'live' ? 'Live, on the live site: real money.' : 'Sandbox, away from the live site: test money.'; },
      sandbox_on_live: 'Sandbox, on the live site: nobody can really pay. PAYPAL_ENV must say live, with the live app\'s keys.',
      live_on_preview: 'Live, but this is not the live site: a test here would take real money. PAYPAL_ENV must say sandbox, with the sandbox app\'s keys.'
    },
    webhook: {
      set: 'Set. Check now asks PayPal where they go.',
      waiting: 'Set. It is checked once PayPal takes the client ID and secret.',
      ready: 'They come here, and every event is there.',
      ready_preview: 'They are sent here, and every event is there. A preview can be behind Vercel\'s sign-in, which keeps PayPal out: docs/paypal.md says how to let it in. Paying and refunds work without.',
      not_found: 'PayPal has no webhook with this ID in this app. Copy PAYPAL_WEBHOOK_ID again.',
      other_address: function (l, r) { return 'They go to another address. In PayPal it must be ' + r.address + '.' + (l.missing ? ' Events missing there: ' + l.missing.join(', ') + '.' : ''); },
      events: function (l) { return 'Events missing in PayPal: ' + l.missing.join(', ') + '.'; }
    },
    links: {
      on: 'Passes and reminders carry the link to pay.',
      missing: 'Not set: SITE_URL. Emails carry no link to pay until then.',
      email_off: 'Email is off, so nobody is sent a link to pay.',
      preview: 'None from here: nothing is emailed except from the live site.'
    }
  };
  function says(l, r) {
    var s = SAYS[l.part][l.code];
    return typeof s === 'function' ? s(l, r) : s ||
      (l.code === 'missing' ? 'Not set: ' + (l.missing || [l.part === 'mode' ? 'PAYPAL_ENV' : 'PAYPAL_WEBHOOK_ID']).join(' and ') + '.' : 'PayPal did not answer. Check again in a minute.');
  }
  function mark(ok, word) {
    return h('span', { class: 'lk-status lk-24' + (ok ? ' lk-ok' : ok === false ? ' lk-sun' : ' lk-quiet') }, [h('span', { class: 'lk-sign', 'aria-hidden': 'true', text: ok ? '✓' : ok === false ? '!' : '?' }), word]);
  }
  /** The values that are not set, in the order they are found: what each is, and where in PayPal. */
  function values(r) {
    var by = {}, live;
    r.lines.forEach(function (l) { by[l.part] = l; });
    live = by.mode.want === 'live';
    // The names of the two keys are never written in a browser file (test/public-pay.test.js): the server's answer has them.
    var place = 'developer.paypal.com, Apps & Credentials, ' + (live ? 'Live' : 'Sandbox') + ', your app: ';
    var list = (by.keys.missing || []).map(function (name) { return [true, name, /ID$/.test(name) ? place + 'the Client ID.' : 'The same page: the Secret.']; }).concat([
      [/^(missing|unknown)$/.test(by.mode.code), 'PAYPAL_ENV', 'The word ' + by.mode.want + '.'],
      [by.webhook.code === 'missing', 'PAYPAL_WEBHOOK_ID', 'The same page, Webhooks: add one for ' + r.address + ' with the events in the guide, and copy its Webhook ID.']
    ]).filter(function (v) { return v[0]; });
    return !list.length ? [] : [
      h('h3', { class: 'lbl', text: list.length > 1 ? 'The ' + ['two', 'three', 'four'][list.length - 2] + ' values it waits for' : 'The value it waits for' }),
      h('ol', { class: 'pr-vals' }, list.map(function (v) { return h('li', null, [h('b', { text: v[1] }), h('span', { text: v[2] })]); })),
      h('p', { class: 'hint', text: 'Each goes into Vercel: the project suncirc, Settings, Environment Variables, for ' + (live ? 'Production' : 'Preview') + ' only. Then deploy again. A key is never typed in here.' })
    ];
  }

  /** "The guide", which opens under the card's buttons, and is still open when Check now has drawn the card again. */
  var guides = {};
  function guideOf(name, box) {
    var b = h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', 'aria-controls': box.id, text: 'The guide', onclick: function () { guides[name] = !guides[name]; show(); } });
    function show() {
      b.setAttribute('aria-expanded', String(!!guides[name]));
      box.hidden = !guides[name];
      if (box.hidden || box.firstChild) return;
      box.textContent = 'Opening…';
      P.guideFiles.load().then(function (ok) {
        if (!ok) P.note('The guide could not open. Refresh to try again.');
        return ok && P.drawGuide(box, name);
      }).then(function (ok) { if (!ok) { box.textContent = ''; guides[name] = false; show(); } });
    }
    show();
    return b;
  }

  /** A way of paying's card on Payments: open while something is missing, until it is closed here for that. o: { title, key:
   *  what its being closed is kept under, state, ok, ready, head, more, rows: [name, line, words], after: what follows them,
   *  acts: more buttons, guide: its name, asked, check(): a promise of an answer, then(d): draws it, and answers what to say }. */
  function readyCard(box, o) {
    var shut = false, guide = h('div', { class: 'gd', id: 'gd-' + o.guide, role: 'region', hidden: true });
    box.hidden = false;
    box.textContent = '';
    try { shut = localStorage.getItem(o.key) === o.state; } catch (e) { /* not kept */ }
    var check = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: 'Check now', onclick: function () {
      P.busy(check, true);
      o.check().then(function (res) {
        P.busy(check, false);
        if (!res.ok) return P.failed(res);
        if (P.state.screen !== 'payments') return;
        var words = o.then(res.data);
        box.querySelector('.lk-fold').open = true;
        box.querySelector('button').focus();
        P.note(words);
      });
    } });
    var fold = h('details', { class: 'pr lk-fold', ontoggle: function () {
      try { if (fold.open) localStorage.removeItem(o.key); else localStorage.setItem(o.key, o.state); } catch (e) { /* not kept */ }
    } }, [
      h('summary', null, [o.title, mark(o.ok ? o.ready || null : false, o.ok && !o.ready ? 'Not checked' : o.ready ? 'Ready' : 'Not yet')]),
      h('div', { class: 'pr-in lk-panel' }, [
        h('p', { class: 'pr-head' }, [h('b', { text: o.head }), o.more]),
        h('dl', { class: 'setup' }, o.rows.map(function (r) {
          var l = r[1];
          return h('div', { class: 'su-row' }, [
            h('dt', null, [h('b', { text: r[0] }), mark(l.ok, l.ok ? 'Ready' : l.ok === false ? 'Not yet' : l.code === 'preview' ? 'Not here' : 'Not known')]),
            h('dd', { text: r[2] })
          ]);
        }))
      ].concat(o.after || [], h('div', { class: 'pm-acts' }, [check].concat(o.acts || [], guideOf(o.guide, guide))),
        h('p', { class: 'hint', text: o.asked }), guide))
    ]);
    fold.open = !o.ok && !shut;
    box.appendChild(fold);
  }

  /** p: the overview's paypal. */
  function drawReady(box, p) {
    var r = P.state.ready || p, w = P.paypalWords(p);
    if (!r || !r.lines) { box.hidden = true; return; }
    readyCard(box, {
      title: 'Is PayPal ready?', key: 'sc-pp-closed', state: r.state, ok: w.ok, ready: w.ok && r.state === 'ready', head: w.head, more: w.more,
      rows: r.lines.map(function (l) { return [PART[l.part], l, says(l, r)]; }), after: values(r), guide: 'paypal',
      asked: r.checked_at ? 'Asked PayPal ' + D.when(r.checked_at) + '.' : 'PayPal has not been asked since this page was opened.',
      check: A.checkPayPal, then: function (d) { P.state.ready = d; drawReady(box, p); return P.paypalWords(p).head; }
    });
  }

  P.add({ drawRefunds: drawRefunds, drawReady: drawReady, readyCard: readyCard });
})();
