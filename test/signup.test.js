import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSignup, isHoneypotFilled, cleanLine, cleanText, LIMITS } from '../lib/signup.js';

const RID = '0b8f6a2e-3c1d-4e5f-9a7b-1c2d3e4f5a6b';

function body(over = {}) {
  return {
    request_id: RID,
    event: 'dec19',
    people: [
      { name: 'Ana Ruiz', division: 'adult' },
      { name: 'Leo Ruiz', division: 'youth' },
    ],
    email: 'ana@example.com',
    phone: '(904) 555-0100',
    news_opt_in: false,
    waiver_agreed: true,
    waiver_name: 'Ana Ruiz',
    guardian_confirmed: true,
    photo_permission: false,
    privacy_note: 'Please keep Leo out of photos.',
    website: '',
    ...over,
  };
}

function err(over) {
  const r = validateSignup(body(over));
  assert.equal(r.ok, false, 'expected a validation error');
  return r.error;
}

test('a complete family sign-up is accepted and cleaned', () => {
  const r = validateSignup(body({ people: [{ name: '  Ana   Ruiz ', division: 'adult' }, { name: 'Leo Ruiz', division: 'youth' }] }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, {
    requestId: RID,
    eventSlug: 'dec19',
    people: [
      { name: 'Ana Ruiz', division: 'adult', answers: [] },
      { name: 'Leo Ruiz', division: 'youth', answers: [] },
    ],
    email: 'ana@example.com',
    phone: '(904) 555-0100',
    newsOptIn: false,
    waiverName: 'Ana Ruiz',
    guardianConfirmed: true,
    photoPermission: false,
    privacyNote: 'Please keep Leo out of photos.',
    answers: [],
  });
});

test('every error has code, message and field', () => {
  const e = err({ email: 'nope' });
  assert.deepEqual(Object.keys(e).sort(), ['code', 'field', 'message']);
  assert.equal(typeof e.message, 'string');
});

test('the body must be a JSON object', () => {
  for (const b of [null, [], 'x', 3]) {
    const r = validateSignup(b);
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'invalid_body');
    assert.equal(r.error.field, null);
  }
});

test('request_id must be a UUID', () => {
  for (const v of [undefined, '', 'abc', 42, '0b8f6a2e3c1d4e5f9a7b1c2d3e4f5a6b']) {
    assert.equal(err({ request_id: v }).field, 'request_id');
  }
  assert.equal(validateSignup(body({ request_id: RID.toUpperCase() })).value.requestId, RID);
});

test('event must be a slug', () => {
  for (const v of [undefined, '', 'Dec19', '-x', 'a b', 'x'.repeat(65), 7]) {
    assert.equal(err({ event: v }).code, 'invalid_event');
  }
});

test('1 to 8 people', () => {
  assert.equal(err({ people: [] }).code, 'invalid_people');
  assert.equal(err({ people: 'Ana' }).code, 'invalid_people');
  const nine = Array.from({ length: 9 }, (_, i) => ({ name: 'P' + i, division: 'adult' }));
  assert.equal(err({ people: nine }).code, 'invalid_people');
  const eight = nine.slice(0, 8);
  assert.equal(validateSignup(body({ people: eight, guardian_confirmed: false })).ok, true);
  const one = [{ name: 'Ana', division: 'adult' }];
  assert.equal(validateSignup(body({ people: one, guardian_confirmed: false })).ok, true);
});

test('each person needs a name of 1 to 80 characters', () => {
  const e = err({ people: [{ name: 'Ana', division: 'adult' }, { name: '   ', division: 'youth' }] });
  assert.deepEqual([e.code, e.field], ['invalid_name', 'people.1.name']);
  assert.equal(err({ people: [{ division: 'adult' }] }).field, 'people.0.name');
  assert.equal(err({ people: [null] }).field, 'people.0.name');
  assert.equal(err({ people: [{ name: 12, division: 'adult' }] }).code, 'invalid_name');
  assert.equal(err({ people: [{ name: 'A\u0007na', division: 'adult' }] }).code, 'invalid_name');
  const long = 'x'.repeat(LIMITS.nameMax + 1);
  const tooLong = err({ people: [{ name: long, division: 'adult' }] });
  assert.deepEqual([tooLong.code, tooLong.field], ['name_too_long', 'people.0.name']);
  // 80 characters is fine, counted as characters, not UTF-16 units
  const ok = validateSignup(body({ people: [{ name: '\u{1F30A}'.repeat(80), division: 'adult' }], guardian_confirmed: false }));
  assert.equal(ok.ok, true);
});

test('division is adult or youth, lower case', () => {
  for (const d of ['Adult', 'child', '', undefined]) {
    const e = err({ people: [{ name: 'Ana', division: d }] });
    assert.deepEqual([e.code, e.field], ['invalid_division', 'people.0.division']);
  }
});

