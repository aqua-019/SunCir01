/* The home page's start (step 19): what the inline script at the end of home.html did before, moved into a file so it
   can be deferred like every other script on the page and run after them, in document order (the shared modules, then
   site.js, data.js, shore.js when the particle water is on, api.js and ui.js). It starts the page (SCUI.init), the
   particle water when the hero is there and shore.js was drawn (the Particle water switch leaves shore.js out), and
   the header's "stuck" look once the page scrolls past 40 px. */
(function () {
  SCUI.init();
  var hero = document.querySelector('.hero'), meter = document.getElementById('meter'), paint;
  if (hero && window.SCShore) {
    var sea = SCShore.mount(document.getElementById('sea'), { mode: 1, horizon: .56, sunX: .76, count: 3000000, countPhone: 750000, pointerHost: hero,
      onStats: function () { if (paint) paint(); }, onLost: function () { meter.hidden = true; } });
    if (!sea.ok) meter.hidden = true; else paint = SCShore.meter(sea, meter);
  }
  var top = document.querySelector('.top');
  function st() { top.classList.toggle('stuck', scrollY > 40); }
  addEventListener('scroll', st, { passive: true });
  st();
})();
