// Step 23: Today's rules (lib/admin/today.js: every row, both roles, a failed source, the order), GET today, the search
// reader and GET search (lengths, pass codes, accents, the answer's shape, never logged), and GET messages' filters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  todayOf, nextEventOf, crewNeeded, daysBetween, addDays, ROW_KINDS, UNPAID_DAYS, FLYER_DAYS, NIGHT_DAYS, nightOf, jobOf, bandOf, tiesOf, venueMinutes,
} from '../lib/admin/today.js';
import { today, search, readSearch, searchAnswerOf, SEARCH_HEADER, SEARCH_NOT_READY } from '../lib/admin/handlers/today.js';
import { listMessages, readMessageFilters, messageCountsOf, FILTERS_NOT_READY, MESSAGES_PAGE } from '../lib/admin/handlers/team.js';
import { missingFunction } from '../lib/admin/handlers/shared.js';
import { defaultDocument } from '../lib/site/default.js';

const TODAY = '2026-12-09';
const ev = (slug, over = {}) => ({
  slug, name: `Event ${slug}`, status: 'open', kind: 'paid', event_date: '2026-12-19', start_time: '16:00', city: null,
  capacity: 80, upcoming: true, registrations: 0, going: 0, adults: 0, youth: 0, unpaid_registrations: 0, owed_cents: 0,
  volunteers: 0, new_messages: 0, updated_at: '2026-12-01T10:00:00Z', results: 0, results_published_at: null, open_claims: 0,
  media: 0, date_passed: false, ...over,
});

// Every source with something to do: one row of each kind.
function busy() {
  return {
    events: [
      ev('dec19', { unpaid_registrations: 2, owed_cents: 6000, going: 30, volunteers: 4 }),
      ev('nov08', { event_date: '2026-11-08', status: 'past', upcoming: false, results: 5, open_claims: 1 }),
      ev('dec01', { event_date: '2026-12-01', status: 'closed', upcoming: false, date_passed: true }),
      ev('jan30', { event_date: '2027-01-30', unpaid_registrations: 9 }),
      ev('draft', { status: 'draft', event_date: '2027-03-01' }),
    ],
    newMessages: 4,
    kinds: { all: { total: 9, new: 4 }, booking: { total: 3, new: 1 }, volunteer: { total: 2, new: 2 }, claim: { total: 1, new: 1 }, contact: { total: 3, new: 0 }, privacy: { total: 0, new: 0 } },
    passes: { waiting: 3, test_addresses: 1, undeliverable: 0 },
    emailOn: true,
    paymentFlags: [{ id: 'f1' }, { id: 'f2' }],
    emails: [{ id: 'e1' }],
    uploads: [{ id: 'u1' }, { id: 'u2' }, { id: 'u3' }],
    site: { draft: { updated_at: '2026-12-08T20:00:00Z', updated_by: 'Jo', updated_by_you: false } },
    waitlists: [{ slug: 'dec19', name: 'Event dec19', event_date: '2026-12-19', waiting: 3, spots_free: 1 }],
    inbox: { mine: 2, bookings: 1, volunteers: [{ slug: 'dec19', event_date: '2026-12-19', to_confirm: 3 }, { slug: 'jan30', event_date: '2027-01-30', to_confirm: 5 }] },
    flyers: [{ slug: 'dec19', name: 'Event dec19', event_date: '2026-12-19' }],
  };
}

// ---------------------------------------------------------------- todayOf

test('todayOf: an owner gets every row, one of each kind, in the set order', () => {
  const out = todayOf({ role: 'owner', today: TODAY, sources: busy() });
  assert.deepEqual(out.rows.map((r) => r.kind), ROW_KINDS);
  assert.deepEqual(out.unchecked, []);
  const by = Object.fromEntries(out.rows.map((r) => [r.kind, r]));
  assert.deepEqual(by.claims, { id: 'claims:nov08', kind: 'claims', count: 1, event: { slug: 'nov08', name: 'Event nov08', event_date: '2026-11-08' } });
  assert.deepEqual(by.messages, { id: 'messages', kind: 'messages', count: 4, bookings: 1, volunteers: 2, claims: 1 });
  assert.deepEqual(by.mark_past, { id: 'mark_past:dec01', kind: 'mark_past', event: { slug: 'dec01', name: 'Event dec01', event_date: '2026-12-01', updated_at: '2026-12-01T10:00:00Z' } });
  assert.deepEqual(by.results, { id: 'results:nov08', kind: 'results', count: 5, event: { slug: 'nov08', name: 'Event nov08', event_date: '2026-11-08' } });
  assert.deepEqual(by.unpaid, { id: 'unpaid:dec19', kind: 'unpaid', count: 2, owed_cents: 6000, event: { slug: 'dec19', name: 'Event dec19', event_date: '2026-12-19' } });
  assert.deepEqual(by.waitlist, { id: 'waitlist:dec19', kind: 'waitlist', count: 3, spots: 1, event: { slug: 'dec19', name: 'Event dec19', event_date: '2026-12-19' } });
  assert.deepEqual(by.mine, { id: 'mine', kind: 'mine', count: 2 });
  assert.deepEqual(by.bookings, { id: 'bookings', kind: 'bookings', count: 1 });
  assert.deepEqual(by.volunteers, { id: 'volunteers:dec19', kind: 'volunteers', count: 3, event: { slug: 'dec19', name: 'Event dec19', event_date: '2026-12-19' } });
  assert.deepEqual(by.flyer, { id: 'flyer:dec19', kind: 'flyer', event: { slug: 'dec19', name: 'Event dec19', event_date: '2026-12-19' } });
  assert.deepEqual(by.passes, { id: 'passes', kind: 'passes', count: 3, test_addresses: 1, undeliverable: 0 });
  assert.deepEqual(by.payments, { id: 'payments', kind: 'payments', count: 2 });
  assert.deepEqual(by.emails, { id: 'emails', kind: 'emails', count: 1, first: 'e1' });
  assert.deepEqual(by.uploads, { id: 'uploads', kind: 'uploads', count: 3 });
  assert.deepEqual(by.draft, { id: 'draft', kind: 'draft', at: '2026-12-08T20:00:00Z', by: 'Jo', by_you: false });
  // every row has a unique id, for keyed drawing
  assert.equal(new Set(out.rows.map((r) => r.id)).size, out.rows.length);
});

test('todayOf: staff never get an owner\'s row, even when its source answered', () => {
  const out = todayOf({ role: 'staff', today: TODAY, sources: busy() });
  assert.deepEqual(out.rows.map((r) => r.kind), ['claims', 'messages', 'mine', 'bookings', 'results', 'unpaid', 'waitlist', 'volunteers', 'flyer', 'draft']);
  assert.deepEqual(out.unchecked, []);
  for (const r of out.rows) assert.ok(!['mark_past', 'passes', 'payments', 'emails', 'uploads'].includes(r.kind));
});

