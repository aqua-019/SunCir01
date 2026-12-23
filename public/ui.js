/* SCUI v2 — the working parts shared by the three Sunset Circuit mockups:
   sign-up (family, waiver, per-event price, pass), one page per event (results, points, photos, video),
   unclaimed-result fix, quote request with a live estimate, volunteer roles per event, FAQ,
   real photos and reel, generated event art, an opt-in generated sound set.
   Events, headcounts, volunteer counts and sign-up are live: the list comes from GET /api/events and the last sign-up
   step posts to POST /api/register. The booking request, the volunteer board, the contact dialog and a claim on an
   unclaimed result post to POST /api/message. Every call goes through window.SCAPI (api.js). Until /api/events
   answers, the list shows grey placeholders and no numbers. If it cannot be reached the page lists the events in
   data.js, with no headcounts, and sign-up is unavailable.
   The page follows the calendar (window.SCRULES, public/shared/rules.js): only events dated today or later in New York are listed,
   and the page leads with the featured event, the earliest open one, else the earliest closed one. The hero, the
   countdown, the price, the Register buttons, the dock, the spots, the volunteer board's default and the schedule
   follow it. With no event ahead, the hero says the next date is coming soon and the Register buttons go.
   The board, the podium and "Records to beat" come from GET /api/results: grey placeholders until it answers, and
   the results in data.js if it cannot be reached. The home strip, the board's photos, the reel and the drone slot come
   from GET /api/media in the same way, with the photos and the reel in data.js as the fallback. */
