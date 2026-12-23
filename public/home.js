/* The home page's start (step 19): what the inline script at the end of home.html did before, moved into a file so it
   can be deferred like every other script on the page and run after them, in document order (the shared modules, then
   site.js, data.js, shore.js when the particle water is on, api.js, look.js and ui.js). It starts the page (SCUI.init),
   the particle water when the hero is there and shore.js was drawn (the Particle water switch leaves shore.js out), the
   drift behind the rest of the page with it (step 45: one field at a time), and
   the header's "stuck" look once the page scrolls past 40 px.

   Step 29 adds the top half's working parts:
   - the phone menu: a modal <dialog> (the page behind it inert), opened by the header's menu button, closed by its close
     button, by Escape, or by following one of its links; focus goes into it and comes back to the menu button;
   - one Register at a time on a phone: while the hero is on screen the dock's Register shows; once it has scrolled
     away the bottom bar rises and the dock's Register hides (an IntersectionObserver on the hero, no scroll handler);
   - the current section's link in the dock (aria-current), from an IntersectionObserver on the sections it links to;
   - the hero card's countdown: days, hours, minutes and seconds to the featured event's start, at the venue.
   window.SCHOME.pure holds the parts with no page, for test/home.test.js. */
(function () {
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /* Milliseconds left, as the four wells show them. Nothing left (or a negative) is all zeros. */
  function parts(ms) {
    var s = Math.max(0, Math.floor((ms || 0) / 1000));
    return { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
  }
  /* New York's offset from UTC at an instant, in minutes (-300 in winter, -240 in summer). */
  var NYF;
  function nyOffset(ms) {
    NYF = NYF || new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    var p = {}; NYF.formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = +x.value; });
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60000);
  }
  /* A wall-clock time at the venue ("2026-12-19T16:00") as an instant in milliseconds, or null if it does not read. */
  function venueMs(when) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(when || '');
    if (!m) return null;
    var wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), t = wall - nyOffset(wall) * 60000;
    return wall - nyOffset(t) * 60000;
  }
  window.SCHOME = { pure: { pad: pad, parts: parts, nyOffset: nyOffset, venueMs: venueMs } };
  if (!window.SCUI) return;

  SCUI.init();
  var hero = document.querySelector('.hero'), meter = document.getElementById('meter');
  if (window.SCShore) {
    var sea = hero && SCShore.mount(document.getElementById('sea'), { mode: 1, horizon: .56, sunX: innerWidth > 900 ? .67 : .76, count: 3000000, countPhone: 750000, pointerHost: hero,
      onLost: function () { meter.hidden = true; } });
    if (sea) { if (!sea.ok) meter.hidden = true; else SCShore.meter(sea, meter); }
    /* Behind the rest of the page, once the hero has left the screen (step 45). */
    SCShore.drift({ hero: sea, el: hero });
  }
  var top = document.querySelector('.top');
  function st() { top.classList.toggle('stuck', scrollY > 40); }
  addEventListener('scroll', st, { passive: true });
  st();

  /* The ground of the section at the top edge of the screen, for the fade behind the dock (step 46). */
  if (window.IntersectionObserver) {
    var under = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) top.style.setProperty('--ground', e.target.style.getPropertyValue('--eve') || 'var(--bg)'); });
    }, { rootMargin: '0px 0px -99% 0px' });
    [].forEach.call(document.querySelectorAll('.hero,.lk-eve'), function (s) { under.observe(s); });
  }

  /* The phone menu. */
  var menu = document.getElementById('sc-menu'), mbtn = document.querySelector('.sc-menu-btn');
  if (menu && mbtn && menu.showModal) {
    mbtn.addEventListener('click', function () { menu.showModal(); mbtn.setAttribute('aria-expanded', 'true'); });
    menu.addEventListener('close', function () { mbtn.setAttribute('aria-expanded', 'false'); mbtn.focus({ preventScroll: true }); });
    menu.addEventListener('click', function (e) {
      if (e.target === menu || e.target.closest('[data-sc-menu-close]')) { menu.close(); return; }
      /* A link closes the menu, then the browser follows it. */
      if (e.target.closest('a[href]')) menu.close();
    });
    if (window.matchMedia) matchMedia('(min-width:901px)').addEventListener('change', function (q) { if (q.matches && menu.open) menu.close(); });
  }

  /* One Register at a time: <body data-sc-past> once the hero has scrolled away under the dock. */
  if (hero && window.IntersectionObserver) {
    new IntersectionObserver(function (es) { document.body.toggleAttribute('data-sc-past', !es[es.length - 1].isIntersecting); },
      { rootMargin: '-72px 0px 0px 0px' }).observe(hero);
  }

  /* The current section's link in the dock. */
  var links = [].slice.call(document.querySelectorAll('.sc-dock .sc-nav a[href^="#"]')), seen = {};
  if (links.length && window.IntersectionObserver) {
    var spy = new IntersectionObserver(function (es) {
      es.forEach(function (e) { seen[e.target.id] = e.isIntersecting; });
      var on = null; links.forEach(function (a) { if (!on && seen[a.getAttribute('href').slice(1)]) on = a; });
      links.forEach(function (a) { if (a === on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
    }, { rootMargin: '-40% 0px -55% 0px' });
    links.forEach(function (a) { var s = document.getElementById(a.getAttribute('href').slice(1)); if (s) spy.observe(s); });
  }

  /* The lanes on a phone are one row that slides (step 46): a button the keyboard reaches brings its lane with it, which the
     row's resting places would otherwise undo. Not for a press, whose button must stay under the finger. */
  var lanes = document.querySelector('.lanes');
  if (lanes) lanes.addEventListener('focusin', function (e) {
    var lane = e.target.closest('.lane');
    if (lane && e.target.matches(':focus-visible')) lane.scrollIntoView({ block: 'nearest', inline: 'start' });
  });

  /* The countdown: four split-flap wells (days, hours, minutes, seconds), written each second. A day, an hour or a minute
     that changes turns over (step 46); the seconds only change, and under reduced motion or with Motion off so do the
     rest. No event ahead, or no start time: "–". */
  var count = document.querySelector('[data-sc-count]');
  if (count) {
    var wells = [].slice.call(count.querySelectorAll('.num')), shown = [];
    /* The new number is under three flaps until the last has landed: the old one's lower half, its upper half falling, and
       the new one's lower half coming down over the first. */
    var turn = function (w, was, now) {
      [['f-was', was], ['f-fall', was], ['f-land', now]].forEach(function (x) { var f = document.createElement('i'); f.className = x[0]; f.textContent = x[1]; w.appendChild(f); });
      w.lastChild.addEventListener('animationend', function () { w.textContent = now; });
    };
    var tick = function () {
      var at = venueMs(count.getAttribute('data-sc-when')), v = at == null ? null : parts(at - Date.now());
      var txt = v ? [pad(v.d), pad(v.h), pad(v.m), pad(v.s)] : ['–', '–', '–', '–'];
      wells.forEach(function (w, i) {
        var was = shown[i];
        if (was === txt[i]) return;
        w.textContent = shown[i] = txt[i];
        if (i < 3 && was && was !== '–' && v && !document.hidden && !SCSITE.reduced()) turn(w, was, txt[i]);
      });
      setTimeout(tick, 1000 - Date.now() % 1000 || 1000);
    };
    tick();
  }
})();
