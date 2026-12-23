// What the ASSERT checks read in the page (step 36, docs/design/0.6/SP-06.md). Each function here is handed whole to
// page.evaluate or page.addInitScript, so it names nothing outside itself: the lists it needs (what may be glass, what
// can be pressed, which links are navigation) come in as cfg, from verdicts.js. These functions only read and
// measure. They judge nothing: verdicts.js turns a reading into findings, and test/look-asserts.test.js holds that
// with made-up readings.
//
// The page is the portal's as well as the site's, under a CSP with no inline style: what is set here is set through
// the CSSOM (el.style.setProperty), never a style attribute and never a <style> element.

/**
 * Counts what each canvas draws, from before the page's own scripts run (an init script). window.__scLookDraws()
 * answers one row a canvas: the canvases in the page by their name, and any other as "(not in the page)". Each row
 * carries the canvas's number, given when it is first seen, so two canvases of one name are not taken for each other.
 */
export function countDraws() {
  const counts = new Map(), numbers = new Map();
  const numberOf = (c) => numbers.get(c) || numbers.set(c, numbers.size + 1).get(c);
  const count = (proto, names) => {
    if (!proto) return;
    for (const name of names) {
      const was = proto[name];
      if (typeof was !== 'function') continue;
      proto[name] = function (...args) {
        if (this && this.canvas) counts.set(this.canvas, (counts.get(this.canvas) || 0) + 1);
        return was.apply(this, args);
      };
    }
  };
  const GL = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'];
  count(window.WebGLRenderingContext && window.WebGLRenderingContext.prototype, GL);
  count(window.WebGL2RenderingContext && window.WebGL2RenderingContext.prototype, GL);
  count(window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype,
    ['fillRect', 'strokeRect', 'clearRect', 'fill', 'stroke', 'drawImage', 'putImageData', 'fillText', 'strokeText']);
  window.__scLookDraws = () => {
    const rows = [...document.querySelectorAll('canvas')].map((c) => ({
      el: 'canvas' + (c.id ? '#' + c.id : '') + [...c.classList].map((k) => '.' + k).join(''), n: numberOf(c), draws: counts.get(c) || 0 }));
    for (const [c, draws] of counts) if (!c.isConnected) rows.push({ el: '(not in the page)', n: numberOf(c), draws });
    return rows;
  };
}

/**
 * Waits for the page to draw `frames` real frames, and answers what each canvas has drawn by then. A frame is told by
 * an IntersectionObserver, which the browser answers once in each frame it draws: the views fix the page's clock,
 * which puts requestAnimationFrame in the test's hands, so that is not a frame here.
 */
export async function drawsAfter(frames) {
  const frame = () => new Promise((done) => {
    const io = new IntersectionObserver(() => { io.disconnect(); done(); });
    io.observe(document.documentElement);
  });
  for (let i = 0; i < frames; i++) await frame();
  return window.__scLookDraws ? window.__scLookDraws() : null;
}

/**
 * Arms one press on a control, once it has come to rest with the pointer already over it: from its pointerdown, each
 * frame compares what the control and its ::before and ::after compute with what they computed at rest. What it came
 * to is kept for pressSeen(), asked for once the pointer has gone down: { first, frames, on, settled } once the look
 * has stopped changing, where `first` is the milliseconds from the pointerdown to the first frame that differs,
 * `frames` how many frames that was, `on` what changed first, and `settled` the milliseconds until two frames in a
 * row are the same again; { first: null } when nothing changed within `limit` ms; { missed: true } when no
 * pointerdown came within `patience` ms; and { restless: true } when it never came to rest under the pointer (or the
 * pointer is not over it), so nothing was armed.
 */
