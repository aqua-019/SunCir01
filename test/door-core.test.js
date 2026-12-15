// The door screen's rules (step 24, public/admin/door-core.js), in Node: the find box, the pass code a camera reads,
// the three numbers, the queue of check-ins waiting for a signal, and a pasted list of results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as RULES from '../public/shared/rules.js';

await import('../public/admin/door-core.js');
const C = globalThis.SCDOORCORE;
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
function reg(code, names, over = {}) {
  return { id: id(), pass_code: code, payment_status: 'paid', walk_up: false,
    people: names.map((name) => ({ id: id(), name, division: 'adult', checked_in_at: null, checked_in_by: null })), ...over };
}
const REGS = [
  reg('SC-2345-6789-AFHK', ['José Peña', 'Ana Ruiz']),
  reg('SC-MRWX-Y234-5678', ['Ana Belén Ortiz']),
  reg('SC-HKMR-WXY2-3456', ['Dana Whitcomb'], { walk_up: true }),
  reg('SC-7892-AFHK-MRWX', ['Mariana Lopes']),
];
const found = (text) => C.find(REGS, text).map((x) => [x.reg.pass_code, x.by]);

test('find: a name, with capitals and accents ignored, starts of words before the middle of one', () => {
  assert.deepEqual(found('jose'), [['SC-2345-6789-AFHK', 'name']]);
  assert.deepEqual(found('JOSÉ PEÑA'), [['SC-2345-6789-AFHK', 'name']]);
  assert.deepEqual(found('pena'), [['SC-2345-6789-AFHK', 'name']]);
  assert.deepEqual(found('belen'), [['SC-MRWX-Y234-5678', 'name']]);
  // "ana" starts Ana Ruiz and Ana Belén; it is inside Mariana and Dana, which come after
  assert.deepEqual(found('ana'), [['SC-2345-6789-AFHK', 'name'], ['SC-MRWX-Y234-5678', 'name'], ['SC-HKMR-WXY2-3456', 'name'], ['SC-7892-AFHK-MRWX', 'name']]);
  assert.deepEqual(found('  ana   ruiz '), [['SC-2345-6789-AFHK', 'name']]);
  assert.deepEqual(found(''), []);
  assert.deepEqual(found('   '), []);
  assert.deepEqual(found('nobody'), []);
});

test('find: the whole pass code, with or without its dashes and in any case, and its last four', () => {
  for (const t of ['SC-2345-6789-AFHK', 'sc-2345-6789-afhk', 'SC23456789AFHK', '2345-6789-AFHK', '23456789afhk', ' sc 2345 6789 afhk ']) {
    assert.deepEqual(found(t), [['SC-2345-6789-AFHK', 'code']], t);
  }
  assert.deepEqual(found('afhk'), [['SC-2345-6789-AFHK', 'last4']]);
  assert.deepEqual(found('5678'), [['SC-MRWX-Y234-5678', 'last4']]);
  // four characters that cannot be a code's last four are read as a name only
  assert.deepEqual(found('dana'), [['SC-HKMR-WXY2-3456', 'name']]);
  // a code that is no one's finds nothing (the door screen then looks it up)
  assert.deepEqual(found('SC-2345-6789-AFHM'), []);
});

test('passOf: only this site\'s pass codes, as the pass shows them', () => {
  assert.equal(C.passOf('SC-2345-6789-AFHK'), 'SC-2345-6789-AFHK');
  assert.equal(C.passOf('sc23456789afhk'), 'SC-2345-6789-AFHK');
  assert.equal(C.passOf('https://example.com/SC-2345-6789-AFHK'), null);
  assert.equal(C.passOf('SC-2345-6789-AFH0'), null, '0 is not in the alphabet');
  assert.equal(C.passOf('SC-2345-6789'), null);
  assert.equal(C.passOf(null), null);
});

test('counts: people checked in, still to come, and people who walked up', () => {
  const regs = [reg('SC-2345-6789-AFHK', ['A', 'B', 'C']), reg('SC-MRWX-Y234-5678', ['D', 'E'], { walk_up: true })];
  regs[0].people[0].checked_in_at = '2026-12-19T21:00:00Z';
  regs[1].people[1].checked_in_at = '2026-12-19T21:01:00Z';
  assert.deepEqual(C.counts(regs), { in: 2, to_come: 3, walk_ups: 2 });
  assert.deepEqual(C.counts([]), { in: 0, to_come: 0, walk_ups: 0 });
});

