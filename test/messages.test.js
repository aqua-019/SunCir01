import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateMessage, isRealDate, MESSAGE_LIMITS } from '../lib/messages.js';

const RID = '0B8F6A2E-3C1D-4E5F-9A7B-1C2D3E4F5A6B';
const TODAY = '2026-12-09';

const contact = (over = {}) => ({ request_id: RID, kind: 'contact', name: 'Ana Ruiz', email: 'ana@sunsetfamily.org', phone: '', message: 'Is there parking?', website: '', ...over });
const booking = (over = {}, details = {}) => ({
  request_id: RID, kind: 'booking', name: 'Dana Host', email: 'dana@acme-events.com', message: 'Conferences in Tampa, Sat, Apr 10, 2027, about 120 people.',
  details: { what: 'conference', date: '2027-04-10', city: 'Tampa', people: 120, pay: 'host', extras: ['dj', 'drone'], estimate_cents: 235000, ...details },
  website: '', ...over,
});
const volunteer = (over = {}, details = {}) => ({ request_id: RID, kind: 'volunteer', name: 'Crew Person', email: 'crew@sunsetfamily.org', event: 'dec19', details: { role: 'timers', ...details }, website: '', ...over });

function err(body) {
  const r = validateMessage(body, { today: TODAY });
  assert.equal(r.ok, false, 'expected a validation error');
  return r.error;
}

test('a contact message is cleaned and accepted', () => {
  const r = validateMessage(contact({ name: '  Ana   Ruiz ', message: '  Is there\r\nparking?  ' }), { today: TODAY });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, {
    requestId: RID.toLowerCase(), kind: 'contact', eventSlug: null, name: 'Ana Ruiz', email: 'ana@sunsetfamily.org', phone: null,
    body: 'Is there\nparking?', details: {}, answers: [],
  });
});

test('the request: body, request_id and kind come first', () => {
  assert.equal(err(null).code, 'invalid_body');
  assert.equal(err([]).code, 'invalid_body');
  assert.equal(err(contact({ request_id: 'nope' })).field, 'request_id');
  assert.equal(err(contact({ kind: 'privacy' })).field, 'kind');
  assert.equal(err(contact({ kind: undefined })).field, 'kind');
});

test('contact: name, email, phone, message, one error at a time in that order', () => {
  assert.deepEqual(err(contact({ name: ' ', email: 'bad' })), { code: 'invalid_name', message: 'Add your name.', field: 'name' });
  assert.equal(err(contact({ name: 'x'.repeat(MESSAGE_LIMITS.nameMax + 1) })).code, 'name_too_long');
  assert.equal(err(contact({ email: 'bad', message: '' })).field, 'email');
  assert.equal(err(contact({ phone: '12' })).field, 'phone');
  assert.deepEqual(err(contact({ message: '   ' })), { code: 'invalid_message', message: 'Write a message to send.', field: 'message' });
  assert.equal(err(contact({ message: 'x'.repeat(2001) })).code, 'message_too_long');
  assert.equal(validateMessage(contact({ message: 'x'.repeat(2000) })).ok, true);
  assert.equal(err(contact({ message: 42 })).field, 'message');
  assert.equal(err(contact({ event: 42 })).field, 'event', 'a stray event is checked for type');
  assert.equal(validateMessage(contact({ event: 'dec19' })).value.eventSlug, null, 'and otherwise ignored');
});

test('a booking request is accepted, and the server does not price it', () => {
  const r = validateMessage(booking(), { today: TODAY });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value.details, { what: 'conference', date: '2027-04-10', city: 'Tampa', people: 120, pay: 'host', extras: ['dj', 'drone'], estimate_cents: 235000 });
  assert.equal(r.value.body, 'Conferences in Tampa, Sat, Apr 10, 2027, about 120 people.');
  assert.equal(validateMessage(booking({}, { extras: undefined })).value.details.extras.length, 0);
});

test('booking: the details are checked in the order the form asks', () => {
  assert.equal(err(booking({ details: null })).field, 'details');
  assert.deepEqual(err(booking({ name: '' }, { what: '' })), { code: 'invalid_what', message: 'Pick what you are planning.', field: 'details.what' });
  assert.equal(err(booking({}, { what: 'Conference!' })).field, 'details.what');
  assert.equal(err(booking({}, { date: '' })).code, 'invalid_date');
  assert.equal(err(booking({}, { date: '2027-02-30' })).field, 'details.date');
  assert.equal(err(booking({}, { date: '2026-12-08' })).code, 'date_past');
  assert.equal(validateMessage(booking({}, { date: TODAY }), { today: TODAY }).ok, true, 'today is fine');
  assert.equal(err(booking({}, { city: ' ' })).field, 'details.city');
  assert.equal(err(booking({}, { people: 5 })).field, 'details.people');
  assert.equal(err(booking({}, { people: 301 })).field, 'details.people');
  assert.equal(err(booking({}, { people: '120' })).field, 'details.people');
  assert.equal(err(booking({}, { pay: 'sponsor' })).field, 'details.pay');
  assert.equal(err(booking({}, { extras: ['dj', 'dj'] })).field, 'details.extras');
  assert.equal(err(booking({}, { extras: 'dj' })).field, 'details.extras');
  assert.equal(err(booking({}, { estimate_cents: 12.5 })).field, 'details.estimate_cents');
  assert.equal(err(booking({}, { estimate_cents: -1 })).field, 'details.estimate_cents');
  assert.equal(err(booking({ name: '' })).field, 'name', 'then who is asking');
  assert.equal(err(booking({ email: 'dana@' })).field, 'email');
  assert.equal(err(booking({ message: '' })).field, 'message', 'the summary the page builds is required');
  assert.equal(err(booking({ event: ['dec19'] })).field, 'event');
  assert.equal(validateMessage(booking({ event: 'dec19' }), { today: TODAY }).value.eventSlug, null);
});

test('a volunteer offer is accepted, with a listed-looking event and a role', () => {
  const r = validateMessage(volunteer({ message: '' }), { today: TODAY });
  assert.equal(r.ok, true);
  assert.equal(r.value.eventSlug, 'dec19');
  assert.deepEqual(r.value.details, { role: 'timers' });
  assert.equal(r.value.body, null);
});

test('volunteer: event, role, then name and email', () => {
  assert.deepEqual(err(volunteer({ event: '', name: '' })), { code: 'invalid_event', message: 'Choose an event to volunteer for.', field: 'event' });
  assert.equal(err(volunteer({ event: 'Dec 19' })).field, 'event');
  assert.equal(err(volunteer({ details: 'timers' })).field, 'details');
  assert.equal(err(volunteer({}, { role: '' })).field, 'details.role');
  assert.equal(err(volunteer({ name: '' })).field, 'name');
  assert.equal(err(volunteer({ email: 'crew' })).field, 'email');
  assert.deepEqual(validateMessage(volunteer({}, { role: 'timers', extra: 'dropped' })).value.details, { role: 'timers' });
});

test('isRealDate', () => {
  assert.equal(isRealDate('2028-02-29'), true);
  assert.equal(isRealDate('2027-02-29'), false);
  assert.equal(isRealDate('2027-4-10'), false);
  assert.equal(isRealDate(20270410), false);
});
