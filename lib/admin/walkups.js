// Walk-ups at the door (step 24): the rules for POST walkup. Pure: no I/O, no clock.
//
// A walk-up asks what the public sign-up asks and no more: each person's name and adult or youth (at most 8), the
// email the pass goes to, a phone number if they give one, photo permission, the news opt-in, the guardian box when a
// youth is on it, the sign-up form's questions as the public form asks them, and the waiver, which the person signs on
// the team member's phone with their typed name. So it is read by validateSignup (lib/signup.js), the public form's own
// rules, with the questions of the site version the walk-up form was drawn from. It adds only what the door needs:
//   paid      how they paid at the door: cash, card, paypal, venmo, zelle, bitcoin or other; null when they pay
//             later. Ignored for a free sign-up (lib/fees.js says what it costs, never the body).
//   check_in  check everyone on the sign-up in now: true unless it is false.
// A privacy note is not asked at the door, so none is read.
//
// { ok: true, value } or { ok: false, error: { status, code, message, field } }, as the read* checks in
// lib/admin/entrants.js answer.

import { isPlainObject } from '../fields.js';
import { validateSignup } from '../signup.js';
import { PAYMENT_METHODS } from './entrants.js';

const fail = (code, message, field = null, status = 400) => ({ ok: false, error: { status, code, message, field } });

export const WALKUPS_NOT_READY = 'Walk-ups aren\'t ready yet.';

export function readWalkUp(body, { form = null } = {}) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (body.paid != null && !PAYMENT_METHODS.includes(body.paid)) {
    return fail('invalid_method', 'Choose how they paid: cash, card, PayPal, Venmo, Zelle, Bitcoin or other, or Pays later.', 'paid');
  }
  if (body.check_in != null && typeof body.check_in !== 'boolean') {
    return fail('invalid', 'Say whether to check them in now.', 'check_in');
  }
  const { privacy_note: _note, ...rest } = body;
  const checked = validateSignup(rest, { form });
  if (!checked.ok) return { ok: false, error: { status: 400, ...checked.error } };
  return {
    ok: true,
    value: { ...checked.value, privacyNote: null, paid: body.paid ?? null, checkIn: body.check_in !== false },
  };
}

// The method saved with the walk-up: none for a sign-up with nothing to pay.
export function methodFor(price, paid) {
  return price && price.payment_status === 'unpaid' && paid ? paid : null;
}
