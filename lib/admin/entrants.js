// The event screen's rules and shapes: entrants, payments, check-in, corrections, removal and the CSV export.
// Pure: no I/O, no clock unless one is passed in.
//
// The database holds the same rules under a row lock (supabase/migrations/0005_entrants_checkin.sql) and has the
// last word. The read* functions here check a request's shape first, so a mistake gets a plain answer without a
// round trip; checkPaymentChange, paymentAfter and checkinAfter state the rules the database applies, for the tests.

import { isPlainObject, cleanLine, isEmail, length, readPhone, UUID, SLUG } from '../fields.js';
import { adminEventOf, resultsSummaryOf } from './events.js';
import { answersOf } from '../forms.js';
import { momentOf } from '../../public/shared/rules.js';

export const PAYMENT_METHODS = Object.freeze(['cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other']);
// The statuses the team can set by hand. 'free' is set at sign-up and never changes.
export const PAYMENT_STATUSES = Object.freeze(['unpaid', 'paid', 'comp', 'refunded']);
export const OWNER_PAYMENT_STATUSES = Object.freeze(['comp', 'refunded']);
export const NOTE_MAX = 200;
export const REASON_MAX = 200;
export const NAME_MAX = 80;
export const PEOPLE_MAX = 8;
export const SLUG_MAX = 64;

export const PEOPLE_FIXED =
  'Adult or youth, and who is on the sign-up, cannot be changed here because they change the fee. Remove the sign-up and sign up again on the public page.';

const isUuid = (v) => typeof v === 'string' && UUID.test(v);
const fail = (code, message, field = null, status = 400) => ({ ok: false, error: { status, code, message, field } });
const none = (v) => v === undefined || v === null || v === '';

// ---------------------------------------------------------------- GET event, GET export

// { ok: true, value } or { ok: false, error }
export function readSlug(v, field = 'slug') {
  if (typeof v !== 'string' || !v || v.length > SLUG_MAX || !SLUG.test(v)) {
    return fail('invalid', 'Choose an event from the overview.', field);
  }
  return { ok: true, value: v };
}

// ---------------------------------------------------------------- POST checkin

// { registration_id, entrant_ids, checked_in }. entrant_ids left out (or null) means everyone on the sign-up.
export function readCheckin(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isUuid(body.registration_id)) return fail('invalid', 'This sign-up could not be found. Reload the list.', 'registration_id');
  let ids = null;
  if (body.entrant_ids != null) {
    const raw = body.entrant_ids;
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > PEOPLE_MAX || !raw.every(isUuid)) {
      return fail('invalid', 'Choose who to check in.', 'entrant_ids');
    }
    ids = raw.map((id) => id.toLowerCase());
    if (new Set(ids).size !== ids.length) return fail('invalid', 'Each person can be named once.', 'entrant_ids');
  }
  if (typeof body.checked_in !== 'boolean') return fail('invalid', 'Say whether to check in or to undo.', 'checked_in');
  return { ok: true, value: { registrationId: body.registration_id.toLowerCase(), entrantIds: ids, checkedIn: body.checked_in } };
}

// What a check-in does to a sign-up's people: [{ id, checked_in_at, checked_in_by }]. Returns the people after it and
// the ids that changed. A person already in keeps their first time and who checked them in.
export function checkinAfter(people, { entrantIds, checkedIn }, actor, at) {
  const changed = [];
  const after = people.map((p) => {
    const chosen = entrantIds == null || entrantIds.includes(p.id);
    if (!chosen) return { ...p };
    if (checkedIn && p.checked_in_at == null) {
      changed.push(p.id);
      return { ...p, checked_in_at: at, checked_in_by: actor };
    }
    if (!checkedIn && p.checked_in_at != null) {
      changed.push(p.id);
      return { ...p, checked_in_at: null, checked_in_by: null };
    }
    return { ...p };
  });
  return { people: after, changed };
}

// ---------------------------------------------------------------- POST payment

// { registration_id, status, method, note }. role is the caller's role: comp and refunded are for owners.
export function readPayment(body, role) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isUuid(body.registration_id)) return fail('invalid', 'This sign-up could not be found. Reload the list.', 'registration_id');
  const status = body.status;
  if (!PAYMENT_STATUSES.includes(status)) return fail('invalid', 'The payment status must be unpaid, paid, comp or refunded.', 'status');
  if (OWNER_PAYMENT_STATUSES.includes(status) && role !== 'owner') {
    return fail('forbidden', 'Only an owner can mark a sign-up comp or refunded.', 'status', 403);
  }

  let method = null;
  if (status === 'paid') {
    if (!PAYMENT_METHODS.includes(body.method)) {
      return fail('method_required', 'Choose how they paid: cash, card, PayPal, Venmo, Zelle, bitcoin or other.', 'method');
    }
    method = body.method;
  } else if (!none(body.method)) {
    return fail('invalid', 'Only a payment marked paid has a method.', 'method');
  }

  let note = null;
  if (!none(body.note)) {
    note = cleanLine(body.note);
    if (note === null) return fail('invalid', 'The note must be plain text on one line.', 'note');
    if (length(note) > NOTE_MAX) return fail('invalid', `Keep the note to ${NOTE_MAX} characters.`, 'note');
    if (note === '') note = null;
  }
  if (note !== null && status === 'unpaid') return fail('invalid', 'An unpaid sign-up has no payment note.', 'note');

  return { ok: true, value: { registrationId: body.registration_id.toLowerCase(), status, method, note } };
}

