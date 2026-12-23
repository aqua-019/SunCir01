/* The 0.6 look's kit, the part CSS cannot do (step 28): window.SCLOOK. Loaded deferred on /, /gallery, /pay and /admin,
   after public/look.css. It finds the kit's parts in the page once, and again whenever a page calls SCLOOK.init(root)
   on markup it has drawn:
   - a glass segmented row (.lk-seg) gets one chip that slides to the chosen segment (aria-selected, aria-pressed,
     aria-current, or a checked radio inside); without this file the chosen segment carries its own chip, so nothing
     is lost. A row that may take a second line (lk-wrap, lk-long, step 44) keeps that chip: a slide is one line's;
   - a box whose row of links scrolls sideways (.lk-fade, step 44) keeps the current one in view and says at which edge
     there is more (lk-more-start, lk-more-end);
   - a press (step 47): one listener for the page puts lk-down on the control under the finger, the pointer or the key
     while it is down, with the point touched (--x, --y); look.css does the rest;
   - a number that changes rolls its digits: SCLOOK.roll(el, text, name);
   - a change of place: SCLOOK.change(kind, update), with the browser's own view transitions;
   - a hold: SCLOOK.hold(button, done, asked). What moves money by hand takes 0.9 seconds of pressing, the fill crossing
     the button; let go early and nothing happens. A click that nobody held (a screen reader's) calls asked instead;
   - a slider (.lk-slider) keeps its tide fill (--lk-v) with its value;
   - slide to confirm (.lk-confirm): dragging the knob past 90% of the track confirms; Enter or Space on the knob
     confirms; a click only nudges the knob, to show it slides. Confirming fires "lk-confirm" on the track and says
     its data-lk-done words (or "Confirmed") in the track's live region.
   Nothing here animates by itself: the springs are CSS, so reduced motion and Motion off stop them there.
   The pure parts (SCLOOK.pure) take numbers and answer numbers; test/look.test.js runs them. */
