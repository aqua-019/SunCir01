// public/shared/rules.js (step 19): the one copy of the rules the page, the portal and the server follow: the calendar,
// the featured event, the four challenges and the result rules, the banner's days and which questions a form asks.
// Imported directly here; lib/challenges.js and lib/forms.js take their rules from it, and a browser gets it as
// window.SCRULES (SHARED, made the way a page makes it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as R from '../public/shared/rules.js';
import { CHALLENGES, CHALLENGE_IDS, parseValue, formatValue, rankResults, better, isValue } from '../lib/challenges.js';
import { SHARED } from './site-window.js';

const plain = (v) => JSON.parse(JSON.stringify(v));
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
  assert.deepEqual(plain(R.LIMITS), { time: { min: 1, max: 3599 }, reps: { min: 1, max: 999 } });
  assert.equal(R.formatValue('time', 78), '1:18');
  assert.equal(R.formatValue('time', 223), '3:43');
  assert.equal(R.formatValue('time', 9), '0:09');
  assert.equal(R.formatValue('reps', 55), '55');
  for (const v of [1.5, NaN, Infinity, '78', null]) assert.equal(R.formatValue('time', v), '', String(v));
  // the server's copy is keyed by challenge: anything but the four is refused
  assert.deepEqual(parseValue('miles', '5'), { ok: false, message: 'Pick a challenge.' });
  assert.equal(formatValue('miles', 78), '');
  assert.equal(formatValue('toString', 78), '');
  assert.equal(isValue('run', 3599), true);
  assert.equal(isValue('run', 3600), false);
  assert.equal(isValue('pushups', 999), true);
  assert.equal(isValue('pushups', 7.5), false);
  assert.equal(isValue('miles', 5), false);
  assert.equal(R.isValue('time', 0), false);
  assert.equal(R.isValue('toString', 5), false);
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
  assert.equal(R.points(1), 10);
  assert.equal(R.points(12), 1);
  assert.equal(R.beats('low', 77, 78), true);
  assert.equal(R.beats('low', 78, 78), false);
  assert.equal(R.beats('high', 83, 82), true);
});