test('todayOf: nothing to do is no rows at all, and a count of 0 is never a row', () => {
  const quiet = {
    events: [ev('dec19')], newMessages: 0, kinds: null, passes: { waiting: 0 }, emailOn: true, paymentFlags: [], emails: [], uploads: [], site: { draft: null },
    waitlists: [{ slug: 'dec19', name: 'Event dec19', event_date: '2026-12-19', waiting: 0, spots_free: 2 }, { slug: 'jan30', name: 'J', event_date: '2027-01-30', waiting: 4, spots_free: 0 }],
    inbox: { mine: 0, bookings: 0, volunteers: [{ slug: 'dec19', event_date: '2026-12-19', to_confirm: 0 }] },
  };
  for (const role of ['owner', 'staff']) assert.deepEqual(todayOf({ role, today: TODAY, sources: quiet }).rows, [], role);
});

test('todayOf: a source that failed leaves its rows out and is named once in unchecked', () => {
  const s = { ...busy(), events: null, newMessages: null, passes: null, paymentFlags: null, emails: null, uploads: null, site: null, waitlists: null, inbox: null, flyers: null };
  const owner = todayOf({ role: 'owner', today: TODAY, sources: s });
  assert.deepEqual(owner.rows, []);
  assert.deepEqual(owner.unchecked, ['events', 'inbox', 'waitlist', 'flyers', 'passes', 'payments', 'emails', 'uploads', 'site']);
  assert.equal(owner.next, null);
  // staff are never asked for an owner's sources: undefined is "not read", not "failed"
  const staff = todayOf({ role: 'staff', today: TODAY, sources: { events: null, newMessages: null, site: null } });
  assert.deepEqual(staff.unchecked, ['events', 'site'], 'waitlists, inbox and flyers undefined (before 0015, 0016 and 0018): not unchecked');
  // one source failing leaves the rest
  const one = todayOf({ role: 'owner', today: TODAY, sources: { ...busy(), uploads: null } });
  assert.deepEqual(one.rows.map((r) => r.kind), ROW_KINDS.filter((k) => k !== 'uploads'));
  assert.deepEqual(one.unchecked, ['uploads']);
});

test('todayOf: without the message breakdown (no 0013 yet) the row keeps its total, and nothing is unchecked', () => {
  const out = todayOf({ role: 'staff', today: TODAY, sources: { ...busy(), kinds: null } });
  const m = out.rows.find((r) => r.kind === 'messages');
  assert.deepEqual(m, { id: 'messages', kind: 'messages', count: 4, bookings: null, volunteers: null, claims: null });
  assert.deepEqual(out.unchecked, []);
});

test('todayOf: passes only while email is on; unpaid only on an open or closed event in the next 14 days', () => {
  const off = todayOf({ role: 'owner', today: TODAY, sources: { ...busy(), emailOn: false, passes: undefined } });
  assert.ok(!off.rows.some((r) => r.kind === 'passes'));
  assert.ok(!off.unchecked.includes('passes'));
  const edge = (date, status = 'open') => todayOf({ role: 'staff', today: TODAY, sources: { events: [ev('x', { event_date: date, status, unpaid_registrations: 1 })], newMessages: 0, site: { draft: null } } }).rows;
  assert.equal(edge(TODAY).length, 1, 'today');
  assert.equal(edge(addDays(TODAY, UNPAID_DAYS)).length, 1, 'the 14th day');
  assert.equal(edge(addDays(TODAY, UNPAID_DAYS + 1)).length, 0, 'the 15th day');
  assert.equal(edge('2026-12-08').length, 0, 'yesterday');
  assert.equal(edge('2026-12-12', 'closed').length, 1, 'closed');
  assert.equal(edge('2026-12-12', 'draft').length, 0, 'a draft');
});

test('todayOf: results only once the day has come, not published, and never on a draft; several events soonest first', () => {
  const rows = (events) => todayOf({ role: 'owner', today: TODAY, sources: { events, newMessages: 0, site: { draft: null } } }).rows;
  assert.equal(rows([ev('a', { event_date: '2026-12-10', results: 2 })]).length, 0, 'not yet');
  assert.equal(rows([ev('a', { event_date: TODAY, results: 2 })]).length, 1, 'today');
  assert.equal(rows([ev('a', { event_date: '2026-12-01', results: 2, results_published_at: '2026-12-02T00:00:00Z' })]).length, 0, 'published');
  assert.equal(rows([ev('a', { event_date: '2026-12-01', status: 'draft', results: 2 })]).length, 0, 'a draft');
  const two = rows([
    ev('b', { event_date: '2026-12-05', open_claims: 1, results: 1 }),
    ev('a', { event_date: '2026-11-05', open_claims: 2, results: 1 }),
  ]);
  assert.deepEqual(two.map((r) => r.id), ['claims:a', 'claims:b', 'results:a', 'results:b']);
});

test('nextEventOf: the event the home page leads with, how far off, spots left or no limit', () => {
  const events = [
    ev('closed-soon', { status: 'closed', event_date: '2026-12-10' }),
    ev('open-later', { event_date: '2026-12-19', going: 78, capacity: 80, volunteers: 3 }),
    ev('gone', { event_date: '2026-12-01' }),
  ];
  assert.deepEqual(nextEventOf(events, TODAY), {
    slug: 'open-later', name: 'Event open-later', event_date: '2026-12-19', start_time: '16:00', sunset_time: null, status: 'open', days: 10,
    going: 78, capacity: 80, spots_left: 2, volunteers: 3, venue: null, city: null, crew: null,
  });
  assert.equal(nextEventOf([ev('a', { going: 90, capacity: 80 })], TODAY).spots_left, 0);
  assert.equal(nextEventOf([ev('a', { capacity: null })], TODAY).spots_left, null);
  assert.equal(nextEventOf([events[0]], TODAY).slug, 'closed-soon', 'no open one: the earliest closed');
  assert.equal(nextEventOf([events[2], ev('d', { status: 'draft' })], TODAY), null);
  assert.equal(nextEventOf([ev('t', { event_date: TODAY })], TODAY).days, 0);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(addDays('2026-12-25', 14), '2027-01-08');
});

