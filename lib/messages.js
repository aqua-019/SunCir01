// Validation for POST /api/message: the contact form, the booking request, the volunteer board and, from step 8, a
// claim on an unclaimed result on the public board.
// Pure functions: no I/O, no clock, no randomness. The caller passes today's date for the booking date check.
//
// validateMessage(body, { today }) returns either
//   { ok: true, value }                              the cleaned message, ready to save
//   { ok: false, error: { code, message, field } }   the first problem, in the order the form asks for things
//
// Body: { request_id, kind, name, email, phone, message, event, details, website }
//   contact    name, email, message (up to 2,000 characters). phone optional.
//   booking    details { what, date, city, people (10 to 300), pay ('host' or 'guest'), extras [ids], estimate_cents },
//              then name, email, and message: the one-line summary the page builds. The server does not price a
//              booking; the estimate is kept as the page showed it, and those prices are still samples.
//   volunteer  event (a slug; the database checks it is listed), details { role }, name, email.
//   claim      details { result_id }, name (the results' rules: 1 to 40 characters, one line). No email, phone, message
//              or event. The database checks the result is unclaimed and on a published event, and that the name has
//              no result in that challenge there.
// Offer, extra and role ids are checked for shape only. Their names and counts still live in public/data.js.
//
// From step 15 contact, booking and volunteer also take answers ({ <question id>: value }) to the questions of their
// form in the site version the visitor saw: validateMessage(body, { today, form }), form read by the route, never from
// the body. They are read last, after the form's own fields. A claim takes no questions: a claim that sends answers or
// site_version is refused.

import { isPlainObject, length, isRequestId, cleanLine, cleanText, readEmail, readPhone, SLUG, UUID } from './fields.js';
import { readResultName } from './challenges.js';
import { questionsFor, readAnswers } from './forms.js';

export const MESSAGE_KINDS = Object.freeze(['contact', 'booking', 'volunteer', 'claim']);

export const MESSAGE_LIMITS = Object.freeze({
  nameMax: 80,
  messageMax: 2000,
  cityMax: 80,
  peopleMin: 10,
  peopleMax: 300,
  extrasMax: 12,
  idMax: 32,
  eventSlugMax: 64,
  estimateMaxCents: 100_000_000,
});

export const PAYERS = Object.freeze(['host', 'guest']);

const ID = /^[a-z0-9][a-z0-9-]*$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const RELOAD = 'This form could not be read. Reload the page and try again.';

function fail(code, message, field) {
  return { ok: false, error: { code, message, field } };
}

function isId(v) {
  return typeof v === 'string' && v.length <= MESSAGE_LIMITS.idMax && ID.test(v);
}

function isSlug(v) {
  return typeof v === 'string' && v.length <= MESSAGE_LIMITS.eventSlugMax && SLUG.test(v);
}