(function () {
  'use strict';
  var SC = window.SC, API = window.SCAPI, newId = API.newId, RULES = window.SCRULES, PH = window.SCPHOTO;
  /* Every word a visitor reads comes from the site document (site.js): T for plain text, TR for rich text, L for a list. */
  var T = window.SCSITE.t, TR = window.SCSITE.rich, L = window.SCSITE.list;
  /* The featured event's id, or null when no event is ahead. Worked out again whenever the events list changes. */
  var FEAT = null;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function svg(d, w) { return '<svg aria-hidden="true" viewBox="0 0 24 24" width="' + (w || 20) + '" height="' + (w || 20) + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter">' + d + '</svg>'; }
  var I = {
    check: svg('<path d="M4 12.5l5 5L20 6.5"/>'), x: svg('<path d="M6 6l12 12M18 6L6 18"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'),
    play: '<svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
    lock: svg('<rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 018 0v3"/>', 16),
    prev: svg('<path d="M15 5l-7 7 7 7"/>'), next: svg('<path d="M9 5l7 7-7 7"/>'),
    alert: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>', 18),
    search: svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/>', 18),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.01"/>', 18),
    phones: '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><use href="/look/social/icons.svg#headphones"/></svg>'
  };
  // Reduced motion: the visitor's setting, or the site's Motion switch off (data-motion="off" on <html>, step 14).
  var reduce = document.documentElement.getAttribute('data-motion') === 'off' || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var S = { reg: null, events: RULES.listed(clone(SC.events), RULES.venueToday()), volEv: null, volPicked: false, past: clone(SC.past), evKey: 'oct14', tab: null, video: 'reel',
    records: SC.records, claimed: {} };
  pickFeatured();

  /* ---------- live data: /api/events for the list and counts, /api/register for sign-up, /api/message for the forms ---------- */
  var LIVE = { state: 'pending', last: 0 }; /* pending until /api/events answers, then live, or down if it cannot */
  var EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  /* The hidden field only a bot fills. Its id and label give autofill nothing to match, password managers are told to
     skip it, and it is out of the tab order and hidden from screen readers. Whatever it holds is sent as `website`. */
  function trap(id) {
    return '<div class="sr" aria-hidden="true" inert><label for="' + id + '">' + esc(T('form.trap')) + '</label><input id="' + id + '" type="text" tabindex="-1" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other"></div>';
  }
  /* att is the attempt the field belongs to. After the server dropped one of its tries ('dropped'), the field is cleared
     and no longer read, so a person whose browser filled it can still get through. */
  function trapValue(id, att) { var n = document.getElementById(id); return att.trapOff || !n ? '' : n.value; }
  function trapClear(id, att) { var n = document.getElementById(id); if (n) n.value = ''; att.trapOff = true; }
  /* A grey block the size of the text it stands in for. Used while /api/events has not answered, so no sample number shows. */
  function ld(text, cls) { return '<span class="ld' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + esc(text) + '</span>'; }
  /* Month and day names from the document, read when first needed (the gallery page has only the short months). */
  var NAMES = {};
  function names12(key) { return NAMES[key] || (NAMES[key] = T(key).split(' ')); }
  function MON(i) { return names12('date.months_short')[i]; }
  function DOW(i) { return names12('date.days_short')[i]; }
  function MONTH(i) { return names12('date.months')[i]; }
  function clock(t) { if (!t) return ''; var p = t.split(':'), h = +p[0]; return (h % 12 || 12) + ':' + p[1] + ' ' + (h < 12 ? T('date.am') : T('date.pm')); }
  /* A start time as 24-hour HH:MM: from /api/events it already is ("16:00:00"); data.js says "4:00 pm". '' if neither. */
  function hhmm(t) {
    var m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(.*)$/.exec(t || ''); if (!m) return '';
    var h = +m[1] % 12 + (m[3] && m[3].toLowerCase() === T('date.pm').toLowerCase() ? 12 : m[3] ? 0 : +m[1] - +m[1] % 12);
    return (h < 10 ? '0' : '') + h + ':' + m[2];
  }
  function venueToday() { return RULES.venueToday(); }
  /* The featured event: the earliest open event dated today or later, else the earliest closed one. The events in
     data.js carry no status and count as open. The volunteer board starts on it until someone picks another. */
  function pickFeatured() {
    var f = RULES.featured(S.events.map(function (e) { return { id: e.id, iso: e.iso, status: e.status || 'open' }; }), venueToday());
    FEAT = f ? f.id : null;
    if (!S.volPicked) S.volEv = FEAT || (S.events[0] ? S.events[0].id : null);
  }
  /* An event from /api/events, in the shape the rest of this file already uses. Fees arrive in cents. */
  function fromApi(a) {
    var p = a.event_date.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])), t = venueToday().split('-'),
      ahead = (+p[0] - +t[0]) * 12 + (+p[1] - +t[1]);
    return { id: a.slug, name: a.name, iso: a.event_date, dow: DOW(d.getUTCDay()), md: MON(d.getUTCMonth()) + ' ' + d.getUTCDate(),
      bucket: ahead === 0 ? T('events.this_month') : MONTH(d.getUTCMonth()) + (ahead < 0 || ahead >= 12 ? ' ' + p[0] : ''),
      place: a.venue || T('event.venue_tbc'), addr: a.address || '', city: a.city || '', sunset: clock(a.sunset_time),
      kind: a.kind === 'hosted' ? 'hosted' : 'public', paid: a.kind === 'paid', fee: { Adult: a.fee_adult_cents / 100, Youth: a.fee_youth_cents / 100 },
      checkin: clock(a.checkin_time), start: clock(a.start_time), start24: hhmm(a.start_time), cap: a.capacity, going: a.going, status: a.status, booked: { Adult: 0, Youth: 0 },
      volunteers: a.volunteers || null, schedule: Array.isArray(a.schedule) ? a.schedule : [], episode: episodeOf(a) };
  }
  function loadEvents() {
    LIVE.last = Date.now();
    return API.getEvents().then(function (r) {
      if (r.ok && r.data && Array.isArray(r.data.events)) {
        LIVE.state = 'live'; S.events = RULES.listed(r.data.events.map(fromApi), venueToday());
        if (R && R.ev) { var now = S.events.filter(function (e) { return e.id === R.ev.id; })[0]; if (now) R.ev = now; }
      } else if (LIVE.state !== 'live') { LIVE.state = 'down'; S.events = RULES.listed(clone(SC.events), venueToday()); }
      pickFeatured();
      renderEvents(); renderSchedule(); renderVol(); renderEpisodes(); refresh(); openLinked();
    });
  }

  /* ---------- toast (every action answers: PLAW-06, LAW-17) ---------- */
  /* Step 31: the kit's toast (glass, an icon in a circle, the line), bottom centre, one at a time, for four seconds
     (D3685). kind 'ok' shows a tick, 'err' the alert sign, anything else the information sign. The status node stays
     the same one, so a screen reader hears each new line; only its look arrives again. */
  var toastEl;
  function toast(msg, kind) {
    if (!toastEl) toastEl = el('<div class="sc-toast lk-toast lk-bottom" role="status" aria-live="polite"></div>');
    (document.querySelector('dialog[open]') || document.body).appendChild(toastEl);
    toastEl.classList.remove('on', 'ok', 'bad');
    if (kind === 'ok' || kind === 'err') toastEl.classList.add(kind === 'ok' ? 'ok' : 'bad');
    toastEl.innerHTML = '<span class="lk-toast-i">' + (kind === 'ok' ? I.check : kind === 'err' ? I.alert : I.info) + '</span><span class="lk-toast-l">' + esc(msg) + '</span>';
    void toastEl.offsetWidth; toastEl.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.classList.remove('on'); }, 4000);
  }
  function dlg(id, label) {
    var d = $('#' + id);
    if (!d) { d = el('<dialog class="sc-dlg lk-window" id="' + id + '" aria-label="' + esc(label) + '"></dialog>'); document.body.appendChild(d);
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); }
    return d;
  }
  /* A window's header bar: the kicker, the title, Close as a Clear glass circle (step 31). The caller closes it. */
  function head(kicker, title, closeLabel) {
    return '<header class="dlg-h lk-window-h"><div><p class="dlg-k lk-kicker">' + kicker + '</p><h2 data-title tabindex="-1">' + title + '</h2></div><button type="button" class="x lk-icon" data-close aria-label="' + closeLabel + '">' + I.x + '</button>';
  }
  /* A window's two footer buttons (step 31): the Clear glass one first, the Sun last. */
  var BTN2 = 'lk-btn lk-clear lk-48', BTN1 = 'lk-btn lk-sun lk-48';
  /* A form's error, under the control it is about (step 31): the alert sign, the words, role alert. The control is
     marked invalid and described by it. With no control to point at, it opens the window's body. One at a time. */
  function errAt(root, sel, msg) {
    $$('.err[data-err]', root).forEach(function (n) { n.remove(); });
    $$('[aria-invalid="true"]', root).forEach(function (n) { n.removeAttribute('aria-invalid'); var db = (n.getAttribute('aria-describedby') || '').replace(/\s*\S+-err$/, ''); if (db) n.setAttribute('aria-describedby', db); else n.removeAttribute('aria-describedby'); });
    if (!msg) return null;
    var f = typeof sel === 'string' ? $(sel, root) : sel || null, host = f && (f.closest('.qn') || f.closest('.chk') || f.closest('.fld')), id = (root.id || 'dlg') + '-err',
      n = el('<p class="err lk-error" role="alert" data-err id="' + id + '">' + I.alert + '<span>' + esc(msg) + '</span></p>');
    if (host && host.classList.contains('chk')) host.insertAdjacentElement('afterend', n);
    else if (host) host.appendChild(n);
    else { var b = $('.dlg-b', root) || root; b.insertBefore(n, b.firstChild); }
    if (f && host) { f.setAttribute('aria-invalid', 'true'); f.setAttribute('aria-describedby', ((f.getAttribute('aria-describedby') || '') + ' ' + id).trim()); }
    return n;
  }

  /* ---------- events, price, dates ---------- */
  function evById(id) { return S.events.filter(function (e) { return e.id === id; })[0] || S.events[0] || clone(SC.events[0]); }
  function isPaid(ev) { return ev.kind !== 'hosted' && ev.paid && (ev.fee.Adult > 0 || ev.fee.Youth > 0); }
  function priceText(ev) { return ev.kind === 'hosted' ? T('price.hosted') : isPaid(ev) ? T('price.paid', { adult: '$' + ev.fee.Adult, youth: '$' + ev.fee.Youth }) : T('price.free'); }
  function dateText(ev) { return (ev.dow ? ev.dow + ', ' : '') + ev.md; }
  function going(ev) { return typeof ev.going === 'number' ? ev.going : ev.booked ? ev.booked.Adult + ev.booked.Youth : 0; }
  /* Headcounts show only once /api/events has answered: the events in data.js carry none. */
  function showSpots(ev) { return LIVE.state === 'live' && !!ev.cap && ev.kind !== 'hosted'; }
  /* Days from today in New York to the event, or null without a date. */
  function daysTo(ev) {
    if (!ev.iso) return null;
    var p = ev.iso.split('-'), t = venueToday().split('-');
    return Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - Date.UTC(+t[0], +t[1] - 1, +t[2])) / 864e5);
  }
  function daysText(ev) {
    var n = daysTo(ev);
    if (n == null) return T('countdown.none');
    return n > 1 ? T('countdown.days', { n: n }) : n === 1 ? T('countdown.tomorrow') : n === 0 ? T('countdown.today') : T('countdown.past');
  }
  /* Volunteers per role for an event, from /api/events: { <role id>: <count> }. null until it has answered, or when the
     counts could not be read. */
  function volunteersOf(ev) { return LIVE.state === 'live' && ev.volunteers ? ev.volunteers : null; }
  function volCount(ev) { var v = volunteersOf(ev), have = 0, need = 0;
    L('roles').forEach(function (r) { have += Math.min(v ? v[r.id] || 0 : 0, r.need); need += r.need; }); return [v ? have : null, need]; }
  /* Where the featured event is, as the hero says it: "Oceanfront Park, Jax Beach". */
  function whereText(ev) {
    var tbc = T('event.venue_tbc'), place = ev.place && ev.place !== tbc ? ev.place : '', city = ev.city;
    L('short_cities').forEach(function (c) { if (c.city === ev.city) city = c.short; });
    return [place, city].filter(Boolean).join(', ') || tbc;
  }
  function refresh() {
    var feat = FEAT ? evById(FEAT) : null, ev = feat || evById(null), vc = volCount(ev), pd = S.past[S.evKey], wait = RES.state === 'pending';
    /* With no event ahead: no Register buttons, no countdown, no spots, no dock. */
    $$('[data-sc-feat]').forEach(function (n) { n.hidden = !feat; if (feat) [n].concat($$('[data-ev]', n)).forEach(function (b) { if (b.hasAttribute('data-ev')) b.setAttribute('data-ev', feat.id); }); });
    $$('[data-sc-label="featmd"]').forEach(function (n) { n.setAttribute('aria-label', feat ? T('events.side.so_far', { date: feat.md }) : T('events.side.prize_label')); });
    $$('[data-sc-bind]').forEach(function (n) {
      var k = n.getAttribute('data-sc-bind'), v = null;
      if (!feat && (k === 'price' || k === 'start')) v = '–';
      else if (k === 'featdate') v = feat ? dateText(feat) : T('hero.coming_soon');
      else if (k === 'featmd') v = feat ? feat.md : '';
      else if (k === 'featspots') v = feat ? T('events.side.spots', { date: feat.md }) : '';
      else if (k === 'featsched') v = feat ? T('events.schedule.title', { date: dateText(feat) }) : '';
      else if (k === 'where') v = feat ? whereText(feat) : whereText(clone(SC.events[0]));
      else if (k === 'price') v = priceText(ev);
      else if (k === 'pricetag') v = isPaid(ev) ? '$' + ev.fee.Adult : T('price.tag.free');
      else if (k === 'days') v = daysText(ev);
      /* Step 29, the hero's card: the date tile (month, day), the countdown's line, and the spots as a count chip,
         shown only when there is a live number. With no event ahead the tile and the line say "–". */
      else if (k === 'featmon') v = feat ? MON(+feat.iso.slice(5, 7) - 1) : '';
      else if (k === 'featday') v = feat ? String(+feat.iso.slice(8, 10)) : '–';
      else if (k === 'featdays') v = feat ? daysText(feat) : '–';
      else if (k === 'spotsleft') { v = feat && showSpots(feat) ? T('events.side.spots_left', { left: Math.max(0, feat.cap - going(feat)), cap: feat.cap }) : ''; n.hidden = !v; }
      else if (k === 'daysnum') { var dn = daysTo(ev); v = dn != null && dn > 1 ? String(dn) : '0'; }
      else if (k === 'videosrc') v = SC.videos[S.video].title;
      else if (k === 'regstate') v = S.reg ? T('intro.registered', { code: S.reg.code }) : '';
      /* Step 47: drawn only when there is a number to give: not for a hosted event, or a list that cannot be read. */
      else if (k === 'spots') { v = LIVE.state === 'pending' ? null : showSpots(ev) ? T('events.side.spots_left', { left: Math.max(0, ev.cap - going(ev)), cap: ev.cap }) : ''; n.parentNode.hidden = !feat || v === '' || ev.kind === 'hosted'; }
      else if (k === 'going') v = String(going(ev));
      else if (k === 'prize') v = money(L('prize').amount);
      else if (k === 'start') v = ev.start;
      else if (k === 'checkin') v = ev.checkin;
      else if (k === 'volfilled') v = vc[0] == null ? null : T('crew.board.filled_short', { have: vc[0], need: vc[1] });
      else if (k === 'resevent') { if (wait) n.innerHTML = ld(T('initial.event_date')); else v = pd.label; }
      else if (k === 'restitle') { if (wait) n.innerHTML = ld(T('initial.event')); else v = pd.title; }
      if (v != null) n.textContent = v;
    });
    /* The countdown's target, the featured event's start as the venue's wall clock (YYYY-MM-DDTHH:MM, New York); home.js
       counts down to it every second. Empty with no event ahead, or no start time. */
    $$('[data-sc-count]').forEach(function (n) { var t = feat ? hhmm(feat.start24 || feat.start) : ''; n.setAttribute('data-sc-when', feat && feat.iso && t ? feat.iso + 'T' + t : ''); });
    $$('[data-sc-show="registered"]').forEach(function (n) { n.hidden = !S.reg; });
    $$('[data-sc-show="unregistered"]').forEach(function (n) { n.hidden = !!S.reg; });
    var un = unknowns().length; $$('[data-sc-show="unknown"]').forEach(function (n) { n.hidden = !un; });
  }
  /* Step 39: an event's sponsors, those whose months hold its day (SCRULES.sponsorsOf), highest tier first: their logos on
     white, or their names, each going to their site. The page carries the sponsors with months (SCSITE.sponsors); with
     none for the event, nothing is drawn. most: how many logos before "and {n} more", which goes to the page's Sponsors
     section when it has one on show. wait: the card is still a grey one, hidden from screen readers, so no links. */
  function sponsorsRow(ev, most, wait) {
    var all = RULES.sponsorsOf(window.SCSITE.sponsors(), ev), more = all.length - (most || all.length);
    if (!all.length) return '';
    return '<div class="spn"><p class="spn-h">' + esc(T('sponsors.thanks')) + '</p><ul class="spn-l">' + all.slice(0, most || all.length).map(function (s) {
      var g = s.logo, inner = g ? '<img src="' + esc(g.src) + '"' + PH.html(PH.logo(g.src, g.width, g.height, true)) + ' alt="' + esc(s.name) + '"' + (g.width && g.height ? ' width="' + g.width + '" height="' + g.height + '"' : '') + ' loading="lazy" decoding="async">' : '<span>' + esc(s.name) + '</span>';
      return '<li>' + (s.link && !wait ? '<a class="spn-i" href="' + esc(s.link) + '" rel="noopener noreferrer">' + inner + '</a>' : '<span class="spn-i">' + inner + '</span>') + '</li>';
    }).join('') + '</ul>' + (more > 0 ? '<p class="spn-m">' + moreText(more, wait) + '</p>' : '') + '</div>';
  }
  function moreText(n, wait) {
    var sec = wait ? null : $$('.lib-sponsors').filter(function (s) { return !s.hidden && getComputedStyle(s).display !== 'none'; })[0], text = esc(T('sponsors.more', { n: n }));
    return sec ? '<a class="lnk" href="#' + esc(sec.id) + '">' + text + '</a>' : text;
  }
  /* Step 30: each event a raised card: the date tile (month, the day big, the weekday), the name, where and when
     in ink 2, the spots as an 8 px bar with its count beside it (step 37: "77 of 80 left"), the price as an outline
     tag and Register as a Ledge button (the dock's Register is the one Sun). Sign-up not open yet: a quiet status chip.
     Step 40: with a flyer on the site, the flyer takes the generated art's place, and shows on a phone too. */
  function renderEvents() {
    $$('[data-sc="events"]').forEach(function (host) {
      var buckets = [], map = {}, wait = LIVE.state === 'pending';
      S.events.forEach(function (e) { if (!map[e.bucket]) { map[e.bucket] = []; buckets.push(e.bucket); } map[e.bucket].push(e); });
      /* While waiting, the cards keep their full size: the price, time, spots and button are grey blocks of the same
         text, hidden from screen readers, so the list does not jump when the live values arrive. */
      host.innerHTML = (LIVE.state === 'down' ? '<p class="hint ev-down" role="status">' + esc(T('signup.unavailable')) + '</p>' : wait ? '<p class="sr" role="status">' + esc(T('events.loading')) + '</p>' : '') + buckets.map(function (b) {
        return '<div class="evb"' + (wait ? ' aria-hidden="true"' : '') + '><h3 class="evb-h">' + esc(b) + '</h3>' + map[b].map(function (e) {
          var fly = wait ? '' : flyerBox(e), thanks = sponsorsRow(e, 4, wait), p = e.md.split(' '), spots = e.cap && e.kind !== 'hosted', left = Math.max(0, e.cap - going(e));
          return '<article class="ev lk-raised' + (fly ? ' has-fly' : '') + '" data-ev-card="' + esc(e.id) + '"><div class="ev-d lk-date"><b>' + esc(p[0]) + '</b><span class="num">' + esc(p[1] || '–') + '</span><small>' + esc(e.dow || '') + '</small></div>' +
            '<div class="ev-m"><h4>' + esc(e.name) + '</h4><p class="ev-w">' + esc(e.place) + (e.city ? ' · ' + esc(e.city) : '') +
            (e.start ? (wait ? ' · ' + ld(T('events.card.starts', { time: e.start })) : ' · <span>' + esc(T('events.card.starts', { time: e.start })) + '</span>') : '') + '</p>' +
            (wait ? (spots ? '<p class="ev-s"><span class="ld ev-bar" aria-hidden="true"></span>' + ld(T('events.card.spots_left', { n: '00', total: e.cap }), 'num') + '</p>' : '') +
                '<p class="ev-p">' + ld(priceText(e), 'lk-tag lk-wraps') + ld(T('events.card.register'), 'lk-btn lk-ledge lk-40') + '</p>'
              : (showSpots(e) ? '<p class="ev-s"><meter class="lk-meter" min="0" max="' + e.cap + '" value="' + Math.min(e.cap, going(e)) + '" aria-hidden="true"></meter><span class="num">' + esc(T('events.card.spots_left', { n: left, total: e.cap })) + '</span></p>' : '') +
                '<p class="ev-p"><span class="lk-tag lk-wraps">' + esc(priceText(e)) + '</span>' +
                (e.status === 'closed' ? '<span class="lk-status lk-quiet">' + esc(T('events.card.soon')) + '</span>' : '<button class="lk-btn lk-ledge lk-40" data-sc-open="reg" data-ev="' + esc(e.id) + '">' + esc(T('events.card.register')) + '</button>') + '</p>') + (fly ? '' : thanks) + '</div>' +
            (fly ? fly + thanks : '<canvas class="ev-art" data-sc-art="' + esc(e.id) + '" data-sun="' + sunOf(e) + '" width="224" height="152" role="img" aria-label="' + esc(T('events.card.art', { name: e.name })) + '"></canvas>') + '</article>';
        }).join('') + '</div>';
      }).join('') + sample('events.sample');
    });
    art();
  }
  /* A note to the team, "Sample" and what to know of the numbers beside it: drawn in Editor Mode's frame only (step 46). */
  function sample(key, vars) { return window.SCSITE.editor() ? '<p class="hint smp">' + esc(T(key, vars)) + '</p>' : ''; }
  /* "15:30" -> "3:30": the running order shows 12-hour times without am or pm. */
  function hm12(t) { var p = String(t || '').split(':'); return p.length < 2 ? '' : (+p[0] % 12 || 12) + ':' + p[1]; }
  /* The featured event's running order as [time, title, note] rows: from /api/events, or the sample in data.js for
     the event it belongs to while the live list cannot be read. */
  function scheduleRows(ev) {
    if (!ev) return [];
    if (Array.isArray(ev.schedule)) return ev.schedule.map(function (l) { return [hm12(l.time), l.title, l.note || '']; });
    return ev.id === SC.scheduleEvent ? SC.schedule : [];
  }
  /* The running order's sunset line is marked by its title, as the team writes it on the schedule (data, not a word). */
  var SUNSET_ROW = 'Sunset';
  function isSampleSchedule(rows) { return JSON.stringify(rows) === JSON.stringify(SC.schedule); }
  function renderSchedule() {
    var ev = FEAT ? evById(FEAT) : null, rows = scheduleRows(ev);
    $$('[data-sc-sched-h]').forEach(function (n) { n.hidden = !rows.length; });
    $$('[data-sc="schedule"]').forEach(function (host) {
      host.hidden = !rows.length;
      host.innerHTML = rows.length ? '<ol class="lk-timeline lk-well">' + rows.map(function (r) {
        return '<li' + (r[1] === SUNSET_ROW ? ' class="lk-now"' : '') + '><time class="num">' + esc(r[0]) + '</time><b>' + esc(r[1]) + '</b>' + (r[2] ? '<span>' + esc(r[2]) + '</span>' : '') + '</li>'; }).join('') +
        '</ol>' + (isSampleSchedule(rows) ? sample('events.schedule.sample', { date: dateText(ev) }) : '') : '';
    });
  }

  /* ---------- the forms' own questions (step 15) ---------- */
  /* The team adds questions to sign-up, booking, the volunteer board and "Message the team" in Editor Mode. They come in
     the page's #sc-site block (SCSITE.form), with the number of the version the page was drawn from (SCSITE.version),
     which every form sends back as site_version: the server checks each answer against that version's questions, never
     against these. With no questions nothing here draws anything, and the forms are exactly as before.
     Every input's id is a fixed prefix plus the question's id; its wrapper carries data-qf with that id, so a server
     error on answers.<id> finds it. An answer is kept as the page reads it: text, an option id, option ids, true or
     false, a whole number, or YYYY-MM-DD; nothing is sent for a question left empty. */
  function questionsOf(form, opts) { return window.SCSITE.form ? RULES.questionsFor(window.SCSITE.form(form), opts || {}) : []; }
  function siteVersion() { var v = window.SCSITE.version ? window.SCSITE.version() : null; return typeof v === 'number' ? v : null; }
  /* The most options a one-choice question shows side by side (glass segmented, step 31); with more it is a list to
     choose from. */
  var RADIOS_MAX = 6;
  function qHelp(q, id) { return q.help ? '<span class="hint" id="' + id + '-h">' + window.SCSITE.richText(q.help) + '</span>' : ''; }
  function qDesc(q, id) { return q.help ? ' aria-describedby="' + id + '-h"' : ''; }
  function qLabel(q) { return esc(q.label) + (q.required ? '' : ' ' + OPT()); }
  function qOne(q, prefix, v) {
    var id = prefix + q.id, d = qDesc(q, id), opts = Array.isArray(q.options) ? q.options : [], out = '<div class="fld qn" data-qf="' + id + '">';
    if (q.type === 'short' || q.type === 'number' || q.type === 'date') {
      var a = q.type === 'short' ? 'type="text" maxlength="120"' : q.type === 'number' ? 'type="text" maxlength="9"' + (typeof q.min === 'number' && q.min >= 0 ? ' inputmode="numeric"' : '') : 'type="date"' + (q.from ? ' min="' + esc(q.from) + '"' : '') + (q.to ? ' max="' + esc(q.to) + '"' : '');
      /* A number with bounds shows them beside its label (step 31): numbers only, in ink 3. */
      var lim = q.type === 'number' && (typeof q.min === 'number' || typeof q.max === 'number') ? '<span class="q-lim num" aria-hidden="true">' + (typeof q.min === 'number' ? q.min : '') + '–' + (typeof q.max === 'number' ? q.max : '') + '</span>' : '';
      out += '<label for="' + id + '">' + qLabel(q) + lim + '</label><input class="lk-field" id="' + id + '" ' + a + ' autocomplete="off"' + d + ' value="' + esc(v == null ? '' : v) + '">' + qHelp(q, id);
    } else if (q.type === 'long') {
      out += '<label for="' + id + '">' + qLabel(q) + '</label><textarea class="lk-field" id="' + id + '" rows="3" maxlength="1000"' + d + '>' + esc(v || '') + '</textarea>' + qHelp(q, id);
    } else if (q.type === 'choice' && opts.length > RADIOS_MAX) {
      out += '<label for="' + id + '">' + qLabel(q) + '</label><span class="lk-select"><select class="lk-field" id="' + id + '"' + d + '><option value="">' + esc(T('form.pick')) + '</option>' +
        opts.map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === v ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select></span>' + qHelp(q, id);
    } else if (q.type === 'choice' || q.type === 'choices') {
      var many = q.type === 'choices', got = many ? (Array.isArray(v) ? v : []) : v;
      /* One choice: glass segmented, as the division is chosen, wrapping when the options do not fit on one line.
         Several: one kit checkbox a row. */
      var side = !many;
      out = '<fieldset class="fld qn" data-qf="' + id + '"' + d + '><legend class="lbl">' + qLabel(q) + '</legend>' + qHelp(q, id) + (side ? '<div class="lk-seg lk-long">' : '') + opts.map(function (o) {
        var on = many ? got.indexOf(o.id) >= 0 : got === o.id, inp = '<input type="' + (many ? 'checkbox" class="lk-check' : 'radio') + '" name="' + id + '" id="' + id + '-' + esc(o.id) + '" value="' + esc(o.id) + '"' + (on ? ' checked' : '') + '>';
        return side ? '<label>' + inp + esc(o.label) + '</label>' : '<label class="chk">' + inp + '<span><b>' + esc(o.label) + '</b></span></label>'; }).join('') + (side ? '</div>' : '') + '</fieldset>';
      return out;
    } else if (q.type === 'tick') {
      out += '<label class="chk"><input type="checkbox" class="lk-check" id="' + id + '"' + d + (v === true ? ' checked' : '') + '><span><b>' + esc(q.label) + '</b></span></label>' + qHelp(q, id);
    }
    return out + '</div>';
  }
  /* The questions' markup, with the answers given so far. '' when there are none. */
  function qDraw(list, prefix, ans) { var a = ans || {}; return list.map(function (q) { return qOne(q, prefix, a[q.id]); }).join(''); }
  /* The answers as they stand in the form: { <id>: raw } for every question drawn. Numbers stay text until checked. */
  function qRead(list, prefix, root) {
    var out = {};
    list.forEach(function (q) {
      var id = prefix + q.id, n = $('#' + id, root);
      if (!$('[data-qf="' + id + '"]', root)) return; /* not drawn: an answer given before stays as it was */
      if (q.type === 'choice' && !n) { var c = $('input[name="' + id + '"]:checked', root); out[q.id] = c ? c.value : null; }
      else if (q.type === 'choices') out[q.id] = $$('input[name="' + id + '"]:checked', root).map(function (x) { return x.value; });
      else if (q.type === 'tick') out[q.id] = !!(n && n.checked);
      else if (n) { var t = n.value.trim(); out[q.id] = t === '' ? null : t; }
    });
    return out;
  }
  function wholeNumber(t) { return /^-?\d{1,7}$/.test(String(t)) ? Number(t) : null; }
  function realDay(t) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '')); if (!m) return false; var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return +m[1] >= 1900 && +m[1] <= 2100 && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; }
  /* The first answer that cannot go: [selector, message], or null. The server checks again, against its own copy. */
  function qCheck(list, prefix, ans) {
    for (var i = 0; i < list.length; i++) {
      var q = list[i], v = ans[q.id], id = prefix + q.id, at = qAt(id), lo = q.min, hi = q.max, from = q.from, to = q.to;
      if (q.type === 'tick') { if (q.required && v !== true) return [at, T('form.tick')]; continue; }
      if (q.type === 'choices') { if (q.required && !(v && v.length)) return [at, T('form.choose')]; continue; }
      if (v == null || v === '') { if (q.required) return [at, T('form.answer')]; continue; }
      if (q.type === 'number') {
        var n = wholeNumber(v);
        if (n === null) return [at, T('form.number')];
        var hasLo = typeof lo === 'number', hasHi = typeof hi === 'number';
        if ((hasLo && n < lo) || (hasHi && n > hi)) return [at, hasLo && hasHi ? T('form.number.range', { min: lo, max: hi }) : hasLo ? T('form.number.min', { min: lo }) : T('form.number.max', { max: hi })];
      }
      if (q.type === 'date') {
        if (!realDay(v)) return [at, T('form.date')];
        if ((from && v < from) || (to && v > to)) return [at, from && to ? T('form.date.range', { from: dayLabel(from), to: dayLabel(to) }) : from ? T('form.date.from', { from: dayLabel(from) }) : T('form.date.to', { to: dayLabel(to) })];
      }
    }
    return null;
  }
  /* The control to focus for a question: its box, or the first of its options. */
  function qAt(id) { var w = '[data-qf="' + id + '"] '; return w + 'input, ' + w + 'select, ' + w + 'textarea'; }
  /* What is sent: only answered questions, numbers as numbers. */
  function qSend(list, ans) {
    var out = {};
    list.forEach(function (q) {
      var v = ans ? ans[q.id] : undefined;
      if (v === undefined || v === null || v === '') return;
      if (q.type === 'choices' && !v.length) return;
      if (q.type === 'tick' && v !== true) return;
      out[q.id] = q.type === 'number' ? wholeNumber(v) : v;
    });
    return out;
  }
  /* An answer in words, for the review. */
  function qShown(q, v) {
    if (q.type === 'tick') return v === true ? T('form.yes') : T('form.no');
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return T('form.unanswered');
    var opts = Array.isArray(q.options) ? q.options : [];
    function lab(id) { var o = opts.filter(function (x) { return x.id === id; })[0]; return o ? o.label : id; }
    if (q.type === 'choice') return lab(v);
    if (q.type === 'choices') return v.map(lab).join('; ');
    if (q.type === 'date') return dayLabel(v);
    return String(v);
  }
  function qReview(list, ans) { return list.map(function (q) { return esc(q.label) + ': ' + esc(qShown(q, (ans || {})[q.id])); }).join('<br>'); }
  /* Where a server error on an answer belongs, within one form: the control to focus, or null. */
  function qField(field, prefix, base) {
    var b = base || 'answers', f = String(field || '');
    if (f === b) return prefix ? '[data-qf^="' + prefix + '"] input, [data-qf^="' + prefix + '"] select, [data-qf^="' + prefix + '"] textarea' : null;
    if (f.indexOf(b + '.') !== 0) return null;
    return qAt(prefix + f.slice(b.length + 1));
  }

  /* A message's body with the version the page was drawn from and, when the form asks any, its answers. */
  function withForm(body, list, ans) {
    var v = siteVersion();
    if (v !== null) body.site_version = v;
    if (list.length) body.answers = qSend(list, ans);
    return body;
  }

  /* ---------- sign-up: who, contact, waiver, review, pass (five stages at most: PASSERT-14) ---------- */
  var R = null;
  function stepTitle(s) { return T(['signup.step1.title', 'signup.step2.title', 'signup.step3.title', 'signup.step4.title'][s]); }
  /* The division a person is in, as the page shows it. 'Adult' and 'Youth' are the ids the server and the fees use. */
  function divName(d) { return d === 'Youth' ? T('signup.division.youth') : T('signup.division.adult'); }
  /* Step 47: a press on Register that cannot open the sheet goes to the event's card, or to the events. */
  function toCard(id) {
    var card = $$('[data-ev-card]').filter(function (n) { return n.getAttribute('data-ev-card') === id; })[0] || $('#events');
    if (!card) return;
    $$('dialog[open]').forEach(function (d) { d.close(); });
    card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true }); card.scrollIntoView({ block: card.id ? 'start' : 'center' });
  }
  function regOpen(id) {
    if (LIVE.state === 'down') { toast(T('signup.unavailable')); if (Date.now() - LIVE.last > 10000) loadEvents(); return; }
    if (!id && !FEAT) { toast(T('signup.toast.coming_soon')); toCard(); return; }
    var ev = evById(id || FEAT);
    if (ev.iso && ev.iso < venueToday()) { toast(T('signup.toast.past')); return; }
    if (ev.status === 'closed') { toast(T('signup.toast.soon')); toCard(ev.id); return; }
    if (isFull(ev)) { wlOpen(ev); return; }
    R = { ev: ev, step: 0, people: [{ name: '', div: 'Adult', answers: {} }], email: '', phone: '', news: false, photo: false, photoAsked: false, photoNote: '', agree: false, guardian: false, sig: '',
      answers: {}, rid: newId(), trapOff: false, busy: false, done: null };
    regDraw(); dlg('sc-reg', T('signup.window.label')).showModal(); focusTitle();
  }
  function focusTitle() { var t = $('#sc-reg [data-title]'); if (t) t.focus(); }
  function youth() { return R.people.filter(function (p, i) { return i > 0 && p.div === 'Youth'; }); }
  /* Everyone in the Youth division, the first person included: the server asks for a guardian whenever anyone is youth. */
  function minors() { return R.people.filter(function (p) { return p.div === 'Youth'; }); }
  function otherAdults() { return R.people.filter(function (p, i) { return i > 0 && p.div === 'Adult'; }); }
  function names(list) { return list.map(function (p) { return p.name || T('signup.unnamed'); }).join(', '); }
  function count(div) { return R.people.filter(function (p) { return p.div === div; }).length; }
  /* Display only. The server works out the fee from the event row and never reads a total from the page. */
  function cents(dollars) { return Math.round(dollars * 100); }
  function regTotalCents() { return isPaid(R.ev) ? count('Adult') * cents(R.ev.fee.Adult) + count('Youth') * cents(R.ev.fee.Youth) : 0; }
  function usd(c) { return c % 100 ? '$' + (c / 100).toFixed(2) : money(c / 100); }
  /* Step 15: the sign-up's own questions. Asked once (step 2), or of each person by their division (step 1), on the
     event being signed up for. Answers stay in page memory across steps; only the ones that apply are sent. */
  function regQs() { return questionsOf('signup', { event: R.ev.id }); }
  function personQs(p) { return questionsOf('signup', { event: R.ev.id, division: p.div }); }
  function personPrefix(i) { return 'pq' + i + '-'; }
  /* Every question asked of a person on this event, whatever their division: what step 1 may have drawn. */
  function everyPersonQ() { var a = questionsOf('signup', { event: R.ev.id, division: 'adult' }), ids = a.map(function (q) { return q.id; });
    return a.concat(questionsOf('signup', { event: R.ev.id, division: 'youth' }).filter(function (q) { return ids.indexOf(q.id) < 0; })); }
  function regRead() {
    var d = $('#sc-reg'), s = R.step;
    if (s === 0) R.people.forEach(function (p, i) { var n = $('#pn' + i, d), c = $('input[name="div' + i + '"]:checked', d); if (n) p.name = n.value.trim(); if (c) p.div = c.value;
      var qs = everyPersonQ(); if (qs.length && $('[data-qf^="' + personPrefix(i) + '"]', d)) { var got = qRead(qs, personPrefix(i), d); p.answers = p.answers || {}; for (var k in got) p.answers[k] = got[k]; } });
    if (s === 1) { R.email = $('#rg-em', d).value.trim(); R.phone = $('#rg-ph', d).value.trim(); R.news = $('#rg-news', d).checked;
      var rq = regQs(); if (rq.length) { var got1 = qRead(rq, 'rq-', d); for (var k1 in got1) R.answers[k1] = got1[k1]; } }
    if (s === 2) { R.agree = $('#rg-agree', d).checked; var g = $('#rg-guard', d); R.guardian = g ? g.checked : false; R.sig = $('#rg-sig', d).value.trim();
      var ph = $('#rg-photo', d); R.photo = ph ? ph.checked : false; }
  }
  function regCheck() {
    var s = R.step;
    if (s === 0) { for (var i = 0; i < R.people.length; i++) if (!R.people[i].name) return ['#pn' + i, i ? T('signup.step1.error.empty_row') : T('signup.step1.error.you')];
      for (var j = 0; j < R.people.length; j++) { var pb = qCheck(personQs(R.people[j]), personPrefix(j), R.people[j].answers || {}); if (pb) return pb; } }
    if (s === 1 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(R.email)) return ['#rg-em', T('signup.step2.error.email')];
    if (s === 1) { var rb = qCheck(regQs(), 'rq-', R.answers); if (rb) return rb; }
    if (s === 2) {
      if (!R.agree) return ['#rg-agree', T('signup.step3.error.agree')];
      if (minors().length && !R.guardian) return ['#rg-guard', T('signup.step3.error.guardian')];
      if (R.sig.length < 3) return ['#rg-sig', T('signup.step3.error.sig')];
    }
    return null;
  }
  function field(id, label, attrs, hint, val) {
    return '<div class="fld"><label for="' + id + '">' + label + '</label><input class="lk-field" id="' + id + '" ' + attrs + ' value="' + esc(val || '') + '">' + (hint ? '<span class="hint">' + hint + '</span>' : '') + '</div>';
  }
  /* A row of choices: the kit's glass segmented row of radios, the chosen one in ink. cls is the row's own class. */
  function seg(cls, name, opts, cur, labelId, vals) {
    return '<div class="lk-seg ' + cls + '" role="radiogroup" aria-labelledby="' + labelId + '">' + opts.map(function (o, i) { var v = vals ? vals[i] : o;
      return '<label><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (v === cur ? ' checked' : '') + '>' + esc(o) + '</label>'; }).join('') + '</div>';
  }
  /* The progress row's four segments: done, now or next, from the step on (0 to 3). Pure, for the unit tests. */
  function railSteps(step, total) { var out = []; for (var i = 0; i < total; i++) out.push(i < step ? 'done' : i === step ? 'now' : 'next'); return out; }
  function railHtml(s) {
    return '<div class="rail"><ol class="rail-s lk-rail" aria-hidden="true">' + railSteps(s, 4).map(function (st, i) {
      return '<li class="' + st + '"><b class="num">' + (st === 'done' ? I.check : i + 1) + '</b><span>' + esc(stepTitle(i)) + '</span></li>'; }).join('') +
      '</ol><p class="lk-rail-n">' + esc(T('signup.rail', { n: s + 1, total: 4 })) + '</p></div>';
  }
  /* A person's own questions, under their division. Nothing at all when their division is asked none. */
  function personQsHtml(p, i) { var qs = personQs(p); return qs.length ? '<div class="pp-q">' + qDraw(qs, personPrefix(i), p.answers) + '</div>' : ''; }
  function regDraw(err, at) {
    var d = dlg('sc-reg', T('signup.window.label')), s = R.step, ev = R.ev, b = '', paid = isPaid(ev), total = regTotalCents(), nA = count('Adult'), nY = count('Youth');
    if (s === 4) { regDone(d, R.done); return; }
    if (s === 0) {
      b = '<p class="note">' + esc(T('signup.step1.note')) + (paid ? ' ' + esc(T('signup.step1.fees', { adult: '$' + ev.fee.Adult, youth: '$' + ev.fee.Youth })) : '') + '</p><div class="ppl">' + R.people.map(function (p, i) {
        return '<div class="pp lk-panel"><div class="fld"><label for="pn' + i + '">' + esc(i ? T('signup.step1.person', { n: i + 1 }) : T('signup.step1.you')) + '</label><input class="lk-field" id="pn' + i + '" type="text" maxlength="80" autocomplete="' + (i ? 'off' : 'name') + '" value="' + esc(p.name) + '"></div>' +
          '<div class="fld"><span class="lbl" id="pd' + i + '">' + esc(T('signup.step1.division')) + '</span>' + seg('div-seg', 'div' + i, [divName('Adult'), divName('Youth')], p.div, 'pd' + i, ['Adult', 'Youth']) + '</div>' +
          personQsHtml(p, i) +
          (i ? '<button type="button" class="lnk" data-rm="' + i + '">' + esc(T('signup.step1.remove')) + '</button>' : '') + '</div>'; }).join('') +
        '</div><button type="button" class="lk-btn lk-ledge add" data-add>' + I.plus + ' ' + esc(T('signup.step1.add')) + '</button>';
    } else if (s === 1) {
      b = field('rg-em', esc(T('signup.step2.email')), 'type="email" maxlength="254" autocomplete="email" inputmode="email" enterkeyhint="next"', esc(T('signup.step2.email.hint')), R.email) +
        field('rg-ph', esc(T('signup.step2.phone')) + ' ' + OPT(), 'type="tel" maxlength="30" autocomplete="tel" inputmode="tel"', esc(T('signup.step2.phone.hint')), R.phone) +
        '<label class="chk"><input type="checkbox" class="lk-check" id="rg-news"' + (R.news ? ' checked' : '') + '><span><b>' + esc(T('signup.step2.news')) + '</b><small>' + esc(T('signup.step2.news.hint')) + '</small></span></label>' +
        qDraw(regQs(), 'rq-', R.answers) +
        '<p class="safe">' + I.lock + ' ' + esc(T('signup.step2.safe')) + ' <button type="button" class="lnk in" data-sc-open="privacy">' + esc(T('signup.step2.privacy')) + '</button></p>';
    } else if (s === 2) {
      var ys = youth(), ms = minors(), oa = otherAdults();
      b = '<div class="waiver lk-well" tabindex="0" role="group" aria-labelledby="rg-wt"><h3 id="rg-wt">' + esc(T('signup.step3.waiver.title', { event: ev.name })) + '</h3><p>' + esc(T('signup.step3.waiver.text')) + '</p><details><summary>' + esc(T('signup.step3.waiver.more')) + '</summary><p>' + esc(T('signup.step3.waiver.full')) + '</p></details></div>' +
        '<label class="chk"><input type="checkbox" class="lk-check" id="rg-agree"' + (R.agree ? ' checked' : '') + '><span><b>' + esc(T('signup.step3.agree')) + '</b></span></label>' +
        (ms.length ? '<label class="chk"><input type="checkbox" class="lk-check" id="rg-guard"' + (R.guardian ? ' checked' : '') + '><span><b>' + esc(T('signup.step3.guardian', { names: names(ms) })) + '</b><small>' + esc(T('signup.step3.guardian.hint')) + '</small></span></label>' : '') +
        (oa.length ? '<p class="note">' + esc(T('signup.step3.others', { names: names(oa) })) + '</p>' : '') +
        /* Photo permission: its own acknowledgement, never pre-ticked. Unticked means no permission, and sign-up still goes ahead. */
        '<div class="waiver photo lk-well"><h3>' + esc(T('signup.step3.photo.title')) + '</h3><p>' + esc(T('signup.step3.photo.text')) + '</p>' +
        (ys.length ? '<p>' + esc(T('signup.step3.photo.kids')) + '</p>' : '') + '</div>' +
        '<label class="chk"><input type="checkbox" class="lk-check" id="rg-photo"' + (R.photo ? ' checked' : '') + '><span><b>' + esc(T('signup.step3.photo.agree', { who: ys.length ? T('signup.step3.photo.me_and', { names: names(ys) }) : T('signup.step3.photo.me') })) + '</b><small>' + esc(T('signup.step3.photo.hint')) + '</small></span></label>' +
        field('rg-sig', esc(T('signup.step3.sig')), 'type="text" maxlength="80" autocomplete="name"', '', R.sig).replace('class="lk-field"', 'class="lk-line"').replace('<div class="fld">', '<div class="fld sig">');
    } else if (s === 3) {
      var lines = (nA ? '<p class="ln"><span>' + esc(T('signup.step4.adults', { n: nA, price: usd(cents(ev.fee.Adult)) })) + '</span><b class="num">' + usd(nA * cents(ev.fee.Adult)) + '</b></p>' : '') +
        (nY ? '<p class="ln"><span>' + esc(T('signup.step4.youth', { n: nY, price: usd(cents(ev.fee.Youth)) })) + '</span><b class="num">' + usd(nY * cents(ev.fee.Youth)) + '</b></p>' : '');
      b = '<dl class="rev lk-panel">' +
        '<div><dt>' + esc(T('signup.step4.event')) + '</dt><dd>' + esc(ev.name) + ' · ' + esc(dateText(ev)) + (ev.start ? ' · ' + esc(ev.start) : '') + '<br>' + esc(ev.place) + (ev.city ? ', ' + esc(ev.city) : '') + '</dd></div>' +
        '<div><dt>' + esc(T('signup.step4.coming')) + '</dt>' + changeable(R.people.map(function (p) { var pq = personQs(p);
          return esc(p.name) + ' <small>' + esc(divName(p.div)) + '</small>' + (pq.length ? '<br><small>' + qReview(pq, p.answers) + '</small>' : ''); }).join('<br>'), 0, 'signup.step4.change.coming') + '</div>' +
        '<div><dt>' + esc(T('signup.step4.pass_to')) + '</dt>' + changeable(esc(R.email) + '<br><small>' + esc(T('signup.step4.updates', { answer: R.news ? T('form.yes') : T('form.no') })) + '</small>', 1, 'signup.step4.change.contact') + '</div>' +
        (regQs().length ? '<div><dt>' + esc(T('signup.step4.answers')) + '</dt>' + changeable(qReview(regQs(), R.answers), 1, 'signup.step4.change.answers') + '</div>' : '') +
        '<div><dt>' + esc(T('signup.step4.waiver')) + '</dt>' + changeable(esc(T('signup.step4.signed', { name: R.sig })) + (youth().length ? '<br><small>' + esc(T('signup.step4.also_for', { names: names(youth()) })) + '</small>' : ''), 2, 'signup.step4.change.waiver') + '</div>' +
        '<div><dt>' + esc(T('signup.step4.photos')) + '</dt>' + changeable(esc(R.photo ? T('signup.step4.photo.yes') : T('signup.step4.photo.no')) + (!R.photo && R.photoNote ? '<br><small>' + esc(T('signup.step4.photo.note')) + '</small>' : ''), 2, 'signup.step4.change.photo') + '</div></dl>' +
        (paid ? '<div class="paybox">' + lines + '<p class="tot lk-well"><span>' + esc(T('signup.step4.total')) + '</span><b class="lk-num">' + usd(total) + '</b></p><p class="hint">' + esc(T('signup.step4.no_fees')) + '</p>' +
          '<p class="lbl">' + esc(T('signup.step4.pay_at', { total: usd(total) })) + '</p></div>'
          : '<div class="paybox free"><p class="tot lk-well"><span>' + esc(T('signup.step4.total')) + '</span><b class="lk-num">' + esc(T('signup.step4.free')) + '</b></p><p class="hint">' + esc(ev.kind === 'hosted' ? T('signup.step4.hosted') : T('signup.step4.free_note')) + '</p></div>') +
        /* Hidden from people and screen readers. Only a bot fills it, and the server then drops the sign-up. */
        trap('rg-hp');
    }
    d.innerHTML = head(esc(ev.name) + ' · ' + esc(dateText(ev)), esc(stepTitle(s)), esc(T('signup.close'))) + railHtml(s) + '</header>' +
      '<div class="lk-window-b dlg-b">' + b + '</div>' +
      '<footer class="lk-window-f dlg-f">' + (s ? '<button type="button" class="' + BTN2 + '" data-back>' + esc(T('signup.back')) + '</button>' : '<span></span>') +
      '<button type="button" class="' + BTN1 + '" data-next' + (s === 3 && R.busy ? ' disabled aria-busy="true"' : '') + '>' + esc(s < 3 ? T('signup.continue') : T('signup.register')) + '</button></footer>';
    if (err) errAt(d, at, err);
  }
  /* A Change button on the review step: "Change", and for a screen reader what it changes. */
  function change(step, key) { return '<button type="button" class="lk-btn lk-ledge lk-32" data-go="' + step + '">' + esc(T('signup.step4.change')) + '<span class="sr"> ' + esc(T(key)) + '</span></button>'; }
  /* A review line's dd with its Change button inside it (step 21: a dl holds only dt and dd), the words and the button
     on the row's own columns (.rev dd.ch in ui.css), where the button stood when it followed the dd. */
  function changeable(html, step, key) { return '<dd class="ch"><div>' + html + '</div>' + change(step, key) + '</dd>'; }
  /* "optional" beside a label. */
  function OPT() { return '<span class="opt">' + esc(T('form.optional')) + '</span>'; }
  function regAdvance() { R.step++; regDraw(); focusTitle(); var bd = $('#sc-reg .dlg-b'); if (bd) bd.scrollTop = 0; }
  /* Photo permission left unticked: ask once, in a pop-up, whether the person wants to tell the organizer about a privacy concern.
     Skipping is fine. The note travels with the sign-up: /api/register saves it on the registration and as a messages row
     of kind 'privacy', and emails it to the team inbox. */
  function photoNoteSend(note) { R.photoNote = note; }
  function photoAsk(done) {
    var d = dlg('sc-photo', T('photo.window.label'));
    d.classList.add('mini');
    d.innerHTML = head(esc(T('photo.kicker')), esc(T('photo.title')), esc(T('photo.close'))) + '</header>' +
      '<div class="lk-window-b dlg-b"><p class="note">' + esc(T('photo.note')) + '</p>' +
      '<div class="fld"><label for="ph-note">' + esc(T('photo.message')) + ' ' + OPT() + '</label><textarea class="lk-field" id="ph-note" rows="4" maxlength="600">' + esc(R.photoNote) + '</textarea></div>' +
      '<p class="safe">' + I.lock + ' ' + esc(T('photo.safe')) + '</p></div>' +
      '<footer class="lk-window-f dlg-f"><button type="button" class="' + BTN2 + '" data-skip>' + esc(T('photo.skip')) + '</button><button type="button" class="' + BTN1 + '" data-send>' + esc(T('photo.send')) + '</button></footer>';
    d.onclick = function (e) {
      if (e.target.closest('[data-skip]')) { d.close(); return; }
      if (!e.target.closest('[data-send]')) return;
      var ta = $('#ph-note', d), v = ta.value.trim();
      if (!v) { errAt(d, '#ph-note', T('photo.error')); ta.focus(); return; }
      photoNoteSend(v); d.close();
    };
    d.onclose = function () { d.onclose = null; R.photoAsked = true; done(); };
    d.showModal(); var t = $('[data-title]', d); if (t) t.focus();
  }
  function drawCode(c, seed) {
    var N = 21, q = 2, m = c.width / (N + q * 2), x = c.getContext('2d'), rnd = SCSUNSET.seeded(seed);
    x.fillStyle = token('--paper'); x.fillRect(0, 0, c.width, c.height); x.fillStyle = token('--on-paper');
    function fin(r, cc) { for (var y = 0; y < 7; y++) for (var k = 0; k < 7; k++) { var on = y === 0 || y === 6 || k === 0 || k === 6 || (y > 1 && y < 5 && k > 1 && k < 5); if (on) x.fillRect((cc + k + q) * m, (r + y + q) * m, m + .5, m + .5); } }
    for (var r = 0; r < N; r++) for (var k2 = 0; k2 < N; k2++) {
      var inF = (r < 8 && k2 < 8) || (r < 8 && k2 > N - 9) || (r > N - 9 && k2 < 8);
      if (!inF && rnd() > .52) x.fillRect((k2 + q) * m, (r + q) * m, m + .5, m + .5);
    }
    fin(0, 0); fin(0, N - 7); fin(N - 7, 0);
  }
  /* Where a server error belongs: the step that asks for that field, and the control to focus there. */
  var FIELD_AT = { people: [0, '#pn0'], email: [1, '#rg-em'], phone: [1, '#rg-ph'], news_opt_in: [1, '#rg-news'], waiver_agreed: [2, '#rg-agree'],
    guardian_confirmed: [2, '#rg-guard'], waiver_name: [2, '#rg-sig'], photo_permission: [2, '#rg-photo'], privacy_note: [2, '#rg-photo'] };
  function fieldAt(f) {
    var m = /^people\.(\d+)\.(name|division)$/.exec(f || '');
    if (m) return [0, m[2] === 'name' ? '#pn' + m[1] : 'input[name="div' + m[1] + '"]'];
    /* Step 15: a person's answer is on step 1 under their name, the sign-up's own on step 2. */
    var pa = /^people\.(\d+)\.answers(\.|$)/.exec(f || '');
    if (pa) return [0, qField(f, personPrefix(pa[1]), 'people.' + pa[1] + '.answers') || '#pn' + pa[1]];
    if (/^answers(\.|$)/.test(f || '')) return [1, qField(f, 'rq-') || '#rg-em'];
    return FIELD_AT[f] || [3, '[data-next]'];
  }
  function regPayload(website) {
    var body = { request_id: R.rid, event: R.ev.id,
      people: R.people.map(function (p) { return { name: p.name, division: p.div.toLowerCase() }; }),
      email: R.email, phone: R.phone, news_opt_in: R.news,
      waiver_agreed: R.agree, waiver_name: R.sig, guardian_confirmed: !!(minors().length && R.guardian),
      photo_permission: R.photo, privacy_note: R.photo ? '' : R.photoNote, website: website };
    /* Step 15: the version the page was drawn from, and the answers to the questions that apply, and only those. */
    var v = siteVersion();
    if (v !== null) body.site_version = v;
    var rq = regQs();
    if (rq.length) body.answers = qSend(rq, R.answers);
    R.people.forEach(function (p, i) { var pq = personQs(p); if (pq.length) body.people[i].answers = qSend(pq, p.answers); });
    return body;
  }
  /* The last step: post the sign-up. The button stays disabled until the server answers. */
  function regSubmit(btn) {
    if (R.busy) return;
    var r = R, d = $('#sc-reg');
    r.busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    API.register(regPayload(trapValue('rg-hp', r))).then(function (res) {
      r.busy = false;
      if (R !== r) return; /* a new sign-up was started meanwhile */
      var data = res.data || {}, e = API.errorOf(res), how = API.outcome(res, 'registration');
      if (how === 'done' && data.registration.pass_code) {
        R.done = data; R.step = 4; regDraw(); if (!d.open) d.showModal(); focusTitle(); return;
      }
      /* Answered ok with no pass: the hidden field held something, most likely put there by autofill. Clear it. */
      if (how === 'dropped') trapClear('rg-hp', r);
      /* A 4xx is a definite no: nothing was saved, so the next try is a new attempt. After a network error or a 5xx the
         same id is sent again, so a sign-up that did save is returned instead of saved twice. */
      if (how === 'refused' || how === 'dropped') R.rid = newId();
      if (res.status === 404 || res.status === 409) loadEvents();
      var msg = e.message || (res.ok ? T('signup.error.incomplete') : res.status ? T('signup.error.server') : T('signup.error.offline'));
      if (!d.open) return;
      var at = fieldAt(e.field); R.step = at[0]; regDraw(msg, at[1]);
      var f = $(at[1], d); if (f) f.focus(); else focusTitle();
    });
  }
  function regDone(d, res) {
    var ev = R.ev, reg = res.registration, n = reg.people, code = reg.pass_code;
    if (res.event && typeof res.event.going === 'number') { ev.going = res.event.going; if (res.event.capacity != null) ev.cap = res.event.capacity; }
    S.reg = { code: code, n: n, label: (R.people[0].name || T('signup.done.you')) + (n > 1 ? ' + ' + (n - 1) : ''), ev: ev.id };
    d.innerHTML = '<div class="lk-window-b dlg-b done"><div class="pop">' + I.check + '</div><h2 data-title tabindex="-1">' + esc(T('signup.done.title')) + '</h2>' +
      '<p class="lead">' + esc(T('signup.done.lead', { n: n, event: ev.name, date: dateText(ev) })) + '</p>' +
      '<div class="pass lk-panel"><canvas width="168" height="168" role="img" aria-label="' + esc(T('signup.done.code', { code: code })) + '"></canvas><div><p class="pk">' + esc(T('signup.done.pass')) + '</p><p class="pc lk-well num">' + esc(code) + '</p>' +
      '<p class="pw">' + esc(names(R.people)) + '</p><p>' + esc(ev.place) + '<br>' + esc(ev.city) + (ev.checkin ? '<br>' + esc(T('signup.done.checkin', { time: ev.checkin })) : '') + '</p></div></div>' +
      /* Only when the pass email went out. Skipped or failed: no claim, the pass on this screen is the one to keep. */
      (reg.email === 'sent' ? '<p class="lead sent">' + esc(T('signup.done.sent', { email: R.email })) + '</p>' : '') +
      /* Only when paying online is on and money is owed: the server sends a pay token then, and nothing otherwise. */
      (reg.pay_token && reg.total_cents > 0 ? '<p class="lead pay-now">' + esc(T('signup.done.owe', { total: usd(reg.total_cents) })) + '</p>' +
        '<p class="pay-go"><a class="lk-btn lk-clear lk-48" href="/pay#' + esc(reg.pay_token) + '" target="_blank" rel="noopener">' + esc(T('signup.done.pay')) + '</a></p>' : '') +
      '<h3>' + esc(T('signup.done.next')) + '</h3><ol class="nextl lk-steps lk-bare"><li>' + esc(T('signup.done.next1')) + '</li>' +
      '<li>' + esc(T('signup.done.next2', { n: n })) + '</li><li>' + esc(T('signup.done.next3')) + '</li></ol></div>' +
      '<footer class="lk-window-f dlg-f"><button type="button" class="' + BTN2 + '" data-copy>' + esc(T('signup.done.copy')) + '</button><button type="button" class="' + BTN1 + '" data-close>' + esc(T('signup.done.done')) + '</button></footer>';
    drawCode($('canvas', d), code); renderEvents(); refresh();
  }
  /* Step 15: a new division asks that division's questions, so step 1 is drawn again, keeping every answer given. */
  document.addEventListener('change', function (e) {
    var d = e.target.closest('#sc-reg'); if (!d || !R || R.step !== 0 || !/^div\d$/.test(e.target.name || '')) return;
    var i = +e.target.name.slice(3), p = R.people[i]; if (!p) return;
    var before = personQs(p).map(function (q) { return q.id; }).join(' ');
    regRead();
    if (personQs(p).map(function (q) { return q.id; }).join(' ') === before) return;
    regDraw(); var again = $('input[name="div' + i + '"]:checked', d); if (again) again.focus();
  });
  document.addEventListener('click', function (e) {
    var d = e.target.closest('#sc-reg'); if (!d || !R) return;
    var t = e.target.closest('button'); if (!t) return;
    if (t.hasAttribute('data-add')) { regRead(); if (R.people.length < 8) R.people.push({ name: '', div: 'Youth', answers: {} }); regDraw(); var f = $('#pn' + (R.people.length - 1), d); if (f) f.focus(); }
    else if (t.hasAttribute('data-rm')) { regRead(); R.people.splice(+t.getAttribute('data-rm'), 1); regDraw(); }
    else if (t.hasAttribute('data-go')) { R.step = +t.getAttribute('data-go'); regDraw(); focusTitle(); }
    else if (t.hasAttribute('data-back')) { regRead(); R.step--; regDraw(); focusTitle(); }
    else if (t.hasAttribute('data-next')) { regRead(); var bad = regCheck();
      if (bad) { regDraw(bad[1], bad[0]); var b2 = $(bad[0], d); if (b2) b2.focus(); return; }
      if (R.step === 2 && !R.photo && !R.photoAsked) { photoAsk(regAdvance); return; }
      if (R.step === 3) { regSubmit(t); return; }
      regAdvance(); }
    else if (t.hasAttribute('data-copy')) { var txt = T('signup.copy.text', { event: R.ev.name, date: dateText(R.ev), place: R.ev.place, city: R.ev.city, code: S.reg ? S.reg.code : '' });
      try { navigator.clipboard.writeText(txt).then(function () { toast(T('signup.copy.done'), 'ok'); }, function () { toast(txt); }); } catch (x) { toast(txt); } }
  });

  /* ---------- the waitlist (step 25) ----------
     While an event has no spot left, its Register buttons open this short form instead of the sign-up steps: how many
     are coming, a name, an email, a phone if they like and the news box. No waiver and no payment. It posts to
     /api/message with kind 'waitlist', one attempt per opening: a retry after no answer or a 5xx sends the same id, and
     the same address on the same event answers the first entry. With a spot on every event nothing here is drawn. */
  function isFull(ev) { return LIVE.state === 'live' && typeof ev.cap === 'number' && going(ev) >= ev.cap; }
  function wlCount(id, label, v) {
    var o = ''; for (var i = 0; i <= 8; i++) o += '<option value="' + i + '"' + (i === v ? ' selected' : '') + '>' + i + '</option>';
    return '<div class="fld"><label for="' + id + '">' + esc(label) + '</label><span class="lk-select"><select class="lk-field" id="' + id + '" aria-describedby="wl-n-h">' + o + '</select></span></div>';
  }
  function wlOpen(ev) {
    var d = dlg('sc-wait', T('waitlist.window.label')), att = { rid: newId(), trapOff: false, busy: false };
    d.classList.add('mini');
    d.innerHTML = head(esc(ev.name) + ' · ' + esc(dateText(ev)), esc(T('waitlist.title')), esc(T('signup.close'))) + '</header>' +
      '<div class="lk-window-b dlg-b"><form id="wl-f" novalidate>' +
      '<p class="note">' + esc(T('waitlist.note')) + '</p>' +
      '<fieldset class="fld"><legend class="lbl">' + esc(T('waitlist.people')) + '</legend><div class="two">' +
      wlCount('wl-ad', T('waitlist.adults'), 1) + wlCount('wl-yo', T('waitlist.youth'), 0) + '</div><span class="hint" id="wl-n-h">' + esc(T('waitlist.people.hint')) + '</span></fieldset>' +
      field('wl-name', esc(T('waitlist.name')), 'type="text" maxlength="80" autocomplete="name"', '', '') +
      field('wl-em', esc(T('waitlist.email')), 'type="email" maxlength="254" autocomplete="email" inputmode="email"', esc(T('waitlist.email.hint')), '') +
      field('wl-ph', esc(T('waitlist.phone')) + ' ' + OPT(), 'type="tel" maxlength="30" autocomplete="tel" inputmode="tel"', esc(T('waitlist.phone.hint')), '') +
      '<label class="chk"><input type="checkbox" class="lk-check" id="wl-news"><span><b>' + esc(T('waitlist.news')) + '</b></span></label>' + trap('wl-hp') +
      '</form><p class="safe">' + I.lock + ' ' + esc(T('waitlist.safe')) + '</p></div>' +
      '<footer class="lk-window-f dlg-f"><button type="button" class="' + BTN2 + '" data-close>' + esc(T('waitlist.cancel')) + '</button><button type="submit" class="' + BTN1 + '" form="wl-f">' + esc(T('waitlist.join')) + '</button></footer>';
    var f = $('#wl-f', d), btn = $('[form="wl-f"]', d);
    function bad(msg, n) { errAt(d, n || null, msg); if (n) n.focus(); }
    f.onsubmit = function (e) {
      e.preventDefault(); if (att.busy) return;
      var ad = $('#wl-ad', f), yo = $('#wl-yo', f), nm = $('#wl-name', f), em = $('#wl-em', f), ph = $('#wl-ph', f),
        adults = +ad.value, youthN = +yo.value, name = nm.value.trim(), to = em.value.trim();
      if (!(adults + youthN >= 1 && adults + youthN <= 8)) return bad(T('waitlist.error.people'), ad);
      if (!name) return bad(T('waitlist.error.name'), nm);
      if (!EMAIL_RE.test(to)) return bad(T('waitlist.error.email'), em);
      errAt(d, null, ''); att.busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
      var body = { request_id: att.rid, kind: 'waitlist', event: ev.id, adults: adults, youth: youthN, name: name, email: to, phone: ph.value.trim(),
        news_opt_in: $('#wl-news', f).checked, website: trapValue('wl-hp', att) }, v = siteVersion();
      if (v !== null) body.site_version = v;
      API.sendMessage(body).then(function (res) {
        att.busy = false; btn.disabled = false; btn.removeAttribute('aria-busy');
        if (!d.contains(f)) return;
        var how = API.outcome(res, 'message'), x = API.errorOf(res);
        if (how === 'done') {
          d.innerHTML = '<div class="lk-window-b dlg-b done"><div class="pop">' + I.check + '</div><h2 data-title tabindex="-1">' + esc(T('waitlist.done.title')) + '</h2><p class="lead sent">' + esc(T('waitlist.done.lead', { event: ev.name })) + '</p></div>' +
            '<footer class="lk-window-f dlg-f"><span></span><button type="button" class="' + BTN1 + '" data-close>' + esc(T('waitlist.done.done')) + '</button></footer>';
          var t = $('[data-title]', d); if (t) t.focus(); return;
        }
        if (how === 'dropped') trapClear('wl-hp', att);
        if (how === 'refused' || how === 'dropped') att.rid = newId();
        /* A spot came free, or the event changed: the list is read again, so the next press does the right thing. */
        if (res.status === 404 || res.status === 409) loadEvents();
        bad(res.status === 503 && x.code === 'waitlist_not_ready' ? T('waitlist.error.not_ready')
          : x.message || (res.ok ? T('waitlist.error.incomplete') : res.status ? T('waitlist.error.server') : T('waitlist.error.offline')),
          x.field === 'name' ? nm : x.field === 'email' ? em : x.field === 'phone' ? ph : x.field === 'adults' ? ad : null);
      });
    };
    if (!d.open) d.showModal(); var t = $('[data-title]', d); if (t) t.focus();
  }
  /* An offer email's link, /#signup/<slug>: once the events have loaded, sign-up opens for that event (or its waitlist,
     if the spot has gone again), and the address goes back to the plain page. Read once, on the first load. */
  var LINKED = /^#signup\/([a-z0-9][a-z0-9-]{0,63})$/.exec(location.hash || '');
  function openLinked() {
    if (!LINKED || LIVE.state !== 'live') return;
    var slug = LINKED[1]; LINKED = null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (x) { /* the address stays */ }
    if (S.events.some(function (e) { return e.id === slug; })) regOpen(slug);
  }

  /* ---------- one page per event: results by challenge, points, overall (D0838, D0142, LAW-23) ---------- */
  /* Published results come from GET /api/results: { events, records }, newest event first. Until it answers the board,
     the podium and the records strip are grey blocks; if it cannot be reached (or has nothing published) the results
     in data.js show instead, with nothing said. A row is [name, shown value, flag, result id]: flag 'unknown' for an
     unclaimed result, 'claimed' once this visitor's claim on it was saved (on this page only). */
  var RES = { state: 'pending' };
  function dayLabel(iso) { var p = String(iso || '').split('-'); return p.length < 3 ? '' : MON(+p[1] - 1) + ' ' + (+p[2]) + ', ' + p[0]; }
  function pastFromApi(list) {
    var out = {};
    list.forEach(function (e) {
      var p = e.date.split('-'), known = SC.past[e.slug] || {}, r = {}, order = [];
      e.challenges.forEach(function (c) {
        if (!RULES.CHALLENGES[c.challenge] || !c.results.length) return;
        order.push(c.challenge);
        r[c.challenge] = c.results.map(function (x) {
          var mine = x.name == null && S.claimed[x.id];
          return mine ? [mine, x.shown, 'claimed', x.id] : [x.name == null ? T('results.unknown') : x.name, x.shown, x.name == null ? 'unknown' : null, x.id];
        });
      });
      if (!order.length) return;
      /* photos and the recap video come from /api/media; these from data.js are the fallback when it cannot be reached */
      out[e.slug] = { tab: MON(+p[1] - 1) + ' ' + (+p[2]), iso: e.date, label: dayLabel(e.date), title: e.name, order: order, photos: known.photos || [], video: known.video, r: r, episode: episodeOf(e) };
    });
    return out;
  }
  function loadResults() {
    var get = API.getResults ? API.getResults() : Promise.resolve({ ok: false, status: 0, data: null });
    return get.then(function (res) {
      var d = res.ok && res.data, past = d && Array.isArray(d.events) ? pastFromApi(d.events) : {}, keys = Object.keys(past);
      if (keys.length) { RES.state = 'live'; S.past = past; S.evKey = d.events.filter(function (e) { return past[e.slug]; })[0].slug; S.tab = null; S.order = d.events.map(function (e) { return e.slug; }).filter(function (k) { return past[k]; }); }
      else { RES.state = 'down'; S.past = clone(SC.past); S.evKey = 'oct14'; S.order = null; }
      var recs = d && Array.isArray(d.records) ? d.records.filter(function (x) { return RULES.CHALLENGES[x.challenge]; }) : [];
      S.records = recs.length ? recs.map(function (x) { return { c: x.challenge, who: x.name, v: x.shown, when: dayLabel(x.date) }; }) : SC.records;
      claimOpen = null;
      renderResults(); renderMarks(); renderEpisodes();
    });
  }
  /* ---------- the podcast (step 41) ---------- */
  /* The winners' episode, { title, url }, comes with its event from /api/results and /api/events, so the page asks for
     nothing more, and nothing of the other site's loads before a link to it is pressed. With none, all of it draws nothing. */
  function episodeOf(e) { var x = e.episode; return x && typeof x.title === 'string' && x.title && /^https:\/\//.test(x.url || '') ? { title: x.title, url: x.url } : null; }
  function listenTag(ep, cls, name) { return '<a class="' + cls + '" href="' + esc(ep.url) + '" rel="noopener noreferrer"' + (name ? ' aria-label="' + esc(name) + '"' : '') + '>' + I.phones; }
  /* The headphones beside a challenge's winner: its first place, or each of them on a tie, once the result has a name. */
  function winnerMark(ev, name) { return ev.episode ? listenTag(ev.episode, 'res-ep', T('board.listen_to', { name: name })) + '</a>' : ''; }
  /* The Podcast section's episodes: six at most, the newest event first. A section (and a link to it) that waited hidden,
     having no link to the show, shows once there is one. */
  var EPS = ''; /* the episodes on the page, so a list that is the same is not drawn again under someone's finger */
  function renderEpisodes() {
    var host = $('[data-sc="episodes"]'), by = {}, html; if (!host) return;
    S.events.forEach(function (e) { if (e.episode) by[e.id] = { name: e.name, iso: e.iso, ep: e.episode }; });
    Object.keys(S.past).forEach(function (k) { var e = S.past[k]; if (e.episode) by[k] = { name: e.title, iso: e.iso, ep: e.episode }; });
    html = Object.keys(by).map(function (k) { by[k].id = k; return by[k]; }).sort(function (a, b) { return a.iso < b.iso ? 1 : a.iso > b.iso ? -1 : 0; }).slice(0, 6).map(function (x, i) {
      return '<li class="' + (i ? 'lk-panel' : 'lk-raised') + '">' + (i ? '' : '<canvas data-sc-art="' + esc(x.id) + '" data-sun="' + sunOf(x) + '" width="1100" height="368" aria-hidden="true"></canvas>') + '<div><p>' + esc(x.name) + ' · <span>' + esc(dayLabel(x.iso)) + '</span></p><h4>' + esc(x.ep.title) + '</h4></div>' +
        listenTag(x.ep, 'lk-btn lk-clear', T('podcast.listen_to', { episode: x.ep.title })) + esc(T('podcast.listen')) + '</a></li>'; }).join('');
    if (html !== EPS) { EPS = html; $('.pcast-l', host).innerHTML = html; art(host); }
    host.hidden = !html;
    $$('[data-sc-podcast]').forEach(function (n) { n.hidden = !html; });
  }
  /* "Records to beat": one per challenge. The first time they are seen each number rolls up to its value, once (step 46).
     Under it is that record's history, each event's best so far, from the published results: three events or more, and only
     when it ends on the record itself. The line is hidden from screen readers, which have the number, the name and the day. */
  var ROLLED = false;
  function recLine(r) {
    var c = RULES.CHALLENGES[r.c], v = RULES.bestSoFar(Object.keys(S.past).map(function (k) { var e = S.past[k];
      return { day: e.iso, values: (e.r[r.c] || []).map(function (x) { return secs(x[1]); }) }; }), c.best), n = v.length;
    if (!n || v[n - 1] !== secs(r.v)) return '';
    var most = Math.abs(v[n - 1] - v[0]) || 1;
    return '<svg class="rec-l" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="' + v.map(function (x, i) {
      return (i ? 'L' : 'M') + +(i * 100 / (n - 1)).toFixed(1) + ' ' + +(18 - 16 * Math.abs(x - v[0]) / most).toFixed(1); }).join('') + '"/></svg>';
  }
  /* Pick your lane's two (step 46): the four records in the second card, and in the third who leads the latest board: the
     most points there, each name of a tie. */
  function renderLanes() {
    var wait = RES.state === 'pending', C = RULES.CHALLENGES, last = wait ? null : S.past[Object.keys(S.past).sort(function (a, b) { return S.past[a].iso < S.past[b].iso ? 1 : -1; })[0]], all = last ? compute(last) : [];
    $$('[data-sc="lanerecords"]').forEach(function (n) { n.innerHTML = (wait ? SC.records : S.records).map(function (r) {
      return '<div><dt>' + esc(C[r.c].name) + '</dt><dd>' + (wait ? ld(r.v) : esc(r.v)) + '</dd></div>'; }).join(''); });
    $$('[data-sc="leader"]').forEach(function (n) { n.innerHTML = wait || !all.length ? ld(T('results.ghost.athlete')) : all.filter(function (a) { return a.pts === all[0].pts; }).map(function (a) { return esc(a.name); }).join(' · ') +
      '<small>' + esc(T('results.pts', { n: all[0].pts })) + ' · ' + esc(last.tab) + '</small>'; });
  }
  function renderMarks() {
    renderLanes();
    var host = document.getElementById('marks'); if (!host) return;
    var C = RULES.CHALLENGES;
    if (RES.state === 'pending') {
      host.innerHTML = SC.records.map(function (r) { return '<div class="rec lk-well lk-stat" aria-hidden="true"><span>' + C[r.c].name + '</span><b class="num">' + ld(r.v) + '</b><small>' + ld(r.who + ' · ' + r.when) + '</small></div>'; }).join('');
      return;
    }
    host.innerHTML = S.records.map(function (r) {
      return '<div class="rec lk-well lk-stat"><span>' + C[r.c].name + '</span><b class="num" data-roll="' + r.c + '">' + esc(r.v) + '</b>' + recLine(r) + '<small><b>' + esc(r.who) + '</b> · ' + esc(r.when) + '</small></div>'; }).join('');
    if (reduce || ROLLED || RES.state === 'pending' || !window.IntersectionObserver) return;
    var io = new IntersectionObserver(function (es) { if (!es.some(function (e) { return e.isIntersecting; })) return;
      io.disconnect(); if (ROLLED) return; ROLLED = true; $$('[data-roll]', host).forEach(roll); }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(host);
  }
  /* "Mark" -> "Mark.", but "Zed Q." stays "Zed Q.": a sentence that ends on a name gets one full stop. */
  function stop(s) { return /[.!?]$/.test(s) ? s : s + '.'; }
  function secs(v) { if (typeof v === 'number') return v; var p = String(v).split(':'); return p.length > 1 ? (+p[0]) * 60 + (+p[1]) : +v; }
  /* Places in a challenge, best first: equal values share a place and the next place skips (1, 1, 3). */
  function places(rows) { var out = [], at = 0; rows.forEach(function (r, i) { if (i === 0 || secs(r[1]) !== secs(rows[i - 1][1])) at = i + 1; out.push(at); }); return out; }
  function compute(ev) {
    var tot = {}, out = [];
    ev.order.forEach(function (c) { var pl = places(ev.r[c]); ev.r[c].forEach(function (row, i) { var pts = RULES.points(pl[i]),
      /* an athlete is one name, whatever its case; each unclaimed result is its own row */
      k = row[2] === 'unknown' ? 'unknown:' + c + ':' + i : 'n:' + row[0].toLowerCase();
      if (!tot[k]) { tot[k] = { name: row[0], pts: 0, by: {}, flag: null }; out.push(tot[k]); } tot[k].pts += pts; tot[k].by[c] = pts; if (row[2] === 'unknown') tot[k].flag = 'unknown'; }); });
    return out.sort(function (a, b) { return b.pts - a.pts; });
  }
  /* Who could an unnamed result belong to? Anyone with a score that night in another challenge and none in this one. */
  function suggest(ev, c) {
    var have = {}, cand = []; ev.r[c].forEach(function (r) { if (r[2] !== 'unknown') have[r[0].toLowerCase()] = 1; });
    ev.order.forEach(function (k) { if (k !== c) ev.r[k].forEach(function (r) { var n = r[0].toLowerCase();
      if (r[2] !== 'unknown' && !have[n]) { have[n] = 1; cand.push(r[0]); } }); });
    return cand;
  }
  function pastKeys() { return S.order || Object.keys(S.past); }
  function unknowns() { var out = []; pastKeys().forEach(function (k) { var ev = S.past[k]; ev.order.forEach(function (c) { ev.r[c].forEach(function (r) { if (r[2] === 'unknown') out.push([k, c]); }); }); }); return out; }
  var claimOpen = null; /* the index, in the challenge on screen, of the unclaimed result whose name box is open */
  var CLAIM = {};       /* the attempt behind each claim, by result id: { rid, trapOff, busy } */
  /* While /api/results has not answered: the board, the podium and the event line as grey blocks of their size. */
  function renderResultsWaiting() {
    var row = function (n, by) { var t = ''; for (var i = 0; i < n; i++) t += '<tr><td class="num rk">' + ld('0') + '</td><th scope="row">' + ld(T('results.ghost.name')) + (by ? '<small class="res-by">' + ld('000 000 000') + '</small>' : '') + '</th><td class="num r">' + ld('00') + '</td><td class="num r">' + ld('00') + '</td></tr>'; return t; };
    /* the grey tabs are the fallback events' own, so they take the space the live ones will */
    var ghostTabs = Object.keys(SC.past).map(function (k) { return SC.past[k].tab; });
    var html = '<p class="sr" role="status">' + esc(T('results.loading')) + '</p><div aria-hidden="true"><div class="res-h"><div class="lk-tabs ev-tabs">' + ghostTabs.map(function (t) { return '<label>' + ld(t) + '</label>'; }).join('') + '</div>' +
      '<p class="hint">' + esc(T('results.hint')) + '</p></div><div class="res-grid">' +
      '<section class="res-card lk-panel"><h3>' + esc(T('results.overall')) + '</h3><div class="res-x"><table class="res lk-table res-o"><tbody>' + row(8, true) + '</tbody></table></div></section>' +
      '<section class="res-card lk-panel"><div class="lk-seg lk-scroll ch-tabs">' + ld(RULES.CHALLENGES.squats.name) + '</div><div class="res-x"><table class="res lk-table"><tbody>' + row(8) + '</tbody></table></div></section></div></div>';
    $$('[data-sc="results"]').forEach(function (h) { h.innerHTML = html; });
    $$('[data-sc="podium"]').forEach(function (h) {
      h.innerHTML = [1, 2, 3].map(function (i) { return '<li aria-hidden="true"><b>' + ld(T('results.ghost.athlete')) + '</b><span class="num">' + ld(T('results.pts', { n: '00' })) + '</span><span class="lk-step num' + (i === 1 ? '' : ' lk-raised') + '">' + i + '</span></li>'; }).join('');
    });
    $$('[data-sc="evmedia"]').forEach(function (h) { h.innerHTML = '<div class="ph ld lk-media" aria-hidden="true"></div><div class="ph ld lk-media" aria-hidden="true"></div><div class="ph ld lk-media" aria-hidden="true"></div>'; });
    refresh();
  }
  function renderResults() {
    if (RES.state === 'pending') return renderResultsWaiting();
    var ev = S.past[S.evKey]; if (!S.tab || ev.order.indexOf(S.tab) < 0) S.tab = ev.order[0];
    var all = compute(ev), top = all.length ? all[0].pts : 1, C = RULES.CHALLENGES, c = C[S.tab], rows = ev.r[S.tab];
    var vals = rows.map(function (r) { return secs(r[1]); }), mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals);
    var keys = pastKeys(), un = unknowns(), cand = suggest(ev, S.tab), pl = places(rows);
    var flag = un.length ? '<p class="res-flag" role="status"><span class="sq" aria-hidden="true"></span>' + TR('results.flag', { n: un.length, date: S.past[un[0][0]].label, challenge: C[un[0][1]].name }, { n: '<b class="num">' + un.length + '</b>' }) +
      (S.evKey === un[0][0] && S.tab === un[0][1] ? '' : ' <button type="button" class="lnk in" data-sc-goto="unknown">' + esc(T('results.show_it')) + '</button>') + '</p>' : '';
    var unclaimedTag = ' <span class="lk-status lk-quiet">' + esc(T('results.unclaimed')) + '</span>', ptsCol = '<th scope="col" class="r">' + esc(T('results.col.points')) + '</th>',
      rankCols = '<th scope="col">' + esc(T('results.col.rank')) + '</th><th scope="col">' + esc(T('results.col.athlete')) + '</th>';
    var html = '<div class="res-h"><div class="lk-tabs ev-tabs" role="radiogroup" aria-label="' + esc(T('results.event')) + '">' + keys.map(function (k) {
        return '<label><input type="radio" name="res-ev" value="' + k + '"' + (k === S.evKey ? ' checked' : '') + '>' + esc(S.past[k].tab) + '</label>'; }).join('') + '</div>' +
      '<p class="hint">' + esc(T('results.hint')) + '</p></div>' + flag + '<div class="res-grid">' +
      '<section class="res-card lk-panel"><h3 id="res-o">' + esc(T('results.overall')) + '</h3><div class="res-x" role="region" tabindex="0" aria-labelledby="res-o"><table class="res lk-table res-o' + (ev.order.length > 3 ? ' res-4' : '') + '"><thead><tr>' + rankCols +
      ev.order.map(function (k) { return '<th scope="col" class="r ch">' + C[k].short + '</th>'; }).join('') + ptsCol + '</tr></thead><tbody>' +
      all.map(function (a, i) { return '<tr class="' + (i < 3 ? 'pod' : '') + (a.flag ? ' unk' : '') + '"><td class="num rk">' + (i + 1) + '</td><th scope="row">' + esc(a.name) + (a.flag ? unclaimedTag : '') +
          /* Step 47: where the columns do not fit, the challenges are a second line under the name. */
          '<small class="res-by">' + ev.order.map(function (k) { return '<span>' + C[k].short + ' <b class="num">' + (a.by[k] || '–') + '</b></span>'; }).join(' ') + '</small></th>' +
        ev.order.map(function (k) { return '<td class="num r ch">' + (a.by[k] || '<span aria-label="' + esc(T('results.dnp')) + '">–</span>') + '</td>'; }).join('') +
        '<td class="barc"><span class="lk-bar" aria-hidden="true"><i data-w="' + Math.round(a.pts / top * 100) + '"></i></span><b class="num">' + a.pts + '</b></td></tr>'; }).join('') +
      '</tbody></table></div>' + sample('results.sample') + '</section>' +
      '<section class="res-card lk-panel" aria-label="' + esc(T('results.by_challenge')) + '"><div class="lk-seg lk-scroll ch-tabs" role="tablist" aria-label="' + esc(T('results.challenge')) + '">' + ev.order.map(function (k) {
        return '<button type="button" role="tab" aria-selected="' + (k === S.tab) + '" aria-controls="res-p" tabindex="' + (k === S.tab ? 0 : -1) + '" data-tab="' + k + '"' + (k === S.tab ? ' id="res-t"' : '') + '>' + C[k].name + '</button>'; }).join('') + '</div>' +
      '<div class="res-x" role="tabpanel" tabindex="0" aria-labelledby="res-t" id="res-p"><table class="res lk-table"><thead><tr>' + rankCols + '<th scope="col" class="r">' + esc(c.unit === 'time' ? T('results.col.time') : T('results.col.reps')) + '</th>' + ptsCol + '</tr></thead><tbody>' +
      rows.map(function (r, i) { var v = secs(r[1]), w = c.best === 'low' ? mn / v : v / mx, f = r[2];
        var tr = '<tr class="' + (pl[i] <= 3 ? 'pod' : '') + (f ? ' unk' + (f === 'claimed' ? ' ok' : '') : '') + '"><td class="num rk">' + pl[i] + '</td><th scope="row">' + esc(r[0]) + (pl[i] === 1 && !f ? winnerMark(ev, r[0]) : '') +
          (f === 'unknown' ? unclaimedTag : f === 'claimed' ? ' <span class="lk-status lk-ok">' + esc(T('results.claimed')) + '</span>' : '') +
          '</th><td class="barc"><span class="lk-bar" aria-hidden="true"><i data-w="' + Math.round(w * 100) + '"></i></span><b class="num">' + esc(r[1]) + '</b></td><td class="num r">' + RULES.points(pl[i]) + '</td></tr>';
        /* A claim goes to the team, who assign it or not. Nothing changes for anyone else, and there is no undo. */
        if (f === 'unknown') tr += '<tr class="unk-x"><td colspan="4"><div class="claim"><p><b>' + esc(T('results.claim.none')) + '</b> ' +
          esc(cand.length === 1 ? T('results.claim.likely', { name: cand[0], challenge: c.name }) : T('results.claim.or')) + '</p>' +
          (claimOpen === i ? '<form class="volf" data-claim-form="' + i + '">' + field('claim-n', esc(T('results.claim.name')), 'type="text" maxlength="40" autocomplete="name"', '', '') + trap('claim-hp') + '<button class="lk-btn lk-ledge lk-48">' + esc(T('results.claim.button')) + '</button></form>'
            : '<div class="claim-a">' + (cand.length === 1 ? '<button type="button" class="lk-btn lk-clear lk-32" data-claim="' + esc(cand[0]) + '" data-claim-i="' + i + '">' + esc(T('results.claim.assign', { name: cand[0] })) + '</button>' : '') +
              '<button type="button" class="lk-btn lk-clear lk-32" data-claim-other="' + i + '">' + esc(cand.length === 1 ? T('results.claim.else') : T('results.claim.this')) + '</button></div>') + '</div></td></tr>';
        if (f === 'claimed') tr += '<tr class="unk-x ok"><td colspan="4"><div class="claim"><p>' + esc(T('results.claim.sent', { name: stop(r[0]) })) + '</p></div></td></tr>';
        return tr; }).join('') +
      '</tbody></table></div></section></div>' + (ev.episode ? '<p class="res-pod">' + listenTag(ev.episode, 'lk-btn lk-clear') + esc(T('board.listen')) + '</a></p>' : '') + sponsorsRow(ev);
    $$('[data-sc="results"]').forEach(function (h) {
      /* Step 29: the challenge row is the kit's glass segmented row, its chip sliding from the challenge before (look.js).
         The bars get their widths here (CSSOM, not a style attribute). */
      h.innerHTML = html;
      $$('.lk-bar i[data-w]', h).forEach(function (b) { b.style.width = b.getAttribute('data-w') + '%'; });
      if (window.SCLOOK) SCLOOK.init(h);
    });
    $$('[data-sc="podium"]').forEach(function (h) {
      h.innerHTML = all.slice(0, 3).map(function (a, i) { return '<li><b>' + esc(a.name) + '</b><span class="num">' + esc(T('results.pts', { n: a.pts })) + '</span><span class="lk-step num' + (i ? ' lk-raised' : '') + '">' + (i + 1) + '</span></li>'; }).join('');
    });
    renderEvMedia(); refresh();
  }
  /* Sends a claim on the unclaimed result at index i of the challenge on screen, as name. Once saved, this visitor's
     board shows the name with "Claimed · staff to confirm"; everyone else's is unchanged until staff assign it. */
  function claimSend(i, name, btn) {
    var rows = S.past[S.evKey].r[S.tab], r = rows[i]; if (!r || r[2] !== 'unknown') return;
    name = name.replace(/\s+/g, ' ').trim();
    if (!name) { toast(T('results.claim.error.empty'), 'err'); return; }
    if (name.length > 40) { toast(T('results.claim.error.long'), 'err'); return; }
    if (rows.some(function (x) { return x !== r && x[2] !== 'unknown' && x[0].toLowerCase() === name.toLowerCase(); })) { toast(T('results.claim.error.taken', { name: name }), 'err'); return; }
    if (!r[3]) { toast(T('results.claim.error.off'), 'err'); return; }
    var id = r[3], att = CLAIM[id] || (CLAIM[id] = { rid: newId(), trapOff: false, busy: false });
    if (att.busy) return;
    att.busy = true; if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
    API.sendMessage({ request_id: att.rid, kind: 'claim', name: name, details: { result_id: id }, website: trapValue('claim-hp', att) }).then(function (res) {
      var how = API.outcome(res, 'message'), x = API.errorOf(res);
      att.busy = false; if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
      if (how === 'done') {
        CLAIM[id] = null; S.claimed[id] = name; r[0] = name; r[2] = 'claimed'; claimOpen = null; renderResults();
        toast(T('results.claim.toast', { name: stop(name) }), 'ok'); return;
      }
      if (how === 'dropped') trapClear('claim-hp', att);
      if (how === 'refused' || how === 'dropped') att.rid = newId();
      toast(x.message || (res.ok ? T('results.claim.error.incomplete') : res.status ? T('results.claim.error.server') : T('results.claim.error.offline')), 'err');
    });
  }
  document.addEventListener('change', function (e) { if (e.target.name === 'res-ev') { S.evKey = e.target.value; S.tab = null; claimOpen = null; renderResults();
    var again = $('input[name="res-ev"]:checked', e.target.closest('[data-sc="results"]') || document); if (again) again.focus(); } });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-tab]'); if (t) { S.tab = t.getAttribute('data-tab'); claimOpen = null; var host = t.closest('[data-sc="results"]'); renderResults();
      var again = $('[data-tab="' + S.tab + '"]', host || document); if (again) again.focus(); return; }
    var c1 = e.target.closest('[data-claim]'); if (c1) { claimSend(+c1.getAttribute('data-claim-i'), c1.getAttribute('data-claim'), c1); return; }
    var c2 = e.target.closest('[data-claim-other]'); if (c2) { claimOpen = +c2.getAttribute('data-claim-other'); renderResults(); var inp = $('#claim-n'); if (inp) inp.focus(); return; }
    var go = e.target.closest('[data-sc-goto]'); if (go) { var u = unknowns()[0]; if (u) { S.evKey = u[0]; S.tab = u[1]; renderResults(); }
      var tg = $('[data-sc="results"]'); if (tg && go.getAttribute('data-sc-goto') === 'unknown-jump') tg.scrollIntoView({ block: 'start' }); }
  });
  document.addEventListener('keydown', function (e) { var t = e.target.closest && e.target.closest('[data-tab]'); if (!t || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    var o = S.past[S.evKey].order, i = o.indexOf(S.tab) + (e.key === 'ArrowRight' ? 1 : -1); S.tab = o[(i + o.length) % o.length]; claimOpen = null; var host = t.closest('[data-sc="results"]'); renderResults();
    var n = $('[data-tab="' + S.tab + '"]', host || document); if (n) n.focus(); });

  /* ---------- photos and video: what the team chose in the portal, from GET /api/media (D0404, D0408, D0443) ---------- */
  /* { home, gallery, events, reel, drone }, visible and ready items only. Until it answers, the home strip, the board's
     photos and the reel are grey blocks; if it cannot be reached, or nothing has been chosen yet, the photos and the reel
     in data.js show instead, with nothing said. Grids show thumbnails and posters; full photos only in the viewer. */
  var MEDIA = { state: 'pending', data: null, flyers: {} };
  var ITEMS = {}; /* what a tile or the viewer shows, by its data-light key: m:<id> (video:m:<id>) from /api/media */
  function line(parts) { return parts.filter(function (x) { return x; }).join(' · '); }
  function dims(m) { return m.w && m.h ? ' width="' + m.w + '" height="' + m.h + '"' : ''; }
  function itemFromApi(m) {
    var key = (m.kind === 'video' ? 'video:m:' : 'm:') + m.id;
    ITEMS[key] = { key: key, kind: m.kind, src: m.url, thumb: m.thumb_url, w: m.width, h: m.height, alt: m.alt || '', cap: m.caption || '',
      when: m.date_label || '', pos: m.focus, line: line([m.note, m.date_label, m.credit]) };
    return ITEMS[key];
  }
  function photoOf(k) { var p = SC.photos[k];
    return p ? { key: k, kind: 'photo', src: p.src, thumb: p.thumb || p.src, w: p.w, h: p.h, alt: p.alt, cap: p.cap, when: p.when, pos: p.pos, line: T('media.from_site', { when: p.when }) } : null; }
  function videoOf(id) { var v = SC.videos[id];
    return v ? { key: 'video:' + id, kind: 'video', src: v.src, thumb: v.poster, w: v.w, h: v.h, alt: '', cap: v.title, when: '', line: v.note, art: id } : null; }
  function itemOf(key) { return ITEMS[key] || (key.indexOf('video:') === 0 ? videoOf(key.slice(6)) : photoOf(key)); }
  /* Step 38: src is the JPEG, as before, and srcset its AVIF or WebP copies at the widths the place is drawn at
     (public/shared/photos.js). where: the place, a gallery tile unless said otherwise. */
  function srcset(p, where) { return PH.html(PH.cover(p.thumb, where || 'tile', p.w, p.h, p.kind === 'video')); }
  /* The home strip's tiles are drawn as its section's layout has them. */
  function stripOf(host) { return !host.classList.contains('strip') ? 'tile' : host.closest('section.l-grid') ? 'strip_grid' : host.closest('section.l-carousel') ? 'strip_carousel' : 'strip'; }
  function tile(p, where) { if (!p) return '';
    return '<button type="button" class="ph" data-light="' + esc(p.key) + '"><img src="' + esc(p.thumb) + '"' + srcset(p, where) + ' alt="' + esc(p.alt) + '"' + dims(p) + ' loading="lazy" decoding="async"' + (p.pos ? ' style="object-position:' + esc(p.pos) + '"' : '') + '><span class="ph-c"><b>' + esc(p.cap) + '</b><small>' + esc(p.when) + '</small></span></button>'; }
  function vtile(v, where) { if (!v) return '';
    return '<button type="button" class="ph vid" data-light="' + esc(v.key) + '">' + (v.thumb ? '<img src="' + esc(v.thumb) + '"' + srcset(v, where) + ' alt=""' + dims(v) + ' loading="lazy" decoding="async">' : '<canvas data-sc-art="' + esc(v.art) + '-slot" width="640" height="400" aria-hidden="true"></canvas>') +
      '<span class="ph-play">' + I.play + '</span><span class="ph-c"><b>' + esc(v.cap) + '</b><small>' + esc(v.when || (v.src ? T('media.recap') : T('media.slot'))) + '</small></span></button>'; }
  function tiles(list, where) { return list.map(function (m) { return m && m.kind === 'video' ? vtile(m, where) : tile(m, where); }).join(''); }
  function waiting(n) { var t = ''; for (var i = 0; i < n; i++) t += '<div class="ph ld" aria-hidden="true"></div>'; return t; }
  /* Step 29: the home strip's photos and the board's are the kit's media cards, their captions glass pills. */
  function kitMedia(host) {
    $$('.ph', host).forEach(function (n) { n.classList.add('lk-media'); });
    $$('.ph:not(.ghost) .ph-c', host).forEach(function (n) { n.classList.replace('ph-c', 'lk-caption'); });
  }
  /* /api/media's answer, kept only if it holds something: items with an address on https or on this site */
  function mediaOk(m) { return m && typeof m === 'object' && typeof m.id === 'string' && /^(https:\/\/|\/)/.test(m.url || '') && /^(https:\/\/|\/)/.test(m.thumb_url || ''); }
  function mediaOf(d) {
    if (!d || typeof d !== 'object') return null;
    var ok = mediaOk;
    var arr = function (a) { return Array.isArray(a) ? a.filter(ok) : []; };
    var out = { home: arr(d.home), gallery: arr(d.gallery), events: {}, reel: ok(d.reel) ? d.reel : null, drone: ok(d.drone) ? d.drone : null }, any = out.home.length || out.gallery.length || out.reel || out.drone;
    if (d.events && typeof d.events === 'object') Object.keys(d.events).forEach(function (k) { out.events[k] = arr(d.events[k]); if (out.events[k].length) any = true; });
    return any ? out : null;
  }
  function loadMedia() {
    var get = API.getMedia ? API.getMedia() : Promise.resolve({ ok: false, status: 0, data: null });
    return get.then(function (res) {
      var d = res.ok ? mediaOf(res.data) : null;
      MEDIA.state = d ? 'live' : 'down'; MEDIA.data = d;
      MEDIA.flyers = flyersIn(res.ok && res.data);
      if (S.events.some(function (e) { return flyersOf(e).length; })) renderEvents();
      renderMedia(); renderEvMedia(); renderReel(); renderDrone();
      return MEDIA;
    });
  }
  /* The home strip (data-keys): the four home places. Other hosts: the first data-n of the gallery. */
  function renderMedia() {
    $$('[data-sc="media"]').forEach(function (host) {
      var n = +(host.getAttribute('data-n') || 5), keys = host.getAttribute('data-keys'), vid = host.getAttribute('data-video'), live = MEDIA.state === 'live' && MEDIA.data, where = stripOf(host);
      if (MEDIA.state === 'pending') { host.innerHTML = waiting(keys ? keys.split(',').length : n); if (host.classList.contains('strip')) kitMedia(host); return; }
      if (live) host.innerHTML = (vid && vid !== 'off' && live.reel ? vtile(itemFromApi(live.reel), where) : '') + tiles((keys ? live.home : live.gallery.slice(0, n)).map(itemFromApi), where);
      else host.innerHTML = (vid && vid !== 'off' ? vtile(videoOf(vid), where) : '') + tiles((keys ? keys.split(',') : SC.gallery.slice(0, n)).map(photoOf), where);
      if (host.classList.contains('strip')) kitMedia(host);
    });
    art();
  }
  /* The board: the event on screen's items in its order. The "Photos go up here" cards fill up to four, as before. */
  function renderEvMedia() {
    $$('[data-sc="evmedia"]').forEach(function (host) {
      if (MEDIA.state === 'pending') { host.innerHTML = waiting(3); kitMedia(host); return; }
      var ev = S.past[S.evKey], list = MEDIA.state === 'live' ? (MEDIA.data.events[S.evKey] || []).map(itemFromApi)
        : (ev.video ? [videoOf(ev.video)] : []).concat((ev.photos || []).map(photoOf));
      list = list.filter(function (m) { return m; });
      var n = list.length, ghosts = '';
      /* the empty cards speak to the team: the Editor's frame shows them, a visitor's page has no strip until there is a photo */
      if (window.SCSITE.editor()) for (var i = n; i < Math.max(3, n + 1) && i < 4; i++) ghosts += '<div class="ph ghost"><span><b>' + esc(n ? T('board.media.more') : i === 0 ? T('board.media.none') : i === 1 ? T('board.media.no_video') : T('board.media.add')) + '</b><small>' + esc(T('board.media.later')) + '</small></span></div>';
      host.innerHTML = tiles(list) + ghosts;
      var strip = host.closest('[data-sc="evphotos"]'); if (strip) strip.hidden = !host.innerHTML;
      kitMedia(host);
    });
    art();
  }
  /* The grey caption while waiting is the size of the fallback reel's title and the first sentence of its note. */
  function firstSentence(s) { return String(s || '').replace(/(\.)\s.*$/, '$1'); }
  /* The reel: the video in the reel slot, or with none chosen the promo reel in data.js. Step 30: a media card (16:9,
     18 px) with a glass play pill on it until it plays, and its title in a glass caption pill; its line under it. */
  function renderReel() {
    $$('[data-sc="reel"]').forEach(function (host) {
      if (MEDIA.state === 'pending') { host.innerHTML = '<figure class="reel" aria-hidden="true"><div class="ld reel-ld"></div><figcaption>' + ld(SC.videos.reel.title) + ld(firstSentence(SC.videos.reel.note)) + '</figcaption></figure>'; return; }
      var v = MEDIA.state === 'live' && MEDIA.data.reel ? itemFromApi(MEDIA.data.reel) : videoOf(S.video), go = '<span class="lk-icon lk-flat reel-go" aria-hidden="true">' + I.play + '</span>';
      host.innerHTML = v.src ? '<figure class="reel"><video data-src="' + esc(v.src) + '" poster="' + esc(PH.poster(v.thumb)) + '"' + dims(v) + ' muted loop playsinline controls preload="metadata" aria-label="' + esc(T('media.no_sound', { caption: v.cap })) + '"></video>' + go + '<figcaption><b class="lk-caption">' + esc(v.cap) + '</b><span class="hint">' + esc(v.line) + '</span></figcaption></figure>'
        : '<figure class="reel"><canvas data-sc-art="drone-recap" width="928" height="604" role="img" aria-label="' + esc(T('reel.art')) + '"></canvas><figcaption><b class="lk-caption">' + esc(v.cap) + '</b><span class="hint">' + esc(v.line) + '</span></figcaption></figure>';
      var vid = $('video', host);
      if (!vid) return;
      PH.watchPoster(vid, v.thumb, window.Image);
      lazyVideo(vid);
      if (!reduce && window.IntersectionObserver) new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { videoSrc(vid); var p = vid.play(); if (p && p.catch) p.catch(function () {}); } else vid.pause(); }); }, { threshold: .55 }).observe(vid);
    });
    art();
  }
  /* Step 17: a video on the page (the reel, a library section's) is drawn with its poster and its address in data-src,
     and gets its src only when it comes within about a screen, so the first visit never downloads it. With reduced
     motion or Motion off the same, and it never plays by itself. Without IntersectionObserver, at once. */
  function videoSrc(v) { var s = v.getAttribute('data-src'); if (s) { v.removeAttribute('data-src'); v.src = s; } }
  function lazyVideo(v) {
    if (!v.getAttribute('data-src')) return;
    if (!window.IntersectionObserver) { videoSrc(v); return; }
    var io = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); videoSrc(v); } }, { rootMargin: '100% 0px' });
    io.observe(v);
  }
  function lazyVideos(root) { $$('video[data-src]', root).forEach(function (v) { PH.watchPoster(v, v.getAttribute('data-poster'), window.Image); lazyVideo(v); }); }
  /* Step 30: a video in a media card (the reel's, a library section's) hides its play pill while it plays. */
  ['play', 'pause', 'ended'].forEach(function (t) {
    document.addEventListener(t, function (e) { var f = e.target && e.target.parentNode; if (f && f.classList && f.classList.contains('reel')) f.classList.toggle('on', t === 'play'); }, true);
  });
  /* The drone recap, once one is chosen: its caption and a Watch button that opens it in the viewer. With none, nothing. */
  function renderDrone() {
    var d = MEDIA.state === 'live' && MEDIA.data.drone ? itemFromApi(MEDIA.data.drone) : null;
    $$('[data-sc="drone"]').forEach(function (host) {
      host.innerHTML = d ? '<b>' + esc(d.cap) + '</b><button type="button" class="lk-btn lk-clear lk-40" data-light="' + esc(d.key) + '">' + esc(T('reel.drone.watch')) + '</button>' : '';
      host.classList.toggle('has', !!d); host.hidden = !d;
    });
  }
  /* Step 13: the photos the library sections show (the server drew their tiles) open in the same viewer. */
  function libMedia() {
    var m = window.SCSITE && SCSITE.media ? SCSITE.media() : null;
    if (m) Object.keys(m).forEach(function (k) { if (m[k] && m[k].id) itemFromApi(m[k]); });
  }
  /* The records strip as a carousel: swiped on phones, with arrows on computers (sections.css hides them on phones). */
  function carousel() {
    $$('section.l-carousel [data-sc="media"]').forEach(function (host) {
      if (host.nextElementSibling && host.nextElementSibling.classList.contains('car-nav')) return;
      var nav = document.createElement('div');
      nav.className = 'car-nav';
      nav.innerHTML = '<button type="button" class="lk-icon" data-car="-1" aria-label="' + esc(T('viewer.prev')) + '">' + I.prev + '</button><button type="button" class="lk-icon" data-car="1" aria-label="' + esc(T('viewer.next')) + '">' + I.next + '</button>';
      nav.onclick = function (e) { var b = e.target.closest('[data-car]'); if (b) host.scrollBy({ left: +b.getAttribute('data-car') * host.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' }); };
      host.parentNode.insertBefore(nav, host.nextSibling);
    });
  }
  function lightOpen(host, key) {
    var keys = $$('[data-light]', host).map(function (n) { return n.getAttribute('data-light'); });
    viewOpen(keys.length, Math.max(0, keys.indexOf(key)), function (k) { return itemOf(keys[k]); });
  }
  /* The viewer: item(i) is what shows at i of n. ev (step 40): the items are that event's flyers, so the count says
     "Flyer 1 of 2" over the event's name, and Download and Share stand between back and next (one flyer: they stand
     alone). */
  function viewOpen(n, i, item, ev) {
    var d = dlg('sc-light', T('viewer.window.label'));
    /* again: drawn anew while open, so focus stays in the window (the button pressed, or the title), and the next
       arrow key still reaches it. */
    function draw(again) { var m = item(i), body, f = again && document.activeElement, keep = f && f.closest && (f.closest('[data-lp]') ? '[data-lp]' : f.closest('[data-ln]') ? '[data-ln]' : null); if (!m) return;
      if (m.kind === 'video') body = m.src ? '<video class="lb" src="' + esc(m.src) + '" poster="' + esc(PH.poster(m.thumb)) + '" muted loop playsinline controls autoplay preload="metadata" aria-label="' + esc(m.cap) + '"></video>' : '<canvas class="lb" data-sc-art="drone-recap" width="928" height="604" role="img" aria-label="' + esc(T('viewer.art')) + '"></canvas>';
      else body = '<img class="lb" src="' + esc(m.src) + '"' + PH.html(PH.viewer(m.src, m.w, m.h)) + ' alt="' + esc(m.alt) + '"' + dims(m) + '>';
      /* Step 31: dark in every set; the count and caption, and the date and credit, in glass pills; Close, back and
         next as Clear glass circles. */
      var many = !ev || n > 1;
      d.innerHTML = head('<span class="num">' + esc(T(ev ? 'viewer.flyer' : 'viewer.count', { n: i + 1, total: n })) + '</span>', esc(ev ? ev.name : m.cap), esc(T('viewer.close'))) + '</header><div class="lk-window-b dlg-b lb-b">' + body + (m.line && !ev ? '<p class="lk-viewer-l">' + esc(m.line) + '</p>' : '') + '</div>' +
        '<footer class="lk-window-f dlg-f">' + (many ? '<button type="button" class="lk-icon" data-lp aria-label="' + esc(T('viewer.prev')) + '">' + I.prev + '</button>' : '') + (ev ? flyerActs(m) : '') + (many ? '<button type="button" class="lk-icon" data-ln aria-label="' + esc(T('viewer.next')) + '">' + I.next + '</button>' : '') + '</footer>'; art();
      if (ev) flyerFile(ev, m);
      if (m.kind === 'video' && m.src) PH.watchPoster($('video.lb', d), m.thumb, window.Image);
      if (again) { var to = (keep && $(keep, d)) || $('[data-title]', d); if (to) to.focus(); } }
    draw();
    var step = function (by) { if (n < 2 && ev) return; i = (i + by + n) % n; draw(true); };
    d.onclick = function (e) { if (e.target.closest('[data-lp]')) step(-1); if (e.target.closest('[data-ln]')) step(1); if (e.target.closest('[data-share]')) flyerShare(ev, item(i)); };
    d.onkeydown = function (e) { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); };
    d.classList.add('wide', 'lk-viewer'); d.showModal();
  }

  /* ---------- an event's flyers (step 40) ---------- */
  /* /api/media's flyers, by event: photos the team made flyers in the portal, shown ones only, in order. They show for
     an event still ahead while the live lists answer; without them a card is as it was. */
  function flyersIn(d) {
    var out = {}, all = d && typeof d.flyers === 'object' && d.flyers || {};
    Object.keys(all).forEach(function (k) { if (Array.isArray(all[k])) out[k] = all[k].filter(function (m) { return mediaOk(m) && m.kind === 'photo' && /^(https:\/\/|\/)/.test(m.download_url || ''); }); });
    return out;
  }
  function flyersOf(ev) { return LIVE.state === 'live' && ev.iso && ev.iso >= venueToday() && MEDIA.flyers[ev.id] || []; }
  function flyerItem(ev, m) { var it = itemFromApi(m); it.alt = it.alt || T('events.card.flyer_alt', { event: ev.name }); it.id = m.id; it.download = m.download_url; return it; }
  /* On the card: the first flyer, small, and See the flyer. A tap on the picture opens them too. */
  function flyerBox(ev) {
    var f = flyersOf(ev)[0], m = f && flyerItem(ev, f);
    return m ? '<div class="ev-f" data-flyer="' + esc(ev.id) + '"><img src="' + esc(m.thumb) + '"' + srcset(m, 'flyer') + ' alt="' + esc(m.alt) + '"' + dims(m) + ' loading="lazy" decoding="async">' +
      '<button type="button" class="lk-btn lk-clear lk-40">' + esc(T('events.card.flyer')) + '</button></div>' : '';
  }
  function flyersOpen(id) {
    var ev = S.events.filter(function (e) { return e.id === id; })[0], list = ev ? flyersOf(ev).map(function (m) { return flyerItem(ev, m); }) : [];
    if (list.length) viewOpen(list.length, 0, function (k) { return list[k]; }, ev);
  }
  /* Download: the file's own download address, which answers "save this" rather than "show this"; download is for a
     file that is part of the site, whose address cannot say so. */
  function flyerActs(m) {
    return '<a class="lk-btn lk-clear lk-48" href="' + esc(m.download) + '" download>' + esc(T('viewer.download')) + '</a><button type="button" class="lk-btn lk-clear lk-48" data-share>' + esc(T('viewer.share')) + '</button>';
  }
  /* Share: the browser's own share sheet, with the event's link and the flyer as a file. A phone opens it only during
     the tap, so the file is fetched when the flyer shows, where files can be shared at all; tapped before it is here,
     or where only a link can be shared, the link goes alone. Where nothing can be shared, the link is copied. */
  var FLYER_FILES = {};
  function canShare(data) { try { return !!(navigator.share && navigator.canShare && navigator.canShare(data)); } catch (x) { return false; } }
  function flyerFile(ev, m) {
    var at = PH.address(m.src, 2048);
    if (FLYER_FILES[m.id] || !at || !window.File || !canShare({ files: [new File(['x'], 'flyer.jpg', { type: 'image/jpeg' })] })) return;
    FLYER_FILES[m.id] = 'asked';
    API.picture(at).then(function (res) {
      var b = res.ok && res.file && res.file.blob, ext = b && { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[b.type];
      FLYER_FILES[m.id] = ext ? new File([b], ev.id + '-flyer.' + ext, { type: b.type }) : null;
    });
  }
  /* The event's link: its sign-up window while it takes sign-ups, else the Events section. */
  function eventLink(ev) { return location.origin + '/#' + (ev.status === 'open' ? 'signup/' + ev.id : 'events'); }
  function flyerShare(ev, m) {
    var link = eventLink(ev), file = FLYER_FILES[m.id], data = { title: ev.name, url: link };
    var copy = function () {
      try { navigator.clipboard.writeText(link).then(function () { toast(T('viewer.copied'), 'ok'); }, function () { toast(link); }); } catch (x) { toast(link); }
    };
    if (!navigator.share) return copy();
    if (file && file !== 'asked' && canShare({ title: ev.name, url: link, files: [file] })) data.files = [file];
    /* Closing the share sheet without sharing is an answer too: nothing is said or copied. */
    try { navigator.share(data).then(null, function (x) { if (!x || x.name !== 'AbortError') copy(); }); } catch (x) { copy(); }
  }

  /* A colour token of the page (its colour set's), for what is drawn on a canvas. */
  function token(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  /* ---------- each event's own sunset, in the set's colours (step 46: public/shared/sunset.js; D4116, D1870, D4039) ---------- */
  var SUN_TOKENS = { night: '--sky-1', dusk: '--sky-2', rose: '--mauve', teal: '--tide', coral: '--water-coral', gold: '--water-gold', sun: '--sun-1', deep: '--water-deep', sea: '--water-sea', foam: '--water-foam' };
  /* A colour as the screen has it, [r, g, b]: a set writes its own as oklch() or in hex. */
  function rgbOf(value) { var x = rgbOf.x || (rgbOf.x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
    x.fillStyle = value; x.fillRect(0, 0, 1, 1); return [].slice.call(x.getImageData(0, 0, 1, 1).data, 0, 3); }
  /* What an event's sunset is drawn from: its month, the time the sun sets (minutes after midnight) and the days to go. */
  function sunOf(e) {
    var p = String(e.iso || '').split('-'), t = venueToday().split('-'), m = /^(\d+):(\d+) (am|pm)$/.exec(e.sunset || '');
    return [+p[1] || 1, m ? (+m[1] % 12 + (m[3] === 'pm' ? 12 : 0)) * 60 + +m[2] : '', Math.round((Date.UTC(+p[0], p[1] - 1, +p[2]) - Date.UTC(+t[0], t[1] - 1, +t[2])) / 864e5) || 0].join(' ');
  }
  function art(root) {
    var list = $$('canvas[data-sc-art]:not([data-done])', root), set = {}; if (!list.length) return;
    Object.keys(SUN_TOKENS).forEach(function (k) { set[k] = rgbOf(token(SUN_TOKENS[k])); });
    list.forEach(function (c) {
      c.setAttribute('data-done', '1');
      var W = c.width, H = c.height, x = c.getContext('2d'), of = (c.getAttribute('data-sun') || '6 1230 30').split(' ');
      var p = SCSUNSET.sunset({ month: +of[0], minutes: of[1] ? +of[1] : null, days: +of[2], seed: c.getAttribute('data-sc-art'), w: W, h: H }, set);
      var g = x.createLinearGradient(0, 0, 0, p.horizon), dot = function (d) { x.fillStyle = d.colour; x.beginPath(); x.arc(d.x, d.y, d.r, 0, 6.2832); x.fill(); };
      p.sky.forEach(function (s) { g.addColorStop(s.at, s.colour); });
      x.fillStyle = g; x.fillRect(0, 0, W, p.horizon); dot(p.sun);
      x.fillStyle = p.water; x.fillRect(0, p.horizon, W, H - p.horizon); p.dots.forEach(dot);
      /* on a phone a card shows a strip of it, with the sun in it */
      c.style.objectPosition = Math.max(0, Math.min(100, Math.round(200 * p.sun.x / W - 50))) + '% 50%';
    });
  }

  /* ---------- book the Circuit: quote request with a live estimate (D2131, D3815) ---------- */
  function renderQuote() {
    $$('[data-sc="quote"]').forEach(function (host, hi) {
      var p = 'q' + hi + '-', bq = questionsOf('booking');
      var mins = L('circuit').minutes, perHead = L('circuit').extra_person;
      host.innerHTML = '<form class="q" novalidate><fieldset class="fld"><legend class="lbl">' + esc(T('book.form.what')) + '</legend><div class="picks">' + L('offers').map(function (o) {
          return '<label class="pick lk-raised lk-choice"><input type="radio" name="' + p + 't" value="' + esc(o.id) + '"><b>' + esc(o.name) + '</b><small>' + esc(o.line) + '</small><small class="num pr">' + esc(T('book.form.offer_price', { price: money(o.base), n: o.incl })) + '</small></label>'; }).join('') + '</div><span class="hint">' + esc(T('book.form.circuit', { minutes: mins })) + '</span></fieldset>' +
        '<div class="two">' + field(p + 'date', esc(T('book.form.date')), 'type="date" min="' + venueToday() + '"', '', '') + field(p + 'city', esc(T('book.form.city')), 'type="text" maxlength="80" autocomplete="address-level2"', '', '') + '</div>' +
        '<div class="fld q-n"><label for="' + p + 'n">' + esc(T('book.form.people')) + ' <output class="lk-well lk-figure" for="' + p + 'n">60</output></label><input id="' + p + 'n" class="lk-slider" type="range" min="10" max="300" step="10" value="60"></div>' +
        '<fieldset class="fld"><legend class="lbl">' + esc(T('book.form.who_pays')) + '</legend><div class="lk-seg lk-long q-pay"><label><input type="radio" name="' + p + 'pay" value="host" checked>' + esc(T('book.form.host')) + '</label>' +
        '<label><input type="radio" name="' + p + 'pay" value="guest">' + esc(T('book.form.guest')) + '</label></div></fieldset>' +
        '<fieldset class="fld"><legend class="lbl">' + esc(T('book.form.extras')) + '</legend><div class="chips">' + L('extras').map(function (a) {
          return '<label class="chip"><input type="checkbox" class="lk-check" value="' + esc(a.id) + '">' + esc(a.name) + ' <span class="num">' + esc(a.each ? T('book.form.each', { price: money(a.price) }) : money(a.price)) + '</span></label>'; }).join('') + '</div></fieldset>' +
        '<div class="est lk-well" aria-live="polite"></div>' +
        '<div class="two">' + field(p + 'name', esc(T('book.form.name')), 'type="text" maxlength="80" autocomplete="name"', '', '') + field(p + 'em', esc(T('book.form.email')), 'type="email" maxlength="254" autocomplete="email" inputmode="email"', '', '') + '</div>' +
        qDraw(bq, p + 'a-') +
        '<p class="err lk-error" role="alert" hidden></p>' + trap(p + 'hp') +
        '<div class="row"><button class="lk-btn lk-ledge lk-48" type="submit">' + esc(T('book.form.submit')) + '</button></div></form>';
      var f = $('form', host), last = null, att = { rid: newId(), trapOff: false, busy: false };
      /* Step 30: the kit's filled fields, and its slider's fill. */
      $$('input[type=text],input[type=email],input[type=date],select,textarea', f).forEach(function (n) { if (!n.closest('.trap, [aria-hidden="true"]')) n.classList.add('lk-field'); });
      if (window.SCLOOK) SCLOOK.init($('.q-n', f));
      /* Builds the estimate, keeps the request's details in `last` for the post, and returns the one-line summary. */
      function sum() {
        var t = $('input[name="' + p + 't"]:checked', f), o = t ? L('offers').filter(function (x) { return x.id === t.value; })[0] : null, dt = $('#' + p + 'date', f).value, city = $('#' + p + 'city', f).value.trim(),
          n = +$('#' + p + 'n', f).value, pay = $('input[name="' + p + 'pay"]:checked', f).value, ex = $$('.chip input:checked', f).map(function (x) { return L('extras').filter(function (a) { return a.id === x.value; })[0]; });
        $('output', f).textContent = n;
        var ds = dt ? new Date(dt + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : T('book.form.date_open');
        var lines = [], tot = 0;
        if (o) { lines.push([T('book.est.offer', { offer: o.name, minutes: mins, n: o.incl }), o.base]); tot = o.base;
          if (n > o.incl) { lines.push([T('book.est.more', { n: n - o.incl, price: money(perHead) }), (n - o.incl) * perHead]); tot += (n - o.incl) * perHead; } }
        ex.forEach(function (a) { var v = a.each ? a.price * n : a.price; lines.push([a.each ? T('book.est.extra_each', { extra: a.name, n: n }) : a.name, v]); tot += v; });
        last = { what: o ? o.id : '', date: dt, city: city, people: n, pay: pay, extras: ex.map(function (a) { return a.id; }), estimate_cents: Math.round(tot * 100) };
        $('.est', f).innerHTML = o ? '<h4>' + esc(T('book.est.title')) + '</h4>' + lines.map(function (l) { return '<p class="ln"><span>' + esc(l[0]) + '</span><b class="num">' + money(l[1]) + '</b></p>'; }).join('') +
            '<p class="tot"><span>' + esc(pay === 'host' ? T('book.est.host') : T('book.est.guest')) + '</span><b class="num lk-num">' + money(tot) + '</b></p>' +
            '<p class="hint">' + esc((pay === 'guest' ? T('book.est.head', { price: money(Math.ceil(tot / n)), n: n }) + ' ' : '') + T('book.est.sample')) + '</p>'
          : '<p class="hint">' + esc(T('book.est.pick')) + '</p>';
        if (o && window.SCLOOK) SCLOOK.roll($('.est .lk-num', f), money(tot), 'est');
        var what = o ? o.name : T('book.summary.event');
        if (city) what = T('book.summary.in', { what: what, city: city });
        return T('book.summary.main', { what: what, date: ds, n: n }) + ' ' + (pay === 'host' ? T('book.summary.host') : T('book.summary.guest')) +
          (ex.length ? ' ' + T('book.summary.extras', { extras: ex.map(function (a) { return a.name; }).join(', ') }) : '') + (o ? ' ' + T('book.summary.estimate', { total: money(tot) }) : '');
      }
      f.addEventListener('input', sum); sum();
      /* Where a server error belongs: the control to focus. */
      function at(fld) {
        var m = { 'details.what': 'input[name="' + p + 't"]', 'details.date': '#' + p + 'date', 'details.city': '#' + p + 'city', 'details.people': '#' + p + 'n',
          'details.pay': 'input[name="' + p + 'pay"]:checked', 'details.extras': '.chip input', name: '#' + p + 'name', email: '#' + p + 'em' }[fld];
        return $(m || qField(fld, p + 'a-') || 'button[type="submit"]', f);
      }
      f.addEventListener('submit', function (e) { e.preventDefault(); if (att.busy) return;
        var er = $('.err', f), btn = $('button[type="submit"]', f), s = sum(), q = last, nm = $('#' + p + 'name', f), em = $('#' + p + 'em', f),
          name = nm.value.trim(), to = em.value.trim();
        /* Step 30: the error under the field it is about (its fieldset or field), with an icon; the same alert. */
        function bad(msg, n) { var at = n && n.closest('.fld, fieldset'); if (at && at.parentNode && f.contains(at)) at.parentNode.insertBefore(er, at.nextSibling);
          er.hidden = false; er.innerHTML = I.alert + '<span>' + esc(msg) + '</span>'; if (n) n.focus(); }
        if (!q.what) return bad(T('book.error.what'), at('details.what'));
        if (!q.date) return bad(T('book.error.date'), at('details.date'));
        if (q.date < venueToday()) return bad(T('book.error.past'), at('details.date'));
        if (!q.city) return bad(T('book.error.city'), at('details.city'));
        if (!name) return bad(T('book.error.name'), nm);
        if (!EMAIL_RE.test(to)) return bad(T('book.error.email'), em);
        var ans = qRead(bq, p + 'a-', f), qb = qCheck(bq, p + 'a-', ans);
        if (qb) return bad(qb[1], $(qb[0], f));
        er.hidden = true; att.busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
        API.sendMessage(withForm({ request_id: att.rid, kind: 'booking', name: name, email: to, message: s, details: q, website: trapValue(p + 'hp', att) }, bq, ans)).then(function (res) {
          att.busy = false; btn.disabled = false; btn.removeAttribute('aria-busy');
          var how = API.outcome(res, 'message'), x = API.errorOf(res);
          if (how === 'done') {
            host.innerHTML = '<div class="q-done"><div class="pop">' + I.check + '</div><h3 tabindex="-1">' + esc(T('book.done.title')) + '</h3><p>' + esc(s) + '</p><p class="hint sent">' + esc(T('book.done.reply', { email: to })) + '</p><button type="button" class="lk-btn lk-ledge lk-40" data-again>' + esc(T('book.done.again')) + '</button></div>';
            $('h3', host).focus(); $('[data-again]', host).addEventListener('click', renderQuote); return;
          }
          if (how === 'dropped') trapClear(p + 'hp', att);
          if (how === 'refused' || how === 'dropped') att.rid = newId();
          if (!host.contains(f)) return;
          bad(x.message || (res.ok ? T('book.error.incomplete') : res.status ? T('book.error.server') : T('book.error.offline')), at(x.field));
        });
      });
    });
  }

  /* ---------- volunteers: named roles, counted per event by /api/events, offers posted to /api/message ---------- */
  var VOL = {}; /* the attempt behind each open form, by role index: { rid, trapOff, busy } */
  function renderVol() {
    if (S.events.length && !S.events.some(function (e) { return e.id === S.volEv; })) S.volEv = S.events[0].id;
    $$('[data-sc="volunteer"]').forEach(function (host, hi) {
      var ev = evById(S.volEv), v = volunteersOf(ev), vc = volCount(ev), wait = LIVE.state === 'pending';
      /* Waiting: grey blocks, no numbers. Counts unavailable: how many each role needs. */
      /* Step 30: the events as glass segmented (radios), the roles in a panel, each row its name, what it is, a bar in
         --tide with "2 of 4 filled" beside it and Take a spot as a Ledge button; a full role's button is Full, disabled. */
      host.innerHTML = '<div class="vol-h"><span class="lbl" id="vl' + hi + '">' + esc(T('crew.board.event')) + '</span>' + seg('lk-wrap', 'vol-ev' + hi, S.events.map(function (e) { return e.md; }), S.volEv, 'vl' + hi, S.events.map(function (e) { return e.id; })) +
        '<p class="num vol-n">' + (wait ? ld(T('crew.board.filled', { have: '00', need: vc[1], event: ev.name })) : v ? TR('crew.board.filled', { need: vc[1], event: ev.name }, { have: '<b>' + vc[0] + '</b>' })
          : TR('crew.board.to_fill', { event: ev.name }, { need: '<b>' + vc[1] + '</b>' })) + '</p></div><ul class="roles lk-panel">' + L('roles').map(function (r, i) {
          var have = v ? Math.min(v[r.id] || 0, r.need) : 0, full = !!v && have >= r.need, bar = '<meter class="lk-meter lk-tide" min="0" max="' + r.need + '" value="' + have + '" aria-hidden="true"></meter>';
          return '<li class="role' + (full ? ' full' : '') + '" data-role="' + esc(r.id) + '"><div class="role-t"><h3>' + esc(r.name) + '</h3><p>' + esc(r.what) + '</p></div>' +
            '<div class="role-s">' + (wait ? '<span class="ld role-bar" aria-hidden="true"></span>' + ld(T('crew.role.filled', { have: 0, need: r.need }), 'num')
              : v ? bar + '<span class="num">' + TR('crew.role.filled', { need: r.need }, { have: '<b>' + have + '</b>' }) + '</span>'
              : '<span class="num">' + TR('crew.role.needed', null, { need: '<b>' + r.need + '</b>' }) + '</span>') + '</div>' +
            (wait ? ld(T('crew.role.take'), 'lk-btn lk-ledge lk-40') : full ? '<button type="button" class="lk-btn lk-ledge lk-40" disabled>' + esc(T('crew.role.full')) + '</button>' : '<button type="button" class="lk-btn lk-ledge lk-40" data-vol="' + i + '">' + esc(T('crew.role.take')) + '</button>') + '</li>'; }).join('') +
        '</ul>' + sample('crew.sample');
    });
    refresh();
  }
  /* Step 15: the volunteer form's own questions, after name and email. Nothing when there are none. */
  function volQs(i) { var vq = questionsOf('volunteer'); return vq.length ? '<div class="vq">' + qDraw(vq, 'v-a-' + i + '-') + '</div>' : ''; }
  function volSubmit(f) {
    var i = +f.getAttribute('data-vol-form'), att = VOL[i] || (VOL[i] = { rid: newId(), trapOff: false, busy: false });
    if (att.busy) return;
    var r = L('roles')[i], ev = evById(S.volEv), nmI = $('#v-' + i, f), emI = $('#v-em-' + i, f), btn = $('[data-vol-ok]', f), nm = nmI.value.trim(), em = emI.value.trim();
    var vq = questionsOf('volunteer'), vp = 'v-a-' + i + '-';
    if (!nm) { nmI.focus(); toast(T('crew.error.name'), 'err'); return; }
    if (!EMAIL_RE.test(em)) { emI.focus(); toast(T('crew.error.email'), 'err'); return; }
    var ans = qRead(vq, vp, f), qb = qCheck(vq, vp, ans);
    if (qb) { var qn = $(qb[0], f); if (qn) qn.focus(); toast(qb[1], 'err'); return; }
    att.busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    API.sendMessage(withForm({ request_id: att.rid, kind: 'volunteer', name: nm, email: em, event: ev.id, details: { role: r.id }, website: trapValue('v-hp-' + i, att) }, vq, ans)).then(function (res) {
      var how = API.outcome(res, 'message'), x = API.errorOf(res);
      /* Saved: the button stays busy until the board is drawn again with the new count. */
      if (how === 'done') { VOL[i] = null; toast(T('crew.done', { name: nm, role: r.name, date: ev.md }), 'ok'); loadEvents(); return; }
      att.busy = false; btn.disabled = false; btn.removeAttribute('aria-busy');
      if (how === 'dropped') trapClear('v-hp-' + i, att);
      if (how === 'refused' || how === 'dropped') att.rid = newId();
      toast(x.message || (res.ok ? T('crew.error.incomplete') : res.status ? T('crew.error.server') : T('crew.error.offline')), 'err');
      if (res.status === 404) { loadEvents(); return; }
      var qa = qField(x.field, vp), at = x.field === 'name' ? nmI : x.field === 'email' ? emI : qa ? $(qa, f) : null; if (at && document.contains(at)) at.focus();
    });
  }
  document.addEventListener('change', function (e) { if (/^vol-ev/.test(e.target.name || '')) { S.volEv = e.target.value; S.volPicked = true; var nm = e.target.name; renderVol(); var again = $('input[name="' + nm + '"]:checked'); if (again) again.focus(); } });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-vol]'); if (!b) return;
    var li = b.closest('.role'), i = +b.getAttribute('data-vol');
    VOL[i] = { rid: newId(), trapOff: false, busy: false };
    b.outerHTML = '<form class="volf" data-vol-form="' + i + '" novalidate>' + field('v-' + i, esc(T('crew.form.name')), 'type="text" maxlength="80" autocomplete="name"', '', '') +
      field('v-em-' + i, esc(T('crew.form.email')), 'type="email" maxlength="254" autocomplete="email" inputmode="email"', '', '') + volQs(i) + trap('v-hp-' + i) + '<button class="lk-btn lk-ledge lk-48" data-vol-ok>' + esc(T('crew.form.confirm')) + '</button></form>';
    $$('.volf .fld input', li).forEach(function (n) { n.classList.add('lk-field'); });
    var inp = $('input', li); if (inp) inp.focus();
  });
  document.addEventListener('submit', function (e) { if (e.target.hasAttribute('data-vol-form')) { e.preventDefault(); volSubmit(e.target); } });
  document.addEventListener('submit', function (e) { if (e.target.hasAttribute('data-claim-form')) { e.preventDefault(); claimSend(+e.target.getAttribute('data-claim-form'), $('#claim-n', e.target).value, $('button', e.target)); } });

  /* ---------- FAQ: the page the live site links to and does not have (D0375, D0377, D0861) ---------- */
  /* The tag on each answer, by where it comes from: the word's key. */
  var SRC = { site: 'faq.src.site', 'new': 'faq.src.new', sample: 'faq.src.sample', ask: 'faq.src.ask', call: 'faq.src.call' };
  /* Step 30: the text with each match of q marked (<mark>, in --hl with an underline), escaped. */
  function marked(text, q) {
    text = String(text); if (!q) return esc(text);
    var low = text.toLowerCase(), out = '', at = 0, i;
    while ((i = low.indexOf(q, at)) >= 0) { out += esc(text.slice(at, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>'; at = i + q.length; }
    return out + esc(text.slice(at));
  }
  /* Step 30: the search a glass field with its icon; the groups' names as labels; each question a panel while closed
     and raised while open, with + and −; what the search finds marked in the question and the answer. */
  function renderFaq() {
    $$('[data-sc="faq"]').forEach(function (host, hi) {
      host.innerHTML = '<div class="fld faq-s"><label for="fq' + hi + '">' + esc(T('faq.search')) + '</label><span class="lk-find">' + I.search + '<input id="fq' + hi + '" class="lk-search" type="search" autocomplete="off" enterkeyhint="search" placeholder="' + esc(T('faq.search.placeholder')) + '"></span></div><div class="faq-g"></div>' +
        sample('faq.sample');
      /* An answer may name the prize and how long a booked Circuit lasts: {prize} and {minutes}. */
      var vars = { prize: money(L('prize').amount), minutes: L('circuit').minutes };
      var groups = L('faq').map(function (g) { return { title: g.title, items: g.items.map(function (x) { return [x.q, window.SCSITE.fill(x.a, vars), x.src]; }) }; });
      function draw(q) { var any = 0, out = groups.map(function (g) { var items = g.items.filter(function (x) { return !q || (x[0] + ' ' + x[1]).toLowerCase().indexOf(q) >= 0; }); any += items.length;
          return items.length ? '<section class="faq-sec"><h3>' + esc(g.title) + '</h3>' + items.map(function (x) {
            return '<details class="fq"' + (q ? ' open' : '') + '><summary><span>' + marked(x[0], q) + '</span></summary><div class="fq-a"><p>' + marked(x[1], q) + '</p>' + (window.SCSITE.editor() ? '<span class="tag src ' + esc(x[2]) + '">' + esc(T(SRC[x[2]] || 'faq.src.site')) + '</span>' : '') + '</div></details>'; }).join('') + '</section>' : ''; }).join('');
        $('.faq-g', host).innerHTML = any ? out : '<p class="faq-0">' + TR('faq.none', { q: q }) + '</p>'; }
      draw(''); $('input', host).addEventListener('input', function (e) { draw(e.target.value.trim().toLowerCase()); });
    });
  }

  /* ---------- the privacy window ---------- */
  function privacyOpen() {
    var d = dlg('sc-priv', T('privacy.window.label')), points = [T('privacy.point.1'), T('privacy.point.2'), T('privacy.point.3')].filter(Boolean).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('');
    d.classList.add('mini');
    d.innerHTML = head(esc(T('privacy.kicker')), esc(T('privacy.title')), esc(T('privacy.close'))) + '</header><div class="lk-window-b dlg-b notes"><p>' + esc(T('privacy.intro')) + '</p>' +
      (points ? '<ul class="dots-l">' + points + '</ul>' : '') + (T('privacy.sample') ? '<p class="hint">' + esc(T('privacy.sample')) + '</p>' : '') + '</div>' +
      '<footer class="lk-window-f dlg-f"><button type="button" class="' + BTN1 + '" data-sc-open="contact">' + esc(T('privacy.ask')) + '</button></footer>';
    $('[data-sc-open]', d).addEventListener('click', function () { d.close(); });
    d.showModal();
  }

  /* Message the team: built like the photo privacy pop-up. One attempt per opening; a retry after no answer or a 5xx
     sends the same id, so a message that did save is not saved twice. */
  function contactOpen() {
    var d = dlg('sc-contact', T('contact.window.label')), att = { rid: newId(), trapOff: false, busy: false }, cq = questionsOf('contact');
    d.classList.add('mini');
    d.innerHTML = head(esc(T('contact.kicker')), esc(T('contact.title')), esc(T('contact.close'))) + '</header>' +
      '<div class="lk-window-b dlg-b"><form id="ct-f" novalidate>' +
      field('ct-name', esc(T('contact.name')), 'type="text" maxlength="80" autocomplete="name"', '', '') +
      field('ct-em', esc(T('contact.email')), 'type="email" maxlength="254" autocomplete="email" inputmode="email"', esc(T('contact.email.hint')), '') +
      '<div class="fld"><label for="ct-msg">' + esc(T('contact.message')) + '</label><textarea class="lk-field" id="ct-msg" rows="5" maxlength="2000"></textarea></div>' + qDraw(cq, 'ct-a-') + trap('ct-hp') +
      '</form><p class="safe">' + I.lock + ' ' + esc(T('contact.safe')) + '</p></div>' +
      '<footer class="lk-window-f dlg-f"><button type="button" class="' + BTN2 + '" data-close>' + esc(T('contact.cancel')) + '</button><button type="submit" class="' + BTN1 + '" form="ct-f">' + esc(T('contact.send')) + '</button></footer>';
    var f = $('#ct-f', d), btn = $('[form="ct-f"]', d);
    function bad(msg, n) { errAt(d, n || null, msg); if (n) n.focus(); }
    f.onsubmit = function (e) {
      e.preventDefault(); if (att.busy) return;
      var nm = $('#ct-name', f), em = $('#ct-em', f), ms = $('#ct-msg', f), name = nm.value.trim(), to = em.value.trim(), text = ms.value.trim();
      if (!name) return bad(T('contact.error.name'), nm);
      if (!EMAIL_RE.test(to)) return bad(T('contact.error.email'), em);
      if (!text) return bad(T('contact.error.message'), ms);
      var ans = qRead(cq, 'ct-a-', f), qb = qCheck(cq, 'ct-a-', ans);
      if (qb) return bad(qb[1], $(qb[0], f));
      errAt(d, null, ''); att.busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
      API.sendMessage(withForm({ request_id: att.rid, kind: 'contact', name: name, email: to, message: text, website: trapValue('ct-hp', att) }, cq, ans)).then(function (res) {
        att.busy = false; btn.disabled = false; btn.removeAttribute('aria-busy');
        if (!d.contains(f)) return;
        var how = API.outcome(res, 'message'), x = API.errorOf(res);
        if (how === 'done') {
          d.innerHTML = '<div class="lk-window-b dlg-b done"><div class="pop">' + I.check + '</div><h2 data-title tabindex="-1">' + esc(T('contact.done.title')) + '</h2><p class="lead sent">' + esc(T('contact.done.reply', { email: to })) + '</p></div>' +
            '<footer class="lk-window-f dlg-f"><span></span><button type="button" class="' + BTN1 + '" data-close>' + esc(T('contact.done.done')) + '</button></footer>';
          var t = $('[data-title]', d); if (t) t.focus(); return;
        }
        if (how === 'dropped') trapClear('ct-hp', att);
        if (how === 'refused' || how === 'dropped') att.rid = newId();
        bad(x.message || (res.ok ? T('contact.error.incomplete') : res.status ? T('contact.error.server') : T('contact.error.offline')),
          x.field === 'name' ? nm : x.field === 'email' ? em : x.field === 'message' ? ms : qField(x.field, 'ct-a-') ? $(qField(x.field, 'ct-a-'), f) : null);
      });
    };
    if (!d.open) d.showModal(); var t = $('[data-title]', d); if (t) t.focus();
  }
  /* ---------- sound: opt-in, generated in the browser, one analyser feeding every visual (D3624, D3601, D3609) ---------- */
  var AU = null, PENT = { shore: [293.66, 329.63, 369.99, 440, 493.88, 587.33], start: [220, 246.94, 277.18, 329.63, 369.99, 440], field: [392, 440, 493.88, 587.33, 659.25, 783.99] };
  function auBuild(kind) {
    var AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), a = { ac: ac, on: false, kind: kind, vol: .34, b: 0, m: 0, t: 0, step: 0, next: 0 };
    var master = a.master = ac.createGain(); master.gain.value = .0001;
    var comp = ac.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4; comp.attack.value = .01; comp.release.value = .25;
    var an = a.an = ac.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = .8; an.minDecibels = -85; an.maxDecibels = -25; a.data = new Uint8Array(an.frequencyBinCount);
    master.connect(comp); comp.connect(an); an.connect(ac.destination);
    function noise(sec, brown) { var b = ac.createBuffer(1, Math.floor(ac.sampleRate * sec), ac.sampleRate), d = b.getChannelData(0), l = 0;
      for (var i = 0; i < d.length; i++) { var w = Math.random() * 2 - 1; if (brown) { l = (l + .02 * w) / 1.02; d[i] = l * 3.4; } else d[i] = w; } return b; }
    var white = noise(2, false), src = ac.createBufferSource(); src.buffer = noise(4, true); src.loop = true;
    /* the bed: surf on two washes that never line up (8.7 s and 13.1 s), with a hiss of foam riding the first */
    var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    var wash = ac.createGain(); wash.gain.value = .6; var bed = ac.createGain(); bed.gain.value = kind === 'shore' ? .9 : .42;
    var l1 = ac.createOscillator(); l1.frequency.value = 1 / 8.7; var g1 = ac.createGain(); g1.gain.value = .3; l1.connect(g1); g1.connect(wash.gain);
    var l2 = ac.createOscillator(); l2.frequency.value = 1 / 13.1; var g2 = ac.createGain(); g2.gain.value = .18; l2.connect(g2); g2.connect(wash.gain);
    src.connect(lp); lp.connect(wash); wash.connect(bed); bed.connect(master);
    var hs = ac.createBufferSource(); hs.buffer = white; hs.loop = true; var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3400; bp.Q.value = .6;
    var hg = ac.createGain(); hg.gain.value = .012; var g3 = ac.createGain(); g3.gain.value = .009; l1.connect(g3); g3.connect(hg.gain); hs.connect(bp); bp.connect(hg); hg.connect(bed);
    src.start(); hs.start(); l1.start(); l2.start();
    function env(g, t, vol, dur) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + dur); }
    function tone(t, f, dur, type, vol, pan) { var o = ac.createOscillator(), g = ac.createGain(), out = g; o.type = type; o.frequency.setValueAtTime(f, t); env(g, t, vol, dur);
      if (pan && ac.createStereoPanner) { var p = ac.createStereoPanner(); p.pan.value = Math.max(-.6, Math.min(.6, pan)); g.connect(p); out = p; }
      o.connect(g); out.connect(master); o.start(t); o.stop(t + dur + .05); }
    function kick(t, vol) { var o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(46, t + .14); env(g, t, vol, .26); o.connect(g); g.connect(master); o.start(t); o.stop(t + .32); }
    function hit(t, freq, q, dur, vol) { var s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = white; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; env(g, t, vol, dur);
      s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + .05); }
    var rnd = SCSUNSET.seeded(kind), P = PENT[kind] || PENT.shore;
    a.sched = function () {
      var now = ac.currentTime; if (a.next < now) a.next = now + .06;
      while (a.next < now + .32) { var t = a.next, s = a.step;
        if (kind === 'start') { /* 100 bpm. Kick on the beat, a tick between, a two-beat bass figure. Bar eight is four dry kicks: the count-in. */
          var beat = .6, bar = Math.floor(s / 4) % 8;
          if (!reduce) { kick(t, bar === 7 ? .5 : .4); if (bar !== 7) hit(t + beat / 2, 7000, 1.2, .05, .045); }
          if (s % 2 === 0 && bar !== 7) tone(t, [55, 55, 65.41, 49][Math.floor(s / 2) % 4], beat * 1.7, 'triangle', .16, 0);
          if (s % 8 === 0) tone(t, P[Math.floor(s / 8) % P.length], 2.6, 'sine', .05, .3);
          a.next += beat;
        } else if (kind === 'field') { /* 112 bpm eighths. A rising pentatonic figure, a clap on two and four, a low note on one. */
          var e = 60 / 112 / 2, i8 = s % 8, up = Math.floor(s / 32) % 2 ? 4 / 3 : 1;
          tone(t, P[[0, 2, 4, 2, 5, 4, 2, 1][i8]] * up / 2, .3, 'triangle', .085, i8 % 2 ? .35 : -.35);
          if (i8 === 0) tone(t, 98 * up, .5, 'sine', .15, 0);
          if (!reduce && (i8 === 2 || i8 === 6)) hit(t, 1800, .9, .12, .09);
          a.next += e;
        } else { /* shore: single notes two to five seconds apart, now and then answered a fifth above */
          var f = P[Math.floor(rnd() * P.length)]; tone(t, f, 1.7, 'sine', .1, rnd() * 1.2 - .6); tone(t, f * 2, .9, 'triangle', .02, 0);
          if (rnd() > .6) tone(t + .34, f * 1.5, 1.3, 'sine', .065, rnd() * 1.2 - .6);
          a.next += 2.2 + rnd() * 2.6;
        }
        a.step++; }
    };
    return a;
  }
  function auFrame() {
    if (!AU) return; var root = document.documentElement.style, d = AU.data, b = 0, m = 0, t = 0, i;
    if (AU.on) { AU.an.getByteFrequencyData(d); for (i = 0; i < 4; i++) b += d[i]; for (i = 4; i < 40; i++) m += d[i]; for (i = 40; i < 160; i++) t += d[i]; b = Math.max(0, Math.min(1, (b / 1020 - .3) / .6)); m /= 9180; t /= 30600; }
    AU.b += (b - AU.b) * (b > AU.b ? .5 : .1); AU.m += (m - AU.m) * .2; AU.t += (Math.min(1, t * 3) - AU.t) * (t * 3 > AU.t ? .4 : .08);
    root.setProperty('--au-b', AU.b.toFixed(3)); root.setProperty('--au-m', AU.m.toFixed(3)); root.setProperty('--au-t', AU.t.toFixed(3));
    if (window.SCShore) SCShore.all.forEach(function (s) { s.audio(AU.b, AU.m, AU.t); });
    if (AU.on || AU.b > .004) AU.raf = requestAnimationFrame(auFrame); else AU.raf = 0;
  }
  function auSet(on) {
    AU.on = on; var ac = AU.ac; clearTimeout(AU.sus);
    if (on) { if (ac.state === 'suspended') ac.resume(); AU.master.gain.setTargetAtTime(AU.vol, ac.currentTime, .35); clearInterval(AU.timer); AU.timer = setInterval(AU.sched, 80); AU.sched(); if (!AU.raf) AU.raf = requestAnimationFrame(auFrame); }
    else { AU.master.gain.setTargetAtTime(.0001, ac.currentTime, .12); clearInterval(AU.timer); AU.sus = setTimeout(function () { if (!AU.on && ac.state === 'running') ac.suspend(); }, 900); }
    $$('[data-sc-sound]').forEach(function (n) { n.setAttribute('aria-pressed', String(on)); var t = $('[data-sound-label]', n); if (t) t.textContent = on ? T('reel.player.pause') : T('reel.player.play'); });
    $$('[data-player]').forEach(function (n) { n.classList.toggle('playing', on); });
  }
  function sound(btn) {
    try { if (!AU) AU = auBuild(btn.getAttribute('data-sc-sound') || 'start'); auSet(!AU.on); }
    catch (x) { toast(T('sound.unavailable')); return; }
    toast(AU.on ? T('sound.on') : T('sound.off'));
  }
  document.addEventListener('visibilitychange', function () { if (!AU || !AU.on) return;
    if (document.hidden) { AU.master.gain.setTargetAtTime(.0001, AU.ac.currentTime, .1); clearInterval(AU.timer); } else { AU.ac.resume(); AU.master.gain.setTargetAtTime(AU.vol, AU.ac.currentTime, .4); AU.timer = setInterval(AU.sched, 80); } });
  document.addEventListener('input', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-sc-vol')) { var v = +e.target.value / 100 * .6, out = e.target.parentNode.querySelector('output'); if (out) out.textContent = e.target.value; if (AU) { AU.vol = Math.max(.0001, v); if (AU.on) AU.master.gain.setTargetAtTime(AU.vol, AU.ac.currentTime, .05); } } });

  /* ---------- scroll arms, a clock plays (D3450); never constructed under reduced motion (D3453) ---------- */
  function reveals() {
    var items = $$('[data-rv]'); if (reduce || !window.IntersectionObserver || !items.length) return;
    document.documentElement.classList.add('rv');
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (!e.isIntersecting) return; e.target.classList.add('in'); io.unobserve(e.target); }); }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    items.forEach(function (n) { var r = n.getBoundingClientRect(); if (r.top < innerHeight) n.classList.add('in'); else io.observe(n); });
  }
  /* A record's number from nought to what it says, which it ends on to the letter: reps, or a time as m:ss. */
  function roll(n) { var last = n.textContent, to = secs(last), unit = RULES.CHALLENGES[n.getAttribute('data-roll')].unit, t0 = performance.now(); if (!to) return;
    (function step(now) { var k = Math.min(1, Math.max(0, now - t0) / 900), e = 1 - Math.pow(1 - k, 3);
      n.textContent = k < 1 ? RULES.formatValue(unit, Math.round(to * e)) : last; if (k < 1) requestAnimationFrame(step); })(t0); }

  document.addEventListener('click', function (e) {
    var o = e.target.closest('[data-sc-open]');
    if (o) { var w = o.getAttribute('data-sc-open'); if (w === 'reg') regOpen(o.getAttribute('data-ev')); else if (w === 'privacy') privacyOpen(); else if (w === 'contact') contactOpen();
      else { var d = document.getElementById(w); if (d && d.showModal) d.showModal(); } }
    var lt = e.target.closest('[data-light]'); if (lt) lightOpen(lt.parentElement, lt.getAttribute('data-light'));
    var fl = e.target.closest('[data-flyer]'); if (fl) flyersOpen(fl.getAttribute('data-flyer'));
    var sn = e.target.closest('[data-sc-sound]'); if (sn) sound(sn);
    var cl = e.target.closest('dialog.sc-dlg [data-close]'); if (cl) cl.closest('dialog').close();
  });

  /* Step 15, Editor Mode's frame only: "Show in the preview" opens a form, so its questions can be seen as a visitor
     sees them. site.js passes the Editor's message on as this event, and only in the frame. */
  window.addEventListener('sc-open', function (e) {
    var f = e.detail && e.detail.form;
    $$('dialog.sc-dlg[open]').forEach(function (d) { d.close(); });
    if (f === 'signup') regOpen();
    else if (f === 'contact') contactOpen();
    else if (f === 'booking' || f === 'volunteer') {
      var host = $(f === 'booking' ? '[data-sc="quote"]' : '[data-sc="volunteer"]'); if (!host) return;
      if (f === 'volunteer' && !$('[data-vol-form]', host)) { var b = $('[data-vol]', host); if (b) b.click(); }
      var at = $('[data-qf]', host) || $(f === 'booking' ? '[autocomplete="name"]' : '[data-vol-form] input', host) || host;
      host.scrollIntoView({ block: 'start' });
      if (at.focus) at.focus({ preventScroll: true });
    }
  });

  /* Book the Circuit: what can be booked and its starting price. */
  function renderOffers() {
    var host = document.getElementById('offers'); if (!host) return;
    host.innerHTML = L('offers').map(function (o) { return '<li class="lk-panel"><b>' + esc(o.name) + '</b><span>' + esc(o.line) + '</span><em class="num lk-num">' + esc(T('book.offers.from', { price: money(o.base) })) + '</em></li>'; }).join('');
  }
  function init() { libMedia(); lazyVideos(); carousel(); renderOffers(); renderMarks(); renderEvents(); renderSchedule(); renderResults(); renderQuote(); renderVol(); renderMedia(); renderReel(); renderDrone(); renderFaq(); art(); refresh(); reveals(); loadEvents(); loadResults(); loadMedia(); }
  /* media: the tiles and the viewer, for the gallery page (gallery.js), which loads this file without init() */
  /* Step 38: a picture the optimizer refuses goes back to its JPEG, on every page this file is on. */
  PH.watch(document);

  window.SCUI = { init: init, state: S, toast: toast, refresh: refresh, art: art,
    media: { fromApi: itemFromApi, photoOf: photoOf, videoOf: videoOf, tiles: tiles, waiting: waiting, mediaOf: mediaOf } };
})();
