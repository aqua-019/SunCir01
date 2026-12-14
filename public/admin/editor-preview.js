/* Editor Mode's live preview (step 12): the frame on a preview token, its page and width (Phone, Tablet, Computer),
   live typing sent to the frame (sc-word), reloading it in place, and on a phone the preview full screen with "Back
   to editing".

   Adds to the Editor's room (SCPORTAL.room('editor')): WIDTHS, PAGE_NAMES, workVersionId, loadFrame, reloadFrame,
   placeFrame, switchPage, sizeFrame, post, sendWord, showInFrame, openPreview, closePreview. Takes from it: wide,
   messageFor, handled, goField (editor.js). Shares: ed (editor.js), ui (editor.js), width (its own).

   A classic script, one of Editor Mode's files: admin.js loads them, in the order of its EDITOR_FILES, the first time
   #editor opens, this one before editor.js. It sets window.SCEDITPREVIEW to what it adds, so the loader can tell it
   ran. */
(function () {
  'use strict';
  var A = window.SCADMIN, L = window.SCEDITLAYOUT, C = window.SCEDITCORE;
  var D = window.SCDOM, S = window.SCPORTAL.room('editor');
  var h = D.h;
  // From the other files, found in the room when called (a file may load after this one).
  var wide = S.late('wide'), messageFor = S.late('messageFor'), handled = S.late('handled'),
    goField = S.late('goField');
  // Shared (see portal.js): this file's copy follows every S.share.
  var ed;
  S.watch('ed', function (v) { ed = v; });
  var ui;
  S.watch('ui', function (v) { ui = v; });

  var WIDTHS = { phone: 390, tablet: 768, computer: 1440 };
  var PAGE_NAMES = { home: 'Home page', gallery: 'Gallery page', pay: 'Pay page' };
  // The preview's width is kept for the visit, in page memory only.
  var width;
  S.watch('width', function (v) { width = v; });
  S.share('width', 'computer');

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

  window.SCEDITPREVIEW = S.add({ WIDTHS: WIDTHS, PAGE_NAMES: PAGE_NAMES, workVersionId: workVersionId,
    loadFrame: loadFrame, reloadFrame: reloadFrame, placeFrame: placeFrame, switchPage: switchPage,
    sizeFrame: sizeFrame, post: post, sendWord: sendWord, showInFrame: showInFrame, openPreview: openPreview,
    closePreview: closePreview });
})();
