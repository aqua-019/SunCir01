// The Numbers chart's model (public/admin/charts.js, step 27), run in a bare window as the portal runs it: a day with no
// sign-ups, one day, a long run, past events laid over by days before, the line stopping at today, and the tables
// under the chart holding the same numbers the chart draws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const window = {};
vm.runInNewContext(readFileSync(new URL('../public/admin/charts.js', import.meta.url), 'utf8'), { window }, { filename: 'charts.js' });
// Plain objects, so deepEqual compares them across the vm's own Array and Object.
const plain = (x) => JSON.parse(JSON.stringify(x));
const C = { signupChart: (...a) => plain(window.SCCHARTS.signupChart(...a)), nearest: (...a) => window.SCCHARTS.nearest(...a) };

const DAY = 86400000;
const ymd = (n) => new Date(n).toISOString().slice(0, 10);
// An event whose sign-ups are { daysBefore: people }, its run from `from` days before to the day.
function event(slug, date, signups, { from, past = true } = {}) {
  const ev = Date.parse(`${date}T00:00:00Z`);
  let total = 0;
  const days = Object.keys(signups).map(Number).sort((a, b) => b - a).map((b) => {
    total += signups[b];
    return { day: ymd(ev - b * DAY), days_before: b, people: signups[b], total };
  });
  const hi = from ?? Math.max(0, ...days.map((d) => d.days_before));
  return { slug, name: slug.toUpperCase(), event_date: date, past, opened_on: ymd(ev - hi * DAY), first_day: ymd(ev - hi * DAY), last_day: date, people: total, days };
}

test('no chosen event: no chart', () => {
  assert.equal(C.signupChart(null, 400), null);
  assert.equal(C.signupChart({ chosen: null, compare: [] }, 400), null);
});

test('a day with none: no bar that day, and the total line stays level across it', () => {
  const chosen = event('fall', '2025-11-08', { 5: 2, 3: 1 }, { from: 5 });
  const m = C.signupChart({ chosen, compare: [], today: '2026-12-15' }, 600);
  assert.equal(m.bars.length, 2);
  assert.deepEqual(m.points.map((p) => [p.day, p.people, p.total]), [
    ['2025-11-03', 2, 2], ['2025-11-04', 0, 2], ['2025-11-05', 1, 3], ['2025-11-06', 0, 3], ['2025-11-07', 0, 3], ['2025-11-08', 0, 3],
  ]);
  // the line's points: a y for each of the six days, the same y on the level days
  const ys = [...m.lines[0].path.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((x) => Number(x[1]));
  assert.equal(ys.length, 6);
  assert.equal(ys[0], ys[1]);
  assert.ok(ys[2] < ys[1], 'the line rises with the second sign-up day');
  assert.deepEqual(ys.slice(2), [ys[2], ys[2], ys[2], ys[2]]);
  assert.equal(m.lines[0].label, '3');
  assert.equal(m.empty, false);
});

test('one day: one bar no wider than 24px, a line of one point with its dot, one day label', () => {
  const chosen = event('one', '2025-11-08', { 0: 4 });
  const m = C.signupChart({ chosen, compare: [], today: '2026-12-15' }, 390);
  assert.equal(m.points.length, 1);
  assert.equal(m.bars.length, 1);
  assert.ok(m.bars[0].w <= 24 && m.bars[0].w > 0);
  assert.equal(m.lines.length, 1);
  assert.match(m.lines[0].path, /^M[\d.]+ [\d.]+$/);
  assert.equal(m.xTicks.length, 1);
  assert.equal(m.xTicks[0].label, 'Nov 8');
  assert.equal(m.eventX, m.points[0].x);
});

test('no sign-ups yet: the chart says it is empty, and draws no bar', () => {
  const chosen = event('none', '2027-03-01', {}, { from: 10, past: false });
  const m = C.signupChart({ chosen, compare: [], today: '2027-02-25' }, 390);
  assert.equal(m.empty, true);
  assert.equal(m.bars.length, 0);
  assert.equal(m.tables[0].rows.length, 0);
});

test('a long run: every bar inside the plot and at least a pixel wide, labels apart, the years shown', () => {
  const signups = {};
  for (let b = 400; b >= 0; b -= 3) signups[b] = (b % 7) + 1;
  const chosen = event('long', '2026-06-01', signups, { from: 400 });
  const m = C.signupChart({ chosen, compare: [], today: '2026-12-15' }, 360);
  assert.equal(m.points.length, 401);
  for (const b of m.bars) {
    assert.ok(b.w >= 1, 'a bar is at least a pixel');
    assert.ok(b.x >= m.plot.x0 - 1 && b.x + b.w <= m.plot.x1 + 1, 'inside the plot');
    assert.ok(b.y >= m.bottom.y0 - 0.5 && b.y + b.h <= m.bottom.y1 + 0.5, 'inside its panel');
  }
  for (let i = 1; i < m.xTicks.length; i++) assert.ok(m.xTicks[i].x - m.xTicks[i - 1].x >= 64, 'labels do not touch');
  assert.match(m.xTicks[0].label, /, 2025$/);
  assert.match(m.xTicks.at(-1).label, /, 2026$/);
  // the totals never go down, and the line never leaves its panel
  const ys = [...m.lines[0].path.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((x) => Number(x[1]));
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] <= ys[i - 1]);
  assert.ok(ys.every((y) => y >= m.top.y0 && y <= m.top.y1));
});

