/* Editor Mode's sheets (step 12): the changes list, Publish with "Before you publish" (step 16's checklist and link
   check), Discard and the conflict when two people save; asking GET site/state every 30 seconds and the line when
   someone else saved, published or discarded (step 16); and the history, with Preview, Restore and preview links.

   Adds to the Editor's room (SCPORTAL.room('editor')): PREVIEW_DEPLOY, openSheet, closeSheet, openPublish, conflict,
   startPolling, stopPolling, poll, drawElsewhere, drawHistory, shareLink. Takes from it: nextId, wide, errorOf,
   messageFor, handled, onEditor, dirty, open, adopt, clock, drawAll, drawStart, drawMain, cssEsc, backToOutline,
   groupTitle, save, showErrors, errorLinks, setState, closeMore, toast, goField, icon (editor.js); workVersionId,
   loadFrame, reloadFrame, openPreview (editor-preview.js). Shares: ed (editor.js), ui (editor.js), linkCache (its
   own).

   A classic script, one of Editor Mode's files: admin.js loads them, in the order of its EDITOR_FILES, the first time
   #editor opens, this one before editor.js. It sets window.SCEDITSHEETS to what it adds, so the loader can tell it
   ran. */
(function () {
  'use strict';
  var C = window.SCEDITCORE, A = window.SCADMIN;
  var D = window.SCDOM, S = window.SCPORTAL.room('editor');
  var $ = D.$, h = D.h, when = D.when, plural = D.plural;
  // From the other files, found in the room when called (a file may load after this one).
  var nextId = S.late('nextId'), wide = S.late('wide'), errorOf = S.late('errorOf'),
    messageFor = S.late('messageFor'), handled = S.late('handled'), onEditor = S.late('onEditor'),
    dirty = S.late('dirty'), open = S.late('open'), adopt = S.late('adopt'), clock = S.late('clock'),
    drawAll = S.late('drawAll'), drawStart = S.late('drawStart'), drawMain = S.late('drawMain'),
    cssEsc = S.late('cssEsc'), backToOutline = S.late('backToOutline'), groupTitle = S.late('groupTitle'),
    save = S.late('save'), showErrors = S.late('showErrors'), errorLinks = S.late('errorLinks'),
    setState = S.late('setState'), closeMore = S.late('closeMore'), toast = S.late('toast'),
    goField = S.late('goField'), workVersionId = S.late('workVersionId'), loadFrame = S.late('loadFrame'),
    reloadFrame = S.late('reloadFrame'), openPreview = S.late('openPreview'), icon = S.late('icon');
  // Shared (see portal.js): this file's copy follows every S.share.
  var ed;
  S.watch('ed', function (v) { ed = v; });
  var ui;
  S.watch('ui', function (v) { ui = v; });

  var PREVIEW_DEPLOY = 'This is a preview of the code. Drafts you save here are the live draft; publish from the live site\'s portal.';
  // Step 16: how often Editor Mode asks GET site/state, and how long a link's check is kept for the visit.
  var POLL_MS = 30000;
  var LINK_KEEP_MS = 10 * 60 * 1000;

  // ---------------------------------------------------------------- sheets: changes, publish, discard, conflict
  function changesList(before, after, compact) {
    var list = C.changes(ed.model, before, after);
    if (!list.length) return h('p', { class: 'hint', text: 'No changes.' });
    return h('ul', { class: 'ed-changes' + (compact ? ' compact' : '') }, list.map(function (c) {
      var link = h('a', { href: '#editor/' + c.group, text: c.kind === 'list' ? c.label : c.label, onclick: function (e) {
        e.preventDefault(); closeSheet(); goField(c.id, null);
      } });
      if (c.kind === 'list') return h('li', null, [link, ': ' + c.summary]);
      if (c.kind === 'line') return h('li', null, [h('a', { href: '#editor/' + (c.group === 'look' || /^form-/.test(c.group || '') ? c.group : 'arrange'), text: c.label, onclick: function () { closeSheet(); } })]);
      return h('li', null, [h('span', { class: 'ed-ch-where', text: c.groupLabel }), link,
        h('span', { class: 'ed-ch-pair' }, [h('span', { class: 'ed-ch-old', text: c.before }), h('span', { class: 'ed-ch-arrow', 'aria-label': 'becomes', text: ' \u2192 ' }), h('span', { class: 'ed-ch-new', text: c.after })])]);
    }));
  }

  function openSheet(kind, data) {
    closeMore();
    ed.sheet = { kind: kind, data: data || null, armed: false };
    drawSheet();
  }
  function closeSheet() {
    ed.sheet = null;
    ed.keepMine = false;
    if (ui) { ui.sheet.hidden = true; ui.sheet.textContent = ''; }
  }
  function sheetFrame(title, kids, labelId) {
    var id = labelId || nextId('ed-sh');
    // Step 35: the kit's sheet: its title on the glass chrome, the rest on an opaque body
    var panel = h('div', { class: 'ed-sheet-in lk-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id }, [
      h('div', { class: 'ed-sheet-h' }, [h('h2', { id: id, text: title })]),
      h('div', { class: 'ed-sheet-b lk-sheet-body' }, kids)
    ]);
    ui.sheet.textContent = '';
    ui.sheet.appendChild(panel);
    ui.sheet.hidden = false;
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
    var first = $('button, input, a[href], textarea', panel);
    if (first) first.focus();
    return panel;
  }
  function drawSheet() {
    var s = ed.sheet;
    if (!s) return closeSheet();
    var cancel = h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Cancel', onclick: closeSheet });
    if (s.kind === 'changes') {
      var since = ed.pubVersion ? 'Changes since version ' + ed.pubVersion.number + ' went live' : 'Changes from the original words';
      sheetFrame(since, [changesList(ed.pub, ed.doc, false), h('div', { class: 'ed-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Close', onclick: closeSheet })])]);
    } else if (s.kind === 'publish') {
      drawPublish(s, cancel);
    } else if (s.kind === 'restart') {
      drawRestart(s, cancel);
    } else if (s.kind === 'theirs') {
      drawTheirs(s);
    } else if (s.kind === 'discard') {
      var btn = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: s.armed ? 'Tap again to discard' : 'Discard the draft', onclick: function () {
        if (!s.armed) { s.armed = true; drawSheet(); return; }
        discard(btn);
      } });
      sheetFrame('Discard the draft?', [
        h('p', { text: 'These changes will be lost. The site keeps showing ' + (ed.pubVersion ? 'version ' + ed.pubVersion.number : 'the original words') + '.' }),
        changesList(ed.pub, ed.doc, true),
        s.error ? h('p', { class: 'msg-err', role: 'alert', text: s.error }) : null,
        h('div', { class: 'ed-acts' }, [cancel, btn])
      ].filter(Boolean));
    } else if (s.kind === 'conflict') {
      drawConflict(s);
    } else if (s.kind === 'restore') {
      drawRestore(s);
    } else if (s.kind === 'share') {
      var linkId = nextId('ed-link');
      var linkIn = h('input', { id: linkId, type: 'text', readonly: true, class: 'lk-field ed-box', value: s.data.url });
      sheetFrame('Preview link', [
        h('p', { text: 'Anyone with this link can see version ' + s.data.number + ' until ' + when(s.data.expires_at) + '. It is not listed by search engines and is never cached.' }),
        h('div', { class: 'fld' }, [h('label', { for: linkId, text: 'The link' }), linkIn]),
        h('p', { class: 'hint', role: 'status', text: s.data.copied ? 'Copied.' : 'Select it to copy it, if copying did not work.' }),
        h('div', { class: 'ed-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Close', onclick: closeSheet })])
      ]);
      linkIn.addEventListener('focus', function () { linkIn.select(); });
    }
  }

  // ---- the publish sheet: "Before you publish" (step 16), the changes and the note
  // The sheet opens at once; the photos, the events and the link check fill "Before you publish" in as they come.
  var linkCache;      // url -> { state, status, at }: a link's check, kept for the visit
  S.watch('linkCache', function (v) { linkCache = v; });
  S.share('linkCache', {});
  function openPublish() {
    if (ed.restart) { openSheet('restart'); return; }
    openSheet('publish');
    var s = ed.sheet;
    s.events = null;
    s.links = { state: 'none', results: {} };
    if (!C.changes(ed.model, ed.pub, ed.doc).length) { drawChecklist(s); return; }
    s.mediaWait = true;
    A.siteMedia().then(function (res) {
      if (res.ok && res.data) ed.media = res.data;
      s.mediaWait = false;
      if (ed.sheet === s) drawChecklist(s);
    });
    A.overview().then(function (res) {
      if (ed.sheet !== s) return;
      s.events = res.ok && res.data && Array.isArray(res.data.events)
        ? res.data.events.map(function (e) { return { slug: e.slug, name: e.name, date: e.event_date, status: e.status }; }) : [];
      drawChecklist(s);
    });
    checkLinks(s);
  }
  // The https links the page shows, checked on the server (POST site/check-links). A link checked in the last ten
  // minutes is not asked again. If the check cannot run, "Links were not checked" and nothing is blocked.
  function checkLinks(s) {
    var now = Date.now(), results = {}, ask = [];
    C.checkUrls(ed.spec, ed.model, ed.doc, ed.media).forEach(function (u) {
      var c = linkCache[u];
      if (c && now - c.at < LINK_KEEP_MS) results[u] = c; else ask.push(u);
    });
    if (!ask.length) { s.links = { state: 'done', results: results }; drawChecklist(s); return; }
    s.links = { state: 'checking', results: results };
    drawChecklist(s);
    A.siteCheckLinks(ask).then(function (res) {
      var ok = res.ok && res.data && Array.isArray(res.data.results);
      if (ok) res.data.results.forEach(function (r) {
        var c = { url: r.url, state: r.state, status: r.status == null ? null : r.status, at: Date.now() };
        results[r.url] = c;
        if (r.state !== 'could_not_check') linkCache[r.url] = c;
      });
      if (ed.sheet !== s) return;
      s.links = { state: ok ? 'done' : 'failed', results: results };
      drawChecklist(s);
    });
  }
  function venueToday() { return window.SCRULES.venueToday(); }

  function drawPublish(s, cancel) {
    var noteId = nextId('ed-note');
    var noteIn = h('input', { id: noteId, type: 'text', maxlength: 120, autocomplete: 'off', class: 'lk-field ed-box', 'aria-describedby': noteId + '-c' });
    noteIn.value = s.note || '';
    var noteCount = h('span', { class: 'ed-count', id: noteId + '-c', text: (s.note || '').length + ' of 120' });
    noteIn.addEventListener('input', function () { s.note = noteIn.value; noteCount.textContent = C.chars(noteIn.value) + ' of 120'; });
    s.go = h('button', { type: 'button', class: 'lk-btn lk-sun lk-48', text: 'Publish now', onclick: function () {
      var cl = s.cl;
      if (!cl || cl.nothing || (cl.counts.tick && !s.waiverRead)) return;
      publish(s.go, noteIn.value.trim());
    } });
    s.box = h('section', { class: 'ed-cl' });
    var kids = [];
    if (!ed.publishHere) kids.push(h('p', { class: 'ed-panel-note lk-tip-line' }, [icon('info'), h('span', { text: PREVIEW_DEPLOY })]));
    kids.push(s.box);
    kids.push(h('h3', { text: 'What goes live' }));
    kids.push(h('p', { class: 'hint', text: 'Everything below goes live on the site. Anyone on the team can restore an earlier version from the history.' }));
    kids.push(changesList(ed.pub, ed.doc, true));
    kids.push(h('div', { class: 'fld' }, [h('label', { for: noteId, text: 'What changed, for the history' }), noteIn, noteCount]));
    if (s.error) kids.push(h('p', { class: 'msg-err', role: 'alert', text: s.error }));
    var links = errorLinks();
    if (links && s.error) kids.push(links);
    kids.push(h('div', { class: 'ed-acts' }, [cancel, s.go]));
    drawChecklist(s, true);
    sheetFrame('Publish', kids);
  }

  var KINDS = [['tick', 'Needs your tick'], ['check', 'Check'], ['info', 'Good to know']];
  // Step 35: each kind's chip: a tick in the Sun's tone, a check in gold, good to know quiet
  var KIND_TONE = { tick: 'lk-sun', check: 'lk-gold', info: 'lk-quiet' };
  // "Before you publish", drawn again as the photos, the events and the link check come in. Only this part is drawn
  // again, so the note and the buttons keep their focus; a box in it keeps its own.
  function drawChecklist(s, first) {
    if (ed.sheet !== s || !s.box) return;
    var cl = C.checklist({ spec: ed.spec, model: ed.model, doc: ed.doc, pub: ed.pub, media: ed.media, events: s.events || [], today: venueToday(), links: s.links });
    s.cl = cl;
    var a = document.activeElement, keep = a && s.box.contains(a) ? a.getAttribute('data-k') : null;
    var box = s.box;
    box.textContent = '';
    // Busy while the photos, the events or the link check are still to come.
    if (!cl.nothing && (s.mediaWait || s.events === null || cl.checking)) box.setAttribute('aria-busy', 'true'); else box.removeAttribute('aria-busy');
    var hid = nextId('ed-cl-h');
    box.setAttribute('aria-labelledby', hid);
    box.appendChild(h('h3', { id: hid, text: 'Before you publish' }));
    if (cl.nothing) {
      box.appendChild(h('p', { class: 'ed-cl-none lk-status lk-quiet lk-wraps', text: 'Nothing has changed since the live version.' }));
    } else {
      if (cl.clear && !cl.checking) box.appendChild(h('p', { class: 'ed-cl-clear' }, [h('b', { class: 'lk-status lk-ok', text: 'All clear' }), ' Nothing needs a tick or a check.']));
      KINDS.forEach(function (k) {
        var items = cl.items.filter(function (x) { return x.kind === k[0]; });
        if (!items.length) return;
        // its name as before ("Check (1)"); drawn as the kind's chip and the count's
        box.appendChild(h('h4', { class: 'ed-cl-k k-' + k[0], 'aria-label': k[1] + ' (' + items.length + ')' }, [
          h('span', { class: 'lk-status ' + KIND_TONE[k[0]], text: k[1] }), h('span', { class: 'lk-count', text: String(items.length) })]));
        box.appendChild(h('ul', { class: 'ed-cl-list' }, items.map(function (x) { return checkItem(s, x); })));
      });
      if (cl.checking) box.appendChild(h('p', { class: 'hint ed-cl-wait', role: 'status', text: 'Checking links…' }));
      if (cl.notChecked) box.appendChild(h('p', { class: 'hint ed-cl-wait', role: 'status', text: 'Links were not checked: the check could not run. Nothing is blocked; open them yourself if you need to.' }));
    }
    var go = s.go;
    if (go && !go.getAttribute('aria-busy')) {
      go.textContent = cl.counts.check ? 'Publish anyway' : 'Publish now';
      go.disabled = cl.nothing || (cl.counts.tick > 0 && !s.waiverRead);
    }
    if (keep && !first) { var el = box.querySelector('[data-k="' + cssEsc(keep) + '"]'); if (el) el.focus({ preventScroll: true }); }
  }
  function checkItem(s, x) {
    var tid = nextId('ed-cl-t');
    var kids = [];
    if (x.title) kids.push(h('p', { class: 'ed-cl-title' }, [h('b', { text: x.title })]));
    kids.push(h('p', { id: tid, class: 'ed-cl-text', text: x.text }));
    if (x.url && x.kind === 'info') kids.push(h('p', { class: 'ed-cl-url' }, [h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', text: x.url })]));
    if (x.where) kids.push(h('p', { class: 'ed-where', text: x.where }));
    var acts = [];
    if (x.kind === 'tick' && x.key === 'waiver') {
      var wid = nextId('ed-wv');
      var tick = h('input', { id: wid, type: 'checkbox', class: 'lk-check', 'data-k': 'publish#waiver' });
      tick.checked = !!s.waiverRead;
      tick.addEventListener('change', function () { s.waiverRead = tick.checked; drawChecklist(s); });
      acts.push(h('label', { class: 'ed-check', for: wid }, [tick, ' I have read the new waiver']));
    }
    if (x.fix) acts.push(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Fix it', 'data-k': 'fix#' + x.key, 'aria-describedby': tid, onclick: function () { fixIt(x.fix); } }));
    if (acts.length) kids.push(h('div', { class: 'ed-cl-acts' }, acts));
    return h('li', { class: 'ed-cl-item k-' + x.kind }, kids);
  }
  // "Fix it": the sheet closes and the field opens, outlined (or the group, for a whole part).
  function fixIt(fix) {
    closeSheet();
    if (fix.field && ed.model.fields[fix.field]) { goField(fix.field, fix.path || null); return; }
    var target = '#editor/' + (fix.group || '');
    if (location.hash === target) open(fix.group || ''); else location.hash = target;
  }

  // ---- publishing
  function publish(btn, noteText) {
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    ed.busy += 1;
    var done = function () { ed.busy = Math.max(0, ed.busy - 1); ed.epoch += 1; };
    ed.sheet.error = null;
    var noteGiven = noteText || null;
    var forceSave = !!noteGiven || !ed.draft;
    var saved = forceSave && !dirty() && !ed.draft ? Promise.resolve(false) : save('publish', noteGiven);
    saved.then(function (ok) {
      if (!ok || !ed.draft) {
        done();
        btn.disabled = false; btn.removeAttribute('aria-busy');
        if (ed.sheet && ed.sheet.kind === 'publish') {
          ed.sheet.error = !ed.draft ? 'There is nothing new to publish.' : (ed.stateText || 'The draft could not be saved, so nothing was published.');
          drawSheet();
        }
        return;
      }
      setState('saving', 'Publishing…');
      A.sitePublish(ed.draft.id, ed.draft.updated_at).then(function (res) {
        btn.disabled = false; btn.removeAttribute('aria-busy');
        if (res.ok && res.data && res.data.published) {
          var v = res.data.published;
          closeSheet();
          setState('saved', 'Version ' + v.number + ' is live');
          toast('Version ' + v.number + ' is live.', false);
          afterPublish(v.number, res.data.cache).then(done, done);
          return;
        }
        done();
        var e = errorOf(res);
        if (res.status === 409 && e.code === 'changed_elsewhere') { closeSheet(); conflict(res.data.draft || null, ed.saved); return; }
        if (res.status === 400 && e.code === 'invalid_document' && Array.isArray(res.data.errors)) showErrors(res.data.errors);
        if (handled(res)) return;
        setState('error', 'Not published: ' + messageFor(res));
        if (ed.sheet && ed.sheet.kind === 'publish') { ed.sheet.error = messageFor(res) + ' Nothing was published; the draft is kept.'; drawSheet(); }
      });
    });
  }

  // After a publish: GET site again (the draft is now the live version), then look at what the site itself serves.
  function afterPublish(number, cache) {
    var got = A.site().then(function (res) {
      if (res.ok && res.data) {
        var keepView = { view: ed.view, group: ed.group, q: ed.q };
        adopt(res.data, false);
        ed.view = keepView.view; ed.group = keepView.group; ed.q = keepView.q;
        setState('saved', 'Version ' + number + ' is live');
        drawAll();
        ed.frame.mode = 'work';
        loadFrame();
      }
    });
    liveVersion().then(function (n) {
      if (n == null || n < number) toast('Published. The site will show it within the hour.', false, 9000);
      else toast('Version ' + number + ' is live on the site.', false, 6000);
    });
    return got;
  }
  // The version the home page says it shows: <meta name="sc-version">.
  // Read as a visitor reads it (no cookies), through SCAPI.send like every other call.
  function liveVersion() {
    return window.SCAPI.send('GET', '/', { read: 'text', credentials: 'omit' }).then(function (res) {
      var m = typeof res.data === 'string' ? /<meta name="sc-version" content="(\d+)">/.exec(res.data) : null;
      return m ? Number(m[1]) : null;
    });
  }

  // ---- discarding
  function discard(btn) {
    if (!ed.draft) return closeSheet();
    btn.disabled = true;
    ed.busy += 1;
    A.siteDiscard(ed.draft.id, ed.draft.updated_at).then(function (res) {
      btn.disabled = false;
      ed.busy = Math.max(0, ed.busy - 1);
      if (res.ok) {
        closeSheet();
        reloadSite('The draft was discarded. You are back to ' + (ed.pubVersion ? 'version ' + ed.pubVersion.number : 'the original words') + '.');
        return;
      }
      var e = errorOf(res);
      if (res.status === 409 && e.code === 'changed_elsewhere') { closeSheet(); conflict(res.data.draft || null, ed.saved); return; }
      if (handled(res)) return;
      ed.sheet.error = messageFor(res);
      drawSheet();
    });
  }

  function reloadSite(said) {
    ed.busy += 1;
    return A.site().then(function (res) {
      ed.busy = Math.max(0, ed.busy - 1);
      ed.epoch += 1;
      if (!res.ok || !res.data) { if (!handled(res)) setState('error', messageFor(res)); return; }
      var keepView = { view: ed.view, group: ed.group, q: ed.q };
      adopt(res.data, true);
      ed.view = keepView.view; ed.group = keepView.group; ed.q = keepView.q;
      if (ed.view === 'group' && !ed.model.byGroup[ed.group]) ed.view = 'outline';
      drawAll();
      ed.frame.mode = 'work';
      loadFrame();
      if (said) toast(said, false);
    });
  }

  // ---- two people at once: nothing is overwritten without "Load theirs" or a second tap on "Keep mine"
  function conflict(theirs, mineSent) {
    clearTimeout(ed.timer);
    drawElsewhere(null); // the sheet says it all now, with the same two choices
    setState('error', 'Not saved: someone else saved the draft');
    openSheet('conflict', { theirs: theirs, base: ed.saved });
  }
  function drawConflict(s) {
    var theirs = s.data.theirs;
    var who = theirs ? (theirs.updated_by || 'Someone on the team') : null;
    var intro = theirs
      ? who + ' saved the draft at ' + when(theirs.updated_at) + ', on another phone or tab, after you opened it.'
      : 'The draft you were editing was published or discarded on another phone or tab.';
    var mineList = changesList(theirs && theirs.doc ? theirs.doc : ed.pub, ed.doc, true);
    var loadBtn = h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Load theirs', onclick: function () { loadTheirs(theirs); } });
    var keepBtn = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: s.armed ? 'Tap again to save over ' + (theirs ? who + '\'s changes' : 'it') : 'Keep mine', onclick: function () {
      if (!s.armed) { s.armed = true; drawSheet(); return; }
      keepMine(theirs);
    } });
    sheetFrame('Someone else saved the draft', [
      h('p', { text: intro }),
      h('h3', { text: 'Your changes that are not saved' }),
      mineList,
      h('p', { class: 'hint', text: 'Load theirs: their draft opens and your changes above are dropped. Keep mine: your words are saved over theirs.' }),
      h('div', { class: 'ed-acts' }, [loadBtn, keepBtn])
    ]);
  }
  function loadTheirs(theirs) {
    closeSheet();
    reloadSite(theirs ? 'Their draft is open.' : 'The latest version is open.');
  }
  function keepMine(theirs) {
    closeSheet();
    if (theirs) ed.draft = theirs; else ed.draft = null;
    ed.saved = '';
    save('button');
  }

  // ---- two people at once (step 16): GET site/state every 30 seconds while the Editor is on show and the tab is
  // looked at, at once on coming back, never while a save, a publish or a reload is under way.
  var pollTimer = 0, asking = false;
  function startPolling() { if (!pollTimer) pollTimer = setInterval(poll, POLL_MS); }
  function stopPolling() { clearInterval(pollTimer); pollTimer = 0; asking = false; }
  function known() {
    return { draftId: ed.draft ? ed.draft.id : null, draftAt: ed.draft ? ed.draft.updated_at : null, publishedId: ed.pubVersion ? ed.pubVersion.id : null };
  }
  function poll() {
    if (!ed.loaded || asking || ed.saving || ed.busy || !onEditor() || document.visibilityState === 'hidden') return;
    asking = true;
    var epoch = ed.epoch;
    A.siteState().then(function (res) {
      asking = false;
      if (!res.ok || !res.data || epoch !== ed.epoch || ed.saving || ed.busy || !ed.loaded) return;
      var told = C.elsewhere(known(), res.data, dirty(), ed.seen, clock);
      if (!told) return;
      ed.seen = told.sig;
      elsewhere(told);
    });
  }
  // What happened elsewhere, and what this tab does about it: with nothing unsaved here the latest loads, keeping the
  // place; with unsaved changes, a saved draft offers "See what they changed", "Load theirs" and "Keep mine for now"
  // (the step 12 choice still comes at the next save), and a publish or a discard starts a new draft at the next save.
  function elsewhere(told) {
    if (told.load) {
      followLatest().then(function (ok) { if (ok) drawElsewhere(told); });
      return;
    }
    if (told.restart) {
      ed.busy += 1;
      A.site().then(function (res) {
        ed.busy = Math.max(0, ed.busy - 1);
        ed.epoch += 1;
        if (!res.ok || !res.data) { if (!handled(res)) drawElsewhere(told); return; }
        var d = res.data;
        ed.pub = d.published && d.published.doc ? d.published.doc : d['default'];
        ed.pubVersion = d.published || null;
        ed.versions = d.versions || [];
        ed.publishHere = d.publish_here !== false;
        ed.draft = null;
        ed.restart = { number: ed.pubVersion ? ed.pubVersion.number : null };
        ed.saved = JSON.stringify(ed.pub);
        clearTimeout(ed.timer);
        setState('dirty', 'Not saved yet: saving starts a new draft');
        drawAll();
        drawElsewhere(told);
      });
      return;
    }
    drawElsewhere(told);
  }
  // The latest from GET site, kept at the same place: the view, the scroll and the preview's scroll.
  function followLatest() {
    ed.busy += 1;
    var before = workVersionId();
    return A.site().then(function (res) {
      ed.busy = Math.max(0, ed.busy - 1);
      if (!res.ok || !res.data) { if (!handled(res)) setState('error', messageFor(res)); return false; }
      if (dirty()) return false;   // typed meanwhile: nothing is overwritten; the next save meets step 12's choice
      var keepView = { view: ed.view, group: ed.group, q: ed.q };
      adopt(res.data, true);
      ed.view = keepView.view; ed.group = keepView.group; ed.q = keepView.q;
      if (ed.view === 'group' && !ed.model.byGroup[ed.group]) ed.view = 'outline';
      drawAll();
      if (ed.frame.mode === 'work') { if (workVersionId() !== before) loadFrame(); else reloadFrame(); }
      return true;
    });
  }
  function drawElsewhere(told) {
    ed.told = told || null;
    if (!ui) return;
    var box = ui.elsewhere;
    box.textContent = '';
    if (!told) return;
    var acts = [];
    if (told.kind === 'saved' && !told.load) {
      acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: told.you ? 'See what changed' : 'See what they changed', onclick: seeTheirs }));
      acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Load theirs', onclick: function () { drawElsewhere(null); loadTheirs({}); } }));
      acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Keep mine for now', onclick: function () { drawElsewhere(null); toast('Your changes stay here. Saving asks whether to keep yours or load theirs.', false, 6000); } }));
    }
    acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-32 ed-else-x', 'aria-label': 'Close this note', text: 'Close', onclick: function () { drawElsewhere(null); } }));
    box.appendChild(h('div', { class: 'ed-else-in lk-panel' }, [
      h('span', { class: 'ed-else-i', 'aria-hidden': 'true' }, [icon('people')]),
      h('p', { class: 'ed-else-t' }, [h('b', { text: told.text }), told.more ? ' ' + told.more : '']),
      h('div', { class: 'ed-else-a' }, acts)
    ]));
  }
  // "See what they changed": their draft against the one this tab last saved or loaded.
  function seeTheirs() {
    A.site().then(function (res) {
      if (!res.ok || !res.data || !res.data.draft) { if (!handled(res)) toast(res.ok ? 'There is no draft to compare now.' : messageFor(res), false); return; }
      openSheet('theirs', { told: ed.told, base: JSON.parse(ed.saved || 'null') || ed.pub, theirs: res.data.draft });
    });
  }
  function drawTheirs(s) {
    var t = s.data.told || {}, who = t.you ? 'You' : (t.who || 'Someone on the team');
    sheetFrame(t.you ? 'What changed in your other tab' : 'What ' + who + ' changed', [
      h('p', { text: (t.text || '') + ' These are their changes to the draft you had; your own unsaved changes are not in this list.' }),
      changesList(s.data.base, s.data.theirs.doc, false),
      h('div', { class: 'ed-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Keep mine for now', onclick: function () { closeSheet(); drawElsewhere(null); } }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: 'Load theirs', onclick: function () { closeSheet(); drawElsewhere(null); loadTheirs({}); } })
      ])
    ]);
  }
  // Before the first save after someone published or discarded the draft: the changes that will start a new draft.
  function drawRestart(s, cancel) {
    var base = ed.pubVersion ? 'version ' + ed.pubVersion.number : 'the original words';
    var go = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: 'Save as a new draft', onclick: function () {
      closeSheet();
      ed.restart = null;
      drawStart();
      save('restart').then(function (ok) { if (ok) drawElsewhere(null); });
    } });
    sheetFrame('Start a new draft?', [
      h('p', { text: (ed.told && ed.told.text ? ed.told.text + ' ' : '') + 'Saving starts a new draft with your changes, compared with ' + base + '.' }),
      h('h3', { text: 'Your changes' }),
      changesList(ed.pub, ed.doc, false),
      h('div', { class: 'ed-acts' }, [cancel, go])
    ]);
  }

  // ---------------------------------------------------------------- history
  function drawHistory() {
    var kids = [backToOutline(), groupTitle('History', 'history'),
      h('p', { class: 'ed-panel-note lk-tip-line' }, [icon('info'), h('span', { text: 'To undo a bad publish, restore the version before it, then publish.' })])];
    if (ed.frame.mode === 'version') kids.push(h('p', null, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Back to the draft in the preview', onclick: function () { ed.frame.mode = 'work'; loadFrame(); drawMain(); } })]));
    var list = h('ul', { class: 'ed-hist' });
    ed.versions.forEach(function (v) {
      var tag = v.status === 'published' ? h('span', { class: 'lk-status', text: 'Live' })
        : v.status === 'draft' ? h('span', { class: 'lk-status lk-gold', text: 'Draft' }) : h('span', { class: 'lk-tag', text: 'Earlier' });
      var who = v.status === 'draft' ? 'Saved by ' + (v.updated_by || 'someone') + ', ' + when(v.updated_at)
        : v.published_at ? 'Published by ' + (v.published_by || 'someone') + ', ' + when(v.published_at) : 'Saved by ' + (v.updated_by || 'someone') + ', ' + when(v.updated_at) + ', never published';
      var count = v.status === 'draft' ? C.changeCount(C.changes(ed.model, ed.pub, ed.doc)) : v.changed_keys;
      var acts = [
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Preview', 'aria-label': 'Preview version ' + v.number, onclick: function () { previewVersion(v); } }),
        v.status !== 'draft' ? h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Restore', 'aria-label': 'Restore version ' + v.number, onclick: function () { restore(v); } }) : null,
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Copy a preview link (24 hours)', 'aria-label': 'Copy a preview link to version ' + v.number + ' (24 hours)', onclick: function () { shareLink(v.id); } })
      ];
      list.appendChild(h('li', { class: 'ed-hist-v lk-panel' + (ed.frame.mode === 'version' && ed.frame.versionId === v.id ? ' on' : '') }, [
        h('p', { class: 'ed-hist-h' }, [h('b', { text: 'Version ' + v.number }), ' ', tag]),
        h('p', { class: 'hint', text: who }),
        v.note ? h('p', { class: 'ed-hist-note', text: v.note }) : null,
        v.first_version && v.status !== 'draft' ? h('p', { class: 'hint', text: 'The first version' })
          : count != null ? h('p', { class: 'hint', text: plural(count, 'change', 'changes') }) : null,
        h('div', { class: 'ed-hist-acts' }, acts)
      ]));
    });
    if (!ed.versions.length) list.appendChild(h('li', { class: 'hint', text: 'No versions yet. The first save makes version 1.' }));
    kids.push(list);
    kids.forEach(function (k) { if (k) ui.main.appendChild(k); });
  }

  function previewVersion(v) {
    ed.frame.mode = 'version';
    ed.frame.versionId = v.id;
    ed.frame.versionNumber = v.number;
    loadFrame();
    drawMain();
    if (!wide()) openPreview();
  }

  function restore(v) {
    if (ed.draft || dirty()) { openSheet('restore', { version: v }); return; }
    doRestore(v);
  }
  function drawRestore(s) {
    var v = s.data.version;
    var btn = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: s.armed ? 'Tap again: discard it and restore version ' + v.number : 'Discard the draft and restore version ' + v.number, onclick: function () {
      if (!s.armed) { s.armed = true; drawSheet(); return; }
      btn.disabled = true;
      var gone = ed.draft ? A.siteDiscard(ed.draft.id, ed.draft.updated_at) : Promise.resolve({ ok: true });
      gone.then(function (res) {
        if (!res.ok) { btn.disabled = false; s.error = messageFor(res); drawSheet(); return; }
        closeSheet();
        ed.draft = null;
        doRestore(v);
      });
    } });
    sheetFrame('Restore version ' + v.number + '?', [
      h('p', { text: 'Restoring makes a new draft from version ' + v.number + '. There is a draft open, so it has to go first. These changes in it would be lost:' }),
      changesList(ed.pub, ed.doc, true),
      s.error ? h('p', { class: 'msg-err', role: 'alert', text: s.error }) : null,
      h('div', { class: 'ed-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Cancel', onclick: closeSheet }), btn])
    ].filter(Boolean));
  }
  function doRestore(v) {
    A.siteRestore(v.id).then(function (res) {
      if (res.ok) {
        reloadSite('Version ' + v.number + ' is now the draft. Publish it to put it back on the site.');
        return;
      }
      if (handled(res)) return;
      setState('error', messageFor(res));
      toast(messageFor(res), false);
    });
  }

  // "Copy a preview link (24 hours)": a share token for the version, copied, and shown to copy by hand.
  function shareLink(versionId) {
    if (!versionId) { toast('Save first: there is no version to share yet.', false); return; }
    var go = dirty() && ed.draft && versionId === ed.draft.id ? save('button') : Promise.resolve(true);
    go.then(function () {
      A.sitePreviewLink(versionId, 'share', ed.frame.page).then(function (res) {
        if (!res.ok || !res.data) { if (!handled(res)) toast(messageFor(res), false); return; }
        var v = ed.versions.filter(function (x) { return x.id === versionId; })[0] || {};
        var data = { url: res.data.url, expires_at: res.data.expires_at, number: v.number, copied: false };
        var copied = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(data.url).then(function () { return true; }, function () { return false; }) : Promise.resolve(false);
        copied.then(function (ok) { data.copied = ok; openSheet('share', data); });
      });
    });
  }

  window.SCEDITSHEETS = S.add({ PREVIEW_DEPLOY: PREVIEW_DEPLOY, openSheet: openSheet, closeSheet: closeSheet,
    openPublish: openPublish, conflict: conflict, startPolling: startPolling, stopPolling: stopPolling, poll: poll,
    drawElsewhere: drawElsewhere, drawHistory: drawHistory, shareLink: shareLink });
})();
