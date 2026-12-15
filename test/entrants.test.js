// The event screen's rules (lib/admin/entrants.js): payment, check-in, corrections, removal and the CSV writer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PAYMENT_METHODS, PEOPLE_FIXED, readSlug, readCheckin, checkinAfter, readPayment, checkPaymentChange, paymentAfter,
  readCorrection, readRemoval, registrationOf, eventDetailOf, totalsOf, nyTime, nyDate, csvField, toCsv, exportRows,
  exportFileName, dollarsOf, EXPORT_COLUMNS,
} from '../lib/admin/entrants.js';

const REG = '0b9a6c1e-3f2d-4a5b-8c7d-112233445566';
const P1 = '1b9a6c1e-3f2d-4a5b-8c7d-112233445566';
const P2 = '2b9a6c1e-3f2d-4a5b-8c7d-112233445566';
const codeOf = (r) => (r.ok ? null : r.error.code);
const fieldOf = (r) => (r.ok ? null : r.error.field);

test('readSlug: an event slug or a plain refusal', () => {
  assert.deepEqual(readSlug('dec19'), { ok: true, value: 'dec19' });
  for (const bad of [null, '', 'Dec19', '../x', 'a'.repeat(65), 'dec 19', 42]) assert.equal(codeOf(readSlug(bad)), 'invalid', String(bad));
  assert.equal(fieldOf(readSlug('', 'event')), 'event');
});

test('readCheckin: everyone when entrant_ids is left out, or chosen people; checked_in says which way', () => {
  assert.deepEqual(readCheckin({ registration_id: REG, checked_in: true }).value, { registrationId: REG, entrantIds: null, checkedIn: true });
  assert.deepEqual(readCheckin({ registration_id: REG, entrant_ids: null, checked_in: false }).value.entrantIds, null);
  assert.deepEqual(readCheckin({ registration_id: REG, entrant_ids: [P1.toUpperCase()], checked_in: true }).value.entrantIds, [P1]);

  assert.equal(fieldOf(readCheckin({ registration_id: 'nope', checked_in: true })), 'registration_id');
  assert.equal(fieldOf(readCheckin({ registration_id: REG, entrant_ids: [], checked_in: true })), 'entrant_ids');
  assert.equal(fieldOf(readCheckin({ registration_id: REG, entrant_ids: ['x'], checked_in: true })), 'entrant_ids');
  assert.equal(fieldOf(readCheckin({ registration_id: REG, entrant_ids: [P1, P1], checked_in: true })), 'entrant_ids');
  assert.equal(fieldOf(readCheckin({ registration_id: REG, entrant_ids: Array(9).fill(P1), checked_in: true })), 'entrant_ids');
  assert.equal(fieldOf(readCheckin({ registration_id: REG, entrant_ids: P1, checked_in: true })), 'entrant_ids');
  assert.equal(fieldOf(readCheckin({ registration_id: REG })), 'checked_in');
  assert.equal(fieldOf(readCheckin({ registration_id: REG, checked_in: 'yes' })), 'checked_in');
});

test('checkinAfter: a person already in keeps their first time; undo clears; only chosen people change', () => {
  const people = [
    { id: P1, checked_in_at: '2026-12-19T20:55:00Z', checked_in_by: 'jo' },
    { id: P2, checked_in_at: null, checked_in_by: null },
  ];
  const all = checkinAfter(people, { entrantIds: null, checkedIn: true }, 'sasha', '2026-12-19T21:05:00Z');
  assert.deepEqual(all.changed, [P2]);
  assert.deepEqual(all.people[0], people[0], 'first time and who kept');
  assert.deepEqual(all.people[1], { id: P2, checked_in_at: '2026-12-19T21:05:00Z', checked_in_by: 'sasha' });

  const again = checkinAfter(all.people, { entrantIds: null, checkedIn: true }, 'jo', '2026-12-19T21:09:00Z');
  assert.deepEqual(again.changed, [], 'pressing again changes nothing');
  assert.deepEqual(again.people, all.people);

  const undoOne = checkinAfter(all.people, { entrantIds: [P1], checkedIn: false }, 'jo', 'x');
  assert.deepEqual(undoOne.changed, [P1]);
  assert.deepEqual(undoOne.people[0], { id: P1, checked_in_at: null, checked_in_by: null });
  assert.equal(undoOne.people[1].checked_in_at, '2026-12-19T21:05:00Z');
  assert.equal(people[1].checked_in_at, null, 'the input is not changed');
});