export async function armPress(el, { limit = 400, patience = 5000 } = {}) {
  const WATCH = ['transform', 'translate', 'scale', 'background-color', 'box-shadow', 'color', 'opacity', 'filter', 'outline-style', 'outline-color', 'outline-width'];
  const PARTS = ['', '::before', '::after'];
  // What an animation of its own is already moving is not the press's doing: the sheen's sweep, the busy ring's turn.
  const moving = new Set();
  for (const a of el.getAnimations({ subtree: true })) {
    const fx = a.effect;
    if (!(a instanceof CSSAnimation) || !fx || fx.target !== el) continue;
    for (const frame of fx.getKeyframes()) for (const k of Object.keys(frame)) moving.add((fx.pseudoElement || '') + ' ' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()));
  }
  const watched = PARTS.map((p) => WATCH.filter((k) => !moving.has(p + ' ' + k)));
  // A slider's thumb and track are the browser's own parts, and a page cannot ask what they compute. What is read of
  // them is which of the stylesheets' rules for them apply to this slider now (a state written after the part's
  // name, as in ::-webkit-slider-thumb:active, is taken as the slider's own).
  const drawnByRules = el.matches('input[type="range"]'), partRules = [];
  if (drawnByRules) {
    const PART = /::(-webkit-slider-thumb|-webkit-slider-runnable-track|-moz-range-thumb|-moz-range-track|-moz-range-progress)/;
    const split = (list) => {
      const out = [];
      let depth = 0, from = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i] === '(' || list[i] === '[') depth++; else if (list[i] === ')' || list[i] === ']') depth--;
        else if (list[i] === ',' && !depth) { out.push(list.slice(from, i)); from = i + 1; }
      }
      return [...out, list.slice(from)];
    };
    const each = (rules) => {
      for (const rule of rules) {
        for (const sel of rule.selectorText ? split(rule.selectorText) : []) {
          const m = PART.exec(sel);
          if (m) partRules.push({ host: (sel.slice(0, m.index) + sel.slice(m.index + m[0].length)).trim() || '*', text: [...rule.style].map((k) => `${k}:${rule.style.getPropertyValue(k)}`).join(';') });
        }
        if (rule.cssRules && rule.cssRules.length) each(rule.cssRules);
      }
    };
    for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) { try { each(sheet.cssRules); } catch { /* a sheet from another place cannot be read */ } }
  }
  const applying = () => partRules.filter((r) => { try { return el.matches(r.host); } catch { return false; } }).map((r) => r.text).join(' | ');
  const look = () => [...PARTS.map((p, i) => { const s = getComputedStyle(el, p || null); return watched[i].map((k) => s.getPropertyValue(k)); }), [drawnByRules ? applying() : '']];
  /** What differs between two looks, by name, or null. `unmoved` names what is passed over (see waiting). */
  const differs = (now, was, unmoved) => {
    for (let p = 0; p < PARTS.length; p++) {
      for (let k = 0; k < watched[p].length; k++) if (now[p][k] !== was[p][k] && !(unmoved && unmoved.has(PARTS[p] + ' ' + watched[p][k]))) return (PARTS[p] ? PARTS[p] + ' ' : '') + watched[p][k];
    }
    return now[PARTS.length][0] !== was[PARTS.length][0] ? 'the rules for its thumb and track' : null;
  };
  const transitions = () => el.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition && a.effect && a.effect.target === el);
  // A transition that has begun but not yet moved (it waits out its delay, or this is the frame it starts in) already
  // computes its property another way (a transform of `none` as a matrix that moves nothing): that is no look yet.
  const waiting = () => {
    const unmoved = new Set();
    for (const a of transitions()) if (!(a.effect.getComputedTiming().progress > 0)) unmoved.add((a.effect.pseudoElement || '') + ' ' + a.transitionProperty);
    return unmoved;
  };
  /** What a slider's answer adds: how many rules its thumb and track have, since those are all that is read of them. */
  const said = (answer) => (drawnByRules ? { ...answer, partRules: partRules.length } : answer);
  // At rest under the pointer: the pointer is over it, and the hover's own change is over: none of its transitions
  // still runs (one that waits out a delay runs too) and two frames in a row compute the same.
  const changing = () => transitions().some((a) => a.playState !== 'finished' && a.playState !== 'idle');
  const rest = await new Promise((done) => {
    let was = look(), same = 0, frames = 0;
    const each = () => {
      const now = look();
      same = el.matches(':hover') && !differs(now, was) && !changing() ? same + 1 : 0;
      was = now;
      if (same >= 2) done(now); else if (++frames > 600) done(null); else requestAnimationFrame(each);
    };
    requestAnimationFrame(each);
  });
  if (!rest) { window.__scLookPress = Promise.resolve(said({ restless: true })); return false; }
  window.__scLookPress = new Promise((done) => {
    const gaveUp = setTimeout(() => done(said({ missed: true })), patience);
    el.addEventListener('pointerdown', () => {
      clearTimeout(gaveUp);
      const t0 = performance.now();
      let frames = 0, first = null, on = null, at = 0, last = rest;
      const each = () => {
        frames++;
        const now = look(), ms = performance.now() - t0;
        if (first === null) {
          on = differs(now, rest, waiting());
          if (on) { first = ms; at = frames; }
        } else if (!differs(now, last)) return done(said({ first, frames: at, on, settled: ms }));
        last = now;
        if (ms > limit && first === null) return done(said({ first: null, frames }));
        if (ms > limit * 4) return done(said({ first, frames: at, on, settled: null }));
        requestAnimationFrame(each);
      };
      requestAnimationFrame(each);
    }, { capture: true, once: true });
  });
  return true;
}

/** What the press armPress armed came to. */
export function pressSeen() {
  return window.__scLookPress;
}

/**
 * ASSERT 17 (step 47): presses every control of the view's part of the page, one after another, with a pointer going
 * down on its middle and lost again (as a scroll would take it), and reads what it draws at rest and while it is
 * pressed: its own look and its ::before's and ::after's, its label's for a choice, and which rules a slider's parts
 * have. Answers { pressed: how many, still: [the ones where nothing changed], down: [the disabled or busy ones that
 * went down all the same], left: [the ones that did not come back up] }. Nothing is clicked.
 */
export function pressEach(cfg) {
  const LOOK = ['transform', 'translate', 'scale', 'background-color', 'box-shadow', 'color', 'opacity', 'filter', 'outline-style', 'outline-color', 'text-decoration-color'];
  const roots = cfg.scope ? [...document.querySelectorAll(cfg.scope)] : [document.documentElement];
  const all = [...new Set(roots.flatMap((r) => [r, ...r.querySelectorAll('*')]))].filter((el) => el.matches(cfg.pressable) && !(cfg.exclude && el.closest(cfg.exclude)));
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + [...el.classList].filter((c) => !cfg.passing.includes(c)).slice(0, 4).map((c) => '.' + c).join('')
    + ` "${(el.getAttribute('aria-label') || (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? el.getAttribute('name') || el.type : el.innerText) || '').replace(/\s+/g, ' ').trim().slice(0, 28)}"`;
  const thumbs = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).filter((r) => /::-webkit-slider-thumb/.test(r.selectorText || ''));
  const out = { pressed: 0, still: [], down: [], left: [] };
  for (const el of all) {
    const label = /^(radio|checkbox)$/.test(el.type) ? el.closest('label') : null;
    const seen = [el, label].filter((x) => x && x.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && x.getClientRects().length);
    if (!seen.length) continue;
    const read = () => seen.map((x) => ['', '::before', '::after'].map((p) => { const s = getComputedStyle(x, p || null); return LOOK.map((k) => s.getPropertyValue(k)).join('|'); }).join('||')).join('|||')
      + (el.type === 'range' ? thumbs.filter((r) => el.matches(r.selectorText.replace(/::-webkit-slider-thumb/g, ''))).length : '');
    const r = seen[0].getBoundingClientRect(), at = { bubbles: true, cancelable: true, composed: true, isPrimary: true, pointerId: 77, pointerType: 'touch', button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    const off = el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-busy') === 'true';
    const rest = read();
    el.dispatchEvent(new PointerEvent('pointerdown', at));
    const held = read();
    el.dispatchEvent(new PointerEvent('pointercancel', at));
    if (off) { if (held !== rest) out.down.push(name(el)); continue; }
    out.pressed++;
    if (held === rest) out.still.push(name(el));
    else if (read() !== rest) out.left.push(name(el));
  }
  return out;
}

/**
 * The reading. cfg.part is 'still' (the page as the test opened it, under reduced motion: ASSERT 1, 2, 4, 6, 8, 10,
 * 11, 12 and 13) or 'motion' (after the test has put motion back: ASSERT 7 and the endless animations of ASSERT 14).
 *
 * cfg: { part, scope, exclude, walk: 'page' | 'target' | 'stay', target (an element, for walk 'target'), glass,
 *        opaque, controls, interactive, pressable, nav, chips, bars, chosen, windows, passing, ranks, cap }.
 */
