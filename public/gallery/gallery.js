/* The gallery at /gallery: every photo and video the team put in the gallery, grouped by event, newest event first,
   then the ones on no event, each group in the gallery's own order. Read from GET /api/media through window.SCAPI.
   The tiles and the viewer are the home page's: ui.js is loaded without init() and lends them as window.SCUI.media,
   so a tile opens the same viewer, which steps through its own group. Until /api/media answers the tiles are grey
   blocks; if it cannot be reached, or nothing has been chosen yet, the gallery in data.js shows instead, with nothing
   said. window.SCGALLERY holds the pure parts, for the tests. Every word comes from the site document through
   window.SCSITE (public/site.js, loaded first). A classic script, no keys. */
(function () {
  'use strict';
  var T = function (k, v) { return window.SCSITE.t(k, v); };
  /* data.js's past events carry their date as an English label ('Sep 12, 2026'): data, read here, never shown. */
  var LABEL_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function mon(i) { return T('date.months_short').split(' ')[i]; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /* '2026-09-12' -> 'Sep 12, 2026' */
  function dayLabel(iso) { var p = String(iso || '').split('-'); return p.length < 3 ? '' : mon(+p[1] - 1) + ' ' + (+p[2]) + ', ' + p[0]; }
  /* 'Sep 12, 2026' -> '2026-09-12', for data.js's past events, which carry only a label */
  function isoOf(label) {
    var m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(String(label || '')), i = m ? LABEL_MON.indexOf(m[1]) : -1;
    return i < 0 ? '' : m[3] + '-' + (i < 9 ? '0' : '') + (i + 1) + '-' + (+m[2] < 10 ? '0' : '') + (+m[2]);
  }
  /* items: [{ ..., event: { slug, name, date } | null }] in the gallery's order. Answers [{ slug, title, when, items }]:
     one group per event, newest date first (ties keep the gallery's order), then one group for the rest. */
  function groupsOf(items) {
    var by = {}, out = [], rest = [];
    (items || []).forEach(function (m) {
      var e = m && m.event;
      if (!e || !e.slug) { if (m) rest.push(m); return; }
      if (!by[e.slug]) { by[e.slug] = { slug: e.slug, title: e.name || '', date: e.date || '', when: dayLabel(e.date), items: [] }; out.push(by[e.slug]); }
      by[e.slug].items.push(m);
    });
    out = out.map(function (g, i) { return [g, i]; }).sort(function (a, b) { return a[0].date < b[0].date ? 1 : a[0].date > b[0].date ? -1 : a[1] - b[1]; }).map(function (x) { return x[0]; });
    if (rest.length) out.push({ slug: null, title: T('gallery.rest'), date: '', when: '', items: rest });
    return out;
  }
  /* data.js's gallery in the same shape: { key, event } for each photo, its event the first past event that lists it. */
  function fallbackItems(SC) {
    var where = {};
    Object.keys(SC.past || {}).forEach(function (slug) { var e = SC.past[slug];
      (e.photos || []).forEach(function (k) { if (!where[k]) where[k] = { slug: slug, name: e.title, date: isoOf(e.label) }; }); });
    return (SC.gallery || []).filter(function (k) { return SC.photos && SC.photos[k]; }).map(function (k) { return { key: k, event: where[k] || null }; });
  }
  function groupHtml(g, tiles) {
    return '<section class="gal-g"' + (g.slug ? ' id="' + esc(g.slug) + '"' : '') + '><h2>' + esc(g.title) + '</h2>' + (g.when ? '<p class="gal-when">' + esc(g.when) + '</p>' : '') +
      '<div class="media">' + tiles + '</div></section>';
  }
  window.SCGALLERY = { groupsOf: groupsOf, fallbackItems: fallbackItems, dayLabel: dayLabel, isoOf: isoOf, esc: esc };

  var SC = window.SC, API = window.SCAPI, UI = window.SCUI && window.SCUI.media, host = document.querySelector('[data-sc="gallery"]');
  if (!host || !UI || !API) return;
  host.innerHTML = '<p class="sr" role="status">' + esc(T('gallery.loading')) + '</p><div aria-hidden="true">' + [6, 4].map(function (n) { return '<span class="gal-ld"></span><div class="media gal-ldm">' + UI.waiting(n) + '</div>'; }).join('') + '</div>';
  API.getMedia().then(function (res) {
    var d = res.ok ? UI.mediaOf(res.data) : null, html;
    if (d) {
      var groups = groupsOf(d.gallery);
      html = groups.length ? groups.map(function (g) { return groupHtml(g, UI.tiles(g.items.map(UI.fromApi))); }).join('')
        : '<p class="gal-msg lk-panel">' + esc(T('gallery.empty')) + '</p>';
    } else {
      html = groupsOf(fallbackItems(SC)).map(function (g) { return groupHtml(g, UI.tiles(g.items.map(function (m) { return UI.photoOf(m.key); }))); }).join('');
    }
    host.innerHTML = html;
    if (window.SCUI.art) window.SCUI.art();
    /* The particles behind the page (step 45) wait for the first photo: setting them up holds a slow phone for a moment. */
    var first = host.querySelector('img');
    if (first && !first.complete) ['load', 'error'].forEach(function (e) { first.addEventListener(e, drift, { once: true }); }); else drift();
  });
  /* shore.js is the page's last file. */
  function drift() { if (document.readyState !== 'complete') addEventListener('load', drift, { once: true }); else if (window.SCShore) window.SCShore.drift(); }
})();