test('the tables hold the same numbers the chart draws', () => {
  const chosen = event('fall', '2025-11-08', { 25: 3, 20: 1, 19: 2, 7: 1, 4: 1, 0: 1 }, { from: 38 });
  const spring = event('spring', '2025-05-17', { 27: 1, 16: 1, 7: 1, 1: 1 });
  const m = C.signupChart({ chosen, compare: [spring], today: '2026-12-15' }, 640);
  assert.deepEqual(m.tables.map((t) => t.slug), ['fall', 'spring']);
  assert.deepEqual(m.tables[0].rows, chosen.days);
  assert.deepEqual(m.tables[1].rows, spring.days);
  // each bar is a table row: its day and its people
  assert.deepEqual(m.bars.map((b) => [b.day, b.people]), m.tables[0].rows.map((r) => [r.day, r.people]));
  // each table row's total is the line's total on that day
  for (const r of m.tables[0].rows) assert.equal(m.points.find((p) => p.day === r.day).total, r.total, r.day);
  // a bar's height follows its people: twice the people, twice the height
  const h = Object.fromEntries(m.bars.map((b) => [b.people, b.h]));
  assert.ok(Math.abs(h[2] - 2 * h[1]) < 0.2);
  // the scales start at nought
  assert.equal(m.top.ticks[0].label, '0');
  assert.equal(m.bottom.ticks[0].label, '0');
});

test('past events are laid over by days before: each line ends on the event day, a dashed line in its own place', () => {
  const chosen = event('fall', '2025-11-08', { 25: 3, 0: 1 }, { from: 30 });
  const spring = event('spring', '2025-05-17', { 40: 2, 1: 1 });
  const m = C.signupChart({ chosen, compare: [spring], today: '2026-12-15' }, 640);
  // the axis runs from the earliest (40 days before) to the day
  assert.equal(m.points.length, 41);
  assert.equal(m.points[0].day, '2025-09-29');
  assert.deepEqual(m.series.map((s) => [s.slot, s.slug, s.dashed]), [[0, 'fall', false], [1, 'spring', true]]);
  const springLine = m.lines.find((l) => l.slot === 1);
  assert.equal(springLine.end.x, m.eventX);
  assert.equal(springLine.label, '3');
  // the readout's numbers for a day: the chosen event's, then each past event's total so far that many days before
  const p = m.points.find((x) => x.day === '2025-10-14'); // 25 days before
  assert.deepEqual([p.people, p.total, p.compare], [3, 3, [2]]);
  assert.equal(m.points[0].total, null, 'before the chosen event opened');
  assert.equal(C.nearest(m, m.eventX + 1), m.points.at(-1));
});

test('an event still to come: its line stops at today', () => {
  const chosen = event('dec19', '2026-12-19', { 18: 1, 10: 2 }, { from: 18, past: false });
  const m = C.signupChart({ chosen, compare: [], today: '2026-12-15' }, 640);
  const own = m.points.filter((p) => p.total != null);
  assert.equal(own.at(-1).day, '2026-12-15');
  assert.equal(m.points.at(-1).day, '2026-12-19');
  assert.equal(m.points.at(-1).total, null);
  assert.equal(m.lines[0].end.x, own.at(-1).x);
});