test('readPayment: paid needs one of the seven methods; a note is optional and at most 200 characters', () => {
  assert.deepEqual(PAYMENT_METHODS, ['cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other']);
  for (const method of PAYMENT_METHODS) {
    assert.deepEqual(readPayment({ registration_id: REG, status: 'paid', method }, 'staff').value, { registrationId: REG, status: 'paid', method, note: null });
  }
  assert.equal(codeOf(readPayment({ registration_id: REG, status: 'paid' }, 'staff')), 'method_required');
  assert.equal(codeOf(readPayment({ registration_id: REG, status: 'paid', method: 'Cash' }, 'staff')), 'method_required');
  assert.equal(codeOf(readPayment({ registration_id: REG, status: 'paid', method: 'iou' }, 'staff')), 'method_required');

  assert.equal(readPayment({ registration_id: REG, status: 'paid', method: 'cash', note: '  at  the gate ' }, 'staff').value.note, 'at the gate');
  assert.equal(readPayment({ registration_id: REG, status: 'paid', method: 'cash', note: '   ' }, 'staff').value.note, null);
  assert.equal(readPayment({ registration_id: REG, status: 'paid', method: 'cash', note: 'é'.repeat(200) }, 'staff').ok, true);
  assert.equal(fieldOf(readPayment({ registration_id: REG, status: 'paid', method: 'cash', note: 'x'.repeat(201) }, 'staff')), 'note');
  assert.equal(fieldOf(readPayment({ registration_id: REG, status: 'paid', method: 'cash', note: 'a\u0000b' }, 'staff')), 'note');
  assert.equal(fieldOf(readPayment({ registration_id: REG, status: 'paid', method: 'cash', note: 5 }, 'staff')), 'note');
});

test('readPayment: unpaid takes no method and no note; comp and refunded are for owners; free is never set by hand', () => {
  assert.deepEqual(readPayment({ registration_id: REG, status: 'unpaid' }, 'staff').value, { registrationId: REG, status: 'unpaid', method: null, note: null });
  assert.equal(readPayment({ registration_id: REG, status: 'unpaid', method: '', note: '' }, 'staff').ok, true);
  assert.equal(fieldOf(readPayment({ registration_id: REG, status: 'unpaid', method: 'cash' }, 'staff')), 'method');
  assert.equal(fieldOf(readPayment({ registration_id: REG, status: 'unpaid', note: 'x' }, 'staff')), 'note');
  assert.equal(fieldOf(readPayment({ registration_id: REG, status: 'comp', method: 'cash' }, 'owner')), 'method');

  for (const status of ['comp', 'refunded']) {
    const r = readPayment({ registration_id: REG, status }, 'staff');
    assert.equal(r.error.status, 403, status);
    assert.equal(r.error.code, 'forbidden');
    assert.equal(readPayment({ registration_id: REG, status, note: 'team decision' }, 'owner').value.note, 'team decision');
  }
  for (const status of ['free', 'PAID', '', undefined]) assert.equal(fieldOf(readPayment({ registration_id: REG, status }, 'owner')), 'status', String(status));
  assert.equal(fieldOf(readPayment({ status: 'unpaid' }, 'owner')), 'registration_id');
});

test('checkPaymentChange: the rules the database applies under the row lock', () => {
  // free has no payment controls
  for (const to of ['unpaid', 'paid', 'comp', 'refunded']) assert.equal(checkPaymentChange({ role: 'owner', from: 'free', to }), 'payment_free');
  // staff move between unpaid and paid
  assert.equal(checkPaymentChange({ role: 'staff', from: 'unpaid', to: 'paid' }), null);
  assert.equal(checkPaymentChange({ role: 'staff', from: 'paid', to: 'unpaid' }), null);
  assert.equal(checkPaymentChange({ role: 'staff', from: 'paid', to: 'paid' }), null);
  // comp and refunded are owner only, both ways
  assert.equal(checkPaymentChange({ role: 'staff', from: 'unpaid', to: 'comp' }), 'owner_only');
  assert.equal(checkPaymentChange({ role: 'staff', from: 'paid', to: 'refunded' }), 'owner_only');
  assert.equal(checkPaymentChange({ role: 'staff', from: 'comp', to: 'unpaid' }), 'payment_owner_only');
  assert.equal(checkPaymentChange({ role: 'staff', from: 'refunded', to: 'paid' }), 'payment_owner_only');
  assert.equal(checkPaymentChange({ role: 'owner', from: 'comp', to: 'unpaid' }), null);
  assert.equal(checkPaymentChange({ role: 'owner', from: 'unpaid', to: 'comp' }), null);
  // only a paid sign-up can be refunded
  assert.equal(checkPaymentChange({ role: 'owner', from: 'paid', to: 'refunded' }), null);
  assert.equal(checkPaymentChange({ role: 'owner', from: 'refunded', to: 'refunded' }), null);
  assert.equal(checkPaymentChange({ role: 'owner', from: 'unpaid', to: 'refunded' }), 'not_paid');
  assert.equal(checkPaymentChange({ role: 'owner', from: 'comp', to: 'refunded' }), 'not_paid');
});

