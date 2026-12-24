// Step 25: the waitlist and the team's note, with no database: the readers (lib/waitlist.js), the shapes the portal
// gets, the waitlist's CSV, the link in an offer email, the three emails and their senders (lib/waitlist-mail.js),
// the site document's upgrade from schema 4 to 5 (the waitlist form's words), and the browser's own helpers
// (public/admin/signups.js: the Waitlist part's lines, the note, and a new event from an earlier one), run in Node the
// way the browser runs them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  readWaitlistJoin, readOffer, readEntryId, readNote, countsOf, entryOf, waitlistOf, waitlistRows, waitlistCsv,
  waitlistFileName, signupLink, peopleText, NOTE_MAX, WAITLIST_COLUMNS,
} from '../lib/waitlist.js';
import { sendWaitlistJoined, sendWaitlistNotices, sendWaitlistOffer } from '../lib/waitlist-mail.js';
import { waitlistJoined, waitlistOffer, waitlistNotice } from '../lib/email-templates.js';
import { upgrade, WORDS_25 } from '../lib/site/upgrade.js';
import { defaultDocument, DEFAULT_WORDS } from '../lib/site/default.js';
import { validate } from '../lib/site/schema.js';
import { SCHEMA, WORDS } from '../lib/site/spec.js';

const RID = '6f1c9a52-3b0e-4d8f-9a7c-2e5b1d4c8f03';
const ID = '7a2c9a52-3b0e-4d8f-9a7c-2e5b1d4c8f04';
const REG = '8b3c9a52-3b0e-4d8f-9a7c-2e5b1d4c8f05';
const join = (over = {}) => ({
  request_id: RID, kind: 'waitlist', event: 'dec19', adults: 2, youth: 1, name: ' Ana  Ruiz ', email: 'Ana@Example.com',
  phone: '+1 904 555 0100', news_opt_in: true, site_version: 7, website: '', ...over,
});
const codeOf = (r) => r.error?.code;
const fieldOf = (r) => r.error?.field;
const plain = (x) => JSON.parse(JSON.stringify(x));

// ---------------------------------------------------------------- joining

test('readWaitlistJoin: the form as the server keeps it', () => {
  const r = readWaitlistJoin(join());
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, {
    requestId: RID, eventSlug: 'dec19', adults: 2, youth: 1, name: 'Ana Ruiz', email: 'Ana@Example.com', phone: '+1 904 555 0100', newsOptIn: true,
  });
  const youthOnly = readWaitlistJoin(join({ adults: undefined, youth: 3, phone: '', news_opt_in: undefined }));
  assert.equal(youthOnly.value.adults, 0, 'an empty count is none');
  assert.equal(youthOnly.value.youth, 3);
  assert.equal(youthOnly.value.phone, null, 'the phone is optional');
  assert.equal(youthOnly.value.newsOptIn, false, 'no news unless asked');
});

test('readWaitlistJoin: at least one and at most 8 people; name, email and phone checked in the form\'s order', () => {
  for (const [a, y] of [[0, 0], [5, 4], [9, 0], [-1, 2], [1.5, 0], ['2', 0]]) {
    const r = readWaitlistJoin(join({ adults: a, youth: y }));
    assert.equal(codeOf(r), 'invalid_people', `${a}+${y}`);
    assert.equal(fieldOf(r), 'adults');
  }
  assert.equal(readWaitlistJoin(join({ adults: 8, youth: 0 })).ok, true);
  assert.equal(fieldOf(readWaitlistJoin(join({ name: '  ' }))), 'name');
  assert.equal(codeOf(readWaitlistJoin(join({ name: 'x'.repeat(81) }))), 'name_too_long');
  assert.equal(fieldOf(readWaitlistJoin(join({ email: 'not an address' }))), 'email');
  assert.equal(fieldOf(readWaitlistJoin(join({ phone: '9'.repeat(40) }))), 'phone');
  assert.equal(fieldOf(readWaitlistJoin(join({ name: '', email: 'bad' }))), 'name', 'the first mistake in the form\'s order');
});

