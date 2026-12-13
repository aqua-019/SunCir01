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
(function () {
  'use strict';
  var A = window.SCADMIN, C = window.SCEDITCORE, L = window.SCEDITLAYOUT, F = window.SCEDITFORMS, HP = window.SCEDITHELP;
  var R = window.SCSITE && window.SCSITE.render;
  var NY = 'America/New_York';
  var fmtClock = new Intl.DateTimeFormat('en-US', { timeZone: NY, hour: 'numeric', minute: '2-digit' });
  var fmtWhen = new Intl.DateTimeFormat('en-US', { timeZone: NY, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  var WIDTHS = { phone: 390, tablet: 768, computer: 1440 };
  var WIDE = '(min-width: 1024px)';
  var PREVIEW_DEPLOY = 'This is a preview of the code. Drafts you save here are the live draft; publish from the live site\'s portal.';
  var PAGE_NAMES = { home: 'Home page', gallery: 'Gallery page', pay: 'Pay page' };
  // Step 16: how often Editor Mode asks GET site/state, and how long a link's check is kept for the visit.
  var POLL_MS = 30000;
  var LINK_KEEP_MS = 10 * 60 * 1000;

  var ctx = null;          // what admin.js hands over: { me, status, note }
  var ed = blank();
  var ui = null;           // the screen's elements, made once per sign-in
  var uid = 0;
  // The preview's width is kept for the visit, in page memory only.
  var width = 'computer';

  function blank() {
    return {
      loaded: false, loading: false, spec: null, model: null, def: null, pub: null, pubVersion: null, versions: [],
      publishHere: true, draft: null, doc: null, saved: null, savedAt: null, saving: null, again: false, stateText: '',
      stateKind: 'idle', timer: 0, saver: C.saver(), hist: C.history(), view: 'outline', group: null, q: '', errors: {},
      sheet: null, keepMine: false, discardArmed: false, media: null, mediaLoading: false, fresh: {}, open: {},
      toastUndo: false, preview: false, pendingFocus: null,
      // step 16: what GET site/state last told (its signature), the line on show, a new draft to start at the next
      // save, a count that moves with every save, publish and reload (an answer from before is dropped), and how many
      // publishes, discards or reloads are under way (no asking meanwhile)
      seen: null, told: null, restart: null, epoch: 0, busy: 0,
      frame: { page: 'home', mode: 'work', versionId: null, url: null, base: null, sent: {}, ready: false, needsReload: false, y: 0, links: {} }
    };
  }

  // ---------------------------------------------------------------- helpers
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    (kids || []).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }
  function nextId(p) { uid += 1; return (p || 'ed') + '-' + uid; }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(String(iso).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
    return isNaN(d.getTime()) ? '' : fmtWhen.format(d);
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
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
  function nounOf(f) { return (C.nouns[f.noun] || ['item', 'items'])[0]; }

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
    linkCache = {};
    ed = blank();
    if (ui && ui.host) ui.host.textContent = '';
    ui = null;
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
  function clock(iso) {
    var d = iso ? new Date(String(iso).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00')) : new Date();
    return isNaN(d.getTime()) ? '' : fmtClock.format(d);
  }

  // ---------------------------------------------------------------- the screen's frame
  function shell() {
    var host = $('[data-bind="editor"]');
    if (!host) return;
    if (ui && ui.host === host && host.firstChild) return;
    host.textContent = '';
    ui = { host: host };
    ui.start = h('p', { class: 'ed-start hint' });
    ui.deploy = h('p', { class: 'notice ed-deploy', hidden: true, text: PREVIEW_DEPLOY });
    ui.search = h('input', { id: 'ed-q', type: 'search', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'search',
      placeholder: 'A word, a label or a place', oninput: onSearchInput });
    ui.outlineList = h('div', { class: 'ed-tree' });
    ui.outline = h('nav', { class: 'ed-outline', 'aria-label': 'Editor outline' }, [
      h('div', { class: 'ed-hp-row' }, [HP.button()]),
      HP.card(),
      h('form', { class: 'ed-find', role: 'search', onsubmit: function (e) { e.preventDefault(); onSearchInput(); } }, [
        h('label', { for: 'ed-q', text: 'Find any text' }), ui.search
      ]),
      ui.outlineList
    ]);
    ui.main = h('div', { class: 'ed-main' });
    ui.frameBox = h('div', { class: 'ed-frame-box' });
    ui.pageSel = h('select', { id: 'ed-page', onchange: function (e) { ed.frame.mode = 'work'; switchPage(e.target.value); } },
      ['home', 'gallery', 'pay'].map(function (p) { return h('option', { value: p, text: PAGE_NAMES[p] }); }));
    ui.widths = h('div', { class: 'seg ed-widths', role: 'radiogroup', 'aria-label': 'Preview width' }, Object.keys(WIDTHS).map(function (w) {
      return h('label', null, [h('input', { type: 'radio', name: 'ed-width', value: w, onchange: function () { width = w; sizeFrame(); } }),
        w === 'phone' ? 'Phone' : w === 'tablet' ? 'Tablet' : 'Computer']);
    }));
    ui.viewNote = h('p', { class: 'ed-view-note', hidden: true });
    ui.back = h('button', { type: 'button', class: 'btn alt sm ed-back-edit', text: 'Back to editing', onclick: closePreview });
    ui.view = h('section', { class: 'ed-view', 'aria-label': 'Live preview' }, [
      h('div', { class: 'ed-view-bar' }, [
        ui.back,
        h('div', { class: 'fld ed-page-fld' }, [h('label', { for: 'ed-page', text: 'Page' }), ui.pageSel]),
        ui.widths
      ]),
      ui.viewNote,
      ui.frameBox
    ]);
    ui.panes = h('div', { class: 'ed-panes' }, [ui.outline, ui.main, ui.view]);
    ui.state = h('p', { class: 'ed-state', role: 'status', 'aria-live': 'polite' });
    ui.count = h('button', { type: 'button', class: 'lnk ed-count-btn', onclick: function () { openSheet('changes'); } });
    ui.undo = h('button', { type: 'button', class: 'btn alt sm', text: 'Undo', 'aria-keyshortcuts': 'Control+Z Meta+Z', onclick: undo });
    ui.redo = h('button', { type: 'button', class: 'btn alt sm', text: 'Redo', 'aria-keyshortcuts': 'Control+Shift+Z Meta+Shift+Z', onclick: redo });
    ui.previewBtn = h('button', { type: 'button', class: 'btn alt sm ed-preview-btn', text: 'Preview', onclick: openPreview });
    ui.saveBtn = h('button', { type: 'button', class: 'btn alt sm', text: 'Save', onclick: function () { save('button'); } });
    ui.publishBtn = h('button', { type: 'button', class: 'btn sm', text: 'Publish', onclick: openPublish });
    ui.moreBtn = h('button', { type: 'button', class: 'btn alt sm', text: 'More', 'aria-expanded': 'false', 'aria-controls': 'ed-more', onclick: toggleMore });
    ui.more = h('div', { id: 'ed-more', class: 'ed-more', hidden: true }, [
      h('a', { href: '#editor/history', class: 'btn alt sm', text: 'History', onclick: closeMore }),
      h('button', { type: 'button', class: 'btn alt sm', text: 'Copy a preview link (24 hours)', onclick: function () { closeMore(); shareLink(ed.draft ? ed.draft.id : (ed.pubVersion && ed.pubVersion.id)); } }),
      h('button', { type: 'button', class: 'btn alt sm danger', 'data-act': 'discard', text: 'Discard the draft', onclick: function () { closeMore(); openSheet('discard'); } })
    ]);
    ui.bar = h('div', { class: 'ed-bar', role: 'region', 'aria-label': 'Save and publish' }, [
      h('div', { class: 'ed-bar-in' }, [
        h('div', { class: 'ed-bar-state' }, [ui.state, ui.count]),
        h('div', { class: 'ed-bar-acts' }, [ui.undo, ui.redo, ui.previewBtn, ui.saveBtn, ui.publishBtn, ui.moreBtn]),
        ui.more
      ])
    ]);
    ui.toast = h('div', { class: 'ed-toast', role: 'status', 'aria-live': 'polite' });
    ui.sheet = h('div', { class: 'ed-sheet', hidden: true });
    // Step 16: what someone else saved, published or discarded. A status screen readers hear; it stays until it is
    // closed or the next such line replaces it.
    ui.elsewhere = h('div', { class: 'ed-else', role: 'status', 'aria-live': 'polite' });
    ui.root = h('div', { class: 'ed' }, [
      h('div', { class: 'ed-head' }, [h('h1', { id: 'ed-h', text: 'Editor Mode' }), ui.start]),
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
    ui.main.appendChild(h('p', { class: 'hint', text: 'Loading the site\'s words…' }));
  }
  function drawFailed(text) {
    if (!ui) return;
    ui.main.textContent = '';
    ui.main.appendChild(h('p', { class: 'msg-err', role: 'alert', text: text }));
    ui.main.appendChild(h('button', { type: 'button', class: 'btn alt sm', text: 'Try again', onclick: load }));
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
      bad ? h('span', { class: 'ed-badge bad', text: plural(bad, 'problem', 'problems') }) : n ? h('span', { class: 'ed-badge', text: plural(n, 'change', 'changes') }) : null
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
      counts.arrange ? h('span', { class: 'ed-badge', text: plural(counts.arrange, 'change', 'changes') }) : null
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
    if (g.section) kids.push(h('p', null, [h('button', { type: 'button', class: 'lnk', text: 'Show it in the preview', onclick: function () { showInFrame(g.section); } })]));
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
    return h('p', { class: 'ed-note' }, [text + ' ', h('a', { href: '#editor/look', text: 'Change it in Look' })]);
  }

  // ---------------------------------------------------------------- one field
  function valueOf(f, path) { return C.getAt(ed.doc, path || f.path); }
  function defOf(f, path) { return C.getAt(ed.def, path || f.path); }

  function fieldBlock(f) {
    if (f.kind === 'list') return h('div', { class: 'ed-f ed-f-list', 'data-field': f.id }, [listControl(f, f.path)]);
    var id = nextId('ed-f');
    var where = h('p', { class: 'ed-where', id: id + '-w', text: f.place || '' });
    var head = [f.kind === 'media' ? h('p', { class: 'ed-label', text: f.label }) : h('label', { for: id, text: f.label }), where];
    var body = control(f, f.path, id, f.label);
    return h('div', { class: 'ed-f', 'data-field': f.id }, head.concat(body));
  }

  // The .one and .other words, shown together as "With 1" and "With more than 1".
  function pairBlock(f) {
    var one = ed.model.fields[f.pair + '.one'], other = ed.model.fields[f.pair + '.other'];
    var id1 = nextId('ed-f'), id2 = nextId('ed-f');
    return h('fieldset', { class: 'ed-f ed-pair', 'data-field': one.id }, [
      h('legend', { text: other.label }),
      h('p', { class: 'ed-where', text: one.place || '' }),
      h('div', { class: 'ed-pair-one', 'data-field': one.id }, [h('label', { for: id1, text: 'With 1' })].concat(control(one, one.path, id1, 'With 1'))),
      h('div', { class: 'ed-pair-other', 'data-field': other.id }, [h('label', { for: id2, text: 'With more than 1' })].concat(control(other, other.path, id2, 'With more than 1')))
    ]);
  }

  // A field's checks as they stand in this document: links to its library sections (step 13), the banner's days.
  function chk(f, value, def) {
    var o = {};
    Object.keys(f).forEach(function (k) { o[k] = f[k]; });
    o.doc = ed.doc;
    if (f.id === '/nav/banner/ends') o.after = C.getAt(ed.doc, ['nav', 'banner', 'starts']) || null;
    return C.check(ed.spec, o, value, def);
  }

  // The box for a value at path, with its count, its placeholders, its checks and "Back to the original".
  function control(f, path, id, label) {
    var k = f.kind, key = C.ptr(path);
    var out = [], describe = [];
    var msgs = h('div', { class: 'ed-msgs', id: id + '-m', 'aria-live': 'polite' });
    describe.push(id + '-m');
    var input;
    if (k === 'text' || k === 'label' || k === 'rich') {
      var v = valueOf(f, path);
      var long = (f.max || 0) > 90 || k === 'rich';
      input = h(long ? 'textarea' : 'input', { id: id, 'data-k': key, class: 'ed-box' + (long ? ' long' : ''), maxlength: f.max || null,
        spellcheck: 'true', autocapitalize: 'sentences', rows: long ? Math.min(5, Math.max(2, Math.ceil((f.max || 80) / 70))) : null });
      if (!long) input.type = 'text';
      input.value = v == null ? '' : String(v);
      var count = f.max ? h('span', { class: 'ed-count', id: id + '-c' }) : null;
      if (count) describe.push(id + '-c');
      var rendered = k === 'rich' ? h('div', { class: 'ed-rendered', onclick: function (e) { if (e.target.closest('a')) e.preventDefault(); } }) : null;
      var tools = k === 'rich' ? richTools(f, input, path) : null;
      var help = [];
      if (f.help) help.push(h('p', { class: 'hint', text: f.help }));
      (f.vars || []).forEach(function (p) { help.push(h('p', { class: 'hint ed-var' }, [h('code', { text: '{' + p + '}' }), ' becomes ' + C.varText(p) + '.'])); });
      if (help.length) { var hid = id + '-h'; describe.push(hid); help = [h('div', { id: hid, class: 'ed-help' }, help)]; }
      input.addEventListener('input', function () {
        var val = input.value;
        if (!(k === 'rich' && f.lines) && val.indexOf('\n') >= 0) { val = val.replace(/\r?\n/g, ' '); input.value = val; }
        change(key, path, val, f);
        refresh();
      });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !(k === 'rich' && f.lines) && input.tagName === 'TEXTAREA') e.preventDefault(); });
      input.addEventListener('focus', function () { onFocusField(f, path); });
      input.addEventListener('blur', function () { ed.hist.close(); });
      var refresh = function () {
        var r = chk(f, input.value, defOf(f, path));
        if (count && r.count) { count.textContent = r.count.n + ' of ' + r.count.max; count.classList.toggle('near', r.count.near); }
        if (rendered) { rendered.innerHTML = R ? R.rich(input.value) : ''; }
        writeMsgs(msgs, r, key);
        input.setAttribute('aria-invalid', r.errors.length || serverErrors(key).length ? 'true' : 'false');
      };
      if (tools) out.push(tools);
      out.push(input);
      if (count) out.push(count);
      out = out.concat(help);
      if (rendered) out.push(h('div', { class: 'ed-look' }, [h('p', { class: 'ed-look-h', text: 'As it will look' }), rendered]));
      input.setAttribute('aria-describedby', [id + '-w'].concat(describe).join(' '));
      refresh();
    } else if (k === 'number') {
      var dollars = /dollars/.test(f.label);
      input = h('input', { id: id, 'data-k': key, class: 'ed-box num', type: 'number', inputmode: 'numeric', min: f.min, max: f.max, step: 1 });
      var nv = valueOf(f, path);
      input.value = nv == null ? '' : String(nv);
      input.addEventListener('input', function () {
        var t = input.value.trim(), n = t === '' ? null : Number(t);
        change(key, path, n === null || isNaN(n) ? null : n, f);
        writeMsgs(msgs, chk(f, n === null || isNaN(n) ? null : n), key);
      });
      input.addEventListener('focus', function () { onFocusField(f, path); });
      input.addEventListener('blur', function () { ed.hist.close(); });
      out.push(dollars ? h('div', { class: 'ed-money' }, [h('span', { 'aria-hidden': 'true', text: '$' }), input]) : input);
      out.push(h('p', { class: 'hint', text: 'From ' + f.min + ' to ' + f.max + (dollars ? ' dollars.' : '.') }));
      input.setAttribute('aria-describedby', id + '-m');
      writeMsgs(msgs, chk(f, nv), key);
    } else if (k === 'flag') {
      input = h('input', { id: id, 'data-k': key, type: 'checkbox', role: 'switch', class: 'ed-switch' });
      input.checked = valueOf(f, path) === true;
      input.addEventListener('change', function () { change(key, path, input.checked, f); ed.hist.close(); });
      out.push(h('p', { class: 'hint', text: 'On: ' + (f.label || '').toLowerCase() + '.' }));
      out.unshift(input);
    } else if (k === 'choice') {
      input = h('select', { id: id, 'data-k': key, class: 'ed-box' }, (f.choices || []).map(function (c) {
        return h('option', { value: c, text: choiceLabel(f, c) });
      }));
      input.value = valueOf(f, path);
      input.addEventListener('change', function () { change(key, path, input.value, f); ed.hist.close(); });
      out.push(input);
    } else if (L.handles(f)) {
      out = out.concat(L.control(f, path, id, key, msgs));
    } else if (k === 'target') {
      out = out.concat(targetControl(f, path, id, key, msgs));
    } else if (k === 'media') {
      out = out.concat(mediaControl(f, path));
    } else if (k === 'list') {
      return [listControl(f, path)];
    }
    out.push(msgs);
    if (k !== 'media' && !f.lib && !L.handles(f)) out.push(originalBox(f, path, key));
    return out;
  }

  function choiceLabel(f, c) {
    if (f.choiceSet) return C.choiceText(f, c);
    // A FAQ answer's tag: the words the page shows for it.
    var w = ed.doc.words && ed.doc.words['faq.src.' + c];
    return w || (c === '' ? '(none)' : c);
  }

  function serverErrors(key) {
    var out = [];
    Object.keys(ed.errors).forEach(function (id) { (ed.errors[id] || []).forEach(function (e) { if (e.key === key) out.push(e.message); }); });
    return out;
  }
  function writeMsgs(box, r, key) {
    box.textContent = '';
    var errs = r.errors.concat(serverErrors(key).filter(function (m) { return r.errors.indexOf(m) < 0; }));
    errs.forEach(function (e) { box.appendChild(h('p', { class: 'ed-err', text: e })); });
    (r.notes || []).forEach(function (n) { box.appendChild(h('p', { class: 'ed-note', text: n })); });
  }

  // "Back to the original": shows the default document's value first, then puts it back.
  function originalBox(f, path, key) {
    var orig = defOf(f, path);
    var wrapEl = h('div', { class: 'ed-orig' });
    function draw() {
      wrapEl.textContent = '';
      if (orig === undefined || C.same(orig, valueOf(f, path))) return;
      var shown = h('div', { class: 'ed-orig-box', hidden: true }, [
        h('p', null, [h('b', { text: 'The original: ' }), C.shown(f, orig)]),
        h('button', { type: 'button', class: 'btn alt sm', text: 'Put the original back', onclick: function () {
          change(key, path, C.clone(orig), f);
          ed.hist.close();
          drawMain();
        } })
      ]);
      var btn = h('button', { type: 'button', class: 'lnk ed-orig-btn', 'aria-expanded': 'false', text: 'Back to the original', onclick: function () {
        shown.hidden = !shown.hidden;
        btn.setAttribute('aria-expanded', shown.hidden ? 'false' : 'true');
      } });
      wrapEl.appendChild(btn);
      wrapEl.appendChild(shown);
    }
    draw();
    wrapEl._draw = draw;
    return wrapEl;
  }

  // ---- rich text: Bold, Gold highlight, Link and Line break, and the link picker
  function richTools(f, input, path) {
    var key = C.ptr(path);
    function apply(r) {
      input.value = r.value;
      input.focus();
      try { input.setSelectionRange(r.start, r.end); } catch (e) { /* ignore */ }
      ed.hist.close();
      change(key, path, r.value, f);
      ed.hist.close();
      input.dispatchEvent(new Event('input'));
    }
    var picker = h('div', { class: 'ed-link-pick', hidden: true });
    var bar = h('div', { class: 'ed-tools', role: 'toolbar', 'aria-label': 'Marks for ' + f.label }, [
      h('button', { type: 'button', class: 'btn alt sm', text: 'Bold', onclick: function () { apply(C.wrap(input.value, input.selectionStart, input.selectionEnd, '**', 'bold words')); } }),
      f.marks && f.marks.indexOf('g') < 0 ? null : h('button', { type: 'button', class: 'btn alt sm', text: 'Gold highlight', onclick: function () { apply(C.wrap(input.value, input.selectionStart, input.selectionEnd, '==', 'gold words')); } }),
      h('button', { type: 'button', class: 'btn alt sm', text: 'Link', 'aria-expanded': 'false', onclick: function (e) {
        var b = e.currentTarget;
        if (!picker.hidden) { picker.hidden = true; b.setAttribute('aria-expanded', 'false'); return; }
        drawPicker(picker, input, function (target, text) {
          picker.hidden = true; b.setAttribute('aria-expanded', 'false');
          apply(C.insertLink(input.value, input.selectionStart, input.selectionEnd, text, target));
        });
        picker.hidden = false; b.setAttribute('aria-expanded', 'true');
      } }),
      f.lines ? h('button', { type: 'button', class: 'btn alt sm', text: 'Line break', onclick: function () { apply(C.insertBreak(input.value, input.selectionStart, input.selectionEnd)); } }) : null
    ]);
    return h('div', { class: 'ed-rich' }, [bar, picker]);
  }

  function drawPicker(box, input, done) {
    box.textContent = '';
    var sel = { start: input.selectionStart, end: input.selectionEnd };
    var id = nextId('ed-lp');
    var targets = C.targets(ed.spec, false, ed.doc);
    var choose = h('select', { id: id + '-t' }, [h('option', { value: '', text: 'Choose…' })]
      .concat([h('optgroup', { label: 'A section of the home page' }, targets.filter(function (t) { return t.kind === 'section'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
        h('optgroup', { label: 'One of the site\'s pages' }, targets.filter(function (t) { return t.kind === 'page'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
        h('option', { value: 'https', text: 'An address on the web (https://)' })]));
    var url = h('input', { id: id + '-u', type: 'url', inputmode: 'url', autocapitalize: 'none', spellcheck: 'false', placeholder: 'https://', hidden: true });
    var urlLabel = h('label', { for: id + '-u', text: 'The address', hidden: true });
    var why = h('p', { class: 'ed-err', role: 'alert', hidden: true });
    var hidden = h('p', { class: 'ed-note', hidden: true });
    var go = h('button', { type: 'button', class: 'btn sm', text: 'Add the link', disabled: true });
    function target() { return choose.value === 'https' ? url.value.trim() : choose.value; }
    function check() {
      var isUrl = choose.value === 'https';
      url.hidden = !isUrl; urlLabel.hidden = !isUrl;
      var t = target(), problem = t ? C.checkTarget(ed.spec, t, false, ed.doc) : null;
      why.hidden = !problem || (isUrl && !url.value.trim());
      why.textContent = problem || '';
      go.disabled = !t || !!problem;
      var hn = t && !problem ? C.hiddenNote(ed.spec, ed.doc, t) : null;
      hidden.hidden = !hn; hidden.textContent = hn || '';
    }
    choose.addEventListener('change', function () { check(); if (choose.value === 'https') url.focus(); });
    url.addEventListener('input', check);
    go.addEventListener('click', function () {
      var t = target();
      if (!t || C.checkTarget(ed.spec, t, false, ed.doc)) return;
      try { input.setSelectionRange(sel.start, sel.end); } catch (e) { /* ignore */ }
      var label = '';
      targets.forEach(function (x) { if (x.value === t) label = x.label; });
      done(t, label || t);
    });
    box.appendChild(h('div', { class: 'fld' }, [h('label', { for: id + '-t', text: 'The link goes to' }), choose]));
    box.appendChild(h('div', { class: 'fld' }, [urlLabel, url]));
    box.appendChild(why);
    box.appendChild(hidden);
    box.appendChild(h('p', { class: 'hint', text: 'Select the words to link first, or the link takes the place\'s name.' }));
    box.appendChild(go);
    check();
    choose.focus();
  }

  // ---- a link's target in the header and footer lists
  function targetControl(f, path, id, key, msgs) {
    var targets = C.targets(ed.spec, !f.lib, ed.doc, f.signup), v = valueOf(f, path) || '';
    var note = h('p', { class: 'ed-note', hidden: true });
    function noteFor(t) { var hn = C.hiddenNote(ed.spec, ed.doc, t); note.hidden = !hn; note.textContent = hn || ''; }
    var known = targets.some(function (t) { return t.value === v; });
    var sel = h('select', { id: id, 'data-k': key, class: 'ed-box' }, [
      h('optgroup', { label: 'A section of the home page' }, targets.filter(function (t) { return t.kind === 'section'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
      h('optgroup', { label: 'One of the site\'s pages' }, targets.filter(function (t) { return t.kind === 'page'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
      h('optgroup', { label: 'A window' }, targets.filter(function (t) { return t.kind === 'window'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
      h('option', { value: 'https', text: 'An address on the web (https://)' })
    ]);
    sel.value = known ? v : 'https';
    var url = h('input', { id: id + '-u', 'data-k': key + '#url', class: 'ed-box', type: 'url', inputmode: 'url', autocapitalize: 'none', spellcheck: 'false', placeholder: 'https://', hidden: known });
    var urlLabel = h('label', { for: id + '-u', text: 'The address', hidden: known });
    url.value = known ? '' : v;
    function put() {
      var t = sel.value === 'https' ? url.value.trim() : sel.value;
      url.hidden = sel.value !== 'https'; urlLabel.hidden = url.hidden;
      change(key, path, t, f);
      writeMsgs(msgs, chk(f, t), key);
      noteFor(t);
    }
    sel.addEventListener('change', function () { put(); ed.hist.close(); if (sel.value === 'https') url.focus(); });
    url.addEventListener('input', put);
    url.addEventListener('blur', function () { ed.hist.close(); });
    writeMsgs(msgs, chk(f, v), key);
    noteFor(v);
    return [sel, urlLabel, url, note];
  }

  // ---- the share picture: a picker of ready photos, None, and Upload a new one
  function mediaControl(f, path) {
    var box = h('div', { class: 'ed-pick', role: 'radiogroup', 'aria-label': f.label });
    var cur = valueOf(f, path) || null;
    if (!ed.media && !ed.mediaLoading) loadMedia();
    var name = nextId('ed-share');
    function option(value, kids) {
      var r = h('input', { type: 'radio', name: name, value: value || '', 'data-k': C.ptr(path) + '#' + (value || 'none') });
      r.checked = (value || null) === cur;
      r.addEventListener('change', function () { change(C.ptr(path), path, value || null, f); ed.hist.close(); drawMain(); });
      return h('label', { class: 'ed-pick-o' + (r.checked ? ' on' : '') }, [r].concat(kids));
    }
    box.appendChild(option(null, [h('span', { class: 'ed-pick-none', text: 'None' })]));
    if (!ed.media) box.appendChild(h('p', { class: 'hint', text: ed.mediaLoading ? 'Loading the photos…' : 'The photos could not be loaded.' }));
    else {
      var photos = ed.media.photos || [];
      if (cur && !photos.some(function (p) { return p.id === cur; })) box.appendChild(h('p', { class: 'ed-note', text: 'The chosen photo is no longer on the site, so no picture shows. Choose another, or None.' }));
      photos.forEach(function (p) {
        box.appendChild(option(p.id, [p.thumb_url ? h('img', { src: p.thumb_url, alt: p.alt || '', width: 96, height: 72, loading: 'lazy' }) : null,
          h('span', { text: p.caption || p.alt || 'A photo' + (p.event_name ? ' from ' + p.event_name : '') })]));
      });
      if (!photos.length) box.appendChild(h('p', { class: 'hint', text: 'No photos are on the site yet.' }));
    }
    return [box, h('p', null, [h('a', { href: '#media/upload', class: 'btn alt sm', text: 'Upload a new one', onclick: function () { rememberBack(); } })]),
      h('p', { class: 'hint', text: 'Only a photo that is on the site can be the share picture. The share picture is part of the draft.' })];
  }

  function loadMedia() {
    ed.mediaLoading = true;
    A.siteMedia().then(function (res) {
      ed.mediaLoading = false;
      if (res.ok && res.data) ed.media = res.data;
      else if (!handled(res)) ed.media = null;
      if (ed.view === 'arrange' || (ed.view === 'group' && (ed.group === 'media' || ed.group === 'sharing' || /^lib-/.test(ed.group)))) drawMain();
    });
  }

  // ---- lists: add, remove (with Undo), move up and down, drag on a computer
  function listControl(f, path) {
    var list = valueOf(f, path) || [];
    var key = C.ptr(path);
    var noun = (C.nouns[f.noun] || ['item', 'items']);
    var box = h('div', { class: 'ed-list', 'data-k': key });
    box.appendChild(h('h3', { class: 'ed-list-h', text: f.label }));
    if (f.place) box.appendChild(h('p', { class: 'ed-where', text: f.place }));
    var items = h('ol', { class: 'ed-items' });
    var nk = C.nameKey(f.item);
    list.forEach(function (it, i) {
      var ipath = path.concat([i]);
      var ikey = C.ptr(ipath);
      var openNow = !!ed.open[key + ':' + (it && it.id)];
      var nameText = (it && nk && it[nk]) ? String(it[nk]) : 'New ' + noun[0];
      var bodyId = nextId('ed-it');
      var toggle = h('button', { type: 'button', class: 'ed-item-t', 'aria-expanded': openNow ? 'true' : 'false', 'aria-controls': bodyId, 'data-k': ikey + '#open',
        onclick: function () { ed.open[key + ':' + it.id] = !openNow; drawMain(); } }, [h('span', { text: nameText })]);
      var acts = h('span', { class: 'ed-item-acts' }, [
        h('button', { type: 'button', class: 'btn alt sm', text: 'Up', 'data-k': ikey + '#up', 'data-say': 'Move {name} up', disabled: i === 0, 'aria-label': 'Move ' + nameText + ' up', onclick: function () { moveItem(f, path, i, i - 1); } }),
        h('button', { type: 'button', class: 'btn alt sm', text: 'Down', 'data-k': ikey + '#down', 'data-say': 'Move {name} down', disabled: i === list.length - 1, 'aria-label': 'Move ' + nameText + ' down', onclick: function () { moveItem(f, path, i, i + 1); } }),
        h('button', { type: 'button', class: 'btn alt sm', text: 'Remove', 'data-say': 'Remove {name}', 'aria-label': 'Remove ' + nameText, onclick: function () {
          var now = (valueOf(f, path) || [])[i];
          removeItem(f, path, i, (now && nk && now[nk]) || nameText, noun[0]);
        } })
      ]);
      var li = h('li', { class: 'ed-item' + (openNow ? ' open' : ''), 'data-item': it && it.id }, [h('div', { class: 'ed-item-h' }, [toggle, acts])]);
      if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) dragItem(li, f, path, i);
      if (openNow) {
        var body = h('div', { class: 'ed-item-b', id: bodyId });
        Object.keys(f.item).forEach(function (k) {
          var x = f.item[k];
          if (k === 'id') return;
          var sub = { id: f.id, kind: x.kind, label: x.label, max: x.max, min: x.min, empty: !!x.empty, vars: x.vars || [], choices: x.choices || null,
            item: x.item, noun: f.noun + '.' + k, place: null, lines: !!x.lines, optional: x.optional, help: x.help || '',
            choiceSet: f.noun === 'fixes' && k === 'area' ? 'area' : null };
          var fpath = ipath.concat([k]);
          if (x.kind === 'list') { body.appendChild(listControl(sub, fpath)); return; }
          var fid = nextId('ed-f');
          var nameHook = k === nk;
          var block = h('div', { class: 'ed-f ed-sub-f', 'data-field': f.id, 'data-path': C.ptr(fpath) }, [h('label', { for: fid, text: x.label })].concat(control(sub, fpath, fid, x.label)));
          if (nameHook) block.addEventListener('input', function () { renameItem(f, path, i, k, li, noun[0]); });
          body.appendChild(block);
        });
        li.appendChild(body);
      }
      items.appendChild(li);
    });
    box.appendChild(items);
    if (!list.length) box.appendChild(h('p', { class: 'hint', text: 'Nothing in this list yet.' }));
    var full = f.max && list.length >= f.max;
    box.appendChild(h('button', { type: 'button', class: 'btn alt sm', 'data-k': key + '#add', disabled: full, text: 'Add ' + (/^[aeiou]/.test(noun[0]) ? 'an ' : 'a ') + noun[0],
      onclick: function () { addItem(f, path); } }));
    if (full) box.appendChild(h('p', { class: 'hint', text: 'This list holds at most ' + f.max + '.' }));
    return box;
  }

  function takenIds(list) { return (list || []).map(function (x) { return x && x.id; }).filter(Boolean); }
  function addItem(f, path) {
    var list = (valueOf(f, path) || []).slice();
    var it = C.newItem(f.item, takenIds(list));
    list.push(it);
    var key = C.ptr(path);
    ed.fresh[key + ':' + it.id] = true;
    ed.open[key + ':' + it.id] = true;
    ed.hist.close();
    change(key, path, list, f);
    ed.hist.close();
    var nk = C.nameKey(f.item);
    ed.pendingFocus = nk ? { id: f.id, path: path.concat([list.length - 1, nk]) } : null;
    drawMain();
  }
  // As an item's name is typed, its title and its buttons' names follow. A new item's id follows its name too, until
  // the first save; after that it never changes.
  function renameItem(f, path, i, nameKey, li, noun) {
    var key = C.ptr(path);
    var list = valueOf(f, path) || [];
    var it = list[i];
    if (!it) return;
    var name = it[nameKey] ? String(it[nameKey]) : 'New ' + noun;
    var title = $('.ed-item-t span', li);
    if (title) title.textContent = name;
    $all('[data-say]', $('.ed-item-acts', li)).forEach(function (b) { b.setAttribute('aria-label', b.getAttribute('data-say').replace('{name}', name)); });
    if (!ed.fresh[key + ':' + it.id]) return;
    var others = takenIds(list.filter(function (x, j) { return j !== i; }));
    var next = C.idFrom(it[nameKey], others);
    if (next === it.id) return;
    delete ed.fresh[key + ':' + it.id];
    var wasOpen = ed.open[key + ':' + it.id];
    delete ed.open[key + ':' + it.id];
    it.id = next;
    ed.fresh[key + ':' + next] = true;
    if (wasOpen) ed.open[key + ':' + next] = true;
    li.setAttribute('data-item', next);
  }
  function moveItem(f, path, from, to) {
    var list = valueOf(f, path) || [];
    if (to < 0 || to >= list.length) return;
    ed.hist.close();
    change(C.ptr(path), path, C.move(list, from, to), f);
    ed.hist.close();
    var k = C.ptr(path.concat([to])) + (to < from ? '#up' : '#down');
    drawMain();
    var b = $('[data-k="' + cssEsc(k) + '"]', ui.main);
    if (b && !b.disabled) b.focus(); else { var t = $('[data-k="' + cssEsc(C.ptr(path.concat([to])) + '#open') + '"]', ui.main); if (t) t.focus(); }
    toast(to < from ? 'Moved up.' : 'Moved down.', false);
  }
  function removeItem(f, path, i, nameText, noun) {
    var list = (valueOf(f, path) || []).slice();
    list.splice(i, 1);
    ed.hist.close();
    change(C.ptr(path), path, list, f);
    ed.hist.close();
    drawMain();
    toast(noun.charAt(0).toUpperCase() + noun.slice(1) + ' removed: ' + nameText + '.', true);
  }
  function dragItem(li, f, path, i) {
    var head = $('.ed-item-h', li);
    head.setAttribute('draggable', 'true');
    head.addEventListener('dragstart', function (e) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', C.ptr(path) + '|' + i); li.classList.add('drag'); });
    head.addEventListener('dragend', function () { li.classList.remove('drag'); });
    li.addEventListener('dragover', function (e) { e.preventDefault(); li.classList.add('over'); });
    li.addEventListener('dragleave', function () { li.classList.remove('over'); });
    li.addEventListener('drop', function (e) {
      e.preventDefault();
      li.classList.remove('over');
      var d = String(e.dataTransfer.getData('text/plain')).split('|');
      if (d[0] !== C.ptr(path)) return;
      var from = Number(d[1]);
      if (from !== i) moveItem(f, path, from, i);
    });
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
        ed.savedAt = at;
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
    if (ui) { ui.state.textContent = text; ui.state.className = 'ed-state ' + kind; }
  }
  function drawBar() {
    if (!ui || !ed.loaded) return;
    var n = C.changeCount(C.changes(ed.model, ed.pub, ed.doc));
    ui.count.textContent = n ? plural(n, 'change', 'changes') : 'No changes';
    ui.count.disabled = !n;
    ui.undo.disabled = !ed.hist.canUndo();
    ui.redo.disabled = !ed.hist.canRedo();
    ui.state.textContent = ed.stateText;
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
    ed.toastUndo = !!withUndo;
    if (!text) return;
    ui.toast.appendChild(h('span', { text: text }));
    if (withUndo) ui.toast.appendChild(h('button', { type: 'button', class: 'lnk', text: 'Undo', onclick: function () { toast('', false); undo(); } }));
    toastTimer = setTimeout(function () { ui.toast.textContent = ''; ed.toastUndo = false; }, ms || (withUndo ? 9000 : 4000));
  }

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
    var panel = h('div', { class: 'ed-sheet-in card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id }, [h('h2', { id: id, text: title })].concat(kids));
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
    var cancel = h('button', { type: 'button', class: 'btn alt', text: 'Cancel', onclick: closeSheet });
    if (s.kind === 'changes') {
      var since = ed.pubVersion ? 'Changes since version ' + ed.pubVersion.number + ' went live' : 'Changes from the original words';
      sheetFrame(since, [changesList(ed.pub, ed.doc, false), h('div', { class: 'row' }, [h('button', { type: 'button', class: 'btn alt', text: 'Close', onclick: closeSheet })])]);
    } else if (s.kind === 'publish') {
      drawPublish(s, cancel);
    } else if (s.kind === 'restart') {
      drawRestart(s, cancel);
    } else if (s.kind === 'theirs') {
      drawTheirs(s);
    } else if (s.kind === 'discard') {
      var btn = h('button', { type: 'button', class: 'btn danger', text: s.armed ? 'Tap again to discard' : 'Discard the draft', onclick: function () {
        if (!s.armed) { s.armed = true; drawSheet(); return; }
        discard(btn);
      } });
      sheetFrame('Discard the draft?', [
        h('p', { text: 'These changes will be lost. The site keeps showing ' + (ed.pubVersion ? 'version ' + ed.pubVersion.number : 'the original words') + '.' }),
        changesList(ed.pub, ed.doc, true),
        s.error ? h('p', { class: 'msg-err', role: 'alert', text: s.error }) : null,
        h('div', { class: 'row' }, [cancel, btn])
      ].filter(Boolean));
    } else if (s.kind === 'conflict') {
      drawConflict(s);
    } else if (s.kind === 'restore') {
      drawRestore(s);
    } else if (s.kind === 'share') {
      var linkId = nextId('ed-link');
      var linkIn = h('input', { id: linkId, type: 'text', readonly: true, class: 'ed-box', value: s.data.url });
      sheetFrame('Preview link', [
        h('p', { text: 'Anyone with this link can see version ' + s.data.number + ' until ' + when(s.data.expires_at) + '. It is not listed by search engines and is never cached.' }),
        h('div', { class: 'fld' }, [h('label', { for: linkId, text: 'The link' }), linkIn]),
        h('p', { class: 'hint', role: 'status', text: s.data.copied ? 'Copied.' : 'Select it to copy it, if copying did not work.' }),
        h('div', { class: 'row' }, [h('button', { type: 'button', class: 'btn alt', text: 'Close', onclick: closeSheet })])
      ]);
      linkIn.addEventListener('focus', function () { linkIn.select(); });
    }
  }

  // ---- the publish sheet: "Before you publish" (step 16), the changes and the note
  // The sheet opens at once; the photos, the events and the link check fill "Before you publish" in as they come.
  var linkCache = {};      // url -> { state, status, at }: a link's check, kept for the visit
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
  function venueToday() { return window.SCRULES && SCRULES.venueToday ? SCRULES.venueToday() : ''; }

  function drawPublish(s, cancel) {
    var noteId = nextId('ed-note');
    var noteIn = h('input', { id: noteId, type: 'text', maxlength: 120, autocomplete: 'off', class: 'ed-box', 'aria-describedby': noteId + '-c' });
    noteIn.value = s.note || '';
    var noteCount = h('span', { class: 'ed-count', id: noteId + '-c', text: (s.note || '').length + ' of 120' });
    noteIn.addEventListener('input', function () { s.note = noteIn.value; noteCount.textContent = C.chars(noteIn.value) + ' of 120'; });
    s.go = h('button', { type: 'button', class: 'btn', text: 'Publish now', onclick: function () {
      var cl = s.cl;
      if (!cl || cl.nothing || (cl.counts.tick && !s.waiverRead)) return;
      publish(s.go, noteIn.value.trim());
    } });
    s.box = h('section', { class: 'ed-cl' });
    var kids = [];
    if (!ed.publishHere) kids.push(h('p', { class: 'notice', text: PREVIEW_DEPLOY }));
    kids.push(s.box);
    kids.push(h('h3', { text: 'What goes live' }));
    kids.push(h('p', { class: 'hint', text: 'Everything below goes live on the site. Anyone on the team can restore an earlier version from the history.' }));
    kids.push(changesList(ed.pub, ed.doc, true));
    kids.push(h('div', { class: 'fld' }, [h('label', { for: noteId, text: 'What changed, for the history' }), noteIn, noteCount]));
    if (s.error) kids.push(h('p', { class: 'msg-err', role: 'alert', text: s.error }));
    var links = errorLinks();
    if (links && s.error) kids.push(links);
    kids.push(h('div', { class: 'row' }, [cancel, s.go]));
    drawChecklist(s, true);
    sheetFrame('Publish', kids);
  }

  var KINDS = [['tick', 'Needs your tick'], ['check', 'Check'], ['info', 'Good to know']];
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
      box.appendChild(h('p', { class: 'ed-cl-none', text: 'Nothing has changed since the live version.' }));
    } else {
      if (cl.clear && !cl.checking) box.appendChild(h('p', { class: 'ed-cl-clear' }, [h('b', { text: 'All clear' }), ' Nothing needs a tick or a check.']));
      KINDS.forEach(function (k) {
        var items = cl.items.filter(function (x) { return x.kind === k[0]; });
        if (!items.length) return;
        box.appendChild(h('h4', { class: 'ed-cl-k k-' + k[0], text: k[1] + ' (' + items.length + ')' }));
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
      var tick = h('input', { id: wid, type: 'checkbox', 'data-k': 'publish#waiver' });
      tick.checked = !!s.waiverRead;
      tick.addEventListener('change', function () { s.waiverRead = tick.checked; drawChecklist(s); });
      acts.push(h('label', { class: 'ed-check', for: wid }, [tick, ' I have read the new waiver']));
    }
    if (x.fix) acts.push(h('button', { type: 'button', class: 'btn alt sm', text: 'Fix it', 'data-k': 'fix#' + x.key, 'aria-describedby': tid, onclick: function () { fixIt(x.fix); } }));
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
  function liveVersion() {
    if (!window.fetch) return Promise.resolve(null);
    return fetch('/', { cache: 'no-store', credentials: 'omit' }).then(function (r) { return r.text(); }).then(function (t) {
      var m = /<meta name="sc-version" content="(\d+)">/.exec(t);
      return m ? Number(m[1]) : null;
    }, function () { return null; });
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
    var loadBtn = h('button', { type: 'button', class: 'btn alt', text: 'Load theirs', onclick: function () { loadTheirs(theirs); } });
    var keepBtn = h('button', { type: 'button', class: 'btn', text: s.armed ? 'Tap again to save over ' + (theirs ? who + '\'s changes' : 'it') : 'Keep mine', onclick: function () {
      if (!s.armed) { s.armed = true; drawSheet(); return; }
      keepMine(theirs);
    } });
    sheetFrame('Someone else saved the draft', [
      h('p', { text: intro }),
      h('h3', { text: 'Your changes that are not saved' }),
      mineList,
      h('p', { class: 'hint', text: 'Load theirs: their draft opens and your changes above are dropped. Keep mine: your words are saved over theirs.' }),
      h('div', { class: 'row' }, [loadBtn, keepBtn])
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
      acts.push(h('button', { type: 'button', class: 'btn alt sm', text: told.you ? 'See what changed' : 'See what they changed', onclick: seeTheirs }));
      acts.push(h('button', { type: 'button', class: 'btn alt sm', text: 'Load theirs', onclick: function () { drawElsewhere(null); loadTheirs({}); } }));
      acts.push(h('button', { type: 'button', class: 'btn alt sm', text: 'Keep mine for now', onclick: function () { drawElsewhere(null); toast('Your changes stay here. Saving asks whether to keep yours or load theirs.', false, 6000); } }));
    }
    acts.push(h('button', { type: 'button', class: 'lnk ed-else-x', 'aria-label': 'Close this note', text: 'Close', onclick: function () { drawElsewhere(null); } }));
    box.appendChild(h('div', { class: 'ed-else-in notice' }, [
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
      h('div', { class: 'row' }, [
        h('button', { type: 'button', class: 'btn alt', text: 'Keep mine for now', onclick: function () { closeSheet(); drawElsewhere(null); } }),
        h('button', { type: 'button', class: 'btn', text: 'Load theirs', onclick: function () { closeSheet(); drawElsewhere(null); loadTheirs({}); } })
      ])
    ]);
  }
  // Before the first save after someone published or discarded the draft: the changes that will start a new draft.
  function drawRestart(s, cancel) {
    var base = ed.pubVersion ? 'version ' + ed.pubVersion.number : 'the original words';
    var go = h('button', { type: 'button', class: 'btn', text: 'Save as a new draft', onclick: function () {
      closeSheet();
      ed.restart = null;
      drawStart();
      save('restart').then(function (ok) { if (ok) drawElsewhere(null); });
    } });
    sheetFrame('Start a new draft?', [
      h('p', { text: (ed.told && ed.told.text ? ed.told.text + ' ' : '') + 'Saving starts a new draft with your changes, compared with ' + base + '.' }),
      h('h3', { text: 'Your changes' }),
      changesList(ed.pub, ed.doc, false),
      h('div', { class: 'row' }, [cancel, go])
    ]);
  }

  // ---------------------------------------------------------------- history
  function drawHistory() {
    var kids = [backToOutline(), groupTitle('History', 'history'),
      h('p', { class: 'notice', text: 'To undo a bad publish, restore the version before it, then publish.' })];
    if (ed.frame.mode === 'version') kids.push(h('p', null, [h('button', { type: 'button', class: 'btn alt sm', text: 'Back to the draft in the preview', onclick: function () { ed.frame.mode = 'work'; loadFrame(); drawMain(); } })]));
    var list = h('ul', { class: 'ed-hist' });
    ed.versions.forEach(function (v) {
      var tag = v.status === 'published' ? h('span', { class: 'tag st-open', text: 'Live' })
        : v.status === 'draft' ? h('span', { class: 'tag st-draft', text: 'Draft' }) : h('span', { class: 'tag st-past', text: 'Earlier' });
      var who = v.status === 'draft' ? 'Saved by ' + (v.updated_by || 'someone') + ', ' + when(v.updated_at)
        : v.published_at ? 'Published by ' + (v.published_by || 'someone') + ', ' + when(v.published_at) : 'Saved by ' + (v.updated_by || 'someone') + ', ' + when(v.updated_at) + ', never published';
      var count = v.status === 'draft' ? C.changeCount(C.changes(ed.model, ed.pub, ed.doc)) : v.changed_keys;
      var acts = [
        h('button', { type: 'button', class: 'btn alt sm', text: 'Preview', 'aria-label': 'Preview version ' + v.number, onclick: function () { previewVersion(v); } }),
        v.status !== 'draft' ? h('button', { type: 'button', class: 'btn alt sm', text: 'Restore', 'aria-label': 'Restore version ' + v.number, onclick: function () { restore(v); } }) : null,
        h('button', { type: 'button', class: 'btn alt sm', text: 'Copy a preview link (24 hours)', 'aria-label': 'Copy a preview link to version ' + v.number + ' (24 hours)', onclick: function () { shareLink(v.id); } })
      ];
      list.appendChild(h('li', { class: 'ed-hist-v' + (ed.frame.mode === 'version' && ed.frame.versionId === v.id ? ' on' : '') }, [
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
    var btn = h('button', { type: 'button', class: 'btn danger', text: s.armed ? 'Tap again: discard it and restore version ' + v.number : 'Discard the draft and restore version ' + v.number, onclick: function () {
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
      h('div', { class: 'row' }, [h('button', { type: 'button', class: 'btn alt', text: 'Cancel', onclick: closeSheet }), btn])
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
      list.appendChild(h('li', null, [h('button', { type: 'button', class: 'ed-result', onclick: function () { goField(r.id, r.path); } }, [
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
    box.appendChild(h('p', { class: 'notice', text: 'Photos change the site as soon as you place them; they are not part of the draft.' }));
    if (!ed.media) { box.appendChild(h('p', { class: 'hint', text: ed.mediaLoading ? 'Loading the photos…' : 'The photos could not be loaded.' })); ui.main.appendChild(box); return; }
    var s = ed.media.showing || {};
    function tile(m, empty) {
      if (!m) return h('div', { class: 'ed-tile empty' }, [h('span', { text: empty })]);
      return h('div', { class: 'ed-tile' }, [m.thumb_url ? h('img', { src: m.thumb_url, alt: m.alt || '', width: 160, height: 120, loading: 'lazy' }) : null,
        h('span', { text: (m.caption || m.alt || (m.kind === 'video' ? 'A video' : 'A photo')) + (m.visible ? '' : ' (hidden)') })]);
    }
    function change(place, label) { return h('a', { href: '#media/' + place, class: 'btn alt sm', text: 'Change', 'aria-label': 'Change ' + label + ' in the Media tab', onclick: rememberBack }); }
    box.appendChild(h('section', { class: 'ed-media-p' }, [h('h3', { text: 'The home strip' }), h('p', { class: 'hint', text: 'Four photos under "Records to beat", left to right.' }),
      h('div', { class: 'ed-tiles' }, (s.home || [null, null, null, null]).map(function (m, i) { return tile(m, 'Place ' + (i + 1) + ': empty'); })), change('home', 'the home strip')]));
    box.appendChild(h('section', { class: 'ed-media-p' }, [h('h3', { text: 'The reel' }), tile(s.reel, 'None chosen: the promo reel that came with the site plays.'), change('reel', 'the reel')]));
    box.appendChild(h('section', { class: 'ed-media-p' }, [h('h3', { text: 'The drone video' }), tile(s.drone, 'None chosen: the "Drone footage slot" line shows.'), change('drone', 'the drone video')]));
    box.appendChild(h('section', { class: 'ed-media-p' }, [h('h3', { text: 'The gallery' }), h('p', { text: plural(s.gallery || 0, 'photo or video is', 'photos and videos are') + ' in the gallery.' }), change('gallery', 'the gallery')]));
    box.appendChild(h('p', null, ['The share picture is part of the draft: ', h('a', { href: '#editor/sharing', text: 'Sharing and search' }), '.']));
    ui.main.appendChild(box);
  }
  var backTo = null;
  function rememberBack() { backTo = location.hash && location.hash.indexOf('#editor') === 0 ? location.hash : '#editor/media'; if (dirty()) save('leave'); }

  // ---------------------------------------------------------------- the live preview
  function frameKey() { return (ed.frame.mode === 'version' ? ed.frame.versionId : workVersionId()) + ':' + ed.frame.page; }
  function workVersionId() { return ed.draft ? ed.draft.id : ed.pubVersion ? ed.pubVersion.id : null; }

  // Gets a frame token for the version on show (the draft, or the published version before the first save) and
  // loads the frame. With nothing saved or published at all, the live home page shows (it draws the same words).
  function loadFrame() {
    if (!ui || !ed.loaded) return;
    var id = ed.frame.mode === 'version' ? ed.frame.versionId : workVersionId();
    var page = ed.frame.page;
    ui.pageSel.value = page;
    viewNote();
    if (!id) { setFrame(page === 'home' ? '/' : page === 'gallery' ? '/gallery' : '/api/page?p=pay', ed.pub); return; }
    var k = id + ':' + page, cached = ed.frame.links[k];
    var base = ed.frame.mode === 'version' ? null : JSON.parse(ed.saved || 'null');
    if (cached && Date.parse(cached.expires_at) - Date.now() > 5 * 60 * 1000) { setFrame(cached.url, base); return; }
    A.sitePreviewLink(id, 'frame', page).then(function (res) {
      if (frameKey() !== k) return;
      if (!res.ok || !res.data) { if (!handled(res)) frameMessage('The preview cannot be shown: ' + messageFor(res)); return; }
      var u = res.data.url;
      try { var x = new URL(u, location.href); u = x.pathname + x.search; } catch (e) { /* keep as given */ }
      ed.frame.links[k] = { url: u, expires_at: res.data.expires_at };
      setFrame(u, base);
    });
  }
  function frameMessage(text) {
    ui.frameBox.textContent = '';
    ui.frameBox.appendChild(h('p', { class: 'hint ed-frame-msg', text: text }));
    ed.frame.el = null;
  }
  // force: load it again even when it already shows that address (after a save).
  function setFrame(url, base, force) {
    if (!force && ed.frame.el && ui.frameBox.contains(ed.frame.el) && ed.frame.el.getAttribute('src') === url) { ed.frame.base = base; sizeFrame(); return; }
    ed.frame.base = base;
    ed.frame.sent = {};
    ed.frame.ready = false;
    ed.frame.needsReload = false;
    ed.frame.url = url;
    var f = ed.frame.el;
    if (!f || !ui.frameBox.contains(f)) {
      ui.frameBox.textContent = '';
      f = h('iframe', { class: 'ed-frame', title: 'Preview of the site', referrerpolicy: 'no-referrer' });
      ui.frameBox.appendChild(f);
      ed.frame.el = f;
    }
    f.setAttribute('title', 'Preview of the site: ' + PAGE_NAMES[ed.frame.page] + (ed.frame.mode === 'version' ? ', version ' + ed.frame.versionNumber : ''));
    if (f.getAttribute('src') === url) { try { f.contentWindow.location.reload(); } catch (e) { f.setAttribute('src', url); } }
    else f.setAttribute('src', url);
    sizeFrame();
  }
  // After a save: the frame shows the draft as it now is, at the same scroll place.
  function reloadFrame() {
    if (!ed.frame.el || ed.frame.mode !== 'work') return;
    ed.frame.reloading = true;
    setFrame(ed.frame.url, JSON.parse(ed.saved || 'null'), true);
  }
  function placeFrame() {
    if (!ui) return;
    if (!ed.frame.el && ed.loaded && !ed.frame.url) loadFrame();
    sizeFrame();
  }
  function switchPage(page) {
    if (!PAGE_NAMES[page]) return;
    ed.frame.page = page;
    ed.frame.y = 0;
    loadFrame();
  }
  function viewNote() {
    var t = ed.frame.mode === 'version' ? 'Showing version ' + ed.frame.versionNumber + ', not your draft.' : '';
    ui.viewNote.textContent = t;
    ui.viewNote.hidden = !t;
  }
  // The page is drawn at the chosen width and scaled down to fit the pane.
  function sizeFrame() {
    var f = ed.frame.el;
    if (!f || !ui) return;
    var w = WIDTHS[width] || 1440;
    var boxW = ui.frameBox.clientWidth || w, boxH = ui.frameBox.clientHeight || 600;
    var s = Math.min(1, boxW / w);
    f.style.width = w + 'px';
    f.style.height = Math.max(200, Math.floor(boxH / s)) + 'px';
    f.style.transform = s < 1 ? 'scale(' + s + ')' : '';
    f.style.transformOrigin = '0 0';
  }

  function post(msg) {
    var f = ed.frame.el;
    if (!f || !ed.frame.ready || !f.contentWindow) return;
    try { f.contentWindow.postMessage(msg, location.origin); } catch (e) { /* the frame went */ }
  }
  function sendWord(key, value, rich) {
    if (ed.frame.mode !== 'work') return;
    var base = ed.frame.base && ed.frame.base.words ? ed.frame.base.words[key] : undefined;
    var previous = Object.prototype.hasOwnProperty.call(ed.frame.sent, key) ? ed.frame.sent[key] : base;
    ed.frame.sent[key] = value;
    if (!ed.frame.ready) return;
    post({ type: 'sc-word', key: key, value: value, previous: previous == null ? '' : previous, rich: !!rich });
  }
  function showInFrame(key) {
    if (!ed.frame.ready) { ed.frame.pendingShow = key; return; }
    ed.frame.pendingShow = null;
    post({ type: 'sc-show', key: key });
  }

  window.addEventListener('message', function (e) {
    var f = ed.frame.el;
    if (!f || e.source !== f.contentWindow || e.origin !== location.origin || !e.data || typeof e.data.type !== 'string') return;
    var m = e.data;
    if (m.type === 'sc-ready') {
      ed.frame.ready = true;
      if (ed.frame.reloading && ed.frame.y) post({ type: 'sc-scroll', y: ed.frame.y });
      ed.frame.reloading = false;
      if (ed.frame.pendingShow) showInFrame(ed.frame.pendingShow);
      if (ed.frame.openForm) {
        if (ed.view === 'group' && ed.group === 'form-' + ed.frame.openForm && ed.frame.page === 'home' && ed.frame.mode === 'work') post({ type: 'sc-open', form: ed.frame.openForm });
        else ed.frame.openForm = null;
      }
      // words typed while the frame was loading
      if (ed.frame.mode === 'work' && ed.frame.base) {
        var W = ed.doc.words || {}, B = ed.frame.base.words || {};
        Object.keys(W).forEach(function (k) {
          if (W[k] !== B[k]) { ed.frame.sent[k] = B[k]; sendWord(k, W[k], ed.model.fields[k] && ed.model.fields[k].kind === 'rich'); }
        });
        ['theme', 'meta', 'nav', 'footer', 'lists', 'sections', 'forms'].forEach(function (k) { if (!C.same(ed.doc[k], ed.frame.base[k])) ed.frame.needsReload = true; });
      }
    } else if (m.type === 'sc-at' && typeof m.y === 'number') ed.frame.y = m.y;
    else if (m.type === 'sc-reload') ed.frame.needsReload = true;
    else if (m.type === 'sc-section' && typeof m.id === 'string' && ed.view === 'arrange') L.select(m.id);
    else if (m.type === 'sc-pick' && typeof m.key === 'string') {
      var r = C.resolve(ed.model, m.key);
      if (!r) return;
      if (ed.preview) closePreview();
      goField(r.field.id, r.sub && r.sub.length ? r.field.path.concat(r.sub) : null);
    }
  });

  // On a phone: the preview full screen, with a way back that keeps the place.
  var placeBefore = 0;
  function openPreview() {
    placeBefore = window.scrollY;
    ed.preview = true;
    ui.root.classList.add('ed-full');
    if (!ed.frame.el) loadFrame();
    sizeFrame();
    ui.back.focus();
  }
  function closePreview() {
    if (!ed.preview) return;
    ed.preview = false;
    ui.root.classList.remove('ed-full');
    window.scrollTo(0, placeBefore);
    if (ui.previewBtn && !wide()) ui.previewBtn.focus();
  }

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

  L.init({
    h: h, ed: function () { return ed; }, nextId: nextId, toast: toast, valueOf: valueOf, writeMsgs: writeMsgs,
    change: change, closeHist: function () { ed.hist.close(); }, structural: structural, redraw: drawMain, loadMedia: loadMedia,
    rememberBack: rememberBack, backToOutline: backToOutline, groupTitle: groupTitle
  });

  HP.init({ h: h, wide: wide, viewPane: function () { return ui && ui.view; }, root: function () { return ui && ui.root; }, rememberBack: rememberBack });

  // "Show in the preview" on a form's group: the frame opens that form (sc-open), and opens it again after a reload
  // while the group is still on show.
  function openForm(form) {
    ed.frame.openForm = form;
    if (!wide()) openPreview();
    if (ed.frame.page !== 'home') { switchPage('home'); return; }
    post({ type: 'sc-open', form: form });
  }

  F.init({
    h: h, ed: function () { return ed; }, nextId: nextId, toast: toast, change: change, structural: structural, redraw: drawMain,
    control: control, closeHist: function () { ed.hist.close(); }, openForm: openForm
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
})();
