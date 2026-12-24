/* PayPal (step 50), for owners: the money that goes back through it. What of a payment went back, what is on its way, and
   the button that sends the rest, on a sign-up, on its receipt and on a payment to check. The button opens the one alert
   that is held as well: how much, who gets it and that it cannot be undone, and then the hold. docs/paypal.md, "Refunds".

   Loaded with Payments' own files, or the first time a sign-up paid online opens (admin.js's refunds()). A classic
   script: it adds drawRefunds to SCPORTAL. Every call goes through window.SCADMIN (api.js), and everything the server
   sends goes on the page as text, never as HTML. */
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
        (!p.paid_this || !cents ? '' : cents === left ? ' The sign-up is then marked refunded.' : ' The sign-up stays paid.') + (p.environment === 'sandbox' ? ' It is test money.' : '');
    }
    d.textContent = '';
    d.appendChild(h('div', { class: 'adm-dlg-in' }, [
      h('header', { class: 'adm-dlg-h lk-head' }, [h('h2', { id: 'rf-h', text: 'Refund through PayPal?' })]),
      h('div', { class: 'adm-dlg-b' }, [
        h('fieldset', { class: 'fld' }, [h('legend', { class: 'lbl', text: 'How much?' }),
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

  P.add({ drawRefunds: drawRefunds });
})();