test('nextEventOf (step 37): its place, and its crew only with both numbers', () => {
  const at = (extra, over = {}) => nextEventOf([ev('dec19', { city: 'Jacksonville Beach, FL', ...over })], TODAY, extra);
  const place = { venue: ' Oceanfront Park ', city: 'Jacksonville Beach, FL' };
  assert.deepEqual([at({ place }).venue, at({ place }).city], ['Oceanfront Park', 'Jacksonville Beach, FL']);
  assert.deepEqual([at({ place: { venue: null, city: null } }).venue, at({ place: { venue: '', city: null } }).city], [null, 'Jacksonville Beach, FL'], 'no venue yet: the overview\'s city');
  assert.equal(at({ place: null }).venue, null, 'could not be read');
  assert.equal(at({ place: { ...place, sunset_time: '17:27:00' } }).sunset_time, '17:27:00', 'its own sunset (step 48)');
  assert.equal(at({}, { city: null }).city, null);
  assert.deepEqual(at({ crew: { confirmed: 3, needed: 17 } }).crew, { confirmed: 3, needed: 17 });
  assert.deepEqual(at({ crew: { confirmed: 0, needed: 17 } }).crew, { confirmed: 0, needed: 17 }, 'nobody confirmed yet is a number');
  for (const crew of [null, { confirmed: 3, needed: null }, { confirmed: 3, needed: 0 }, { confirmed: null, needed: 17 }]) assert.equal(at({ crew }).crew, null, JSON.stringify(crew));
  assert.equal(crewNeeded([{ id: 'timers', need: 4 }, { id: 'reps', need: 6 }, { id: 'dj' }]), 10);
  for (const roles of [null, [], [{ id: 'dj' }], [{ id: 'dj', need: 0 }]]) assert.equal(crewNeeded(roles), null);
});

// ---------------------------------------------------------------- GET today

function ctxFor(role, store, { env = {}, url = 'https://x.test/api/admin?route=today', headers = {} } = {}) {
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  return {
    lines,
    ctx: {
      request: new Request(url, { headers }),
      url: new URL(url),
      staff: { id: 'me', role },
      deps: { store, env, log: { info: say, warn: say, error: say }, now: () => Date.parse('2026-12-09T15:00:00Z') },
    },
  };
}

const EMAIL_ON = { RESEND_API_KEY: 're_x', EMAIL_FROM: 'Sunset Circuit <hello@example.com>', TEAM_INBOX: 'team@example.com' };

function todayStore(over = {}) {
  const calls = [];
  const track = (name, v) => async (...a) => { calls.push(name); return typeof v === 'function' ? v(...a) : v; };
  return {
    calls,
    overview: track('overview', { today: TODAY, events: busy().events, new_messages: 4 }),
    listMessagesFiltered: track('listMessagesFiltered', { messages: [], counts: busy().kinds }),
    siteState: track('siteState', { versions: [{ id: 'v9', number: 9, status: 'draft', updated_at: '2026-12-08T20:00:00Z', updated_by: 's2' }], staff: [{ id: 's2', display_name: 'Jo' }] }),
    passCounts: track('passCounts', { waiting: 3, test_addresses: 0, undeliverable: 0 }),
    paymentFlags: track('paymentFlags', [{ id: 'f1' }]),
    listEmails: track('listEmails', { emails: [], unfinished: [{ id: 'e1' }] }),
    mediaUnfinished: track('mediaUnfinished', [{ id: 'u1' }]),
    waitlistToday: track('waitlistToday', busy().waitlists),
    eventsWithoutFlyer: track('eventsWithoutFlyer', busy().flyers),
    messagesToday: track('messagesToday', (id) => (id === 'me' ? busy().inbox : null)),
    ...over,
  };
}

test('GET today: owners read every source in one go; staff never read an owner\'s', async () => {
  const store = todayStore();
  const { ctx } = ctxFor('owner', store, { env: EMAIL_ON });
  const res = await today(ctx);
  assert.equal(res.status, 200);
  const d = await res.json();
  assert.equal(d.today, TODAY);
  assert.equal(d.email_on, true);
  assert.equal(d.new_messages, 4);
  assert.deepEqual(d.rows.map((r) => r.kind), ROW_KINDS);
  assert.equal(d.next.slug, 'dec19');
  assert.deepEqual(d.unchecked, []);
  assert.deepEqual(store.calls.sort(), ['eventsWithoutFlyer', 'listEmails', 'listMessagesFiltered', 'mediaUnfinished', 'messagesToday', 'overview', 'passCounts', 'paymentFlags', 'siteState', 'waitlistToday']);

  const s2 = todayStore();
  const st = ctxFor('staff', s2, { env: EMAIL_ON });
  const sd = await (await today(st.ctx)).json();
  assert.deepEqual(s2.calls.sort(), ['eventsWithoutFlyer', 'listMessagesFiltered', 'messagesToday', 'overview', 'siteState', 'waitlistToday']);
  assert.deepEqual(sd.rows.map((r) => r.kind), ['claims', 'messages', 'mine', 'bookings', 'results', 'unpaid', 'waitlist', 'volunteers', 'flyer', 'draft']);
  assert.equal('email_on' in sd, false);
});

