/* How do I… (#help, step 23): the portal's help as a screen. Its topics and Editor Mode's, with one search over both
   (SCHELP.search in help.js). #help lists them; #help/<topic> opens one, as each screen's "?" does, with "Take me
   there". Portal words: none of this is in the site document.

   Adds to SCPORTAL: openHelp, clearHelp. Takes from SCPORTAL: what portal.js adds, as listed below. Needs
   window.SCHELP (help.js), which admin.js loads before it opens this screen.

   A classic script, loaded on demand with the other screens' files (admin.js's SCREEN_FILES). It calls the server for
   nothing. */
(function () {
  'use strict';
  var D = window.SCDOM, P = window.SCPORTAL;
  var h = D.h, place = D.place;
  var bound = P.bound, loaded = P.loaded;

  // What was typed stays while the page is open; sign-out clears it.
  var hp = { q: '', box: null, find: null, list: null, input: null, count: null, topic: null };

  function topicLink(t) { return h('li', null, [h('a', { class: 'hp-item', href: '#help/' + t.id, text: t.title })]); }

  function group(title, topics) {
    if (!topics.length) return null;
    return h('section', { class: 'hp-group' }, [h('h2', { class: 'sub', text: title }), h('ul', { class: 'hp-list' }, topics.map(topicLink))]);
  }

  function drawList() {
    var H = window.SCHELP, q = hp.q.trim();
    var found = H.search(q, 'all');
    var portal = found.filter(function (t) { return H.portal.indexOf(t) >= 0; });
    var editor = found.filter(function (t) { return H.portal.indexOf(t) < 0; });
    hp.count.textContent = !q ? '' : found.length
      ? (found.length === 1 ? '1 topic matches.' : found.length + ' topics match.')
      : 'Nothing matches "' + q + '". Try another word, or clear the search to see every topic.';
    hp.list.textContent = '';
    if (q) {
      // A search lists the best matches first, whichever part of the portal they are about.
      if (found.length) hp.list.appendChild(h('ul', { class: 'hp-list' }, found.map(topicLink)));
      return;
    }
    [group('The portal', portal), group('Editor Mode', editor)].forEach(function (g) { if (g) hp.list.appendChild(g); });
  }

  // The search field's magnifier (as the header's), drawn here: classic scripts build their own SVG.
  function findIcon() {
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'find-ic');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', '10.5'); c.setAttribute('cy', '10.5'); c.setAttribute('r', '6.5');
    var l = document.createElementNS(NS, 'path');
    l.setAttribute('d', 'M15.5 15.5l5 5');
    svg.appendChild(c); svg.appendChild(l);
    return svg;
  }

  function build(box) {
    hp.box = box;
    hp.input = h('input', { id: 'hp-q', class: 'lk-search', type: 'search', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search',
      placeholder: 'A few words, like check in or photo' });
    hp.input.addEventListener('input', function () { hp.q = hp.input.value; drawList(); });
    hp.count = h('p', { class: 'hint', role: 'status' });
    hp.list = h('div', { class: 'hp-found' });
    hp.find = h('form', { class: 'find hp-find', role: 'search', novalidate: true, onsubmit: function (e) { e.preventDefault(); } }, [
      h('label', { for: 'hp-q', text: 'Search the help' }),
      // Step 32: the kit's glass search field, its icon at its start.
      h('span', { class: 'hp-in' }, [findIcon(), hp.input])
    ]);
  }

  function drawTopic(t) {
    var go = t.go;
    // Owners' places, for staff: the topic still reads, and Take me there goes where they can go.
    if (!P.isOwner() && /^#(team|payments|new-event|email|activity)/.test(go)) go = '#events';
    return h('article', { class: 'hp-topic', 'aria-labelledby': 'hp-t' }, [
      h('p', { class: 'ev-back' }, [h('a', { href: '#help', text: '← All topics' })]),
      h('h2', { id: 'hp-t', class: 'hp-title', tabindex: '-1', text: t.title }),
      h('ol', { class: 'hp-steps' }, t.steps.map(function (s) { return h('li', { text: s }); })),
      h('p', { class: 'hp-go' }, [h('a', { class: 'lk-btn lk-clear lk-48', href: go, text: 'Take me there' })])
    ]);
  }

  // id: the topic to open, or none for the list. A topic that does not exist opens the list.
  function openHelp(id) {
    var box = bound('help')[0], H = window.SCHELP;
    if (!box || !H) return;
    if (hp.box !== box) build(box);
    var t = id ? H.byId(id) : null;
    document.title = (t ? t.title : 'How do I…') + ' · Sunset Circuit Team';
    if (t) {
      place(box, [drawTopic(t)]);
      var head = box.querySelector('#hp-t');
      if (head) head.focus({ preventScroll: true });
    } else {
      hp.input.value = hp.q;
      drawList();
      place(box, [hp.find, hp.count, hp.list]);
      // back from a topic: the focus goes to its line in the list
      var back = hp.topic && box.querySelector('a[href="#help/' + hp.topic + '"]');
      if (back) back.focus({ preventScroll: true });
    }
    hp.topic = t ? t.id : null;
    loaded();
  }

  function clearHelp() {
    hp = { q: '', box: null, find: null, list: null, input: null, count: null, topic: null };
    bound('help').forEach(function (el) { el.textContent = ''; });
  }

  P.add({ openHelp: openHelp, clearHelp: clearHelp });
})();
