// The home page's top half (step 29): public/home.js's pure parts (SCHOME.pure), the countdown's arithmetic and the
// venue's clock, and ui.js's hhmm, which turns an event's start time into the 24-hour "HH:MM" the countdown reads.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

function loadHome() {
  const window = {};
  vm.runInNewContext(read('public/home.js'), { window, Intl, Date, Math }, { filename: 'home.js' });
  return window.SCHOME.pure;
}
const H = loadHome();

test('SCHOME: with no page (no SCUI) home.js only sets its pure parts', () => {
  assert.deepEqual(Object.keys(H).sort(), ['nyOffset', 'pad', 'parts', 'venueMs']);
});

test('SCHOME: the wells are two digits, and days run past 99', () => {
  assert.equal(H.pad(0), '00');
  assert.equal(H.pad(7), '07');
  assert.equal(H.pad(42), '42');
  assert.equal(H.pad(123), '123');
});

test('SCHOME: milliseconds left become days, hours, minutes and seconds; nothing left is all zeros', () => {
  const ms = ((3 * 24 + 4) * 3600 + 5 * 60 + 6) * 1000 + 999;
  assert.deepEqual(plain(H.parts(ms)), { d: 3, h: 4, m: 5, s: 6 });
  assert.deepEqual(plain(H.parts(59999)), { d: 0, h: 0, m: 0, s: 59 });
  assert.deepEqual(plain(H.parts(0)), { d: 0, h: 0, m: 0, s: 0 });
  assert.deepEqual(plain(H.parts(-5000)), { d: 0, h: 0, m: 0, s: 0 }, 'the start has passed');
  assert.deepEqual(plain(H.parts(undefined)), { d: 0, h: 0, m: 0, s: 0 });
});

test('SCHOME: New York is five hours behind UTC in winter and four in summer', () => {
  assert.equal(H.nyOffset(Date.UTC(2026, 11, 19, 21)), -300);
  assert.equal(H.nyOffset(Date.UTC(2026, 6, 4, 16)), -240);
});

test('SCHOME: a wall-clock time at the venue is the right instant, on either side of a clock change', () => {
  assert.equal(H.venueMs('2026-12-19T16:00'), Date.UTC(2026, 11, 19, 21, 0), 'winter: 4 pm is 21:00 UTC');
  assert.equal(H.venueMs('2026-07-04T09:30'), Date.UTC(2026, 6, 4, 13, 30), 'summer: 9:30 am is 13:30 UTC');
  assert.equal(H.venueMs('2027-03-14T12:00'), Date.UTC(2027, 2, 14, 16, 0), 'the day the clocks go forward, after');
  assert.equal(H.venueMs('2027-03-14T01:00'), Date.UTC(2027, 2, 14, 6, 0), 'the day the clocks go forward, before');
  assert.equal(H.venueMs('2027-11-07T12:00'), Date.UTC(2027, 10, 7, 17, 0), 'the day the clocks go back, after');
});

test('SCHOME: a time that does not read is no instant (the wells show "–")', () => {
  for (const bad of [undefined, null, '', '2026-12-19', '2026-12-19T', '2026-12-19T4:00 pm', 'TBA']) {
    assert.equal(H.venueMs(bad), null, String(bad));
  }
});

// ui.js's hhmm, read out of the file: it runs inside the page's closure, with T for the site's words.
function loadHhmm(pm) {
  const src = /function hhmm\(t\) \{[\s\S]*?\n  \}\n/.exec(read('public/ui.js'));
  assert.ok(src, 'ui.js has hhmm');
  return vm.runInNewContext(src[0] + '; hhmm', { T: (k) => (k === 'date.pm' ? pm : k) });
}

test('ui.js hhmm: an event\'s start, from the database or from data.js, as 24-hour HH:MM', () => {
  const hhmm = loadHhmm('pm');
  assert.equal(hhmm('16:00:00'), '16:00', 'the database\'s time');
  assert.equal(hhmm('09:30'), '09:30');
  assert.equal(hhmm('4:00 pm'), '16:00', 'data.js\'s words');
  assert.equal(hhmm('4:00 PM'), '16:00');
  assert.equal(hhmm('12:15 pm'), '12:15', 'noon');
  assert.equal(hhmm('12:15 am'), '00:15', 'midnight');
  assert.equal(hhmm('9:05 am'), '09:05');
  assert.equal(hhmm(''), '');
  assert.equal(hhmm(undefined), '');
  assert.equal(hhmm('TBA'), '');
  assert.equal(loadHhmm('p.m.')('7:45 p.m.'), '19:45', 'the site\'s own word for pm');
});
