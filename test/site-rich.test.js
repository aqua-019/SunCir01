// The site document's tiny markup: public/shared/rich.js, the one copy (step 19), which lib/site/rich.js re-exports for
// the server and public/site.js reads in the browser (window.SCRICH, SCSITE.render).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as R from '../lib/site/rich.js';
import { WORDS } from '../lib/site/spec.js';
import { DEFAULT_WORDS, DEFAULT_LISTS } from '../lib/site/default.js';
import { pageWindow, SHARED } from './site-window.js';

function loadSite(data, errors = []) {
  const window = pageWindow();
  const document = { getElementById: (id) => (id === 'sc-site' && data !== undefined ? { textContent: data } : null) };
  const console = { error: (...a) => errors.push(a) };
  vm.runInNewContext(readFileSync(new URL('../public/site.js', import.meta.url), 'utf8'), { window, document, console }, { filename: 'site.js' });
  return window.SCSITE;
}
const plain = (v) => JSON.parse(JSON.stringify(v));

const NASTY = [
  '<script>alert(1)</script>',
  '"onmouseover=alert(1) x="',
  "it's & <b>bold</b> > that",
  '[click](javascript:alert(1))',
  '[click](JavaScript:alert(1))',
  '[click](data:text/html,hi)',
  '[click](//evil.example/x)',
  '[click](https://ok.example/"onclick=x)',
  '[click](/gallery" onclick="x)',
  '[a](#board)[b](#faq)',
  '**unclosed', '==unclosed', '****', '====', '**a==b**', '**a\nb**', '[x](#)', '[x]()', '[]()', '[x](#9)',
  'line\nbreak\n\nthere',
  '{name} and {missing} and {Name} and {1x}',
  '**{n}** ==={x}== [go {n}](#crew)',
  '   tabs\tand nul',
];

const NAMES = ['escText', 'escAttr', 'safeHref', 'parse', 'text', 'rich', 'fill', 'placeholders', 'pick', 'hideLinks'];

test('one copy: lib/site/rich.js is public/shared/rich.js, and SCSITE.render is the window.SCRICH the module sets', async () => {
  const shared = await import('../public/shared/rich.js');
  const S = loadSite('{"words":{},"lists":{}}');
  assert.deepEqual(Object.keys(R).sort(), [...NAMES].sort());
  assert.deepEqual(Object.keys(S.render).sort(), [...NAMES].sort());
  for (const name of NAMES) {
    assert.equal(R[name], shared[name], name);
    assert.equal(S.render[name], SHARED.SCRICH[name], name);
    assert.equal(String(SHARED.SCRICH[name]), String(shared[name]), name);
  }
});

test('every rich word in the default document and the nasty cases draw the same in the browser as on the server', () => {
  const S = loadSite('{"words":{},"lists":{}}');
  const corpus = [...Object.values(DEFAULT_WORDS), ...NASTY];
  const vars = { n: 3, x: '<i>', name: 'Ana & "Bo"', prize: '$100', minutes: 60 };
  const html = { button: '<button>B</button>', event: '<span data-sc-bind="restitle">Oct</span>' };
  for (const s of corpus) {
    assert.equal(S.render.rich(s, vars, html), R.rich(s, vars, html), s);
    assert.equal(S.render.text(s, vars, html), R.text(s, vars, html), s);
    assert.equal(S.render.fill(s, vars), R.fill(s, vars), s);
    assert.deepEqual(plain(S.render.parse(s)), plain(R.parse(s)), s);
    assert.deepEqual(plain(S.render.placeholders(s)), R.placeholders(s), s);
    assert.equal(S.render.escAttr(s), R.escAttr(s), s);
    assert.equal(S.render.safeHref(s), R.safeHref(s), s);
  }
});

test('the marks: bold, gold, links to a section, a site path or https, line breaks', () => {
  assert.equal(R.rich('Four challenges. ==One sunset.=='), 'Four challenges. <span>One sunset.</span>');
  assert.equal(R.rich('A **B** c'), 'A <b>B</b> c');
  assert.equal(R.rich('[See every photo and video](/gallery)'), '<a class="lnk in" href="/gallery">See every photo and video</a>');
  assert.equal(R.rich('[Results](#board), [FAQ](#faq)'), '<a class="lnk in" href="#board">Results</a>, <a class="lnk in" href="#faq">FAQ</a>');
  assert.equal(R.rich('[Podcast](https://sunset-circuit.com/podcast)'), '<a class="lnk in" href="https://sunset-circuit.com/podcast">Podcast</a>');
  assert.equal(R.rich('a\nb'), 'a<br>b');
  assert.equal(R.rich(DEFAULT_WORDS['footer.tagline']), 'Race. Recharge. Rise.<br>Oceanfront Park, 429 1st St S<br>Jacksonville Beach, FL 32250');
});