test('readWaitlistJoin: no message, details or answers; a known event address; a request id; the waitlist kind', () => {
  for (const f of ['message', 'details', 'answers']) assert.equal(fieldOf(readWaitlistJoin(join({ [f]: f === 'message' ? 'hi' : [{ id: 'x' }] }))), f, f);
  for (const bad of ['', 'Dec 19', '../x', 'x'.repeat(65), 7]) assert.equal(fieldOf(readWaitlistJoin(join({ event: bad }))), 'event', String(bad));
  assert.equal(fieldOf(readWaitlistJoin(join({ request_id: 'nope' }))), 'request_id');
  assert.equal(fieldOf(readWaitlistJoin(join({ kind: 'contact' }))), 'kind');
  assert.equal(fieldOf(readWaitlistJoin(join({ news_opt_in: 'yes' }))), 'news_opt_in');
  assert.equal(codeOf(readWaitlistJoin(null)), 'invalid_body');
});

// ---------------------------------------------------------------- the portal's requests

test('readOffer: an event and 1 to 20 different entries', () => {
  assert.deepEqual(readOffer({ event: 'dec19', ids: [ID, ID.toUpperCase()] }).value, { slug: 'dec19', ids: [ID] });
  assert.equal(fieldOf(readOffer({ event: 'dec19', ids: [] })), 'ids');
  assert.equal(fieldOf(readOffer({ event: 'dec19' })), 'ids');
  assert.equal(fieldOf(readOffer({ event: 'dec19', ids: ['x'] })), 'ids');
  const many = Array.from({ length: 21 }, (_, i) => `7a2c9a52-3b0e-4d8f-9a7c-${String(i).padStart(12, '0')}`);
  assert.match(readOffer({ event: 'dec19', ids: many }).error.message, /at most 20/);
  assert.equal(fieldOf(readOffer({ ids: [ID] })), 'event');
});

test('readEntryId and readNote', () => {
  assert.deepEqual(readEntryId({ id: ID.toUpperCase() }), { ok: true, value: ID });
  assert.equal(fieldOf(readEntryId({ id: 'x' })), 'id');
  assert.deepEqual(readNote({ registration_id: REG, note: '  Needs the ramp.\r\nCall first.  ' }).value, { registrationId: REG, note: 'Needs the ramp.\nCall first.' });
  assert.equal(readNote({ registration_id: REG, note: '   ' }).value.note, null, 'empty removes the note');
  assert.equal(readNote({ registration_id: REG }).value.note, null);
  assert.equal(readNote({ registration_id: REG, note: '😀'.repeat(NOTE_MAX) }).ok, true, 'characters, not bytes');
  const long = readNote({ registration_id: REG, note: 'x'.repeat(NOTE_MAX + 1) });
  assert.equal(codeOf(long), 'note_too_long');
  assert.equal(long.error.message, 'A note can be up to 500 characters.');
  assert.equal(fieldOf(readNote({ registration_id: REG, note: 'bell\u0007' })), 'note');
  assert.equal(fieldOf(readNote({ registration_id: REG, note: 5 })), 'note');
  assert.equal(fieldOf(readNote({ note: 'x' })), 'registration_id');
});

// ---------------------------------------------------------------- shapes

const ENTRY = {
  id: ID, created_at: '2026-12-14T21:05:00.123+00:00', name: 'Ana Ruiz', email: 'ana@example.com', phone: null, adults: 2, youth: 1,
  people: 3, news_opt_in: true, state: 'offered', offers: 1, offered_at: '2026-12-15T14:00:00+00:00', offered_by: 'Jo', signed_up_at: null,
  pass_code: null, offer_email: { status: 'skipped', reason: 'not_configured', at: '2026-12-15T14:00:01+00:00' },
};

