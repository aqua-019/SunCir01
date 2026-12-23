// When the sun sets (step 48, public/shared/sun.js): a date and a place in, the time in New York out.
//
// The times below are not copied from the Naval Observatory's or NOAA's tables: neither site could be reached when this
// was written. They were worked out apart from this code, with PyEphem 4 (its own theory of the sun's motion) by the rule
// the Naval Observatory's tables state: the sun's upper edge on a flat horizon, the air bending its light by 34 minutes
// of arc, rounded to the minute. Over every day of 2026 to 2028 at both places, this code and that one never differ by
// more than a minute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunsetAt, sunriseAt, sunsetOf, placeOf, minutesOf, skyAt, PLACES } from '../public/shared/sun.js';

const JAX = 'Jacksonville Beach, FL', TAMPA = 'Tampa, FL';
const KNOWN = [
  ['2027-01-16', JAX, '17:48'], ['2027-03-13', JAX, '18:32'], ['2027-03-14', JAX, '19:33'], ['2027-06-21', JAX, '20:30'],
  ['2027-09-23', JAX, '19:21'], ['2027-11-06', JAX, '18:34'], ['2027-11-07', JAX, '17:34'], ['2027-12-21', JAX, '17:29'],
  ['2027-01-16', TAMPA, '17:57'], ['2027-04-10', TAMPA, '19:52'], ['2027-06-21', TAMPA, '20:29'], ['2027-07-10', TAMPA, '20:29'],
  ['2027-11-20', TAMPA, '17:36'],
];

for (const [date, city, time] of KNOWN) {
  test(`the sun sets at ${time} on ${date} in ${city}, within 2 minutes`, () => {
    const s = sunsetAt(date, city);
    assert.ok(Math.abs(minutesOf(s.time) - minutesOf(time)) <= 2, `${s.time}, not ${time}`);
  });
}

test('the clocks change on the second Sunday of March and the first of November, in every year', () => {
  for (const [year, spring, autumn] of [[2026, 8, 1], [2027, 14, 7], [2028, 12, 5], [2029, 11, 4], [2032, 14, 7]]) {
    const at = (month, day) => minutesOf(sunsetAt(`${year}-${month}-${String(day).padStart(2, '0')}`, JAX).time);
    const inMarch = at('03', spring) - at('03', spring - 1);
    assert.ok(inMarch >= 60 && inMarch <= 62, `${year}: ${inMarch} minutes later in March`);
    const before = autumn === 1 ? minutesOf(sunsetAt(`${year}-10-31`, JAX).time) : at('11', autumn - 1);
    const inNovember = before - at('11', autumn);
    assert.ok(inNovember >= 60 && inNovember <= 62, `${year}: ${inNovember} minutes earlier in November`);
  }
});

test('the city chooses the place; any other city, or none, uses the first and says so', () => {
  assert.deepEqual(PLACES.map((p) => p.name), ['Jacksonville Beach', 'Tampa']);
  for (const city of [JAX, 'jacksonville beach', ' Jax Beach']) assert.deepEqual([placeOf(city).name, placeOf(city).known], ['Jacksonville Beach', true], city);
  for (const city of [TAMPA, 'tampa', ' Tampa Bay, Florida']) assert.deepEqual([placeOf(city).name, placeOf(city).known], ['Tampa', true], city);
  for (const city of ['St. Augustine, FL', 'Atlantic Beach', 'Tampax', '', null, undefined]) {
    assert.deepEqual([placeOf(city).name, placeOf(city).known], ['Jacksonville Beach', false], String(city));
  }
  assert.deepEqual(sunsetAt('2027-04-10', 'Miami'), { ...sunsetAt('2027-04-10', JAX), known: false });
});

test('an event\'s own sunset time comes first, whatever its date and city', () => {
  assert.deepEqual(sunsetOf({ event_date: '2027-04-10', city: TAMPA, sunset_time: '19:30:00' }), { time: '19:30', own: true });
  assert.deepEqual(sunsetOf({ event_date: '2027-04-10', city: TAMPA, sunset_time: null }), { time: '19:52', own: false, place: 'Tampa', known: true });
  assert.equal(sunsetOf({ city: TAMPA }), null);
  assert.equal(sunsetOf(null), null);
});

test('what is not a date, or not a time, is null', () => {
  for (const d of ['', null, '2027-02-30', '2027-13-01', '27-01-16', 'soon', '2027-1-6']) assert.equal(sunsetAt(d, JAX), null, String(d));
  for (const t of ['', null, '24:00', '7:52', '19:60', 'late']) assert.equal(minutesOf(t), null, String(t));
  assert.equal(minutesOf('19:52:00'), 1192);
  assert.equal(minutesOf('00:00'), 0);
});

test('the sunrise of the same day, for the picture (PyEphem again, within 2 minutes)', () => {
  for (const [date, city, time] of [['2027-01-16', JAX, '07:23'], ['2027-06-21', JAX, '06:24'], ['2027-04-10', TAMPA, '07:10']]) {
    const s = sunriseAt(date, city);
    assert.ok(Math.abs(minutesOf(s.time) - minutesOf(time)) <= 2, `${date}: ${s.time}, not ${time}`);
  }
  assert.equal(sunriseAt('soon', JAX), null);
});

test('the sky at every minute of a day: words in --paper read on its top (4.5:1), and it changes little by little', () => {
  const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const paper = lum([235, 233, 230]); // Graphite's, the darkest of the three sets that draw it
  for (const date of ['2027-01-16', '2027-06-21']) {
    const rise = minutesOf(sunriseAt(date, JAX).time), set = minutesOf(sunsetAt(date, JAX).time);
    let was = null;
    for (let m = 0; m < 1440; m++) {
      const sky = skyAt(m, rise, set);
      for (const part of ['top', 'water']) assert.ok((paper + 0.05) / (lum(sky[part]) + 0.05) >= 4.5, `${date} ${m}: ${part} ${sky[part]}`);
      if (was) for (const part of ['top', 'mid', 'low', 'water']) sky[part].forEach((v, i) => assert.ok(Math.abs(v - was[part][i]) <= 6, `${date} ${m}: ${part} jumps`));
      was = sky;
    }
    assert.equal(skyAt(0, rise, set).stars, 1, 'midnight');
    assert.equal(skyAt(set, rise, set).stars, 0, 'the sun is just down');
    assert.equal(skyAt(720, rise, set).stars, 0, 'noon');
    assert.deepEqual(skyAt(rise - 30, rise, set), skyAt(set + 30, rise, set), 'the morning is the evening the other way round');
  }
});
