// Events in the portal: the request readers, the rules the database applies (stated in lib/admin/events.js for the
// tests and the in-memory store) and the answer shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readEventCreate, readEventUpdate, eventUpdateRules, eventDeleteRule, feeRule, suggestSlug, adminEventOf, warningsOf, resultsSummaryOf,
  EVENT_FIELDS, NEW_SLUG,
} from '../lib/admin/events.js';

const NEW = { slug: 'jan16', name: 'January Circuit', event_date: '2027-01-16', kind: 'free' };
const AT = '2026-12-01 12:00:00.123456+00';
const ROW = {
  slug: 'jan16', name: 'January Circuit', status: 'draft', kind: 'paid', event_date: '2027-01-16', fee_adult_cents: 2000, fee_youth_cents: 1000,
  capacity: 80, host_fee_cents: null, host_up_to: null, challenges: ['run', 'pushups', 'squats', 'plank'], schedule: [], updated_at: AT,
};
const CTX = { today: '2026-12-10', registrations: 0, going: 0, resultChallenges: [] };
const err = (r) => (r.ok ? null : [r.error.code, r.error.field]);

test('create: the four required fields, the slug rule, and no status', () => {
  const r = readEventCreate(NEW);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { slug: 'jan16', fields: { name: 'January Circuit', event_date: '2027-01-16', kind: 'free' } });
  assert.deepEqual(err(readEventCreate({ ...NEW, slug: undefined })), ['invalid_event', 'slug']);
  for (const k of ['name', 'event_date', 'kind']) {
    const body = { ...NEW };
    delete body[k];
    assert.deepEqual(err(readEventCreate(body)), ['invalid_event', k], k);
  }
  assert.deepEqual(err(readEventCreate({ ...NEW, status: 'open' })), ['invalid_event', 'status']);
  assert.deepEqual(err(readEventCreate({ ...NEW, id: 'x' })), ['invalid', 'id']);
  assert.deepEqual(err(readEventCreate([])), ['invalid', null]);
  for (const s of ['jan16', 'dec-19', '2027-tampa', 'a1', 'x'.repeat(32)]) assert.ok(NEW_SLUG.test(s), s);
  for (const s of ['j', '-jan', 'Jan16', 'jan 16', 'jan_16', 'x'.repeat(33), 'jän16']) assert.ok(!NEW_SLUG.test(s), s);
});

test('create: every field is read the same way the database checks it', () => {
  const bad = [
    [{ name: 'Bell\u0007' }, 'name'], [{ name: 'x'.repeat(61) }, 'name'], [{ name: '   ' }, 'name'], [{ event_date: '2027-13-01' }, 'event_date'],
    [{ event_date: '2019-12-31' }, 'event_date'], [{ event_date: '2101-01-01' }, 'event_date'],
    [{ start_time: '24:00' }, 'start_time'], [{ sunset_time: '5:29' }, 'sunset_time'], [{ city: 'c'.repeat(81) }, 'city'],
    [{ kind: 'gift' }, 'kind'], [{ kind: 'paid', fee_adult_cents: -1 }, 'fee_adult_cents'], [{ kind: 'paid', fee_youth_cents: 100.5 }, 'fee_youth_cents'],
    [{ kind: 'paid', fee_adult_cents: 100001 }, 'fee_adult_cents'], [{ capacity: '80' }, 'capacity'], [{ kind: 'hosted', host_up_to: 0 }, 'host_up_to'],
    [{ kind: 'hosted', host_fee_cents: 1000001 }, 'host_fee_cents'], [{ challenges: ['run', 'pushups', 'squats', 'plank', 'run'] }, 'challenges'],
    [{ schedule: 'none' }, 'schedule'], [{ schedule: [{ time: '15:30', title: 'x', extra: 1 }] }, 'schedule'],
  ];
  for (const [over, field] of bad) assert.deepEqual(err(readEventCreate({ ...NEW, ...over })), ['invalid_event', field], JSON.stringify(over));
  const ok = readEventCreate({ ...NEW, kind: 'hosted', host_fee_cents: 180000, host_up_to: 150, capacity: null, venue: '', challenges: ['plank', 'run'], schedule: [{ time: '17:29', title: 'Sunset', note: '' }, { time: '15:30', title: 'Check-in' }] });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.fields.venue, null, 'an empty box is no value');
  assert.equal(readEventCreate({ ...NEW, name: 'Two\nlines' }).value.fields.name, 'Two lines', 'one line: white space folds');
  assert.deepEqual(ok.value.fields.challenges, ['plank', 'run'], 'in the order given');
  assert.deepEqual(ok.value.fields.schedule, [{ time: '15:30', title: 'Check-in', note: null }, { time: '17:29', title: 'Sunset', note: null }]);
});

