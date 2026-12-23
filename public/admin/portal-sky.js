/* The sky (step 48): the band at the top of Today, and each event's own sunset, as the home page's event cards have it.

   sky(box, o) draws into a .lk-sky (public/admin/kit.css) the sky at a minute of a day, the sun on its arc over the water
   and a mark for each time given, the sunset last. The colours are public/shared/sun.js's (skyAt); Graphite takes most of
   the blue out of them, and High contrast is flat. The clock moves the sun: Today draws it again every minute.
   picture(canvas, e) draws an event's sunset from its date, its sunset time and its days to go (public/shared/sunset.js).
   Both are pictures: what they show is said in words beside them, and a screen reader is told nothing of them.

   Adds to SCPORTAL: sky, edge, picture, sunOn. A classic script, after portal.js and before portal-today.js. */
(function () {
  'use strict';
  var P = window.SCPORTAL, NS = 'http://www.w3.org/2000/svg';
  var ARC = 0.52, LINE = 0.76, SUN = 19, WORDS = 78; // the arc's height over the horizon at most, the horizon, the sun, the room the words take

  function put(at, tag, attrs, text) {
    var el = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    if (text) el.textContent = text;
    at.appendChild(el);
    return el;
  }
  function token(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function set() { return document.documentElement.getAttribute('data-portal-set'); }

  /** When the sun rises and sets on a day for an event ({ event_date, city, sunset_time }), in minutes after midnight. */
  function sunOn(e) {
    var S = window.SCSUN, down = S.minutesOf((S.sunsetOf(e) || {}).time), up = S.minutesOf((S.sunriseAt(e.event_date, e.city) || {}).time);
    return { rise: up == null ? 420 : up, set: down == null ? 1080 : down };
  }

  // The sky's four colours in the portal's set: { top, mid, low, water, stars, flat }.
  function colours(minute, sun) {
    var c = window.SCSUN.skyAt(minute, sun.rise, sun.set), grey = set() === 'graphite', out = { stars: c.stars, flat: set() === 'high-contrast' };
    ['top', 'mid', 'low', 'water'].forEach(function (k) {
      var v = c[k], luma = 0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2], share = grey ? Math.max(0.2, Math.min(0.85, 0.4 + (v[2] - v[0]) / 130)) : 0;
      out[k] = 'rgb(' + v.map(function (n) { return Math.round(n + (luma - n) * share); }).join(',') + ')';
    });
    if (out.flat) { out.top = out.mid = out.low = token('--sky-1'); out.water = token('--water-1'); }
    return out;
  }

  /** o: { now, sun: sunOn's answer, marks: [{ at: minutes, name }] }. */
  function sky(box, o) {
    var W = box.clientWidth, H = box.clientHeight, old = box.querySelector('svg');
    if (!W || !H) return;
    var c = colours(o.now, o.sun), line = Math.round(H * LINE), rise = o.sun.rise, down = o.sun.set;
    var arc = Math.min(line * ARC, line - WORDS - SUN); // the sun passes under the words, however long a name is
    var marks = o.marks.concat([{ at: down, name: 'Sunset' }]).sort(function (a, b) { return a.at - b.at; });
    var first = marks[0].at, last = marks[marks.length - 1].at;
    // The hours up to the first mark take a third of the width and the marks the rest, so that they stand apart.
    var at = [[Math.min(rise, first - 60), 0.04]].concat(last > first ? [[first, 0.36]] : [], [[last, 0.9]]);
    function x(m) {
      var i = at.length > 2 && m > at[1][0] ? 1 : 0, a = at[i], b = at[i + 1];
      return Math.round(W * Math.max(0.03, Math.min(0.96, a[1] + (b[1] - a[1]) * (m - a[0]) / (b[0] - a[0]))));
    }
    var left = x(rise), right = x(down), sx = x(Math.max(o.now, rise)), up = (sx - left) / (right - left || 1);
    var under = Math.max(o.now - down, rise - o.now), sy = Math.round(under > 0 ? line + Math.min(60, under * 1.2) : line - arc * 4 * up * (1 - up));

    var svg = document.createElementNS(NS, 'svg');
    [['viewBox', '0 0 ' + W + ' ' + H], ['aria-hidden', 'true'], ['focusable', 'false']].forEach(function (a) { svg.setAttribute(a[0], a[1]); });
    if (c.flat) put(svg, 'rect', { width: W, height: line, fill: c.top });
    else {
      var defs = put(svg, 'defs', {}), g = put(defs, 'linearGradient', { id: 'sky-g', x2: 0, y2: 1 }), glow = put(defs, 'radialGradient', { id: 'sky-s' });
      // The top is one colour as far down as the words go.
      [[0.5, c.top], [0.8, c.mid], [1, c.low]].forEach(function (s) { put(g, 'stop', { offset: s[0], 'stop-color': s[1] }); });
      put(glow, 'stop', { 'stop-color': '#FFE9B0', 'stop-opacity': 0.8 });
      put(glow, 'stop', { offset: 1, 'stop-color': '#FFB060', 'stop-opacity': 0 });
      put(svg, 'rect', { width: W, height: line, fill: 'url(#sky-g)' });
      if (c.stars) {
        var stars = put(svg, 'g', { fill: '#F0EAE1', opacity: c.stars });
        for (var i = 0; i < W / 12; i++) {
          var px = i * 97 % W, py = 8 + i * 53 % (line - 20);
          if (py > WORDS || px > 300) put(stars, 'circle', { cx: px, cy: py, r: 0.7 + i % 3 * 0.4 });
        }
      }
    }
    put(svg, 'path', { 'class': 'lk-sky-arc', d: 'M' + left + ' ' + line + 'Q' + (left + right) / 2 + ' ' + Math.round(line - 2 * arc) + ' ' + right + ' ' + line });
    // Nothing bright passes behind the words: high in the sky the sun's glow is no wider than the room it has.
    if (!c.flat && under < 60) put(svg, 'circle', { cx: sx, cy: sy, r: Math.max(SUN + 4, Math.min(64, sy - WORDS)), fill: 'url(#sky-s)' });
    if (under < 60) put(svg, 'circle', { 'class': 'lk-sky-sun', cx: sx, cy: sy, r: SUN });
    put(svg, 'rect', { y: line, width: W, height: H - line, fill: c.water });
    var before = -99, low = false;
    marks.forEach(function (m) {
      var mx = x(m.at), tx = Math.max(26, Math.min(W - 26, mx));
      low = tx - before < 56 && !low; // two names that would touch: the second one line down
      before = tx;
      put(svg, 'line', { 'class': 'lk-sky-mark', x1: mx, x2: mx, y1: line - 6, y2: line + (low ? 26 : 8) });
      put(svg, 'text', { x: tx, y: line + (low ? 42 : 25), 'text-anchor': 'middle' }, m.name);
    });
    if (old) box.replaceChild(svg, old); else box.insertBefore(svg, box.firstChild);
  }

  /** Today's sky at this minute, down a narrow strip: the edge of another day's picture. */
  function edge(el, minute, sun) {
    var c = colours(minute, sun);
    el.style.background = c.flat ? c.water : 'linear-gradient(' + c.top + ',' + c.mid + ' 45%,' + c.low + ' 70%,' + c.water + ' 71%)';
  }

  // A colour as the screen has it, [r, g, b]: a set writes its own as oklch() or in hex.
  var one = null;
  function rgbOf(value) {
    one = one || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    one.fillStyle = value;
    one.fillRect(0, 0, 1, 1);
    return Array.prototype.slice.call(one.getImageData(0, 0, 1, 1).data, 0, 3);
  }
  var TOKENS = { night: '--sky-1', dusk: '--sky-2', rose: '--mauve', teal: '--tide', coral: '--water-coral', gold: '--water-gold', sun: '--sun-1', deep: '--water-deep', sea: '--water-sea', foam: '--water-foam' };

  /** e: { slug, event_date, city, sunset_time }, days: how far off it is. The same drawing as its card's on the home page. */
  function picture(canvas, e, days) {
    var W = canvas.width, H = canvas.height, x = canvas.getContext('2d'), c = {};
    Object.keys(TOKENS).forEach(function (k) { c[k] = rgbOf(token(TOKENS[k])); });
    var p = window.SCSUNSET.sunset({ month: Number(String(e.event_date).slice(5, 7)), minutes: sunOn(e).set, days: days, seed: e.slug, w: W, h: H }, c);
    var g = x.createLinearGradient(0, 0, 0, p.horizon);
    function dot(d) { x.fillStyle = d.colour; x.beginPath(); x.arc(d.x, d.y, d.r, 0, 6.2832); x.fill(); }
    p.sky.forEach(function (s) { g.addColorStop(s.at, s.colour); });
    x.fillStyle = g;
    x.fillRect(0, 0, W, p.horizon);
    dot(p.sun);
    x.fillStyle = p.water;
    x.fillRect(0, p.horizon, W, H - p.horizon);
    p.dots.forEach(dot);
    // Where the picture is cut to a strip, the sun stays in it.
    canvas.style.objectPosition = Math.max(0, Math.min(100, Math.round(200 * p.sun.x / W - 50))) + '% 40%';
  }

  P.add({ sky: sky, edge: edge, picture: picture, sunOn: sunOn });
})();
