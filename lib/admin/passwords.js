// Password rules and temporary passwords for the portal. Pure apart from the default random source.
//
// A new password is 12 to 72 characters and is not the person's current password or their email address. There
// are no composition rules. Supabase Auth stores passwords with bcrypt, which reads at most 72 bytes, and refuses a
// longer one, so the top end is also checked in UTF-8 bytes: letters with accents and emoji take more than one.
//
// A temporary password is made here, shown to the owner once, and never stored or logged by this code. It looks like
// 7K4M-XR9W-H3AY-M2FW: 16 characters from the same 17 the pass codes use (lib/passcode.js), which are hard to misread
// or mishear, in four groups. 17^16 is about 4.9e19 (65 bits).

import { randomInt } from 'node:crypto';
import { PASS_ALPHABET } from '../passcode.js';

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 72;
export const PASSWORD_MAX_BYTES = 72;
export const TEMP_ALPHABET = PASS_ALPHABET;
export const TEMP_PATTERN = /^[2-9AFHKMRWXY]{4}(?:-[2-9AFHKMRWXY]{4}){3}$/;

const bytes = (s) => new TextEncoder().encode(s).length;

// { ok: true } or { ok: false, code, message }.
//   current  the person's current password, when known (changing your own); a new one must differ from it
//   email    the person's address; a password may not be that address
export function checkNewPassword(password, { current = null, email = null } = {}) {
  if (typeof password !== 'string' || password === '') {
    return { ok: false, code: 'password_required', message: 'Enter a new password.' };
  }
  const chars = [...password].length;
  if (chars < PASSWORD_MIN) {
    return { ok: false, code: 'password_too_short', message: `Use at least ${PASSWORD_MIN} characters.` };
  }
  if (chars > PASSWORD_MAX) {
    return { ok: false, code: 'password_too_long', message: `Use at most ${PASSWORD_MAX} characters.` };
  }
  if (bytes(password) > PASSWORD_MAX_BYTES) {
    return {
      ok: false,
      code: 'password_too_long',
      message: `This password is too long for the sign-in service: letters with accents and emoji count as more than one character. Use a shorter one.`,
    };
  }
  if (current != null && password === current) {
    return { ok: false, code: 'password_unchanged', message: 'Choose a password that is different from your current one.' };
  }
  if (email && password.trim().toLowerCase() === String(email).trim().toLowerCase()) {
    return { ok: false, code: 'password_is_email', message: 'Your password cannot be your email address.' };
  }
  return { ok: true };
}

// pick(n) returns a whole number from 0 to n - 1. Tests pass their own; the default is cryptographically random.
export function makeTemporaryPassword(pick = randomInt) {
  const groups = [];
  for (let g = 0; g < 4; g++) {
    let s = '';
    for (let i = 0; i < 4; i++) s += TEMP_ALPHABET[pick(TEMP_ALPHABET.length)];
    groups.push(s);
  }
  return groups.join('-');
}