test('everything else is escaped: <script> is text, javascript: is never a link, quotes cannot leave an attribute', () => {
  assert.equal(R.rich('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(R.text('<b>bold</b>'), '&lt;b&gt;bold&lt;/b&gt;');
  assert.equal(R.rich('[x](javascript:alert(1))'), '[x](javascript:alert(1))');
  assert.ok(!R.rich('[x](JavaScript:alert(1))').includes('href'));
  assert.ok(!R.rich('[x](//evil.example)').includes('href'));
  assert.ok(!R.rich('[x](https://a.example/"onclick=y)').includes('href'));
  assert.ok(!R.rich('[x](/gallery"x)').includes('href'));
  assert.equal(R.escAttr('"onmouseover=x'), '&quot;onmouseover=x');
  assert.equal(R.text('a & b > c'), 'a &amp; b &gt; c');
  // a mark never carries markup through: its insides are escaped too
  assert.equal(R.rich('**<i>x</i>**'), '<b>&lt;i&gt;x&lt;/i&gt;</b>');
  assert.equal(R.rich('[<img src=x onerror=y>](#faq)'), '<a class="lnk in" href="#faq">&lt;img src=x onerror=y&gt;</a>');
});

test('unclosed or nested marks show as typed, and parse says what was wrong', () => {
  assert.equal(R.rich('**open'), '**open');
  assert.equal(R.rich('==open'), '==open');
  assert.equal(R.rich('**a==b**'), '**a==b**');
  assert.equal(R.rich('**a\nb**'), '**a<br>b**');
  assert.deepEqual(R.parse('**open').bad, [{ code: 'bad_markup', mark: '**' }]);
  assert.deepEqual(R.parse('[x](javascript:y)').bad, [{ code: 'bad_link', href: 'javascript:y' }]);
  assert.deepEqual(R.parse('fine **b** ==g== [l](#faq)\n').bad, []);
});

test('placeholders: vars are escaped, html goes in as built, unknown ones stay as typed', () => {
  assert.equal(R.text('Hi {name}', { name: '<b>Ana</b>' }), 'Hi &lt;b&gt;Ana&lt;/b&gt;');
  assert.equal(R.text('{n} spots', null, { n: '<b class="num">3</b>' }), '<b class="num">3</b> spots');
  assert.equal(R.text('{left} of {cap}', { left: 2 }), '2 of {cap}');
  assert.equal(R.fill('{n} days to go', { n: 12 }), '12 days to go');
  assert.equal(R.fill('{n} days', { n: 0 }), '0 days');
  assert.equal(R.fill('{n} days', { n: null }), '{n} days');
  assert.deepEqual(R.placeholders('{a} {b} {a} {B} {1}'), ['a', 'b']);
  assert.equal(R.rich('**{n}** left', { n: '<x>' }), '<b>&lt;x&gt;</b> left');
});

test('plurals: key.one for one, key.other for the rest, the key itself when it has no plural', () => {
  const words = { 'pay.who.adults.one': '{n} adult', 'pay.who.adults.other': '{n} adults', 'pay.who.youth': '{n} youth' };
  assert.equal(R.pick(words, 'pay.who.adults', { n: 1 }), '{n} adult');
  assert.equal(R.pick(words, 'pay.who.adults', { n: 2 }), '{n} adults');
  assert.equal(R.pick(words, 'pay.who.adults', { n: 0 }), '{n} adults');
  assert.equal(R.pick(words, 'pay.who.youth', { n: 1 }), '{n} youth');
  assert.equal(R.pick(words, 'pay.who.adults', {}), undefined);
  // every plural in the spec has both forms and the same placeholders
  for (const k of Object.keys(WORDS)) {
    const m = /^(.*)\.(one|other)$/.exec(k);
    if (!m) continue;
    const other = m[1] + (m[2] === 'one' ? '.other' : '.one');
    assert.ok(WORDS[other], 'plural without its other form: ' + k);
    if (m[2] === 'other') assert.ok(WORDS[k].vars.includes('n'), 'a plural takes {n}: ' + k);
    assert.ok(!WORDS[m[1]], 'a plural and a plain word share a key: ' + m[1]);
  }
});

test('SCSITE reads the page block: t, rich, list, plurals, and a missing word shows its key once in the log', () => {
  const errors = [];
  const data = JSON.stringify({ words: { 'a.b': 'Hello {name}', 'c.one': '{n} spot', 'c.other': '{n} spots', 'r': '**{n}** [go](#faq)' }, lists: { prize: { amount: 100 } } });
  const S = loadSite(data, errors);
  assert.equal(S.t('a.b', { name: '<Ana>' }), 'Hello <Ana>'); // plain text: for textContent and toasts
  assert.equal(S.t('c', { n: 1 }), '1 spot');
  assert.equal(S.t('c', { n: 4 }), '4 spots');
  assert.equal(S.rich('r', null, { n: '<b class="num">2</b>' }), '<b><b class="num">2</b></b> <a class="lnk in" href="#faq">go</a>');
  assert.deepEqual(plain(S.list('prize')), { amount: 100 });
  assert.equal(S.list('nope'), null);
  assert.equal(S.t('not.there'), 'not.there');
  S.t('not.there');
  assert.deepEqual(errors, [['site_word_missing', 'not.there']]);
});

test('SCSITE with no block, or one that does not parse, still answers and logs a code', () => {
  const errors = [];
  const S = loadSite('{not json', errors);
  assert.equal(S.t('x.y'), 'x.y');
  assert.deepEqual(errors[0], ['site_data_unreadable']);
  const S2 = loadSite(undefined);
  assert.equal(S2.list('faq'), null);
});

test('the default lists that carry placeholders use only the ones their field allows', () => {
  for (const g of DEFAULT_LISTS.faq) for (const it of g.items) {
    for (const p of R.placeholders(it.a)) assert.ok(['prize', 'minutes'].includes(p), it.id + ' uses {' + p + '}');
  }
});