test('GET today: a source that fails is left out and logged as a code; a database without 0013 is quiet', async () => {
  const boom = async () => { throw Object.assign(new Error('Jo jo@example.com'), { code: 'ECONNRESET' }); };
  const missing = async () => { throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202' }); };
  const store = todayStore({ mediaUnfinished: boom, siteState: boom, listMessagesFiltered: missing });
  const { ctx, lines } = ctxFor('owner', store, { env: EMAIL_ON });
  const d = await (await today(ctx)).json();
  assert.deepEqual(d.unchecked, ['uploads', 'site']);
  assert.ok(!d.rows.some((r) => r.kind === 'uploads' || r.kind === 'draft'));
  assert.equal(d.rows.find((r) => r.kind === 'messages').bookings, null);
  assert.ok(lines.some((l) => l.includes('ECONNRESET')));
  assert.ok(!lines.some((l) => l.includes('PGRST202')), 'a missing 0013 function is expected, not an error');
  assert.ok(!lines.join('\n').includes('@'), 'never an address in the log');

  // the overview failing: no event rows, no next event, still an answer
  const d2 = await (await today(ctxFor('staff', todayStore({ overview: boom }), {}).ctx)).json();
  assert.equal(d2.next, null);
  assert.equal(d2.new_messages, null);
  assert.deepEqual(d2.unchecked, ['events']);
  assert.equal(d2.today, TODAY, 'the day in New York from the clock');
});

test('GET today (step 37): the next event\'s place and crew, read beside the overview; what is missing is left out, quietly for the page', async () => {
  const roles = [{ id: 'timers', name: 'Timers', need: 4 }, { id: 'dj', name: 'DJ', need: 1 }];
  const events = busy().events;
  const asked = [];
  const over = {
    overview: async () => ({ today: TODAY, events, new_messages: 0 }),
    upcoming: async (day) => {
      asked.push(day);
      return [{ slug: 'jan9', venue: 'Elsewhere', city: null, confirmed: 9 }, { slug: 'dec19', venue: 'Oceanfront Park', city: 'Jacksonville Beach, FL', confirmed: 3 }];
    },
    publicSite: async () => ({ number: 4, doc: { ...defaultDocument(), lists: { ...defaultDocument().lists, roles } } }),
  };
  const get = async (o, role = 'staff') => {
    const { ctx, lines } = ctxFor(role, todayStore(o));
    return { d: await (await today(ctx)).json(), lines };
  };
  const { d } = await get(over);
  assert.deepEqual(asked, [TODAY], 'one read, of the events from today on');
  assert.deepEqual([d.next.venue, d.next.city, d.next.crew], ['Oceanfront Park', 'Jacksonville Beach, FL', { confirmed: 3, needed: 5 }]);

  // an event with no venue yet
  const bare = await get({ ...over, upcoming: async () => [{ slug: 'dec19', venue: null, city: null, confirmed: 0 }] });
  assert.deepEqual([bare.d.next.venue, bare.d.next.city, bare.d.next.crew.confirmed], [null, null, 0]);

  // the published site unread: the default document's roles (17 spots)
  assert.equal((await get({ ...over, publicSite: async () => null })).d.next.crew.needed, 17);

  // unread: the line goes without it, nothing else changes, and the log carries a code only
  const boom = async () => { throw Object.assign(new Error('Oceanfront jo@example.com'), { code: 'ECONNRESET' }); };
  const { d: d2, lines } = await get({ ...over, upcoming: boom });
  assert.deepEqual([d2.next.slug, d2.next.venue, d2.next.crew], ['dec19', null, null]);
  assert.deepEqual(d2.unchecked, []);
  assert.equal(lines.filter((l) => l.includes('ECONNRESET')).length, 1);
  assert.ok(!lines.join('').includes('@') && !lines.join('').includes('Oceanfront'));

  // no event ahead, or not among those read
  assert.equal((await get({ ...over, overview: async () => ({ today: TODAY, events: [], new_messages: 0 }) })).d.next, null);
  assert.deepEqual((({ venue, crew }) => [venue, crew])((await get({ ...over, upcoming: async () => [] })).d.next), [null, null]);
});

// ---------------------------------------------------------------- the search reader

test('readSearch: 2 to 80 characters, spaces squeezed, accents and pass codes kept as typed', () => {
  const enc = encodeURIComponent;
  assert.equal(readSearch(enc('z')).error.code, 'too_short');
  assert.equal(readSearch(enc('  z  ')).error.code, 'too_short');
  assert.equal(readSearch('').error.code, 'too_short');
  assert.equal(readSearch(null).error.code, 'too_short');
  assert.deepEqual(readSearch(enc('zo')), { ok: true, value: 'zo' });
  assert.equal(readSearch(enc('x'.repeat(80))).value.length, 80);
  assert.equal(readSearch(enc('x'.repeat(81))).error.code, 'too_long');
  assert.equal(readSearch(enc('é'.repeat(80))).ok, true, 'characters, not bytes');
  assert.deepEqual(readSearch(enc('  Zoë   Ålvarez ')), { ok: true, value: 'Zoë Ålvarez' });
  assert.equal(readSearch(enc('Zoë')).value, 'Zoë', 'one form of each accent (NFC)');
  assert.equal(readSearch(enc('SC-7K2M-9XWF-H4AR')).value, 'SC-7K2M-9XWF-H4AR', 'a pass code with its dashes');
  assert.equal(readSearch(enc('sc7k2m9xwfh4ar')).value, 'sc7k2m9xwfh4ar', 'and without');
  assert.equal(readSearch(enc('(904) 555-0142')).value, '(904) 555-0142');
  assert.equal(readSearch('%E0%A4%A').error.code, 'invalid', 'a broken encoding');
  assert.equal(readSearch(enc('ab\u0000cd')).error.code, 'invalid', 'a control character');
  assert.equal(readSearch(enc('zoe'), true).error.code, 'search_in_address');
  assert.equal(readSearch(enc('zoe')).error, undefined);
});

test('searchAnswerOf: what the screen shows, where each opens, and how many more', () => {
  const d = searchAnswerOf({
    people: {
      total: 12,
      items: [{ entrant_id: 'n1', registration_id: 'r1', name: 'Zoë', pass_code: 'SC-AAAA-BBBB-CCCC', payment_status: 'unpaid', checked_in: true, event: { slug: 'dec19', name: 'December', event_date: '2026-12-19' } }],
    },
    messages: { total: 1, items: [{ id: 'm1', kind: 'contact', status: 'new', received_at: '2026-12-08T10:00:00Z', name: 'Ines', line: 'Is it on?', event_name: null }] },
    events: { total: 1, items: [{ slug: 'dec19', name: 'December', event_date: '2026-12-19', status: 'open' }] },
  });
  assert.deepEqual(d.people, {
    total: 12, more: 11,
    items: [{ registration_id: 'r1', entrant_id: 'n1', name: 'Zoë', pass_code: 'SC-AAAA-BBBB-CCCC', payment_status: 'unpaid', paid: false, checked_in: true, has_note: false, event: { slug: 'dec19', name: 'December', event_date: '2026-12-19' }, open: '#event/dec19/signup/r1' }],
  });
  assert.deepEqual(d.messages.items[0], { id: 'm1', kind: 'contact', status: 'new', received_at: '2026-12-08T10:00:00Z', name: 'Ines', line: 'Is it on?', event_name: null, open: '#messages/all/m1' });
  assert.deepEqual(d.events, { total: 1, more: 0, items: [{ slug: 'dec19', name: 'December', event_date: '2026-12-19', status: 'open', open: '#event/dec19' }] });
  for (const s of ['paid', 'comp', 'free']) assert.equal(searchAnswerOf({ people: { total: 1, items: [{ payment_status: s, event: null }] } }).people.items[0].paid, true, s);
  assert.deepEqual(searchAnswerOf(null), { people: { total: 0, more: 0, items: [] }, messages: { total: 0, more: 0, items: [] }, events: { total: 0, more: 0, items: [] }, waitlist: { total: 0, more: 0, items: [] } });
});

// ---------------------------------------------------------------- GET search

test('GET search: the words come from the header, never the address, and are never logged', async () => {
  let asked = null;
  const store = { async search(q, limit) { asked = [q, limit]; return { people: { total: 1, items: [{ entrant_id: 'n', registration_id: 'r', name: 'Zoë Ålvarez', payment_status: 'paid', event: { slug: 'a', name: 'A', event_date: '2026-12-19' } }] }, messages: { total: 0, items: [] }, events: { total: 0, items: [] } }; } };
  const q = 'Zoë jo@example.com';
  const { ctx, lines } = ctxFor('staff', store, { url: 'https://x.test/api/admin?route=search', headers: { [SEARCH_HEADER]: encodeURIComponent(q) } });
  const res = await search(ctx);
  assert.equal(res.status, 200);
  assert.deepEqual(asked, [q, 10]);
  const d = await res.json();
  assert.equal(d.people.items[0].open, '#event/a/signup/r');
  assert.deepEqual(lines, ['admin: search 1 people, 0 messages, 0 events, 0 on waitlists']);
  assert.ok(!lines.join('').includes('Zo') && !lines.join('').includes('@'));

  const inUrl = ctxFor('staff', store, { url: 'https://x.test/api/admin?route=search&q=zoe' });
  const r2 = await search(inUrl.ctx);
  assert.equal(r2.status, 400);
  assert.equal((await r2.json()).error.code, 'search_in_address');

  const short = ctxFor('owner', store, { url: 'https://x.test/api/admin?route=search', headers: { [SEARCH_HEADER]: 'z' } });
  assert.equal((await (await search(short.ctx)).json()).error.code, 'too_short');
});

test('GET search: 503 search_not_ready before 0013, any other database error as before', async () => {
  const missing = { async search() { throw Object.assign(new Error('Could not find the function public.admin_search'), { code: 'PGRST202' }); } };
  const { ctx, lines } = ctxFor('owner', missing, { url: 'https://x.test/api/admin?route=search', headers: { [SEARCH_HEADER]: 'zoe' } });
  const res = await search(ctx);
  assert.equal(res.status, 503);
  assert.deepEqual((await res.json()).error, { code: 'search_not_ready', message: SEARCH_NOT_READY, field: null });
  assert.deepEqual(lines, []);
  const down = { async search() { throw Object.assign(new Error('x'), { code: 'ECONNRESET' }); } };
  const r2 = await search(ctxFor('owner', down, { url: 'https://x.test/api/admin?route=search', headers: { [SEARCH_HEADER]: 'zoe' } }).ctx);
  assert.equal(r2.status, 500);
  assert.equal(missingFunction({ code: '42883' }), true);
  assert.equal(missingFunction({ code: 'P0001' }), false);
});

// ---------------------------------------------------------------- GET messages: ?kind= and ?status=

const row = (i, over = {}) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, created_at: `2026-12-0${(i % 9) + 1}T10:00:00.000Z`, kind: 'booking', status: 'new', from_name: 'X', from_email: null, from_phone: null, body: null, details: {}, event_slug: null, event_name: null, event_date: null, pass_code: null, answers: [], ...over });

