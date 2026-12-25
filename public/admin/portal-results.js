/* An event's Results part (#event/<slug>/results, owners and staff): results entered on the night, publishing,
   records and claims. Step 24: Enter a heat (rows of name and value, each saved by itself once its value is in, with
   its own request id) and Paste a list (lines of "name, value", read by SCDOORCORE.readPaste with the same rules,
   shown in the rows before anything is saved). Step 41: the winners' episode, a title and a link checked by the server's
   own rule (window.SCPODCAST).

   Adds to SCPORTAL: loadResults, drawResults. Takes from SCPORTAL: what portal.js adds, as listed below. Shares: ev
   (portal-event.js).

   A classic script, after portal.js and before admin.js (index.html loads them in order). Every call to the server
   goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN, R = window.SCRULES, POD = window.SCPODCAST;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, h = D.h, when = D.when, day = D.day, plural = D.plural, keepPlace = D.keepPlace,
    putBack = D.putBack, oneLine = D.oneLine, stop = D.stop, ask = D.ask;
  var state = P.state, bound = P.bound, status = P.status, note = P.note, loading = P.loading, loaded = P.loaded,
    handled = P.handled, failed = P.failed, isOwner = P.isOwner;
  // Shared with other files (see portal.js): this file's copy follows every P.share.
  var ev;
  P.watch('ev', function (v) { ev = v; });

  // ---------------------------------------------------------------- results, entered on the night (owners and staff)
  // The add form is built once per challenge and never redrawn while it is used, so a phone's keyboard stays up from
  // one result to the next. Saving clears it at once and keeps the focus in the name box; the result shows in the
  // list only when the server has saved it. A result that could not be saved goes back in the boxes, or, if the next
  // one is already being typed, waits under the form with Try again (the same request id, so it is never saved twice).
  function rdraft(c) {
    if (!ev.rdrafts[c]) ev.rdrafts[c] = { name: '', value: '', rid: null };
    return ev.rdrafts[c];
  }
  function resChallenge(id) {
    return ev.res ? ev.res.challenges.filter(function (c) { return c.id === id; })[0] || null : null;
  }
  function canEnter() { return !!(ev.res && ev.res.event.event_date <= (ev.res.today || R.venueToday())); }
  function unitWord(c) { return c.unit === 'time' ? 'Time' : 'Reps'; }
  function nameOf(r) { return r.name == null ? 'Unknown Athlete' : r.name; }

  // ok: a load or an answer has just brought the list from the server; false: a reload failed.
  function resUpdated(mine, ok) {
    mine.rstale = !ok;
    if (ok) mine.rloadedAt = Date.now();
    writeUpdated(mine);
  }
  function writeUpdated(mine) {
    var line = $('[data-bind="res-updated"]');
    if (line) P.updatedLine(line, mine.rloadedAt, !mine.rstale);
  }

  function loadResults(manual) {
    var mine = ev;
    if (!mine.slug) return;
    if (mine.rsaving) { mine.ragain = true; return; }
    var gen = ++mine.rgen;
    if (manual) loading();
    A.results(mine.slug).then(function (res) {
      if (ev !== mine || mine.rgen !== gen || state.screen !== 'event') return;
      if (!res.ok || !res.data) {
        if (handled(res)) return;
        if (manual || !mine.res) failed(res);
        if (mine.res) resUpdated(mine, false);
        return;
      }
      if (manual) loaded();
      resUpdated(mine, true);
      var sig = JSON.stringify(res.data);
      if (sig === mine.rsig) return;
      mine.rsig = sig;
      mine.res = res.data;
      if (ev.part === 'results') drawResults();
    });
  }

  // Sends one results change. key marks what is busy; done(mine, data) returns the note to show. Answers that carry
  // the results screen replace it, unless other changes are still on their way: then the screen is read again once
  // they are all back, so an older answer never hides a newer result.
  function rrun(key, call, done, onFail) {
    var mine = ev;
    if (mine.rbusy[key]) return;
    mine.rbusy[key] = true;
    mine.rsaving++;
    mine.rburst++;
    mine.rgen++;
    delete mine.rerr[key];
    drawResults();
    call().then(function (res) {
      delete mine.rbusy[key];
      mine.rsaving--;
      if (ev !== mine || !state.me) return;
      if (res.ok && res.data) {
        if (res.data.results && mine.rburst === 1 && !mine.rsaving) { mine.res = res.data.results; mine.rsig = null; resUpdated(mine, true); } else mine.ragain = true;
        var text = done(mine, res.data);
        if (text) note(text);
      } else if (!handled(res)) {
        var why = (onFail && onFail(mine, res)) || P.unsaved(res);
        if (why !== true) { mine.rerr[key] = why; status(why); }
        mine.ragain = true;
      }
      if (!mine.rsaving) mine.rburst = 0;
      if (state.screen === 'event' && ev.part === 'results') drawResults();
      if (!mine.rsaving && mine.ragain) { mine.ragain = false; loadResults(false); }
    });
  }

  function placeWord(n) {
    var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function publishBox(d) {
    var e = d.event, owner = isOwner(), n = d.count;
    if (e.published) {
      return h('div', { class: 'lk-panel res-pub live' }, [
        h('p', { class: 'res-pub-h' }, [h('span', { class: 'lk-status lk-ok', text: 'Live on the site' }), ' ' + plural(n, 'result', 'results')]),
        h('p', { class: 'hint', text: 'Published ' + when(e.published_at) + (e.published_by ? ' by ' + e.published_by : '') + '. Every change you save here shows on the site at its next load.' }),
        owner ? h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Take results down', disabled: !!ev.rbusy.pub, onclick: function () {
          ask({ title: 'Take the results of ' + e.name + ' off the site?', text: 'They stay saved here.', yes: 'Take them down', from: this }, function () {
            rrun('pub', function () { return A.publishResults(ev.slug, false); }, function () { return 'Taken off the site.'; });
          });
        } }) : null,
        ev.rerr.pub ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr.pub }) : null
      ]);
    }
    var why = e.status === 'draft' ? 'A draft is not on the site: open or close the event first.' : !canEnter() ? 'Results go on the site from ' + day(e.event_date) + '.' : !n ? 'Add results first.' : null;
    return h('div', { class: 'lk-panel res-pub' }, [
      h('p', { class: 'res-pub-h' }, [h('b', { text: 'Not on the site yet.' }), ' ' + plural(n, 'result', 'results') + ' saved.']),
      why ? h('p', { class: 'hint', text: why }) : h('p', { class: 'hint', text: 'Results show on the site only once published.' }),
      h('button', { type: 'button', class: 'lk-btn lk-sun lk-48', text: 'Publish results (' + n + ')', disabled: !!why || !!ev.rbusy.pub, onclick: function () {
        ask({ title: 'Put ' + plural(n, 'result', 'results') + ' of ' + e.name + ' on the site?',
          text: (n === 1 ? 'It shows' : 'They show') + ' on the site at its next load, and so does every change you save here after that.', yes: 'Publish', from: this }, function () {
          rrun('pub', function () { return A.publishResults(ev.slug, true); }, function () { return 'Published: live on the site.'; });
        });
      } }),
      ev.rerr.pub ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr.pub }) : null
    ]);
  }

  function claimsBox(d) {
    var open = d.claims.filter(function (m) { return m.status !== 'done'; });
    if (!open.length) return null;
    return h('div', { class: 'lk-panel res-claims' }, [
      h('h2', { class: 'sub', text: open.length === 1 ? 'A claim to check' : open.length + ' claims to check' }),
      h('ul', null, open.map(function (m) {
        var c = resChallenge(m.challenge), r = null;
        if (c) r = c.results.filter(function (x) { return x.id === m.result_id; })[0] || null;
        var key = 'claim:' + m.id;
        return h('li', { class: 'claim' }, [
          h('p', null, [h('b', { text: m.name }), ' says this result is theirs: ' + (c ? c.name : 'a challenge') + ', ' + (m.shown || '') + (r ? ' (' + placeWord(r.place) + ' place).' : '.')]),
          h('p', { class: 'hint', text: 'Received ' + when(m.received_at) + (r && r.name != null ? '. That result is already named ' + r.name + '.' : '') }),
          h('div', { class: 'row' }, [
            h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Assign to ' + m.name, disabled: !!ev.rbusy[key], onclick: function () {
              rrun(key, function () { return A.assignClaim(m.id); }, function (mine, data) {
                return stop('Assigned to ' + m.name) + (data.other_claims_closed ? ' ' + plural(data.other_claims_closed, 'other claim', 'other claims') + ' on it closed.' : '');
              });
            } }),
            h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Dismiss', disabled: !!ev.rbusy[key], onclick: function () {
              rrun(key, function () { return A.dismissClaim(m.id); }, function (mine) {
                mine.res.claims = mine.res.claims.filter(function (x) { return x.id !== m.id; });
                mine.ragain = true;
                return 'Claim dismissed.';
              });
            } })
          ]),
          ev.rerr[key] ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr[key] }) : null
        ]);
      }))
    ]);
  }

  function resTabs(d) {
    return h('fieldset', { class: 'res-tabs-f' }, [
      h('legend', { class: 'sr', text: 'Challenge' }),
      h('div', { class: 'lk-seg lk-40 lk-wrap res-tabs' }, d.challenges.map(function (c) {
        return h('label', null, [h('input', { type: 'radio', name: 'res-tab', value: c.id, checked: ev.tab === c.id, onchange: function () {
          ev.tab = c.id;
          ev.ropen = null;
          drawResults();
        } }), h('span', null, [c.name, h('small', { text: String(c.results.length) })])]);
      }))
    ]);
  }

  // The add form for challenge c. Built once and kept while the same challenge shows.
  function buildAdd(c) {
    var dr = rdraft(c.id);
    var err = h('p', { class: 'msg-err', role: 'alert', hidden: true });
    var shown = h('p', { class: 'hint res-shown', 'aria-live': 'polite' });
    var nameIn = h('input', { id: 'res-name', type: 'text', list: 'res-names', maxlength: '40', autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next', 'data-k': 'add:name' });
    var valueIn = h('input', { id: 'res-value', type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'done', 'data-k': 'add:value', 'aria-describedby': 'res-value-hint' });
    nameIn.value = dr.name;
    valueIn.value = dr.value;
    function showValue() {
      var t = valueIn.value.trim();
      if (!t) { shown.textContent = c.unit === 'time' ? 'm:ss, or the digits alone: 118 is 1:18, 78 is 78 seconds.' : 'A whole number of reps.'; return; }
      var p = R.parseValue(c.unit, t);
      shown.textContent = p.ok ? '= ' + R.formatValue(c.unit, p.value) + (c.unit === 'reps' ? ' reps' : '') : p.message;
    }
    nameIn.addEventListener('input', function () { dr.name = nameIn.value; err.hidden = true; });
    nameIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); valueIn.focus(); } });
    valueIn.addEventListener('input', function () { dr.value = valueIn.value; showValue(); });
    valueIn.addEventListener('keydown', function () { err.hidden = true; });
    shown.id = 'res-value-hint';
    showValue();
    var form = h('form', { class: 'lk-panel res-add', novalidate: true, 'data-for': c.id }, [
      h('h2', { class: 'sub', text: 'Add a result · ' + c.name }),
      err,
      h('div', { class: 'res-add-row' }, [
        h('div', { class: 'fld res-n' }, [h('label', { for: 'res-name', text: 'Name' }), nameIn]),
        h('div', { class: 'fld res-v' }, [h('label', { for: 'res-value', text: unitWord(c) }), valueIn])
      ]),
      shown,
      h('p', { class: 'hint', text: 'No name: it shows as Unknown Athlete until someone claims it.' }),
      h('button', { type: 'submit', class: 'lk-btn lk-ledge lk-48 res-save', text: 'Save result' }),
      h('div', { 'data-bind': 'res-pending' })
    ]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var p = R.parseValue(c.unit, valueIn.value);
      if (!p.ok) {
        err.textContent = p.message;
        err.hidden = false;
        valueIn.focus();
        return;
      }
      err.hidden = true;
      var rid = dr.rid || A.newId();
      var entry = { key: 'add:' + rid, challenge: c.id, name: oneLine(nameIn.value), text: valueIn.value.trim(), value: p.value, rid: rid };
      // the boxes are free for the next one at once; the focus stays in them so the keyboard stays up
      nameIn.value = '';
      valueIn.value = '';
      dr.name = '';
      dr.value = '';
      dr.rid = null;
      showValue();
      nameIn.focus();
      sendNew(entry);
    });
    return form;
  }

  function sendNew(entry) {
    var mine = ev;
    mine.rpending[entry.key] = entry;
    rrun(entry.key, function () {
      return A.saveResult({ event: mine.slug, challenge: entry.challenge, name: entry.name, value: entry.value, request_id: entry.rid });
    }, function (m, data) {
      delete m.rpending[entry.key];
      return (data.replayed ? 'Already saved: ' : 'Saved: ') + (entry.name || 'Unknown Athlete') + ' · ' + R.formatValue(resChallenge(entry.challenge) ? resChallenge(entry.challenge).unit : 'reps', entry.value) + '.';
    }, function (m, res) {
      delete m.rpending[entry.key];
      var why = res.status === 0
        ? P.noAnswer((entry.name || 'this result') + ' · ' + entry.text + ' may not have been saved. Pressing Save again is safe.')
        : 'Not saved: ' + (entry.name || 'Unknown Athlete') + ' · ' + entry.text + '. ' + (A.errorOf(res).message || 'Something went wrong.');
      if (A.errorOf(res).code === 'request_conflict') { status(why); return true; }
      // back in the boxes if they are empty and still for this challenge, with the same request id; else it waits
      var form = $('.res-add[data-for="' + entry.challenge + '"]');
      var nameIn = form && $('#res-name', form), valueIn = form && $('#res-value', form);
      if (form && !nameIn.value && !valueIn.value && !Object.keys(m.rpending).some(function (k) { return m.rpending[k].challenge === entry.challenge; })) {
        var dr = rdraft(entry.challenge);
        nameIn.value = entry.name;
        valueIn.value = entry.text;
        dr.name = entry.name;
        dr.value = entry.text;
        dr.rid = entry.rid;
        valueIn.dispatchEvent(new Event('input'));
        var err = $('.msg-err', form);
        err.textContent = why;
        err.hidden = false;
        status(why);
        return true;
      }
      m.rfailed[entry.key] = { entry: entry, why: why };
      status(why);
      return true;
    });
  }

  function pendingLines(c) {
    var kids = [];
    Object.keys(ev.rpending).forEach(function (k) {
      var p = ev.rpending[k];
      if (p.challenge === c.id) kids.push(h('p', { class: 'reg-saving', text: 'Saving ' + (p.name || 'Unknown Athlete') + ' · ' + R.formatValue(c.unit, p.value) + '…' }));
    });
    Object.keys(ev.rfailed).forEach(function (k) {
      var f = ev.rfailed[k];
      if (f.entry.challenge !== c.id) return;
      kids.push(h('div', { class: 'msg-err res-failed' }, [
        h('p', { text: f.why }),
        h('div', { class: 'row' }, [
          h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Try again', onclick: function () { delete ev.rfailed[k]; sendNew(f.entry); } }),
          h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Discard', onclick: function () { delete ev.rfailed[k]; drawResults(); } })
        ])
      ]));
    });
    return kids;
  }

  function recordLine(c) {
    var r = c.record;
    return h('p', { class: 'res-record' }, r
      ? ['Record: ', h('b', { text: r.shown }), ' · ' + r.name + (r.date ? ' · ' + day(r.date) : '') + (r.event_name ? ' (' + r.event_name + ')' : '')]
      : ['No record yet for ' + c.name + '.']);
  }

  function resultRow(c, r) {
    var open = ev.ropen === r.id, key = 'row:' + r.id, busyNow = !!ev.rbusy[key];
    var kids = [
      h('button', { type: 'button', class: 'res-top', 'aria-expanded': open ? 'true' : 'false', 'data-k': 'res:' + r.id, onclick: function () {
        ev.ropen = open ? null : r.id;
        drawResults();
      } }, [
        h('span', { class: 'res-place', text: String(r.place) }),
        h('span', { class: 'res-name' }, [nameOf(r), r.name == null ? h('span', { class: 'lk-tag lk-24 unclaimed', text: 'Unclaimed' }) : null]),
        h('span', { class: 'res-val lk-num', text: r.shown })
      ])
    ];
    if (busyNow) kids.push(h('p', { class: 'reg-saving', text: 'Saving…' }));
    if (ev.rerr[key]) kids.push(h('p', { class: 'msg-err', role: 'alert', text: ev.rerr[key] }));
    if (c.record_offer === r.id) {
      var rk = 'rec:' + r.id;
      kids.push(h('div', { class: 'res-offer' }, [
        h('p', { text: c.record ? 'Beats the record of ' + c.record.shown + ' (' + c.record.name + ').' : 'There is no record for ' + c.name + ' yet.' }),
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Make it the record', disabled: !!ev.rbusy[rk], onclick: function () {
          rrun(rk, function () { return A.setRecord({ result_id: r.id }); }, function (mine, data) {
            if (data.records && mine.res) mine.res.records = data.records;
            mine.ragain = true;
            return stop('The ' + c.name + ' record is now ' + r.shown + ', ' + r.name);
          });
        } }),
        ev.rerr[rk] ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr[rk] }) : null
      ]));
    }
    if (open) {
      var dk = 'row:' + r.id, dr = ev.rdrafts[dk] || (ev.rdrafts[dk] = { name: r.name == null ? '' : r.name, value: r.shown });
      var nameIn = h('input', { id: 'rn-' + r.id, type: 'text', list: 'res-names', maxlength: '40', autocomplete: 'off', autocapitalize: 'words', 'data-k': 'rn:' + r.id, oninput: function (e) { dr.name = e.target.value; } });
      var valueIn = h('input', { id: 'rv-' + r.id, type: 'text', inputmode: 'numeric', autocomplete: 'off', 'data-k': 'rv:' + r.id, oninput: function (e) { dr.value = e.target.value; } });
      nameIn.value = dr.name;
      valueIn.value = dr.value;
      kids.push(h('form', { class: 'res-edit', novalidate: true, onsubmit: function (e) {
        e.preventDefault();
        var p = R.parseValue(c.unit, dr.value);
        if (!p.ok) { ev.rerr[key] = p.message; return drawResults(); }
        rrun(key, function () {
          return A.saveResult({ event: ev.slug, challenge: c.id, id: r.id, name: oneLine(dr.name), value: p.value });
        }, function (mine, data) {
          delete mine.rdrafts[dk];
          mine.ropen = null;
          return data.changed ? 'Saved.' : 'Nothing changed.';
        });
      } }, [
        h('div', { class: 'res-add-row' }, [
          h('div', { class: 'fld res-n' }, [h('label', { for: 'rn-' + r.id, text: 'Name' }), nameIn]),
          h('div', { class: 'fld res-v' }, [h('label', { for: 'rv-' + r.id, text: unitWord(c) }), valueIn])
        ]),
        h('p', { class: 'hint', text: 'Entered ' + when(r.entered_at) + (r.entered_by ? ' by ' + r.entered_by : '') + (r.changed_at ? '. Changed ' + when(r.changed_at) + (r.changed_by ? ' by ' + r.changed_by : '') : '') + '.' }),
        h('div', { class: 'row' }, [
          h('button', { type: 'submit', class: 'lk-btn lk-ledge lk-40', text: 'Save', disabled: busyNow }),
          h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Cancel', disabled: busyNow, onclick: function () { delete ev.rdrafts[dk]; ev.ropen = null; delete ev.rerr[key]; drawResults(); } }),
          h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Remove', disabled: busyNow, onclick: function () {
            ask({ title: 'Remove ' + nameOf(r) + ' · ' + r.shown + ' from ' + c.name + '?', text: 'The result is deleted, and any claim on it is closed.', yes: 'Remove', from: this }, function () {
              rrun(key, function () { return A.removeResult(r.id); }, function (mine, data) {
                delete mine.rdrafts[dk];
                mine.ropen = null;
                return 'Removed.' + (data.claims_closed ? ' ' + plural(data.claims_closed, 'claim', 'claims') + ' on it closed.' : '');
              });
            });
          } })
        ])
      ]));
    }
    return h('li', { class: 'res-row' + (open ? ' open' : '') + (r.name == null ? ' unknown' : ''), 'data-res': r.id }, kids);
  }

  // Owners: a record by hand, for the challenge on screen.
  function handRecord(c) {
    var k = 'hand:' + c.id, dr = ev.rdrafts[k] || (ev.rdrafts[k] = { name: '', value: '', date: '' });
    var open = !!ev.rpanels[k];
    function input(name, attrs) {
      var a = { id: 'hr-' + name, 'data-k': 'hr:' + name, autocomplete: 'off', oninput: function (e) { dr[name] = e.target.value; } };
      Object.keys(attrs).forEach(function (x) { a[x] = attrs[x]; });
      var el = h('input', a);
      el.value = dr[name];
      return el;
    }
    return h('details', { class: 'reg-panel', open: open, ontoggle: function (e) { ev.rpanels[k] = e.target.open; } }, [
      h('summary', { text: 'Set the ' + c.name + ' record by hand' }),
      h('form', { class: 'res-edit', novalidate: true, onsubmit: function (e) {
        e.preventDefault();
        var p = R.parseValue(c.unit, dr.value), name = oneLine(dr.name);
        if (!name) { ev.rerr[k] = 'Give the name the record is under.'; return drawResults(); }
        if (!p.ok) { ev.rerr[k] = p.message; return drawResults(); }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dr.date)) { ev.rerr[k] = 'Give the date the record was set.'; return drawResults(); }
        var date = dr.date;
        ask({ title: 'Make ' + name + ' · ' + R.formatValue(c.unit, p.value) + ' the ' + c.name + ' record?', text: 'It shows on the site as the record.', yes: 'Set the record', from: e.submitter }, function () {
          rrun(k, function () { return A.setRecord({ challenge: c.id, name: name, value: p.value, date: date }); }, function (mine, data) {
            if (data.records && mine.res) mine.res.records = data.records;
            delete mine.rdrafts[k];
            mine.rpanels[k] = false;
            mine.ragain = true;
            return stop('The ' + c.name + ' record is now ' + R.formatValue(c.unit, p.value) + ', ' + name);
          });
        });
      } }, [
        h('p', { class: 'hint', text: 'For a record set somewhere this portal did not see. A record from a result here is set with "Make it the record" under that result.' }),
        ev.rerr[k] ? h('p', { class: 'msg-err', role: 'alert', text: ev.rerr[k] }) : null,
        h('div', { class: 'fld' }, [h('label', { for: 'hr-name', text: 'Name' }), input('name', { type: 'text', maxlength: '40', autocapitalize: 'words' })]),
        h('div', { class: 'two' }, [
          h('div', { class: 'fld' }, [h('label', { for: 'hr-value', text: unitWord(c) }), input('value', { type: 'text', inputmode: 'numeric' })]),
          h('div', { class: 'fld' }, [h('label', { for: 'hr-date', text: 'Date' }), input('date', { type: 'date', max: R.venueToday(), min: '2000-01-01' })])
        ]),
        h('button', { type: 'submit', class: 'lk-btn lk-ledge lk-40', text: 'Set the record', disabled: !!ev.rbusy[k] })
      ])
    ]);
  }

  // ---------------------------------------------------------------- a heat at once (step 24)
  // Rows of name and value. Enter (Next on a phone) moves from the name to the value, and from the value to the next
  // row's name, saving the row as it goes: a row is saved by itself, with its own request id, once its value is in.
  // A row at the end is always empty, for the next one. A pasted list fills rows that are saved only on Save the rows.
  // Each row: { rid, name, text, state: 'new' | 'bad' | 'saving' | 'saved' | 'failed', why }.
  function heatOf(c) {
    if (!ev.rheat) ev.rheat = {};
    if (!ev.rheat[c.id]) ev.rheat[c.id] = { rows: [], paste: false };
    var hs = ev.rheat[c.id];
    if (!hs.rows.length || hs.rows[hs.rows.length - 1].name || hs.rows[hs.rows.length - 1].text || hs.rows[hs.rows.length - 1].state !== 'new') hs.rows.push(heatRow('', ''));
    return hs;
  }
  function heatRow(name, text) { return { rid: A.newId(), name: name, text: text, state: 'new', why: null }; }
  function blank(row) { return row.state === 'new' && !row.name.trim() && !row.text.trim(); }

  // The row checked by the same rules as the add form: { ok, name, value } or { ok: false, why }.
  function heatCheck(c, row) {
    var n = R.readResultName(oneLine(row.name));
    if (!n.ok) return { ok: false, why: n.message };
    var v = R.parseValue(c.unit, row.text);
    if (!v.ok) return { ok: false, why: row.text.trim() ? v.message : 'Add the ' + (c.unit === 'time' ? 'time.' : 'reps.') };
    return { ok: true, name: n.value, value: v.value };
  }

  function buildHeat(c) {
    var hs = heatOf(c), unit = c.unit === 'time' ? 'time' : 'reps';
    var list = h('ol', { class: 'heat-rows', 'aria-label': 'Rows of ' + c.name + ' results' });
    var area = h('textarea', { id: 'heat-paste-' + c.id, class: 'lk-field', rows: '6', spellcheck: 'false', 'aria-describedby': 'heat-paste-h-' + c.id });
    var pasteErr = h('p', { class: 'msg-err', role: 'alert', hidden: true });
    var pasteBox = h('div', { class: 'heat-paste fld', hidden: !hs.paste }, [
      h('label', { for: 'heat-paste-' + c.id, text: 'Paste a list' }),
      h('span', { class: 'hint', id: 'heat-paste-h-' + c.id, text: 'One per line: the name, a comma (or a tab), then the ' + unit + '. Nothing is saved until you press Save the rows.' }),
      area, pasteErr,
      h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Put them in the rows', onclick: function () {
        if (!window.SCDOORCORE) { pasteErr.textContent = 'The list could not be read. Reload the page and try again.'; pasteErr.hidden = false; return; }
        var read = window.SCDOORCORE.readPaste(area.value, c.unit, R);
        if (!read.length) { pasteErr.textContent = 'Paste at least one line.'; pasteErr.hidden = false; return area.focus(); }
        pasteErr.hidden = true;
        hs.rows = hs.rows.filter(function (row) { return !blank(row); });
        read.forEach(function (x) {
          var row = heatRow(x.nameText, x.valueText);
          if (x.error) { row.state = 'bad'; row.why = 'Line ' + x.line + ': ' + x.error; }
          else row.why = 'Ready to save.';
          hs.rows.push(row);
        });
        hs.rows.push(heatRow('', ''));
        hs.paste = false;
        area.value = '';
        pasteBox.hidden = true;
        var bad = read.filter(function (x) { return x.error; }).length;
        drawRows();
        status(plural(read.length, 'line', 'lines') + ' put in the rows' + (bad ? ', ' + bad + ' with a problem to fix' : '') + '. Nothing is saved yet: press Save the rows.');
        var first = $('.heat-row.lk-bad input', list) || $('[data-heat-save]', card);
        if (first) first.focus();
      } })
    ]);
    var card = h('form', { class: 'lk-panel res-heat', novalidate: true, 'data-heat': c.id, onsubmit: function (e) { e.preventDefault(); } }, [
      h('h2', { class: 'sub', text: 'Enter a heat · ' + c.name }),
      h('p', { class: 'hint', text: 'Type a name, press Enter (Next on a phone), type the ' + unit + ', press Enter again. Each row is saved by itself.' }),
      h('div', { class: 'heat-row heat-head', 'aria-hidden': 'true' }, [h('span', { text: 'Name' }), h('span', { text: c.unit === 'time' ? 'Time' : 'Reps' })]),
      list,
      h('div', { class: 'heat-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-heat-save': '', text: 'Save the rows', onclick: function () { saveAll(); } }),
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Paste a list', 'aria-expanded': hs.paste ? 'true' : 'false', onclick: function (e) {
          hs.paste = pasteBox.hidden;
          pasteBox.hidden = !hs.paste;
          e.currentTarget.setAttribute('aria-expanded', hs.paste ? 'true' : 'false');
          if (hs.paste) area.focus();
        } }),
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Clear saved rows', onclick: function () {
          hs.rows = hs.rows.filter(function (row) { return row.state !== 'saved'; });
          heatOf(c);
          drawRows();
        } })
      ]),
      pasteBox
    ]);

    function drawRows() {
      list.textContent = '';
      hs.rows.forEach(function (row, i) { list.appendChild(rowEl(row, i)); });
    }

    function rowEl(row, i) {
      var nId = 'heat-n-' + row.rid, vId = 'heat-v-' + row.rid, locked = row.state === 'saving' || row.state === 'saved';
      var nameIn = h('input', { id: nId, class: 'lk-field heat-n', type: 'text', list: 'res-names', maxlength: '40', autocomplete: 'off', autocapitalize: 'words',
        autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next', readonly: locked });
      var valueIn = h('input', { id: vId, class: 'lk-field heat-v', type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'next', readonly: locked });
      nameIn.value = row.name;
      valueIn.value = row.text;
      var said = h('p', { class: 'heat-said', 'aria-live': 'polite' });
      // Each box names its row ("Row 2, athlete"); the words over the first row are for the eye only.
      var li = h('li', { class: 'heat-row', 'data-rid': row.rid }, [
        h('div', { class: 'fld' }, [h('label', { for: nId, class: 'sr', text: 'Row ' + (i + 1) + ', athlete' }), nameIn]),
        h('div', { class: 'fld' }, [h('label', { for: vId, class: 'sr', text: 'Row ' + (i + 1) + ', ' + unit }), valueIn]),
        said
      ]);
      function edited() {
        if (row.state === 'saving' || row.state === 'saved') return;
        row.name = nameIn.value;
        row.text = valueIn.value;
        if (row.state !== 'new') { row.state = 'new'; row.why = null; paint(row, li); }
      }
      nameIn.addEventListener('input', edited);
      valueIn.addEventListener('input', edited);
      nameIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); valueIn.focus(); } });
      valueIn.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if ((row.state === 'new' || row.state === 'bad') && !blank(row) && !send(row, li)) return valueIn.focus();
        nextRow(row);
      });
      paint(row, li);
      return li;
    }

    // The next row's name box, a new empty row at the end when this was the last.
    function nextRow(row) {
      var at = hs.rows.indexOf(row);
      var next = hs.rows.slice(at + 1).filter(function (x) { return x.state === 'new' || x.state === 'bad'; })[0];
      if (!next) {
        next = heatRow('', '');
        hs.rows.push(next);
        list.appendChild(rowEl(next, hs.rows.length - 1));
      }
      var el = $('#heat-n-' + next.rid, list);
      if (el) el.focus();
    }

    function paint(row, li) {
      li = li || $('[data-rid="' + row.rid + '"]', list);
      if (!li) return;
      li.className = 'heat-row' + (row.state === 'saved' ? ' saved' : row.state === 'bad' || row.state === 'failed' ? ' lk-bad' : '');
      var locked = row.state === 'saving' || row.state === 'saved';
      Array.prototype.forEach.call(li.querySelectorAll('input'), function (x) { x.readOnly = locked; });
      var said = $('.heat-said', li);
      said.textContent = row.why || (row.state === 'saving' ? 'Saving…' : '');
      if (row.state === 'failed') {
        said.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Try again', onclick: function () { send(row, li, true); } }));
      }
    }

    // Saves one row: false when it cannot go as typed (the row says why). again: Try again, with the same request id.
    function send(row, li, again) {
      if (row.state === 'saving' || row.state === 'saved') return true;
      var ok = heatCheck(c, row);
      if (!ok.ok) { row.state = 'bad'; row.why = ok.why; paint(row, li); return false; }
      var mine = ev, shown = R.formatValue(c.unit, ok.value);
      row.state = 'saving';
      row.why = 'Saving ' + (ok.name || 'Unknown Athlete') + ' · ' + shown + '…';
      paint(row, li);
      rrun('heat:' + row.rid, function () {
        return A.saveResult({ event: mine.slug, challenge: c.id, name: ok.name || '', value: ok.value, request_id: row.rid });
      }, function (m, data) {
        row.state = 'saved';
        row.why = (data.replayed ? 'Already saved: ' : 'Saved: ') + (ok.name || 'Unknown Athlete') + ' · ' + shown + (c.unit === 'reps' ? ' reps' : '') + '.';
        paint(row);
        return row.why;
      }, function (m, res) {
        var err = A.errorOf(res);
        row.state = 'failed';
        row.why = res.status === 0
          ? 'Not confirmed: no answer came, so this row may not have been saved. Try again is safe.'
          : 'Not saved. ' + (err.message || 'Something went wrong.');
        paint(row);
        status((ok.name || 'Unknown Athlete') + ' · ' + shown + ': ' + row.why);
        return true;
      });
      return true;
    }

    // Save the rows: every row typed or pasted and not yet saved. A row with a problem stays, marked.
    function saveAll() {
      var todo = hs.rows.filter(function (row) { return (row.state === 'new' || row.state === 'bad' || row.state === 'failed') && !blank(row); });
      if (!todo.length) { status('Nothing to save: every row is saved or empty.'); return; }
      var bad = 0;
      todo.forEach(function (row) {
        if (row.state === 'failed') row.state = 'new';
        if (!send(row)) bad++;
      });
      if (bad) {
        status(plural(bad, 'row has', 'rows have') + ' a problem to fix first. The others are being saved.');
        var first = $('.heat-row.lk-bad input', list);
        if (first) first.focus();
      }
    }

    drawRows();
    return card;
  }

  // ---------------------------------------------------------------- the winners' episode (step 41)
  // Built once and kept, so what is being typed stays through every redraw; drawEpisode() writes what is saved and what
  // is on its way into it. The link's rule is the server's: https, on one of four sites, without its tracking part.
  function buildEpisode() {
    var mine = ev, box = { saved: '' };
    var title = h('input', { id: 'epi-title', type: 'text', maxlength: String(POD.TITLE_MAX), autocomplete: 'off' });
    var url = h('input', { id: 'epi-url', type: 'url', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-describedby': 'epi-url-hint epi-off' });
    var where = h('p', { class: 'hint' }), off = h('p', { class: 'hint', id: 'epi-off', 'aria-live': 'polite', hidden: true });
    var err = h('p', { class: 'msg-err', role: 'alert', hidden: true });
    var save = h('button', { type: 'submit', class: 'lk-btn lk-ledge lk-48', text: 'Save episode' });
    var remove = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: 'Remove', onclick: function () {
      ask({ title: 'Remove the winners’ episode?', text: 'Its link leaves the board and the Podcast section. The episode itself stays where it is.', yes: 'Remove', from: this }, function () {
        send(null, 'Episode removed.');
      });
    } });
    // What cleanEpisode takes off a link, taken off in the box too, and said: as it is pasted, and as it is sent. Not as
    // the box is left, when the line would push Save away from under the press that left it.
    function clean() {
      var c = POD.cleanEpisode(url.value), apple = c.removed && POD.serviceOf(c.url) === 'apple' && /[?&]i=/.test(url.value);
      url.value = c.url;
      if (c.removed) off.textContent = apple
        ? 'The part after the ? was taken off, so this link opens the show on Apple Podcasts, not this episode. A Spotify, YouTube or Buzzsprout link opens the episode.'
        : 'The tracking part of the link was taken off.';
      if (c.removed) off.hidden = false;
      return c.url;
    }
    function refuse(text, input) { err.textContent = text; err.hidden = false; input.focus(); }
    function send(episode, said) {
      err.hidden = true;
      rrun('episode', function () { return A.saveEpisode(mine.slug, episode); }, function (m, data) {
        if (!episode) off.hidden = true;
        var e = data.results ? data.results.event.episode : episode;
        box.fill(e);
        return said;
      });
    }
    box.fill = function (e) {
      box.saved = JSON.stringify(e || null);
      title.value = e ? e.title : '';
      url.value = e ? e.url : '';
    };
    box.typed = function () { return JSON.stringify(title.value || url.value ? { title: title.value, url: url.value } : null) !== box.saved; };
    box.draw = function (d) {
      var e = d.event, has = !!e.episode, busy = !!mine.rbusy.episode;
      if (!busy && JSON.stringify(e.episode || null) !== box.saved && !box.typed()) box.fill(e.episode);
      where.textContent = e.published && e.status !== 'draft'
        ? (has ? 'On the site now' : 'It shows on the site as soon as it is saved') + ': on the results board, beside each winner’s name, and in the home page’s Podcast section.'
        : (has ? 'Saved. ' : '') + 'It shows on the results board, beside each winner’s name, and in the home page’s Podcast section, once this event is on the site and its results are published.';
      save.disabled = busy;
      remove.disabled = busy;
      remove.hidden = !has;
      if (mine.rerr.episode) { err.textContent = mine.rerr.episode; err.hidden = false; }
    };
    title.addEventListener('input', function () { err.hidden = true; delete mine.rerr.episode; });
    url.addEventListener('input', function (e) {
      err.hidden = true;
      off.hidden = true;
      delete mine.rerr.episode;
      if (/^insertFrom(Paste|Drop)/.test(e.inputType || '')) clean();
    });
    box.el = h('form', { class: 'lk-panel res-episode', novalidate: true, 'aria-labelledby': 'epi-h' }, [
      h('h2', { class: 'sub', id: 'epi-h', text: 'The winners’ episode' }),
      where,
      h('div', { class: 'fld' }, [h('label', { for: 'epi-title', text: 'Episode title' }), title]),
      h('div', { class: 'fld' }, [h('label', { for: 'epi-url', text: 'Link to the episode' }), url]),
      h('p', { class: 'hint', id: 'epi-url-hint', text: 'From YouTube, Spotify, Apple Podcasts or Buzzsprout.' }),
      off, err,
      h('div', { class: 'row' }, [save, remove])
    ]);
    box.el.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = oneLine(title.value), link = clean(), bad = POD.podcastProblem(link);
      err.hidden = true;
      if (!name) { refuse('Give the episode its title.', title); return; }
      if (bad) { refuse(bad.message, url); return; }
      send({ title: name, url: link }, 'Episode saved.');
    });
    return box;
  }

  // Step 48: where Today's next job asked to be, once the results are here: the first tie for a prize place (the first
  // three of a challenge) or the button that puts them on the site.
  function tied(c) {
    return c.results.filter(function (r) { return r.place <= 3 && c.results.filter(function (x) { return x.place === r.place; }).length > 1; });
  }
  function arriveAt(b, row) {
    var el = ev.at === 'ties' ? row && $('[data-res="' + row.id + '"]', b.list) : $('.res-pub:not(.live)', b.top);
    var to = el && el.querySelector('button:not(:disabled)');
    ev.at = null;
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    if (to) to.focus({ preventScroll: true });
  }

  // The results part. Its parts are redrawn in their own boxes; the add form is kept while its challenge shows.
  function drawResults() {
    var host = bound('res')[0];
    if (!host) return;
    var d = ev.res;
    if (!d) { if (!host.firstChild) host.appendChild(h('p', { class: 'hint', text: 'Loading the results…' })); return; }
    if (!ev.rbox || !host.contains(ev.rbox.top)) {
      host.textContent = '';
      ev.rbox = { top: h('div'), tabs: h('div'), add: h('div'), pending: h('div'), list: h('div', { class: 'res-list-box' }), episode: h('div'), foot: h('div'), names: h('datalist', { id: 'res-names' }), addFor: null };
      [ev.rbox.top, ev.rbox.tabs, ev.rbox.add, ev.rbox.pending, ev.rbox.list, ev.rbox.episode, ev.rbox.foot, ev.rbox.names].forEach(function (el) { host.appendChild(el); });
    }
    var b = ev.rbox, e = d.event;
    P.drawAlso(ev.slug, { results: d.count, results_published_at: e.published_at, open_claims: d.claims.filter(function (m) { return m.status !== 'done'; }).length });
    if (!ev.tab || e.challenges.indexOf(ev.tab) < 0) ev.tab = e.challenges[0] || null;
    var tie = ev.at === 'ties' ? d.challenges.filter(function (x) { return tied(x).length; })[0] : null;
    if (tie) ev.tab = tie.id;
    var c = resChallenge(ev.tab);
    var keep = keepPlace(b.list, 'data-res');

    b.top.textContent = '';
    // Step 33: open claims come first, at the top, then whether the results are on the site.
    var claims = claimsBox(d);
    if (claims) b.top.appendChild(claims);
    b.top.appendChild(publishBox(d));

    b.names.textContent = '';
    d.suggestions.forEach(function (s) { b.names.appendChild(h('option', { value: s })); });

    b.tabs.textContent = '';
    if (d.challenges.length > 1) b.tabs.appendChild(resTabs(d));

    var addFor = c ? c.id + ':' + canEnter() : '';
    if (b.addFor !== addFor) {
      b.add.textContent = '';
      if (c && canEnter()) { b.add.appendChild(buildAdd(c)); b.add.appendChild(buildHeat(c)); }
      else if (c) b.add.appendChild(h('p', { class: 'notice', text: 'Results can be entered from ' + day(e.event_date) + ', the day of the event.' }));
      b.addFor = addFor;
    }

    b.pending.textContent = '';
    b.list.textContent = '';
    if (c) {
      pendingLines(c).forEach(function (el) { b.pending.appendChild(el); });
      b.list.appendChild(recordLine(c));
      if (!c.results.length) b.list.appendChild(h('p', { class: 'lk-empty lk-dash', text: 'No ' + c.name + ' results yet. They show here, best first.' }));
      else b.list.appendChild(h('ol', { class: 'res-list lk-rows', 'aria-label': c.name + ', best first' }, c.results.map(function (r) { return resultRow(c, r); })));
      if (isOwner()) b.list.appendChild(handRecord(c));
    }
    if (!b.epi) { b.epi = buildEpisode(); b.epi.fill(e.episode); b.episode.appendChild(b.epi.el); }
    b.epi.draw(d);
    b.foot.textContent = '';
    b.foot.appendChild(h('p', { class: 'hint' + (ev.rstale ? ' stale' : ''), 'data-bind': 'res-updated' }));
    writeUpdated(ev);
    putBack(b.list, 'data-res', keep);
    if (ev.at === 'ties' || ev.at === 'publish') arriveAt(b, tie && tied(tie)[0]);
  }

  P.add({ loadResults: loadResults, drawResults: drawResults });
})();
