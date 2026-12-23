// Each event's own sunset (step 46): public/shared/sunset.js. The same event on the same day gives the same picture, the
// colours never leave the set's own, the sun comes down to the water on the day, and winter does not look like summer.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunset, season, height, seeded, COLOURS } from '../public/shared/sunset.js';

// Dusk's, as the page reads them from its tokens.
const DUSK = { night: [14, 26, 58], dusk: [28, 63, 104], rose: [175, 129, 165], teal: [85, 149, 185], coral: [242, 128, 88], gold: [246, 198, 91],
  sun: [255, 243, 196], deep: [11, 30, 61], sea: [18, 50, 87], foam: [240, 234, 225] };
const GREY = Object.fromEntries(COLOURS.map((k, i) => [k, [20 * i, 20 * i, 20 * i]]));
const of = (over) => ({ month: 6, minutes: 1230, days: 30, seed: 'jun15', w: 224, h: 152, ...over });
const rgb = (text) => { const m = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(text); assert.ok(m, text); return m.slice(1).map(Number); };
const every = (p) => [...p.sky.map((s) => s.colour), p.sun.colour, p.water, ...p.dots.map((d) => d.colour)];

test('the same event on the same day gives the same picture; another event, another one', () => {
  assert.deepEqual(sunset(of(), DUSK), sunset(of(), DUSK));
  const a = sunset(of(), DUSK), b = sunset(of({ seed: 'jun29' }), DUSK);
  assert.notEqual(a.sun.x, b.sun.x);
  assert.notDeepEqual(a.dots, b.dots);
  assert.deepEqual(a.sky, b.sky, 'the sky is the time of year, so two events in one month share it');
});

test('every colour is inside the range of the ten it was given, in every month, near and far', () => {
  for (const set of [DUSK, GREY]) {
    const low = [0, 1, 2].map((i) => Math.min(...COLOURS.map((k) => set[k][i]))), high = [0, 1, 2].map((i) => Math.max(...COLOURS.map((k) => set[k][i])));
    for (let month = 1; month <= 12; month++) for (const minutes of [null, 1040, 1130, 1230, 1400]) for (const days of [-3, 0, 1, 30, 400]) {
      for (const c of every(sunset(of({ month, minutes, days }), set))) rgb(c).forEach((v, i) => assert.ok(v >= low[i] && v <= high[i], `${month} ${minutes} ${days}: ${c}`));
    }
  }
  // a set without a hue stays without one
  for (const c of every(sunset(of(), GREY))) { const [r, g, b] = rgb(c); assert.ok(r === g && g === b, c); }
});

test('winter is rose and indigo, summer gold and teal', () => {
  const sky = (month, minutes) => sunset(of({ month, minutes }), DUSK).sky.map((s) => rgb(s.colour));
  const winter = sky(12, 1048), summer = sky(6, 1228);
  assert.ok(summer[0][1] > winter[0][1] + 25, 'the top of a summer sky is nearer to teal');
  assert.ok(winter[2][2] > winter[2][1], 'low in a winter sky there is more blue than green: rose');
  assert.ok(summer[2][1] > summer[2][2] + 25, 'and in a summer one more green than blue: gold');
  assert.ok(season(6).summer > 0.98 && season(12).summer < 0.02 && season(3).spring > 0.9 && season(9).autumn > 0.9);
  assert.ok(season(4, 1230).summer > season(4, 1050).summer, 'a later sunset is nearer to summer');
  assert.deepEqual(season(0), season(1), 'a month that is none is the first');
});

test('the sun comes down as the event comes near, and touches the water on the day', () => {
  const at = (days) => { const p = sunset(of({ days }), DUSK); return p.horizon - p.sun.y; };
  assert.ok(at(200) > at(30) && at(30) > at(7) && at(7) > at(0));
  const p = sunset(of({ days: 0 }), DUSK);
  assert.ok(Math.abs(p.sun.y - p.horizon) < p.sun.r, 'the horizon cuts the sun');
  assert.equal(height(0), 0);
  assert.equal(height(-12), 0, 'an event that is over keeps the day itself');
  assert.equal(height(undefined), 0);
  assert.ok(height(365) < 1);
});

test('the drawing stays on its canvas, at any size', () => {
  for (const [w, h] of [[224, 152], [928, 604], [60, 60], [1200, 300]]) for (const seed of ['a', 'dec19', 'the-longest-slug-there-is']) for (const days of [0, 400]) {
    const p = sunset(of({ w, h, seed, days }), DUSK);
    assert.ok(p.sun.x - p.sun.r > 0 && p.sun.x + p.sun.r < w && p.sun.y - p.sun.r >= 0, `${w}x${h} ${seed} ${days}`);
    assert.ok(p.horizon >= h * 0.5 && p.horizon <= h * 0.62);
    assert.ok(p.dots.length > 50 && p.dots.every((d) => d.x >= 0 && d.x <= w && d.y > p.horizon && d.y <= h * 1.05 && d.r > 0));
  }
  const r = seeded('x'), first = [r(), r(), r()];
  assert.ok(first.every((v) => v >= 0 && v < 1));
  const again = seeded('x');
  assert.deepEqual([again(), again(), again()], first);
});
