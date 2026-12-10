// The two seed scripts (lib/seed.js and scripts/seed-*.mjs): the rows they write from public/data.js, a second run
// changes nothing, and --sql prints one transaction and writes nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  loadSiteData, planEvents, planResults, eventsSql, resultsSql, pastEventRowsOf, resultRowsOf, recordRowsOf, scheduleLinesOf,
  scheduleTime, isoOfLabel, sourceResultOf, sqlValue, EVENT_COLUMNS,
} from '../lib/seed.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SC = loadSiteData(ROOT + 'public/data.js');
const TODAY = '2026-12-10';

// An in-memory events table and results and records tables, changed the way each script writes.
function applyEvents(table, plan) {
  for (const r of plan.add) if (!table.has(r.slug)) table.set(r.slug, { ...r });
  for (const r of plan.update) table.set(r.slug, { ...table.get(r.slug), ...r });
  for (const f of plan.fill) { const e = table.get(f.slug); if (!e.schedule || !e.schedule.length) e.schedule = f.schedule; }
}
function applyResults(db, plan) {
  for (const e of plan.events) if (!db.events.has(e.slug)) db.events.set(e.slug, { ...e, results: [], published: false });
  for (const { slug, rows } of plan.results) {
    const e = db.events.get(slug);
    if (e.results.length) continue;
    e.results = rows.map((r, i) => ({ id: `${slug}-${i}`, ...r }));
    e.published = true;
  }
  for (const r of plan.records) {
    if (db.records.has(r.challenge)) continue;
    const from = r.event && db.events.get(r.event) ? sourceResultOf(r, db.events.get(r.event).results) : null;
    db.records.set(r.challenge, { ...r, result_id: from ? from.id : null });
  }
}
const stateOf = (db) => ({
  events: new Map([...db.events].map(([slug, e]) => [slug, { challenges: e.challenges, results: e.results.length }])),
  records: new Set(db.records.keys()),
});

test('seed-events: only the missing events are added, each a draft, and Dec 19 with its running order', () => {
  const table = new Map();
  const plan = planEvents(SC, table, { today: TODAY });
  assert.deepEqual(plan.add.map((r) => [r.slug, r.status, r.schedule.length]), [['dec19', 'draft', 10], ['tampa', 'draft', 0]]);
  assert.deepEqual(plan.update, []);
  assert.deepEqual(Object.keys(plan.add[0]).sort(), [...EVENT_COLUMNS, 'status', 'schedule'].sort());
  // a date that has gone makes a past event, never an open one
  assert.equal(planEvents(SC, new Map(), { today: '2026-12-20' }).add[0].status, 'past');
  applyEvents(table, plan);
  // a second run changes nothing
  assert.deepEqual(planEvents(SC, table, { today: TODAY }), { add: [], update: [], fill: [] });
});

test('seed-events: an existing event keeps everything; only an empty running order is filled', () => {
  // as production has them after step 7: Dec 19 open, Tampa closed, renamed by an owner, no running order yet
  const table = new Map([
    ['dec19', { slug: 'dec19', status: 'open', name: 'Dec Circuit (renamed)', schedule: [] }],
    ['tampa', { slug: 'tampa', status: 'closed', name: 'Tampa Circuit', schedule: [] }],
  ]);
  const plan = planEvents(SC, table, { today: TODAY });
  assert.deepEqual(plan.add, []);
  assert.deepEqual(plan.update, []);
  assert.deepEqual(plan.fill.map((f) => [f.slug, f.schedule.length]), [['dec19', 10]]);
  applyEvents(table, plan);
  assert.equal(table.get('dec19').status, 'open');
  assert.equal(table.get('dec19').name, 'Dec Circuit (renamed)');
  assert.deepEqual(planEvents(SC, table, { today: TODAY }), { add: [], update: [], fill: [] });
  // a running order the team edited is never replaced
  table.get('dec19').schedule = [{ time: '16:00', title: 'Start', note: null }];
  assert.deepEqual(planEvents(SC, table, { today: TODAY }).fill, []);
  // --overwrite writes the data.js columns again, but never status or the running order
  const over = planEvents(SC, table, { today: TODAY, overwrite: true });
  assert.deepEqual(over.update.map((r) => r.slug), ['dec19', 'tampa']);
  for (const r of over.update) assert.ok(!('status' in r) && !('schedule' in r), r.slug);
});

