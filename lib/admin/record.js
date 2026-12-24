// The payments record in the portal (step 49, 0020_payments_record.sql): the filters as the address and the routes write
// them, the shapes the routes answer with, and the CSV. Pure: no database, no request. Server only.
//
// The database adds everything up; this file only picks the fields. What an entry's words are is the browser's
// (SCDOM.entryWords, public/admin/dom.js).

import { UUID } from '../fields.js';
import { PAYMENT_METHODS, readSlug, toCsv, nyTime, nyDate, dollarsOf } from './entrants.js';

export const RECORD_PAGE = 50;
export const UNPAID_MAX = 1000;
export const RECORD_WHENS = Object.freeze(['month', 'year']);
export const RECORD_NOT_READY = 'The payments record isn\'t ready yet.';

const fail = (message, field) => ({ ok: false, error: { status: 400, code: 'invalid', message, field } });
const none = (v) => v === undefined || v === null || v === '';
const int = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
const text = (v) => (typeof v === 'string' && v ? v : null);
const day = (v) => (typeof v === 'string' ? v.slice(0, 10) : null);

// ---------------------------------------------------------------- the queries

// ?method=cash&event=dec19&when=month&before=<entry id>. Anything left out is not a filter; anything else is refused, so
// a mistyped address never shows a total that looks like all of it.
export function readRecordQuery(params) {
  const q = { method: null, event: null, when: null, before: null };
  const [method, event, when, before] = ['method', 'event', 'when', 'before'].map((k) => params.get(k));
  if (!none(method)) {
    if (!PAYMENT_METHODS.includes(method)) return fail('Choose a way of paying from the list.', 'method');
    q.method = method;
  }
  if (!none(event)) {
    const slug = readSlug(event, 'event');
    if (!slug.ok) return fail('Choose an event from the list.', 'event');
    q.event = slug.value;
  }
  if (!none(when)) {
    if (!RECORD_WHENS.includes(when)) return fail('Choose this month, this year or all.', 'when');
    q.when = when;
  }
  if (!none(before)) {
    if (!UUID.test(before)) return fail('This list has moved on. Reload it.', 'before');
    q.before = before.toLowerCase();
  }
  return { ok: true, value: q };
}

export function readEntryId(params) {
  const id = params.get('id') || '';
  if (!UUID.test(id)) return fail('That payment could not be found. Reload the list.', 'id');
  return { ok: true, value: id.toLowerCase() };
}

// ---------------------------------------------------------------- the shapes

const eventOf = (e) => (e && e.slug ? { slug: e.slug, name: text(e.name), event_date: day(e.event_date) } : null);

// One entry, from payment_entry_json(). name is the sign-up's first person as it is now: null once it is removed.
export function entryOf(e) {
  return {
    id: e.id,
    kind: e.kind,
    method: e.method,
    amount_cents: int(e.amount_cents),
    happened_at: e.happened_at ?? null,
    source: e.source ?? 'team',
    by: text(e.by),
    note: text(e.note),
    corrects: e.corrects ?? null,
    of_cents: e.of_cents == null ? null : int(e.of_cents), // the whole payment a refund or a correction is of
    pass_code: e.pass_code ?? null,
    registration_id: e.registration_id ?? null,
    online: e.paypal === true,
    refunded_cents: int(e.refunded_cents),
    corrected_cents: int(e.corrected_cents),
    name: text(e.name),
    people: int(e.people),
    event: eventOf(e.event),
  };
}

// GET payments, from admin_payment_entries(), which was asked for one entry more than a page: next says there are older ones.
export function recordOf(d, page) {
  const entries = (Array.isArray(d?.entries) ? d.entries : []).map(entryOf);
  const shown = entries.slice(0, page);
  return {
    this_event: eventOf(d?.this_event),
    events: (Array.isArray(d?.events) ? d.events : []).map(eventOf).filter(Boolean),
    total_cents: int(d?.total_cents),
    count: int(d?.count),
    parts: (Array.isArray(d?.parts) ? d.parts : []).map((p) => ({ method: p.method, cents: int(p.cents), count: int(p.count) })),
    entries: shown,
    next: entries.length > page ? shown[shown.length - 1].id : null,
  };
}

// GET payments/entry, from admin_payment_receipt(). registration is null once the sign-up is removed.
export function receiptOf(d) {
  const r = d.registration;
  return {
    pass_code: d.pass_code ?? null,
    event: eventOf(d.event),
    registration: r ? {
      id: r.id, payment_status: r.payment_status, payment_method: r.payment_method ?? null, total_cents: int(r.total_cents),
      online: r.online === true && r.payment_method !== 'bitcoin', // money PayPal can send back
      names: (Array.isArray(r.names) ? r.names : []).filter((n) => typeof n === 'string'),
    } : null,
    entries: (Array.isArray(d.entries) ? d.entries : []).map(entryOf),
  };
}

// GET payments?unpaid=1, from admin_unpaid_signups(): in SCENTRANTS.matches()'s own shape, to be searched in the browser.
export function unpaidOf(list) {
  return (Array.isArray(list) ? list : []).map((r) => ({
    id: r.registration_id, pass_code: r.pass_code ?? null, total_cents: int(r.total_cents), event: eventOf(r.event),
    people: (Array.isArray(r.names) ? r.names : []).map((name) => ({ name })),
  }));
}

// ---------------------------------------------------------------- the CSV

export const RECORD_COLUMNS = Object.freeze([
  'When (New York)', 'What', 'How', 'In (USD)', 'Out (USD)', 'Event', 'Event date', 'Pass code', 'Name', 'Recorded by', 'Note',
]);
const KIND_WORD = { payment: 'Payment', refund: 'Refund', correction: 'Correction' };
const METHOD_WORD = { cash: 'Cash', card: 'Card', paypal: 'PayPal', venmo: 'Venmo', zelle: 'Zelle', bitcoin: 'Bitcoin', other: 'Other' };
const whoOf = (e) => e.by || (e.source === 'bitcoin' ? 'Bitcoin' : e.source === 'paypal' || e.online ? 'PayPal' : '');

// One row per entry, newest first. What came in and what went out are columns of their own: In added up, less Out added
// up, is the total the screen shows, and no amount starts with a minus, which the formula guard would turn into words.
export function recordRows(entries) {
  return [[...RECORD_COLUMNS], ...entries.map((e) => [
    nyTime(e.happened_at), KIND_WORD[e.kind] || e.kind, METHOD_WORD[e.method] || e.method,
    e.kind === 'payment' ? dollarsOf(e.amount_cents) : '', e.kind === 'payment' ? '' : dollarsOf(e.amount_cents),
    e.event?.name ?? '', e.event?.event_date ?? '', e.pass_code ?? '', e.name ?? '', whoOf(e), e.note ?? '',
  ])];
}
export const recordCsv = (entries) => toCsv(recordRows(entries));

// "sunset-circuit-payments-cash-dec19-2026-12-20.csv": what was chosen, and the date it was made, in New York.
export function recordFileName(q, at) {
  return `${['sunset-circuit-payments', q.method, q.event, q.when && `this-${q.when}`, nyDate(at)].filter(Boolean).join('-')}.csv`;
}
