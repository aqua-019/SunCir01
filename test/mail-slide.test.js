// Slide to confirm in the email composer (step 34): the real composer (public/admin/portal-email.js), with the real
// SCDOM (dom.js) and the kit's slide (look.js), run in Node on a small page of its own. Writing, previewing, a tap on
// the knob and a drag that stops short send nothing; Enter or Space on the knob, or a drag past 90%, sends the message
// once, with the preview's count as expected_count; a change after the preview takes the slide away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const SOURCES = ['public/admin/dom.js', 'public/look.js', 'public/admin/portal-email.js'].map((p) => [p, read(p)]);

// ---------------------------------------------------------------- a small page
// Enough of the DOM for these three files: elements, text, attributes, events that bubble, and the selectors they use
// (tag, #id, .class, [attr], [attr="v"], [attr^="v"], :checked, lists and descendants). Anything else matches nothing.
class Text {
  constructor(t) { this.nodeType = 3; this.data = String(t); this.parentNode = null; }
  get textContent() { return this.data; }
}
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.nodeType = 1; this.attrs = new Map(); this.childNodes = []; this.parentNode = null;
    this.listeners = {}; this.value = ''; this.checked = false; this.disabled = false; this.hidden = false;
    this.style = { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } };
    const el = this;
    this.classList = {
      contains: (c) => el.className.split(/\s+/).includes(c),
      add: (c) => { if (!el.classList.contains(c)) el.className = (el.className + ' ' + c).trim(); },
      remove: (c) => { el.className = el.className.split(/\s+/).filter((x) => x !== c).join(' '); },
    };
  }
  get className() { return this.attrs.get('class') || ''; }
  set className(v) { this.attrs.set('class', String(v)); }
  get id() { return this.attrs.get('id') || ''; }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  get nextSibling() { const s = this.parentNode && this.parentNode.childNodes; return s ? s[s.indexOf(this) + 1] || null : null; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.childNodes.forEach((n) => { n.parentNode = null; }); this.childNodes = []; if (v !== '' && v != null) this.appendChild(new Text(v)); }
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
    if (k === 'checked') this.checked = true;
    if (k === 'disabled') this.disabled = true;
    if (k === 'hidden') this.hidden = true;
  }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
  insertBefore(n, ref) {
    if (!ref) return this.appendChild(n);
    if (n.parentNode) n.parentNode.removeChild(n);
    n.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(ref), 0, n); return n;
  }
  removeChild(n) { this.childNodes = this.childNodes.filter((c) => c !== n); n.parentNode = null; return n; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  addEventListener(type, fn, opts) { (this.listeners[type] ||= []).push({ fn, once: !!(opts && opts.once) }); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((l) => l.fn !== fn); }
  dispatchEvent(e) {
    e.target ||= this;
    for (let x = this; x; x = e.bubbles ? x.parentNode : null) {
      e.currentTarget = x;
      for (const l of [...(x.listeners[e.type] || [])]) { if (l.once) x.removeEventListener(e.type, l.fn); l.fn.call(x, e); }
    }
    return true;
  }
  focus() { doc.activeElement = this; }
  blur() {}
  scrollIntoView() {}
  setPointerCapture() {}
  getClientRects() { return [1]; }
  getBoundingClientRect() { return this.classList.contains('lk-confirm-knob') ? { left: 4, width: 40 } : { left: 0, width: 348 }; }
  closest(sel) { for (let x = this; x && x.nodeType === 1; x = x.parentNode) if (matches(x, sel)) return x; return null; }
  matches(sel) { return matches(this, sel); }
  querySelectorAll(sel) { const out = []; walk(this, (n) => { if (matches(n, sel)) out.push(n); }); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
function walk(root, fn) { for (const c of root.children) { fn(c); walk(c, fn); } }
function compound(el, part) {
  const m = /^([a-z0-9*]+)?((?:#[\w-]+|\.[\w-]+|\[[^\]]+\]|:[\w-]+)*)$/i.exec(part);
  if (!m) return false;
  if (m[1] && m[1] !== '*' && el.tagName !== m[1].toUpperCase()) return false;
  for (const t of m[2].match(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|:[\w-]+/g) || []) {
    if (t[0] === '#' && el.id !== t.slice(1)) return false;
    if (t[0] === '.' && !el.classList.contains(t.slice(1))) return false;
    if (t[0] === ':' && !(t === ':checked' && el.checked)) return false;
    if (t[0] === '[') {
      const a = /^\[([\w-]+)(?:(\^?=)"?([^"]*)"?)?\]$/.exec(t);
      if (!a || !el.hasAttribute(a[1])) return false;
      const v = el.getAttribute(a[1]);
      if (a[2] === '=' && v !== a[3]) return false;
      if (a[2] === '^=' && !v.startsWith(a[3])) return false;
    }
  }
  return true;
}
function matches(el, sel) {
  return sel.split(',').some((one) => {
    const parts = one.trim().split(/\s+/);
    if (parts.includes('>') || !compound(el, parts.at(-1))) return false;
    let x = el.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (x && x.nodeType === 1 && !compound(x, parts[i])) x = x.parentNode;
      if (!x || x.nodeType !== 1) return false;
      x = x.parentNode;
    }
    return true;
  });
}
let doc;
function newDocument() {
  const html = new El('html'), body = new El('body');
  html.appendChild(body);
  return {
    readyState: 'complete', documentElement: html, body, activeElement: body,
    createElement: (t) => new El(t), createTextNode: (t) => new Text(t),
    querySelector: (s) => html.querySelector(s), querySelectorAll: (s) => html.querySelectorAll(s),
    getElementById: (id) => html.querySelector(`#${id}`), addEventListener() {},
  };
}
class CustomEvent { constructor(type, init = {}) { this.type = type; this.bubbles = !!init.bubbles; this.detail = init.detail; } preventDefault() {} }
const ev = (type, more = {}) => ({ type, bubbles: true, preventDefault() {}, ...more });
const flush = () => new Promise((r) => setImmediate(r));

// ---------------------------------------------------------------- the composer, open on an event with three sign-ups
function composer({ emails = 3 } = {}) {
  doc = newDocument();
  const slot = doc.createElement('div');
  slot.setAttribute('data-bind', 'ev-mail');
  doc.body.appendChild(slot);
  const sent = [], previews = [];
  const reg = {}, watchers = {};
  const P = {
    add: (o) => Object.assign(reg, o),
    share: (k, v) => { reg[k] = v; (watchers[k] || []).forEach((f) => f(v)); },
    watch: (k, f) => { (watchers[k] ||= []).push(f); },
    late: (k) => (...a) => (reg[k] ? reg[k](...a) : undefined),
    state: { screen: 'event', me: { role: 'owner' } },
    bound: (name) => doc.querySelectorAll(`[data-bind="${name}"]`),
    messageFor: () => 'Something went wrong.', status() {}, note() {}, loading() {}, loaded() {}, handled: () => false,
    failed() {}, busy() {}, setEmailNotice() {}, reasonText: (x) => x, IDLE_MAX: 5, resumeText: (x) => x, limitText: (x) => x,
    pause: () => new Promise(() => {}),
  };
  const A = {
    newId: () => `req-${previews.length}`,
    errorOf: () => ({ code: '' }),
    emailPreview: (msg) => {
      previews.push(msg);
      return Promise.resolve({ ok: true, data: { emails, signups: 3, shared: 0, left_out: [], email: { configured: true },
        daily: { limit: 100, sent_today: 0, fits: true }, test_to: 'owner@example.com',
        preview: { to: 'ana@example.com', subject: msg.subject, text: msg.body } } });
    },
    emailSend: (msg, requestId, expected) => {
      sent.push({ msg: JSON.parse(JSON.stringify(msg)), requestId, expected });
      return Promise.resolve({ ok: true, data: { id: 'm1', counts: { total: expected, sent: 0, failed: 0, not_sent: 0, queued: expected } } });
    },
    emailContinue: () => new Promise(() => {}),
  };
  const context = { document: doc, setTimeout, clearTimeout, setImmediate, Promise, Intl, JSON, console, CustomEvent,
    getComputedStyle: () => ({ paddingLeft: '4px' }), SCADMIN: A, SCPORTAL: P, SCRULES: { momentOf: (x) => x } };
  context.window = context;
  vm.createContext(context);
  for (const [name, src] of SOURCES) vm.runInContext(src, context, { filename: name });
  const regs = ['a', 'b', 'c'].map((id) => ({ id, payment_status: 'unpaid', people: [{ name: id.toUpperCase() }] }));
  const event = { slug: 'jun15', part: 'signups', data: { registrations: regs, email: { configured: true } }, mail: reg.freshMail('entrants') };
  event.mail.open = true;
  P.share('ev', event);
  reg.drawMail();
  const box = slot.querySelector('section.mail');
  const q = (s) => box.querySelector(s);
  const type = (sel, text) => { const f = q(sel); f.value = text; f.dispatchEvent(ev('input')); };
  return {
    box, q, sent, previews, type,
    async preview() { q('[data-part="preview-btn"]').dispatchEvent(ev('click', { detail: 1 })); await flush(); },
    slide: () => q('.lk-confirm'),
    knob: () => q('.lk-confirm-knob'),
  };
}

async function written(c) {
  c.type('#mail-subject', 'Parking moves to 2nd Street');
  c.type('#mail-body', 'Park on 2nd Street this Saturday.');
  await c.preview();
}

test('slide to send: writing and previewing send nothing; the slide carries the preview\'s count in its words', async () => {
  const c = composer();
  assert.equal(c.slide(), null, 'no slide before a preview');
  await written(c);
  assert.equal(c.previews.length, 1);
  assert.equal(c.sent.length, 0, 'a preview sends nothing');
  assert.equal(c.knob().getAttribute('aria-label'), 'Send 3 emails');
  assert.equal(c.q('.lk-confirm-label').textContent, 'Slide to send 3 emails');
  assert.equal(c.q('[data-part="preview"]').querySelectorAll('button').map((b) => b.textContent).join('|'), 'Send a test to me|›',
    'no Send button beside the slide: the slide is the only way to send to many');
});

test('slide to send: a tap on the knob and a drag that stops short of 90% send nothing', async () => {
  const c = composer();
  await written(c);
  c.knob().dispatchEvent(ev('click', { detail: 1 }));
  assert.equal(c.sent.length, 0, 'a tap only nudges the knob');
  await new Promise((r) => setTimeout(r, 300)); // the nudge springs back
  // the track is 348 wide with 4 of padding each side and a 40 knob: 300 to travel
  c.knob().dispatchEvent(ev('pointerdown', { clientX: 10, button: 0, pointerId: 1 }));
  c.knob().dispatchEvent(ev('pointermove', { clientX: 10 + 0.85 * 300 }));
  c.knob().dispatchEvent(ev('pointerup', {}));
  c.knob().dispatchEvent(ev('click', { detail: 1 }));
  await flush();
  assert.equal(c.sent.length, 0, 'a drag to 85% springs back');
  assert.equal(c.slide().hasAttribute('data-lk-done'), false);
});

test('slide to send: Enter or Space on the knob sends once, with the preview\'s count as expected_count', async () => {
  const c = composer();
  await written(c);
  const knob = c.knob();
  knob.dispatchEvent(ev('click', { detail: 0 }));
  knob.dispatchEvent(ev('click', { detail: 0 }));
  await flush();
  assert.equal(c.sent.length, 1, 'sent once');
  const [s] = c.sent;
  assert.equal(s.expected, 3);
  assert.equal(s.requestId, 'req-1', 'the request id made with the preview');
  assert.deepEqual([s.msg.event, s.msg.audience, s.msg.subject, s.msg.body, s.msg.include_pass],
    ['jun15', 'all', 'Parking moves to 2nd Street', 'Park on 2nd Street this Saturday.', false]);
  assert.deepEqual(s.msg, JSON.parse(JSON.stringify(c.previews[0])), 'the message as previewed');
});

test('slide to send: a drag past 90% sends, and the count is the preview\'s, not one worked out on the page', async () => {
  const c = composer({ emails: 2 });
  await written(c);
  assert.equal(c.knob().getAttribute('aria-label'), 'Send 2 emails', 'three sign-ups, two addresses: the preview says 2');
  c.knob().dispatchEvent(ev('pointerdown', { clientX: 10, button: 0, pointerId: 1 }));
  c.knob().dispatchEvent(ev('pointermove', { clientX: 10 + 0.95 * 300 }));
  c.knob().dispatchEvent(ev('pointerup', {}));
  await flush();
  assert.equal(c.sent.length, 1);
  assert.equal(c.sent[0].expected, 2);
});

test('slide to send: a change after the preview takes the slide away, so nothing goes until it is previewed again', async () => {
  const c = composer();
  await written(c);
  const old = c.knob();
  c.type('#mail-subject', 'Parking moves to 3rd Street');
  assert.equal(c.slide(), null, 'the slide goes with the stale preview');
  assert.match(c.q('[data-part="preview"]').textContent, /Preview it again before you send it/);
  old.dispatchEvent(ev('click', { detail: 0 }));
  await flush();
  assert.equal(c.sent.length, 0, 'the old knob, no longer on the page, sends nothing');
  await c.preview();
  c.knob().dispatchEvent(ev('click', { detail: 0 }));
  await flush();
  assert.equal(c.sent.length, 1);
  assert.equal(c.sent[0].msg.subject, 'Parking moves to 3rd Street');
});