(function () {
  'use strict';

  var CONFIRM_AT = 0.9;
  var NUDGE = 0.12;

  /** The sliding chip's place inside its row: { x, w } in px, from the row's box and the chosen segment's box. */
  function indicator(row, chosen) {
    if (!row || !chosen || !(chosen.width > 0)) return null;
    return { x: Math.round((chosen.left - row.left) * 100) / 100, w: Math.round(chosen.width * 100) / 100 };
  }
  /** How far the knob has gone, 0 to 1, from a drag of dx px along a track the knob can travel `travel` px of. */
  function progress(dx, travel) {
    if (!(travel > 0)) return 0;
    var p = dx / travel;
    return p < 0 ? 0 : p > 1 ? 1 : p;
  }
  /** Whether a drag that ends at p confirms: past 90%. */
  function confirms(p) { return p >= CONFIRM_AT; }
  /** A slider's fill, as a share in percent, from its value, min and max. */
  function share(value, min, max) {
    var lo = Number(min), hi = Number(max), v = Number(value);
    if (!(hi > lo) || !isFinite(v)) return 0;
    var s = (v - lo) / (hi - lo) * 100;
    return Math.round((s < 0 ? 0 : s > 100 ? 100 : s) * 100) / 100;
  }

  // ---------------------------------------------------------------- segmented rows
  function chosenOf(row) {
    var kids = row.children;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k.classList.contains('lk-seg-i')) continue;
      if (k.getAttribute('aria-selected') === 'true' || k.getAttribute('aria-pressed') === 'true') return k;
      var cur = k.getAttribute('aria-current');
      if (cur && cur !== 'false') return k;
      var input = k.querySelector && k.querySelector('input:checked');
      if (input) return k;
    }
    return null;
  }
  /** Whether nothing should move: the visitor's own setting, or the site's Motion switch off. */
  function still() {
    return document.documentElement.getAttribute('data-motion') === 'off' || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  // Step 47: the chip stretches over both places, .86 as tall, and settles in the new one, all on one spring. A row that
  // is drawn afresh as its choice changes (the board's challenges) goes on from where the row of the same name stood.
  var stood = {};
  function slide(row, chip, from, to) {
    if (!chip.animate || still()) return;
    var x = Math.min(from.x, to.x), css = getComputedStyle(row), at = function (o) { return { transform: 'translateX(' + o.x + 'px)', width: o.w + 'px' }; };
    var mid = { transform: 'translateX(' + x + 'px) scaleY(.86)', width: Math.max(from.x + from.w, to.x + to.w) - x + 'px', offset: 0.4 };
    try { chip.animate([at(from), mid, at(to)], { duration: 2 * parseFloat(css.getPropertyValue('--spring-t')), easing: css.getPropertyValue('--spring').trim() }); } catch (e) { /* no springs in this browser: it is there at once */ }
  }
  function place(row) {
    var chip = row.querySelector(':scope > .lk-seg-i');
    var chosen = chosenOf(row);
    var at = chosen && indicator(row.getBoundingClientRect(), chosen.getBoundingClientRect());
    if (!chip) return;
    if (!at) { chip.hidden = true; return; }
    chip.hidden = false;
    // The row's own left padding is part of the measure: the chip is placed from the row's left edge.
    row.style.setProperty('--lk-x', at.x + 'px');
    row.style.setProperty('--lk-w', at.w + 'px');
    var name = row.getAttribute('aria-label'), was = row.__lkAt || (name && stood[name]), now = Date.now();
    if (was && (row.__lkAt ? was.el !== chosen : now - was.t < 600 && was.x !== at.x)) slide(row, chip, was, at);
    row.__lkAt = { el: chosen, x: at.x, w: at.w, t: now };
    if (name) stood[name] = row.__lkAt;
  }
  function seg(row) {
    if (row.classList.contains('lk-wrap') || row.classList.contains('lk-long')) return;
    if (row.hasAttribute('data-lk-slide')) { place(row); return; }
    var chip = document.createElement('span');
    chip.className = 'lk-seg-i';
    chip.setAttribute('aria-hidden', 'true');
    row.insertBefore(chip, row.firstChild);
    row.setAttribute('data-lk-slide', '');
    place(row);
    row.addEventListener('change', function () { place(row); });
    row.addEventListener('click', function () { setTimeout(function () { place(row); }, 0); });
    if (window.MutationObserver) {
      new MutationObserver(function () { place(row); })
        .observe(row, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-pressed', 'aria-current', 'checked'] });
    }
    if (window.ResizeObserver) new ResizeObserver(function () { place(row); }).observe(row);
    // A font that comes late moves the segments and not the row (step 44).
    if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(function () { place(row); });
  }

  // ---------------------------------------------------------------- a row that scrolls sideways in its box (step 44)
  /** Which edges of a box have more beyond them: { start, end }. */
  function more(scrolled, inner, outer) {
    var hidden = inner - outer;
    return { start: hidden > 1 && scrolled > 1, end: hidden > 1 && scrolled < hidden - 1 };
  }
  function edges(box) {
    var m = more(box.scrollLeft, box.scrollWidth, box.clientWidth);
    box.classList.toggle('lk-more-start', m.start);
    box.classList.toggle('lk-more-end', m.end);
  }
  /** The current link in view, centred where it can be: a page calls it when it has marked another one current. */
  function inView(box) {
    var cur = box.querySelector('[aria-current]:not([aria-current="false"])');
    if (cur && box.scrollWidth > box.clientWidth + 1) {
      var c = cur.getBoundingClientRect(), b = box.getBoundingClientRect();
      var want = box.scrollLeft + (c.left - b.left) - (box.clientWidth - c.width) / 2;
      box.scrollLeft = Math.max(0, Math.min(want, box.scrollWidth - box.clientWidth));
    }
    edges(box);
  }
  function fade(box) {
    if (!box.__lk) {
      box.__lk = true;
      box.addEventListener('scroll', function () { edges(box); }, { passive: true });
      window.addEventListener('resize', function () { inView(box); });
    }
    inView(box);
  }

  // ---------------------------------------------------------------- sliders
  function slider(input) {
    if (input.__lk) return;
    input.__lk = true;
    var set = function () { input.style.setProperty('--lk-v', share(input.value, input.min || 0, input.max || 100) + '%'); };
    input.addEventListener('input', set);
    set();
  }

  // ---------------------------------------------------------------- slide to confirm
  function slideConfirm(track) {
    if (track.__lk) return;
    track.__lk = true;
    var knob = track.querySelector('.lk-confirm-knob');
    if (!knob) return;
    var say = track.querySelector('[data-lk-say]');
    if (!say) {
      say = document.createElement('span');
      say.className = 'sr';
      say.setAttribute('data-lk-say', '');
      say.setAttribute('aria-live', 'polite');
      track.appendChild(say);
    }
    var travel = 0, startX = 0, p = 0, dragging = false, moved = false;
    function measure() {
      var t = track.getBoundingClientRect(), k = knob.getBoundingClientRect();
      var pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
      travel = Math.max(0, t.width - k.width - pad * 2);
      track.style.setProperty('--lk-travel', travel + 'px');
    }
    function show(v) { p = v; track.style.setProperty('--lk-p', String(Math.round(v * 1000) / 1000)); }
    function done() {
      if (track.hasAttribute('data-lk-done')) return;
      show(1);
      track.setAttribute('data-lk-done', '');
      knob.disabled = true;
      say.textContent = track.getAttribute('data-lk-done-words') || 'Confirmed';
      track.dispatchEvent(new CustomEvent('lk-confirm', { bubbles: true }));
    }
    knob.addEventListener('pointerdown', function (e) {
      if (knob.disabled || e.button > 0) return;
      measure();
      dragging = true; moved = false; startX = e.clientX - p * travel;
      track.setAttribute('data-lk-moving', '');
      try { knob.setPointerCapture(e.pointerId); } catch (err) { /* an old browser: the drag still follows */ }
    });
    knob.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var v = progress(e.clientX - startX, travel);
      if (Math.abs(v - p) * travel > 2) moved = true;
      show(v);
    });
    function end() {
      if (!dragging) return;
      dragging = false;
      track.removeAttribute('data-lk-moving');
      if (confirms(p)) done(); else show(0);
    }
    knob.addEventListener('pointerup', end);
    knob.addEventListener('pointercancel', end);
    knob.addEventListener('click', function (e) {
      if (knob.disabled) return;
      // A click from the keyboard (Enter or Space: no pointer, detail 0) confirms; a click with a pointer only nudges.
      if (e.detail === 0) { done(); return; }
      if (moved) { moved = false; return; }
      measure();
      show(NUDGE);
      setTimeout(function () { if (!track.hasAttribute('data-lk-done')) show(0); }, 260);
    });
    if (window.ResizeObserver) new ResizeObserver(measure).observe(track);
    measure();
  }

  // ---------------------------------------------------------------- tooltips (step 39)
  // A tooltip (lk-tip) is CSS: it shows while its control is pointed at or has the keyboard's focus. Here, only what CSS
  // cannot do: it is moved sideways to stay on the screen, and Escape takes it away until the pointer or the focus leaves.
  // left and width: its box, centred on its control; view: the page's width. The pixels to move it by.
  var TIP_GAP = 8;
  function tipShift(left, width, view) {
    if (left < TIP_GAP) return Math.round(TIP_GAP - left);
    var over = left + width - (view - TIP_GAP);
    return over > 0 ? -Math.round(Math.min(over, left - TIP_GAP)) : 0;
  }
  function tipOwner(t) {
    var tip = t && t.closest && (t.querySelector(':scope > .lk-tip') || (t.closest('a, button') && t.closest('a, button').querySelector(':scope > .lk-tip')));
    return tip ? { el: tip.parentNode, tip: tip } : null;
  }
  function tipShow(e) {
    var o = tipOwner(e.target);
    if (!o) return;
    o.tip.style.removeProperty('--lk-tip-x');
    var r = o.tip.getBoundingClientRect();
    if (!r.width) return; // not shown: a touch, or put away
    var x = tipShift(r.left, r.width, document.documentElement.clientWidth);
    if (x) o.tip.style.setProperty('--lk-tip-x', x + 'px');
  }
  function tipLeave(e) {
    var o = tipOwner(e.target);
    if (o && !(e.relatedTarget && o.el.contains(e.relatedTarget))) o.el.removeAttribute('data-lk-tip-off');
  }
  function tips() {
    document.addEventListener('pointerover', tipShow);
    document.addEventListener('focusin', tipShow);
    document.addEventListener('pointerout', tipLeave);
    document.addEventListener('focusout', tipLeave);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      Array.prototype.forEach.call(document.querySelectorAll('.lk-tip'), function (tip) {
        if (tip.getClientRects().length) tip.parentNode.setAttribute('data-lk-tip-off', '');
      });
    });
  }

  // ---------------------------------------------------------------- a press (step 47)
  // The press shows on the pointer going down, never on the answer. A finger that starts to scroll cancels it (the
  // browser says so: pointercancel), a pointer that leaves the control lifts it, and what is disabled or busy never goes
  // down. A short tap is still seen: it stays down SHOWN ms. Under a label, the choice and its label both answer.
  var PRESSED = 'a[href],button,summary,select,textarea,input,label,[role="button"]';
  var SHOWN = 90, SLOP = 6;
  var down = null;
  function off(el) { return el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-busy') === 'true'; }
  function parts(t) {
    var el = t && t.closest && t.closest(PRESSED);
    if (!el) return null;
    var label = el.tagName === 'LABEL' ? el : /^(radio|checkbox)$/.test(el.type) ? el.closest('label') : null;
    var of = label ? label.control : el;
    if (!of || (label && !/^(radio|checkbox)$/.test(of.type))) return null;
    if (off(of)) return null;
    return label ? [of, label] : [of];
  }
  function press(t, x, y) {
    lift(true);
    var els = parts(t);
    if (!els) return;
    var r = els[0].getBoundingClientRect();
    if (els[0].classList.contains('lk-btn')) {
      els[0].style.setProperty('--x', Math.round(x == null ? r.width / 2 : x - r.left) + 'px');
      els[0].style.setProperty('--y', Math.round(y == null ? r.height / 2 : y - r.top) + 'px');
    }
    els.forEach(function (el) { el.classList.add('lk-down'); });
    down = { els: els, at: Date.now() };
  }
  function lift(now) {
    if (!down) return;
    var was = down, left = SHOWN - (Date.now() - was.at);
    down = null;
    var up = function () { was.els.forEach(function (el) { if (!down || down.els.indexOf(el) < 0) el.classList.remove('lk-down'); }); };
    if (now === true || left <= 0) up(); else setTimeout(up, left);
  }
  /** Whether a pointer has left a control. */
  function away(el, e) {
    var r = el.getBoundingClientRect();
    return e.clientX < r.left - SLOP || e.clientX > r.right + SLOP || e.clientY < r.top - SLOP || e.clientY > r.bottom + SLOP;
  }
  function presses() {
    var on = function (type, fn) { document.addEventListener(type, fn, { capture: true, passive: true }); };
    on('pointerdown', function (e) {
      if (e.isPrimary === false || e.button > 0) return;
      // During a change of place the browser gives a press to the picture (<html>), not to what stands under it: the
      // press ends the change, and is passed on.
      var at = e.target;
      through = null;
      if (settle() && at === document.documentElement) at = through = document.elementFromPoint(e.clientX, e.clientY);
      press(at, e.clientX, e.clientY);
    });
    on('click', function (e) {
      var el = through && through.closest(PRESSED);
      through = null;
      if (el && e.target === document.documentElement && el.contains(document.elementFromPoint(e.clientX, e.clientY))) el.click();
    });
    on('pointerup', lift);
    on('pointercancel', function () { lift(true); });
    on('pointermove', function (e) {
      if (down && down.els[0].type !== 'range' && away(down.els[down.els.length - 1], e)) lift(true);
    });
    on('keydown', function (e) {
      settle();
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      var el = e.target, choice = /^(radio|checkbox)$/.test(el.type);
      if (e.key === ' ' ? choice || (el.matches && el.matches('button,summary,[role="button"]')) : e.key === 'Enter' && !choice && el.matches && el.matches('a[href],button,summary,[role="button"]')) press(el);
    });
    on('keyup', lift);
    if (window.addEventListener) window.addEventListener('blur', function () { lift(true); });
    // A light tick on the Sun, where the phone has one: when it does what it says, so never as a scroll begins.
    on('click', function (e) { if (e.isTrusted && e.target.closest && e.target.closest('.lk-btn.lk-sun')) buzz(8); });
  }
  function buzz(ms) { try { if (navigator.vibrate && !still()) navigator.vibrate(ms); } catch (e) { /* no tick */ } }

  // ---------------------------------------------------------------- a hold (step 47)
  var HOLD_MS = 900;
  /** How far a hold has gone after `ms`, 0 to 1; in `steps` equal steps where nothing may move smoothly. */
  function heldFor(ms, steps) {
    var p = Math.max(0, Math.min(1, ms / HOLD_MS));
    return steps ? Math.floor(p * steps) / steps : p;
  }
  // A finger, a mouse, a pen, Enter and Space all hold. Letting go, leaving the button, a scroll and losing the window
  // each end it. The button may be drawn afresh under the finger: a button that has left the page holds nothing.
  /** Whether a press is a hand's. Before their click VoiceOver sends one of no size, TalkBack one of no pressure. */
  function byHand(e) { return !!(e.width || e.height) && !(e.pointerType === 'mouse' && !e.pressure); }
  function hold(el, done, asked) {
    var from = null, hand = false, letGo = -1e4;
    function end() {
      if (from === null) return;
      from = null;
      el.removeAttribute('data-lk-held');
      el.style.setProperty('--lk-p', '0');
    }
    function step() {
      if (from === null) return;
      if (!el.isConnected || off(el)) return end();
      var ms = performance.now() - from;
      el.style.setProperty('--lk-p', String(heldFor(ms, still() ? 4 : 0)));
      if (ms < HOLD_MS) { requestAnimationFrame(step); return; }
      end(); lift(true); buzz(8);
      done();
    }
    function start() {
      if (from !== null || off(el)) return;
      from = performance.now();
      el.setAttribute('data-lk-held', '');
      requestAnimationFrame(step);
    }
    el.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || e.isPrimary === false) return;
      hand = byHand(e);
      if (hand) start();
    });
    el.addEventListener('pointermove', function (e) { if (from !== null && away(el, e)) end(); });
    el.addEventListener('pointerup', function () { if (hand) letGo = performance.now(); end(); });
    ['pointerleave', 'pointercancel', 'blur'].forEach(function (t) { el.addEventListener(t, end); });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    el.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (e.repeat) return;
      start();
      // The key is still down when the hold is over and the screen is drawn afresh: it presses nothing there.
      var quiet = function (x) {
        if (x.type === 'keydown' ? x.repeat : true) { x.preventDefault(); x.stopPropagation(); }
        if (x.type === 'keyup') { end(); lift(true); document.removeEventListener('keydown', quiet, true); document.removeEventListener('keyup', quiet, true); }
      };
      document.addEventListener('keydown', quiet, true);
      document.addEventListener('keyup', quiet, true);
    });
    // The click a hold leaves behind it says nothing. Any other is a screen reader's, which cannot hold: it asks.
    el.addEventListener('click', function (e) {
      e.preventDefault();
      if (performance.now() - letGo > 700 && !off(el)) asked();
    });
  }

  // ---------------------------------------------------------------- a number that changes (step 47)
  /** The digits of a number, before and after, from the right: [[was, is], …], `was` empty for what is new. */
  function digits(was, is) {
    var a = Array.from(String(was)), b = Array.from(String(is)), by = b.length - a.length;
    return b.map(function (ch, i) { return [a[i - by] || '', ch]; });
  }
  /** Writes a number, and rolls each digit that changed since it was last written under this name (a screen that is drawn
      afresh has a new element each time). The text is written once, and is the number's own. */
  var known = {};
  function roll(el, text, name) {
    text = String(text);
    var was = known[name];
    known[name] = text;
    if (el.textContent !== text) { el.textContent = text; el.classList.remove('lk-rolls'); }
    if (was === text) return;
    if (!was || still() || !/\d/.test(was) || !/\d/.test(text)) return;
    var copy = document.createElement('span');
    copy.className = 'lk-roll';
    copy.setAttribute('aria-hidden', 'true');
    digits(was, text).forEach(function (d) {
      var one = document.createElement(d[0] !== d[1] && /\d/.test(d[1]) ? 'i' : 'span');
      if (one.tagName === 'I') [d[0] || ' ', d[1]].forEach(function (ch) { var b = document.createElement('b'); b.textContent = ch; one.appendChild(b); });
      else one.textContent = d[1];
      copy.appendChild(one);
    });
    el.classList.add('lk-rolls');
    el.appendChild(copy);
    setTimeout(function () { if (copy.parentNode !== el) return; el.removeChild(copy); el.classList.remove('lk-rolls'); }, 300);
  }

  // ---------------------------------------------------------------- a change of place (step 47)
  // The browser's own view transitions, where it has them: `kind` goes on <html> as data-lk-go, and the CSS draws it
  // (look.css and admin/admin.css, "part: change"). update() changes the page, focus and all, before the picture moves.
  // Nothing where nothing may move, or where the browser has drawn the change itself (a swipe back); and never two: a
  // second change, or any press, ends the one under way.
  var under = null, drawn = false, through = null;
  function settle() { if (under) under.skipTransition(); return !!under; }
  function change(kind, update) {
    var root = document.documentElement, own = drawn;
    drawn = false;
    settle();
    if (!kind || own || !document.startViewTransition || still() || document.hidden) { update(); return; }
    root.setAttribute('data-lk-go', kind);
    var t = under = document.startViewTransition(update);
    function over() { if (under === t) { under = null; root.removeAttribute('data-lk-go'); } }
    t.ready.catch(function () { /* ended before it began */ });
    t.finished.then(over, over);
  }
  function init(root) {
    root = root || document;
    if (!root.querySelectorAll) return;
    Array.prototype.forEach.call(root.querySelectorAll('.lk-seg'), seg);
    Array.prototype.forEach.call(root.querySelectorAll('.lk-fade'), fade);
    Array.prototype.forEach.call(root.querySelectorAll('input.lk-slider'), slider);
    Array.prototype.forEach.call(root.querySelectorAll('.lk-confirm'), slideConfirm);
  }

  var api = { init: init, place: place, inView: inView, roll: roll, hold: hold, change: change, pure: { indicator: indicator, digits: digits, heldFor: heldFor, HOLD_MS: HOLD_MS, more: more, progress: progress, confirms: confirms, share: share, tipShift: tipShift, CONFIRM_AT: CONFIRM_AT } };
  window.SCLOOK = api;
  if (typeof document !== 'undefined' && document.readyState) {
    tips();
    presses();
    if (window.addEventListener) window.addEventListener('popstate', function (e) { drawn = !!e.hasUAVisualTransition; });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(document); });
    else init(document);
  }
})();