test('a valid email is required', () => {
  for (const v of [undefined, '', '   ', 'ana', 'ana@', '@example.com', 'ana@example', 'ana@example.c', 'a b@example.com', 'ana@-x.com', 'ana@x..com', 'a'.repeat(250) + '@x.com']) {
    assert.equal(err({ email: v }).field, 'email', `should refuse ${JSON.stringify(v)}`);
  }
  for (const v of ['ana@example.com', ' Ana.Ruiz+sc@Mail.Example.org ', 'kid@xn--80ak6aa92e.com', 'ana@münchen.de']) {
    assert.equal(validateSignup(body({ email: v })).ok, true, `should accept ${v}`);
  }
  assert.equal(validateSignup(body({ email: ' ana@example.com ' })).value.email, 'ana@example.com');
});

test('phone is optional, and checked when given', () => {
  assert.equal(validateSignup(body({ phone: undefined })).value.phone, null);
  assert.equal(validateSignup(body({ phone: '' })).value.phone, null);
  assert.equal(validateSignup(body({ phone: '   ' })).value.phone, null);
  assert.equal(validateSignup(body({ phone: '+1 904 555 0100' })).value.phone, '+1 904 555 0100');
  for (const v of ['12345', 'call me', '904-555-0100 ext 2', '1'.repeat(16), 9045550100]) {
    assert.equal(err({ phone: v }).field, 'phone', `should refuse ${v}`);
  }
});

test('news_opt_in is true or false, off when left out', () => {
  assert.equal(validateSignup(body({ news_opt_in: undefined })).value.newsOptIn, false);
  assert.equal(validateSignup(body({ news_opt_in: true })).value.newsOptIn, true);
  assert.equal(err({ news_opt_in: 'yes' }).field, 'news_opt_in');
});

test('the waiver must be agreed and signed', () => {
  for (const v of [false, undefined, 'true', 1]) assert.equal(err({ waiver_agreed: v }).code, 'waiver_not_agreed');
  for (const v of [undefined, '', 'Al', '  A  ', 7]) assert.equal(err({ waiver_name: v }).field, 'waiver_name');
  assert.equal(err({ waiver_name: 'x'.repeat(81) }).field, 'waiver_name');
});

test('a guardian must confirm whenever anyone is youth, including the first person', () => {
  assert.equal(err({ guardian_confirmed: false }).code, 'guardian_required');
  assert.equal(err({ guardian_confirmed: undefined }).code, 'guardian_required');
  const firstIsYouth = [{ name: 'Teen Ruiz', division: 'youth' }];
  assert.equal(err({ people: firstIsYouth, guardian_confirmed: false }).code, 'guardian_required');
  assert.equal(err({ guardian_confirmed: 'yes' }).field, 'guardian_confirmed');
});

test('guardian is saved as false when no one is youth', () => {
  const adults = [{ name: 'Ana', division: 'adult' }];
  assert.equal(validateSignup(body({ people: adults, guardian_confirmed: true })).value.guardianConfirmed, false);
  assert.equal(validateSignup(body({ people: adults, guardian_confirmed: undefined })).value.guardianConfirmed, false);
});

test('photo_permission must be true or false', () => {
  for (const v of [undefined, null, 'false', 0]) assert.equal(err({ photo_permission: v }).field, 'photo_permission');
  assert.equal(validateSignup(body({ photo_permission: true })).value.photoPermission, true);
});

test('privacy note is optional, up to 600 characters, lines kept', () => {
  assert.equal(validateSignup(body({ privacy_note: undefined })).value.privacyNote, null);
  assert.equal(validateSignup(body({ privacy_note: '   ' })).value.privacyNote, null);
  assert.equal(validateSignup(body({ privacy_note: 'Line one\r\nLine two ' })).value.privacyNote, 'Line one\nLine two');
  assert.equal(validateSignup(body({ privacy_note: 'x'.repeat(600) })).ok, true);
  assert.equal(err({ privacy_note: 'x'.repeat(601) }).code, 'privacy_note_too_long');
  assert.equal(err({ privacy_note: 5 }).field, 'privacy_note');
});

test('fields the server works out itself are ignored', () => {
  const r = validateSignup(body({ total_cents: 1, payment_status: 'paid', pass_code: 'SC-1' }));
  assert.equal(r.ok, true);
  assert.equal('total_cents' in r.value, false);
});

test('errors come in the order the steps ask', () => {
  const e = validateSignup(body({ people: [{ name: '', division: 'adult' }], email: 'x', waiver_agreed: false }));
  assert.equal(e.error.field, 'people.0.name');
  const e2 = validateSignup(body({ email: 'x', waiver_agreed: false }));
  assert.equal(e2.error.field, 'email');
});

test('honeypot: only a filled website field counts', () => {
  assert.equal(isHoneypotFilled(body()), false);
  assert.equal(isHoneypotFilled(body({ website: undefined })), false);
  assert.equal(isHoneypotFilled(body({ website: '   ' })), false);
  assert.equal(isHoneypotFilled(body({ website: 'http://spam.example' })), true);
  assert.equal(isHoneypotFilled(body({ website: 1 })), true);
  assert.equal(isHoneypotFilled(null), false);
});

test('cleanLine and cleanText', () => {
  assert.equal(cleanLine('  a \t b\n c '), 'a b c');
  assert.equal(cleanLine('é'), 'é'); // NFC
  assert.equal(cleanLine(5), null);
  assert.equal(cleanLine('a\u0000b'), null);
  assert.equal(cleanText(' a\r\n\tb '), 'a\n\tb');
  assert.equal(cleanText('a\u001bb'), null);
});
