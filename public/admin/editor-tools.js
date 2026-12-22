/* SCEDITTOOLS: the rest of Editor Mode's pure parts (step 18 moved them out of editor-core.js, which had grown past
   1,000 lines): the undo stack, when to save, the search ("Find any text"), the rich-text buttons, the publish
   checklist ("Before you publish", step 16) and two people at once (step 16). No DOM and no calls, so the tests run
   them in Node, after editor-core.js.

   A classic script: load it after editor-core.js, whose parts it takes from SCEDITCORE, and before editor.js. It adds
   each of its own to SCEDITCORE under the same name, so the Editor calls them there as before. */
(function (root) {
  'use strict';
  var CORE = root.SCEDITCORE;
  var fold = CORE.fold, chars = CORE.chars, ptr = CORE.ptr, getAt = CORE.getAt, marks = CORE.marks,
    changes = CORE.changes, sectionName = CORE.sectionName, isLibrary = CORE.isLibrary, showOf = CORE.showOf,
    emptyReason = CORE.emptyReason, lookChanges = CORE.lookChanges, questionsIn = CORE.questionsIn,
    waiverChanged = CORE.waiverChanged, WAIVER_KEYS = CORE.WAIVER_KEYS, bannerStatus = CORE.bannerStatus,
    formName = CORE.formName;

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
  function notDrawn(spec, s, media, doc) { return !!s && ((s.show || 'all') === 'none' || !!emptyReason(spec, s, media, doc)); }

  // Every link in the document: [{ target, path, field, group, where, kind }], kind 'link' (a link or a button's target),
  // 'url' (a sponsor's site, a social link, a link to the show) or 'rich' (a link in words).
  function linksIn(model, doc) {
    var out = [];
    eachValue(model, doc, function (kind, v, path, f, item) {
      if (typeof v !== 'string' || !v) return;
      var add = function (target, k) { out.push({ target: target, path: path, field: f.id, group: f.group, where: whereOf(model, f, item), kind: k }); };
      if (kind === 'target') add(v, 'link');
      else if (kind === 'url' || kind === 'social' || kind === 'podcast') add(v, 'url');
      else if (kind === 'rich') marks(v).links.forEach(function (t) { add(t, 'rich'); });
    });
    return out;
  }
  // The https:// addresses the link check is asked about: distinct, from what the page shows, at most 40.
  function checkUrls(spec, model, doc, media) {
    var seen = [];
    linksIn(model, doc).forEach(function (l) {
      if (!/^https:\/\//i.test(l.target) || notDrawn(spec, sectionAt(doc, l.path), media, doc)) return;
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
      var why = emptyReason(spec, s, media, doc), part = s.type === 'video' ? 'video' : s.type === 'sponsors' ? 'which' : 'photos';
      if (why) add('check', 'empty:' + s.id, why, 'Home page › ' + sectionName(spec, s), { field: 'lib:' + s.id + '.' + part, path: ['sections', i, 'content', part] });
    });

    // Links: to a section that is not shown (check) or shown on one kind of screen only (good to know); and what the link
    // check found.
    var linkList = linksIn(model, doc).filter(function (l) { return !notDrawn(spec, sectionAt(doc, l.path), media, doc); });
    linkList.forEach(function (l, i) {
      if (l.target.charAt(0) !== '#') return;
      var o2 = showOf(doc, l.target);
      if (!o2) return;
      var name = sectionName(spec, o2.section);
      if (o2.show === 'none') add('check', 'hidden:' + i, 'A link goes to ' + name + ', which is hidden, so the link is not shown.', l.where, fixAt(l));
      else if (isLibrary(spec, o2.section) && emptyReason(spec, o2.section, media, doc)) add('check', 'hidden:' + i, 'A link goes to ' + name + ', which is not on the page, so the link is not shown.', l.where, fixAt(l));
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
        if (notDrawn(spec, sectionAt(doc, m.path), media, doc) || on[m.id] === m.need) return;
        add('check', 'media:' + C_ptr(m.path), (m.need === 'video' ? 'A video' : 'A picture') + ' this draft uses is not on the site. It will not show until it is shown in Photos and video.', m.where, fixAt(m));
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
    if (look.length) add('info', 'look', 'The home page, the gallery and the pay page all change. ' + look.map(function (x) { return x.label; }).join('; ') + '.', 'Look', { group: 'look' });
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
    var t = root.SCRULES.momentOf(iso || ''); // the shared rule (public/shared/rules.js, step 22)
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

  root.SCEDITTOOLS = {
    history: history, saver: saver, QUIET_MS: QUIET_MS, GAP_MS: GAP_MS, SOON_MS: SOON_MS, search: search, wrap: wrap,
    insertLink: insertLink, insertBreak: insertBreak, linksIn: linksIn, checkUrls: checkUrls, mediaIn: mediaIn,
    checklist: checklist, elsewhere: elsewhere
  };
  Object.keys(root.SCEDITTOOLS).forEach(function (k) { CORE[k] = root.SCEDITTOOLS[k]; });
})(typeof window !== 'undefined' ? window : globalThis);
