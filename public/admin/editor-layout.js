/* SCEDITLAYOUT: Editor Mode's home page arrangement (step 13), drawn into the Editor's middle pane by editor.js.
   A classic script: load it after editor-core.js and before editor.js. No calls of its own: editor.js hands it an api
   (init) with the state and the change functions, and the element maker is SCDOM's (dom.js, step 18); the pure parts
   are in editor-core.js.

   - "Arrange the home page" (#editor/arrange): one row per section with Show, Layout, Move up and down, drag on a
     computer, and for library sections Edit, Duplicate and Delete (Undo in the toast). "Add a section here" between
     rows opens the library picker. Phones (under 768 px) get Show only. Every move is said in the toast (a status, so screen readers hear it).
   - The library sections' own fields: a photo or video picker, a list of photos, an https address.
   - The announcement banner's status line, and the search and shared-link previews in Sharing and search.
   - The Look group (#editor/look, step 14; from step 28 the colour sets): the four colour sets as cards in one radio
     group, Colours (name, line, five swatches, "Live" on the published one), and the three switches. Each change is saved a second after the last one,
     like an arrangement change, and the preview reloads in it. */
(function () {
  'use strict';

  var C = window.SCEDITCORE;
  var api = null;          // from editor.js: see init
  var selected = null;     // the row a tap in the preview chose
  var confirmDelete = null; // the id of a section waiting for its second tap (it has links)
  var TABLET = '(min-width: 768px)';

  var h = window.SCDOM.h, picture = window.SCDOM.photo;
  function ed() { return api.ed(); }
  function spec() { return ed().spec; }
  function tablet() { return window.matchMedia ? window.matchMedia(TABLET).matches : true; }
  function today() { return window.SCRULES.venueToday(); }

  function init(a) { api = a; }

  // ---------------------------------------------------------------- Arrange the home page
  // Said once, in the Editor's toast (a status: screen readers hear it), never twice.
  function say(text) { api.toast(text, false); }

  function drawArrange(main) {
    var S = spec(), doc = ed().doc, list = doc.sections || [];
    var full = tablet();
    var kids = [api.backToOutline(), api.groupTitle ? api.groupTitle('Arrange the home page', 'arrange') : h('h2', { class: 'ed-group-h', text: 'Arrange the home page' })];
    kids.push(h('p', { class: 'hint', text: full ? 'Choose where each section shows, its layout and its place. Changes save a second after the last one, and the preview follows.'
      : 'Choose where each section shows. Changes save a second after the last one.' }));
    if (!full) kids.push(h('p', { class: 'ed-arr-phone ed-panel-note lk-tip-line' }, [api.icon('info'), h('span', { text: 'Reorder, layouts and new sections are on a tablet or computer.' })]));
    var ol = h('ol', { class: 'ed-arr', 'aria-label': 'The home page\'s sections, top to bottom' });
    // Each section is one item of the list; "Add a section here" sits under its box, adding below it.
    list.forEach(function (s, i) { ol.appendChild(row(s, i, full)); });
    kids.push(ol);
    kids.push(h('p', { class: 'hint ed-show-note', text: S.show_note + ' Hidden on one kind of screen, a section is still on the page and the screen hides it; hidden everywhere, it is not drawn at all. Links to a section go with it.' }));
    kids.forEach(function (k) { if (k) main.appendChild(k); });
    if (selected) {
      var on = main.querySelector('[data-sec="' + selected + '"]');
      if (on) { on.classList.add('on'); on.scrollIntoView({ block: 'center' }); }
    }
  }

  function addHere(i) {
    var S = spec(), doc = ed().doc;
    var lib = (doc.sections || []).filter(function (s) { return C.isLibrary(S, s); }).length;
    var full = lib >= (S.library_max || 20) || (doc.sections || []).length >= (S.sections_max || 30);
    return h('div', { class: 'ed-arr-add' }, [
      h('button', { type: 'button', class: 'ed-arr-add-b lk-dash', disabled: full || null, text: 'Add a section here',
        'aria-label': 'Add a section here, below ' + C.sectionName(S, doc.sections[i - 1]),
        onclick: function () { openPicker(i); } }),
      full ? h('span', { class: 'hint', text: ' The page holds as many sections as it can.' }) : null
    ]);
  }

  function row(s, i, full) {
    var S = spec(), doc = ed().doc, n = (doc.sections || []).length;
    var name = C.sectionName(S, s), lib = C.isLibrary(S, s), hero = i === 0;
    var id = api.nextId('ed-arr');
    var bits = [h('div', { class: 'ed-arr-h' }, [
      h('h3', { id: id + '-n', text: name }),
      lib ? h('span', { class: 'ed-arr-type', text: C.typeLabel(S, s) }) : null
    ])];
    if (hero) bits.push(h('p', { class: 'hint', text: 'The top always comes first: it carries the next date and Register.' }));
    var ctrls = h('div', { class: 'ed-arr-c' });
    if (!hero) {
      var show = h('select', { id: id + '-s', class: 'lk-field ed-box', 'aria-describedby': id + '-n' }, (S.show || []).map(function (v) {
        return h('option', { value: v, text: (S.show_labels || {})[v] || v });
      }));
      show.value = s.show || 'all';
      show.addEventListener('change', function () { setShow(i, show.value); });
      ctrls.appendChild(h('div', { class: 'fld' }, [h('label', { for: id + '-s', text: 'Show' }), h('span', { class: 'lk-select' }, [show])]));
    }
    var layouts = C.layoutsOf(S, s.type);
    if (full && layouts.length > 1) {
      var lay = h('select', { id: id + '-l', class: 'lk-field ed-box', 'aria-describedby': id + '-n' }, layouts.map(function (l) { return h('option', { value: l.id, text: l.label }); }));
      lay.value = s.layout || layouts[0].id;
      lay.addEventListener('change', function () { setLayout(i, lay.value); });
      ctrls.appendChild(h('div', { class: 'fld' }, [h('label', { for: id + '-l', text: 'Layout' }), h('span', { class: 'lk-select' }, [lay])]));
    }
    if (ctrls.firstChild) bits.push(ctrls);
    var acts = h('div', { class: 'ed-arr-a' });
    if (full && !hero) {
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Move up', 'aria-label': 'Move up: ' + name, disabled: i <= 1 || null, onclick: function () { move(i, i - 1); } }));
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Move down', 'aria-label': 'Move down: ' + name, disabled: i >= n - 1 || null, onclick: function () { move(i, i + 1); } }));
    }
    if (lib) {
      acts.appendChild(h('a', { href: '#editor/lib-' + s.id, class: 'lk-btn lk-ledge lk-32', text: 'Edit', 'aria-label': 'Edit: ' + name }));
      if (full) acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Duplicate', 'aria-label': 'Duplicate: ' + name, onclick: function () { duplicate(i); } }));
      if (full) acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Delete', 'aria-label': 'Delete: ' + name, onclick: function () { remove(i); } }));
    } else {
      var g = ed().model.byGroup['section-' + s.type];
      if (g) acts.appendChild(h('a', { href: '#editor/' + g.id, class: 'lk-btn lk-ledge lk-32', text: 'Its words', 'aria-label': 'Its words: ' + name }));
    }
    if (acts.firstChild) bits.push(acts);
    if (lib && confirmDelete === s.id) bits.push(deleteConfirm(i, s));
    var why = C.emptyReason(S, s, ed().media, ed().doc);
    if (why) bits.push(h('p', { class: 'ed-note lk-note', text: why }));
    if (lib && !ed().media && !ed().mediaLoading) api.loadMedia();
    var box = h('div', { class: 'ed-arr-row lk-panel' + (s.show === 'none' ? ' off' : ''), 'data-sec': s.id }, bits);
    if (full && !hero) drag(box, i);
    return h('li', { class: 'ed-arr-item', 'aria-labelledby': id + '-n' }, [box, full ? addHere(i + 1) : null]);
  }

  // Drag and drop on a computer; Move up and Move down are the keyboard's way, and say where it went.
  var dragFrom = -1;
  function drag(li, i) {
    li.setAttribute('draggable', 'true');
    li.addEventListener('dragstart', function (e) {
      if (e.target.closest && e.target.closest('select, button, a, input')) { e.preventDefault(); return; }
      dragFrom = i; li.classList.add('dragging');
      try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); } catch (x) { /* old browsers */ }
    });
    li.addEventListener('dragend', function () { li.classList.remove('dragging'); dragFrom = -1; });
    li.addEventListener('dragover', function (e) { if (dragFrom > 0) { e.preventDefault(); li.classList.add('over'); } });
    li.addEventListener('dragleave', function () { li.classList.remove('over'); });
    li.addEventListener('drop', function (e) {
      e.preventDefault(); li.classList.remove('over');
      if (dragFrom > 0 && dragFrom !== i) move(dragFrom, Math.max(1, i));
      dragFrom = -1;
    });
  }

  function apply(doc, said, focusId) {
    api.structural(doc, said); // the toast says it
    if (focusId) {
      selected = focusId;
      var el = document.querySelector('[data-sec="' + focusId + '"] button:not([disabled]), [data-sec="' + focusId + '"] select');
      if (el) el.focus({ preventScroll: false });
    }
  }
  function move(from, to) {
    var r = C.moveSection(spec(), ed().doc, from, to);
    if (!r) return;
    var id = r.doc.sections[to].id;
    apply(r.doc, r.said, id);
    // keep the focus on the same button where it can
    var btn = document.querySelector('[data-sec="' + id + '"] button[aria-label^="' + (to < from ? 'Move up: ' : 'Move down: ') + '"]');
    if (btn && !btn.disabled) btn.focus();
  }
  function setShow(i, value) {
    var d = C.clone(ed().doc);
    d.sections[i].show = value;
    var s = d.sections[i];
    apply(d, C.sectionName(spec(), s) + ': ' + ((spec().show_labels || {})[value] || value), s.id);
  }
  function setLayout(i, value) {
    var d = C.clone(ed().doc);
    d.sections[i].layout = value;
    apply(d, 'Layout of ' + C.sectionName(spec(), d.sections[i]) + ' changed', d.sections[i].id);
  }
  function duplicate(i) {
    var r = C.duplicateSection(spec(), ed().doc, i);
    if (!r) { api.toast('The page holds as many sections as it can.', false); return; }
    apply(r.doc, 'Duplicated: the copy is below it', r.id);
  }
  function remove(i) {
    var s = ed().doc.sections[i];
    var links = C.linksTo(spec(), ed().doc, s.id);
    if (links.length && confirmDelete !== s.id) { confirmDelete = s.id; api.redraw(); focusIn(s.id, '.ed-arr-del button'); return; }
    confirmDelete = null;
    var r = C.deleteSection(spec(), ed().doc, i);
    if (!r) return;
    var name = C.sectionName(spec(), s);
    api.structural(r.doc, null);
    var text = 'Deleted ' + name + (r.links.length ? ', and ' + (r.links.length === 1 ? 'the link' : 'the ' + r.links.length + ' links') + ' to it' : '') + '.';
    api.toast(text, true);
  }
  function deleteConfirm(i, s) {
    var links = C.linksTo(spec(), ed().doc, s.id);
    return h('div', { class: 'ed-arr-del', role: 'group', 'aria-label': 'Delete ' + C.sectionName(spec(), s) }, [
      h('p', { text: (links.length === 1 ? '1 link points' : links.length + ' links point') + ' to this section: ' + links.map(function (l) { return l.where; }).join(', ') + '. Deleting the section deletes them too (links in words keep their words).' }),
      h('div', { class: 'ed-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Keep it', onclick: function () { confirmDelete = null; api.redraw(); } }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: links.length === 1 ? 'Delete it and its link' : 'Delete it and its links', onclick: function () { remove(i); } })
      ])
    ]);
  }
  function focusIn(id, sel) {
    var el = document.querySelector('[data-sec="' + id + '"] ' + sel);
    if (el) el.focus();
  }

  // A tap on a section in the preview selects its row.
  function select(id) {
    selected = id;
    var all = document.querySelectorAll('.ed-arr-row');
    for (var i = 0; i < all.length; i++) all[i].classList.toggle('on', all[i].getAttribute('data-sec') === id);
    var on = document.querySelector('.ed-arr-row[data-sec="' + String(id).replace(/[^a-z0-9-]/g, '') + '"]');
    if (on) { on.scrollIntoView({ block: 'center' }); var f = on.querySelector('select, button'); if (f) f.focus({ preventScroll: true }); }
  }

  // ---------------------------------------------------------------- the library picker
  // Small drawings of each type, in the Start Line colours (currentColor and the page's tokens only).
  var DRAW = {
    text: '<rect x="8" y="10" width="40" height="5"/><rect x="8" y="20" width="64" height="3"/><rect x="8" y="27" width="60" height="3"/><rect x="8" y="34" width="52" height="3"/>',
    text_image: '<rect x="8" y="12" width="30" height="5"/><rect x="8" y="22" width="32" height="3"/><rect x="8" y="29" width="28" height="3"/><rect x="46" y="10" width="26" height="30" class="f"/>',
    photos: '<rect x="8" y="12" width="20" height="24" class="f"/><rect x="30" y="12" width="20" height="24" class="f"/><rect x="52" y="12" width="20" height="24" class="f"/>',
    video: '<rect x="8" y="8" width="64" height="34" class="f"/><path d="M36 18l10 7-10 7z" class="k"/>',
    cta: '<rect x="4" y="10" width="72" height="30" class="g"/><rect x="12" y="17" width="34" height="5" class="k"/><rect x="12" y="28" width="16" height="6" class="k"/>',
    sponsors: '<rect x="8" y="16" width="14" height="16" class="w"/><rect x="25" y="16" width="14" height="16" class="w"/><rect x="42" y="16" width="14" height="16" class="w"/><rect x="59" y="16" width="14" height="16" class="w"/>',
    quote: '<path d="M10 14h8v8h-4l-4 6zM22 14h8v8h-4l-4 6z" class="g"/><rect x="34" y="16" width="38" height="4"/><rect x="34" y="24" width="30" height="4"/><rect x="34" y="34" width="20" height="3"/>',
    numbers: '<rect x="8" y="14" width="14" height="10"/><rect x="28" y="14" width="14" height="10"/><rect x="48" y="14" width="14" height="10"/><rect x="8" y="28" width="12" height="3"/><rect x="28" y="28" width="12" height="3"/><rect x="48" y="28" width="12" height="3"/>'
  };
  function drawing(type) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 80 50');
    svg.setAttribute('class', 'ed-lib-draw');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.innerHTML = DRAW[type] || '';
    return svg;
  }
  function openPicker(at) {
    var S = spec(), doc = ed().doc;
    // Step 35: the kit's sheet: the title on its glass chrome, the cards on an opaque body
    var dlg = h('dialog', { class: 'ed-lib-pick lk-sheet', 'aria-labelledby': 'ed-lib-h' });
    var types = S.library_types || Object.keys(S.library || {});
    var body = h('div', { class: 'ed-sheet-b lk-sheet-body' });
    dlg.appendChild(h('div', { class: 'ed-sheet-h' }, [h('h2', { id: 'ed-lib-h', text: 'Add a section' })]));
    dlg.appendChild(body);
    body.appendChild(h('p', { class: 'hint', text: 'It goes below ' + C.sectionName(S, doc.sections[at - 1]) + '. You can move it afterwards.' }));
    var grid = h('ul', { class: 'ed-lib-grid' });
    types.forEach(function (t) {
      var L = S.library[t];
      var b = h('button', { type: 'button', class: 'ed-lib-o lk-raised', onclick: function () { dlg.close(); add(t, at); } }, [
        h('span', { class: 'ed-lib-w lk-well' }, [drawing(t)]), h('b', { text: L.label }), h('span', { class: 'hint', text: L.description })
      ]);
      grid.appendChild(h('li', null, [b]));
    });
    body.appendChild(grid);
    body.appendChild(h('div', { class: 'ed-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Cancel', onclick: function () { dlg.close(); } })]));
    dlg.addEventListener('close', function () { if (dlg.parentNode) dlg.parentNode.removeChild(dlg); });
    document.body.appendChild(dlg);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    var first = dlg.querySelector('.ed-lib-o');
    if (first) first.focus();
  }
  function add(type, at) {
    var r = C.addSection(spec(), ed().doc, type, at);
    if (!r) { api.toast('The page holds as many sections as it can.', false); return; }
    api.structural(r.doc, null);
    selected = r.id;
    api.toast('Added ' + spec().library[type].label + ' below ' + C.sectionName(spec(), r.doc.sections[r.index - 1]) + '. Write its words here.', false);
    location.hash = '#editor/lib-' + r.id;
  }

  // ---------------------------------------------------------------- a library section's own group
  function groupExtras(g) {
    var S = spec(), s = C.sectionById(ed().doc, g.section);
    if (!s) return [];
    var out = [h('p', { class: 'ed-links' }, [h('a', { href: '#editor/arrange', text: 'Arrange the home page' }), ' · ' + C.typeLabel(S, s)
      + ' · ' + ((S.show_labels || {})[s.show] || s.show)])];
    var why = C.emptyReason(S, s, ed().media, ed().doc);
    if (why) out.push(h('p', { class: 'ed-note lk-note', text: why }));
    if (s.type === 'sponsors') out.push(h('p', { class: 'ed-links' }, ['The sponsors are in one list: ', h('a', { href: '#editor/list-sponsors', text: 'Sponsors' }), '. Their tiers\u2019 headings are there too.']));
    if (s.type === 'quote' && s.layout === 'photo' && !(s.content && s.content.photo)) out.push(h('p', { class: 'ed-note lk-note', text: 'With photo, but no photo is chosen: it shows as Large until there is one.' }));
    return out;
  }

  // ---------------------------------------------------------------- fields the library adds
  function handles(f) { return f.kind === 'date' || f.kind === 'month' || f.kind === 'social' || f.kind === 'podcast' || f.kind === 'url' || f.kind === 'media_list' || (f.kind === 'media' && !!f.need); }

  function control(f, path, id, key, msgs) {
    var v = api.valueOf(f, path);
    if (f.kind === 'date') {
      var input = h('input', { id: id, 'data-k': key, class: 'lk-field ed-box ed-date', type: 'date' });
      input.value = v || '';
      var clear = h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'No day', 'aria-label': f.label + ': no day' });
      var check = function () { api.writeMsgs(msgs, C.check(spec(), withDoc(f), api.valueOf(f, path)), key); };
      input.addEventListener('change', function () { api.change(key, path, input.value || null, f); api.closeHist(); check(); refreshLive(); });
      clear.addEventListener('click', function () { input.value = ''; api.change(key, path, null, f); check(); refreshLive(); });
      input.setAttribute('aria-describedby', id + '-m');
      check();
      return [h('div', { class: 'ed-date-r' }, [input, clear]), h('p', { class: 'hint', text: 'A New York day. Leave it empty for no limit.' })];
    }
    if (f.kind === 'month') return monthPick(f, path, id, key, msgs);
    if (f.kind === 'url') {
      var off = h('p', { class: 'ed-note lk-note', role: 'status', hidden: true });
      var u = h('input', { id: id, 'data-k': key, class: 'lk-field ed-box', type: 'url', inputmode: 'url', autocapitalize: 'none', spellcheck: 'false', placeholder: 'https://' });
      u.value = v || '';
      u.addEventListener('input', function () { off.hidden = true; api.change(key, path, u.value.trim(), f); api.writeMsgs(msgs, C.check(spec(), f, u.value.trim()), key); });
      // Step 39: the parts of a pasted address that only say who sent the visitor are taken off, and the line says so.
      u.addEventListener('change', function () {
        var c = window.SCSOCIAL.cleanLink(u.value);
        if (!c.removed) return;
        u.value = c.url; api.change(key, path, c.url, f); api.writeMsgs(msgs, C.check(spec(), f, c.url), key);
        off.textContent = 'The tracking part of the address was taken off.'; off.hidden = false;
      });
      u.addEventListener('blur', function () { api.closeHist(); });
      u.setAttribute('aria-describedby', id + '-m');
      api.writeMsgs(msgs, C.check(spec(), f, v || ''), key);
      return [u, off];
    }
    if (f.kind === 'social' || f.kind === 'podcast') return socialAddress(f, path, id, key, msgs);
    if (f.kind === 'media') return f.noun === 'sponsors.logo' ? logoPick(f, path, key) : mediaPick(f, path, key);
    return photoList(f, path, key);
  }
  function withDoc(f) {
    var o = {};
    Object.keys(f).forEach(function (k) { o[k] = f[k]; });
    o.doc = ed().doc;
    if (f.id === '/nav/banner/ends' || /\/nav\/banner\/ends$/.test(C.ptr(f.path))) o.after = C.getAt(ed().doc, ['nav', 'banner', 'starts']) || null;
    return o;
  }

  // Step 39: a social link's address, checked against the network its link names (window.SCSOCIAL, the server's rule). What
  // follows a ? or a # is where a shared address says who shared it: a pasted address loses it, and the line under the
  // box says so, with a link to open what is left. Step 41: a link to the show is the same, by the podcast's own rule
  // (window.SCPODCAST), which keeps a YouTube video's v.
  function socialAddress(f, path, id, key, msgs) {
    var tidy = f.kind === 'podcast' ? window.SCPODCAST.cleanEpisode : window.SCSOCIAL.cleanSocial, at = path.slice(0, -1);
    var box = h('input', { id: id, 'data-k': key, class: 'lk-field ed-box', type: 'url', inputmode: 'url', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://' });
    box.value = api.valueOf(f, path) || '';
    var cut = h('p', { class: 'ed-note lk-note', role: 'status', hidden: true });
    var open = h('p', { class: 'ed-links', 'data-ed-live': 'field' });
    function look() {
      var v = api.valueOf(f, path) || '';
      var r = C.check(spec(), { kind: f.kind, item: C.getAt(ed().doc, at) }, v);
      api.writeMsgs(msgs, r, key);
      box.setAttribute('aria-invalid', r.errors.length ? 'true' : 'false');
      open.textContent = '';
      if (!r.errors.length) open.appendChild(h('a', { href: v, target: '_blank', rel: 'noopener noreferrer', text: 'Open it to check (a new tab)' }));
    }
    function clean() {
      var c = tidy(box.value);
      if (c.removed) {
        cut.textContent = 'The end of the address was taken off (' + box.value.trim().slice(c.url.length, c.url.length + 60) + '): that part is for tracking. Open the link to check it still goes to the right place.';
        cut.hidden = false;
      }
      if (box.value !== c.url) { box.value = c.url; api.change(key, path, c.url, f); }
      look();
    }
    box.addEventListener('input', function (e) {
      cut.hidden = true;
      api.change(key, path, box.value.trim(), f);
      if (/^insertFrom|^insertReplacement/.test(e.inputType || '')) clean(); else look();
    });
    box.addEventListener('change', clean);
    box.addEventListener('blur', function () { api.closeHist(); });
    box.setAttribute('aria-describedby', id + '-m');
    open._live = look; // another network chosen: the same address is checked again
    look();
    return [box, cut, open];
  }

  // Step 39: a month, picked from last year's to three years on (a list, so every browser has it). A sponsor has both
  // months or neither, so choosing one while there is none fills the other in, and "No month" clears both.
  function monthPick(f, path, id, key, msgs) {
    var at = path.slice(0, -1), which = path[path.length - 1], other = which === 'from' ? 'to' : 'from';
    var item = function () { return C.getAt(ed().doc, at) || {}; };
    var year = +today().slice(0, 4), v = api.valueOf(f, path) || '', groups = [];
    for (var y = year - 1; y <= year + 3; y++) {
      var months = [];
      for (var m = 1; m <= 12; m++) { var val = y + '-' + (m < 10 ? '0' : '') + m; months.push(h('option', { value: val, text: C.monthText(val) })); }
      groups.push(h('optgroup', { label: String(y) }, months));
    }
    if (v && !(v >= year - 1 + '-01' && v <= year + 3 + '-12')) groups.unshift(h('option', { value: v, text: C.monthText(v) || v }));
    var sel = h('select', { id: id, 'data-k': key, class: 'lk-field ed-box', 'aria-describedby': id + '-m' }, [h('option', { value: '', text: 'No month' })].concat(groups));
    var line = h('span', { class: 'lk-select ed-sel', 'data-ed-live': 'field' }, [sel]);
    function look() {
      var now = item()[which] || '';
      if (sel.value !== now) sel.value = now;
      var r = C.check(spec(), { kind: 'month', item: item(), which: which }, now || null);
      api.writeMsgs(msgs, r, key);
      sel.setAttribute('aria-invalid', r.errors.length ? 'true' : 'false');
    }
    sel.addEventListener('change', function () {
      var it = C.clone(item());
      it[which] = sel.value || null;
      if (!sel.value) it[other] = null; else if (!it[other]) it[other] = sel.value;
      api.change(key, at, it, f); api.closeHist(); look();
    });
    line._live = look; // the other month chosen, or cleared: this one follows
    sel.value = v;
    look();
    return [line];
  }
  // Under a sponsor: the events it will show on, worked out again as its months change.
  function sponsorShows(at) {
    var p = h('p', { class: 'ed-note lk-note ed-spn-on', role: 'status', 'data-ed-live': 'field' }), F = window.SCEDITFORMS;
    p._live = function () { var t = C.sponsorShows(C.getAt(ed().doc, at) || {}, F.events()); if (p.textContent !== t) p.textContent = t; };
    p._live();
    return p;
  }
  // Over the Sponsors list: what it is for, and Sort by tier.
  function sponsorsExtras() {
    var S = spec(), f = ed().model.fields['/lists/sponsors'], R = window.SCRULES;
    var list = C.sponsorsIn(ed().doc), sorted = R.byTier(list), done = C.same(list, sorted);
    var secs = (ed().doc.sections || []).filter(function (s) { return s && s.type === 'sponsors'; });
    var where = secs.length ? ['Shown in '].concat(secs.map(function (s, i) { return h('span', null, [i ? ', ' : '', h('a', { href: '#editor/lib-' + s.id, text: C.sectionName(S, s) })]); }), [', and on the events in their months.'])
      : ['The page has no Sponsors section yet. ', h('a', { href: '#editor/arrange', text: 'Add one in Arrange the home page' }), '. A sponsor with months shows on the events in them without one.'];
    return [h('p', { class: 'ed-links' }, where),
      list.length > 1 ? h('p', { class: 'ed-spn-sort' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Sort by tier', 'data-k': 'sponsors#sort', disabled: done, onclick: function () {
        api.change('sponsors#sort', f.path, R.byTier(C.sponsorsIn(ed().doc)), f); api.closeHist(); api.redraw(); say('Sorted by tier.');
      } }), h('span', { class: 'hint', text: done ? 'In tier order: founding, gold, silver, bronze, in kind, then no tier.' : 'Founding first, then gold, silver, bronze, in kind and no tier.' })]) : null];
  }

  function mediaItems(need) {
    var m = ed().media;
    return m ? (need === 'video' ? m.videos || [] : m.photos || []) : null;
  }
  function itemName(p) { return p.caption || p.alt || (p.kind === 'video' ? 'A video' : 'A photo') + (p.event_name ? ' from ' + p.event_name : ''); }
  // One photo or video, from those ready and shown on the site, or none.
  function mediaPick(f, path, key) {
    var cur = api.valueOf(f, path) || null;
    var items = mediaItems(f.need);
    if (!items && !ed().mediaLoading) api.loadMedia();
    var box = h('div', { class: 'lk-picks', role: 'radiogroup', 'aria-label': f.label });
    var name = api.nextId('ed-mp');
    function option(value, kids) {
      var r = h('input', { type: 'radio', name: name, value: value || '', 'data-k': key + '#' + (value || 'none') });
      r.checked = (value || null) === cur;
      r.addEventListener('change', function () { api.change(key, path, value || null, f); api.closeHist(); api.redraw(); });
      return h('label', { class: 'lk-pick' }, [r, h('span', { class: 'lk-pick-ck', 'aria-hidden': 'true' }, [api.icon('tick')])].concat(kids));
    }
    box.appendChild(option(null, [h('span', { class: 'lk-well', text: 'None' })]));
    if (!items) box.appendChild(h('p', { class: 'hint', text: ed().mediaLoading ? 'Loading…' : 'The photos and videos could not be loaded.' }));
    else {
      if (cur && !items.some(function (p) { return p.id === cur; })) box.appendChild(h('p', { class: 'ed-note lk-note', text: 'The chosen ' + (f.need === 'video' ? 'video' : 'photo') + ' is not on the site now, so it does not show. Choose another, or None.' }));
      items.forEach(function (p) {
        box.appendChild(option(p.id, [h('span', { class: 'lk-media' }, [p.thumb_url ? picture(p, 'picker', { alt: p.alt || '', width: 96, height: 72, loading: 'lazy' }) : null]), h('span', { text: itemName(p) })]));
      });
      if (!items.length) box.appendChild(h('p', { class: 'hint', text: f.need === 'video' ? 'No videos are on the site yet.' : 'No photos are on the site yet.' }));
    }
    return [box, h('p', { class: 'ed-up' }, [h('a', { href: '#media/upload', class: 'lk-btn lk-clear lk-32', text: 'Upload a new one', onclick: function () { api.rememberBack(); } })]),
      h('p', { class: 'hint', text: 'Only a ' + (f.need === 'video' ? 'video' : 'photo') + ' that is ready and shown on the site can be chosen. Its words (alt text, caption) are changed in Photos and video, under More.' })];
  }
  // Step 39: a sponsor's logo: the chosen one, and the picker behind a button, so the tier and the months stay in reach.
  function logoPick(f, path, key) {
    var cur = api.valueOf(f, path) || null, items = mediaItems('photo'), open = !!ed().open[key + '#pick'], id = api.nextId('ed-lp');
    if (!items && !ed().mediaLoading) api.loadMedia();
    var on = (items || []).filter(function (p) { return p.id === cur; })[0];
    var said = !cur ? 'No logo: their name shows instead.' : on ? itemName(on) : items ? 'The chosen photo is not on the site now, so their name shows instead. Choose another.' : ed().mediaLoading ? 'Loading…' : 'The photos could not be loaded.';
    return [h('div', { class: 'ed-logo' }, [
      on && on.thumb_url ? h('span', { class: 'ed-logo-m' }, [picture(on, 'picker', { alt: '', width: 96, height: 72 })]) : null,
      h('span', { class: 'ed-logo-n', text: said }),
      h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', 'data-k': key + '#pick', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': id,
        text: open ? 'Close the photos' : cur ? 'Change the logo' : 'Choose a logo', onclick: function () { ed().open[key + '#pick'] = !open; api.redraw(); } })
    ]), h('div', { id: id, hidden: !open }, open ? mediaPick(f, path, key) : [])];
  }
  // The photos of a Photos section, in order: up, down, take out, and add from those on the site.
  function photoList(f, path, key) {
    var ids = (api.valueOf(f, path) || []).slice();
    var items = mediaItems('photo');
    if (!items && !ed().mediaLoading) api.loadMedia();
    var byId = {};
    (items || []).forEach(function (p) { byId[p.id] = p; });
    var put = function (next, said) { api.change(key, path, next, f); api.closeHist(); api.redraw(); if (said) say(said); };
    var ol = h('ol', { class: 'ed-plist', 'data-k': key });
    ids.forEach(function (pid, i) {
      var p = byId[pid];
      var label = p ? itemName(p) : 'A photo that is not on the site now (it does not show)';
      ol.appendChild(h('li', { class: 'lk-panel' }, [p && p.thumb_url ? h('span', { class: 'ed-plist-m lk-media' }, [picture(p, 'portal_mini', { alt: '', width: 64, height: 48, loading: 'lazy' })]) : h('span', { class: 'ed-plist-m lk-well' }),
        h('span', { text: label }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Up', 'aria-label': 'Up: ' + label, disabled: i === 0 || null, onclick: function () { put(C.move(ids, i, i - 1), 'Moved up'); } }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Down', 'aria-label': 'Down: ' + label, disabled: i === ids.length - 1 || null, onclick: function () { put(C.move(ids, i, i + 1), 'Moved down'); } }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Take out', 'aria-label': 'Take out: ' + label, onclick: function () { put(ids.filter(function (x, j) { return j !== i; }), 'Taken out'); } })
      ]));
    });
    var out = [ol];
    if (!ids.length) out.push(h('p', { class: 'hint', text: 'No photos yet. Until it has one that is on the site, the section is not on the page.' }));
    if (items) {
      var rest = items.filter(function (p) { return ids.indexOf(p.id) < 0; });
      if (rest.length && (!f.max || ids.length < f.max)) {
        var sid = api.nextId('ed-padd');
        var sel = h('select', { id: sid, class: 'lk-field ed-box' }, [h('option', { value: '', text: 'Choose a photo…' })].concat(rest.map(function (p) { return h('option', { value: p.id, text: itemName(p) }); })));
        sel.addEventListener('change', function () { if (sel.value) put(ids.concat([sel.value]), 'Photo added'); });
        out.push(h('div', { class: 'fld' }, [h('label', { for: sid, text: 'Add a photo' }), h('span', { class: 'lk-select' }, [sel])]));
      }
    } else out.push(h('p', { class: 'hint', text: ed().mediaLoading ? 'Loading the photos…' : 'The photos could not be loaded.' }));
    out.push(h('p', { class: 'hint', text: 'From ' + (f.min || 1) + ' to ' + (f.max || 12) + ' photos that are ready and shown on the site. A tap on one opens it large.' }));
    return out;
  }

  // ---------------------------------------------------------------- the banner's group
  function bannerExtras() {
    var st = C.bannerStatus((ed().doc.nav || {}).banner, today());
    return [h('p', { class: bannerClass(st.state), 'data-ed-live': 'banner', role: 'status', text: st.text }),
      h('p', { class: 'hint', text: 'A thin line above the header on the home page and the gallery (not the pay page), moving with the header. Its days are New York days and include both ends.' })];
  }

  // Step 35: the banner's state as a status chip: showing in --ok, waiting in gold, off or ended quiet
  function bannerClass(state) {
    return 'ed-banner-st lk-status lk-wraps ' + (state === 'showing' ? 'lk-ok' : state === 'waiting' ? 'lk-gold' : 'lk-quiet');
  }

  // ---------------------------------------------------------------- the look (step 14; colour sets from step 28)
  // The swatches are coloured through element.style: the portal's CSP drops a style attribute.
  function lookExtras() {
    var S = spec(), e = ed(), look = C.lookOf(e.doc), live = C.lookOf(e.pub || e.def).id;
    var kids = [h('p', { class: 'hint', text: 'Four colour sets for the whole public site: the home page, the gallery and the pay page. Each sets the colours; High contrast also makes the type larger and the controls solid. The words and photos stay as they are. Changes save a second after the last one, and the preview follows.' })];
    var list = h('div', { class: 'ed-themes' });
    (S.themes || []).forEach(function (t) {
      var id = 'ed-th-' + t.id;
      var input = h('input', { type: 'radio', class: 'lk-radio', name: 'ed-theme', id: id, value: t.id, 'data-k': 'look:theme:' + t.id,
        'aria-labelledby': id + '-n' + (t.id === live ? ' ' + id + '-live' : ''), 'aria-describedby': id + '-d' });
      input.checked = look.id === t.id;
      input.addEventListener('change', function () { if (input.checked) setTheme(t.id); });
      var sw = h('span', { class: 'ed-sws', 'aria-hidden': 'true' }, t.swatches.map(function (s) {
        var i = h('i'); i.style.backgroundColor = s.color; return i;
      }));
      list.appendChild(h('label', { class: 'ed-theme lk-raised lk-choice', for: id }, [
        h('span', { class: 'ed-theme-h' }, [input,
          h('span', { class: 'ed-theme-n', id: id + '-n', text: t.name }),
          t.id === live ? h('span', { class: 'lk-word', id: id + '-live', text: 'Live' }) : null]),
        sw,
        h('span', { class: 'ed-theme-d', id: id + '-d', text: t.line })
      ]));
    });
    kids.push(h('fieldset', { class: 'ed-look-set', role: 'radiogroup' }, [h('legend', { text: 'Colours' }), list]));
    var sw = h('div', { class: 'ed-look-sw' });
    (S.switches || []).forEach(function (w) {
      var id = 'ed-sw-' + w.id;
      var input = h('input', { type: 'checkbox', role: 'switch', class: 'lk-switch ed-switch', id: id, 'data-k': 'look:' + w.id, 'aria-describedby': id + '-d' });
      input.checked = look[w.id];
      input.addEventListener('change', function () { setSwitch(w, input.checked); });
      var lines = [h('p', { class: 'hint', id: id + '-d', text: w.line + (w.id === 'sound' ? ' A drone video, if you chose one, stays under the reel.' : '') })];
      sw.appendChild(h('div', { class: 'ed-f ed-look-w' }, [h('div', { class: 'ed-look-wr' }, [input, h('label', { for: id, text: w.label })])].concat(lines)));
    });
    kids.push(h('fieldset', { class: 'ed-look-set' }, [h('legend', { text: 'Switches' }), h('p', { class: 'hint', text: 'All on is the site as designed.' }), sw]));
    return kids;
  }
  function setTheme(id) {
    var d = C.clone(ed().doc);
    d.theme = Object.assign({}, C.lookOf(d), { id: id });
    api.structural(d, 'Colours: ' + C.themeName(spec(), id) + '. The preview follows once it is saved.');
  }
  function setSwitch(w, on) {
    var d = C.clone(ed().doc);
    d.theme = Object.assign({}, C.lookOf(d));
    d.theme[w.id] = on;
    api.structural(d, w.label + ': ' + (on ? 'on' : 'off') + '.');
  }

  // ---------------------------------------------------------------- search and sharing previews
  function sharingExtras() {
    var box = h('div', { class: 'ed-share', 'data-ed-live': 'share' });
    drawShare(box);
    return [box];
  }
  function drawShare(box) {
    var doc = ed().doc, m = (doc.meta && doc.meta.pages && doc.meta.pages.home) || {};
    var title = m.title || '', desc = m.description || '';
    var photo = null;
    if (doc.meta && doc.meta.share_image && ed().media) (ed().media.photos || []).forEach(function (p) { if (p.id === doc.meta.share_image) photo = p; });
    if (doc.meta && doc.meta.share_image && !ed().media && !ed().mediaLoading) api.loadMedia();
    box.textContent = '';
    var host = location.host.replace(/^suncirc-git-[^.]+\.vercel\.app$/, 'sunset-circuit.com');
    box.appendChild(h('h3', { class: 'ed-share-h', text: 'In search results (the home page)' }));
    box.appendChild(h('div', { class: 'ed-serp lk-panel', role: 'img', 'aria-label': 'How the home page may look in search results: ' + title + '. ' + desc }, [
      h('p', { class: 'ed-serp-u', text: host }),
      h('p', { class: 'ed-serp-t', text: title.length > 60 ? title.slice(0, 59) + '…' : title }),
      h('p', { class: 'ed-serp-d', text: desc.length > 155 ? desc.slice(0, 154) + '…' : desc })
    ]));
    if (title.length > 60) box.appendChild(h('p', { class: 'ed-note lk-note', text: 'The title is ' + title.length + ' characters: search results usually show about 60, so the end may be cut.' }));
    if (desc.length > 155) box.appendChild(h('p', { class: 'ed-note lk-note', text: 'The description is ' + desc.length + ' characters: search results usually show about 155.' }));
    box.appendChild(h('h3', { class: 'ed-share-h', text: 'When a link is shared' }));
    box.appendChild(h('div', { class: 'ed-card lk-raised' + (photo ? '' : ' small'), role: 'img', 'aria-label': 'How a shared link to the home page may look: ' + title + (photo ? ', with the share picture' : ', with no picture') }, [
      photo ? h('span', { class: 'ed-card-m lk-media' }, [picture(photo, 'share_card', { alt: '', loading: 'lazy' })]) : h('span', { class: 'ed-card-m lk-well', 'aria-hidden': 'true' }),
      h('div', { class: 'ed-card-b' }, [h('p', { class: 'ed-card-u', text: host.toUpperCase() }), h('p', { class: 'ed-card-t', text: title }), desc ? h('p', { class: 'ed-card-d', text: desc }) : null])
    ]));
    box.appendChild(h('p', { class: 'hint', text: 'Each app draws its own card; this is the usual shape. With no share picture, the link shows as a small card.' }));
  }

  // After any change: the status lines and previews follow.
  function refreshLive() {
    var b = document.querySelector('[data-ed-live="banner"]');
    if (b) { var st = C.bannerStatus((ed().doc.nav || {}).banner, today()); b.textContent = st.text; b.className = bannerClass(st.state); }
    var sh = document.querySelector('[data-ed-live="share"]');
    if (sh) drawShare(sh);
    Array.prototype.forEach.call(document.querySelectorAll('[data-ed-live="field"]'), function (x) { if (x._live) x._live(); });
  }

  window.SCEDITLAYOUT = {
    init: init, drawArrange: drawArrange, select: select, groupExtras: groupExtras, handles: handles, control: control,
    bannerExtras: bannerExtras, sponsorsExtras: sponsorsExtras, sponsorShows: sponsorShows, sharingExtras: sharingExtras, lookExtras: lookExtras, refreshLive: refreshLive,
    selected: function () { return selected; }
  };
})();