test('the running order: data.js times are an evening ("3:30" is 15:30), in time order, as the database checks them', () => {
  assert.equal(scheduleTime('3:30'), '15:30');
  assert.equal(scheduleTime('5:45'), '17:45');
  assert.equal(scheduleTime('12:15'), '12:15');
  assert.throws(() => scheduleTime('13:00'));
  assert.throws(() => scheduleTime('3.30'));
  const lines = scheduleLinesOf(SC, 'dec19');
  assert.deepEqual(lines[0], { time: '15:30', title: 'Check-in opens', note: 'Show your pass, collect a bib' });
  assert.deepEqual(lines.map((l) => l.time), [...lines.map((l) => l.time)].sort());
  for (const l of lines) assert.ok(l.title.length <= 40 && (l.note == null || l.note.length <= 80), l.title);
  assert.deepEqual(scheduleLinesOf(SC, 'tampa'), []);
});

test('seed-results: the four past events, their results with Unknown Athlete unclaimed, and the four records', () => {
  const events = pastEventRowsOf(SC);
  assert.deepEqual(events.map((e) => [e.slug, e.event_date, e.status, e.kind, e.city, e.challenges.join(' ')]), [
    ['oct14', '2026-10-14', 'past', 'free', 'Jacksonville Beach, FL', 'squats pushups plank'],
    ['sep12', '2026-09-12', 'past', 'free', 'Jacksonville Beach, FL', 'run pushups plank'],
    ['apr5', '2026-04-05', 'past', 'free', 'Jacksonville Beach, FL', 'run'],
    ['feb22', '2026-02-22', 'past', 'free', 'Jacksonville Beach, FL', 'run'],
  ]);
  for (const e of events) assert.equal(e.fee_adult_cents + e.fee_youth_cents, 0);
  const oct = resultRowsOf(SC, 'oct14');
  assert.equal(oct.length, 25);
  assert.deepEqual(oct.filter((r) => r.name == null), [{ challenge: 'squats', name: null, value: 52 }]);
  assert.ok(!oct.some((r) => r.name === 'Unknown Athlete'));
  assert.deepEqual(oct.find((r) => r.challenge === 'plank'), { challenge: 'plank', name: 'Trey', value: 223 }); // 3:43
  assert.deepEqual(resultRowsOf(SC, 'sep12').find((r) => r.challenge === 'run'), { challenge: 'run', name: 'David H.', value: 78 }); // 1:18
  assert.deepEqual(recordRowsOf(SC), [
    { challenge: 'run', name: 'David H.', value: 66, record_date: '2025-11-09', event: null },
    { challenge: 'pushups', name: 'Shaun', value: 82, record_date: '2026-10-14', event: 'oct14' },
    { challenge: 'squats', name: 'Ben S.', value: 55, record_date: '2026-10-14', event: 'oct14' },
    { challenge: 'plank', name: 'Trey', value: 223, record_date: '2026-10-14', event: 'oct14' },
  ]);
  assert.equal(isoOfLabel('Feb 22, 2026'), '2026-02-22');
  assert.throws(() => isoOfLabel('22/02/2026'));
});

