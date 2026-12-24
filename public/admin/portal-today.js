/* Today (#today, step 23): what needs you, the next event and the search, the band of the sky with the next job (step
   48), and the waiting pass emails sent batch by batch from their row (owners), moved here from the overview.

   One call draws it: GET today answers the rows (codes and numbers, lib/admin/today.js says which and in what order),
   the next event and the day; this file words them. The rows are kept by their id: a row the server answers the same
   is the same node, and a row the server no longer answers goes. It reloads on Refresh, every minute while it shows,
   and when the tab is shown again, never while a change is on its way.

   The search: a box at the top of Today on a phone, in the header on a computer (both are here, one shows). What is
   typed stays in the page and in the request (GET search, its words in a header), never in the address or a log. The
   latest search wins: an answer to an earlier one is dropped.

   Step 25 adds a row for an event whose waitlist has people waiting and a spot free (owners and staff), and two things
   to the search: people found by the words of their sign-up's team note (marked Note), and a Waitlist group.

   Step 48: Today follows the sun. On an event's day the band shows the sky at this minute, the sun on its arc, the one
   next job as the screen's Sun (GET today's band, lib/admin/today.js: jobOf) and who is in; on another day the next
   event's own sunset and the days to it.

   Adds to SCPORTAL: openToday, loadToday, stopTodayTimer, clearToday. Takes from SCPORTAL: what portal.js adds, as
   listed below, and sky, edge, picture and sunOn (portal-sky.js). Shares: passRun (replaced here).

   A classic script, after portal.js and before admin.js (admin.html loads them in order). Every call to the server
   goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $all = D.$all, h = D.h, when = D.when, day = D.day, clock = D.clock, dollars = D.dollars, plural = D.plural,
    place = D.place, ask = D.ask;
  var state = P.state, bound = P.bound, setHidden = P.setHidden, setText = P.setText, messageFor = P.messageFor, loading = P.loading,
    loaded = P.loaded, handled = P.handled, failed = P.failed, busy = P.busy, setEmailNotice = P.setEmailNotice,
    setNewCount = P.setNewCount, partHref = P.partHref, REFRESH_MS = P.REFRESH_MS, IDLE_MAX = P.IDLE_MAX,
    resumeText = P.resumeText, limitText = P.limitText, pause = P.pause;

  // ---------------------------------------------------------------- what needs you
  function freshToday() { return { gen: 0, timer: 0, saving: 0, busy: {}, data: null, rows: {}, empty: null, nextSig: null, band: null }; }
  var td = freshToday();

  function far(days) {
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    return days > 1 ? 'In ' + days + ' days' : '';
  }
  function eventLine(e) { return e.name + ' · ' + day(e.event_date); }

  // Each row's words and where it leads: { title, sub, href }. The rows the server sends are already the ones this
  // person may act on, so none says anything they may not see.
  var WORDS = {
    claims: function (r) {
      return { title: plural(r.count, 'result claim', 'result claims') + ' to check', sub: eventLine(r.event), href: partHref(r.event.slug, 'results') };
    },
    messages: function (r) {
      var parts = [];
      if (r.bookings) parts.push(plural(r.bookings, 'booking', 'bookings'));
      if (r.volunteers) parts.push(plural(r.volunteers, 'volunteer', 'volunteers'));
      if (r.claims) parts.push(plural(r.claims, 'result claim', 'result claims'));
      return { title: plural(r.count, 'new message', 'new messages'), sub: parts.join(' · '), href: '#messages/new' };
    },
    // Step 26: handed to you; booking requests no one has answered; the next event's volunteers still Offered.
    mine: function (r) {
      return { title: plural(r.count, 'message', 'messages') + ' handed to you', sub: 'Reply, or mark each one done.', href: '#messages/mine' };
    },
    bookings: function (r) {
      return { title: plural(r.count, 'booking request', 'booking requests') + ' waiting for an answer', sub: 'Still New, with no reply.', href: '#messages/bookings' };
    },
    volunteers: function (r) {
      return { title: plural(r.count, 'volunteer', 'volunteers') + ' to confirm', sub: eventLine(r.event), href: partHref(r.event.slug, 'volunteers') };
    },
    results: function (r) {
      return { title: plural(r.count, 'result', 'results') + ' not published', sub: eventLine(r.event), href: partHref(r.event.slug, 'results') };
    },
    unpaid: function (r) {
      return {
        title: plural(r.count, 'unpaid sign-up', 'unpaid sign-ups') + ' · ' + dollars(r.owed_cents) + ' owed',
        sub: eventLine(r.event), href: '#event/' + r.event.slug + '?show=unpaid'
      };
    },
    // Step 25: "3 people on the waitlist for June Circuit, and a spot is free".
    waitlist: function (r) {
      return {
        title: plural(r.count, 'person', 'people') + ' on the waitlist for ' + r.event.name + ', and '
          + (r.spots > 1 ? r.spots + ' spots are free' : 'a spot is free'),
        sub: day(r.event.event_date) + '. Offer a spot from the Waitlist.', href: partHref(r.event.slug, 'waitlist')
      };
    },
    // Step 40: an open event soon with no flyer on the site.
    flyer: function (r) {
      return { title: 'No flyer yet', sub: eventLine(r.event), href: partHref(r.event.slug, 'photos') };
    },
    payments: function (r) {
      return { title: plural(r.count, 'PayPal payment', 'PayPal payments') + ' to check', sub: 'Refund it if they are owed the money, then mark it dealt with.', href: '#payments' };
    },
    emails: function (r) {
      return { title: plural(r.count, 'email to entrants', 'emails to entrants') + ' not finished', sub: 'Continue or stop each one.', href: '#email/unfinished' };
    },
    uploads: function (r) {
      return { title: plural(r.count, 'upload', 'uploads') + ' not finished', sub: 'Started more than a day ago and never finished.', href: '#media/unfinished' };
    },
    draft: function (r) {
      var who = r.by_you ? 'you' : r.by || 'someone';
      return { title: 'Changes to the site not published', sub: 'Saved by ' + who + (r.at ? ' ' + when(r.at) : '') + '. Publish or discard them in Editor Mode.', href: '#editor' };
    }
  };

  // Step 32: the row's count in a pill at its start, as drawn: coral for new messages, gold for result claims, outlined
  // for the rest. The row's own words say what the number counts, so the pill is hidden from screen readers. A row with
  // no count (a day that has passed, no flyer yet, changes not published) shows its place's icon in the outlined pill instead.
  var PILL_ICON = { mark_past: 'M3.5 5.5h17v15h-17zM3.5 10h17M8 3v4.5M16 3v4.5', draft: 'M4 20h4.5L19.5 9 15 4.5 4 15.5zM12.5 7l4.5 4.5', flyer: 'M5.5 3.5h13v17h-13zM8.5 7.5h7v5h-7zM8.5 16h7' };
  function pill(r) {
    var tone = r.kind === 'messages' ? ' lk-coral' : r.kind === 'claims' ? ' lk-gold' : '';
    if (typeof r.count === 'number') return h('span', { class: 'lk-tally' + tone, 'aria-hidden': 'true', text: String(r.count) });
    var el = h('span', { class: 'lk-tally', 'aria-hidden': 'true' });
    var path = PILL_ICON[r.kind] || PILL_ICON.draft;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'ic');
    svg.setAttribute('focusable', 'false');
    var pa = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    pa.setAttribute('d', path);
    svg.appendChild(pa);
    el.appendChild(svg);
    return el;
  }

  function needItem(r) {
    var li = h('li', { class: 'need k-' + r.kind, 'data-need': r.id, 'aria-busy': td.busy[r.id] ? 'true' : null });
    if (r.kind === 'passes') {
      li.appendChild(h('div', { 'data-bind': 'passes' }));
      return li;
    }
    if (r.kind === 'mark_past') {
      var e = r.event;
      li.appendChild(h('div', { class: 'need-in lk-row' }, [
        pill(r),
        h('span', { class: 'need-txt' }, [
          h('b', { class: 'need-t', text: e.name + ': its day has passed' }),
          h('span', { class: 'need-s', text: day(e.event_date) + '. Mark it past to move it to the past events.' })
        ]),
        h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Mark it past', 'aria-label': 'Mark it past: ' + e.name, disabled: !!td.busy[r.id],
          onclick: function (x) { markPast(r, x.currentTarget); } })
      ]));
      return li;
    }
    var w = (WORDS[r.kind] || function () { return null; })(r);
    if (!w) return li;
    li.appendChild(h('a', { class: 'need-in lk-row', href: w.href }, [
      pill(r),
      h('span', { class: 'need-txt' }, [h('b', { class: 'need-t', text: w.title }), w.sub ? h('span', { class: 'need-s', text: w.sub }) : null]),
      h('span', { class: 'need-go lk-row-go', 'aria-hidden': 'true', text: '›' })
    ]));
    return li;
  }

  // Owners: an open or closed event whose day has gone becomes past, from its row.
  function markPast(r, btn) {
    td.saving++;
    td.busy[r.id] = true;
    busy(btn, true);
    A.updateEvent(r.event.slug, r.event.updated_at, { status: 'past' }).then(function (res) {
      td.saving--;
      delete td.busy[r.id];
      busy(btn, false);
      if (state.screen !== 'today') return;
      if (res.ok) state.note = r.event.name + ' is now past.';
      else if (handled(res)) return;
      else state.note = messageFor(res);
      loadToday(true);
    });
  }

  // Step 32: a number in a well, its label under it (the dt follows the dd on screen; a screen reader reads label first).
  function stat(label, value, small) {
    return h('div', { class: 'lk-well lk-stat' }, [h('dt', { text: label }), h('dd', null, [String(value), small ? h('small', { text: small }) : null])]);
  }
  var fmtToday = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/New_York' });
  function drawNext(d) {
    var box = bound('next')[0], e = d.next, owner = !!(state.me && state.me.role === 'owner');
    var unread = (d.unchecked || []).indexOf('events') >= 0;
    var sig = JSON.stringify(e) + '|' + owner + '|' + unread;
    if (!box || (td.nextSig === sig && box.firstChild)) return;
    td.nextSig = sig;
    box.textContent = '';
    if (!e) {
      if (unread) return; // could not be read: the line at the bottom says so
      box.appendChild(h('div', { class: 'next-none lk-panel' }, [
        h('p', { text: 'No event coming up.' + (owner ? ' The next one shows here, with its sign-ups and its crew.' : ' It shows here once an owner opens one.') }),
        // With no event there is no Check-in: New event is the screen's one Sun (owners).
        owner ? h('p', { class: 'next-new' }, [h('a', { class: 'lk-btn lk-sun lk-40', href: '#new-event', text: 'New event' })]) : null
      ]));
      return;
    }
    box.appendChild(h('article', { class: 'next-ev lk-raised st-' + e.status }, [
      h('div', { class: 'next-h' }, [
        D.dateTile(e.event_date),
        h('div', { class: 'next-name' }, [
          h('h3', { text: e.name }),
          h('p', { class: 'ev-when' }, [[day(e.event_date), clock(e.start_time), e.venue || e.city].filter(Boolean).join(' · '), far(e.days) ? ' · ' : '', h('span', { class: 'far', text: far(e.days) })])
        ])
      ]),
      h('dl', { class: 'next-nums' }, [
        stat('Going', e.going),
        e.capacity == null ? stat('Spots left', 'No limit') : stat('Spots left', e.spots_left, 'of ' + e.capacity),
        // Step 37: the crew spots with a confirmed volunteer, of how many the site's roles offer; without both numbers,
        // the volunteers who offered, as before.
        e.crew ? stat('Crew', e.crew.confirmed, 'of ' + e.crew.needed) : stat('Volunteers', e.volunteers)
      ]),
      h('div', { class: 'next-acts' }, [
        // Check-in opens the event's door screen (step 24), its find box ready. From step 48 the Sun is the band's next job.
        h('a', { class: 'lk-btn lk-ledge lk-48', href: '#event/' + e.slug + '/door', text: 'Check-in' }),
        h('a', { class: 'lk-btn lk-clear lk-48', href: '#event/' + e.slug, text: 'Sign-ups' })
      ])
    ]));
  }

  // ---------------------------------------------------------------- the band (step 48)
  // Each job's words, its icon and where it opens. on: whether the event it is about is today's own; on another day its
  // name comes first. The count is what the server sends with the job.
  function names(e, on, words) { return on ? words : e.name + ': ' + words.charAt(0).toLowerCase() + words.slice(1); }
  var RESULTS_AT = '/results?at=';
  var JOB = {
    doors: { title: 'Get the door list ready', icon: 'M9 4.5h6v3H9zM8 6H5.5v14.5h13V6H16M8.5 12h7M8.5 16h7',
      small: function (j) { return j.count ? j.count + ' not paid' : 'Everyone has paid'; }, href: function (j) { return '?show=' + (j.count ? 'unpaid' : 'all'); } },
    check_in: { title: 'Check people in', icon: 'M13.5 4h5v16h-5M4 12h10M10.5 8.5 14 12l-3.5 3.5',
      small: function (j) { return j.count ? j.count + ' still to come' : 'Everyone is in'; }, href: function () { return '/door'; } },
    results: { title: 'Enter results', icon: 'M12 6.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 10v3.5l2 1.5M10 3.5h4',
      small: function (j) { return plural(j.count, 'challenge has', 'challenges have') + ' no results yet'; }, href: function () { return '/results'; } },
    ties: { title: 'Check the ties', icon: 'M5 9.5h14M5 14.5h14',
      small: function (j) { return j.count + ' level for a prize place, in ' + ((window.SCRULES.CHALLENGES[j.challenge] || {}).name || 'a challenge'); }, href: function () { return RESULTS_AT + 'ties'; } },
    publish: { title: 'Put the results on the site', icon: 'M12 19V6M6.5 11.5 12 6l5.5 5.5M5 21h14',
      small: function (j) { return plural(j.count, 'result is', 'results are') + ' in'; }, href: function () { return RESULTS_AT + 'publish'; } },
    email: { title: 'Send everyone the results', icon: 'M3.5 6h17v12.5h-17zM4 6.5l8 6.5 8-6.5',
      small: function (j) { return plural(j.count, 'person', 'people') + ' to email'; }, href: function () { return '?do=email'; } }
  };
  function icon(path) {
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), pa = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    pa.setAttribute('d', path);
    svg.appendChild(pa);
    return svg;
  }
  // The one Sun button, and under it a quieter way on for a job that can be left as it is.
  function drawJob(box, j, on) {
    var k = j && JOB[j.kind];
    box.textContent = '';
    box.hidden = !k;
    if (!k) return;
    var at = '#event/' + j.event.slug;
    box.appendChild(h('a', { class: 'lk-btn lk-sun lk-job', href: at + k.href(j) }, [icon(k.icon), h('span', null, [h('b', { text: k.title }), h('small', { text: names(j.event, on, k.small(j)) })])]));
    if (j.also) box.appendChild(h('p', null, [h('a', { class: 'lk-link', href: at + JOB[j.also].href(j), text: JOB[j.also].title })]));
  }
  // Who is in, of those going, as a number and a dot a person (over 60 a bar); what was taken today (owners); the waivers.
  var DOTS_MAX = 60;
  function drawIn(box, e) {
    var dots;
    box.textContent = '';
    if (e.going > DOTS_MAX) {
      dots = h('span', { class: 'lk-bar', 'aria-hidden': 'true' }, [h('i')]);
      dots.firstChild.style.width = Math.round(100 * e.in / e.going) + '%';
    } else {
      dots = h('span', { class: 'lk-dots', 'aria-hidden': 'true' });
      for (var i = 0; i < e.going; i++) dots.appendChild(h('i', { class: i < e.in ? 'lk-on' : null }));
    }
    box.appendChild(h('div', { class: 'lk-raised lk-stat band-in' }, [D.num(String(e.in), 'band-in:' + e.slug), h('span', { text: 'in, of ' + e.going + ' going' }), dots]));
    if (e.taken_cents != null) box.appendChild(h('div', { class: 'lk-well lk-stat' }, [D.num(dollars(e.taken_cents).replace(/\.00$/, ''), 'band-taken:' + e.slug), h('span', { text: 'taken today' })]));
    box.appendChild(h('div', { class: 'lk-well lk-stat' }, [D.num(String(e.unsigned), 'band-waivers:' + e.slug), h('span', { text: e.unsigned === 1 ? 'waiver to sign' : 'waivers to sign' })]));
  }

  function minuteNow() { return Math.min(1439, td.data.now + Math.floor((Date.now() - td.got) / 60000)); }
  function hhmm(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }
  function marksOf(e) {
    return [[e.doors, 'Doors'], [e.start, 'Start']].map(function (m) { return { at: window.SCSUN.minutesOf(m[0]), name: m[1] }; }).filter(function (m) { return m.at != null; });
  }

  // The band is built once for a kind of day and then filled in place, so the minute's redraw moves no focus.
  function drawBand() {
    var box = bound('band')[0], d = td.data;
    if (!box || !d || d.now == null) return;
    var band = d.band || {}, next = d.next, here = band.event, unread = (d.unchecked || []).length > 0, e = here;
    // The event day's own read failed: the sky without its numbers and its job.
    if (!e && next && next.days === 0) e = { slug: next.slug, name: next.name, event_date: next.event_date, city: next.city, start: String(next.start_time || '').slice(0, 5), sunset: next.sunset_time };
    var kind = e ? 'day' : next ? 'ahead' : 'none', b = td.band;
    if (!b || b.kind !== kind || !box.firstChild) {
      b = td.band = { kind: kind, sky: h('div', { class: kind === 'ahead' ? 'band-next lk-raised' : 'lk-sky' }), job: h('div', { class: 'band-do' }), nums: h('div', { class: 'band-nums' }), sig: {} };
      box.textContent = '';
      box.className = 'band band-' + kind;
      [b.sky, b.job, b.nums].forEach(function (el) { box.appendChild(el); });
      if (window.ResizeObserver && kind !== 'ahead') new ResizeObserver(function () { if (td.band === b && td.data && b.sky.clientWidth !== b.wide) paint(); }).observe(b.sky);
    }
    function once(name, value, draw) {
      var sig = JSON.stringify(value) + document.documentElement.getAttribute('data-portal-set');
      if (b.sig[name] === sig) return;
      b.sig[name] = sig;
      draw();
    }
    // Where today's own sunset is: the event's place, or the first place known.
    var at = e ? { event_date: e.event_date, city: e.city, sunset_time: e.sunset } : { event_date: d.today };
    var sun = P.sunOn(at), now = minuteNow();
    function paint() { b.wide = b.sky.clientWidth; P.sky(b.sky, { now: minuteNow(), sun: sun, marks: e ? marksOf(e) : [] }); }
    if (kind === 'ahead') {
      once('sky', [next.slug, next.name, next.event_date, next.sunset_time, next.days, next.city, now], function () {
        var pic = h('canvas', { width: '960', height: '256', 'aria-hidden': 'true' }), strip = h('i', { class: 'lk-sky-edge', 'aria-hidden': 'true' });
        b.sky.textContent = '';
        b.sky.appendChild(h('div', { class: 'lk-media' }, [pic, strip]));
        b.sky.appendChild(h('div', { class: 'band-w' }, [
          h('p', { class: 'lk-num', text: far(next.days) }),
          h('h2', { text: next.name }),
          h('p', { class: 'ev-when', text: day(next.event_date) + ' · sunset ' + clock(hhmm(P.sunOn(next).set)) })
        ]));
        P.picture(pic, next, next.days);
        P.edge(strip, now, sun);
      });
    } else {
      once('sky', [e, now, unread], function () {
        var marks = e ? marksOf(e).concat({ at: sun.set, name: 'Sunset' }) : [{ at: sun.set, name: 'Sunset' }];
        b.sky.textContent = '';
        b.sky.appendChild(h('div', { class: 'lk-sky-w' }, [
          h('p', { class: 'lk-sky-t', text: clock(hhmm(now)) }),
          h('h2', { text: e ? e.name : unread ? 'Today' : 'Nothing planned yet' }),
          h('p', { class: 'sr', text: marks.map(function (m) { return m.name + ' ' + clock(hhmm(m.at)); }).join(', ') + '.' })
        ]));
        paint();
      });
    }
    once('job', [band.job, !!here], function () { drawJob(b.job, band.job, !!(here && band.job && band.job.event.slug === here.slug)); });
    once('nums', here || null, function () { b.nums.hidden = !here; if (here) drawIn(b.nums, here); else b.nums.textContent = ''; });
    box.hidden = false;
  }

  function drawToday() {
    drawBand();
    var d = td.data, box = bound('needs')[0];
    if (!d || !box) return;
    var role = state.me ? state.me.role : '', want = [], rows = {};
    var passRow = null;
    (d.rows || []).forEach(function (r) {
      var sig = JSON.stringify(r) + '|' + role + (td.busy[r.id] ? '|b' : '');
      var had = td.rows[r.id], el = had && had.sig === sig ? had.el : needItem(r);
      rows[r.id] = { sig: sig, el: el };
      want.push(el);
      if (r.kind === 'passes') passRow = r;
    });
    var unchecked = (d.unchecked || []).length > 0;
    if (!want.length && !unchecked) want.push(td.empty || (td.empty = h('li', { class: 'need-none' }, [h('span', { class: 'lk-tally lk-ok', 'aria-hidden': 'true', text: '✓' }), h('span', { text: 'Nothing needs you right now.' })])));
    td.rows = rows;
    place(box, want);
    state.passes = passRow ? { waiting: passRow.count, test_addresses: passRow.test_addresses, undeliverable: passRow.undeliverable } : null;
    drawPasses();
    drawNext(d);
    setHidden('unchecked', !unchecked);
    // Step 32: the day beside the title, as it is at the venue ("Thu, Jan 10").
    setText('td-date', fmtToday.format(new Date()));
  }

  // manual: Refresh, the first load and after a change, which say "Loading…" and report a failure on the status line.
  // Its promise settles once Today is drawn (admin.js then fetches the other screens' files while idle).
  function loadToday(manual) {
    var gen = ++td.gen;
    if (manual) loading();
    return A.today().then(function (res) {
      if (gen !== td.gen || state.screen !== 'today' || !state.me) return;
      if (!res.ok || !res.data) {
        if (handled(res)) return;
        if (manual || !td.data) failed(res);
        return;
      }
      if (manual) loaded();
      var d = res.data;
      if (d.new_messages != null) setNewCount(d.new_messages);
      if (typeof d.email_on === 'boolean') setEmailNotice(d.email_on);
      td.data = d;
      td.got = Date.now();
      drawToday();
    });
  }

  function sending() { return !!(passRun && passRun.state === 'sending'); }
  function autoRefresh() {
    if (state.screen !== 'today' || document.hidden) return;
    drawBand(); // the sun moves by the clock, with or without an answer
    if (td.saving || sending()) return;
    loadToday(false);
  }
  function stopTodayTimer() { clearInterval(td.timer); td.timer = 0; }
  function openToday() {
    stopTodayTimer();
    td.timer = setInterval(autoRefresh, REFRESH_MS);
    if (td.data) drawToday();
    return loadToday(true);
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.me && state.screen === 'today' && !td.saving && !sending()) loadToday(false);
  });

  // ---------------------------------------------------------------- the search
  var sr = { seq: 0, timer: 0, q: '' };
  var PAY = { paid: 'Paid', comp: 'Comp', free: 'Free', unpaid: 'Unpaid', refunded: 'Refunded' };
  var KIND = { contact: 'Message', booking: 'Booking', volunteer: 'Volunteer', privacy: 'Privacy note', claim: 'Result claim' };
  var STATUS = { draft: 'Draft', open: 'Open', closed: 'Closed', past: 'Past' };
  var WAIT = { waiting: ['Waiting', 'wl-waiting'], offered: ['Spot offered', 'wl-offered'], signed_up: ['Signed up', 'wl-signed'] };

  function hit(href, kids) { return h('li', null, [h('a', { class: 'hit lk-row lk-go', href: href }, kids)]); }
  function personHit(p) {
    return hit(p.open || '#events', [
      h('b', { class: 'hit-t', text: p.name }),
      p.event ? h('span', { class: 'hit-s', text: eventLine(p.event) }) : null,
      h('span', { class: 'hit-tags' }, [
        p.pass_code ? h('code', { text: p.pass_code }) : null,
        h('span', { class: 'lk-tag lk-24', text: PAY[p.payment_status] || p.payment_status }),
        h('span', { class: 'lk-tag lk-24', text: p.checked_in ? '✓ Checked in' : 'Not checked in' }),
        p.has_note ? h('span', { class: 'lk-tag lk-24', text: 'Note' }) : null
      ])
    ]);
  }
  // Step 25: someone on an event's waitlist, opening its Waitlist part.
  function waitHit(w) {
    var st = WAIT[w.state] || [w.state, ''];
    return hit(w.open || '#events', [
      h('b', { class: 'hit-t', text: w.name }),
      w.event ? h('span', { class: 'hit-s', text: eventLine(w.event) }) : null,
      h('span', { class: 'hit-tags' }, [h('span', { class: 'lk-tag lk-24', text: st[0] })])
    ]);
  }
  function messageHit(m) {
    return hit(m.open, [
      h('b', { class: 'hit-t', text: m.name || '(no name)' }),
      h('span', { class: 'hit-s', text: [KIND[m.kind] || m.kind, when(m.received_at), m.event_name].filter(Boolean).join(' · ') }),
      m.line ? h('span', { class: 'hit-line', text: m.line }) : null
    ]);
  }
  function eventHit(e) {
    return hit(e.open, [h('b', { class: 'hit-t', text: e.name }), h('span', { class: 'hit-s', text: day(e.event_date) + ' · ' + (STATUS[e.status] || e.status) })]);
  }
  function group(title, g, draw) {
    if (!g || !g.total) return null;
    return h('section', { class: 'hits' }, [
      h('h3', { text: title }),
      h('ul', { class: 'lk-rows' }, g.items.map(draw)),
      g.more ? h('p', { class: 'hint', text: g.more + ' more. Type more of it to narrow the search.' }) : null
    ]);
  }

  function drawFound(res) {
    var box = bound('found')[0];
    if (!box) return;
    box.textContent = '';
    box.hidden = false;
    if (!res.ok || !res.data) {
      if (handled(res)) return;
      var notReady = A.errorOf(res).code === 'search_not_ready';
      box.appendChild(h('p', { class: notReady ? 'hint lk-said' : 'msg-err', text: notReady ? 'Search isn\'t ready yet.' : messageFor(res) }));
      return;
    }
    var d = res.data;
    box.appendChild(h('h2', { class: 'sr', text: 'Search results' }));
    var wl = d.waitlist || { total: 0 };
    if (!d.people.total && !d.messages.total && !d.events.total && !wl.total) {
      box.appendChild(h('p', { class: 'hint lk-said', text: 'Nothing found. Check the spelling, or try the last four characters of a pass code.' }));
      return;
    }
    [group('People', d.people, personHit), group('Waitlist', wl, waitHit), group('Messages', d.messages, messageHit), group('Events', d.events, eventHit)]
      .forEach(function (el) { if (el) box.appendChild(el); });
  }

  // again: search even if these words are the ones shown (Enter).
  function runSearch(value, again) {
    var q = String(value || '').replace(/\s+/g, ' ').trim(), box = bound('found')[0];
    if (!box || !state.me) return;
    if (q.length < 2) {
      sr.seq++;
      sr.q = '';
      box.textContent = '';
      box.hidden = true;
      box.removeAttribute('aria-busy');
      return;
    }
    if (q === sr.q && !again) return;
    sr.q = q;
    var mine = ++sr.seq;
    box.hidden = false;
    box.setAttribute('aria-busy', 'true');
    if (!box.firstChild) box.appendChild(h('p', { class: 'hint', text: 'Searching…' }));
    A.search(q).then(function (res) {
      if (mine !== sr.seq || !state.me) return;
      box.removeAttribute('aria-busy');
      drawFound(res);
    });
  }

  function onFind(e) {
    var input = e.target, v = input.value;
    $all('[data-find]').forEach(function (i) { if (i !== input) i.value = v; });
    // The header's box (a computer): its results show on Today.
    if (input.id === 'find-top' && state.screen !== 'today' && v.trim().length >= 2) location.hash = '#today';
    clearTimeout(sr.timer);
    sr.timer = setTimeout(function () { runSearch(v); }, 250);
  }
  $all('[data-form="find"]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = f.querySelector('[data-find]');
      clearTimeout(sr.timer);
      if (input.id === 'find-top' && state.screen !== 'today') location.hash = '#today';
      runSearch(input.value, true);
    });
  });
  $all('[data-find]').forEach(function (i) { i.addEventListener('input', onFind); });

  // Sign-out: nothing typed or found is left on the page.
  function clearToday() {
    stopTodayTimer();
    td = freshToday();
    sr.seq++;
    clearTimeout(sr.timer);
    sr.q = '';
    $all('[data-find]').forEach(function (i) { i.value = ''; });
    ['needs', 'next', 'found', 'band'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; el.removeAttribute('aria-busy'); }); });
    ['found', 'band', 'unchecked'].forEach(function (n) { setHidden(n, true); });
  }

  // ---------------------------------------------------------------- the waiting pass emails (owners)
  // Sent a few at a time while the page is open, the same sign-ups the script sends: listed events that have not taken
  // place, real addresses only. A pause (a limit, a lost connection) keeps the run's place, and Continue goes on.
  var passRun;
  P.watch('passRun', function (v) { passRun = v; });
  P.share('passRun', null);

  function drawPasses() {
    var box = bound('passes')[0], p = state.passes, run = passRun;
    if (!box) return;
    box.textContent = '';
    if (!state.me || state.me.role !== 'owner' || !p) return;
    var kids = [];
    if (run) {
      var tried = run.sent + run.failed + run.notSent, total = Math.max(run.total, tried + run.left);
      var head = run.state === 'sending' ? 'Sending the waiting passes: ' + run.sent + ' of ' + total + ' sent.'
        : run.state === 'done' ? 'Done: ' + run.sent + ' of ' + total + ' sent.'
        : 'Paused: ' + run.sent + ' of ' + total + ' sent.';
      kids.push(h('p', null, [h('b', { text: head })]));
      kids.push(h('progress', { max: String(total || 1), value: String(tried), 'aria-label': 'Pass emails tried so far' }));
      var more = [];
      if (run.failed) more.push(run.failed + ' failed');
      if (run.notSent) more.push(run.notSent + ' not sent');
      if (more.length) kids.push(h('p', { class: 'hint', text: more.join(' · ') + '. Email, under More, says why.' }));
      if (run.state === 'quota') {
        kids.push(h('p', { class: 'warn-box', text: 'Paused: ' + limitText(run.quota) + '. ' + (run.resumeAt
          ? 'Sending can go on after ' + resumeText(run.resumeAt) + '.'
          : 'The monthly limit has no set time to start again: check the Resend dashboard.') }));
      }
      if (run.state === 'error' && run.error) kids.push(h('p', { class: 'msg-err', role: 'alert', text: run.error }));
    } else {
      kids.push(h('p', null, [h('b', { class: 'need-t', text: plural(p.waiting, 'pass email', 'pass emails') + ' waiting' })]));
      kids.push(h('p', { class: 'need-s', text: 'Sign-ups on events still to come whose pass has not gone, such as those made while email was off.' }));
      if (p.test_addresses) kids.push(h('p', { class: 'hint', text: plural(p.test_addresses, 'more is a test address', 'more are test addresses') + ', never sent.' }));
      if (p.undeliverable) kids.push(h('p', { class: 'hint', text: p.undeliverable + ' could not be delivered.' }));
    }
    if ((!run || run.state !== 'sending') && p.waiting) {
      var resume = run && (run.state === 'quota' || run.state === 'error');
      kids.push(h('div', { class: 'row' }, [h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: resume ? 'Continue' : 'Send the waiting pass emails', onclick: startPasses })]));
      if (!resume) kids.push(h('p', { class: 'hint', text: 'They go out a few at a time while this page is open. Test addresses are never sent to.' }));
    }
    box.appendChild(h('div', { class: 'need-in lk-row passes-in', 'aria-live': 'polite' }, kids));
  }

  function startPasses() {
    var p = state.passes;
    if (!p || sending()) return;
    if (passRun && (passRun.state === 'quota' || passRun.state === 'error')) {
      passRun.state = 'sending';
      passRun.error = null;
      passRun.idle = 0;
      drawPasses();
      return passStep(passRun);
    }
    ask({ title: 'Email ' + plural(p.waiting, 'waiting pass', 'waiting passes') + ' now?', text: 'They go out a few at a time while this page is open.',
      yes: 'Email now', from: this }, function () {
      P.share('passRun', { state: 'sending', total: p.waiting, left: p.waiting, sent: 0, failed: 0, notSent: 0, after: null, error: null, quota: null, resumeAt: null, idle: 0 });
      drawPasses();
      passStep(passRun);
    });
  }

  function redrawPasses() { if (state.screen === 'today') drawPasses(); }

  function passStep(run) {
    A.sendPasses(null, run.after).then(function (res) {
      if (passRun !== run || !state.me) return;
      if (!res.ok || !res.data) {
        run.state = 'error';
        run.error = handled(res) ? '' : res.status === 0
          ? 'The portal could not be reached, so the last batch may or may not have gone. No pass goes twice: press Continue to go on.'
          : messageFor(res);
        return redrawPasses();
      }
      var d = res.data, b = d.batch;
      run.sent += b.sent;
      run.failed += b.failed;
      run.notSent += b.not_sent;
      run.after = d.after;
      run.left = d.left;
      if (d.pass_emails) state.passes = d.pass_emails;
      if (b.quota) { run.state = 'quota'; run.quota = b.quota; run.resumeAt = b.resume_at; }
      else if (!d.left) run.state = 'done';
      else {
        var wait = b.wait_ms || 0;
        if (!b.taken) {
          if (++run.idle > IDLE_MAX) {
            run.state = 'error';
            run.error = 'Another tab or phone seems to be sending these. Press Continue to look again.';
            return redrawPasses();
          }
          wait = Math.max(wait, 3000);
        } else run.idle = 0;
        redrawPasses();
        pause(wait).then(function () { if (passRun === run && run.state === 'sending') passStep(run); });
        return;
      }
      redrawPasses();
    });
  }

  P.add({ openToday: openToday, loadToday: loadToday, stopTodayTimer: stopTodayTimer, clearToday: clearToday });
})();
