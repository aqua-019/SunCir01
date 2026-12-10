import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicEvents, toPublicEvent, hhmm, volunteerCounts } from '../lib/events.js';

const row = (over) => ({
  slug: 'dec19',
  name: 'December Circuit',
  event_date: '2026-12-19',
  checkin_time: '15:30:00',
  start_time: '16:00:00',
  sunset_time: '17:29:00',
  venue: 'Oceanfront Park',
  address: '429 1st St S',
  city: 'Jacksonville Beach, FL',
  kind: 'paid',
  status: 'open',
  fee_adult_cents: 2000,
  fee_youth_cents: 1000,
  capacity: 80,
  going: 46,
  ...over,
});

test('an event row becomes the public shape', () => {
  assert.deepEqual(toPublicEvent(row()), {
    slug: 'dec19',
    name: 'December Circuit',
    event_date: '2026-12-19',
    checkin_time: '15:30',
    start_time: '16:00',
    sunset_time: '17:29',
    venue: 'Oceanfront Park',
    address: '429 1st St S',
    city: 'Jacksonville Beach, FL',
    kind: 'paid',
    status: 'open',
    fee_adult_cents: 2000,
    fee_youth_cents: 1000,
    capacity: 80,
    going: 46,
    spots_left: 34,
    volunteers: {},
    schedule: [],
  });
});

test('the schedule goes out as time, title and note, and nothing else', () => {
  const schedule = [
    { time: '15:30', title: 'Check-in opens', note: 'Show your pass' },
    { time: '16:00', title: '400m Run', note: null, extra: 'x' },
    { time: '4pm', title: 'bad time' },
    null,
  ];
  assert.deepEqual(toPublicEvent(row({ schedule })).schedule, [
    { time: '15:30', title: 'Check-in opens', note: 'Show your pass' },
    { time: '16:00', title: '400m Run', note: null },
  ]);
  assert.deepEqual(toPublicEvent(row({ schedule: null })).schedule, []);
});

test('volunteer counts per event and role', () => {
  const counts = volunteerCounts([
    { slug: 'dec19', role: 'timers', volunteers: 3 },
    { slug: 'dec19', role: 'setup', volunteers: '2' },
    { slug: 'tampa', role: 'dj', volunteers: 1 },
    { slug: null, role: 'x', volunteers: 9 },
  ]);
  assert.deepEqual(counts, { dec19: { timers: 3, setup: 2 }, tampa: { dj: 1 } });
  assert.deepEqual(toPublicEvent(row(), counts).volunteers, { timers: 3, setup: 2 });
  assert.deepEqual(toPublicEvent(row({ slug: 'other' }), counts).volunteers, {}, 'no offers yet');
  assert.equal(toPublicEvent(row(), null).volunteers, null, 'null when the counts could not be read');
  assert.deepEqual(publicEvents([row()], counts)[0].volunteers, { timers: 3, setup: 2 });
  assert.deepEqual(volunteerCounts(null), {});
});

test('spots left never goes below zero, and is null with no capacity', () => {
  assert.equal(toPublicEvent(row({ going: 90 })).spots_left, 0);
  assert.equal(toPublicEvent(row({ capacity: null })).spots_left, null);
  assert.equal(toPublicEvent(row({ going: '3' })).going, 3);
});

test('draft and past events are never returned', () => {
  const out = publicEvents([row({ slug: 'a', status: 'draft' }), row({ slug: 'b' }), row({ slug: 'c', status: 'closed' }), row({ slug: 'd', status: 'past' })]);
  assert.deepEqual(out.map((e) => [e.slug, e.status]), [['b', 'open'], ['c', 'closed']]);
  assert.deepEqual(publicEvents(null), []);
});

test('hhmm', () => {
  assert.equal(hhmm('09:05:00'), '09:05');
  assert.equal(hhmm(null), null);
  assert.equal(hhmm('soon'), null);
});
