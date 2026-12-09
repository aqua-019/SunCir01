// Field checks shared by every public form: sign-up (lib/signup.js) and messages (lib/messages.js).
// Pure functions: no I/O, no clock, no randomness.

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SLUG = /^[a-z0-9][a-z0-9-]*$/; // the same rule as the events.slug check constraint
// A practical address check: something before the @, a domain of dot-separated labels, and a real top-level label.
export const EMAIL = /^[^\s@"<>()[\]\\,;:]{1,64}@(?=.{1,253}$)(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:\p{L}{2,63}|xn--[a-z0-9-]{1,59})$/iu;

export const EMAIL_MAX = 254;
export const PHONE = Object.freeze({ max: 30, digitsMin: 7, digitsMax: 15 });

const PHONE_CHARS = /^[0-9+().\-\s]+$/;
const CONTROL = /\p{Cc}/u;
const CONTROL_EXCEPT_LINES = /[^\P{Cc}\n\t]/u;

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// Characters, not UTF-16 units: the same count as Postgres char_length.
export function length(s) {
  return [...s].length;
}

export function isRequestId(v) {
  return typeof v === 'string' && UUID.test(v);
}

// One line of text: Unicode-normalised, trimmed, inner runs of white space folded to one space.
// Returns null when the value is not a string or holds a control character.
export function cleanLine(v) {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFC').replace(/\s+/g, ' ').trim();
  return CONTROL.test(s) ? null : s;
}

// Free text that may run over several lines, such as a message or the privacy note.
export function cleanText(v) {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFC').replace(/\r\n?/g, '\n').trim();
  return CONTROL_EXCEPT_LINES.test(s) ? null : s;
}

// For anything that goes into an email header: a subject or a display name. CR and LF never get through.
export function oneLine(v) {
  return String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function isEmail(s) {
  return typeof s === 'string' && s.length <= EMAIL_MAX && EMAIL.test(s);
}

// An email address someone typed.
//   { ok: true, value }     trimmed
//   { ok: false, message }  missing or not an address
export function readEmail(v) {
  const email = cleanLine(v);
  if (!email) return { ok: false, message: 'Enter an email address so we can reach you.' };
  if (!isEmail(email)) return { ok: false, message: 'Check the email address. It should look like name@example.com.' };
  return { ok: true, value: email };
}

// An optional phone number. Missing or blank is fine and gives null.
//   { ok: true, value }     the number as typed, trimmed, or null
//   { ok: false, message }
export function readPhone(v) {
  if (v == null || v === '') return { ok: true, value: null };
  const p = cleanLine(v);
  if (p === null) return { ok: false, message: 'Enter a phone number, or leave it empty.' };
  if (p === '') return { ok: true, value: null };
  const digits = p.replace(/\D/g, '').length;
  if (p.length > PHONE.max || !PHONE_CHARS.test(p) || digits < PHONE.digitsMin || digits > PHONE.digitsMax) {
    return { ok: false, message: `Enter a phone number with ${PHONE.digitsMin} to ${PHONE.digitsMax} digits, or leave it empty.` };
  }
  return { ok: true, value: p };
}

// True when the hidden field was filled in. Only a bot fills it: the request is dropped without a word.
// The JSON key stays "website" for every form; the field on the page has a name no autofill looks for.
export function isHoneypotFilled(body) {
  if (!isPlainObject(body) || body.website == null) return false;
  return typeof body.website !== 'string' || body.website.trim() !== '';
}