// The rule check the database makes under the row lock, before it changes anything. null when the change may go
// ahead, else the code the database raises:
//   payment_free        a free sign-up has nothing to pay
//   owner_only          comp and refunded are for owners
//   payment_owner_only  a sign-up that is comp or refunded is changed by owners only
//   not_paid            only a paid sign-up can be refunded
export function checkPaymentChange({ role, from, to }) {
  if (from === 'free') return 'payment_free';
  if (role !== 'owner' && OWNER_PAYMENT_STATUSES.includes(to)) return 'owner_only';
  if (role !== 'owner' && OWNER_PAYMENT_STATUSES.includes(from)) return 'payment_owner_only';
  if (to === 'refunded' && from !== 'paid' && from !== 'refunded') return 'not_paid';
  return null;
}

// The payment fields after a change that checkPaymentChange allowed.
//   current  { payment_status, payment_method, payment_note, paid_at, paid_by }
//   next     { status, method, note }
// paid: needs the method; paid_at and paid_by are set when it becomes paid and kept while it stays paid.
// unpaid: clears everything. comp: no method, no time. refunded: keeps the method and time of the payment it refunds.
export function paymentAfter(current, { status, method, note }, actor, at) {
  if (status === 'paid') {
    const stays = current.payment_status === 'paid';
    return {
      payment_status: 'paid',
      payment_method: method,
      payment_note: note ?? null,
      paid_at: stays ? current.paid_at : at,
      paid_by: stays ? current.paid_by : actor,
    };
  }
  if (status === 'refunded') {
    return {
      payment_status: 'refunded',
      payment_method: current.payment_method ?? null,
      payment_note: note ?? current.payment_note ?? null,
      paid_at: current.paid_at ?? null,
      paid_by: current.paid_by ?? null,
    };
  }
  return {
    payment_status: status,
    payment_method: null,
    payment_note: status === 'comp' ? note ?? null : null,
    paid_at: null,
    paid_by: null,
  };
}

// ---------------------------------------------------------------- POST registration/update

// { registration_id, contact_email, contact_phone, people: [{ id, name }] }. Owners only (the route table says so).
// Every key is required: contact_phone is '' or null for none, and people may leave out anyone whose name stays.
export function readCorrection(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isUuid(body.registration_id)) return fail('invalid', 'This sign-up could not be found. Reload the list.', 'registration_id');

  const email = cleanLine(body.contact_email);
  if (!email || !isEmail(email)) return fail('invalid', 'Enter the email address. It should look like name@example.com.', 'contact_email');

  if (!('contact_phone' in body)) return fail('invalid', 'Send the phone number, or an empty one for none.', 'contact_phone');
  const phone = readPhone(body.contact_phone);
  if (!phone.ok) return fail('invalid', phone.message, 'contact_phone');

  if (!Array.isArray(body.people)) return fail('invalid', 'Send the names to correct.', 'people');
  if (body.people.length > PEOPLE_MAX) return fail('people_fixed', PEOPLE_FIXED, 'people');
  const people = [];
  const seen = new Set();
  for (let i = 0; i < body.people.length; i++) {
    const p = body.people[i];
    // A new person (no id) or a change of adult or youth changes the fee: those are a new sign-up.
    if (!isPlainObject(p) || !isUuid(p.id) || 'division' in p) return fail('people_fixed', PEOPLE_FIXED, `people.${i}`);
    const id = p.id.toLowerCase();
    if (seen.has(id)) return fail('invalid', 'Each person can be named once.', `people.${i}`);
    seen.add(id);
    const name = cleanLine(p.name);
    if (!name) return fail('invalid', 'Every person needs a name.', `people.${i}.name`);
    if (length(name) > NAME_MAX) return fail('invalid', `Names can be up to ${NAME_MAX} characters.`, `people.${i}.name`);
    people.push({ id, name });
  }

  return { ok: true, value: { registrationId: body.registration_id.toLowerCase(), email, phone: phone.value, people } };
}

// ---------------------------------------------------------------- POST registration/remove