test('paymentAfter: paid records the time once; unpaid clears method, note and time; a refund keeps the payment', () => {
  const unpaid = { payment_status: 'unpaid', payment_method: null, payment_note: null, paid_at: null, paid_by: null };
  const paid = paymentAfter(unpaid, { status: 'paid', method: 'cash', note: 'at the gate' }, 'jo', 'T1');
  assert.deepEqual(paid, { payment_status: 'paid', payment_method: 'cash', payment_note: 'at the gate', paid_at: 'T1', paid_by: 'jo' });

  const again = paymentAfter(paid, { status: 'paid', method: 'card', note: null }, 'sasha', 'T2');
  assert.deepEqual(again, { payment_status: 'paid', payment_method: 'card', payment_note: null, paid_at: 'T1', paid_by: 'jo' }, 'time and who kept');

  assert.deepEqual(paymentAfter(paid, { status: 'unpaid', method: null, note: null }, 'jo', 'T3'), unpaid);

  const refund = paymentAfter(paid, { status: 'refunded', method: null, note: null }, 'sasha', 'T4');
  assert.deepEqual(refund, { payment_status: 'refunded', payment_method: 'cash', payment_note: 'at the gate', paid_at: 'T1', paid_by: 'jo' });
  assert.equal(paymentAfter(paid, { status: 'refunded', method: null, note: 'card refund' }, 'sasha', 'T4').payment_note, 'card refund');

  assert.deepEqual(paymentAfter(paid, { status: 'comp', method: null, note: 'volunteer' }, 'sasha', 'T5'),
    { payment_status: 'comp', payment_method: null, payment_note: 'volunteer', paid_at: null, paid_by: null });
  assert.equal(paymentAfter(refund, { status: 'paid', method: 'zelle', note: null }, 'sasha', 'T6').paid_at, 'T6', 'paid again after a refund is a new payment');
});

test('readCorrection: the contact email, the phone and names; never adult or youth, and never a new person', () => {
  const ok = readCorrection({
    registration_id: REG, contact_email: ' ana@example.com ', contact_phone: '(904) 555-0100',
    people: [{ id: P1, name: '  Ana   Ruiz ' }, { id: P2.toUpperCase(), name: 'Leo' }],
  });
  assert.deepEqual(ok.value, {
    registrationId: REG, email: 'ana@example.com', phone: '(904) 555-0100', people: [{ id: P1, name: 'Ana Ruiz' }, { id: P2, name: 'Leo' }],
  });
  assert.equal(readCorrection({ registration_id: REG, contact_email: 'a@example.com', contact_phone: '', people: [] }).value.phone, null);
  assert.equal(readCorrection({ registration_id: REG, contact_email: 'a@example.com', contact_phone: null, people: [] }).value.phone, null);

  const base = { registration_id: REG, contact_email: 'a@example.com', contact_phone: '', people: [] };
  assert.equal(fieldOf(readCorrection({ ...base, contact_email: 'nope' })), 'contact_email');
  assert.equal(fieldOf(readCorrection({ ...base, contact_email: undefined })), 'contact_email');
  assert.equal(fieldOf(readCorrection({ ...base, contact_phone: '12' })), 'contact_phone');
  const { contact_phone: _, ...noPhone } = base;
  assert.equal(fieldOf(readCorrection(noPhone)), 'contact_phone', 'leaving the phone out is not the same as clearing it');
  assert.equal(fieldOf(readCorrection({ ...base, people: undefined })), 'people');

  // changing adult or youth, or adding someone, is a new sign-up
  for (const people of [[{ id: P1, name: 'Ana', division: 'youth' }], [{ name: 'New Person' }], [{ id: 'x', name: 'A' }], Array(9).fill({ id: P1, name: 'A' })]) {
    const r = readCorrection({ ...base, people });
    assert.equal(codeOf(r), 'people_fixed');
    assert.equal(r.error.message, PEOPLE_FIXED);
  }
  assert.equal(fieldOf(readCorrection({ ...base, people: [{ id: P1, name: '' }] })), 'people.0.name');
  assert.equal(fieldOf(readCorrection({ ...base, people: [{ id: P1, name: 'x'.repeat(81) }] })), 'people.0.name');
  assert.equal(fieldOf(readCorrection({ ...base, people: [{ id: P1, name: 'A' }, { id: P1, name: 'B' }] })), 'people.1');
});

