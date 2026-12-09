// Validation for POST /api/register. Pure functions: no I/O, no clock, no randomness.
//
// validateSignup(body) checks every field the browser sends and returns either
//   { ok: true, value }                          the cleaned sign-up, ready to save
//   { ok: false, error: { code, message, field } }  the first problem, in the order the sign-up steps ask for things
//
// Fields the browser may send and the server ignores (a total, a price, a pass code) are never read.

export const LIMITS = Object.freeze({
  minPeople: 1,
  maxPeople: 8,
  nameMax: 80,
  signatureMin: 3, // the same minimum the sign-up form asks for
  signatureMax: 80,
  emailMax: 254,
  phoneMax: 30,
  phoneDigitsMin: 7,
  phoneDigitsMax: 15,
  privacyNoteMax: 600,
  eventSlugMax: 64,
});

export const DIVISIONS = Object.freeze(['adult', 'youth']);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]*$/; // the same rule as the events.slug check constraint
// A practical address check: something before the @, a domain of dot-separated labels, and a real top-level label.
const EMAIL = /^[^\s@"<>()[\]\\,;:]{1,64}@(?=.{1,253}$)(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:\p{L}{2,63}|xn--[a-z0-9-]{1,59})$/iu;
const PHONE_CHARS = /^[0-9+().\-\s]+$/;
const CONTROL = /\p{Cc}/u;
const CONTROL_EXCEPT_LINES = /[^\P{Cc}\n\t]/u;

function fail(code, message, field) {
  return { ok: false, error: { code, message, field } };
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function length(s) {
  return [...s].length; // characters, not UTF-16 units: the same count as Postgres char_length
}

// One line of text: Unicode-normalised, trimmed, inner runs of white space folded to one space.
// Returns null when the value is not a string or holds a control character.
export function cleanLine(v) {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFC').replace(/\s+/g, ' ').trim();
  return CONTROL.test(s) ? null : s;
}

// Free text that may run over several lines, such as the privacy note.
export function cleanText(v) {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFC').replace(/\r\n?/g, '\n').trim();
  return CONTROL_EXCEPT_LINES.test(s) ? null : s;
}

export function hasYouth(people) {
  return people.some((p) => p && p.division === 'youth');
}

// True when the hidden "website" field was filled in. Only a bot fills it: the request is dropped without a word.
export function isHoneypotFilled(body) {
  if (!isPlainObject(body) || body.website == null) return false;
  return typeof body.website !== 'string' || body.website.trim() !== '';
}

export function validateSignup(body) {
  if (!isPlainObject(body)) return fail('invalid_body', 'Send the sign-up as a JSON object.', null);

  // Set by the page, not typed by a person. A problem here means the page is out of date.
  if (typeof body.request_id !== 'string' || !UUID.test(body.request_id)) {
    return fail('invalid_request_id', 'This sign-up could not be read. Reload the page and try again.', 'request_id');
  }
  if (typeof body.event !== 'string' || body.event.length > LIMITS.eventSlugMax || !SLUG.test(body.event)) {
    return fail('invalid_event', 'Choose an event to sign up for.', 'event');
  }

  // Step 1: who is coming
  if (!Array.isArray(body.people) || body.people.length < LIMITS.minPeople || body.people.length > LIMITS.maxPeople) {
    return fail('invalid_people', `Add between ${LIMITS.minPeople} and ${LIMITS.maxPeople} people.`, 'people');
  }
  const people = [];
  for (let i = 0; i < body.people.length; i++) {
    const p = body.people[i];
    const name = isPlainObject(p) ? cleanLine(p.name) : null;
    if (!name) {
      return fail('invalid_name', i ? 'Add a name for each person, or remove the empty row.' : 'Add your name so we know who is coming.', `people.${i}.name`);
    }
    if (length(name) > LIMITS.nameMax) {
      return fail('name_too_long', `Names can be up to ${LIMITS.nameMax} characters.`, `people.${i}.name`);
    }
    if (!DIVISIONS.includes(p.division)) {
      return fail('invalid_division', 'Choose Adult or Youth for each person.', `people.${i}.division`);
    }
    people.push({ name, division: p.division });
  }

  // Step 2: contact
  const email = cleanLine(body.email);
  if (!email) return fail('invalid_email', 'Enter an email address so we can reach you.', 'email');
  if (email.length > LIMITS.emailMax || !EMAIL.test(email)) {
    return fail('invalid_email', 'Check the email address. It should look like name@example.com.', 'email');
  }

  let phone = null;
  if (body.phone != null && body.phone !== '') {
    const p = cleanLine(body.phone);
    if (p === null) return fail('invalid_phone', 'Enter a phone number, or leave it empty.', 'phone');
    if (p !== '') {
      const digits = p.replace(/\D/g, '').length;
      if (p.length > LIMITS.phoneMax || !PHONE_CHARS.test(p) || digits < LIMITS.phoneDigitsMin || digits > LIMITS.phoneDigitsMax) {
        return fail('invalid_phone', `Enter a phone number with ${LIMITS.phoneDigitsMin} to ${LIMITS.phoneDigitsMax} digits, or leave it empty.`, 'phone');
      }
      phone = p;
    }
  }

  if (body.news_opt_in != null && typeof body.news_opt_in !== 'boolean') {
    return fail('invalid_news_opt_in', 'Choose whether to get future dates and results.', 'news_opt_in');
  }
  const newsOptIn = body.news_opt_in === true;

  // Step 3: waiver and photos, in the order the form asks
  if (body.waiver_agreed !== true) {
    return fail('waiver_not_agreed', 'Tick the box to agree to the waiver.', 'waiver_agreed');
  }
  const youth = hasYouth(people);
  if (body.guardian_confirmed != null && typeof body.guardian_confirmed !== 'boolean') {
    return fail('invalid_guardian', 'Tick the guardian box, or leave it unticked.', 'guardian_confirmed');
  }
  if (youth && body.guardian_confirmed !== true) {
    return fail('guardian_required', 'Tick the guardian box to sign for the kids.', 'guardian_confirmed');
  }
  const waiverName = cleanLine(body.waiver_name);
  if (!waiverName || length(waiverName) < LIMITS.signatureMin) {
    return fail('invalid_signature', 'Type your full name to sign.', 'waiver_name');
  }
  if (length(waiverName) > LIMITS.signatureMax) {
    return fail('invalid_signature', `Your signed name can be up to ${LIMITS.signatureMax} characters.`, 'waiver_name');
  }
  if (typeof body.photo_permission !== 'boolean') {
    return fail('invalid_photo_permission', 'Choose whether you give photo permission.', 'photo_permission');
  }

  let privacyNote = null;
  if (body.privacy_note != null && body.privacy_note !== '') {
    const n = cleanText(body.privacy_note);
    if (n === null) return fail('invalid_privacy_note', 'The privacy message could not be read. Write it again.', 'privacy_note');
    if (length(n) > LIMITS.privacyNoteMax) {
      return fail('privacy_note_too_long', `The privacy message can be up to ${LIMITS.privacyNoteMax} characters.`, 'privacy_note');
    }
    privacyNote = n || null;
  }

  return {
    ok: true,
    value: {
      requestId: body.request_id.toLowerCase(),
      eventSlug: body.event,
      people,
      email,
      phone,
      newsOptIn,
      waiverName,
      // Only meaningful when someone is youth. A box left ticked after the last child was removed is not kept.
      guardianConfirmed: youth,
      photoPermission: body.photo_permission,
      privacyNote,
    },
  };
}
