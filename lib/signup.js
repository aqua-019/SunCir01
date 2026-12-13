// Validation for POST /api/register. Pure functions: no I/O, no clock, no randomness.
//
// validateSignup(body, { form }) checks every field the browser sends and returns either
//   { ok: true, value }                          the cleaned sign-up, ready to save
//   { ok: false, error: { code, message, field } }  the first problem, in the order the sign-up steps ask for things
//
// form (step 15) is the sign-up form of the site version the visitor saw ({ questions }), read by the route from the
// database, never from the body. Each person's answers (people[i].answers) are read after the people, step 1; the
// sign-up's own (answers) after the contact details, step 2. With no form, any answer sent is refused (form_changed).
//
// Fields the browser may send and the server ignores (a total, a price, a pass code) are never read.

import { isPlainObject, length, isRequestId, cleanLine, cleanText, readEmail, readPhone, isHoneypotFilled, SLUG, EMAIL_MAX, PHONE } from './fields.js';
import { questionsFor, readAnswers } from './forms.js';

export const LIMITS = Object.freeze({
  minPeople: 1,
  maxPeople: 8,
  nameMax: 80,
  signatureMin: 3, // the same minimum the sign-up form asks for
  signatureMax: 80,
  emailMax: EMAIL_MAX,
  phoneMax: PHONE.max,
  phoneDigitsMin: PHONE.digitsMin,
  phoneDigitsMax: PHONE.digitsMax,
  privacyNoteMax: 600,
  eventSlugMax: 64,
});

export const DIVISIONS = Object.freeze(['adult', 'youth']);

function fail(code, message, field) {
  return { ok: false, error: { code, message, field } };
}

export { cleanLine, cleanText, isHoneypotFilled };

export function hasYouth(people) {
  return people.some((p) => p && p.division === 'youth');
}

export function validateSignup(body, { form = null } = {}) {
  if (!isPlainObject(body)) return fail('invalid_body', 'Send the sign-up as a JSON object.', null);

  // Set by the page, not typed by a person. A problem here means the page is out of date.
  if (!isRequestId(body.request_id)) {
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
  // Step 1's questions, for each person (step 15)
  for (let i = 0; i < people.length; i++) {
    const a = readAnswers(questionsFor(form, { event: body.event, division: people[i].division }), body.people[i].answers, `people.${i}.answers`);
    if (!a.ok) return a;
    people[i].answers = a.value;
  }

  // Step 2: contact
  const email = readEmail(body.email);
  if (!email.ok) return fail('invalid_email', email.message, 'email');

  const phone = readPhone(body.phone);
  if (!phone.ok) return fail('invalid_phone', phone.message, 'phone');

  if (body.news_opt_in != null && typeof body.news_opt_in !== 'boolean') {
    return fail('invalid_news_opt_in', 'Choose whether to get future dates and results.', 'news_opt_in');
  }
  const newsOptIn = body.news_opt_in === true;

  // Step 2's questions, once for the sign-up (step 15)
  const answers = readAnswers(questionsFor(form, { event: body.event }), body.answers, 'answers');
  if (!answers.ok) return answers;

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
      email: email.value,
      phone: phone.value,
      newsOptIn,
      waiverName,
      // Only meaningful when someone is youth. A box left ticked after the last child was removed is not kept.
      guardianConfirmed: youth,
      photoPermission: body.photo_permission,
      privacyNote,
      answers: answers.value,
    },
  };
}
