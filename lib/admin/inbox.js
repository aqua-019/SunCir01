// Messages and volunteers (step 26): the request readers for a reply, handing a message to a teammate, a booking's
// stage and a volunteer's state; the answer shapes; the volunteer list by role; and who an email to an event's
// volunteers goes to. Pure: no I/O, no clock. The handlers are in lib/admin/handlers/messages.js.
//
// The database holds the same rules (0016_messages_volunteers.sql) and has the last word.

import { isPlainObject, cleanLine, cleanText, length, UUID, isRequestId } from '../fields.js';
import { isTestAddress } from '../email.js';
import { dateShort } from '../email-templates.js';
import { SUBJECT_MAX, BODY_MAX } from './mail.js';

export const STAGES = Object.freeze(['new', 'talking', 'booked', 'not_booked']);
export const VOLUNTEER_STATES = Object.freeze(['offered', 'confirmed', 'not_needed']);
// The kinds that can be answered by email. Never a claim: it has no address.
export const REPLY_KINDS = Object.freeze(['contact', 'privacy', 'booking', 'volunteer']);
export const BOOKING_MINUTES = 60;
export const PRICE_MAX_CENTS = 10000000; // $100,000
export const GONE_ROLE = 'A role no longer on the site';

const fail = (code, message, field = null, status = 400) => ({ ok: false, error: { status, code, message, field } });
const isUuid = (v) => typeof v === 'string' && UUID.test(v);
const NO_MESSAGE = 'This message could not be found. Reload the list.';

function readId(body) {
  if (!isPlainObject(body) || !isUuid(body.id)) return fail('invalid', NO_MESSAGE, 'id');
  return { ok: true, value: body.id.toLowerCase() };
}

// ---------------------------------------------------------------- a reply

// { id, request_id, subject, body } for message/reply. The subject is one line of 1 to 120 characters; the body is
// plain text of 1 to 5,000, kept as written (line breaks too).
export function readReply(body) {
  const id = readId(body);
  if (!id.ok) return id;
  if (!isRequestId(body.request_id)) return fail('invalid', 'This request could not be read. Reload the page and try again.', 'request_id');
  const subject = cleanLine(body.subject);
  if (!subject) return fail('invalid', 'Write a subject.', 'subject');
  if (length(subject) > SUBJECT_MAX) return fail('invalid', `Keep the subject to ${SUBJECT_MAX} characters.`, 'subject');
  if (typeof body.body !== 'string') return fail('invalid', 'Write the reply.', 'body');
  const text = cleanText(body.body);
  if (text === null) return fail('invalid', 'The reply holds a character that cannot be sent. Retype the part you pasted.', 'body');
  if (!text) return fail('invalid', 'Write the reply.', 'body');
  if (length(text) > BODY_MAX) return fail('invalid', `Keep the reply to ${BODY_MAX.toLocaleString('en-US')} characters.`, 'body');
  return { ok: true, value: { id: id.value, requestId: body.request_id.toLowerCase(), subject, body: text } };
}

const cut = (s, max = SUBJECT_MAX) => ([...s].length > max ? [...s].slice(0, max - 1).join('').trimEnd() + '…' : s);

// The subject a reply starts with: "Re: your message to Sunset Circuit", or the booking's or the role's words.
//   m: the message as messageOf() gives it; names: { offers: { id: name }, roles: { id: name } } from the site
export function replySubject(m, names = {}) {
  const d = m && isPlainObject(m.details) ? m.details : {};
  if (m?.kind === 'booking') {
    const what = typeof d.what === 'string' ? names.offers?.[d.what] || null : null;
    const day = typeof d.date === 'string' ? dateShort(d.date) : '';
    const words = [what, day].filter(Boolean).join(', ');
    return cut(`Re: your booking request${words ? ` (${words})` : ''}`);
  }
  if (m?.kind === 'volunteer') {
    const role = typeof d.role === 'string' ? names.roles?.[d.role] || null : null;
    const at = m.event?.name ? ` at ${m.event.name}` : '';
    return cut(role ? `Re: volunteering as ${role}${at}` : `Re: volunteering${at}`);
  }
  return 'Re: your message to Sunset Circuit';
}

// Whether a message can be answered by email: not a claim, and it has an address.
export function canReply(m) {
  return Boolean(m && REPLY_KINDS.includes(m.kind) && typeof m.email === 'string' && m.email.includes('@'));
}

// ---------------------------------------------------------------- handing a message to a teammate

