// The forms' questions (step 15): which questions a form asks, reading the answers a visitor sent against the questions
// of the site version they saw, the shape answers are saved in, which version a form may still be sent from, and the
// waiver as that version words it. Pure, apart from node:crypto for the waiver's sha256.
//
// The questions come from the site document (spec.js FORMS), never from the browser: the route reads the version the
// page says it was drawn from (site_version in the body), checks it may still be sent from (versionState), and checks
// every answer against that version's questions. An answer to a question that version does not ask, or does not ask
// this person or on this event, is refused (form_changed). Answers never change a price.
//
// Saved answers are every question asked, in the form's order, each { id, label, type, value, shown }: the label as it
// was asked, the value as read (text or null, an option id or null, option ids in the options' order, true or false, a
// whole number or null, YYYY-MM-DD or null), and shown, the answer in words as the server built it ('' when not
// answered). Answers are personal information: never logged, never in an audit row, never in a public answer.

import { createHash } from 'node:crypto';
import { QUESTION_LIMITS, ANSWERS_MAX_BYTES } from './site/spec.js';
import { docBytes } from './site/schema.js';
import { fill } from './site/rich.js';
import { upgrade } from './site/upgrade.js';
import { defaultDocument } from './site/default.js';
import { isPlainObject, cleanLine, cleanText, length } from './fields.js';

export const FORM_CHANGED = 'This form has changed. Reload the page and try again.';
export const PREVIEW_ONLY = 'This is a preview, so nothing was sent. Sign up on the live page.';
export const PREVIEW_ONLY_MESSAGE = 'This is a preview, so nothing was sent. Send it from the live page.';
const RELOAD = 'This form could not be read. Reload the page and try again.';
const UNREADABLE = 'This answer could not be read. Write it again.';

// A version stays good to send from for 24 hours after it stopped being live, so a tab left open across a publish
// still sends.
export const LIVE_GRACE_MS = 24 * 60 * 60 * 1000;

function fail(code, message, field) {
  return { ok: false, error: { code, message, field } };
}

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// ---------------------------------------------------------------- which questions apply
// The same rule as SCRULES.questionsFor in public/rules.js (a test keeps the two equal). form is a form ({ questions })
// or its list of questions. A sign-up question applies when its events are empty or hold the event's slug. With a
// division ('adult' or 'youth'), the questions asked of a person of that division: asked for each person, for everyone
// or that division. Without one, the questions asked once (on sign-up, ask 'signup'; on the other forms, every one).
export function questionsFor(form, opts) {
  var o = opts || {};
  var qs = Array.isArray(form) ? form : (form && Array.isArray(form.questions) ? form.questions : []);
  var event = o.event == null ? null : String(o.event);
  var d = typeof o.division === 'string' && o.division ? o.division.toLowerCase() : null;
  return qs.filter(function (q) {
    if (!q || typeof q !== 'object') return false;
    if (Array.isArray(q.events) && q.events.length && q.events.indexOf(event) < 0) return false;
    if (d === null) return q.ask !== 'person';
    if (q.ask !== 'person') return false;
    var p = q.people || 'everyone';
    return p === 'everyone' || (p === 'adults' && d === 'adult') || (p === 'youth' && d === 'youth');
  });
}

