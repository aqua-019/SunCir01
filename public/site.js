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
     SCSITE.media()               the photos the page's library sections show, by id (step 13), for the viewer.
     SCSITE.reduced()             true when nothing should move: the visitor asks for reduced motion, or the site's
                                  Motion switch is off (step 14: the server writes data-motion="off" on <html>).
     SCSITE.form(name)            step 15, the home page only: a form's own questions, { questions: [...] }, for
                                  signup, booking, volunteer or contact (an empty list on other pages or with none).
     SCSITE.version()             step 15, the home page only: the number of the site version the page was drawn
                                  from (0 for the default document), which the forms send back as site_version; null
                                  on the gallery and the pay page.
     SCSITE.richText(src)         rich text that is not a word of the page (a question's help), drawn as SCSITE.rich.

   From step 13 the block may also name the sections not shown everywhere (hidden): SCSITE.rich leaves out a link to
   one that is not drawn, or gives it the same screen class, as the server does (hideLinks). On the home page and the
   gallery, the announcement banner is shown or hidden by its days when the page loads (SCRULES.bannerShows), and
   --sc-banner-h follows its height so it covers nothing.

   The functions under SCSITE.render are a copy of lib/site/rich.js; test/site-rich.test.js keeps the two in
   agreement. A word that is missing shows as its key, and its key is logged once, so a gap is seen at once.

   In Editor Mode's preview frame only (the server says preview: true in the block, which it does only for the
   Editor's own frame), this file also takes the words being typed from the Editor that framed the page, from the
   same origin and nobody else: it redraws the marked elements (data-sc-key) and its own words, tells the Editor which
   word was tapped, and asks for a reload when a change cannot be shown in place. From step 15 the Editor can also ask
   it to open one of the forms (sc-open), so a form's questions can be seen as a visitor sees them: this file passes
   that on to ui.js as an sc-open event on the window. */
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
  var SECTION_LINK = /<a\b([^>]*?)\shref="#([A-Za-z][A-Za-z0-9_-]*)"([^>]*)>([\s\S]*?)<\/a>/g;
  function hideLinks(html, hidden) {
    if (!hidden) return String(html == null ? '' : html);
    return String(html == null ? '' : html).replace(SECTION_LINK, function (m, pre, id, post, inner) {
      if (!has(hidden, id)) return m;
      var show = hidden[id], inline = /\sclass="[^"]*\blnk\b/.test(pre + post);
      if (show !== 'phone' && show !== 'computer') return inline ? inner : '';
      var cls = 'sc-' + show, other = show === 'phone' ? 'sc-computer' : 'sc-phone';
      var open = '<a' + pre + ' href="#' + id + '"' + post + '>';
      open = /\sclass="/.test(open) ? open.replace(/(\sclass=")([^"]*)"/, function (x, a, c) { return a + c + ' ' + cls + '"'; }) : open.replace(/^<a/, '<a class="' + cls + '"');
      return open + inner + '</a>' + (inline ? '<span class="' + other + '">' + inner + '</span>' : '');
    });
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
  var data = { words: {}, lists: {}, preview: false, hidden: null, media: null, forms: null, version: null };
  var node = typeof document !== 'undefined' && document.getElementById ? document.getElementById('sc-site') : null;
  if (node) {
    try {
      var d = JSON.parse(node.textContent);
      if (d && typeof d === 'object') {
        data = { words: d.words || {}, lists: d.lists || {}, preview: d.preview === true,
          hidden: d.hidden && typeof d.hidden === 'object' ? d.hidden : null, media: d.media && typeof d.media === 'object' ? d.media : null,
          forms: d.forms && typeof d.forms === 'object' ? d.forms : null, version: typeof d.version === 'number' ? d.version : null };
      }
    }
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

  // Step 14: the Motion switch off is reduced motion for every visitor, as prefers-reduced-motion is for one.
  function reduced() {
    return document.documentElement.getAttribute('data-motion') === 'off'
      || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  window.SCSITE = {
    t: function (key, vars) { return fill(word(key, vars), vars); },
    rich: function (key, vars, html) { return hideLinks(rich(word(key, vars), vars, html), data.hidden); },
    list: function (name) { return has(data.lists, name) ? data.lists[name] : null; },
    media: function () { return data.media; },
    reduced: reduced,
    form: function (name) {
      var f = data.forms && has(data.forms, name) ? data.forms[name] : null;
      return { questions: f && Array.isArray(f.questions) ? f.questions : [] };
    },
    version: function () { return data.version; },
    richText: function (src) { return hideLinks(rich(src), data.hidden); },
    fill: fill,
    render: { escText: escText, escAttr: escAttr, safeHref: safeHref, parse: parse, text: text, rich: rich, fill: fill, placeholders: placeholders, pick: pick, hideLinks: hideLinks }
  };

  /* ---------- the announcement banner ---------- */
  // Shown or hidden by its days (New York, inclusive) when the page loads, as the server drew it for its own day: a page
  // kept on the CDN overnight still starts and ends the banner on the right day. rules.js loads after this file.
  function banner() {
    var b = document.querySelector('[data-sc-banner]');
    if (!b) return;
    var R = window.SCRULES;
    if (R && R.bannerShows && R.venueToday) b.hidden = !R.bannerShows(b.getAttribute('data-starts') || '', b.getAttribute('data-ends') || '', R.venueToday());
    function size() { document.documentElement.style.setProperty('--sc-banner-h', (b.hidden ? 0 : b.offsetHeight) + 'px'); }
    size();
    window.addEventListener('resize', size, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(size);
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner); else banner();
  }

  /* ---------- Editor Mode's preview frame ---------- */
  if (!data.preview || typeof window === 'undefined' || !window.parent || window.parent === window) return;
  var origin = location.origin;
  function tell(msg) { try { window.parent.postMessage(msg, origin); } catch (e) { /* the Editor has gone */ } }
  function keysOf(el) { return (el.getAttribute('data-sc-key') || '').split(' ').filter(Boolean); }
  function attrsOf(el) {
    return (el.getAttribute('data-sc-attr') || '').split(' ').filter(Boolean).map(function (p) { var i = p.indexOf('='); return { name: p.slice(0, i), key: p.slice(i + 1) }; });
  }
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function marked(key) { return all('[data-sc-key]').filter(function (el) { return keysOf(el).indexOf(key) >= 0; }); }
  function withAttr(key) { return all('[data-sc-attr]').filter(function (el) { return attrsOf(el).some(function (a) { return a.key === key; }); }); }

  // One word, as it is typed. Elements that hold only that word are redrawn; a word beside other content is changed
  // in its text node. Anything else (a word with placeholders the page fills in, an element the page's script
  // rewrites, a word only the page's script draws) waits for the reload after the Editor's next save.
  function showWord(key, value, previous, isRich) {
    var reload = false;
    if (has(data.words, key)) { data.words[key] = value; reload = true; }
    var filled = placeholders(value).length || placeholders(previous).length;
    marked(key).forEach(function (el) {
      if (filled || el.closest('[data-sc-bind]')) { reload = true; return; }
      if (el.hasAttribute('data-sc-whole') && keysOf(el).length === 1) {
        el.innerHTML = isRich ? rich(value) : escText(value);
        reload = false;
        return;
      }
      var kids = Array.prototype.slice.call(el.childNodes).filter(function (n) { return n.nodeType === 3 && n.nodeValue.trim() && n.nodeValue.trim() === String(previous).trim(); });
      if (!isRich && kids.length === 1) {
        var n = kids[0], lead = n.nodeValue.match(/^\s*/)[0], trail = n.nodeValue.match(/\s*$/)[0];
        n.nodeValue = lead + value + trail;
        reload = false;
      } else reload = true;
    });
    // Only attributes that hold text: a word never becomes an address (href, src) as it is typed.
    withAttr(key).forEach(function (el) { attrsOf(el).forEach(function (a) { if (a.key === key && TEXT_ATTRS.indexOf(a.name) >= 0) el.setAttribute(a.name, value); }); reload = false; });
    if (reload) tell({ type: 'sc-reload' });
  }

  var TEXT_ATTRS = ['alt', 'aria-label', 'title', 'placeholder'];
  var lit = null;
  function light(el, style) {
    if (lit && lit !== el) { lit.style.outline = ''; lit.style.outlineOffset = ''; }
    lit = el;
    if (el) { el.style.outline = style; el.style.outlineOffset = '3px'; }
  }
  function showKey(key) {
    var el = marked(key)[0] || withAttr(key)[0] || document.querySelector('[data-sc-section="' + String(key).replace(/[^a-z0-9-]/g, '') + '"]');
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    light(el, '3px solid #FFC61A');
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || e.origin !== origin || !e.data || typeof e.data.type !== 'string') return;
    var m = e.data;
    if (m.type === 'sc-word' && typeof m.key === 'string' && typeof m.value === 'string') showWord(m.key, m.value, String(m.previous == null ? '' : m.previous), m.rich === true);
    else if (m.type === 'sc-show' && typeof m.key === 'string') showKey(m.key);
    else if (m.type === 'sc-scroll' && typeof m.y === 'number') window.scrollTo(0, m.y);
    else if (m.type === 'sc-open' && FORM_NAMES.indexOf(m.form) >= 0) {
      // Step 15: "Show in the preview" for one of the forms. ui.js opens it.
      var ev; try { ev = new CustomEvent('sc-open', { detail: { form: m.form } }); } catch (x) { return; }
      window.dispatchEvent(ev);
    }
  });
  var FORM_NAMES = ['signup', 'booking', 'volunteer', 'contact'];
  // A tap on a marked word opens its field in the Editor; nothing in the frame navigates away.
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    var el = t.closest('[data-sc-key],[data-sc-attr]');
    if (el) {
      e.preventDefault();
      e.stopPropagation();
      var key = keysOf(el)[0] || (attrsOf(el)[0] || {}).key;
      if (key) tell({ type: 'sc-pick', key: key });
      return;
    }
    // A tap elsewhere in a section selects its row in the Editor's arrangement (step 13).
    var sec = t.closest('[data-sc-section]');
    if (sec) tell({ type: 'sc-section', id: sec.getAttribute('data-sc-section') });
    var a = t.closest('a[href]');
    if (a && (a.getAttribute('href') || '').charAt(0) !== '#') e.preventDefault();
  }, true);
  if (window.matchMedia && window.matchMedia('(hover: hover)').matches) {
    document.addEventListener('mouseover', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-sc-key],[data-sc-attr]') : null;
      light(el, el ? '2px dashed #FFC61A' : '');
    });
  }
  var scrollTimer = 0;
  window.addEventListener('scroll', function () {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () { tell({ type: 'sc-at', y: window.scrollY }); }, 200);
  }, { passive: true });
  function ready() { tell({ type: 'sc-ready', y: window.scrollY }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
