// The team rules and the shapes the portal answers with. Pure: no I/O.
//
// The database holds the same rules under a lock (admin_update_staff in 0004_team_portal.sql) and has the last word.
// Checking here first gives a plain answer before any call to Supabase Auth is made.

import { detailRows } from '../email-templates.js';
import { CHALLENGES, isChallenge, formatValue } from '../challenges.js';
import { answersOf } from '../forms.js';

export const ROLES = Object.freeze(['owner', 'staff']);
export const MESSAGE_STATUSES = Object.freeze(['new', 'read', 'done']);

// null when the change may go ahead, else 'cannot_change_self' or 'last_owner'.
//   actorId  the owner making the change
//   target   the staff row as it is: { id, role, active }
//   next     what it would become: { role, active }
//   team     every staff row: [{ id, role, active }]
export function checkTeamChange({ actorId, target, next, team }) {
  const staysOwner = next.role === 'owner' && next.active === true;
  if (target.id === actorId && !staysOwner) return 'cannot_change_self';
  const owners = new Set((team || []).filter((s) => s.role === 'owner' && s.active).map((s) => s.id));
  if (staysOwner) owners.add(target.id);
  else owners.delete(target.id);
  return owners.size === 0 ? 'last_owner' : null;
}

// What GET me, POST login and POST password answer about the person signed in.
export function meOf(staff) {
  return {
    id: staff.id,
    name: staff.display_name,
    email: staff.email,
    role: staff.role,
    must_change_password: staff.must_change_password === true,
  };
}

// One person on the Team screen. Accepts a staff table row or what admin_staff_json returns.
export function staffOf(row, meId = null) {
  return {
    id: row.id,
    name: row.display_name ?? row.name,
    email: row.email,
    role: row.role,
    active: row.active === true,
    must_change_password: row.must_change_password === true,
    last_seen_at: row.last_seen_at ?? null,
    created_at: row.created_at ?? null,
    you: meId != null && row.id === meId,
  };
}

// "15:30:00" -> "15:30"
function hhmm(t) {
  const m = /^(\d{2}):(\d{2})/.exec(String(t ?? ''));
  return m ? `${m[1]}:${m[2]}` : null;
}

const int = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// One event card on the overview, from admin_overview().
export function overviewEventOf(e) {
  return {
    slug: e.slug,
    name: e.name,
    status: e.status,
    kind: e.kind,
    event_date: e.event_date,
    start_time: hhmm(e.start_time),
    city: e.city ?? null,
    capacity: e.capacity == null ? null : int(e.capacity),
    upcoming: e.upcoming === true,
    registrations: int(e.registrations),
    going: int(e.going),
    adults: int(e.adults),
    youth: int(e.youth),
    unpaid_registrations: int(e.unpaid_registrations),
    owed_cents: int(e.owed_cents),
    volunteers: int(e.volunteers),
    new_messages: int(e.new_messages),
    // step 8: the card's results state, and updated_at for "Date passed: mark it past"
    updated_at: e.updated_at ?? null,
    results: int(e.results),
    results_published_at: e.results_published_at ?? null,
    open_claims: int(e.open_claims),
    // step 9: how many photos and videos the event has (ready ones)
    media: int(e.media),
    // an open or closed event whose day has gone: the card offers to mark it past
    date_passed: (e.status === 'open' || e.status === 'closed') && e.upcoming === false,
  };
}

// One message in the list, from admin_list_messages(). detail_rows are the details as [label, value] pairs, worded
// the same way as in the team notice email.
export function messageOf(m) {
  const details = m.details && typeof m.details === 'object' && !Array.isArray(m.details) ? m.details : {};
  return {
    id: m.id,
    kind: m.kind,
    status: m.status,
    received_at: m.created_at,
    name: m.from_name ?? null,
    email: m.from_email ?? null,
    phone: m.from_phone ?? null,
    text: m.body ?? null,
    details,
    detail_rows: detailRows(details),
    event: m.event_slug ? { slug: m.event_slug, name: m.event_name, event_date: m.event_date } : null,
    pass_code: m.pass_code ?? null,
    // a result claim (step 8): the result it is for, as it was when claimed. Assign and Dismiss are on the event's
    // Results screen and here.
    claim: m.kind === 'claim' ? claimOf(details) : null,
    // the answers to the form's questions (step 15), as asked; [] for none
    answers: answersOf(m.answers),
  };
}

function claimOf(d) {
  const challenge = isChallenge(d.challenge) ? d.challenge : null;
  const value = Number.isInteger(d.value) ? d.value : null;
  return {
    result_id: typeof d.result_id === 'string' && UUID.test(d.result_id) ? d.result_id : null,
    challenge,
    challenge_name: challenge ? CHALLENGES[challenge].name : null,
    value,
    shown: challenge && value != null ? formatValue(challenge, value) : null,
  };
}

// The cursor for the next page of messages: "<received_at>~<id>". The timestamp is passed back exactly as Postgres
// wrote it, so microseconds are not lost to a JavaScript Date.
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function messageCursor(m) {
  return `${m.created_at ?? m.received_at}~${m.id}`;
}

// { ok: true, at, id } (both null for the first page) or { ok: false }
export function readMessageCursor(value) {
  if (value == null || value === '') return { ok: true, at: null, id: null };
  const s = String(value);
  const cut = s.lastIndexOf('~');
  const at = s.slice(0, cut);
  const id = s.slice(cut + 1);
  if (cut < 1 || !TIMESTAMP.test(at) || !UUID.test(id)) return { ok: false };
  return { ok: true, at, id };
}
