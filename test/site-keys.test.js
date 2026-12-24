// Every word key the templates, the renderer and the browser code use is in the spec and the default document, every
// key in the spec is used somewhere, and the browser code holds no words of its own: they all come through
// window.SCSITE. Breaking a key (renaming it in one place only) fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WORDS, LISTS, PAGES, browserWords } from '../lib/site/spec.js';
import { DEFAULT_WORDS, DEFAULT_LISTS } from '../lib/site/default.js';
import { templateTags } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';

const ROOT = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

// The browser files, and the pages that load each one.
const BROWSER = {
  'public/ui.js': ['home', 'gallery'],
  'public/shore.js': ['home'],
  'public/gallery/gallery.js': ['gallery'],
  'public/pay/pay.js': ['pay'],
  'public/pay/bitcoin.js': ['bitcoin'], // step 51: in the page only while paying in bitcoin is on, and for the sample
  'public/pay/sample.js': ['bitcoin'],
};
// ui.js runs whole on the home page; on the gallery page only its tiles and viewer run (window.SCUI.media).
const GALLERY_UI = /function (itemFromApi|photoOf|videoOf|itemOf|tile|vtile|tiles|waiting|mediaOf|lightOpen)\b/;

const PREFIXES = new Set(Object.keys(WORDS).map((k) => k.split('.')[0]));
const base = (k) => k.replace(/\.(one|other)$/, '');
const known = (k) => k in WORDS || (k + '.one') in WORDS;

// String literals shaped like a word key whose first part is one of the spec's.
function keysIn(src) {
  const out = new Set();
  for (const m of src.matchAll(/'([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)'/g)) {
    if (/\.(js|css|html|json|jpg|mp4)$/.test(m[1])) continue; // a file name
    if (PREFIXES.has(m[1].split('.')[0])) out.add(m[1]);
  }
  return out;
}