test('countsOf, entryOf and waitlistOf: what GET waitlist answers', () => {
  assert.deepEqual(countsOf({ entries: 3, waiting: 1, offered: 1, signed_up: 1, people_waiting: 4, capacity: 80, going: 79, spots_free: 1 }),
    { entries: 3, waiting: 1, offered: 1, signed_up: 1, people_waiting: 4, capacity: 80, going: 79, spots_free: 1 });
  assert.deepEqual(countsOf(null), { entries: 0, waiting: 0, offered: 0, signed_up: 0, people_waiting: 0, capacity: null, going: 0, spots_free: null });
  const e = entryOf(ENTRY);
  assert.equal(e.joined_at, ENTRY.created_at);
  assert.equal(e.people, 3);
  assert.deepEqual(e.offer_email, { status: 'skipped', reason: 'not_configured', at: ENTRY.offer_email.at });
  assert.equal(entryOf({ ...ENTRY, state: 'made up' }).state, 'waiting');
  const d = waitlistOf({ today: '2026-12-15', event: { id: 'e1', slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19', status: 'open', capacity: 80 },
    counts: { entries: 1 }, entries: [ENTRY] });
  assert.equal(d.event.id, undefined, 'no database id of the event');
  assert.equal(d.entries.length, 1);
  assert.deepEqual(Object.keys(d).sort(), ['counts', 'entries', 'event', 'today']);
});

test('the waitlist CSV: its own columns, New York times, the formula guard, a byte-order mark and a dated name', () => {
  const rows = waitlistRows('December Circuit', [entryOf({ ...ENTRY, name: '=HYPERLINK("x")', phone: '+1 904 555 0100' })]);
  assert.deepEqual(rows[0], [...WAITLIST_COLUMNS]);
  assert.deepEqual(rows[1], ['December Circuit', '2026-12-14 16:05', '=HYPERLINK("x")', 'ana@example.com', '+1 904 555 0100', '2', '1', 'Yes',
    'Spot offered', '2026-12-15 09:00', 'Jo', '1', '', '']);
  const csv = waitlistCsv(rows);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes(",'+1 904 555 0100,"));
  assert.equal(waitlistFileName('dec19', new Date('2026-12-16T03:00:00Z')), 'sunset-circuit-dec19-waitlist-2026-12-15.csv');
  assert.ok(!WAITLIST_COLUMNS.some((c) => /note/i.test(c)), 'the team\'s notes are never in the waitlist\'s file');
});

test('signupLink: the site\'s address and the event, https (or this computer) only', () => {
  assert.equal(signupLink('https://sunset-circuit.com', 'dec19'), 'https://sunset-circuit.com/#signup/dec19');
  assert.equal(signupLink('https://suncirc-git-x.vercel.app/', 'jan16'), 'https://suncirc-git-x.vercel.app/#signup/jan16');
  assert.equal(signupLink('https://localhost:3443', 'dec19'), 'https://localhost:3443/#signup/dec19');
  assert.equal(signupLink('http://localhost:3000', 'dec19'), 'http://localhost:3000/#signup/dec19');
  for (const o of ['http://evil.example', 'javascript:alert(1)', '', null, 'https://a b']) assert.equal(signupLink(o, 'dec19'), null, String(o));
  for (const s of ['Dec19', '../x', '', null]) assert.equal(signupLink('https://sunset-circuit.com', s), null, String(s));
  assert.equal(peopleText(2, 1), '2 adults, 1 youth');
  assert.equal(peopleText(1, 0), '1 adult');
  assert.equal(peopleText(0, 3), '3 youth');
});

// ---------------------------------------------------------------- the emails

const EVENT = { id: 'e1', slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00',
  venue: 'Jax Beach Pier', address: '503 1st St N', city: 'Jacksonville Beach, FL' };
const JOINED = { id: ID, replayed: false, created_at: '2026-12-14T21:05:00Z', name: 'Ana Ruiz', email: 'ana@sunset-circuit.com', phone: null,
  adults: 2, youth: 1, news_opt_in: false, event: EVENT, email_tried: false, notice_sent_to: [] };

