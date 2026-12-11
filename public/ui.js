/* SCUI v2 — the working parts shared by the three Sunset Circuit mockups:
   sign-up (family, waiver, per-event price, pass), one page per event (results, points, photos, video),
   unclaimed-result fix, quote request with a live estimate, volunteer roles per event, FAQ,
   real photos and reel, generated event art, an opt-in generated sound set, design notes.
   Events, headcounts, volunteer counts and sign-up are live: the list comes from GET /api/events and the last sign-up
   step posts to POST /api/register. The booking request, the volunteer board, the contact dialog and a claim on an
   unclaimed result post to POST /api/message. Every call goes through window.SCAPI (api.js). Until /api/events
   answers, the list shows grey placeholders and no numbers. If it cannot be reached the page lists the events in
   data.js, with no headcounts, and sign-up is unavailable.
   The page follows the calendar (window.SCRULES, rules.js): only events dated today or later in New York are listed,
   and the page leads with the featured event, the earliest open one, else the earliest closed one. The hero, the
   countdown, the price, the Register buttons, the dock, the spots, the volunteer board's default and the schedule
   follow it. With no event ahead, the hero says the next date is coming soon and the Register buttons go.
   The board, the podium and "Records to beat" come from GET /api/results: grey placeholders until it answers, and
   the results in data.js if it cannot be reached. The home strip, the board's photos, the reel and the drone slot come
   from GET /api/media in the same way, with the photos and the reel in data.js as the fallback. */
