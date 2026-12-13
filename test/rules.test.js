// public/rules.js (window.SCRULES): the calendar the page follows, the featured event, and the result rules, which
// must agree with lib/challenges.js and with the challenges in public/data.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { CHALLENGES, CHALLENGE_IDS, VALUE_LIMITS, parseValue, formatValue, pointsFor, rankResults } from '../lib/challenges.js';
import { renderedPage } from './site-window.js';

function load(file) {
  const window = {};
  vm.runInNewContext(readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8'), { window, Intl }, { filename: file });
  return window;
}
const R = load('rules.js').SCRULES;
// Objects made inside the vm have that context's prototypes: compare them as plain data.
const plain = (v) => JSON.parse(JSON.stringify(v));
const SC = load('data.js').SC;
const at = (iso) => new Date(iso);

test('today is the day in New York, around midnight there and across daylight saving', () => {
  assert.equal(R.venueToday(at('2026-12-20T04:59:59Z')), '2026-12-19'); // 11:59:59 pm on Dec 19, EST
  assert.equal(R.venueToday(at('2026-12-20T05:00:00Z')), '2026-12-20'); // midnight
  assert.equal(R.venueToday(at('2026-07-01T03:59:00Z')), '2026-06-30'); // EDT: four hours behind
  assert.equal(R.venueToday(at('2026-07-01T04:00:00Z')), '2026-07-01');
});

test('listed: an event stays until the end of its day in New York, in the order given', () => {
  const events = [{ id: 'dec19', iso: '2026-12-19' }, { id: 'oct14', iso: '2026-10-14' }, { id: 'tampa', iso: '2027-04-10' }, { id: 'nodate' }];
  assert.deepEqual(R.listed(events, R.venueToday(at('2026-12-20T04:59:00Z'))).map((e) => e.id), ['dec19', 'tampa']);
  assert.deepEqual(R.listed(events, R.venueToday(at('2026-12-20T05:00:00Z'))).map((e) => e.id), ['tampa']);
  // the /api/events shape reads the same way
  assert.equal(R.listed([{ slug: 'a', event_date: '2026-12-19' }], '2026-12-19').length, 1);
  assert.equal(R.listed([], '2026-12-19').length, 0);
  assert.equal(R.listed(null, '2026-12-19').length, 0);
});

test('featured: the earliest open event ahead, else the earliest closed one, else nothing', () => {
  const dec19 = { id: 'dec19', iso: '2026-12-19', status: 'open' };
  const jan16 = { id: 'jan16', iso: '2027-01-16', status: 'open' };
  const tampa = { id: 'tampa', iso: '2027-04-10', status: 'closed' };
  const early = { id: 'early', iso: '2026-12-12', status: 'closed' };
  const draft = { id: 'draft', iso: '2026-12-11', status: 'draft' };
  // order in the list does not matter, and an earlier closed event does not win over an open one
  assert.equal(R.featured([tampa, jan16, early, dec19, draft], '2026-12-10').id, 'dec19');
  // Dec 19 leads all of its own day, then the next open one
  assert.equal(R.featured([dec19, jan16, tampa], R.venueToday(at('2026-12-20T04:59:00Z'))).id, 'dec19');
  assert.equal(R.featured([dec19, jan16, tampa], R.venueToday(at('2026-12-20T05:00:00Z'))).id, 'jan16');
  // no open one ahead: the earliest closed one
  assert.equal(R.featured([tampa, early], '2026-12-11').id, 'early');
  assert.equal(R.featured([tampa, dec19], '2026-12-20').id, 'tampa');
  // nothing ahead, or only drafts and past events
  assert.equal(R.featured([dec19], '2026-12-20'), null);
  assert.equal(R.featured([draft, { id: 'p', iso: '2027-01-01', status: 'past' }], '2026-12-10'), null);
  assert.equal(R.featured([], '2026-12-10'), null);
});

test('values: "1:18", "118" and "78" are 78 seconds; bad input is refused; the same answers as the server', () => {
  for (const s of ['1:18', '118', '78', ' 1:18 ']) assert.deepEqual(plain(R.parseValue('time', s)), { ok: true, value: 78 }, s);
  assert.deepEqual(plain(R.parseValue('reps', '55')), { ok: true, value: 55 });
  for (const s of ['', '0', '0:00', '1:60', '60:00', '1.18', '1:8', '-5', 'abc', '12345', '1::18']) assert.equal(R.parseValue('time', s).ok, false, s);
  for (const s of ['', '0', '1000', '5.5', '-1', 'ten']) assert.equal(R.parseValue('reps', s).ok, false, s);
  assert.equal(R.parseValue('miles', '5').ok, false);
  // every input the server reads, the page reads the same, with the same message
  const inputs = ['1:18', '118', '78', '0:01', '59:59', '5959', '3599', '0', '1:60', '999', '1000', '1', '12', 'x', ' 82 ', '', '3:43'];
  for (const c of CHALLENGE_IDS) {
    for (const s of inputs) assert.deepEqual(plain(R.parseValue(CHALLENGES[c].unit, s)), parseValue(c, s), `${c} ${JSON.stringify(s)}`);
    for (const v of [1, 9, 60, 78, 223, 999, 3599]) assert.equal(R.formatValue(CHALLENGES[c].unit, v), formatValue(c, v), `${c} ${v}`);
  }
  assert.deepEqual(plain(R.LIMITS), plain(VALUE_LIMITS));
});

test('ranking: ties share a place and points, the next place skips, unclaimed rows rank too: as the server ranks', () => {
  const rows = [
    { id: 'a', name: 'Ava R.', value: 80 }, { id: 'b', name: null, value: 78 }, { id: 'c', name: 'Dee K.', value: 78 },
    { id: 'd', name: 'ben s.', value: 78 }, { id: 'e', name: 'Cal P.', value: 95 },
  ];
  const page = R.rank(rows, 'low');
  assert.deepEqual(page.map((r) => [r.id, r.place, r.points]), [['d', 1, 10], ['c', 1, 10], ['b', 1, 10], ['a', 4, 7], ['e', 5, 6]]);
  const server = rankResults('run', rows);
  assert.deepEqual(page.map((r) => [r.id, r.place, r.points]), server.map((r) => [r.id, r.place, r.points]));
  assert.deepEqual(R.rank(rows, 'high').map((r) => r.id), rankResults('pushups', rows).map((r) => r.id));
  for (let p = 1; p <= 14; p++) assert.equal(R.points(p), pointsFor(p));
  assert.equal(R.points(1), 10);
  assert.equal(R.points(12), 1);
  assert.equal(R.beats('low', 77, 78), true);
  assert.equal(R.beats('low', 78, 78), false);
  assert.equal(R.beats('high', 83, 82), true);
});

test('the challenges in data.js are the server\'s four, with the same name, unit and best', () => {
  assert.deepEqual(Object.keys(SC.challenges), CHALLENGE_IDS);
  for (const c of CHALLENGE_IDS) {
    assert.equal(SC.challenges[c].name, CHALLENGES[c].name, c);
    assert.equal(SC.challenges[c].unit, CHALLENGES[c].unit, c);
    assert.equal(SC.challenges[c].best, CHALLENGES[c].best, c);
  }
});

test('the page and the portal load rules.js before the code that uses it, and it holds no keys or calls', async () => {
  const src = readFileSync(new URL('../public/rules.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\bfetch\s*\(|XMLHttpRequest|createClient|sendBeacon|^\s*import\s/m);
  const order = (html, before, after) => {
    const i = html.indexOf(`src="${before}"`);
    const j = html.indexOf(`src="${after}"`);
    assert.ok(i > 0 && j > i, `${before} loads before ${after}`);
  };
  order(await renderedPage('home'), 'rules.js', 'ui.js');
  order(await renderedPage('home'), 'site.js', 'data.js');
  order(readFileSync(new URL('../public/admin/index.html', import.meta.url), 'utf8'), '/rules.js', '/admin/admin.js');
});

// Step 15: which questions a form asks, the same in the browser (SCRULES.questionsFor) as on the server (lib/forms.js).
test('questionsFor agrees with lib/forms.js for every scope, division and event', async () => {
  const { questionsFor } = await import('../lib/forms.js');
  const q = (id, over) => ({ id, label: id, type: 'short', required: false, ...over });
  const form = { questions: [
    q('a', { ask: 'signup', events: [] }), q('b', { ask: 'signup', events: ['jan16'] }), q('c', { ask: 'person', people: 'everyone', events: [] }),
    q('d', { ask: 'person', people: 'adults', events: ['dec19', 'jan16'] }), q('e', { ask: 'person', people: 'youth', events: [] }), q('f', { ask: 'person', events: [] }),
    q('g', {}), null, 'x', q('h', { events: 'dec19' }),
  ] };
  for (const event of [undefined, null, 'dec19', 'jan16', 'feb20']) {
    for (const division of [undefined, null, '', 'adult', 'youth', 'ADULT', 'other']) {
      const opts = { event, division };
      assert.deepEqual(plain(R.questionsFor(form, opts)).map((x) => x.id), questionsFor(form, opts).map((x) => x.id), JSON.stringify(opts));
      assert.deepEqual(plain(R.questionsFor(form.questions, opts)).map((x) => x.id), questionsFor(form.questions, opts).map((x) => x.id));
    }
  }
  assert.deepEqual(plain(R.questionsFor(null)), []);
  assert.deepEqual(plain(R.questionsFor({ questions: 'x' })), []);
  // and the two are the same text, apart from how each file declares it
  const body = (src) => /function questionsFor\(form, opts\) \{([\s\S]*?)\n {0,2}\}\n/.exec(src)[1].replace(/\s+/g, ' ').trim();
  const server = readFileSync(new URL('../lib/forms.js', import.meta.url), 'utf8');
  const browser = readFileSync(new URL('../public/rules.js', import.meta.url), 'utf8');
  assert.equal(body(browser), body(server));
});