test('the emails: "You\'re on the waitlist", "A spot opened" with the link and "sign up soon", and the team\'s notice', () => {
  const j = waitlistJoined(JOINED, { canReply: true });
  assert.equal(j.subject, "You're on the waitlist for December Circuit");
  assert.ok(j.text.startsWith("You're on the waitlist for December Circuit. We'll email you if a spot opens."));
  assert.ok(j.text.includes('2 adults, 1 youth'));
  assert.ok(j.text.includes('Questions? Reply to this email.'));
  const o = waitlistOffer({ name: 'Ana Ruiz', event: EVENT, url: 'https://sunset-circuit.com/#signup/dec19' });
  assert.equal(o.subject, 'A spot opened for December Circuit');
  assert.ok(o.text.includes('Sign up here: https://sunset-circuit.com/#signup/dec19'));
  assert.ok(o.text.includes('Spots go first come, first served, and this email does not hold a place for you. Sign up soon.'));
  assert.ok(o.html.includes('href="https://sunset-circuit.com/#signup/dec19"'));
  assert.ok(!waitlistOffer({ event: EVENT, url: 'javascript:alert(1)' }).text.includes('javascript'), 'only a web address is a link');
  const n = waitlistNotice(JOINED);
  assert.equal(n.subject, '[Sunset Circuit] Waitlist entry from Ana Ruiz');
  assert.ok(n.text.includes('People: 2 adults, 1 youth'));
  assert.ok(n.text.includes('News opt-in: No'));
  for (const t of [j, o, n]) assert.doesNotMatch(t.html, /<script/i);
});

test('the senders: each email once (idempotency keys), recorded with its entry; a joined email tried once only', async () => {
  const sent = [];
  const send = async (msg, deps) => { sent.push({ msg, deps }); return { status: 'sent', id: 'r1', reason: null }; };
  const config = { configured: true, replyTo: 'team@sunset-circuit.com', teamInbox: ['A@sunset-circuit.com', 'b@sunset-circuit.com'] };
  const record = async () => {};
  assert.equal((await sendWaitlistJoined(JOINED, { send, config, record })).status, 'sent');
  assert.equal(sent[0].msg.kind, 'waitlist');
  assert.equal(sent[0].msg.to, 'ana@sunset-circuit.com');
  assert.equal(sent[0].msg.idempotencyKey, `waitlist/${ID}`);
  assert.equal(sent[0].deps.record, record);
  // joining again: the first entry answers, and its email is not sent a second time
  assert.equal((await sendWaitlistJoined({ ...JOINED, replayed: true, email_tried: true }, { send, config, record })).reason, 'already_tried');
  assert.equal(sent.length, 1);

  const team = await sendWaitlistNotices({ ...JOINED, notice_sent_to: ['a@sunset-circuit.com'] }, { send, config, record });
  assert.equal(team.status, 'sent');
  assert.deepEqual(sent.slice(1).map((s) => [s.msg.to, s.msg.idempotencyKey, s.msg.replyTo]), [['b@sunset-circuit.com', `wl/${ID}/b@sunset-circuit.com`, JOINED.email]],
    'an address that has its notice already is not sent another');

  await sendWaitlistOffer({ id: ID, name: 'Ana Ruiz', email: 'ana@sunset-circuit.com', offers: 2, event: EVENT, url: 'https://sunset-circuit.com/#signup/dec19' },
    { send, config, record });
  const offer = sent[sent.length - 1].msg;
  assert.equal(offer.kind, 'waitlist_offer');
  assert.equal(offer.idempotencyKey, `waitlist-offer/${ID}/2`, 'a second offer is a new email; the same offer twice is one');
  assert.ok(offer.text.includes('https://sunset-circuit.com/#signup/dec19'));
});

test('the senders through lib/email.js: a reserved test address is never emailed, and email off sends nothing', async () => {
  const calls = [];
  const fetch = async () => { calls.push(1); return new Response('{"id":"x"}', { status: 200 }); };
  const recorded = [];
  const record = async (e) => { recorded.push(e); };
  const log = { info() {}, warn() {}, error() {} };
  const on = { configured: true, apiKey: 'k', from: 'Sunset Circuit <hi@sunset-circuit.com>', replyTo: null, teamInbox: [] };
  const r = await sendWaitlistJoined({ ...JOINED, email: 'ana@example.com' }, { config: on, fetch, record, log });
  assert.deepEqual([r.status, r.reason], ['skipped', 'test_address']);
  const off = await sendWaitlistOffer({ id: ID, name: 'A', email: 'ana@sunset-circuit.com', offers: 1, event: EVENT, url: null },
    { config: { ...on, configured: false }, fetch, record, log });
  assert.deepEqual([off.status, off.reason], ['skipped', 'not_configured']);
  assert.equal(calls.length, 0, 'Resend was never called');
  assert.deepEqual(recorded.map((e) => e.kind), ['waitlist', 'waitlist_offer'], 'each recorded all the same');
  const none = await sendWaitlistNotices(JOINED, { config: on, fetch, record, log });
  assert.equal(none.status, 'skipped');
  assert.equal(recorded[recorded.length - 1].reason, 'no_team_inbox');
});

