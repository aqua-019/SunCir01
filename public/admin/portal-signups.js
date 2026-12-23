/* Step 25 on the event screen: the Waitlist part (#event/<slug>/waitlist: who is waiting, offering a spot, removing
   with Undo, and for owners the waitlist's own CSV) and a sign-up's team note (the open sign-up's "Team note" box, and
   the mark on its row). Also the open sign-up's pass email line and its button to send the pass again, moved here from
   portal-event.js in step 25 to keep that file under 1,000 lines, and from step 33 Remove's alert (removeAlert) and from
   step 47 its PayPal lines (regFlags), for the same reason.

   Adds to SCPORTAL: loadWaitlist, drawWaitlist, noteBox, noteTag, passBox, removeAlert, regFlags. Takes from SCPORTAL: what portal.js adds, as
   listed below; from portal-event.js, runReg and renderList. Shares: ev (portal-event.js; the Waitlist part keeps its own
   state in ev.wl, made here, and a note being typed in ev.drafts, as every box on the open sign-up does).

   A classic script, loaded on demand with the event screen's files (SCREEN_FILES in admin.js), after signups.js. Every
   call to the server goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text,
   never as HTML. A waitlist entry and a note are personal: nothing here is logged or kept anywhere but on the page. */
(function () {
  'use strict';
  var A = window.SCADMIN, S = window.SCSIGNUPS;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, h = D.h, when = D.when, plural = D.plural, mailto = D.mailto, lower = D.lower, keepPlace = D.keepPlace,
    putBack = D.putBack, ask = D.ask, dollars = D.dollars;
  var state = P.state, bound = P.bound, status = P.status, note = P.note, loading = P.loading, loaded = P.loaded,
    handled = P.handled, failed = P.failed, busy = P.busy, isOwner = P.isOwner, reasonText = P.reasonText,
    resumeText = P.resumeText, flagText = P.flagText, captureLine = P.captureLine;
  // From the other files, found in SCPORTAL when called.
  var runReg = P.late('runReg'), renderList = P.late('renderList');
  var ev;
  P.watch('ev', function (v) { ev = v; });

  // ---------------------------------------------------------------- the Waitlist part
  // Like the other parts it loads on its own and reloads every minute while it shows. A change (an offer, a removal)
  // shows nothing changed until the server answers; then the list is what the server sent.
  function wl() {
    if (!ev.wl) ev.wl = { data: null, sig: null, gen: 0, loadedAt: 0, saving: false, again: false, picked: {}, msg: null, err: null };
    return ev.wl;
  }

  function loadWaitlist(manual) {
    var mine = ev, w = wl();
    if (!mine.slug) return;
    if (w.saving) { w.again = true; return; }
    var gen = ++w.gen;
    if (manual) loading();
    A.waitlist(mine.slug).then(function (res) {
      if (ev !== mine || w.gen !== gen || state.screen !== 'event') return;
      if (!res.ok || !res.data) {
        if (handled(res)) return;
        if (manual || !w.data) failed(res);
        if (!w.data) { w.err = P.messageFor(res); drawWaitlist(); }
        return;
      }
      if (manual) loaded();
      w.loadedAt = Date.now();
      w.err = null;
      var sig = JSON.stringify(res.data);
      if (sig === w.sig) return;
      w.sig = sig;
      w.data = res.data;
      drawWaitlist();
    });
  }

  function drawWaitlist() {
    var box = bound('waitlist')[0];
    if (!box || !ev.slug) return;
    var w = wl(), d = w.data;
    var keep = keepPlace(box, 'data-wl');
    box.textContent = '';
    if (!d) {
      box.appendChild(w.err ? h('p', { class: 'msg-err', role: 'alert', text: w.err }) : h('p', { class: 'hint', text: 'Loading the waitlist…' }));
      return;
    }
    var c = d.counts, entries = d.entries;
    // picks of people since signed up, or gone, are forgotten
    var ids = S.picked(entries, w.picked);
    w.picked = {};
    ids.forEach(function (id) { w.picked[id] = true; });
    var kids = [
      h('p', { class: 'wl-line' + (S.spotFree(c) ? ' free' : ''), id: 'wl-line', tabindex: '-1', text: S.waitLine(c) + '.' }),
      h('p', { class: 'hint', text: 'Offering a spot emails each person a link to sign up. Spots go first come, first served: the offer holds no place.' })
    ];
    if (d.email && d.email.configured === false) {
      kids.push(h('p', { class: 'lk-note', text: 'Email is off here. Offering a spot still marks them offered, but no email goes: call or text them instead.' }));
    }
    if (w.msg) kids.push(h('p', { class: 'msg-err', role: 'alert', text: w.msg }));
    if (!entries.length) {
      kids.push(h('p', { class: 'hint', text: 'Nobody is on the waitlist now.' }));
    } else {
      var n = ids.length;
      kids.push(h('div', { class: 'row wl-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-k': 'wl:offer', disabled: w.saving || !n, 'aria-busy': w.saving ? 'true' : null,
          text: w.saving ? 'Saving…' : n ? 'Offer a spot to ' + plural(n, 'person', 'people') : 'Offer a spot', onclick: function () { offer(this); } }),
        h('span', { class: 'hint', text: n ? '' : 'Tick the people to offer a spot to.' })
      ]));
      kids.push(h('ul', { class: 'wl-list lk-rows' }, entries.map(function (e) { return entryRow(e, w); })));
    }
    if (isOwner() && entries.length) {
      kids.push(h('div', { class: 'row wl-export' }, [
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', 'data-k': 'wl:export', text: 'Export the waitlist', onclick: onExport }),
        h('span', { class: 'hint', text: 'A CSV of the waitlist only, apart from the sign-ups.' })
      ]));
    }
    box.appendChild(h('section', { class: 'wl-part', 'aria-labelledby': 'wl-line' }, kids));
    putBack(box, 'data-wl', keep);
  }

  // "Joined Dec 14, 4:05 PM · spot offered Dec 15, 9:00 AM by Jordan"
  function stateLine(e) {
    var bits = ['Joined ' + when(e.joined_at)];
    if (e.offered_at) bits.push('spot offered ' + when(e.offered_at) + (e.offered_by ? ' by ' + e.offered_by : '') + (e.offers > 1 ? ' (' + e.offers + ' times)' : ''));
    if (e.signed_up_at) bits.push('signed up ' + when(e.signed_up_at) + (e.pass_code ? ', pass ' + e.pass_code : ''));
    return bits.join(' · ');
  }

  // How the last offer email went, when it did not simply go.
  function offerMailLine(e) {
    var m = e.offer_email;
    if (!m || !m.status || e.state === 'signed_up') return null;
    if (m.status === 'sent') return h('p', { class: 'hint', text: 'Offer email sent ' + when(m.at) + '.' });
    if (m.status === 'queued') return h('p', { class: 'hint', text: 'Offer email on its way.' });
    return h('p', { class: 'wl-mail', text: 'Offer email not sent: ' + lower(reasonText(m.reason)) + '. Call or text them instead.' });
  }

  // A waitlist entry's state as a chip (step 33): waiting is a quiet chip, offered gold, signed up green.
  var WL_CHIP = { 'wl-waiting': 'lk-status lk-quiet', 'wl-offered': 'lk-status lk-gold', 'wl-signed': 'lk-status lk-ok' };

  function entryRow(e, w) {
    var st = S.stateOf(e), can = S.canOffer(e), href = mailto(e.email, 'Sunset Circuit: ' + w.data.event.name);
    return h('li', { class: 'wl ' + st.cls, 'data-wl': e.id }, [
      can ? h('label', { class: 'wl-pick' }, [
        h('input', { type: 'checkbox', class: 'lk-check', 'data-k': 'wl:pick:' + e.id, checked: !!w.picked[e.id], disabled: w.saving, onchange: function (x) {
          if (x.target.checked) w.picked[e.id] = true; else delete w.picked[e.id];
          drawWaitlist();
        } }),
        h('span', { class: 'sr', text: 'Pick ' + e.name + ' to offer a spot' })
      ]) : h('span', { class: 'wl-pick', 'aria-hidden': 'true' }),
      h('div', { class: 'wl-main' }, [
        h('p', { class: 'wl-who' }, [h('b', { text: e.name }), ' ', h('span', { class: WL_CHIP[st.cls] + ' lk-24', text: st.word }), ' ',
          h('small', { text: S.peopleText(e.adults, e.youth) })]),
        h('p', { class: 'wl-contact' }, [href ? h('a', { href: href, text: e.email }) : e.email,
          e.phone ? ' · ' : null, e.phone ? h('a', { href: 'tel:' + e.phone.replace(/[^\d+]/g, ''), text: e.phone }) : null]),
        h('p', { class: 'hint', text: stateLine(e) }),
        offerMailLine(e),
        h('div', { class: 'row wl-row-acts' }, [
          h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', 'data-k': 'wl:rm:' + e.id, disabled: w.saving, text: 'Remove',
            'aria-label': 'Remove ' + e.name + ' from the waitlist', onclick: function () { removeEntry(e); } })
        ])
      ])
    ]);
  }

  // Sends one change; done(mine, w, data) says what happened. Nothing on the list changes until the answer.
  function change(call, done, failText) {
    var mine = ev, w = wl();
    if (w.saving) return;
    w.saving = true;
    w.gen++; // a reload already on its way would bring back the list as it was
    w.msg = null;
    drawWaitlist();
    call().then(function (res) {
      w.saving = false;
      if (ev !== mine || !state.me) return;
      if (res.ok && res.data) done(mine, w, res.data);
      else if (!handled(res)) {
        w.msg = res.status === 0 ? failText.offline : failText.lead + ' ' + (A.errorOf(res).message || 'Something went wrong.');
        status(w.msg);
        w.again = true;
      }
      if (state.screen === 'event' && mine.part === 'waitlist') drawWaitlist();
      if (w.again) { w.again = false; loadWaitlist(false); }
    });
  }

  function offer(btn) {
    var w = wl(), d = w.data;
    if (!d) return;
    var ids = S.picked(d.entries, w.picked);
    if (!ids.length) return status('Tick the people to offer a spot to.');
    if (ids.length > S.OFFER_MAX) return status('Offer a spot to at most ' + S.OFFER_MAX + ' people at a time.');
    var c = d.counts;
    ask({ title: 'Email ' + plural(ids.length, 'person', 'people') + ' a link to sign up for ' + d.event.name + '?',
      text: (c.spots_free === 0 ? 'No spot is free right now. ' : '') + 'Spots go first come, first served: the email does not hold a place.',
      yes: 'Offer a spot', from: btn }, function () { reallyOffer(ids); });
  }
  function reallyOffer(ids) {
    status('Offering a spot…');
    change(function () { return A.waitlistOffer(ev.slug, ids); }, function (mine, w2, r) {
      w2.picked = {};
      if (r.waitlist) { w2.data = Object.assign({}, r.waitlist, { email: r.email }); w2.sig = null; } else w2.again = true;
      note(offerNote(r));
    }, {
      offline: 'Not confirmed: the portal could not be reached, so the offer may or may not have gone. Look at the list once it reloads before you offer again.',
      lead: 'Not offered.'
    });
  }

  function offerNote(r) {
    var n = r.offered, m = r.emails || {};
    if (!n) return r.skipped ? 'Nobody to offer: they have signed up already.' : 'Nothing changed.';
    var text = 'Offered a spot to ' + plural(n, 'person', 'people') + '.';
    if (m.sent === n) return text + (n === 1 ? ' The email went.' : ' Every email went.');
    if (r.email && r.email.configured === false) return text + ' Email is off here, so no email went: call or text them.';
    return text + ' ' + (m.sent || 0) + ' of ' + n + ' emails went: see each one below.';
  }

  function removeEntry(e) {
    var hadFocus = document.activeElement && document.activeElement.getAttribute('data-k') === 'wl:rm:' + e.id;
    change(function () { return A.waitlistRemove(e.id); }, function (mine, w, r) {
      w.data.entries = w.data.entries.filter(function (x) { return x.id !== e.id; });
      if (r.counts) w.data.counts = r.counts;
      delete w.picked[e.id];
      w.sig = null;
      toast('Removed ' + e.name + ' from the waitlist.', function () { restore(e, mine); }, hadFocus);
    }, {
      offline: 'Not confirmed: the portal could not be reached, so they may or may not have been removed. The list reloads when the connection is back.',
      lead: 'Not removed.'
    });
  }

  // Undo: the entry comes back as it was. The server keeps a removed entry 10 minutes.
  function restore(e, mine) {
    if (ev !== mine) return;
    change(function () { return A.waitlistRestore(e.id); }, function (m, w) {
      w.again = true;
      note('Put ' + e.name + ' back on the waitlist.');
    }, {
      offline: 'Not confirmed: the portal could not be reached, so they may or may not be back on the list. It reloads when the connection is back.',
      lead: 'Not put back.'
    });
  }

  function onExport(x) {
    var btn = x.currentTarget;
    busy(btn, true);
    status('Preparing the CSV…');
    A.waitlistExport(ev.slug).then(function (res) {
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

  // ---- the toast with Undo: one at a time, above the status line, for 10 seconds
  var toastEl = null, toastTimer = 0;
  function toast(text, undo, focusIt) {
    if (!toastEl) {
      toastEl = h('div', { class: 'pt-toast lk-toast lk-bottom', role: 'status' });
      document.body.appendChild(toastEl);
    }
    clearTimeout(toastTimer);
    toastEl.textContent = '';
    var undoBtn = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Undo', onclick: function () { hideToast(); undo(); } });
    toastEl.appendChild(h('span', { text: text }));
    toastEl.appendChild(undoBtn);
    if (focusIt) undoBtn.focus();
    toastTimer = setTimeout(hideToast, 10000);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    if (!toastEl) return;
    var had = toastEl.contains(document.activeElement);
    toastEl.textContent = '';
    var line = $('#wl-line');
    if (had && line) line.focus();
  }

  // ---------------------------------------------------------------- a sign-up's team note
  // One note per sign-up, for the team only: never emailed, never on the site. Owners and staff write and change it.
  // What is typed stays in ev.drafts until the server has saved it, so a reload of the list keeps it.
  function noteBox(r) {
    var k = r.id + ':note', id = 'f-' + r.id + '-note';
    var typed = Object.prototype.hasOwnProperty.call(ev.drafts, k);
    var left = h('span', { class: 'hint note-left' });
    function count(v) { var n = S.NOTE_MAX - S.noteLength(v); left.textContent = n < 0 ? (-n) + ' over the limit' : n + ' left'; }
    var area = h('textarea', { id: id, class: 'lk-field', 'data-k': k, rows: '3', maxlength: String(S.NOTE_MAX), autocomplete: 'off', oninput: function (x) {
      ev.drafts[k] = x.target.value;
      count(x.target.value);
    } });
    area.value = typed ? ev.drafts[k] : (r.team_note || '');
    count(area.value);
    var by = r.team_note ? 'Written ' + when(r.team_note_at) + (r.team_note_by ? ' by ' + r.team_note_by : '') + '.' : 'No note yet.';
    var form = h('form', { class: 'note-form', novalidate: true, onsubmit: function (x) {
      x.preventDefault();
      var text = S.noteText(Object.prototype.hasOwnProperty.call(ev.drafts, k) ? ev.drafts[k] : (r.team_note || ''));
      if (S.noteLength(text) > S.NOTE_MAX) return noteError(r, 'A note can be up to ' + S.NOTE_MAX + ' characters. Shorten it.');
      if (text === (r.team_note || '')) {
        delete ev.drafts[k];
        renderList();
        return note('Nothing to change: the note already says that.');
      }
      runReg(r, r.id + ':note-save', function () { return A.registrationNote(r.id, text); }, function (mine, d) {
        delete mine.drafts[k];
        if (!d.changed) return 'Nothing to change: the note already says that.';
        return text ? 'Note saved.' : 'Note removed.';
      });
    } }, [
      h('label', { for: id, class: 'lbl', text: 'Team note' }),
      h('p', { class: 'hint', text: 'Only the team sees it: never emailed, never on the site. Leave it empty to remove it.' }),
      area,
      h('div', { class: 'row note-acts' }, [
        h('button', { type: 'submit', class: 'lk-btn lk-ledge lk-40', 'data-k': r.id + ':note-save', text: 'Save note' }),
        left
      ]),
      h('p', { class: 'hint', text: by })
    ]);
    return h('section', { class: 'reg-teamnote fld', 'aria-label': 'Team note' }, [form]);
  }

  function noteError(r, text) {
    ev.errors[r.id] = text;
    status(text);
    renderList();
  }

  // The mark on a sign-up's row in the list.
  function noteTag(r) { return r.team_note ? h('span', { class: 'lk-tag lk-24 has-note', text: 'Note' }) : null; }

  // ---------------------------------------------------------------- the pass email of one sign-up, and sending it again
  // (owners and staff): beside the team's note on the open sign-up (moved here from portal-event.js in step 25).
  function passBox(r) {
    var pe = r.pass_email;
    if (pe === undefined) return null; // the line could not be read this time: say nothing rather than something wrong
    var k = r.id + ':pass-again', label = 'Email the pass again', text;
    if (!pe) {
      text = 'Never tried.';
      label = 'Email the pass';
    } else {
      var bits = [];
      if (pe.status === 'sent') bits.push('Sent ' + when(pe.at) + (pe.sent_to_current ? '.' : ', to an earlier address.'));
      else if (pe.status === 'queued') bits.push('On its way.');
      else if (pe.status) bits.push((pe.status === 'failed' ? 'Failed' : 'Not sent') + (pe.at ? ' ' + when(pe.at) : '') + ': ' + lower(reasonText(pe.reason)) + '.');
      if (pe.status !== 'sent' && pe.last_sent_at) bits.push('Last sent ' + when(pe.last_sent_at) + (pe.sent_to_current ? '.' : ', to an earlier address.'));
      if (!pe.last_sent_at) label = 'Email the pass';
      else if (!pe.sent_to_current) label = 'Send the pass to the new address';
      text = bits.join(' ');
    }
    return h('section', { class: 'reg-passmail' }, [
      h('p', null, [h('b', { text: 'Pass email: ' }), text]),
      h('div', { class: 'row' }, [
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', 'data-k': k, text: label, onclick: function () { resendPass(r, k); } }),
        h('span', { class: 'hint', text: 'To ' + (r.contact_email || 'no address') })
      ])
    ]);
  }

  // A new request id for every press: the button is busy until the answer, and the server refuses a second pass to
  // the same sign-up within a minute, so a double tap sends one.
  function resendPass(r, key) {
    runReg(r, key, function () { return A.resendPass(r.id, A.newId()); }, function (mine, d) {
      mine.again = true; // reload, so the pass email line shows this one
      if (d.status === 'sent') return d.replayed ? 'That pass had already gone.' : 'Pass emailed to ' + r.contact_email + '.';
      if (d.status === 'queued') return 'The pass is on its way.';
      var why = d.reason === 'daily_quota_exceeded' && d.resume_at
        ? 'the daily email limit is reached. Try again after ' + resumeText(d.resume_at)
        : lower(reasonText(d.reason));
      mine.errors[r.id] = 'The pass was not sent: ' + why + '.';
      status(mine.errors[r.id]);
      return null;
    }, function (mine, res) {
      if (res.status === 0) {
        return 'Not confirmed: the portal could not be reached, so the pass may or may not have gone. Look at the pass email line ' +
          'once the list reloads before you press again.';
      }
      return 'The pass was not sent. ' + (A.errorOf(res).message || 'Something went wrong.');
    });
  }

  // Step 33: Remove (owners), moved here from portal-event.js to keep that file under 1,000 lines. An alert, Cancel
  // first and Remove last (a Ledge): what is lost, what was paid (paidWords, from portal-event.js), and the last four of the
  // pass code and why, as before.
  function removeAlert(r, k, paidWords) {
    var d = $('#rm-dlg');
    if (!d) {
      d = h('dialog', { id: 'rm-dlg', class: 'adm-dlg rm-dlg lk-window lk-solid', role: 'alertdialog', 'aria-labelledby': 'rm-dlg-h', 'aria-describedby': 'rm-dlg-s' });
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
      document.body.appendChild(d);
    }
    d.onclose = function () { var b = $('[data-k="' + k + '"]'); if (b) b.focus(); };
    var n = r.people.length, last4 = window.SCENTRANTS.normCode(r.pass_code).slice(-4);
    var err = h('p', { class: 'msg-err', role: 'alert', hidden: true });
    var code = h('input', { id: 'rm-code', class: 'lk-field', type: 'text', maxlength: '20', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
    var reason = h('input', { id: 'rm-reason', class: 'lk-field', type: 'text', maxlength: '200', autocomplete: 'off', 'aria-describedby': 'rm-reason-h' });
    function fail(text) { err.textContent = text; err.hidden = false; }
    var form = h('form', { class: 'rm-form', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      if (window.SCENTRANTS.normCode(code.value) !== last4) { fail('Those are not the last four characters of this pass code. Check the pass code on the sign-up.'); return code.focus(); }
      var why = String(reason.value).trim();
      if (!why) { fail('Say why it is being removed.'); return reason.focus(); }
      if (why.length > 200) { fail('The reason is over 200 characters. Shorten it.'); return reason.focus(); }
      var seen = r.payment_status;
      d.close();
      runReg(r, k, function () { return A.removeRegistration(r.id, why, seen); }, function (mine) {
        mine.data.registrations = mine.data.registrations.filter(function (x) { return x.id !== r.id; });
        if (mine.openId === r.id) mine.openId = null;
        Object.keys(mine.drafts).forEach(function (x) { if (x.indexOf(r.id + ':') === 0) delete mine.drafts[x]; });
        return 'Removed the sign-up ending ' + last4 + '. ' + plural(n, 'place is', 'places are') + ' free again.';
      });
    } }, [
      paidWords ? h('p', { class: 'lk-note rm-paid', text: paidWords }) : null,
      h('p', { class: 'hint', text: 'Their privacy note, if they left one, is deleted with it. In the email history their address is ' +
        'blanked, and so is the text of their pass email and of any team notice about them: the history keeps only whether each email went, and when.' }),
      err,
      h('div', { class: 'fld' }, [h('label', { for: 'rm-code', text: 'Last four characters of the pass code' }), code]),
      h('div', { class: 'fld' }, [h('label', { for: 'rm-reason', text: 'Why it is being removed' }), reason,
        h('p', { class: 'hint', id: 'rm-reason-h', text: 'Kept in the team log with the pass code and the numbers, without names or contact details.' })]),
      h('div', { class: 'lk-alert-acts rm-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Cancel', onclick: function () { d.close(); } }),
        h('button', { type: 'submit', class: 'lk-btn lk-ledge lk-48', text: 'Remove' })
      ])
    ]);
    d.textContent = '';
    d.appendChild(h('div', { class: 'adm-dlg-in' }, [
      h('header', { class: 'adm-dlg-h lk-head' }, [h('div', null, [
        h('p', { class: 'kicker', text: 'Pass …' + last4 + ' · ' + plural(n, 'person', 'people') }),
        h('h2', { id: 'rm-dlg-h', text: 'Remove this sign-up?' })
      ])]),
      h('div', { class: 'adm-dlg-b' }, [
        h('p', { id: 'rm-dlg-s', text: 'This deletes the sign-up and its ' + plural(n, 'person', 'people') + ' and frees ' + plural(n, 'place', 'places') +
          ' at once. It cannot be undone: to put them back, they sign up again on the public page.' }),
        form
      ])
    ]));
    if (!d.open) d.showModal();
    code.focus();
  }

  // ---------------------------------------------------------------- the open sign-up's PayPal lines
  // The sign-up's PayPal flags in plain words (owners mark one dealt with), and a payment still clearing.
  function regFlags(r, owner) {
    var out = [];
    if (!r.paypal) return out;
    r.paypal.flags.forEach(function (f) {
      var k = r.id + ':flag:' + f.payment_id;
      out.push(h('div', { class: 'lk-note flag-box', role: 'note' }, [
        h('p', { class: 'flag-h' }, [h('span', { class: 'lk-status lk-err' }, [h('span', { class: 'lk-sign', 'aria-hidden': 'true', text: '!' }), 'PayPal flag']), h('span', { text: flagText(f) })]),
        captureLine(f) ? h('p', { class: 'hint flag-cap', text: captureLine(f) }) : null,
        owner ? h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-k': k, text: 'Mark as dealt with', onclick: function () {
          ask({ title: 'Mark this PayPal payment as dealt with?', text: 'Nothing changes in PayPal or on the sign-up.', yes: 'Mark as dealt with', from: this }, function () {
            runReg(r, k, function () { return A.resolvePayment(f.payment_id); }, function (mine, d) {
              mine.again = true;
              return d.changed ? 'Marked as dealt with.' : 'Already dealt with.';
            });
          });
        } }) : null
      ]));
    });
    var clearing = r.paypal.payments.filter(function (p) { return p.status === 'pending'; });
    if (clearing.length && r.payment_status === 'unpaid') {
      out.push(h('p', { class: 'lk-note', text: 'A PayPal payment of ' + dollars(clearing[0].amount_cents) +
        ' is still clearing in PayPal. The sign-up is marked paid by itself once PayPal completes it: do not take money for it at check-in meanwhile.' }));
    }
    return out;
  }

  P.add({ loadWaitlist: loadWaitlist, drawWaitlist: drawWaitlist, noteBox: noteBox, noteTag: noteTag, passBox: passBox,
    removeAlert: removeAlert, regFlags: regFlags });
})();
