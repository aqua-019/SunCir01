/* The portal's own colours (step 28): window.SCSET. Each person chooses one of the four colour sets for the portal
   under More ("Portal colours"); it is kept on this browser only (localStorage "sc-portal-set") and nothing goes to the
   server. The portal never follows the site's set, and the site never follows this.

   This is a classic, synchronous script in the portal page's <head>, before its stylesheets, so the chosen set's own
   file (/themes/<id>.css, the site's) is in the page before the first paint: no Dusk first. admin.css's Dusk block is
   :where(:root), so the set's :root wins wherever its link stands. A stored value this does not know, or a browser that
   refuses storage, is Dusk.

   LIST is lib/site/themes.js's, as the portal needs it (test/look.test.js holds the two the same). read() and
   href() are pure, for the tests. */
(function () {
  'use strict';

  var KEY = 'sc-portal-set';
  var LIST = [
    { id: 'dusk', name: 'Dusk', line: 'Night navy and sand, with the sunset accent: the Start Line colours, carried on.',
      swatches: ['#0F1423', '#222838', '#F0EAE1', '#F28058', '#F6C65B'], theme_color: '#0F1423', stylesheet: null },
    { id: 'graphite', name: 'Graphite', line: 'Black and warm grey, with the sunset accent: the quietest.',
      swatches: ['#131313', '#282625', '#EBE9E6', '#F28058', '#F6C65B'], theme_color: '#131313', stylesheet: '/themes/graphite.css' },
    { id: 'sunrise', name: 'Sunrise', line: 'Light sand and clay, with the sunset accent: for daytime and bright screens.',
      swatches: ['#F5EFE7', '#EDE5D9', '#241C17', '#F28058', '#AF3F17'], theme_color: '#F5EFE7', stylesheet: '/themes/sunrise.css' },
    { id: 'high-contrast', name: 'High contrast', line: 'Black, white and gold, larger type and solid controls: the most readable.',
      swatches: ['#000000', '#1C1C1C', '#FFFFFF', '#F28058', '#FFD400'], theme_color: '#000000', stylesheet: '/themes/high-contrast.css' }
  ];
  var NOTE = 'This changes how the portal looks on this browser only. The site keeps its own colours.';

  function find(id) {
    for (var i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i];
    return null;
  }
  /** The stored set's id, from a Storage (or anything with getItem): a known id, else 'dusk'. Never throws. */
  function read(storage) {
    try {
      var v = storage && storage.getItem(KEY);
      return find(v) ? v : 'dusk';
    } catch (e) {
      return 'dusk';
    }
  }
  /** The set's stylesheet address, tagged with the deployment as the page's own files are (null for Dusk). */
  function href(id, dpl) {
    var s = find(id);
    if (!s || !s.stylesheet) return null;
    return s.stylesheet + (dpl && /^[\w-]{1,64}$/.test(dpl) ? '?dpl=' + dpl + '&sc-dpl=' + dpl : '');
  }
  function storage() {
    try { return window.localStorage; } catch (e) { return null; }
  }
  function deployment() {
    var meta = document.querySelector('meta[name="sc-dpl"]');
    return meta ? meta.getAttribute('content') : null;
  }
  function themeColor(id) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', (find(id) || LIST[0]).theme_color);
  }

  var current = read(storage());

  /** Puts a set on this page now, in place of the one there. */
  function apply(id) {
    if (!find(id)) id = 'dusk';
    var old = document.querySelector('link[data-portal-set]');
    var url = href(id, deployment());
    if (url) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = url;
      link.setAttribute('data-portal-set', id);
      if (old) old.parentNode.replaceChild(link, old);
      else document.head.appendChild(link);
    } else if (old) {
      old.parentNode.removeChild(old);
    }
    document.documentElement.setAttribute('data-portal-set', id);
    themeColor(id);
    current = id;
  }
  /** Chooses a set: keeps it on this browser (if the browser lets it) and puts it on the page. Answers whether it was kept. */
  function choose(id) {
    if (!find(id)) id = 'dusk';
    var kept = false;
    try {
      var s = storage();
      if (s) { s.setItem(KEY, id); kept = true; }
    } catch (e) { kept = false; }
    apply(id);
    return kept;
  }

  // Before the first paint: the chosen set's file goes in now, where this script stands.
  document.documentElement.setAttribute('data-portal-set', current);
  if (current !== 'dusk') {
    document.write('<link rel="stylesheet" href="' + href(current, deployment()).replace(/&/g, '&amp;') + '" data-portal-set="' + current + '">');
    themeColor(current);
  }

  // More's row: the four sets as one radio group, each with its swatches and line. Step 32 styles it.
  function mount(root) {
    if (!root || root.firstChild) return;
    var doc = root.ownerDocument;
    function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
    // The group is named "Portal colours" and described by the note; each radio is named by its set and described by
    // its line.
    var fs = el('fieldset', 'set-pick');
    fs.setAttribute('aria-describedby', 'set-pick-note');
    fs.appendChild(el('legend', 'set-pick-h', 'Portal colours'));
    var note = el('p', 'set-pick-note', NOTE);
    note.id = 'set-pick-note';
    fs.appendChild(note);
    LIST.forEach(function (s) {
      var id = 'set-pick-' + s.id;
      var label = el('label', 'set-opt lk-raised lk-choice');
      label.htmlFor = id;
      var input = el('input');
      input.type = 'radio';
      input.className = 'lk-radio';
      input.name = 'portal-set';
      input.value = s.id;
      input.id = id;
      input.checked = s.id === current;
      input.setAttribute('aria-labelledby', id + '-n');
      input.setAttribute('aria-describedby', id + '-d');
      input.addEventListener('change', function () { if (input.checked) choose(s.id); });
      var sws = el('span', 'set-sws');
      sws.setAttribute('aria-hidden', 'true');
      // Coloured through element.style: the portal's CSP drops a style attribute.
      s.swatches.forEach(function (c) { var i = el('i'); i.style.backgroundColor = c; sws.appendChild(i); });
      var line = el('span', 'set-d', s.line);
      line.id = id + '-d';
      label.appendChild(input);
      var name = el('span', 'set-n', s.name);
      name.id = id + '-n';
      label.appendChild(name);
      label.appendChild(sws);
      label.appendChild(line);
      // Step 32: the chosen card says so (the radio's own state is what a screen reader hears).
      var on = el('span', 'lk-status lk-22 set-on', 'On this browser');
      on.setAttribute('aria-hidden', 'true');
      label.appendChild(on);
      fs.appendChild(label);
    });
    root.appendChild(fs);
  }
  function mountAll() {
    var spots = document.querySelectorAll('[data-portal-set-pick]');
    for (var i = 0; i < spots.length; i++) mount(spots[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll);
  else mountAll();

  window.SCSET = { KEY: KEY, LIST: LIST, NOTE: NOTE, read: read, href: href, apply: apply, choose: choose, mount: mount,
    get current() { return current; } };
})();