// ---------------------------------------------------------------- the site document: schema 5

test('schema 5: a schema 4 document comes up with the waitlist form\'s words, at their defaults, and keeps its own', () => {
  assert.equal(SCHEMA, 14, 'step 28 made it 6: the colour sets; step 37 made it 7: the words 0.6 left out; step 39 8: the social links and the sponsors; step 40 9: the flyers\' words; step 41 10: the podcast; step 43 11: the design notes go; step 46 12: the last words from the build; step 50 13: the pay page\'s states; step 51 14: paying in bitcoin');
  assert.equal(WORDS_25.length, 26);
  assert.ok(WORDS_25.every((k) => k.startsWith('waitlist.') && k in WORDS));
  const four = defaultDocument();
  four.schema = 4;
  for (const k of WORDS_25) delete four.words[k];
  four.words['hero.title'] = 'Changed';
  const up = upgrade(four);
  assert.equal(up.schema, 14);
  for (const k of WORDS_25) assert.equal(up.words[k], DEFAULT_WORDS[k], k);
  assert.equal(up.words['hero.title'], 'Changed');
  assert.equal(validate(up).ok, true);
  assert.equal(four.schema, 4, 'the upgrade leaves its argument alone');
  assert.ok(!('waitlist.title' in four.words));
  // a word already there (a schema 4 draft saved by this step's preview) is kept as it is
  const kept = defaultDocument();
  kept.schema = 4;
  kept.words['waitlist.title'] = 'Full up';
  assert.equal(upgrade(kept).words['waitlist.title'], 'Full up');
  assert.equal(validate(four).ok, false, 'a schema 4 document is not saved as it is');
});

// ---------------------------------------------------------------- the browser's helpers (public/admin/signups.js)

const S = (() => {
  const context = {};
  vm.runInNewContext(readFileSync(new URL('../public/admin/signups.js', import.meta.url), 'utf8'), context);
  return context.SCSIGNUPS;
})();

test('the Waitlist part\'s top line: spots free and people still waiting', () => {
  const c = (over) => ({ entries: 7, waiting: 3, offered: 2, signed_up: 2, spots_free: 2, capacity: 80, ...over });
  assert.equal(S.waitLine(c()), '2 spots free, 5 waiting');
  assert.equal(S.waitLine(c({ spots_free: 1, waiting: 1, offered: 0 })), '1 spot free, 1 waiting');
  assert.equal(S.waitLine(c({ spots_free: 0 })), 'No spots free, 5 waiting');
  assert.equal(S.waitLine(c({ waiting: 0, offered: 0 })), '2 spots free, nobody waiting');
  assert.equal(S.waitLine(c({ spots_free: null, capacity: null })), 'No limit on places, 5 waiting');
  assert.equal(S.spotFree(c()), true);
  assert.equal(S.spotFree(c({ spots_free: 0 })), false);
  assert.equal(S.spotFree(c({ waiting: 0, offered: 0 })), false);
  assert.deepEqual(plain(S.stateOf({ state: 'signed_up' })), { word: 'Signed up', cls: 'wl-signed' });
  assert.equal(S.stateOf({ state: 'x' }).word, 'Waiting');
  assert.equal(S.peopleText(2, 1), '2 adults, 1 youth');
  const entries = [{ id: 'a', state: 'waiting' }, { id: 'b', state: 'signed_up' }, { id: 'c', state: 'offered' }];
  assert.deepEqual(plain(S.picked(entries, { a: true, b: true, c: true, gone: true })), ['a', 'c'], 'never someone signed up, or gone');
});

test('the note in the browser: kept as the server keeps it, counted in characters', () => {
  assert.equal(S.noteText('  a\r\nb  '), 'a\nb');
  assert.equal(S.noteLength('😀😀'), 2);
  assert.equal(S.NOTE_MAX, NOTE_MAX);
});

