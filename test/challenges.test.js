// The four challenges: reading what is typed, showing it, ranking with ties and unclaimed rows, and the record offer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHALLENGES, CHALLENGE_IDS, parseValue, formatValue, isValue, better, rankResults, readResultName, recordOffer, UNCLAIMED,
} from '../lib/challenges.js';
import { points } from '../public/shared/rules.js';

test('the four challenges, in order, with unit and best', () => {
  assert.deepEqual(CHALLENGE_IDS, ['run', 'pushups', 'squats', 'plank']);
  assert.deepEqual(Object.values(CHALLENGES).map((c) => [c.unit, c.best]), [['time', 'low'], ['reps', 'high'], ['reps', 'high'], ['time', 'high']]);
  assert.equal(UNCLAIMED, 'Unknown Athlete');
});

test('a time: "1:18", "118" and "78" are all 78 seconds; bad input is refused with a plain message', () => {
  for (const c of ['run', 'plank']) {
    assert.deepEqual(parseValue(c, '1:18'), { ok: true, value: 78 }, c);
    assert.deepEqual(parseValue(c, '118'), { ok: true, value: 78 }, c);
    assert.deepEqual(parseValue(c, '78'), { ok: true, value: 78 }, c);
    assert.deepEqual(parseValue(c, ' 3:43 '), { ok: true, value: 223 }, c);
    assert.deepEqual(parseValue(c, '0:01'), { ok: true, value: 1 }, c);
    assert.deepEqual(parseValue(c, '59:59'), { ok: true, value: 3599 }, c);
    assert.deepEqual(parseValue(c, '5959'), { ok: true, value: 3599 }, c);
    assert.deepEqual(parseValue(c, '9'), { ok: true, value: 9 }, c);
    assert.deepEqual(parseValue(c, 78), { ok: true, value: 78 }, c);
    for (const bad of ['', '0', '0:00', '1:60', '190', '60:00', '1:5', '1.18', 'abc', '12345', '-1', '1:18:00', null, undefined]) {
      const r = parseValue(c, bad);
      assert.equal(r.ok, false, `${c} ${JSON.stringify(bad)}`);
      assert.match(r.message, /m:ss/);
    }
  }
});

test('reps: whole numbers from 1 to 999 only', () => {
  for (const c of ['pushups', 'squats']) {
    assert.deepEqual(parseValue(c, '55'), { ok: true, value: 55 });
    assert.deepEqual(parseValue(c, '999'), { ok: true, value: 999 });
    for (const bad of ['0', '1000', '5.5', '1:18', 'ten', '', '-3']) assert.equal(parseValue(c, bad).ok, false, `${c} ${bad}`);
  }
  assert.equal(parseValue('swim', '5').ok, false);
});

test('shown as people read it, and the limits the database checks', () => {
  assert.equal(formatValue('run', 66), '1:06');
  assert.equal(formatValue('plank', 223), '3:43');
  assert.equal(formatValue('run', 3599), '59:59');
  assert.equal(formatValue('pushups', 82), '82');
  assert.equal(formatValue('run', 1.5), '');
  assert.equal(isValue('run', 3599), true);
  assert.equal(isValue('run', 3600), false);
  assert.equal(isValue('squats', 999), true);
  assert.equal(isValue('squats', 1000), false);
  assert.equal(isValue('squats', 0), false);
  assert.equal(better('run', 60, 66), true, 'the run is best low');
  assert.equal(better('plank', 230, 223), true, 'the plank is best high');
  assert.equal(better('pushups', 82, 82), false, 'equal is not better');
});

test('ranking: best first, equal values share a place and points, the next place skips, unclaimed rows rank too', () => {
  const r = rankResults('run', [
    { id: 'a', name: 'Sean', value: 80 },
    { id: 'b', name: null, value: 75 },
    { id: 'c', name: 'Ben S.', value: 75 },
    { id: 'd', name: 'Ana', value: 90 },
    { id: 'e', name: null, value: 90 },
  ]);
  assert.deepEqual(r.map((x) => [x.id, x.place, x.points, x.shown]), [
    ['c', 1, 10, '1:15'], ['b', 1, 10, '1:15'], ['a', 3, 8, '1:20'], ['d', 4, 7, '1:30'], ['e', 4, 7, '1:30'],
  ]);
  const p = rankResults('pushups', [{ id: 'x', name: 'A', value: 10 }, { id: 'y', name: 'B', value: 40 }]);
  assert.deepEqual(p.map((x) => x.id), ['y', 'x'], 'reps are best high');
  assert.deepEqual([1, 2, 10, 11, 25].map(points), [10, 9, 1, 1, 1], 'the sample points rule: never below 1');
  assert.deepEqual(rankResults('run', []), []);
});

test('names: one line, up to 40 characters, shown as typed; empty is unclaimed where allowed', () => {
  assert.deepEqual(readResultName('  Ben   S. '), { ok: true, value: 'Ben S.' });
  assert.deepEqual(readResultName(''), { ok: true, value: null });
  assert.deepEqual(readResultName('   '), { ok: true, value: null });
  assert.equal(readResultName('', { required: true }).ok, false);
  assert.equal(readResultName('x'.repeat(40)).ok, true);
  assert.equal(readResultName('x'.repeat(41)).ok, false);
  assert.equal(readResultName('Ben\u0000').ok, false);
  assert.equal(readResultName(42).ok, false);
  assert.deepEqual(readResultName('Zoë'), { ok: true, value: 'Zoë' });
});

test('the record offer: the best named result on a published event that beats the record, else nothing', () => {
  const rows = [
    { id: 'u', challenge: 'pushups', name: null, value: 95 },
    { id: 'b', challenge: 'pushups', name: 'Ben S.', value: 85 },
    { id: 'a', challenge: 'pushups', name: 'Ana', value: 60 },
  ];
  const record = { challenge: 'pushups', name: 'Shaun', value: 82, result_id: null };
  assert.equal(recordOffer('pushups', rows, record, { published: true }).id, 'b', 'the unclaimed 95 is never offered');
  assert.equal(recordOffer('pushups', rows, record, { published: false }), null, 'not before publishing');
  assert.equal(recordOffer('pushups', rows, { ...record, value: 85 }, { published: true }), null, 'a tie does not beat it');
  assert.equal(recordOffer('pushups', rows, { ...record, value: 90 }, { published: true }), null);
  assert.equal(recordOffer('pushups', rows, { ...record, result_id: 'b', value: 85 }, { published: true }), null, 'already the record');
  assert.equal(recordOffer('pushups', rows, null, { published: true }).id, 'b', 'no record yet: the best named result');
  assert.equal(recordOffer('run', [{ id: 'r', challenge: 'run', name: 'Jo', value: 60 }], { value: 66 }, { published: true }).id, 'r', 'the run: lower wins');
  assert.equal(recordOffer('run', [{ id: 'r', challenge: 'run', name: 'Jo', value: 70 }], { value: 66 }, { published: true }), null);
  assert.equal(recordOffer('pushups', [{ id: 'u', challenge: 'pushups', name: null, value: 99 }], record, { published: true }), null);
});
