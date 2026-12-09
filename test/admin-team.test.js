import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkTeamChange, meOf, staffOf, overviewEventOf, messageOf, messageCursor, readMessageCursor, ROLES, MESSAGE_STATUSES,
} from '../lib/admin/team.js';

const ME = 'a0000000-0000-4000-8000-000000000001';
const OTHER = 'a0000000-0000-4000-8000-000000000002';
const THIRD = 'a0000000-0000-4000-8000-000000000003';
const row = (id, role, active = true) => ({ id, role, active });

test('roles and message statuses', () => {
  assert.deepEqual(ROLES, ['owner', 'staff']);
  assert.deepEqual(MESSAGE_STATUSES, ['new', 'read', 'done']);
});

test('an owner cannot demote or deactivate themself', () => {
  const team = [row(ME, 'owner'), row(OTHER, 'owner')];
  const self = row(ME, 'owner');
  assert.equal(checkTeamChange({ actorId: ME, target: self, next: { role: 'staff', active: true }, team }), 'cannot_change_self');
  assert.equal(checkTeamChange({ actorId: ME, target: self, next: { role: 'owner', active: false }, team }), 'cannot_change_self');
  assert.equal(checkTeamChange({ actorId: ME, target: self, next: { role: 'owner', active: true }, team }), null, 'renaming yourself is fine');
});

test('one active owner must always remain', () => {
  // The actor is listed as inactive here, as can happen when two owners act at once: the database has the last word.
  const team = [row(ME, 'owner', false), row(OTHER, 'owner'), row(THIRD, 'staff')];
  const target = row(OTHER, 'owner');
  assert.equal(checkTeamChange({ actorId: ME, target, next: { role: 'staff', active: true }, team }), 'last_owner');
  assert.equal(checkTeamChange({ actorId: ME, target, next: { role: 'owner', active: false }, team }), 'last_owner');
  assert.equal(checkTeamChange({ actorId: ME, target, next: { role: 'owner', active: true }, team }), null);
});

test('demoting or deactivating another owner is fine while an owner remains', () => {
  const team = [row(ME, 'owner'), row(OTHER, 'owner'), row(THIRD, 'staff')];
  assert.equal(checkTeamChange({ actorId: ME, target: row(OTHER, 'owner'), next: { role: 'staff', active: true }, team }), null);
  assert.equal(checkTeamChange({ actorId: ME, target: row(OTHER, 'owner'), next: { role: 'owner', active: false }, team }), null);
  assert.equal(checkTeamChange({ actorId: ME, target: row(THIRD, 'staff'), next: { role: 'staff', active: false }, team }), null);
  assert.equal(checkTeamChange({ actorId: ME, target: row(THIRD, 'staff'), next: { role: 'owner', active: true }, team }), null);
});

test('inactive owners do not count', () => {
  const team = [row(ME, 'owner'), row(OTHER, 'owner', false)];
  assert.equal(checkTeamChange({ actorId: ME, target: row(ME, 'owner'), next: { role: 'owner', active: true }, team }), null);
  // Re-activating an inactive owner adds one.
  assert.equal(checkTeamChange({ actorId: ME, target: row(OTHER, 'owner', false), next: { role: 'owner', active: true }, team }), null);
});

test('meOf and staffOf', () => {
  const s = { id: ME, user_id: 'u1', display_name: 'Sasha', email: 'sasha@example.com', role: 'owner', active: true, must_change_password: false, last_seen_at: null, created_at: '2026-12-09T15:00:00Z' };
  assert.deepEqual(meOf(s), { id: ME, name: 'Sasha', email: 'sasha@example.com', role: 'owner', must_change_password: false });
  assert.equal(staffOf(s, ME).you, true);
  assert.equal(staffOf(s, OTHER).you, false);
  assert.equal(staffOf({ ...s, display_name: undefined, name: 'From JSON' }).name, 'From JSON');
  assert.ok(!('user_id' in staffOf(s)), 'the Auth user id is not sent to the page');
});

test('overviewEventOf: times as hh:mm, counts as numbers', () => {
  const e = overviewEventOf({ id: 'x', slug: 'dec19', name: 'December Circuit', status: 'open', kind: 'paid', event_date: '2026-12-19', start_time: '16:00:00', city: 'Jacksonville Beach', capacity: 80, upcoming: true, registrations: '3', going: 5, adults: 3, youth: 2, unpaid_registrations: 2, owed_cents: 5000, volunteers: 1, new_messages: null });
  assert.equal(e.start_time, '16:00');
  assert.equal(e.registrations, 3);
  assert.equal(e.new_messages, 0);
  assert.equal(e.capacity, 80);
  assert.equal(overviewEventOf({ capacity: null }).capacity, null);
  assert.equal(overviewEventOf({ start_time: null }).start_time, null);
});

test('messageOf: the shape the page reads, with labelled details', () => {
  const m = messageOf({
    id: 'm1', created_at: '2026-12-09 15:04:05.123456+00', kind: 'booking', status: 'new', from_name: 'Pat', from_email: 'pat@example.com',
    from_phone: null, body: 'Hello', details: { date: '2027-01-10', guests: 40 }, event_slug: null, event_name: null, event_date: null, pass_code: null,
  });
  assert.equal(m.received_at, '2026-12-09 15:04:05.123456+00');
  assert.equal(m.text, 'Hello');
  assert.equal(m.event, null);
  assert.ok(Array.isArray(m.detail_rows) && m.detail_rows.length === 2);
  assert.ok(m.detail_rows.every((r) => Array.isArray(r) && r.length === 2));
  assert.deepEqual(messageOf({ id: 'x', details: [1, 2] }).details, {});
  assert.deepEqual(messageOf({ id: 'x', event_slug: 'dec19', event_name: 'December Circuit', event_date: '2026-12-19' }).event,
    { slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19' });
});

test('message cursor: round trip, microseconds kept', () => {
  const id = 'b1b2c3d4-0000-4000-8000-00000000abcd';
  const at = '2026-12-09 15:04:05.123456+00';
  const c = messageCursor({ created_at: at, id });
  assert.equal(c, `${at}~${id}`);
  assert.deepEqual(readMessageCursor(c), { ok: true, at, id });
  assert.deepEqual(readMessageCursor('2026-12-09T15:04:05Z~' + id), { ok: true, at: '2026-12-09T15:04:05Z', id });
  assert.deepEqual(readMessageCursor(null), { ok: true, at: null, id: null });
  assert.deepEqual(readMessageCursor(''), { ok: true, at: null, id: null });
});

test('message cursor: anything else is refused', () => {
  for (const bad of ['x', '~', `~b1b2c3d4-0000-4000-8000-00000000abcd`, '2026-12-09T15:04:05Z~not-a-uuid', `yesterday~b1b2c3d4-0000-4000-8000-00000000abcd`,
    `2026-12-09T15:04:05Z'; drop table x;--~b1b2c3d4-0000-4000-8000-00000000abcd`]) {
    assert.equal(readMessageCursor(bad).ok, false, bad);
  }
});