test('readRemoval: a reason is required; the payment status the screen showed is passed on', () => {
  assert.deepEqual(readRemoval({ registration_id: REG, reason: ' Signed up twice ', payment_status: 'paid' }).value,
    { registrationId: REG, reason: 'Signed up twice', expected: 'paid' });
  assert.equal(readRemoval({ registration_id: REG, reason: 'x' }).value.expected, null);
  assert.equal(fieldOf(readRemoval({ registration_id: REG, reason: '  ' })), 'reason');
  assert.equal(fieldOf(readRemoval({ registration_id: REG, reason: 'x'.repeat(201) })), 'reason');
  assert.equal(fieldOf(readRemoval({ registration_id: REG, reason: 'x', payment_status: 'gone' })), 'payment_status');
  assert.equal(fieldOf(readRemoval({ reason: 'x' })), 'registration_id');
});

const ROW = {
  id: REG, event_id: 'e1', pass_code: 'SC-2345-6789-AFHK', created_at: '2026-12-01T14:14:00.123456+00:00',
  contact_email: 'ana@example.com', contact_phone: '+1 904 555 0100', news_opt_in: true, photo_permission: false,
  privacy_note: 'No photos of the kids', waiver_signed_name: 'Ana Ruiz', waiver_signed_at: '2026-12-01T14:14:00Z',
  total_cents: 4000, payment_status: 'paid', payment_method: 'venmo', payment_note: null, paid_at: '2026-12-19T20:50:00+00:00', paid_by: 'Jo',
  people: [
    { id: P1, name: '=HYPERLINK("http://x")', division: 'adult', checked_in_at: '2026-12-19T21:05:00+00:00', checked_in_by: 'Jo' },
    { id: P2, name: 'Leo, "the kid" Ruiz', division: 'youth', checked_in_at: null, checked_in_by: null },
  ],
};
const DETAIL = {
  today: '2026-12-19',
  event: { id: 'e1', slug: 'dec19', name: 'December Circuit', status: 'open', kind: 'paid', event_date: '2026-12-19', checkin_time: '15:30:00', start_time: '16:00:00', capacity: 80, fee_adult_cents: 2000, fee_youth_cents: 1000 },
  totals: { registrations: 1, people: 2, adults: 1, youth: 1, checked_in: 1, unpaid_registrations: 0, owed_cents: 0, capacity: 80, spots_left: 78 },
  registrations: [ROW],
};

test('registrationOf and eventDetailOf: what GET event answers', () => {
  const r = registrationOf(ROW);
  assert.equal(r.signed_up_at, ROW.created_at);
  assert.equal(r.waiver_name, 'Ana Ruiz');
  assert.equal(r.photo_permission, false);
  assert.equal(r.people.length, 2);
  assert.deepEqual(Object.keys(r).sort(), [
    'answers', 'contact_email', 'contact_phone', 'form_version', 'id', 'news_opt_in', 'paid_at', 'paid_by', 'pass_code', 'payment_method', 'payment_note',
    'payment_status', 'people', 'photo_permission', 'privacy_note', 'signed_up_at', 'team_note', 'team_note_at', 'team_note_by',
    'total_cents', 'waiver', 'waiver_name', 'walk_up',
  ]);
  assert.equal(r.walk_up, false, 'before 0014 (step 24) no sign-up is a walk-up');
  assert.equal(registrationOf({ ...ROW, walk_up: true }).walk_up, true);
  assert.equal(r.team_note, null, 'no note (and before migration 0015, no column)');
  // Signed before step 15: no answers, no version, no waiver version.
  assert.deepEqual(r.answers, []);
  assert.equal(r.form_version, null);
  assert.equal(r.waiver, null);
  assert.deepEqual(r.people[0].answers, []);
  const d = eventDetailOf(DETAIL);
  assert.equal(d.event.start_time, '16:00');
  assert.equal(d.event.checkin_time, '15:30');
  assert.equal(d.event.id, undefined, 'database ids of events are not needed by the screen');
  assert.deepEqual(d.totals, DETAIL.totals);
  assert.deepEqual(totalsOf({ capacity: null, spots_left: null }).spots_left, null, 'no capacity: no limit');
});