test('the fee rules of lib/fees.js: paid needs a fee, free and hosted charge guests nothing, host fields are for hosted', () => {
  assert.deepEqual(err(readEventCreate({ ...NEW, kind: 'paid' })), ['fee_required', 'fee_adult_cents']);
  assert.equal(readEventCreate({ ...NEW, kind: 'paid', fee_youth_cents: 500 }).ok, true, 'a youth fee alone is a fee');
  assert.deepEqual(err(readEventCreate({ ...NEW, kind: 'free', fee_youth_cents: 500 })), ['fees_not_allowed', 'fee_adult_cents']);
  assert.deepEqual(err(readEventCreate({ ...NEW, kind: 'hosted', fee_adult_cents: 500 })), ['fees_not_allowed', 'fee_adult_cents']);
  assert.deepEqual(err(readEventCreate({ ...NEW, kind: 'paid', fee_adult_cents: 500, host_up_to: 40 })), ['host_only', 'host_fee_cents']);
  assert.equal(feeRule({ kind: 'hosted', fee_adult_cents: 0, fee_youth_cents: 0, host_fee_cents: null, host_up_to: null }), null, 'host fields are optional');
});

test('update: slug and updated_at name the row; only known fields; the slug never changes', () => {
  const r = readEventUpdate({ slug: 'dec19', updated_at: AT, status: 'open', capacity: '' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { slug: 'dec19', updatedAt: AT, fields: { status: 'open', capacity: null } });
  assert.ok(readEventUpdate({ slug: 'dec19', updated_at: '2026-12-01T12:00:00Z', name: 'x' }).ok);
  assert.deepEqual(err(readEventUpdate({ slug: 'dec19', name: 'x' })), ['invalid', 'updated_at']);
  assert.deepEqual(err(readEventUpdate({ slug: 'dec19', updated_at: 'now', name: 'x' })), ['invalid', 'updated_at']);
  assert.deepEqual(err(readEventUpdate({ slug: 'dec19', updated_at: AT })), ['invalid', null], 'nothing to save');
  assert.deepEqual(err(readEventUpdate({ slug: 'dec19', updated_at: AT, new_slug: 'x' })), ['invalid', 'new_slug']);
  assert.deepEqual(err(readEventUpdate({ updated_at: AT, name: 'x' })), ['invalid', 'slug']);
  assert.deepEqual(err(readEventUpdate({ slug: 'dec19', updated_at: AT, status: 'cancelled' })), ['invalid_event', 'status']);
  assert.equal(EVENT_FIELDS.includes('slug'), false);
});

test('update rules: changed_elsewhere first, then nothing to change, then the calendar, sign-ups and results', () => {
  const up = (fields, ctx = {}, row = {}) => eventUpdateRules({ ...ROW, ...row }, { updatedAt: AT, fields }, { ...CTX, ...ctx });
  assert.deepEqual(eventUpdateRules(ROW, { updatedAt: '2026-12-01 12:00:00.123455+00', fields: { name: 'x' } }, CTX), { changedElsewhere: true });
  assert.deepEqual(eventUpdateRules(ROW, { updatedAt: null, fields: { name: 'x' } }, CTX), { changedElsewhere: true });
  assert.deepEqual(up({ name: ROW.name }).changed, [], 'the same value changes nothing');
  assert.deepEqual(up({ name: 'New', capacity: 80 }).changed, ['name']);

  assert.equal(up({ status: 'open' }).error, undefined, 'open from today on');
  assert.equal(up({ status: 'open' }, {}, { event_date: '2026-12-10' }).error, undefined, 'open on the day itself');
  assert.deepEqual(up({ status: 'open' }, {}, { event_date: '2026-12-09' }).error, { code: 'date_passed' });
  assert.deepEqual(up({ event_date: '2026-12-09' }, {}, { status: 'open' }).error, { code: 'date_passed' }, 'moving an open event into the past');
  assert.equal(up({ name: 'Fix' }, {}, { status: 'open', event_date: '2026-12-09' }).error, undefined, 'other details of a date-passed open event');
  assert.deepEqual(up({ status: 'past' }).error, { code: 'date_ahead' });
  assert.equal(up({ status: 'past' }, {}, { event_date: '2026-12-10' }).error, undefined, 'past on the day itself');
  assert.deepEqual(up({ status: 'draft' }, { registrations: 1 }, { status: 'open' }).error, { code: 'has_signups', detail: 'status' });
  assert.equal(up({ status: 'closed' }, { registrations: 1 }, { status: 'open' }).error, undefined, 'closing with sign-ups is fine');
  assert.deepEqual(up({ kind: 'free', fee_adult_cents: 0, fee_youth_cents: 0 }, { registrations: 2 }).error, { code: 'has_signups', detail: 'kind' });
  assert.deepEqual(up({ kind: 'free' }).error, { code: 'fees_not_allowed' }, 'free with the old paid fees');
  assert.deepEqual(up({ fee_adult_cents: 0, fee_youth_cents: 0 }).error, { code: 'fee_required' });
  assert.deepEqual(up({ challenges: ['run'] }, { resultChallenges: ['plank', 'squats', 'run', 'plank'] }).error, { code: 'has_results', detail: 'plank,squats' });
  assert.equal(up({ challenges: ['plank', 'squats', 'run'] }, { resultChallenges: ['plank', 'squats', 'run'] }).error, undefined);
});

test('update warnings: capacity below the people going, a new date with sign-ups, new fees with sign-ups', () => {
  const r = eventUpdateRules(ROW, { updatedAt: AT, fields: { capacity: 3, event_date: '2027-01-17', fee_adult_cents: 2500 } }, { ...CTX, registrations: 2, going: 5 });
  assert.deepEqual(r.warnings, [
    { code: 'capacity_below_going', going: 5, capacity: 3 },
    { code: 'date_moved', registrations: 2 },
    { code: 'fees_new_signups_only', registrations: 2 },
  ]);
  assert.deepEqual(eventUpdateRules(ROW, { updatedAt: AT, fields: { event_date: '2027-01-17' } }, CTX).warnings, [], 'no sign-ups: no warning');
  const words = warningsOf([...r.warnings, { code: 'unknown' }, null]);
  assert.equal(words.length, 3);
  assert.match(words[0].message, /^5 people are already going, more than the new capacity of 3/);
  assert.match(words[1].message, /^2 sign-ups have the old date.*Email entrants/);
  assert.match(words[2].message, /new sign-ups only/);
});

test('delete: only a draft that nothing refers to', () => {
  assert.equal(eventDeleteRule({ status: 'draft' }), null);
  assert.equal(eventDeleteRule({ status: 'open' }), 'status');
  for (const k of ['registrations', 'messages', 'emails', 'results', 'payments']) assert.equal(eventDeleteRule({ status: 'draft' }, { [k]: 1 }), k);
});

test('a slug to suggest from the date, and the shapes the screen reads', () => {
  assert.equal(suggestSlug('2027-01-16'), 'jan16');
  assert.equal(suggestSlug('2026-12-19'), 'dec19');
  assert.equal(suggestSlug('2027-02-30'), '');
  assert.equal(suggestSlug(''), '');
  const e = adminEventOf({ ...ROW, checkin_time: '15:30:00', schedule: [{ time: '15:30', title: 'Check-in', note: null, x: 1 }], can_delete: true, id: 'hidden' });
  assert.equal(e.checkin_time, '15:30');
  assert.equal(e.id, undefined);
  assert.deepEqual(e.schedule, [{ time: '15:30', title: 'Check-in', note: null }]);
  assert.equal(e.updated_at, AT, 'updated_at goes back exactly as Postgres wrote it');
  assert.deepEqual(adminEventOf({ challenges: ['run', 'swim'] }).challenges, ['run']);
  assert.deepEqual(resultsSummaryOf({ count: '3', by_challenge: { run: 2, plank: 1, swim: 9 }, open_claims: 1 }),
    { count: 3, by_challenge: { run: 2, plank: 1 }, published_at: null, published_by: null, open_claims: 1 });
});
