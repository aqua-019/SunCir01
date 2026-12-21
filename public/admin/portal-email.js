/* Emailing entrants (owners): the words for a recipient's state, a message sent batch by batch, the composer on an
   event's Sign-ups part ("Email entrants"), and the Email tab's history (#email) with Continue, Stop and Try again.

   Also picking sign-ups by hand for an email, the boxes on the event's list (step 23 moved them here from
   portal-event.js).

   Adds to SCPORTAL: cancelRuns, freshMail, picking, composeButton, toggleCompose, drawMail, updateMail,
   freshMailList, loadEmails, pickBox, pickAllBox, allShowingPicked, selectShowing. Takes from SCPORTAL: what
   portal.js adds, as listed below; from the other files, renderList, visibleRegs (portal-event.js). Shares: ev
   (portal-event.js), mailList (replaced here). Replaces (with P.share): passRun (portal-today.js).

   A classic script, after portal.js and before admin.js (index.html loads them in order). Every call to the server
   goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, $all = D.$all, h = D.h, when = D.when, day = D.day, plural = D.plural, lower = D.lower, row = D.row;
  var state = P.state, bound = P.bound, messageFor = P.messageFor, status = P.status, note = P.note,
    loading = P.loading, loaded = P.loaded, handled = P.handled, failed = P.failed, busy = P.busy,
    setEmailNotice = P.setEmailNotice, reasonText = P.reasonText, IDLE_MAX = P.IDLE_MAX, resumeText = P.resumeText,
    limitText = P.limitText, pause = P.pause;
  // From the other files, found in SCPORTAL when called (a file may load after this one).
  var renderList = P.late('renderList'), visibleRegs = P.late('visibleRegs');
  // Shared with other files (see portal.js): this file's copy follows every P.share.
  var ev;
  P.watch('ev', function (v) { ev = v; });

  // ---------------------------------------------------------------- email: words, times and counts
  var KIND_WORD = { event_message: 'To entrants', pass: 'Pass', team_notice: 'Team notice', test: 'Test', waitlist: 'Waitlist', waitlist_offer: 'Spot offered',
    reply: 'Reply' };
  var RCPT_WORD = { sent: 'Sent', failed: 'Failed', skipped: 'Not sent', queued: 'Queued' };
  var AUDIENCE_WORD = { all: 'Everyone on the event', unpaid: 'Unpaid sign-ups', selected: 'Sign-ups picked by hand',
    volunteers: 'Everyone who offered to volunteer', volunteers_confirmed: 'Confirmed volunteers' };
  function volunteerAudience(a) { return a === 'volunteers' || a === 'volunteers_confirmed'; }
  // Resend counts a day in UTC: the next midnight UTC is when the daily limit starts again.
  function nextMidnightUTC() {
    var n = new Date();
    return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1)).toISOString();
  }
  function countsLine(c) {
    var bits = [c.sent + ' sent'];
    if (c.failed) bits.push(c.failed + ' failed');
    if (c.not_sent) bits.push(c.not_sent + ' not sent');
    if (c.queued) bits.push(c.queued + ' still queued');
    return bits.join(' · ') + ' (' + plural(c.total, 'email', 'emails') + ')';
  }

  // ---------------------------------------------------------------- sending a message to entrants, batch by batch
  // A saved message is sent by asking the server for one small batch after another. A run does that in this tab until
  // none is left, a limit is reached, the message is stopped or a call fails, and the screens show how far it has got,
  // whichever screen is open. Closing the tab leaves the rest queued: the message waits at the top of the Email history
  // with Continue. The server never sends one email twice, so Continue from two tabs at once is safe.
  var runs = {};

  function cancelRuns() { runs = {}; P.share('passRun', null); }

  function runChanged() {
    if (state.screen === 'event') updateMail();
    if (state.screen === 'email') drawUnfinished();
  }

  function drive(id, row) {
    var old = runs[id];
    if (old && old.state === 'sending') return old;
    var run = runs[id] = { id: id, state: 'sending', email: row || (old && old.email) || null, error: null, quota: null, resumeAt: null, idle: 0, halt: false, inflight: false };
    runChanged();
    step(run);
    return run;
  }

  function step(run) {
    run.inflight = true;
    A.emailContinue(run.id).then(function (res) {
      run.inflight = false;
      if (runs[run.id] !== run || !state.me) return;
      if (!res.ok || !res.data) {
        run.state = 'error';
        run.error = handled(res) ? '' : res.status === 0
          ? 'The portal could not be reached, so this batch may or may not have gone. No email goes twice: press Continue to go on.'
          : messageFor(res);
        return runChanged();
      }
      var d = res.data, b = d.batch;
      run.email = d.email;
      if (b.stopped || run.halt) run.state = 'stopped';
      else if (!d.left) run.state = 'done';
      else if (b.quota) { run.state = 'quota'; run.quota = b.quota; run.resumeAt = b.resume_at; }
      else {
        var wait = b.wait_ms || 0;
        if (!b.taken) {
          // Nothing to take while some are queued: another tab or phone has them in hand. Look again in a moment.
          if (++run.idle > IDLE_MAX) {
            run.state = 'error';
            run.error = 'Another tab or phone seems to be sending this message. Press Continue to look again.';
            return runChanged();
          }
          wait = Math.max(wait, 3000);
        } else run.idle = 0;
        runChanged();
        pause(wait).then(function () { if (runs[run.id] === run && run.state === 'sending') step(run); });
        return;
      }
      runChanged();
      if (state.screen === 'email') loadEmails(false, true);
    });
  }

  // Step 34: Stop asks in the kit's alert (step 33's), Cancel first and Stop last.
  function stopMessage(id, btn) {
    ask({ id: 'stop-dlg', kicker: 'Email', title: 'Stop this message?', text: 'Everyone it has not gone to yet is marked not sent. This cannot be undone.',
      no: 'Cancel', yes: 'Stop', from: btn }, function () { reallyStop(id, btn); });
  }
  function ask(o, yes) {
    var dlg = document.getElementById(o.id);
    if (dlg) dlg.remove();
    var cancel = h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: o.no, onclick: function () { dlg.close(); } });
    dlg = h('dialog', { id: o.id, class: 'adm-dlg rm-dlg', role: 'alertdialog', 'aria-labelledby': o.id + '-h', 'aria-describedby': o.id + '-s' }, [
      h('div', { class: 'adm-dlg-in' }, [
        h('header', { class: 'adm-dlg-h' }, [h('div', null, [h('p', { class: 'kicker', text: o.kicker }), h('h2', { id: o.id + '-h', text: o.title })])]),
        h('div', { class: 'adm-dlg-b' }, [
          h('p', { id: o.id + '-s', text: o.text }),
          h('div', { class: 'lk-alert-acts rm-acts' }, [cancel,
            h('button', { type: 'button', class: 'lk-btn lk-ink lk-48', text: o.yes, onclick: function () { dlg.close(); yes(); } })])
        ])
      ])
    ]);
    dlg.addEventListener('close', function () { if (o.from && document.body.contains(o.from) && !o.from.disabled) o.from.focus(); });
    document.body.appendChild(dlg);
    dlg.showModal();
    cancel.focus();
  }
  function reallyStop(id, btn) {
    busy(btn, true);
    A.emailStop(id).then(function (res) {
      busy(btn, false);
      if (!res.ok || !res.data) return failed(res);
      var run = runs[id];
      // A batch on its way ends after the email in hand and reports the stop; otherwise the run ends here.
      if (run && run.inflight) run.halt = true;
      else runs[id] = { id: id, state: 'stopped', email: res.data.email, error: null, idle: 0 };
      note(res.data.stopped ? 'Stopped. ' + plural(res.data.stopped, 'email was', 'emails were') + ' not sent.' : 'Nothing was left to send.');
      runChanged();
      if (state.screen === 'email') loadEmails(false, true);
    });
  }

  function retryMessage(id, btn) {
    busy(btn, true);
    A.emailRetry(id).then(function (res) {
      busy(btn, false);
      if (!res.ok || !res.data) return failed(res);
      if (!res.data.requeued) { note('Nothing to try again.'); return loadEmails(false, true); }
      note(plural(res.data.requeued, 'email is', 'emails are') + ' back in the queue. Sending them now.');
      drive(id, res.data.email);
      loadEmails(false, true);
    });
  }

  // How far a message has got, with Continue and Stop when they apply. run is this tab's run, or null; row is the
  // message as the server last described it. Step 34: the batches' progress is the kit's bar with its words, Continue
  // the Sun, Stop a Start-line cut, and a limit reached a panel that says when sending can go on.
  function runView(run, row) {
    var e = (run && run.email) || row || {};
    var id = run ? run.id : e.id;
    var c = e.counts || { total: 0, sent: 0, failed: 0, not_sent: 0, queued: 0 };
    var st = run ? run.state : 'waiting';
    var tried = c.sent + c.failed + c.not_sent;
    var of = c.sent + ' of ' + plural(c.total, 'email', 'emails') + ' sent';
    var head = st === 'sending' ? 'Sending: ' + of + '.'
      : st === 'done' ? 'Done: ' + of + '.'
      : st === 'stopped' ? 'Stopped: ' + of + '.'
      : st === 'quota' ? 'Paused, ' + limitText(run.quota) + ': ' + of + '.'
      : st === 'error' ? 'Paused: ' + of + '.'
      : 'Not finished: ' + of + ', ' + c.queued + ' still queued.';
    var kids = [h('p', { class: 'mail-prog-h' }, [h('b', { text: head })]),
      h('div', { class: 'lk-meter-row' }, [
        h('progress', { class: 'lk-meter lk-tide', max: String(c.total || 1), value: String(tried), 'aria-label': 'Emails tried so far' }),
        h('span', { class: 'mail-prog-n', 'aria-hidden': 'true', text: tried + ' of ' + c.total })
      ])];
    var more = [];
    if (c.failed) more.push(c.failed + ' failed');
    if (c.not_sent) more.push(c.not_sent + ' not sent');
    if (c.queued && st !== 'sending' && st !== 'waiting') more.push(c.queued + ' still queued');
    if (more.length) kids.push(h('p', { class: 'hint', text: more.join(' · ') + '.' }));
    if (st === 'quota') {
      kids.push(h('p', { class: 'mail-quota', text: run.resumeAt
        ? 'The rest wait in the queue. Sending can go on after ' + resumeText(run.resumeAt) + ': press Continue then, here or in the Email history.'
        : 'The rest wait in the queue. Resend’s monthly limit has no set time to start again: check the Resend dashboard, then press Continue.' }));
    }
    if (st === 'error' && run.error) kids.push(h('p', { class: 'msg-err', role: 'alert', text: run.error }));
    if (st === 'waiting' && c.quota) kids.push(h('p', { class: 'hint', text: 'Last paused because ' + limitText(c.quota) + '.' }));
    if (st === 'done' && c.failed) kids.push(h('p', { class: 'hint', text: 'To try the ones that failed again, open this message in the Email history.' }));
    var acts = [];
    if (st !== 'sending' && c.queued) {
      acts.push(h('button', { type: 'button', class: 'lk-btn lk-sun lk-48', text: 'Continue', onclick: function () { drive(id, e); } }));
    }
    if (c.queued || st === 'sending') {
      acts.push(h('button', { type: 'button', class: 'lk-btn lk-cut lk-48', text: 'Stop', onclick: function (x) { stopMessage(id, x.currentTarget); } }));
    }
    if (acts.length) kids.push(h('div', { class: 'mail-acts' }, acts));
    return h('div', { class: 'mail-prog st-' + st }, kids);
  }

  // ---------------------------------------------------------------- one event: email its entrants (owners)
  // The composer is built once while it is open, so what is typed is never redrawn away; only its counts, the preview
  // and the progress are redrawn. Nothing typed is kept anywhere but this page.
  var MAIL_RULE = 'For news about this event only: times, parking, the weather. It goes to the contact address of each sign-up, ' +
    'one email per address, each on its own. There is no unsubscribe link, and the news box on the sign-up form is not used.';

  var VOL_RULE = 'For news for the people who offered to volunteer at this event: where to meet, what to bring, the times. ' +
    'It goes to the address on each offer, one email per address, each on its own. There is no unsubscribe link.';

  // who: 'entrants' (the default) or, from step 26, 'volunteers' (an event's Volunteers part, in its own state ev.vmail).
  function freshMail(who) {
    return { open: false, audience: who === 'volunteers' ? 'volunteers_confirmed' : 'all', subject: '', body: '', includePass: false, selected: {}, preview: null, busy: '', error: '', runId: null, box: null };
  }

  // Step 26: which composer the part on screen has, with its own slot, button, ids and audiences.
  var WHO = {
    entrants: { slot: 'ev-mail', act: 'compose', id: '', title: 'Email entrants', rule: MAIL_RULE, legend: 'Who gets it (sign-ups)',
      audiences: [['all', 'Everyone'], ['unpaid', 'Unpaid'], ['selected', 'Picked']] },
    volunteers: { slot: 'vol-mail', act: 'vol-compose', id: 'v', title: 'Email the volunteers', rule: VOL_RULE, legend: 'Who gets it (offers to volunteer)',
      audiences: [['volunteers_confirmed', 'Confirmed'], ['volunteers', 'Everyone who offered']] }
  };
  function vol() { return ev.part === 'volunteers'; }
  function w() { return WHO[vol() ? 'volunteers' : 'entrants']; }
  function mail() { return vol() ? (ev.vmail || (ev.vmail = freshMail('volunteers'))) : ev.mail; }
  function mailData() { return vol() ? ev.vol : ev.data; }
  function el(id) { return $('#' + w().id + id); }

  function picking() { return !!(ev.mail.open && ev.mail.audience === 'selected' && state.me && state.me.role === 'owner'); }

  // The picked sign-ups still on the event. Picks survive search, filters, sorting and reloads; a removed one drops out.
  function selectedIds() {
    if (!ev.data) return [];
    return ev.data.registrations.filter(function (r) { return ev.mail.selected[r.id]; }).map(function (r) { return r.id; });
  }

  function mailMessage() {
    var m = mail();
    return { event: ev.slug, audience: m.audience, registration_ids: m.audience === 'selected' ? selectedIds() : [], subject: m.subject, body: m.body, include_pass: !vol() && m.includePass };
  }
  function mailSig() { return JSON.stringify(mailMessage()); }

  function audienceCount(a) {
    if (volunteerAudience(a)) return ev.vol ? ev.vol.counts[a === 'volunteers' ? 'offers' : 'confirmed'] : 0;
    var regs = ev.data ? ev.data.registrations : [];
    if (a === 'unpaid') return regs.filter(function (r) { return r.payment_status === 'unpaid'; }).length;
    if (a === 'selected') return selectedIds().length;
    return regs.length;
  }

  function composeButton() {
    [['compose', ev.mail], ['vol-compose', ev.vmail]].forEach(function (x, i) {
      var b = $('[data-act="' + x[0] + '"]'), open = !!(x[1] && x[1].open);
      if (!b) return;
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
      b.textContent = open ? 'Close the email' : i ? WHO.volunteers.title : WHO.entrants.title;
    });
  }

  function toggleCompose() {
    var m = mail();
    m.open = !m.open;
    drawMail();
    if (!vol()) renderList();
    if (m.open && m.box) {
      m.box.scrollIntoView({ block: 'start' });
      el('mail-h').focus({ preventScroll: true });
    } else $('[data-act="' + w().act + '"]').focus();
  }

  function drawMail() {
    var slot = bound(w().slot)[0], m = mail();
    composeButton();
    if (!slot) return;
    if (!m.open || !mailData()) { slot.textContent = ''; m.box = null; return; }
    if (!m.box || !slot.contains(m.box)) {
      slot.textContent = '';
      m.box = buildMail();
      slot.appendChild(m.box);
    }
    updateMail();
  }

  function part(name) { var m = mail(); return m.box ? $('[data-part="' + name + '"]', m.box) : null; }

  // Step 34: the composer in the 0.6 look. On a phone (under 1000 px) it is full screen with its own top bar, and Tab
  // stays in it; on a computer it is two columns, the form and the email as it will look. Who gets it is glass segmented
  // tabs, the sign-ups picked by hand rows with the kit's checkboxes, the fields filled, the pass a switch. Sending is the
  // kit's slide to confirm: "Slide to send N emails", N the preview's count; Enter or Space on its knob does the same.
  var PHONE = window.matchMedia ? window.matchMedia('(max-width: 999px)') : { matches: false };
  function trap(e) {
    var m = mail(), box = m.box;
    if (!box) return;
    if (e.key === 'Escape' && PHONE.matches && !e.defaultPrevented) { e.preventDefault(); toggleCompose(); return; }
    if (e.key !== 'Tab' || !PHONE.matches) return;
    var all = $all('a[href], button, input, textarea, select, [tabindex="0"]', box).filter(function (x) { return !x.disabled && !x.closest('[hidden]') && x.getClientRects().length; });
    if (!all.length) return;
    var first = all[0], last = all[all.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === box.querySelector('h2'))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function buildMail() {
    var m = mail(), x = w(), id = function (s) { return x.id + s; };
    function edited() { m.error = ''; updateMail(); }
    var who = h('div', { class: 'lk-seg lk-40 mail-who' }, x.audiences.map(function (o) {
      return h('label', null, [
        h('input', { type: 'radio', name: id('mail-who'), value: o[0], checked: m.audience === o[0], onchange: function () { m.audience = o[0]; edited(); if (!vol()) renderList(); } }),
        h('span', null, [o[1], ' ', h('span', { class: 'mail-n', 'data-n': o[0] })])
      ]);
    }));
    var subject = h('input', { id: id('mail-subject'), class: 'lk-field', type: 'text', maxlength: '120', autocomplete: 'off', oninput: function (e) { m.subject = e.target.value; edited(); } });
    subject.value = m.subject;
    var text = h('textarea', { id: id('mail-body'), class: 'lk-field', rows: '8', maxlength: '5000', 'aria-describedby': id('mail-body-n'), oninput: function (e) { m.body = e.target.value; edited(); } });
    text.value = m.body;
    var pass = vol() ? null : h('input', { type: 'checkbox', role: 'switch', class: 'lk-switch', id: 'mail-pass', 'aria-describedby': 'mail-pass-h', onchange: function (e) { m.includePass = e.target.checked; edited(); } });
    if (pass) pass.checked = m.includePass;
    var box = h('section', { class: 'mail lk-ground', 'aria-labelledby': id('mail-h'), onkeydown: trap }, [
      h('div', { class: 'mail-top' }, [h('h2', { id: id('mail-h'), tabindex: '-1', text: x.title }), h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Close', onclick: toggleCompose })]),
      h('div', { class: 'mail-cols' }, [
        h('div', { class: 'mail-form' }, [
          h('p', { class: 'hint mail-rule', text: x.rule }),
          h('p', { class: 'mail-warn', 'data-part': 'off', hidden: true, text: 'Email is off on this deployment. You can write and preview a message, but it cannot be sent or tested, and nothing is saved.' }),
          h('fieldset', { class: 'fld mail-aud' }, [
            h('legend', { class: 'lbl', text: x.legend }), who,
            pass && h('div', { class: 'mail-pick', 'data-part': 'pick', hidden: true }, [
              h('p', { class: 'hint', 'data-part': 'pick-n', 'aria-live': 'polite' }),
              h('div', { class: 'mail-pick-acts' }, [
                h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Select all showing', onclick: function () { selectShowing(true); } }),
                h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Clear', onclick: function () { selectShowing(false, true); } })
              ]),
              h('ul', { class: 'mail-picks', 'data-part': 'picks', 'aria-label': 'Sign-ups to email' })
            ])
          ]),
          h('div', { class: 'fld' }, [h('label', { for: id('mail-subject'), text: 'Subject' }), subject]),
          h('div', { class: 'fld' }, [h('label', { for: id('mail-body'), text: 'Message' }), text, h('p', { class: 'hint', id: id('mail-body-n'), 'data-part': 'body-n' })]),
          pass && h('div', { class: 'mail-pass' }, [
            h('label', { for: 'mail-pass' }, [pass, h('span', { text: 'Include each sign-up’s pass' })]),
            h('p', { class: 'hint', id: 'mail-pass-h', text: 'Each email adds the people on the sign-up, their pass code and what they owe.' })
          ]),
          h('p', { class: 'msg-err', role: 'alert', 'data-part': 'err', hidden: true }),
          h('div', { class: 'mail-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', 'data-part': 'preview-btn', text: 'Preview', onclick: onPreview })])
        ]),
        h('div', { class: 'mail-side' }, [
          h('div', { class: 'mail-preview lk-raised', 'data-part': 'preview' }),
          h('div', { class: 'mail-run', 'data-part': 'run', 'aria-live': 'polite' })
        ])
      ])
    ]);
    if (window.SCLOOK) window.SCLOOK.init(box);
    return box;
  }

  function updateMail() {
    var m = mail(), box = m.box, d = mailData();
    if (!box || !d) return;
    part('off').hidden = !(d.email && d.email.configured === false);
    w().audiences.forEach(function (a) { $('[data-n="' + a[0] + '"]', box).textContent = '(' + audienceCount(a[0]) + ')'; });
    var picked = selectedIds().length;
    if (part('pick')) {
      part('pick').hidden = m.audience !== 'selected';
      part('pick-n').textContent = (picked ? plural(picked, 'sign-up', 'sign-ups') + ' picked. ' : 'None picked yet. ') +
        'Tick each sign-up to email, here or on the list. Search, filters and sorting keep what you picked.';
      drawPicks();
    }
    part('body-n').textContent = m.body.length.toLocaleString('en-US') + ' of 5,000 characters. Plain text: line breaks are kept, and a web address starting with https:// becomes a link. ' +
      'Every email ends with why they got it, the team name and the site.';
    var err = part('err');
    err.textContent = m.error || '';
    err.hidden = !m.error;
    part('preview-btn').disabled = !!m.busy;
    part('preview-btn').setAttribute('aria-busy', m.busy === 'preview' ? 'true' : 'false');
    drawPreview();
    drawRun();
  }

  // The sign-ups to pick from, as rows with the kit's checkboxes: drawn again only when the list changes, and ticked
  // from what is picked, so a tick never redraws the row under the finger.
  var PAY_WORD = { unpaid: 'Unpaid', paid: 'Paid', comp: 'Comp', free: 'Free', refunded: 'Refunded' };
  function drawPicks() {
    var m = mail(), box = part('picks');
    if (!box) return;
    var regs = m.audience === 'selected' && ev.data ? ev.data.registrations : [];
    var sig = regs.map(function (r) { return r.id + ':' + regNames(r) + ':' + r.payment_status; }).join('|');
    if (box.getAttribute('data-sig') !== sig) {
      box.setAttribute('data-sig', sig);
      box.textContent = '';
      regs.forEach(function (r) {
        box.appendChild(h('li', null, [h('label', { class: 'mail-pk' }, [
          h('input', { type: 'checkbox', class: 'lk-check', 'data-k': 'mpick:' + r.id, onchange: function (e) {
            if (e.target.checked) ev.mail.selected[r.id] = true; else delete ev.mail.selected[r.id];
            renderList();
            updateMail();
          } }),
          h('span', { class: 'mail-pk-n', text: regNames(r) }),
          h('span', { class: 'mail-pk-s', text: plural(r.people.length, 'person', 'people') + ' · ' + (PAY_WORD[r.payment_status] || r.payment_status) })
        ])]));
      });
    }
    $all('input[data-k^="mpick:"]', box).forEach(function (i) { i.checked = !!m.selected[i.getAttribute('data-k').slice(6)]; });
  }

  // The slide to send: its words and its knob's name carry the preview's count, and it sends only on the kit's
  // "lk-confirm" (a drag past 90%, or Enter or Space on the knob); a tap on the knob only nudges it.
  function slideToSend(n, onConfirm) {
    var words = 'Send ' + plural(n, 'email', 'emails');
    var track = h('div', { class: 'lk-confirm mail-slide', 'data-lk-done-words': 'Sending', 'data-part': 'slide' }, [
      h('span', { class: 'lk-confirm-fill' }),
      h('button', { type: 'button', class: 'lk-confirm-knob', 'aria-label': words, text: '›' }),
      h('span', { class: 'lk-confirm-label', 'aria-hidden': 'true', text: 'Slide to send ' + plural(n, 'email', 'emails') }),
      h('span', { class: 'sr', 'data-lk-say': '', 'aria-live': 'polite' })
    ]);
    var sent = false;
    track.addEventListener('lk-confirm', function () { if (sent) return; sent = true; onConfirm(); });
    return track;
  }

  function drawPreview() {
    var m = mail(), box = part('preview'), p = m.preview, one = vol() ? ['offer', 'offers'] : ['sign-up', 'sign-ups'];
    box.textContent = '';
    if (!p) {
      box.appendChild(h('p', { class: 'mail-none', text: 'Press Preview to see the email as it will look, and how many it goes to.' }));
      return;
    }
    if (p.sig !== mailSig()) {
      box.appendChild(h('p', { class: 'mail-warn', text: 'You changed the message or who gets it since the preview. Preview it again before you send it.' }));
      return;
    }
    var d = p.data, kids = [];
    var line = d.emails
      ? plural(d.emails, 'email', 'emails') + ', one to each address, for ' + plural(vol() ? d.offers : d.signups, one[0], one[1]) + '.'
      : 'Nobody to email: no ' + one[0] + ' in this group has an address that can be emailed.';
    if (d.shared) line += ' ' + plural(d.shared, 'address has', 'addresses have') + ' more than one ' + one[0] + ', and gets one email.';
    kids.push(h('p', { class: 'mail-count' }, [h('b', { text: line })]));
    if (d.left_out && d.left_out.length) {
      kids.push(h('p', { class: 'mail-small', text: 'Left out: ' + plural(d.left_out.length, 'test address', 'test addresses') + ', never emailed (' +
        d.left_out.map(function (x) { return x.email; }).join(', ') + ').' }));
    }
    var off = d.email && d.email.configured === false;
    if (!off && d.daily && d.daily.limit && d.daily.sent_today != null) {
      var t = d.daily.sent_today + ' of the ' + d.daily.limit + ' emails a day have gone today.';
      if (!d.daily.fits) t += ' This message will not all go today: the rest wait in the queue, and sending can go on after ' + resumeText(nextMidnightUTC()) + '.';
      kids.push(h('p', { class: d.daily.fits ? 'mail-small' : 'mail-warn', text: t }));
    }
    if (off) kids.push(h('p', { class: 'mail-warn', text: 'Email is off, so this cannot be sent or tested. Nothing is saved.' }));
    if (d.preview) {
      kids.push(h('p', { class: 'lbl mail-as', text: 'What ' + d.preview.to + ' gets:' }));
      kids.push(h('div', { class: 'mail-text' }, [
        h('p', { class: 'mail-hd' }, [h('span', { text: 'Subject: ' }), d.preview.subject]),
        h('div', { class: 'pre', text: d.preview.text })
      ]));
    }
    kids.push(h('div', { class: 'mail-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Send a test to me', onclick: onTest })]));
    kids.push(h('p', { class: 'mail-small', text: 'The test goes only to you, at ' + d.test_to + ', with “Test:” before the subject. Nobody else gets it.' }));
    if (d.emails) kids.push(slideToSend(d.emails, onSend));
    kids.forEach(function (k) { box.appendChild(k); });
    if (window.SCLOOK) window.SCLOOK.init(box);
    if (m.busy) $all('button', box).forEach(function (b) { b.disabled = true; });
  }

  function drawRun() {
    var box = part('run'), run = mail().runId ? runs[mail().runId] : null;
    box.textContent = '';
    if (run) box.appendChild(runView(run, null));
  }

  function onPreview() {
    var m = mail(), mine = ev, msg = mailMessage();
    if (!msg.subject.trim()) { m.error = 'Write a subject.'; updateMail(); return el('mail-subject').focus(); }
    if (!msg.body.trim()) { m.error = 'Write the message.'; updateMail(); return el('mail-body').focus(); }
    if (msg.audience === 'selected' && !msg.registration_ids.length) { m.error = 'Pick at least one sign-up: tick the box on each.'; return updateMail(); }
    m.busy = 'preview';
    m.error = '';
    updateMail();
    var sig = JSON.stringify(msg);
    A.emailPreview(msg).then(function (res) {
      if (ev !== mine) return;
      m.busy = '';
      if (!res.ok || !res.data) {
        m.preview = null;
        if (!handled(res)) m.error = messageFor(res);
      } else m.preview = { sig: sig, msg: msg, data: res.data, requestId: A.newId() };
      updateMail();
      var b = part('preview');
      if (m.preview && b) b.scrollIntoView({ block: 'nearest' });
    });
  }

  function onTest() {
    var m = mail(), p = m.preview, mine = ev;
    if (!p || p.sig !== mailSig() || m.busy) return;
    m.busy = 'test';
    m.error = '';
    updateMail();
    status('Sending the test…');
    A.emailTest(p.msg, A.newId()).then(function (res) {
      if (ev !== mine) return;
      m.busy = '';
      if (!res.ok || !res.data) {
        if (!handled(res)) { m.error = messageFor(res); status(m.error); }
        return updateMail();
      }
      updateMail();
      var d = res.data;
      if (d.status === 'sent') note('Test sent to ' + d.to + '.');
      else status('The test was not sent: ' + lower(reasonText(d.reason)) + '.');
    });
  }

  // The slide has confirmed: the message as previewed goes, with the preview's count as expected_count. Nothing else
  // asks first: the slide is the confirm. A refusal or a failure draws the preview again, with a fresh slide.
  function onSend() {
    var m = mail(), p = m.preview, mine = ev;
    if (!p || p.sig !== mailSig() || !p.data.emails || m.busy) return updateMail();
    m.busy = 'send';
    m.error = '';
    updateMail();
    A.emailSend(p.msg, p.requestId, p.data.emails).then(function (res) {
      if (ev !== mine) return;
      m.busy = '';
      if (!res.ok || !res.data) {
        var code = A.errorOf(res).code;
        if (code === 'audience_changed' || code === 'selection_changed') m.preview = null;
        if (!handled(res)) {
          m.error = res.status === 0
            ? 'The portal could not be reached, so the message may or may not have been saved. Slide again: it is never saved twice.'
            : messageFor(res);
        }
        return updateMail();
      }
      // Saved: the message is in the Email history now. The form is cleared for the next one.
      m.runId = res.data.id;
      m.preview = null;
      m.subject = '';
      m.body = '';
      m.includePass = false;
      if (m.box) $all('input[type="text"], textarea, input[type="checkbox"]', m.box).forEach(function (i) { if (i.type === 'checkbox') i.checked = false; else i.value = ''; });
      drive(res.data.id, { id: res.data.id, subject: p.msg.subject, counts: res.data.counts });
      updateMail();
      var r = part('run');
      if (r) r.scrollIntoView({ block: 'nearest' });
    });
  }

  // ---------------------------------------------------------------- the email history (owners)
  function freshMailList() { return { kind: '', next: null, unfinished: [], open: {}, gen: 0 }; }
  var mailList;
  P.watch('mailList', function (v) { mailList = v; });
  P.share('mailList', freshMailList());

  // Step 34: a row of the history: the subject, the kind as an outline tag, who sent it, the counts as chips with their
  // words and the time in ink 3. A tap opens the message under it.
  function countChips(c) {
    var chips = [h('span', { class: 'lk-status lk-ok', text: c.sent + ' sent' })];
    if (c.failed) chips.push(h('span', { class: 'lk-status lk-err', text: c.failed + ' failed' }));
    if (c.not_sent) chips.push(h('span', { class: 'lk-status lk-quiet', text: c.not_sent + ' not sent' }));
    if (c.queued) chips.push(h('span', { class: 'lk-status', text: c.queued + ' still queued' }));
    var out = [];
    chips.forEach(function (x) { out.push(x, ' '); });
    out.push(h('span', { class: 'mail-total', text: '(' + plural(c.total, 'email', 'emails') + ')' }));
    return out;
  }
  function mailItem(e) {
    var body = h('div', { class: 'mail-body' });
    var details = h('details', { open: !!mailList.open[e.id], ontoggle: function () {
      if (details.open) mailList.open[e.id] = true; else delete mailList.open[e.id];
      if (details.open && !body.firstChild) loadMail(e.id, body);
    } }, [
      h('summary', null, [
        h('span', { class: 'mail-sum' }, [
          h('b', { class: 'msg-name', text: e.subject || (e.erased ? '(removed with the sign-up)' : '(no subject)') }),
          h('span', { class: 'mail-meta' }, [h('span', { class: 'lk-tag', text: volunteerAudience(e.audience) ? 'To volunteers' : KIND_WORD[e.kind] || e.kind }), ' ',
            h('span', { text: [e.event ? e.event.name : null, e.sent_by ? 'Sent by ' + e.sent_by : 'Automatic'].filter(Boolean).join(' · ') })]),
          h('span', { class: 'mail-counts' }, countChips(e.counts))
        ]),
        h('time', { class: 'mail-at', datetime: e.created_at, text: when(e.created_at) })
      ]),
      body
    ]);
    return h('li', { class: 'mail-item k-' + e.kind }, [details]);
  }

  function loadMail(id, box) {
    box.textContent = '';
    box.appendChild(h('p', { class: 'hint', text: 'Loading…' }));
    A.email(id).then(function (res) {
      box.textContent = '';
      if (!res.ok || !res.data) {
        if (!handled(res)) box.appendChild(h('p', { class: 'msg-err', text: messageFor(res) }));
        return;
      }
      drawMailDetail(box, res.data.email);
    });
  }

  // Step 34: one email: its facts, its words, Try again as Ledge, and who it went to as the kit's table, each state a
  // status chip with its word and the reason in words.
  var RCPT_TONE = { sent: 'lk-ok', failed: 'lk-err', skipped: 'lk-quiet', queued: '' };
  function drawMailDetail(box, d) {
    var kv = [];
    if (d.event) kv = kv.concat(row('Event', d.event.name + (d.event.event_date ? ' · ' + day(d.event.event_date) : '')));
    kv = kv.concat(row('Sent by', d.sent_by || 'Automatic'));
    kv = kv.concat(row('When', when(d.created_at)));
    if (d.audience) kv = kv.concat(row('To', AUDIENCE_WORD[d.audience] + (d.include_pass ? ', with their pass codes and what they owe' : '')));
    if (d.stopped_at) kv = kv.concat(row('Stopped', when(d.stopped_at) + (d.stopped_by ? ' by ' + d.stopped_by : '')));
    kv = kv.concat(row('How it went', countsLine(d.counts)));
    box.appendChild(h('dl', { class: 'kv' }, kv));
    if (d.subject || d.body) {
      box.appendChild(h('div', { class: 'mail-text' }, [
        h('p', { class: 'mail-hd' }, [h('span', { text: 'Subject: ' }), d.subject || '']),
        d.body ? h('div', { class: 'pre', text: d.body }) : h('p', { class: 'hint', text: d.erased ? 'The text was removed with the sign-up.' : 'No text kept.' })
      ]));
    }
    if (d.kind === 'event_message' && d.counts.retryable) {
      var n = d.counts.retryable;
      box.appendChild(h('div', { class: 'mail-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: 'Try the ' + (n === 1 ? 'one' : n) + ' that failed again', onclick: function (x) { retryMessage(d.id, x.currentTarget); } })]));
    }
    box.appendChild(h('h3', { class: 'rcpts-h', id: 'rcpts-' + d.id, text: 'Who it went to (' + d.recipients.length + ')' }));
    box.appendChild(h('div', { class: 'rcpts', tabindex: '0', role: 'region', 'aria-labelledby': 'rcpts-' + d.id }, [h('table', { class: 'lk-table', 'aria-labelledby': 'rcpts-' + d.id }, [
      h('thead', null, [h('tr', null, ['To', 'State', 'When', 'Why'].map(function (t) { return h('th', { scope: 'col', text: t }); }))]),
      h('tbody', null, d.recipients.map(function (x) {
        var why = x.reason && !(x.status === 'sent' && x.reason !== 'already_sent') ? reasonText(x.reason, x.http_status) + (x.final ? '. Trying again cannot help.' : '') : '';
        return h('tr', { class: 'rcpt rs-' + x.status }, [
          h('td', null, [h('span', { class: 'rcpt-to', text: x.erased ? 'Address removed with the sign-up' : x.email }),
            x.pass_codes && x.pass_codes.length ? h('span', { class: 'rcpt-codes', text: 'Pass ' + x.pass_codes.join(', ') }) : null]),
          h('td', null, [h('span', { class: 'lk-status ' + (RCPT_TONE[x.status] || ''), text: RCPT_WORD[x.status] || x.status })]),
          h('td', { class: 'rcpt-at' }, [x.at ? h('time', { datetime: x.at, text: when(x.at) }) : null]),
          h('td', { class: 'rcpt-why', text: why })
        ]);
      }))
    ])]));
  }

  // Unfinished messages to entrants wait at the top with Continue and Stop, and so does any this tab is sending.
  function drawUnfinished() {
    var box = bound('unfinished')[0];
    if (!box) return;
    box.textContent = '';
    var seen = {}, items = [];
    mailList.unfinished.forEach(function (e) { seen[e.id] = true; items.push(e); });
    Object.keys(runs).forEach(function (id) {
      var r = runs[id];
      if (!seen[id] && r.email && (r.state === 'sending' || r.state === 'quota' || r.state === 'error')) items.push(r.email);
    });
    items = items.filter(function (e) { var r = runs[e.id]; return !r || (r.state !== 'done' && r.state !== 'stopped'); });
    if (!items.length) return;
    box.appendChild(h('h2', { class: 'sub', text: 'Not finished' }));
    items.forEach(function (e) {
      box.appendChild(h('div', { class: 'unf lk-panel' }, [
        h('p', { class: 'unf-h' }, [h('b', { text: e.subject || '(no subject)' }),
          h('span', { class: 'unf-s', text: [e.event ? e.event.name : null, e.created_at ? when(e.created_at) : null].filter(Boolean).join(' · ') })]),
        runView(runs[e.id] || null, e)
      ]));
    });
  }

  // quiet: a reload after a change, with no "Loading…" line.
  function loadEmails(more, quiet) {
    var list = bound('mails')[0], moreBtn = $('[data-act="more-mails"]');
    var gen = ++mailList.gen, kind = mailList.kind;
    if (!quiet) loading();
    busy(moreBtn, true);
    A.emails(kind, more ? mailList.next : null).then(function (res) {
      busy(moreBtn, false);
      if (state.screen !== 'email' || gen !== mailList.gen) return;
      if (!res.ok || !res.data) return failed(res);
      if (!quiet) loaded();
      var d = res.data;
      if (d.email) setEmailNotice(d.email.configured);
      if (!more) {
        list.textContent = '';
        mailList.unfinished = d.unfinished || [];
        drawUnfinished();
        // #email/unfinished, from Today: the unfinished ones brought into view once.
        if (mailList.place) {
          var at = bound(mailList.place)[0];
          mailList.place = null;
          if (at && at.firstChild) at.scrollIntoView({ block: 'start' });
        }
      }
      d.emails.forEach(function (e) { list.appendChild(mailItem(e)); });
      if (!list.children.length) list.appendChild(h('li', { class: 'hint', text: kind ? 'No emails of this kind yet.' : 'No emails yet.' }));
      mailList.next = d.next;
      moreBtn.hidden = !d.next;
    });
  }

  // ---- picking sign-ups by hand
  function regNames(r) { return r.people.map(function (p) { return p.name; }).join(', '); }

  function pickBox(r) {
    return h('label', { class: 'reg-pick' }, [
      h('input', { type: 'checkbox', 'data-k': r.id + ':pick', checked: !!ev.mail.selected[r.id], onchange: function (e) {
        if (e.target.checked) ev.mail.selected[r.id] = true; else delete ev.mail.selected[r.id];
        var all = $('[data-k="pick:all"]');
        if (all) all.checked = allShowingPicked();
        updateMail();
      } }),
      h('span', { class: 'sr', text: 'Pick ' + regNames(r) + ' for the email' })
    ]);
  }

  function allShowingPicked() {
    var regs = visibleRegs();
    return regs.length > 0 && regs.every(function (r) { return ev.mail.selected[r.id]; });
  }

  function pickAllBox() {
    return h('label', { class: 'reg-pick' }, [
      h('input', { type: 'checkbox', 'data-k': 'pick:all', checked: allShowingPicked(), onchange: function (e) { selectShowing(e.target.checked); } }),
      h('span', { class: 'sr', text: 'Pick every sign-up showing' })
    ]);
  }

  // on: pick every sign-up the search and filter show; off: unpick them, or with everyone, unpick all.
  function selectShowing(on, everyone) {
    if (everyone) ev.mail.selected = {};
    else visibleRegs().forEach(function (r) { if (on) ev.mail.selected[r.id] = true; else delete ev.mail.selected[r.id]; });
    renderList();
    updateMail();
  }

  P.add({ pickBox: pickBox, pickAllBox: pickAllBox, allShowingPicked: allShowingPicked, selectShowing: selectShowing,
    cancelRuns: cancelRuns, freshMail: freshMail, picking: picking, composeButton: composeButton,
    toggleCompose: toggleCompose, drawMail: drawMail, updateMail: updateMail, freshMailList: freshMailList,
    loadEmails: loadEmails });
})();
