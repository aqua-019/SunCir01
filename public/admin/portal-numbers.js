/* Numbers (#numbers, owners and staff; step 27): sign-ups over time for one event, with past events laid over it,
   and each event's numbers. Owners also see how people paid, the people who came back, and can download the numbers
   as CSV.

   The address is #numbers, #numbers/<slug> or #numbers/<slug>?compare=<slug>,<slug>, so a reload stays put. One request
   (GET numbers) draws the whole screen; every number on it is one the server sent: the browser works none out.

   Adds to SCPORTAL: loadNumbers. Takes from SCPORTAL: what portal.js adds, as listed below. Uses SCCHARTS (charts.js,
   loaded before this file) for the chart's shapes.

   A classic script, loaded on demand by admin.js (SCREEN_FILES). Every call to the server goes through window.SCADMIN
   (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN, C = window.SCCHARTS;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, h = D.h, day = D.day, dollars = D.dollars, plural = D.plural;
  var state = P.state, bound = P.bound, loading = P.loading, loaded = P.loaded,
    failed = P.failed, messageFor = P.messageFor;
  var SVG = 'http://www.w3.org/2000/svg';
  var COMPARE_MAX = 3;

  // This screen's state: the answer on screen, the event and the past events asked for, and whether the tables show.
  var nb = { data: null, event: null, compare: [], tables: false, model: null, seq: 0, pay: {}, refocus: null };

  var KIND_WORD = {
    at_checkin: 'Paid at check-in', online: 'Paid online with PayPal', part_refunded: 'Given back in part', removed: 'From sign-ups removed since',
    comp: 'Comp', free: 'Free', refunded: 'Refunded', unpaid: 'Still unpaid', test: 'Test payments'
  };
  var METHOD_WORD = { cash: 'cash', card: 'card', paypal: 'PayPal', venmo: 'Venmo', zelle: 'Zelle', bitcoin: 'Bitcoin', other: 'other', none: 'not recorded' };

  // ---------------------------------------------------------------- the address
  function addressOf(event, compare) {
    if (!event) return '#numbers';
    return '#numbers/' + event + (compare && compare.length ? '?compare=' + compare.join(',') : '');
  }
  // A change made on this screen: the address follows without a new page in the history or a jump to the top.
  function go(event, compare) {
    if (window.history && history.replaceState) history.replaceState(null, '', addressOf(event, compare));
    loadNumbers(event, compare);
  }

  // ---------------------------------------------------------------- loading
  // event: a slug, or null for the next event; compare: past events' slugs. With no arguments (Refresh), the same again.
  function loadNumbers(event, compare) {
    if (event !== undefined) { nb.event = event || null; nb.compare = (compare || []).slice(0, COMPARE_MAX); }
    var mine = ++nb.seq;
    var host = bound('numbers')[0];
    document.title = 'Numbers · Sunset Circuit Team';
    loading();
    host.setAttribute('aria-busy', 'true');
    return A.numbers(nb.event, nb.compare).then(function (res) {
      if (mine !== nb.seq || state.screen !== 'numbers') return;
      host.removeAttribute('aria-busy');
      if (!res.ok || !res.data) {
        var code = A.errorOf(res).code;
        if (code === 'not_ready' || code === 'not_found') {
          host.textContent = '';
          host.appendChild(h('p', { class: 'notice', text: messageFor(res) }));
          if (code === 'not_found') host.appendChild(h('p', null, [h('a', { href: '#numbers', text: 'Show the next event' })]));
        }
        return failed(res);
      }
      nb.data = res.data;
      draw();
      loaded();
    });
  }

  // ---------------------------------------------------------------- drawing
  // Step 34: the event as a filled select, the past events to lay over it as filter chips, the chart in a panel, the
  // event's numbers in wells, each event as a row, and (owners) how people paid as a bar with its shares in words.
  function draw() {
    var d = nb.data, host = bound('numbers')[0];
    var chosen = d.signups && d.signups.chosen;
    host.textContent = '';
    if (!chosen) {
      host.appendChild(D.empty('No events yet. Numbers start once an event is on the site.', ['See Events', '#events']));
      return;
    }
    var ev = d.events.filter(function (e) { return e.slug === chosen.slug; })[0];
    host.appendChild(picker(d, chosen));
    host.appendChild(compareBox(d, chosen));
    host.appendChild(chartCard(d, chosen));
    if (ev) host.appendChild(tiles(ev, d.events));
    host.appendChild(eventsList(d));
    if (d.owner && d.payments) host.appendChild(paymentsCard(d, chosen));
    if (d.owner && d.returning) host.appendChild(returningCard(d.returning));
    if (d.owner) host.appendChild(csvLine());
    drawChart();
    if (nb.refocus) {
      var back = host.querySelector('[data-k="' + nb.refocus + '"]');
      nb.refocus = null;
      if (back && !back.disabled) back.focus();
    }
  }

  function picker(d, chosen) {
    var sel = h('select', { id: 'nb-event', class: 'lk-field', onchange: function (e) {
      var slug = e.target.value;
      go(slug, nb.compare.filter(function (c) { return c !== slug; }));
    } });
    [['Coming up', true], ['Past', false]].forEach(function (g) {
      var list = d.events.filter(function (e) { return e.upcoming === g[1]; });
      if (!list.length) return;
      var group = h('optgroup', { label: g[0] });
      list.forEach(function (e) {
        group.appendChild(h('option', { value: e.slug, selected: e.slug === chosen.slug, text: e.name + ' · ' + day(e.event_date) }));
      });
      sel.appendChild(group);
    });
    return h('div', { class: 'fld nb-pick' }, [h('label', { for: 'nb-event', text: 'Event' }), h('span', { class: 'lk-select' }, [sel])]);
  }

  // The event's numbers, each in a well: the number, its words, and a line under some. Step 48: one leads, the number that
  // changed most since the last event (charts.js), and says by how much; the others are quieter.
  function tile(value, label, small, lead) {
    return h('div', { class: 'lk-well lk-stat' + (lead ? ' nb-lead' : '') }, [h('b', { text: String(value) }), h('span', { text: label }), small ? h('span', { class: 'nb-small', text: small }) : null]);
  }
  function tiles(e, events) {
    var lead = C.leading(e, events), n = lead.by, was = lead.last ? 'at ' + lead.last.name : '';
    var list = [
      ['people', 'person going', 'people going', plural(e.adults, 'adult', 'adults') + ' · ' + e.youth + ' youth'],
      ['registrations', 'sign-up', 'sign-ups'],
      ['walk_ups', 'walk-up', 'walk-ups'],
      ['checked_in', 'checked in', 'checked in'],
      e.no_shows != null ? ['no_shows', 'no-show', 'no-shows'] : null,
      ['volunteers', 'volunteer confirmed', 'volunteers confirmed'],
      e.upcoming || e.waitlist ? ['waitlist', 'on the waitlist', 'on the waitlist', e.waitlist ? plural(e.waitlist_people, 'person', 'people') : null] : null
    ].filter(Boolean).map(function (t) {
      var first = t[0] === lead.key;
      var says = first && lead.last ? (n ? Math.abs(n) + (n > 0 ? ' more than ' : ' fewer than ') : 'The same as ') + was : null;
      var el = tile(e[t[0]], e[t[0]] === 1 ? t[1] : t[2], [says, t[3]].filter(Boolean).join('. '), first);
      return { first: first, el: el };
    });
    list.sort(function (a, b) { return b.first - a.first; });
    return h('div', { class: 'nb-tiles', 'aria-label': 'This event', role: 'group' }, list.map(function (t) { return t.el; }));
  }

  // ---------------------------------------------------------------- the chart
  function chartCard(d, chosen) {
    var opened = chosen.opened_on ? 'Sign-up opened ' + day(chosen.opened_on) + '. ' : '';
    var showBtn = h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', 'aria-controls': 'nb-tables', 'data-act': 'nb-tables',
      text: nb.tables ? 'Hide the table' : 'Show as a table', onclick: function (e) {
        nb.tables = !nb.tables;
        e.currentTarget.textContent = nb.tables ? 'Hide the table' : 'Show as a table';
        $('#nb-tables').className = nb.tables ? 'nb-tables' : 'sr';
      } });
    return h('section', { class: 'lk-panel nb-chart', 'aria-labelledby': 'nb-chart-h' }, [
      h('h2', { id: 'nb-chart-h', text: 'Sign-ups over time' }),
      h('p', { class: 'hint' }, [opened, h('span', { class: opened ? 'lk-off-phone' : null, text: 'People signed up each day, in New York time, and the total so far. Walk-ups are counted apart.' })]),
      h('ul', { class: 'nb-legend', 'data-bind': 'nb-legend', hidden: true }),
      h('div', { class: 'nb-plot', 'data-bind': 'nb-plot' }),
      h('p', { class: 'nb-read', 'data-bind': 'nb-read', 'aria-hidden': 'true', text: 'Tap or point at a day to see its numbers.' }),
      h('div', { class: 'nb-chart-acts' }, [showBtn]),
      h('div', { id: 'nb-tables', class: nb.tables ? 'nb-tables' : 'sr', 'data-bind': 'nb-tables' })
    ]);
  }

  function svg(tag, attrs, kids) {
    var el = document.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] != null) el.setAttribute(k, String(attrs[k])); });
    (kids || []).forEach(function (c) { if (c) el.appendChild(c); });
    return el;
  }
  function label(x, y, text, anchor, cls, fill) {
    var t = svg('text', { x: x, y: y, 'text-anchor': anchor || 'start', class: cls || 'nb-tick', fill: fill });
    t.textContent = text;
    return t;
  }

  // The colours of the set on the page, read from its tokens by charts.js (none are written in this file or in the CSS).
  function paletteOf(el) {
    var cs = window.getComputedStyle(el || document.documentElement);
    return C.palette(function (name) { return cs.getPropertyValue(name); });
  }
  // A line's key in the legend: a short stroke in the line's own colour and dash.
  function keyOf(line) {
    return svg('svg', { class: 'nb-key', width: 28, height: 10, viewBox: '0 0 28 10', 'aria-hidden': 'true', focusable: 'false' }, [
      svg('line', { x1: 1, x2: 27, y1: 5, y2: 5, stroke: line.color, 'stroke-width': line.slot ? 2.5 : 3.5, 'stroke-dasharray': line.dasharray, 'stroke-linecap': line.dasharray ? 'butt' : 'round' })
    ]);
  }

  // Draws the chart at the width the card gives it, its legend and its tables, in the set's colours. Called again when
  // the window resizes and when a person picks another set of colours.
  function drawChart() {
    var plot = bound('nb-plot')[0];
    if (!plot || !nb.data) return;
    var width = plot.clientWidth || 640;
    var m = C.signupChart({ chosen: nb.data.signups.chosen, compare: nb.data.signups.compare, today: nb.data.today }, width);
    var pal = paletteOf(plot);
    nb.model = m;
    plot.textContent = '';
    drawPay(pal);
    if (!m) return;
    var parts = [];
    [m.top, m.bottom].forEach(function (panel) {
      parts.push(label(0, panel.y0 - 12, panel.title, 'start', 'nb-title', pal.text));
      panel.ticks.forEach(function (t) {
        parts.push(svg('line', { x1: m.plot.x0, x2: m.plot.x1, y1: t.y, y2: t.y, class: 'nb-grid', stroke: pal.grid, 'stroke-width': 1 }));
        parts.push(label(m.plot.x0 - 6, t.y + 4, t.label, 'end', null, pal.text));
      });
    });
    if (m.eventX != null) {
      parts.push(svg('line', { x1: m.eventX, x2: m.eventX, y1: m.top.y0, y2: m.bottom.y1, class: 'nb-event', stroke: pal.mark, 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }));
      parts.push(label(m.eventX, m.top.y0 - 12, 'Event day', m.eventX > m.plot.x1 - 40 ? 'end' : 'middle', 'nb-tick', pal.text));
    }
    m.bars.forEach(function (b) { parts.push(svg('path', { d: b.path, class: 'nb-bar nb-s0', fill: pal.bar, stroke: pal.barEdge, 'stroke-width': 1 })); });
    m.lines.slice().reverse().forEach(function (l) {
      var line = pal.lines[l.slot] || pal.lines[pal.lines.length - 1];
      parts.push(svg('path', { d: l.path, class: 'nb-line nb-s' + l.slot, fill: 'none', stroke: line.color, 'stroke-width': l.slot ? 2 : 3,
        'stroke-dasharray': line.dasharray, 'stroke-linecap': line.dasharray ? 'butt' : 'round', 'stroke-linejoin': 'round' }));
      parts.push(svg('circle', { cx: l.end.x, cy: l.end.y, r: l.slot ? 3.5 : 5, class: 'nb-dot nb-s' + l.slot, fill: line.color, stroke: pal.ground, 'stroke-width': 2 }));
    });
    var own = m.lines.filter(function (l) { return l.slot === 0; })[0];
    if (own) parts.push(label(Math.min(own.end.x + 8, m.plot.x1), own.end.y - 8, own.label, own.end.x + 8 > m.plot.x1 - 20 ? 'end' : 'start', 'nb-end', pal.strong));
    m.xTicks.forEach(function (t) { parts.push(label(t.x, m.height - 6, t.label, t.anchor, null, pal.text)); });
    var cross = svg('line', { x1: 0, x2: 0, y1: m.top.y0, y2: m.bottom.y1, class: 'nb-cross', stroke: pal.mark, 'stroke-width': 1, visibility: 'hidden' });
    parts.push(cross);
    var el = svg('svg', { width: m.width, height: m.height, viewBox: '0 0 ' + m.width + ' ' + m.height, class: 'nb-svg',
      'aria-hidden': 'true', focusable: 'false' }, parts);
    plot.appendChild(el);
    if (m.empty) plot.appendChild(h('p', { class: 'hint', text: 'No sign-ups yet.' }));

    // The readout: the day under the finger or the pointer, its people and the totals so far.
    var read = bound('nb-read')[0];
    function at(e) {
      var r = el.getBoundingClientRect();
      var p = C.nearest(m, (e.clientX - r.left) * (m.width / (r.width || m.width)));
      if (!p) return;
      cross.setAttribute('x1', p.x); cross.setAttribute('x2', p.x); cross.setAttribute('visibility', 'visible');
      var bits = [day(p.day)];
      if (p.total != null) bits.push(plural(p.people, 'person', 'people') + ' signed up, ' + p.total + ' so far');
      m.series.slice(1).forEach(function (s, i) { if (p.compare[i] != null) bits.push(s.name + ': ' + p.compare[i] + ' so far'); });
      read.textContent = bits.join(' · ');
    }
    el.addEventListener('pointermove', at);
    el.addEventListener('pointerdown', at);
    el.addEventListener('pointerleave', function () { cross.setAttribute('visibility', 'hidden'); });

    // The legend, once more than one event is on the chart: the line's own colour and dash name each event.
    var legend = bound('nb-legend')[0];
    legend.textContent = '';
    legend.hidden = m.series.length < 2;
    if (m.series.length > 1) {
      m.series.forEach(function (s) {
        legend.appendChild(h('li', null, [keyOf(pal.lines[s.slot] || pal.lines[pal.lines.length - 1]),
          s.name + (s.slot ? '' : ' (this event)')]));
      });
    }

    // The same numbers as tables: screen readers read these in place of the chart.
    var box = bound('nb-tables')[0];
    box.textContent = '';
    m.tables.forEach(function (t) { box.appendChild(dayTable(t)); });
  }

  // A table whose rows a phone shows as lines of words (step 37; admin.css): words is what follows the number there. The
  // roles are written out, since a row laid out as a line is no longer a table's row to every browser. rows: each a
  // heading (words, or what to draw) and its cells, [text, words].
  function wordsTable(attrs, caption, heads, rows) {
    var body = h('tbody', { role: 'rowgroup' });
    rows.forEach(function (r) {
      body.appendChild(h('tr', { role: 'row' }, [h('th', { scope: 'row', role: 'rowheader' }, [r[0]])].concat(r.slice(1).map(function (c) {
        return h('td', { class: 'lk-n', role: 'cell', 'data-w': c[1] || null, text: c[0] });
      }))));
    });
    if (!rows.length) body.appendChild(h('tr', { role: 'row' }, [h('td', { colspan: String(heads.length), role: 'cell', text: 'No sign-ups yet.' })]));
    attrs.role = 'table';
    return h('table', attrs, [
      caption ? h('caption', { text: caption }) : null,
      h('thead', { role: 'rowgroup' }, [h('tr', { role: 'row' }, heads.map(function (c, i) { return h('th', { scope: 'col', role: 'columnheader', class: i ? 'lk-n' : null, text: c }); }))]),
      body
    ]);
  }
  function wordFor(n, one, many) { return n === 1 ? one : many; }

  function dayTable(t) {
    return wordsTable({ class: 'lk-table lk-lines nb-table' }, t.name + ': sign-ups per day', ['Day', 'Days before the event', 'People signed up', 'Total so far'],
      t.rows.map(function (r) {
        return [day(r.day), [String(r.days_before), wordFor(r.days_before, 'day before', 'days before')],
          [String(r.people), wordFor(r.people, 'person', 'people')], [String(r.total), 'so far']];
      }));
  }

  // Past events to lay over the chosen one, as filter chips: up to three. The chosen event's own chip comes first.
  function compareBox(d, chosen) {
    var past = d.events.filter(function (e) { return !e.upcoming && e.slug !== chosen.slug; });
    if (!past.length) return null;
    var full = nb.compare.length >= COMPARE_MAX;
    var year = chosen.event_date ? chosen.event_date.slice(0, 4) : '';
    var chips = [h('span', { class: 'lk-on', text: C.shortDay(chosen.event_date, false) })];
    past.forEach(function (e) {
      var on = nb.compare.indexOf(e.slug) >= 0;
      chips.push(h('button', { type: 'button', 'aria-pressed': on ? 'true' : 'false', disabled: !on && full ? true : null,
        'data-k': 'nb:vs:' + e.slug, onclick: function () {
          var list = on ? nb.compare.filter(function (c) { return c !== e.slug; }) : nb.compare.concat([e.slug]);
          nb.refocus = 'nb:vs:' + e.slug;
          go(chosen.slug, list.slice(0, COMPARE_MAX));
        } }, ['vs ' + C.shortDay(e.event_date, (e.event_date || '').slice(0, 4) !== year), h('span', { class: 'sr', text: ' (' + e.name + ')' })]));
    });
    return h('div', { class: 'nb-compare' }, [
      h('p', { id: 'nb-vs-h', class: 'nb-vs-h', text: 'Compare with past events' + (nb.compare.length ? ' (' + nb.compare.length + ')' : '') }),
      h('div', { class: 'lk-filters lk-scroll nb-vs', role: 'group', 'aria-labelledby': 'nb-vs-h', 'aria-describedby': 'nb-vs-hint' }, chips),
      h('p', { id: 'nb-vs-hint', class: 'hint lk-off-phone', text: 'Their totals are laid over this one by days before each event. Up to three.' })
    ]);
  }

  // ---------------------------------------------------------------- each event
  // One short row per event, read at a glance: the numbers in words, the big ones first.
  // A zero is left out of a phone's line (nb-0, step 37), but for the people going.
  function bit(n, words, more) { return h('span', { class: n || words === 'going' ? null : 'nb-0' }, [h('b', { text: String(n) }), ' ' + words + (more ? ' ' : ''), more || null]); }
  function eventsList(d) {
    var list = h('ul', { class: 'nb-events lk-panel' });
    d.events.forEach(function (e) {
      list.appendChild(h('li', { class: 'nb-ev' + (e.upcoming ? '' : ' past') }, [
        h('div', { class: 'nb-ev-h' }, [
          h('h3', null, [h('a', { href: '#numbers/' + e.slug, text: e.name })]),
          h('span', { class: 'nb-ev-at', text: day(e.event_date) + (e.upcoming ? '' : ' · past') })
        ]),
        h('p', { class: 'nb-ev-n' }, [
          bit(e.people, 'going', h('span', { class: e.people ? null : 'nb-0', text: '(' + plural(e.adults, 'adult', 'adults') + ', ' + e.youth + ' youth)' })),
          bit(e.registrations, e.registrations === 1 ? 'sign-up' : 'sign-ups'),
          e.walk_ups ? bit(e.walk_ups, e.walk_ups === 1 ? 'walk-up' : 'walk-ups') : null,
          bit(e.checked_in, 'checked in'),
          e.no_shows != null ? bit(e.no_shows, e.no_shows === 1 ? 'no-show' : 'no-shows') : null,
          bit(e.volunteers, e.volunteers === 1 ? 'volunteer confirmed' : 'volunteers confirmed'),
          e.waitlist ? bit(e.waitlist, 'on the waitlist') : null
        ])
      ]));
    });
    return h('section', { class: 'nb-each', 'aria-labelledby': 'nb-each-h' }, [h('h2', { id: 'nb-each-h', text: 'Each event' }), list]);
  }

  // ---------------------------------------------------------------- owners: how people paid, who came back, CSV
  // A way of paying's swatch: its colour, striped for unpaid, so no way is told by colour alone (its words are beside it).
  function stripes(id, color) {
    return svg('pattern', { id: id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, [
      svg('rect', { x: 0, y: 0, width: 3.5, height: 6, fill: color })
    ]);
  }
  function fillOf(c, id) { return c.striped ? 'url(#' + id + ')' : c.color; }
  function swatch(kind, pal, id) {
    var c = pal.pay[kind] || { color: pal.text };
    return svg('svg', { class: 'nb-sw', width: 14, height: 14, viewBox: '0 0 14 14', 'aria-hidden': 'true', focusable: 'false' }, [
      c.striped ? svg('defs', null, [stripes(id, c.color)]) : null,
      svg('rect', { x: 0.75, y: 0.75, width: 12.5, height: 12.5, rx: 3, fill: fillOf(c, id), stroke: c.color, 'stroke-width': 1.5 })
    ]);
  }
  // The bar: each way of paying's share of the sign-ups, placed by charts.js, in the set's colours.
  function payBar(rows, pal, n) {
    var segs = C.payBar(rows);
    if (!segs.length) return null;
    var clip = 'nb-pay-clip-' + n, stripe = 'nb-pay-stripe-' + n;
    return svg('svg', { class: 'nb-pay-bar', width: '100%', height: 14, 'aria-hidden': 'true', focusable: 'false' }, [
      svg('defs', null, [svg('clipPath', { id: clip }, [svg('rect', { x: 0, y: 0, width: '100%', height: 14, rx: 7 })]), stripes(stripe, pal.pay.unpaid.color)]),
      svg('g', { 'clip-path': 'url(#' + clip + ')' }, segs.map(function (s) {
        var c = pal.pay[s.kind] || { color: pal.text };
        return svg('rect', { x: s.x + '%', y: 0, width: s.w + '%', height: 14, fill: fillOf(c, stripe), stroke: pal.ground, 'stroke-width': 2 });
      }))
    ]);
  }
  // Draws each bar and swatch again in the set's colours (with the chart).
  function drawPay(pal) {
    bound('nb-pay').forEach(function (spot) {
      var n = spot.getAttribute('data-n'), rows = nb.pay[n] || [];
      spot.textContent = '';
      var bar = payBar(rows, pal, n);
      if (bar) spot.appendChild(bar);
    });
    bound('nb-sw').forEach(function (spot) {
      spot.textContent = '';
      spot.appendChild(swatch(spot.getAttribute('data-kind'), pal, 'nb-sw-' + spot.getAttribute('data-id')));
    });
  }
  // The table is named by the heading above its bar (caption), so the bar sits between its name and its rows.
  function payTable(rows, n) {
    return wordsTable({ class: 'lk-table lk-lines nb-table nb-pay', 'aria-labelledby': 'nb-pay-h-' + n }, null, ['How', 'Sign-ups', 'Share', 'Dollars'],
      rows.map(function (r, i) {
        var how = KIND_WORD[r.kind] || r.kind;
        if (r.method) how += ': ' + (METHOD_WORD[r.method] || r.method);
        return [h('span', { class: 'nb-how' }, [h('span', { class: 'nb-sw-at', 'data-bind': r.share == null ? null : 'nb-sw', 'data-kind': r.kind, 'data-id': n + '-' + i }), how]),
          [String(r.count), wordFor(r.count, 'sign-up', 'sign-ups')], [r.share != null ? r.share + '%' : ''], [dollars(r.cents)]];
      }));
  }
  function paymentsCard(d, chosen) {
    var own = d.payments.events.filter(function (e) { return e.slug === chosen.slug; })[0];
    nb.pay = { 0: own ? own.rows : [], 1: d.payments.all };
    function block(n, caption) {
      return h('div', { class: 'nb-pay-b' }, [h('h3', { id: 'nb-pay-h-' + n, class: 'nb-pay-h', text: caption }),
        h('div', { class: 'nb-pay-at', 'data-bind': 'nb-pay', 'data-n': String(n) }), payTable(nb.pay[n], n)]);
    }
    return h('section', { class: 'lk-panel nb-paid', 'aria-labelledby': 'nb-paid-h' }, [
      h('h2', { id: 'nb-paid-h', text: 'How people paid' }),
      h('p', { class: 'hint', text: 'Each sign-up once, as it stands now. Owners only. Still unpaid is striped.' + (d.payments.all.some(function (r) { return r.share == null; })
        ? ' What was given back in part, and money from sign-ups removed since, are rows without a share.' : '') }),
      block(0, chosen.name),
      block(1, 'All events')
    ]);
  }
  function returningCard(r) {
    var list = h('ul', { class: 'nb-who' });
    r.list.forEach(function (p) {
      list.appendChild(h('li', null, [h('b', { text: p.name }), ' · ' + plural(p.count, 'event', 'events') + ': ' +
        p.events.map(function (e) { return e.name; }).join(', ')]));
    });
    return h('section', { class: 'lk-panel nb-back', 'aria-labelledby': 'nb-back-h' }, [
      h('h2', { id: 'nb-back-h', text: 'Returning athletes' }),
      h('p', { class: 'nb-big' }, [h('b', { class: 'lk-well lk-figure', text: String(r.people) }), h('span', { text: (r.people === 1 ? 'person' : 'people') +
        ' checked in at more than one event, matched by email and name.' })]),
      r.list.length ? h('details', null, [h('summary', { text: 'Show who' }), list]) : null,
      h('p', { class: 'hint', text: 'Owners only. Never in the download.' })
    ]);
  }
  function csvLine() {
    return h('p', { class: 'nb-csv' }, [
      h('button', { type: 'button', class: 'lk-btn lk-clear lk-48', 'data-act': 'numbers-csv', text: 'Download the numbers', onclick: onCsv }),
      h('span', { class: 'hint', text: 'The numbers on this screen as a CSV file, without anyone’s name.' })
    ]);
  }
  function onCsv(e) {
    P.download(e.currentTarget, A.numbersExport(nb.data.signups.chosen.slug, nb.data.signups.compare.map(function (c) { return c.slug; })));
  }

  // The chart follows the screen's width.
  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (state.screen === 'numbers' && nb.data) drawChart(); }, 150);
  });

  // And the colours on the page (step 34): when a person picks another set under More (set.js), the set's file goes in
  // and the chart and the bars are drawn again in its colours once it has loaded.
  function again() { if (state.screen === 'numbers' && nb.data) drawChart(); }
  if (window.MutationObserver) {
    new MutationObserver(function () {
      var link = document.querySelector('link[data-portal-set]');
      if (link && !link.sheet) link.addEventListener('load', again, { once: true });
      else again();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-portal-set'] });
  }

  P.add({ loadNumbers: loadNumbers });
})();