test('readMessageFilters and messageCountsOf', () => {
  const p = (s) => readMessageFilters(new URLSearchParams(s));
  assert.deepEqual(p(''), { ok: true, kind: null, status: null, mine: false });
  assert.deepEqual(p('kind=booking&status=new'), { ok: true, kind: 'booking', status: 'new', mine: false });
  for (const k of ['contact', 'privacy', 'booking', 'volunteer', 'claim']) assert.equal(p(`kind=${k}`).ok, true, k);
  assert.deepEqual(p('kind=spam'), { ok: false, field: 'kind' });
  assert.deepEqual(p('status=archived'), { ok: false, field: 'status' });
  assert.deepEqual(messageCountsOf({ all: { total: 3, new: 1 }, booking: { total: 2, new: '1' } }), {
    all: { total: 3, new: 1 }, contact: { total: 0, new: 0 }, privacy: { total: 0, new: 0 }, booking: { total: 2, new: 1 },
    volunteer: { total: 0, new: 0 }, claim: { total: 0, new: 0 },
  });
  assert.equal(messageCountsOf(null), null);
});

test('GET messages: filters in the database, with every filter\'s counts; refused filters; a cursor as before', async () => {
  let asked = null;
  const counts = { all: { total: 60, new: 3 }, contact: { total: 1, new: 0 }, privacy: { total: 0, new: 0 }, booking: { total: 59, new: 3 }, volunteer: { total: 0, new: 0 }, claim: { total: 0, new: 0 } };
  const store = { async listMessagesFiltered(a) { asked = a; return { messages: Array.from({ length: a.limit }, (_, i) => row(i + 1)), counts }; } };
  const url = 'https://x.test/api/admin?route=messages&kind=booking&status=new';
  const d = await (await listMessages(ctxFor('staff', store, { url }).ctx)).json();
  assert.deepEqual(asked, { kind: 'booking', status: 'new', beforeAt: null, beforeId: null, limit: MESSAGES_PAGE + 1 });
  assert.equal(d.messages.length, MESSAGES_PAGE);
  assert.deepEqual(d.counts, counts);
  assert.ok(d.next);
  const before = encodeURIComponent(d.next);
  await listMessages(ctxFor('staff', store, { url: `${url}&before=${before}` }).ctx);
  assert.equal(asked.beforeId, row(MESSAGES_PAGE).id);
  const bad = await listMessages(ctxFor('staff', store, { url: 'https://x.test/api/admin?route=messages&kind=spam' }).ctx);
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.field, 'kind');
});