// ---------------------------------------------------------------- reading answers

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function isRealDay(v) {
  const m = typeof v === 'string' ? DATE_RE.exec(v) : null;
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1900 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
const optionIds = (q) => (Array.isArray(q.options) ? q.options.map((o) => o.id) : []);
const optionLabel = (q, id) => (q.options.find((o) => o.id === id) || {}).label || id;

function numberRule(q) {
  const lo = isInt(q.min) ? q.min : null, hi = isInt(q.max) ? q.max : null;
  if (lo !== null && hi !== null) return `Use a number from ${lo} to ${hi}.`;
  if (lo !== null) return `Use ${lo} or more.`;
  return `Use ${hi} or less.`;
}
function dateRule(q) {
  const lo = isRealDay(q.from) ? q.from : null, hi = isRealDay(q.to) ? q.to : null;
  if (lo && hi) return `Use a date from ${lo} to ${hi}.`;
  if (lo) return `Use ${lo} or later.`;
  return `Use ${hi} or earlier.`;
}

// One answer: { ok, value } or a failure for that answer's field. raw is undefined when no answer was sent.
function readOne(q, raw, field) {
  const blank = raw === undefined || raw === null || raw === '';
  switch (q.type) {
    case 'short': case 'long': {
      if (blank) return need(q, null, field);
      if (typeof raw !== 'string') return fail('invalid_answer', UNREADABLE, field);
      const s = q.type === 'short' ? cleanLine(raw) : cleanText(raw);
      if (s === null) return fail('invalid_answer', UNREADABLE, field);
      const max = q.type === 'short' ? QUESTION_LIMITS.short : QUESTION_LIMITS.long;
      if (length(s) > max) return fail('answer_too_long', `This answer can be up to ${max.toLocaleString('en-US')} characters.`, field);
      return need(q, s || null, field);
    }
    case 'choice': {
      if (blank) return need(q, null, field);
      if (typeof raw !== 'string' || !optionIds(q).includes(raw)) return fail('invalid_answer', 'Choose one of the options.', field);
      return { ok: true, value: raw };
    }
    case 'choices': {
      if (blank) return need(q, [], field);
      if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string')) return fail('invalid_answer', 'Choose from the options.', field);
      const ids = optionIds(q);
      if (raw.some((x) => !ids.includes(x)) || new Set(raw).size !== raw.length) return fail('invalid_answer', 'Choose from the options, each once.', field);
      return need(q, ids.filter((id) => raw.includes(id)), field);
    }
    case 'tick': {
      if (raw === undefined || raw === null) return need(q, false, field);
      if (typeof raw !== 'boolean') return fail('invalid_answer', 'Tick the box, or leave it unticked.', field);
      return need(q, raw, field);
    }
    case 'number': {
      if (blank) return need(q, null, field);
      if (!isInt(raw)) return fail('invalid_answer', 'Use a whole number.', field);
      if ((isInt(q.min) && raw < q.min) || (isInt(q.max) && raw > q.max)) return fail('answer_out_of_range', numberRule(q), field);
      return { ok: true, value: raw };
    }
    case 'date': {
      if (blank) return need(q, null, field);
      if (!isRealDay(raw)) return fail('invalid_answer', 'Use a real date.', field);
      if ((isRealDay(q.from) && raw < q.from) || (isRealDay(q.to) && raw > q.to)) return fail('answer_out_of_range', dateRule(q), field);
      return { ok: true, value: raw };
    }
    default:
      return fail('form_changed', FORM_CHANGED, field);
  }
}

// A required question left without an answer.
function need(q, value, field) {
  if (q.required === true) {
    if (q.type === 'tick' && value !== true) return fail('answer_required', 'Tick this box to go on.', field);
    if (q.type === 'choices' && !value.length) return fail('answer_required', 'Choose at least one.', field);
    if (value === null) return fail('answer_required', 'Answer this question.', field);
  }
  return { ok: true, value };
}

// An answer in words, as the portal, the CSV and the team's emails show it. '' when not answered.
export function shownOf(q, value) {
  if (value === null || value === undefined) return '';
  switch (q.type) {
    case 'choice': return optionLabel(q, value);
    case 'choices': return value.map((id) => optionLabel(q, id)).join('; ');
    case 'tick': return value ? 'Yes' : 'No';
    case 'number': return String(value);
    default: return String(value);
  }
}

// The answers to a set of questions: { ok, value: [{ id, label, type, value, shown }] } or the first problem, in the
// questions' order. raw is the body's answers object (or nothing); field is where it lives in the body ('answers',
// 'people.0.answers'). An answer to a question not in questions is refused, form_changed.
export function readAnswers(questions, raw, field = 'answers') {
  const qs = Array.isArray(questions) ? questions : [];
  if (raw !== undefined && raw !== null && !isPlainObject(raw)) return fail('invalid_answers', RELOAD, field);
  const given = raw || {};
  const ids = qs.map((q) => q.id);
  for (const k of Object.keys(given)) {
    if (!ids.includes(k)) return fail('form_changed', FORM_CHANGED, `${field}.${k}`);
  }
  const saved = [];
  for (const q of qs) {
    const r = readOne(q, has(given, q.id) ? given[q.id] : undefined, `${field}.${q.id}`);
    if (!r.ok) return r;
    saved.push({ id: q.id, label: q.label, type: q.type, value: r.value, shown: shownOf(q, r.value) });
  }
  if (docBytes(saved) > ANSWERS_MAX_BYTES) return fail('answers_too_long', 'These answers are too long to send. Shorten them and try again.', field);
  return { ok: true, value: saved };
}

// ---------------------------------------------------------------- which version a form is sent from

// site_version as the body carries it: absent (the version live now), or a whole number, 0 for the default document.
export function readSiteVersion(v) {
  if (v === undefined || v === null) return { ok: true, value: null };
  if (Number.isInteger(v) && v >= 0 && v <= 2147483647) return { ok: true, value: v };
  return fail('invalid_site_version', RELOAD, 'site_version');
}

// What site_form_version(p_number) answered, with whether that version exists (only asked when it answered null), and
// now: { ok: true, number, doc } with doc null for the default document, or { ok: false, status: 409, error }.
//   - the version live now, or one that stopped being live (the next publish) within the last 24 hours: its questions
//   - stopped more than 24 hours ago, or a number no version has: 409 form_changed
//   - a version never published (a draft, seen in the Editor's frame or through a shared link): 409 preview_only
export function versionState(row, { exists = false, now = Date.now(), kind = 'signup' } = {}) {
  if (!row || typeof row !== 'object') {
    return exists
      ? { ...fail('preview_only', kind === 'signup' ? PREVIEW_ONLY : PREVIEW_ONLY_MESSAGE, 'site_version'), status: 409 }
      : { ...fail('form_changed', FORM_CHANGED, 'site_version'), status: 409 };
  }
  if (row.live_until != null) {
    // as JSON writes it (2026-12-13T08:00:00.123456+00:00) or as Postgres does (2026-12-13 08:00:00.123456+00)
    const until = Date.parse(String(row.live_until).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
    if (!Number.isFinite(until) || now - until > LIVE_GRACE_MS) return { ...fail('form_changed', FORM_CHANGED, 'site_version'), status: 409 };
  }
  const number = Number.isInteger(row.number) ? row.number : Number(row.number) || 0;
  return { ok: true, number, doc: row.doc && typeof row.doc === 'object' ? row.doc : null };
}

// ---------------------------------------------------------------- the waiver

// The waiver a version words it, for one event: the heading with the event's name filled in, the short text and the
// full text, exactly as the sign-up's step 3 shows them; and its sha256, over [title, text, full] as JSON in UTF-8.
export function waiverOf(doc, eventName) {
  const w = (doc && doc.words) || {};
  const title = fill(w['signup.step3.waiver.title'] ?? '', { event: eventName ?? '' });
  const text = String(w['signup.step3.waiver.text'] ?? '');
  const full = String(w['signup.step3.waiver.full'] ?? '');
  return { sha256: waiverSha(title, text, full), title, text, full };
}

export function waiverSha(title, text, full) {
  return createHash('sha256').update(JSON.stringify([title, text, full]), 'utf8').digest('hex');
}

// ---------------------------------------------------------------- the forms of a document

// A form's questions from a document already upgraded to the current schema: [] for none.
export function formQuestions(doc, form) {
  const f = doc && doc.forms && doc.forms[form];
  return f && Array.isArray(f.questions) ? f.questions : [];
}

// Which version a form is checked against, with the reads passed in (lib/form-store.js has the database's):
// read(number) is site_form_version's answer, exists(number) whether a version has that number. Answers
// { ok: true, number, doc } with the document upgraded to the current schema (the default document for 0), or
// { ok: false, status, error }. A read that throws is a database outage: the caller answers as before (500).
export async function resolveFormVersion(siteVersion, { read, exists, now = Date.now(), kind = 'signup' }) {
  const row = await read(siteVersion);
  let there = false;
  if (!row && Number.isInteger(siteVersion) && siteVersion > 0) there = await exists(siteVersion);
  const st = versionState(row, { exists: there, now, kind });
  if (!st.ok) return st;
  return { ok: true, number: st.number, doc: st.doc ? upgrade(st.doc) : defaultDocument() };
}

// ---------------------------------------------------------------- answers as the portal reads them

// Saved answers as the portal, the CSV and the team's emails take them: [{ id, label, type, value, shown }], anything
// else left out. shown is '' for a question not answered.
export function answersOf(list) {
  return (Array.isArray(list) ? list : [])
    .filter((a) => a && typeof a === 'object' && typeof a.id === 'string')
    .map((a) => ({
      id: a.id,
      label: typeof a.label === 'string' ? a.label : a.id,
      type: typeof a.type === 'string' ? a.type : 'short',
      value: a.value === undefined ? null : a.value,
      shown: typeof a.shown === 'string' ? a.shown : '',
    }));
}
