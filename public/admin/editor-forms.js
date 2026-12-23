/* SCEDITFORMS: Editor Mode's Forms groups (step 15), drawn into the Editor's middle pane by editor.js.
   A classic script: load it after editor-core.js and editor-layout.js, and before editor.js. editor.js hands it an
   api (init) with the state, the field control and the change functions (the element maker is SCDOM's, dom.js, from
   step 18); the pure parts (new questions, ids, a new type, a copy, the checks, the changes list's lines, where a
   question is asked in words) are in editor-core.js.

   One group per form: #editor/form-signup, form-booking, form-volunteer and form-contact. Each has "Its words" (the
   window or section group with the form's own words), "Show in the preview" (an sc-open message: the frame opens the
   form), the privacy note, and the questions: each with its label, its type in words, Required and, on sign-up, where
   it is asked. Add (a picker of the seven types), move, drag on a computer, Duplicate and Delete (Undo in the toast).
   Phones (under 768 px) edit the words only. Moves, types and the rest save a second after the last change and the
   preview reloads; a new question's words save on the usual timer, so its id can follow the label typed first. */
(function () {
  'use strict';

  var C = window.SCEDITCORE;
  var api = null;          // from editor.js: see init
  var TABLET = '(min-width: 768px)';
  var PRIVACY = 'Answers are personal information: only the team sees them, in the portal, the CSV and the team\'s emails. Ask only what you need, and never for card, bank or ID numbers.';
  var KEPT = 'Answers already given stay with their sign-ups, as they were asked.';
  var WAIVER = 'Changing the waiver changes what new entrants agree to. Everyone who signed up before keeps the waiver they accepted.';
  var events = { list: null, loading: false, failed: false };
  var picking = null;      // the form whose "Add a question" picker is open

  var h = window.SCDOM.h;
  function ed() { return api.ed(); }
  function spec() { return ed().spec; }
  function tablet() { return window.matchMedia ? window.matchMedia(TABLET).matches : true; }
  function init(a) { api = a; }
  function fieldOf(form) { return ed().model.fields['/forms/' + form + '/questions']; }
  function listKey(form) { return '/forms/' + form + '/questions'; }
  function qs(form) { return C.questionsIn(ed().doc, form); }
  function cssEsc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'); }
  // A question already on the live site: its answers may have been given, so a new type or a removed option says so.
  function live(form, id) { return C.questionsIn(ed().pub, form).some(function (q) { return q && q.id === id; }); }
  function errorsAt(form, prefix, exact) {
    var out = [], all = ed().errors[listKey(form)] || [];
    all.forEach(function (e) { if (exact ? e.key === prefix : (e.key === prefix || e.key.indexOf(prefix + '/') === 0)) out.push(e); });
    return out;
  }

  // A copy of the document with this form's questions replaced.
  function withQuestions(form, list) {
    var d = C.clone(ed().doc);
    d.forms = d.forms || {};
    d.forms[form] = { questions: list };
    return d;
  }
  function put(form, list, said, calm) { api.structural(withQuestions(form, list), said, calm); }

  // ---------------------------------------------------------------- the group
  function groupExtras(g) {
    var form = g.form, S = spec();
    var out = [];
    var top = [];
    if (g.words && ed().model.byGroup[g.words]) top.push(h('a', { href: '#editor/' + g.words, text: 'Its words' }));
    top.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', text: 'Show in the preview', onclick: function () { api.openForm(form); } }));
    out.push(h('p', { class: 'ed-links ed-form-top' }, top.reduce(function (acc, el, i) { if (i) acc.push(' \u00b7 '); acc.push(el); return acc; }, [])));
    // Step 35: the privacy line, a panel with its icon
    out.push(h('p', { class: 'ed-form-privacy ed-panel-note lk-tip-line' }, [api.icon('lock'), h('span', { text: PRIVACY })]));
    if (form === 'signup') {
      out.push(h('p', { class: 'ed-note lk-note ed-form-waiver' }, [WAIVER + ' ', h('a', { href: '#editor/window-signup', text: 'The waiver\'s words' })]));
    }
    if (!tablet()) out.push(h('p', { class: 'ed-form-phone ed-panel-note lk-tip-line' }, [api.icon('info'), h('span', { text: 'Adding and arranging questions is on a tablet or computer.' })]));
    out.push(questionsBlock(fieldOf(form), S));
    return out;
  }
  // The waiver's note at the top of the sign-up window's group, where its words are.
  function waiverNote() { return h('p', { class: 'ed-note lk-note ed-form-waiver', text: WAIVER }); }

  function questionsBlock(f, S) {
    var form = f.form, list = qs(form), key = listKey(form), full = tablet();
    var max = S.questions_max || 10;
    var box = h('div', { class: 'ed-f ed-f-list ed-qs-box', 'data-field': f.id });
    box.appendChild(h('h3', { class: 'ed-list-h', text: 'Questions' }));
    box.appendChild(h('p', { class: 'ed-where', text: f.place || '' }));
    var listErrs = errorsAt(form, key, true);
    if (listErrs.length) box.appendChild(errBox(listErrs));
    var ol = h('ol', { class: 'ed-items ed-qs', 'aria-label': C.formName(S, form) + ': the questions, in the order they are asked' });
    list.forEach(function (q, i) { ol.appendChild(questionRow(f, q, i, list.length, full)); });
    box.appendChild(ol);
    if (!list.length) box.appendChild(h('p', { class: 'hint', text: 'No questions yet: the form asks only its own fields.' }));
    if (full) {
      var atMax = list.length >= max;
      box.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40 ed-add', 'data-k': key + '#add', disabled: atMax || null, text: 'Add a question',
        onclick: function () { openPicker(form); } }));
      if (atMax) box.appendChild(h('p', { class: 'hint', text: 'A form asks at most ' + max + ' questions.' }));
    }
    box.appendChild(h('p', { class: 'hint ed-q-kept', text: KEPT }));
    return box;
  }

  function errBox(list) {
    return h('div', { class: 'ed-msgs', 'aria-live': 'polite' }, list.map(function (e) { return h('p', { class: 'lk-error ed-err', text: e.message }); }));
  }

  // One question: its title (the label), its type, Required and where it is asked; Up, Down, Duplicate and Delete; and
  // when open, its fields.
  function questionRow(f, q, i, n, full) {
    var S = spec(), form = f.form, key = listKey(form);
    var qpath = f.path.concat([i]), qkey = C.ptr(qpath);
    var openNow = !!ed().open[key + ':' + (q && q.id)];
    var name = q && String(q.label || '').trim() ? String(q.label) : 'New question';
    var bodyId = api.nextId('ed-q');
    var bad = errorsAt(form, qkey, false).length;
    var meta = [C.typeName(S, q && q.type), q && q.required ? (q.type === 'tick' ? 'Must be ticked' : 'Required') : 'Optional'];
    var scope = C.scopeText(S, form, q);
    if (scope) meta.push(scope);
    var toggle = h('button', { type: 'button', class: 'ed-item-t', 'aria-expanded': openNow ? 'true' : 'false', 'aria-controls': bodyId, 'data-k': qkey + '#open',
      onclick: function () { ed().open[key + ':' + q.id] = !openNow; api.redraw(); } }, [
      h('span', { class: 'ed-q-name', text: name }),
      h('span', { class: 'ed-q-meta', text: meta.join(' \u00b7 ') }),
      bad ? h('span', { class: 'ed-badge lk-status lk-err lk-22', text: bad === 1 ? '1 problem' : bad + ' problems' }) : null
    ]);
    var acts = h('span', { class: 'ed-item-acts' });
    if (full) {
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Up', 'data-k': qkey + '#up', 'data-say': 'Move up: {name}', 'aria-label': 'Move up: ' + name, disabled: i === 0 || null, onclick: function () { move(form, i, i - 1); } }));
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Down', 'data-k': qkey + '#down', 'data-say': 'Move down: {name}', 'aria-label': 'Move down: ' + name, disabled: i === n - 1 || null, onclick: function () { move(form, i, i + 1); } }));
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Duplicate', 'data-say': 'Duplicate: {name}', 'aria-label': 'Duplicate: ' + name,
        disabled: n >= (S.questions_max || 10) || null, onclick: function () { duplicate(form, i); } }));
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Delete', 'data-say': 'Delete: {name}', 'aria-label': 'Delete: ' + name, onclick: function () { remove(form, i); } }));
    }
    var fine = full && window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    var li = h('li', { class: 'ed-item ed-q' + (openNow ? ' open' : ''), 'data-item': q && q.id, 'data-k': qkey }, [h('div', { class: 'ed-item-h' }, [
      fine ? h('span', { class: 'ed-grip', 'aria-hidden': 'true' }, [api.icon('grip')]) : null, toggle, acts])]);
    if (fine) drag(li, form, i);
    if (openNow) li.appendChild(questionBody(f, q, i, full, bodyId, li));
    return li;
  }

  // ---------------------------------------------------------------- a question's fields
  function questionBody(f, q, i, full, bodyId, li) {
    var S = spec(), form = f.form, L = S.question_limits || {};
    var qpath = f.path.concat([i]), qkey = C.ptr(qpath);
    var body = h('div', { class: 'ed-item-b ed-q-b', id: bodyId });
    var own = errorsAt(form, qkey, true).concat(errorsAt(form, qkey + '/id', true));
    if (own.length) body.appendChild(errBox(own));
    // The question and its help, through the Editor's own field control (count, checks, Bold and Link).
    var lid = api.nextId('ed-f');
    var labelF = { id: f.id, kind: 'label', label: 'Question', max: L.label || 120, empty: false, vars: [], page: 'home', form: form, help: '' };
    var labelBlock = h('div', { class: 'ed-f ed-sub-f', 'data-field': f.id, 'data-path': qkey + '/label' }, [h('label', { for: lid, text: 'Question' })].concat(api.control(labelF, qpath.concat(['label']), lid, 'Question')));
    labelBlock.addEventListener('input', function () { renamed(form, i, li); });
    body.appendChild(labelBlock);
    var hid = api.nextId('ed-f');
    var helpF = { id: f.id, kind: 'rich', label: 'Help', max: L.help || 200, empty: true, vars: [], marks: ['b', 'a'], lines: false, page: 'home', form: form,
      help: 'Shown under the question. Bold and links only.' };
    body.appendChild(h('div', { class: 'ed-f ed-sub-f', 'data-field': f.id, 'data-path': qkey + '/help' }, [h('label', { for: hid, text: 'Help (optional)' })].concat(api.control(helpF, qpath.concat(['help']), hid, 'Help'))));
    if (full) {
      body.appendChild(typeField(form, q, i, qkey));
      body.appendChild(requiredField(form, q, i, qkey));
    }
    if (q.type === 'choice' || q.type === 'choices') body.appendChild(optionsField(f, q, i, qkey, full));
    if (full && q.type === 'number') body.appendChild(rangeField(f, q, i, qkey, 'number'));
    if (full && q.type === 'date') body.appendChild(rangeField(f, q, i, qkey, 'date'));
    if (full && form === 'signup') {
      body.appendChild(askField(form, q, i, qkey));
      body.appendChild(eventsField(form, q, i, qkey));
    }
    return body;
  }

  // While a new question has never been saved, its id follows its label ("T-shirt size" is t-shirt-size); after the
  // first save it never changes. Its title and its buttons' names follow the label as it is typed.
  function renamed(form, i, li) {
    var key = listKey(form), list = qs(form), q = list[i];
    if (!q) return;
    var name = String(q.label || '').trim() ? String(q.label) : 'New question';
    var t = li.querySelector('.ed-q-name');
    if (t) t.textContent = name;
    Array.prototype.forEach.call(li.querySelectorAll('[data-say]'), function (b) { b.setAttribute('aria-label', b.getAttribute('data-say').replace('{name}', name)); });
    var E = ed();
    if (!E.fresh[key + ':' + q.id]) return;
    var others = list.filter(function (x, j) { return j !== i; }).map(function (x) { return x && x.id; });
    var next = C.questionId(q.label, others);
    if (next === q.id) return;
    var wasOpen = E.open[key + ':' + q.id];
    delete E.fresh[key + ':' + q.id];
    delete E.open[key + ':' + q.id];
    q.id = next;
    E.fresh[key + ':' + next] = true;
    if (wasOpen) E.open[key + ':' + next] = true;
    li.setAttribute('data-item', next);
  }

  function typeField(form, q, i, qkey) {
    var S = spec(), id = api.nextId('ed-f');
    var sel = h('select', { id: id, class: 'lk-field ed-box', 'data-k': qkey + '/type' }, (S.question_types || []).map(function (t) {
      return h('option', { value: t, text: C.typeName(S, t) });
    }));
    sel.value = q.type;
    sel.addEventListener('change', function () {
      var list = qs(form).slice();
      list[i] = C.retype(form, list[i], sel.value);
      put(form, list, 'Type: ' + C.typeName(S, sel.value));
    });
    var info = (S.question_type_info || {})[q.type];
    return h('div', { class: 'ed-f ed-sub-f' }, [h('label', { for: id, text: 'Type' }), h('span', { class: 'lk-select ed-sel' }, [sel]),
      info ? h('p', { class: 'hint', text: info.line }) : null,
      live(form, q.id) ? h('p', { class: 'ed-note lk-note', text: KEPT }) : null]);
  }

  function requiredField(form, q, i, qkey) {
    var id = api.nextId('ed-f');
    var box = h('input', { id: id, type: 'checkbox', class: 'lk-check', 'data-k': qkey + '/required' });
    box.checked = q.required === true;
    box.addEventListener('change', function () {
      var list = qs(form).slice();
      list[i] = C.clone(list[i]);
      list[i].required = box.checked;
      put(form, list, box.checked ? (q.type === 'tick' ? 'It must be ticked to send.' : 'Required.') : 'Optional.');
    });
    return h('div', { class: 'ed-f ed-sub-f ed-q-req' }, [h('label', { class: 'ed-check', for: id }, [box, ' ' + (q.type === 'tick' ? 'Must be ticked to send' : 'Required')])]);
  }

  // The options of a choice: each label typed in place (a new option's id follows it until the first save); add,
  // remove and move save a second after the last change.
  function optionsField(f, q, i, qkey, full) {
    var S = spec(), form = f.form, L = S.question_limits || {};
    var opts = Array.isArray(q.options) ? q.options : [];
    var min = L.options_min || 2, max = L.options_max || 20;
    var box = h('fieldset', { class: 'ed-f ed-sub-f ed-q-opts', 'data-k': qkey + '/options' }, [h('legend', { text: 'Options' })]);
    var errs = errorsAt(form, qkey + '/options', true);
    if (errs.length) box.appendChild(errBox(errs));
    var ol = h('ol', { class: 'ed-q-optlist' });
    opts.forEach(function (o, j) {
      var opath = f.path.concat([i, 'options', j, 'label']), okey = C.ptr(opath);
      var oid = api.nextId('ed-o');
      var input = h('input', { id: oid, type: 'text', class: 'lk-field ed-box', 'data-k': okey, maxlength: L.option || 60, autocapitalize: 'sentences', spellcheck: 'true' });
      input.value = o && o.label != null ? String(o.label) : '';
      var oErr = errorsAt(form, C.ptr(f.path.concat([i, 'options', j])), false);
      var msg = h('div', { class: 'ed-msgs', id: oid + '-m', 'aria-live': 'polite' }, oErr.map(function (e) { return h('p', { class: 'lk-error ed-err', text: e.message }); }));
      input.setAttribute('aria-describedby', oid + '-m');
      if (oErr.length) input.setAttribute('aria-invalid', 'true');
      input.addEventListener('input', function () {
        var v = input.value.replace(/\r?\n/g, ' ');
        api.change(okey, opath, v, { id: f.id, kind: 'label' });
        optionRenamed(form, i, j);
        msg.textContent = '';
        if (!v.trim()) msg.appendChild(h('p', { class: 'lk-error ed-err', text: 'Write the option.' }));
      });
      input.addEventListener('blur', function () { api.closeHist(); });
      var name = String(o && o.label || '').trim() || 'option ' + (j + 1);
      var acts = full ? h('span', { class: 'ed-item-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Up', 'aria-label': 'Move up: ' + name, 'data-k': okey + '#up', disabled: j === 0 || null, onclick: function () { moveOption(form, i, j, j - 1); } }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Down', 'aria-label': 'Move down: ' + name, 'data-k': okey + '#down', disabled: j === opts.length - 1 || null, onclick: function () { moveOption(form, i, j, j + 1); } }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Remove', 'aria-label': 'Remove: ' + name, disabled: opts.length <= min || null, onclick: function () { removeOption(form, i, j); } })
      ]) : null;
      ol.appendChild(h('li', { class: 'ed-q-opt' }, [h('label', { class: 'sr', for: oid, text: 'Option ' + (j + 1) }), input, acts, msg]));
    });
    box.appendChild(ol);
    if (full) {
      box.appendChild(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32 ed-add', text: 'Add an option', 'data-k': qkey + '/options#add', disabled: opts.length >= max || null,
        onclick: function () { addOption(form, i); } }));
      box.appendChild(h('p', { class: 'hint', text: q.type === 'choice' ? 'From ' + min + ' to ' + max + ' options. Up to 6 show as buttons; more show as a list.' : 'From ' + min + ' to ' + max + ' options.' }));
      if (live(form, q.id)) box.appendChild(h('p', { class: 'ed-note lk-note', text: KEPT }));
    }
    return box;
  }
  function optionFreshKey(form, qid, oid) { return listKey(form) + ':' + qid + '/options:' + oid; }
  function optionRenamed(form, i, j) {
    var E = ed(), q = qs(form)[i];
    if (!q || !q.options || !q.options[j]) return;
    var o = q.options[j];
    if (!E.fresh[listKey(form) + ':' + q.id] && !E.fresh[optionFreshKey(form, q.id, o.id)]) return;
    var others = q.options.filter(function (x, k) { return k !== j; }).map(function (x) { return x && x.id; });
    var next = C.optionId(o.label, others);
    if (next === o.id) return;
    delete E.fresh[optionFreshKey(form, q.id, o.id)];
    o.id = next;
    E.fresh[optionFreshKey(form, q.id, next)] = true;
  }
  function addOption(form, i) {
    var list = qs(form).slice(), q = C.clone(list[i]);
    q.options = (q.options || []).slice();
    var taken = q.options.map(function (o) { return o && o.id; });
    var label = 'Option ' + (q.options.length + 1);
    var o = { id: C.optionId(label, taken), label: label };
    q.options.push(o);
    list[i] = q;
    ed().fresh[optionFreshKey(form, q.id, o.id)] = true;
    ed().pendingFocus = { id: listKey(form), path: ['forms', form, 'questions', i, 'options', q.options.length - 1, 'label'] };
    put(form, list, 'Option added.', true);
  }
  function removeOption(form, i, j) {
    var list = qs(form).slice(), q = C.clone(list[i]);
    var gone = q.options[j];
    q.options = q.options.filter(function (x, k) { return k !== j; });
    list[i] = q;
    api.structural(withQuestions(form, list), null);
    api.toast('Option removed: ' + (String(gone && gone.label || '').trim() || 'option ' + (j + 1)) + '.', true);
  }
  function moveOption(form, i, from, to) {
    var list = qs(form).slice(), q = C.clone(list[i]);
    if (to < 0 || to >= q.options.length) return;
    q.options = C.move(q.options, from, to);
    list[i] = q;
    put(form, list, to < from ? 'Moved up.' : 'Moved down.');
    var b = document.querySelector('[data-k="' + cssEsc(C.ptr(['forms', form, 'questions', i, 'options', to, 'label']) + (to < from ? '#up' : '#down')) + '"]');
    if (b && !b.disabled) b.focus();
  }

  // Least and most for a number; earliest and latest for a date. Typed values save on the usual timer.
  function rangeField(f, q, i, qkey, kind) {
    var S = spec(), L = S.question_limits || {}, form = f.form;
    var keys = kind === 'number' ? ['min', 'max'] : ['from', 'to'];
    var names = kind === 'number' ? ['Least', 'Most'] : ['Earliest', 'Latest'];
    var box = h('fieldset', { class: 'ed-f ed-sub-f ed-q-range' }, [h('legend', { text: kind === 'number' ? 'Least and most (optional)' : 'Earliest and latest day (optional)' })]);
    var row = h('div', { class: 'ed-q-range-r' });
    keys.forEach(function (k, n) {
      var path = f.path.concat([i, k]), key = C.ptr(path), id = api.nextId('ed-f');
      var input = kind === 'number'
        ? h('input', { id: id, type: 'number', inputmode: 'numeric', step: 1, min: L.number_min, max: L.number_max, class: 'lk-field ed-box num', 'data-k': key })
        : h('input', { id: id, type: 'date', class: 'lk-field ed-box', 'data-k': key });
      input.value = q[k] == null ? '' : String(q[k]);
      var errs = errorsAt(form, key, true);
      var msg = h('div', { class: 'ed-msgs', id: id + '-m', 'aria-live': 'polite' }, errs.map(function (e) { return h('p', { class: 'lk-error ed-err', text: e.message }); }));
      input.setAttribute('aria-describedby', id + '-m');
      input.addEventListener(kind === 'number' ? 'input' : 'change', function () {
        var t = input.value.trim(), v;
        if (t === '') v = undefined;
        else if (kind === 'number') { v = Number(t); if (!isFinite(v)) v = undefined; }
        else v = t;
        api.change(key, path, v, { id: f.id, kind: kind });
        msg.textContent = '';
        var probs = C.checkQuestions(S, f, qs(form)).filter(function (e) { return e.pointer === key; });
        probs.forEach(function (e) { msg.appendChild(h('p', { class: 'lk-error ed-err', text: e.message })); });
      });
      input.addEventListener('blur', function () { api.closeHist(); });
      row.appendChild(h('div', { class: 'fld' }, [h('label', { for: id, text: names[n] }), input, msg]));
    });
    box.appendChild(row);
    box.appendChild(h('p', { class: 'hint', text: kind === 'number' ? 'Whole numbers. Leave a box empty for no limit.' : 'Leave a day empty for no limit.' }));
    return box;
  }

  // Sign-up only: asked once per sign-up or for each person (everyone, adults or youth), and on which events.
  function askField(form, q, i, qkey) {
    var S = spec(), id = api.nextId('ed-f'), wid = api.nextId('ed-f');
    var ask = h('select', { id: id, class: 'lk-field ed-box', 'data-k': qkey + '/ask' }, (S.ask || ['signup', 'person']).map(function (a) {
      return h('option', { value: a, text: (S.ask_labels || {})[a] || a });
    }));
    ask.value = q.ask || 'signup';
    ask.addEventListener('change', function () {
      var list = qs(form).slice(), n = C.clone(list[i]);
      n.ask = ask.value;
      if (n.ask === 'person') n.people = n.people || 'everyone'; else delete n.people;
      list[i] = n;
      put(form, list, 'Asked: ' + ((S.ask_labels || {})[n.ask] || n.ask).toLowerCase() + '.');
    });
    var kids = [h('div', { class: 'fld' }, [h('label', { for: id, text: 'Asked' }), h('span', { class: 'lk-select' }, [ask])])];
    if (q.ask === 'person') {
      var who = h('select', { id: wid, class: 'lk-field ed-box', 'data-k': qkey + '/people' }, (S.people || []).map(function (p) {
        return h('option', { value: p, text: (S.people_labels || {})[p] || p });
      }));
      who.value = q.people || 'everyone';
      who.addEventListener('change', function () {
        var list = qs(form).slice(), n = C.clone(list[i]);
        n.people = who.value;
        list[i] = n;
        put(form, list, 'Who: ' + ((S.people_labels || {})[n.people] || n.people).toLowerCase() + '.');
      });
      kids.push(h('div', { class: 'fld' }, [h('label', { for: wid, text: 'Who' }), h('span', { class: 'lk-select' }, [who])]));
    }
    var hint = q.ask === 'person' ? 'Asked under each person\'s name, on the first step.' : 'Asked once, on the second step, after the news box.';
    return h('div', { class: 'ed-f ed-sub-f ed-q-ask' }, [h('div', { class: 'ed-q-range-r' }, kids), h('p', { class: 'hint', text: hint })]);
  }

  function loadEvents() {
    if (events.loading || !window.SCADMIN) return;
    events.loading = true;
    window.SCADMIN.overview().then(function (res) {
      events.loading = false;
      if (res.ok && res.data && Array.isArray(res.data.events)) {
        events.failed = false;
        events.list = res.data.events.map(function (e) { return { slug: e.slug, name: e.name, date: e.event_date, status: e.status }; })
          .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
      } else events.failed = true;
      var E = ed();
      if (E.view === 'group' && /^form-signup$/.test(E.group || '')) api.redraw();
      else if (E.view === 'group' && E.group === 'list-sponsors') window.SCEDITLAYOUT.refreshLive();
    });
  }
  // The events, for a sponsor's line (step 39): the list, or null while it is not known, read once.
  function eventList() {
    if (!events.list && !events.loading && !events.failed) loadEvents();
    return events.list;
  }
  function eventsField(form, q, i, qkey) {
    var S = spec(), L = S.question_limits || {}, chosen = Array.isArray(q.events) ? q.events : [];
    var max = L.events_max || 20;
    if (!events.list && !events.loading && !events.failed) loadEvents();
    var box = h('fieldset', { class: 'ed-f ed-sub-f ed-q-events', 'data-k': qkey + '/events' }, [h('legend', { text: 'Events' })]);
    var errs = errorsAt(form, qkey + '/events', false);
    if (errs.length) box.appendChild(errBox(errs));
    box.appendChild(h('p', { class: 'hint', text: chosen.length ? 'Asked only at the events ticked.' : 'None ticked: asked at every event.' }));
    function set(slug, on) {
      var list = qs(form).slice(), n = C.clone(list[i]);
      var ev = (n.events || []).filter(function (s) { return s !== slug; });
      if (on) ev.push(slug);
      // kept in the list's order, newest first, then any no longer an event
      var order = (events.list || []).map(function (e) { return e.slug; });
      ev.sort(function (a, b) { var x = order.indexOf(a), y = order.indexOf(b); return (x < 0 ? 1e6 : x) - (y < 0 ? 1e6 : y); });
      n.events = ev;
      list[i] = n;
      put(form, list, on ? 'Asked at ' + slug + '.' : 'No longer asked only at ' + slug + '.');
    }
    var ul = h('ul', { class: 'ed-q-evlist' });
    function item(slug, text, missing) {
      var id = api.nextId('ed-ev');
      var cb = h('input', { id: id, type: 'checkbox', class: 'lk-check', 'data-k': qkey + '/events#' + slug, value: slug });
      cb.checked = chosen.indexOf(slug) >= 0;
      if (!cb.checked && chosen.length >= max) cb.disabled = true;
      cb.addEventListener('change', function () { set(slug, cb.checked); });
      ul.appendChild(h('li', null, [h('label', { class: 'ed-check' + (missing ? ' gone' : ''), for: id }, [cb, ' ', text])]));
    }
    if (events.list) {
      events.list.forEach(function (e) { item(e.slug, (e.name || e.slug) + ' \u00b7 ' + C.dayText(e.date) + (e.date ? ', ' + String(e.date).slice(0, 4) : '') + (e.status === 'draft' ? ' (draft)' : e.status === 'past' ? ' (past)' : '')); });
      chosen.forEach(function (slug) { if (!events.list.some(function (e) { return e.slug === slug; })) item(slug, slug + ': No longer an event', true); });
    } else {
      box.appendChild(h('p', { class: 'hint', text: events.loading ? 'Loading the events\u2026' : 'The events could not be loaded.' }));
      chosen.forEach(function (slug) { item(slug, slug, false); });
    }
    box.appendChild(ul);
    if (chosen.length >= max) box.appendChild(h('p', { class: 'hint', text: 'At most ' + max + ' events.' }));
    return box;
  }

  // ---------------------------------------------------------------- add, move, duplicate, delete
  function openPicker(form) {
    var S = spec();
    picking = form;
    // Step 35: the kit's sheet, as the library picker: the title on its glass chrome, the kinds as raised cards
    var dlg = h('dialog', { class: 'ed-lib-pick ed-q-pick lk-sheet', 'aria-labelledby': 'ed-q-pick-h' });
    var body = h('div', { class: 'ed-sheet-b lk-sheet-body' });
    dlg.appendChild(h('div', { class: 'ed-sheet-h' }, [h('h2', { id: 'ed-q-pick-h', text: 'Add a question' })]));
    dlg.appendChild(body);
    body.appendChild(h('p', { class: 'hint', text: 'It goes last in ' + C.formName(S, form) + '. You can move it afterwards.' }));
    var grid = h('ul', { class: 'ed-lib-grid ed-q-grid' });
    (S.question_types || []).forEach(function (t) {
      var info = (S.question_type_info || {})[t] || { label: t, line: '' };
      grid.appendChild(h('li', null, [h('button', { type: 'button', class: 'ed-lib-o lk-raised', onclick: function () { dlg.close(); add(form, t); } }, [
        h('b', { text: info.label }), h('span', { class: 'hint', text: info.line })
      ])]));
    });
    body.appendChild(grid);
    body.appendChild(h('div', { class: 'ed-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Cancel', onclick: function () { dlg.close(); } })]));
    dlg.addEventListener('close', function () {
      picking = null;
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      var back = document.querySelector('[data-k="' + cssEsc(listKey(form) + '#add') + '"]');
      if (back && !document.querySelector('.ed-q.open [data-k$="/label"]:focus')) back.focus();
    });
    document.body.appendChild(dlg);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    var first = dlg.querySelector('.ed-lib-o');
    if (first) first.focus();
  }
  function add(form, type) {
    var S = spec(), list = qs(form).slice(), key = listKey(form);
    if (list.length >= (S.questions_max || 10)) return;
    var q = C.newQuestion(S, form, type, list.map(function (x) { return x && x.id; }));
    list.push(q);
    ed().fresh[key + ':' + q.id] = true;
    ed().open[key + ':' + q.id] = true;
    ed().pendingFocus = { id: key, path: ['forms', form, 'questions', list.length - 1, 'label'] };
    // a new question's words come next: saved on the usual timer, so its id follows the label typed first
    put(form, list, 'Added a question: ' + C.typeName(S, type) + '. Write it here.', true);
    setTimeout(function () {
      var el = document.querySelector('[data-k="' + cssEsc(C.ptr(['forms', form, 'questions', list.length - 1, 'label'])) + '"]');
      if (el) { el.focus(); if (el.select) el.select(); }
    }, 0);
  }
  function move(form, from, to) {
    var list = qs(form);
    if (to < 0 || to >= list.length) return;
    var name = String(list[from].label || '').trim() || 'New question';
    var moved = C.move(list, from, to);
    var other = moved[to < from ? to + 1 : to - 1];
    put(form, moved, 'Moved ' + (to < from ? 'above ' : 'below ') + (String(other && other.label || '').trim() || 'New question') + ': ' + name);
    var b = document.querySelector('[data-k="' + cssEsc(C.ptr(['forms', form, 'questions', to]) + (to < from ? '#up' : '#down')) + '"]');
    if (b && !b.disabled) b.focus();
    else { var t = document.querySelector('[data-k="' + cssEsc(C.ptr(['forms', form, 'questions', to]) + '#open') + '"]'); if (t) t.focus(); }
  }
  function duplicate(form, i) {
    var S = spec(), list = qs(form);
    if (list.length >= (S.questions_max || 10)) return;
    var out = C.duplicateQuestion(list, i);
    if (!out) return;
    ed().open[listKey(form) + ':' + out[i + 1].id] = true;
    put(form, out, 'Duplicated: the copy is below it.');
  }
  function remove(form, i) {
    var list = qs(form), q = list[i];
    var out = list.filter(function (x, j) { return j !== i; });
    api.structural(withQuestions(form, out), null);
    api.toast('Question deleted: ' + (String(q && q.label || '').trim() || 'New question') + '.', true);
    var next = document.querySelector('[data-k="' + cssEsc(C.ptr(['forms', form, 'questions', Math.min(i, out.length - 1)]) + '#open') + '"]')
      || document.querySelector('[data-k="' + cssEsc(listKey(form) + '#add') + '"]');
    if (next) next.focus();
  }

  var dragFrom = null;
  function drag(li, form, i) {
    var head = li.querySelector('.ed-item-h');
    head.setAttribute('draggable', 'true');
    head.addEventListener('dragstart', function (e) {
      if (e.target.closest && e.target.closest('button:not(.ed-item-t), input, select')) { e.preventDefault(); return; }
      dragFrom = { form: form, i: i }; li.classList.add('drag');
      try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', form + '|' + i); } catch (x) { /* old browsers */ }
    });
    head.addEventListener('dragend', function () { li.classList.remove('drag'); dragFrom = null; });
    li.addEventListener('dragover', function (e) { if (dragFrom && dragFrom.form === form) { e.preventDefault(); li.classList.add('over'); } });
    li.addEventListener('dragleave', function () { li.classList.remove('over'); });
    li.addEventListener('drop', function (e) {
      e.preventDefault(); li.classList.remove('over');
      if (dragFrom && dragFrom.form === form && dragFrom.i !== i) move(form, dragFrom.i, i);
      dragFrom = null;
    });
  }

  window.SCEDITFORMS = {
    init: init,
    groupExtras: groupExtras,
    waiverNote: waiverNote,
    events: eventList,
    // for the tests
    picking: function () { return picking; }
  };
})();
