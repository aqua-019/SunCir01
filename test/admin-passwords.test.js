import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkNewPassword, makeTemporaryPassword, TEMP_ALPHABET, TEMP_PATTERN, PASSWORD_MIN, PASSWORD_MAX } from '../lib/admin/passwords.js';
import { PASS_ALPHABET } from '../lib/passcode.js';

const code = (pw, opts) => {
  const r = checkNewPassword(pw, opts);
  return r.ok ? 'ok' : r.code;
};

test('length: 12 to 72 characters', () => {
  assert.equal(PASSWORD_MIN, 12);
  assert.equal(PASSWORD_MAX, 72);
  assert.equal(code('a'.repeat(11)), 'password_too_short');
  assert.equal(code('a'.repeat(12)), 'ok');
  assert.equal(code('a'.repeat(72)), 'ok');
  assert.equal(code('a'.repeat(73)), 'password_too_long');
  assert.equal(checkNewPassword('short').message, 'Use at least 12 characters.');
});

test('length is counted in characters, and the 72-byte limit of the sign-in service is kept too', () => {
  assert.equal(code('🌊'.repeat(11)), 'password_too_short', '11 emoji are 11 characters');
  assert.equal(code('🌊'.repeat(12)), 'ok', '12 emoji are 48 bytes');
  assert.equal(code('🌊'.repeat(19)), 'password_too_long', '19 emoji are 76 bytes');
  assert.equal(code('é'.repeat(36)), 'ok', '72 bytes');
  assert.equal(code('é'.repeat(37)), 'password_too_long', '74 bytes');
});

test('no composition rules: words, spaces and plain letters are fine', () => {
  assert.equal(code('sand castle at sunset'), 'ok');
  assert.equal(code('aaaaaaaaaaaa'), 'ok');
  assert.equal(code('            '), 'ok', 'twelve spaces: allowed by the rules here (Supabase may still refuse)');
});

test('not the current password, not the email address', () => {
  assert.equal(code('the same old password', { current: 'the same old password' }), 'password_unchanged');
  assert.equal(code('a different password', { current: 'the same old password' }), 'ok');
  assert.equal(code('sasha@sunset-circuit.com', { email: 'sasha@sunset-circuit.com' }), 'password_is_email');
  assert.equal(code(' Sasha@Sunset-Circuit.com ', { email: 'sasha@sunset-circuit.com' }), 'password_is_email');
  assert.equal(code('sasha@sunset-circuit.com!', { email: 'sasha@sunset-circuit.com' }), 'ok');
});

test('missing or not a string', () => {
  for (const v of [undefined, null, '', 123456789012, ['a'.repeat(12)]]) assert.equal(code(v), 'password_required');
});

test('temporary passwords: 16 characters from the pass-code alphabet in four groups', () => {
  assert.equal(TEMP_ALPHABET, PASS_ALPHABET);
  assert.equal(TEMP_ALPHABET, '23456789AFHKMRWXY');
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const t = makeTemporaryPassword();
    assert.match(t, TEMP_PATTERN);
    assert.equal(t.replaceAll('-', '').length, 16);
    assert.equal(checkNewPassword(t).ok, true, 'a temporary password passes the password rules');
    seen.add(t);
  }
  assert.equal(seen.size, 300, 'no repeats');
});

test('temporary passwords: every character comes from pick(17)', () => {
  const asked = [];
  const t = makeTemporaryPassword((n) => { asked.push(n); return asked.length % n; });
  assert.equal(asked.length, 16);
  assert.ok(asked.every((n) => n === 17));
  assert.equal(t, '3456-789A-FHKM-RWXY');
  assert.equal(makeTemporaryPassword(() => 0), '2222-2222-2222-2222');
  assert.equal(makeTemporaryPassword((n) => n - 1), 'YYYY-YYYY-YYYY-YYYY');
});

test('the 0, O, 1, I and L that are easy to misread never appear', () => {
  for (let i = 0; i < 200; i++) assert.doesNotMatch(makeTemporaryPassword(), /[01OIL]/);
});
