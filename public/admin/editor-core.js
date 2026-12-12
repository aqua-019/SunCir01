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
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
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
    'nav.links': ['link', 'links'], 'footer.columns': ['column', 'columns'], 'footer.columns.links': ['link', 'links']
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
    var sections = (doc && Array.isArray(doc.sections) && doc.sections.length ? doc.sections.map(function (s) { return s.type; })
      : spec.section_types || []).filter(function (t) { return (spec.section_types || []).indexOf(t) >= 0; });
    sections.forEach(function (t) {
      addGroup({ id: 'section-' + t, part: 'sections', label: (spec.section_labels || {})[t] || t, page: 'home', section: t,
        anchor: SECTION_ANCHOR[t] || null, at: ['home/' + t] });
    });
    WINDOW_GROUPS.forEach(function (w) {
      addGroup({ id: w.id, part: 'windows', label: w.label, page: 'home', at: [w.at], prefixes: w.prefixes || null });
    });
    addGroup({ id: 'page-gallery', part: 'pages', label: 'Gallery page', page: 'gallery', at: ['gallery'] });
    addGroup({ id: 'page-pay', part: 'pages', label: 'Pay page', page: 'pay', at: ['pay'] });
    addGroup({ id: 'every-page', part: 'pages', label: 'Every page', page: 'home', at: ['site'] });
    var chrome = addGroup({ id: 'header-footer', part: 'chrome', label: 'Header and footer', page: 'home', at: ['home/header', 'home/footer', 'home/dock'] });
    Object.keys(spec.lists || {}).forEach(function (name) {
      var l = spec.lists[name];
      addGroup({ id: 'list-' + name, part: 'lists', label: LIST_LABEL[name] || l.label, page: 'home', list: name, at: [] });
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

    return { groups: groups, byGroup: byGroup, fields: fields, order: order };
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
  function targets(spec, allowWindows) {
    var out = [];
    var labels = spec.section_labels || {};
    (spec.section_anchors || []).forEach(function (a) {
      var type = null;
      Object.keys(SECTION_ANCHOR).forEach(function (t) { if (SECTION_ANCHOR[t] === a) type = t; });
      out.push({ value: a, label: a === '#main' ? 'The start of the page' : (labels[type] || a), kind: 'section' });
    });
    (spec.site_paths || []).forEach(function (p) { out.push({ value: p, label: PAGE_LABEL[p] || p, kind: 'page' }); });
    if (allowWindows) Object.keys(spec.windows || {}).forEach(function (w) { out.push({ value: 'window:' + w, label: 'Opens: ' + spec.windows[w], kind: 'window' }); });
    return out;
  }
  // null when the target is allowed, or what is wrong, in plain words.
  function checkTarget(spec, value, allowWindows) {
    var v = String(value == null ? '' : value).trim();
    if (!v) return 'Choose where it goes.';
    var known = targets(spec, allowWindows).some(function (t) { return t.value === v; });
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
          var why = checkTarget(spec, href, false);
          if (why) errors.push('The link to "' + href + '": ' + why);
        });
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
      var t = checkTarget(spec, value, true);
      if (t) errors.push(t);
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
      var r = check(spec, f, v, getAt(def, f.path));
      r.errors.forEach(function (e) { out.push({ id: id, pointer: ptr(f.path), message: f.label + ': ' + e }); });
    });
    return out;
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
    var set = field.choiceSet && CHOICE_WORDS[field.choiceSet];
    if (set && has(set, v)) return set[v];
    return v === '' ? '(none)' : String(v);
  }
  function shown(field, v) {
    if (v === undefined || v === null) return field.kind === 'media' ? 'No picture' : '(nothing)';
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
    var out = [];
    model.order.forEach(function (id) {
      var f = model.fields[id];
      var x = getAt(before, f.path), y = getAt(after, f.path);
      if (same(x, y)) return;
      var g = model.byGroup[f.group];
      if (f.kind === 'list') {
        var counts = {};
        listDiff(x, y, f.item, f.noun, counts);
        var total = 0;
        Object.keys(counts).forEach(function (k) { var c = counts[k]; total += c.added + c.removed + c.changed + c.moved; });
        var label = g.part === 'lists' ? g.label : f.label;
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
  var QUIET_MS = 3000, GAP_MS = 20000;
  function saver(opts) {
    var quiet = (opts && opts.quiet) || QUIET_MS, gap = (opts && opts.gap) || GAP_MS;
    var first = null, last = null, saved = -Infinity;
    return {
      change: function (now) { if (first === null) first = now; last = now; },
      // When the next save is due, or null with nothing to save.
      due: function () {
        if (first === null) return null;
        return Math.min(last + quiet, Math.max(first, saved) + gap);
      },
      // A save was sent at now with everything changed so far.
      sent: function (now) { first = null; last = null; saved = now; },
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

  root.SCEDITCORE = {
    fold: fold, clone: clone, same: same, chars: chars, unptr: unptr, ptr: ptr, getAt: getAt, setAt: setAt,
    build: build, fieldsIn: fieldsIn, resolve: resolve, fieldOfPointer: fieldOfPointer,
    placeholders: placeholders, varText: varText, targets: targets, checkTarget: checkTarget, check: check, checkDoc: checkDoc,
    changes: changes, changeCount: changeCount, choiceText: choiceText, shown: shown,
    nameKey: nameKey, idFrom: idFrom, newItem: newItem, move: move, nouns: NOUNS,
    history: history, saver: saver, QUIET_MS: QUIET_MS, GAP_MS: GAP_MS,
    search: search, wrap: wrap, insertLink: insertLink, insertBreak: insertBreak,
    SECTION_ANCHOR: SECTION_ANCHOR, WINDOW_GROUPS: WINDOW_GROUPS
  };
})(typeof window !== 'undefined' ? window : globalThis);
