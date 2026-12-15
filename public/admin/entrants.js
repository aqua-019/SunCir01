/* SCENTRANTS: the event screen's search, filters and sorting. Pure functions over the sign-ups GET event answers, with
   no DOM and no calls, so test/admin-entrants-page.test.js can run them in Node. A classic script: load it before
   admin.js. */
(function (root) {
  'use strict';

  // "sc-7k4m xr9w-h3ay" -> "SC7K4MXR9WH3AY": a pass code with its dashes, spaces and case taken away.
  function normCode(s) { return String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); }

  // Lower case with accents taken away, so "jose" finds "José".
  function fold(s) {
    var t = String(s || '').toLowerCase();
    return t.normalize ? t.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : t;
  }

  function digits(s) { return String(s || '').replace(/\D/g, ''); }

  // True when the sign-up matches what was typed in the one search box: a name (anyone on it, or the waiver name),
  // an email address, a phone number, or a pass code. A pass code matches with or without its dashes, in any case,
  // whole or by its last four or more characters. From step 15 also an answer to the forms' questions, as shown (the
  // sign-up's own or anyone's on it), and from step 25 a word in the team's note.
  function answerTexts(reg) {
    var out = [];
    function add(list) { (list || []).forEach(function (a) { if (a && a.shown) out.push(a.shown); }); }
    add(reg.answers);
    (reg.people || []).forEach(function (p) { add(p.answers); });
    return out;
  }
  function matches(reg, query) {
    var q = String(query || '').trim();
    if (!q) return true;
    var f = fold(q);
    var names = (reg.people || []).map(function (p) { return p.name; }).concat(reg.waiver_name || []).concat(answerTexts(reg)).concat(reg.team_note || []);
    for (var i = 0; i < names.length; i++) if (fold(names[i]).indexOf(f) >= 0) return true;
    if (reg.contact_email && reg.contact_email.toLowerCase().indexOf(q.toLowerCase()) >= 0) return true;
    var d = digits(q);
    if (d.length >= 3 && /^[\d\s()+.\-]+$/.test(q) && digits(reg.contact_phone).indexOf(d) >= 0) return true;
    var c = normCode(q);
    if (c.length >= 4) {
      var code = normCode(reg.pass_code);
      if (code.slice(-c.length) === c) return true;
    }
    return false;
  }

  function inCount(reg) { return (reg.people || []).filter(function (p) { return !!p.checked_in_at; }).length; }
  function allIn(reg) { return reg.people.length > 0 && inCount(reg) === reg.people.length; }

  var FILTERS = {
    all: function () { return true; },
    not_in: function (r) { return !allIn(r); },
    unpaid: function (r) { return r.payment_status === 'unpaid'; },
    no_photos: function (r) { return !r.photo_permission; }
  };

  function filter(list, query, which) {
    var keep = FILTERS[which] || FILTERS.all;
    return list.filter(function (r) { return keep(r) && matches(r, query); });
  }

  var collator = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('en', { sensitivity: 'base', numeric: true }) : null;
  function textCmp(a, b) {
    a = a == null ? '' : String(a); b = b == null ? '' : String(b);
    if (!a !== !b) return a ? -1 : 1; // empty values last
    return collator ? collator.compare(a, b) : (a < b ? -1 : a > b ? 1 : 0);
  }
  function numCmp(a, b) { return (a || 0) - (b || 0); }
  var PAY_ORDER = { unpaid: 0, paid: 1, comp: 2, refunded: 3, free: 4 };

  // The grid's columns, and how each one sorts.
  var SORTS = {
    names: function (a, b) { return textCmp(a.people[0] && a.people[0].name, b.people[0] && b.people[0].name); },
    people: function (a, b) { return numCmp(a.people.length, b.people.length); },
    email: function (a, b) { return textCmp(a.contact_email, b.contact_email); },
    phone: function (a, b) { return textCmp(a.contact_phone, b.contact_phone); },
    paid: function (a, b) { return numCmp(PAY_ORDER[a.payment_status], PAY_ORDER[b.payment_status]); },
    how: function (a, b) { return textCmp(a.payment_method, b.payment_method); },
    total: function (a, b) { return numCmp(a.total_cents, b.total_cents); },
    checked_in: function (a, b) { return numCmp(inCount(a) / (a.people.length || 1), inCount(b) / (b.people.length || 1)); },
    photos: function (a, b) { return numCmp(a.photo_permission ? 1 : 0, b.photo_permission ? 1 : 0); },
    pass: function (a, b) { return textCmp(a.pass_code, b.pass_code); },
    signed_up: function (a, b) { return textCmp(a.signed_up_at, b.signed_up_at); }
  };

  // A sorted copy. dir is 1 (ascending) or -1. Ties keep sign-up order, so the list never jumps about.
  function sort(list, key, dir) {
    var by = SORTS[key] || SORTS.names, d = dir === -1 ? -1 : 1;
    return list.map(function (r, i) { return { r: r, i: i }; }).sort(function (x, y) {
      return by(x.r, y.r) * d || SORTS.signed_up(x.r, y.r) || x.i - y.i;
    }).map(function (x) { return x.r; });
  }

  root.SCENTRANTS = { normCode: normCode, fold: fold, matches: matches, inCount: inCount, allIn: allIn, filter: filter, sort: sort, SORTS: Object.keys(SORTS) };
})(typeof window !== 'undefined' ? window : globalThis);
