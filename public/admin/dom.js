/* SCDOM: the helpers every portal script shares, Editor Mode's files included. $ and $all, h (builds an element from
   a tag, attributes and children; strings become text), the New York time and date formats (when, day, clock,
   fmtClock), dollars and plural, and for the screens row (a dt and dd pair), oneLine, lower, stop, mailto,
   keepPlace and putBack (a redraw that moves neither the scroll place nor the focus), and place (step 20: puts a
   list of nodes in a box in order, leaving in place the ones already there), and ask (step 37: the kit's alert, for
   every question the portal asks before it does something), and photo (step 38: a picture of the site's, its
   optimized copies in srcset).

   Pure DOM and words: no state, no calls to the server. A classic script, loaded before every other portal file.
   Times are shown in America/New_York, where the events are. */
(function () {
  'use strict';
  // ---------------------------------------------------------------- small helpers
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // h('p', { class: 'x', text: 'y' }, [children]) builds an element. Strings become text nodes.
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    (kids || []).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  // Step 38: a photo or poster as an <img>: its JPEG in src, its AVIF or WebP copies in srcset at the widths the
  // place (public/shared/photos.js) is drawn at. m: a media item; attrs: the rest of the tag. src goes on last, so
  // no browser asks for the JPEG before it has read the others. One the optimizer refuses goes back to its JPEG.
  function photo(m, place, attrs) {
    var full = window.SCPHOTO.PLACES[place].file === 'full' && m.url, src = full || m.thumb_url;
    var img = h('img', attrs), p = window.SCPHOTO.cover(src, place, m.width, m.height, m.kind === 'video');
    if (p) { img.setAttribute('sizes', p.sizes); img.setAttribute('srcset', p.srcset); }
    img.setAttribute('src', src);
    return img;
  }

  var NY = 'America/New_York';
  var fmtWhen = new Intl.DateTimeFormat('en-US', { timeZone: NY, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  var fmtDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  var money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  /** year: with its year too when that is not this one, for the payments record, which goes back (step 49). */
  var fmtYear = new Intl.DateTimeFormat('en-US', { timeZone: NY, year: 'numeric' });
  function when(iso, year) {
    if (!iso) return '';
    // Postgres may write "2026-12-09 15:04:05.123456+00": read by the shared rule (public/shared/rules.js, step 22).
    var d = new Date(window.SCRULES.momentOf(iso));
    if (isNaN(d.getTime())) return '';
    var y = year ? fmtYear.format(d) : '', s = fmtWhen.format(d);
    return y && y !== fmtYear.format(new Date()) ? s.replace(',', ', ' + y + ',') : s;
  }
  function day(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    return m ? fmtDay.format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))) : (ymd || '');
  }
  function clock(hhmm) {
    var m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
    if (!m) return '';
    var hr = +m[1];
    return (hr % 12 || 12) + ':' + m[2] + (hr < 12 ? ' AM' : ' PM');
  }
  function dollars(cents) { return money.format((Number(cents) || 0) / 100); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  var fmtClock = new Intl.DateTimeFormat('en-US', { timeZone: NY, hour: 'numeric', minute: '2-digit' });

  // Before a redraw: the first row on screen and where it is, and the box that has the focus, so the redraw moves
  // neither. rowAttr names the attribute that marks a row; pick is the row to keep where it is, if one is asked for.
  function keepPlace(box, rowAttr, pick) {
    var keep = { id: null, top: 0, focus: null, start: null, end: null };
    pick = pick || $all('[' + rowAttr + ']', box).find(function (r) { return r.getBoundingClientRect().bottom > 0; });
    if (pick) { keep.id = pick.getAttribute(rowAttr); keep.top = pick.getBoundingClientRect().top; }
    var a = document.activeElement;
    if (a && box.contains(a) && a.getAttribute('data-k')) {
      keep.focus = a.getAttribute('data-k');
      if (/^(text|search|email|tel)$/.test(a.type)) { keep.start = a.selectionStart; keep.end = a.selectionEnd; }
    }
    return keep;
  }
  function putBack(box, rowAttr, keep) {
    if (keep.id && window.scrollY > 0) {
      var el = $('[' + rowAttr + '="' + keep.id + '"]', box);
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - keep.top);
    }
    if (!keep.focus) return;
    var f = $('[data-k="' + keep.focus + '"]', box);
    if (!f || f.disabled) return;
    f.focus({ preventScroll: true });
    if (keep.start != null && f.setSelectionRange) f.setSelectionRange(keep.start, keep.end);
  }
  function oneLine(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  // "Assigned to Cal P." and not "Assigned to Cal P..": a sentence ending in a name gets a full stop only if it has none.
  function stop(s) { return /[.!?]$/.test(s) ? s : s + '.'; }
  function lower(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : ''; }

  function mailto(email, subject) {
    var at = email.lastIndexOf('@');
    if (at < 1) return null;
    return 'mailto:' + encodeURIComponent(email.slice(0, at)) + '@' + encodeURIComponent(email.slice(at + 1)) +
      '?subject=' + encodeURIComponent(subject || 'Re: your message to Sunset Circuit');
  }

  /** A number that rolls its digits when it changes (step 47). name: whose number it is, for the next time it is drawn. */
  function num(text, name) { var b = h('b', { text: text }); window.SCLOOK.roll(b, text, name); return b; }
  function row(label, value) { return [h('dt', { text: label }), h('dd', null, [value])]; }

  // Step 20: makes the box's children the nodes given, in that order. A node already in its place is not touched (it
  // keeps its focus and anything typed in it); one no longer wanted goes; the rest are put in place.
  function place(box, nodes) {
    var wanted = new Set(nodes), at = box.firstChild;
    nodes.forEach(function (el) {
      while (at && !wanted.has(at)) { var gone = at; at = at.nextSibling; box.removeChild(gone); }
      if (el === at) { at = at.nextSibling; return; }
      box.insertBefore(el, at);
    });
    while (at) { var next = at.nextSibling; box.removeChild(at); at = next; }
  }

  // The kit's alert (step 37; before it, the browser's own box in 16 places): the question as its title, what will
  // happen in a line under it, Cancel first and the action last, a Ledge (never a second Sun). yes() runs only when the
  // action is pressed; Cancel, Escape and leaving the screen change nothing. The focus starts on Cancel and goes back to
  // what was pressed (o.from, or what has the focus), as it is drawn by then.
  //   o: { title, text, yes, no: 'Cancel', kicker: a small line over the title, from, id: 'ask-dlg' }
  function ask(o, yes) {
    var id = o.id || 'ask-dlg', from = o.from || document.activeElement, k = from && from.getAttribute && from.getAttribute('data-k');
    var old = document.getElementById(id);
    if (old) old.remove();
    var cancel = h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', text: o.no || 'Cancel', onclick: function () { dlg.close(); } });
    var dlg = h('dialog', { id: id, class: 'adm-dlg rm-dlg lk-window lk-solid', role: 'alertdialog', 'aria-labelledby': id + '-h', 'aria-describedby': id + '-s' }, [
      h('div', { class: 'adm-dlg-in' }, [
        h('header', { class: 'adm-dlg-h lk-head' }, [h('div', null, [o.kicker ? h('p', { class: 'kicker', text: o.kicker }) : null, h('h2', { id: id + '-h', text: o.title })])]),
        h('div', { class: 'adm-dlg-b' }, [
          h('p', { id: id + '-s', text: o.text }),
          h('div', { class: 'lk-alert-acts rm-acts' }, [cancel,
            h('button', { type: 'button', class: 'lk-btn lk-ledge lk-48', text: o.yes, onclick: function () { dlg.close(); yes(); } })])
        ])
      ])
    ]);
    function leave() { dlg.close(); }
    window.addEventListener('hashchange', leave);
    dlg.addEventListener('close', function () {
      window.removeEventListener('hashchange', leave);
      if ($('dialog[open]')) return; // the action asked again
      var back = from && document.body.contains(from) ? from : k ? $('[data-k="' + k + '"]') : null;
      if (back && !back.disabled && (!document.activeElement || document.activeElement === document.body)) back.focus();
    });
    document.body.appendChild(dlg);
    dlg.showModal();
    cancel.focus();
  }

  /** A field with its label over it and its hint under it. */
  function field(id, label, input, hint, bad) {
    if (hint && !input.hasAttribute('aria-describedby')) input.setAttribute('aria-describedby', id + '-hint');
    return h('div', { class: 'fld' + (bad ? ' lk-bad' : '') }, [h('label', { for: id, text: label }), input, hint ? h('p', { class: 'hint', id: id + '-hint', text: hint }) : null]);
  }
  /** A segmented row of radios: options as [value, words], the one picked, and what a choice does. k: their data-k. */
  function choices(k, options, picked, onpick, disabled) {
    return h('div', { class: 'lk-seg lk-40 lk-wrap ev-seg' }, options.map(function (o) {
      return h('label', null, [h('input', { type: 'radio', name: k, value: o[0], checked: picked === o[0], disabled: disabled, 'data-k': k + ':' + o[0], onchange: function () { onpick(o[0]); } }), o[1]]);
    }));
  }
  /** The date tile: the month over the day's number, in a well (hidden from screen readers: the line beside it has the
   *  whole date). */
  var fmtMon = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
  function dateTile(ymd, cls) {
    var d = /^\d{4}-\d{2}-\d{2}$/.test(ymd || '') && new Date(ymd);
    return h('span', { class: 'lk-date' + (cls || ''), 'aria-hidden': 'true' }, d ? [h('span', { text: fmtMon.format(d) }), h('span', { text: String(d.getUTCDate()) })] : []);
  }
  /** The page's own window of this id, made the first time: a click beside it closes it, and the focus goes back to the
   *  button it came from (k: its data-k) as it is then, for the list may have been drawn again meanwhile. */
  function dialog(attrs, k) {
    var d = document.getElementById(attrs.id);
    if (!d) {
      d = h('dialog', attrs);
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
      document.body.appendChild(d);
    }
    d.onclose = function () { var b = $('[data-k="' + k + '"]'); if (b) b.focus(); };
    return d;
  }

  /** What moves money by hand (step 47): the button is held for 0.9 seconds (SCLOOK.hold), and then yes() runs. words()
   *  answers the alert that asks the same where nothing can be held (a screen reader's click), or null when something is
   *  missing, which it has then said. */
  function hold(b, words, yes) {
    var asked = function () { var q = words(); if (q) { q.from = b; ask(q, yes); } };
    b.classList.add('lk-hold');
    b.setAttribute('data-lk-words', b.textContent);
    window.SCLOOK.hold(b, function () { if (words()) yes(); }, asked);
    return b;
  }

  // The In stamp (step 47). It comes down once, for the people the server has just said are in: a row drawn again within
  // that third of a second goes on from where the stamp is, and every later one shows it standing.
  var STAMP_MS = 340, cameIn = {};
  /** A change's answer goes into the screen's list: the sign-up as saved, or a new one at its end, and the event's
   *  totals. Who came in with it is stamped. */
  function putIn(data, d) {
    var is = d.registration, list = data.registrations;
    if (d.totals) data.totals = d.totals;
    if (!is) return;
    var was = list.find(function (x) { return x.id === is.id; }) || { people: [] };
    is.people.forEach(function (p) {
      if (p.checked_in_at && !was.people.some(function (o) { return o.id === p.id && o.checked_in_at; })) cameIn[p.id] = Date.now();
    });
    // Its pass email line, and its PayPal payments and its entries unless they changed, are not in the answer: the ones on screen stay.
    data.registrations = was.id ? list.map(function (x) { return x === was ? is : x; }) : list.concat(is);
    ['pass_email', 'paypal', 'entries', 'bitcoin'].forEach(function (k) { if (!(k in is) && k in was) is[k] = was[k]; });
  }
  /** "In", stamped, and when and by whom: what a checked-in person's row says. */
  function inLine(p) {
    var gone = Date.now() - (cameIn[p.id] || 0), s = h('span', { class: 'lk-stamp' + (gone < STAMP_MS ? ' lk-hit' : ''), text: 'In' });
    if (gone < STAMP_MS) s.style.setProperty('--at', -gone + 'ms');
    return [s, ' ' + when(p.checked_in_at) + (p.checked_in_by ? ' · ' + p.checked_in_by : '')];
  }

  /** An empty place (step 48): what will be there, and the one thing to do, a link: [its words, its address]. */
  function empty(text, to, tag) { return h(tag || 'div', { class: 'lk-empty lk-dash' }, [h('p', { text: text }), to ? h('p', null, [h('a', { class: 'lk-link', href: to[1], text: to[0] })]) : null]); }
  function held() { return !!$('[data-lk-held]'); }
  /** The ways of paying by hand, in the order they are asked, and each one's word. */
  var METHODS = [['cash', 'Cash'], ['card', 'Card'], ['paypal', 'PayPal'], ['venmo', 'Venmo'], ['zelle', 'Zelle'], ['bitcoin', 'Bitcoin'], ['other', 'Other']];
  /** The alert's words for money taken by hand. */
  function paidWords(cents, method, also) {
    return { title: 'Mark ' + dollars(cents) + ' paid by ' + method + '?', text: 'Do this once you have the money.' + (also ? ' ' + also : ''), yes: 'Mark paid' };
  }

  /** An entry of the payments record (step 49) in words: what moved, who did it and when. Money taken by hand on the
   *  event's own day was taken at the door. */
  function entryWords(e) {
    var by = e.by ? ' by ' + e.by : '', at = when(e.happened_at, true), said = 'Recorded' + by;
    if (e.kind === 'correction') said = 'Undone' + by;
    else if (e.kind === 'refund') said = (e.of_cents > e.amount_cents ? 'Refunded in part' : 'Refunded') + (by || (e.online ? ' in PayPal' : ''));
    else if (!by && e.online) said = 'Paid online with PayPal';
    else if (!by && e.source === 'bitcoin') said = 'Paid in bitcoin';
    else if (by && e.event && at && window.SCRULES.venueToday(new Date(window.SCRULES.momentOf(e.happened_at))) === e.event.event_date) {
      said = 'Taken at the door' + by; at = fmtClock.format(new Date(window.SCRULES.momentOf(e.happened_at)));
    }
    return said + (at ? ', ' + at : '');
  }
  /** Entries as lines, in the order given: how, how much (less than nothing when it went back), its words and its note. */
  function entryLines(list) {
    return h('ol', { class: 'pe' }, list.map(function (e) {
      return h('li', { class: e.kind === 'payment' ? null : 'back' }, [h('b', { text: METHOD_WORD[e.method] }),
        h('span', { class: 'pe-n', text: (e.kind === 'payment' ? '' : '\u2212') + dollars(e.amount_cents) }), h('span', { class: 'pe-w', text: entryWords(e) }),
        e.note ? h('span', { class: 'pe-w', text: 'Note: ' + e.note }) : null]);
    }));
  }

  var METHOD_WORD = Object.fromEntries(METHODS);
  window.SCDOM = { $: $, $all: $all, h: h, when: when, day: day, clock: clock, dollars: dollars, plural: plural,
    fmtClock: fmtClock, keepPlace: keepPlace, putBack: putBack, oneLine: oneLine, stop: stop, lower: lower,
    mailto: mailto, num: num, row: row, place: place, field: field, choices: choices, dateTile: dateTile, empty: empty, dialog: dialog, ask: ask, hold: hold, held: held, paidWords: paidWords, putIn: putIn, inLine: inLine, photo: photo,
    /** Under every payment's note: it is copied into the record, which nobody can change (steps 49 and 50). */
    NOTE_KEPT: 'Kept with the payment. Leave out phone numbers and anything private.', METHODS: METHODS, METHOD_WORD: METHOD_WORD, entryWords: entryWords, entryLines: entryLines };
})();