test('the four challenges: name, unit and best, in running order, the same object on the server', () => {
  assert.deepEqual(plain(R.CHALLENGES), {
    run: { name: '400m Run', short: '400m', unit: 'time', best: 'low' },
    pushups: { name: 'Pushups', short: 'Pushups', unit: 'reps', best: 'high' },
    squats: { name: 'Squat Jumps', short: 'Squats', unit: 'reps', best: 'high' },
    plank: { name: 'Plank', short: 'Plank', unit: 'time', best: 'high' },
  });
  assert.deepEqual(plain(R.CHALLENGE_IDS), Object.keys(R.CHALLENGES));
  assert.equal(CHALLENGES, R.CHALLENGES);
  assert.equal(CHALLENGE_IDS, R.CHALLENGE_IDS);
  assert.equal(better('run', 77, 78), true);
  assert.equal(better('plank', 77, 78), false);
  assert.equal(better('plank', 79, 78), true);
  // public/data.js no longer keeps a copy: the page reads SCRULES.CHALLENGES
  const window = {};
  vm.runInNewContext(readFileSync(new URL('../public/data.js', import.meta.url), 'utf8'), { window }, { filename: 'data.js' });
  assert.equal(window.SC.challenges, undefined);
  const ui = readFileSync(new URL('../public/ui.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /SC\.challenges/);
  assert.match(ui, /RULES\.CHALLENGES/);
});

test('a browser gets the same rules as window.SCRULES', () => {
  const B = SHARED.SCRULES;
  assert.deepEqual(Object.keys(B).sort(), ['CHALLENGES', 'CHALLENGE_IDS', 'EVENT_LIMITS', 'EVENT_SLUG', 'EVENT_TIME', 'LIMITS', 'RESULT_NAME_MAX', 'SPONSORS_MAX', 'TIERS',
    'bannerDays', 'bannerShows', 'beats', 'bestSoFar', 'byTier', 'dayOf', 'eventFieldProblem', 'featured', 'formatValue', 'hasMonths', 'inMonths', 'isCurrent',
    'isMonth', 'isValue', 'listed', 'momentOf', 'monthsProblem', 'parseValue', 'points', 'questionsFor', 'rank', 'readResultName', 'sponsorsOf',
    'venueToday']);
  for (const k of Object.keys(B)) {
    if (typeof B[k] === 'function') assert.equal(String(B[k]), String(R[k]), k);
    else assert.deepEqual(plain(B[k]), plain(R[k]), k);
  }
});

// Step 15: which questions a form asks. lib/forms.js's questionsFor is this one.
test('questionsFor: by scope, division and event, as lib/forms.js asks', async () => {
  const forms = await import('../lib/forms.js');
  assert.equal(forms.questionsFor, R.questionsFor);
  const q = (id, over) => ({ id, label: id, type: 'short', required: false, ...over });
  const form = { questions: [
    q('a', { ask: 'signup', events: [] }), q('b', { ask: 'signup', events: ['jan16'] }), q('c', { ask: 'person', people: 'everyone', events: [] }),
    q('d', { ask: 'person', people: 'adults', events: ['dec19', 'jan16'] }), q('e', { ask: 'person', people: 'youth', events: [] }), q('f', { ask: 'person', events: [] }),
    q('g', {}), null, 'x', q('h', { events: 'dec19' }),
  ] };
  // what each scope asks: once per sign-up (no division), or of a person of that division
  const expected = (event, division) => {
    const d = typeof division === 'string' && division ? division.toLowerCase() : null;
    if (d === null) return event === 'jan16' ? ['a', 'b', 'g', 'h'] : ['a', 'g', 'h'];
    if (d === 'adult') return event === 'dec19' || event === 'jan16' ? ['c', 'd', 'f'] : ['c', 'f'];
    if (d === 'youth') return ['c', 'e', 'f'];
    return ['c', 'f'];
  };
  for (const event of [undefined, null, 'dec19', 'jan16', 'feb20']) {
    for (const division of [undefined, null, '', 'adult', 'youth', 'ADULT', 'other']) {
      const opts = { event, division };
      assert.deepEqual(R.questionsFor(form, opts).map((x) => x.id), expected(event, division), JSON.stringify(opts));
      assert.deepEqual(R.questionsFor(form.questions, opts).map((x) => x.id), expected(event, division));
    }
  }
  assert.deepEqual(R.questionsFor(null), []);
  assert.deepEqual(R.questionsFor({ questions: 'x' }), []);
});

// Step 46: the thin line under each record is its own history, or nothing.
test('bestSoFar: a record\'s history is each event\'s best so far, oldest first; fewer than three events make none', () => {
  const at = (day, ...values) => ({ day, values });
  assert.deepEqual(R.bestSoFar([at('2026-09-12', 60, 41), at('2026-02-22', 48), at('2026-04-05', 44, 40)], 'high'), [48, 48, 60], 'by day, whatever their order; a worse night keeps the best');
  assert.deepEqual(R.bestSoFar([at('2026-02-22', 82, 90), at('2026-04-05', 77), at('2026-09-12', 78)], 'low'), [82, 77, 77], 'in a time the lowest is best');
  assert.deepEqual(R.bestSoFar([at('2026-02-22', 48), at('2026-04-05', 50)], 'high'), [], 'two events make no history');
  assert.deepEqual(R.bestSoFar([at('2026-02-22', 48), at('2026-04-05', 50), at('2026-09-12')], 'high'), [], 'an event without the challenge is not one of them');
  assert.deepEqual(R.bestSoFar([{ date: '2026-02-22', values: [1] }, { iso: '2026-03-22', values: [2, 'x', null, 2.5] }, at('2026-04-22', 3), at('', 9)], 'high'), [1, 2, 3], 'a day in any of the shapes, whole numbers only');
  assert.deepEqual(R.bestSoFar(null, 'high'), []);
  // the published results' own shape, as the page reads them
  const events = [['2025-11-09', [66, 70]], ['2025-12-20', [71]], ['2026-01-10', [64]]].map(([day, values]) => ({ day, values }));
  assert.deepEqual(R.bestSoFar(events, R.CHALLENGES.run.best), [66, 66, 64]);
});
