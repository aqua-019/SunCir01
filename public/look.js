/* The 0.6 look's kit, the part CSS cannot do (step 28): window.SCLOOK. Loaded deferred on /, /gallery, /pay and /admin,
   after public/look.css. It finds the kit's parts in the page once, and again whenever a page calls SCLOOK.init(root)
   on markup it has drawn:
   - a glass segmented row (.lk-seg) gets one chip that slides to the chosen segment (aria-selected, aria-pressed,
     aria-current, or a checked radio inside); without this file the chosen segment carries its own chip, so nothing
     is lost. A row that may take a second line (lk-wrap, lk-long, step 44) keeps that chip: a slide is one line's;
   - a box whose row of links scrolls sideways (.lk-fade, step 44) keeps the current one in view and says at which edge
     there is more (lk-more-start, lk-more-end);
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

  function init(root) {
    root = root || document;
    if (!root.querySelectorAll) return;
    Array.prototype.forEach.call(root.querySelectorAll('.lk-seg'), seg);
    Array.prototype.forEach.call(root.querySelectorAll('.lk-fade'), fade);
    Array.prototype.forEach.call(root.querySelectorAll('input.lk-slider'), slider);
    Array.prototype.forEach.call(root.querySelectorAll('.lk-confirm'), slideConfirm);
  }

  var api = { init: init, place: place, inView: inView, pure: { indicator: indicator, more: more, progress: progress, confirms: confirms, share: share, tipShift: tipShift, CONFIRM_AT: CONFIRM_AT } };
  window.SCLOOK = api;
  if (typeof document !== 'undefined' && document.readyState) {
    tips();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(document); });
    else init(document);
  }
})();