// { registration_id, reason, payment_status }. payment_status is optional: the status the screen showed when the
// owner confirmed. When it no longer matches, the removal is refused, so a payment marked on another phone in the
// meantime is never removed unseen.
export function readRemoval(body) {
  if (!isPlainObject(body)) return fail('invalid', 'This request could not be read.');
  if (!isUuid(body.registration_id)) return fail('invalid', 'This sign-up could not be found. Reload the list.', 'registration_id');
  const reason = cleanLine(body.reason);
  if (!reason) return fail('invalid', 'Say why it is being removed.', 'reason');
  if (length(reason) > REASON_MAX) return fail('invalid', `Keep the reason to ${REASON_MAX} characters.`, 'reason');
  let expected = null;
  if (!none(body.payment_status)) {
    if (![...PAYMENT_STATUSES, 'free'].includes(body.payment_status)) return fail('invalid', 'This request could not be read.', 'payment_status');
    expected = body.payment_status;
  }
  return { ok: true, value: { registrationId: body.registration_id.toLowerCase(), reason, expected } };
}

// ---------------------------------------------------------------- answer shapes

// "15:30:00" -> "15:30"
export function hhmm(t) {
  const m = /^(\d{2}):(\d{2})/.exec(String(t ?? ''));
  return m ? `${m[1]}:${m[2]}` : null;
}

const int = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const intOrNull = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));

export function totalsOf(t) {
  const x = t || {};
  return {
    registrations: int(x.registrations),
    people: int(x.people),
    adults: int(x.adults),
    youth: int(x.youth),
    checked_in: int(x.checked_in),
    unpaid_registrations: int(x.unpaid_registrations),
    owed_cents: int(x.owed_cents),
    capacity: intOrNull(x.capacity),
    spots_left: intOrNull(x.spots_left),
  };
}

// One sign-up, from admin_registration_json().
export function registrationOf(r) {
  return {
    id: r.id,
    pass_code: r.pass_code,
    signed_up_at: r.created_at ?? null,
    contact_email: r.contact_email ?? null,
    contact_phone: r.contact_phone ?? null,
    news_opt_in: r.news_opt_in === true,
    photo_permission: r.photo_permission === true,
    privacy_note: r.privacy_note ?? null,
    waiver_name: r.waiver_signed_name ?? null,
    total_cents: int(r.total_cents),
    payment_status: r.payment_status,
    payment_method: r.payment_method ?? null,
    payment_note: r.payment_note ?? null,
    paid_at: r.paid_at ?? null,
    paid_by: r.paid_by ?? null,
    // step 15: the sign-up's answers, the version it was sent from and the waiver it accepted (null before step 15)
    answers: answersOf(r.answers),
    form_version: Number.isInteger(r.form_version) ? r.form_version : null,
    waiver: r.waiver && typeof r.waiver.id === 'string' && UUID.test(r.waiver.id)
      ? { id: r.waiver.id, version: Number.isInteger(r.waiver.version) ? r.waiver.version : null } : null,
    // step 24: added at the door by the team (0014). False before 0014 is applied.
    walk_up: r.walk_up === true,
    // step 25: the team's note, who wrote it last and when (null before 0015, and when there is none)
    team_note: typeof r.team_note === 'string' && r.team_note ? r.team_note : null,
    team_note_by: r.team_note ? r.team_note_by ?? null : null,
    team_note_at: r.team_note ? r.team_note_at ?? null : null,
    people: (Array.isArray(r.people) ? r.people : []).map((p) => ({
      id: p.id,
      name: p.name,
      division: p.division,
      checked_in_at: p.checked_in_at ?? null,
      checked_in_by: p.checked_in_by ?? null,
      answers: answersOf(p.answers),
    })),
  };
}

// GET waiver, from admin_waiver(): the words exactly as the sign-up's step 3 showed them, line breaks kept.
export function waiverOfRow(w) {
  return {
    id: w.id,
    title: typeof w.title === 'string' ? w.title : '',
    text: typeof w.text === 'string' ? w.text : '',
    full: typeof w.full === 'string' ? w.full : '',
    first_used_at: w.first_used_at ?? null,
  };
}

// GET event, from admin_event().
export function eventDetailOf(d) {
  return {
    today: d.today ?? null,
    // every field the Details part shows, with updated_at for the next change (step 8)
    event: adminEventOf(d.event),
    // the Results part in short: how many, per challenge, published, open claims (step 8)
    results: resultsSummaryOf(d.results),
    // how many photos and videos the event has (step 9)
    media: int(d.media),
    totals: totalsOf(d.totals),
    registrations: (Array.isArray(d.registrations) ? d.registrations : []).map(registrationOf),
  };
}

// ---------------------------------------------------------------- the CSV export