// localStorage, in memory: what the page keeps through a reload.
function storage({ broken = false } = {}) {
  const m = new Map();
  return {
    m,
    getItem(k) { if (broken) throw new Error('SecurityError'); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (broken) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
  };
}
const R1 = '10000000-0000-4000-8000-000000000001';
const P1 = '10000000-0000-4000-8000-000000000002';
const P2 = '10000000-0000-4000-8000-000000000003';

test('queue: ids only, kept through a reload, each check-in once, and gone once confirmed', () => {
  const s = storage();
  const q = C.queue(s);
  const a = q.add({ k: 'k1', s: 'dec19', r: R1, e: [P1], name: 'Ana Ruiz', email: 'ana@example.com' });
  assert.deepEqual(a, { k: 'k1', s: 'dec19', r: R1, e: [P1] }, 'no name, no address');
  assert.deepEqual(JSON.parse(s.m.get('sc-door-queue')), [{ k: 'k1', s: 'dec19', r: R1, e: [P1] }]);
  assert.doesNotMatch(s.m.get('sc-door-queue'), /Ana|@/);
  // the same check-in again (another tap, no signal) is kept once, under its first key: it is sent once
  assert.equal(q.add({ k: 'k2', s: 'dec19', r: R1, e: [P1] }).k, 'k1');
  assert.equal(q.count(), 1);
  // everyone on the sign-up is another check-in
  q.add({ k: 'k3', s: 'dec19', r: R1, e: null });
  q.add({ k: 'k4', s: 'tampa', r: R1, e: [P2, P1] });
  assert.equal(q.add({ k: 'k5', s: 'tampa', r: R1, e: [P1, P2] }).k, 'k4', 'the same people in another order');
  // a reload: a new page reads the same storage
  const again = C.queue(s);
  assert.deepEqual(again.list().map((x) => x.k), ['k1', 'k3', 'k4']);
  assert.equal(again.count('dec19'), 2);
  assert.equal(again.count('tampa'), 1);
  // confirmed by the server: it goes, and the store is emptied with the last one
  again.drop('k1');
  again.drop('k3');
  assert.deepEqual(C.queue(s).list().map((x) => x.k), ['k4']);
  again.drop('k4');
  assert.equal(s.m.has('sc-door-queue'), false);
});

test('queue: never a payment, nothing that is not a check-in, and no storage is no failure', () => {
  const s = storage();
  const q = C.queue(s);
  const kept = q.add({ k: 'k1', s: 'dec19', r: R1, e: null, status: 'paid', method: 'cash', note: 'paid at the door' });
  assert.deepEqual(Object.keys(kept), ['k', 's', 'r', 'e']);
  assert.doesNotMatch(s.m.get('sc-door-queue'), /paid|cash/);
  for (const bad of [null, {}, { k: 'x', s: 'dec19', r: 'not-a-uuid', e: null }, { k: 'x', s: 'Dec 19', r: R1, e: null },
    { k: 'x', s: 'dec19', r: R1, e: [] }, { k: 'x', s: 'dec19', r: R1, e: ['nope'] }, { k: 1, s: 'dec19', r: R1, e: null }]) {
    assert.equal(q.add(bad), null, JSON.stringify(bad));
  }
  assert.equal(q.count(), 1);
  // a store written by something else is read as far as it can be
  s.m.set('sc-door-queue', JSON.stringify([{ k: 'k9', s: 'dec19', r: R1, e: null }, { k: 'x', s: 'dec19', r: 'bad', e: null }, 'junk']));
  assert.deepEqual(C.queue(s).list().map((x) => x.k), ['k9']);
  s.m.set('sc-door-queue', '{not json');
  assert.deepEqual(C.queue(s).list(), []);
  // private mode or a full store: the page goes on with what it holds
  const off = C.queue(storage({ broken: true }));
  off.add({ k: 'k1', s: 'dec19', r: R1, e: null });
  assert.equal(off.count(), 1);
  off.drop('k1');
  assert.equal(off.count(), 0);
  const none = C.queue(null);
  none.add({ k: 'k1', s: 'dec19', r: R1, e: null });
  assert.equal(none.count(), 1);
});

test('the door screen queues check-ins and nothing else: a payment is never put in the queue', () => {
  const src = read('public/admin/portal-door.js');
  const adds = src.match(/Q\.add\(([^)]*)\)/g);
  assert.deepEqual(adds, ['Q.add(item)', 'Q.add(item)', 'Q.add(item)']);
  // every item queued is built as a check-in: a key, the event, the sign-up and its people
  assert.equal((src.match(/var item = \{ k: A\.newId\(\), s: mine\.slug, r: r\.id, e: (which|null) \};/g) || []).length, 2);
  const flush = src.slice(src.indexOf('function flush()'), src.indexOf('function lookUp('));
  assert.match(flush, /A\.checkin\(it\.r, it\.e, true\)/);
  assert.doesNotMatch(flush, /setPayment/);
  // a payment without a signal is not sent, and says so
  assert.match(src, /No signal: try Paid, check in again when there is signal\./);
});

test('readPaste: "name, value" or name<TAB>value per line, checked by the results rules, problems on their lines', () => {
  const rows = C.readPaste('Ana Ruiz, 1:18\nBo Lin\t95\n\n  Ruiz, Ana, 118 \nCy, 77:00\n1:30\nDee Fox 1:20\n' + 'x'.repeat(41) + ', 1:00', 'time', RULES);
  assert.deepEqual(rows.map((r) => [r.line, r.name, r.value, r.error]), [
    [1, 'Ana Ruiz', 78, null],
    [2, 'Bo Lin', 95, null],
    [4, 'Ruiz, Ana', 78, null],
    [5, 'Cy', null, 'Enter the time as m:ss, such as 1:18, from 0:01 to 59:59.'],
    [6, null, 90, null],
    [7, null, null, 'Put a comma between the name and the time.'],
    [8, null, 60, 'Names can be up to 40 characters.'],
  ]);
  assert.equal(rows[0].nameText, 'Ana Ruiz');
  assert.equal(rows[0].valueText, '1:18');
  assert.equal(rows[3].valueText, '77:00');
  const reps = C.readPaste('Eli Tern, 55\r\nFay, 1000\r\nGus\t0', 'reps', RULES);
  assert.deepEqual(reps.map((r) => [r.name, r.value, r.error]), [
    ['Eli Tern', 55, null],
    ['Fay', null, 'Enter the reps as a whole number from 1 to 999.'],
    ['Gus', null, 'Enter the reps as a whole number from 1 to 999.'],
  ]);
  assert.deepEqual(C.readPaste('', 'time', RULES), []);
  assert.deepEqual(C.readPaste('\n \n', 'time', RULES), []);
});