test('nyTime: New York wall-clock time, standard and daylight time, from what Postgres writes', () => {
  assert.equal(nyTime('2026-12-19T21:05:00.123456+00:00'), '2026-12-19 16:05');
  assert.equal(nyTime('2026-12-19 21:05:00.123456+00'), '2026-12-19 16:05');
  assert.equal(nyTime('2026-07-04T16:00:00Z'), '2026-07-04 12:00');
  assert.equal(nyTime('2026-12-20T04:30:00Z'), '2026-12-19 23:30', 'late evening stays on the event day');
  assert.equal(nyTime(null), '');
  assert.equal(nyTime('not a time'), '');
  assert.equal(nyDate(new Date('2026-12-10T03:00:00Z')), '2026-12-09');
});

test('csvField: quoting, and a leading apostrophe for anything a spreadsheet would run as a formula', () => {
  assert.equal(csvField('Ana Ruiz'), 'Ana Ruiz');
  assert.equal(csvField(''), '');
  assert.equal(csvField(null), '');
  assert.equal(csvField(12), '12');
  assert.equal(csvField('a,b'), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.equal(csvField('two\nlines'), '"two\nlines"');
  for (const lead of ['=', '+', '-', '@', '\t', '\r']) {
    const out = csvField(`${lead}1+1`);
    assert.ok(out === `'${lead}1+1` || out === `"'${lead}1+1"`, JSON.stringify(lead));
  }
  assert.equal(csvField('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  assert.equal(csvField('+1 904 555 0100'), "'+1 904 555 0100");
  assert.equal(csvField('a=b'), 'a=b', 'only a leading character counts');
});

test('toCsv: a byte-order mark first, CRLF line ends', () => {
  const csv = toCsv([['a', 'b'], ['1', '2']]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(csv, '﻿a,b\r\n1,2\r\n');
  assert.equal(Buffer.from(csv, 'utf8').subarray(0, 3).toString('hex'), 'efbbbf');
});

test('exportRows: one row per person with the agreed columns, dollars and New York times', () => {
  const rows = exportRows(eventDetailOf(DETAIL));
  assert.deepEqual(rows[0], [...EXPORT_COLUMNS, 'Waiver version', 'Walk-up', 'Team note']);
  assert.deepEqual(rows[0], [
    'Event', 'Pass code', 'Name', 'Adult or youth', 'Contact email', 'Phone', 'Payment status', 'Payment method',
    'Sign-up total (USD)', 'Checked in (New York)', 'Photo permission', 'News opt-in', 'Signed up (New York)', 'Waiver version',
    'Walk-up', 'Team note',
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], [
    'December Circuit', 'SC-2345-6789-AFHK', '=HYPERLINK("http://x")', 'Adult', 'ana@example.com', '+1 904 555 0100',
    'Paid', 'Venmo', '40.00', '2026-12-19 16:05', 'No', 'Yes', '2026-12-01 09:14', '', 'No', '',
  ]);
  // Step 24: a sign-up added at the door says Yes on each of its rows (the column before step 25's Team note).
  const door = exportRows(eventDetailOf({ ...DETAIL, registrations: [{ ...ROW, walk_up: true }] }));
  assert.deepEqual(door.slice(1).map((row) => row.at(-2)), ['Yes', 'Yes']);
  // Step 25: the team's note, last, on each row of its sign-up.
  const noted = exportRows(eventDetailOf({ ...DETAIL, registrations: [{ ...ROW, team_note: 'Ramp at the north gate', team_note_by: 'Jordan', team_note_at: '2026-12-02T15:00:00Z' }] }));
  assert.deepEqual(noted.slice(1).map((row) => row.at(-1)), ['Ramp at the north gate', 'Ramp at the north gate']);
  assert.equal(rows[2][9], '', 'not checked in');
  assert.equal(rows[2][3], 'Youth');

  const csv = toCsv(rows);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"")"`), 'the formula is made safe');
  assert.ok(csv.includes(`"Leo, ""the kid"" Ruiz"`));
  assert.ok(csv.includes(",'+1 904 555 0100,"));
});

// Step 15: a sign-up's answers, each person's, the waiver it accepted, and the CSV's question columns.
const W1 = '3b9a6c1e-3f2d-4a5b-8c7d-112233445566';
const ans = (id, label, type, value, shown) => ({ id, label, type, value, shown });
const SHIRT = (shown, value) => ans('shirt', 'T-shirt size', 'choice', value, shown);
const ROW2 = {
  ...ROW, id: '4b9a6c1e-3f2d-4a5b-8c7d-112233445566', pass_code: 'SC-MRWX-Y234-5678', form_version: 3,
  waiver: { id: W1, version: 2 },
  answers: [ans('heard', 'How did you hear?', 'choices', ['friend', 'radio'], 'A friend; Radio'), ans('rules', 'I read the rules', 'tick', true, 'Yes'),
    ans('old', 'Old question', 'short', 'kept', 'kept'), { not: 'an answer' }],
  people: [
    { ...ROW.people[0], answers: [SHIRT('M', 'md')] },
    { ...ROW.people[1], answers: [SHIRT('=S', 'sm'), ans('school', 'School', 'short', null, '')] },
  ],
};

test('registrationOf: the answers as saved, the form version and the waiver accepted (step 15)', () => {
  const r = registrationOf(ROW2);
  assert.equal(r.form_version, 3);
  assert.deepEqual(r.waiver, { id: W1, version: 2 });
  assert.equal(r.answers.length, 3, 'anything that is not an answer is left out');
  assert.deepEqual(r.answers[0], { id: 'heard', label: 'How did you hear?', type: 'choices', value: ['friend', 'radio'], shown: 'A friend; Radio' });
  assert.equal(r.people[1].answers[1].shown, '', 'not answered');
  assert.equal(registrationOf({ ...ROW2, waiver: { id: 'not-a-uuid', version: 2 } }).waiver, null);
  assert.deepEqual(registrationOf({ ...ROW2, waiver: { id: W1, version: 'x' } }).waiver, { id: W1, version: null });
});

test('exportRows: a waiver version column, then one column per question, published order first (step 15)', () => {
  const detail = eventDetailOf({ ...DETAIL, registrations: [ROW, ROW2] });
  // the published form asks school, shirt and heard (rules and old are no longer asked)
  const rows = exportRows(detail, ['school', 'shirt', 'heard', 'nothing-answered']);
  assert.deepEqual(rows[0].slice(EXPORT_COLUMNS.length), ['Waiver version', 'School', 'T-shirt size', 'How did you hear?', 'I read the rules', 'Old question', 'Walk-up', 'Team note']);
  assert.equal(rows.length, 5);
  const tail = (row) => row.slice(EXPORT_COLUMNS.length);
  assert.deepEqual(tail(rows[1]), ['', '', '', '', '', '', 'No', ''], 'signed before step 15: every question column empty');
  assert.deepEqual(tail(rows[3]), ['2', '', 'M', 'A friend; Radio', 'Yes', 'kept', 'No', ''], 'a sign-up question on every row of its sign-up');
  assert.deepEqual(tail(rows[4]), ['2', '', '=S', 'A friend; Radio', 'Yes', 'kept', 'No', ''], "a person question on that person's row");
  const csv = toCsv(rows);
  assert.ok(csv.includes(",'=S,"), 'the formula guard on every cell');
  // A label changed since: the most recent one heads the column.
  const later = { ...ROW2, id: '5b9a6c1e-3f2d-4a5b-8c7d-112233445566', people: [{ ...ROW.people[0], answers: [ans('shirt', 'Shirt size', 'choice', 'lg', 'L')] }] };
  const again = exportRows(eventDetailOf({ ...DETAIL, registrations: [ROW2, later] }), ['shirt']);
  assert.equal(again[0][EXPORT_COLUMNS.length + 1], 'Shirt size');
});

test('dollarsOf and exportFileName', () => {
  assert.equal(dollarsOf(4000), '40.00');
  assert.equal(dollarsOf(1005), '10.05');
  assert.equal(dollarsOf(0), '0.00');
  assert.equal(exportFileName('dec19', new Date('2026-12-19T23:00:00Z')), 'sunset-circuit-dec19-entrants-2026-12-19.csv');
  assert.equal(exportFileName('dec19', new Date('2026-12-20T03:00:00Z')), 'sunset-circuit-dec19-entrants-2026-12-19.csv', 'the New York date');
});