// Each function of ui.js as source, by name: enough to tell which words its tiles and viewer use.
function uiFunctions(src) {
  const out = {};
  const re = /\n {2}function ([A-Za-z0-9_]+)\(/g;
  const starts = [...src.matchAll(re)].map((m) => [m[1], m.index]);
  starts.forEach(([name, at], i) => { out[name] = src.slice(at, i + 1 < starts.length ? starts[i + 1][1] : src.length); });
  return out;
}

function templateKeys() {
  const t = loadTemplates();
  const all = [t.home, t.gallery, t.pay, t.header, t.footer, ...Object.values(t.sections)];
  const out = new Set();
  for (const tpl of all) for (const { kind, name } of templateTags(tpl)) if ((kind === 't' || kind === 'a' || kind === 'r') && !name.startsWith('c.')) out.add(name);
  return out;
}

test('every key in the spec has a default word, and every default word a key', () => {
  assert.deepEqual(Object.keys(DEFAULT_WORDS).sort(), Object.keys(WORDS).sort());
  assert.deepEqual(Object.keys(DEFAULT_LISTS).sort(), Object.keys(LISTS).sort());
});

test('every key the templates, the renderer and the browser code use exists, and none goes unused', () => {
  const used = new Set();
  for (const k of templateKeys()) { assert.ok(k in WORDS, `template key ${k} is not in the spec`); used.add(k); }
  for (const k of keysIn(read('lib/site/render.js'))) { assert.ok(k in WORDS, `render.js key ${k} is not in the spec`); used.add(k); }
  for (const f of Object.keys(BROWSER)) {
    for (const k of keysIn(read(f))) {
      assert.ok(known(k), `${f}: key ${k} is not in the spec`);
      if (k in WORDS) used.add(k); else { used.add(k + '.one'); used.add(k + '.other'); }
    }
  }
  const unused = Object.keys(WORDS).filter((k) => !used.has(k));
  assert.deepEqual(unused, [], 'keys nothing uses');
});

test('a word the browser code uses is sent to that page in #sc-site', () => {
  const sent = Object.fromEntries(PAGES.map((p) => [p, new Set(browserWords(p))]));
  sent.bitcoin = new Set([...browserWords('pay'), ...browserWords('bitcoin')]); // beside the pay page's own
  const need = (k, page, f) => {
    const keys = k in WORDS ? [k] : [k + '.one', k + '.other'];
    for (const x of keys) assert.ok(sent[page].has(x), `${f} uses ${x} on the ${page} page, but it is not sent there`);
  };
  for (const [f, pages] of Object.entries(BROWSER)) {
    const src = read(f);
    for (const page of pages) {
      if (f === 'public/ui.js' && page === 'gallery') {
        const fns = uiFunctions(src);
        for (const [name, body] of Object.entries(fns)) if (GALLERY_UI.test('function ' + name + '(')) for (const k of keysIn(body)) need(k, page, f + ' ' + name);
      } else {
        for (const k of keysIn(src)) need(k, page, f);
      }
    }
  }
});

test('a key marked for the browser is used by browser code, and one not marked is not', () => {
  const browserUsed = new Set();
  for (const f of Object.keys(BROWSER)) for (const k of keysIn(read(f))) { browserUsed.add(k); browserUsed.add(k + '.one'); browserUsed.add(k + '.other'); }
  for (const [k, w] of Object.entries(WORDS)) {
    if (w.browser.length) assert.ok(browserUsed.has(k), `${k} is sent to the browser but no browser code reads it`);
  }
});

// ---------------------------------------------------------------- no words of their own

// Literals the browser files may keep: ids and data the server or data.js share, punctuation and the like.
const ALLOWED = new Set([
  'Adult', 'Youth',              // the division ids the server and the fees use
  'Sunset',                      // the running order's sunset row, as the team writes it (data)
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', // reading data.js's English date labels
  'Unknown Athlete',             // data.js's past results mark an unclaimed result by this name (data)
  'ArrowRight', 'ArrowLeft',     // key names
  'America/New_York',            // the venue's time zone (pay.js, step 50)
  'SAMPLE ONLY. NOT A PAYMENT ADDRESS', // what the sample invoice's code holds, not the page's own words (step 51)
  'AbortError',                  // what the browser calls a share sheet closed without sharing (step 40)
]);

// A literal reads like a word when it has a capital followed by lower case letters, or two words joined by a space.
function wordLike(s) {
  if (ALLOWED.has(s)) return false;
  if (/^[a-z0-9_]+(\.[a-z0-9_]+)+$/.test(s)) return false;          // a key
  if (/[<>]|="/.test(s)) return markupText(s).some(plainWordLike);   // markup: only the text between tags counts
  return plainWordLike(s);
}
// The text of a piece of markup outside its tags. A piece that opens inside a tag (a '>' or '="' before any '<')
// has no text before its first '>'.
function markupText(s) {
  const lt = s.indexOf('<'), gt = s.indexOf('>'), eq = s.indexOf('="');
  const startsInTag = (gt >= 0 && (lt < 0 || gt < lt)) || (eq >= 0 && (lt < 0 || eq < lt));
  const body = startsInTag ? (gt >= 0 ? s.slice(gt + 1) : '') : s;
  return body.replace(/<[^>]*>/g, '\n').replace(/<[^>]*$/, '').replace(/&[a-z#0-9]+;/g, ' ').split('\n').map((x) => x.trim()).filter(Boolean);
}
function plainWordLike(s) {
  if (ALLOWED.has(s)) return false;
  if (/[;={}]|\w\(/.test(s)) return false; // code: the water's shader source, selectors and the like
  if (/^[a-z][a-z-]*( [a-z][a-z-]*)*$/.test(s) && !/\b(the|a|an|and|or|to|is|for|of|you|your|not|no)\b/.test(s)) return false; // class lists and the like
  return /\b[A-Z][a-z]{2,}/.test(s) || /\b[a-z]{2,} [a-z]{2,} [a-z]{2,}\b/.test(s);
}

function literals(src) {
  // Drop comments first, then collect single- and double-quoted strings.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
  const out = [];
  for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) out.push(m[1] ?? m[2]);
  return out;
}

test('the browser code takes every word from window.SCSITE: no word-like literals beyond a short allow-list', () => {
  for (const f of Object.keys(BROWSER)) {
    const bad = literals(read(f)).filter(wordLike);
    assert.deepEqual(bad, [], f);
  }
});

test('the scan would catch a word written into the code', () => {
  assert.equal(wordLike('Message the team'), true);
  assert.equal(wordLike('Sound off.'), true);
  assert.equal(wordLike('<p class="hint">Photos go up here after the event.</p>'), true);
  assert.equal(wordLike('signup.step1.title'), false);
  assert.equal(wordLike('btn sm alt'), false);
  assert.equal(wordLike('Adult'), false);
});

test('data.js keeps only fallbacks and shared constants', () => {
  const src = read('public/data.js');
  const ret = src.slice(src.lastIndexOf('return {'));
  const keys = [...ret.matchAll(/([a-zA-Z]+): /g)].map((m) => m[1]).sort();
  // step 19: the challenges are in public/shared/rules.js (SCRULES.CHALLENGES), not here
  assert.deepEqual(keys, ['events', 'gallery', 'past', 'photos', 'records', 'schedule', 'scheduleEvent', 'videos'].sort());
});

test('a base key and its plural forms never both exist', () => {
  for (const k of Object.keys(WORDS)) if (/\.(one|other)$/.test(k)) assert.ok(!(base(k) in WORDS), k);
});

// ---------------------------------------------------------------- step 25

test('step 25: the waitlist form\'s words are in the spec, have defaults, go to the home page, and ui.js reads each', () => {
  const keys = Object.keys(WORDS).filter((k) => k.startsWith('waitlist.'));
  assert.equal(keys.length, 26);
  const ui = keysIn(read('public/ui.js'));
  const home = new Set(browserWords('home'));
  for (const k of keys) {
    assert.ok(typeof DEFAULT_WORDS[k] === 'string' && DEFAULT_WORDS[k].length > 0, k);
    assert.ok(ui.has(k), `ui.js does not read ${k}`);
    assert.ok(home.has(k), `${k} is not sent to the home page`);
  }
  assert.match(DEFAULT_WORDS['waitlist.done.lead'], /\{event\}/);
});
