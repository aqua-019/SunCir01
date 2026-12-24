// Events' timeline (step 48, lib/admin/timeline.js): who won, who came, what the next event has ready, and GET timeline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { winnersOf, timelineOf, REMINDER_DAYS } from '../lib/admin/timeline.js';
import { timeline } from '../lib/admin/handlers/event.js';

const TODAY = '2027-01-10';
const r = (challenge, name, value) => ({ challenge, name, value });
const row = (slug, over = {}) => ({
  slug, status: 'open', event_date: '2027-01-16', start_time: '16:00:00', venue: 'Oceanfront Park', sunset_time: null,
  results: [], messages: [], email_log: [], ...over,
});

test('the winner has the most points over the challenges, whatever the case a name is written in', () => {
  assert.deepEqual(winnersOf([r('run', 'Trey', 62), r('run', 'Ana', 65), r('pushups', 'trey', 40), r('pushups', 'Ana', 50), r('plank', 'TREY', 90)]), ['Trey']);
  assert.deepEqual(winnersOf([r('run', 'Trey', 62), r('run', 'Ana', 62)]), ['Ana', 'Trey'], 'level: both, by name');
  assert.deepEqual(winnersOf([r('run', null, 50), r('run', 'Ana', 62)]), ['Ana'], 'an unclaimed result wins nothing');
  assert.deepEqual(winnersOf([r('run', null, 50)]), []);
  assert.deepEqual(winnersOf([]), []);
  assert.deepEqual(winnersOf(null), []);
});

test('the next event: the one the site picks, with what is ready', () => {
  const rows = [row('feb', { event_date: '2027-02-20' }), row('jan', { messages: [{ id: 1 }, { id: 2 }], email_log: [{ created_at: '2027-01-02T10:00:00Z' }, { created_at: '2027-01-09T10:00:00Z' }] })];
  const of = (over = {}) => timelineOf({ role: 'owner', today: TODAY, rows, numbers: [], flyers: [{ slug: 'feb' }], needed: 17, ...over }).next;
  assert.deepEqual(of(), { slug: 'jan', sunset_time: null, page: true, flyer: true, crew: { confirmed: 2, needed: 17 }, reminder: '2027-01-09T10:00:00Z' });
  assert.equal(of({ flyers: [{ slug: 'jan' }] }).flyer, false);
  assert.equal(of({ flyers: null }).flyer, null, 'unread is unknown, not missing');
  assert.equal('reminder' in of({ role: 'staff' }), false, 'emailing everyone is an owner\'s job');
  rows[1].email_log.pop();
  assert.equal(of().reminder, null, `an email more than ${REMINDER_DAYS} days before is not the reminder`);
  rows[1].venue = null;
  assert.equal(of().page, false, 'a page with no place on it');
  assert.equal(timelineOf({ role: 'owner', today: TODAY, rows: [], numbers: [], flyers: [], needed: null }).next, null);
});

test('a past event: who won and how many came; before the door list, how many people its results name', () => {
  const rows = [
    row('oct', { status: 'past', event_date: '2026-10-14', results: [r('run', 'Trey', 62), r('run', 'Ana', 65), r('pushups', 'ANA', 10), r('run', null, 70), r('run', null, 71), r('plank', null, 9)] }),
    row('nov', { status: 'past', event_date: '2026-11-08' }),
  ];
  const { past } = timelineOf({ role: 'staff', today: TODAY, rows, numbers: [{ slug: 'nov', checked_in: 31 }, { slug: 'oct', checked_in: 0 }], flyers: [], needed: 17 });
  assert.deepEqual(past, { oct: { winners: ['Ana'], came: null, results: 4 }, nov: { winners: [], came: 31, results: 0 } });
});

test('GET timeline: one answer; a source that fails leaves its part unknown, the events themselves are needed', async () => {
  const lines = [];
  const log = { info() {}, warn: (...a) => lines.push(a.join(' ')), error: (...a) => lines.push(a.join(' ')) };
  const store = { timeline: async () => [row('jan')], numbersEvents: async () => { throw Object.assign(new Error('Ana Shore'), { code: 'PGRST202' }); }, eventsWithoutFlyer: async () => [], publicSite: async () => null };
  const ctx = (over = {}) => ({ staff: { role: 'owner' }, deps: { store: { ...store, ...over }, now: () => Date.parse('2027-01-10T18:00:00Z'), env: {}, log } });
  const res = await timeline(ctx());
  assert.equal(res.status, 200);
  const d = await res.json();
  assert.equal(d.next.slug, 'jan');
  assert.equal(d.next.flyer, true);
  assert.equal(d.next.crew.confirmed, 0);
  assert.ok(d.next.crew.needed > 0, 'the crew the site document asks for');
  assert.ok(lines.length === 1 && lines[0].includes('numbers') && !lines[0].includes('Ana'), 'codes only');
  assert.equal((await timeline(ctx({ timeline: async () => { throw new Error('down'); } }))).status, 500);
});
