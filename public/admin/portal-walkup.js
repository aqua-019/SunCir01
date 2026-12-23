/* Add a walk-up, on the door screen (step 24, owners and staff): someone signing up at the door. It asks what the
   public sign-up asks and no more, in three steps on the team member's phone:
     1. who (the team member, with them): each person's name and adult or youth (at most 8), the email the pass goes
        to, a phone number if they give one, the news box, and the sign-up form's questions as the public form asks
        them (SCRULES.questionsFor: per person, and once);
     2. the waiver (the person, holding the phone): the live version's waiver word for word, the guardian box when a
        youth is on it, photo permission, and their typed name. The words are the public sign-up's, from GET walkup;
     3. paying (the team member): the price comes from the event (the server works it out: nothing typed here sets it),
        paid now (press and hold the method) or Pays later, and Check them in now, on unless it is turned off. A free or
        hosted event skips paying.
   One request id per walk-up, so pressing again after no answer never adds it twice.

   Adds to SCPORTAL: walkUp, clearWalkUp. Takes from SCPORTAL: what portal.js adds.

   A classic script, loaded on demand with the door screen (admin.js, SCREEN_FILES). Every call to the server goes
   through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN, R = window.SCRULES;
  var D = window.SCDOM, P = window.SCPORTAL;
  var h = D.h, dollars = D.dollars, plural = D.plural, day = D.day;
  var handled = P.handled, isOwner = P.isOwner;

  var MAX_PEOPLE = 8;
  var METHODS = [['cash', 'Cash'], ['card', 'Card'], ['paypal', 'PayPal'], ['venmo', 'Venmo'], ['zelle', 'Zelle'], ['bitcoin', 'Bitcoin'], ['other', 'Other']];
  var NOT_READY = 'Walk-ups aren\'t ready yet.';
  var SIGN_FIELDS = ['waiver_agreed', 'guardian_confirmed', 'waiver_name', 'photo_permission'];

  var wu = null;

  function fill(src, vars) {
    if (window.SCRICH && window.SCRICH.fill) return window.SCRICH.fill(src, vars);
    return String(src == null ? '' : src).replace(/\{(\w+)\}/g, function (m, k) { return vars && vars[k] != null ? String(vars[k]) : m; });
  }
  // A rich word (a question's help) as nodes: bold and highlighted text kept, a link shown as its words.
  function richNodes(src) {
    if (!window.SCRICH || !window.SCRICH.parse) return [String(src || '')];
    return window.SCRICH.parse(String(src || '')).parts.map(function (p) {
      if (p.t === 'br') return h('br');
      if (p.t === 'b') return h('b', { text: fill(p.s) });
      return fill(p.s);
    });
  }

  function walkUp(host, opts) {
    wu = { host: host, opts: opts, slug: opts.slug, form: null, step: 'who', rid: A.newId(), busy: false, err: null, field: null, full: false,
      people: [{ name: '', division: 'adult', answers: {} }], email: '', phone: '', news: false, answers: {},
      agree: false, guardian: false, photo: false, sig: '', checkIn: true, loadFailed: false };
    draw();
    loadForm(wu);
  }

  function clearWalkUp() {
    if (wu && wu.host) wu.host.textContent = '';
    wu = null;
  }

  function loadForm(mine) {
    A.walkUpForm(mine.slug).then(function (res) {
      if (wu !== mine) return;
      if (res.ok && res.data) { mine.form = res.data; mine.loadFailed = false; }
      else if (!handled(res)) { mine.loadFailed = res.status === 0 ? 'The walk-up form could not load: no answer came. Check the signal.' : (A.errorOf(res).message || 'The walk-up form could not load.'); }
      draw();
      var first = mine.host.querySelector('input:not([type=hidden]), button.btn');
      if (first) first.focus();
    });
  }

  function cancel() {
    var mine = wu;
    clearWalkUp();
    if (mine) mine.opts.cancel();
  }

  // ---------------------------------------------------------------- what applies
  function youthAll() { return wu.people.filter(function (p) { return p.division === 'youth'; }); }
  function youthOthers() { return wu.people.filter(function (p, i) { return i > 0 && p.division === 'youth'; }); }
  function otherAdults() { return wu.people.filter(function (p, i) { return i > 0 && p.division === 'adult'; }); }
  function names(list) { return list.map(function (p) { return p.name.trim() || wu.form.consent.unnamed; }).join(', '); }
  function personQs(p) { return R.questionsFor(wu.form.questions, { event: wu.slug, division: p.division }); }
  function onceQs() { return R.questionsFor(wu.form.questions, { event: wu.slug }); }

  function totalCents() {
    var e = wu.form.event;
    if (e.kind !== 'paid') return 0;
    return wu.people.reduce(function (sum, p) { return sum + (p.division === 'youth' ? e.fee_youth_cents : e.fee_adult_cents); }, 0);
  }

  // ---------------------------------------------------------------- drawing
  function draw() {
    var host = wu.host, keep = document.activeElement && host.contains(document.activeElement) ? document.activeElement.id : null;
    host.textContent = '';
    var kids;
    if (!wu.form) kids = wu.loadFailed ? failedKids() : [h('h2', { text: 'Add a walk-up' }), h('p', { class: 'hint', text: 'Loading the form…' })];
    else if (!wu.form.ready) kids = closedKids(NOT_READY);
    else if (wu.form.event.event_date < wu.form.today) kids = closedKids('This event has already taken place.');
    else if (wu.form.event.status !== 'open') kids = closedKids('Sign-ups for this event are not open, so a walk-up cannot be added.');
    else kids = wu.step === 'sign' ? signKids() : wu.step === 'pay' ? payKids() : whoKids();
    kids.forEach(function (k) { if (k) host.appendChild(k); });
    if (keep && document.getElementById(keep)) document.getElementById(keep).focus();
  }

  function failedKids() {
    return [h('h2', { text: 'Add a walk-up' }), h('p', { class: 'msg-err', role: 'alert', text: wu.loadFailed }),
      h('div', { class: 'wu-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Back', onclick: cancel }),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: 'Try again', onclick: function () { wu.loadFailed = false; draw(); loadForm(wu); } })
      ])];
  }

  function closedKids(text) {
    return [h('h2', { text: 'Add a walk-up' }), h('p', { class: 'notice', role: 'alert', text: text }),
      isOwner() && text !== NOT_READY ? h('p', null, [h('a', { href: '#event/' + wu.slug + '/details', text: 'Open the event\'s Details' })]) : null,
      h('div', { class: 'wu-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Back to the door', onclick: cancel })])];
  }

  function errorBox() {
    if (!wu.err) return null;
    var kids = [wu.err];
    if (wu.full && isOwner()) kids.push(' ', h('a', { href: '#event/' + wu.slug + '/details', text: 'Raise the capacity in Details' }));
    return h('p', { class: 'msg-err', role: 'alert', tabindex: '-1' }, kids);
  }

  function rail(n) { return h('p', { class: 'wu-rail', text: 'Step ' + n + ' of 3' }); }

  // ---- 1. who
  function whoKids() {
    var form = h('form', { class: 'wu-form', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      readWho(form);
      var bad = checkWho();
      if (bad) return problem(bad[0], bad[1]);
      go('sign');
    } }, [
      errorBox(),
      h('div', { class: 'wu-people' }, wu.people.map(function (p, i) { return personBox(p, i); })),
      wu.people.length < MAX_PEOPLE ? h('button', { type: 'button', class: 'lk-btn lk-clear lk-40 wu-add', text: 'Add a person', onclick: function () {
        readWho(form);
        wu.people.push({ name: '', division: 'adult', answers: {} });
        draw();
        var n = document.getElementById('wu-n-' + (wu.people.length - 1));
        if (n) n.focus();
      } }) : h('p', { class: 'hint', text: 'Up to ' + MAX_PEOPLE + ' people on one sign-up.' }),
      fld('wu-email', 'Email, for the pass', h('input', { id: 'wu-email', class: 'lk-field', type: 'email', maxlength: '254', autocomplete: 'off', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', value: wu.email })),
      fld('wu-phone', 'Phone (optional)', h('input', { id: 'wu-phone', class: 'lk-field', type: 'tel', maxlength: '30', autocomplete: 'off', inputmode: 'tel', value: wu.phone })),
      tickBox('wu-news', wu.news, wu.form.consent.news, wu.form.consent.news_hint),
      h('div', { class: 'wu-qs' }, onceQs().map(function (q) { return qField(q, 'wu-q-', wu.answers[q.id]); })),
      h('div', { class: 'wu-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Cancel', onclick: cancel }),
        h('button', { type: 'submit', class: 'lk-btn lk-sun lk-48', text: 'Next: hand them the phone' })
      ])
    ]);
    return [h('h2', { text: 'Add a walk-up' }), rail(1), h('p', { class: 'hint', text: 'Fill this in with them. Then hand them the phone to read and sign the waiver.' }), form];
  }

  function personBox(p, i) {
    var div = h('div', { class: 'lk-seg lk-40 lk-fill' }, [['adult', 'Adult'], ['youth', 'Youth']].map(function (d) {
      return h('label', null, [h('input', { type: 'radio', name: 'wu-d-' + i, id: 'wu-d-' + i + '-' + d[0], value: d[0], checked: p.division === d[0], onchange: function () {
        var form = wu.host.querySelector('form');
        readWho(form);
        p.division = d[0];
        draw();
      } }), d[1]]);
    }));
    return h('fieldset', { class: 'wu-person' }, [
      h('legend', { text: wu.people.length > 1 ? 'Person ' + (i + 1) : 'Who is signing up' }),
      fld('wu-n-' + i, 'Name', h('input', { id: 'wu-n-' + i, class: 'lk-field', type: 'text', maxlength: '80', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', value: p.name })),
      h('fieldset', { class: 'fld wu-div' }, [h('legend', { class: 'lbl', text: 'Adult or youth' }), div]),
      h('div', { class: 'wu-qs' }, personQs(p).map(function (q) { return qField(q, 'wu-p' + i + '-', p.answers[q.id]); })),
      i > 0 ? h('button', { type: 'button', class: 'lk-btn lk-ledge lk-32', text: 'Remove ' + (p.name.trim() || 'this person'), onclick: function () {
        readWho(wu.host.querySelector('form'));
        wu.people.splice(i, 1);
        draw();
      } }) : null
    ]);
  }

  function fld(id, label, input, hint) {
    return h('div', { class: 'fld' }, [h('label', { for: id, text: label }), input, hint ? h('span', { class: 'hint', text: hint }) : null]);
  }
  function tickBox(id, on, bold, small) {
    return h('label', { class: 'chk' }, [h('input', { type: 'checkbox', class: 'lk-check', id: id, checked: !!on }), h('span', null, [h('b', { text: bold }), small ? h('small', { text: small }) : null])]);
  }

  // One question, as the public form asks it (public/ui.js qOne): the same kinds of box, in the portal's look.
  function qField(q, prefix, v) {
    var id = prefix + q.id, opts = Array.isArray(q.options) ? q.options : [];
    var label = q.label + (q.required ? '' : ' (optional)');
    var help = q.help ? h('span', { class: 'hint', id: id + '-h' }, richNodes(q.help)) : null;
    var described = q.help ? id + '-h' : null;
    if (q.type === 'choice' || q.type === 'choices') {
      var many = q.type === 'choices', got = many ? (Array.isArray(v) ? v : []) : v;
      return h('fieldset', { class: 'fld qn', 'data-qf': id, 'aria-describedby': described }, [h('legend', { class: 'lbl', text: label }), help].concat(opts.map(function (o) {
        var on = many ? got.indexOf(o.id) >= 0 : got === o.id;
        return h('label', { class: 'chk' }, [h('input', { type: many ? 'checkbox' : 'radio', class: many ? 'lk-check' : 'lk-radio', name: id, id: id + '-' + o.id, value: o.id, checked: on }), h('span', null, [h('b', { text: o.label })])]);
      })));
    }
    if (q.type === 'tick') {
      return h('div', { class: 'fld qn', 'data-qf': id }, [h('label', { class: 'chk' }, [h('input', { type: 'checkbox', class: 'lk-check', id: id, checked: v === true, 'aria-describedby': described }),
        h('span', null, [h('b', { text: q.label })])]), help]);
    }
    var input;
    if (q.type === 'long') input = h('textarea', { id: id, rows: '3', maxlength: '1000', 'aria-describedby': described });
    else if (q.type === 'date') input = h('input', { id: id, type: 'date', min: q.from || null, max: q.to || null, 'aria-describedby': described });
    else if (q.type === 'number') input = h('input', { id: id, type: 'text', maxlength: '9', inputmode: typeof q.min === 'number' && q.min >= 0 ? 'numeric' : null, autocomplete: 'off', 'aria-describedby': described });
    else input = h('input', { id: id, type: 'text', maxlength: '120', autocomplete: 'off', 'aria-describedby': described });
    input.value = v == null ? '' : String(v);
    return h('div', { class: 'fld qn', 'data-qf': id }, [h('label', { for: id, text: label }), input, help]);
  }

  // The answers as they stand: { <id>: value }. A whole number goes as a number; anything else as typed, for the
  // server to check against its own copy of the questions.
  function qRead(list, prefix, root) {
    var out = {};
    list.forEach(function (q) {
      var id = prefix + q.id;
      if (!root.querySelector('[data-qf="' + id + '"]')) return;
      if (q.type === 'choice') { var c = root.querySelector('input[name="' + id + '"]:checked'); out[q.id] = c ? c.value : null; }
      else if (q.type === 'choices') out[q.id] = Array.prototype.map.call(root.querySelectorAll('input[name="' + id + '"]:checked'), function (x) { return x.value; });
      else if (q.type === 'tick') out[q.id] = !!(document.getElementById(id) && document.getElementById(id).checked);
      else {
        var n = document.getElementById(id), t = n ? n.value.trim() : '';
        out[q.id] = t === '' ? null : q.type === 'number' && /^-?\d{1,7}$/.test(t) ? Number(t) : t;
      }
    });
    return out;
  }

  function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }
  function ticked(id) { var el = document.getElementById(id); return !!(el && el.checked); }

  function readWho(form) {
    if (!form) return;
    wu.people.forEach(function (p, i) {
      if (document.getElementById('wu-n-' + i)) p.name = val('wu-n-' + i);
      var d = form.querySelector('input[name="wu-d-' + i + '"]:checked');
      if (d) p.division = d.value;
      var a = qRead(personQs(p), 'wu-p' + i + '-', form);
      Object.keys(a).forEach(function (k) { p.answers[k] = a[k]; });
    });
    wu.email = val('wu-email');
    wu.phone = val('wu-phone');
    wu.news = ticked('wu-news');
    var once = qRead(onceQs(), 'wu-q-', form);
    Object.keys(once).forEach(function (k) { wu.answers[k] = once[k]; });
  }

  // What can be told here before sending; the server checks everything again, the questions included.
  function checkWho() {
    for (var i = 0; i < wu.people.length; i++) {
      if (!wu.people[i].name.trim()) return ['wu-n-' + i, 'Add a name for ' + (wu.people.length > 1 ? 'person ' + (i + 1) : 'the person signing up') + '.'];
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(wu.email.trim())) return ['wu-email', 'Add the email the pass goes to.'];
    return null;
  }

  function problem(id, text, full) {
    wu.err = text;
    wu.full = !!full;
    draw();
    var el = id && (document.getElementById(id) || wu.host.querySelector('[data-qf="' + id + '"] input'));
    if (el) el.focus();
    else if (wu.host.querySelector('.msg-err')) wu.host.querySelector('.msg-err').focus();
  }

  function go(step) {
    wu.step = step;
    wu.err = null;
    wu.full = false;
    draw();
    var head = wu.host.querySelector('h2');
    if (head) { head.setAttribute('tabindex', '-1'); head.focus(); }
    window.scrollTo(0, 0);
  }

  // ---- 2. the waiver, on the phone in the person's hand
  function signKids() {
    var c = wu.form.consent, w = wu.form.waiver, ms = youthAll(), ys = youthOthers(), oa = otherAdults();
    var first = (wu.people[0].name.trim() || c.unnamed).split(' ')[0];
    var form = h('form', { class: 'wu-form wu-sign', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      readSign();
      if (!wu.agree) return problem('wu-agree', 'Tick the box to agree to the waiver.');
      if (ms.length && !wu.guardian) return problem('wu-guard', 'Tick the guardian box to sign for the kids.');
      if (wu.sig.trim().length < 3) return problem('wu-sig', 'Type your full name to sign.');
      go('pay');
    } }, [
      errorBox(),
      h('div', { class: 'waiver wu-waiver' }, [h('h3', { text: w.title }), h('p', { text: w.text }), h('p', { class: 'wu-full', text: w.full })]),
      tickBox('wu-agree', wu.agree, c.agree),
      ms.length ? tickBox('wu-guard', wu.guardian, fill(c.guardian, { names: names(ms) }), c.guardian_hint) : null,
      oa.length ? h('p', { class: 'note', text: fill(c.others, { names: names(oa) }) }) : null,
      h('div', { class: 'waiver photo' }, [h('h3', { text: c.photo_title }), h('p', { text: c.photo_text }), ys.length ? h('p', { text: c.photo_kids }) : null]),
      tickBox('wu-photo', wu.photo, fill(c.photo_agree, { who: ys.length ? fill(c.photo_me_and, { names: names(ys) }) : c.photo_me }), c.photo_hint),
      fld('wu-sig', c.sig, h('input', { id: 'wu-sig', class: 'lk-field', type: 'text', maxlength: '80', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', value: wu.sig })),
      h('div', { class: 'wu-acts' }, [
        h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: 'Back', onclick: function () { readSign(); go('who'); } }),
        h('button', { type: 'submit', class: 'lk-btn lk-sun lk-48', text: 'Signed: hand the phone back' })
      ])
    ]);
    return [
      h('h2', { text: 'Read and sign' }), rail(2),
      h('div', { class: 'wu-hand' }, [
        h('p', { class: 'wu-hand-h', text: 'Hand the phone to ' + first + '.' }),
        h('p', { text: 'Please read the waiver, tick the boxes and type your full name to sign. Then hand the phone back to the team.' })
      ]),
      form
    ];
  }

  function readSign() {
    if (!document.getElementById('wu-agree')) return;
    wu.agree = ticked('wu-agree');
    wu.guardian = ticked('wu-guard');
    wu.photo = ticked('wu-photo');
    wu.sig = val('wu-sig');
  }

  // ---- 3. paying and checking in
  function payKids() {
    var e = wu.form.event, total = totalCents(), nA = wu.people.length - youthAll().length, nY = youthAll().length;
    var counts = [nA ? plural(nA, 'adult', 'adults') : null, nY ? nY + ' youth' : null].filter(Boolean).join(' and ');
    var kids = [
      h('h2', { text: 'Paying' }), rail(3),
      errorBox(),
      h('div', { class: 'lk-panel wu-sum' }, [
        h('p', null, [h('b', { text: names(wu.people) })]),
        h('p', { class: 'hint', text: counts + ' · ' + e.name + ' · ' + day(e.event_date) }),
        total > 0 ? h('p', { class: 'wu-total' }, ['Total ', h('b', { class: 'lk-num', text: dollars(total) })])
          : h('p', { class: 'wu-total' }, [h('b', { text: e.kind === 'hosted' ? 'Hosted event: nothing to pay.' : 'Free: nothing to pay.' })])
      ]),
      h('label', { class: 'chk' }, [h('input', { type: 'checkbox', class: 'lk-check', id: 'wu-in', checked: wu.checkIn, onchange: function (ev) { wu.checkIn = ev.target.checked; } }),
        h('span', null, [h('b', { text: 'Check them in now' }), h('small', { text: 'Everyone on this sign-up.' })])])
    ];
    if (wu.busy) kids.push(h('p', { class: 'reg-saving', role: 'status', text: 'Saving the walk-up…' }));
    if (total > 0) {
      kids.push(h('div', { class: 'owes wu-pay', role: 'group', 'aria-label': 'Paid now' }, [
        h('p', { class: 'owes-lbl', text: 'Paid now? Press and hold how they paid, and the walk-up is saved:' }),
        h('div', { class: 'methods door-methods' }, METHODS.map(function (m) {
          return D.hold(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', id: 'wu-pay-' + m[0], 'data-k': 'wu-pay-' + m[0], disabled: wu.busy, text: m[1], 'aria-label': 'Paid by ' + m[1] + ': add the walk-up' }),
            function () { return D.paidWords(total, m[1], 'The walk-up is saved with it.'); }, function () { send(m[0]); });
        })),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48 still-owes', id: 'wu-later', disabled: wu.busy, text: 'Pays later: add the walk-up', onclick: function () { send(null); } })
      ]));
    } else {
      kids.push(h('button', { type: 'button', class: 'lk-btn lk-sun lk-48 wu-add-now', id: 'wu-add', disabled: wu.busy, text: 'Add the walk-up', onclick: function () { send(null); } }));
    }
    kids.push(h('div', { class: 'wu-acts' }, [h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', disabled: wu.busy, text: 'Back', onclick: function () { go('sign'); } })]));
    return kids;
  }

  // ---------------------------------------------------------------- sending
  function body(paid) {
    return {
      request_id: wu.rid,
      event: wu.slug,
      site_version: wu.form.site_version,
      people: wu.people.map(function (p) { return { name: p.name.trim(), division: p.division, answers: pick(personQs(p), p.answers) }; }),
      email: wu.email.trim(),
      phone: wu.phone.trim() || null,
      news_opt_in: wu.news,
      answers: pick(onceQs(), wu.answers),
      waiver_agreed: wu.agree,
      guardian_confirmed: youthAll().length ? wu.guardian : false,
      waiver_name: wu.sig.trim(),
      photo_permission: wu.photo,
      paid: paid,
      check_in: wu.checkIn
    };
  }
  // Only the answers to the questions that apply now (a division changed after answering drops the old ones).
  function pick(list, answers) {
    var out = {};
    list.forEach(function (q) { if (Object.prototype.hasOwnProperty.call(answers, q.id)) out[q.id] = answers[q.id]; });
    return out;
  }

  function send(paid) {
    var mine = wu;
    if (mine.busy) return;
    mine.busy = true;
    mine.err = null;
    mine.full = false;
    draw();
    A.addWalkUp(body(paid)).then(function (res) {
      if (wu !== mine) return;
      mine.busy = false;
      if (res.ok && res.data) {
        var done = mine.opts.done;
        clearWalkUp();
        return done(res.data);
      }
      if (handled(res)) return draw();
      var err = A.errorOf(res);
      if (res.status === 0) {
        mine.err = 'Not confirmed: no answer came, so the walk-up may not have been saved. Press the same button again when there is signal: it is never added twice.';
        return problem(null, mine.err);
      }
      if (err.code === 'walkups_not_ready') { mine.form.ready = false; return draw(); }
      if (err.code === 'request_conflict') return problem(null, 'This walk-up was already saved with other details. Check the sign-ups list before adding it again.');
      var field = err.field || '';
      var to = /^(people|email|phone|news_opt_in|answers)/.test(field) ? 'who' : SIGN_FIELDS.indexOf(field) >= 0 ? 'sign' : 'pay';
      mine.step = to;
      problem(fieldId(field), err.message || 'The walk-up could not be saved.', err.code === 'event_full');
    });
  }

  // The box a refusal's field names: people.0.name, people.1.answers.q3, answers.q2, email, waiver_name …
  function fieldId(field) {
    var m;
    if ((m = /^people\.(\d+)\.answers\.(.+)$/.exec(field))) return 'wu-p' + m[1] + '-' + m[2];
    if ((m = /^people\.(\d+)\.(name|division)$/.exec(field))) return m[2] === 'name' ? 'wu-n-' + m[1] : 'wu-d-' + m[1] + '-adult';
    if ((m = /^answers\.(.+)$/.exec(field))) return 'wu-q-' + m[1];
    return { email: 'wu-email', phone: 'wu-phone', news_opt_in: 'wu-news', waiver_agreed: 'wu-agree', guardian_confirmed: 'wu-guard',
      waiver_name: 'wu-sig', photo_permission: 'wu-photo' }[field] || null;
  }

  P.add({ walkUp: walkUp, clearWalkUp: clearWalkUp });
})();