// { id, to } for message/assign. to is a staff id, or null for Nobody.
export function readAssign(body) {
  const id = readId(body);
  if (!id.ok) return id;
  if (body.to !== null && !isUuid(body.to)) return fail('invalid', 'Choose someone on the team, or Nobody.', 'to');
  return { ok: true, value: { id: id.value, to: body.to === null ? null : body.to.toLowerCase() } };
}

// ---------------------------------------------------------------- a booking's stage

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

// A real calendar day from 2000 to 2100, as YYYY-MM-DD, or null.
export function readDay(v) {
  const m = DAY.exec(String(v ?? ''));
  if (!m) return null;
  const y = +m[1];
  const d = new Date(Date.UTC(y, +m[2] - 1, +m[3]));
  if (y < 2000 || y > 2100 || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return m[0];
}

// A start time as HH:MM on the 24-hour clock, or null. "7:05" is read as 07:05.
export function readStart(v) {
  const s = String(v ?? '').trim().replace(/^(\d):/, '0$1:');
  return TIME.test(s) ? s : null;
}

// The end of a booking that starts at HH:MM: always 60 minutes later, on the 24-hour clock ("23:30" ends "00:30").
export function endOf(start) {
  const m = TIME.exec(String(start ?? ''));
  if (!m) return null;
  const total = (+m[1] * 60 + +m[2] + BOOKING_MINUTES) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// A price typed in dollars as cents: "350", "$1,250.50", "99.9" (99.90). Empty is null (no price). Anything else,
// negative, or over $100,000 is undefined.
export function priceCents(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') v = String(v);
  if (typeof v !== 'string') return undefined;
  const s = v.trim().replace(/^\$\s*/, '');
  if (s === '') return null;
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return undefined;
  const cents = Number(m[1].replace(/,/g, '')) * 100 + Number((m[2] || '0').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= PRICE_MAX_CENTS ? cents : undefined;
}

// { id, stage, day, start, price } for message/stage. Booked needs the day and the start time, and may have a price
// in dollars; the other stages take none of them.
export function readStage(body) {
  const id = readId(body);
  if (!id.ok) return id;
  if (!STAGES.includes(body.stage)) return fail('invalid', 'Choose a stage: New, Talking, Booked or Not booked.', 'stage');
  const has = (k) => body[k] != null && body[k] !== '';
  if (body.stage !== 'booked') {
    if (has('day') || has('start') || has('price')) return fail('invalid', 'Only Booked takes a day, a time and a price.', 'stage');
    return { ok: true, value: { id: id.value, stage: body.stage, day: null, start: null, priceCents: null } };
  }
  const day = readDay(body.day);
  if (!day) return fail('invalid', 'Choose the day it is booked for.', 'day');
  const start = readStart(body.start);
  if (!start) return fail('invalid', 'Choose the start time. It lasts an hour.', 'start');
  const price = priceCents(body.price);
  if (price === undefined) return fail('invalid', 'Write the price in dollars, such as 350 or 350.50, or leave it empty.', 'price');
  return { ok: true, value: { id: id.value, stage: 'booked', day, start, priceCents: price } };
}

// ---------------------------------------------------------------- a volunteer's state

// { id, state } for message/volunteer.
export function readVolunteerState(body) {
  const id = readId(body);
  if (!id.ok) return id;
  if (!VOLUNTEER_STATES.includes(body.state)) return fail('invalid', 'Choose Offered, Confirmed or Not needed.', 'state');
  return { ok: true, value: { id: id.value, state: body.state } };
}

// ---------------------------------------------------------------- answer shapes

const person = (p) => (p && isUuid(p.id) ? { id: p.id, name: typeof p.name === 'string' ? p.name : '' } : null);
const HM = /^\d{2}:\d{2}$/;

function replyOf(y) {
  return {
    id: y.id,
    at: y.at ?? null,
    by: person(y.by),
    subject: typeof y.subject === 'string' ? y.subject : '',
    body: typeof y.body === 'string' ? y.body : '',
    email: { status: y.email?.status ?? null, reason: y.email?.reason ?? null },
  };
}

function bookedOf(b) {
  if (!b || !DAY.test(String(b.day)) || !HM.test(String(b.start))) return null;
  return {
    at: b.at ?? null,
    day: b.day,
    start: b.start,
    end: HM.test(String(b.end)) ? b.end : endOf(b.start),
    price_cents: Number.isInteger(b.price_cents) ? b.price_cents : null,
  };
}

// What step 26 adds to a message (admin_message_extras), as the portal gets it. x is null or missing before 0016.
export function extrasOf(x) {
  const e = isPlainObject(x) ? x : {};
  const a = isPlainObject(e.assigned) ? e.assigned : null;
  return {
    assigned: a && person(a.to) ? { to: person(a.to), by: person(a.by), at: a.at ?? null } : null,
    stage: STAGES.includes(e.stage) ? e.stage : null,
    booked: bookedOf(e.booked),
    volunteer_state: VOLUNTEER_STATES.includes(e.volunteer_state) ? e.volunteer_state : null,
    replies: (Array.isArray(e.replies) ? e.replies : []).filter((y) => y && isUuid(y.id)).map(replyOf),
  };
}

// A message (messageOf) with its extras, its role's name and what a reply starts with.
//   names: { offers: { id: name }, roles: { id: name } }
export function inboxMessageOf(m, x, names = {}) {
  const roleId = m.kind === 'volunteer' && typeof m.details?.role === 'string' ? m.details.role : null;
  return {
    ...m,
    ...extrasOf(x),
    role: roleId ? { id: roleId, name: names.roles?.[roleId] || null } : null,
    reply: { can: canReply(m), subject: canReply(m) ? replySubject(m, names) : null },
  };
}

// The names a reply's subject and the volunteer list use, from a site document's lists.
export function namesOf(lists) {
  const map = (list) => Object.fromEntries((Array.isArray(list) ? list : [])
    .filter((i) => i && typeof i.id === 'string' && typeof i.name === 'string').map((i) => [i.id, i.name]));
  return { offers: map(lists?.offers), roles: map(lists?.roles) };
}

// ---------------------------------------------------------------- the volunteer list

// Every offer on an event grouped by role, in the order of the site's roles list (each role listed, even with no
// offer), then "A role no longer on the site" for offers whose role was taken off. Each group counts its offers by
// state; counts.confirmed is the number confirmed per role, as the top of the list shows it.
//   offers: inbox messages (inboxMessageOf); roles: the site document's lists.roles
export function volunteerGroups(offers, roles) {
  const listed = (Array.isArray(roles) ? roles : []).filter((r) => r && typeof r.id === 'string');
  const groups = listed.map((r) => ({
    id: r.id, name: typeof r.name === 'string' ? r.name : r.id, need: Number.isInteger(r.need) ? r.need : null, gone: false, offers: [],
  }));
  const byId = new Map(groups.map((g) => [g.id, g]));
  const gone = { id: null, name: GONE_ROLE, need: null, gone: true, offers: [] };
  for (const o of Array.isArray(offers) ? offers : []) (byId.get(o.details?.role) || gone).offers.push(o);
  if (gone.offers.length) groups.push(gone);
  for (const g of groups) {
    const n = (s) => g.offers.filter((o) => (o.volunteer_state || 'offered') === s).length;
    g.counts = { offers: g.offers.length, offered: n('offered'), confirmed: n('confirmed'), not_needed: n('not_needed') };
  }
  return groups;
}

// ---------------------------------------------------------------- emailing an event's volunteers

// The same rule as admin_email_audience for volunteers: every offer on the event, or the confirmed ones, in the order
// they came in, then one email per address, compared without regard to case. An address on a reserved test domain is
// left out. Answers { emails: [{ email, registrations: [], offers }], testAddresses: [...the same], missing: 0,
// offers } where offers is how many offers the emails are for.
export function volunteerRecipientsOf(offers, audience) {
  const groups = new Map();
  let count = 0;
  const list = [...(Array.isArray(offers) ? offers : [])]
    .sort((a, b) => String(a.received_at).localeCompare(String(b.received_at)) || String(a.id).localeCompare(String(b.id)));
  for (const o of list) {
    if (audience === 'volunteers_confirmed' && o.volunteer_state !== 'confirmed') continue;
    const email = String(o.email ?? '').trim();
    if (!email) continue;
    const key = email.toLowerCase();
    let g = groups.get(key);
    if (!g) {
      g = { email, test: isTestAddress(email), registrations: [], offers: 0 };
      groups.set(key, g);
    }
    g.offers += 1;
    count += 1;
  }
  const all = [...groups.values()].map(({ test, ...g }) => ({ ...g, test }));
  const strip = ({ test, ...g }) => g;
  return {
    emails: all.filter((g) => !g.test).map(strip),
    testAddresses: all.filter((g) => g.test).map(strip),
    missing: 0,
    offers: all.filter((g) => !g.test).reduce((s, g) => s + g.offers, 0),
    total: count,
  };
}