(function () {
  'use strict';
  var SC = window.SC, PAGE = window.SC_PAGE || {}, API = window.SCAPI, newId = API.newId, RULES = window.SCRULES;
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
    prev: svg('<path d="M15 5l-7 7 7 7"/>'), next: svg('<path d="M9 5l7 7-7 7"/>')
  };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var S = { reg: null, events: RULES.listed(clone(SC.events), RULES.venueToday()), volEv: null, volPicked: false, past: clone(SC.past), evKey: 'oct14', tab: null, video: 'reel',
    records: SC.records, claimed: {} };
  pickFeatured();

  /* ---------- live data: /api/events for the list and counts, /api/register for sign-up, /api/message for the forms ---------- */
  var LIVE = { state: 'pending', last: 0 }; /* pending until /api/events answers, then live, or down if it cannot */
  var UNAVAILABLE = 'Sign-up is unavailable right now. Please try again later.';
  var EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  /* The hidden field only a bot fills. Its id and label give autofill nothing to match, password managers are told to
     skip it, and it is out of the tab order and hidden from screen readers. Whatever it holds is sent as `website`. */
  function trap(id) {
    return '<div class="sr" aria-hidden="true" inert><label for="' + id + '">Leave this empty</label><input id="' + id + '" type="text" tabindex="-1" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other"></div>';
  }
  /* att is the attempt the field belongs to. After the server dropped one of its tries ('dropped'), the field is cleared
     and no longer read, so a person whose browser filled it can still get through. */
  function trapValue(id, att) { var n = document.getElementById(id); return att.trapOff || !n ? '' : n.value; }
  function trapClear(id, att) { var n = document.getElementById(id); if (n) n.value = ''; att.trapOff = true; }
  /* A grey block the size of the text it stands in for. Used while /api/events has not answered, so no sample number shows. */
  function ld(text, cls) { return '<span class="ld' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + esc(text) + '</span>'; }
  var MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '), DOW = 'Sun Mon Tue Wed Thu Fri Sat'.split(' '),
    MONTH = 'January February March April May June July August September October November December'.split(' ');
  function clock(t) { if (!t) return ''; var p = t.split(':'), h = +p[0]; return (h % 12 || 12) + ':' + p[1] + ' ' + (h < 12 ? 'am' : 'pm'); }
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
    return { id: a.slug, name: a.name, iso: a.event_date, dow: DOW[d.getUTCDay()], md: MON[d.getUTCMonth()] + ' ' + d.getUTCDate(),
      bucket: ahead === 0 ? 'This month' : MONTH[d.getUTCMonth()] + (ahead < 0 || ahead >= 12 ? ' ' + p[0] : ''),
      place: a.venue || 'Venue to confirm', addr: a.address || '', city: a.city || '', sunset: clock(a.sunset_time),
      kind: a.kind === 'hosted' ? 'hosted' : 'public', paid: a.kind === 'paid', fee: { Adult: a.fee_adult_cents / 100, Youth: a.fee_youth_cents / 100 },
      checkin: clock(a.checkin_time), start: clock(a.start_time), cap: a.capacity, going: a.going, status: a.status, booked: { Adult: 0, Youth: 0 },
      volunteers: a.volunteers || null, schedule: Array.isArray(a.schedule) ? a.schedule : [] };
  }
  function loadEvents() {
    LIVE.last = Date.now();
    return API.getEvents().then(function (r) {
      if (r.ok && r.data && Array.isArray(r.data.events)) {
        LIVE.state = 'live'; S.events = RULES.listed(r.data.events.map(fromApi), venueToday());
        if (R && R.ev) { var now = S.events.filter(function (e) { return e.id === R.ev.id; })[0]; if (now) R.ev = now; }
      } else if (LIVE.state !== 'live') { LIVE.state = 'down'; S.events = RULES.listed(clone(SC.events), venueToday()); }
      pickFeatured();
      renderEvents(); renderSchedule(); renderVol(); refresh();
    });
  }

  /* ---------- toast (every action answers: PLAW-06, LAW-17) ---------- */
  var toastEl;
  function toast(msg) {
    if (!toastEl) toastEl = el('<div class="sc-toast" role="status" aria-live="polite"></div>');
    (document.querySelector('dialog[open]') || document.body).appendChild(toastEl);
    toastEl.textContent = msg; void toastEl.offsetWidth; toastEl.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.classList.remove('on'); }, 4200);
  }
  function dlg(id, label) {
    var d = $('#' + id);
    if (!d) { d = el('<dialog class="sc-dlg" id="' + id + '" aria-label="' + esc(label) + '"></dialog>'); document.body.appendChild(d);
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); }
    return d;
  }
  function head(kicker, title, closeLabel) {
    return '<header class="dlg-h"><div><p class="dlg-k">' + kicker + '</p><h2 data-title tabindex="-1">' + title + '</h2></div><button type="button" class="x" data-close aria-label="' + closeLabel + '">' + I.x + '</button>';
  }

  /* ---------- events, price, dates ---------- */
  function evById(id) { return S.events.filter(function (e) { return e.id === id; })[0] || S.events[0] || clone(SC.events[0]); }
  function isPaid(ev) { return ev.kind !== 'hosted' && ev.paid && (ev.fee.Adult > 0 || ev.fee.Youth > 0); }
  function priceText(ev) { return ev.kind === 'hosted' ? 'Hosted · guests register free' : isPaid(ev) ? 'Adults $' + ev.fee.Adult + ' · Youth $' + ev.fee.Youth : 'Free · email only'; }
  function dateText(ev) { return (ev.dow ? ev.dow + ', ' : '') + ev.md; }
  function going(ev) { return typeof ev.going === 'number' ? ev.going : ev.booked ? ev.booked.Adult + ev.booked.Youth : 0; }
  /* Headcounts show only once /api/events has answered: the events in data.js carry none. */
  function showSpots(ev) { return LIVE.state === 'live' && !!ev.cap && ev.kind !== 'hosted'; }
  function daysText(ev) {
    if (!ev.iso) return 'Date to be announced';
    var p = ev.iso.split('-'), t = venueToday().split('-'), n = Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - Date.UTC(+t[0], +t[1] - 1, +t[2])) / 864e5);
    return n > 1 ? n + ' days to go' : n === 1 ? 'Tomorrow' : n === 0 ? 'Today' : 'Results are in';
  }
  /* Volunteers per role for an event, from /api/events: { <role id>: <count> }. null until it has answered, or when the
     counts could not be read. */
  function volunteersOf(ev) { return LIVE.state === 'live' && ev.volunteers ? ev.volunteers : null; }
  function volCount(ev) { var v = volunteersOf(ev), have = 0, need = 0;
    SC.roles.forEach(function (r) { have += Math.min(v ? v[r.id] || 0 : 0, r.need); need += r.need; }); return [v ? have : null, need]; }
  /* Where the featured event is, as the hero says it: "Oceanfront Park, Jax Beach". */
  function whereText(ev) {
    var place = ev.place && ev.place !== 'Venue to confirm' ? ev.place : '', city = ev.city === 'Jacksonville Beach, FL' ? 'Jax Beach' : ev.city;
    return [place, city].filter(Boolean).join(', ') || 'Venue to confirm';
  }
  function refresh() {
    var feat = FEAT ? evById(FEAT) : null, ev = feat || evById(null), vc = volCount(ev), pd = S.past[S.evKey], wait = RES.state === 'pending';
    /* With no event ahead: no Register buttons, no countdown, no spots, no dock. */
    $$('[data-sc-feat]').forEach(function (n) { n.hidden = !feat; if (feat) [n].concat($$('[data-ev]', n)).forEach(function (b) { if (b.hasAttribute('data-ev')) b.setAttribute('data-ev', feat.id); }); });
    $$('[data-sc-label="featmd"]').forEach(function (n) { n.setAttribute('aria-label', feat ? feat.md + ' so far' : 'The prize'); });
    $$('[data-sc-bind]').forEach(function (n) {
      var k = n.getAttribute('data-sc-bind'), v = null;
      if (!feat && (k === 'price' || k === 'start')) v = '–';
      else if (k === 'featdate') v = feat ? dateText(feat) : 'Coming soon';
      else if (k === 'featspots') v = feat ? feat.md + ' spots' : '';
      else if (k === 'featsched') v = feat ? dateText(feat) + ', minute by minute' : '';
      else if (k === 'where') v = feat ? whereText(feat) : whereText(clone(SC.events[0]));
      else if (k === 'price') v = priceText(ev);
      else if (k === 'pricetag') v = isPaid(ev) ? '$' + ev.fee.Adult : 'Free';
      else if (k === 'days') v = daysText(ev);
      else if (k === 'daysnum') { var m = /^(\d+)/.exec(daysText(ev)); v = m ? m[1] : '0'; }
      else if (k === 'videosrc') v = SC.videos[S.video].title;
      else if (k === 'regstate') v = S.reg ? 'You are registered · pass ' + S.reg.code : '';
      else if (k === 'spots') v = LIVE.state === 'pending' ? null : showSpots(ev) ? Math.max(0, ev.cap - going(ev)) + ' of ' + ev.cap + ' spots left' : '–';
      else if (k === 'going') v = String(going(ev));
      else if (k === 'prize') v = money(SC.prize);
      else if (k === 'start') v = ev.start;
      else if (k === 'checkin') v = ev.checkin;
      else if (k === 'volfilled') v = vc[0] == null ? null : vc[0] + ' of ' + vc[1];
      else if (k === 'resevent') { if (wait) n.innerHTML = ld('Oct 14, 2026'); else v = pd.label; }
      else if (k === 'restitle') { if (wait) n.innerHTML = ld('October Circuit'); else v = pd.title; }
      if (v != null) n.textContent = v;
    });
    $$('[data-sc-show="registered"]').forEach(function (n) { n.hidden = !S.reg; });
    $$('[data-sc-show="unregistered"]').forEach(function (n) { n.hidden = !!S.reg; });
    var un = unknowns().length; $$('[data-sc-show="unknown"]').forEach(function (n) { n.hidden = !un; });
  }
  function renderEvents() {
    $$('[data-sc="events"]').forEach(function (host) {
      var buckets = [], map = {}, wait = LIVE.state === 'pending';
      S.events.forEach(function (e) { if (!map[e.bucket]) { map[e.bucket] = []; buckets.push(e.bucket); } map[e.bucket].push(e); });
      /* While waiting, the cards keep their full size: the price, time, spots and button are grey blocks of the same
         text, hidden from screen readers, so the list does not jump when the live values arrive. */
      host.innerHTML = (LIVE.state === 'down' ? '<p class="hint" role="status">' + UNAVAILABLE + '</p>' : wait ? '<p class="sr" role="status">Loading the events</p>' : '') + buckets.map(function (b) {
        return '<div class="evb"' + (wait ? ' aria-hidden="true"' : '') + '><h3 class="evb-h">' + esc(b) + '</h3>' + map[b].map(function (e) {
          var p = e.md.split(' '), spots = e.cap && e.kind !== 'hosted';
          return '<article class="ev" data-per="D3754"><div class="ev-d"><b>' + esc(p[0]) + '</b><span class="num">' + esc(p[1] || '–') + '</span><small>' + esc(e.dow || '') + '</small></div>' +
            '<canvas class="ev-art" data-sc-art="' + esc(e.id + e.name) + '" width="224" height="152" role="img" aria-label="Generated sunset artwork for ' + esc(e.name) + '"></canvas>' +
            '<div class="ev-m"><h4>' + esc(e.name) + (e.isNew ? ' <span class="tag new">New</span>' : '') + '</h4><p>' + esc(e.place) + (e.city ? ' · ' + esc(e.city) : '') + '</p>' +
            (wait ? '<p class="ev-p">' + ld(priceText(e), 'tag') + (e.start ? ld('Starts ' + e.start) : '') + (spots ? ld('00 spots left', 'num') : '') + '</p></div>' + ld('Register', 'btn sm')
              : '<p class="ev-p"><span class="tag">' + esc(priceText(e)) + '</span>' + (e.start ? '<span>Starts ' + esc(e.start) + '</span>' : '') +
                (showSpots(e) ? '<span class="num">' + Math.max(0, e.cap - going(e)) + ' spots left</span>' : '') + '</p></div>' +
                (e.status === 'closed' ? '<span class="tag">Sign-up opens soon</span>' : '<button class="btn sm" data-sc-open="reg" data-ev="' + esc(e.id) + '">Register</button>')) + '</article>';
        }).join('') + '</div>';
      }).join('') + '<p class="hint smp">Sample prices and times for the demo.</p>';
    });
    art();
  }
  /* "15:30" -> "3:30": the running order shows 12-hour times without am or pm. */
  function hm12(t) { var p = String(t || '').split(':'); return p.length < 2 ? '' : (+p[0] % 12 || 12) + ':' + p[1]; }
  /* The featured event's running order as [time, title, note] rows: from /api/events, or the sample in data.js for
     the event it belongs to while the live list cannot be read. */
  function scheduleRows(ev) {
    if (!ev) return [];
    if (Array.isArray(ev.schedule)) return ev.schedule.map(function (l) { return [hm12(l.time), l.title, l.note || '']; });
    return ev.id === SC.scheduleEvent ? SC.schedule : [];
  }
  function isSampleSchedule(rows) { return JSON.stringify(rows) === JSON.stringify(SC.schedule); }
  function renderSchedule() {
    var ev = FEAT ? evById(FEAT) : null, rows = scheduleRows(ev);
    $$('[data-sc-sched-h]').forEach(function (n) { n.hidden = !rows.length; });
    $$('[data-sc="schedule"]').forEach(function (host) {
      host.hidden = !rows.length;
      host.innerHTML = rows.length ? '<ol class="sched">' + rows.map(function (r) {
        return '<li' + (r[1] === 'Sunset' ? ' class="at-sun"' : '') + '><time class="num">' + esc(r[0]) + '</time><b>' + esc(r[1]) + '</b><span>' + esc(r[2]) + '</span></li>'; }).join('') +
        '</ol>' + (isSampleSchedule(rows) ? '<p class="hint smp">Sample running order for ' + esc(dateText(ev)) + ', built from the order on the team\'s own schedule flyer.</p>' : '') : '';
    });
  }

  /* ---------- sign-up: who, contact, waiver, review, pass (five stages at most: PASSERT-14) ---------- */
  var R = null, STEPS = ['Who is coming?', 'Where do we send your pass?', 'Sign the waiver', 'Check and finish'];
  function regOpen(id) {
    if (LIVE.state === 'down') { toast(UNAVAILABLE); if (Date.now() - LIVE.last > 10000) loadEvents(); return; }
    if (!id && !FEAT) { toast('The next date is coming soon.'); return; }
    var ev = evById(id || FEAT);
    if (ev.iso && ev.iso < venueToday()) { toast('This event has already taken place.'); return; }
    if (ev.status === 'closed') { toast('Sign-up opens soon.'); return; }
    R = { ev: ev, step: 0, people: [{ name: '', div: 'Adult' }], email: '', phone: '', news: false, photo: false, photoAsked: false, photoNote: '', agree: false, guardian: false, sig: '',
      rid: newId(), trapOff: false, busy: false, done: null };
    regDraw(); dlg('sc-reg', 'Register').showModal(); focusTitle();
  }
  function focusTitle() { var t = $('#sc-reg [data-title]'); if (t) t.focus(); }
  function youth() { return R.people.filter(function (p, i) { return i > 0 && p.div === 'Youth'; }); }
  /* Everyone in the Youth division, the first person included: the server asks for a guardian whenever anyone is youth. */
  function minors() { return R.people.filter(function (p) { return p.div === 'Youth'; }); }
  function otherAdults() { return R.people.filter(function (p, i) { return i > 0 && p.div === 'Adult'; }); }
  function names(list) { return list.map(function (p) { return p.name || 'Unnamed'; }).join(', '); }
  function count(div) { return R.people.filter(function (p) { return p.div === div; }).length; }
  /* Display only. The server works out the fee from the event row and never reads a total from the page. */
  function cents(dollars) { return Math.round(dollars * 100); }
  function regTotalCents() { return isPaid(R.ev) ? count('Adult') * cents(R.ev.fee.Adult) + count('Youth') * cents(R.ev.fee.Youth) : 0; }
  function usd(c) { return c % 100 ? '$' + (c / 100).toFixed(2) : money(c / 100); }
  function regRead() {
    var d = $('#sc-reg'), s = R.step;
    if (s === 0) R.people.forEach(function (p, i) { var n = $('#pn' + i, d), c = $('input[name="div' + i + '"]:checked', d); if (n) p.name = n.value.trim(); if (c) p.div = c.value; });
    if (s === 1) { R.email = $('#rg-em', d).value.trim(); R.phone = $('#rg-ph', d).value.trim(); R.news = $('#rg-news', d).checked; }
    if (s === 2) { R.agree = $('#rg-agree', d).checked; var g = $('#rg-guard', d); R.guardian = g ? g.checked : false; R.sig = $('#rg-sig', d).value.trim();
      var ph = $('#rg-photo', d); R.photo = ph ? ph.checked : false; }
  }
  function regCheck() {
    var s = R.step;
    if (s === 0) { for (var i = 0; i < R.people.length; i++) if (!R.people[i].name) return ['#pn' + i, i ? 'Add a name for each person, or remove the empty row.' : 'Add your name so we know who is coming.']; }
    if (s === 1 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(R.email)) return ['#rg-em', 'Enter an email address so we can send your pass.'];
    if (s === 2) {
      if (!R.agree) return ['#rg-agree', 'Tick the box to agree to the waiver.'];
      if (minors().length && !R.guardian) return ['#rg-guard', 'Tick the guardian box to sign for the kids.'];
      if (R.sig.length < 3) return ['#rg-sig', 'Type your full name to sign.'];
    }
    return null;
  }
  function field(id, label, attrs, hint, val) {
    return '<div class="fld"><label for="' + id + '">' + label + '</label><input id="' + id + '" ' + attrs + ' value="' + esc(val || '') + '">' + (hint ? '<span class="hint">' + hint + '</span>' : '') + '</div>';
  }
  function seg(name, opts, cur, labelId, vals) {
    return '<div class="seg" role="radiogroup" aria-labelledby="' + labelId + '">' + opts.map(function (o, i) { var v = vals ? vals[i] : o;
      return '<label><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (v === cur ? ' checked' : '') + '>' + esc(o) + '</label>'; }).join('') + '</div>';
  }
  function regDraw(err) {
    var d = dlg('sc-reg', 'Register'), s = R.step, ev = R.ev, b = '', paid = isPaid(ev), total = regTotalCents(), nA = count('Adult'), nY = count('Youth');
    if (s === 4) { regDone(d, R.done); return; }
    if (s === 0) {
      b = '<p class="note">One sign-up covers the whole family. Add each person taking part.' + (paid ? ' Adults $' + ev.fee.Adult + ', youth $' + ev.fee.Youth + '.' : '') + '</p><div class="ppl">' + R.people.map(function (p, i) {
        return '<div class="pp"><div class="fld"><label for="pn' + i + '">' + (i ? 'Name of person ' + (i + 1) : 'Your name') + '</label><input id="pn' + i + '" type="text" maxlength="80" autocomplete="' + (i ? 'off' : 'name') + '" value="' + esc(p.name) + '"></div>' +
          '<div class="fld"><span class="lbl" id="pd' + i + '">Division</span>' + seg('div' + i, ['Adult', 'Youth'], p.div, 'pd' + i) + '</div>' +
          (i ? '<button type="button" class="lnk" data-rm="' + i + '">Remove</button>' : '') + '</div>'; }).join('') +
        '</div><button type="button" class="btn alt add" data-add>' + I.plus + ' Add a child or family member</button>';
    } else if (s === 1) {
      b = field('rg-em', 'Email', 'type="email" maxlength="254" autocomplete="email" inputmode="email" enterkeyhint="next"', 'Your check-in pass and event details go here', R.email) +
        field('rg-ph', 'Phone <span class="opt">optional</span>', 'type="tel" maxlength="30" autocomplete="tel" inputmode="tel"', 'Only for day-of changes, like weather', R.phone) +
        '<label class="chk" data-per="D3819"><input type="checkbox" id="rg-news"' + (R.news ? ' checked' : '') + '><span><b>Also email me future dates and results</b><small>Separate from this sign-up. Leave it off and you only hear about this event.</small></span></label>' +
        '<p class="safe" data-per="PASSERT-15">' + I.lock + ' Used to run this event only. <button type="button" class="lnk in" data-sc-open="privacy">Privacy</button></p>';
    } else if (s === 2) {
      var ys = youth(), ms = minors(), oa = otherAdults();
      b = '<div class="waiver"><h3>Participant waiver · ' + esc(ev.name) + '</h3><p>[Waiver text for this event. Sunset Circuit supplies the wording, and it is set per event so an away event never shows the home waiver.]</p><details><summary>Read the full waiver</summary><p>[Full waiver text]</p></details></div>' +
        '<label class="chk"><input type="checkbox" id="rg-agree"' + (R.agree ? ' checked' : '') + '><span><b>I have read the waiver and agree to it for myself</b></span></label>' +
        (ms.length ? '<label class="chk"><input type="checkbox" id="rg-guard"' + (R.guardian ? ' checked' : '') + '><span><b>I am the parent or legal guardian of ' + esc(names(ms)) + '</b><small>and I sign the waiver on their behalf.</small></span></label>' : '') +
        (oa.length ? '<p class="note">' + esc(names(oa)) + ' will get a link to sign their own waiver before check-in.</p>' : '') +
        /* Photo permission: its own acknowledgement, never pre-ticked. Unticked means no permission, and sign-up still goes ahead. */
        '<div class="waiver photo"><h3>Photo permission</h3><p>[Photography advisory: how photos and video are taken at the event and where they are used. Sunset Circuit supplies the wording.]</p>' +
        (ys.length ? '<p>[Message to parents and guardians about photos and video of children. Sunset Circuit supplies the wording.]</p>' : '') + '</div>' +
        '<label class="chk"><input type="checkbox" id="rg-photo"' + (R.photo ? ' checked' : '') + '><span><b>I give permission for photos and video of ' + (ys.length ? 'me and ' + esc(names(ys)) : 'me') + ' taken at this event to be used on the Sunset Circuit website and social media</b><small>Leave this unticked and you are not giving permission. You can still take part.</small></span></label>' +
        field('rg-sig', 'Type your full name to sign', 'type="text" maxlength="80" autocomplete="name"', '', R.sig);
    } else if (s === 3) {
      var lines = (nA ? '<p class="ln"><span>' + nA + ' adult' + (nA > 1 ? 's' : '') + ' × ' + usd(cents(ev.fee.Adult)) + '</span><b class="num">' + usd(nA * cents(ev.fee.Adult)) + '</b></p>' : '') +
        (nY ? '<p class="ln"><span>' + nY + ' youth × ' + usd(cents(ev.fee.Youth)) + '</span><b class="num">' + usd(nY * cents(ev.fee.Youth)) + '</b></p>' : '');
      b = '<dl class="rev" data-per="D0348">' +
        '<div><dt>Event</dt><dd>' + esc(ev.name) + ' · ' + esc(dateText(ev)) + (ev.start ? ' · ' + esc(ev.start) : '') + '<br>' + esc(ev.place) + (ev.city ? ', ' + esc(ev.city) : '') + '</dd></div>' +
        '<div><dt>Coming</dt><dd>' + R.people.map(function (p) { return esc(p.name) + ' <small>' + p.div + '</small>'; }).join('<br>') + '</dd><button type="button" class="lnk" data-go="0">Change<span class="sr"> who is coming</span></button></div>' +
        '<div><dt>Pass goes to</dt><dd>' + esc(R.email) + '<br><small>Future updates: ' + (R.news ? 'yes' : 'no') + '</small></dd><button type="button" class="lnk" data-go="1">Change<span class="sr"> contact</span></button></div>' +
        '<div><dt>Waiver</dt><dd>Signed by ' + esc(R.sig) + (youth().length ? '<br><small>Also for ' + esc(names(youth())) + '</small>' : '') + '</dd><button type="button" class="lnk" data-go="2">Change<span class="sr"> waiver</span></button></div>' +
        '<div><dt>Photos</dt><dd>' + (R.photo ? 'Permission given' : 'No permission given') + (!R.photo && R.photoNote ? '<br><small>Your message goes to Sasha</small>' : '') + '</dd><button type="button" class="lnk" data-go="2">Change<span class="sr"> photo permission</span></button></div></dl>' +
        (paid ? '<div class="paybox" data-per="D3815">' + lines + '<p class="tot"><span>Total</span><b class="num">' + usd(total) + '</b></p><p class="hint">No added fees.</p>' +
          '<p class="lbl">Pay ' + usd(total) + ' at check-in</p></div>'
          : '<div class="paybox free"><p class="tot"><span>Total</span><b>Free</b></p><p class="hint">' + (ev.kind === 'hosted' ? 'Your host has covered this event.' : 'This event is free. We only need your email.') + '</p></div>') +
        /* Hidden from people and screen readers. Only a bot fills it, and the server then drops the sign-up. */
        trap('rg-hp');
    }
    d.innerHTML = head(esc(ev.name) + ' · ' + esc(dateText(ev)), STEPS[s], 'Close sign-up') +
      '<div class="rail" role="img" aria-label="Step ' + (s + 1) + ' of 4" data-per="LAW-21">' + [0, 1, 2, 3].map(function (i) { return '<i class="' + (i <= s ? 'on' : '') + '"></i>'; }).join('') + '<span class="num">Step ' + (s + 1) + ' of 4</span></div></header>' +
      '<div class="dlg-b">' + (err ? '<p class="err" role="alert">' + esc(err) + '</p>' : '') + b + '</div>' +
      '<footer class="dlg-f">' + (s ? '<button type="button" class="btn alt" data-back>Back</button>' : '<span></span>') +
      '<button type="button" class="btn" data-next' + (s === 3 && R.busy ? ' disabled aria-busy="true"' : '') + '>' + (s < 3 ? 'Continue' : 'Register') + '</button></footer>';
  }
  function regAdvance() { R.step++; regDraw(); focusTitle(); var bd = $('#sc-reg .dlg-b'); if (bd) bd.scrollTop = 0; }
  /* Photo permission left unticked: ask once, in a pop-up, whether the person wants to tell the organizer about a privacy concern.
     Skipping is fine. The note travels with the sign-up: /api/register saves it on the registration and as a messages row
     of kind 'privacy', and emails it to the team inbox. */
  function photoNoteSend(note) { R.photoNote = note; }
  function photoAsk(done) {
    var d = dlg('sc-photo', 'Privacy concerns');
    d.classList.add('mini');
    d.innerHTML = head('No photo permission given', 'Care to share a privacy concern?', 'Close without sending') + '</header>' +
      '<div class="dlg-b"><p class="note">That is your choice and you can still take part. If there is something the team should know, for example a child who should stay out of every photo, tell Sasha here.</p>' +
      '<div class="fld"><label for="ph-note">Your message <span class="opt">optional</span></label><textarea id="ph-note" rows="4" maxlength="600">' + esc(R.photoNote) + '</textarea></div>' +
      '<p class="err" role="alert" hidden></p>' +
      '<p class="safe">' + I.lock + ' Emailed to Sasha, the organizer. Not posted anywhere.</p></div>' +
      '<footer class="dlg-f"><button type="button" class="btn alt" data-skip>Skip</button><button type="button" class="btn" data-send>Send to Sasha</button></footer>';
    d.onclick = function (e) {
      if (e.target.closest('[data-skip]')) { d.close(); return; }
      if (!e.target.closest('[data-send]')) return;
      var ta = $('#ph-note', d), er = $('.err', d), v = ta.value.trim();
      if (!v) { er.hidden = false; er.textContent = 'Write a message to send, or press Skip.'; ta.focus(); return; }
      photoNoteSend(v); d.close();
    };
    d.onclose = function () { d.onclose = null; R.photoAsked = true; done(); };
    d.showModal(); var t = $('[data-title]', d); if (t) t.focus();
  }
  function fnv(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function prng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function drawCode(c, seed) {
    var N = 21, q = 2, m = c.width / (N + q * 2), x = c.getContext('2d'), rnd = prng(fnv(seed));
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#151C28';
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
    return FIELD_AT[f] || [3, '[data-next]'];
  }
  function regPayload(website) {
    return { request_id: R.rid, event: R.ev.id,
      people: R.people.map(function (p) { return { name: p.name, division: p.div.toLowerCase() }; }),
      email: R.email, phone: R.phone, news_opt_in: R.news,
      waiver_agreed: R.agree, waiver_name: R.sig, guardian_confirmed: !!(minors().length && R.guardian),
      photo_permission: R.photo, privacy_note: R.photo ? '' : R.photoNote, website: website };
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
      var msg = e.message || (res.ok ? 'Your sign-up could not be completed. Press Register again.'
        : res.status ? 'Your sign-up could not be saved just now. Press Register again in a minute.'
        : 'Sunset Circuit could not be reached. Check your connection and press Register again.');
      if (!d.open) return;
      var at = fieldAt(e.field); R.step = at[0]; regDraw(msg);
      var f = $(at[1], d); if (f) f.focus(); else focusTitle();
    });
  }
  function regDone(d, res) {
    var ev = R.ev, reg = res.registration, n = reg.people, code = reg.pass_code;
    if (res.event && typeof res.event.going === 'number') { ev.going = res.event.going; if (res.event.capacity != null) ev.cap = res.event.capacity; }
    S.reg = { code: code, n: n, label: (R.people[0].name || 'You') + (n > 1 ? ' + ' + (n - 1) : ''), ev: ev.id };
    d.innerHTML = '<div class="dlg-b done" data-per="D3792"><div class="pop">' + I.check + '</div><h2 data-title tabindex="-1">You are in.</h2>' +
      '<p class="lead">' + n + (n > 1 ? ' people' : ' person') + ' registered for ' + esc(ev.name) + ', ' + esc(dateText(ev)) + '.</p>' +
      '<div class="pass" data-per="D0962"><canvas width="168" height="168" role="img" aria-label="Check-in code ' + esc(code) + '"></canvas><div><p class="pk">Check-in pass</p><p class="pc num">' + esc(code) + '</p><p>' + esc(ev.place) + '<br>' + esc(ev.city) + (ev.checkin ? '<br>Check-in from ' + esc(ev.checkin) : '') + '</p></div></div>' +
      /* Only when the pass email went out. Skipped or failed: no claim, the pass on this screen is the one to keep. */
      (reg.email === 'sent' ? '<p class="lead sent">We also emailed this pass to ' + esc(R.email) + '.</p>' : '') +
      /* Only when paying online is on and money is owed: the server sends a pay token then, and nothing otherwise. */
      (reg.pay_token && reg.total_cents > 0 ? '<p class="lead pay-now">You owe ' + usd(reg.total_cents) + '. Pay at check-in, or pay now online.</p>' +
        '<p class="pay-go"><a class="btn alt" href="/pay#' + esc(reg.pay_token) + '" target="_blank" rel="noopener">Pay now online</a></p>' : '') +
      '<h3>What happens next</h3><ol class="nextl"><li>Your pass is on this screen. Keep it: take a screenshot or write down the code.</li>' +
      '<li>On the day, show this code. One scan checks ' + (n > 1 ? 'in all ' + n + ' of you' : 'you in') + '.</li><li>Your results post to the event page that night, ready to beat next month.</li></ol></div>' +
      '<footer class="dlg-f"><button type="button" class="btn alt" data-copy>Copy event details</button><button type="button" class="btn" data-close>Done</button></footer>';
    drawCode($('canvas', d), code); renderEvents(); refresh();
  }
  document.addEventListener('click', function (e) {
    var d = e.target.closest('#sc-reg'); if (!d || !R) return;
    var t = e.target.closest('button'); if (!t) return;
    if (t.hasAttribute('data-add')) { regRead(); if (R.people.length < 8) R.people.push({ name: '', div: 'Youth' }); regDraw(); var f = $('#pn' + (R.people.length - 1), d); if (f) f.focus(); }
    else if (t.hasAttribute('data-rm')) { regRead(); R.people.splice(+t.getAttribute('data-rm'), 1); regDraw(); }
    else if (t.hasAttribute('data-go')) { R.step = +t.getAttribute('data-go'); regDraw(); focusTitle(); }
    else if (t.hasAttribute('data-back')) { regRead(); R.step--; regDraw(); focusTitle(); }
    else if (t.hasAttribute('data-next')) { regRead(); var bad = regCheck();
      if (bad) { regDraw(bad[1]); var b2 = $(bad[0], d); if (b2) b2.focus(); return; }
      if (R.step === 2 && !R.photo && !R.photoAsked) { photoAsk(regAdvance); return; }
      if (R.step === 3) { regSubmit(t); return; }
      regAdvance(); }
    else if (t.hasAttribute('data-copy')) { var txt = R.ev.name + ' · ' + dateText(R.ev) + ' · ' + R.ev.place + ', ' + R.ev.city + ' · pass ' + (S.reg ? S.reg.code : '');
      try { navigator.clipboard.writeText(txt).then(function () { toast('Event details copied.'); }, function () { toast(txt); }); } catch (x) { toast(txt); } }
  });

  /* ---------- one page per event: results by challenge, points, overall (D0838, D0142, LAW-23) ---------- */
  /* Published results come from GET /api/results: { events, records }, newest event first. Until it answers the board,
     the podium and the records strip are grey blocks; if it cannot be reached (or has nothing published) the results
     in data.js show instead, with nothing said. A row is [name, shown value, flag, result id]: flag 'unknown' for an
     unclaimed result, 'claimed' once this visitor's claim on it was saved (on this page only). */
  var RES = { state: 'pending' };
  var UNCLAIMED = 'Unknown Athlete';
  function dayLabel(iso) { var p = String(iso || '').split('-'); return p.length < 3 ? '' : MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; }
  function pastFromApi(list) {
    var out = {};
    list.forEach(function (e) {
      var p = e.date.split('-'), known = SC.past[e.slug] || {}, r = {}, order = [];
      e.challenges.forEach(function (c) {
        if (!SC.challenges[c.challenge] || !c.results.length) return;
        order.push(c.challenge);
        r[c.challenge] = c.results.map(function (x) {
          var mine = x.name == null && S.claimed[x.id];
          return mine ? [mine, x.shown, 'claimed', x.id] : [x.name == null ? UNCLAIMED : x.name, x.shown, x.name == null ? 'unknown' : null, x.id];
        });
      });
      if (!order.length) return;
      /* photos and the recap video come from /api/media; these from data.js are the fallback when it cannot be reached */
      out[e.slug] = { tab: MON[+p[1] - 1] + ' ' + (+p[2]), label: dayLabel(e.date), title: e.name, order: order, photos: known.photos || [], video: known.video, r: r };
    });
    return out;
  }
  function loadResults() {
    var get = API.getResults ? API.getResults() : Promise.resolve({ ok: false, status: 0, data: null });
    return get.then(function (res) {
      var d = res.ok && res.data, past = d && Array.isArray(d.events) ? pastFromApi(d.events) : {}, keys = Object.keys(past);
      if (keys.length) { RES.state = 'live'; S.past = past; S.evKey = d.events.filter(function (e) { return past[e.slug]; })[0].slug; S.tab = null; S.order = d.events.map(function (e) { return e.slug; }).filter(function (k) { return past[k]; }); }
      else { RES.state = 'down'; S.past = clone(SC.past); S.evKey = 'oct14'; S.order = null; }
      var recs = d && Array.isArray(d.records) ? d.records.filter(function (x) { return SC.challenges[x.challenge]; }) : [];
      S.records = recs.length ? recs.map(function (x) { return { c: x.challenge, who: x.name, v: x.shown, when: dayLabel(x.date) }; }) : SC.records;
      claimOpen = null;
      renderResults(); renderMarks();
    });
  }
  /* "Records to beat": one per challenge, with the number rolling up as it comes into view. */
  function renderMarks() {
    var host = document.getElementById('marks'); if (!host) return;
    var C = SC.challenges;
    if (RES.state === 'pending') {
      host.innerHTML = SC.records.map(function (r) { return '<div class="rec" aria-hidden="true"><span>' + C[r.c].name + '</span><b class="num">' + ld(r.v) + '</b><small>' + ld(r.who + ' · ' + r.when) + '</small></div>'; }).join('');
      return;
    }
    host.innerHTML = S.records.map(function (r) { var num = /^\d+$/.test(r.v);
      return '<div class="rec"><span>' + C[r.c].name + '</span><b class="num"' + (num ? ' data-roll="' + r.v + '"' : '') + '>' + esc(r.v) + '</b><small><b>' + esc(r.who) + '</b> · ' + esc(r.when) + '</small></div>'; }).join('');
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
    var row = function (n) { var t = ''; for (var i = 0; i < n; i++) t += '<tr><td class="num rk">' + ld('0') + '</td><th scope="row">' + ld('Athlete name') + '</th><td class="num r">' + ld('00') + '</td><td class="num r">' + ld('00') + '</td></tr>'; return t; };
    var html = '<p class="sr" role="status">Loading the results</p><div aria-hidden="true"><div class="res-h"><div class="seg sm">' + ['Oct 14', 'Sep 12', 'Apr 5', 'Feb 22'].map(function (t) { return '<label>' + ld(t) + '</label>'; }).join('') + '</div>' +
      '<p class="hint">Results as published on the current leaderboard</p></div><div class="res-grid">' +
      '<section class="res-card"><h3>Overall standings</h3><div class="res-x"><table class="res"><tbody>' + row(8) + '</tbody></table></div></section>' +
      '<section class="res-card"><div class="tabs">' + ld('Squat Jumps') + '</div><div class="res-x"><table class="res"><tbody>' + row(8) + '</tbody></table></div></section></div></div>';
    $$('[data-sc="results"]').forEach(function (h) { h.innerHTML = html; });
    $$('[data-sc="podium"]').forEach(function (h) {
      h.innerHTML = [1, 2, 3].map(function (i) { return '<li class="pd p' + i + '" aria-hidden="true"><span class="pd-r num">' + i + '</span><b>' + ld('Athlete') + '</b><span class="num">' + ld('00 pts') + '</span></li>'; }).join('');
    });
    $$('[data-sc="evmedia"]').forEach(function (h) { h.innerHTML = '<div class="ph ld" aria-hidden="true"></div><div class="ph ld" aria-hidden="true"></div><div class="ph ld" aria-hidden="true"></div>'; });
    refresh();
  }
  function renderResults() {
    if (RES.state === 'pending') return renderResultsWaiting();
    var ev = S.past[S.evKey]; if (!S.tab || ev.order.indexOf(S.tab) < 0) S.tab = ev.order[0];
    var all = compute(ev), top = all.length ? all[0].pts : 1, C = SC.challenges, c = C[S.tab], rows = ev.r[S.tab];
    var vals = rows.map(function (r) { return secs(r[1]); }), mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals);
    var keys = pastKeys(), un = unknowns(), cand = suggest(ev, S.tab), pl = places(rows);
    var flag = un.length ? '<p class="res-flag" role="status"><span class="sq" aria-hidden="true"></span><b class="num">' + un.length + '</b> unclaimed result' + (un.length > 1 ? 's' : '') + ' · ' + esc(S.past[un[0][0]].label) + ', ' + esc(C[un[0][1]].name) +
      (S.evKey === un[0][0] && S.tab === un[0][1] ? '' : ' <button type="button" class="lnk in" data-sc-goto="unknown">Show it</button>') + '</p>' : '';
    var html = '<div class="res-h"><div class="seg sm" role="radiogroup" aria-label="Event">' + keys.map(function (k) {
        return '<label><input type="radio" name="res-ev" value="' + k + '"' + (k === S.evKey ? ' checked' : '') + '>' + esc(S.past[k].tab) + '</label>'; }).join('') + '</div>' +
      '<p class="hint">Results as published on the current leaderboard</p></div>' + flag + '<div class="res-grid">' +
      '<section class="res-card" aria-labelledby="res-o"><h3 id="res-o">Overall standings</h3><div class="res-x"><table class="res"><thead><tr><th scope="col">#</th><th scope="col">Athlete</th>' +
      ev.order.map(function (k) { return '<th scope="col" class="r">' + C[k].short + '</th>'; }).join('') + '<th scope="col" class="r">Points</th></tr></thead><tbody>' +
      all.map(function (a, i) { return '<tr class="' + (i < 3 ? 'pod' : '') + (a.flag ? ' unk' : '') + '"><td class="num rk">' + (i + 1) + '</td><th scope="row">' + esc(a.name) + (a.flag ? ' <span class="tag warn">Unclaimed</span>' : '') + '</th>' +
        ev.order.map(function (k) { return '<td class="num r">' + (a.by[k] || '<span aria-label="did not post">–</span>') + '</td>'; }).join('') +
        '<td class="barc"><span class="bar" style="--w:' + Math.round(a.pts / top * 100) + '%"></span><b class="num">' + a.pts + '</b></td></tr>'; }).join('') +
      '</tbody></table></div><p class="hint smp">Sample scoring: 10 points for first place in a challenge, one fewer for each place after. Your rule drops in here.</p></section>' +
      '<section class="res-card" aria-label="Results by challenge"><div class="tabs" role="tablist" aria-label="Challenge">' + ev.order.map(function (k) {
        return '<button type="button" role="tab" aria-selected="' + (k === S.tab) + '" tabindex="' + (k === S.tab ? 0 : -1) + '" data-tab="' + k + '">' + C[k].name + '</button>'; }).join('') + '</div>' +
      '<div class="res-x"><table class="res"><thead><tr><th scope="col">#</th><th scope="col">Athlete</th><th scope="col" class="r">' + (c.unit === 'time' ? 'Time' : 'Reps') + '</th><th scope="col" class="r">Points</th></tr></thead><tbody>' +
      rows.map(function (r, i) { var v = secs(r[1]), w = c.best === 'low' ? mn / v : v / mx, f = r[2];
        var tr = '<tr class="' + (pl[i] <= 3 ? 'pod' : '') + (f ? ' unk' + (f === 'claimed' ? ' ok' : '') : '') + '"><td class="num rk">' + pl[i] + '</td><th scope="row">' + esc(r[0]) +
          (f === 'unknown' ? ' <span class="tag warn">Unclaimed</span>' : f === 'claimed' ? ' <span class="tag ok">Claimed · staff to confirm</span>' : '') +
          '</th><td class="barc"><span class="bar" style="--w:' + Math.round(w * 100) + '%"></span><b class="num">' + esc(r[1]) + '</b></td><td class="num r">' + RULES.points(pl[i]) + '</td></tr>';
        /* A claim goes to the team, who assign it or not. Nothing changes for anyone else, and there is no undo. */
        if (f === 'unknown') tr += '<tr class="unk-x"><td colspan="4"><div class="claim" data-per="D0867 D2132"><p><b>This result has no name on the live site.</b> ' +
          (cand.length === 1 ? 'Likely match: ' + esc(cand[0]) + ', the only athlete with a score that night and none in ' + esc(c.name) + '.' : 'Claim it if it is yours, or staff can assign it.') + '</p>' +
          (claimOpen === i ? '<form class="volf" data-claim-form="' + i + '">' + field('claim-n', 'Name to show', 'type="text" maxlength="40" autocomplete="name"', '', '') + trap('claim-hp') + '<button class="btn sm">Claim</button></form>'
            : '<div class="claim-a">' + (cand.length === 1 ? '<button type="button" class="btn sm" data-claim="' + esc(cand[0]) + '" data-claim-i="' + i + '">Assign to ' + esc(cand[0]) + '</button>' : '') +
              '<button type="button" class="btn sm alt" data-claim-other="' + i + '">' + (cand.length === 1 ? 'Someone else' : 'Claim this result') + '</button></div>') + '</div></td></tr>';
        if (f === 'claimed') tr += '<tr class="unk-x ok"><td colspan="4"><div class="claim"><p>Sent to the team as ' + esc(stop(r[0])) + ' It shows as confirmed for everyone once staff approve.</p></div></td></tr>';
        return tr; }).join('') +
      '</tbody></table></div></section></div>';
    $$('[data-sc="results"]').forEach(function (h) { h.innerHTML = html; });
    $$('[data-sc="podium"]').forEach(function (h) {
      h.innerHTML = all.slice(0, 3).map(function (a, i) { return '<li class="pd p' + (i + 1) + '"><span class="pd-r num">' + (i + 1) + '</span><b>' + esc(a.name) + '</b><span class="num">' + a.pts + ' pts</span></li>'; }).join('');
    });
    renderEvMedia(); refresh();
  }
  /* Sends a claim on the unclaimed result at index i of the challenge on screen, as name. Once saved, this visitor's
     board shows the name with "Claimed · staff to confirm"; everyone else's is unchanged until staff assign it. */
  function claimSend(i, name, btn) {
    var rows = S.past[S.evKey].r[S.tab], r = rows[i]; if (!r || r[2] !== 'unknown') return;
    name = name.replace(/\s+/g, ' ').trim();
    if (!name) { toast('Add the name to show on the board.'); return; }
    if (name.length > 40) { toast('Names can be up to 40 characters.'); return; }
    if (rows.some(function (x) { return x !== r && x[2] !== 'unknown' && x[0].toLowerCase() === name.toLowerCase(); })) { toast(name + ' already has a result in this challenge.'); return; }
    if (!r[3]) { toast('Claiming is unavailable right now. Please try again later.'); return; }
    var id = r[3], att = CLAIM[id] || (CLAIM[id] = { rid: newId(), trapOff: false, busy: false });
    if (att.busy) return;
    att.busy = true; if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
    API.sendMessage({ request_id: att.rid, kind: 'claim', name: name, details: { result_id: id }, website: trapValue('claim-hp', att) }).then(function (res) {
      var how = API.outcome(res, 'message'), x = API.errorOf(res);
      att.busy = false; if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
      if (how === 'done') {
        CLAIM[id] = null; S.claimed[id] = name; r[0] = name; r[2] = 'claimed'; claimOpen = null; renderResults();
        toast('Sent: ' + stop(name) + ' Staff confirm it before it shows for everyone.'); return;
      }
      if (how === 'dropped') trapClear('claim-hp', att);
      if (how === 'refused' || how === 'dropped') att.rid = newId();
      toast(x.message || (res.ok ? 'Your claim could not be sent. Press Claim again.'
        : res.status ? 'Your claim could not be sent just now. Try again in a minute.'
        : 'Sunset Circuit could not be reached. Check your connection and try again.'));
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
      var tg = $('[data-sc="results"]'); if (tg && go.getAttribute('data-sc-goto') === 'unknown-jump') { if (PAGE.route) location.hash = PAGE.route; tg.scrollIntoView({ block: 'start' }); } }
  });
  document.addEventListener('keydown', function (e) { var t = e.target.closest && e.target.closest('[data-tab]'); if (!t || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    var o = S.past[S.evKey].order, i = o.indexOf(S.tab) + (e.key === 'ArrowRight' ? 1 : -1); S.tab = o[(i + o.length) % o.length]; claimOpen = null; var host = t.closest('[data-sc="results"]'); renderResults();
    var n = $('[data-tab="' + S.tab + '"]', host || document); if (n) n.focus(); });

  /* ---------- photos and video: what the team chose in the portal, from GET /api/media (D0404, D0408, D0443) ---------- */
  /* { home, gallery, events, reel, drone }, visible and ready items only. Until it answers, the home strip, the board's
     photos and the reel are grey blocks; if it cannot be reached, or nothing has been chosen yet, the photos and the reel
     in data.js show instead, with nothing said. Grids show thumbnails and posters; full photos only in the viewer. */
  var MEDIA = { state: 'pending', data: null };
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
    return p ? { key: k, kind: 'photo', src: p.src, thumb: p.src, w: p.w, h: p.h, alt: p.alt, cap: p.cap, when: p.when, pos: p.pos, line: p.when + ' · from the current Sunset Circuit gallery' } : null; }
  function videoOf(id) { var v = SC.videos[id];
    return v ? { key: 'video:' + id, kind: 'video', src: v.src, thumb: v.poster, w: v.w, h: v.h, alt: '', cap: v.title, when: '', line: v.note, art: id } : null; }
  function itemOf(key) { return ITEMS[key] || (key.indexOf('video:') === 0 ? videoOf(key.slice(6)) : photoOf(key)); }
  function tile(p) { if (!p) return '';
    return '<button type="button" class="ph" data-light="' + esc(p.key) + '"><img src="' + esc(p.thumb) + '" alt="' + esc(p.alt) + '"' + dims(p) + ' loading="lazy" decoding="async"' + (p.pos ? ' style="object-position:' + esc(p.pos) + '"' : '') + '><span class="ph-c"><b>' + esc(p.cap) + '</b><small>' + esc(p.when) + '</small></span></button>'; }
  function vtile(v) { if (!v) return '';
    return '<button type="button" class="ph vid" data-light="' + esc(v.key) + '">' + (v.thumb ? '<img src="' + esc(v.thumb) + '" alt=""' + dims(v) + ' loading="lazy" decoding="async">' : '<canvas data-sc-art="' + esc(v.art) + '-slot" width="640" height="400" aria-hidden="true"></canvas>') +
      '<span class="ph-play">' + I.play + '</span><span class="ph-c"><b>' + esc(v.cap) + '</b><small>' + esc(v.when || (v.src ? 'Recap video' : 'Video slot')) + '</small></span></button>'; }
  function tiles(list) { return list.map(function (m) { return m && m.kind === 'video' ? vtile(m) : tile(m); }).join(''); }
  function waiting(n) { var t = ''; for (var i = 0; i < n; i++) t += '<div class="ph ld" aria-hidden="true"></div>'; return t; }
  /* /api/media's answer, kept only if it holds something: items with an address on https or on this site */
  function mediaOf(d) {
    if (!d || typeof d !== 'object') return null;
    var ok = function (m) { return m && typeof m === 'object' && typeof m.id === 'string' && /^(https:\/\/|\/)/.test(m.url || '') && /^(https:\/\/|\/)/.test(m.thumb_url || ''); };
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
      renderMedia(); renderEvMedia(); renderReel(); renderDrone();
      return MEDIA;
    });
  }
  /* The home strip (data-keys): the four home places. Other hosts: the first data-n of the gallery. */
  function renderMedia() {
    $$('[data-sc="media"]').forEach(function (host) {
      var n = +(host.getAttribute('data-n') || 5), keys = host.getAttribute('data-keys'), vid = host.getAttribute('data-video'), live = MEDIA.state === 'live' && MEDIA.data;
      if (MEDIA.state === 'pending') { host.innerHTML = waiting(keys ? keys.split(',').length : n); return; }
      if (live) { host.innerHTML = (vid && vid !== 'off' && live.reel ? vtile(itemFromApi(live.reel)) : '') + tiles((keys ? live.home : live.gallery.slice(0, n)).map(itemFromApi)); return; }
      var list = keys ? keys.split(',') : SC.gallery.slice(0, n);
      host.innerHTML = (vid && vid !== 'off' ? vtile(videoOf(vid)) : '') + list.map(photoOf).map(tile).join('');
    });
    art();
  }
  /* The board: the event on screen's items in its order. The "Photos go up here" cards fill up to four, as before. */
  function renderEvMedia() {
    $$('[data-sc="evmedia"]').forEach(function (host) {
      if (MEDIA.state === 'pending') { host.innerHTML = waiting(3); return; }
      var ev = S.past[S.evKey], list = MEDIA.state === 'live' ? (MEDIA.data.events[S.evKey] || []).map(itemFromApi)
        : (ev.video ? [videoOf(ev.video)] : []).concat((ev.photos || []).map(photoOf));
      list = list.filter(function (m) { return m; });
      var n = list.length, ghosts = '';
      for (var i = n; i < Math.max(3, n + 1) && i < 4; i++) ghosts += '<div class="ph ghost" data-per="D0374"><span><b>' + (n ? 'Add more photos' : i === 0 ? 'No photos uploaded yet' : i === 1 ? 'No recap video yet' : 'Add photos') + '</b><small>Photos go up here after the event.</small></span></div>';
      host.innerHTML = tiles(list) + ghosts;
    });
    art();
  }
  /* The reel: the video in the reel slot, or with none chosen the promo reel in data.js. */
  function renderReel() {
    $$('[data-sc="reel"]').forEach(function (host) {
      if (MEDIA.state === 'pending') { host.innerHTML = '<figure class="reel" aria-hidden="true"><div class="ld" style="aspect-ratio:928/604"></div><figcaption>' + ld('Start line to sprint') + ld('From the promo reel on the current site.') + '</figcaption></figure>'; return; }
      var v = MEDIA.state === 'live' && MEDIA.data.reel ? itemFromApi(MEDIA.data.reel) : videoOf(S.video);
      host.innerHTML = v.src ? '<figure class="reel"><video src="' + esc(v.src) + '" poster="' + esc(v.thumb) + '"' + dims(v) + ' muted loop playsinline controls preload="metadata" aria-label="' + esc(v.cap) + ', video without sound"></video><figcaption><b>' + esc(v.cap) + '</b><span>' + esc(v.line) + '</span></figcaption></figure>'
        : '<figure class="reel"><canvas data-sc-art="drone-recap" data-tone="dusk" width="928" height="604" role="img" aria-label="Generated shoreline artwork holding the drone video slot"></canvas><figcaption><b>' + esc(v.cap) + '</b><span>' + esc(v.line) + '</span></figcaption></figure>';
      var vid = $('video', host);
      if (vid && !reduce && window.IntersectionObserver) new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { var p = vid.play(); if (p && p.catch) p.catch(function () {}); } else vid.pause(); }); }, { threshold: .55 }).observe(vid);
    });
    art();
  }
  /* The drone slot: with a drone recap chosen, its caption and a Watch button that opens it in the viewer. */
  var DRONE_WAS = null;
  function renderDrone() {
    $$('[data-sc="drone"]').forEach(function (host) {
      if (DRONE_WAS == null) DRONE_WAS = host.innerHTML;
      var d = MEDIA.state === 'live' && MEDIA.data.drone ? itemFromApi(MEDIA.data.drone) : null;
      host.innerHTML = d ? '<b>' + esc(d.cap) + '</b><button type="button" class="lnk in" data-light="' + esc(d.key) + '">Watch</button>' : DRONE_WAS;
    });
  }
  function lightOpen(host, key) {
    var keys = $$('[data-light]', host).map(function (n) { return n.getAttribute('data-light'); }), i = Math.max(0, keys.indexOf(key)), d = dlg('sc-light', 'Media viewer');
    function draw() { var m = itemOf(keys[i]), body; if (!m) return;
      if (m.kind === 'video') body = m.src ? '<video class="lb" src="' + esc(m.src) + '" poster="' + esc(m.thumb) + '" muted loop playsinline controls autoplay preload="metadata" aria-label="' + esc(m.cap) + '"></video>' : '<canvas class="lb" data-sc-art="drone-recap" data-tone="dusk" width="928" height="604" role="img" aria-label="Generated artwork holding the video slot"></canvas>';
      else body = '<img class="lb" src="' + esc(m.src) + '" alt="' + esc(m.alt) + '"' + dims(m) + '>';
      d.innerHTML = head('<span class="num">' + (i + 1) + ' of ' + keys.length + '</span>', esc(m.cap), 'Close viewer') + '</header><div class="dlg-b lb-b">' + body + (m.line ? '<p class="hint">' + esc(m.line) + '</p>' : '') + '</div>' +
        '<footer class="dlg-f"><button type="button" class="btn alt sm" data-lp aria-label="Previous">' + I.prev + '</button><button type="button" class="btn alt sm" data-ln aria-label="Next">' + I.next + '</button></footer>'; art(); }
    draw();
    d.onclick = function (e) { if (e.target.closest('[data-lp]')) { i = (i - 1 + keys.length) % keys.length; draw(); } if (e.target.closest('[data-ln]')) { i = (i + 1) % keys.length; draw(); } };
    d.onkeydown = function (e) { if (e.key === 'ArrowLeft') { i = (i - 1 + keys.length) % keys.length; draw(); } if (e.key === 'ArrowRight') { i = (i + 1) % keys.length; draw(); } };
    d.classList.add('wide'); d.showModal();
  }

  /* ---------- generated event art: a seeded sunset in the brand colours, halftone sea (D4116, D1870, D4039) ---------- */
  function art(root) {
    $$('canvas[data-sc-art]', root).forEach(function (c) {
      if (c.getAttribute('data-done')) return; c.setAttribute('data-done', '1');
      var W = c.width, H = c.height, x = c.getContext('2d'), R = prng(fnv(c.getAttribute('data-sc-art'))), light = c.getAttribute('data-tone') === 'light';
      var hz = H * (.44 + .14 * R()), sx = W * (.2 + .6 * R()), sr = Math.min(W, H) * (.11 + .07 * R());
      var g = x.createLinearGradient(0, 0, 0, hz);
      if (light) { g.addColorStop(0, '#FCFAF8'); g.addColorStop(.6, '#FFC61A'); g.addColorStop(1, '#F37149'); }
      else { g.addColorStop(0, '#081C45'); g.addColorStop(.5, '#13406C'); g.addColorStop(.86, '#F37149'); g.addColorStop(1, '#FFC61A'); }
      x.fillStyle = g; x.fillRect(0, 0, W, hz);
      x.fillStyle = light ? '#F37149' : '#FFC61A'; x.beginPath(); x.arc(sx, hz - sr * (.05 + .5 * R()), sr, 0, 6.2832); x.fill();
      x.fillStyle = '#081C45'; x.fillRect(0, hz, W, H - hz);
      var rows = 9 + Math.floor(R() * 7), k = 1.5 + R() * 3, ph = R() * 6.2832, u = W / 320;
      for (var j = 0; j < rows; j++) { var t = j / (rows - 1), y = hz + (H - hz) * Math.pow(t, 1.45) * .97 + 2 * u, st = (3.2 + 9 * t) * u;
        for (var px = (j % 2 ? st : st / 2); px < W; px += st) { var w = .5 + .5 * Math.sin(px / W * 6.2832 * k + ph + j * .9), dd = (px - sx) / W, warm = Math.exp(-dd * dd * (30 + 60 * (1 - t))) * (.55 + .45 * w);
          x.fillStyle = warm > .42 ? (warm > .72 ? '#FFC61A' : '#F37149') : (w > .55 ? '#FCFAF8' : '#13406C');
          x.beginPath(); x.arc(px, y, st * .5 * (.22 + .62 * w), 0, 6.2832); x.fill(); } }
    });
  }

  /* ---------- book the Circuit: quote request with a live estimate (D2131, D3815) ---------- */
  function renderQuote() {
    $$('[data-sc="quote"]').forEach(function (host, hi) {
      var p = 'q' + hi + '-';
      host.innerHTML = '<form class="q" novalidate><fieldset class="fld"><legend class="lbl">What are you planning?</legend><div class="picks">' + SC.offers.map(function (o) {
          return '<label class="pick"><input type="radio" name="' + p + 't" value="' + o.id + '"><b>' + esc(o.name) + '</b><small>' + esc(o.line) + '</small><small class="num pr">From ' + money(o.base) + ' · up to ' + o.incl + ' people</small></label>'; }).join('') + '</div><span class="hint">Every booking is one ' + SC.circuitMins + '-minute Circuit.</span></fieldset>' +
        '<div class="two">' + field(p + 'date', 'Date', 'type="date" min="' + venueToday() + '"', '', '') + field(p + 'city', 'City', 'type="text" maxlength="80" autocomplete="address-level2"', '', '') + '</div>' +
        '<div class="fld"><label for="' + p + 'n">About how many people? <output class="num" for="' + p + 'n">60</output></label><input id="' + p + 'n" type="range" min="10" max="300" step="10" value="60"></div>' +
        '<fieldset class="fld"><legend class="lbl">Who pays?</legend><label class="chk"><input type="radio" name="' + p + 'pay" value="host" checked><span><b>We pay a flat fee, our guests register free</b></span></label>' +
        '<label class="chk"><input type="radio" name="' + p + 'pay" value="guest"><span><b>Guests pay an entry fee when they register</b></span></label></fieldset>' +
        '<fieldset class="fld"><legend class="lbl">Add to the day</legend><div class="chips">' + SC.extras.map(function (a) {
          return '<label class="chip"><input type="checkbox" value="' + a.id + '">' + esc(a.name) + ' <span class="num">' + money(a.price) + (a.each ? ' each' : '') + '</span></label>'; }).join('') + '</div></fieldset>' +
        '<div class="est" aria-live="polite"></div>' +
        '<div class="two">' + field(p + 'name', 'Your name', 'type="text" maxlength="80" autocomplete="name"', '', '') + field(p + 'em', 'Email', 'type="email" maxlength="254" autocomplete="email" inputmode="email"', '', '') + '</div>' +
        '<p class="err" role="alert" hidden></p>' + trap(p + 'hp') +
        '<div class="row"><button type="button" class="btn alt sm" data-tampa>Fill in the Tampa example</button><button class="btn" type="submit">Request a quote</button></div></form>';
      var f = $('form', host), last = null, att = { rid: newId(), trapOff: false, busy: false };
      /* Builds the estimate, keeps the request's details in `last` for the post, and returns the one-line summary. */
      function sum() {
        var t = $('input[name="' + p + 't"]:checked', f), o = t ? SC.offers.filter(function (x) { return x.id === t.value; })[0] : null, dt = $('#' + p + 'date', f).value, city = $('#' + p + 'city', f).value.trim(),
          n = +$('#' + p + 'n', f).value, pay = $('input[name="' + p + 'pay"]:checked', f).value, ex = $$('.chip input:checked', f).map(function (x) { return SC.extras.filter(function (a) { return a.id === x.value; })[0]; });
        $('output', f).textContent = n;
        var ds = dt ? new Date(dt + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'date open';
        var lines = [], tot = 0;
        if (o) { lines.push([o.name + ' · ' + SC.circuitMins + '-minute Circuit · up to ' + o.incl + ' people', o.base]); tot = o.base;
          if (n > o.incl) { lines.push([(n - o.incl) + ' more people × $6', (n - o.incl) * 6]); tot += (n - o.incl) * 6; } }
        ex.forEach(function (a) { var v = a.each ? a.price * n : a.price; lines.push([a.name + (a.each ? ' × ' + n : ''), v]); tot += v; });
        last = { what: o ? o.id : '', date: dt, city: city, people: n, pay: pay, extras: ex.map(function (a) { return a.id; }), estimate_cents: Math.round(tot * 100) };
        $('.est', f).innerHTML = o ? '<h4>Estimate</h4>' + lines.map(function (l) { return '<p class="ln"><span>' + esc(l[0]) + '</span><b class="num">' + money(l[1]) + '</b></p>'; }).join('') +
            '<p class="tot"><span>' + (pay === 'host' ? 'Flat fee, guests free' : 'Covered by entry fees') + '</span><b class="num">' + money(tot) + '</b></p>' +
            '<p class="hint smp">' + (pay === 'guest' ? 'About ' + money(Math.ceil(tot / n)) + ' a head at ' + n + ' guests. ' : '') + 'Sample prices. The quote confirms the figure, and travel outside Jacksonville Beach is added there.</p>'
          : '<p class="hint">Pick what you are planning to see an estimate.</p>';
        return (o ? o.name : 'An event') + (city ? ' in ' + city : '') + ', ' + ds + ', about ' + n + ' people. ' + (pay === 'host' ? 'Host pays a flat fee and guests register free.' : 'Guests pay an entry fee.') +
          (ex.length ? ' Extras: ' + ex.map(function (a) { return a.name; }).join(', ') + '.' : '') + (o ? ' Estimate ' + money(tot) + '.' : '');
      }
      f.addEventListener('input', sum); sum();
      f.addEventListener('click', function (e) { if (!e.target.closest('[data-tampa]')) return;
        var tp = SC.events.filter(function (x) { return x.id === 'tampa'; })[0];
        $('input[value="conference"]', f).checked = true; $('#' + p + 'date', f).value = tp ? tp.iso : ''; $('#' + p + 'city', f).value = 'Tampa'; $('#' + p + 'n', f).value = 120; $('input[value="host"]', f).checked = true;
        $$('.chip input', f).forEach(function (x) { x.checked = x.value === 'dj' || x.value === 'drone'; }); sum();
        toast('Filled with the Tampa example. Headcount and extras are guesses.'); });
      /* Where a server error belongs: the control to focus. */
      function at(fld) {
        var m = { 'details.what': 'input[name="' + p + 't"]', 'details.date': '#' + p + 'date', 'details.city': '#' + p + 'city', 'details.people': '#' + p + 'n',
          'details.pay': 'input[name="' + p + 'pay"]:checked', 'details.extras': '.chip input', name: '#' + p + 'name', email: '#' + p + 'em' }[fld];
        return $(m || 'button[type="submit"]', f);
      }
      f.addEventListener('submit', function (e) { e.preventDefault(); if (att.busy) return;
        var er = $('.err', f), btn = $('button[type="submit"]', f), s = sum(), q = last, nm = $('#' + p + 'name', f), em = $('#' + p + 'em', f),
          name = nm.value.trim(), to = em.value.trim();
        function bad(msg, n) { er.hidden = false; er.textContent = msg; if (n) n.focus(); }
        if (!q.what) return bad('Pick what you are planning.', at('details.what'));
        if (!q.date) return bad('Pick a date for the event.', at('details.date'));
        if (q.date < venueToday()) return bad('Pick a date from today on.', at('details.date'));
        if (!q.city) return bad('Add the city.', at('details.city'));
        if (!name) return bad('Add your name so the team knows who to reply to.', nm);
        if (!EMAIL_RE.test(to)) return bad('Add an email address so the team can reply with a quote.', em);
        er.hidden = true; att.busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
        API.sendMessage({ request_id: att.rid, kind: 'booking', name: name, email: to, message: s, details: q, website: trapValue(p + 'hp', att) }).then(function (res) {
          att.busy = false; btn.disabled = false; btn.removeAttribute('aria-busy');
          var how = API.outcome(res, 'message'), x = API.errorOf(res);
          if (how === 'done') {
            host.innerHTML = '<div class="q-done" data-per="LAW-20"><div class="pop">' + I.check + '</div><h3 tabindex="-1">Request sent</h3><p>' + esc(s) + '</p><p class="hint sent">The team will reply to ' + esc(to) + '.</p><button type="button" class="btn alt sm" data-again>Start another request</button></div>';
            $('h3', host).focus(); $('[data-again]', host).addEventListener('click', renderQuote); return;
          }
          if (how === 'dropped') trapClear(p + 'hp', att);
          if (how === 'refused' || how === 'dropped') att.rid = newId();
          if (!host.contains(f)) return;
          bad(x.message || (res.ok ? 'Your request could not be sent. Press Request a quote again.'
            : res.status ? 'Your request could not be sent just now. Press Request a quote again in a minute.'
            : 'Sunset Circuit could not be reached. Check your connection and press Request a quote again.'), at(x.field));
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
      host.innerHTML = '<div class="vol-h"><span class="lbl" id="vl' + hi + '">Event</span>' + seg('vol-ev' + hi, S.events.map(function (e) { return e.md; }), S.volEv, 'vl' + hi, S.events.map(function (e) { return e.id; })) +
        '<p class="num vol-n">' + (wait ? ld('00 of ' + vc[1] + ' spots filled · ' + ev.name) : v ? '<b>' + vc[0] + '</b> of ' + vc[1] + ' spots filled · ' + esc(ev.name)
          : '<b>' + vc[1] + '</b> spots to fill · ' + esc(ev.name)) + '</p></div><ul class="roles">' + SC.roles.map(function (r, i) {
          var have = v ? Math.min(v[r.id] || 0, r.need) : 0, full = !!v && have >= r.need, dots = '';
          for (var j = 0; j < r.need; j++) dots += '<i class="' + (j < have ? 'on' : '') + '"></i>';
          return '<li class="role' + (full ? ' full' : '') + '" data-role="' + r.id + '"><div class="role-t"><h3>' + esc(r.name) + '</h3><p>' + esc(r.what) + '</p></div>' +
            '<div class="role-s">' + (wait ? '<span class="dots ld" aria-hidden="true">' + dots + '</span>' + ld('0 of ' + r.need + ' filled', 'num')
              : v ? '<span class="dots" aria-hidden="true">' + dots + '</span><span class="num"><b>' + have + '</b> of ' + r.need + ' filled</span>'
              : '<span class="num"><b>' + r.need + '</b> needed</span>') + '</div>' +
            (wait ? ld('Take a spot', 'btn sm alt') : full ? '<span class="tag">Full</span>' : '<button type="button" class="btn sm alt" data-vol="' + i + '">Take a spot</button>') + '</li>'; }).join('') +
        '</ul><p class="hint smp">How many each role needs is a sample. Each event gets its own openings, set by your team.</p>';
    });
    refresh();
  }
  function volSubmit(f) {
    var i = +f.getAttribute('data-vol-form'), att = VOL[i] || (VOL[i] = { rid: newId(), trapOff: false, busy: false });
    if (att.busy) return;
    var r = SC.roles[i], ev = evById(S.volEv), nmI = $('#v-' + i, f), emI = $('#v-em-' + i, f), btn = $('[data-vol-ok]', f), nm = nmI.value.trim(), em = emI.value.trim();
    if (!nm) { nmI.focus(); toast('Add your name to take the spot.'); return; }
    if (!EMAIL_RE.test(em)) { emI.focus(); toast('Add an email address so the team can reach you.'); return; }
    att.busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    API.sendMessage({ request_id: att.rid, kind: 'volunteer', name: nm, email: em, event: ev.id, details: { role: r.id }, website: trapValue('v-hp-' + i, att) }).then(function (res) {
      var how = API.outcome(res, 'message'), x = API.errorOf(res);
      /* Saved: the button stays busy until the board is drawn again with the new count. */
      if (how === 'done') { VOL[i] = null; toast(nm + ', you are down for ' + r.name + ' on ' + ev.md + '.'); loadEvents(); return; }
      att.busy = false; btn.disabled = false; btn.removeAttribute('aria-busy');
      if (how === 'dropped') trapClear('v-hp-' + i, att);
      if (how === 'refused' || how === 'dropped') att.rid = newId();
      toast(x.message || (res.ok ? 'Your spot could not be saved. Press Confirm again.'
        : res.status ? 'Your spot could not be saved just now. Press Confirm again in a minute.'
        : 'Sunset Circuit could not be reached. Check your connection and press Confirm again.'));
      if (res.status === 404) { loadEvents(); return; }
      var at = x.field === 'name' ? nmI : x.field === 'email' ? emI : null; if (at && document.contains(at)) at.focus();
    });
  }
  document.addEventListener('change', function (e) { if (/^vol-ev/.test(e.target.name || '')) { S.volEv = e.target.value; S.volPicked = true; var nm = e.target.name; renderVol(); var again = $('input[name="' + nm + '"]:checked'); if (again) again.focus(); } });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-vol]'); if (!b) return;
    var li = b.closest('.role'), i = +b.getAttribute('data-vol');
    VOL[i] = { rid: newId(), trapOff: false, busy: false };
    b.outerHTML = '<form class="volf" data-vol-form="' + i + '" novalidate>' + field('v-' + i, 'Your name', 'type="text" maxlength="80" autocomplete="name"', '', '') +
      field('v-em-' + i, 'Email', 'type="email" maxlength="254" autocomplete="email" inputmode="email"', '', '') + trap('v-hp-' + i) + '<button class="btn sm" data-vol-ok>Confirm</button></form>';
    var inp = $('input', li); if (inp) inp.focus();
  });
  document.addEventListener('submit', function (e) { if (e.target.hasAttribute('data-vol-form')) { e.preventDefault(); volSubmit(e.target); } });
  document.addEventListener('submit', function (e) { if (e.target.hasAttribute('data-claim-form')) { e.preventDefault(); claimSend(+e.target.getAttribute('data-claim-form'), $('#claim-n', e.target).value, $('button', e.target)); } });

  /* ---------- FAQ: the page the live site links to and does not have (D0375, D0377, D0861) ---------- */
  var SRC = { site: 'From the live site', 'new': 'New in this design', sample: 'Sample numbers', ask: 'Team to confirm', call: 'Decided on the Dec 8 call' };
  function renderFaq() {
    $$('[data-sc="faq"]').forEach(function (host, hi) {
      host.innerHTML = '<div class="fld faq-s"><label for="fq' + hi + '">Search the questions</label><input id="fq' + hi + '" type="search" autocomplete="off" enterkeyhint="search" placeholder="parking, kids, refund"></div><div class="faq-g"></div>' +
        '<p class="hint smp">Written from the rules, event and sign-up copy on the current site. Answers tagged "Team to confirm" need a decision before launch.</p>';
      function draw(q) { var any = 0, out = SC.faq.map(function (g) { var items = g.q.filter(function (x) { return !q || (x[0] + ' ' + x[1]).toLowerCase().indexOf(q) >= 0; }); any += items.length;
          return items.length ? '<section class="faq-sec"><h3>' + esc(g.g) + '</h3>' + items.map(function (x) {
            return '<details class="fq"' + (q ? ' open' : '') + '><summary>' + esc(x[0]) + '</summary><div class="fq-a"><p>' + esc(x[1]) + '</p><span class="tag src ' + x[2] + '">' + SRC[x[2]] + '</span></div></details>'; }).join('') + '</section>' : ''; }).join('');
        $('.faq-g', host).innerHTML = any ? out : '<p class="faq-0"><b>No question matches "' + esc(q) + '".</b> Try one word, like parking or refund.</p>'; }
      draw(''); $('input', host).addEventListener('input', function (e) { draw(e.target.value.trim().toLowerCase()); });
    });
  }

  /* ---------- design notes: what was fixed, which catalogue records are applied, what is real ---------- */
  function notesOpen() {
    var d = dlg('sc-notes', 'Design notes'), rec = window.SC_RECORDS || [], by = { D: [], V: [], P: [] }, cnt = SCShoreCount();
    rec.forEach(function (r) { var k = /^V/.test(r[0]) ? 'V' : /^P/.test(r[0]) ? 'P' : 'D'; by[k].push(r); });
    function list(k) { return '<ul class="reclist">' + by[k].map(function (r) { return '<li><code>' + esc(r[0]) + '</code> <b>' + esc(r[1]) + '</b><span>' + esc(r[2]) + '</span></li>'; }).join('') + '</ul>'; }
    d.innerHTML = head('Direction ' + esc(PAGE.no || '') + ' · ' + esc(PAGE.name || '') + ' · round 2', 'Design notes', 'Close notes') + '</header><div class="dlg-b notes">' +
      '<p>Feeling word: <b>' + esc(PAGE.word || '') + '</b>. ' + esc(PAGE.line || '') + '</p>' +
      '<details class="fq" open><summary>Changed in round 2</summary><div class="fq-a"><ul class="dots-l"><li>Every button, field, tag and card is square-cornered.</li><li>Particles are fixed: ' + cnt + '. The "More" control is gone.</li>' +
      '<li>Real photos, the start-line reel and the logo come from the current site.</li><li>Dec 19 carries sample prices and times.</li><li>An FAQ, the unclaimed Oct 14 result and a live booking estimate are new.</li><li>The sound set is generated in the browser and drives the water.</li></ul></div></details>' +
      '<details class="fq"><summary>Fixed from the live site (' + SC.fixes.length + ')</summary><div class="fq-a"><ol class="fixl">' + SC.fixes.map(function (f) { return '<li><span class="was">' + esc(f[0]) + '</span><span class="now">' + esc(f[1]) + '</span></li>'; }).join('') + '</ol></div></details>' +
      '<details class="fq"><summary>Catalogue records applied (' + rec.length + ')</summary><div class="fq-a"><p class="hint">Every line is a record cited by its exact catalogue name, with where it is used on this page.</p>' +
      '<h4>D701 · ' + by.D.length + '</h4>' + list('D') + '<h4>DV754 · ' + by.V.length + '</h4>' + list('V') + '<h4>DPSYCH2 · ' + by.P.length + '</h4>' + list('P') + '</div></details>' +
      '<details class="fq"><summary>Real or sample</summary><div class="fq-a"><ul class="dots-l"><li><b>Real:</b> results, records, names, photos, the reel, the logo, the venue address, the rules behind the FAQ, 8 races and 47 athletes.</li>' +
      '<li><b>Sample:</b> every price and start time, how many volunteers each role needs, booking prices, the points rule.</li><li><b>Stand-in:</b> the sound set and the event artwork are generated here. Drone footage has a slot and no file yet.</li>' +
      '<li><b>Live:</b> sign-ups, headcounts, volunteer counts, booking requests and messages are saved, and emailed when email is switched on.</li><li><b>Not live:</b> payments. Waiver and privacy wording are placeholders for the team\'s text.</li>' +
      '<li><b>Team tools:</b> check-in, payments and the rest of the team\'s tools live in the signed-in team portal at /admin, not on this page.</li></ul></div></details></div>';
    d.showModal();
  }
  function SCShoreCount() { var p = PAGE.particles || [3e6, 75e4]; return p[0].toLocaleString('en-US') + ' on desktop, ' + p[1].toLocaleString('en-US') + ' on phones'; }
  function privacyOpen() {
    var d = dlg('sc-priv', 'Privacy');
    d.innerHTML = head('Placeholder page', 'Privacy', 'Close privacy') + '</header><div class="dlg-b notes"><p>The current site links to a privacy policy that does not exist yet. This design gives it a page and links it from every form.</p>' +
      '<ul class="dots-l"><li>Your email is used for the event you signed up for.</li><li>Updates about future events are a separate choice, off until you turn it on.</li><li>Photo permission is its own box at sign-up. Leave it unticked and you have not given permission.</li></ul><p class="hint smp">Policy wording to be supplied by Sunset Circuit.</p></div>';
    d.showModal();
  }

  /* Message the team: built like the photo privacy pop-up. One attempt per opening; a retry after no answer or a 5xx
     sends the same id, so a message that did save is not saved twice. */
  function contactOpen() {
    var d = dlg('sc-contact', 'Message the team'), att = { rid: newId(), trapOff: false, busy: false };
    d.classList.add('mini');
    d.innerHTML = head('Contact', 'Message the team', 'Close without sending') + '</header>' +
      '<div class="dlg-b"><form id="ct-f" novalidate><p class="err" role="alert" hidden></p>' +
      field('ct-name', 'Your name', 'type="text" maxlength="80" autocomplete="name"', '', '') +
      field('ct-em', 'Email', 'type="email" maxlength="254" autocomplete="email" inputmode="email"', 'The team replies to this address', '') +
      '<div class="fld"><label for="ct-msg">Your message</label><textarea id="ct-msg" rows="5" maxlength="2000"></textarea></div>' + trap('ct-hp') +
      '</form><p class="safe">' + I.lock + ' Goes to the Sunset Circuit team. Not posted anywhere.</p></div>' +
      '<footer class="dlg-f"><button type="button" class="btn alt" data-close>Cancel</button><button type="submit" class="btn" form="ct-f">Send message</button></footer>';
    var f = $('#ct-f', d), er = $('.err', f), btn = $('[form="ct-f"]', d);
    function bad(msg, n) { er.hidden = false; er.textContent = msg; if (n) n.focus(); }
    f.onsubmit = function (e) {
      e.preventDefault(); if (att.busy) return;
      var nm = $('#ct-name', f), em = $('#ct-em', f), ms = $('#ct-msg', f), name = nm.value.trim(), to = em.value.trim(), text = ms.value.trim();
      if (!name) return bad('Add your name so the team knows who wrote.', nm);
      if (!EMAIL_RE.test(to)) return bad('Add an email address so the team can reply.', em);
      if (!text) return bad('Write a message to send.', ms);
      er.hidden = true; att.busy = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
      API.sendMessage({ request_id: att.rid, kind: 'contact', name: name, email: to, message: text, website: trapValue('ct-hp', att) }).then(function (res) {
        att.busy = false; btn.disabled = false; btn.removeAttribute('aria-busy');
        if (!d.contains(f)) return;
        var how = API.outcome(res, 'message'), x = API.errorOf(res);
        if (how === 'done') {
          d.innerHTML = '<div class="dlg-b done"><div class="pop">' + I.check + '</div><h2 data-title tabindex="-1">Message sent</h2><p class="lead sent">The team will reply to ' + esc(to) + '.</p></div>' +
            '<footer class="dlg-f"><span></span><button type="button" class="btn" data-close>Done</button></footer>';
          var t = $('[data-title]', d); if (t) t.focus(); return;
        }
        if (how === 'dropped') trapClear('ct-hp', att);
        if (how === 'refused' || how === 'dropped') att.rid = newId();
        bad(x.message || (res.ok ? 'Your message could not be sent. Press Send message again.'
          : res.status ? 'Your message could not be sent just now. Press Send message again in a minute.'
          : 'Sunset Circuit could not be reached. Check your connection and press Send message again.'),
          x.field === 'name' ? nm : x.field === 'email' ? em : x.field === 'message' ? ms : null);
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
    var rnd = prng(fnv(kind)), P = PENT[kind] || PENT.shore;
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
    $$('[data-sc-sound]').forEach(function (n) { n.setAttribute('aria-pressed', String(on)); var t = $('[data-sound-label]', n); if (t) t.textContent = on ? 'Pause' : 'Play'; });
    $$('[data-player]').forEach(function (n) { n.classList.toggle('playing', on); });
  }
  function sound(btn) {
    try { if (!AU) AU = auBuild(btn.getAttribute('data-sc-sound') || PAGE.sound || 'shore'); auSet(!AU.on); }
    catch (x) { toast('Sound is not available in this viewer.'); return; }
    toast(AU.on ? 'Sound on. This set is generated in your browser, a stand-in for the team\'s music.' : 'Sound off.');
  }
  document.addEventListener('visibilitychange', function () { if (!AU || !AU.on) return;
    if (document.hidden) { AU.master.gain.setTargetAtTime(.0001, AU.ac.currentTime, .1); clearInterval(AU.timer); } else { AU.ac.resume(); AU.master.gain.setTargetAtTime(AU.vol, AU.ac.currentTime, .4); AU.timer = setInterval(AU.sched, 80); } });
  document.addEventListener('input', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-sc-vol')) { var v = +e.target.value / 100 * .6; if (AU) { AU.vol = Math.max(.0001, v); if (AU.on) AU.master.gain.setTargetAtTime(AU.vol, AU.ac.currentTime, .05); } } });

  /* ---------- scroll arms, a clock plays (D3450); never constructed under reduced motion (D3453) ---------- */
  function reveals() {
    var items = $$('[data-rv]'); if (reduce || !window.IntersectionObserver || !items.length) return;
    document.documentElement.classList.add('rv');
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (!e.isIntersecting) return; e.target.classList.add('in'); io.unobserve(e.target);
      $$('[data-roll]', e.target).forEach(roll); }); }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    items.forEach(function (n) { var r = n.getBoundingClientRect(); if (r.top < innerHeight) n.classList.add('in'); else io.observe(n); });
  }
  function roll(n) { var to = +n.getAttribute('data-roll'), t0 = performance.now(); if (!to) return;
    (function step(now) { var k = Math.min(1, (now - t0) / 900), e = 1 - Math.pow(1 - k, 3); n.textContent = Math.round(to * e); if (k < 1) requestAnimationFrame(step); })(t0); }

  document.addEventListener('click', function (e) {
    var o = e.target.closest('[data-sc-open]');
    if (o) { var w = o.getAttribute('data-sc-open'); if (w === 'reg') regOpen(o.getAttribute('data-ev')); else if (w === 'notes') notesOpen(); else if (w === 'privacy') privacyOpen(); else if (w === 'contact') contactOpen();
      else { var d = document.getElementById(w); if (d && d.showModal) d.showModal(); } }
    var lt = e.target.closest('[data-light]'); if (lt) lightOpen(lt.parentElement, lt.getAttribute('data-light'));
    var sn = e.target.closest('[data-sc-sound]'); if (sn) sound(sn);
    var cl = e.target.closest('dialog.sc-dlg [data-close]'); if (cl) cl.closest('dialog').close();
  });

  function init() { renderMarks(); renderEvents(); renderSchedule(); renderResults(); renderQuote(); renderVol(); renderMedia(); renderReel(); renderDrone(); renderFaq(); art(); refresh(); reveals(); loadEvents(); loadResults(); loadMedia(); }
  /* media: the tiles and the viewer, for the gallery page (gallery.js), which loads this file without init() */
  window.SCUI = { init: init, state: S, toast: toast, refresh: refresh, art: art,
    media: { fromApi: itemFromApi, photoOf: photoOf, videoOf: videoOf, tiles: tiles, waiting: waiting, mediaOf: mediaOf } };
})();
