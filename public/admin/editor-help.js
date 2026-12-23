/* Editor Mode's help panel (step 16): "Help: how do I…". The topics and their search are SCHELP (help.js); this draws
   them. On a computer the panel covers the preview pane, with "Back to the preview"; on a phone it is a sheet over
   the whole screen, with "Back to editing". Escape closes it and focus goes back to what opened it.

   Also the newcomer's card at the top of the outline, offering three topics until "Got it" (remembered in
   localStorage, when the browser allows it). Portal words only: nothing here is in the site document. A classic
   script, loaded after help.js and before editor.js, which calls init() and places what this makes. */
(function () {
  'use strict';
  var H = window.SCHELP;
  var SEEN_KEY = 'sc-editor-help-seen';
  var api = null;          // from editor.js: { wide(), viewPane(), root(), rememberBack() }
  var panel = null;        // the panel while it is open
  var state = { topic: null, q: '', opener: null };
  var uid = 0;

  function init(o) { api = o; }
  var h = window.SCDOM.h;
  function nextId(p) { uid += 1; return p + '-' + uid; }

  // ---------------------------------------------------------------- what the outline and the groups show
  function button() {
    return h('button', { type: 'button', class: 'lk-btn lk-clear lk-40 ed-hp-open', 'aria-haspopup': 'dialog', text: 'Help: how do I…',
      onclick: function (e) { open(null, e.currentTarget); } });
  }
  // The "?" beside a group's title: its topic.
  function mark(groupId) {
    var t = H.topicFor(groupId);
    return h('button', { type: 'button', class: 'lk-icon ed-hp-q', 'aria-haspopup': 'dialog', 'aria-label': 'Help: ' + t.title, title: 'Help: ' + t.title, text: '?',
      onclick: function (e) { open(t.id, e.currentTarget); } });
  }
  function seen() { try { return window.localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; } }
  function remember() { try { window.localStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* kept for this visit only */ } }
  var dismissed = false;
  // The newcomer's card, or null once "Got it" was pressed (here or before).
  function card() {
    if (dismissed || seen()) return null;
    var id = nextId('ed-hp-new');
    var box = h('section', { class: 'ed-hp-new lk-raised', 'aria-labelledby': id }, [
      h('h2', { id: id, text: 'New to Editor Mode?' }),
      h('p', { text: 'Three things most people ask first:' }),
      h('ul', null, H.FIRST.map(function (tid) {
        var t = H.byId(tid);
        return h('li', null, [h('button', { type: 'button', class: 'lnk', text: t.title, 'aria-haspopup': 'dialog', onclick: function (e) { open(t.id, e.currentTarget); } })]);
      })),
      h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Got it', onclick: function () {
        dismissed = true;
        remember();
        var next = box.parentNode && box.parentNode.querySelector('.ed-hp-open');
        if (box.parentNode) box.parentNode.removeChild(box);
        if (next) next.focus();
      } })
    ]);
    return box;
  }

  // ---------------------------------------------------------------- the panel
  function isOpen() { return !!panel; }
  function open(topicId, opener) {
    state.opener = opener || document.activeElement;
    state.topic = topicId || null;
    if (!topicId) state.q = '';
    draw(topicId ? 'topic' : 'search');
  }
  function close(silent) {
    if (!panel) return;
    var p = panel;
    panel = null;
    if (p.parentNode) p.parentNode.removeChild(p);
    document.body.classList.remove('ed-hp-on');
    var back = state.opener;
    state.opener = null;
    if (!silent && back && document.contains(back) && back.focus) back.focus();
  }

  // focus: 'search' (the search box), 'topic' (the topic's heading), 'list' (the topic's button it came from), null.
  function draw(focus, fromTopic) {
    var wide = api.wide();
    var host = wide ? api.viewPane() : api.root();
    if (!host) return;
    var hid = 'ed-hp-h';
    if (!panel || panel.parentNode !== host) {
      if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
      panel = h('div', { class: 'ed-hp lk-ground' + (wide ? '' : ' full'), role: 'dialog', 'aria-modal': wide ? null : 'true', 'aria-labelledby': hid });
      panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
      host.appendChild(panel);
    }
    document.body.classList.toggle('ed-hp-on', !wide);
    panel.textContent = '';
    var backBtn = h('button', { type: 'button', class: 'lk-btn lk-clear lk-40 ed-hp-back', text: wide ? 'Back to the preview' : 'Back to editing', onclick: function () { close(); } });
    panel.appendChild(h('div', { class: 'ed-hp-top' }, [h('h2', { id: hid, text: 'Help: how do I…' }), backBtn]));
    var sid = nextId('ed-hp-s');
    var input = h('input', { id: sid, type: 'search', class: 'lk-search ed-hp-search', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search',
      placeholder: 'A few words, like banner or photo' });
    input.value = state.q;
    input.addEventListener('input', function () { state.q = input.value; state.topic = null; drawBody(body, null); });
    panel.appendChild(h('form', { class: 'ed-hp-find', role: 'search', onsubmit: function (e) { e.preventDefault(); } }, [
      h('label', { for: sid, text: 'Search the help' }), input
    ]));
    var body = h('div', { class: 'ed-hp-body' });
    panel.appendChild(body);
    drawBody(body, focus === 'search' ? null : focus, fromTopic);
    if (focus === 'search') input.focus();
  }

  function drawBody(body, focus, fromTopic) {
    body.textContent = '';
    if (state.topic) {
      var t = H.byId(state.topic);
      var tid = nextId('ed-hp-t');
      var heading = h('h3', { id: tid, class: 'ed-hp-title', tabindex: '-1', text: t.title });
      body.appendChild(h('button', { type: 'button', class: 'lk-btn lk-clear lk-32 ed-hp-all', text: '← All topics', onclick: function () {
        var from = state.topic;
        state.topic = null;
        drawBody(body, 'list', from);
      } }));
      body.appendChild(h('article', { class: 'ed-hp-topic', 'aria-labelledby': tid }, [
        heading,
        h('ol', { class: 'ed-hp-steps' }, t.steps.map(function (s) { return h('li', { text: s }); })),
        h('p', null, [h('a', { href: t.go, class: 'lk-btn lk-ledge lk-48', text: 'Take me there', onclick: function () { takeMeThere(t); } })])
      ]));
      if (focus === 'topic') heading.focus();
      return;
    }
    var list = H.search(state.q);
    if (state.q.trim()) {
      body.appendChild(h('p', { class: 'hint', role: 'status', text: list.length
        ? (list.length === 1 ? '1 topic matches.' : list.length + ' topics match.')
        : 'Nothing matches "' + state.q.trim() + '". Try another word, or clear the search to see every topic.' }));
    }
    var ul = h('ul', { class: 'ed-hp-list' });
    var back = null;
    list.forEach(function (t) {
      var b = h('button', { type: 'button', class: 'ed-hp-item lk-row lk-alone lk-go', text: t.title, onclick: function () { state.topic = t.id; drawBody(body, 'topic'); } });
      if (t.id === fromTopic) back = b;
      ul.appendChild(h('li', null, [h('h3', null, [b])]));
    });
    body.appendChild(ul);
    if (focus === 'list') (back || ul.querySelector('button') || body).focus();
  }

  // "Take me there": the address opens; on a phone, or for a place outside Editor Mode, the panel closes first.
  function takeMeThere(t) {
    var inEditor = t.go.indexOf('#editor') === 0;
    // The Media tab then offers "Back to Editor Mode", and unsaved words are saved first.
    if (/^#media\//.test(t.go) && api.rememberBack) api.rememberBack();
    if (!inEditor || !api.wide()) close(true);
    if (inEditor && api.wide() && panel) {
      // the panel stays over the preview; focus moves to what opened, in the middle pane
      setTimeout(function () { var m = document.querySelector('.ed-main h2'); if (m && m.focus) { m.setAttribute('tabindex', '-1'); m.focus(); } }, 60);
    }
  }

  // A crossing between a phone's width and a computer's moves the panel where it belongs.
  function relayout() { if (panel) draw(null); }

  window.SCEDITHELP = { init: init, button: button, mark: mark, card: card, open: open, close: close, isOpen: isOpen, relayout: relayout };
})();