test('GET messages before 0013: the whole list as before with counts null; a filter answers 503 filters_not_ready', async () => {
  const missing = async () => { throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202' }); };
  let old = 0;
  const store = { listMessagesFiltered: missing, async listMessages(at, id, limit) { old++; return [row(1), row(2)].slice(0, limit); } };
  const d = await (await listMessages(ctxFor('owner', store, { url: 'https://x.test/api/admin?route=messages' }).ctx)).json();
  assert.equal(old, 1);
  assert.equal(d.messages.length, 2);
  assert.equal(d.counts, null);
  const f = await listMessages(ctxFor('owner', store, { url: 'https://x.test/api/admin?route=messages&status=new' }).ctx);
  assert.equal(f.status, 503);
  assert.deepEqual((await f.json()).error, { code: 'filters_not_ready', message: FILTERS_NOT_READY, field: null });
  assert.equal(old, 1, 'a filtered request never falls back to the whole list');
});

// ---------------------------------------------------------------- step 26: Mine, and Today's three rows

test('todayOf (step 26): mine and bookings for both roles; volunteers for the next event only, never a later one', () => {
  const quiet = [ev('dec19'), ev('jan30', { event_date: '2027-01-30' })];
  const only = (inbox, events = quiet) => todayOf({ role: 'staff', today: TODAY, sources: { events, newMessages: 0, site: { draft: null }, inbox } });
  assert.deepEqual(only({ mine: 1, bookings: 0, volunteers: [] }).rows, [{ id: 'mine', kind: 'mine', count: 1 }]);
  assert.deepEqual(only({ mine: 0, bookings: 4, volunteers: [] }).rows, [{ id: 'bookings', kind: 'bookings', count: 4 }]);
  // offers to confirm on a later event, none on the next: no row
  assert.deepEqual(only({ mine: 0, bookings: 0, volunteers: [{ slug: 'jan30', event_date: '2027-01-30', to_confirm: 5 }] }).rows, []);
  // the overview not read: no next event, so no volunteers row, and the events are named unchecked (not the inbox)
  const blind = only(busy().inbox, null);
  assert.deepEqual(blind.rows.map((r) => r.kind), ['mine', 'bookings']);
  assert.deepEqual(blind.unchecked, ['events']);
  // a strange answer is no row, not a crash
  assert.deepEqual(only({ mine: 'x', bookings: -2, volunteers: 'no' }).rows, []);
});

test('GET today (step 26): the inbox read for the one asking; before 0016 quiet; a failure named unchecked', async () => {
  let asked = null;
  const store = todayStore({ messagesToday: async (id) => { asked = id; return busy().inbox; } });
  const d = await (await today(ctxFor('staff', store, {}).ctx)).json();
  assert.equal(asked, 'me');
  assert.deepEqual(d.rows.filter((r) => ['mine', 'bookings', 'volunteers'].includes(r.kind)).map((r) => r.id), ['mine', 'bookings', 'volunteers:dec19']);

  const missing = async () => { throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202' }); };
  const before = ctxFor('owner', todayStore({ messagesToday: missing }), { env: EMAIL_ON });
  const b = await (await today(before.ctx)).json();
  assert.ok(!b.rows.some((r) => ['mine', 'bookings', 'volunteers'].includes(r.kind)));
  assert.deepEqual(b.unchecked, []);
  assert.ok(!before.lines.some((l) => l.includes('PGRST202')));

  const boom = async () => { throw Object.assign(new Error('Jo jo@example.com'), { code: 'ECONNRESET' }); };
  const failed = ctxFor('staff', todayStore({ messagesToday: boom }), {});
  const f = await (await today(failed.ctx)).json();
  assert.deepEqual(f.unchecked, ['inbox']);
  assert.ok(f.rows.some((r) => r.kind === 'messages'), 'the rest still shows');
  assert.ok(failed.lines.some((l) => l.includes('ECONNRESET')));
  assert.ok(!failed.lines.join('\n').includes('@'));
});

test('readMessageFilters (step 26): ?mine=1 or nothing', () => {
  const p = (s) => readMessageFilters(new URLSearchParams(s));
  assert.deepEqual(p('mine=1'), { ok: true, kind: null, status: null, mine: true });
  assert.deepEqual(p('mine=1&kind=booking'), { ok: true, kind: 'booking', status: null, mine: true });
  assert.deepEqual(p('mine=yes'), { ok: false, field: 'mine' });
  assert.deepEqual(p('mine=0'), { ok: false, field: 'mine' });
  assert.deepEqual(messageCountsOf({ all: { total: 3, new: 1 }, mine: { total: 2, new: '1' } }).mine, { total: 2, new: 1 });
  assert.equal('mine' in messageCountsOf({ all: { total: 3, new: 1 } }), false, 'before 0016: no Mine count');
});

test('GET messages (step 26): the list with Mine from 0016, for the one asking; before 0016 as step 23, and Mine 503', async () => {
  let asked = null;
  const counts = { all: { total: 2, new: 1 }, booking: { total: 2, new: 1 }, mine: { total: 1, new: 0 } };
  const v2 = { async listMessagesV2(a) { asked = a; return { messages: [row(1, { assigned_to: 'me' })], counts }; }, async listMessagesFiltered() { throw new Error('not this one'); } };
  const d = await (await listMessages(ctxFor('staff', v2, { url: 'https://x.test/api/admin?route=messages&mine=1' }).ctx)).json();
  assert.deepEqual(asked, { staffId: 'me', kind: null, status: null, mine: true, beforeAt: null, beforeId: null, limit: MESSAGES_PAGE + 1 });
  assert.equal(d.messages.length, 1);
  assert.deepEqual(d.counts.mine, { total: 1, new: 0 });
  await listMessages(ctxFor('owner', v2, { url: 'https://x.test/api/admin?route=messages&kind=volunteer&status=read' }).ctx);
  assert.equal(asked.mine, false);
  assert.equal(asked.kind, 'volunteer');

  const missing = async () => { throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202' }); };
  let filtered = 0;
  const pre = { listMessagesV2: missing, async listMessagesFiltered() { filtered++; return { messages: [row(1)], counts: { all: { total: 1, new: 1 } } }; } };
  const old = await (await listMessages(ctxFor('staff', pre, { url: 'https://x.test/api/admin?route=messages&kind=booking' }).ctx)).json();
  assert.equal(filtered, 1);
  assert.equal(old.messages.length, 1);
  assert.equal('mine' in old.counts, false);
  const mine = await listMessages(ctxFor('staff', pre, { url: 'https://x.test/api/admin?route=messages&mine=1' }).ctx);
  assert.equal(mine.status, 503);
  assert.equal((await mine.json()).error.code, 'not_ready');
  assert.equal(filtered, 1, 'Mine never falls back to another list');
  const bad = await listMessages(ctxFor('staff', v2, { url: 'https://x.test/api/admin?route=messages&mine=2' }).ctx);
  assert.equal(bad.status, 400);
});

// ---------------------------------------------------------------- step 40: No flyer yet

test('todayOf (step 40): one row per open event of the next 30 days with no flyer, soonest first, for both roles', () => {
  const e = (slug, event_date) => ({ slug, name: slug, event_date });
  const until = addDays(TODAY, FLYER_DAYS);
  assert.equal(until, '2027-01-08');
  const flyers = [e('last', until), e('after', '2027-01-09'), e('today', TODAY), e('gone', '2026-12-08'), e('dec19', '2026-12-19'), null, {}];
  for (const role of ['owner', 'staff']) {
    const out = todayOf({ role, today: TODAY, sources: { events: [], flyers } });
    assert.deepEqual(out.rows.map((r) => r.id), ['flyer:today', 'flyer:dec19', 'flyer:last'], role);
  }
  assert.deepEqual(todayOf({ role: 'staff', today: TODAY, sources: { events: [], flyers: [] } }).rows, []);
});

test('GET today (step 40): asks for 30 days from today; before 0018 quiet; a failure named unchecked', async () => {
  let asked = null;
  const d = await (await today(ctxFor('staff', todayStore({ eventsWithoutFlyer: async (...a) => { asked = a; return busy().flyers; } }), {}).ctx)).json();
  assert.deepEqual(asked, [TODAY, '2027-01-08']);
  assert.deepEqual(d.rows.filter((r) => r.kind === 'flyer').map((r) => r.id), ['flyer:dec19']);

  const missing = async () => { throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202' }); };
  const before = ctxFor('staff', todayStore({ eventsWithoutFlyer: missing }), {});
  const b = await (await today(before.ctx)).json();
  assert.ok(!b.rows.some((r) => r.kind === 'flyer'));
  assert.deepEqual(b.unchecked, []);
  assert.deepEqual(before.lines, []);

  const boom = async () => { throw Object.assign(new Error('Jo jo@example.com'), { code: 'ECONNRESET' }); };
  const failed = ctxFor('staff', todayStore({ eventsWithoutFlyer: boom }), {});
  const x = await (await today(failed.ctx)).json();
  assert.deepEqual(x.unchecked, ['flyers']);
  assert.ok(failed.lines.some((l) => l.includes('ECONNRESET')) && !failed.lines.join('').includes('@'));
});

// ---------------------------------------------------------------- Today follows the sun (step 48)

// December Circuit on its own day: check-in from 3:00 pm, the start at 4:00 pm, three going of whom one is in, one unpaid.
const night = (over = {}) => ({
  slug: 'dec09', name: 'December Circuit', event_date: TODAY, city: 'Jacksonville Beach, FL', checkin_time: '15:00:00', start_time: '16:00:00', sunset_time: '17:27:00',
  challenges: ['run', 'pushups'], results_published_at: null, email_log: [],
  entrants: [{ checked_in_at: '2026-12-09T20:05:00Z' }, { checked_in_at: null }, { checked_in_at: null }],
  registrations: [
    { payment_status: 'paid', total_cents: 4000, paid_at: '2026-12-09T20:04:00Z', waiver_signed_at: '2026-12-01T12:00:00Z' },
    { payment_status: 'unpaid', total_cents: 4000, paid_at: null, waiver_signed_at: null },
  ],
  results: [], ...over,
});
const at = (clock) => Number(clock.split(':')[0]) * 60 + Number(clock.split(':')[1]);
const jobAt = (clock, over = {}, { role = 'owner', emailOn = true, today: day = TODAY } = {}) =>
  jobOf({ role, emailOn, today: day, minutes: at(clock), night: nightOf(night(over), day) });
const IN = [{ challenge: 'run', value: 70 }, { challenge: 'run', value: 72 }, { challenge: 'pushups', value: 50 }, { challenge: 'pushups', value: 41 }];
const TIED = [...IN, { challenge: 'pushups', value: 41 }];
const PUBLISHED = { results: IN, results_published_at: '2026-12-09T23:00:00Z' };

test('jobOf (step 48): before the doors, the door list, to the minute, with how many are not paid; both roles', () => {
  for (const role of ['owner', 'staff']) {
    for (const clock of ['00:00', '09:00', '14:59']) assert.deepEqual(jobAt(clock, {}, { role }), { kind: 'doors', count: 1 }, clock);
    assert.equal(jobAt('15:00', {}, { role }).kind, 'check_in', 'the doors have opened');
  }
  assert.deepEqual(jobAt('14:59', { registrations: [] }), { kind: 'doors', count: 0 });
});

test('jobOf: from the doors to the start, checking people in, with how many are still to come; both roles', () => {
  for (const role of ['owner', 'staff']) {
    for (const clock of ['15:00', '15:59']) assert.deepEqual(jobAt(clock, {}, { role }), { kind: 'check_in', count: 2 }, clock);
    assert.equal(jobAt('16:00', {}, { role }).kind, 'results', 'it has started');
  }
});

test('jobOf: from the start, results still missing, with how many challenges have none; both roles', () => {
  for (const role of ['owner', 'staff']) {
    for (const clock of ['16:00', '17:27', '23:59']) assert.deepEqual(jobAt(clock, {}, { role }), { kind: 'results', count: 2 }, clock);
    assert.deepEqual(jobAt('17:00', { results: IN.slice(0, 2) }, { role }), { kind: 'results', count: 1, also: 'publish' }, 'one in: they can go up without the other');
    assert.equal(jobAt('15:59', { results: IN }, { role }).kind, 'check_in', 'not before the start, whatever is entered');
  }
});

test('jobOf: results in and a tie for a prize place, the ties; none, the site; both roles', () => {
  for (const role of ['owner', 'staff']) {
    assert.deepEqual(jobAt('16:00', { results: TIED }, { role }), { kind: 'ties', count: 2, challenge: 'pushups', also: 'publish' });
    assert.deepEqual(jobAt('16:00', { results: IN }, { role }), { kind: 'publish', count: 4 });
  }
  // the podium is the first three places: a tie for fourth is not one, and a tie for first counts everyone in it
  const run = (...v) => v.map((value) => ({ challenge: 'run', value }));
  assert.deepEqual(tiesOf(['run'], run(60, 61, 62, 63, 63)), { count: 0, challenge: null });
  assert.deepEqual(tiesOf(['run'], run(60, 61, 62, 62, 62)), { count: 3, challenge: 'run' });
  assert.deepEqual(tiesOf(['run'], run(60, 60, 61, 61)), { count: 4, challenge: 'run' }, 'two firsts and two thirds');
  assert.deepEqual(tiesOf(['pushups', 'run'], [...run(60, 60), { challenge: 'pushups', value: 9 }]), { count: 2, challenge: 'run' });
  assert.deepEqual(tiesOf(null, null), { count: 0, challenge: null });
});

test('jobOf: results published, the email: owners only, only while email is on, until one has gone since', () => {
  assert.deepEqual(jobAt('18:00', PUBLISHED), { kind: 'email', count: 3 });
  assert.equal(jobAt('18:00', PUBLISHED, { role: 'staff' }), null, 'never an owner\'s job for staff');
  assert.equal(jobAt('18:00', PUBLISHED, { emailOn: false }), null);
  assert.equal(jobAt('18:00', { ...PUBLISHED, entrants: [] }), null, 'no one to send it to');
  assert.equal(jobAt('18:00', { ...PUBLISHED, email_log: [{ created_at: '2026-12-09T23:00:00Z' }] }), null, 'sent');
  assert.equal(jobAt('18:00', { ...PUBLISHED, email_log: [{ created_at: '2026-12-09T22:59:59Z' }] }).kind, 'email', 'the one before the results was another');
  // published ahead of every other row, a tie or a missing challenge too
  assert.equal(jobAt('15:30', { ...PUBLISHED, results: TIED }).kind, 'email');
  assert.equal(jobAt('18:00', { ...PUBLISHED, results: IN.slice(0, 1) }).kind, 'email');
});

test('jobOf: an event with a time not set yet, and the days after it', () => {
  assert.equal(jobAt('15:59', { checkin_time: null }).kind, 'doors', 'no check-in time: the doors open at the start');
  assert.equal(jobAt('16:00', { checkin_time: null }).kind, 'results');
  assert.equal(jobAt('14:59', { start_time: null }).kind, 'doors');
  assert.equal(jobAt('23:00', { start_time: null }).kind, 'check_in', 'no start time: people are checked in until the first result');
  assert.equal(jobAt('15:00', { start_time: null, results: IN.slice(0, 1) }).kind, 'results');
  assert.equal(jobAt('09:00', { checkin_time: null, start_time: null }).kind, 'check_in');
  // the next morning: never the door, always what is left of the results
  const next = { today: '2026-12-10' };
  assert.deepEqual(jobAt('00:00', {}, next), { kind: 'results', count: 2 });
  assert.equal(jobAt('09:00', { results: IN }, next).kind, 'publish');
  assert.equal(jobAt('09:00', PUBLISHED, next).kind, 'email');
  assert.equal(jobAt('09:00', { challenges: [], results: [] }, next), null, 'an event without challenges has no results to wait for');
});

test('nightOf: what the band counts, in numbers only', () => {
  const v = nightOf(night(), TODAY);
  assert.deepEqual([v.doors, v.start, v.sunset, v.going, v.in, v.unpaid, v.unsigned, v.taken_cents, v.challenges, v.missing, v.results, v.published, v.emailed],
    ['15:00', '16:00', '17:27', 3, 1, 1, 1, 4000, 2, 2, 0, false, false]);
  // taken today is New York's day, of what is paid: not yesterday's, not a refund, not an unpaid one
  const paid = (paid_at, payment_status = 'paid') => ({ payment_status, total_cents: 1000, paid_at, waiver_signed_at: null });
  const w = nightOf(night({ registrations: [paid('2026-12-09T05:00:00Z'), paid('2026-12-09T04:59:59Z'), paid('2026-12-10T04:59:59Z'), paid('2026-12-09T20:00:00Z', 'refunded'), paid(null, 'unpaid')] }), TODAY);
  assert.equal(w.taken_cents, 2000);
  assert.equal(w.unsigned, 4, 'a refunded sign-up has nothing left to sign');
  const bare = nightOf({ slug: 'x', name: 'X', event_date: TODAY }, TODAY);
  assert.deepEqual([bare.doors, bare.going, bare.taken_cents, bare.missing, bare.published], [null, 0, 0, 0, false]);
});

test('bandOf: today\'s own event and its job; on another day the latest event that still has one', () => {
  const show = (nights, o = {}) => bandOf({ role: 'owner', emailOn: true, today: TODAY, minutes: at('15:30'), nights, ...o });
  const b = show([night()]);
  assert.deepEqual(b.event, {
    slug: 'dec09', name: 'December Circuit', event_date: TODAY, city: 'Jacksonville Beach, FL', doors: '15:00', start: '16:00', sunset: '17:27', going: 3, in: 1, unsigned: 1, taken_cents: 4000,
  });
  assert.deepEqual(b.job, { kind: 'check_in', count: 2, event: { slug: 'dec09', name: 'December Circuit', event_date: TODAY } });
  assert.equal('taken_cents' in show([night()], { role: 'staff' }).event, false, 'what was taken is the owners\'');
  // no event today
  const last = night({ slug: 'dec05', name: 'Friday Circuit', event_date: '2026-12-05', results: IN });
  const older = night({ slug: 'dec03', event_date: '2026-12-03' });
  const other = show([older, last]);
  assert.equal(other.event, null);
  assert.deepEqual([other.job.kind, other.job.event.slug], ['publish', 'dec05']);
  // today's event first; when it has no job left, an earlier one's
  assert.equal(show([last, night()]).job.event.slug, 'dec09');
  const over = show([night(PUBLISHED), last], { role: 'staff', minutes: at('20:00') });
  assert.deepEqual([over.event.slug, over.job.kind, over.job.event.slug], ['dec09', 'publish', 'dec05']);
  // two on one day: the earlier start
  assert.equal(show([night(), night({ slug: 'dec09b', start_time: '10:00:00', checkin_time: '09:00:00' })]).event.slug, 'dec09b');
  for (const none of [[], null, undefined]) assert.deepEqual(show(none), { event: null, job: null });
});

test('venueMinutes: New York\'s clocks, in winter and in summer time', () => {
  assert.equal(venueMinutes(new Date('2026-12-09T20:00:00Z')), at('15:00'));
  assert.equal(venueMinutes(new Date('2026-12-09T20:00:59Z')), at('15:00'));
  assert.equal(venueMinutes(new Date('2026-07-09T20:00:00Z')), at('16:00'));
  assert.equal(venueMinutes(new Date('2026-12-09T05:00:00Z')), 0, 'midnight is 0, not 24:00');
});

test('GET today (step 48): the minute, the band, one read of the last week; unread, no band and named unchecked', async () => {
  const asked = [];
  const over = { nights: async (from, to) => { asked.push([from, to]); return [night()]; } };
  const { ctx } = ctxFor('owner', todayStore(over), { env: EMAIL_ON });
  const d = await (await today(ctx)).json();
  assert.deepEqual(asked, [[addDays(TODAY, -NIGHT_DAYS), TODAY]]);
  assert.equal(d.now, at('10:00'));
  assert.equal(d.band.event.slug, 'dec09');
  assert.deepEqual([d.band.job.kind, d.band.job.count], ['doors', 1]);
  assert.deepEqual(d.unchecked, []);

  const staff = await (await today(ctxFor('staff', todayStore({ nights: async () => [night(PUBLISHED)] }), { env: EMAIL_ON }).ctx)).json();
  assert.equal(staff.band.job, null);
  assert.equal('taken_cents' in staff.band.event, false);

  const boom = async () => { throw Object.assign(new Error('December jo@example.com'), { code: 'ECONNRESET' }); };
  const bad = ctxFor('staff', todayStore({ nights: boom }));
  const b = await (await today(bad.ctx)).json();
  assert.deepEqual(b.band, { event: null, job: null });
  assert.deepEqual(b.unchecked, ['night']);
  assert.ok(!bad.lines.join('').includes('@') && !bad.lines.join('').includes('December'));
  // a store without it (the other tests): nothing unchecked
  assert.deepEqual((await (await today(ctxFor('staff', todayStore()).ctx)).json()).band, { event: null, job: null });
});
