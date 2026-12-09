import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicEvents, toPublicEvent, hhmm } from '../lib/events.js';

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
  });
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