export function isRealDate(v) {
  const m = ISO_DATE.exec(typeof v === 'string' ? v : '');
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// Name, email and phone, in that order. Returns an error or the three values.
function readContact(body) {
  const name = cleanLine(body.name);
  if (!name) return { error: fail('invalid_name', 'Add your name.', 'name') };
  if (length(name) > MESSAGE_LIMITS.nameMax) {
    return { error: fail('name_too_long', `Names can be up to ${MESSAGE_LIMITS.nameMax} characters.`, 'name') };
  }
  const email = readEmail(body.email);
  if (!email.ok) return { error: fail('invalid_email', email.message, 'email') };
  const phone = readPhone(body.phone);
  if (!phone.ok) return { error: fail('invalid_phone', phone.message, 'phone') };
  return { name, email: email.value, phone: phone.value };
}

// Free text. required: missing or blank is an error. Returns an error, or the text (null when optional and empty).
function readText(v, { required, field, missing, unreadable }) {
  if (v == null || v === '') {
    return required ? { error: fail('invalid_message', missing, field) } : { value: null };
  }
  const t = cleanText(v);
  if (t === null) return { error: fail('invalid_message', unreadable, field) };
  if (!t) return required ? { error: fail('invalid_message', missing, field) } : { value: null };
  if (length(t) > MESSAGE_LIMITS.messageMax) {
    return { error: fail('message_too_long', `Messages can be up to ${MESSAGE_LIMITS.messageMax.toLocaleString('en-US')} characters.`, field) };
  }
  return { value: t };
}

// An event slug given to a kind that does not use one: checked for type, then ignored.
function strayEvent(v) {
  if (v == null || v === '' || isSlug(v)) return null;
  return fail('invalid_event', RELOAD, 'event');
}

function readBookingDetails(d, today) {
  if (!isPlainObject(d)) return { error: fail('invalid_details', RELOAD, 'details') };

  if (!isId(d.what)) return { error: fail('invalid_what', 'Pick what you are planning.', 'details.what') };

  if (d.date == null || d.date === '') return { error: fail('invalid_date', 'Pick a date for the event.', 'details.date') };
  if (!isRealDate(d.date) || d.date > '2099-12-31') {
    return { error: fail('invalid_date', 'Pick a date for the event.', 'details.date') };
  }
  if (today && d.date < today) return { error: fail('date_past', 'Pick a date from today on.', 'details.date') };

  const city = cleanLine(d.city);
  if (!city) return { error: fail('invalid_city', 'Add the city.', 'details.city') };
  if (length(city) > MESSAGE_LIMITS.cityMax) {
    return { error: fail('invalid_city', `City names can be up to ${MESSAGE_LIMITS.cityMax} characters.`, 'details.city') };
  }

  const { peopleMin, peopleMax } = MESSAGE_LIMITS;
  if (!Number.isInteger(d.people) || d.people < peopleMin || d.people > peopleMax) {
    return { error: fail('invalid_people', `Choose about how many people, from ${peopleMin} to ${peopleMax}.`, 'details.people') };
  }

  if (!PAYERS.includes(d.pay)) return { error: fail('invalid_pay', 'Choose who pays.', 'details.pay') };

  const extras = d.extras == null ? [] : d.extras;
  if (!Array.isArray(extras) || extras.length > MESSAGE_LIMITS.extrasMax || !extras.every(isId) || new Set(extras).size !== extras.length) {
    return { error: fail('invalid_extras', 'Pick extras from the list.', 'details.extras') };
  }

  if (!Number.isSafeInteger(d.estimate_cents) || d.estimate_cents < 0 || d.estimate_cents > MESSAGE_LIMITS.estimateMaxCents) {
    return { error: fail('invalid_estimate', RELOAD, 'details.estimate_cents') };
  }

  return { value: { what: d.what, date: d.date, city, people: d.people, pay: d.pay, extras, estimate_cents: d.estimate_cents } };
}

export function validateMessage(body, { today = null, form = null } = {}) {
  if (!isPlainObject(body)) return fail('invalid_body', 'Send the message as a JSON object.', null);
  if (!isRequestId(body.request_id)) return fail('invalid_request_id', RELOAD, 'request_id');
  if (!MESSAGE_KINDS.includes(body.kind)) return fail('invalid_kind', RELOAD, 'kind');

  const kind = body.kind;
  let eventSlug = null;
  let details = {};
  let text;

  if (kind === 'contact') {
    const stray = strayEvent(body.event);
    if (stray) return stray;
    if (body.details != null && !isPlainObject(body.details)) return fail('invalid_details', RELOAD, 'details');
    const c = readContact(body);
    if (c.error) return c.error;
    text = readText(body.message, {
      required: true, field: 'message', missing: 'Write a message to send.', unreadable: 'The message could not be read. Write it again.',
    });
    if (text.error) return text.error;
    return done(body, kind, eventSlug, c, text.value, details, form);
  }

  if (kind === 'booking') {
    const stray = strayEvent(body.event);
    if (stray) return stray;
    const d = readBookingDetails(body.details, today);
    if (d.error) return d.error;
    details = d.value;
    const c = readContact(body);
    if (c.error) return c.error;
    text = readText(body.message, { required: true, field: 'message', missing: RELOAD, unreadable: RELOAD });
    if (text.error) return text.error;
    return done(body, kind, eventSlug, c, text.value, details, form);
  }

  if (kind === 'claim') return readClaim(body);

  // volunteer
  if (!isSlug(body.event)) return fail('invalid_event', 'Choose an event to volunteer for.', 'event');
  eventSlug = body.event;
  if (!isPlainObject(body.details)) return fail('invalid_details', RELOAD, 'details');
  if (!isId(body.details.role)) return fail('invalid_role', 'Choose a role to take.', 'details.role');
  details = { role: body.details.role };
  const c = readContact(body);
  if (c.error) return c.error;
  text = readText(body.message, {
    required: false, field: 'message', missing: '', unreadable: 'The message could not be read. Write it again.',
  });
  if (text.error) return text.error;
  return done(body, kind, eventSlug, c, text.value, details, form);
}

// A claim is a name and a result, nothing more: anything else that is filled in is refused, not dropped.
function readClaim(body) {
  for (const f of ['email', 'phone', 'message', 'event', 'answers', 'site_version']) {
    if (body[f] != null && body[f] !== '') return fail('invalid_claim', RELOAD, f);
  }
  const d = body.details;
  if (!isPlainObject(d) || Object.keys(d).some((k) => k !== 'result_id') || typeof d.result_id !== 'string' || !UUID.test(d.result_id)) {
    return fail('invalid_details', RELOAD, 'details');
  }
  const name = readResultName(body.name, { required: true });
  if (!name.ok) return fail(name.message.startsWith('Names can be') ? 'name_too_long' : 'invalid_name', name.message, 'name');
  return {
    ok: true,
    value: {
      requestId: body.request_id.toLowerCase(),
      kind: 'claim',
      eventSlug: null,
      name: name.value,
      email: null,
      phone: null,
      body: null,
      details: { result_id: d.result_id.toLowerCase() },
      answers: [],
    },
  };
}

function done(body, kind, eventSlug, c, text, details, form) {
  const answers = readAnswers(questionsFor(form, {}), body.answers, 'answers');
  if (!answers.ok) return answers;
  return {
    ok: true,
    value: {
      requestId: body.request_id.toLowerCase(),
      kind,
      eventSlug,
      name: c.name,
      email: c.email,
      phone: c.phone,
      body: text,
      details,
      answers: answers.value,
    },
  };
}
