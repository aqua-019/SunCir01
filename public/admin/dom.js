/* SCDOM: the helpers every portal script shares, Editor Mode's files included. $ and $all, h (builds an element from
   a tag, attributes and children; strings become text), the New York time and date formats (when, day, clock,
   fmtClock), dollars and plural, and for the screens row (a dt and dd pair), oneLine, lower, stop, mailto,
   keepPlace and putBack (a redraw that moves neither the scroll place nor the focus), and place (step 20: puts a
   list of nodes in a box in order, leaving in place the ones already there).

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

  var NY = 'America/New_York';
  var fmtWhen = new Intl.DateTimeFormat('en-US', { timeZone: NY, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  var fmtDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  var money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  function when(iso) {
    if (!iso) return '';
    // Postgres may write "2026-12-09 15:04:05.123456+00": make it an ISO string Date reads everywhere.
    var d = new Date(String(iso).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
    return isNaN(d.getTime()) ? '' : fmtWhen.format(d);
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
  // neither. rowAttr names the attribute that marks a row.
  function keepPlace(box, rowAttr) {
    var keep = { id: null, top: 0, focus: null, start: null, end: null };
    var rows = $all('[' + rowAttr + ']', box);
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getBoundingClientRect().bottom > 0) { keep.id = rows[i].getAttribute(rowAttr); keep.top = rows[i].getBoundingClientRect().top; break; }
    }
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

  window.SCDOM = { $: $, $all: $all, h: h, when: when, day: day, clock: clock, dollars: dollars, plural: plural,
    fmtClock: fmtClock, keepPlace: keepPlace, putBack: putBack, oneLine: oneLine, stop: stop, lower: lower,
    mailto: mailto, row: row, place: place };
})();
