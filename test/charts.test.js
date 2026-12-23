// The Numbers chart's model (public/admin/charts.js, step 27), run in a bare window as the portal runs it: a day with no
// sign-ups, one day, a long run, past events laid over by days before, the line stopping at today, and the tables
// under the chart holding the same numbers the chart draws. Step 34: every colour read from the tokens, none written in
// the file, each line's dash, and how people paid placed as one bar.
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

test('past events are laid over by days before: each line ends on the event day, with its own dash', () => {
  const chosen = event('fall', '2025-11-08', { 25: 3, 0: 1 }, { from: 30 });
  const spring = event('spring', '2025-05-17', { 40: 2, 1: 1 });
  const m = C.signupChart({ chosen, compare: [spring], today: '2026-12-15' }, 640);
  // the axis runs from the earliest (40 days before) to the day
  assert.equal(m.points.length, 41);
  assert.equal(m.points[0].day, '2025-09-29');
  assert.deepEqual(m.series.map((s) => [s.slot, s.slug, s.dash]), [[0, 'fall', 'solid'], [1, 'spring', 'solid']]);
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

// ---------------------------------------------------------------- step 34: the colours, from the tokens
// A set's tokens as a page would answer them, with the spaces getPropertyValue leaves.
const TOKENS = {
  '--coral': ' #F37149', '--ink': ' #FFF6EC', '--ink-2': ' #E2CFC0', '--ink-3': ' #A99484', '--mauve': ' #C58BA8',
  '--tide': ' #5FB6C6', '--coral-text': ' #FF8F6B', '--line': ' #3A2A34', '--surface': ' #241820', '--gold': ' #F2B64B',
};

test('the palette: every colour read from the tokens, the bars coral, the total ink, past events ink 3, mauve and tide', () => {
  const asked = [];
  const pal = plain(window.SCCHARTS.palette((name) => { asked.push(name); return TOKENS[name] ?? ''; }));
  assert.equal(pal.bar, '#F37149');
  assert.equal(pal.barEdge, '#FF8F6B');
  assert.equal(pal.grid, '#3A2A34');
  assert.equal(pal.text, '#E2CFC0');
  assert.deepEqual(pal.lines.map((l) => [l.slot, l.token, l.color, l.dash]), [
    [0, '--ink', '#FFF6EC', 'solid'], [1, '--ink-3', '#A99484', 'solid'], [2, '--mauve', '#C58BA8', 'long'], [3, '--tide', '#5FB6C6', 'short'],
  ]);
  // solid lines have no dash; the long and short dashes differ
  assert.equal(pal.lines[0].dasharray, null);
  assert.notEqual(pal.lines[2].dasharray, pal.lines[3].dasharray);
  assert.deepEqual([pal.pay.unpaid.color, pal.pay.unpaid.striped, pal.pay.online.color, pal.pay.online.striped], ['#F37149', true, '#5FB6C6', false]);
  // only custom properties are asked for
  assert.ok(asked.length > 0 && asked.every((n) => n.startsWith('--')), asked.join(' '));
});

test('another set\'s tokens give another palette: nothing is kept from the last one', () => {
  const sunrise = { ...TOKENS, '--coral': '#C2410C', '--ink': '#1F1410' };
  const a = plain(window.SCCHARTS.palette((n) => TOKENS[n]));
  const b = plain(window.SCCHARTS.palette((n) => sunrise[n]));
  assert.equal(a.bar, '#F37149');
  assert.equal(b.bar, '#C2410C');
  assert.equal(b.lines[0].color, '#1F1410');
});

test('charts.js writes no colour of its own: no hex, rgb, hsl, oklch or named colour', () => {
  const src = readFileSync(new URL('../public/admin/charts.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(src, /#[0-9a-f]{3,8}\b/i);
  assert.doesNotMatch(src, /\b(rgba?|hsla?|oklch|oklab|lab|lch|color-mix)\(/i);
  assert.doesNotMatch(src, /['"](white|black|red|green|blue|orange|grey|gray|transparent|currentColor)['"]/i);
});

test('how people paid as one bar: each share placed from the left, rows with none left out', () => {
  const bar = plain(window.SCCHARTS.payBar([
    { kind: 'at_checkin', method: 'cash', count: 4, share: 40 }, { kind: 'free', method: null, count: 0, share: 0 },
    { kind: 'online', method: 'paypal', count: 2, share: 20 }, { kind: 'unpaid', method: null, count: 4, share: 40 },
  ]));
  assert.deepEqual(bar.map((s) => [s.kind, s.x, s.w]), [['at_checkin', 0, 40], ['online', 40, 20], ['unpaid', 60, 40]]);
  assert.deepEqual(plain(window.SCCHARTS.payBar([])), []);
});

// ---------------------------------------------------------------- step 48: the number that leads
const evt = (slug, event_date, over = {}) => ({ slug, name: slug, event_date, upcoming: false, people: 40, registrations: 30, volunteers: 10, checked_in: 35, no_shows: 5, walk_ups: 4, ...over });

test('one number leads: the one that changed most since the last event, by how many and not by percent', () => {
  const lead = (e, list) => plain(window.SCCHARTS.leading(e, list));
  const nov = evt('nov', '2026-11-08'), oct = evt('oct', '2026-10-14', { people: 10 });
  const jan = evt('jan', '2027-01-16', { upcoming: true, people: 46, registrations: 30, volunteers: 2, checked_in: 0, no_shows: null });
  assert.deepEqual([lead(jan, [jan, oct, nov]).key, lead(jan, [jan, oct, nov]).by, lead(jan, [jan, oct, nov]).last.slug], ['volunteers', -8, 'nov'], 'nobody is in before the day: not compared');
  assert.deepEqual([lead(nov, [jan, oct, nov]).key, lead(nov, [jan, oct, nov]).by], ['people', 30]);
  assert.equal(lead(evt('dec', '2026-12-12', { walk_ups: 20 }), [oct, nov]).key, 'walk_ups', 'after its day, who came counts');
  assert.deepEqual(lead(oct, [oct, nov, jan]), { key: 'people', by: 0, last: null }, 'no event before it');
  assert.equal(lead(evt('dec', '2026-12-12'), [nov]).by, 0, 'the same as the last one');
});