const NY = 'America/New_York';
const nyParts = new Intl.DateTimeFormat('en-US', {
  timeZone: NY, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

// A moment as New York wall-clock time, "2026-12-19 16:05". '' for none.
export function nyTime(value) {
  if (value == null || value === '') return '';
  const d = value instanceof Date ? value : new Date(momentOf(value));
  if (Number.isNaN(d.getTime())) return '';
  const p = Object.fromEntries(nyParts.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// The date in New York, "2026-12-09".
export function nyDate(at) {
  return nyTime(at).slice(0, 10);
}

// One CSV field. A value a spreadsheet would read as a formula (starting with =, +, -, @, a tab or a carriage return)
// gets a leading apostrophe. A field holding a comma, a quote or a line break is quoted, with quotes doubled.
export function csvField(value) {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Rows of values to CSV text: CRLF line ends, a byte-order mark first so Excel reads UTF-8.
export function toCsv(rows) {
  return '﻿' + rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

export const EXPORT_COLUMNS = Object.freeze([
  'Event', 'Pass code', 'Name', 'Adult or youth', 'Contact email', 'Phone', 'Payment status', 'Payment method',
  'Sign-up total (USD)', 'Checked in (New York)', 'Photo permission', 'News opt-in', 'Signed up (New York)',
]);

const STATUS_WORD = { free: 'Free', unpaid: 'Unpaid', paid: 'Paid', comp: 'Comp', refunded: 'Refunded' };
const METHOD_WORD = { cash: 'Cash', card: 'Card', paypal: 'PayPal', venmo: 'Venmo', zelle: 'Zelle', bitcoin: 'Bitcoin', other: 'Other' };
const yes = (b) => (b ? 'Yes' : 'No');

// "20.00" from 2000. A plain number, so a spreadsheet can add the column up.
export function dollarsOf(cents) {
  const c = int(cents);
  return `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
}

// The question columns (step 15): one per question asked on the event (any sign-up's answers, or any person's), in
// the published sign-up form's order (order: its question ids), then those no longer asked, in the order they first
// appear. Each is headed by its label as most recently asked: sign-ups are in the order they came in, so the last seen.
export function questionColumns(detail, order = []) {
  const labels = new Map();
  for (const r of detail.registrations) {
    for (const a of r.answers || []) labels.set(a.id, a.label);
    for (const p of r.people) for (const a of p.answers || []) labels.set(a.id, a.label);
  }
  const ids = [...labels.keys()];
  const first = order.filter((id) => labels.has(id));
  const rest = ids.filter((id) => !first.includes(id));
  return [...first, ...rest].map((id) => ({ id, label: labels.get(id) }));
}

// One row per person, from eventDetailOf(): the header row first. Sign-ups in the order they came in. The sign-up's
// total is on its first person's row only, so adding up the column gives the event's total once. From step 15 a
// "Waiver version" column, then one column per question (questionColumns): a sign-up question's answer on every row of
// that sign-up, a person question's on that person's row. From step 24 a "Walk-up" column (Yes for a sign-up the team
// added at the door), and from step 25 "Team note" last (the team's note on every row of its sign-up: the export is
// for owners only), so every column before them stays where it was. Every cell, headers too, passes the formula
// guard (toCsv).
export function exportRows(detail, order = []) {
  const questions = questionColumns(detail, order);
  const rows = [[...EXPORT_COLUMNS, 'Waiver version', ...questions.map((q) => q.label), 'Walk-up', 'Team note']];
  for (const r of detail.registrations) {
    const own = new Map((r.answers || []).map((a) => [a.id, a.shown]));
    for (const [i, p] of r.people.entries()) {
      const theirs = new Map((p.answers || []).map((a) => [a.id, a.shown]));
      rows.push([
        detail.event.name,
        r.pass_code,
        p.name,
        p.division === 'youth' ? 'Youth' : 'Adult',
        r.contact_email,
        r.contact_phone ?? '',
        STATUS_WORD[r.payment_status] || r.payment_status,
        METHOD_WORD[r.payment_method] || '',
        i === 0 ? dollarsOf(r.total_cents) : '',
        nyTime(p.checked_in_at),
        yes(r.photo_permission),
        yes(r.news_opt_in),
        nyTime(r.signed_up_at),
        r.waiver && r.waiver.version != null ? String(r.waiver.version) : '',
        ...questions.map((q) => (theirs.has(q.id) ? theirs.get(q.id) : own.has(q.id) ? own.get(q.id) : '')),
        yes(r.walk_up === true),
        r.team_note ?? '',
      ]);
    }
  }
  return rows;
}

// "sunset-circuit-dec19-entrants-2026-12-09.csv": the event and the date it was exported, in New York.
export function exportFileName(slug, at) {
  return `sunset-circuit-${slug}-entrants-${nyDate(at)}.csv`;
}
