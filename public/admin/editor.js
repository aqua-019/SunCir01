/* Editor Mode (#editor): change any word on the public site, its windows, the gallery and the pay page, edit the
   lists, choose the share picture, watch the change in a live preview, publish it and undo it from the history.

   A classic script, loaded before admin.js, which only adds the tab and hands #editor here (SCEDITOR.open). Every
   call goes through window.SCADMIN (api.js). The groups and fields come from the spec GET site answers, through
   window.SCEDITCORE (editor-core.js), so a word added to the spec needs no change here. Rich words are drawn under
   their box with SCSITE.render (site.js), which escapes everything but its own marks. Everything else the server
   sends goes on the page as text.

   Addresses: #editor, #editor/<group>, #editor/history and #editor/search?q=. The Forms groups (step 15,
   #editor/form-<form>) are drawn by editor-forms.js (SCEDITFORMS).

   Step 16: "Help: how do I…" and each group's "?" (editor-help.js, SCEDITHELP, with the topics in help.js); the
   publish sheet's "Before you publish" (SCEDITCORE.checklist, with POST site/check-links for the https links); and
   GET site/state every 30 seconds while the Editor is on show, to tell what someone else saved, published or
   discarded (SCEDITCORE.elsewhere). */

/* Step 18: in four files. This one opens and leaves, draws the frame, the outline and the middle pane, changes the
   document, saves, and holds the bar, Find any text, the Photos and video group and the keys; one field is in
   editor-fields.js, the live preview in editor-preview.js, the sheets and the history in editor-sheets.js. They share
   the state (ed, ui, width, linkCache) and call each other through one object, SCPORTAL.room('editor') (see
   portal.js). Adds to the Editor's room (SCPORTAL.room('editor')): nextId, wide, errorOf, messageFor, handled,
   onEditor, dirty, open, adopt, clock, drawAll, drawStart, drawMain, cssEsc, backToOutline, groupTitle, change, save,
   showErrors, errorLinks, setState, closeMore, toast, goField, onFocusField, rememberBack, icon (step 35). Takes from it: valueOf,
   fieldBlock, pairBlock, control, writeMsgs, loadMedia (editor-fields.js); openSheet, closeSheet, openPublish,
   conflict, startPolling, stopPolling, poll, drawElsewhere, drawHistory, shareLink, PREVIEW_DEPLOY
   (editor-sheets.js); loadFrame, reloadFrame, placeFrame, switchPage, sizeFrame, post, sendWord, showInFrame,
   openPreview, closePreview, WIDTHS, PAGE_NAMES (editor-preview.js). Shares: ed (its own), ui (its own), width
   (editor-preview.js). Replaces (with S.share): width (editor-preview.js), linkCache (editor-sheets.js). */