export async function look(cfg) {
  const doc = document, html = doc.documentElement;
  const vw = window.innerWidth, vh = window.innerHeight;
  const r2 = (n) => Math.round(n * 100) / 100;

  // ---------------------------------------------------------------- where it reads, and how it names an element
  const roots = cfg.scope ? [...doc.querySelectorAll(cfg.scope)] : [html];
  const out = { part: cfg.part, scope: cfg.scope || null, scopeFound: roots.length, viewport: [vw, vh], framesMissed: 0 };
  const excluded = (el) => !!(cfg.exclude && el.closest(cfg.exclude));
  const inScope = (el) => !excluded(el) && (!cfg.scope || roots.some((r) => r === el || r.contains(el)));
  /** Every element of the view's part of the page (its scope, less what it excludes) that matches. */
  const all = (sel) => {
    const list = [];
    for (const r of roots) {
      if (r !== html && r.matches(sel)) list.push(r);
      for (const el of r.querySelectorAll(sel)) list.push(el);
    }
    return [...new Set(list)].filter((el) => !excluded(el));
  };
  /** An element's own name: its tag, its id and its classes, less the ones a scroll or a moment puts on it (cfg.passing),
   *  so that a finding has one name wherever the page stands when it is read. */
  const one = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + [...el.classList].filter((c) => !cfg.passing.includes(c)).slice(0, 4).map((c) => '.' + c).join('');
  /** A control's own words, for a person to find it by: its label or what it says, never what was typed into it. */
  const said = (el) => {
    const typed = /^(input|select|textarea)$/i.test(el.tagName);
    const t = (el.getAttribute('aria-label') || (typed ? el.getAttribute('name') || el.getAttribute('type') : el.innerText) || '').replace(/\s+/g, ' ').trim();
    return t ? ` "${t.slice(0, 28)}"` : '';
  };
  const tell = (el, pseudo = '', words = false) => {
    const up = el.id ? null : el.parentElement && el.parentElement.closest('[id], dialog, nav, header, footer');
    return (up && up !== doc.body && up !== html ? one(up) + ' ' : '') + one(el) + pseudo + (words ? said(el) : '');
  };
  const frame = () => new Promise((done) => {
    let io = null;
    const guard = setTimeout(() => { out.framesMissed++; if (io) io.disconnect(); done(); }, 2000);
    io = new IntersectionObserver(() => { clearTimeout(guard); io.disconnect(); done(); });
    io.observe(html);
  });
  // What a move sets off is over before anything is read: two frames, for a scroll's own listeners and observers to run
  // (the header's look, the phone's Register bar), then frame by frame while a transition is running, for at most half
  // a second. The time is the document's own, which goes on where a view fixes the page's clock.
  const running = () => doc.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running');
  const settled = async () => {
    const until = doc.timeline.currentTime + 500;
    await frame();
    await frame();
    while (running() && doc.timeline.currentTime < until) await frame();
  };
  const drawn = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const top = (el) => el.matches('dialog:modal') || getComputedStyle(el).position === 'fixed';
  /** The part of the screen an element can show in: what the screen and the ancestors that clip it leave, as [x0, y0, x1, y1]. */
  const roomOf = (el) => {
    let x0 = 0, y0 = 0, x1 = vw, y1 = vh;
    for (let up = el.parentElement, stop = top(el); up && !stop && up !== doc.body && up !== html; up = up.parentElement) {
      const s = getComputedStyle(up);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
        const b = up.getBoundingClientRect(), l = b.left + up.clientLeft, t = b.top + up.clientTop;
        if (s.overflowX !== 'visible') { x0 = Math.max(x0, l); x1 = Math.min(x1, l + up.clientWidth); }
        if (s.overflowY !== 'visible') { y0 = Math.max(y0, t); y1 = Math.min(y1, t + up.clientHeight); }
      }
      stop = top(up);
    }
    return [x0, y0, x1, y1];
  };
  /** What of an element's box its clipping ancestors and the screen leave, as [x, y, w, h] on the screen, or null. */
  const seen = (el) => {
    const r = el.getBoundingClientRect(), room = roomOf(el);
    const x0 = Math.max(r.left, room[0]), y0 = Math.max(r.top, room[1]), x1 = Math.min(r.right, room[2]), y1 = Math.min(r.bottom, room[3]);
    return x1 - x0 > 0 && y1 - y0 > 0 ? [r2(x0), r2(y0), r2(x1 - x0), r2(y1 - y0)] : null;
  };
  /** What a pointer at a point would press: the control it lands in, or the control of the label it lands in. */
  const ownerOf = (t) => {
    if (!t || t.nodeType !== 1) return null;
    const hit = t.closest(cfg.interactive);
    if (hit) return hit;
    const label = t.closest('label');
    return (label && label.control) || null;
  };
  const at = (x, y) => (x >= 0 && y >= 0 && x < vw && y < vh ? doc.elementFromPoint(x, y) : null);

  // A probe: an element of no size that computes what the set's tokens come to here.
  const probe = doc.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  for (const [k, v] of [['position', 'fixed'], ['left', '-9px'], ['top', '-9px'], ['width', '1px'], ['height', '1px'], ['visibility', 'hidden'], ['pointer-events', 'none']]) probe.style.setProperty(k, v);
  doc.body.appendChild(probe);
  const computes = (prop, value) => {
    probe.style.setProperty(prop, value);
    const v = getComputedStyle(probe).getPropertyValue(prop);
    probe.style.removeProperty(prop);
    return v;
  };
  const split = (v) => {
    const parts = [];
    let depth = 0, cur = '';
    for (const ch of String(v)) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  };

  try {
    // A size is the words' size: every font the page asks for is in before anything is measured.
    if (doc.fonts && doc.fonts.ready) await doc.fonts.ready;

    // ================================================================ motion: ASSERT 7, and ASSERT 14's endless ones
    if (cfg.part === 'motion') {
      await settled();
      out.probe = { spring: computes('transition-timing-function', 'var(--spring)'), springFx: computes('transition-timing-function', 'var(--spring-fx)'),
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, motionOff: html.getAttribute('data-motion') === 'off' };
      const secs = (v) => (/ms$/.test(v) ? parseFloat(v) / 1000 : parseFloat(v) || 0);
      const cyc = (list, i) => list[i % list.length];
      // A curve that computes to one of the two springs is written by its name: the springs are some 300 characters each.
      const springs = [['var(--spring)', out.probe.spring], ['var(--spring-fx)', out.probe.springFx]].filter(([, v]) => /^(linear|cubic-bezier)\(/.test(v));
      const named = (curve) => (springs.find(([, v]) => v === curve) || [curve])[0];
      const rows = new Map();
      const add = (el, pseudo, row) => {
        const key = [one(el), pseudo, row.kind, row.name, row.timing, row.duration, row.delay, row.iterations].join('|');
        const had = rows.get(key);
        if (had) { had.n++; if (drawn(el)) had.shown++; } else rows.set(key, { el: tell(el, pseudo, true), ...row, n: 1, shown: drawn(el) ? 1 : 0 });
      };
      const read = (el, pseudo, s) => {
        if (s.animationName !== 'none') {
          const names = split(s.animationName), timing = split(s.animationTimingFunction), durations = split(s.animationDuration),
            delays = split(s.animationDelay), counts = split(s.animationIterationCount), lines = split(s.animationTimeline || 'auto');
          names.forEach((name, i) => {
            if (name !== 'none') add(el, pseudo, { kind: 'animation', name, timing: named(cyc(timing, i)), duration: secs(cyc(durations, i)), delay: secs(cyc(delays, i)), iterations: cyc(counts, i), timeline: cyc(lines, i) });
          });
        }
        if (s.transitionDuration === '0s' && s.transitionDelay === '0s') return;
        const props = split(s.transitionProperty), timing = split(s.transitionTimingFunction), durations = split(s.transitionDuration), delays = split(s.transitionDelay);
        props.forEach((name, i) => {
          const duration = secs(cyc(durations, i)), delay = secs(cyc(delays, i));
          if (name !== 'none' && (duration > 0 || delay > 0)) add(el, pseudo, { kind: 'transition', name, timing: named(cyc(timing, i)), duration, delay, iterations: '' });
        });
      };
      let elements = 0;
      for (const el of all('*')) {
        if (el === probe) continue;
        elements++;
        read(el, '', getComputedStyle(el));
        for (const p of ['::before', '::after']) {
          const s = getComputedStyle(el, p);
          if (s.content !== 'none' && s.content !== 'normal') read(el, p, s);
        }
      }
      out.elements = elements;
      out.moves = [...rows.values()];
      out.running = doc.getAnimations().length;
      return out;
    }

    // ================================================================ still
    const hs = getComputedStyle(html);
    out.probe = {
      coral: computes('background-color', 'var(--coral)'),
      coralHover: computes('background-color', 'color-mix(in oklab,var(--coral) 88%,white)'),
      glassFx: hs.getPropertyValue('--glass-fx').trim(),
      glassBlur: computes('backdrop-filter', 'var(--glass-blur)'),
      cornerShape: !!(window.CSS && CSS.supports('corner-shape', 'squircle')),
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      motionOff: html.getAttribute('data-motion') === 'off',
      set: html.getAttribute('data-portal-set') || (doc.querySelector('[data-set]') || html).getAttribute('data-set') || '',
    };

    // ---------------------------------------------------------------- ASSERT 8, as configured: nothing runs, no sheen
    // The one thing read before the page is given its half second: here a transition that runs is itself the fault.
    out.animations = doc.getAnimations().map((a) => ({
      name: a.animationName || a.transitionProperty || a.id || a.constructor.name,
      el: a.effect && a.effect.target ? tell(a.effect.target, a.effect.pseudoElement || '') : '', state: a.playState }));
    out.sheens = [];
    for (const el of doc.querySelectorAll('.lk-sun')) {
      const s = getComputedStyle(el, '::after');
      if (s.content !== 'none' && s.content !== 'normal' && s.position === 'absolute' && s.backgroundImage !== 'none') out.sheens.push({ el: tell(el, '::after', true), animation: s.animationName });
    }
    out.canvases = window.__scLookDraws ? window.__scLookDraws() : [...doc.querySelectorAll('canvas')].map((c) => ({ el: one(c), draws: null }));

    // ---------------------------------------------------------------- the glass there is (ASSERT 1, 6 and 13)
    // Every element of the main frame, and its ::before, ::after and (a dialog's) ::backdrop, that computes a
    // backdrop-filter. ASSERT 1 judges the ones in the view's scope; ASSERT 6 counts the ones drawn on the screen.
    const filterOf = (s) => { const f = s.getPropertyValue('backdrop-filter') || s.getPropertyValue('-webkit-backdrop-filter'); return f && f !== 'none' ? f : ''; };
    const blurOf = (f) => { const m = /blur\(\s*(-?[\d.]+(?:e-?\d+)?)px\s*\)/.exec(f); return m ? Number(m[1]) : 0; };
    const glass = [], glassAt = [], ownGlass = new Set();
    const addGlass = (el, pseudo, filter) => {
      glass.push({ i: glass.length, el: tell(el, pseudo, true), tag: el.tagName.toLowerCase(), pseudo, filter, blur: blurOf(filter),
        allow: cfg.glass.findIndex((g) => (g.pseudo || '') === pseudo && el.matches(g.sel)),
        opaque: pseudo ? -1 : cfg.opaque.findIndex((o) => el.matches(o.sel)), scope: inScope(el) });
      glassAt.push(el);
      if (!pseudo) ownGlass.add(el);
    };
    let elements = 0;
    for (const el of doc.querySelectorAll('*')) {
      if (el === probe) continue;
      elements++;
      const own = filterOf(getComputedStyle(el));
      if (own) addGlass(el, '', own);
      for (const p of ['::before', '::after']) {
        const s = getComputedStyle(el, p);
        if (s.content !== 'none' && s.content !== 'normal') { const f = filterOf(s); if (f) addGlass(el, p, f); }
      }
      if (el.matches('dialog, [popover]')) { const f = filterOf(getComputedStyle(el, '::backdrop')); if (f) addGlass(el, '::backdrop', f); }
    }
    out.elements = elements;
    // Which layer each belongs to (ASSERT 6): a window or sheet with all that is in it, a toast with its button, a bar
    // or dock with what it holds; what is left is the page's own. The outermost such thing around it is its layer.
    const layerSel = (layer) => cfg.glass.filter((g) => g.layer === layer && !g.pseudo).map((g) => g.sel).join(', ');
    const HOSTS = [['sheet', [cfg.windows, layerSel('sheet')].filter(Boolean).join(', ')], ['toast', layerSel('toast')], ['bar', layerSel('bar')]];
    const outermost = (el, sel) => { let found = null; if (sel) for (let up = el; up; up = up.parentElement) if (up.matches(sel)) found = up; return found; };
    const hosts = [];
    out.hosts = [];
    glass.forEach((row, i) => {
      row.layer = 'page'; row.host = -1;
      for (const [layer, sel] of HOSTS) {
        const host = outermost(glassAt[i], sel);
        if (!host) continue;
        if (!hosts.includes(host)) { hosts.push(host); out.hosts.push(tell(host, '', true)); }
        row.layer = layer; row.host = hosts.indexOf(host);
        break;
      }
    });
    /** What an element's place is measured from, so two boxes can be compared whenever each was read: 'screen' when
     *  it or an ancestor is fixed or a modal window, a sticky ancestor (each its own), or 'page'. */
    const stickies = [];
    const frameOf = (el) => {
      for (let up = el; up && up !== doc.body && up !== html; up = up.parentElement) {
        const p = getComputedStyle(up).position;
        if (p === 'fixed' || up.matches('dialog:modal')) return { key: 'screen', left: 0, top: 0 };
        if (p === 'sticky') {
          if (!stickies.includes(up)) stickies.push(up);
          const r = up.getBoundingClientRect();
          return { key: 'sticky ' + stickies.indexOf(up), left: r.left, top: r.top };
        }
      }
      return { key: 'page', left: -window.scrollX, top: -window.scrollY };
    };
    const glassDrawn = (row, el) => (row.pseudo === '::backdrop' ? el.matches(':modal, :popover-open') : drawn(el));
    const place = (row, el) => {
      if (row.rel || !glassDrawn(row, el)) return;
      const backdrop = row.pseudo === '::backdrop';
      const r = backdrop ? { left: 0, top: 0, width: vw, height: vh } : el.getBoundingClientRect();
      const from = backdrop ? { key: 'screen', left: 0, top: 0 } : frameOf(el);
      row.frame = from.key;
      row.rel = [r2(r.left - from.left), r2(r.top - from.top), r2(r.width), r2(r.height)];
      let inside = false;
      for (let up = row.pseudo ? el : el.parentElement; up; up = up.parentElement) if (ownGlass.has(up)) { inside = true; break; }
      row.inside = inside;
    };

    // ---------------------------------------------------------------- the accent-filled controls there are (ASSERT 2)
    const windowsOpen = () => [...doc.querySelectorAll(cfg.windows)].filter(drawn);
    const suns = [];
    for (const el of doc.querySelectorAll(cfg.controls)) {
      const bg = getComputedStyle(el).backgroundColor;
      if (bg === out.probe.coral || bg === out.probe.coralHover) suns.push(el);
    }

    // ---------------------------------------------------------------- what can be pressed (ASSERT 11)
    // A true hit test: from a point the control answers at, how far left, right, up and down a pointer still lands on
    // it (on the control, on what its ::before or ::after add, or on its label), up to cfg.cap px each way.
    //
    // The browser tests a box of one pixel, hung from the point: a control alone takes a pointer from a pixel before
    // its left and its top edge, and where two overlap by that pixel the one drawn on top takes it. So the edge a
    // pointer of no size would meet is told by what lies just past where the control stops answering: where the
    // control is still under the pointer there, beneath what took it, the pixel went to the other at the right or
    // the bottom; where it is gone, the pixel was its own at the left or the top. The probe says how far the pixel
    // reaches on this screen (probe.hit). A clip-path is tested with the point alone, with no pixel before it: the
    // probe says that too (probe.hitCut), and a control cut by a clip-path of its own is measured by it.
    // The browser also snaps what clips a control, and a rounded shape, to whole pixels, which can take up to half a
    // pixel off a side: a touch that ends within that of the control's own edge, or its label's, is measured to
    // that edge, and one that ends anywhere else (at the end of what the control adds to itself, at a clip) is
    // marked so, for the verdict to allow the half pixel.
    /** How far from (ax, ay) towards (dx, dy) `own` still answers, to 1/64 px, up to `far`; null where it answers at `far` too. */
    const reachOf = (own, ax, ay, dx, dy, far) => {
      if (own(ax + dx * far, ay + dy * far) && own(ax + dx * far / 2, ay + dy * far / 2)) return null;
      let lo = 0, hi = far;
      while (hi - lo > 1 / 64) { const mid = (lo + hi) / 2; if (own(ax + dx * mid, ay + dy * mid)) lo = mid; else hi = mid; }
      return lo;
    };
    const SIDES = [['left', -1, 0], ['right', 1, 0], ['up', 0, -1], ['down', 0, 1]];
    const bias = { left: 1, right: 0, up: 1, down: 0, measured: false }, cut = { left: 0, right: 0, up: 0, down: 0, measured: false };
    {
      // Over everything: in the window that is open over the page, where there is one.
      const over = [...doc.querySelectorAll('dialog:modal')].pop();
      if (over) over.appendChild(probe);
      for (const [k, v] of [['left', '60px'], ['top', '60px'], ['width', '20px'], ['height', '20px'], ['visibility', 'visible'], ['opacity', '0'], ['pointer-events', 'auto'], ['z-index', '2147483647']]) probe.style.setProperty(k, v);
      const r = probe.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const own = (x, y) => at(x, y) === probe;
      const offBy = (into) => {
        for (const [name, dx, dy] of SIDES) into[name] = Math.round(((reachOf(own, cx, cy, dx, dy, 30) || 0) - (dx ? r.width : r.height) / 2) * 64) / 64;
        into.measured = true;
      };
      if (own(cx, cy)) {
        offBy(bias);
        // A clip-path is tested with the point itself, not the box hung from it: measured the same way, on the probe cut to its own box.
        probe.style.setProperty('clip-path', 'polygon(0 0, 100% 0, 100% 100%, 0 100%)');
        if (own(cx, cy)) offBy(cut);
        probe.style.removeProperty('clip-path');
      }
      for (const [k, v] of [['left', '-9px'], ['top', '-9px'], ['width', '1px'], ['height', '1px'], ['visibility', 'hidden'], ['pointer-events', 'none']]) probe.style.setProperty(k, v);
      if (over) doc.body.appendChild(probe);
    }
    out.probe.hit = bias;
    out.probe.hitCut = cut;
    // Where the pixel went to what lies over the control: none of it at the left or the top, all of it at the right or the bottom.
    const tie = { left: bias.right, up: bias.down, right: -bias.left, down: -bias.up };
    const targets = { n: 0, small: [], covered: {}, skipped: { off: 0, noPointer: 0, focusOnly: 0, inText: 0 }, least: null };
    const kept = new Map(), walked = new WeakSet();
    const remember = (el) => {
      for (let up = el.parentElement; up && !walked.has(up); up = up.parentElement) {
        walked.add(up);
        if (up.scrollHeight > up.clientHeight + 1 || up.scrollWidth > up.clientWidth + 1 || up.scrollTop || up.scrollLeft) kept.set(up, [up.scrollLeft, up.scrollTop]);
      }
    };
    const putBack = () => {
      for (const [el, [l, t]] of kept) { if (el.scrollLeft !== l) el.scrollLeft = l; if (el.scrollTop !== t) el.scrollTop = t; }
    };
    const pressable = [...all(cfg.interactive)];
    const measured = new Set();
    const hasWords = (node) => /[\p{L}\p{N}]/u.test(node.textContent || '');
    /** A link in a sentence (WCAG 2.5.8's inline exception): an inline link with words of the sentence beside it. */
    const inText = (el) => {
      if (el.tagName !== 'A') return false;
      let node = el;
      while (node.parentElement && getComputedStyle(node).display === 'inline') {
        for (const sib of node.parentElement.childNodes) if (sib !== node && sib.nodeType === 3 && hasWords(sib)) return true;
        node = node.parentElement;
      }
      return false;
    };
    // A bar that stays put (fixed or sticky) over a place the touch could reach, up, down or to a side of (cx, cy):
    // it would cut the touch short though the control is whole. No bar is less than 22 px high, so every 22 px is asked.
    const barNear = (part, cx, cy) => {
      for (const [, dx, dy] of SIDES) {
        for (const far of [22, 44, cfg.cap + 2]) {
          for (let up = at(cx + dx * far, cy + dy * far); up && !up.contains(part); up = up.parentElement) {
            if (/^(fixed|sticky)$/.test(getComputedStyle(up).position)) return true;
          }
        }
      }
      return false;
    };
    const measure = (el) => {
      measured.add(el);
      if (el.matches(':disabled, [aria-disabled="true"], [inert], [inert] *')) { targets.skipped.off++; return; }
      if (getComputedStyle(el).pointerEvents === 'none') { targets.skipped.noPointer++; return; }
      if (!el.matches(cfg.pressable) && getComputedStyle(el).cursor !== 'pointer') { targets.skipped.focusOnly++; return; }
      if (inText(el)) { targets.skipped.inText++; return; }
      // Where it answers: its own middle, or the middle of a label of its (a control drawn by its label).
      let ax = 0, ay = 0, found = false, under = null;
      for (const part of [el, ...(el.labels || [])]) {
        let r = part.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0)) continue;
        let cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        // Measured with room around it: where the screen, a part of the page that scrolls, or a bar that stays put
        // would cut the touch short, it is brought to the middle first, as a person would scroll to it.
        const [x0, y0, x1, y1] = roomOf(part);
        if (cy - y0 < cfg.cap + 2 || y1 - cy < cfg.cap + 2 || cx - x0 < Math.min(cfg.cap + 2, r.width / 2) || x1 - cx < Math.min(cfg.cap + 2, r.width / 2) || barNear(part, cx, cy)) {
          remember(part);
          part.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
          r = part.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
        }
        const t = at(cx, cy);
        if (ownerOf(t) === el) { ax = cx; ay = cy; found = true; break; }
        if (part === el) under = t;
      }
      const box = el.getBoundingClientRect();
      if (!found) {
        const what = under ? tell(under) : 'off the screen';
        const row = targets.covered[what] = targets.covered[what] || { n: 0, such: [] };
        row.n++;
        if (row.such.length < 6) row.such.push(tell(el, '', true));
        return;
      }
      const mine = (x, y) => ownerOf(at(x, y)) === el;
      const own = [el, ...(el.labels || [])].map((part) => part.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
      const reach = {}, loose = { left: false, right: false, up: false, down: false };
      // A control cut by a clip-path of its own ends where the path does, on every side, and nothing snaps a path.
      const clipped = getComputedStyle(el).clipPath !== 'none', mineOff = clipped && cut.measured ? cut : bias;
      for (const [name, dx, dy] of SIDES) {
        const lo = reachOf(mine, ax, ay, dx, dy, cfg.cap + 1);
        if (lo === null) { reach[name] = cfg.cap; continue; }
        const from = dx ? ax : ay, way = dx || dy;
        // Just past where it stops answering: the screen may end there, and no pixel is lost or won at its edge.
        const qx = ax + dx * (lo + 1 / 16), qy = ay + dy * (lo + 1 / 16);
        if (qx < 0 || qy < 0 || qx >= vw || qy >= vh) { reach[name] = way < 0 ? from : (dx ? vw : vh) - from; continue; }
        // Or is the control still under the pointer there, beneath what took it?
        const beneath = doc.elementsFromPoint(qx, qy).some((t) => ownerOf(t) === el);
        const edge = from + way * (lo - (beneath ? tie[name] : mineOff[name]));
        const ownEdge = own.map((r) => r[name === 'up' ? 'top' : name === 'down' ? 'bottom' : name]).find((e) => (edge - e) * way >= -0.53 && (edge - e) * way <= (beneath ? 1.03 : 0.03));
        loose[name] = ownEdge === undefined && !clipped;
        reach[name] = Math.max(0, Math.abs((ownEdge === undefined ? edge : ownEdge) - from));
      }
      const { left, right, up, down } = reach;
      const w = r2(left + right), h = r2(up + down);
      targets.n++;
      if (!targets.least) targets.least = [w, h];
      targets.least = [Math.min(targets.least[0], w), Math.min(targets.least[1], h)];
      if (w >= cfg.cap + 4 && h >= cfg.cap + 4) return;
      // A small one, in full: what lies just past each short side (another control, or nothing of its own), and
      // whether the screen's edge is what cut it.
      const past = (dx, dy, far) => {
        const x = ax + dx * (far + 1.5), y = ay + dy * (far + 1.5);
        if (x < 0 || y < 0 || x >= vw || y >= vh) return 'the edge of the screen';
        const o = ownerOf(at(x, y));
        return o && o !== el ? tell(o, '', true) : '';
      };
      const beside = {};
      if (w < cfg.cap) { beside.left = past(-1, 0, left); beside.right = past(1, 0, right); }
      if (h < cfg.cap) { beside.above = past(0, -1, up); beside.below = past(0, 1, down); }
      targets.small.push({ el: tell(el, '', true), box: [r2(box.width), r2(box.height)], hit: [w, h], loose: [loose.left || loose.right, loose.up || loose.down], beside, clip: clipped });
    };

    // ---------------------------------------------------------------- the buttons' shapes (ASSERT 12)
    const shapes = new Map(), shaped = new Set(), others = {};
    const buttons = all('.lk-btn, .lk-icon, .btn, button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"]');
    const shape = (el) => {
      shaped.add(el);
      const kit = el.matches('.lk-btn, .lk-icon'), legacy = !kit && el.matches('.btn');
      if (!kit && !legacy) {
        const kind = el.matches('.lk-seg > *, .lk-tabs > *, [role="tab"]') ? 'tab' : el.matches('.lk-filters > *') ? 'chip' : el.matches('.lk-confirm-knob') ? 'knob'
          : el.matches('.lk-tabbar > *') ? 'bar item' : el.matches('.lnk') ? 'words as a link' : 'other';
        (others[kind] = others[kind] || { n: 0, such: [] }).n++;
        if (others[kind].such.length < 8 && !others[kind].such.includes(one(el))) others[kind].such.push(one(el));
        return;
      }
      const s = getComputedStyle(el);
      const row = { ranks: cfg.ranks.filter((r) => el.classList.contains(r)), icon: el.matches('.lk-icon'), legacy,
        radius: [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius], clip: s.clipPath,
        corner: s.getPropertyValue('corner-top-left-shape') || s.getPropertyValue('corner-shape') || '', height: r2(el.getBoundingClientRect().height) };
      const key = JSON.stringify(row);
      const had = shapes.get(key);
      if (had) had.n++; else shapes.set(key, { el: tell(el, '', true), ...row, n: 1 });
    };

    // ---------------------------------------------------------------- the first pass, where the view left the page
    await settled();
    const x0 = window.scrollX, y0 = window.scrollY;
    for (const el of pressable) if (drawn(el)) measure(el);
    putBack();
    window.scrollTo({ left: x0, top: y0, behavior: 'instant' });
    for (const el of buttons) if (drawn(el)) shape(el);

    // ---------------------------------------------------------------- the walk (ASSERT 2 and 6 at each position)
    const most = Math.max(0, doc.scrollingElement.scrollHeight - vh);
    let stops = [y0];
    if (cfg.walk === 'page') {
      stops = [];
      for (let y = 0; y < most; y += vh) stops.push(y);
      stops.push(most);
      if (!stops.includes(Math.round(y0))) stops.push(y0);
    } else if (cfg.walk === 'target' && cfg.target && frameOf(cfg.target).key === 'page') {
      const r = cfg.target.getBoundingClientRect(), from = Math.min(most, Math.max(0, r.top + y0)), to = r.bottom + y0;
      stops = [];
      for (let y = from; y < to - 1 && stops.length < 12; y += vh) stops.push(Math.min(most, y));
      stops = [...new Set(stops.length ? stops : [from])];
    }
    out.walk = { how: cfg.walk, from: r2(y0), height: doc.scrollingElement.scrollHeight, stops: [] };
    for (const y of stops) {
      if (Math.abs(window.scrollY - y) > 0.5) window.scrollTo({ left: x0, top: y, behavior: 'instant' });
      await settled();
      // What only shows here (a bar that comes once the top has gone) is measured and shaped here.
      let late = false;
      for (const el of pressable) if (!measured.has(el) && drawn(el)) { measure(el); late = true; }
      if (late) { putBack(); window.scrollTo({ left: x0, top: y, behavior: 'instant' }); await settled(); }
      for (const el of buttons) if (!shaped.has(el) && drawn(el)) shape(el);
      const stop = { y: r2(window.scrollY), glass: [], there: [], suns: [] };
      glass.forEach((row, i) => {
        const el = glassAt[i];
        place(row, el);
        if (!glassDrawn(row, el)) return;
        stop.there.push(i);
        if (!(row.blur > 0)) return;
        const box = row.pseudo === '::backdrop' ? [0, 0, vw, vh] : seen(el);
        if (!box) return;
        const t = at(box[0] + box[2] / 2, box[1] + box[3] / 2);
        stop.glass.push({ i, box, hit: !!t && (t === el || el.contains(t)) });
      });
      for (const el of suns) {
        if (!drawn(el)) continue;
        const box = seen(el);
        if (!box) continue;
        const t = at(box[0] + box[2] / 2, box[1] + box[3] / 2);
        const win = el.closest(cfg.windows);
        stop.suns.push({ el: tell(el, '', true), box, off: el.matches(':disabled, [aria-disabled="true"]'), hit: !!t && (t === el || el.contains(t) || ownerOf(t) === el),
          window: win && drawn(win) ? tell(win) : '' });
      }
      out.walk.stops.push(stop);
    }
    if (Math.abs(window.scrollY - y0) > 0.5) {
      window.scrollTo({ left: x0, top: y0, behavior: 'instant' });
      await settled();
    }
    out.glass = glass;
    out.targets = targets;
    out.shapes = [...shapes.values()];
    out.otherButtons = others;
    // Inside each open window on its own: every accent-filled control it draws, wherever it is scrolled to.
    out.windows = windowsOpen().map((win) => ({ el: tell(win), suns: suns.filter((el) => drawn(el) && el.closest(cfg.windows) === win).map((el) => tell(el, '', true)) }));

    // ---------------------------------------------------------------- ASSERT 10: the navigation's own fills
    const navs = new Map();
    for (const el of all(cfg.nav)) {
      const s = getComputedStyle(el);
      const key = [tell(el), s.backgroundColor, s.backgroundImage].join('|');
      const had = navs.get(key);
      if (had) had.n++; else navs.set(key, { el: tell(el, '', true), bg: s.backgroundColor, image: s.backgroundImage, n: 1 });
    }
    out.nav = [...navs.values()];

    // ---------------------------------------------------------------- ASSERT 4: something besides the colour
    const words = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const content = (el, p) => { const c = getComputedStyle(el, p).content; return !!c && !['none', 'normal', '""', "''"].includes(c); };
    const sign = (el) => [...el.querySelectorAll('svg, img')].some(drawn) || content(el, '::before') || content(el, '::after');
    const colour = { chips: { n: 0, bare: [] }, bars: { n: 0, bare: [] }, charts: [], payBars: [], chosen: [] };
    for (const el of all(cfg.chips)) {
      if (!drawn(el)) continue;
      colour.chips.n++;
      if (!words(el) && !sign(el)) colour.chips.bare.push({ el: tell(el), bg: getComputedStyle(el).backgroundColor });
    }
    for (const el of all(cfg.bars)) {
      if (!drawn(el)) continue;
      colour.bars.n++;
      let box = el.parentElement;
      for (let i = 0; i < 2 && box && box.children.length === 1; i++) box = box.parentElement;
      if (!box || !words(box)) colour.bars.bare.push({ el: tell(el) });
    }
    for (const svg of all('svg')) {
      if (!drawn(svg)) continue;
      const lines = [...svg.querySelectorAll('.nb-line')];
      if (lines.length) {
        let card = svg.parentElement;
        for (let i = 0; i < 4 && card && !card.querySelector('.nb-legend'); i++) card = card.parentElement;
        const legend = card && card.querySelector('.nb-legend');
        colour.charts.push({ el: tell(svg), lines: lines.map((l) => ({ dash: l.getAttribute('stroke-dasharray') || '', width: l.getAttribute('stroke-width') || '' })),
          legend: legend ? { hidden: legend.hidden || !drawn(legend), items: [...legend.querySelectorAll('li')].map((li) => {
            const key = li.querySelector('svg.nb-key line, svg.nb-key path');
            return { words: !!words(li), key: !!key, dash: key ? key.getAttribute('stroke-dasharray') || '' : '' };
          }) } : null });
      }
      if (svg.matches('.nb-pay-bar')) {
        let card = svg.parentElement;
        for (let i = 0; i < 4 && card && !card.querySelector('table.nb-pay'); i++) card = card.parentElement;
        const table = card && card.querySelector('table.nb-pay');
        colour.payBars.push({ el: tell(svg), fills: [...svg.querySelectorAll('g rect')].map((r) => r.getAttribute('fill') || ''),
          rows: table ? [...table.querySelectorAll('tbody tr')].filter((tr) => tr.querySelector('th')).map((tr) => {
            const spot = tr.querySelector('[data-kind]'), cells = tr.querySelectorAll('td');
            return { kind: spot ? spot.getAttribute('data-kind') : '', swatch: !!tr.querySelector('svg.nb-sw'), words: !!words(tr.querySelector('th')), share: !!(cells[1] && words(cells[1])) };
          }) : null });
      }
    }
    // A chosen state beside one that is not: what tells them apart besides the colour of their words.
    const CARRIERS = ['background-color', 'background-image', 'box-shadow', 'border-top-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-bottom-style',
      'outline-style', 'outline-width', 'font-weight', 'text-decoration-line', 'font-style', 'opacity'];
    // A ::before or ::after that draws nothing (a touch area, sized by the link's own width) is no mark: it counts where
    // it has words, a fill, a picture, a border or a shadow.
    const draws = (ps) => (ps.content !== '""' && ps.content !== '"" / ""') || !/^transparent$|,\s*0\)$|\/\s*0\)$/.test(ps.backgroundColor) || ps.backgroundImage !== 'none' || ps.boxShadow !== 'none'
      || ['top', 'right', 'bottom', 'left'].some((k) => parseFloat(ps.getPropertyValue(`border-${k}-width`)) > 0);
    const carried = (el) => {
      const s = getComputedStyle(el), v = {};
      for (const k of CARRIERS) v[k] = s.getPropertyValue(k);
      for (const p of ['::before', '::after']) {
        const ps = getComputedStyle(el, p);
        const there = ps.content !== 'none' && ps.content !== 'normal' && draws(ps);
        v[p] = there ? [ps.content, ps.backgroundColor, ps.width, ps.height].join(' ') : '';
      }
      v.marks = [...el.children].filter((c) => !/^(input|span|b|strong|em|small)$/i.test(c.tagName) && drawn(c)).length;
      return v;
    };
    const chosenSeen = new Map();
    for (const el of all(cfg.chosen)) {
      if (!drawn(el) || !el.parentElement) continue;
      const other = [...el.parentElement.children].find((sib) => sib !== el && sib.tagName === el.tagName && !sib.matches(cfg.chosen) && drawn(sib));
      if (!other) continue;
      const a = carried(el), b = carried(other);
      const differs = Object.keys(a).filter((k) => a[k] !== b[k]);
      // A label around a box or a dot that is drawn: the box says it, by the browser's own tick or by the kit's.
      const boxOf = (label) => {
        const box = label.matches('label') ? label.querySelector(':scope > input') : null;
        const r = box && drawn(box) ? box.getBoundingClientRect() : null;
        return r && r.width > 4 && r.height > 4 ? box : null;
      };
      const mine = boxOf(el), theirs = boxOf(other);
      if (mine && theirs) {
        if (getComputedStyle(mine).appearance !== 'none') differs.push('input: the browser\'s own mark');
        else { const x = carried(mine), y = carried(theirs); for (const k of Object.keys(x)) if (x[k] !== y[k]) differs.push('input ' + k); }
      }
      // What each holds, part for part: a fill, a line or a weight inside one and not the other.
      const parts = (node) => [...node.querySelectorAll('*')].filter(drawn);
      const pa = parts(el), pb = parts(other);
      if (pa.length === pb.length && pa.every((c, i) => c.tagName === pb[i].tagName)) {
        const within = pa.some((c, i) => { const x = carried(c), y = carried(pb[i]); return Object.keys(x).some((k) => k !== 'marks' && x[k] !== y[k]); });
        if (within) differs.push('inside');
      }
      const key = one(el.parentElement) + '>' + one(el) + '|' + differs.join(',');
      if (chosenSeen.has(key)) { chosenSeen.get(key).n++; continue; }
      // The colour of a mark inside (an icon drawn in currentColor) is a carrier too, when the words' colour is not.
      const inner = (node) => [...node.querySelectorAll('*')].filter(drawn).map((c) => getComputedStyle(c).color);
      chosenSeen.set(key, { el: tell(el, '', true), differs, colours: [getComputedStyle(el).color, getComputedStyle(other).color], inner: [inner(el), inner(other)], n: 1 });
    }
    colour.chosen = [...chosenSeen.values()];
    out.colour = colour;
    return out;
  } finally {
    probe.remove();
  }
}