test('seed-results: a second run changes nothing; an event with results and an existing record are left alone', () => {
  const db = { events: new Map(), records: new Map() };
  const first = planResults(SC, stateOf(db));
  assert.deepEqual(first.events.map((e) => e.slug), ['oct14', 'sep12', 'apr5', 'feb22']);
  assert.deepEqual(first.results.map((r) => [r.slug, r.rows.length]), [['oct14', 25], ['sep12', 16], ['apr5', 7], ['feb22', 7]]);
  applyResults(db, first);
  assert.ok([...db.events.values()].every((e) => e.published));
  // each record from an event points at its result
  for (const c of ['pushups', 'squats', 'plank']) {
    const rec = db.records.get(c);
    const res = db.events.get('oct14').results.find((r) => r.id === rec.result_id);
    assert.ok(res && res.name === rec.name && res.value === rec.value && res.challenge === c, c);
  }
  assert.equal(db.records.get('run').result_id, null);
  assert.deepEqual(planResults(SC, stateOf(db)), { events: [], results: [], records: [] });

  // the team already entered Oct 14 and set the run record; Sep 12 exists with no results and fewer challenges
  const db2 = { events: new Map(), records: new Map([['run', { challenge: 'run', name: 'Someone', value: 60 }]]) };
  db2.events.set('oct14', { slug: 'oct14', challenges: ['squats'], results: [{ id: 'x', challenge: 'squats', name: 'Ben S.', value: 50 }] });
  db2.events.set('sep12', { slug: 'sep12', challenges: ['run'], results: [] });
  const plan = planResults(SC, stateOf(db2));
  assert.deepEqual(plan.events.map((e) => e.slug), ['apr5', 'feb22']);
  assert.deepEqual(plan.results.map((r) => r.slug), ['sep12', 'apr5', 'feb22']);
  assert.ok(plan.results[0].rows.every((r) => r.challenge === 'run'), 'only the challenges the event holds');
  assert.deepEqual(plan.records.map((r) => r.challenge), ['pushups', 'squats', 'plank']);
});

test('--sql: one transaction, every row conditional, quotes escaped', () => {
  const ev = eventsSql(SC);
  const res = resultsSql(SC);
  for (const sql of [ev, eventsSql(SC, { overwrite: true }), res]) {
    const statements = sql.split('\n').filter((l) => /^(begin|commit|rollback);$/.test(l));
    assert.deepEqual(statements, ['begin;', 'commit;']);
    assert.doesNotMatch(sql, /\bdelete\b|\btruncate\b|\bdrop\b/i);
  }
  assert.match(ev, /on conflict \(slug\) do nothing;/);
  assert.match(ev, /where slug = 'dec19' and schedule = '\[\]'::jsonb;/);
  assert.match(eventsSql(SC, { overwrite: true }), /on conflict \(slug\) do update set name = excluded\.name/);
  assert.doesNotMatch(eventsSql(SC, { overwrite: true }), /status = excluded|schedule = excluded/);
  assert.match(res, /not exists \(select 1 from public\.results as r where r\.event_id = e\.id\)/);
  assert.match(res, /on conflict \(challenge\) do nothing;/);
  assert.match(res, /\('squats', null::text, 52\)/);
  assert.equal(sqlValue("O'Brien"), "'O''Brien'");
  assert.equal(sqlValue(['run', 'plank']), "array['run', 'plank']::text[]");
  assert.equal(sqlValue([]), "'[]'::jsonb");
  assert.throws(() => sqlValue('two\nlines'));
});

test('--sql writes nothing: it runs with no database settings at all and prints the same SQL', () => {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  for (const [script, want] of [['seed-events.mjs', eventsSql(SC)], ['seed-results.mjs', resultsSql(SC)]]) {
    const r = spawnSync(process.execPath, [ROOT + 'scripts/' + script, '--sql'], { env, cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, want);
    assert.equal(r.stderr, '');
  }
  const ow = spawnSync(process.execPath, [ROOT + 'scripts/seed-events.mjs', '--sql', '--overwrite'], { env, cwd: ROOT, encoding: 'utf8' });
  assert.equal(ow.stdout, eventsSql(SC, { overwrite: true }));
  const bad = spawnSync(process.execPath, [ROOT + 'scripts/seed-results.mjs', '--sql', '--dry-run'], { env, cwd: ROOT, encoding: 'utf8' });
  assert.equal(bad.status, 2);
});

test('the seeds print slugs and counts, never an athlete\'s name', () => {
  for (const f of ['seed-results.mjs', 'seed-events.mjs']) {
    const src = spawnSync('cat', [ROOT + 'scripts/' + f], { encoding: 'utf8' }).stdout;
    const logs = src.split('\n').filter((l) => /console\.(log|error)|line\(/.test(l));
    for (const l of logs) assert.doesNotMatch(l, /\.name\b|r\.who|\bname\b(?!s)/, l.trim());
  }
});