const EARLIER = {
  slug: 'dec19', name: 'December Circuit', status: 'past', kind: 'hosted', event_date: '2026-12-19', checkin_time: '15:30',
  start_time: '16:00', sunset_time: '17:31', venue: 'Jax Beach Pier', address: '503 1st St N', city: 'Jacksonville Beach, FL',
  capacity: 80, fee_adult_cents: 0, fee_youth_cents: 0, host_fee_cents: 25000, host_up_to: 40, challenges: ['sprint', 'plank'],
  schedule: [{ time: '15:30', title: 'Check-in', note: null }, { time: '16:00', title: 'Start', note: 'On the sand' }],
  updated_at: '2026-12-10T12:00:00+00:00', results_published_at: '2026-12-20T01:00:00+00:00', can_delete: false,
};

test('a new event from an earlier one: every field copied, never the web address, the date or the status', () => {
  const c = S.copyEvent(EARLIER);
  assert.deepEqual(Object.keys(c).sort(), [...S.COPIED].sort());
  for (const k of S.COPIED) assert.deepEqual(plain(c[k]), plain(EARLIER[k]), k);
  for (const k of ['slug', 'event_date', 'status', 'updated_at', 'results_published_at', 'can_delete']) assert.ok(!(k in c), k);
  assert.deepEqual(plain(S.NEVER), ['slug', 'event_date', 'status']);
  assert.notEqual(c.schedule, EARLIER.schedule, 'a copy, not the event\'s own list');
  assert.notEqual(c.challenges, EARLIER.challenges);
  c.schedule[0].title = 'Changed';
  assert.equal(EARLIER.schedule[0].title, 'Check-in');
  assert.equal(S.copyEvent({ name: 'X' }).venue, null, 'what the event does not have is empty');
});

test('a new event from an earlier one: what is sent to POST event/create', () => {
  const c = S.copyEvent(EARLIER);
  const form = { name: 'January Circuit', event_date: '2027-01-16', kind: 'hosted', capacity: 80, city: 'Jacksonville Beach, FL' };
  const f = S.newEventFields(c, form);
  assert.deepEqual(plain(f), {
    name: 'January Circuit', event_date: '2027-01-16', checkin_time: '15:30', start_time: '16:00', sunset_time: '17:31', venue: 'Jax Beach Pier',
    address: '503 1st St N', city: 'Jacksonville Beach, FL', kind: 'hosted', capacity: 80, host_fee_cents: 25000, host_up_to: 40,
    challenges: ['sprint', 'plank'], schedule: plain(EARLIER.schedule),
  });
  assert.ok(!('status' in f) && !('slug' in f), 'a new event is a draft, and its web address goes beside the fields');
  // the owner made it paid, emptied the capacity and the city
  const paid = S.newEventFields(c, { ...form, kind: 'paid', fee_adult_cents: 3000, fee_youth_cents: 1500, capacity: null, city: null });
  assert.equal(paid.fee_adult_cents, 3000);
  assert.ok(!('host_fee_cents' in paid) && !('host_up_to' in paid), 'the host fee is for hosted events only');
  assert.ok(!('capacity' in paid) && !('city' in paid), 'emptied here stays empty: no limit, no city');
  // from a paid event to a free one: no fees
  const free = S.newEventFields(S.copyEvent({ ...EARLIER, kind: 'paid', fee_adult_cents: 3000, fee_youth_cents: 1500, host_fee_cents: null, host_up_to: null }),
    { name: 'Free one', event_date: '2027-02-01', kind: 'free' });
  assert.ok(!('fee_adult_cents' in free) && !('fee_youth_cents' in free));
  assert.ok(!('status' in S.newEventFields({ ...c, status: 'open' }, form)), 'never a status, even one slipped in');
});

test('the sign-ups search finds a word in the team\'s note', () => {
  const context = {};
  vm.runInNewContext(readFileSync(new URL('../public/admin/entrants.js', import.meta.url), 'utf8'), context);
  const E = context.SCENTRANTS;
  const reg = { pass_code: 'SC-7K4M-XR9W-H3AY', people: [{ name: 'Ana Ruiz' }], team_note: 'Needs the ramp at the north gate' };
  assert.equal(E.matches(reg, 'ramp'), true);
  assert.equal(E.matches(reg, 'NORTH gate'), true);
  assert.equal(E.matches({ ...reg, team_note: null }, 'ramp'), false);
});
