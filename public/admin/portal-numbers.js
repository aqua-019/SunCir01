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
  var state = P.state, bound = P.bound, status = P.status, note = P.note, loading = P.loading, loaded = P.loaded,
    failed = P.failed, busy = P.busy, messageFor = P.messageFor;
  var SVG = 'http://www.w3.org/2000/svg';
  var COMPARE_MAX = 3;

  // This screen's state: the answer on screen, the event and the past events asked for, and whether the tables show.
  var nb = { data: null, event: null, compare: [], tables: false, model: null, seq: 0 };

  var KIND_WORD = {
    at_checkin: 'Paid at check-in', online: 'Paid online with PayPal', comp: 'Comp', free: 'Free', refunded: 'Refunded',
    unpaid: 'Still unpaid'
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
  function draw() {
    var d = nb.data, host = bound('numbers')[0];
    var chosen = d.signups && d.signups.chosen;
    host.textContent = '';
    if (!chosen) {
      host.appendChild(h('p', { class: 'hint', text: 'No events yet. Numbers start once an event is on the site.' }));
      return;
    }
    var ev = d.events.filter(function (e) { return e.slug === chosen.slug; })[0];
    host.appendChild(picker(d, chosen));
    if (ev) host.appendChild(tiles(ev));
    host.appendChild(chartCard(d, chosen));
    host.appendChild(eventsList(d));
    if (d.owner && d.payments) host.appendChild(paymentsCard(d, chosen));
    if (d.owner && d.returning) host.appendChild(returningCard(d.returning));
    if (d.owner) host.appendChild(csvLine());
    drawChart();
  }

  function picker(d, chosen) {
    var sel = h('select', { id: 'nb-event', onchange: function (e) {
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
    return h('div', { class: 'fld nb-pick' }, [h('label', { for: 'nb-event', text: 'Event' }), sel]);
  }

  function tile(value, label, small) {
    return h('div', { class: 'tile' }, [h('b', { text: String(value) }), h('span', { text: label }), small ? h('span', { text: small }) : null]);
  }
  function tiles(e) {
    var list = [
      tile(e.people, 'people going', plural(e.adults, 'adult', 'adults') + ' · ' + e.youth + ' youth'),
      tile(e.registrations, e.registrations === 1 ? 'sign-up' : 'sign-ups'),
      tile(e.walk_ups, e.walk_ups === 1 ? 'walk-up' : 'walk-ups'),
      tile(e.checked_in, 'checked in'),
      e.no_shows != null ? tile(e.no_shows, e.no_shows === 1 ? 'no-show' : 'no-shows') : null,
      tile(e.volunteers, e.volunteers === 1 ? 'volunteer confirmed' : 'volunteers confirmed'),
      e.upcoming || e.waitlist ? tile(e.waitlist, 'on the waitlist', e.waitlist ? plural(e.waitlist_people, 'person', 'people') : null) : null
    ];
    return h('div', { class: 'tiles nb-tiles', 'aria-label': 'This event', role: 'group' }, list);
  }

  // ---------------------------------------------------------------- the chart
  function chartCard(d, chosen) {
    var opened = chosen.opened_on ? 'Sign-up opened ' + day(chosen.opened_on) + '. ' : '';
    var showBtn = h('button', { type: 'button', class: 'btn alt sm', 'aria-controls': 'nb-tables', 'data-act': 'nb-tables',
      text: nb.tables ? 'Hide the table' : 'Show as a table', onclick: function (e) {
        nb.tables = !nb.tables;
        e.currentTarget.textContent = nb.tables ? 'Hide the table' : 'Show as a table';
        $('#nb-tables').className = nb.tables ? 'nb-tables' : 'sr';
      } });
    return h('section', { class: 'card nb-chart', 'aria-labelledby': 'nb-chart-h' }, [
      h('h2', { id: 'nb-chart-h', text: 'Sign-ups over time' }),
      h('p', { class: 'hint', text: opened + 'People signed up each day, in New York time, and the total so far. Walk-ups are counted apart.' }),
      h('ul', { class: 'nb-legend', 'data-bind': 'nb-legend', hidden: true }),
      h('div', { class: 'nb-plot', 'data-bind': 'nb-plot' }),
      h('p', { class: 'nb-read', 'data-bind': 'nb-read', 'aria-hidden': 'true', text: 'Tap or point at a day to see its numbers.' }),
      h('div', { class: 'row nb-chart-acts' }, [showBtn]),
      h('div', { id: 'nb-tables', class: nb.tables ? 'nb-tables' : 'sr', 'data-bind': 'nb-tables' }),
      compareBox(d, chosen)
    ]);
  }

  function svg(tag, attrs, kids) {
    var el = document.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] != null) el.setAttribute(k, String(attrs[k])); });
    (kids || []).forEach(function (c) { if (c) el.appendChild(c); });
    return el;
  }
  function label(x, y, text, anchor, cls) {
    var t = svg('text', { x: x, y: y, 'text-anchor': anchor || 'start', class: cls || 'nb-tick' });
    t.textContent = text;
    return t;
  }

  // Draws the chart at the width the card gives it, its legend and its tables. Called again when the window resizes.
  function drawChart() {
    var plot = bound('nb-plot')[0];
    if (!plot || !nb.data) return;
    var width = plot.clientWidth || 640;
    var m = C.signupChart({ chosen: nb.data.signups.chosen, compare: nb.data.signups.compare, today: nb.data.today }, width);
    nb.model = m;
    plot.textContent = '';
    if (!m) return;
    var parts = [];
    [m.top, m.bottom].forEach(function (panel) {
      parts.push(label(0, panel.y0 - 12, panel.title, 'start', 'nb-title'));
      panel.ticks.forEach(function (t) {
        parts.push(svg('line', { x1: m.plot.x0, x2: m.plot.x1, y1: t.y, y2: t.y, class: 'nb-grid' }));
        parts.push(label(m.plot.x0 - 6, t.y + 4, t.label, 'end'));
      });
    });
    if (m.eventX != null) {
      parts.push(svg('line', { x1: m.eventX, x2: m.eventX, y1: m.top.y0, y2: m.bottom.y1, class: 'nb-event' }));
      parts.push(label(m.eventX, m.top.y0 - 12, 'Event day', m.eventX > m.plot.x1 - 40 ? 'end' : 'middle', 'nb-tick'));
    }
    m.bars.forEach(function (b) { parts.push(svg('path', { d: b.path, class: 'nb-bar nb-s0' })); });
    m.lines.slice().reverse().forEach(function (l) {
      parts.push(svg('path', { d: l.path, class: 'nb-line nb-s' + l.slot + (l.slot ? ' nb-dash' : '') }));
      parts.push(svg('circle', { cx: l.end.x, cy: l.end.y, r: 4, class: 'nb-dot nb-s' + l.slot }));
    });
    var own = m.lines.filter(function (l) { return l.slot === 0; })[0];
    if (own) parts.push(label(Math.min(own.end.x + 8, m.plot.x1), own.end.y - 8, own.label, own.end.x + 8 > m.plot.x1 - 20 ? 'end' : 'start', 'nb-end'));
    m.xTicks.forEach(function (t) { parts.push(label(t.x, m.height - 6, t.label, t.anchor)); });
    var cross = svg('line', { x1: 0, x2: 0, y1: m.top.y0, y2: m.bottom.y1, class: 'nb-cross', visibility: 'hidden' });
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
        legend.appendChild(h('li', null, [h('span', { class: 'nb-key nb-s' + s.slot + (s.dashed ? ' nb-dash' : ''), 'aria-hidden': 'true' }),
          s.name + (s.slot ? '' : ' (this event)')]));
      });
    }

    // The same numbers as tables: screen readers read these in place of the chart.
    var box = bound('nb-tables')[0];
    box.textContent = '';
    m.tables.forEach(function (t) { box.appendChild(dayTable(t)); });
  }

  function dayTable(t) {
    var body = h('tbody');
    t.rows.forEach(function (r) {
      body.appendChild(h('tr', null, [h('th', { scope: 'row', text: day(r.day) }), h('td', { text: String(r.days_before) }),
        h('td', { text: String(r.people) }), h('td', { text: String(r.total) })]));
    });
    if (!t.rows.length) body.appendChild(h('tr', null, [h('td', { colspan: '4', text: 'No sign-ups yet.' })]));
    return h('table', { class: 'nb-table' }, [
      h('caption', { text: t.name + ': sign-ups per day' }),
      h('thead', null, [h('tr', null, ['Day', 'Days before the event', 'People signed up', 'Total so far'].map(function (c) { return h('th', { scope: 'col', text: c }); }))]),
      body
    ]);
  }

  // Past events to lay over the chosen one: up to three.
  function compareBox(d, chosen) {
    var past = d.events.filter(function (e) { return !e.upcoming && e.slug !== chosen.slug; });
    if (!past.length) return null;
    var boxes = [];
    var fs = h('fieldset', { class: 'nb-compare-list' }, [h('legend', { class: 'sr', text: 'Past events to compare' })]);
    past.forEach(function (e) {
      var on = nb.compare.indexOf(e.slug) >= 0;
      var input = h('input', { type: 'checkbox', value: e.slug, checked: on, onchange: function () {
        var picked = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
        go(chosen.slug, picked.slice(0, COMPARE_MAX));
      } });
      boxes.push(input);
      fs.appendChild(h('label', { class: 'nb-check' }, [input, ' ' + e.name + ' · ' + day(e.event_date)]));
    });
    function limit() { var n = boxes.filter(function (b) { return b.checked; }).length; boxes.forEach(function (b) { b.disabled = !b.checked && n >= COMPARE_MAX; }); }
    limit();
    return h('details', { class: 'nb-compare', open: nb.compare.length ? true : null }, [
      h('summary', { text: 'Compare with past events' + (nb.compare.length ? ' (' + nb.compare.length + ')' : '') }),
      h('p', { class: 'hint', text: 'Their totals are laid over this one by days before each event. Up to three.' }),
      fs
    ]);
  }

  // ---------------------------------------------------------------- each event
  // One short block per event, read at a glance: the numbers in words, the big ones first.
  function bit(n, words, more) { return h('span', null, [h('b', { text: String(n) }), ' ' + words + (more ? ' ' + more : '')]); }
  function eventsList(d) {
    var list = h('ul', { class: 'nb-events' });
    d.events.forEach(function (e) {
      list.appendChild(h('li', { class: 'nb-ev' + (e.upcoming ? '' : ' past') }, [
        h('div', { class: 'nb-ev-h' }, [
          h('h3', null, [h('a', { href: '#numbers/' + e.slug, text: e.name })]),
          h('span', { class: 'hint', text: day(e.event_date) + (e.upcoming ? '' : ' · past') })
        ]),
        h('p', { class: 'nb-line' }, [
          bit(e.people, 'going', '(' + plural(e.adults, 'adult', 'adults') + ', ' + e.youth + ' youth)'),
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
  function payTable(caption, rows) {
    var body = h('tbody');
    rows.forEach(function (r) {
      var how = KIND_WORD[r.kind] || r.kind;
      if (r.method) how += ': ' + (METHOD_WORD[r.method] || r.method);
      body.appendChild(h('tr', null, [h('th', { scope: 'row', text: how }), h('td', { text: String(r.count) }), h('td', { text: dollars(r.cents) })]));
    });
    if (!rows.length) body.appendChild(h('tr', null, [h('td', { colspan: '3', text: 'No sign-ups yet.' })]));
    return h('table', { class: 'nb-table nb-pay' }, [
      h('caption', { text: caption }),
      h('thead', null, [h('tr', null, ['How', 'Sign-ups', 'Dollars'].map(function (c) { return h('th', { scope: 'col', text: c }); }))]),
      body
    ]);
  }
  function paymentsCard(d, chosen) {
    var own = d.payments.events.filter(function (e) { return e.slug === chosen.slug; })[0];
    return h('section', { class: 'card nb-paid', 'aria-labelledby': 'nb-paid-h' }, [
      h('h2', { id: 'nb-paid-h', text: 'How people paid' }),
      h('p', { class: 'hint', text: 'Each sign-up once, as it stands now. Owners only.' }),
      payTable(chosen.name, own ? own.rows : []),
      payTable('All events', d.payments.all)
    ]);
  }
  function returningCard(r) {
    var list = h('ul', { class: 'nb-who' });
    r.list.forEach(function (p) {
      list.appendChild(h('li', null, [h('b', { text: p.name }), ' · ' + plural(p.count, 'event', 'events') + ': ' +
        p.events.map(function (e) { return e.name; }).join(', ')]));
    });
    return h('section', { class: 'card nb-back', 'aria-labelledby': 'nb-back-h' }, [
      h('h2', { id: 'nb-back-h', text: 'Returning athletes' }),
      h('p', { class: 'nb-big' }, [h('b', { text: String(r.people) }), ' ' + (r.people === 1 ? 'person' : 'people') +
        ' checked in at more than one event, matched by email and name.']),
      r.list.length ? h('details', null, [h('summary', { text: 'Show who' }), list]) : null,
      h('p', { class: 'hint', text: 'Owners only. Never in the download.' })
    ]);
  }
  function csvLine() {
    return h('p', { class: 'nb-csv' }, [
      h('button', { type: 'button', class: 'btn alt sm', 'data-act': 'numbers-csv', text: 'Download as CSV', onclick: onCsv }),
      h('span', { class: 'hint', text: 'The numbers on this screen, without anyone’s name.' })
    ]);
  }
  function onCsv(e) {
    var btn = e.currentTarget;
    busy(btn, true);
    status('Preparing the CSV…');
    A.numbersExport(nb.data.signups.chosen.slug, nb.data.signups.compare.map(function (c) { return c.slug; })).then(function (res) {
      busy(btn, false);
      if (!res.ok || !res.file) return failed(res);
      var url = URL.createObjectURL(res.file.blob);
      var a = h('a', { href: url, download: res.file.name, class: 'sr' });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      note('Downloaded ' + res.file.name + '.');
    });
  }

  // The chart follows the screen's width.
  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (state.screen === 'numbers' && nb.data) drawChart(); }, 150);
  });

  P.add({ loadNumbers: loadNumbers });
})();