(function () {
  'use strict';
  var D = window.SCDOM, S = window.SCPORTAL.room('editor');
  var $ = D.$, $all = D.$all, h = D.h, when = D.when, plural = D.plural;
  var WIDTHS = S.WIDTHS, PREVIEW_DEPLOY = S.PREVIEW_DEPLOY, PAGE_NAMES = S.PAGE_NAMES;
  // From the other files, found in the room when called (a file may load after this one).
  var valueOf = S.late('valueOf'), fieldBlock = S.late('fieldBlock'), pairBlock = S.late('pairBlock'),
    control = S.late('control'), writeMsgs = S.late('writeMsgs'), loadMedia = S.late('loadMedia'),
    openSheet = S.late('openSheet'), closeSheet = S.late('closeSheet'), openPublish = S.late('openPublish'),
    conflict = S.late('conflict'), startPolling = S.late('startPolling'), stopPolling = S.late('stopPolling'),
    poll = S.late('poll'), drawElsewhere = S.late('drawElsewhere'), drawHistory = S.late('drawHistory'),
    shareLink = S.late('shareLink'), loadFrame = S.late('loadFrame'), reloadFrame = S.late('reloadFrame'),
    placeFrame = S.late('placeFrame'), switchPage = S.late('switchPage'), sizeFrame = S.late('sizeFrame'),
    post = S.late('post'), sendWord = S.late('sendWord'), showInFrame = S.late('showInFrame'),
    openPreview = S.late('openPreview'), closePreview = S.late('closePreview');
  // Shared (see portal.js): this file's copy follows every S.share.
  var width;
  S.watch('width', function (v) { width = v; });

  var A = window.SCADMIN, C = window.SCEDITCORE, L = window.SCEDITLAYOUT, F = window.SCEDITFORMS, HP = window.SCEDITHELP;
  var NY = 'America/New_York';
  var fmtClock = new Intl.DateTimeFormat('en-US', { timeZone: NY, hour: 'numeric', minute: '2-digit' });
  var WIDE = '(min-width: 1024px)';

  var ctx = null;          // what admin.js hands over: { me, status, note }
  var ed;
  S.watch('ed', function (v) { ed = v; });
  S.share('ed', blank());
  var ui;           // the screen's elements, made once per sign-in
  S.watch('ui', function (v) { ui = v; });
  S.share('ui', null);
  var uid = 0;

  function blank() {
    return {
      loaded: false, loading: false, spec: null, model: null, def: null, pub: null, pubVersion: null, versions: [],
      publishHere: true, draft: null, doc: null, saved: null, saving: null, again: false, stateText: '',
      stateKind: 'idle', timer: 0, saver: C.saver(), hist: C.history(), view: 'outline', group: null, q: '', errors: {},
      sheet: null, keepMine: false, media: null, mediaLoading: false, fresh: {}, open: {},
      toastUndo: false, preview: false, pendingFocus: null,
      // step 16: what GET site/state last told (its signature), the line on show, a new draft to start at the next
      // save, a count that moves with every save, publish and reload (an answer from before is dropped), and how many
      // publishes, discards or reloads are under way (no asking meanwhile)
      seen: null, told: null, restart: null, epoch: 0, busy: 0,
      frame: { page: 'home', mode: 'work', versionId: null, url: null, base: null, sent: {}, ready: false, needsReload: false, y: 0, links: {} }
    };
  }
  function nextId(p) { uid += 1; return (p || 'ed') + '-' + uid; }
  function wide() { return window.matchMedia ? window.matchMedia(WIDE).matches : true; }
  function errorOf(res) { return A.errorOf(res); }
  function messageFor(res) {
    if (!res || res.status === 0) return 'The portal cannot be reached. Check your connection.';
    return errorOf(res).message || 'Something went wrong. Try again in a minute.';
  }
  function handled(res) { var c = errorOf(res).code; return c === 'signed_out' || c === 'password_change_required'; }
  function onEditor() { return document.body.getAttribute('data-now') === 'editor'; }
  function docString() { return JSON.stringify(ed.doc); }
  function dirty() { return ed.doc != null && docString() !== ed.saved; }

  // ---------------------------------------------------------------- opening and leaving
  // sub: '' (the outline), a group's id, 'history' or 'search?q=...'.
  var onEditorBefore = false;
  function open(sub, helpers) {
    ctx = helpers || ctx;
    shell();
    var was = ed.view + '|' + ed.group;
    var m = /^search(?:\?q=(.*))?$/.exec(sub || '');
    if (m) { ed.view = 'search'; ed.q = safeDecode(m[1] || ''); }
    else if (sub === 'history') ed.view = 'history';
    else if (sub === 'arrange') ed.view = 'arrange';
    else if (sub && ed.model && ed.model.byGroup[sub]) { ed.view = 'group'; ed.group = sub; }
    else if (sub && !ed.model) { ed.view = 'group'; ed.group = sub; }
    else { ed.view = 'outline'; }
    startPolling();
    if (!ed.loaded) { onEditorBefore = true; load(); return; }
    if (!onEditorBefore) poll();
    if (ed.view === 'group' && !ed.model.byGroup[ed.group]) ed.view = 'outline';
    // Another view starts at its top (step 13: a new section's group used to open at the Arrange view's scroll place).
    if (ui && ui.main && was !== ed.view + '|' + ed.group) ui.main.scrollTop = 0;
    onEditorBefore = true;
    drawAll();
  }
  function safeDecode(s) { try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch (e) { return String(s); } }

  // Leaving the Editor for another tab saves at once.
  function leave() {
    onEditorBefore = false;
    HP.close(true);
    ed.preview = false;
    if (ui) ui.root.classList.remove('ed-full');
    if (ed.loaded && dirty()) save('leave');
  }

  // Signed out: nothing typed or loaded stays.
  function wipe() {
    clearTimeout(ed.timer);
    stopPolling();
    HP.close(true);
    S.share('linkCache', {});
    S.share('ed', blank());
    if (ui && ui.host) ui.host.textContent = '';
    S.share('ui', null);
  }

  function load() {
    if (ed.loading) return;
    ed.loading = true;
    drawLoading();
    A.site().then(function (res) {
      ed.loading = false;
      if (!res.ok || !res.data) {
        if (handled(res)) return;
        drawFailed(messageFor(res));
        return;
      }
      adopt(res.data, true);
      if (ed.view === 'group' && !ed.model.byGroup[ed.group]) ed.view = 'outline';
      drawAll();
      loadFrame();
    });
  }

  // GET site's answer becomes the screen's state. With a draft, the draft is opened; with none, the published version
  // (or the default document) is the starting point, and the first save makes the draft.
  function adopt(d, first) {
    ed.spec = d.spec;
    ed.def = d['default'];
    ed.pub = d.published && d.published.doc ? d.published.doc : d['default'];
    ed.pubVersion = d.published || null;
    ed.versions = d.versions || [];
    ed.publishHere = d.publish_here !== false;
    ed.draft = d.draft || null;
    var start = ed.draft && ed.draft.doc ? ed.draft.doc : ed.pub;
    ed.doc = C.clone(start);
    ed.saved = JSON.stringify(start);
    ed.model = C.build(ed.spec, ed.doc);
    ed.errors = {};
    ed.fresh = {};
    if (first) { ed.hist.clear(); ed.saver = C.saver(); }
    ed.restart = null;
    ed.epoch += 1;
    ed.loaded = true;
    setState('idle', ed.draft ? 'Saved ' + clock(ed.draft.updated_at) : 'No changes yet');
  }
  // Step 35: the Editor's few icons, as strokes in the words' colour (aria-hidden; the words say it).
  var ICONS = {
    find: 'M11 4a7 7 0 1 1 0 14a7 7 0 1 1 0-14zM16 16l5 5',
    undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3',
    redo: 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h3',
    tick: 'M5 12.5l4.5 4.5L19 7.5',
    info: 'M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18zM12 11v6M12 7.5v.5',
    lock: 'M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    people: 'M9 11a3.5 3.5 0 1 1 0-7a3.5 3.5 0 1 1 0 7zM3 20c.5-3.5 3-5.5 6-5.5s5.5 2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.8c1.6.8 2.7 2.6 3 5.2',
    grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'
  };
  function icon(name) {
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'ed-ic'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    p.setAttribute('d', ICONS[name] || '');
    svg.appendChild(p);
    return svg;
  }

  function clock(iso) {
    var d = iso ? new Date(window.SCRULES.momentOf(iso)) : new Date(); // the shared rule (public/shared/rules.js)
    return isNaN(d.getTime()) ? '' : fmtClock.format(d);
  }

  // ---------------------------------------------------------------- the screen's frame
  function shell() {
    var host = $('[data-bind="editor"]');
    if (!host) return;
    if (ui && ui.host === host && host.firstChild) return;
    host.textContent = '';
    S.share('ui', { host: host });
    ui.start = h('p', { class: 'ed-start hint' });
    ui.deploy = h('p', { class: 'notice ed-deploy', hidden: true, text: PREVIEW_DEPLOY });
    ui.search = h('input', { id: 'ed-q', class: 'lk-search', type: 'search', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'search',
      placeholder: 'A word, a label or a place', oninput: onSearchInput });
    ui.outlineList = h('div', { class: 'ed-tree' });
    ui.outline = h('nav', { class: 'ed-outline', 'aria-label': 'Editor outline' }, [
      h('div', { class: 'ed-hp-row' }, [HP.button()]),
      HP.card(),
      h('form', { class: 'ed-find', role: 'search', onsubmit: function (e) { e.preventDefault(); onSearchInput(); } }, [
        h('label', { for: 'ed-q', text: 'Find any text' }), h('div', { class: 'lk-find' }, [icon('find'), ui.search])
      ]),
      ui.outlineList
    ]);
    ui.main = h('div', { class: 'ed-main' });
    ui.frameBox = h('div', { class: 'ed-frame-box' });
    ui.pageSel = h('select', { id: 'ed-page', class: 'lk-field', onchange: function (e) { ed.frame.mode = 'work'; switchPage(e.target.value); } },
      ['home', 'gallery', 'pay'].map(function (p) { return h('option', { value: p, text: PAGE_NAMES[p] }); }));
    ui.widths = h('div', { class: 'lk-seg ed-widths', role: 'radiogroup', 'aria-label': 'Preview width' }, Object.keys(WIDTHS).map(function (w) {
      return h('label', null, [h('input', { type: 'radio', name: 'ed-width', value: w, onchange: function () { S.share('width', w); sizeFrame(); } }),
        w === 'phone' ? 'Phone' : w === 'tablet' ? 'Tablet' : 'Computer']);
    }));
    ui.viewNote = h('p', { class: 'ed-view-note', hidden: true });
    ui.back = h('button', { type: 'button', class: 'lk-btn lk-clear lk-40 ed-back-edit', text: 'Back to editing', onclick: closePreview });
    ui.view = h('section', { class: 'ed-view lk-ground', 'aria-label': 'Live preview' }, [
      h('div', { class: 'ed-view-bar' }, [
        ui.back,
        h('div', { class: 'fld ed-page-fld' }, [h('label', { for: 'ed-page', text: 'Page' }), h('span', { class: 'lk-select' }, [ui.pageSel])]),
        ui.widths
      ]),
      ui.viewNote,
      ui.frameBox
    ]);
    ui.panes = h('div', { class: 'ed-panes' }, [ui.outline, ui.main, ui.view]);
    ui.state = h('p', { class: 'ed-state lk-status lk-quiet lk-wraps', role: 'status', 'aria-live': 'polite' });
    // Step 35: the same state as a chip in the top bar, for the eye only (the bar's is the one read out)
    ui.headState = h('p', { class: 'ed-head-st lk-status lk-quiet', 'aria-hidden': 'true' });
    ui.count = h('button', { type: 'button', class: 'ed-count-btn lk-tag', onclick: function () { openSheet('changes'); } });
    ui.undo = h('button', { type: 'button', class: 'lk-btn lk-clear lk-32 ed-ur', 'aria-keyshortcuts': 'Control+Z Meta+Z', onclick: undo }, [icon('undo'), h('span', { class: 'ed-ur-t', text: 'Undo' })]);
    ui.redo = h('button', { type: 'button', class: 'lk-btn lk-clear lk-32 ed-ur', 'aria-keyshortcuts': 'Control+Shift+Z Meta+Shift+Z', onclick: redo }, [icon('redo'), h('span', { class: 'ed-ur-t', text: 'Redo' })]);
    ui.previewBtn = h('button', { type: 'button', class: 'lk-btn lk-clear lk-40 ed-preview-btn', text: 'Preview', onclick: openPreview });
    ui.saveBtn = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40 ed-save', text: 'Save', onclick: function () { save('button'); } });
    ui.publishBtn = h('button', { type: 'button', class: 'lk-btn lk-sun lk-40 ed-publish', text: 'Publish', onclick: openPublish });
    ui.moreBtn = h('button', { type: 'button', class: 'lk-btn lk-clear lk-40 ed-more-btn', text: 'More', 'aria-expanded': 'false', 'aria-controls': 'ed-more', onclick: toggleMore });
    ui.more = h('div', { id: 'ed-more', class: 'ed-more lk-menu', hidden: true }, [
      h('a', { href: '#editor/history', class: 'lk-btn lk-ledge lk-40', text: 'History', onclick: closeMore }),
      h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Copy a preview link (24 hours)', onclick: function () { closeMore(); shareLink(ed.draft ? ed.draft.id : (ed.pubVersion && ed.pubVersion.id)); } }),
      h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-act': 'discard', text: 'Discard the draft', onclick: function () { closeMore(); openSheet('discard'); } })
    ]);
    ui.bar = h('div', { class: 'ed-bar lk-dock lk-bottom', role: 'region', 'aria-label': 'Save and publish' }, [
      h('div', { class: 'ed-bar-in' }, [
        h('div', { class: 'ed-bar-state' }, [ui.state, ui.count]),
        h('div', { class: 'ed-bar-acts' }, [ui.undo, ui.redo, ui.previewBtn, ui.saveBtn, ui.publishBtn, ui.moreBtn]),
        ui.more
      ])
    ]);
    ui.toast = h('div', { class: 'ed-toast lk-bottom', role: 'status', 'aria-live': 'polite' });
    // the toast's glass card, drawn only while it says something (an empty live region stays, for screen readers)
    ui.sheet = h('div', { class: 'ed-sheet lk-scrim', hidden: true });
    // Step 16: what someone else saved, published or discarded. A status screen readers hear; it stays until it is
    // closed or the next such line replaces it.
    ui.elsewhere = h('div', { class: 'ed-else', role: 'status', 'aria-live': 'polite' });
    ui.root = h('div', { class: 'ed' }, [
      // Step 35: the top bar, solid: on a phone "← Portal" (step 23: the portal's bar is hidden while Editor Mode is
      // open; this is the way back, to Today), the title, and the save state as a chip.
      h('div', { class: 'ed-head lk-topbar' }, [
        h('a', { href: '#today', class: 'lk-btn lk-clear lk-40 ed-portal', text: '← Portal' }),
        h('h1', { id: 'ed-h', text: 'Editor Mode' }),
        ui.headState
      ]),
      ui.start,
      ui.elsewhere,
      ui.deploy,
      ui.panes,
      ui.bar,
      ui.toast,
      ui.sheet
    ]);
    host.appendChild(ui.root);
    if (window.ResizeObserver) new ResizeObserver(function () { sizeFrame(); }).observe(ui.frameBox);
    else window.addEventListener('resize', sizeFrame);
    if (window.matchMedia) {
      var mq = window.matchMedia(WIDE);
      // Only a real crossing of the line redraws: a screenshot of the whole page, for one, fires 'change' at the
      // same width, and a redraw would close what was open.
      var wasWide = wide();
      var onChange = function () {
        if (wide() === wasWide) return;
        wasWide = wide();
        if (wasWide) closePreview();
        drawMain(); placeFrame(); HP.relayout();
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
    }
  }

  function drawLoading() {
    if (!ui) return;
    ui.main.textContent = '';
    // loading: the outline's and the fields' places drawn as quiet wells until the words come
    ui.main.appendChild(h('p', { class: 'hint ed-loading', text: 'Loading the site\'s words…' }));
    ui.main.appendChild(h('div', { class: 'ed-ph', 'aria-hidden': 'true' }, [h('span'), h('span'), h('span')]));
  }
  function drawFailed(text) {
    if (!ui) return;
    ui.main.textContent = '';
    ui.main.appendChild(h('p', { class: 'msg-err', role: 'alert', text: text }));
    ui.main.appendChild(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Try again', onclick: load }));
  }

  function drawAll() {
    if (!ui || !ed.loaded) return;
    ui.deploy.hidden = ed.publishHere;
    drawStart();
    drawOutline();
    drawMain();
    drawBar();
    $all('input[name="ed-width"]', ui.widths).forEach(function (r) { r.checked = r.value === width; });
    placeFrame();
  }

  function drawStart() {
    var t;
    if (ed.restart) t = 'No draft now: your changes will start a new draft when you save, compared with ' + (ed.pubVersion ? 'version ' + ed.pubVersion.number : 'the original words') + '.';
    else if (ed.draft) t = 'Draft saved by ' + (ed.draft.updated_by || 'someone on the team') + ', ' + when(ed.draft.updated_at) + '. Your changes go into it.';
    else if (ed.pubVersion) t = 'No draft yet: you start from version ' + ed.pubVersion.number + ', live since ' + when(ed.pubVersion.published_at) + '. The first save makes the draft.';
    else t = 'Nothing has been published yet: you start from the site\'s original words. The first save makes the draft.';
    ui.start.textContent = t;
  }

  // ---------------------------------------------------------------- the outline
  function groupLink(g, current, counts) {
    var n = counts[g.id] || 0, bad = errorCount(g.id);
    return h('li', null, [h('a', { href: '#editor/' + g.id, 'aria-current': current === g.id ? 'page' : null }, [
      h('span', { text: g.linkLabel || g.label }),
      bad ? h('span', { class: 'ed-badge lk-status lk-err lk-22', text: plural(bad, 'problem', 'problems') }) : n ? h('span', { class: 'ed-badge lk-count lk-22', text: plural(n, 'change', 'changes') }) : null
    ])]);
  }
  function errorCount(groupId) {
    return Object.keys(ed.errors).filter(function (id) { var f = ed.model.fields[id]; return f && f.group === groupId && ed.errors[id].length; }).length;
  }
  function drawOutline() {
    var m = ed.model, cur = ed.view === 'group' ? ed.group : ed.view === 'history' ? 'history' : ed.view === 'arrange' ? 'arrange' : null;
    var counts = {};
    C.changes(m, ed.pub, ed.doc).forEach(function (c) { counts[c.group] = (counts[c.group] || 0) + (c.total || 1); });
    var by = function (part) { return m.groups.filter(function (g) { return g.part === part; }); };
    var home = m.byGroup['page-home'];
    var tree = ui.outlineList;
    tree.textContent = '';
    var homeLi = groupLink(home, cur, counts);
    var arrange = h('li', null, [h('a', { href: '#editor/arrange', 'aria-current': cur === 'arrange' ? 'page' : null }, [
      h('span', { text: 'Arrange the home page' }),
      counts.arrange ? h('span', { class: 'ed-badge lk-count lk-22', text: plural(counts.arrange, 'change', 'changes') }) : null
    ])]);
    homeLi.appendChild(h('ul', { class: 'ed-sub' }, [arrange].concat(by('sections').map(function (g) { return groupLink(g, cur, counts); }))));
    homeLi.appendChild(h('p', { class: 'ed-sub-h', text: 'Windows' }));
    homeLi.appendChild(h('ul', { class: 'ed-sub' }, by('windows').map(function (g) { return groupLink(g, cur, counts); })));
    tree.appendChild(h('h2', { class: 'ed-part', text: 'Pages' }));
    tree.appendChild(h('ul', null, [homeLi].concat(['page-gallery', 'page-pay', 'every-page'].map(function (id) { return groupLink(m.byGroup[id], cur, counts); }))));
    tree.appendChild(h('h2', { class: 'ed-part', text: 'Header and footer' }));
    tree.appendChild(h('ul', null, by('chrome').map(function (g) { return groupLink(g, cur, counts); })));
    if (by('look').length) {
      tree.appendChild(h('h2', { class: 'ed-part', text: 'Look' }));
      tree.appendChild(h('ul', null, by('look').map(function (g) { return groupLink(g, cur, counts); })));
    }
    tree.appendChild(h('h2', { class: 'ed-part', text: 'Lists' }));
    tree.appendChild(h('ul', null, by('lists').map(function (g) { return groupLink(g, cur, counts); })));
    if (by('forms').length) {
      tree.appendChild(h('h2', { class: 'ed-part', text: 'Forms' }));
      tree.appendChild(h('ul', null, by('forms').map(function (g) { return groupLink(g, cur, counts); })));
    }
    tree.appendChild(h('h2', { class: 'ed-part', text: 'Sharing and search' }));
    tree.appendChild(h('ul', null, by('sharing').map(function (g) { return groupLink(g, cur, counts); })));
    tree.appendChild(h('h2', { class: 'ed-part', text: 'Photos and video' }));
    tree.appendChild(h('ul', null, by('media').map(function (g) { return groupLink(g, cur, counts); })));
    tree.appendChild(h('h2', { class: 'ed-part', text: 'History' }));
    tree.appendChild(h('ul', null, [h('li', null, [h('a', { href: '#editor/history', 'aria-current': cur === 'history' ? 'page' : null, text: 'Every version, and restoring one' })])]));
    if (ui.search.value !== ed.q && document.activeElement !== ui.search) ui.search.value = ed.q;
    // On a phone the outline shows on its own at #editor; a group, the history or the search on their own after it.
    ui.root.setAttribute('data-view', ed.view);
  }

  // ---------------------------------------------------------------- the middle pane
  // Redrawn on navigation and on changes to its shape (a list item added, undo): the focus, the selection and the
  // scroll place are put back.
  function drawMain() {
    if (!ui || !ed.loaded) return;
    var keep = keepFocus();
    var scroll = ui.main.scrollTop;
    ui.main.textContent = '';
    if (ed.view === 'history') drawHistory();
    else if (ed.view === 'search') drawSearch();
    else if (ed.view === 'arrange') L.drawArrange(ui.main);
    else if (ed.view === 'group') drawGroup(ed.model.byGroup[ed.group]);
    else drawWelcome();
    ui.main.scrollTop = scroll;
    putFocus(keep);
    if (ed.pendingFocus) { var pf = ed.pendingFocus; ed.pendingFocus = null; focusField(pf.id, pf.path); }
  }
  function keepFocus() {
    var a = document.activeElement;
    if (!a || !ui.main.contains(a) || !a.getAttribute('data-k')) return null;
    return { k: a.getAttribute('data-k'), s: a.selectionStart, e: a.selectionEnd };
  }
  function putFocus(keep) {
    if (!keep) return;
    var el = $('[data-k="' + cssEsc(keep.k) + '"]', ui.main);
    if (!el) return;
    el.focus({ preventScroll: true });
    try { if (keep.s != null) el.setSelectionRange(keep.s, keep.e); } catch (e) { /* not a text box */ }
  }
  function cssEsc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'); }

  function drawWelcome() {
    var kids = [h('h2', { text: 'Choose what to change' }),
      h('p', { class: 'hint', text: wide() ? 'Pick a part of the site on the left, find any text with the search, or tap a word in the preview.'
        : 'Pick a part of the site above, or find any text with the search. Preview shows the page with your changes.' })];
    ui.main.appendChild(h('div', { class: 'ed-welcome' }, kids));
  }

  function backToOutline() {
    return wide() ? null : h('p', { class: 'ed-back' }, [h('a', { href: '#editor', text: '\u2190 Outline' })]);
  }

  function drawGroup(g) {
    if (!g) return drawWelcome();
    var kids = [backToOutline(), groupTitle(g.label, g.id)];
    if (g.part === 'windows') kids.push(h('p', { class: 'hint', text: 'These words show in a window over the home page. Open it in the preview to see them.' }));
    if (g.section) kids.push(h('p', { class: 'ed-show' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Show it in the preview', onclick: function () { showInFrame(g.section); } })]));
    var lk = C.lookOf(ed.doc);
    if (g.section === 'reel' && !lk.sound) kids.push(lookNote('Sound is off: the sound player is not shown. Its words are kept for when it is back on.'));
    if (g.section === 'hero' && !lk.water) kids.push(lookNote('Particle water is off: the particle meter is not shown. Its words are kept for when it is back on.'));
    if (g.links && g.links.length) {
      kids.push(h('p', { class: 'ed-links' }, ['Also here: '].concat(g.links.map(function (id, i) {
        return h('span', null, [i ? ', ' : '', h('a', { href: '#editor/' + id, text: ed.model.byGroup[id].label })]);
      }))));
    }
    if (g.part === 'media') { kids.forEach(function (k) { if (k) ui.main.appendChild(k); }); return drawMedia(); }
    if (g.id === 'look') { kids.concat(L.lookExtras()).forEach(function (k) { if (k) ui.main.appendChild(k); }); return; }
    if (g.part === 'forms') { kids.concat(F.groupExtras(g)).forEach(function (k) { if (k) ui.main.appendChild(k); }); return; }
    if (g.id === 'window-signup') kids.push(F.waiverNote());
    if (C.FORM_OF_GROUP && C.FORM_OF_GROUP[g.id]) kids.push(h('p', { class: 'ed-links' }, [h('a', { href: '#editor/form-' + C.FORM_OF_GROUP[g.id], text: 'Its questions' }), ': what the form asks besides its own fields']));
    if (g.library) kids = kids.concat(L.groupExtras(g));
    else if (g.part === 'sections') kids.push(h('p', { class: 'ed-links' }, [h('a', { href: '#editor/arrange', text: 'Arrange the home page' }), ': where it shows, its layout and its place']));
    if (g.id === 'banner') kids = kids.concat(L.bannerExtras());
    if (g.id === 'list-sponsors') kids = kids.concat(L.sponsorsExtras());
    var fields = C.fieldsIn(ed.model, g.id);
    var box = h('div', { class: 'ed-fields' });
    fields.forEach(function (f) {
      if (f.pair && f.pairRole === 'other' && ed.model.fields[f.pair + '.one']) return;
      box.appendChild(f.pair ? pairBlock(f) : fieldBlock(f));
    });
    kids.push(box);
    if (g.id === 'sharing') kids = kids.concat(L.sharingExtras());
    kids.forEach(function (k) { if (k) ui.main.appendChild(k); });
  }

  // A group's title with its "?" beside it (step 16): the help topic for it. A sibling of the heading, so the heading's
  // name stays the group's.
  function groupTitle(label, id) {
    return h('div', { class: 'ed-group-top' }, [h('h2', { class: 'ed-group-h', text: label }), HP.mark(id)]);
  }

  // A section whose part the Look's switches leave out says so (step 14).
  function lookNote(text) {
    return h('p', { class: 'ed-note lk-note' }, [text + ' ', h('a', { href: '#editor/look', text: 'Change it in Look' })]);
  }

  // ---------------------------------------------------------------- changing the document
  // Every change goes through here: one undo step per field (typing on in the same field adds to it), the save timer,
  // the bar, and the preview (a word as it is typed; anything else after the next save).
  function change(key, path, value, f) {
    if (C.same(C.getAt(ed.doc, path), value)) return;
    var before = docString();
    ed.hist.record(before, key);
    C.setAt(ed.doc, path, value);
    if (ed.errors[f.id]) ed.errors[f.id] = ed.errors[f.id].filter(function (e) { return e.key !== key; });
    ed.toastUndo && toast('', false);
    afterChange();
    if (f.word && typeof value === 'string') sendWord(f.id, value, f.kind === 'rich');
    else ed.frame.needsReload = true;
    if (f.lib && ed.model.byGroup['lib-' + f.lib]) ed.model.byGroup['lib-' + f.lib].label = C.sectionName(ed.spec, C.sectionById(ed.doc, f.lib));
    L.refreshLive();
  }

  // A change to the home page's arrangement (step 13): one undo step, the model built again (a library section's
  // fields sit at its place), saved a second after the last such change, and the preview reloaded at its place.
  // calm: saved on the usual timer instead (a new question, whose words come next: its id follows its label).
  function structural(doc, said, calm) {
    ed.hist.close();
    ed.hist.record(docString(), null);
    ed.hist.close();
    ed.doc = doc;
    ed.model = C.build(ed.spec, ed.doc);
    ed.frame.needsReload = true;
    ed.saver.change(Date.now(), !calm);
    setState('dirty', 'Changes not saved yet');
    schedule();
    drawMain();
    drawOutline();
    drawBarSoon();
    if (said) toast(said, false);
  }
  function afterChange() {
    ed.saver.change(Date.now());
    setState('dirty', 'Changes not saved yet');
    schedule();
    drawBarSoon();
  }
  var barTimer = 0;
  function drawBarSoon() { clearTimeout(barTimer); barTimer = setTimeout(function () { drawBar(); drawOutline(); }, 250); }

  function undo() {
    var cur = docString();
    var prev = ed.hist.undo(cur);
    if (prev == null) { toast('Nothing to undo.', false); return; }
    restoreDoc(prev, 'Undone.');
  }
  function redo() {
    var cur = docString();
    var next = ed.hist.redo(cur);
    if (next == null) { toast('Nothing to redo.', false); return; }
    restoreDoc(next, 'Redone.');
  }
  function restoreDoc(json, said) {
    var before = ed.doc;
    ed.doc = JSON.parse(json);
    if (!C.same(before.sections, ed.doc.sections)) { ed.model = C.build(ed.spec, ed.doc); ed.saver.change(Date.now(), true); }
    else if (!C.same(before.theme, ed.doc.theme) || !C.same(before.forms, ed.doc.forms)) ed.saver.change(Date.now(), true);
    pushWords(before);
    afterChange();
    drawMain();
    drawBar();
    drawOutline();
    toast(said, false);
  }
  // The words that differ from what the preview shows, sent to it; anything else waits for a reload.
  function pushWords(before) {
    var W = ed.doc.words || {}, B = (before && before.words) || {};
    Object.keys(W).forEach(function (k) { if (W[k] !== B[k]) sendWord(k, W[k], ed.model.fields[k] && ed.model.fields[k].kind === 'rich'); });
    ['theme', 'meta', 'nav', 'footer', 'lists', 'sections', 'forms'].forEach(function (k) { if (!C.same(ed.doc[k], before && before[k])) ed.frame.needsReload = true; });
  }

  // ---------------------------------------------------------------- saving
  function schedule() {
    clearTimeout(ed.timer);
    var due = ed.saver.due();
    if (due == null) return;
    ed.timer = setTimeout(function () { save('timer'); }, Math.max(0, due - Date.now()));
  }

  // Saves the draft now. reason: 'timer', 'button', 'publish', 'leave', 'hidden'. Answers a promise of true when
  // everything is saved.
  function save(reason, note) {
    clearTimeout(ed.timer);
    if (!ed.loaded) return Promise.resolve(false);
    if (ed.saving) { ed.again = true; return ed.saving.then(function () { return save(reason, note); }); }
    if (!dirty() && note == null) {
      if (reason === 'button') setState('saved', ed.draft ? 'Saved ' + clock(ed.draft.updated_at) : 'Nothing to save yet');
      return Promise.resolve(true);
    }
    // Someone published or discarded the draft while there were changes here (step 16): the next save starts a new
    // draft, after a sheet that lists them. Nothing is saved by the timer or on leaving meanwhile.
    if (ed.restart && reason !== 'restart') {
      setState('dirty', 'Not saved yet: saving starts a new draft');
      if (reason === 'button' || reason === 'publish') openSheet('restart');
      return Promise.resolve(false);
    }
    var local = C.checkDoc(ed.spec, ed.model, ed.doc, ed.def);
    if (local.length) {
      if (reason === 'timer' || reason === 'hidden' || reason === 'leave') { ed.errors = {}; local.forEach(function (e) { addError(e.pointer, e.message); }); drawOutline(); }
      else showErrors(local.map(function (e) { return { path: e.pointer, message: e.message }; }));
      setState('error', 'Not saved: ' + plural(local.length, 'thing needs', 'things need') + ' fixing first');
      return Promise.resolve(false);
    }
    var sent = docString(), at = Date.now();
    ed.saver.sent(at);
    ed.epoch += 1;
    setState('saving', 'Saving…');
    var call = A.siteDraft(JSON.parse(sent), ed.draft ? ed.draft.updated_at : null, note || null);
    ed.saving = call.then(function (res) {
      ed.saving = null;
      ed.epoch += 1;
      if (res.ok && res.data && res.data.draft) {
        var created = res.data.created;
        ed.draft = res.data.draft;
        ed.saved = sent;
        ed.fresh = {};
        ed.errors = {};
        setState('saved', 'Saved ' + clock(ed.draft.updated_at));
        drawStart();
        updateVersions(ed.draft);
        if (created && ed.told && !ed.told.load) drawElsewhere(null);
        if (created) { ed.frame.mode = 'work'; loadFrame(); }
        else if (ed.frame.needsReload) reloadFrame();
        if (dirty()) { ed.saver.change(Date.now()); schedule(); }
        drawBar();
        return true;
      }
      ed.saver.failed(Date.now());
      var e = errorOf(res);
      if (res.status === 409 && e.code === 'changed_elsewhere') { conflict(res.data.draft || null, sent); return false; }
      if (res.status === 400 && e.code === 'invalid_document' && Array.isArray(res.data.errors)) {
        showErrors(res.data.errors);
        setState('error', 'Not saved: ' + plural(res.data.errors.length, 'thing needs', 'things need') + ' fixing');
        return false;
      }
      if (handled(res)) return false;
      setState('error', 'Not saved: ' + messageFor(res));
      // try again later, unless the person presses Save first
      ed.timer = setTimeout(function () { if (dirty()) save('timer'); }, C.GAP_MS);
      return false;
    });
    return ed.saving;
  }

  function updateVersions(v) {
    if (!v || !v.id) return;
    var found = false;
    ed.versions = ed.versions.map(function (x) { if (x.id === v.id) { found = true; var y = C.clone(v); delete y.doc; y.changed_keys = x.changed_keys; return y; } return x; });
    if (!found) { var y = C.clone(v); delete y.doc; ed.versions.unshift(y); }
  }

  // Validator errors, from the server or from the check before a save, shown on their fields.
  function addError(pointer, message) {
    var r = C.fieldOfPointer(ed.model, pointer);
    if (!r) return;
    var key = C.ptr(r.field.kind === 'list' || r.field.kind === 'questions' ? C.unptr(pointer) : r.field.path);
    (ed.errors[r.field.id] = ed.errors[r.field.id] || []).push({ key: key, message: message, path: pointer });
  }
  function showErrors(list) {
    ed.errors = {};
    list.forEach(function (e) { addError(e.path, e.message); });
    drawOutline();
    if (ed.view === 'group') drawMain();
  }
  function errorLinks() {
    var out = [];
    Object.keys(ed.errors).forEach(function (id) {
      var f = ed.model.fields[id];
      (ed.errors[id] || []).forEach(function (e) {
        out.push(h('li', null, [h('a', { href: '#editor/' + f.group, text: e.message, onclick: function (ev) {
          ev.preventDefault(); closeSheet(); goField(id, C.unptr(e.path));
        } })]));
      });
    });
    return out.length ? h('ul', { class: 'ed-errs' }, out) : null;
  }

  // ---------------------------------------------------------------- the bar
  function setState(kind, text) {
    ed.stateKind = kind;
    ed.stateText = text;
    if (ui) {
      var tone = TONES[kind === 'idle' && !ed.draft ? 'none' : kind] || 'lk-quiet';
      ui.state.textContent = text; ui.state.className = 'ed-state lk-status lk-wraps ' + tone + ' ' + kind;
      ui.headState.textContent = text; ui.headState.className = 'ed-head-st lk-status ' + tone;
    }
  }
  // Step 35: each save state's chip: Saved in --ok, Saving… in the tide, changes not saved in gold, Not saved in --err,
  // nothing yet quiet.
  var TONES = { none: 'lk-quiet', idle: 'lk-ok', saved: 'lk-ok', saving: '', dirty: 'lk-gold', error: 'lk-err' };
  function drawBar() {
    if (!ui || !ed.loaded) return;
    var n = C.changeCount(C.changes(ed.model, ed.pub, ed.doc));
    window.SCLOOK.roll(ui.count, n ? plural(n, 'change', 'changes') : 'No changes', 'changes');
    ui.count.className = 'ed-count-btn ' + (n ? 'lk-count' : 'lk-tag');
    ui.count.disabled = !n;
    ui.undo.disabled = !ed.hist.canUndo();
    ui.redo.disabled = !ed.hist.canRedo();
    ui.state.textContent = ed.stateText;
    ui.headState.textContent = ed.stateText;
    var discard = $('[data-act="discard"]', ui.more);
    if (discard) discard.disabled = !ed.draft;
  }
  function toggleMore() {
    var open = ui.more.hidden;
    ui.more.hidden = !open;
    ui.moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function closeMore() { if (ui) { ui.more.hidden = true; ui.moreBtn.setAttribute('aria-expanded', 'false'); } }

  var toastTimer = 0;
  function toast(text, withUndo, ms) {
    clearTimeout(toastTimer);
    ui.toast.textContent = '';
    ui.toast.classList.remove('lk-toast');
    ed.toastUndo = !!withUndo;
    if (!text) return;
    ui.toast.classList.add('lk-toast');
    ui.toast.appendChild(h('span', { class: 'lk-toast-i', 'aria-hidden': 'true' }, [icon(withUndo ? 'undo' : 'tick')]));
    ui.toast.appendChild(h('span', { class: 'lk-toast-l ed-toast-l', text: text }));
    if (withUndo) ui.toast.appendChild(h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Undo', onclick: function () { toast('', false); undo(); } }));
    toastTimer = setTimeout(function () { ui.toast.textContent = ''; ui.toast.classList.remove('lk-toast'); ed.toastUndo = false; }, ms || (withUndo ? 9000 : 4000));
  }

  // ---------------------------------------------------------------- find any text
  var searchTimer = 0;
  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      var q = ui.search.value.trim();
      ed.q = q;
      var target = q ? '#editor/search?q=' + encodeURIComponent(q) : '#editor';
      if (location.hash !== target) history.replaceState(null, '', location.pathname + location.search + target);
      ed.view = q ? 'search' : 'outline';
      drawOutline();
      drawMain();
    }, 200);
  }
  function drawSearch() {
    var kids = [backToOutline(), groupTitle('Find any text', 'search')];
    var res = ed.q ? C.search(ed.model, ed.doc, ed.q, 80) : [];
    kids.push(h('p', { class: 'hint', role: 'status', text: !ed.q ? 'Type in the search box.' : res.length ? plural(res.length, 'match', 'matches') + ' for "' + ed.q + '"' + (res.length >= 80 ? ' (the first 80)' : '') : 'Nothing matches "' + ed.q + '".' }));
    var list = h('ul', { class: 'ed-results' });
    res.forEach(function (r) {
      var g = ed.model.byGroup[r.group];
      list.appendChild(h('li', null, [h('button', { type: 'button', class: 'ed-result lk-row lk-alone lk-go', onclick: function () { goField(r.id, r.path); } }, [
        h('b', { text: r.label }),
        h('span', { class: 'ed-where', text: (r.place || g.label) }),
        h('span', { class: 'ed-snip', text: r.text.length > 140 ? r.text.slice(0, 140) + '…' : r.text })
      ])]));
    });
    kids.push(list);
    kids.forEach(function (k) { if (k) ui.main.appendChild(k); });
  }

  // Opens a field: its group, the list item it is in, focus, and the preview scrolled to it and outlined.
  function goField(id, path) {
    var f = ed.model.fields[id];
    if (!f) return;
    if ((f.kind === 'list' || f.kind === 'questions') && path && path.length > f.path.length) {
      var list = C.getAt(ed.doc, f.path) || [];
      var key = C.ptr(f.path);
      var it = list[path[f.path.length]];
      if (it && it.id) ed.open[key + ':' + it.id] = true;
      // a nested list's item too (a question in a FAQ group)
      if (path.length > f.path.length + 2 && it) {
        var inner = it[path[f.path.length + 1]], innerIt = Array.isArray(inner) ? inner[path[f.path.length + 2]] : null;
        if (innerIt && innerIt.id) ed.open[C.ptr(f.path.concat([path[f.path.length], path[f.path.length + 1]])) + ':' + innerIt.id] = true;
      }
    }
    ed.pendingFocus = { id: id, path: path };
    var target = '#editor/' + f.group;
    if (location.hash !== target) location.hash = target;
    else { ed.view = 'group'; ed.group = f.group; drawOutline(); drawMain(); }
    if (ed.frame.page !== f.page && f.page) switchPage(f.page);
    var fk = frameKeyOf(f);
    if (fk) setTimeout(function () { showInFrame(fk); }, 50);
  }
  function focusField(id, path) {
    var f = ed.model.fields[id];
    if (!f) return;
    var key = path ? C.ptr(path) : C.ptr(f.path);
    var el = $('[data-k="' + cssEsc(key) + '"]', ui.main);
    if (!el && (f.kind === 'list' || f.kind === 'questions')) el = $('[data-k="' + cssEsc(key) + '"] input, [data-k="' + cssEsc(key) + '"] textarea', ui.main) || $('[data-k="' + cssEsc(C.ptr(f.path)) + '"]', ui.main);
    var block = el ? el.closest('.ed-f, .ed-list') : $('[data-field="' + cssEsc(id) + '"]', ui.main);
    if (block) { block.classList.add('ed-hit'); setTimeout(function () { block.classList.remove('ed-hit'); }, 2400); block.scrollIntoView({ block: 'center' }); }
    if (el && el.focus) el.focus({ preventScroll: true });
  }
  // The mark a field shows as in the preview: the word itself, the header's and footer's lists, the prize, or else the
  // section its list shows in.
  function frameKeyOf(f) {
    if (f.word) return f.id;
    if (/^\/(nav|footer)\//.test(f.id)) return f.id;
    if (f.id.indexOf('/lists/prize') === 0) return '/lists/prize';
    var at = /^home\/([a-z]+)$/.exec(f.at || '');
    // the sponsors: the first Sponsors section the page has
    if (at && at[1] === 'sponsors') { var ss = (ed.doc.sections || []).filter(function (s) { return s && s.type === 'sponsors' && s.show !== 'none'; })[0]; return ss ? ss.id : null; }
    return at ? at[1] : null;
  }
  function onFocusField(f, path) {
    var k = frameKeyOf(f);
    if (k) showInFrame(k);
    if (f.page && ed.frame.page !== f.page && ed.frame.mode === 'work') switchPage(f.page);
  }

  // ---------------------------------------------------------------- Photos and video
  function drawMedia() {
    if (!ed.media && !ed.mediaLoading) loadMedia();
    var box = h('div', { class: 'ed-media' });
    box.appendChild(h('p', { class: 'ed-panel-note lk-tip-line' }, [icon('info'), h('span', { text: 'Photos change the site as soon as you place them; they are not part of the draft.' })]));
    if (!ed.media) { box.appendChild(h('p', { class: 'hint', text: ed.mediaLoading ? 'Loading the photos…' : 'The photos could not be loaded.' })); ui.main.appendChild(box); return; }
    var s = ed.media.showing || {};
    function tile(m, empty) {
      if (!m) return h('div', { class: 'ed-tile empty' }, [h('span', { class: 'ed-tile-m lk-well' }), h('span', { text: empty })]);
      return h('div', { class: 'ed-tile' }, [h('span', { class: 'ed-tile-m lk-media' }, [m.thumb_url ? D.photo(m, 'picker', { alt: m.alt || '', width: 160, height: 120, loading: 'lazy' }) : null]),
        h('span', { text: (m.caption || m.alt || (m.kind === 'video' ? 'A video' : 'A photo')) + (m.visible ? '' : ' (hidden)') })]);
    }
    function change(place, label) { return h('a', { href: '#media/' + place, class: 'lk-btn lk-clear lk-32', text: 'Change', 'aria-label': 'Change ' + label + ' in Photos and video', onclick: rememberBack }); }
    box.appendChild(h('section', { class: 'ed-media-p' }, [h('h3', { text: 'The home strip' }), h('p', { class: 'hint', text: 'Four photos under "Records to beat", left to right.' }),
      h('div', { class: 'ed-tiles' }, (s.home || [null, null, null, null]).map(function (m, i) { return tile(m, 'Place ' + (i + 1) + ': empty'); })), change('home', 'the home strip')]));
    box.appendChild(h('section', { class: 'ed-media-p' }, [h('h3', { text: 'The reel' }), tile(s.reel, 'None chosen: the promo reel that came with the site plays.'), change('reel', 'the reel')]));
    box.appendChild(h('section', { class: 'ed-media-p' }, [h('h3', { text: 'The drone video' }), tile(s.drone, 'None chosen: the site shows none.'), change('drone', 'the drone video')]));
    box.appendChild(h('section', { class: 'ed-media-p' }, [h('h3', { text: 'The gallery' }), h('p', { text: plural(s.gallery || 0, 'photo or video is', 'photos and videos are') + ' in the gallery.' }), change('gallery', 'the gallery')]));
    box.appendChild(h('p', null, ['The share picture is part of the draft: ', h('a', { href: '#editor/sharing', text: 'Sharing and search' }), '.']));
    ui.main.appendChild(box);
  }
  var backTo = null;
  function rememberBack() { backTo = location.hash && location.hash.indexOf('#editor') === 0 ? location.hash : '#editor/media'; if (dirty()) save('leave'); }

  // ---------------------------------------------------------------- keys and leaving the tab
  document.addEventListener('keydown', function (e) {
    if (!onEditor() || !ed.loaded) return;
    if (e.key === 'Escape' && HP.isOpen() && !ed.sheet) { HP.close(); return; }
    if (e.key === 'Escape' && ed.preview) { closePreview(); return; }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.target && e.target.closest && e.target.closest('.ed-sheet, .ed-find')) return;
    var k = String(e.key).toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
    else if (k === 's') { e.preventDefault(); save('button'); }
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && ed.loaded && dirty()) save('hidden');
    if (document.visibilityState === 'visible') poll();
  });
  window.addEventListener('pagehide', function () { if (ed.loaded && dirty() && !ed.saving) save('hidden'); });
  document.addEventListener('click', function (e) {
    if (!ui || ui.more.hidden) return;
    if (!ui.more.contains(e.target) && e.target !== ui.moreBtn) closeMore();
  });

  // The kit's sheet, asking which kind to add (a section, a question): the title on its glass chrome, the kinds as
  // raised cards on an opaque body. o: { id, title, hint, kinds: [{ kids, add }], cls, grid, gone }.
  function pickSheet(o) {
    var dlg = h('dialog', { class: 'ed-lib-pick lk-sheet' + (o.cls || ''), 'aria-labelledby': o.id }, [
      h('div', { class: 'ed-sheet-h' }, [h('h2', { id: o.id, text: o.title })]),
      h('div', { class: 'ed-sheet-b lk-sheet-body' }, [
        h('p', { class: 'hint', text: o.hint }),
        h('ul', { class: 'ed-lib-grid' + (o.grid || '') }, o.kinds.map(function (k) {
          return h('li', null, [h('button', { type: 'button', class: 'ed-lib-o lk-raised', onclick: function () { dlg.close(); k.add(); } }, k.kids)]);
        })),
        h('div', { class: 'ed-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Cancel', onclick: function () { dlg.close(); } })])
      ])
    ]);
    dlg.addEventListener('close', function () { dlg.remove(); if (o.gone) o.gone(); });
    document.body.appendChild(dlg);
    dlg.showModal();
    var first = dlg.querySelector('.ed-lib-o');
    if (first) first.focus();
  }

  L.init({
    ed: function () { return ed; }, nextId: nextId, toast: toast, valueOf: valueOf, writeMsgs: writeMsgs,
    change: change, closeHist: function () { ed.hist.close(); }, structural: structural, redraw: drawMain, loadMedia: loadMedia,
    rememberBack: rememberBack, backToOutline: backToOutline, groupTitle: groupTitle, icon: icon, pickSheet: pickSheet
  });

  HP.init({ wide: wide, viewPane: function () { return ui && ui.view; }, root: function () { return ui && ui.root; }, rememberBack: rememberBack });

  // "Show in the preview" on a form's group: the frame opens that form (sc-open), and opens it again after a reload
  // while the group is still on show.
  function openForm(form) {
    ed.frame.openForm = form;
    if (!wide()) openPreview();
    if (ed.frame.page !== 'home') { switchPage('home'); return; }
    post({ type: 'sc-open', form: form });
  }

  F.init({
    ed: function () { return ed; }, nextId: nextId, toast: toast, change: change, structural: structural, redraw: drawMain,
    control: control, closeHist: function () { ed.hist.close(); }, openForm: openForm, icon: icon, pickSheet: pickSheet
  });

  window.SCEDITOR = {
    open: open,
    leave: leave,
    wipe: wipe,
    // The Media tab shows "Back to Editor Mode" when it was opened from here.
    backLink: function () { return backTo; },
    clearBack: function () { backTo = null; },
    // for the tests and the screen's own use
    state: function () { return { loaded: ed.loaded, dirty: dirty(), saving: !!ed.saving, view: ed.view, group: ed.group }; }
  };

  S.add({ nextId: nextId, wide: wide, errorOf: errorOf, messageFor: messageFor, handled: handled, onEditor: onEditor,
    dirty: dirty, open: open, adopt: adopt, clock: clock, drawAll: drawAll, drawStart: drawStart, drawMain: drawMain,
    cssEsc: cssEsc, backToOutline: backToOutline, groupTitle: groupTitle, change: change, save: save,
    showErrors: showErrors, errorLinks: errorLinks, setState: setState, closeMore: closeMore, toast: toast,
    goField: goField, onFocusField: onFocusField, rememberBack: rememberBack, icon: icon });
})();
