/* Editor Mode's one field (step 12): a field's label, where it shows and its box, by kind (text and labels with their
   count, placeholders, plurals, rich text with Bold, Gold highlight, Link and Line break and "As it will look",
   numbers, choices, the share picture's picker, lists with add, remove, up and down and drag), "Back to the
   original", and the validator's errors on their fields.

   Adds to the Editor's room (SCPORTAL.room('editor')): valueOf, fieldBlock, pairBlock, control, writeMsgs, loadMedia.
   Takes from it: nextId, handled, drawMain, cssEsc, change, toast, onFocusField, rememberBack, icon (editor.js). Shares: ed
   (editor.js), ui (editor.js).

   A classic script, one of Editor Mode's files: admin.js loads them, in the order of its EDITOR_FILES, the first time
   #editor opens, this one before editor.js. It sets window.SCEDITFIELDS to what it adds, so the loader can tell it
   ran. */
(function () {
  'use strict';
  var C = window.SCEDITCORE, L = window.SCEDITLAYOUT, A = window.SCADMIN, R = window.SCSITE && window.SCSITE.render;
  var D = window.SCDOM, S = window.SCPORTAL.room('editor');
  var $ = D.$, $all = D.$all, h = D.h;
  // From the other files, found in the room when called (a file may load after this one).
  var nextId = S.late('nextId'), handled = S.late('handled'), drawMain = S.late('drawMain'),
    cssEsc = S.late('cssEsc'), change = S.late('change'), toast = S.late('toast'),
    onFocusField = S.late('onFocusField'), rememberBack = S.late('rememberBack'), icon = S.late('icon');
  // Shared (see portal.js): this file's copy follows every S.share.
  var ed;
  S.watch('ed', function (v) { ed = v; });
  var ui;
  S.watch('ui', function (v) { ui = v; });

  // ---------------------------------------------------------------- one field
  function valueOf(f, path) { return C.getAt(ed.doc, path || f.path); }
  function defOf(f, path) { return C.getAt(ed.def, path || f.path); }

  function fieldBlock(f) {
    if (f.kind === 'list') return h('div', { class: 'ed-f ed-f-list', 'data-field': f.id }, [listControl(f, f.path)]);
    var id = nextId('ed-f');
    var where = h('p', { class: 'ed-where', id: id + '-w', text: f.place || '' });
    // a picker or a set of radio cards is a group: its name is a line, not a label (step 35: the banner's tones)
    var head = [f.kind === 'media' || tones(f) ? h('p', { class: 'ed-label', id: id + '-l', text: f.label }) : h('label', { for: id, text: f.label }), where];
    var body = control(f, f.path, id, f.label);
    return h('div', { class: 'ed-f', 'data-field': f.id }, head.concat(body));
  }

  // The .one and .other words, shown together as "With 1" and "With more than 1".
  function pairBlock(f) {
    var one = ed.model.fields[f.pair + '.one'], other = ed.model.fields[f.pair + '.other'];
    var id1 = nextId('ed-f'), id2 = nextId('ed-f');
    return h('fieldset', { class: 'ed-f ed-pair', 'data-field': one.id }, [
      h('legend', { text: other.label }),
      h('p', { class: 'ed-where', text: one.place || '' }),
      h('div', { class: 'ed-pair-one', 'data-field': one.id }, [h('label', { for: id1, text: 'With 1' })].concat(control(one, one.path, id1, 'With 1'))),
      h('div', { class: 'ed-pair-other', 'data-field': other.id }, [h('label', { for: id2, text: 'With more than 1' })].concat(control(other, other.path, id2, 'With more than 1')))
    ]);
  }

  // A field's checks as they stand in this document: links to its library sections (step 13), the banner's days.
  function chk(f, value, def) {
    var o = {};
    Object.keys(f).forEach(function (k) { o[k] = f[k]; });
    o.doc = ed.doc;
    if (f.id === '/nav/banner/ends') o.after = C.getAt(ed.doc, ['nav', 'banner', 'starts']) || null;
    return C.check(ed.spec, o, value, def);
  }

  // The box for a value at path, with its count, its placeholders, its checks and "Back to the original".
  function control(f, path, id, label) {
    var k = f.kind, key = C.ptr(path);
    var out = [], describe = [];
    var msgs = h('div', { class: 'ed-msgs', id: id + '-m', 'aria-live': 'polite' });
    describe.push(id + '-m');
    var input;
    if (k === 'text' || k === 'label' || k === 'rich') {
      var v = valueOf(f, path);
      var long = (f.max || 0) > 90 || k === 'rich';
      input = h(long ? 'textarea' : 'input', { id: id, 'data-k': key, class: 'lk-field ed-box' + (long ? ' long' : ''), maxlength: f.max || null,
        spellcheck: 'true', autocapitalize: 'sentences', rows: long ? Math.min(5, Math.max(2, Math.ceil((f.max || 80) / 70))) : null });
      if (!long) input.type = 'text';
      input.value = v == null ? '' : String(v);
      var count = f.max ? h('span', { class: 'ed-count', id: id + '-c' }) : null;
      if (count) describe.push(id + '-c');
      var rendered = k === 'rich' ? h('div', { class: 'ed-rendered', onclick: function (e) { if (e.target.closest('a')) e.preventDefault(); } }) : null;
      var tools = k === 'rich' ? richTools(f, input, path) : null;
      var help = [];
      if (f.help) help.push(h('p', { class: 'hint', text: f.help }));
      (f.vars || []).forEach(function (p) { help.push(h('p', { class: 'hint ed-var' }, [h('code', { class: 'lk-tag', text: '{' + p + '}' }), ' becomes ' + C.varText(p) + '.'])); });
      if (help.length) { var hid = id + '-h'; describe.push(hid); help = [h('div', { id: hid, class: 'ed-help' }, help)]; }
      input.addEventListener('input', function () {
        var val = input.value;
        if (!(k === 'rich' && f.lines) && val.indexOf('\n') >= 0) { val = val.replace(/\r?\n/g, ' '); input.value = val; }
        change(key, path, val, f);
        refresh();
      });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !(k === 'rich' && f.lines) && input.tagName === 'TEXTAREA') e.preventDefault(); });
      input.addEventListener('focus', function () { onFocusField(f, path); });
      input.addEventListener('blur', function () { ed.hist.close(); });
      var refresh = function () {
        var r = chk(f, input.value, defOf(f, path));
        if (count && r.count) { count.textContent = r.count.n + ' of ' + r.count.max; count.classList.toggle('near', r.count.near); }
        if (rendered) { rendered.innerHTML = R ? R.rich(input.value) : ''; }
        writeMsgs(msgs, r, key);
        input.setAttribute('aria-invalid', r.errors.length || serverErrors(key).length ? 'true' : 'false');
      };
      if (tools) out.push(tools);
      out.push(input);
      if (count) out.push(count);
      out = out.concat(help);
      if (rendered) out.push(h('div', { class: 'ed-look lk-well' }, [h('p', { class: 'ed-look-h', text: 'As it will look' }), rendered]));
      input.setAttribute('aria-describedby', [id + '-w'].concat(describe).join(' '));
      refresh();
    } else if (k === 'number') {
      var dollars = /dollars/.test(f.label);
      input = h('input', { id: id, 'data-k': key, class: 'lk-field ed-box num', type: 'number', inputmode: 'numeric', min: f.min, max: f.max, step: 1 });
      var nv = valueOf(f, path);
      input.value = nv == null ? '' : String(nv);
      input.addEventListener('input', function () {
        var t = input.value.trim(), n = t === '' ? null : Number(t);
        change(key, path, n === null || isNaN(n) ? null : n, f);
        writeMsgs(msgs, chk(f, n === null || isNaN(n) ? null : n), key);
      });
      input.addEventListener('focus', function () { onFocusField(f, path); });
      input.addEventListener('blur', function () { ed.hist.close(); });
      out.push(dollars ? h('div', { class: 'ed-money' }, [h('span', { 'aria-hidden': 'true', text: '$' }), input]) : input);
      out.push(h('p', { class: 'hint', text: 'From ' + f.min + ' to ' + f.max + (dollars ? ' dollars.' : '.') }));
      input.setAttribute('aria-describedby', id + '-m');
      writeMsgs(msgs, chk(f, nv), key);
    } else if (k === 'flag') {
      input = h('input', { id: id, 'data-k': key, type: 'checkbox', role: 'switch', class: 'lk-switch ed-switch' });
      input.checked = valueOf(f, path) === true;
      input.addEventListener('change', function () { change(key, path, input.checked, f); ed.hist.close(); });
      out.push(h('p', { class: 'hint', text: 'On: ' + (f.label || '').toLowerCase() + '.' }));
      out.unshift(input);
    } else if (k === 'choice' && tones(f)) {
      out.push(toneCards(f, path, id, key));
    } else if (k === 'choice') {
      input = h('select', { id: id, 'data-k': key, class: 'lk-field ed-box' }, (f.choices || []).map(function (c) {
        return h('option', { value: c, text: choiceLabel(f, c) });
      }));
      input.value = valueOf(f, path);
      input.addEventListener('change', function () { change(key, path, input.value, f); ed.hist.close(); });
      out.push(h('span', { class: 'lk-select ed-sel' }, [input]));
    } else if (L.handles(f)) {
      out = out.concat(L.control(f, path, id, key, msgs));
    } else if (k === 'target') {
      out = out.concat(targetControl(f, path, id, key, msgs));
    } else if (k === 'media') {
      out = out.concat(mediaControl(f, path));
    } else if (k === 'list') {
      return [listControl(f, path)];
    }
    out.push(msgs);
    if (k !== 'media' && !f.lib && !L.handles(f)) out.push(originalBox(f, path, key));
    return out;
  }

  // Step 35: the announcement banner's three tones as radio cards, each drawing its tone (the select it was before
  // had the same choices).
  function tones(f) { return f.kind === 'choice' && f.choiceSet === 'tone'; }
  function toneCards(f, path, id, key) {
    var cur = valueOf(f, path), name = nextId('ed-tone');
    return h('div', { class: 'ed-tones', role: 'radiogroup', 'aria-labelledby': id + '-l', 'aria-describedby': id + '-w' }, (f.choices || []).map(function (c) {
      var r = h('input', { type: 'radio', class: 'lk-radio', name: name, value: c, 'data-k': key + '#' + c });
      r.checked = c === cur;
      r.addEventListener('change', function () { if (r.checked) { change(key, path, c, f); ed.hist.close(); } });
      return h('label', { class: 'ed-tone lk-raised' }, [
        h('span', { class: 'ed-tone-n' }, [r, h('span', { text: choiceLabel(f, c) })]),
        h('span', { class: 'ed-tone-s t-' + c, 'aria-hidden': 'true' }, [h('b', { text: 'Aa' }), h('i')])
      ]);
    }));
  }

  function choiceLabel(f, c) {
    if (f.choiceSet || f.choiceWords) return C.choiceText(f, c);
    // A FAQ answer's tag: the words the page shows for it.
    var w = ed.doc.words && ed.doc.words['faq.src.' + c];
    return w || (c === '' ? '(none)' : c);
  }

  function serverErrors(key) {
    var out = [];
    Object.keys(ed.errors).forEach(function (id) { (ed.errors[id] || []).forEach(function (e) { if (e.key === key) out.push(e.message); }); });
    return out;
  }
  function writeMsgs(box, r, key) {
    box.textContent = '';
    var errs = r.errors.concat(serverErrors(key).filter(function (m) { return r.errors.indexOf(m) < 0; }));
    errs.forEach(function (e) { box.appendChild(h('p', { class: 'ed-err', text: e })); });
    (r.notes || []).forEach(function (n) { box.appendChild(h('p', { class: 'ed-note', text: n })); });
  }

  // "Back to the original": shows the default document's value first, then puts it back.
  function originalBox(f, path, key) {
    var orig = defOf(f, path);
    var wrapEl = h('div', { class: 'ed-orig' });
    function draw() {
      wrapEl.textContent = '';
      if (orig === undefined || C.same(orig, valueOf(f, path))) return;
      var shown = h('div', { class: 'ed-orig-box lk-well', hidden: true }, [
        h('p', null, [h('b', { text: 'The original: ' }), C.shown(f, orig)]),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Put the original back', onclick: function () {
          change(key, path, C.clone(orig), f);
          ed.hist.close();
          drawMain();
        } })
      ]);
      var btn = h('button', { type: 'button', class: 'lk-btn lk-cut lk-32 ed-orig-btn', 'aria-expanded': 'false', text: 'Back to the original', onclick: function () {
        shown.hidden = !shown.hidden;
        btn.setAttribute('aria-expanded', shown.hidden ? 'false' : 'true');
      } });
      wrapEl.appendChild(btn);
      wrapEl.appendChild(shown);
    }
    draw();
    wrapEl._draw = draw;
    return wrapEl;
  }

  // ---- rich text: Bold, Gold highlight, Link and Line break, and the link picker
  function richTools(f, input, path) {
    var key = C.ptr(path);
    function apply(r) {
      input.value = r.value;
      input.focus();
      try { input.setSelectionRange(r.start, r.end); } catch (e) { /* ignore */ }
      ed.hist.close();
      change(key, path, r.value, f);
      ed.hist.close();
      input.dispatchEvent(new Event('input'));
    }
    // Step 35: the link picker is the kit's sheet, under the bar: a glass frame round an opaque body.
    var pickBody = h('div', { class: 'lk-sheet-body' });
    var picker = h('div', { class: 'ed-link-pick lk-sheet', hidden: true }, [pickBody]);
    var bar = h('div', { class: 'ed-tools lk-seg', role: 'toolbar', 'aria-label': 'Marks for ' + f.label }, [
      h('button', { type: 'button', text: 'Bold', onclick: function () { apply(C.wrap(input.value, input.selectionStart, input.selectionEnd, '**', 'bold words')); } }),
      f.marks && f.marks.indexOf('g') < 0 ? null : h('button', { type: 'button', text: 'Gold highlight', onclick: function () { apply(C.wrap(input.value, input.selectionStart, input.selectionEnd, '==', 'gold words')); } }),
      h('button', { type: 'button', text: 'Link', 'aria-expanded': 'false', onclick: function (e) {
        var b = e.currentTarget;
        if (!picker.hidden) { picker.hidden = true; b.setAttribute('aria-expanded', 'false'); return; }
        drawPicker(pickBody, input, function (target, text) {
          picker.hidden = true; b.setAttribute('aria-expanded', 'false');
          apply(C.insertLink(input.value, input.selectionStart, input.selectionEnd, text, target));
        });
        picker.hidden = false; b.setAttribute('aria-expanded', 'true');
      } }),
      f.lines ? h('button', { type: 'button', text: 'Line break', onclick: function () { apply(C.insertBreak(input.value, input.selectionStart, input.selectionEnd)); } }) : null
    ]);
    return h('div', { class: 'ed-rich' }, [bar, picker]);
  }

  function drawPicker(box, input, done) {
    box.textContent = '';
    var sel = { start: input.selectionStart, end: input.selectionEnd };
    var id = nextId('ed-lp');
    var targets = C.targets(ed.spec, false, ed.doc);
    var choose = h('select', { id: id + '-t', class: 'lk-field' }, [h('option', { value: '', text: 'Choose…' })]
      .concat([h('optgroup', { label: 'A section of the home page' }, targets.filter(function (t) { return t.kind === 'section'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
        h('optgroup', { label: 'One of the site\'s pages' }, targets.filter(function (t) { return t.kind === 'page'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
        h('option', { value: 'https', text: 'An address on the web (https://)' })]));
    var url = h('input', { id: id + '-u', class: 'lk-field', type: 'url', inputmode: 'url', autocapitalize: 'none', spellcheck: 'false', placeholder: 'https://', hidden: true });
    var urlLabel = h('label', { for: id + '-u', text: 'The address', hidden: true });
    var why = h('p', { class: 'ed-err', role: 'alert', hidden: true });
    var hidden = h('p', { class: 'ed-note', hidden: true });
    var go = h('button', { type: 'button', class: 'lk-btn lk-ink lk-40', text: 'Add the link', disabled: true });
    function target() { return choose.value === 'https' ? url.value.trim() : choose.value; }
    function check() {
      var isUrl = choose.value === 'https';
      url.hidden = !isUrl; urlLabel.hidden = !isUrl;
      var t = target(), problem = t ? C.checkTarget(ed.spec, t, false, ed.doc) : null;
      why.hidden = !problem || (isUrl && !url.value.trim());
      why.textContent = problem || '';
      go.disabled = !t || !!problem;
      var hn = t && !problem ? C.hiddenNote(ed.spec, ed.doc, t) : null;
      hidden.hidden = !hn; hidden.textContent = hn || '';
    }
    choose.addEventListener('change', function () { check(); if (choose.value === 'https') url.focus(); });
    url.addEventListener('input', check);
    go.addEventListener('click', function () {
      var t = target();
      if (!t || C.checkTarget(ed.spec, t, false, ed.doc)) return;
      try { input.setSelectionRange(sel.start, sel.end); } catch (e) { /* ignore */ }
      var label = '';
      targets.forEach(function (x) { if (x.value === t) label = x.label; });
      done(t, label || t);
    });
    box.appendChild(h('div', { class: 'fld' }, [h('label', { for: id + '-t', text: 'The link goes to' }), h('span', { class: 'lk-select' }, [choose])]));
    box.appendChild(h('div', { class: 'fld' }, [urlLabel, url]));
    box.appendChild(why);
    box.appendChild(hidden);
    box.appendChild(h('p', { class: 'hint', text: 'Select the words to link first, or the link takes the place\'s name.' }));
    box.appendChild(go);
    check();
    choose.focus();
  }

  // ---- a link's target in the header and footer lists
  function targetControl(f, path, id, key, msgs) {
    var targets = C.targets(ed.spec, !f.lib, ed.doc, f.signup), v = valueOf(f, path) || '';
    var note = h('p', { class: 'ed-note', hidden: true });
    function noteFor(t) { var hn = C.hiddenNote(ed.spec, ed.doc, t); note.hidden = !hn; note.textContent = hn || ''; }
    var known = targets.some(function (t) { return t.value === v; });
    var sel = h('select', { id: id, 'data-k': key, class: 'lk-field ed-box' }, [
      h('optgroup', { label: 'A section of the home page' }, targets.filter(function (t) { return t.kind === 'section'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
      h('optgroup', { label: 'One of the site\'s pages' }, targets.filter(function (t) { return t.kind === 'page'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
      h('optgroup', { label: 'A window' }, targets.filter(function (t) { return t.kind === 'window'; }).map(function (t) { return h('option', { value: t.value, text: t.label }); })),
      h('option', { value: 'https', text: 'An address on the web (https://)' })
    ]);
    sel.value = known ? v : 'https';
    var url = h('input', { id: id + '-u', 'data-k': key + '#url', class: 'lk-field ed-box', type: 'url', inputmode: 'url', autocapitalize: 'none', spellcheck: 'false', placeholder: 'https://', hidden: known });
    var urlLabel = h('label', { for: id + '-u', text: 'The address', hidden: known });
    url.value = known ? '' : v;
    function put() {
      var t = sel.value === 'https' ? url.value.trim() : sel.value;
      url.hidden = sel.value !== 'https'; urlLabel.hidden = url.hidden;
      change(key, path, t, f);
      writeMsgs(msgs, chk(f, t), key);
      noteFor(t);
    }
    sel.addEventListener('change', function () { put(); ed.hist.close(); if (sel.value === 'https') url.focus(); });
    url.addEventListener('input', put);
    url.addEventListener('blur', function () { ed.hist.close(); });
    writeMsgs(msgs, chk(f, v), key);
    noteFor(v);
    return [h('span', { class: 'lk-select ed-sel' }, [sel]), urlLabel, url, note];
  }

  // ---- the share picture: a picker of ready photos, None, and Upload a new one
  function mediaControl(f, path) {
    var box = h('div', { class: 'ed-pick', role: 'radiogroup', 'aria-label': f.label });
    var cur = valueOf(f, path) || null;
    if (!ed.media && !ed.mediaLoading) loadMedia();
    var name = nextId('ed-share');
    function option(value, kids) {
      var r = h('input', { type: 'radio', name: name, value: value || '', 'data-k': C.ptr(path) + '#' + (value || 'none') });
      r.checked = (value || null) === cur;
      r.addEventListener('change', function () { change(C.ptr(path), path, value || null, f); ed.hist.close(); drawMain(); });
      return h('label', { class: 'ed-pick-o' + (r.checked ? ' on' : '') }, [r, h('span', { class: 'ed-pick-ck', 'aria-hidden': 'true' }, [icon('tick')])].concat(kids));
    }
    box.appendChild(option(null, [h('span', { class: 'ed-pick-none lk-well', text: 'None' })]));
    if (!ed.media) box.appendChild(h('p', { class: 'hint', text: ed.mediaLoading ? 'Loading the photos…' : 'The photos could not be loaded.' }));
    else {
      var photos = ed.media.photos || [];
      if (cur && !photos.some(function (p) { return p.id === cur; })) box.appendChild(h('p', { class: 'ed-note', text: 'The chosen photo is no longer on the site, so no picture shows. Choose another, or None.' }));
      photos.forEach(function (p) {
        box.appendChild(option(p.id, [h('span', { class: 'ed-pick-m lk-media' }, [p.thumb_url ? D.photo(p, 'picker', { alt: p.alt || '', width: 96, height: 72, loading: 'lazy' }) : null]),
          h('span', { text: p.caption || p.alt || 'A photo' + (p.event_name ? ' from ' + p.event_name : '') })]));
      });
      if (!photos.length) box.appendChild(h('p', { class: 'hint', text: 'No photos are on the site yet.' }));
    }
    return [box, h('p', { class: 'ed-up' }, [h('a', { href: '#media/upload', class: 'lk-btn lk-clear lk-32', text: 'Upload a new one', onclick: function () { rememberBack(); } })]),
      h('p', { class: 'hint', text: 'Only a photo that is on the site can be the share picture. The share picture is part of the draft.' })];
  }

  function loadMedia() {
    ed.mediaLoading = true;
    A.siteMedia().then(function (res) {
      ed.mediaLoading = false;
      if (res.ok && res.data) ed.media = res.data;
      else if (!handled(res)) ed.media = null;
      if (ed.view === 'arrange' || (ed.view === 'group' && (ed.group === 'media' || ed.group === 'sharing' || ed.group === 'list-sponsors' || /^lib-/.test(ed.group)))) drawMain();
    });
  }

  // ---- lists: add, remove (with Undo), move up and down, drag on a computer
  function listControl(f, path) {
    var list = valueOf(f, path) || [];
    var key = C.ptr(path);
    var noun = (C.nouns[f.noun] || ['item', 'items']);
    var box = h('div', { class: 'ed-list', 'data-k': key });
    box.appendChild(h('h3', { class: 'ed-list-h', text: f.label }));
    if (f.place) box.appendChild(h('p', { class: 'ed-where', text: f.place }));
    var items = h('ol', { class: 'ed-items' });
    var nk = C.nameKey(f.item);
    list.forEach(function (it, i) {
      var ipath = path.concat([i]);
      var ikey = C.ptr(ipath);
      var openNow = !!ed.open[key + ':' + (it && it.id)];
      var nameText = (it && nk && it[nk]) ? String(it[nk]) : 'New ' + noun[0];
      var bodyId = nextId('ed-it');
      var toggle = h('button', { type: 'button', class: 'ed-item-t', 'aria-expanded': openNow ? 'true' : 'false', 'aria-controls': bodyId, 'data-k': ikey + '#open',
        onclick: function () { ed.open[key + ':' + it.id] = !openNow; drawMain(); } }, [h('span', { text: nameText })]);
      var acts = h('span', { class: 'ed-item-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Up', 'data-k': ikey + '#up', 'data-say': 'Move {name} up', disabled: i === 0, 'aria-label': 'Move ' + nameText + ' up', onclick: function () { moveItem(f, path, i, i - 1); } }),
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Down', 'data-k': ikey + '#down', 'data-say': 'Move {name} down', disabled: i === list.length - 1, 'aria-label': 'Move ' + nameText + ' down', onclick: function () { moveItem(f, path, i, i + 1); } }),
        h('button', { type: 'button', class: 'lk-btn lk-cut lk-32', text: 'Remove', 'data-say': 'Remove {name}', 'aria-label': 'Remove ' + nameText, onclick: function () {
          var now = (valueOf(f, path) || [])[i];
          removeItem(f, path, i, (now && nk && now[nk]) || nameText, noun[0]);
        } })
      ]);
      var fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
      var li = h('li', { class: 'ed-item' + (openNow ? ' open' : ''), 'data-item': it && it.id }, [h('div', { class: 'ed-item-h' }, [
        fine ? h('span', { class: 'ed-grip', 'aria-hidden': 'true' }, [icon('grip')]) : null, toggle, acts])]);
      if (fine) dragItem(li, f, path, i);
      if (openNow) {
        var body = h('div', { class: 'ed-item-b', id: bodyId });
        Object.keys(f.item).forEach(function (k) {
          var x = f.item[k];
          if (k === 'id') return;
          var sub = { id: f.id, kind: x.kind, label: x.label, max: x.max, min: x.min, empty: !!x.empty, vars: x.vars || [], choices: x.choices || null,
            item: x.item, noun: f.noun + '.' + k, place: null, lines: !!x.lines, optional: x.optional, help: x.help || '', need: x.need || null, https: !!x.https,
            choiceSet: f.noun === 'fixes' && k === 'area' ? 'area' : null, choiceWords: x.labels || null };
          var fpath = ipath.concat([k]);
          if (x.kind === 'list') { body.appendChild(listControl(sub, fpath)); return; }
          var fid = nextId('ed-f');
          var nameHook = k === nk;
          var block = h('div', { class: 'ed-f ed-sub-f', 'data-field': f.id, 'data-path': C.ptr(fpath) }, [x.kind === 'media' ? h('p', { class: 'ed-sub-l', text: x.label }) : h('label', { for: fid, text: x.label })].concat(control(sub, fpath, fid, x.label)));
          if (nameHook) block.addEventListener('input', function () { renameItem(f, path, i, k, li, noun[0]); });
          body.appendChild(block);
        });
        if (f.noun === 'sponsors') body.appendChild(L.sponsorShows(ipath));
        li.appendChild(body);
      }
      items.appendChild(li);
    });
    box.appendChild(items);
    if (!list.length) box.appendChild(h('p', { class: 'hint', text: 'Nothing in this list yet.' }));
    var full = f.max && list.length >= f.max;
    box.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40 ed-add', 'data-k': key + '#add', disabled: full, text: 'Add ' + (/^[aeiou]/.test(noun[0]) ? 'an ' : 'a ') + noun[0],
      onclick: function () { addItem(f, path); } }));
    if (full) box.appendChild(h('p', { class: 'hint', text: 'This list holds at most ' + f.max + '.' }));
    return box;
  }

  function takenIds(list) { return (list || []).map(function (x) { return x && x.id; }).filter(Boolean); }
  function addItem(f, path) {
    var list = (valueOf(f, path) || []).slice();
    var it = C.newItem(f.item, takenIds(list));
    list.push(it);
    var key = C.ptr(path);
    ed.fresh[key + ':' + it.id] = true;
    ed.open[key + ':' + it.id] = true;
    ed.hist.close();
    change(key, path, list, f);
    ed.hist.close();
    var nk = C.nameKey(f.item);
    ed.pendingFocus = nk ? { id: f.id, path: path.concat([list.length - 1, nk]) } : null;
    drawMain();
  }
  // As an item's name is typed, its title and its buttons' names follow. A new item's id follows its name too, until
  // the first save; after that it never changes.
  function renameItem(f, path, i, nameKey, li, noun) {
    var key = C.ptr(path);
    var list = valueOf(f, path) || [];
    var it = list[i];
    if (!it) return;
    var name = it[nameKey] ? String(it[nameKey]) : 'New ' + noun;
    var title = $('.ed-item-t span', li);
    if (title) title.textContent = name;
    $all('[data-say]', $('.ed-item-acts', li)).forEach(function (b) { b.setAttribute('aria-label', b.getAttribute('data-say').replace('{name}', name)); });
    if (!ed.fresh[key + ':' + it.id]) return;
    var others = takenIds(list.filter(function (x, j) { return j !== i; }));
    var next = C.idFrom(it[nameKey], others);
    if (next === it.id) return;
    delete ed.fresh[key + ':' + it.id];
    var wasOpen = ed.open[key + ':' + it.id];
    delete ed.open[key + ':' + it.id];
    it.id = next;
    ed.fresh[key + ':' + next] = true;
    if (wasOpen) ed.open[key + ':' + next] = true;
    li.setAttribute('data-item', next);
  }
  function moveItem(f, path, from, to) {
    var list = valueOf(f, path) || [];
    if (to < 0 || to >= list.length) return;
    ed.hist.close();
    change(C.ptr(path), path, C.move(list, from, to), f);
    ed.hist.close();
    var k = C.ptr(path.concat([to])) + (to < from ? '#up' : '#down');
    drawMain();
    var b = $('[data-k="' + cssEsc(k) + '"]', ui.main);
    if (b && !b.disabled) b.focus(); else { var t = $('[data-k="' + cssEsc(C.ptr(path.concat([to])) + '#open') + '"]', ui.main); if (t) t.focus(); }
    toast(to < from ? 'Moved up.' : 'Moved down.', false);
  }
  function removeItem(f, path, i, nameText, noun) {
    var list = (valueOf(f, path) || []).slice();
    list.splice(i, 1);
    ed.hist.close();
    change(C.ptr(path), path, list, f);
    ed.hist.close();
    drawMain();
    toast(noun.charAt(0).toUpperCase() + noun.slice(1) + ' removed: ' + nameText + '.', true);
  }
  function dragItem(li, f, path, i) {
    var head = $('.ed-item-h', li);
    head.setAttribute('draggable', 'true');
    head.addEventListener('dragstart', function (e) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', C.ptr(path) + '|' + i); li.classList.add('drag'); });
    head.addEventListener('dragend', function () { li.classList.remove('drag'); });
    li.addEventListener('dragover', function (e) { e.preventDefault(); li.classList.add('over'); });
    li.addEventListener('dragleave', function () { li.classList.remove('over'); });
    li.addEventListener('drop', function (e) {
      e.preventDefault();
      li.classList.remove('over');
      var d = String(e.dataTransfer.getData('text/plain')).split('|');
      if (d[0] !== C.ptr(path)) return;
      var from = Number(d[1]);
      if (from !== i) moveItem(f, path, from, i);
    });
  }

  window.SCEDITFIELDS = S.add({ valueOf: valueOf, fieldBlock: fieldBlock, pairBlock: pairBlock, control: control,
    writeMsgs: writeMsgs, loadMedia: loadMedia });
})();
