/* SCEDITCORE: the pure parts of Editor Mode (public/admin/editor.js), with no DOM and no calls, so
   test/editor-core.test.js can run them in Node. A classic script: load it before editor.js.

   Everything here is worked out from the spec GET site answers (lib/site/spec.js): the groups the outline shows, one
   field per word or value with its label, place, kind and limits, the checks made while typing, the list of changes
   between two documents, ids for new list items, the undo stack, when to save, and the search. A word added to the
   spec later shows up in the Editor with no change here, in the group its place says. */
(function (root) {
  'use strict';

  var has = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  // Equal values, whatever the order of an object's keys: Postgres's jsonb hands a saved document back with its keys
  // reordered, and that is not a change (step 13; before, every list counted as changed against the default document).
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
    return v === undefined ? 'null' : JSON.stringify(v);
  }
  function same(a, b) { return canon(a) === canon(b); }
  function chars(s) { return Array.from(String(s == null ? '' : s)).length; }

  // Lower case with accents taken away, so "cafe" finds "Café".
  function fold(s) {
    var t = String(s == null ? '' : s).toLowerCase();
    return t.normalize ? t.normalize('NFD').replace(/[̀-ͯ]/g, '') : t;
  }

  // ---------------------------------------------------------------- paths
  // A JSON Pointer ("/lists/faq/0/items/2/a") as path segments, numbers for array places.
  function unptr(p) {
    if (typeof p !== 'string' || p.charAt(0) !== '/') return [];
    return p.slice(1).split('/').map(function (s) {
      var k = s.replace(/~1/g, '/').replace(/~0/g, '~');
      return /^(0|[1-9][0-9]*)$/.test(k) ? Number(k) : k;
    });
  }
  function ptr(path) {
    return path.map(function (k) { return '/' + String(k).replace(/~/g, '~0').replace(/\//g, '~1'); }).join('');
  }
  function getAt(obj, path) {
    var v = obj;
    for (var i = 0; i < path.length; i++) { if (v == null) return undefined; v = v[path[i]]; }
    return v;
  }
  // Sets a value in place, making the objects on the way when they are missing.
  function setAt(obj, path, value) {
    var v = obj;
    for (var i = 0; i < path.length - 1; i++) {
      if (v[path[i]] == null || typeof v[path[i]] !== 'object') v[path[i]] = typeof path[i + 1] === 'number' ? [] : {};
      v = v[path[i]];
    }
    v[path[path.length - 1]] = value;
    return obj;
  }

  // ---------------------------------------------------------------- the groups
  var SECTION_ANCHOR = { hero: '#top', lanes: '#lanes', board: '#board', events: '#events', reel: '#reel', book: '#book', crew: '#crew', faq: '#faq' };
  var PAGE_LABEL = { '/': 'The home page', '/gallery': 'The gallery', '/admin': 'The team portal' };
  // Windows open over the home page. Their words live at their own place, or for the booking, volunteer and claim
  // forms at their section's place under these key prefixes.
  var WINDOW_GROUPS = [
    { id: 'window-signup', label: 'Sign-up', at: 'window/signup' },
    { id: 'window-photo', label: 'Photo permission', at: 'window/photo' },
    { id: 'window-contact', label: 'Message the team', at: 'window/contact' },
    { id: 'window-booking', label: 'Booking', at: 'home/book', prefixes: ['book.form.', 'book.est.', 'book.summary.', 'book.tampa.', 'book.error.', 'book.done.'] },
    { id: 'window-volunteer', label: 'Volunteer', at: 'home/crew', prefixes: ['crew.form.', 'crew.error.', 'crew.done'] },
    { id: 'window-claim', label: 'Claim a result', at: 'home/board', prefixes: ['results.claim.'] },
    { id: 'window-privacy', label: 'Privacy', at: 'window/privacy' },
    { id: 'window-notes', label: 'Design notes', at: 'window/notes' },
    { id: 'window-viewer', label: 'Photo and video viewer', at: 'window/viewer' },
    { id: 'window-forms', label: 'Every form', at: 'home/forms' }
  ];
  // What one item of a list is called, for "1 question added".
  var NOUNS = {
    faq: ['group', 'groups'], 'faq.items': ['question', 'questions'], offers: ['offer', 'offers'], extras: ['extra', 'extras'],
    roles: ['role', 'roles'], short_cities: ['city', 'cities'], fixes: ['fix', 'fixes'], catalogue: ['record', 'records'],
    'nav.links': ['link', 'links'], 'footer.columns': ['column', 'columns'], 'footer.columns.links': ['link', 'links'],
    sponsors: ['sponsor', 'sponsors'], numbers: ['number', 'numbers']
  };
  var LIST_LABEL = {
    faq: 'FAQ', offers: 'Offers', extras: 'Extras', roles: 'Volunteer roles', prize: 'The prize', circuit: 'A booked Circuit',
    stats: 'Numbers in the design notes', short_cities: 'Short city names', fixes: 'Fixes in the design notes',
    design: 'The design direction', catalogue: 'The design catalogue'
  };
  // The choices of a choice field, in words.
  var CHOICE_WORDS = {
    robots: { 'noindex, nofollow': 'Yes, keep it out of search engines', '': 'No, let search engines list it' },
    area: { top: 'The top', events: 'Next starts', results: 'The board', faq: 'The FAQ', team: 'The team', watch: 'The reel' }
  };
  // What a placeholder becomes, in plain words: "{date} becomes the event's date".
  var VAR_WORDS = {
    n: 'the number', adult: 'the adult price', youth: 'the youth price', code: 'the pass code', when: 'when it was taken',
    prize: 'the prize', event: 'the event\'s name', date: 'the event\'s date', challenge: 'the challenge', name: 'the name',
    time: 'the time', left: 'how many spots are left', cap: 'how many spots there are', caption: 'the video\'s caption',
    label: 'Play or Pause', minutes: 'how long a booked Circuit lasts', price: 'the price', offer: 'the offer', extra: 'the extra',
    what: 'what is booked', city: 'the city', extras: 'the extras chosen', total: 'the total', email: 'the email address typed',
    have: 'how many have signed up', need: 'how many are needed', role: 'the role', q: 'what was typed', button: 'the button',
    names: 'the names', who: 'who the photos are of', answer: 'yes or no', place: 'the venue', no: 'the design\'s number',
    word: 'the feeling word', line: 'the design\'s line', count: 'the particle counts', desktop: 'the count on a computer',
    phone: 'the count on a phone', races: 'how many races', athletes: 'how many athletes', see_you: 'the sign-off'
  };
  function varText(name) { return has(VAR_WORDS, name) ? VAR_WORDS[name] : 'a value the site fills in'; }

  function words(n, pair) { return n + ' ' + (n === 1 ? pair[0] : pair[1]); }

  // The model: every group and every field, from the spec and the document's section order.
  function build(spec, doc) {
    var places = spec.places || {};
    var groups = [], byGroup = {}, fields = {}, order = [];
    function addGroup(g) { g.fields = []; g.links = g.links || []; groups.push(g); byGroup[g.id] = g; return g; }
    function addField(g, f) {
      f.group = g.id;
      f.page = g.page || 'home';
      if (!f.place) f.place = places[f.at] || g.label;
      fields[f.id] = f;
      g.fields.push(f.id);
      order.push(f.id);
      return f;
    }

    var pageHome = addGroup({ id: 'page-home', part: 'pages', label: 'Home page', page: 'home', at: ['home/page'] });
    // The home page's sections in the document's order: the ten 0.2 sections, and (step 13) each library section as a
    // group of its own, its fields at its place in sections[] (the model is built again when the sections change).
    var secs = doc && Array.isArray(doc.sections) && doc.sections.length ? doc.sections
      : (spec.section_types || []).map(function (t) { return { id: t, type: t }; });
    var libFields = [];
    secs.forEach(function (s, i) {
      if (!s) return;
      if ((spec.section_types || []).indexOf(s.type) >= 0) {
        if (byGroup['section-' + s.type]) return;
        addGroup({ id: 'section-' + s.type, part: 'sections', label: (spec.section_labels || {})[s.type] || s.type, page: 'home', section: s.type,
          anchor: SECTION_ANCHOR[s.type] || null, at: ['home/' + s.type] });
      } else if (spec.library && has(spec.library, s.type) && typeof s.id === 'string' && !byGroup['lib-' + s.id]) {
        var lg = addGroup({ id: 'lib-' + s.id, part: 'sections', label: sectionName(spec, s), page: 'home', section: s.id, library: s.type,
          anchor: '#' + s.id, at: [] });
        libFields.push({ g: lg, s: s, i: i });
      }
    });
    WINDOW_GROUPS.forEach(function (w) {
      addGroup({ id: w.id, part: 'windows', label: w.label, page: 'home', at: [w.at], prefixes: w.prefixes || null });
    });
    addGroup({ id: 'page-gallery', part: 'pages', label: 'Gallery page', page: 'gallery', at: ['gallery'] });
    addGroup({ id: 'page-pay', part: 'pages', label: 'Pay page', page: 'pay', at: ['pay'] });
    addGroup({ id: 'every-page', part: 'pages', label: 'Every page', page: 'home', at: ['site'] });
    var chrome = addGroup({ id: 'header-footer', part: 'chrome', label: 'Header and footer', page: 'home', at: ['home/header', 'home/footer', 'home/dock'] });
    var bannerGroup = spec.banner ? addGroup({ id: 'banner', part: 'chrome', label: 'Announcement banner', page: 'home', at: [] }) : null;
    // The look (step 14): the theme and the three switches, drawn by editor-layout.js (no word fields of its own).
    if (spec.themes) addGroup({ id: 'look', part: 'look', label: 'Look', linkLabel: 'Theme, motion, water and sound', page: 'home', at: [] });
    Object.keys(spec.lists || {}).forEach(function (name) {
      var l = spec.lists[name];
      addGroup({ id: 'list-' + name, part: 'lists', label: LIST_LABEL[name] || l.label, page: 'home', list: name, at: [] });
    });
    // The forms' own questions (step 15): one group per form, after the lists, with one field holding its questions.
    var formGroups = (spec.forms || []).map(function (name) {
      return addGroup({ id: 'form-' + name, part: 'forms', label: formName(spec, name), page: 'home', form: name, words: FORM_WORDS[name] || null, at: [] });
    });
    var sharing = addGroup({ id: 'sharing', part: 'sharing', label: 'Sharing and search', page: 'home', at: [] });
    addGroup({ id: 'media', part: 'media', label: 'Photos and video', page: 'home', at: [] });

    // Which group a word goes in: a window's prefixes first, then its place.
    function groupOfWord(key, at) {
      for (var i = 0; i < WINDOW_GROUPS.length; i++) {
        var w = WINDOW_GROUPS[i];
        if (w.at !== at) continue;
        if (!w.prefixes) return byGroup[w.id];
        for (var j = 0; j < w.prefixes.length; j++) if (key.indexOf(w.prefixes[j]) === 0) return byGroup[w.id];
      }
      for (var k = 0; k < groups.length; k++) {
        var g = groups[k];
        if (g.part === 'windows') continue;
        if (g.at.indexOf(at) >= 0) return g;
      }
      return pageHome;
    }

    var W = spec.words || {};
    Object.keys(W).forEach(function (key) {
      var w = W[key];
      var g = groupOfWord(key, w.at);
      var f = { id: key, path: ['words', key], kind: w.kind, label: w.label, help: w.help || '', at: w.at, max: w.max,
        empty: !!w.empty, vars: w.vars || [], lines: !!w.lines, count: w.count || 0, word: true };
      var m = /^(.*)\.(one|other)$/.exec(key);
      if (m && has(W, m[1] + '.one') && has(W, m[1] + '.other')) { f.pair = m[1]; f.pairRole = m[2]; }
      addField(g, f);
    });

    // The header's Register button and links, and the footer's columns.
    var NAV = spec.nav || {}, FOOTER = spec.footer || {};
    if (NAV.register) addField(chrome, { id: '/nav/register', path: ['nav', 'register'], kind: 'text', label: NAV.register.label, max: NAV.register.max, place: places['home/header'], vars: [] });
    if (NAV.links) addField(chrome, { id: '/nav/links', path: ['nav', 'links'], kind: 'list', label: NAV.links.label, max: NAV.links.max, item: NAV.links.item, noun: 'nav.links', place: places['home/header'] });
    if (FOOTER.columns) addField(chrome, { id: '/footer/columns', path: ['footer', 'columns'], kind: 'list', label: FOOTER.columns.label, max: FOOTER.columns.max, item: FOOTER.columns.item, noun: 'footer.columns', place: places['home/footer'] });

    // The announcement banner (step 13): above the header on the home page and the gallery.
    if (bannerGroup) Object.keys(spec.banner).forEach(function (k) {
      var x = spec.banner[k];
      addField(bannerGroup, { id: '/nav/banner/' + k, path: ['nav', 'banner', k], kind: x.kind, label: x.label, max: x.max, empty: !!x.empty,
        lines: false, marks: x.marks || null, vars: [], choices: x.choices || null, choiceSet: k === 'tone' ? 'tone' : null,
        choiceWords: k === 'tone' ? spec.banner_tones || null : null,
        place: 'Above the header, on the home page and the gallery' });
    });

    // Each library section's fields (step 13). The marks in the preview's frame are lib:<section id>.<field>.
    libFields.forEach(function (o) {
      var L = spec.library[o.s.type];
      Object.keys(L.fields).forEach(function (k) {
        var x = L.fields[k];
        addField(o.g, { id: 'lib:' + o.s.id + '.' + k, path: ['sections', o.i, 'content', k], kind: x.kind, label: x.label, max: x.max, min: x.min,
          empty: !!x.empty, lines: !!x.lines, marks: x.marks || null, vars: [], need: x.need || null, signup: !!x.signup, https: !!x.https,
          item: x.item || null, noun: x.kind === 'list' ? k : null, choices: x.choices || null, lib: o.s.id, place: 'Home page \u00b7 ' + L.label + ' section' });
      });
    });

    // The lists, and the groups of values (the prize, a booked Circuit...).
    Object.keys(spec.lists || {}).forEach(function (name) {
      var l = spec.lists[name], g = byGroup['list-' + name];
      if (l.kind === 'group') {
        Object.keys(l.fields).forEach(function (k) {
          var x = l.fields[k];
          addField(g, { id: '/lists/' + name + '/' + k, path: ['lists', name, k], kind: x.kind, label: x.label, max: x.max, min: x.min,
            at: l.at, place: places[l.at], vars: x.vars || [], choices: x.choices || null, choiceSet: k });
        });
      } else {
        addField(g, { id: '/lists/' + name, path: ['lists', name], kind: 'list', label: l.label, max: l.max, item: l.item, noun: name, at: l.at, place: places[l.at] });
      }
      // The section the list shows in links to it.
      var sec = /^home\/([a-z]+)$/.exec(l.at || '');
      if (sec && byGroup['section-' + sec[1]]) byGroup['section-' + sec[1]].links.push(g.id);
    });

    formGroups.forEach(function (g) {
      addField(g, { id: '/forms/' + g.form + '/questions', path: ['forms', g.form, 'questions'], kind: 'questions', form: g.form,
        label: 'Questions', place: FORM_PLACE[g.form] || g.label });
    });

    // Sharing and search: each page's title and description, the share picture and the robots line.
    var META = spec.meta || {};
    Object.keys(META.pages || {}).forEach(function (p) {
      var pm = META.pages[p];
      Object.keys(pm.fields).forEach(function (k) {
        var x = pm.fields[k];
        addField(sharing, { id: '/meta/pages/' + p + '/' + k, path: ['meta', 'pages', p, k], kind: x.kind, label: x.label, max: x.max,
          empty: !!x.empty, vars: [], place: pm.label });
      });
    });
    if (META.share_image) addField(sharing, { id: '/meta/share_image', path: ['meta', 'share_image'], kind: 'media', label: META.share_image.label, place: 'Every page' });
    if (META.robots) addField(sharing, { id: '/meta/robots', path: ['meta', 'robots'], kind: 'choice', label: META.robots.label, choices: META.robots.choices, choiceSet: 'robots', place: 'The home page' });
    sharing.links = [];
    groups.forEach(function (g) { if (g.part === 'sections' || g.id === 'header-footer') g.links = g.links.filter(function (x, i, a) { return a.indexOf(x) === i; }); });

    var byPath = {};
    order.forEach(function (id) { byPath[ptr(fields[id].path)] = id; });
    return { groups: groups, byGroup: byGroup, fields: fields, order: order, byPath: byPath, spec: spec };
  }

  // The fields of a group, in order.
  function fieldsIn(model, groupId) {
    var g = model.byGroup[groupId];
    return g ? g.fields.map(function (id) { return model.fields[id]; }) : [];
  }

  // What a key from the preview's marks (data-sc-key) or a search means: a word, a value, a list, or a part of one.
  function resolve(model, key) {
    if (!key) return null;
    if (has(model.fields, key)) return { field: model.fields[key], group: model.byGroup[model.fields[key].group] };
    for (var i = 0; i < model.order.length; i++) {
      var id = model.order[i];
      if (id.charAt(0) === '/' && (id.indexOf(key + '/') === 0 || key.indexOf(id + '/') === 0)) {
        return { field: model.fields[id], group: model.byGroup[model.fields[id].group], sub: key.indexOf(id + '/') === 0 ? unptr(key.slice(id.length)) : [] };
      }
    }
    return null;
  }

  // Which field a validator error is about: its JSON Pointer path, as lib/site/schema.js answers it.
  function fieldOfPointer(model, pointer) {
    var segs = unptr(pointer);
    if (segs[0] === 'words' && segs.length >= 2 && has(model.fields, segs[1])) return { field: model.fields[segs[1]], sub: [] };
    for (var n = segs.length; n > 0; n--) {
      var id = ptr(segs.slice(0, n));
      if (has(model.fields, id)) return { field: model.fields[id], sub: segs.slice(n) };
      if (model.byPath && has(model.byPath, id)) return { field: model.fields[model.byPath[id]], sub: segs.slice(n) };
    }
    return null;
  }

  // ---------------------------------------------------------------- checks while typing
  var SPACES = /[\u0000-\u0009\u000B-\u001F\u007F\u2028\u2029]/;
  var PLACEHOLDER = /\{([a-z][a-z0-9_]*)\}/g;
  function placeholders(src) {
    var seen = [];
    String(src == null ? '' : src).replace(PLACEHOLDER, function (m, k) { if (seen.indexOf(k) < 0) seen.push(k); return m; });
    return seen;
  }
  // A copy of lib/site/rich.js's parse, enough to find marks that are not closed and links.
  function marks(src) {
    var s = String(src == null ? '' : src), bad = [], links = [], i = 0;
    while (i < s.length) {
      var two = s.slice(i, i + 2);
      if (two === '**' || two === '==') {
        var end = s.indexOf(two, i + 2), inner = end < 0 ? '' : s.slice(i + 2, end);
        if (end > i + 2 && !/\*\*|==|\n/.test(inner)) { i = end + 2; continue; }
        bad.push(two); i += 2; continue;
      }
      if (s[i] === '[') {
        var m = /^\[([^\[\]\n]+)\]\((\S*)\)/.exec(s.slice(i));
        if (m) { links.push(m[2]); i += m[0].length; continue; }
      }
      i += 1;
    }
    return { bad: bad, links: links };
  }

  // Where a link may go. Rich words: a #section, one of the site's own pages, or https://. The header's and footer's
  // links may also open a window (window:contact).
  function targets(spec, allowWindows, doc, signup) {
    var out = [];
    var labels = spec.section_labels || {};
    (spec.section_anchors || []).forEach(function (a) {
      var type = null;
      Object.keys(SECTION_ANCHOR).forEach(function (t) { if (SECTION_ANCHOR[t] === a) type = t; });
      out.push({ value: a, label: a === '#main' ? 'The start of the page' : (labels[type] || a), kind: 'section' });
    });
    // step 13: the library sections in this document, by their heading
    (doc && Array.isArray(doc.sections) ? doc.sections : []).forEach(function (s) {
      if (s && spec.library && has(spec.library, s.type) && typeof s.id === 'string') out.push({ value: '#' + s.id, label: sectionName(spec, s) + ' (' + spec.library[s.type].label + ')', kind: 'section', library: true });
    });
    (spec.site_paths || []).forEach(function (p) { out.push({ value: p, label: PAGE_LABEL[p] || p, kind: 'page' }); });
    if (signup) out.push({ value: 'window:signup', label: 'Opens: sign-up for the next event', kind: 'window' });
    if (allowWindows) Object.keys(spec.windows || {}).forEach(function (w) { out.push({ value: 'window:' + w, label: 'Opens: ' + spec.windows[w], kind: 'window' }); });
    return out;
  }
  // null when the target is allowed, or what is wrong, in plain words.
  function checkTarget(spec, value, allowWindows, doc, signup) {
    var v = String(value == null ? '' : value).trim();
    if (!v) return 'Choose where it goes.';
    var known = targets(spec, allowWindows, doc, signup).some(function (t) { return t.value === v; });
    if (known) return null;
    if (/^window:/.test(v)) return allowWindows ? 'There is no window called "' + v.slice(7) + '".' : 'A link in the text cannot open a window.';
    if (v.charAt(0) === '#') return 'There is no section ' + v + ' on the page.';
    if (v.charAt(0) === '/') return 'That is not one of the site\'s pages.';
    if (!/^https:\/\//i.test(v)) return 'Only https:// addresses, the page\'s sections and the site\'s pages.';
    if (v.length > 300 || /[\s"'<>`\\]/.test(v)) return 'That address has a space or a character a link cannot hold.';
    var m = /^https:\/\/([^/?#:@]+)(?::\d+)?(?:[/?#].*)?$/i.exec(v);
    if (!m || !/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(m[1])) return 'That address has no site name, like https://example.com.';
    return null;
  }

  // The checks on one value as it is typed: { errors, notes, count }. def is the default document's value.
  function check(spec, field, value, def) {
    var errors = [], notes = [], count = null;
    var k = field.kind;
    if (k === 'text' || k === 'label' || k === 'rich') {
      var v = typeof value === 'string' ? value : '';
      var n = chars(v);
      if (field.max) count = { n: n, max: field.max, near: n >= Math.floor(field.max * 0.9) };
      if (!v.length) { if (!field.empty) errors.push('This cannot be empty.'); return { errors: errors, notes: notes, count: count }; }
      if (field.max && n > field.max) errors.push('This is longer than ' + field.max + ' characters.');
      if (SPACES.test(v)) errors.push('This holds a character that cannot be shown, such as a tab.');
      if (v.indexOf('\n') >= 0 && !(k === 'rich' && field.lines)) errors.push('Keep this to one line.');
      var allowed = field.vars || [];
      placeholders(v).forEach(function (p) {
        if (allowed.indexOf(p) < 0) {
          errors.push(allowed.length ? '{' + p + '} cannot be used here. This can use ' + allowed.map(function (x) { return '{' + x + '}'; }).join(', ') + '.'
            : '{' + p + '} cannot be used here: this has no placeholders.');
        }
      });
      if (typeof def === 'string') {
        placeholders(def).forEach(function (p) {
          if (allowed.indexOf(p) >= 0 && placeholders(v).indexOf(p) < 0) notes.push('Without {' + p + '}, ' + varText(p) + ' will no longer show here.');
        });
      }
      if (k === 'rich') {
        var mk = marks(v);
        mk.bad.forEach(function (b) { errors.push(b === '**' ? 'A ** for bold is not closed.' : 'A == for gold is not closed.'); });
        mk.links.forEach(function (href) {
          var why = checkTarget(spec, href, false, field.doc);
          if (why) errors.push('The link to "' + href + '": ' + why);
        });
        if (field.marks && field.marks.indexOf('g') < 0 && /==[^=]/.test(v)) errors.push('Gold highlight cannot be used here: only bold and links.');
      }
      if (field.count) {
        var names = v.split(' ');
        if (names.length !== field.count || names.some(function (x) { return !x; })) errors.push('This must be exactly ' + field.count + ' names, one space between each.');
      }
    } else if (k === 'number') {
      if (typeof value !== 'number' || !isFinite(value) || Math.floor(value) !== value) errors.push('Enter a whole number.');
      else if ((field.min != null && value < field.min) || (field.max != null && value > field.max)) errors.push('Enter a number from ' + field.min + ' to ' + field.max + '.');
    } else if (k === 'choice') {
      if ((field.choices || []).indexOf(value) < 0) errors.push('Choose one.');
    } else if (k === 'target') {
      var t = checkTarget(spec, value, !field.lib, field.doc, field.signup);
      if (t) errors.push(t);
    } else if (k === 'date') {
      if (value != null && value !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) errors.push('Choose a day, or leave it empty.');
      if (field.after && value && field.after > value) errors.push('The banner cannot end before it starts.');
    } else if (k === 'url') {
      var u = String(value == null ? '' : value).trim();
      if (u && (!/^https:\/\//i.test(u) || checkTarget(spec, u, false))) errors.push('Only an https:// address, like https://example.com.');
      else if (!u && !field.empty) errors.push('This cannot be empty.');
    } else if (k === 'media_list') {
      if (!Array.isArray(value)) errors.push('Choose the photos.');
      else if (field.max && value.length > field.max) errors.push('At most ' + field.max + ' photos.');
    } else if (k === 'flag') {
      if (value !== undefined && typeof value !== 'boolean') errors.push('Choose yes or no.');
    } else if (k === 'media') {
      if (value !== null && value !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(value))) errors.push('Choose a photo, or none.');
    } else if (k === 'id') {
      if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(value)) errors.push('This item has no name yet.');
    }
    return { errors: errors, notes: notes, count: count };
  }

  // Every problem in a document, the way the Editor checks before it saves: [{ id, pointer, message }]. The server's
  // validator is the last word; this catches what typing can get wrong, so a save is not sent only to be refused.
  function checkDoc(spec, model, doc, def) {
    var out = [];
    model.order.forEach(function (id) {
      var f = model.fields[id];
      var v = getAt(doc, f.path);
      if (f.kind === 'list') return checkList(spec, f, f.item, v, f.path, f.label, out, id);
      if (f.kind === 'questions') return checkQuestions(spec, f, v).forEach(function (e) { out.push({ id: id, pointer: e.pointer, message: e.message }); });
      var r = check(spec, fieldIn(f, doc), v, getAt(def, f.path));
      r.errors.forEach(function (e) { out.push({ id: id, pointer: ptr(f.path), message: f.label + ': ' + e }); });
    });
    return out;
  }
  // A field as check() needs it for this document: #<id> links may go to its library sections, and the banner's end
  // may not come before its start.
  function fieldIn(f, doc) {
    var o = {};
    Object.keys(f).forEach(function (k) { o[k] = f[k]; });
    o.doc = doc;
    if (f.id === '/nav/banner/ends') o.after = getAt(doc, ['nav', 'banner', 'starts']) || null;
    return o;
  }
  function checkList(spec, field, item, list, path, label, out, id) {
    if (!Array.isArray(list)) return;
    if (field.max && list.length > field.max) out.push({ id: id, pointer: ptr(path), message: label + ': at most ' + field.max + ' items.' });
    var seen = {};
    list.forEach(function (it, i) {
      Object.keys(item).forEach(function (k) {
        var x = item[k], p = path.concat([i, k]), v = it ? it[k] : undefined;
        if (x.kind === 'list') return checkList(spec, x, x.item, v, p, x.label, out, id);
        if (v === undefined && x.optional) return;
        var r = check(spec, x, v, undefined);
        r.errors.forEach(function (e) { out.push({ id: id, pointer: ptr(p), message: x.label + ': ' + e }); });
        if (k === 'id' && typeof v === 'string') {
          if (seen[v]) out.push({ id: id, pointer: ptr(p), message: label + ': two items have the same name. Change one.' });
          seen[v] = true;
        }
      });
    });
  }

  // ---------------------------------------------------------------- the changes list
  // What changed between two documents, in the outline's order and with labels, never keys. Each entry:
  //   { kind: 'value', id, group, label, place, before, after }   a word or a value
  //   { kind: 'list', id, group, label, counts: { added, removed, changed, moved }, nouns, summary }
  function choiceText(field, v) {
    var set = field.choiceWords || (field.choiceSet && CHOICE_WORDS[field.choiceSet]);
    if (set && has(set, v)) return set[v];
    return v === '' ? '(none)' : String(v);
  }
  function shown(field, v) {
    if (v === undefined || v === null) return field.kind === 'media' ? 'No picture' : '(nothing)';
    // A day reads as the banner's status line has it (step 16): "Sunday, December 13".
    if (field.kind === 'date') return v === '' ? '(nothing)' : (dayText(v, true) || String(v));
    if (field.kind === 'choice') return choiceText(field, v);
    if (field.kind === 'flag') return v ? 'Yes' : 'No';
    return String(v);
  }
  function listDiff(before, after, item, nounKey, counts) {
    var b = Array.isArray(before) ? before : [], a = Array.isArray(after) ? after : [];
    var bIds = b.map(function (x) { return x && x.id; }), aIds = a.map(function (x) { return x && x.id; });
    var c = counts[nounKey] || (counts[nounKey] = { added: 0, removed: 0, changed: 0, moved: 0 });
    aIds.forEach(function (id) { if (bIds.indexOf(id) < 0) c.added += 1; });
    bIds.forEach(function (id) { if (aIds.indexOf(id) < 0) c.removed += 1; });
    var common = aIds.filter(function (id) { return bIds.indexOf(id) >= 0; });
    var bCommon = bIds.filter(function (id) { return aIds.indexOf(id) >= 0; });
    common.forEach(function (id, i) { if (bCommon[i] !== id) c.moved += 1; });
    var nested = Object.keys(item).filter(function (k) { return item[k].kind === 'list'; });
    common.forEach(function (id) {
      var x = b[bIds.indexOf(id)], y = a[aIds.indexOf(id)];
      var flat = function (o) { var r = {}; Object.keys(o || {}).forEach(function (k) { if (nested.indexOf(k) < 0) r[k] = o[k]; }); return r; };
      if (!same(flat(x), flat(y))) c.changed += 1;
      nested.forEach(function (k) { listDiff(x[k], y[k], item[k].item, nounKey + '.' + k, counts); });
    });
  }
  function summary(counts) {
    var parts = [];
    Object.keys(counts).forEach(function (nk) {
      var c = counts[nk], noun = NOUNS[nk] || ['item', 'items'];
      if (c.added) parts.push(words(c.added, noun) + ' added');
      if (c.removed) parts.push(words(c.removed, noun) + ' removed');
      if (c.changed) parts.push(c.changed + ' changed');
      if (c.moved) parts.push(c.moved + ' moved');
    });
    return parts.join(', ');
  }
  function changes(model, before, after) {
    var out = model.spec ? sectionChanges(model.spec, before, after).concat(lookChanges(model.spec, before, after)) : [];
    if (model.spec) out = out.concat(formChanges(model.spec, before, after));
    model.order.forEach(function (id) {
      var f = model.fields[id];
      if (f.kind === 'questions') return;
      var x, y;
      if (f.lib) {
        // by the section's id, wherever it now stands; an added section is listed as added, not field by field
        var bs = sectionById(before, f.lib);
        if (!bs) return;
        x = getAt(bs, f.path.slice(2)); y = getAt(after, f.path);
      } else { x = getAt(before, f.path); y = getAt(after, f.path); }
      if (same(x, y)) return;
      var g = model.byGroup[f.group];
      if (f.kind === 'list') {
        var counts = {};
        listDiff(x, y, f.item, f.noun, counts);
        var total = 0;
        Object.keys(counts).forEach(function (k) { var c = counts[k]; total += c.added + c.removed + c.changed + c.moved; });
        var label = g.part === 'lists' ? g.label : f.lib ? g.label + ': ' + f.label : f.label;
        out.push({ kind: 'list', id: id, group: g.id, groupLabel: g.label, label: label, counts: counts, total: Math.max(total, 1), summary: summary(counts) || 'changed' });
      } else {
        out.push({ kind: 'value', id: id, group: g.id, groupLabel: g.label, label: f.label, place: f.place, before: shown(f, x), after: shown(f, y), total: 1 });
      }
    });
    return out;
  }
  function changeCount(list) { return list.reduce(function (n, c) { return n + (c.total || 1); }, 0); }

  // ---------------------------------------------------------------- list items
  // The field that names an item of a list: the first text field that is not its id.
  function nameKey(item) {
    var ks = Object.keys(item || {});
    for (var i = 0; i < ks.length; i++) if (ks[i] !== 'id' && (item[ks[i]].kind === 'text' || item[ks[i]].kind === 'label')) return ks[i];
    return null;
  }
  // An id made from an item's name: "Parking & Rides?" -> "parking-rides", unique among taken.
  function idFrom(text, taken) {
    var base = fold(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '') || 'item';
    if (!/^[a-z0-9]/.test(base)) base = 'item-' + base;
    var used = taken || [], id = base, n = 2;
    while (used.indexOf(id) >= 0) { id = base + '-' + n; n += 1; }
    return id;
  }
  // A new, empty item for a list: its id from its (empty) name, every text empty, numbers at their least.
  function newItem(item, taken) {
    var it = {};
    Object.keys(item).forEach(function (k) {
      var x = item[k];
      if (k === 'id') it.id = idFrom('', taken);
      else if (x.kind === 'list') it[k] = [];
      else if (x.kind === 'number') it[k] = x.min != null ? x.min : 0;
      else if (x.kind === 'flag') { if (!x.optional) it[k] = false; }
      else if (x.kind === 'choice') it[k] = x.choices[0];
      else it[k] = '';
    });
    return it;
  }
  function move(list, from, to) {
    var a = list.slice();
    if (from < 0 || from >= a.length || to < 0 || to >= a.length || from === to) return a;
    var x = a.splice(from, 1)[0];
    a.splice(to, 0, x);
    return a;
  }

  // ---------------------------------------------------------------- undo and redo
  // One step per field change or list move: typing on in the same field adds to the step it started, until another
  // field is changed or the step is closed (leaving the field). Each step holds the document before it.
  function history(limit) {
    var max = limit || 200, past = [], future = [], open = null;
    return {
      record: function (before, key) {
        if (open !== null && key && open === key) return false;
        past.push(before);
        if (past.length > max) past.shift();
        future = [];
        open = key || null;
        return true;
      },
      close: function () { open = null; },
      undo: function (current) { if (!past.length) return null; open = null; future.push(current); return past.pop(); },
      redo: function (current) { if (!future.length) return null; open = null; past.push(current); return future.pop(); },
      canUndo: function () { return past.length > 0; },
      canRedo: function () { return future.length > 0; },
      clear: function () { past = []; future = []; open = null; }
    };
  }

  // ---------------------------------------------------------------- when to save
  // While typing, at most one save every 20 seconds; once typing stops, 3 seconds after the last change. Save, Publish,
  // leaving the Editor and leaving the tab save at once (the screen calls save itself for those).
  var QUIET_MS = 3000, GAP_MS = 20000, SOON_MS = 1000;
  function saver(opts) {
    var quiet = (opts && opts.quiet) || QUIET_MS, gap = (opts && opts.gap) || GAP_MS;
    var soon = (opts && opts.soon) || SOON_MS;
    var first = null, last = null, saved = -Infinity, shape = null;
    return {
      // structural: the home page's arrangement changed (step 13), saved SOON_MS after the last such change
      change: function (now, structural) { if (first === null) first = now; last = now; if (structural) shape = now; },
      // When the next save is due, or null with nothing to save.
      due: function () {
        if (first === null) return null;
        var d = Math.min(last + quiet, Math.max(first, saved) + gap);
        return shape === null ? d : Math.min(d, shape + soon);
      },
      // A save was sent at now with everything changed so far.
      sent: function (now) { first = null; last = null; shape = null; saved = now; },
      // A save failed: what it carried is unsaved again.
      failed: function (now) { if (first === null) { first = now; last = now; } },
      dirty: function () { return first !== null; }
    };
  }

  // ---------------------------------------------------------------- find any text
  // Every word's value, label and place, and the text in the lists, ignoring case and accents. All the words typed
  // must be found in one field. Answers [{ id, group, label, place, text, path }], at most limit.
  function search(model, doc, q, limit) {
    var terms = fold(q).split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    var out = [], max = limit || 60;
    function hit(hay) { var t = fold(hay); return terms.every(function (x) { return t.indexOf(x) >= 0; }); }
    function walk(f, item, list, path, label) {
      (Array.isArray(list) ? list : []).forEach(function (it, i) {
        Object.keys(item).forEach(function (k) {
          var x = item[k], v = it ? it[k] : undefined, p = path.concat([i, k]);
          if (x.kind === 'list') return walk(f, x.item, v, p, label);
          if (k === 'id' || typeof v !== 'string' && typeof v !== 'number') return;
          if (out.length < max && hit([v, x.label, label, f.place].join(' '))) {
            out.push({ id: f.id, group: f.group, label: label + ': ' + x.label, place: f.place || '', text: String(v), path: p });
          }
        });
      });
    }
    model.order.forEach(function (id) {
      if (out.length >= max) return;
      var f = model.fields[id];
      var v = getAt(doc, f.path);
      if (f.kind === 'list') return walk(f, f.item, v, f.path, model.byGroup[f.group].label);
      if (f.kind === 'questions') {
        // A question's label, its help and its options' labels.
        var gl = model.byGroup[f.group].label;
        (Array.isArray(v) ? v : []).forEach(function (q, i) {
          if (!q) return;
          var hits = [['label', 'Question', q.label], ['help', 'Help', q.help]];
          (Array.isArray(q.options) ? q.options : []).forEach(function (o, j) { if (o) hits.push([['options', j, 'label'], 'Option', o.label]); });
          hits.forEach(function (x) {
            if (out.length >= max || typeof x[2] !== 'string' || !x[2]) return;
            if (hit([x[2], gl, 'question'].join(' '))) out.push({ id: id, group: f.group, label: gl + ': ' + x[1], place: f.place || '', text: x[2], path: f.path.concat([i]).concat(x[0]) });
          });
        });
        return;
      }
      var text = v == null ? '' : String(v);
      if (hit([text, f.label, f.place, f.help].join(' '))) out.push({ id: id, group: f.group, label: f.label, place: f.place || '', text: text, path: f.path });
    });
    return out;
  }

  // ---------------------------------------------------------------- the rich-text buttons
  // Wraps the selection in a mark (** or ==), or puts the marks around a word to type over.
  function wrap(value, start, end, mark, placeholder) {
    var v = String(value || ''), s = Math.max(0, Math.min(start, v.length)), e = Math.max(s, Math.min(end, v.length));
    var inner = v.slice(s, e) || placeholder || 'text';
    var lead = inner.match(/^\s*/)[0], trail = inner.match(/\s*$/)[0];
    var core = inner.slice(lead.length, inner.length - trail.length) || placeholder || 'text';
    var out = v.slice(0, s) + lead + mark + core + mark + trail + v.slice(e);
    var at = s + lead.length + mark.length;
    return { value: out, start: at, end: at + core.length };
  }
  function insertLink(value, start, end, text, target) {
    var v = String(value || ''), s = Math.max(0, Math.min(start, v.length)), e = Math.max(s, Math.min(end, v.length));
    var label = (v.slice(s, e) || text || 'link').replace(/[\[\]\n]/g, ' ').trim() || 'link';
    var piece = '[' + label + '](' + target + ')';
    return { value: v.slice(0, s) + piece + v.slice(e), start: s, end: s + piece.length };
  }
  function insertBreak(value, start, end) {
    var v = String(value || ''), s = Math.max(0, Math.min(start, v.length)), e = Math.max(s, Math.min(end, v.length));
    return { value: v.slice(0, s) + '\n' + v.slice(e), start: s + 1, end: s + 1 };
  }

  // ---------------------------------------------------------------- the home page's arrangement (step 13)
  // Pure helpers for "Arrange the home page": names, ids, moving, adding, duplicating, deleting (with the links that
  // point to a section), the changes list's lines, the link picker's note and the banner's status line. Each answers a
  // new document and never changes the one it is given.
  function isLibrary(spec, s) { return !!(s && spec && spec.library && has(spec.library, s.type)); }
  function sectionById(doc, id) {
    var list = doc && Array.isArray(doc.sections) ? doc.sections : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }
  // A section's name in the Editor: a 0.2 section's own ("The FAQ"), a library section's heading (or a quote's person).
  function sectionName(spec, s) {
    if (!s) return '';
    if (isLibrary(spec, s)) {
      var c = s.content || {};
      var t = String(c.heading || c.who || '').trim();
      if (t.length > 48) t = t.slice(0, 47) + '…';
      return t || spec.library[s.type].label;
    }
    return (spec.section_names || {})[s.type] || (spec.section_labels || {})[s.type] || s.type;
  }
  function typeLabel(spec, s) { return isLibrary(spec, s) ? spec.library[s.type].label : sectionName(spec, s); }
  function layoutsOf(spec, type) { return (spec.layouts && spec.layouts[type]) || []; }
  function layoutShort(spec, type, id) {
    var l = layoutsOf(spec, type).filter(function (x) { return x.id === id; })[0];
    return l ? (l.short || l.label) : String(id);
  }
  function anchorOf(s) { return s ? (has(SECTION_ANCHOR, s.type) ? SECTION_ANCHOR[s.type] : (/^[a-z]+$/.test(s.type) && s.id === s.type ? null : '#' + s.id)) : null; }

  // An id for a new library section: its type and the first free number (text-1, text-image-2), never a reserved id.
  function newSectionId(spec, doc, type) {
    var taken = {};
    (doc && Array.isArray(doc.sections) ? doc.sections : []).forEach(function (s) { if (s && s.id) taken[s.id] = true; });
    (spec.reserved_ids || []).forEach(function (r) { taken[r] = true; });
    var base = String(type).replace(/_/g, '-');
    for (var n = 1; n < 1000; n++) if (!taken[base + '-' + n]) return base + '-' + n;
    return null;
  }
  function copyDoc(doc) { var d = clone(doc); d.sections = Array.isArray(d.sections) ? d.sections : []; return d; }

  // Adds a library section of type at index at (never above the top). { doc, id } or null when the page is full.
  function addSection(spec, doc, type, at) {
    if (!isLibrary(spec, { type: type })) return null;
    var d = copyDoc(doc);
    var lib = d.sections.filter(function (s) { return isLibrary(spec, s); }).length;
    if (lib >= (spec.library_max || 20) || d.sections.length >= (spec.sections_max || 30)) return null;
    var id = newSectionId(spec, d, type);
    var s = { id: id, type: type, show: 'all', layout: (layoutsOf(spec, type)[0] || {}).id, content: clone(spec.library[type].starter || {}) };
    var i = Math.max(1, Math.min(typeof at === 'number' ? at : d.sections.length, d.sections.length));
    d.sections.splice(i, 0, s);
    return { doc: d, id: id, index: i };
  }
  // A copy of a library section, just below it, with a new id. { doc, id } or null.
  function duplicateSection(spec, doc, i) {
    var src = doc && doc.sections && doc.sections[i];
    if (!isLibrary(spec, src)) return null;
    var r = addSection(spec, doc, src.type, i + 1);
    if (!r) return null;
    var s = r.doc.sections[r.index];
    s.show = src.show; s.layout = src.layout; s.content = clone(src.content);
    return r;
  }
  // Moves the section at from to index to (the top never moves, and nothing goes above it). { doc, said } or null.
  function moveSection(spec, doc, from, to) {
    var n = doc && Array.isArray(doc.sections) ? doc.sections.length : 0;
    if (from < 1 || from >= n || to < 1 || to >= n || from === to) return null;
    var d = copyDoc(doc);
    var s = d.sections.splice(from, 1)[0];
    d.sections.splice(to, 0, s);
    return { doc: d, said: 'Moved below ' + sectionName(spec, d.sections[to - 1]) };
  }

  // Every link that points to a section, in words and with its place: [{ where, path, kind }]. kind is 'link' (a
  // header or footer link: deleted with the section), 'rich' (a link in words: the words stay) or 'button' (a call to
  // action's button: sent to the top of the page instead).
  function linksTo(spec, doc, id) {
    var out = [], href = '#' + id;
    var inRich = function (v) { return typeof v === 'string' && v.indexOf('](' + href + ')') >= 0; };
    ((doc.nav && doc.nav.links) || []).forEach(function (l, i) { if (l && l.target === href) out.push({ where: 'Header', path: ['nav', 'links', i], kind: 'link' }); });
    ((doc.footer && doc.footer.columns) || []).forEach(function (c, ci) {
      ((c && c.links) || []).forEach(function (l, li) { if (l && l.target === href) out.push({ where: 'Footer › ' + (c.title || 'a column'), path: ['footer', 'columns', ci, 'links', li], kind: 'link' }); });
    });
    if (doc.nav && doc.nav.banner && inRich(doc.nav.banner.words)) out.push({ where: 'The announcement banner', path: ['nav', 'banner', 'words'], kind: 'rich' });
    Object.keys(doc.words || {}).forEach(function (k) {
      if (inRich(doc.words[k])) out.push({ where: ((spec.words || {})[k] || {}).label || k, path: ['words', k], kind: 'rich' });
    });
    (doc.sections || []).forEach(function (s, si) {
      if (!isLibrary(spec, s) || s.id === id || !s.content) return;
      Object.keys(s.content).forEach(function (k) {
        var v = s.content[k];
        if (k === 'target' && v === href) out.push({ where: sectionName(spec, s) + ' (its button)', path: ['sections', si, 'content', k], kind: 'button' });
        else if (inRich(v)) out.push({ where: sectionName(spec, s), path: ['sections', si, 'content', k], kind: 'rich' });
      });
    });
    return out;
  }
  // Deletes a library section and the links to it, in one step. { doc, links } (the links' places, in words) or null.
  function deleteSection(spec, doc, i) {
    var s = doc && doc.sections && doc.sections[i];
    if (!isLibrary(spec, s)) return null;
    var links = linksTo(spec, doc, s.id);
    var d = copyDoc(doc);
    var href = '#' + s.id;
    var unlink = function (v) {
      return String(v).replace(/\[([^\]]*)\]\(([^)]*)\)/g, function (all, text, t) { return t === href ? text : all; });
    };
    // links lists from the end, so the indexes stay right
    links.filter(function (l) { return l.kind === 'link'; }).reverse().forEach(function (l) {
      var list = getAt(d, l.path.slice(0, -1));
      if (Array.isArray(list)) list.splice(l.path[l.path.length - 1], 1);
    });
    links.forEach(function (l) {
      if (l.kind === 'rich') setAt(d, l.path, unlink(getAt(d, l.path)));
      else if (l.kind === 'button') setAt(d, l.path, '#top');
    });
    d.sections.splice(i, 1);
    return { doc: d, links: links.map(function (l) { return l.where; }) };
  }

  // Which screens a section shows on, in words.
  var SHOW_LINE = { all: 'Shown everywhere', phone: 'Hidden on computers', computer: 'Hidden on phones', none: 'Hidden' };
  function showOf(doc, anchor) {
    var id = String(anchor || '').charAt(0) === '#' ? String(anchor).slice(1) : null;
    if (!id) return null;
    var list = doc && Array.isArray(doc.sections) ? doc.sections : [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s && (anchorOf(s) === '#' + id)) return { section: s, show: s.show || 'all' };
    }
    return null;
  }
  // The link picker's note for a link to a section that is not on every screen: "Hidden with The reel (phones)".
  function hiddenNote(spec, doc, target) {
    var o = showOf(doc, target);
    if (!o || o.show === 'all') return null;
    var name = sectionName(spec, o.section);
    if (o.show === 'none') return 'Hidden with ' + name + ': the section is hidden, so the link is not shown.';
    return 'Hidden with ' + name + ' (' + (o.show === 'computer' ? 'phones' : 'computers') + ')';
  }

  // The arrangement's changes, as lines for the changes list: moved, hidden or shown, a new layout, added, deleted.
  function lisKeep(seq) {
    // which entries of seq (numbers) stay put: the longest increasing run, the rest moved
    var n = seq.length, len = [], prev = [];
    for (var i = 0; i < n; i++) {
      len[i] = 1; prev[i] = -1;
      for (var j = 0; j < i; j++) if (seq[j] < seq[i] && len[j] + 1 > len[i]) { len[i] = len[j] + 1; prev[i] = j; }
    }
    var best = -1;
    for (var k = 0; k < n; k++) if (best < 0 || len[k] > len[best]) best = k;
    var keep = {};
    while (best >= 0) { keep[best] = true; best = prev[best]; }
    return keep;
  }
  function sectionChanges(spec, before, after) {
    var b = (before && before.sections) || [], a = (after && after.sections) || [];
    var bIds = b.map(function (s) { return s && s.id; }), aIds = a.map(function (s) { return s && s.id; });
    var out = [];
    var line = function (text, group) { out.push({ kind: 'line', id: null, group: group || 'arrange', groupLabel: 'Arrange the home page', label: text, total: 1 }); };
    var common = aIds.filter(function (id) { return bIds.indexOf(id) >= 0; });
    var keep = lisKeep(common.map(function (id) { return bIds.indexOf(id); }));
    common.forEach(function (id, i) {
      if (keep[i]) return;
      var s = a[aIds.indexOf(id)], next = null;
      for (var j = aIds.indexOf(id) + 1; j < a.length && !next; j++) next = a[j];
      line('Moved: ' + sectionName(spec, s) + ', now ' + (next ? 'above ' + sectionName(spec, next) : 'last'));
    });
    common.forEach(function (id) {
      var x = b[bIds.indexOf(id)], y = a[aIds.indexOf(id)];
      if ((x.show || 'all') !== (y.show || 'all')) line((y.show === 'all' ? 'Shown everywhere' : SHOW_LINE[y.show] || 'Shown') + ': ' + sectionName(spec, y));
      if (x.layout !== y.layout) line('Layout: ' + sectionName(spec, y) + ', now ' + layoutShort(spec, y.type, y.layout));
    });
    a.forEach(function (s) { if (s && bIds.indexOf(s.id) < 0) line('Added: ' + typeLabel(spec, s) + (sectionName(spec, s) !== typeLabel(spec, s) ? ', ' + sectionName(spec, s) : '')); });
    b.forEach(function (s) { if (s && aIds.indexOf(s.id) < 0) line('Deleted: ' + typeLabel(spec, s) + (sectionName(spec, s) !== typeLabel(spec, s) ? ', ' + sectionName(spec, s) : '')); });
    return out;
  }

  // Why a library section shows nothing (and so is not drawn), or null. media: GET site/media's answer, or null when it
  // is not known yet.
  function emptyReason(spec, s, media) {
    if (!isLibrary(spec, s) || !media) return null;
    var c = s.content || {};
    var shownIds = function (list) { return (list || []).map(function (m) { return m.id; }); };
    var photos = shownIds(media.photos), videos = shownIds(media.videos);
    if (s.type === 'photos') {
      var n = (c.photos || []).filter(function (id) { return photos.indexOf(id) >= 0; }).length;
      return n ? null : 'Not on the page: none of its photos is on the site. Choose photos that are shown.';
    }
    if (s.type === 'video') return c.video && videos.indexOf(c.video) >= 0 ? null : 'Not on the page: choose a video that is on the site.';
    return null;
  }

  // ---------------------------------------------------------------- the look (step 14)
  // A theme's name by id, from the spec (lib/site/themes.js through specJson).
  function themeName(spec, id) {
    var t = (spec.themes || []).filter(function (x) { return x.id === id; })[0];
    return t ? t.name : String(id);
  }
  // The theme as the document has it, each switch on unless false (as the renderer reads it).
  function lookOf(doc) {
    var t = doc && doc.theme && typeof doc.theme === 'object' ? doc.theme : {};
    return { id: t.id || 'start-line', motion: t.motion !== false, water: t.water !== false, sound: t.sound !== false };
  }
  // The changes list's lines for the look: "Theme: Start Line \u2192 Blue Hour", "Particle water: on \u2192 off".
  function lookChanges(spec, before, after) {
    if (!spec.themes) return [];
    var b = lookOf(before), a = lookOf(after), out = [];
    var line = function (text) { out.push({ kind: 'line', id: null, group: 'look', groupLabel: 'Look', label: text, total: 1 }); };
    if (b.id !== a.id) line('Theme: ' + themeName(spec, b.id) + ' \u2192 ' + themeName(spec, a.id));
    (spec.switches || []).forEach(function (w) {
      if (b[w.id] !== a[w.id]) line(w.label + ': ' + (b[w.id] ? 'on' : 'off') + ' \u2192 ' + (a[w.id] ? 'on' : 'off'));
    });
    return out;
  }

  // The banner's state in words, for its group: "Showing now", "Starts Friday, January 15", "Ended on January 9".
  // ---------------------------------------------------------------- the forms' questions (step 15)
  // Each form's group links to the window group holding its words.
  var FORM_WORDS = { signup: 'window-signup', booking: 'window-booking', volunteer: 'window-volunteer', contact: 'window-contact' };
  var FORM_OF_GROUP = { 'window-signup': 'signup', 'window-booking': 'booking', 'window-volunteer': 'volunteer', 'window-contact': 'contact' };
  var FORM_PLACE = { signup: 'The sign-up window', booking: 'Book the Circuit, the booking form', volunteer: 'The volunteer board, each role\'s form', contact: 'The Message the team window' };
  var QID = /^[a-z][a-z0-9-]{1,31}$/;
  function formName(spec, name) { return (spec && spec.form_names && spec.form_names[name]) || name; }
  function typeName(spec, t) { var i = spec && spec.question_type_info && spec.question_type_info[t]; return i ? i.label : String(t); }
  function questionsIn(doc, form) {
    var f = doc && doc.forms && doc.forms[form];
    return f && Array.isArray(f.questions) ? f.questions : [];
  }
  // An id made from a label that fits a question's or an option's rule: 2 to 32 lower-case letters, digits or dashes,
  // starting with a letter ("T-shirt size" is t-shirt-size, "S" is opt-s, "5K time" is q-5k-time), unique among taken.
  function idOf(text, taken, prefix) {
    var base = fold(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!/^[a-z]/.test(base) || base.length < 2) base = prefix + (base ? '-' + base : '');
    base = base.slice(0, 28).replace(/-+$/, '');
    var used = taken || [], id = base, n = 2;
    while (used.indexOf(id) >= 0) { id = base + '-' + n; n += 1; }
    return id;
  }
  function questionId(label, taken) { return idOf(label, taken, 'question'); }
  function optionId(label, taken) { return idOf(label, taken, 'option'); }
  // A new question of a type, as "Add a question" makes it: "New question", not required, two options for a choice,
  // asked once per sign-up on every event for the sign-up form.
  function newQuestion(spec, form, type, taken) {
    var q = { id: questionId('New question', taken), label: 'New question', type: type, required: false };
    if (type === 'choice' || type === 'choices') q.options = [{ id: 'option-1', label: 'Option 1' }, { id: 'option-2', label: 'Option 2' }];
    if (form === 'signup') { q.ask = 'signup'; q.events = []; }
    return q;
  }
  // The same question with a new type: what the new type does not use goes, what it needs is added.
  function retype(form, q, type) {
    var n = clone(q);
    n.type = type;
    var opt = type === 'choice' || type === 'choices';
    if (!opt) delete n.options;
    else if (!Array.isArray(n.options) || n.options.length < 2) n.options = [{ id: 'option-1', label: 'Option 1' }, { id: 'option-2', label: 'Option 2' }];
    if (type !== 'number') { delete n.min; delete n.max; }
    if (type !== 'date') { delete n.from; delete n.to; }
    return n;
  }
  // A copy of a question below itself: "(copy)" after its label, a new id, the same options.
  function duplicateQuestion(list, i) {
    var q = list[i];
    if (!q) return null;
    var c = clone(q), taken = list.map(function (x) { return x && x.id; });
    var label = String(q.label || '');
    c.label = (label.length > 113 ? label.slice(0, 113) : label) + ' (copy)';
    c.id = questionId(c.label, taken);
    var out = list.slice();
    out.splice(i + 1, 0, c);
    return out;
  }
  // Where a question is asked, in words: "Every event", "Each person: youth only · jan16, feb20".
  function scopeText(spec, form, q) {
    if (form !== 'signup' || !q) return '';
    var who = q.ask === 'person' ? 'Each person' + (q.people && q.people !== 'everyone' ? ': ' + ((spec.people_labels || {})[q.people] || q.people).toLowerCase() : '') : 'Once per sign-up';
    var ev = Array.isArray(q.events) && q.events.length ? q.events.join(', ') : 'every event';
    return who + ' \u00b7 ' + ev;
  }
  // A form's questions as the Editor checks them before a save: [{ pointer, message }]. The server checks again.
  function checkQuestions(spec, f, list) {
    var out = [], L = (spec && spec.question_limits) || {}, max = (spec && spec.questions_max) || 10, name = formName(spec, f.form);
    if (!Array.isArray(list)) return out;
    var base = ptr(f.path);
    function add(p, m) { out.push({ pointer: p, message: m }); }
    if (list.length > max) add(base, name + ': at most ' + max + ' questions.');
    var seen = {};
    list.forEach(function (q, i) {
      var p = base + '/' + i, lab = name + ', question ' + (i + 1);
      if (!q || typeof q !== 'object') return add(p, lab + ': cannot be read.');
      if (typeof q.id !== 'string' || !QID.test(q.id)) add(p + '/id', lab + ': its id cannot be used. Delete it and add it again.');
      else if (seen[q.id]) add(p + '/id', lab + ': two questions have the same id. Delete one and add it again.');
      seen[q.id] = true;
      var t = String(q.label == null ? '' : q.label);
      if (!t.trim()) add(p + '/label', lab + ': write the question.');
      else if (chars(t) > (L.label || 120)) add(p + '/label', lab + ': the question can be up to ' + (L.label || 120) + ' characters.');
      else if (/[\r\n]/.test(t)) add(p + '/label', lab + ': the question is one line.');
      if (q.help != null && chars(q.help) > (L.help || 200)) add(p + '/help', lab + ': the help can be up to ' + (L.help || 200) + ' characters.');
      if (q.type === 'choice' || q.type === 'choices') {
        var o = Array.isArray(q.options) ? q.options : [];
        if (o.length < (L.options_min || 2) || o.length > (L.options_max || 20)) add(p + '/options', lab + ': needs ' + (L.options_min || 2) + ' to ' + (L.options_max || 20) + ' options.');
        var oseen = {};
        o.forEach(function (x, j) {
          var ol = String(x && x.label != null ? x.label : '');
          if (!ol.trim()) add(p + '/options/' + j + '/label', lab + ', option ' + (j + 1) + ': write the option.');
          else if (chars(ol) > (L.option || 60)) add(p + '/options/' + j + '/label', lab + ', option ' + (j + 1) + ': can be up to ' + (L.option || 60) + ' characters.');
          if (!x || typeof x.id !== 'string' || !QID.test(x.id) || oseen[x.id]) add(p + '/options/' + j + '/id', lab + ', option ' + (j + 1) + ': delete it and add it again.');
          if (x) oseen[x.id] = true;
        });
      }
      var whole = function (v) { return v == null || (typeof v === 'number' && Math.floor(v) === v && v >= (L.number_min || -1000000) && v <= (L.number_max || 1000000)); };
      if (q.type === 'number') {
        if (!whole(q.min)) add(p + '/min', lab + ': the least must be a whole number from ' + (L.number_min || -1000000) + ' to ' + (L.number_max || 1000000) + '.');
        if (!whole(q.max)) add(p + '/max', lab + ': the most must be a whole number from ' + (L.number_min || -1000000) + ' to ' + (L.number_max || 1000000) + '.');
        if (typeof q.min === 'number' && typeof q.max === 'number' && q.min > q.max) add(p + '/max', lab + ': the most cannot be less than the least.');
      }
      if (q.type === 'date' && q.from && q.to && q.from > q.to) add(p + '/to', lab + ': the latest day cannot be before the earliest.');
    });
    return out;
  }
  // The changes list's lines for the forms: "Sign-up: question added, T-shirt size", "question removed", "question
  // changed", "questions reordered". Key order inside a question is never a change.
  function formChanges(spec, before, after) {
    var out = [];
    (spec.forms || []).forEach(function (name) {
      var b = questionsIn(before, name), a = questionsIn(after, name), fn = formName(spec, name);
      var bIds = b.map(function (q) { return q && q.id; }), aIds = a.map(function (q) { return q && q.id; });
      var line = function (text) { out.push({ kind: 'line', id: '/forms/' + name + '/questions', group: 'form-' + name, groupLabel: fn, label: fn + ': ' + text, total: 1 }); };
      a.forEach(function (q) { if (q && bIds.indexOf(q.id) < 0) line('question added, ' + q.label); });
      b.forEach(function (q) { if (q && aIds.indexOf(q.id) < 0) line('question removed, ' + q.label); });
      var common = aIds.filter(function (id) { return bIds.indexOf(id) >= 0; });
      common.forEach(function (id) { if (!same(b[bIds.indexOf(id)], a[aIds.indexOf(id)])) line('question changed, ' + a[aIds.indexOf(id)].label); });
      var bCommon = bIds.filter(function (id) { return aIds.indexOf(id) >= 0; });
      if (common.join(' ') !== bCommon.join(' ')) line('questions reordered');
    });
    return out;
  }
  // The waiver's own words (its title, short text and full text: what a sign-up accepts, lib/forms.js waiverOf).
  var WAIVER_KEYS = ['signup.step3.waiver.title', 'signup.step3.waiver.text', 'signup.step3.waiver.full'];
  function waiverChanged(before, after) {
    var b = (before && before.words) || {}, a = (after && after.words) || {};
    return WAIVER_KEYS.some(function (k) { return b[k] !== a[k]; });
  }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function dayText(iso, weekday) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return '';
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return (weekday ? DAYS[d.getUTCDay()] + ', ' : '') + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate();
  }
  function bannerStatus(b, today) {
    if (!b || b.on !== true) return { state: 'off', text: 'Off: the banner is not shown.' };
    if (!String(b.words || '').trim()) return { state: 'off', text: 'Off until it has words.' };
    if (b.ends && today > b.ends) return { state: 'ended', text: 'Ended on ' + dayText(b.ends) };
    if (b.starts && today < b.starts) return { state: 'waiting', text: 'Starts ' + dayText(b.starts, true) };
    return { state: 'showing', text: 'Showing now' + (b.ends ? ', until the end of ' + dayText(b.ends, true) : '') };
  }

  // ---------------------------------------------------------------- the publish checklist (step 16)
  // Every value in the document, by the kind its field (or its list's item) has in the spec: fn(kind, value, path,
  // field, item, need). The forms' questions give their help, which is rich.
  function eachValue(model, doc, fn) {
    function items(spec, list, path, f) {
      (Array.isArray(list) ? list : []).forEach(function (it, i) {
        if (!it || typeof it !== 'object') return;
        Object.keys(spec || {}).forEach(function (k) {
          var x = spec[k], p = path.concat([i, k]);
          if (x.kind === 'list') items(x.item, it[k], p, f);
          else fn(x.kind, it[k], p, f, it, x.need || null);
        });
      });
    }
    model.order.forEach(function (id) {
      var f = model.fields[id], v = getAt(doc, f.path);
      if (f.kind === 'list') items(f.item, v, f.path, f);
      else if (f.kind === 'questions') (Array.isArray(v) ? v : []).forEach(function (q, qi) { if (q && typeof q.help === 'string') fn('rich', q.help, f.path.concat([qi, 'help']), f, q, null); });
      else fn(f.kind, v, f.path, f, null, f.need || null);
    });
  }
  // Where a value is, in the outline's words: "Header and footer › The links in the header › Volunteer".
  function whereOf(model, f, item) {
    var g = model.byGroup[f.group], parts = [g ? g.label : ''];
    if (f.label && (!g || f.label !== g.label)) parts.push(f.label);
    var name = item && (item.label || item.name || item.title || item.q);
    if (name) parts.push(String(name));
    return parts.filter(Boolean).join(' › ');
  }
  // The section a value sits in, when it is in one (library sections' content).
  function sectionAt(doc, path) {
    return path[0] === 'sections' && doc && Array.isArray(doc.sections) ? doc.sections[path[1]] || null : null;
  }
  // Not drawn: hidden, or a library section with nothing to show.
  function notDrawn(spec, s, media) { return !!s && ((s.show || 'all') === 'none' || !!emptyReason(spec, s, media)); }

  // Every link in the document: [{ target, path, field, group, where, kind }], kind 'link' (a link or a button's target),
  // 'url' (a sponsor's site) or 'rich' (a link in words).
  function linksIn(model, doc) {
    var out = [];
    eachValue(model, doc, function (kind, v, path, f, item) {
      if (typeof v !== 'string' || !v) return;
      var add = function (target, k) { out.push({ target: target, path: path, field: f.id, group: f.group, where: whereOf(model, f, item), kind: k }); };
      if (kind === 'target') add(v, 'link');
      else if (kind === 'url') add(v, 'url');
      else if (kind === 'rich') marks(v).links.forEach(function (t) { add(t, 'rich'); });
    });
    return out;
  }
  // The https:// addresses the link check is asked about: distinct, from what the page shows, at most 40.
  function checkUrls(spec, model, doc, media) {
    var seen = [];
    linksIn(model, doc).forEach(function (l) {
      if (!/^https:\/\//i.test(l.target) || notDrawn(spec, sectionAt(doc, l.path), media)) return;
      if (seen.indexOf(l.target) < 0 && seen.length < 40) seen.push(l.target);
    });
    return seen;
  }
  // Every photo or video the document names: [{ id, need, path, field, group, where }].
  function mediaIn(model, doc) {
    var out = [];
    eachValue(model, doc, function (kind, v, path, f, item, need) {
      var add = function (id, p) { if (typeof id === 'string' && id) out.push({ id: id, need: need || 'photo', path: p, field: f.id, group: f.group, where: whereOf(model, f, item) }); };
      if (kind === 'media') add(v, path);
      else if (kind === 'media_list' && Array.isArray(v)) v.forEach(function (id, i) { add(id, path.concat([i])); });
    });
    return out;
  }

  var LINK_PROBLEM = { not_found: 'Not found', server_error: 'The site had an error', no_such_site: 'No such site' };
  // What "Before you publish" says, worked out from the draft and the live version. o: { spec, model, doc, pub, media
  // (GET site/media's answer, or null while it is not known), events ([{ slug, name, date, status }]), today
  // (YYYY-MM-DD in New York), links ({ state: 'none' | 'checking' | 'done' | 'failed', results: { <url>: { state } } }) }.
  // Answers { nothing, items, counts, clear, checking, notChecked }. Each item is { kind, key, title, text, where, fix, url },
  // kind 'tick' (Publish now waits for its tick: the waiver), 'check' (allowed, "Publish anyway") or 'info' (good to
  // know); fix is { field, path } or { group }: what "Fix it" opens.
  function checklist(o) {
    var spec = o.spec, model = o.model, doc = o.doc, pub = o.pub || {}, media = o.media || null;
    var links = o.links || { state: 'none', results: {} }, today = o.today || '';
    var out = { nothing: false, items: [], counts: { tick: 0, check: 0, info: 0 }, clear: true,
      checking: links.state === 'checking', notChecked: links.state === 'failed' };
    if (!changes(model, pub, doc).length) { out.nothing = true; return out; }
    var add = function (kind, key, text, where, fix, url, title) { out.items.push({ kind: kind, key: key, title: title || '', text: text, where: where || '', fix: fix || null, url: url || null }); };
    var fixAt = function (x) { return { field: x.field, path: x.path }; };

    // Needs your tick: the waiver (step 15).
    if (waiverChanged(pub, doc)) {
      var wk = WAIVER_KEYS.filter(function (k) { return ((pub.words || {})[k]) !== ((doc.words || {})[k]); })[0];
      add('tick', 'waiver', 'Changing the waiver changes what new entrants agree to. Everyone who signed up before keeps the waiver they accepted.',
        'The sign-up window › Step 3', { field: wk, path: ['words', wk] }, null, 'The waiver changed');
    }

    // Check: a library section with nothing to show.
    (doc.sections || []).forEach(function (s, i) {
      if (!s || (s.show || 'all') === 'none') return;
      var why = emptyReason(spec, s, media);
      if (why) add('check', 'empty:' + s.id, why, 'Home page › ' + sectionName(spec, s), { field: 'lib:' + s.id + '.' + (s.type === 'video' ? 'video' : 'photos'), path: ['sections', i, 'content', s.type === 'video' ? 'video' : 'photos'] });
    });

    // Links: to a section that is not shown (check) or shown on one kind of screen only (good to know); and what the link
    // check found.
    var linkList = linksIn(model, doc).filter(function (l) { return !notDrawn(spec, sectionAt(doc, l.path), media); });
    linkList.forEach(function (l, i) {
      if (l.target.charAt(0) !== '#') return;
      var o2 = showOf(doc, l.target);
      if (!o2) return;
      var name = sectionName(spec, o2.section);
      if (o2.show === 'none') add('check', 'hidden:' + i, 'A link goes to ' + name + ', which is hidden, so the link is not shown.', l.where, fixAt(l));
      else if (isLibrary(spec, o2.section) && emptyReason(spec, o2.section, media)) add('check', 'hidden:' + i, 'A link goes to ' + name + ', which is not on the page, so the link is not shown.', l.where, fixAt(l));
      else if (o2.show === 'computer' || o2.show === 'phone') add('info', 'device:' + i, 'Shows on ' + (o2.show === 'computer' ? 'computers' : 'phones') + ' only, with ' + name + '.', l.where, fixAt(l));
    });
    var res = links.results || {};
    var told = {};
    linkList.forEach(function (l) {
      var r = res[l.target];
      if (!r || !/^https:\/\//i.test(l.target)) return;
      var key = l.target + '|' + l.field + '|' + C_ptr(l.path);
      if (told[key]) return;
      told[key] = true;
      if (LINK_PROBLEM[r.state]) add('check', 'link:' + key, LINK_PROBLEM[r.state] + ': ' + l.target, l.where, fixAt(l), l.target);
      else if (r.state === 'could_not_check') add('info', 'link:' + key, 'Could not be checked: open it yourself to check.', l.where, fixAt(l), l.target);
    });

    // Check: a picture the draft names that is not on the site (hidden, or not ready).
    if (media) {
      var on = {};
      (media.photos || []).forEach(function (m) { on[m.id] = 'photo'; });
      (media.videos || []).forEach(function (m) { on[m.id] = 'video'; });
      mediaIn(model, doc).forEach(function (m) {
        if (notDrawn(spec, sectionAt(doc, m.path), media) || on[m.id] === m.need) return;
        add('check', 'media:' + C_ptr(m.path), (m.need === 'video' ? 'A video' : 'A picture') + ' this draft uses is not on the site. It will not show until it is shown on the Media tab.', m.where, fixAt(m));
      });
    }

    // Good to know: sharing and search.
    var meta = doc.meta || {};
    if (model.fields['/meta/share_image'] && !meta.share_image) add('info', 'share', 'Shared links will show without a picture.', 'Sharing and search › ' + model.fields['/meta/share_image'].label, { field: '/meta/share_image', path: ['meta', 'share_image'] });
    ['home', 'gallery'].forEach(function (p) {
      var pm = (meta.pages || {})[p] || {}, label = p === 'home' ? 'The home page' : 'The gallery';
      var t = chars(pm.title || ''), d = chars(pm.description || '');
      if (t > 60 && model.fields['/meta/pages/' + p + '/title']) add('info', 'title:' + p, label + '\'s title is ' + t + ' characters: search results usually cut it after 60.', 'Sharing and search › ' + label, { field: '/meta/pages/' + p + '/title', path: ['meta', 'pages', p, 'title'] });
      if (d > 155 && model.fields['/meta/pages/' + p + '/description']) add('info', 'desc:' + p, label + '\'s description is ' + d + ' characters: search results usually cut it after 155.', 'Sharing and search › ' + label, { field: '/meta/pages/' + p + '/description', path: ['meta', 'pages', p, 'description'] });
    });
    // The banner on, but out of its days.
    var b = doc.nav && doc.nav.banner;
    if (b && b.on === true) {
      var st = bannerStatus(b, today);
      if (st.state === 'ended' || st.state === 'waiting') add('info', 'banner', 'The banner is on but not showing: ' + st.text + '.', 'Header and footer › Announcement banner',
        { field: st.state === 'ended' ? '/nav/banner/ends' : '/nav/banner/starts', path: ['nav', 'banner', st.state === 'ended' ? 'ends' : 'starts'] });
    }
    // The look.
    var look = lookChanges(spec, pub, doc);
    if (look.length) add('info', 'look', 'The whole site changes look: ' + look.map(function (x) { return x.label; }).join('; ') + '.', 'Look', { group: 'look' });
    // The forms: a required question new to sign-up while an event is open, and questions no longer asked.
    var open = (o.events || []).filter(function (e) { return e && e.status === 'open' && (!today || String(e.date || '') >= today); });
    questionsIn(doc, 'signup').forEach(function (q, qi) {
      if (!q || !q.required) return;
      var was = questionsIn(pub, 'signup').filter(function (x) { return x && x.id === q.id; })[0];
      if (was && was.required) return;
      var on2 = open.filter(function (e) { return !q.events || !q.events.length || q.events.indexOf(e.slug) >= 0; });
      if (!on2.length) return;
      add('info', 'asked:' + q.id, '“' + q.label + '” is a new required question. People who already signed up for ' + on2.map(function (e) { return e.name; }).join(', ') + ' were not asked it.',
        formName(spec, 'signup'), { field: '/forms/signup/questions', path: ['forms', 'signup', 'questions', qi] });
    });
    (spec.forms || []).forEach(function (form) {
      var now = questionsIn(doc, form).map(function (q) { return q && q.id; });
      questionsIn(pub, form).forEach(function (q) {
        if (!q || now.indexOf(q.id) >= 0) return;
        add('info', 'gone:' + form + ':' + q.id, '“' + q.label + '” is no longer asked. Answers already given stay with their ' + (form === 'signup' ? 'sign-ups' : 'messages') + '.',
          formName(spec, form), { group: 'form-' + form });
      });
    });

    out.items.forEach(function (x) { out.counts[x.kind] += 1; });
    out.clear = !out.counts.tick && !out.counts.check;
    return out;
  }
  function C_ptr(path) { return ptr(path); }

  // ---------------------------------------------------------------- two people at once (step 16)
  // What Editor Mode does when GET site/state shows something it did not do in this tab. known: what this tab has
  // { draftId, draftAt, publishedId } (the draft as loaded or last saved here, and the live version); state: the
  // answer; dirty: unsaved changes here; seen: the signature of the last state already told (or null). Answers null
  // (nothing new) or { kind: 'saved' | 'published' | 'discarded', who, you, at, number, sig, load, restart, text, more }:
  //   load     true: nothing is lost, so the screen loads the latest (their draft, or the live version);
  //   restart  true: unsaved changes here will start a new draft at the next save (compared with the live version);
  //   text     the line ("Morgan Tidewell saved the draft at 12:04."), more: the line after it, or ''.
  // clock(iso) writes a time as the screen does.
  // Two moments as Postgres or JSON write them ("2030-01-10 17:04:00.123456+00" or "…T17:04:00.123+00:00"), compared
  // to the millisecond; the same text is always the same moment.
  function msOf(iso) {
    var t = Date.parse(String(iso || '').replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
    return isNaN(t) ? null : t;
  }
  function sameMoment(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return false;
    var x = msOf(a), y = msOf(b);
    return x != null && x === y;
  }
  function elsewhere(known, state, dirty, seen, clock) {
    if (!state || !known) return null;
    var d = state.draft, p = state.published, x = state.discarded;
    var sig = [d ? d.id + '@' + d.updated_at : '-', p ? p.id : '-'].join('|');
    if (sig === seen) return null;
    var at = function (iso) { return clock ? clock(iso) : String(iso || ''); };
    var out = null;
    if ((p ? p.id : null) !== (known.publishedId || null) && p) {
      out = { kind: 'published', you: !!p.published_by_you, who: p.published_by_you ? 'You' : (p.published_by || 'Someone on the team'), at: p.published_at, number: p.number };
      out.text = out.who + ' published version ' + p.number + (out.you ? ' in another tab' : '') + ' at ' + at(p.published_at) + '.';
    } else if (known.draftId && (!d || d.id !== known.draftId)) {
      var mine = x && x.id === known.draftId;
      out = { kind: 'discarded', you: !!(mine && x.discarded_by_you), who: mine ? (x.discarded_by_you ? 'You' : (x.discarded_by || 'Someone on the team')) : 'Someone on the team', at: mine ? x.discarded_at : null, number: p ? p.number : null };
      out.text = out.who + ' discarded the draft' + (out.you ? ' in another tab' : '') + (out.at ? ' at ' + at(out.at) : '') + '.';
    } else if (d && (d.id !== known.draftId || !sameMoment(d.updated_at, known.draftAt))) {
      out = { kind: 'saved', you: !!d.updated_by_you, who: d.updated_by_you ? 'You' : (d.updated_by || 'Someone on the team'), at: d.updated_at, number: d.number };
      out.text = out.who + ' saved the draft' + (out.you ? ' in another tab' : '') + ' at ' + at(d.updated_at) + '.';
    }
    if (!out) return null;
    out.sig = sig;
    out.load = !dirty;
    out.restart = !!dirty && out.kind !== 'saved';
    var live = p && p.number != null ? 'version ' + p.number : 'the live site';
    out.more = !dirty ? (out.kind === 'saved' ? (out.you ? 'Those changes are in your editor now.' : 'Their changes are in your editor now.') : '')
      : out.restart ? 'Your changes will start a new draft when you save, compared with ' + live + '.' : '';
    return out;
  }

  root.SCEDITCORE = {
    fold: fold, clone: clone, same: same, chars: chars, unptr: unptr, ptr: ptr, getAt: getAt, setAt: setAt,
    build: build, fieldsIn: fieldsIn, resolve: resolve, fieldOfPointer: fieldOfPointer,
    placeholders: placeholders, varText: varText, targets: targets, checkTarget: checkTarget, check: check, checkDoc: checkDoc,
    changes: changes, changeCount: changeCount, choiceText: choiceText, shown: shown,
    nameKey: nameKey, idFrom: idFrom, newItem: newItem, move: move, nouns: NOUNS,
    history: history, saver: saver, QUIET_MS: QUIET_MS, GAP_MS: GAP_MS, SOON_MS: SOON_MS,
    sectionName: sectionName, typeLabel: typeLabel, layoutsOf: layoutsOf, newSectionId: newSectionId, addSection: addSection,
    duplicateSection: duplicateSection, moveSection: moveSection, linksTo: linksTo, deleteSection: deleteSection,
    sectionChanges: sectionChanges, lookChanges: lookChanges, lookOf: lookOf, themeName: themeName, hiddenNote: hiddenNote, showOf: showOf, bannerStatus: bannerStatus, dayText: dayText,
    emptyReason: emptyReason, sectionById: sectionById, isLibrary: isLibrary,
    formName: formName, typeName: typeName, questionsIn: questionsIn, questionId: questionId, optionId: optionId,
    newQuestion: newQuestion, retype: retype, duplicateQuestion: duplicateQuestion, scopeText: scopeText,
    checkQuestions: checkQuestions, formChanges: formChanges, waiverChanged: waiverChanged, WAIVER_KEYS: WAIVER_KEYS, FORM_OF_GROUP: FORM_OF_GROUP,
    search: search, wrap: wrap, insertLink: insertLink, insertBreak: insertBreak,
    linksIn: linksIn, checkUrls: checkUrls, mediaIn: mediaIn, checklist: checklist, elsewhere: elsewhere,
    SECTION_ANCHOR: SECTION_ANCHOR, WINDOW_GROUPS: WINDOW_GROUPS
  };
})(typeof window !== 'undefined' ? window : globalThis);
