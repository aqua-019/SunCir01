/* window.SCSITE: the site document's words for the browser. A classic script with no imports and no keys, loaded
   before every other script on the page.

   The server draws each page from the published site document (lib/site/render.js) and puts the words the page's
   own scripts need, and the lists, once into <script type="application/json" id="sc-site">. This file reads that
   block and gives:

     SCSITE.t(key, vars)          the word as plain text, its {placeholders} filled from vars. A plural is two words,
                                  key.one and key.other: t(key, { n: 3 }) picks by n.
     SCSITE.rich(key, vars, html) the word as HTML: **bold**, ==gold==, [links](#board) and line breaks drawn, every
                                  other character escaped. vars are text and are escaped; html holds markup the page
                                  built itself, such as <b class="num">3</b>, and goes in as it is.
     SCSITE.list(name)            a list from the document: faq, offers, extras, roles, prize and the rest.
     SCSITE.fill(text, vars)      {placeholders} in a list's text filled from vars.

   The functions under SCSITE.render are a copy of lib/site/rich.js; test/site-rich.test.js keeps the two in
   agreement. A word that is missing shows as its key, and its key is logged once, so a gap is seen at once. */
(function () {
  'use strict';
  var PLACEHOLDER = /\{([a-z][a-z0-9_]*)\}/g;
  var has = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };

  /* ---------- a copy of lib/site/rich.js ---------- */
  function escText(s) {
    return String(s == null ? '' : s).replace(/[&<>]/g, function (c) { return c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'; });
  }
  function escAttr(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'; });
  }
  function safeHref(href) {
    var h = String(href || '');
    if (/^#[A-Za-z][A-Za-z0-9_-]*$/.test(h)) return true;
    if (/^\/(?!\/)[A-Za-z0-9/_-]*$/.test(h)) return true;
    return /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:[/?#][^\s"'<>`\\]*)?$/.test(h);
  }
  function parse(src) {
    var s = String(src == null ? '' : src), out = [], bad = [], i = 0, buf = '';
    function flush() { if (buf) { out.push({ t: 'text', s: buf }); buf = ''; } }
    while (i < s.length) {
      var two = s.slice(i, i + 2);
      if (two === '**' || two === '==') {
        var end = s.indexOf(two, i + 2), inner = end < 0 ? '' : s.slice(i + 2, end);
        if (end > i + 2 && !/\*\*|==|\n/.test(inner)) {
          flush(); out.push({ t: two === '**' ? 'b' : 'hl', s: inner }); i = end + 2; continue;
        }
        bad.push({ code: 'bad_markup', mark: two }); buf += two; i += 2; continue;
      }
      if (s[i] === '[') {
        var m = /^\[([^\[\]\n]+)\]\((\S*)\)/.exec(s.slice(i));
        if (m) {
          if (safeHref(m[2])) { flush(); out.push({ t: 'a', s: m[1], href: m[2] }); i += m[0].length; continue; }
          bad.push({ code: 'bad_link', href: m[2] });
          buf += m[0]; i += m[0].length; continue;
        }
      }
      if (s[i] === '\n') { flush(); out.push({ t: 'br' }); i += 1; continue; }
      buf += s[i]; i += 1;
    }
    flush();
    return { parts: out, bad: bad };
  }
  function fillEsc(s, vars, html) {
    var out = '', last = 0, m;
    PLACEHOLDER.lastIndex = 0;
    while ((m = PLACEHOLDER.exec(s))) {
      out += escText(s.slice(last, m.index));
      var k = m[1];
      if (has(html, k)) out += String(html[k]);
      else if (has(vars, k) && vars[k] != null) out += escText(String(vars[k]));
      else out += escText(m[0]);
      last = m.index + m[0].length;
    }
    return out + escText(s.slice(last));
  }
  function text(src, vars, html) { return fillEsc(String(src == null ? '' : src), vars, html); }
  function rich(src, vars, html) {
    return parse(src).parts.map(function (p) {
      if (p.t === 'text') return fillEsc(p.s, vars, html);
      if (p.t === 'b') return '<b>' + fillEsc(p.s, vars, html) + '</b>';
      if (p.t === 'hl') return '<span>' + fillEsc(p.s, vars, html) + '</span>';
      if (p.t === 'a') return '<a class="lnk in" href="' + escAttr(p.href) + '">' + fillEsc(p.s, vars, html) + '</a>';
      return '<br>';
    }).join('');
  }
  function fill(src, vars) {
    return String(src == null ? '' : src).replace(PLACEHOLDER, function (m, k) { return has(vars, k) && vars[k] != null ? String(vars[k]) : m; });
  }
  function placeholders(src) {
    var seen = [];
    String(src == null ? '' : src).replace(PLACEHOLDER, function (m, k) { if (seen.indexOf(k) < 0) seen.push(k); return m; });
    return seen;
  }
  function pick(words, key, vars) {
    if (has(words, key)) return words[key];
    if (vars && vars.n != null) {
      var k = key + (Number(vars.n) === 1 ? '.one' : '.other');
      if (has(words, k)) return words[k];
    }
    return undefined;
  }

  /* ---------- the page's words ---------- */
  var data = { words: {}, lists: {} };
  var node = typeof document !== 'undefined' && document.getElementById ? document.getElementById('sc-site') : null;
  if (node) {
    try { var d = JSON.parse(node.textContent); if (d && typeof d === 'object') data = { words: d.words || {}, lists: d.lists || {} }; }
    catch (e) { if (typeof console !== 'undefined') console.error('site_data_unreadable'); }
  }
  var missing = {};
  function word(key, vars) {
    var w = pick(data.words, key, vars);
    if (w === undefined) {
      if (!missing[key] && typeof console !== 'undefined') { missing[key] = 1; console.error('site_word_missing', key); }
      return key;
    }
    return w;
  }

  window.SCSITE = {
    t: function (key, vars) { return fill(word(key, vars), vars); },
    rich: function (key, vars, html) { return rich(word(key, vars), vars, html); },
    list: function (name) { return has(data.lists, name) ? data.lists[name] : null; },
    fill: fill,
    render: { escText: escText, escAttr: escAttr, safeHref: safeHref, parse: parse, text: text, rich: rich, fill: fill, placeholders: placeholders, pick: pick }
  };
})();
