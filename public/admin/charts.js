/* SCCHARTS (step 27): the Numbers screen's chart of sign-ups over time, worked out as plain shapes and numbers that
   portal-numbers.js draws as SVG. No library.

   One chart, two panels on one day axis (never two scales on one panel): above, the total signed up so far, a line
   per event; below, the people signed up each day, a bar per day, for the chosen event. Past events laid over it are
   placed by days before the event, so each line ends on its own event's day, which is the chosen event's day here.

   Pure: no page, no calls to the server, no clock (today comes from the server's answer). A classic script; the unit
   tests run it in a bare window (test/charts.test.js). Every number it shows is one the server sent: the model only
   places them. The tables under the chart come from the same model, so the chart and its table always agree.

   Step 34: no colour is written here. palette() reads every colour from the tokens of the colour set on the page, as
   the reader it is given answers them, so the chart follows Dusk, Graphite, Sunrise and High contrast, and is drawn
   again when a person picks another set. Each line has its own dash as well as its colour, named in the legend. */
(function () {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY_MS = 86400000;

  // The chart's sizes, in CSS pixels: drawn at the width the screen gives it, so its words stay a readable size.
  var PAD_L = 40, PAD_R = 14, TOP_H = 150, BOT_H = 64, BAR_MAX = 24, LABEL_GAP = 64, LABEL_GAP_YEARS = 92;

  function dayNum(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS) : null;
  }
  function ymdOf(n) { return new Date(n * DAY_MS).toISOString().slice(0, 10); }
  // "Dec 9"; with year, "Dec 9, 2026".
  function shortDay(ymd, year) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    return m ? MON[+m[2] - 1] + ' ' + (+m[3]) + (year ? ', ' + m[1] : '') : '';
  }
  // The top of a scale: 1, 2, 5, 10, 20, 50… at or above the largest number (at least 1), and its ticks.
  function niceMax(v) {
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v)));
    var steps = [1, 2, 5, 10];
    for (var i = 0; i < steps.length; i++) if (steps[i] * p >= v) return steps[i] * p;
    return 10 * p;
  }
  // Each line by slot: 0 the chosen event's total, 1 to 3 the past events laid over it. A token and a dash each.
  var LINES = [['--ink', 'solid'], ['--ink-3', 'solid'], ['--mauve', 'long'], ['--tide', 'short']];
  var DASHES = { solid: null, long: '10 5', short: '3 4' };
  // How people paid, by kind: a token each; unpaid is striped as well as coloured.
  var PAY = { online: '--tide', at_checkin: '--mauve', comp: '--gold', free: '--ink-3', refunded: '--ink-2', unpaid: '--coral' };

  /* The chart's colours. read(name) answers a custom property's value on the page, as
     getComputedStyle(el).getPropertyValue(name) does. Answers { bar, barEdge, grid, text, strong, mark, ground,
     lines: [{ slot, token, color, dash, dasharray }], pay: { kind: { token, color, striped } } }. */
  function palette(read) {
    function v(name) { return String((read && read(name)) || '').trim(); }
    var pay = {};
    Object.keys(PAY).forEach(function (k) { pay[k] = { token: PAY[k], color: v(PAY[k]), striped: k === 'unpaid' }; });
    return {
      bar: v('--coral'), barEdge: v('--coral-text'), grid: v('--line'), text: v('--ink-2'), strong: v('--ink'), mark: v('--ink-2'), ground: v('--surface'),
      lines: LINES.map(function (l, i) { return { slot: i, token: l[0], color: v(l[0]), dash: l[1], dasharray: DASHES[l[1]] }; }),
      pay: pay
    };
  }

  /* How people paid as one bar: each row's share (a whole percent the server sent) placed from the left, in percent of
     the bar's width. Rows with no share take no room. Answers [{ kind, method, x, w, share }]. */
  function payBar(rows) {
    var x = 0;
    return (rows || []).filter(function (r) { return r && r.share > 0; }).map(function (r) {
      var seg = { kind: r.kind, method: r.method || null, x: x, w: r.share, share: r.share };
      x += r.share;
      return seg;
    });
  }

  function ticksOf(max) { return max % 2 === 0 && max >= 2 ? [0, max / 2, max] : [0, max]; }
  function round(n) { return Math.round(n * 10) / 10; }

  // Where an event's days lie, counted as days before its own event day (0 is the day, -1 the day after).
  function spanOf(s) {
    var ev = dayNum(s.event_date);
    var first = dayNum(s.first_day), last = dayNum(s.last_day);
    if (first == null) first = ev;
    if (last == null) last = ev;
    return { ev: ev, hi: ev - first, lo: ev - last };
  }

  // Each day of an event's run, as days before its event day, with the people signed up that day and the total so far.
  // A day with none has 0, and the total stays where it was.
  function runOf(s, span, upto) {
    var by = {};
    (s.days || []).forEach(function (d) { by[d.days_before] = d; });
    var out = [], total = 0;
    for (var b = span.hi; b >= upto; b--) {
      var d = by[b];
      if (d) total = d.total;
      out.push({ b: b, people: d ? d.people : 0, total: total });
    }
    return out;
  }

  /* The chart for { chosen, compare, today } as the server sent them (GET numbers' signups and today), at width
     pixels. null with no chosen event. Answers:
       { width, height, empty, series: [{ slot, name, slug, past, dash: 'solid' | 'long' | 'short', people }],
         top: { y0, y1, ticks: [{ y, label }], title }, bottom: { y0, y1, ticks, title },
         xTicks: [{ x, label, anchor }], eventX, plot: { x0, x1 },
         bars: [{ x, y, w, h, path, day, people }], lines: [{ slot, path, end: { x, y }, label }],
         points: [{ x, day, people, total, compare: [totals] }],
         tables: [{ name, slug, rows: [{ day, days_before, people, total }] }] } */
  function signupChart(data, width) {
    var chosen = data && data.chosen;
    if (!chosen || dayNum(chosen.event_date) == null) return null;
    var compare = (data.compare || []).filter(function (c) { return c && dayNum(c.event_date) != null; });
    var W = Math.max(260, Math.round(width || 640));
    var all = [chosen].concat(compare);
    var spans = all.map(spanOf);
    var hi = Math.max.apply(null, spans.map(function (s) { return s.hi; }));
    var lo = Math.min.apply(null, spans.map(function (s) { return s.lo; }));
    var n = hi - lo + 1;
    var x0 = PAD_L, x1 = W - PAD_R, slot = (x1 - x0) / n;
    function center(b) { return x0 + (hi - b + 0.5) * slot; }

    // The chosen event's line stops at today while it is still to come; a past event's runs to its last day.
    var today = dayNum(data.today);
    var cs = spans[0];
    var upto = cs.lo;
    if (!chosen.past && today != null) upto = Math.max(cs.lo, cs.ev - today);
    var runs = all.map(function (s, i) { return i === 0 ? runOf(s, spans[0], upto) : runOf(s, spans[i], spans[i].lo); });

    var topMax = niceMax(Math.max.apply(null, all.map(function (s) { return s.people || 0; }).concat([1])));
    var botMax = niceMax(Math.max.apply(null, (chosen.days || []).map(function (d) { return d.people; }).concat([1])));
    var topY0 = 26, topY1 = topY0 + TOP_H, botY0 = topY1 + 40, botY1 = botY0 + BOT_H;
    var height = botY1 + 26;
    function topY(v) { return round(topY1 - (v / topMax) * TOP_H); }

    var barW = slot >= 6 ? Math.min(BAR_MAX, slot - 2) : Math.max(1, slot * 0.8);
    var bars = (chosen.days || []).filter(function (d) { return d.people > 0; }).map(function (d) {
      var h = (d.people / botMax) * BOT_H, x = center(d.days_before) - barW / 2, y = botY1 - h;
      var r = Math.min(4, barW / 2, h);
      // a 4px rounded top, square at the baseline
      var path = 'M' + round(x) + ' ' + botY1 + 'V' + round(y + r) + 'Q' + round(x) + ' ' + round(y) + ' ' + round(x + r) + ' ' + round(y) +
        'H' + round(x + barW - r) + 'Q' + round(x + barW) + ' ' + round(y) + ' ' + round(x + barW) + ' ' + round(y + r) + 'V' + botY1 + 'Z';
      return { x: round(x), y: round(y), w: round(barW), h: round(h), path: path, day: d.day, people: d.people };
    });

    var lines = [];
    runs.forEach(function (run, i) {
      if (!run.length) return;
      var path = run.map(function (p, k) { return (k ? 'L' : 'M') + round(center(p.b)) + ' ' + topY(p.total); }).join('');
      var last = run[run.length - 1];
      lines.push({ slot: i, path: path, end: { x: round(center(last.b)), y: topY(last.total) }, label: String(last.total) });
    });

    var points = [];
    var ev = cs.ev;
    var byB = runs.map(function (run) { var m = {}; run.forEach(function (p) { m[p.b] = p; }); return m; });
    for (var b = hi; b >= lo; b--) {
      var own = byB[0][b];
      points.push({
        x: round(center(b)), day: ymdOf(ev - b), people: own ? own.people : 0, total: own ? own.total : null,
        compare: byB.slice(1).map(function (m) { return m[b] ? m[b].total : null; })
      });
    }

    // Day labels along the bottom: the first day, the event's day and the last, and the days between where they fit,
    // with the year when the chart runs across more than one.
    var years = ymdOf(ev - hi).slice(0, 4) !== ymdOf(ev - lo).slice(0, 4);
    var want = [hi, 0, lo];
    for (var k = 1; k < 4; k++) want.push(Math.round(hi - (k * (hi - lo)) / 4));
    var xTicks = [];
    want.filter(function (v, i, a) { return v <= hi && v >= lo && a.indexOf(v) === i; })
      .sort(function (a, b2) { return (a === hi || a === 0 || a === lo ? 0 : 1) - (b2 === hi || b2 === 0 || b2 === lo ? 0 : 1); })
      .forEach(function (v) {
        var x = center(v);
        if (xTicks.some(function (t) { return Math.abs(t.x - x) < (years ? LABEL_GAP_YEARS : LABEL_GAP); })) return;
        xTicks.push({ x: round(x), label: shortDay(ymdOf(ev - v), years), b: v });
      });
    xTicks.sort(function (a, c) { return a.x - c.x; });
    xTicks.forEach(function (t) { t.anchor = t.x - x0 < 30 ? 'start' : x1 - t.x < 30 ? 'end' : 'middle'; delete t.b; });

    return {
      width: W, height: height,
      empty: !(chosen.days || []).length,
      series: all.map(function (s, i) {
        return { slot: i, name: s.name, slug: s.slug, past: !!s.past, dash: (LINES[i] || LINES[LINES.length - 1])[1], people: s.people || 0 };
      }),
      plot: { x0: x0, x1: x1 },
      top: { y0: topY0, y1: topY1, title: 'Total signed up', ticks: ticksOf(topMax).map(function (v) { return { y: topY(v), label: String(v) }; }) },
      bottom: {
        y0: botY0, y1: botY1, title: 'Signed up each day',
        ticks: ticksOf(botMax).map(function (v) { return { y: round(botY1 - (v / botMax) * BOT_H), label: String(v) }; })
      },
      xTicks: xTicks,
      eventX: 0 <= hi && 0 >= lo ? round(center(0)) : null,
      bars: bars, lines: lines, points: points,
      tables: all.map(function (s) {
        return {
          name: s.name, slug: s.slug,
          rows: (s.days || []).map(function (d) { return { day: d.day, days_before: d.days_before, people: d.people, total: d.total }; })
        };
      })
    };
  }

  // The point nearest x (for the readout under a finger or the pointer), or null.
  function nearest(model, x) {
    if (!model || !model.points.length) return null;
    var best = model.points[0];
    model.points.forEach(function (p) { if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p; });
    return best;
  }

  // Step 48: the number of an event that changed most since the last event before it: { key, by, last }. Before its day an
  // event is compared by what it has by then (people, sign-ups, volunteers); after it, by who came as well. By how many,
  // not by percent: one person more than one is not news. Even, or with no event before it, how many are going leads.
  function leading(e, events) {
    var last = (events || []).filter(function (o) { return o.slug !== e.slug && !o.upcoming && o.event_date < e.event_date; })
      .sort(function (a, b) { return a.event_date < b.event_date ? 1 : -1; })[0] || null;
    var best = { key: 'people', by: 0, last: last };
    if (last) ['people', 'registrations', 'volunteers'].concat(e.upcoming ? [] : ['checked_in', 'no_shows', 'walk_ups']).forEach(function (k) {
      if (e[k] == null || last[k] == null) return;
      if (Math.abs(e[k] - last[k]) > Math.abs(best.by)) { best.key = k; best.by = e[k] - last[k]; }
    });
    return best;
  }

  window.SCCHARTS = { leading: leading, signupChart: signupChart, nearest: nearest, shortDay: shortDay, niceMax: niceMax, palette: palette, payBar: payBar };
})();
